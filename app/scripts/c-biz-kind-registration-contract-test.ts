/**
 * C-BIZ / P7b — 正式卷首批三 kind 的冻结登记与只读回放契约。
 *
 * 两条真实命令路径（内存账本适配器，非手搓账本）：
 *   ① 案头签发详文 → 批（准）→ 回放投影状态/版本一致，聚合形状未变；
 *   ② 账房报部二选一 → 重复/非法来源/非法选项均被拒且账本零写入。
 * 另含目录冻结、allowedSources、领域投影零写入与冻结断言。
 */
import { brandedId, field, type JsonValue } from '../src/domain'
import {
  createInMemoryWorldAdapter,
  createWorldDomainEventRegistry,
  initializeWorldThroughPorts,
  type WorldBootstrapRequest,
} from '../src/application'
import {
  rebuildDocumentProjection,
  type Document,
  type LedgerReportChoice,
} from '../src/domain/world/document'
import { C_BIZ_EVENT_SOURCES } from '../src/application/world/event-catalog'
import type { WorldTime } from '../src/domain'

let passed = 0
let failed = 0
function check(name: string, condition: boolean): void {
  if (condition) passed += 1
  else {
    failed += 1
    console.error(`FAIL ${name}`)
  }
}

const worldTime: WorldTime = { day: 1, period: '晨' as const }
const now: WorldTime = { day: 1, period: '晨' as const }
function bootstrapFor(worldId: ReturnType<typeof makeWorldId>): WorldBootstrapRequest {
  return {
    worldId,
    seed: `c-biz-${String(worldId)}-seed`,
    scenarioPackId: 'scenario:c-biz-contract',
    rulesetVersion: 'ruleset-c-biz-1',
    contentPackVersion: 'content-c-biz-1',
    worldTime,
    locationCode: 'pei-county',
    roleSlots: [{ roleCode: 'county-runner', tier: 'county', minCount: 1, maxCount: 1 }],
    namePool: { surnames: ['王', '李'], givenNames: ['守仁', '文远'] },
    historicalMinisters: [],
  }
}
function makeWorldId(slug: string) {
  return brandedId<'WorldId'>(`world-c-biz-${slug}`)
}

function draftDocument(id: string, kind: Document['kind'] = 'xiangwen'): Document {
  return {
    id: brandedId<'DocumentId'>(id),
    kind,
    issuer: brandedId<'PersonId'>('person:issuer'),
    holder: brandedId<'PersonId'>('person:holder'),
    copyOf: field.unknown,
    version: 1,
    subjectRefs: [],
    visibility: { observer: 'player', level: 'contact' },
    status: 'issued',
  }
}

async function main(): Promise<void> {
  const registry = createWorldDomainEventRegistry()
  check('catalog frozen at 1.7.0 with C-BIZ, PlayerGoal and exam kinds',
    registry.frozen
    && registry.registryVersion === '1.7.0'
    && registry.schemas.length === 38
    && ['document.issued', 'document.transitioned', 'ledger.reported', 'player.goal.chosen']
      .every(kind => registry.schemas.some(schema => schema.kind === kind)))
  check('allowedSources are registered and narrow',
    C_BIZ_EVENT_SOURCES['document.issued'].join(',') === 'rule,player-command'
    && C_BIZ_EVENT_SOURCES['document.transitioned'].join(',') === 'rule,player-command'
    && C_BIZ_EVENT_SOURCES['ledger.reported'].join(',') === 'player-command')

  // ── 路径①：签发详文 → 批 → 只读回放 ─────────────────────────────────────
  const worldId = makeWorldId('document-chain')
  const adapter = createInMemoryWorldAdapter({ worldId, worldStartTime: worldTime, registry })
  const aggregateRead = async () => {
    const aggregate = await adapter.queries.read(worldId)
    if (!aggregate) throw new Error('c-biz-aggregate-missing')
    return aggregate
  }
  const boot = await initializeWorldThroughPorts(bootstrapFor(worldId), adapter)
  check('path ① world bootstraps', boot.status === 'ready')

  const document = draftDocument('doc:xiangwen-1')
  const issued = await adapter.commands.submit({
    worldId,
    clientRequestId: 'c-biz:issue-1',
    actor: 'player',
    source: 'player-command',
    intentKind: 'document.issue',
    requestedAt: worldTime,
    expectedHead: (await aggregateRead()).streamHead,
    payload: { document } as unknown as JsonValue,
  })
  if (!('eventId' in issued)) console.error('issue diagnostic:', JSON.stringify(issued))
  check('path ① formal document issued through command port', 'eventId' in issued)

  const transitioned = await adapter.commands.submit({
    worldId,
    clientRequestId: 'c-biz:transition-1',
    actor: 'player',
    source: 'player-command',
    intentKind: 'document.transition',
    requestedAt: worldTime,
    expectedHead: (await aggregateRead()).streamHead,
    payload: {
      documentId: document.id,
      action: 'endorsed',
      actor: 'person:magistrate',
      at: now,
      note: field.value('照准'),
    } as unknown as JsonValue,
  })
  if (!('eventId' in transitioned)) console.error('transition diagnostic:', JSON.stringify(transitioned))
  check('path ① endorsement committed with incrementing version', 'eventId' in transitioned)

  const events = adapter.readLedger().events
  const committedEnvelope = events.find(event => event.kind === 'document.issued')
  check('committed events carry the current frozen 1.7.0 catalog version',
    committedEnvelope?.registryVersion === '1.7.0' && committedEnvelope.schemaVersion === 1)
  const before = JSON.stringify(events)
  const projection = rebuildDocumentProjection(events)
  const replay = rebuildDocumentProjection(adapter.readLedger().events)
  check('path ① replay rebuilds one endorsed document with one transition',
    projection.documents.length === 1
    && projection.documents[0]?.status === 'endorsed'
    && projection.documents[0]?.version === 2
    && projection.transitions.length === 1
    && projection.transitions[0]?.action === 'endorsed'
    && projection.issues.length === 0
    && JSON.stringify(replay) === JSON.stringify(projection))
  check('projection is frozen and rewrites no ledger event',
    Object.isFrozen(projection) && Object.isFrozen(projection.documents)
    && JSON.stringify(events) === before)
  const aggregate = await aggregateRead()
  const headAfterChain = adapter.readLedger().head
  check('aggregate shape unchanged by C-BIZ events',
    !Object.hasOwn(aggregate, 'documents')
    && !Object.hasOwn(aggregate, 'reports')
    && aggregate.streamHead.kind === 'event'
    && aggregate.streamHead.seq === headAfterChain)

  const unknownDocument = await adapter.commands.submit({
    worldId,
    clientRequestId: 'c-biz:transition-unknown',
    actor: 'player',
    source: 'player-command',
    intentKind: 'document.transition',
    requestedAt: worldTime,
    expectedHead: aggregate.streamHead,
    payload: {
      documentId: 'doc:never-issued',
      action: 'sealed',
      actor: 'person:magistrate',
      at: now,
      note: field.unknown,
    } as unknown as JsonValue,
  })
  check('transition on an unissued document rejected with zero ledger write',
    'status' in unknownDocument && unknownDocument.status === 'rejected'
    && unknownDocument.reason === 'world-command-document-transition-unknown'
    && adapter.readLedger().head === headAfterChain)

  const disabledKind = await adapter.commands.submit({
    worldId,
    clientRequestId: 'c-biz:disabled-kind',
    actor: 'player',
    source: 'player-command',
    intentKind: 'document.issue',
    requestedAt: worldTime,
    expectedHead: aggregate.streamHead,
    payload: { document: draftDocument('doc:bingtie-1', 'bingtie') } as unknown as JsonValue,
  })
  check('disabled document kind rejected by catalog gate',
    'status' in disabledKind && disabledKind.status === 'rejected'
    && disabledKind.reason === 'world-command-document-kind-disabled')

  // 首次签发必须能被只读投影承接；不能让命令成功后只留下 projection issue。
  for (const [index, status] of (['endorsed', 'rejected', 'sealed', 'filed'] as const).entries()) {
    const beforeInvalidIssue = adapter.readLedger().head
    const invalid = await adapter.commands.submit({
      worldId,
      clientRequestId: `c-biz:invalid-initial-status-${index + 1}`,
      actor: 'player',
      source: 'player-command',
      intentKind: 'document.issue',
      requestedAt: worldTime,
      expectedHead: (await aggregateRead()).streamHead,
      payload: { document: { ...draftDocument(`doc:invalid-initial-${index + 1}`), status } } as unknown as JsonValue,
    })
    check(`initial issue cannot claim ${status} before any transition`,
      'status' in invalid && invalid.status === 'rejected'
      && invalid.reason === 'world-command-document-issue-status-requires-issued'
      && adapter.readLedger().head === beforeInvalidIssue)
  }
  const corrected = await adapter.commands.submit({
    worldId,
    clientRequestId: 'c-biz:invalid-initial-status-1',
    actor: 'player',
    source: 'player-command',
    intentKind: 'document.issue',
    requestedAt: worldTime,
    expectedHead: (await aggregateRead()).streamHead,
    payload: { document: draftDocument('doc:invalid-initial-1') } as unknown as JsonValue,
  })
  check('rejected issue can be corrected with the same request id',
    'eventId' in corrected
    && rebuildDocumentProjection(adapter.readLedger().events).documents.some(item => item.id === 'doc:invalid-initial-1'))

  const legacyStart = { ...draftDocument('doc:initial-version-3'), version: 3 }
  const versionThree = await adapter.commands.submit({
    worldId,
    clientRequestId: 'c-biz:initial-version-3',
    actor: 'player',
    source: 'player-command',
    intentKind: 'document.issue',
    requestedAt: worldTime,
    expectedHead: (await aggregateRead()).streamHead,
    payload: { document: legacyStart } as unknown as JsonValue,
  })
  check('initial version >=1 remains accepted without forcing version 1',
    'eventId' in versionThree
    && rebuildDocumentProjection(adapter.readLedger().events).documents.some(item => item.id === legacyStart.id && item.version === 3))

  // 命令层不能只认文书存在：绕过 UI 的越序流转也必须在追加前拒绝。
  type TransitionAction = 'presented' | 'endorsed' | 'rejected' | 'sealed' | 'filed'
  const submitTransition = async (requestId: string, documentId: string, action: TransitionAction) => {
    const current = await aggregateRead()
    return adapter.commands.submit({
      worldId,
      clientRequestId: requestId,
      actor: 'player',
      source: 'player-command',
      intentKind: 'document.transition',
      requestedAt: worldTime,
      expectedHead: current.streamHead,
      payload: { documentId, action, actor: 'person:magistrate', at: now, note: field.unknown } as unknown as JsonValue,
    })
  }
  const invalidCases: ReadonlyArray<{
    readonly action: TransitionAction
    readonly setup: readonly TransitionAction[]
    readonly reason: string
  }> = [
    { action: 'sealed', setup: [], reason: 'world-command-document-seal-requires-endorsed' },
    { action: 'filed', setup: [], reason: 'world-command-document-file-requires-sealed' },
    { action: 'presented', setup: ['endorsed'], reason: 'world-command-document-present-requires-issued' },
    { action: 'endorsed', setup: ['endorsed'], reason: 'world-command-document-decision-requires-issued' },
    { action: 'filed', setup: ['endorsed'], reason: 'world-command-document-file-requires-sealed' },
    { action: 'presented', setup: ['rejected'], reason: 'world-command-document-present-requires-issued' },
    { action: 'sealed', setup: ['rejected'], reason: 'world-command-document-seal-requires-endorsed' },
    { action: 'endorsed', setup: ['endorsed', 'sealed'], reason: 'world-command-document-decision-requires-issued' },
    { action: 'filed', setup: ['endorsed', 'sealed', 'filed'], reason: 'world-command-document-file-requires-sealed' },
  ]
  for (const [index, item] of invalidCases.entries()) {
    const id = `doc:invalid-transition-${index + 1}`
    const issued = await adapter.commands.submit({
      worldId,
      clientRequestId: `c-biz:invalid-issue-${index + 1}`,
      actor: 'player',
      source: 'player-command',
      intentKind: 'document.issue',
      requestedAt: worldTime,
      expectedHead: (await aggregateRead()).streamHead,
      payload: { document: draftDocument(id) } as unknown as JsonValue,
    })
    check(`invalid transition setup ${index + 1} issued`, 'eventId' in issued)
    for (const [step, action] of item.setup.entries()) {
      const setup = await submitTransition(`c-biz:invalid-setup-${index + 1}-${step}`, id, action)
      check(`invalid transition setup ${index + 1}/${action}`, 'eventId' in setup)
    }
    const beforeInvalid = adapter.readLedger().head
    const rejected = await submitTransition(`c-biz:invalid-transition-${index + 1}`, id, item.action)
    check(`${item.setup.join('→') || 'issued'} cannot ${item.action} through command port`,
      'status' in rejected && rejected.status === 'rejected'
      && rejected.reason === item.reason
      && adapter.readLedger().head === beforeInvalid)
  }

  const futureDocument = draftDocument('doc:future-transition')
  const futureIssued = await adapter.commands.submit({
    worldId,
    clientRequestId: 'c-biz:future-time-issue',
    actor: 'player',
    source: 'player-command',
    intentKind: 'document.issue',
    requestedAt: worldTime,
    expectedHead: (await aggregateRead()).streamHead,
    payload: { document: futureDocument } as unknown as JsonValue,
  })
  check('future-time setup document issued', 'eventId' in futureIssued)
  const beforeFutureTransition = adapter.readLedger().head
  const futureTransition = await adapter.commands.submit({
    worldId,
    clientRequestId: 'c-biz:future-time-transition',
    actor: 'player',
    source: 'player-command',
    intentKind: 'document.transition',
    requestedAt: worldTime,
    expectedHead: (await aggregateRead()).streamHead,
    payload: {
      documentId: futureDocument.id,
      action: 'endorsed',
      actor: 'person:magistrate',
      at: { day: 1, period: '暮' },
      note: field.unknown,
    } as unknown as JsonValue,
  })
  check('transition cannot claim a future occurrence beyond request time',
    'status' in futureTransition && futureTransition.status === 'rejected'
    && futureTransition.reason === 'world-command-document-transition-time-after-request'
    && adapter.readLedger().head === beforeFutureTransition
    && rebuildDocumentProjection(adapter.readLedger().events).documents.find(item => item.id === futureDocument.id)?.status === 'issued')

  // C-R6 允许迟报/补录：时钟走到午后，仍可把晨时发生的批准补录入卷。
  const lateDocument = draftDocument('doc:late-transition')
  const lateIssued = await adapter.commands.submit({
    worldId,
    clientRequestId: 'c-biz:late-time-issue',
    actor: 'player',
    source: 'player-command',
    intentKind: 'document.issue',
    requestedAt: worldTime,
    expectedHead: (await aggregateRead()).streamHead,
    payload: { document: lateDocument } as unknown as JsonValue,
  })
  check('late-transition setup document issued', 'eventId' in lateIssued)
  const advanced = await adapter.commands.submit({
    worldId,
    clientRequestId: 'c-biz:advance-to-noon-for-late-transition',
    actor: 'player',
    source: 'player-command',
    intentKind: 'world.time.advance',
    requestedAt: worldTime,
    expectedHead: (await aggregateRead()).streamHead,
    payload: { from: worldTime, to: { day: 1, period: '午' } } as unknown as JsonValue,
  })
  check('clock advanced through the real command before late entry', 'eventId' in advanced)
  const lateTransition = await adapter.commands.submit({
    worldId,
    clientRequestId: 'c-biz:late-time-transition',
    actor: 'player',
    source: 'player-command',
    intentKind: 'document.transition',
    requestedAt: { day: 1, period: '午' },
    expectedHead: (await aggregateRead()).streamHead,
    payload: {
      documentId: lateDocument.id,
      action: 'endorsed',
      actor: 'person:magistrate',
      at: worldTime,
      note: field.unknown,
    } as unknown as JsonValue,
  })
  check('past occurrence remains valid for late entry under C-R6',
    'eventId' in lateTransition
    && rebuildDocumentProjection(adapter.readLedger().events).documents.find(item => item.id === lateDocument.id)?.status === 'endorsed')

  // ── 路径②：报部二选一 → 重复 / 非法来源 / 非法选项零写入 ─────────────────
  const reportWorldId = makeWorldId('ledger-report')
  const reportAdapter = createInMemoryWorldAdapter({ worldId: reportWorldId, worldStartTime: worldTime, registry })
  const reportAggregate = async () => {
    const value = await reportAdapter.queries.read(reportWorldId)
    if (!value) throw new Error('c-biz-report-aggregate-missing')
    return value
  }
  check('path ② world bootstraps', (await initializeWorldThroughPorts(bootstrapFor(reportWorldId), reportAdapter)).status === 'ready')
  // expectedHead 每次都读真实游标，避免把游标造态写进契约。
  async function submitRealReport(clientRequestId: string, choice: LedgerReportChoice | 'bogus', source: 'rule' | 'player-command') {
    return reportAdapter.commands.submit({
      worldId: reportWorldId,
      clientRequestId,
      actor: 'player',
      source,
      intentKind: 'ledger.report',
      requestedAt: worldTime,
      expectedHead: (await reportAggregate()).streamHead,
      payload: { choice },
    })
  }

  const reported = await submitRealReport('c-biz:report-1', 'book', 'player-command')
  check('path ② ledger report accepts the chosen single number', 'eventId' in reported)
  const headAfterReport = reportAdapter.readLedger().head
  const duplicate = await submitRealReport('c-biz:report-2', 'actual', 'player-command')
  check('path ② duplicate report rejected with zero ledger write',
    'status' in duplicate && duplicate.status === 'rejected'
    && duplicate.reason === 'world-command-ledger-report-duplicate'
    && reportAdapter.readLedger().head === headAfterReport)
  const wrongSource = await submitRealReport('c-biz:report-rule', 'book', 'rule')
  check('report from rule source rejected by allowedSources',
    'status' in wrongSource && wrongSource.status === 'rejected'
    && wrongSource.reason === 'world-command-source-not-allowed:ledger.reported:rule'
    && reportAdapter.readLedger().head === headAfterReport)
  const illegalChoice = await submitRealReport('c-biz:report-illegal', 'bogus', 'player-command')
  check('illegal report choice rejected by frozen validator',
    'status' in illegalChoice && illegalChoice.status === 'rejected'
    && illegalChoice.reason.startsWith('world-command-payload-payload-invalid:ledger.reported')
    && reportAdapter.readLedger().head === headAfterReport)
  const reportProjection = rebuildDocumentProjection(reportAdapter.readLedger().events)
  check('path ② replay keeps exactly the first report',
    reportProjection.reports.length === 1
    && reportProjection.reports[0]?.choice === 'book'
    && reportProjection.issues.length === 0)

  console.log(`C-BIZ registration contract: ${passed}/${passed + failed} passed`)
  if (failed > 0) throw new Error(`c-biz-contract-failed:${failed}`)
}

void main()
