/**
 * R4 / C-R4 — 预览→正式单向导入与回滚的领域契约（无浏览器、纯账本）。
 *
 * 覆盖裁定（docs/reviews/P1-R4落点与Q17命名对应裁定-v1.0.md）：
 * - 导入走既有 `person.created`，来源为 `PersonOrigin.preview-imported`；
 * - 映射从该 origin 分支只读派生，不进聚合、不做第二权威；
 * - 仅新增一个回滚 kind `person.import.rolled_back`，按 C-R3 在目录新版本登记；
 * - 回滚追加、审计保留、不删 Person 与历史事件；同一 slug 再导入分配新 PersonId。
 */
import {
  brandedId,
  field,
  type EventId,
  type PersonId,
  type WorldId,
  type WorldTime,
} from '../src/domain'
import {
  activePreviewPersonAlias,
  createInMemoryWorldAdapter,
  createPersonCreatedEventInput,
  createPersonImportRolledBackEventInput,
  createWorldDomainEventRegistry,
  derivePreviewPersonAliases,
  initializeWorldThroughPorts,
  toLedgerEventInput,
} from '../src/application'
import { reduceWorldDomainEvent } from '../src/application/world/reducer'
import type { PersonCreationData, WorldBootstrapRequest } from '../src/application'

let passed = 0
let failed = 0
function check(name: string, condition: boolean): void {
  if (condition) passed += 1
  else {
    failed += 1
    console.error(`FAIL ${name}`)
  }
}

const worldId = brandedId<'WorldId'>('world-r4-preview-import-contract') as WorldId
const worldTime = { day: 1, period: '晨' } as const
const seed = 'r4-preview-import-seed'

const bootstrap: WorldBootstrapRequest = {
  worldId,
  seed,
  scenarioPackId: 'scenario:r4-contract',
  rulesetVersion: 'ruleset-r4-1',
  contentPackVersion: 'content-r4-1',
  worldTime,
  locationCode: 'pei-county',
  roleSlots: [{ roleCode: 'county-runner', tier: 'county', minCount: 1, maxCount: 1 }],
  namePool: { surnames: ['王', '李'], givenNames: ['守仁', '文远'] },
  historicalMinisters: [{
    personId: brandedId<'PersonId'>('person:historical:r4-minister'),
    displayName: '测试名臣',
    category: 'famous-minister',
    evidenceStatus: 'verified',
    evidenceRefs: ['source:test:r4-minister'],
    validFrom: worldTime,
    validThrough: null,
    scope: { kind: 'world' },
  }],
}

let sequence = 0
function importedPerson(slug: string, personId: string): PersonCreationData {
  sequence += 1
  return {
    id: brandedId<'PersonId'>(personId),
    displayName: `导入人物${sequence}`,
    birth: field.unknown,
    capability: brandedId<'CapabilityRef'>(`cap:r4:${slug}:${sequence}`),
    stateDomains: {
      body: brandedId<'BodyScopeRef'>(`body:r4:${slug}:${sequence}`),
      mind: brandedId<'MindScopeRef'>(`mind:r4:${slug}:${sequence}`),
      knowledge: brandedId<'KnowledgeScopeId'>(`knowledge:r4:${slug}:${sequence}`),
      goals: [],
      scheduleScope: brandedId<'ScheduleScopeId'>(`schedule:r4:${slug}:${sequence}`),
      economy: brandedId<'EconomyScopeId'>(`economy:r4:${slug}:${sequence}`),
      location: brandedId<'LocationStateRef'>(`location:r4:${slug}:${sequence}`),
    },
    history: brandedId<'LifeHistoryRef'>(`history:r4:${slug}:${sequence}`),
  }
}

const previewOrigin = (slug: string, clientRequestId: string) => ({
  kind: 'preview-imported' as const,
  previewWorldId: 'world:preview-yongji',
  slug,
  importClientRequestId: clientRequestId,
})

async function main(): Promise<void> {
  const registry = createWorldDomainEventRegistry()
  const registeredKinds = registry.schemas.map(schema => schema.kind)
  check('catalog stays frozen with rollback kind after C-BIZ registration',
    registry.registryVersion === '1.6.0'
    && registry.frozen
    && registeredKinds.includes('person.import.rolled_back')
    && registeredKinds.length === 35)

  const adapter = createInMemoryWorldAdapter({ worldId, worldStartTime: worldTime, registry })
  const streamHead = async () => {
    const aggregate = await adapter.queries.read(worldId)
    if (!aggregate) throw new Error('r4-contract-aggregate-missing')
    return aggregate.streamHead
  }
  const initialized = await initializeWorldThroughPorts(bootstrap, adapter)
  if (initialized.status !== 'ready') console.error('bootstrap diagnostic:', JSON.stringify(initialized))
  check('world bootstraps before any import command', initialized.status === 'ready')

  // ── 路径①：导入 → 映射派生 ───────────────────────────────────────────
  const person = importedPerson('gentry-a', 'person:r4:imported:1')
  const importInput = toLedgerEventInput(createPersonCreatedEventInput(person, previewOrigin('gentry-a', 'r4-import-1'), {
    actor: 'player',
    source: 'player-command',
    requestWorldTime: worldTime,
    clientRequestId: 'r4-import-1',
  }))
  const imported = await adapter.commands.submit({
    worldId,
    clientRequestId: importInput.clientRequestId,
    actor: 'player',
    source: 'player-command',
    intentKind: 'person.create',
    requestedAt: worldTime,
    expectedHead: await streamHead(),
    payload: importInput.payload,
  })
  if (imported.status !== 'committed') console.error('import diagnostic:', JSON.stringify(imported), JSON.stringify(adapter.readLedger().head))
  check('import commits through the existing person.created command', imported.status === 'committed')

  const afterImportHead = adapter.readLedger().head
  const indexAfterImport = derivePreviewPersonAliases(adapter.readLedger().events)
  check('alias index derives exactly one imported alias from the ledger',
    indexAfterImport.aliases.length === 1
    && indexAfterImport.issues.length === 0
    && indexAfterImport.aliases[0]?.status === 'imported'
    && indexAfterImport.aliases[0]?.person === person.id
    && indexAfterImport.aliases[0]?.importEvent === imported.eventId
    && indexAfterImport.aliases[0]?.previewWorldId === 'world:preview-yongji')
  check('no preview-side id is persisted as a person id',
    !JSON.stringify(adapter.readLedger().events).includes('"slug":"gentry-a","personId"'))

  const retried = await adapter.commands.submit({
    worldId,
    clientRequestId: 'r4-import-1',
    actor: 'player',
    source: 'player-command',
    intentKind: 'person.create',
    requestedAt: worldTime,
    expectedHead: await streamHead(),
    payload: importInput.payload,
  })
  check('same importClientRequestId retry returns the original result (C-R5 idempotency)',
    retried.status === 'duplicate' && retried.eventId === imported.eventId
    && adapter.readLedger().head === afterImportHead)

  // ── 路径②：回滚 → 审计保留、再导入得新 PersonId ──────────────────────
  const rollbackInput = toLedgerEventInput(createPersonImportRolledBackEventInput(
    person.id,
    imported.eventId,
    '预览卷重开，撤销本次导入',
    { actor: 'player', source: 'player-command', requestWorldTime: worldTime, clientRequestId: 'r4-rollback-1' },
  ))
  const rolledBack = await adapter.commands.submit({
    worldId,
    clientRequestId: 'r4-rollback-1',
    actor: 'player',
    source: 'player-command',
    intentKind: 'person.import.rollback',
    requestedAt: worldTime,
    expectedHead: await streamHead(),
    payload: rollbackInput.payload,
  })
  check('rollback commits as one append-only governance fact', rolledBack.status === 'committed')

  const afterRollback = derivePreviewPersonAliases(adapter.readLedger().events)
  const rollbackAlias = afterRollback.aliases[0]!
  check('rollback marks the alias rolled_back without deleting audit',
    afterRollback.aliases.length === 1
    && rollbackAlias.status === 'rolled_back'
    && rollbackAlias.rolledBackBy === rolledBack.eventId
    && rollbackAlias.rolledBackReason === '预览卷重开，撤销本次导入'
    && afterRollback.issues.length === 0)
  check('rolled_back alias is no longer resolvable as active', activePreviewPersonAlias(afterRollback, 'world:preview-yongji', 'gentry-a') === null)
  check('rollback keeps the person in the aggregate (no cascade delete)',
    (await adapter.queries.read(worldId))?.persons.some(item => item.id === person.id) === true)

  const secondPerson = importedPerson('gentry-a', 'person:r4:imported:2')
  const secondImport = toLedgerEventInput(createPersonCreatedEventInput(secondPerson, previewOrigin('gentry-a', 'r4-import-2'), {
    actor: 'player',
    source: 'player-command',
    requestWorldTime: worldTime,
    clientRequestId: 'r4-import-2',
  }))
  await adapter.commands.submit({
    worldId,
    clientRequestId: 'r4-import-2',
    actor: 'player',
    source: 'player-command',
    intentKind: 'person.create',
    requestedAt: worldTime,
    expectedHead: await streamHead(),
    payload: secondImport.payload,
  })
  const afterReimport = derivePreviewPersonAliases(adapter.readLedger().events)
  check('same slug re-import allocates a new PersonId and keeps the old alias',
    afterReimport.aliases.length === 2
    && afterReimport.aliases.filter(item => item.status === 'imported').length === 1
    && activePreviewPersonAlias(afterReimport, 'world:preview-yongji', 'gentry-a')?.person === secondPerson.id
    && afterReimport.issues.length === 0)

  // ── 边界：不可回滚非导入来源、重复回滚与非法 payload ──────────────────
  const seededPerson = (await adapter.queries.read(worldId))?.personOrigins
    .find(item => item.origin.kind === 'seeded-random')
  const notImported = await adapter.commands.submit({
    worldId,
    clientRequestId: 'r4-rollback-non-imported',
    actor: 'player',
    source: 'player-command',
    intentKind: 'person.import.rollback',
    requestedAt: worldTime,
    expectedHead: await streamHead(),
    payload: {
      person: seededPerson?.person ?? brandedId<'PersonId'>('person:missing'),
      importEvent: imported.eventId,
      reason: '不应被接受',
    } as never,
  })
  check('rolling back a non-imported person is rejected at commit time',
    notImported.status === 'rejected' && notImported.reason.startsWith('world-replay-replay-reducer-failed'))
  const ledgerEvents = adapter.readLedger().events
  const lastEvent = ledgerEvents[ledgerEvents.length - 1]!
  let reducerMessage = ''
  try {
    reduceWorldDomainEvent(await adapter.queries.read(worldId) as never, {
      ...lastEvent,
      seq: lastEvent.seq + 1,
      id: brandedId<'EventId'>(`evt:${worldId}:${lastEvent.seq + 1}`) as EventId,
      kind: 'person.import.rolled_back',
      payload: { person: seededPerson?.person ?? person.id, importEvent: imported.eventId, reason: '直接调用' },
    } as never, registry)
  } catch (error) {
    reducerMessage = String(error)
  }
  check('reducer names the exact guard for non-imported rollback',
    reducerMessage.includes('world-reducer-rollback-person-not-imported'))

  const blankReason = await adapter.commands.submit({
    worldId,
    clientRequestId: 'r4-rollback-blank-reason',
    actor: 'player',
    source: 'player-command',
    intentKind: 'person.import.rollback',
    requestedAt: worldTime,
    expectedHead: await streamHead(),
    payload: { person: secondPerson.id, importEvent: imported.eventId, reason: '' } as never,
  })
  check('empty rollback reason is rejected by the frozen schema before commit',
    blankReason.status === 'rejected'
    && blankReason.reason.startsWith('world-command-payload-payload-invalid:person.import.rolled_back'))

  // 重复回滚：聚合层无可离线判定的状态，故由派生索引显式报 issue（不静默）
  const duplicateInput = toLedgerEventInput(createPersonImportRolledBackEventInput(
    person.id, imported.eventId, '重复回滚测试',
    { actor: 'player', source: 'player-command', requestWorldTime: worldTime, clientRequestId: 'r4-rollback-dup' },
  ))
  const duplicate = await adapter.commands.submit({
    worldId,
    clientRequestId: 'r4-rollback-dup',
    actor: 'player',
    source: 'player-command',
    intentKind: 'person.import.rollback',
    requestedAt: worldTime,
    expectedHead: await streamHead(),
    payload: duplicateInput.payload,
  })
  const afterDuplicate = derivePreviewPersonAliases(adapter.readLedger().events)
  check('duplicate rollback is surfaced as an explicit index issue, not swallowed',
    duplicate.status === 'committed'
    && afterDuplicate.issues.includes(`duplicate-rollback:${imported.eventId}`)
    && afterDuplicate.aliases[0]?.rolledBackReason === '预览卷重开，撤销本次导入')

  // 回滚事件未落到映射外的 target：issue 显式
  const orphan = derivePreviewPersonAliases([
    ...adapter.readLedger().events,
    {
      ...adapter.readLedger().events[0]!,
      seq: 99,
      id: brandedId<'EventId'>('evt:orphan:99') as EventId,
      kind: 'person.import.rolled_back' as const,
      payload: { person: person.id, importEvent: brandedId<'EventId'>('evt:missing:1') as EventId, reason: '孤儿回滚' },
      committedAt: worldTime as WorldTime,
    },
  ])
  check('rollback pointing at an unknown import is reported as an issue',
    orphan.issues.some(issue => issue.startsWith('rollback-target-missing:')))

  console.log(`R4 preview-import contract: ${passed} passed, ${failed} failed`)
  if (failed > 0) process.exitCode = 1
}

main().catch(error => {
  console.error(error)
  process.exitCode = 1
})
