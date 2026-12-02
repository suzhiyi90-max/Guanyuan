/**
 * P7b 交接 E — 正式卷文书板（纯只读投影）。
 *
 * Document 的权威只在事件账本：`document.issued` 与其后的 `document.transitioned`
 * 由 `rebuildDocumentProjection` 重建，本模块只把重建结果压成界面可读的条目。
 * 不写账本、不补写事实、不据文书名反推内容，也不把「批过」当成「办成」。
 */
import type { LedgerEvent } from '../domain/event-ledger'
import { isFieldValue } from '../domain/shared/field'
import {
  rebuildDocumentProjection,
  type DocumentKind,
  type DocumentStatus,
  type DocumentTransitionAction,
  type LedgerReportChoice,
} from '../domain/world/document'
import { projectP7bCalendar } from './p7b-calendar'

export const P7B_DOCUMENT_KIND_LABEL: Readonly<Record<DocumentKind, string>> = Object.freeze({
  chengwen: '呈文',
  bingtie: '禀帖',
  xiangwen: '详文',
  pi: '批',
  weiren: '委任状',
  kaoyu: '考语',
  jie: '揭',
  zha: '札',
  tixiao: '题销册',
})

export const P7B_DOCUMENT_STATUS_LABEL: Readonly<Record<DocumentStatus, string>> = Object.freeze({
  issued: '已签发',
  endorsed: '已批',
  rejected: '已驳',
  sealed: '已用印',
  filed: '已归档',
})

export const P7B_DOCUMENT_ACTION_LABEL: Readonly<Record<DocumentTransitionAction, string>> = Object.freeze({
  presented: '出示',
  endorsed: '批（准）',
  rejected: '批（驳）',
  sealed: '用印',
  filed: '归档',
})

export const P7B_LEDGER_REPORT_LABEL: Readonly<Record<LedgerReportChoice, string>> = Object.freeze({
  book: '照簿开报',
  actual: '据实开报',
})

export interface P7bDocumentTrace {
  readonly action: DocumentTransitionAction
  readonly actionLabel: string
  readonly at: string | null
  readonly note: string | null
  readonly seq: number
}

export interface P7bDocumentEntry {
  readonly id: string
  readonly kind: DocumentKind
  readonly kindLabel: string
  readonly status: DocumentStatus
  readonly statusLabel: string
  readonly version: number
  /** 签发事件的账本序号；0 表示签发位置未在账本中定位到（异常只报不改）。 */
  readonly seq: number
  readonly issuedAt: string | null
  /** 只放行「已签发」文书的批语动作，其余状态在界面上不提供入口。 */
  readonly canDecide: boolean
  readonly trace: readonly P7bDocumentTrace[]
}

export interface P7bDocumentReportView {
  readonly choice: LedgerReportChoice
  readonly label: string
  readonly seq: number
}

export interface P7bDocumentBoard {
  readonly documents: readonly P7bDocumentEntry[]
  readonly reports: readonly P7bDocumentReportView[]
  /** 投影自报的问题条数（重复签发、未启用 kind、未知文书等）；界面只显示计数，不修账。 */
  readonly issueCount: number
  readonly total: number
}

export const EMPTY_DOCUMENT_BOARD: P7bDocumentBoard = Object.freeze({
  documents: Object.freeze([]),
  reports: Object.freeze([]),
  issueCount: 0,
  total: 0,
})

function issuedOriginOf(events: readonly LedgerEvent[]): ReadonlyMap<string, { readonly seq: number; readonly at: string | null }> {
  const origins = new Map<string, { readonly seq: number; readonly at: string | null }>()
  for (const event of events) {
    if (event.kind !== 'document.issued') continue
    const payload = event.payload
    if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) continue
    const document = (payload as { readonly document?: unknown }).document
    if (document === null || typeof document !== 'object' || Array.isArray(document)) continue
    const id = (document as { readonly id?: unknown }).id
    if (typeof id !== 'string' || origins.has(id)) continue
    origins.set(id, Object.freeze({
      seq: event.seq,
      at: projectP7bCalendar(event.requestWorldTime)?.label ?? null,
    }))
  }
  return origins
}

/** 只读：账本 → 文书板。任何分支都不回写事件、不补条、不改序号。 */
export function projectP7bDocumentBoard(events: readonly LedgerEvent[]): P7bDocumentBoard {
  const projection = rebuildDocumentProjection(events)
  const origins = issuedOriginOf(events)
  const documents = projection.documents.map(document => {
    const id = String(document.id)
    const origin = origins.get(id)
    const trace = projection.transitions
      .filter(item => String(item.documentId) === id)
      .map(item => Object.freeze({
        action: item.action,
        actionLabel: P7B_DOCUMENT_ACTION_LABEL[item.action] ?? item.action,
        at: projectP7bCalendar(item.at)?.label ?? null,
        note: isFieldValue(item.note) ? item.note.value : null,
        seq: item.seq,
      }))
    return Object.freeze({
      id,
      kind: document.kind,
      kindLabel: P7B_DOCUMENT_KIND_LABEL[document.kind] ?? document.kind,
      status: document.status,
      statusLabel: P7B_DOCUMENT_STATUS_LABEL[document.status] ?? document.status,
      version: document.version,
      seq: origin?.seq ?? 0,
      issuedAt: origin?.at ?? null,
      canDecide: document.status === 'issued',
      trace: Object.freeze(trace),
    })
  })
  return Object.freeze({
    documents: Object.freeze(documents),
    reports: Object.freeze(projection.reports.map(report => Object.freeze({
      choice: report.choice,
      label: P7B_LEDGER_REPORT_LABEL[report.choice] ?? report.choice,
      seq: report.seq,
    }))),
    issueCount: projection.issues.length,
    total: documents.length,
  })
}
