/**
 * R4-B-2 / C-R4B2 — 预览玩家角色成为正式卷唯一玩家角色（纯账本契约）。
 *
 * 覆盖 2026-12-02 裁定 P1-待裁总收口 C-R4B2：
 * - `preview-imported` 可带 `playerCharacter: true`；reducer 视作正式玩家角色候选；
 * - 一世界一个玩家角色：已有玩家角色时再导入第二个玩家角色被拒、账本零写入；
 * - 映射别名只读派生、可回查；冻结 schema 拒 playerCharacter:false / 多余键；
 * - 旧卷不带 playerCharacter 的 preview-imported 仍合法、不是玩家角色（兼容、零迁移）。
 *
 * 只跑两条真实用户路径：
 *   ① 建卷（无玩家角色）→ 导入玩家角色 → playerPersonId 指向它 + 别名可查 → 再导入第二玩家角色被拒；
 *   ② 旧卷不带标记的导入仍是普通 person，不占玩家角色位；随后玩家角色导入成功。
 * 另含领域守卫与冻结 schema 断言（非浏览器路径）。
 */
import {
  brandedId,
  field,
  type EventId,
  type PersonId,
  type WorldId,
} from '../src/domain'
import { reduceWorldDomainEvent } from '../src/application/world/reducer'
import {
  createInMemoryWorldAdapter,
  createWorldDomainEventRegistry,
  derivePreviewPersonAliases,
  importPreviewPersonOnce,
  initializeWorldThroughPorts,
  type PersonCreationData,
  type PreviewPersonAliasIndex,
  type WorldBootstrapRequest,
} from '../src/application'

let passed = 0
let failed = 0
function check(name: string, condition: boolean): void {
  if (condition) passed += 1
  else {
    failed += 1
    console.error(`FAIL ${name}`)
  }
}

const worldTime = { day: 1, period: '晨' } as const
function bootstrapFor(worldId: WorldId): WorldBootstrapRequest {
  return {
    worldId,
    seed: `r4b2-${String(worldId)}-seed`,
    scenarioPackId: 'scenario:r4b2-contract',
    rulesetVersion: 'ruleset-r4b2-1',
    contentPackVersion: 'content-r4b2-1',
    worldTime,
    locationCode: 'pei-county',
    roleSlots: [{ roleCode: 'county-runner', tier: 'county', minCount: 1, maxCount: 1 }],
    namePool: { surnames: ['王', '李'], givenNames: ['守仁', '文远'] },
    historicalMinisters: [],
  }
}

let sequence = 0
function draftPerson(slug: string): PersonCreationData {
  sequence += 1
  return {
    id: brandedId<'PersonId'>(`person:r4b2:${slug}:${sequence}`),
    displayName: `预览玩家${sequence}`,
    birth: field.unknown,
    capability: brandedId<'CapabilityRef'>(`cap:r4b2:${slug}:${sequence}`),
    stateDomains: {
      body: brandedId<'BodyScopeRef'>(`body:r4b2:${slug}:${sequence}`),
      mind: brandedId<'MindScopeRef'>(`mind:r4b2:${slug}:${sequence}`),
      knowledge: brandedId<'KnowledgeScopeId'>(`knowledge:r4b2:${slug}:${sequence}`),
      goals: [],
      scheduleScope: brandedId<'ScheduleScopeId'>(`schedule:r4b2:${slug}:${sequence}`),
      economy: brandedId<'EconomyScopeId'>(`economy:r4b2:${slug}:${sequence}`),
      location: brandedId<'LocationStateRef'>(`location:r4b2:${slug}:${sequence}`),
    },
    history: brandedId<'LifeHistoryRef'>(`history:r4b2:${slug}:${sequence}`),
  }
}

async function main(): Promise<void> {
  const registry = createWorldDomainEventRegistry()

  // ── 路径①：玩家角色导入 → 成为唯一玩家角色 → 别名可回查 → 第二个被拒 ──────
  const worldId = brandedId<'WorldId'>('world-r4b2-player-character') as WorldId
  const adapter = createInMemoryWorldAdapter({ worldId, worldStartTime: worldTime, registry })
  const index = (): PreviewPersonAliasIndex => derivePreviewPersonAliases(adapter.readLedger().events)
  const readAggregate = async () => {
    const aggregate = await adapter.queries.read(worldId)
    if (!aggregate) throw new Error('r4b2-contract-aggregate-missing')
    return aggregate
  }
  const head = async () => (await readAggregate()).streamHead

  const initialized = await initializeWorldThroughPorts(bootstrapFor(worldId), adapter)
  check('world bootstraps with no player character at genesis',
    initialized.status === 'ready' && (await readAggregate()).playerPersonId === null)

  const sourceA = { previewWorldId: 'world:preview-yongji', slug: 'player-role-a' }
  const personA = draftPerson(sourceA.slug)
  const importedA = await importPreviewPersonOnce({
    commands: adapter.commands,
    worldId,
    worldTime,
    expectedHead: await head(),
    actor: 'player',
    person: personA,
    source: sourceA,
    importClientRequestId: 'r4b2-import-a',
    index: index(),
    playerCharacter: true,
  })
  if (importedA.status !== 'imported') console.error('import A diagnostic:', JSON.stringify(importedA))
  const aggregateA = await readAggregate()
  const aliasA = index()
  check('importing a preview player role makes it the formal world player character',
    importedA.status === 'imported'
    && aggregateA.playerPersonId === personA.id
    && aliasA.aliases.length === 1
    && aliasA.aliases[0]?.person === personA.id
    && aliasA.issues.length === 0)

  const originA = adapter.readLedger().events
    .filter(event => event.kind === 'person.created')
    .map(event => (event.payload as { origin?: { kind?: string; playerCharacter?: unknown } }).origin)
    .find(origin => origin?.kind === 'preview-imported')
  check('committed origin carries playerCharacter:true marker',
    originA?.playerCharacter === true)

  // 第二个玩家角色：不同 slug、不同 requestId，但标记 playerCharacter=true。
  const headBeforeB = adapter.readLedger().head
  const sourceB = { previewWorldId: 'world:preview-yongji', slug: 'player-role-b' }
  const importedB = await importPreviewPersonOnce({
    commands: adapter.commands,
    worldId,
    worldTime,
    expectedHead: await head(),
    actor: 'player',
    person: draftPerson(sourceB.slug),
    source: sourceB,
    importClientRequestId: 'r4b2-import-b',
    index: index(),
    playerCharacter: true,
  })
  check('a second preview player role is rejected by the one-player-character gate with zero ledger write',
    importedB.status === 'rejected'
    && importedB.reason.startsWith('world-replay-replay-reducer-failed')
    && adapter.readLedger().head === headBeforeB
    && (await readAggregate()).playerPersonId === personA.id
    && index().aliases.length === 1)

  // 直接调 reducer 核实精确守卫名（命令层只带出包装后的 reason）。
  // 被拒命令未入卷，故以已入卷的 A 事件为模板，换一个全新 person 触发守卫。
  const firstCreated = adapter.readLedger().events.find(event =>
    event.kind === 'person.created'
    && (event.payload as { origin?: { kind?: string } }).origin?.kind === 'preview-imported')
  const probePerson = draftPerson('guard-probe')
  let reducerMessage = ''
  if (firstCreated) {
    const firstPayload = firstCreated.payload as { person: Record<string, unknown>; origin: unknown }
    try {
      reduceWorldDomainEvent(await readAggregate() as never, {
        ...firstCreated,
        seq: firstCreated.seq + 1,
        id: brandedId<'EventId'>(`evt:${worldId}:${firstCreated.seq + 1}`) as EventId,
        payload: {
          person: {
            ...firstPayload.person,
            id: probePerson.id,
            history: probePerson.history,
            stateDomains: { ...(firstPayload.person.stateDomains as object), scheduleScope: probePerson.stateDomains.scheduleScope },
          },
          origin: { kind: 'preview-imported', previewWorldId: sourceB.previewWorldId, slug: sourceB.slug, importClientRequestId: 'r4b2-import-b', playerCharacter: true },
        },
      } as never, registry)
    } catch (error) {
      reducerMessage = String(error)
    }
  }
  check('reducer names the exact one-player-character guard',
    reducerMessage.includes('world-reducer-player-character-already-exists'))

  // ── 路径②：旧卷无标记导入不是玩家角色 → 随后玩家角色导入成功 ─────────────
  const legacyWorldId = brandedId<'WorldId'>('world-r4b2-legacy') as WorldId
  const legacyAdapter = createInMemoryWorldAdapter({ worldId: legacyWorldId, worldStartTime: worldTime, registry })
  const legacyIndex = (): PreviewPersonAliasIndex => derivePreviewPersonAliases(legacyAdapter.readLedger().events)
  const legacyHead = async () => {
    const aggregate = await legacyAdapter.queries.read(legacyWorldId)
    if (!aggregate) throw new Error('r4b2-contract-legacy-aggregate-missing')
    return aggregate.streamHead
  }
  await initializeWorldThroughPorts(bootstrapFor(legacyWorldId), legacyAdapter)

  const legacySource = { previewWorldId: 'world:preview-old', slug: 'gentry-old' }
  const legacyPerson = draftPerson(legacySource.slug)
  const legacyImport = await importPreviewPersonOnce({
    commands: legacyAdapter.commands,
    worldId: legacyWorldId,
    worldTime,
    expectedHead: await legacyHead(),
    actor: 'player',
    person: legacyPerson,
    source: legacySource,
    importClientRequestId: 'r4b2-import-legacy',
    index: legacyIndex(),
    // 刻意不传 playerCharacter：兼容 R4 既有导入形状。
  })
  const legacyAggregate = await legacyAdapter.queries.read(legacyWorldId)
  const legacyOrigin = legacyAdapter.readLedger().events
    .filter(event => event.kind === 'person.created')
    .map(event => (event.payload as { origin?: Record<string, unknown> }).origin)
    .find(origin => origin?.kind === 'preview-imported')
  check('legacy import without marker stays a non-player person (no schema/record migration)',
    legacyImport.status === 'imported'
    && legacyAggregate?.playerPersonId === null
    && legacyOrigin?.kind === 'preview-imported'
    && !('playerCharacter' in (legacyOrigin ?? {})))

  const roleSource = { previewWorldId: 'world:preview-old', slug: 'player-role-new' }
  const rolePerson = draftPerson(roleSource.slug)
  const roleImport = await importPreviewPersonOnce({
    commands: legacyAdapter.commands,
    worldId: legacyWorldId,
    worldTime,
    expectedHead: await legacyHead(),
    actor: 'player',
    person: rolePerson,
    source: roleSource,
    importClientRequestId: 'r4b2-import-role',
    index: legacyIndex(),
    playerCharacter: true,
  })
  const roleAggregate = await legacyAdapter.queries.read(legacyWorldId)
  check('a marked player role import still succeeds alongside a legacy unmarked person',
    roleImport.status === 'imported' && roleAggregate?.playerPersonId === rolePerson.id)

  // ── 领域守卫：冻结 schema 拒 playerCharacter:false 与多余键 ────────────────
  const validate = registry.schemas.find(schema => schema.kind === 'person.created')?.validate
  const basePerson = draftPerson('schema-probe')
  const malformed = (origin: unknown) => validate?.({
    person: basePerson,
    origin,
  } as never) ?? false
  const coordinate = { previewWorldId: 'w', slug: 's', importClientRequestId: 'r' }
  check('frozen schema rejects playerCharacter:false',
    !malformed({ kind: 'preview-imported', ...coordinate, playerCharacter: false }))
  check('frozen schema rejects unknown extra key',
    !malformed({ kind: 'preview-imported', ...coordinate, playerCharacter: true, extra: 1 }))
  check('frozen schema accepts legacy unmarked origin and true-marked origin',
    malformed({ kind: 'preview-imported', ...coordinate })
    && malformed({ kind: 'preview-imported', ...coordinate, playerCharacter: true }))

  console.log(`R4-B2 player-character contract: ${passed} passed, ${failed} failed`)
  if (failed > 0) process.exitCode = 1
}

main().catch(error => {
  console.error('R4-B2 player-character contract crashed:', error)
  process.exitCode = 1
})
