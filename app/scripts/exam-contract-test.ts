/**
 * P7b 正式科举：两条真实命令路径。
 * ① 报名 → 应考 → 走时到可查时点 → rule 放榜 passed；三事件与候补投影同源；
 * ② 越序/重复/非玩家/玩家直调/提前放榜零写入，not-listed 不形成候补，允许迟报。
 */
import { brandedId, field, validateEventPayload, type JsonValue, type WorldTime } from '../src/domain'
import { appendLedgerEvent } from '../src/domain/event-ledger'
import {
  createInMemoryWorldAdapter,
  createWorldDomainEventRegistry,
  initializeWorldThroughPorts,
  type PersonCreationData,
  type WorldBootstrapRequest,
} from '../src/application'
import { createWorldAggregateProjector } from '../src/application/world/projector'
import { EXAM_EVENT_SOURCES } from '../src/application/world/event-catalog'
import { examResultAvailableAt, formalExamPolicy, isExamSittingOpenAt } from '../src/application/world/exam-policy'
import { rebuildExamBoard } from '../src/domain/world/exam'

const now: WorldTime = { day: 1, period: '晨' }
const available = examResultAvailableAt(now)
const late: WorldTime = { day: 2, period: '午' }
const registry = createWorldDomainEventRegistry()
const assert = (condition: unknown, message: string) => { if (!condition) throw new Error(message) }
const examCode = formalExamPolicy.examCode

function personFor(slug: string): PersonCreationData {
  return {
    id: brandedId<'PersonId'>(`person:${slug}`),
    displayName: '应试玩家',
    birth: field.unknown,
    capability: brandedId<'CapabilityRef'>(`${slug}:capability`),
    stateDomains: {
      body: brandedId<'BodyScopeRef'>(`${slug}:body`),
      mind: brandedId<'MindScopeRef'>(`${slug}:mind`),
      knowledge: brandedId<'KnowledgeScopeId'>(`${slug}:knowledge`),
      goals: [],
      scheduleScope: brandedId<'ScheduleScopeId'>(`${slug}:schedule`),
      economy: brandedId<'EconomyScopeId'>(`${slug}:economy`),
      location: brandedId<'LocationStateRef'>(`${slug}:location`),
    },
    history: brandedId<'LifeHistoryRef'>(`${slug}:history`),
  }
}

async function harness(slug: string, withPlayer = true) {
  const worldId = brandedId<'WorldId'>(`world-exam-${slug}`)
  const adapter = createInMemoryWorldAdapter({ worldId, worldStartTime: now, registry })
  const bootstrap: WorldBootstrapRequest = {
    worldId,
    seed: `${slug}-seed`,
    scenarioPackId: 'scenario:exam-contract',
    rulesetVersion: 'ruleset-exam-1',
    contentPackVersion: 'content-exam-1',
    worldTime: now,
    locationCode: 'pei-county',
    roleSlots: [{ roleCode: 'contract-npc', tier: 'county', minCount: 1, maxCount: 1 }],
    namePool: { surnames: ['待'], givenNames: ['定'] },
    historicalMinisters: [],
  }
  assert((await initializeWorldThroughPorts(bootstrap, adapter)).status === 'ready', `${slug}: initialization failed`)
  const person = personFor(slug)
  if (withPlayer) {
    const created = await adapter.commands.submit({
      worldId, actor: 'owner:exam-contract', source: 'player-command', clientRequestId: `${slug}:person`,
      intentKind: 'person.create', requestedAt: now,
      expectedHead: (await adapter.queries.read(worldId))!.streamHead,
      payload: { person, origin: { kind: 'player-character' } } as unknown as JsonValue,
    })
    assert('eventId' in created, `${slug}: player creation failed: ${JSON.stringify(created)}`)
  }
  const submit = (input: {
    requestId: string
    intentKind: string
    payload: JsonValue
    source?: 'player-command' | 'rule'
    requestedAt?: WorldTime
  }) => adapter.queries.read(worldId).then(aggregate => adapter.commands.submit({
    worldId,
    actor: input.source === 'rule' ? 'exam-rule-contract' : 'owner:exam-contract',
    source: input.source ?? 'player-command',
    clientRequestId: input.requestId,
    intentKind: input.intentKind,
    requestedAt: input.requestedAt ?? aggregate!.worldTime,
    expectedHead: aggregate!.streamHead,
    payload: input.payload,
  }))
  const advance = async (requestId: string, to: WorldTime) => {
    const aggregate = (await adapter.queries.read(worldId))!
    const submitted = await submit({
      requestId,
      intentKind: 'world.time.advance',
      requestedAt: aggregate.worldTime,
      payload: { from: aggregate.worldTime, to } as unknown as JsonValue,
    })
    assert('eventId' in submitted, `${requestId}: time advance failed: ${JSON.stringify(submitted)}`)
  }
  return { worldId, adapter, person, submit, advance }
}

const registration = (candidate: string, extra: Record<string, JsonValue> = {}) => ({
  examCode, candidate, registeredAt: now, ...extra,
}) as unknown as JsonValue
const sitting = (candidate: string, extra: Record<string, JsonValue> = {}) => ({
  examCode, candidate, satAt: now, resultAvailableAt: available, ...extra,
}) as unknown as JsonValue
const result = (candidate: string, outcome: 'passed' | 'not-listed' = 'passed', publishedAt = available) => ({
  examCode, candidate, outcome, publishedAt,
}) as unknown as JsonValue

async function advanceToAvailable(path: Awaited<ReturnType<typeof harness>>, prefix: string) {
  const steps: WorldTime[] = [
    { day: 1, period: '午' },
    { day: 1, period: '暮' },
    { day: 1, period: '夜' },
    available,
  ]
  for (let index = 0; index < steps.length; index += 1) {
    await path.advance(`${prefix}:time-${index + 1}`, steps[index]!)
  }
}

// 路径①：中举链只追加三条科举事件；候榜走时不产生第四种业务事实。
const passedPath = await harness('passed')
const registered = await passedPath.submit({
  requestId: 'passed:register', intentKind: 'exam.register', payload: registration(passedPath.person.id),
})
assert('eventId' in registered, `registration failed: ${JSON.stringify(registered)}`)
const sat = await passedPath.submit({
  requestId: 'passed:sit', intentKind: 'exam.sit', payload: sitting(passedPath.person.id),
})
assert('eventId' in sat, `sitting failed: ${JSON.stringify(sat)}`)
const beforeEarlyPublish = passedPath.adapter.readLedger().head
const earlyPublish = await passedPath.submit({
  requestId: 'passed:early-publish', intentKind: 'exam.publish-result', source: 'rule',
  payload: result(passedPath.person.id),
})
assert(earlyPublish.status === 'rejected' && passedPath.adapter.readLedger().head === beforeEarlyPublish,
  'result published before resultAvailableAt')
await advanceToAvailable(passedPath, 'passed')
const published = await passedPath.submit({
  requestId: 'passed:publish', intentKind: 'exam.publish-result', source: 'rule',
  payload: result(passedPath.person.id),
})
assert('eventId' in published, `rule publication failed: ${JSON.stringify(published)}`)
const passedEvents = passedPath.adapter.readLedger().events
const examEvents = passedEvents.filter(event => event.kind.startsWith('exam.'))
const passedBoard = rebuildExamBoard(passedEvents)
assert(examEvents.length === 3
  && examEvents.map(event => event.kind).join(',') === 'exam.registration.submitted,exam.sat,exam.result.published'
  && examEvents.map(event => event.source).join(',') === 'player-command,player-command,rule'
  && examEvents.every(event => event.registryVersion === '1.7.0' && event.schemaVersion === 1)
  && JSON.stringify(examEvents[0]!.requestWorldTime) === JSON.stringify(now)
  && JSON.stringify(examEvents[1]!.requestWorldTime) === JSON.stringify(now)
  && JSON.stringify(examEvents[2]!.requestWorldTime) === JSON.stringify(available)
  && JSON.stringify(Object.keys(examEvents[0]!.payload as object).sort()) === JSON.stringify(['candidate', 'examCode', 'registeredAt'])
  && JSON.stringify(Object.keys(examEvents[1]!.payload as object).sort()) === JSON.stringify(['candidate', 'examCode', 'resultAvailableAt', 'satAt'])
  && JSON.stringify(Object.keys(examEvents[2]!.payload as object).sort()) === JSON.stringify(['candidate', 'examCode', 'outcome', 'publishedAt'])
  && passedBoard.stage === 'candidate' && passedBoard.outcome === 'passed'
  && passedBoard.registration?.seq === examEvents[0]!.seq
  && passedBoard.sitting?.seq === examEvents[1]!.seq
  && JSON.stringify(passedBoard.sitting?.resultAvailableAt) === JSON.stringify(available)
  && passedBoard.result?.seq === examEvents[2]!.seq
  && JSON.stringify(passedBoard.result?.publishedAt) === JSON.stringify(available)
  && passedBoard.issues.length === 0,
`passed chain or ExamBoard drifted: ${JSON.stringify(examEvents)}`)
assert(!passedEvents.some(event => ['identity.assignment.added', 'authorization.granted', 'relation.created', 'goal.created'].includes(event.kind))
  && !Object.hasOwn((await passedPath.adapter.queries.read(passedPath.worldId))!, 'examBoard'),
'exam chain wrote an office, relation, Goal, authorization, or aggregate field')
const beforeReplay = JSON.stringify(passedEvents)
assert(JSON.stringify(rebuildExamBoard(passedPath.adapter.readLedger().events)) === JSON.stringify(passedBoard)
  && JSON.stringify(passedPath.adapter.readLedger().events) === beforeReplay,
'ExamBoard replay was not stable and read-only')

// 1.0–1.6 的真实聚合重建均保留原 envelope；不借当前目录回填或伪造 upcaster。
const projector = createWorldAggregateProjector({ registry, worldStartTime: now })
for (const version of ['1.0.0', '1.1.0', '1.2.0', '1.3.0', '1.4.0', '1.5.0', '1.6.0']) {
  const legacyPath = await harness(`legacy-${version}`)
  const legacyTime = appendLedgerEvent(legacyPath.adapter.readLedger(), {
    source: 'player-command', kind: 'world.time.advanced', intentKind: 'world.time.advance', actor: 'owner:exam-contract',
    requestWorldTime: available, clientRequestId: `historical:${version}`, registryVersion: version, schemaVersion: 1,
    payload: { from: now, to: available }, visibility: [], causedBy: null,
  }, available)
  assert(legacyTime.status === 'appended', `${version} historical fixture could not be appended`)
  if (legacyTime.status === 'appended') {
    const replayed = await projector.rebuild({
      ledger: legacyTime.ledger,
      target: { kind: 'event', seq: legacyTime.event.seq, eventId: legacyTime.event.id },
    })
    assert(replayed.status === 'valid' && legacyTime.event.registryVersion === version,
      `${version} historical event did not replay at its original envelope: ${JSON.stringify(replayed)}`)
  }
}
const importedOrigin = { kind: 'preview-imported', previewWorldId: 'world:preview:old', slug: 'old-player', importClientRequestId: 'req:old-import' } as unknown as JsonValue
const importedPersonPayload = { person: passedPath.person, origin: importedOrigin } as unknown as JsonValue
assert(validateEventPayload(registry, 'person.created', importedPersonPayload, '1.3.0').status === 'payload-invalid'
  && validateEventPayload(registry, 'person.created', importedPersonPayload, '1.4.0').status === 'valid',
'1.3.0/1.4.0 person.origin schemas were not kept distinct')
assert(validateEventPayload(registry, 'world.time.advanced', { from: now, to: available }, '9.9.9').status === 'schema-not-found'
  && validateEventPayload(registry, 'asset.custody.transferred', {
    assetId: 'asset:old', fromPersonId: 'person:a', toPersonId: 'person:b',
  } as unknown as JsonValue, '1.2.0').status === 'schema-not-found',
'unknown registry versions fell through, or future kinds leaked into 1.2.0')
const historicalReport = appendLedgerEvent(passedPath.adapter.readLedger(), {
  source: 'player-command', kind: 'ledger.reported', intentKind: 'ledger.report', actor: 'owner:exam-contract',
  requestWorldTime: available, clientRequestId: 'historical:1.5.0', registryVersion: '1.5.0', schemaVersion: 1,
  payload: { choice: 'book' }, visibility: [], causedBy: null,
}, available)
assert(historicalReport.status === 'appended', '1.5.0 historical fixture could not be appended')
if (historicalReport.status === 'appended') {
  const replayed = await createWorldAggregateProjector({ registry, worldStartTime: now }).rebuild({
    ledger: historicalReport.ledger,
    target: { kind: 'event', seq: historicalReport.event.seq, eventId: historicalReport.event.id },
  })
  assert(replayed.status === 'valid' && historicalReport.event.registryVersion === '1.5.0',
    `1.5.0 historical event did not replay at its original version: ${JSON.stringify(replayed)}`)
}
const historical = appendLedgerEvent(historicalReport.status === 'appended' ? historicalReport.ledger : passedPath.adapter.readLedger(), {
  source: 'player-command', kind: 'player.goal.chosen', intentKind: 'player.goal.choose', actor: 'owner:exam-contract',
  requestWorldTime: available, clientRequestId: 'historical:1.6.0', registryVersion: '1.6.0', schemaVersion: 1,
  payload: { playerGoal: { id: 'player', aspirationCode: 'integrity', statement: '旧卷志向', chosenAt: available } },
  visibility: [], causedBy: null,
}, available)
assert(historical.status === 'appended', 'historical fixture could not be appended')
if (historical.status === 'appended') {
  const replayed = await createWorldAggregateProjector({ registry, worldStartTime: now }).rebuild({
    ledger: historical.ledger,
    target: { kind: 'event', seq: historical.event.seq, eventId: historical.event.id },
  })
  assert(replayed.status === 'valid' && historical.event.registryVersion === '1.6.0',
    `1.6.0 historical event did not replay at its original version: ${JSON.stringify(replayed)}`)
}

// 路径②：未中世界先验越序与身份拒绝，再走 not-listed；语义重复始终零写入。
const failedPath = await harness('failed')
const beforeRejected = failedPath.adapter.readLedger().head
const invalid = [
  await failedPath.submit({ requestId: 'failed:sit-before-register', intentKind: 'exam.sit', payload: sitting(failedPath.person.id) }),
  await failedPath.submit({ requestId: 'failed:publish-before-sit', intentKind: 'exam.publish-result', source: 'rule', payload: result(failedPath.person.id) }),
  await failedPath.submit({ requestId: 'failed:wrong-candidate', intentKind: 'exam.register', payload: registration('person:npc') }),
  await failedPath.submit({ requestId: 'failed:wrong-code', intentKind: 'exam.register', payload: registration(failedPath.person.id, { examCode: 'exam:other' }) }),
  await failedPath.submit({ requestId: 'failed:extra-payload', intentKind: 'exam.register', payload: registration(failedPath.person.id, { registeredAt: now, extra: true }) }),
]
assert(invalid.every(item => item.status === 'rejected') && failedPath.adapter.readLedger().head === beforeRejected,
`invalid exam commands wrote facts: ${JSON.stringify(invalid)}`)
assert('eventId' in await failedPath.submit({ requestId: 'failed:register', intentKind: 'exam.register', payload: registration(failedPath.person.id) }),
'failed path registration was rejected')
assert('eventId' in await failedPath.submit({ requestId: 'failed:sit', intentKind: 'exam.sit', payload: sitting(failedPath.person.id) }),
'failed path sitting was rejected')
await advanceToAvailable(failedPath, 'failed')
const beforePlayerResult = failedPath.adapter.readLedger().head
const playerResult = await failedPath.submit({
  requestId: 'failed:player-result', intentKind: 'exam.publish-result', source: 'player-command',
  payload: result(failedPath.person.id),
})
assert(playerResult.status === 'rejected' && failedPath.adapter.readLedger().head === beforePlayerResult,
'player directly published an exam result')
await failedPath.advance('failed:late-query', late)
const failedPublished = await failedPath.submit({
  requestId: 'failed:rule-result-late', intentKind: 'exam.publish-result', source: 'rule',
  requestedAt: late, payload: result(failedPath.person.id, 'not-listed'),
})
assert('eventId' in failedPublished && rebuildExamBoard(failedPath.adapter.readLedger().events).stage === 'not-listed'
  && rebuildExamBoard(failedPath.adapter.readLedger().events).outcome === 'not-listed',
'late not-listed result was rejected or incorrectly produced a candidate')
const beforeDuplicates = failedPath.adapter.readLedger().head
const duplicates = [
  await failedPath.submit({ requestId: 'failed:register-duplicate', intentKind: 'exam.register', payload: registration(failedPath.person.id) }),
  await failedPath.submit({ requestId: 'failed:sit-duplicate', intentKind: 'exam.sit', payload: sitting(failedPath.person.id) }),
  await failedPath.submit({ requestId: 'failed:publish-duplicate', intentKind: 'exam.publish-result', source: 'rule', requestedAt: late, payload: result(failedPath.person.id, 'not-listed') }),
]
assert(duplicates.every(item => item.status === 'rejected') && failedPath.adapter.readLedger().head === beforeDuplicates,
'semantic duplicate exam commands wrote facts')

// 同一拒绝边界的独立世界：报名没有截止闸，应考在真实走到次日晨后被拒且零写入。
const latePath = await harness('late-sitting')
const lateMorning: WorldTime = { day: 2, period: '晨' }
for (const [index, to] of [
  { day: 1, period: '午' }, { day: 1, period: '暮' }, { day: 1, period: '夜' }, lateMorning,
].entries()) {
  await latePath.advance(`late-sitting:time-${index + 1}`, to as WorldTime)
}
const lateRegistration = await latePath.submit({
  requestId: 'late-sitting:register', intentKind: 'exam.register', requestedAt: lateMorning,
  payload: registration(latePath.person.id, { registeredAt: lateMorning }),
})
assert('eventId' in lateRegistration, `registration after sitting deadline was rejected: ${JSON.stringify(lateRegistration)}`)
const beforeLateSitting = latePath.adapter.readLedger().head
const lateSitting = await latePath.submit({
  requestId: 'late-sitting:sit', intentKind: 'exam.sit', requestedAt: lateMorning,
  payload: sitting(latePath.person.id, {
    satAt: lateMorning, resultAvailableAt: examResultAvailableAt(lateMorning),
  }),
})
assert(lateSitting.status === 'rejected' && lateSitting.reason.includes('deadline-passed')
  && latePath.adapter.readLedger().head === beforeLateSitting
  && isExamSittingOpenAt(formalExamPolicy.sittingDeadline)
  && !isExamSittingOpenAt(lateMorning),
'late sitting did not hit the deadline gate without a write, or the deadline boundary drifted')

const expectedHistoricalSchemaCounts: Readonly<Record<string, number>> = {
  '1.0.0': 28, '1.1.0': 28, '1.2.0': 29, '1.3.0': 30,
  '1.4.0': 31, '1.5.0': 34, '1.6.0': 35,
}
assert(Object.entries(expectedHistoricalSchemaCounts).every(([version, count]) => {
  const selected = validateEventPayload(registry, 'world.time.advanced', { from: now, to: available }, version)
  return selected.status === 'valid' && selected.schemaRef.registryVersion === version
    && registry.historical?.some(item => item.registryVersion === version && item.schemas.length === count)
}) && registry.historical?.length === 7,
'historical registry coverage or published schema counts drifted')
assert(registry.frozen && registry.registryVersion === '1.7.0' && registry.schemas.length === 38
  && EXAM_EVENT_SOURCES['exam.registration.submitted'].join(',') === 'player-command'
  && EXAM_EVENT_SOURCES['exam.sat'].join(',') === 'player-command'
  && EXAM_EVENT_SOURCES['exam.result.published'].join(',') === 'rule',
'catalog is not frozen at 1.7.0/38 with narrow exam sources')

console.log('P7b formal exam contract: 2 paths passed (time-gated passed/replay; rejection/not-listed/late-report zero-write boundaries)')
