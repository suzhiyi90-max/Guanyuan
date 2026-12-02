/**
 * C-BIZ — 正式卷文书／报部的只读回放投影。
 *
 * 权威事实只在事件账本里：Document 现状由 `document.issued` 与其后的
 * `document.transitioned` 重建，`ledger.reported` 只记玩家所选的那一个数。
 * 本模块不写账本、不写聚合、不写存档，也不据描述反推未入卷的事实。
 */
import type { EntityRef } from '../cognition/model'
import type { LedgerEvent } from '../event-ledger'
import type { Field } from '../shared/field'
import { isFieldValue } from '../shared/field'
import type { BrandedId, EventId, PersonId } from '../shared/ids'
import type { Visibility } from '../shared/visibility'
import type { WorldTime } from '../shared/world-time'

export type DocumentId = BrandedId<'DocumentId'>

export type DocumentKind =
  | 'chengwen'
  | 'bingtie'
  | 'xiangwen'
  | 'pi'
  | 'weiren'
  | 'kaoyu'
  | 'jie'
  | 'zha'
  | 'tixiao'

/** C-BIZ 首版只启用五种；其余四只登记枚举，不生成事实。 */
export const ENABLED_DOCUMENT_KINDS: readonly DocumentKind[] = Object.freeze([
  'chengwen',
  'xiangwen',
  'pi',
  'jie',
  'tixiao',
])

export type DocumentStatus = 'issued' | 'endorsed' | 'rejected' | 'sealed' | 'filed'
export type DocumentTransitionAction = 'presented' | 'endorsed' | 'rejected' | 'sealed' | 'filed'
export type LedgerReportChoice = 'book' | 'actual'

export interface Document {
  readonly id: DocumentId
  readonly kind: DocumentKind
  readonly issuer: PersonId
  readonly holder: PersonId
  readonly copyOf: Field<DocumentId>
  readonly version: number
  readonly subjectRefs: readonly EntityRef[]
  readonly visibility: Visibility
  readonly status: DocumentStatus
}

export interface DocumentIssuedPayload {
  readonly document: Document
}

export interface DocumentTransitionedPayload {
  readonly documentId: DocumentId
  readonly action: DocumentTransitionAction
  readonly actor: PersonId | string
  readonly at: WorldTime
  readonly note: Field<string>
}

export interface LedgerReportedPayload {
  readonly choice: LedgerReportChoice
}

export interface DocumentTransitionView {
  readonly documentId: DocumentId
  readonly action: DocumentTransitionAction
  readonly actor: string
  readonly at: WorldTime
  readonly note: Field<string>
  readonly seq: number
  readonly eventId: EventId
}

export interface LedgerReportView {
  readonly choice: LedgerReportChoice
  readonly seq: number
  readonly eventId: EventId
}

export interface DocumentProjectionIssue {
  readonly code:
    | 'document-issued-id-duplicate'
    | 'document-issued-kind-disabled'
    | 'document-issued-status-invalid'
    | 'document-issued-version-invalid'
    | 'document-transition-unknown'
    | 'document-transition-action-invalid'
    | 'ledger-report-choice-invalid'
    | 'ledger-report-duplicate'
    | 'event-payload-invalid'
  readonly seq: number
  readonly eventId: EventId
}

export interface DocumentProjection {
  /** 每份文书只保留按版本递增重建后的当前事实，顺序为首次签发顺序。 */
  readonly documents: readonly Document[]
  readonly transitions: readonly DocumentTransitionView[]
  readonly reports: readonly LedgerReportView[]
  readonly issues: readonly DocumentProjectionIssue[]
}

type ProjectionEvent = Pick<LedgerEvent, 'kind' | 'payload' | 'seq' | 'id'>

const ACTION_STATUS: Readonly<Record<DocumentTransitionAction, DocumentStatus>> = Object.freeze({
  presented: 'issued',
  endorsed: 'endorsed',
  rejected: 'rejected',
  sealed: 'sealed',
  filed: 'filed',
})

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function nonEmpty(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function isDocument(value: unknown): value is Document {
  if (!isRecord(value)) return false
  return nonEmpty(value.id)
    && nonEmpty(value.kind)
    && nonEmpty(value.issuer)
    && nonEmpty(value.holder)
    && isRecord(value.copyOf)
    && ['value', 'unknown', 'not-generated', 'n/a'].includes(String(value.copyOf.kind))
    && Number.isInteger(value.version)
    && (value.version as number) >= 1
    && Array.isArray(value.subjectRefs)
    && value.subjectRefs.every(ref => isRecord(ref) && nonEmpty(ref.kind) && nonEmpty(ref.id))
    && isRecord(value.visibility)
    && nonEmpty(value.visibility.observer)
    && ['public', 'contact', 'private', 'secret'].includes(String(value.visibility.level))
    && nonEmpty(value.status)
}

function isWorldTime(value: unknown): value is WorldTime {
  return isRecord(value) && Number.isInteger(value.day) && (value.day as number) >= 1
    && ['晨', '午', '暮', '夜'].includes(String(value.period))
}

/** 只读重建：输入事件逐条读取，任何分支都不回写 payload、账本或存档。 */
export function rebuildDocumentProjection(events: readonly ProjectionEvent[]): DocumentProjection {
  const documents = new Map<string, Document>()
  const order: string[] = []
  const transitions: DocumentTransitionView[] = []
  const reports: LedgerReportView[] = []
  const issues: DocumentProjectionIssue[] = []

  for (const event of events) {
    const issue = (code: DocumentProjectionIssue['code']): void => {
      issues.push(Object.freeze({ code, seq: event.seq, eventId: event.id }))
    }
    const payload = event.payload
    if (event.kind === 'document.issued') {
      const document = isRecord(payload) ? payload.document : undefined
      if (!isDocument(document)) {
        issue('event-payload-invalid')
      } else if (documents.has(document.id)) {
        issue('document-issued-id-duplicate')
      } else if (!ENABLED_DOCUMENT_KINDS.includes(document.kind)) {
        issue('document-issued-kind-disabled')
      } else if (document.status !== 'issued') {
        issue('document-issued-status-invalid')
      } else if (!Number.isInteger(document.version) || document.version < 1) {
        issue('document-issued-version-invalid')
      } else {
        const accepted: Document = {
          id: document.id,
          kind: document.kind,
          issuer: document.issuer,
          holder: document.holder,
          copyOf: document.copyOf,
          version: document.version,
          subjectRefs: document.subjectRefs,
          visibility: document.visibility,
          status: document.status,
        }
        documents.set(accepted.id, Object.freeze(accepted))
        order.push(accepted.id)
      }
      continue
    }
    if (event.kind === 'document.transitioned') {
      if (!isRecord(payload) || !nonEmpty(payload.documentId)
        || !nonEmpty(payload.action) || !isWorldTime(payload.at)) {
        issue('event-payload-invalid')
        continue
      }
      const action = payload.action as DocumentTransitionAction
      const current = documents.get(payload.documentId)
      if (!current) {
        issue('document-transition-unknown')
      } else if (!Object.hasOwn(ACTION_STATUS, action)) {
        issue('document-transition-action-invalid')
      } else {
        // C-BIZ 载荷不含 version：版本是文书状态，由回放逐次递增，UI 不预支。
        documents.set(current.id, Object.freeze({
          ...current,
          version: current.version + 1,
          status: ACTION_STATUS[action],
        }))
        transitions.push(Object.freeze({
          documentId: current.id,
          action,
          actor: String(payload.actor ?? ''),
          at: Object.freeze({ ...(payload.at as WorldTime) }),
          note: isRecord(payload.note)
            ? Object.freeze({ ...(payload.note as Field<string>) })
            : Object.freeze({ kind: 'unknown' as const }),
          seq: event.seq,
          eventId: event.id,
        }))
      }
      continue
    }
    if (event.kind === 'ledger.reported') {
      const choice = isRecord(payload) ? payload.choice : undefined
      if (choice !== 'book' && choice !== 'actual') {
        issue('ledger-report-choice-invalid')
      } else if (reports.length > 0) {
        issue('ledger-report-duplicate')
      } else {
        reports.push(Object.freeze({ choice, seq: event.seq, eventId: event.id }))
      }
    }
  }

  return Object.freeze({
    documents: Object.freeze(order.map(id => documents.get(id)!)),
    transitions: Object.freeze(transitions),
    reports: Object.freeze(reports),
    issues: Object.freeze(issues),
  })
}

/** 只读：报部二选一的前置判定，重复报告由回放投影负责拒绝，不在 UI 预扣。 */
export function planLedgerReport(existing: readonly LedgerReportView[]): 'fresh' | 'already-reported' {
  return existing.length === 0 ? 'fresh' : 'already-reported'
}

/** 字段缺失时不伪造抄本来源：Field 缺省直接保留。 */
export function documentCopyOfLabel(document: Document): string {
  return isFieldValue(document.copyOf) ? document.copyOf.value : String(document.copyOf.kind)
}
