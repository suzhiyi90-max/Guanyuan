/**
 * R4-B / C-R4 — 预览→正式「一次性显式导入」编排契约（无浏览器、纯账本）。
 *
 * 覆盖裁定（docs/reviews/P1-R4落点与Q17命名对应裁定-v1.0.md + 台账 R4-B 登记）：
 * - 导入仍走既有 `person.created`（origin=preview-imported），回滚走既有回滚 kind；
 * - 编排层只做前置决策与命令组装，不写聚合、不改索引、不缓存映射；
 * - 「一次性」= 同一 slug 有生效别名时拒绝再导入（须先回滚）+ requestId 不得跨人复用；
 * - 重复提交仍由命令层幂等表兜底（duplicate + 原 eventId，head 不变）。
 *
 * 只跑两条真实用户路径：
 *   ① 导入一人 → 同卷再导入被拒 → 同请求重试返回原结果；
 *   ② 回滚该次导入 → 同一人再导入得新 PersonId、旧别名保留。
 */
import {
  brandedId,
  field,
  type PersonId,
  type WorldId,
} from '../src/domain'
import {
  activePreviewPersonAlias,
  createInMemoryWorldAdapter,
  createWorldDomainEventRegistry,
  derivePreviewPersonAliases,
  importPreviewPersonOnce,
  initializeWorldThroughPorts,
  planPreviewPersonImport,
  rollbackPreviewPersonImport,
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

const worldId = brandedId<'WorldId'>('world-r4b-import-orchestration') as WorldId
const worldTime = { day: 1, period: '晨' } as const
const previewSource = { previewWorldId: 'world:preview-yongji', slug: 'gentry-a' }

const bootstrap: WorldBootstrapRequest = {
  worldId,
  seed: 'r4b-import-orchestration-seed',
  scenarioPackId: 'scenario:r4b-contract',
  rulesetVersion: 'ruleset-r4b-1',
  contentPackVersion: 'content-r4b-1',
  worldTime,
  locationCode: 'pei-county',
  roleSlots: [{ roleCode: 'county-runner', tier: 'county', minCount: 1, maxCount: 1 }],
  namePool: { surnames: ['王', '李'], givenNames: ['守仁', '文远'] },
  historicalMinisters: [],
}

let sequence = 0
function draftPerson(slug: string): PersonCreationData {
  sequence += 1
  return {
    id: brandedId<'PersonId'>(`person:r4b:imported:${sequence}`),
    displayName: `导入人物${sequence}`,
    birth: field.unknown,
    capability: brandedId<'CapabilityRef'>(`cap:r4b:${slug}:${sequence}`),
    stateDomains: {
      body: brandedId<'BodyScopeRef'>(`body:r4b:${slug}:${sequence}`),
      mind: brandedId<'MindScopeRef'>(`mind:r4b:${slug}:${sequence}`),
      knowledge: brandedId<'KnowledgeScopeId'>(`knowledge:r4b:${slug}:${sequence}`),
      goals: [],
      scheduleScope: brandedId<'ScheduleScopeId'>(`schedule:r4b:${slug}:${sequence}`),
      economy: brandedId<'EconomyScopeId'>(`economy:r4b:${slug}:${sequence}`),
      location: brandedId<'LocationStateRef'>(`location:r4b:${slug}:${sequence}`),
    },
    history: brandedId<'LifeHistoryRef'>(`history:r4b:${slug}:${sequence}`),
  }
}

async function main(): Promise<void> {
  const registry = createWorldDomainEventRegistry()
  const adapter = createInMemoryWorldAdapter({ worldId, worldStartTime: worldTime, registry })
  const index = (): PreviewPersonAliasIndex => derivePreviewPersonAliases(adapter.readLedger().events)
  const head = async () => {
    const aggregate = await adapter.queries.read(worldId)
    if (!aggregate) throw new Error('r4b-contract-aggregate-missing')
    return aggregate.streamHead
  }
  const initialize = await initializeWorldThroughPorts(bootstrap, adapter)
  check('world bootstraps before any import', initialize.status === 'ready')

  // ── 路径①：导入一人 → 同卷再导入被拒 → 同请求重试返回原结果 ─────────────
  const first = draftPerson(previewSource.slug)
  const emptyIndex = index()
  const plan = planPreviewPersonImport({
    index: emptyIndex,
    source: previewSource,
    importClientRequestId: 'r4b-import-1',
  })
  check('plan allows the first explicit import of an untouched preview person', plan.decision === 'fresh')

  const imported = await importPreviewPersonOnce({
    commands: adapter.commands,
    worldId,
    worldTime,
    expectedHead: await head(),
    actor: 'player',
    person: first,
    source: previewSource,
    importClientRequestId: 'r4b-import-1',
    index: emptyIndex,
  })
  if (imported.status !== 'imported') console.error('import diagnostic:', JSON.stringify(imported))
  const afterImportHead = adapter.readLedger().head
  const afterImport = index()
  check('import commits once and the ledger derives one active alias for that source',
    imported.status === 'imported'
    && afterImport.aliases.length === 1
    && afterImport.aliases[0]?.status === 'imported'
    && afterImport.aliases[0]?.person === first.id
    && afterImport.aliases[0]?.importEvent === imported.eventId
    && afterImport.issues.length === 0)

  const secondAttempt = await importPreviewPersonOnce({
    commands: adapter.commands,
    worldId,
    worldTime,
    expectedHead: await head(),
    actor: 'player',
    person: draftPerson(previewSource.slug),
    source: previewSource,
    importClientRequestId: 'r4b-import-2',
    index: afterImport,
  })
  check('a second import of the same preview person is blocked before any command is sent',
    secondAttempt.status === 'blocked'
    && secondAttempt.reason === 'preview-import-already-active'
    && secondAttempt.alias?.person === first.id
    && adapter.readLedger().head === afterImportHead
    && index().aliases.length === 1)

  const retried = await importPreviewPersonOnce({
    commands: adapter.commands,
    worldId,
    worldTime,
    expectedHead: await head(),
    actor: 'player',
    person: first,
    source: previewSource,
    importClientRequestId: 'r4b-import-1',
    index: emptyIndex,
  })
  check('retrying the same import request returns the original event and leaves the head unchanged',
    retried.status === 'duplicate'
    && retried.eventId === (imported.status === 'imported' ? imported.eventId : null)
    && adapter.readLedger().head === afterImportHead)

  // ── 路径②：回滚 → 同一人再导入得新 PersonId、旧别名保留 ─────────────────
  const rollback = await rollbackPreviewPersonImport({
    commands: adapter.commands,
    worldId,
    worldTime,
    expectedHead: await head(),
    actor: 'player',
    source: previewSource,
    reason: '预览卷重开，撤销本次导入',
    clientRequestId: 'r4b-rollback-1',
    index: afterImport,
  })
  if (rollback.status !== 'rolled-back') console.error('rollback diagnostic:', JSON.stringify(rollback))
  const afterRollback = index()
  check('rollback marks the active alias rolled_back with reason and keeps the audit row',
    rollback.status === 'rolled-back'
    && afterRollback.aliases.length === 1
    && afterRollback.aliases[0]?.status === 'rolled_back'
    && afterRollback.aliases[0]?.rolledBackBy === rollback.eventId
    && afterRollback.aliases[0]?.rolledBackReason === '预览卷重开，撤销本次导入'
    && activePreviewPersonAlias(afterRollback, previewSource.previewWorldId, previewSource.slug) === null)

  const reimportPlan = planPreviewPersonImport({
    index: afterRollback,
    source: previewSource,
    importClientRequestId: 'r4b-import-3',
  })
  check('after rollback the same preview person may be imported again', reimportPlan.decision === 'fresh')

  const second = draftPerson(previewSource.slug)
  const reimported = await importPreviewPersonOnce({
    commands: adapter.commands,
    worldId,
    worldTime,
    expectedHead: await head(),
    actor: 'player',
    person: second,
    source: previewSource,
    importClientRequestId: 'r4b-import-3',
    index: afterRollback,
  })
  const afterReimport = index()
  check('re-import allocates a new PersonId and keeps the rolled_back alias as audit',
    reimported.status === 'imported'
    && afterReimport.aliases.length === 2
    && activePreviewPersonAlias(afterReimport, previewSource.previewWorldId, previewSource.slug)?.person === second.id
    && afterReimport.aliases.some(item => item.status === 'rolled_back' && item.person === first.id)
    && afterReimport.issues.length === 0)

  // ── 边界：串号、空理由、未知来源（均在编排层拦下，不发命令） ──────────────
  const reusedRequest = await importPreviewPersonOnce({
    commands: adapter.commands,
    worldId,
    worldTime,
    expectedHead: await head(),
    actor: 'player',
    person: draftPerson('gentry-b'),
    source: { previewWorldId: 'world:preview-yongji', slug: 'gentry-b' },
    importClientRequestId: 'r4b-import-1',
    index: afterReimport,
  })
  check('reusing an import request id for a different preview person is blocked',
    reusedRequest.status === 'blocked' && reusedRequest.reason === 'preview-import-request-id-reused')

  const emptyReason = await rollbackPreviewPersonImport({
    commands: adapter.commands,
    worldId,
    worldTime,
    expectedHead: await head(),
    actor: 'player',
    source: previewSource,
    reason: '   ',
    clientRequestId: 'r4b-rollback-blank',
    index: afterReimport,
  })
  check('rollback without a reason is blocked by the shell, not by the schema',
    emptyReason.status === 'blocked' && emptyReason.reason === 'preview-import-rollback-reason-empty')

  const unknownSource = await rollbackPreviewPersonImport({
    commands: adapter.commands,
    worldId,
    worldTime,
    expectedHead: await head(),
    actor: 'player',
    source: { previewWorldId: 'world:preview-yongji', slug: 'gentry-never-imported' },
    reason: '未导入过的来源',
    clientRequestId: 'r4b-rollback-unknown',
    index: afterReimport,
  })
  check('rollback of a never-imported source is blocked instead of inventing an audit row',
    unknownSource.status === 'blocked' && unknownSource.reason === 'preview-import-alias-not-active')

  const headBeforeRetry = adapter.readLedger().head
  const staleRetry = await rollbackPreviewPersonImport({
    commands: adapter.commands,
    worldId,
    worldTime,
    expectedHead: await head(),
    actor: 'player',
    source: previewSource,
    reason: '预览卷重开，撤销本次导入',
    clientRequestId: 'r4b-rollback-1',
    index: afterImport,
  })
  check('retrying a rollback request is idempotent at the command layer',
    staleRetry.status === 'rolled-back' && adapter.readLedger().head === headBeforeRetry)

  // 源码守卫：编排层不得自带写通道
  const sourceText = await import('node:fs').then(fs => fs.readFileSync('src/application/world/preview-person-import.ts', 'utf8'))
  check('orchestration module owns no ledger/reducer write path',
    !sourceText.includes('appendLedgerEvent(')
    && !sourceText.includes('reduceWorldDomainEvent(')
    && !sourceText.includes('.readLedger(')
    && !sourceText.includes('createWorldAdapter(')
    && sourceText.includes('commands.submit('))

  console.log(`R4-B import orchestration contract: ${passed} passed, ${failed} failed`)
  if (failed > 0) process.exitCode = 1
}

main().catch(error => {
  console.error(error)
  process.exitCode = 1
})
