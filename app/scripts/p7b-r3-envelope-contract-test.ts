import {
  appendAiCandidateFact,
  appendCandidateValidationReceipt,
  appendLedgerEvent,
  createEventLedger,
  readLedgerEventEnvelope,
  restoreEventLedgerFromVerifiedEvents,
  type LedgerEventInput,
} from '../src/domain/event-ledger'
import { createEventRegistry, freezeEventRegistry, registerEventSchema } from '../src/domain/event-registry'
import { replayEventRange } from '../src/domain/event-replay'
import { brandedId } from '../src/domain/shared/ids'
import { createPreviewRuntimeRegistry, PREVIEW_RUNTIME_REGISTRY_VERSION } from '../src/game/runtime-registry'
import { createPreviewRuntimeSession, dispatchPreviewRuntimeIntent } from '../src/game/runtime-orchestrator'

function stableJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`
  const record = value as Record<string, unknown>
  return `{${Object.keys(record).sort().map(key => `${JSON.stringify(key)}:${stableJson(record[key])}`).join(',')}}`
}

let passed = 0
let failed = 0
function check(name: string, condition: boolean): void {
  if (condition) passed += 1
  else { failed += 1; console.error(`FAIL ${name}`) }
}

const worldId = brandedId<'WorldId'>('world:r3-contract')
const now = { day: 1, period: '晨' } as const
const legacyInput: LedgerEventInput<'goal.selected'> = {
  source: 'player-command',
  kind: 'goal.selected',
  intentKind: 'goal.selected',
  actor: 'player',
  requestWorldTime: now,
  clientRequestId: 'legacy-request',
  payload: { goalId: 'goal:legacy' },
}
const registry = createPreviewRuntimeRegistry()
const legacy = appendLedgerEvent(createEventLedger(worldId), legacyInput, now)
check('legacy append remains accepted without new envelope fields', legacy.status === 'appended')
if (legacy.status !== 'appended') throw new Error('legacy append failed')
const legacyEnvelope = readLedgerEventEnvelope(legacy.event)
check('legacy defaults are 0.2.0/schema 1/undeclared/unknown', legacyEnvelope.registryVersion === '0.2.0'
  && legacyEnvelope.schemaVersion === 1 && legacyEnvelope.visibility.length === 0
  && legacyEnvelope.causedBy?.kind === 'unknown')
check('legacy event is not physically rewritten', !Object.hasOwn(legacy.event, 'registryVersion')
  && !Object.hasOwn(legacy.event, 'visibility') && !Object.hasOwn(legacy.event, 'causedBy'))
const restoredLegacy = await restoreEventLedgerFromVerifiedEvents(worldId, [legacy.event], registry)
check('legacy event restores without synthesizing envelope keys', restoredLegacy.status === 'restored'
  && JSON.stringify(restoredLegacy.ledger.events) === JSON.stringify([legacy.event]))
const upgradedRetry = appendLedgerEvent(legacy.ledger, {
  ...legacyInput,
  registryVersion: '0.3.0',
  schemaVersion: 1,
  visibility: [],
  causedBy: null,
}, now)
check('same request retried after registry upgrade returns the original event', upgradedRetry.status === 'duplicate'
  && upgradedRetry.event.id === legacy.event.id && upgradedRetry.ledger === legacy.ledger)

check('preview registry publishes immutable 0.3.0 without Q17 draft kinds', registry.frozen
  && registry.registryVersion === PREVIEW_RUNTIME_REGISTRY_VERSION && PREVIEW_RUNTIME_REGISTRY_VERSION === '0.3.0'
  && !registry.schemas.some(schema => String(schema.kind) === 'person.birth'))
const legacyReplay = replayEventRange({
  worldId,
  fromExclusive: { kind: 'genesis', seq: 0 },
  toInclusive: { kind: 'event', seq: 1, eventId: legacy.event.id },
  events: [legacy.event],
  registry,
  initialState: {},
  reduce: state => state,
})
check('legacy event replays under 0.3.0 through read-only defaults', legacyReplay.status === 'replayed')

const runtime = createPreviewRuntimeSession('world:r3-runtime')
const dispatched = dispatchPreviewRuntimeIntent(runtime, {
  kind: 'goal.selected',
  payload: { goalId: 'achievement' },
}, 'current-request')
check('real preview command records explicit registry/schema metadata', dispatched.status === 'appended'
  && dispatched.event.registryVersion === '0.3.0' && dispatched.event.schemaVersion === 1
  && Array.isArray(dispatched.event.visibility) && dispatched.event.visibility.length === 0
  && dispatched.event.causedBy === null)
if (dispatched.status === 'appended') {
  const restored = await restoreEventLedgerFromVerifiedEvents(runtime.worldId, dispatched.session.ledger.events, registry)
  check('new envelope survives ledger restore byte-equivalently', restored.status === 'restored'
    && JSON.stringify(restored.ledger.events) === JSON.stringify(dispatched.session.ledger.events))
}

const invalidVisibility = appendLedgerEvent(createEventLedger(worldId), {
  ...legacyInput,
  clientRequestId: 'invalid-visibility',
  visibility: [{ observer: '', level: 'public' }],
} as unknown as LedgerEventInput<'goal.selected'>, now)
check('invalid visibility is rejected atomically', invalidVisibility.status === 'rejected'
  && invalidVisibility.issues.includes('ledger-visibility-invalid'))
const invalidCausation = appendLedgerEvent(createEventLedger(worldId), {
  ...legacyInput,
  clientRequestId: 'invalid-causation',
  causedBy: { kind: 'value', value: '' },
} as unknown as LedgerEventInput<'goal.selected'>, now)
check('invalid causedBy is rejected atomically', invalidCausation.status === 'rejected'
  && invalidCausation.issues.includes('ledger-causation-invalid'))
const wrongVersionReplay = replayEventRange({
  worldId,
  fromExclusive: { kind: 'genesis', seq: 0 },
  toInclusive: { kind: 'event', seq: 1, eventId: legacy.event.id },
  events: [{ ...legacy.event, registryVersion: '9.0.0' }],
  registry,
  initialState: {},
  reduce: state => state,
})
check('unknown explicit registry version cannot borrow current schema', wrongVersionReplay.status === 'rejected'
  && wrongVersionReplay.issue === 'replay-schema-invalid')
const wrongSchemaReplay = replayEventRange({
  worldId,
  fromExclusive: { kind: 'genesis', seq: 0 },
  toInclusive: { kind: 'event', seq: 1, eventId: legacy.event.id },
  events: [{ ...legacy.event, schemaVersion: 2 }],
  registry,
  initialState: {},
  reduce: state => state,
})
check('schemaVersion mismatch is rejected instead of silently validated', wrongSchemaReplay.status === 'rejected'
  && wrongSchemaReplay.issue === 'replay-schema-invalid')

const aiRegistryResult = registerEventSchema(createEventRegistry('ai-r3', '0.3.0'), {
  kind: 'ai.generated-event.resolved',
  schemaVersion: 1,
  validate: payload => payload !== null && typeof payload === 'object' && !Array.isArray(payload),
})
if (aiRegistryResult.status !== 'registered') throw new Error('ai registry setup failed')
const aiRegistry = freezeEventRegistry(aiRegistryResult.registry)
if (aiRegistry.status !== 'frozen') throw new Error('ai registry freeze failed')
const canonical = JSON.stringify({ payload: { result: '已验' }, registryVersion: '0.3.0', targetKind: 'ai.generated-event.resolved' })
const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical))
const payloadDigest = `sha256:${Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')}`
const aiBase = createEventLedger(worldId)
const receipt = await appendCandidateValidationReceipt(aiBase, aiRegistry.registry, {
  candidateId: 'ai-r3:1', targetKind: 'ai.generated-event.resolved', candidatePayload: { result: '已验' },
  payloadDigest, registryVersion: '0.3.0', validatedBy: 'rule:r3-contract',
}, now, now)
check('candidate.validated carries explicit envelope and null cause', receipt.status === 'appended'
  && receipt.event.registryVersion === '0.3.0' && receipt.event.schemaVersion === 1
  && receipt.event.visibility?.length === 0 && receipt.event.causedBy === null)
if (receipt.status === 'appended') {
  const fact = await appendAiCandidateFact(receipt.ledger, aiRegistry.registry, {
    source: 'ai-candidate', kind: 'ai.generated-event.resolved', intentKind: 'ai-candidate-fact', actor: 'ai-candidate',
    requestWorldTime: now, clientRequestId: 'ai-candidate:ai-r3:1', candidateRef: 'ai-r3:1',
    validationRef: receipt.event.id, payload: { result: '已验' },
  }, now)
  check('validated AI fact records version and receipt causation', fact.status === 'appended'
    && fact.event.registryVersion === '0.3.0' && fact.event.schemaVersion === 1
    && fact.event.causedBy?.kind === 'value' && fact.event.causedBy.value === receipt.event.id)
}

const legacyCanonical = JSON.stringify({
  payload: { result: '旧稿' }, registryVersion: '0.2.0', targetKind: 'ai.generated-event.resolved',
})
const legacyDigest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(legacyCanonical))
const legacyPayloadDigest = `sha256:${Array.from(new Uint8Array(legacyDigest), byte => byte.toString(16).padStart(2, '0')).join('')}`
const legacyReceipt = await appendCandidateValidationReceipt(createEventLedger(worldId), aiRegistry.registry, {
  candidateId: 'ai-r3:legacy', targetKind: 'ai.generated-event.resolved', candidatePayload: { result: '旧稿' },
  payloadDigest: legacyPayloadDigest, registryVersion: '0.2.0', validatedBy: 'rule:r3-legacy',
}, now, now, {})
check('legacy AI receipt restores without synthesizing envelope keys', legacyReceipt.status === 'appended'
  && !Object.hasOwn(legacyReceipt.event, 'registryVersion'))
if (legacyReceipt.status === 'appended') {
  const legacyFact = await appendAiCandidateFact(legacyReceipt.ledger, aiRegistry.registry, {
    source: 'ai-candidate', kind: 'ai.generated-event.resolved', intentKind: 'ai-candidate-fact', actor: 'ai-candidate',
    requestWorldTime: now, clientRequestId: 'ai-candidate:ai-r3:legacy', candidateRef: 'ai-r3:legacy',
    validationRef: legacyReceipt.event.id, payload: { result: '旧稿' },
  }, now, {})
  check('legacy AI fact restores against its original registry digest', legacyFact.status === 'appended'
    && !Object.hasOwn(legacyFact.event, 'registryVersion'))
  if (legacyFact.status === 'appended') {
    const restored = await restoreEventLedgerFromVerifiedEvents(worldId, legacyFact.ledger.events, aiRegistry.registry)
    check('legacy AI receipt and fact survive full ledger restore unchanged', restored.status === 'restored'
      && stableJson(restored.ledger.events) === stableJson(legacyFact.ledger.events))
    const replayed = replayEventRange({
      worldId,
      fromExclusive: { kind: 'genesis', seq: 0 },
      toInclusive: { kind: 'event', seq: 2, eventId: legacyFact.event.id },
      events: legacyFact.ledger.events,
      registry: aiRegistry.registry,
      initialState: {},
      reduce: state => state,
    })
    check('legacy AI chain replays under 0.3.0 without rewriting its proof', replayed.status === 'replayed')
  }
}

if (failed > 0) throw new Error(`P7b R3 envelope contracts failed: ${failed}/${passed + failed}`)
console.log(`P7b R3 envelope contracts: ${passed}/${passed + failed} passed`)
