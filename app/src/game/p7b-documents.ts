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
  planLedgerReport,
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
  /** 只放行「已签发」文书的出示与批语动作，其余状态在界面上不提供入口。 */
  readonly canPresent: boolean
  readonly canDecide: boolean
  /** 已批准文书才可用印；已用印文书才可归档。均由账本当前状态派生。 */
  readonly canSeal: boolean
  readonly canFile: boolean
  readonly trace: readonly P7bDocumentTrace[]
}

export interface P7bDocumentReportView {
  readonly choice: LedgerReportChoice
  readonly label: string
  readonly seq: number
  /** 报部时点的历法只读投影；无法投影时为 null，界面不得补写。 */
  readonly at: string | null
}

export type P7bLedgerReportPlan = 'fresh' | 'already-reported'

export interface P7bDocumentBoard {
  readonly documents: readonly P7bDocumentEntry[]
  readonly reports: readonly P7bDocumentReportView[]
  /** 报部入口的只读判定：由账本投影给出，界面不另立一套「报过没有」。 */
  readonly reportPlan: P7bLedgerReportPlan
  /** 投影自报的问题条数（重复签发、未启用 kind、未知文书等）；界面只显示计数，不修账。 */
  readonly issueCount: number
  readonly total: number
}

export const EMPTY_DOCUMENT_BOARD: P7bDocumentBoard = Object.freeze({
  documents: Object.freeze([]),
  reports: Object.freeze([]),
  reportPlan: 'fresh' as const,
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

/** 报部事件的时点索引：只按 seq 取该事件自己的 requestWorldTime，不推测先后。 */
function reportedAtOf(events: readonly LedgerEvent[]): ReadonlyMap<number, string | null> {
  const at = new Map<number, string | null>()
  for (const event of events) {
    if (event.kind !== 'ledger.reported') continue
    at.set(event.seq, projectP7bCalendar(event.requestWorldTime)?.label ?? null)
  }
  return at
}

/** 只读：账本 → 文书板。任何分支都不回写事件、不补条、不改序号。 */
export function projectP7bDocumentBoard(events: readonly LedgerEvent[]): P7bDocumentBoard {
  const projection = rebuildDocumentProjection(events)
  const origins = issuedOriginOf(events)
  const reportedAt = reportedAtOf(events)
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
      canPresent: document.status === 'issued',
      canDecide: document.status === 'issued',
      canSeal: document.status === 'endorsed',
      canFile: document.status === 'sealed',
      trace: Object.freeze(trace),
    })
  })
  return Object.freeze({
    documents: Object.freeze(documents),
    reports: Object.freeze(projection.reports.map(report => Object.freeze({
      choice: report.choice,
      label: P7B_LEDGER_REPORT_LABEL[report.choice] ?? report.choice,
      seq: report.seq,
      at: reportedAt.get(report.seq) ?? null,
    }))),
    reportPlan: planLedgerReport(projection.reports),
    issueCount: projection.issues.length,
    total: documents.length,
  })
}
