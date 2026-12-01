import { brandedId, type EventId, type BrandedId } from './shared/ids'
import { isValidWorldTime, type WorldTime } from './shared/world-time'
import type { Field } from './shared/field'
import type { Visibility } from './shared/visibility'
import { validateEventPayload, type EventRegistry } from './event-registry'

export type WorldId = BrandedId<'WorldId'>
export type LedgerSource = 'player-command' | 'rule' | 'schedule' | 'ai-candidate'
export type LedgerEventCausation = Field<EventId> | null

/** C-R3: missing envelope metadata on legacy events resolves to these values. */
export const LEGACY_LEDGER_REGISTRY_VERSION = '0.2.0'
export const LEGACY_LEDGER_SCHEMA_VERSION = 1

export interface ResolvedLedgerEventEnvelope {
  readonly registryVersion: string
  readonly schemaVersion: number
  /** Empty means undeclared, never public. */
  readonly visibility: readonly Visibility[]
  /** null means explicitly no cause; unknown means no cause was recorded. */
  readonly causedBy: LedgerEventCausation
}

export type JsonPrimitive = string | number | boolean | null
export type JsonValue = JsonPrimitive | readonly JsonValue[] | { readonly [key: string]: JsonValue }

export interface LedgerEventInput<Kind extends string = string> {
  readonly source: LedgerSource
  readonly kind: Kind
  readonly intentKind: string
  readonly actor: string
  readonly requestWorldTime: WorldTime
  readonly clientRequestId: string
  readonly payload: JsonValue
  readonly candidateRef?: string
  readonly validationRef?: EventId
  readonly registryVersion?: string
  readonly schemaVersion?: number
  readonly visibility?: readonly Visibility[]
  readonly causedBy?: LedgerEventCausation
}

export interface LedgerEvent<Kind extends string = string> extends LedgerEventInput<Kind> {
  readonly worldId: WorldId
  readonly id: EventId
  readonly seq: number
  readonly committedAt: WorldTime
}

export interface LedgerIdempotencyRecord {
  readonly key: string
  readonly eventId: EventId
  readonly fingerprint: string
}

/**
 * C-R3 read-only upcast. Missing legacy fields are interpreted without rewriting
 * the event: undeclared visibility is not public and unknown cause is not no-cause.
 */
export function readLedgerEventEnvelope(event: Pick<LedgerEvent, 'registryVersion' | 'schemaVersion' | 'visibility' | 'causedBy'>): ResolvedLedgerEventEnvelope {
  return Object.freeze({
    registryVersion: event.registryVersion ?? LEGACY_LEDGER_REGISTRY_VERSION,
    schemaVersion: event.schemaVersion ?? LEGACY_LEDGER_SCHEMA_VERSION,
    visibility: Object.freeze([...(event.visibility ?? [])]),
    causedBy: event.causedBy === undefined ? fieldUnknown() : event.causedBy,
  })
}

function fieldUnknown(): Field<EventId> {
  return Object.freeze({ kind: 'unknown' })
}

function preservedEnvelope(event: LedgerEvent): Pick<LedgerEventInput, 'registryVersion' | 'schemaVersion' | 'visibility' | 'causedBy'> {
  return {
    ...(event.registryVersion === undefined ? {} : { registryVersion: event.registryVersion }),
    ...(event.schemaVersion === undefined ? {} : { schemaVersion: event.schemaVersion }),
    ...(event.visibility === undefined ? {} : { visibility: event.visibility }),
    ...(event.causedBy === undefined ? {} : { causedBy: event.causedBy }),
  }
}

export interface EventLedger<Kind extends string = string> {
  readonly worldId: WorldId
  readonly head: number
  readonly events: readonly LedgerEvent<Kind>[]
  readonly idempotency: readonly LedgerIdempotencyRecord[]
}

export type LedgerIssue =
  | 'ledger-world-id-empty'
  | 'ledger-event-source-invalid'
  | 'ledger-event-kind-empty'
  | 'ledger-intent-kind-empty'
  | 'ledger-actor-empty'
  | 'ledger-client-request-id-empty'
  | 'ledger-request-time-invalid'
  | 'ledger-commit-time-invalid'
  | 'ledger-commit-time-before-request'
  | 'ledger-payload-not-json'
  | 'ledger-state-corrupt'
  | 'ledger-ai-candidate-receipt-invalid'
  | 'ledger-ai-candidate-metadata-invalid'
  | 'ledger-ai-candidate-fact-duplicate'
  | 'ledger-registry-version-invalid'
  | 'ledger-schema-version-invalid'
  | 'ledger-visibility-invalid'
  | 'ledger-causation-invalid'

export type AppendLedgerResult<Kind extends string = string> =
  | { readonly status: 'appended'; readonly ledger: EventLedger<Kind>; readonly event: LedgerEvent<Kind> }
  | { readonly status: 'duplicate'; readonly ledger: EventLedger<Kind>; readonly event: LedgerEvent<Kind> }
  | { readonly status: 'idempotency-conflict'; readonly ledger: EventLedger<Kind>; readonly event: LedgerEvent<Kind> }
  | { readonly status: 'rejected'; readonly ledger: EventLedger<Kind>; readonly issues: readonly LedgerIssue[] }

/**
 * Creates an empty world-scoped ledger. Event IDs and sequence numbers are
 * allocated only by appendLedgerEvent; callers never provide either value.
 */
export function createEventLedger<Kind extends string = string>(worldId: WorldId): EventLedger<Kind> {
  if (!worldId.trim()) throw new Error('ledger-world-id-empty')
  return Object.freeze({
    worldId,
    head: 0,
    events: Object.freeze([]) as readonly LedgerEvent<Kind>[],
    idempotency: Object.freeze([]),
  })
}

/**
 * Canonical JSON encoding is used as a collision-free in-memory identity
 * representation for request tuples and payload comparison. It is deliberately
 * not a persisted digest; W3-D owns the specified SHA-256 payload digest.
 */
function canonicalJson(value: unknown, ancestors = new Set<object>()): string {
  if (value === null) return 'null'
  if (typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value)
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('ledger-payload-not-json')
    return Object.is(value, -0) ? '0' : JSON.stringify(value)
  }
  if (typeof value !== 'object') throw new Error('ledger-payload-not-json')
  if (ancestors.has(value)) throw new Error('ledger-payload-not-json')
  ancestors.add(value)
  try {
    if (Array.isArray(value)) return `[${value.map(item => canonicalJson(item, ancestors)).join(',')}]`
    const prototype = Object.getPrototypeOf(value)
    if (prototype !== Object.prototype && prototype !== null) throw new Error('ledger-payload-not-json')
    const record = value as Record<string, unknown>
    const keys = Object.keys(record).sort()
    return `{${keys.map(key => `${JSON.stringify(key)}:${canonicalJson(record[key], ancestors)}`).join(',')}}`
  } finally {
    ancestors.delete(value)
  }
}

function cloneAndFreezeJson(value: JsonValue): JsonValue {
  const encoded = canonicalJson(value)
  const clone = JSON.parse(encoded) as JsonValue
  const freeze = (item: JsonValue): JsonValue => {
    if (item !== null && typeof item === 'object') {
      if (Array.isArray(item)) item.forEach(child => freeze(child))
      else Object.values(item).forEach(child => freeze(child))
      Object.freeze(item)
    }
    return item
  }
  return freeze(clone)
}

function idempotencyKey<Kind extends string>(worldId: WorldId, input: LedgerEventInput<Kind>): string {
  return canonicalJson([
    worldId,
    input.source,
    input.intentKind,
    input.actor,
    input.clientRequestId,
  ])
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isValidVisibility(value: unknown): value is Visibility {
  return isRecord(value)
    && typeof value.observer === 'string' && value.observer.trim().length > 0
    && ['public', 'contact', 'private', 'secret'].includes(String(value.level))
}

function isValidCausation(value: unknown): value is LedgerEventCausation {
  if (value === null) return true
  if (!isRecord(value)) return false
  if (value.kind === 'value') {
    return Object.keys(value).length === 2
      && typeof value.value === 'string' && value.value.trim().length > 0
  }
  return Object.keys(value).length === 1
    && ['unknown', 'not-generated', 'n/a'].includes(String(value.kind))
}

function validateInput<Kind extends string>(
  ledger: EventLedger<Kind>,
  input: LedgerEventInput<Kind>,
  committedAt: WorldTime,
): LedgerIssue[] {
  const issues: LedgerIssue[] = []
  if (!ledger.worldId.trim()) issues.push('ledger-world-id-empty')
  if (!['player-command', 'rule', 'schedule', 'ai-candidate'].includes(input.source)) issues.push('ledger-event-source-invalid')
  if (input.source === 'ai-candidate' && (!input.candidateRef?.trim() || !input.validationRef?.trim())) issues.push('ledger-ai-candidate-metadata-invalid')
  if (input.source !== 'ai-candidate' && (input.candidateRef !== undefined || input.validationRef !== undefined)) issues.push('ledger-ai-candidate-metadata-invalid')
  if (!input.kind.trim()) issues.push('ledger-event-kind-empty')
  if (!input.intentKind.trim()) issues.push('ledger-intent-kind-empty')
  if (!input.actor.trim()) issues.push('ledger-actor-empty')
  if (!input.clientRequestId.trim()) issues.push('ledger-client-request-id-empty')
  if (!isValidWorldTime(input.requestWorldTime)) issues.push('ledger-request-time-invalid')
  if (!isValidWorldTime(committedAt)) issues.push('ledger-commit-time-invalid')
  if (isValidWorldTime(input.requestWorldTime) && isValidWorldTime(committedAt)
    && compareTime(committedAt, input.requestWorldTime) < 0) {
    issues.push('ledger-commit-time-before-request')
  }
  if (input.registryVersion !== undefined
    && (typeof input.registryVersion !== 'string' || !input.registryVersion.trim())) {
    issues.push('ledger-registry-version-invalid')
  }
  if (input.schemaVersion !== undefined
    && (!Number.isInteger(input.schemaVersion) || input.schemaVersion < 1)) {
    issues.push('ledger-schema-version-invalid')
  }
  if (input.visibility !== undefined
    && (!Array.isArray(input.visibility) || !input.visibility.every(isValidVisibility))) {
    issues.push('ledger-visibility-invalid')
  }
  if (input.causedBy !== undefined && !isValidCausation(input.causedBy)) {
    issues.push('ledger-causation-invalid')
  }
  try { canonicalJson(input.payload) } catch { issues.push('ledger-payload-not-json') }
  return issues
}

function compareTime(left: WorldTime, right: WorldTime): number {
  const order = ['晨', '午', '暮', '夜'] as const
  if (left.day !== right.day) return left.day < right.day ? -1 : 1
  const l = order.indexOf(left.period)
  const r = order.indexOf(right.period)
  return l === r ? 0 : l < r ? -1 : 1
}

function isLedgerConsistent<Kind extends string>(ledger: EventLedger<Kind>): boolean {
  if (!Number.isInteger(ledger.head) || ledger.head !== ledger.events.length) return false
  if (ledger.idempotency.length !== ledger.events.length) return false
  for (let index = 0; index < ledger.events.length; index += 1) {
    const event = ledger.events[index]
    if (event.worldId !== ledger.worldId || event.seq !== index + 1) return false
    if (event.id !== brandedId<'EventId'>(`evt:${ledger.worldId}:${event.seq}`)) return false
    const record = ledger.idempotency[index]
    if (record.eventId !== event.id) return false
  }
  return true
}

/**
 * Appends one immutable fact envelope. The kernel intentionally has no
 * business EventRegistry and does not accept ai-candidate input; W3-B/W3-D
 * add frozen domain schemas and the validated-candidate submission path.
 */
function appendLedgerEventCore<Kind extends string>(
  ledger: EventLedger<Kind>,
  input: LedgerEventInput<Kind>,
  committedAt: WorldTime,
  allowValidationReceipt = false,
  allowAiCandidate = false,
): AppendLedgerResult<Kind> {
  if (!isLedgerConsistent(ledger)) {
    return { status: 'rejected', ledger, issues: ['ledger-state-corrupt'] }
  }
  const issues = validateInput(ledger, input, committedAt)
  if (issues.length > 0) return { status: 'rejected', ledger, issues: [...new Set(issues)] }

  if (input.kind === 'candidate.validated' && !allowValidationReceipt) {
    return { status: 'rejected', ledger, issues: ['ledger-ai-candidate-receipt-invalid'] }
  }
  if (input.source === 'ai-candidate' && !allowAiCandidate) {
    return { status: 'rejected', ledger, issues: ['ledger-ai-candidate-receipt-invalid'] }
  }
  if (input.source === 'ai-candidate' && allowAiCandidate) {
    const validationIndex = ledger.events.findIndex(event => event.id === input.validationRef)
    const receipt = validationIndex >= 0 ? ledger.events[validationIndex] : undefined
    const receiptPayload = receipt?.payload
    if (!receipt || receipt.kind !== 'candidate.validated' || receipt.source !== 'rule'
      || validationIndex >= ledger.events.length
      || receiptPayload === null || typeof receiptPayload !== 'object' || Array.isArray(receiptPayload)
      || (receiptPayload as { readonly [key: string]: JsonValue }).candidate !== input.candidateRef
      || (receiptPayload as { readonly [key: string]: JsonValue }).targetKind !== input.kind
      || !/^sha256:[0-9a-f]{64}$/u.test(String((receiptPayload as { readonly [key: string]: JsonValue }).payloadDigest ?? ''))
      || (receiptPayload as { readonly [key: string]: JsonValue }).registryVersion === undefined
      || (receiptPayload as { readonly [key: string]: JsonValue }).digestAlgorithm !== 'sha-256/canonical-json-v1') {
      return { status: 'rejected', ledger, issues: ['ledger-ai-candidate-receipt-invalid'] }
    }
  }

  const key = idempotencyKey(ledger.worldId, input)
  // Request time is part of the request's content, not its identity.
  // Envelope metadata is derived by the append boundary, not supplied as business
  // content; excluding it keeps retries idempotent across a registry upgrade.
  // A retry after the world clock advances must conflict rather than append a
  // second fact under the same clientRequestId.
  const fingerprint = canonicalJson([
    input.requestWorldTime.day,
    input.requestWorldTime.period,
    input.kind,
    input.payload,
  ])
  const previous = ledger.idempotency.find(record => record.key === key)
  if (previous) {
    const event = ledger.events.find(item => item.id === previous.eventId)
    if (!event) return { status: 'rejected', ledger, issues: ['ledger-state-corrupt'] }
    return previous.fingerprint === fingerprint
      ? { status: 'duplicate', ledger, event }
      : { status: 'idempotency-conflict', ledger, event }
  }
  if (input.source === 'ai-candidate' && ledger.events.some(
    event => event.source === 'ai-candidate' && event.candidateRef === input.candidateRef,
  )) {
    return { status: 'rejected', ledger, issues: ['ledger-ai-candidate-fact-duplicate'] }
  }

  const seq = ledger.head + 1
  const id = brandedId<'EventId'>(`evt:${ledger.worldId}:${seq}`)
  const event: LedgerEvent<Kind> = Object.freeze({
    ...input,
    ...(input.visibility === undefined ? {} : {
      visibility: Object.freeze(input.visibility.map(item => Object.freeze({ ...item }))),
    }),
    ...(input.causedBy === undefined ? {} : {
      causedBy: input.causedBy === null ? null : Object.freeze({ ...input.causedBy }),
    }),
    worldId: ledger.worldId,
    id,
    seq,
    requestWorldTime: Object.freeze({ ...input.requestWorldTime }),
    committedAt: Object.freeze({ ...committedAt }),
    payload: cloneAndFreezeJson(input.payload),
  })
  const next: EventLedger<Kind> = Object.freeze({
    worldId: ledger.worldId,
    head: seq,
    events: Object.freeze([...ledger.events, event]),
    idempotency: Object.freeze([
      ...ledger.idempotency,
      Object.freeze({ key, eventId: id, fingerprint }),
    ]),
  })
  return { status: 'appended', ledger: next, event }
}

/** Generic append rejects reserved candidate.validated control events. */
export function appendLedgerEvent<Kind extends string>(
  ledger: EventLedger<Kind>,
  input: LedgerEventInput<Kind>,
  committedAt: WorldTime,
): AppendLedgerResult<Kind> {
  return appendLedgerEventCore(ledger, input, committedAt)
}

/**
 * Trusted orchestration entry: emits the reserved validation receipt only after
 * candidate-pipeline schema validation and digest verification have succeeded.
 * AI candidate input must never receive this capability.
 */
export async function appendCandidateValidationReceipt(
  ledger: EventLedger,
  registry: EventRegistry,
  candidate: {
    readonly candidateId: string
    readonly targetKind: string
    readonly candidatePayload: JsonValue
    readonly payloadDigest: string
    readonly registryVersion: string
    readonly validatedBy: string
  },
  requestWorldTime: WorldTime,
  committedAt: WorldTime,
  envelope?: Pick<LedgerEventInput, 'registryVersion' | 'schemaVersion' | 'visibility' | 'causedBy'>,
): Promise<AppendLedgerResult> {
  const restoringLegacy = envelope !== undefined
    && (envelope.registryVersion === undefined || envelope.registryVersion === LEGACY_LEDGER_REGISTRY_VERSION)
    && candidate.registryVersion === LEGACY_LEDGER_REGISTRY_VERSION
  if (!candidate.candidateId.trim() || !candidate.targetKind.trim()
    || !candidate.validatedBy.trim() || !/^sha256:[0-9a-f]{64}$/u.test(candidate.payloadDigest)
    || !registry.frozen
    || (registry.registryVersion !== candidate.registryVersion && !restoringLegacy)
    || !candidate.candidatePayload) {
    return { status: 'rejected', ledger, issues: ['ledger-ai-candidate-metadata-invalid'] }
  }
  const schema = validateEventPayload(registry, candidate.targetKind, candidate.candidatePayload)
  if (schema.status !== 'valid') {
    return { status: 'rejected', ledger, issues: ['ledger-ai-candidate-metadata-invalid'] }
  }
  try {
    const canonical = canonicalJson({
      targetKind: candidate.targetKind,
      registryVersion: candidate.registryVersion,
      payload: candidate.candidatePayload,
    })
    const subtle = globalThis.crypto?.subtle
    if (!subtle) return { status: 'rejected', ledger, issues: ['ledger-ai-candidate-metadata-invalid'] }
    const digest = await subtle.digest('SHA-256', new TextEncoder().encode(canonical))
    const expected = `sha256:${Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')}`
    if (expected !== candidate.payloadDigest) {
      return { status: 'rejected', ledger, issues: ['ledger-ai-candidate-metadata-invalid'] }
    }
  } catch {
    return { status: 'rejected', ledger, issues: ['ledger-ai-candidate-metadata-invalid'] }
  }
  return appendLedgerEventCore(ledger, {
    source: 'rule',
    kind: 'candidate.validated',
    intentKind: 'candidate-validation',
    actor: 'system:candidate-validator',
    requestWorldTime,
    clientRequestId: `candidate-validation:${candidate.candidateId}`,
    ...(envelope ?? {
      registryVersion: registry.registryVersion,
      schemaVersion: schema.schemaRef.schemaVersion,
      visibility: Object.freeze([]),
      causedBy: null,
    }),
    payload: {
      candidate: candidate.candidateId,
      targetKind: candidate.targetKind,
      payloadDigest: candidate.payloadDigest,
      digestAlgorithm: 'sha-256/canonical-json-v1',
      registryVersion: candidate.registryVersion,
      validatedBy: candidate.validatedBy,
    },
  }, committedAt, true)
}

/**
 * Trusted candidate-fact append. Generic append cannot submit ai-candidate
 * events; this path rechecks the frozen registry, schema, digest and receipt.
 */
export async function appendAiCandidateFact(
  ledger: EventLedger,
  registry: EventRegistry,
  input: Omit<LedgerEventInput, 'source'> & { readonly source: 'ai-candidate' },
  committedAt: WorldTime,
  envelope?: Pick<LedgerEventInput, 'registryVersion' | 'schemaVersion' | 'visibility' | 'causedBy'>,
): Promise<AppendLedgerResult> {
  if (!registry.frozen || !input.candidateRef || !input.validationRef) {
    return { status: 'rejected', ledger, issues: ['ledger-ai-candidate-metadata-invalid'] }
  }
  const schema = validateEventPayload(registry, input.kind, input.payload)
  if (schema.status !== 'valid') {
    return { status: 'rejected', ledger, issues: ['ledger-ai-candidate-metadata-invalid'] }
  }
  const receipt = ledger.events.find(event => event.id === input.validationRef)
  const p = receipt?.payload
  const restoringLegacy = envelope !== undefined
    && (envelope.registryVersion === undefined || envelope.registryVersion === LEGACY_LEDGER_REGISTRY_VERSION)
    && p !== null && typeof p === 'object' && !Array.isArray(p)
    && (p as { readonly [key: string]: JsonValue }).registryVersion === LEGACY_LEDGER_REGISTRY_VERSION
  if (!receipt || receipt.kind !== 'candidate.validated' || receipt.source !== 'rule'
    || receipt.seq >= ledger.head + 1 || p === null || typeof p !== 'object' || Array.isArray(p)
    || (p as { readonly [key: string]: JsonValue }).candidate !== input.candidateRef
    || (p as { readonly [key: string]: JsonValue }).targetKind !== input.kind
    || ((p as { readonly [key: string]: JsonValue }).registryVersion !== registry.registryVersion && !restoringLegacy)
    || (p as { readonly [key: string]: JsonValue }).digestAlgorithm !== 'sha-256/canonical-json-v1') {
    return { status: 'rejected', ledger, issues: ['ledger-ai-candidate-receipt-invalid'] }
  }
  try {
    const canonical = canonicalJson({
      targetKind: input.kind,
      registryVersion: restoringLegacy ? LEGACY_LEDGER_REGISTRY_VERSION : registry.registryVersion,
      payload: input.payload,
    })
    const subtle = globalThis.crypto?.subtle
    if (!subtle) return { status: 'rejected', ledger, issues: ['ledger-ai-candidate-metadata-invalid'] }
    const digest = await subtle.digest('SHA-256', new TextEncoder().encode(canonical))
    const expected = `sha256:${Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')}`
    if ((p as { readonly [key: string]: JsonValue }).payloadDigest !== expected) {
      return { status: 'rejected', ledger, issues: ['ledger-ai-candidate-receipt-invalid'] }
    }
  } catch {
    return { status: 'rejected', ledger, issues: ['ledger-ai-candidate-metadata-invalid'] }
  }
  return appendLedgerEventCore(ledger, {
    ...input,
    ...(envelope ?? {
      registryVersion: registry.registryVersion,
      schemaVersion: schema.schemaRef.schemaVersion,
      visibility: input.visibility ?? Object.freeze([]),
      causedBy: input.causedBy === undefined
        ? { kind: 'value', value: input.validationRef }
        : input.causedBy,
    }),
  }, committedAt, false, true)
}

export function readLedgerEvents<Kind extends string>(
  ledger: EventLedger<Kind>,
  fromExclusive = 0,
  toInclusive = ledger.head,
): readonly LedgerEvent<Kind>[] {
  if (!isLedgerConsistent(ledger)
    || !Number.isInteger(fromExclusive)
    || !Number.isInteger(toInclusive)
    || fromExclusive < 0
    || toInclusive < fromExclusive
    || toInclusive > ledger.head) {
    throw new Error('ledger-read-range-invalid')
  }
  return ledger.events.slice(fromExclusive, toInclusive)
}


export type RestoreEventLedgerResult<Kind extends string = string> =
  | { readonly status: 'restored'; readonly ledger: EventLedger<Kind> }
  | { readonly status: 'rejected'; readonly issue: 'ledger-restore-event-invalid' | 'ledger-restore-idempotency-conflict' | 'ledger-restore-ai-candidate-invalid' }

/** Rebuilds the idempotency index from replay-verified events and rechecks AI digests. */
export async function restoreEventLedgerFromVerifiedEvents<Kind extends string>(
  worldId: WorldId,
  events: readonly LedgerEvent<Kind>[],
  registry: EventRegistry<Kind>,
): Promise<RestoreEventLedgerResult<Kind>> {
  let ledger = createEventLedger<Kind>(worldId)
  for (const event of events) {
    if (!event || event.worldId !== worldId || event.seq !== ledger.head + 1
      || event.id !== brandedId<'EventId'>(`evt:${worldId}:${event.seq}`)) {
      return { status: 'rejected', issue: 'ledger-restore-event-invalid' }
    }
    if (event.kind === 'candidate.validated') {
      const proof = event.payload
      if (!proof || typeof proof !== 'object' || Array.isArray(proof)) {
        return { status: 'rejected', issue: 'ledger-restore-ai-candidate-invalid' }
      }
      const metadata = proof as Record<string, JsonValue>
      const fact = events.find(candidate => candidate.source === 'ai-candidate'
        && candidate.validationRef === event.id && candidate.candidateRef === metadata.candidate)
      if (!fact || typeof metadata.targetKind !== 'string' || typeof metadata.registryVersion !== 'string'
        || typeof metadata.payloadDigest !== 'string' || typeof metadata.validatedBy !== 'string') {
        return { status: 'rejected', issue: 'ledger-restore-ai-candidate-invalid' }
      }
      const appended = await appendCandidateValidationReceipt(ledger, registry, {
        candidateId: String(metadata.candidate),
        targetKind: metadata.targetKind,
        candidatePayload: fact.payload,
        payloadDigest: metadata.payloadDigest,
        registryVersion: metadata.registryVersion,
        validatedBy: metadata.validatedBy,
      }, event.requestWorldTime, event.committedAt, preservedEnvelope(event))
      if (appended.status !== 'appended' || canonicalJson(appended.event) !== canonicalJson(event)) {
        return { status: 'rejected', issue: 'ledger-restore-ai-candidate-invalid' }
      }
      ledger = appended.ledger as EventLedger<Kind>
      continue
    }
    if (event.source === 'ai-candidate') {
      const input: Omit<LedgerEventInput, 'source'> & { readonly source: 'ai-candidate' } = {
        source: 'ai-candidate',
        kind: event.kind,
        intentKind: event.intentKind,
        actor: event.actor,
        requestWorldTime: event.requestWorldTime,
        clientRequestId: event.clientRequestId,
        payload: event.payload,
        candidateRef: event.candidateRef!,
        validationRef: event.validationRef!,
        ...preservedEnvelope(event),
      }
      const appended = await appendAiCandidateFact(ledger, registry, input, event.committedAt, preservedEnvelope(event))
      if (appended.status !== 'appended' || canonicalJson(appended.event) !== canonicalJson(event)) {
        return { status: 'rejected', issue: 'ledger-restore-ai-candidate-invalid' }
      }
      ledger = appended.ledger as EventLedger<Kind>
      continue
    }
    const input: LedgerEventInput<Kind> = {
      source: event.source,
      kind: event.kind,
      intentKind: event.intentKind,
      actor: event.actor,
      requestWorldTime: event.requestWorldTime,
      clientRequestId: event.clientRequestId,
      payload: event.payload,
      ...preservedEnvelope(event),
    }
    const appended = appendLedgerEventCore(ledger, input, event.committedAt)
    if (appended.status !== 'appended' || canonicalJson(appended.event) !== canonicalJson(event)) {
      return {
        status: 'rejected',
        issue: appended.status === 'idempotency-conflict' || appended.status === 'duplicate'
          ? 'ledger-restore-idempotency-conflict'
          : 'ledger-restore-event-invalid',
      }
    }
    ledger = appended.ledger
  }
  return { status: 'restored', ledger }
}
