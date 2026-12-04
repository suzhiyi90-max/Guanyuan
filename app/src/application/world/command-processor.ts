/**
 * W6-I-3A — shared, side-effect-free world command preparation.
 *
 * This module owns command intent/schema/ledger/replay semantics shared by
 * memory and durable adapters. Persistence adapters commit only a prepared
 * candidate using an expected-head compare-and-swap; this module never writes
 * storage or publishes projections.
 */
import {
  appendLedgerEvent,
  type EventLedger,
  type LedgerEvent,
  type LedgerIdempotencyRecord,
  type JsonValue,
} from '../../domain/event-ledger'
import type { EventRegistry } from '../../domain/event-registry'
import type { StreamCursor } from '../../domain/event-replay'
import type { WorldAggregate } from '../../domain/world/aggregate'
import { compareWorldTime } from '../../domain/shared/world-time'
import { rebuildExamBoard } from '../../domain/world/exam'
import { examResultAvailableAt, formalExamPolicy, isExamSittingOpenAt } from './exam-policy'
import {
  ENABLED_DOCUMENT_KINDS,
  rebuildDocumentProjection,
  type DocumentKind,
} from '../../domain/world/document'
import type { WorldDomainEventKind, WorldDomainEventPayloadMap } from './event-catalog'
import {
  cBizSourceViolation,
  examSourceViolation,
  validateWorldDomainEventPayload,
} from './event-catalog'
import type {
  WorldCommandReceipt,
  WorldCommandRequest,
  WorldProjectionPort,
} from './ports'

const intentKinds: Readonly<Record<string, WorldDomainEventKind>> = Object.freeze({
  'world.initialize': 'world.initialized',
  'world.time.advance': 'world.time.advanced',
  'life.state.fact.record': 'life.state.fact.recorded',
  'person.create': 'person.created',
  'person.import.rollback': 'person.import.rolled_back',
  'organization.register': 'organization.registered',
  'identity.assign': 'identity.assignment.added',
  'authorization.grant': 'authorization.granted',
  'relation.create': 'relation.created',
  'relation.claim': 'relation.claim.recorded',
  'relation.evidence.record': 'relation.evidence.recorded',
  'knowledge.record': 'knowledge.recorded',
  'message.send': 'message.sent',
  'message.stage': 'message.stage.recorded',
  'message.fail': 'message.failed',
  'message.propagate': 'message.propagated',
  'organization.membership.add': 'organization.membership.added',
  'organization.membership.end': 'organization.membership.ended',
  'relation.lifecycle.change': 'relation.lifecycle.changed',
  'goal.create': 'goal.created',
  'goal.status.change': 'goal.status.changed',
  'player.goal.choose': 'player.goal.chosen',
  'schedule.entry.plan': 'schedule.entry.planned',
  'schedule.entry.execution': 'schedule.entry.execution.recorded',
  'schedule.entry.deviation': 'schedule.entry.deviation.recorded',
  'debt.record': 'debt.recorded',
  'debt.settle': 'debt.settled',
  'asset.register': 'asset.registered',
  'asset.custody.transfer': 'asset.custody.transferred',
  'asset.right.grant': 'asset.right.granted',
  'asset.right.revoke': 'asset.right.revoked',
  'person.exposure.record': 'person.exposure.recorded',
  'document.issue': 'document.issued',
  'document.transition': 'document.transitioned',
  'ledger.report': 'ledger.reported',
  'exam.register': 'exam.registration.submitted',
  'exam.sit': 'exam.sat',
  'exam.publish-result': 'exam.result.published',
})

export interface PrepareWorldCommandOptions {
  readonly ledger: EventLedger<WorldDomainEventKind>
  readonly aggregate: WorldAggregate
  readonly request: WorldCommandRequest
  readonly registry: EventRegistry<WorldDomainEventKind>
  readonly projector: WorldProjectionPort<WorldDomainEventKind>
}

export interface PreparedWorldCommandReceipt {
  readonly worldId: WorldCommandRequest['worldId']
  readonly clientRequestId: string
  readonly eventId: LedgerEvent<WorldDomainEventKind>['id']
  readonly streamHead: StreamCursor
}

export type PreparedWorldCommandResult =
  | {
      readonly status: 'prepared'
      readonly ledger: EventLedger<WorldDomainEventKind>
      readonly aggregate: WorldAggregate
      readonly event: LedgerEvent<WorldDomainEventKind>
      readonly idempotencyRecord: LedgerIdempotencyRecord
      readonly receipt: PreparedWorldCommandReceipt
    }
  | {
      readonly status: 'duplicate' | 'conflict' | 'rejected'
      readonly receipt: WorldCommandReceipt
    }

function sameCursor(left: StreamCursor, right: StreamCursor): boolean {
  return left.kind === right.kind && left.seq === right.seq
    && (left.kind === 'genesis' || (right.kind === 'event' && left.eventId === right.eventId))
}

function snapshotJsonValue(value: JsonValue, ancestors = new Set<object>()): JsonValue {
  if (value === null || typeof value === 'string' || typeof value === 'boolean' || typeof value === 'number') {
    if (typeof value === 'number' && !Number.isFinite(value)) throw new Error('world-command-payload-not-json')
    return value
  }
  if (typeof value !== 'object') throw new Error('world-command-payload-not-json')
  if (ancestors.has(value)) throw new Error('world-command-payload-circular-reference')
  ancestors.add(value)
  try {
    if (Array.isArray(value)) {
      return Object.freeze(value.map(item => snapshotJsonValue(item, ancestors)))
    }
    const prototype = Object.getPrototypeOf(value)
    if (prototype !== Object.prototype && prototype !== null) {
      throw new Error('world-command-payload-not-plain-object')
    }
    const record = value as { readonly [key: string]: JsonValue }
    const entries: [string, JsonValue][] = []
    for (const key of Object.keys(record)) {
      entries.push([key, snapshotJsonValue(record[key]!, ancestors)])
    }
    return Object.freeze(Object.fromEntries(entries)) as { readonly [key: string]: JsonValue }
  } finally {
    ancestors.delete(value)
  }
}

function rejected(
  request: WorldCommandRequest,
  streamHead: StreamCursor,
  reason: string,
): PreparedWorldCommandResult {
  return {
    status: 'rejected',
    receipt: {
      status: 'rejected',
      worldId: request.worldId,
      clientRequestId: request.clientRequestId,
      reason,
      streamHead,
    },
  }
}

function conflict(
  request: WorldCommandRequest,
  streamHead: StreamCursor,
  reason: string,
): PreparedWorldCommandResult {
  return {
    status: 'conflict',
    receipt: {
      status: 'conflict',
      worldId: request.worldId,
      clientRequestId: request.clientRequestId,
      reason,
      streamHead,
    },
  }
}

/**
 * C-BIZ 命令层前置闸：复用唯一的只读文书投影判定，避免 UI 成为第二权威。
 * 只在三个业务 kind 上运行，既有 31 kind 的受理路径逐字不变。
 */
function cBizGateError(
  kind: WorldDomainEventKind,
  request: WorldCommandRequest,
  ledger: EventLedger<WorldDomainEventKind>,
): string | null {
  if (kind !== 'document.issued' && kind !== 'document.transitioned' && kind !== 'ledger.reported') return null
  const payload = request.payload
  const record = payload !== null && typeof payload === 'object' && !Array.isArray(payload)
    ? payload as { readonly [key: string]: JsonValue }
    : null
  if (!record) return `world-command-cbiz-payload-invalid:${kind}`
  const projection = rebuildDocumentProjection(ledger.events)
  if (kind === 'document.issued') {
    const document = record.document
    const documentRecord = document !== null && typeof document === 'object' && !Array.isArray(document)
      ? document as { readonly [key: string]: JsonValue }
      : null
    if (!documentRecord || typeof documentRecord.id !== 'string' || typeof documentRecord.kind !== 'string') {
      return 'world-command-cbiz-payload-invalid:document.issued'
    }
    if (projection.documents.some(item => item.id === documentRecord.id)) {
      return 'world-command-document-issued-duplicate'
    }
    if (!ENABLED_DOCUMENT_KINDS.includes(documentRecord.kind as DocumentKind)) {
      return 'world-command-document-kind-disabled'
    }
    // 首次签发只能建立 issued。其余状态必须由后续 transitioned 产生；
    // 冻结 schema 仍允许历史事件保留原值，这里只约束新写入，不修改回放。
    if (documentRecord.status !== 'issued') {
      return 'world-command-document-issue-status-requires-issued'
    }
    return null
  }
  if (kind === 'document.transitioned') {
    if (typeof record.documentId !== 'string' || typeof record.action !== 'string') {
      return 'world-command-cbiz-payload-invalid:document.transitioned'
    }
    const current = projection.documents.find(item => item.id === record.documentId)
    if (!current) return 'world-command-document-transition-unknown'
    // C-R6：即时流转默认 at=request；迟报/补录可以早于 request，但不能声称尚未发生的未来。
    const occurrence = record.at as unknown as WorldDomainEventPayloadMap['document.transitioned']['at']
    if (compareWorldTime(occurrence, request.requestedAt) > 0) {
      return 'world-command-document-transition-time-after-request'
    }
    // 与正式卷文书纸共用同一状态口径：presented 只留痕，不改变 issued；
    // 批准/驳回后不可再批、再出示，sealed 后只能归档。旧事件不因这里而重放或回写。
    if (record.action === 'presented') {
      return current.status === 'issued' ? null : 'world-command-document-present-requires-issued'
    }
    if (record.action === 'endorsed' || record.action === 'rejected') {
      return current.status === 'issued' ? null : 'world-command-document-decision-requires-issued'
    }
    if (record.action === 'sealed') {
      return current.status === 'endorsed' ? null : 'world-command-document-seal-requires-endorsed'
    }
    if (record.action === 'filed') {
      return current.status === 'sealed' ? null : 'world-command-document-file-requires-sealed'
    }
    return 'world-command-document-transition-action-invalid'
  }
  return projection.reports.length > 0 ? 'world-command-ledger-report-duplicate' : null
}

/** C-EXAM：来源、正式玩家、科次、顺序与 provisional 考期共用同一账本投影。 */
function examGateError(
  kind: WorldDomainEventKind,
  request: WorldCommandRequest,
  ledger: EventLedger<WorldDomainEventKind>,
  aggregate: WorldAggregate,
): string | null {
  if (kind !== 'exam.registration.submitted' && kind !== 'exam.sat' && kind !== 'exam.result.published') return null
  const playerId = aggregate.playerPersonId
  const player = playerId ? aggregate.persons.find(person => person.id === playerId && person.lifeState === 'alive') : null
  if (!playerId || !player) return 'world-command-exam-player-missing'
  if (compareWorldTime(request.requestedAt, aggregate.worldTime) !== 0) return 'world-command-exam-request-time-mismatch'
  const projection = rebuildExamBoard(ledger.events)
  if (projection.issues.length > 0) return 'world-command-exam-projection-invalid'
  const payload = request.payload as unknown as { candidate: string; examCode: string }
  if (payload.candidate !== playerId) return `world-command-exam-candidate-not-player:${kind}`
  if (payload.examCode !== formalExamPolicy.examCode) return `world-command-exam-code-unknown:${kind}`
  if (kind === 'exam.registration.submitted') {
    const registration = request.payload as unknown as WorldDomainEventPayloadMap['exam.registration.submitted']
    if (compareWorldTime(registration.registeredAt, request.requestedAt) !== 0) {
      return 'world-command-exam-registration-time-mismatch'
    }
    return projection.stage === 'idle' ? null : 'world-command-exam-registration-out-of-order'
  }
  if (kind === 'exam.sat') {
    const sitting = request.payload as unknown as WorldDomainEventPayloadMap['exam.sat']
    if (projection.stage !== 'registered' || !projection.registration) return 'world-command-exam-sitting-out-of-order'
    if (compareWorldTime(sitting.satAt, request.requestedAt) !== 0) {
      return 'world-command-exam-sitting-time-mismatch'
    }
    if (!isExamSittingOpenAt(request.requestedAt)) {
      return 'world-command-exam-sitting-deadline-passed'
    }
    return compareWorldTime(sitting.resultAvailableAt, examResultAvailableAt(request.requestedAt)) === 0
      ? null
      : 'world-command-exam-result-available-mismatch'
  }
  const result = request.payload as unknown as WorldDomainEventPayloadMap['exam.result.published']
  if (projection.stage !== 'awaiting-result' || !projection.sitting) return 'world-command-exam-result-out-of-order'
  if (compareWorldTime(aggregate.worldTime, projection.sitting.resultAvailableAt) < 0) {
    return 'world-command-exam-result-not-yet-available'
  }
  if (compareWorldTime(result.publishedAt, projection.sitting.resultAvailableAt) !== 0
    || compareWorldTime(request.requestedAt, result.publishedAt) < 0) {
    return 'world-command-exam-published-time-mismatch'
  }
  return null
}

/** C-Q7：正式玩家与立志时点在 append 前校验；其余字段已由 frozen schema 覆盖。 */
function playerGoalGateError(
  kind: WorldDomainEventKind,
  request: WorldCommandRequest,
  aggregate: WorldAggregate,
): string | null {
  if (kind !== 'player.goal.chosen') return null
  if (aggregate.playerPersonId === null) return 'world-command-player-goal-player-missing'
  const { playerGoal } = request.payload as unknown as WorldDomainEventPayloadMap['player.goal.chosen']
  return compareWorldTime(playerGoal.chosenAt, request.requestedAt) === 0
    ? null
    : 'world-command-player-goal-request-time-mismatch'
}

/**
 * Prepare one command against an immutable canonical ledger snapshot.
 *
 * A prepared result is not committed. The caller must atomically persist its
 * event/idempotency/head against the exact prior ledger head, then publish the
 * returned aggregate. If compare-and-swap fails, reload and prepare again.
 */
export async function prepareWorldCommand(
  options: PrepareWorldCommandOptions,
): Promise<PreparedWorldCommandResult> {
  const { ledger, aggregate, registry, projector } = options
  let request: WorldCommandRequest
  try {
    request = Object.freeze({
      ...options.request,
      requestedAt: Object.freeze({ ...options.request.requestedAt }),
      expectedHead: Object.freeze({ ...options.request.expectedHead }),
      payload: snapshotJsonValue(options.request.payload),
    })
  } catch {
    return rejected(options.request, aggregate.streamHead, 'world-command-request-snapshot-failed')
  }
  if (request.worldId !== ledger.worldId || request.worldId !== aggregate.worldId) {
    return rejected(request, aggregate.streamHead, 'world-command-world-id-mismatch')
  }
  const kind = intentKinds[request.intentKind]
  if (!kind) {
    return rejected(request, aggregate.streamHead, 'world-command-intent-unsupported')
  }
  const sourceViolation = cBizSourceViolation(kind, request.source)
    ?? examSourceViolation(kind, request.source)
    ?? (kind === 'player.goal.chosen' && request.source !== 'player-command'
      ? `world-command-source-not-allowed:${kind}:${request.source}`
      : null)
  if (sourceViolation) {
    return rejected(request, aggregate.streamHead, sourceViolation)
  }
  const schema = validateWorldDomainEventPayload(registry, kind, request.payload)
  if (schema.status !== 'valid') {
    return rejected(request, aggregate.streamHead, `world-command-payload-${schema.status}:${kind}`)
  }
  const gateError = cBizGateError(kind, request, ledger)
    ?? examGateError(kind, request, ledger, aggregate)
    ?? playerGoalGateError(kind, request, aggregate)
  if (gateError) {
    return rejected(request, aggregate.streamHead, gateError)
  }

  // C-R6：请求时点与事实提交时点分轴。普通即时命令仍在请求时入卷；
  // 走时命令由玩家在 from 发起，时钟事实在已校验的 payload.to 入卷。
  const committedAt = kind === 'world.time.advanced'
    ? (request.payload as unknown as WorldDomainEventPayloadMap['world.time.advanced']).to
    : request.requestedAt
  const appended = appendLedgerEvent(ledger, {
    source: request.source,
    kind,
    intentKind: request.intentKind,
    actor: request.actor,
    requestWorldTime: request.requestedAt,
    clientRequestId: request.clientRequestId,
    payload: request.payload as JsonValue,
    registryVersion: schema.schemaRef.registryVersion,
    schemaVersion: schema.schemaRef.schemaVersion,
    visibility: Object.freeze([]),
    causedBy: null,
  }, committedAt)

  if (appended.status === 'duplicate') {
    return {
      status: 'duplicate',
      receipt: {
        status: 'duplicate',
        worldId: request.worldId,
        clientRequestId: request.clientRequestId,
        eventId: appended.event.id,
        streamHead: aggregate.streamHead,
      },
    }
  }
  if (appended.status === 'idempotency-conflict') {
    return conflict(request, aggregate.streamHead, 'world-command-idempotency-conflict')
  }
  if (appended.status === 'rejected') {
    return rejected(request, aggregate.streamHead, appended.issues.join(','))
  }

  // Preserve retry semantics: an already-appended identical request above is
  // duplicate even if its caller's expected cursor is now stale. New writes
  // must match the exact current projection cursor before replay validation.
  if (!sameCursor(request.expectedHead, aggregate.streamHead)) {
    return conflict(request, aggregate.streamHead, 'world-command-expected-head-conflict')
  }

  const tail = appended.event
  const idempotencyRecord = appended.ledger.idempotency.find(record => record.eventId === tail.id)
  if (!idempotencyRecord) {
    return rejected(request, aggregate.streamHead, 'world-command-idempotency-record-missing')
  }
  const projected = await projector.rebuild({
    ledger: appended.ledger,
    target: { kind: 'event', seq: tail.seq, eventId: tail.id },
  })
  if (projected.status !== 'valid') {
    return rejected(
      request,
      aggregate.streamHead,
      projected.issues.map(issue => issue.code).join(','),
    )
  }

  return {
    status: 'prepared',
    ledger: appended.ledger,
    aggregate: projected.aggregate,
    event: tail,
    idempotencyRecord,
    receipt: {
      worldId: request.worldId,
      clientRequestId: request.clientRequestId,
      eventId: tail.id,
      streamHead: projected.aggregate.streamHead,
    },
  }
}
