/**
 * P7b 交接 A — 正式开局卷的只读状态视图。
 *
 * 只把 `loadP7bOpening()` 的读取结果压成界面上可读的几行：不写世界、不写身份、
 * 不迁移旧档、不把正式卷混入预览夹具档。案头与存档读同一个函数，避免两处各写一套文案。
 */
import type { P7bOpeningLoadResult, P7bOpeningReceipt, P7bWorldTrail } from './p7b-opening'
import type { P7bDocumentBoard, P7bDocumentEntry } from './p7b-documents'
import type { ExamBoard, ExamOutcome, ExamStage } from '../domain/world/exam'
import { compareWorldTime, type WorldTime } from '../domain/shared/world-time'
import { formalWorldScopeLabel } from './region-scope'

export type FormalWorldState = 'missing' | 'incomplete' | 'ready' | 'stale' | 'rejected'

const EMPTY_TRAIL: P7bWorldTrail = Object.freeze({
  entries: Object.freeze([]),
  allEntries: Object.freeze([]),
  total: 0,
  head: 0,
  contiguous: true,
})

export interface FormalExamSummary {
  readonly stage: ExamStage
  readonly outcome: ExamOutcome | null
  /** 当前世界时是否已到放榜可查时点；未应考或已有结果时为 null。 */
  readonly resultReady: boolean | null
  readonly title: string
  readonly detail: string
}

/** 事务盘回卷的一次性定位目标；null 表示普通检阅，从卷首开始。 */
export type FormalWorldReturnTarget =
  | { readonly kind: 'document'; readonly documentId: string }
  | { readonly kind: 'exam' }
  | { readonly kind: 'report' }

export interface FormalWorldView {
  readonly state: FormalWorldState
  /** 作用域标签（由 region-scope 的正式不变量拼装），与预览夹具标签并列展示，不参与判定。 */
  readonly scope: string
  /** 一行结论，如「正式开局卷 · 嘉靖二年正月初一 · 已入卷 2 件」。 */
  readonly headline: string
  /** 第二行说明：世界、玩家、参数包状态；未立时说明本页仍属预览夹具。 */
  readonly detail: string
  readonly worldId: string | null
  readonly worldTail: string | null
  readonly eventCount: number | null
  /** 玩家姓名与身份来源均从本卷 genesis 回执派生；不向预览目录回读。 */
  readonly playerIdentity: string | null
  readonly playerOrigin: P7bOpeningReceipt['playerOrigin']['kind'] | null
  /** 只读事件尾迹（最近若干件）；未立或无卷时为空，界面不得据此补写。 */
  readonly trail: P7bWorldTrail
  /** 序列自检结论：连续或断档，均由账本 seq 实测得出。 */
  readonly trailNote: string
  /** 已入卷文书件数（只读投影，未立时为 0）；存档与案头同读一处，不各算一套。 */
  readonly documentCount: number
  /** 待批文书件数（账本投影里仍为 issued 的文书）。 */
  readonly documentPending: number
  /** 已下批语文书件数（含批准后的 sealed / filed，向后兼容的聚合口径）。 */
  readonly documentDecided: number
  /** 已批准文书件数（含后续 sealed / filed；批准历史不会因收口动作消失）。 */
  readonly documentEndorsed: number
  /** 已驳回文书件数（rejected）。 */
  readonly documentRejected: number
  /** 已批准、待用印的文书件数（endorsed）。 */
  readonly documentAwaitingSeal: number
  /** 已用印、待归档的文书件数（sealed）。 */
  readonly documentAwaitingFile: number
  /** 已归档文书件数（filed）。 */
  readonly documentArchived: number
  /** 最近一次签发或流转的文书 id，供事务盘回原卷定位；无文书时为 null。 */
  readonly documentLatestId: string | null
  /** 最近活动文书的「种类 · 第 N 版 · 状态」；无文书时为 null，界面不得补写。 */
  readonly documentLatest: string | null
  /** 已报部口径（账本投影）；未报部为 null，界面不得据本地状态推断报过。 */
  readonly reportLabel: string | null
  /** 科举最小链的只读摘要；未立或不可检阅时为 null，不另存阶段。 */
  readonly exam: FormalExamSummary | null
  /** 是否可进入开局卷查看（未立时也可进入去建立）。 */
  readonly canOpen: boolean
}

function trailNoteOf(trail: P7bWorldTrail): string {
  if (trail.contiguous) return `序列 1–${trail.head} 连续 · 只读投影`
  return `序列断档（头 ${trail.head}）· 须复核，不自动修复`
}

function tailOf(worldId: string): string {
  const trimmed = worldId.trim()
  return trimmed.length <= 8 ? trimmed : trimmed.slice(-8)
}

/** 只读汇总：待批 / 已准 / 已驳 / 用印归档进度 / 最近活动文书，全部来自文书板。 */
function documentSummaryOf(board: P7bDocumentBoard): {
  pending: number
  endorsed: number
  rejected: number
  awaitingSeal: number
  awaitingFile: number
  archived: number
  latestId: string | null
  latest: string | null
} {
  let pending = 0
  let endorsed = 0
  let rejected = 0
  let awaitingSeal = 0
  let awaitingFile = 0
  let archived = 0
  let latest: P7bDocumentEntry | null = null
  let latestActivitySeq = 0
  for (const document of board.documents) {
    // 驳回不等于批准：聚合计数把「已准」与「已驳」分开，避免把 rejected 误并进「已批」。
    if (document.status === 'issued') pending += 1
    else if (document.status === 'rejected') rejected += 1
    else endorsed += 1
    if (document.status === 'endorsed') awaitingSeal += 1
    else if (document.status === 'sealed') awaitingFile += 1
    else if (document.status === 'filed') archived += 1
    const activitySeq = document.trace.reduce((max, item) => Math.max(max, item.seq), document.seq)
    if (!latest || activitySeq > latestActivitySeq) {
      latest = document
      latestActivitySeq = activitySeq
    }
  }
  return {
    pending,
    endorsed,
    rejected,
    awaitingSeal,
    awaitingFile,
    archived,
    latestId: latest?.id ?? null,
    latest: latest ? `${latest.kindLabel} · 第 ${latest.version} 版 · ${latest.statusLabel}` : null,
  }
}

/** 科举摘要只复述 ExamBoard 与当前世界时；能否操作仍由开局卷的既有命令闸决定。 */
function examSummaryOf(board: ExamBoard, worldTime: WorldTime): FormalExamSummary {
  const resultReady = board.stage === 'awaiting-result' && board.sitting
    ? compareWorldTime(worldTime, board.sitting.resultAvailableAt) >= 0
    : null
  let title = '科举 · 尚未报名'
  let detail = '报名与应考只在正式开局卷办理'
  if (board.stage === 'registered') {
    title = '科举 · 已报名 尚未应考'
    detail = `报名 seq ${board.registration?.seq ?? '—'} · 应考时限与结果以开局卷为准`
  } else if (board.stage === 'awaiting-result') {
    title = resultReady ? '科举 · 候榜已至可查时点' : '科举 · 候榜中'
    const availableAt = board.sitting?.resultAvailableAt
    detail = resultReady
      ? `应考 seq ${board.sitting?.seq ?? '—'} · 进开局卷查阅放榜结果`
      : `应考 seq ${board.sitting?.seq ?? '—'}${availableAt ? ` · 可查时点 day ${availableAt.day} · ${availableAt.period}` : ''}`
  } else if (board.stage === 'candidate') {
    title = '科举 · 已放榜 候补候选'
    detail = `放榜 seq ${board.result?.seq ?? '—'} · 候补不是官职或授权`
  } else if (board.stage === 'not-listed') {
    title = '科举 · 已放榜 未列名'
    detail = `放榜 seq ${board.result?.seq ?? '—'} · 不生成官职或候补排期`
  }
  return Object.freeze({
    stage: board.stage,
    outcome: board.outcome,
    resultReady,
    title,
    detail,
  })
}

function readyView(receipt: P7bOpeningReceipt, state: 'ready' | 'stale'): FormalWorldView {
  const calendar = receipt.calendarLabel ?? 'worldDay 1 · 晨'
  const reported = receipt.documentBoard.reports[0] ?? null
  const summary = documentSummaryOf(receipt.documentBoard)
  const sourceLabel = receipt.playerOrigin.kind === 'preview'
    ? `预览卷导入 · ${receipt.playerOrigin.previewWorldId} / ${receipt.playerOrigin.slug}`
    : '本卷新建玩家'
  const playerIdentity = `玩家 ${receipt.displayName} · 身份来源 ${sourceLabel}`
  const base = state === 'stale'
    ? `世界 ${tailOf(receipt.worldId)} · 玩家 ${receipt.displayName} · 旧参数包只读保留，不迁移、不重解释`
    : `世界 ${tailOf(receipt.worldId)} · 玩家 ${receipt.displayName} · 参数包与当前配置一致`
  return Object.freeze({
    state,
    scope: formalWorldScopeLabel(),
    headline: reported
      ? `正式开局卷 · ${calendar} · 已入卷 ${receipt.eventCount} 件 · 文书 ${receipt.documentBoard.total} 件 · 报部 ${reported.label}`
      : `正式开局卷 · ${calendar} · 已入卷 ${receipt.eventCount} 件 · 文书 ${receipt.documentBoard.total} 件`,
    detail: base,
    worldId: receipt.worldId,
    worldTail: tailOf(receipt.worldId),
    eventCount: receipt.eventCount,
    playerIdentity,
    playerOrigin: receipt.playerOrigin.kind,
    trail: receipt.trail,
    trailNote: trailNoteOf(receipt.trail),
    documentCount: receipt.documentBoard.total,
    documentPending: summary.pending,
    documentDecided: summary.endorsed + summary.rejected,
    documentEndorsed: summary.endorsed,
    documentRejected: summary.rejected,
    documentAwaitingSeal: summary.awaitingSeal,
    documentAwaitingFile: summary.awaitingFile,
    documentArchived: summary.archived,
    documentLatestId: summary.latestId,
    documentLatest: summary.latest,
    reportLabel: reported?.label ?? null,
    exam: examSummaryOf(receipt.exam, receipt.worldTime),
    canOpen: true,
  })
}

/** 纯函数：把读取结果转成界面视图；不访问存储、不创建身份、不改写任何卷。 */
export function describeFormalWorld(result: P7bOpeningLoadResult): FormalWorldView {
  if (result.status === 'ready' || result.status === 'stale') return readyView(result.receipt, result.status)
  if (result.status === 'incomplete') {
    return Object.freeze({
      state: 'incomplete' as const,
      scope: formalWorldScopeLabel(),
      headline: '正式开局卷未完成',
      detail: `预约 ${tailOf(result.worldId)} 尚未完成绑定；进入开局卷可继续同一预约，不另开卷`,
      worldId: result.worldId,
      worldTail: tailOf(result.worldId),
      eventCount: null,
      playerIdentity: null,
      playerOrigin: null,
      trail: EMPTY_TRAIL,
      trailNote: '',
      documentCount: 0,
      documentPending: 0,
      documentDecided: 0,
      documentEndorsed: 0,
      documentRejected: 0,
      documentAwaitingSeal: 0,
      documentAwaitingFile: 0,
      documentArchived: 0,
      documentLatestId: null,
      documentLatest: null,
      reportLabel: null,
      exam: null,
      canOpen: true,
    })
  }
  if (result.status === 'rejected') {
    return Object.freeze({
      state: 'rejected' as const,
      scope: formalWorldScopeLabel(),
      headline: '正式开局卷未能检阅',
      detail: `${result.reason}；未改写、未删除任何旧卷`,
      worldId: null,
      worldTail: null,
      eventCount: null,
      playerIdentity: null,
      playerOrigin: null,
      trail: EMPTY_TRAIL,
      trailNote: '',
      documentCount: 0,
      documentPending: 0,
      documentDecided: 0,
      documentEndorsed: 0,
      documentRejected: 0,
      documentAwaitingSeal: 0,
      documentAwaitingFile: 0,
      documentArchived: 0,
      documentLatestId: null,
      documentLatest: null,
      reportLabel: null,
      exam: null,
      canOpen: true,
    })
  }
  return Object.freeze({
    state: 'missing' as const,
    scope: formalWorldScopeLabel(),
    headline: '正式开局卷未立',
    detail: '本页案头、事务盘与存档仍属永济县 · 架空预览；正式世界须在立志纸另立，两者分库不互相推导',
    worldId: null,
    worldTail: null,
    eventCount: null,
    playerIdentity: null,
    playerOrigin: null,
    trail: EMPTY_TRAIL,
    trailNote: '',
    documentCount: 0,
    documentPending: 0,
    documentDecided: 0,
    documentEndorsed: 0,
    documentRejected: 0,
    documentAwaitingSeal: 0,
    documentAwaitingFile: 0,
    documentArchived: 0,
    documentLatestId: null,
    documentLatest: null,
    reportLabel: null,
    exam: null,
    canOpen: true,
  })
}
