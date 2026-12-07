import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { ArrowRight, BookOpenCheck, Check, Clock3, FileCheck2, FileText, GraduationCap, Landmark, RotateCcw, ScrollText, X } from 'lucide-react'
import { useOverlayDialog } from './Overlays'
import { FolioSlip } from './FolioSlip'
import { WorldTrailEntryRow } from './WorldTrailEntry'
import {
  advanceP7bWorldOnePeriod,
  chooseP7bPlayerGoal,
  createP7bOpening,
  decideP7bOpeningDocument,
  issueP7bOpeningDocument,
  loadP7bOpening,
  loadP7bPreviewPlayerSources,
  P7B_DOCUMENT_NOTE_MAX_LENGTH,
  p7bOpeningConfig,
  publishP7bExamResult,
  registerP7bExam,
  reportP7bLedger,
  sitP7bExam,
  transitionP7bOpeningDocument,
  type P7bOpeningReceipt,
  type P7bPreviewPlayerSource,
} from '../game/p7b-opening'
import type { LedgerReportChoice } from '../domain/world/document'
import { compareWorldTime } from '../domain/shared/world-time'
import { isExamSittingOpenAt } from '../application/world/exam-policy'
import type { PlayerGenesisRequest } from '../application/world/genesis'
import { p7bParameterRegistry, p7bParameterStatusLabels } from '../game/p7b-parameter-registry'
import { readCommandRefusal } from '../game/command-refusal'
import { readOpeningFailure } from '../game/opening-feedback'
import type { FormalWorldReturnTarget } from '../game/formal-world-status'

type OpeningView =
  | { readonly status: 'loading' }
  | { readonly status: 'missing' }
  | { readonly status: 'incomplete'; readonly worldId: string; readonly resume: PlayerGenesisRequest | null }
  | { readonly status: 'ready'; readonly receipt: P7bOpeningReceipt }
  | { readonly status: 'stale'; readonly receipt: P7bOpeningReceipt }
  | { readonly status: 'error'; readonly reason: string }

type P7bExamAction = 'register' | 'sit' | 'publish'
type P7bDecisionReview =
  | { readonly kind: 'report'; readonly choice: LedgerReportChoice }
  | { readonly kind: 'document'; readonly documentId: string; readonly action: 'endorsed' | 'rejected'; readonly note: string }

type P7bSuccessFocus =
  | { readonly kind: 'report' }
  | { readonly kind: 'goal' }
  | { readonly kind: 'advance' }
  | { readonly kind: 'document'; readonly documentId: string; readonly reveal?: boolean }
  | { readonly kind: 'exam'; readonly target: 'registration' | 'outcome' }

type P7bLeaveRequest = {
  readonly documentIds: readonly string[]
  readonly leave: () => void
}

type OpeningSection = 'goal' | 'exam' | 'documents' | 'report' | 'trail'

const openingSections: ReadonlyArray<{ readonly id: OpeningSection; readonly label: string }> = [
  { id: 'goal', label: '志向' },
  { id: 'exam', label: '科举' },
  { id: 'documents', label: '文书' },
  { id: 'report', label: '报部' },
  { id: 'trail', label: '时序' },
]

const reportChoiceLabels: Readonly<Record<LedgerReportChoice, string>> = {
  book: '照簿开报',
  actual: '据实开报',
}

const examDeadlineLabel = `day ${p7bOpeningConfig.exam.sittingDeadline.day} · ${p7bOpeningConfig.exam.sittingDeadline.period}`

interface P7bCommandError {
  readonly reason: string
  readonly committed: boolean
  readonly refreshed: boolean
}

function P7bCommandErrorNotice({ error, subject, onReload }: {
  readonly error: P7bCommandError | null
  readonly subject: string
  readonly onReload: () => void
}) {
  const reduceMotion = useReducedMotion()
  const code = error?.reason.split(':').at(-1) ?? ''
  const reading = code ? readCommandRefusal(code) : null
  const title = error?.committed
    ? `${subject}已入卷，但回执未能刷新`
    : error?.refreshed ? '本次未重复写入，已按最新账本刷新' : reading?.title ?? '状态未改变'
  const detail = error?.committed
    ? '请重新检阅确认现状，勿重复提交'
    : error?.refreshed
      ? '本次请求未写入，世界时未因本次操作推进；按钮、文书与事件序列已切换到最新回执'
      : reading?.registered
        ? `${reading.detail}本次请求未写入，账本与世界时未改写`
        : '当前状态不接受这次操作；本次请求未写入，账本与世界时未改写'
  return (
    <AnimatePresence initial={false}>
      {error && (
        <motion.div
          className={`p7b-opening-error${error.refreshed ? ' is-recovered' : ''}`}
          role="alert"
          data-command-reason={error.reason}
          data-recovered={error.refreshed ? 'true' : 'false'}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -3 }}
          transition={{ duration: reduceMotion ? 0 : .18 }}
        >
          <b>{title}</b>
          <span>{detail}</span>
          {!error.refreshed && <button type="button" className="text-button" onClick={onReload}><RotateCcw size={12} />重新检阅</button>}
        </motion.div>
      )}
    </AnimatePresence>
  )
}

function P7bDecisionReviewPanel({ title, detail, note, pending, restoreOpenerFocus = true, confirmLabel, reviewAttribute, confirmAttribute, cancelAttribute, attributeValue, onConfirm, onCancel }: {
  readonly title: string
  readonly detail: string
  readonly note?: string | null
  readonly pending: boolean
  /** 离开复核取消后由调用方把焦点送回原草稿，不回落到出口按钮。 */
  readonly restoreOpenerFocus?: boolean
  readonly reviewAttribute: string
  readonly confirmAttribute: string
  readonly cancelAttribute: string
  readonly attributeValue: string
  readonly confirmLabel: string
  readonly onConfirm: () => void
  readonly onCancel: () => void
}) {
  const reduceMotion = useReducedMotion()
  const panelRef = useRef<HTMLDivElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const titleId = `p7b-review-title-${useId().replace(/:/g, '')}`
  const openerRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const frame = requestAnimationFrame(() => cancelRef.current?.focus({ preventScroll: true }))
    return () => {
      cancelAnimationFrame(frame)
      if (restoreOpenerFocus && openerRef.current?.isConnected) requestAnimationFrame(() => openerRef.current?.focus({ preventScroll: true }))
    }
  }, [])

  return (
    <motion.div
      ref={panelRef}
      className="p7b-decision-review"
      role="group"
      aria-labelledby={titleId}
      {...{ [reviewAttribute]: attributeValue }}
      initial={{ opacity: 0, y: reduceMotion ? 0 : 5 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: reduceMotion ? 0 : -4 }}
      transition={{ duration: reduceMotion ? 0 : .18, ease: 'easeOut' }}
      onKeyDown={event => {
        if (event.key === 'Escape' && !pending) {
          event.preventDefault()
          event.stopPropagation()
          onCancel()
        }
      }}
    >
      <header>
        <FileCheck2 size={14} />
        <b id={titleId}>{title}</b>
        <small>入卷后不可改口</small>
      </header>
      <p>{detail}</p>
      {note !== undefined && (
        <blockquote className={note?.trim() ? '' : 'is-blank'}>
          {note?.trim() ? note : '批语留白 · 按既有规则记为未知'}
        </blockquote>
      )}
      <footer>
        <button ref={cancelRef} type="button" className="text-button" {...{ [cancelAttribute]: attributeValue }} disabled={pending} onClick={onCancel}>返回修改</button>
        <button type="button" className="outline-button p7b-review-confirm" {...{ [confirmAttribute]: attributeValue }} disabled={pending} onClick={onConfirm}>
          {pending ? '正在入卷…' : confirmLabel}<ArrowRight size={13} />
        </button>
      </footer>
    </motion.div>
  )
}

export function P7bOpening({ returnTarget = null, onClose, returnContext, onReturnContext }: { returnTarget?: FormalWorldReturnTarget | null, onClose: () => void, returnContext?: { label: string; detail: string } | null, onReturnContext?: () => void }) {
  const reduceMotion = useReducedMotion()
  const dialogRef = useOverlayDialog<HTMLElement>('#p7b-opening-title')
  const [view, setView] = useState<OpeningView>({ status: 'loading' })
  const [displayName, setDisplayName] = useState('')
  const [openingMode, setOpeningMode] = useState<'new' | 'preview'>('new')
  const [previewSources, setPreviewSources] = useState<readonly P7bPreviewPlayerSource[]>([])
  const [selectedPreviewWorldId, setSelectedPreviewWorldId] = useState('')
  const [pending, setPending] = useState(false)
  const [advancing, setAdvancing] = useState(false)
  const [advanceError, setAdvanceError] = useState<P7bCommandError | null>(null)
  const [documentPending, setDocumentPending] = useState<string | null>(null)
  const [documentNotes, setDocumentNotes] = useState<Readonly<Record<string, string>>>({})
  const [documentError, setDocumentError] = useState<P7bCommandError | null>(null)
  const [reportPending, setReportPending] = useState<LedgerReportChoice | null>(null)
  const [reportError, setReportError] = useState<P7bCommandError | null>(null)
  const [decisionReview, setDecisionReview] = useState<P7bDecisionReview | null>(null)
  const [leaveRequest, setLeaveRequest] = useState<P7bLeaveRequest | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [trailExpanded, setTrailExpanded] = useState(false)
  const [goalPending, setGoalPending] = useState(false)
  const [goalOptionsOpen, setGoalOptionsOpen] = useState(false)
  const [goalError, setGoalError] = useState<P7bCommandError | null>(null)
  const [examPending, setExamPending] = useState<P7bExamAction | null>(null)
  const [examError, setExamError] = useState<P7bCommandError | null>(null)
  const [successFocus, setSuccessFocus] = useState<P7bSuccessFocus | null>(null)
  const [returnHighlight, setReturnHighlight] = useState<string | null>(null)
  const [activeSection, setActiveSection] = useState<OpeningSection | null>(null)
  const programmaticSection = useRef<OpeningSection | null>(null)
  const returnLocationHandled = useRef(false)
  const documentListRef = useRef<HTMLOListElement>(null)
  const reportResultRef = useRef<HTMLParagraphElement>(null)
  const examChainRef = useRef<HTMLElement>(null)
  const sectionRefs = useRef<Record<OpeningSection, HTMLElement | null>>({
    goal: null, exam: null, documents: null, report: null, trail: null,
  })
  const sectionNavRef = useRef<HTMLElement>(null)
  const reloadReadingPosition = useRef<{ top: number; restoreFocus: boolean } | null>(null)
  const hasReceiptRef = useRef(false)

  const readingChromeHeight = (scroller: HTMLElement, reserveNav = false) => {
    const headerHeight = scroller.querySelector<HTMLElement>('.p7b-opening-head')?.getBoundingClientRect().height ?? 0
    const nav = sectionNavRef.current
    const navVisible = reserveNav || nav?.dataset.stuck === 'true'
    const navHeight = navVisible ? nav?.getBoundingClientRect().height ?? 0 : 0
    return headerHeight + navHeight
  }

  const revealSection = (target: HTMLElement, block: 'start' | 'center' = 'start', section?: OpeningSection) => {
    const scroller = dialogRef.current
    if (!scroller) return
    const headerHeight = readingChromeHeight(scroller, true)
    const scrollerRect = scroller.getBoundingClientRect()
    const targetRect = target.getBoundingClientRect()
    const absoluteTop = targetRect.top - scrollerRect.top + scroller.scrollTop
    const top = block === 'center'
      ? absoluteTop - (scroller.clientHeight - headerHeight - targetRect.height) / 2
      : absoluteTop - headerHeight - 14
    programmaticSection.current = section ?? null
    if (section) setActiveSection(section)
    scroller.scrollTo({ top: Math.max(0, top), behavior: reduceMotion ? 'auto' : 'smooth' })
    target.focus({ preventScroll: true })
  }

  const locateSection = (section: OpeningSection) => {
    const target = sectionRefs.current[section]
    if (target) revealSection(target, 'start', section)
  }

  const reload = useCallback(async () => {
    const scroller = dialogRef.current
    if (scroller && hasReceiptRef.current) {
      reloadReadingPosition.current = {
        top: scroller.scrollTop,
        restoreFocus: scroller.contains(document.activeElement),
      }
    }
    setView({ status: 'loading' })
    setError(null)
    setSuccessFocus(null)
    setAdvanceError(null)
    setDocumentError(null)
    setReportError(null)
    setGoalError(null)
    setExamError(null)
    setDecisionReview(null)
    setLeaveRequest(null)
    setGoalOptionsOpen(false)
    const result = await loadP7bOpening()
    if (result.status === 'ready') setView({ status: 'ready', receipt: result.receipt })
    else if (result.status === 'stale') setView({ status: 'stale', receipt: result.receipt })
    else if (result.status === 'incomplete') setView({ status: 'incomplete', worldId: result.worldId, resume: result.resume })
    else if (result.status === 'missing') setView({ status: 'missing' })
    else setView({ status: 'error', reason: result.reason })
    if (result.status === 'missing' || result.status === 'incomplete') {
      const resume = result.status === 'incomplete' ? result.resume : null
      if (resume) {
        setOpeningMode(resume.mode)
        if (resume.mode === 'new') setDisplayName(resume.displayName)
      }
      const sources = await loadP7bPreviewPlayerSources()
      setPreviewSources(sources)
      setSelectedPreviewWorldId(resume?.mode === 'preview'
        ? resume.source.previewWorldId
        : sources[0]?.source.previewWorldId ?? '')
    }
  }, [])

  useEffect(() => { void reload() }, [reload])

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const selected = previewSources.find(item => item.source.previewWorldId === selectedPreviewWorldId)
    const resume = view.status === 'incomplete' ? view.resume : null
    const request = resume?.mode === 'new'
      ? { mode: 'new' as const, displayName: resume.displayName }
      : resume?.mode === 'preview'
        ? { mode: 'preview' as const, ...resume.source }
        : openingMode === 'new'
          ? { mode: 'new' as const, displayName }
          : selected
            ? { mode: 'preview' as const, ...selected.source }
            : null
    if (pending || (!resume && openingMode === 'new' && !displayName.trim()) || !request) return
    setPending(true)
    setError(null)
    const result = await createP7bOpening(request)
    if (result.status === 'ready') setView({ status: 'ready', receipt: result.receipt })
    else if (result.status === 'stale') setView({ status: 'stale', receipt: result.receipt })
    else {
      if (result.status === 'incomplete') {
        setView({ status: 'incomplete', worldId: result.worldId, resume: result.resume })
        if (result.resume) {
          setOpeningMode(result.resume.mode)
          if (result.resume.mode === 'new') setDisplayName(result.resume.displayName)
          else setSelectedPreviewWorldId(result.resume.source.previewWorldId)
        }
      }
      setError(result.reason)
    }
    setPending(false)
  }

  const chooseGoal = async (aspirationCode: string) => {
    if (goalPending) return
    setGoalPending(true)
    setGoalError(null)
    const result = await chooseP7bPlayerGoal(aspirationCode, receipt?.streamHead)
    if (result.status === 'committed') {
      setView({ status: result.receipt.configCurrent ? 'ready' : 'stale', receipt: result.receipt })
      setGoalOptionsOpen(false)
      setSuccessFocus({ kind: 'goal' })
    } else {
      if (result.receipt) {
        setView({ status: result.receipt.configCurrent ? 'ready' : 'stale', receipt: result.receipt })
        setGoalOptionsOpen(false)
      }
      setGoalError({ reason: result.reason, committed: result.committed === true, refreshed: result.refreshed === true })
    }
    setGoalPending(false)
  }

  const runExam = async (action: P7bExamAction) => {
    if (examPending) return
    setExamPending(action)
    setExamError(null)
    const viewHead = receipt?.streamHead
    const result = action === 'register'
      ? await registerP7bExam(viewHead)
      : action === 'sit' ? await sitP7bExam(viewHead) : await publishP7bExamResult(viewHead)
    if (result.status === 'committed') {
      setView({ status: result.receipt.configCurrent ? 'ready' : 'stale', receipt: result.receipt })
      setSuccessFocus({ kind: 'exam', target: action === 'register' ? 'registration' : 'outcome' })
    } else {
      if (result.receipt) setView({ status: result.receipt.configCurrent ? 'ready' : 'stale', receipt: result.receipt })
      setExamError({ reason: result.reason, committed: result.committed === true, refreshed: result.refreshed === true })
    }
    setExamPending(null)
  }

  const advance = async () => {
    if (advancing) return
    setAdvancing(true)
    setAdvanceError(null)
    const result = await advanceP7bWorldOnePeriod(receipt?.streamHead)
    if (result.status === 'advanced') {
      const nextState: 'ready' | 'stale' = result.receipt.configCurrent ? 'ready' : 'stale'
      setView({ status: nextState, receipt: result.receipt })
      setSuccessFocus({ kind: 'advance' })
    } else {
      if (result.receipt) setView({ status: result.receipt.configCurrent ? 'ready' : 'stale', receipt: result.receipt })
      setAdvanceError({ reason: result.reason, committed: result.committed === true, refreshed: result.refreshed === true })
    }
    setAdvancing(false)
  }

  const receipt = view.status === 'ready' || view.status === 'stale' ? view.receipt : null
  hasReceiptRef.current = receipt !== null

  const unsavedNoteDocumentIds = Object.entries(documentNotes)
    .filter(([documentId, note]) => note.trim().length > 0
      && receipt?.documentBoard.documents.some(document => document.id === documentId && document.canDecide) === true)
    .map(([documentId]) => documentId)

  useEffect(() => {
    if (unsavedNoteDocumentIds.length === 0) return
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warnBeforeUnload)
    return () => window.removeEventListener('beforeunload', warnBeforeUnload)
  }, [unsavedNoteDocumentIds.length])

  const requestLeave = useCallback((leave: () => void) => {
    if (documentPending) return
    if (unsavedNoteDocumentIds.length === 0) {
      leave()
      return
    }
    setDecisionReview(null)
    setLeaveRequest({ documentIds: unsavedNoteDocumentIds, leave })
  }, [unsavedNoteDocumentIds, documentPending])

  const cancelLeave = useCallback(() => {
    const firstDocumentId = leaveRequest?.documentIds[0]
    setLeaveRequest(null)
    if (!firstDocumentId) return
    const documentNode = documentListRef.current?.querySelector<HTMLElement>(`[data-document-id="${CSS.escape(firstDocumentId)}"]`)
    if (documentNode) revealSection(documentNode, 'center')
    requestAnimationFrame(() => {
      documentListRef.current?.querySelector<HTMLTextAreaElement>(`[data-document-id="${CSS.escape(firstDocumentId)}"] [data-document-note]`)?.focus({ preventScroll: true })
    })
  }, [leaveRequest])

  useEffect(() => {
    if (!leaveRequest) return
    const frame = requestAnimationFrame(() => {
      const firstDocumentId = leaveRequest.documentIds[0]
      if (!firstDocumentId) return
      const target = documentListRef.current?.querySelector<HTMLElement>(`[data-document-id="${CSS.escape(firstDocumentId)}"]`)
      if (target) revealSection(target, 'center')
      target?.querySelector<HTMLButtonElement>('[data-leave-cancel]')?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [leaveRequest])

  useEffect(() => {
    if (!receipt) return
    const scroller = dialogRef.current
    if (!scroller || !receipt) return
    let frame = 0
    const syncReadingChrome = () => {
      const header = scroller.querySelector<HTMLElement>('.p7b-opening-head')
      const headerRect = header?.getBoundingClientRect()
      if (headerRect) scroller.style.setProperty('--p7b-opening-head-height', `${Math.round(headerRect.height)}px`)
      const nav = sectionNavRef.current
      if (nav && headerRect) {
        const navRect = nav.getBoundingClientRect()
        nav.dataset.stuck = String(navRect.top <= headerRect.bottom + 1 && navRect.bottom > headerRect.bottom + 1)
      }
    }
    const updateCurrentSection = () => {
      frame = 0
      syncReadingChrome()
      if (programmaticSection.current) return
      const headerHeight = readingChromeHeight(scroller)
      const line = scroller.getBoundingClientRect().top + headerHeight + 16
      const positions = openingSections.map(section => ({
        id: section.id,
        top: sectionRefs.current[section.id]?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY,
      })).filter(section => Number.isFinite(section.top)).sort((left, right) => left.top - right.top)
      let current: OpeningSection = positions[0]?.id ?? 'goal'
      for (let index = 0; index < positions.length; index += 1) {
        const section = positions[index]
        const nextTop = positions[index + 1]?.top ?? Number.POSITIVE_INFINITY
        if (section.top <= line && line < nextTop) {
          current = section.id
          break
        }
        if (section.top <= line) current = section.id
      }
      setActiveSection(previous => previous === current ? previous : current)
    }
    const onScroll = () => {
      if (programmaticSection.current) return
      if (!frame) frame = requestAnimationFrame(updateCurrentSection)
    }
    const interruptProgrammaticScroll = () => {
      programmaticSection.current = null
      onScroll()
    }
    updateCurrentSection()
    const resizeObserver = new ResizeObserver(syncReadingChrome)
    const header = scroller.querySelector<HTMLElement>('.p7b-opening-head')
    if (header) resizeObserver.observe(header)
    if (sectionNavRef.current) resizeObserver.observe(sectionNavRef.current)
    scroller.addEventListener('scroll', onScroll, { passive: true })
    scroller.addEventListener('wheel', interruptProgrammaticScroll, { passive: true })
    scroller.addEventListener('pointerdown', interruptProgrammaticScroll, { passive: true })
    scroller.addEventListener('touchstart', interruptProgrammaticScroll, { passive: true })
    scroller.addEventListener('keydown', interruptProgrammaticScroll)
    return () => {
      scroller.removeEventListener('scroll', onScroll)
      scroller.removeEventListener('wheel', interruptProgrammaticScroll)
      scroller.removeEventListener('pointerdown', interruptProgrammaticScroll)
      scroller.removeEventListener('touchstart', interruptProgrammaticScroll)
      scroller.removeEventListener('keydown', interruptProgrammaticScroll)
      if (frame) cancelAnimationFrame(frame)
      resizeObserver.disconnect()
    }
  }, [receipt])

  // 事务盘回卷只在首次可读回执时定位一次；后续刷新不重复滚动或抢焦。
  useEffect(() => {
    if (!returnTarget || !receipt || returnLocationHandled.current) return
    let highlight: string
    if (returnTarget.kind === 'document') {
      if (!receipt.documentBoard.documents.some(item => item.id === returnTarget.documentId)) return
      highlight = returnTarget.documentId
    } else if (returnTarget.kind === 'report') {
      if (!receipt.documentBoard.reports[0]) return
      highlight = 'report'
    } else {
      highlight = 'exam'
    }
    const frame = requestAnimationFrame(() => {
      const target = returnTarget.kind === 'exam'
        ? examChainRef.current
        : returnTarget.kind === 'report'
          ? reportResultRef.current
          : documentListRef.current?.querySelector<HTMLElement>(`[data-document-id="${CSS.escape(returnTarget.documentId)}"]`)
      if (!target) return
      returnLocationHandled.current = true
      revealSection(target, 'center')
      setReturnHighlight(highlight)
    })
    return () => cancelAnimationFrame(frame)
  }, [returnTarget, receipt, reduceMotion])

  useEffect(() => {
    const position = reloadReadingPosition.current
    if (!position || !receipt || returnTarget) return
    reloadReadingPosition.current = null
    const frame = requestAnimationFrame(() => {
      const scroller = dialogRef.current
      if (!scroller) return
      scroller.scrollTo({ top: position.top, behavior: 'auto' })
      if (position.restoreFocus) scroller.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [receipt, returnTarget])

  useEffect(() => {
    if (!returnHighlight) return
    const timer = window.setTimeout(() => setReturnHighlight(null), reduceMotion ? 0 : 1800)
    return () => window.clearTimeout(timer)
  }, [returnHighlight, reduceMotion])

  // 只有本轮成功命令才登记焦点；普通加载、刷新与重开旧卷不抢焦点。
  useEffect(() => {
    if (!successFocus || !receipt) return
    const frame = requestAnimationFrame(() => {
      const target = successFocus.kind === 'report'
        ? reportResultRef.current
        : successFocus.kind === 'goal'
          ? dialogRef.current?.querySelector<HTMLElement>('[data-player-goal-statement]') ?? null
          : successFocus.kind === 'advance'
            ? dialogRef.current?.querySelector<HTMLElement>('[data-advance-result]') ?? null
            : successFocus.kind === 'exam'
              ? examChainRef.current?.querySelector<HTMLElement>(`[data-exam-result="${successFocus.target}"]`)
              : documentListRef.current?.querySelector<HTMLElement>(`[data-document-id="${CSS.escape(successFocus.documentId)}"]`)
      if (!target) return
      if (successFocus.kind === 'document' && successFocus.reveal) {
        revealSection(target, 'center', 'documents')
        setReturnHighlight(target.getAttribute('data-document-id'))
      } else {
        target.focus({ preventScroll: true })
      }
      setSuccessFocus(null)
    })
    return () => cancelAnimationFrame(frame)
  }, [successFocus, receipt])

  const committedResume = view.status === 'incomplete' ? view.resume : null
  const configReadOnly = view.status === 'stale'
  const selectedPreviewSource = previewSources.find(item => item.source.previewWorldId === selectedPreviewWorldId) ?? null
  const resumePreviewSource = committedResume?.mode === 'preview'
    && committedResume.source.previewWorldId === selectedPreviewWorldId ? committedResume.source : null
  const previewSelectionReady = committedResume !== null || Boolean(selectedPreviewSource ?? resumePreviewSource)
  const currentAspiration = receipt?.playerGoal
    ? p7bOpeningConfig.aspirations.find(item => item.code === receipt.playerGoal?.aspirationCode) ?? null
    : null
  const examResultReady = Boolean(receipt?.exam.sitting
    && compareWorldTime(receipt.worldTime, receipt.exam.sitting.resultAvailableAt) >= 0)
  const examSittingClosed = receipt?.configCurrent === true
    && !receipt.exam.sitting
    && !isExamSittingOpenAt(receipt.worldTime)
  const examAction: P7bExamAction | null = receipt?.exam.stage === 'idle'
    ? 'register'
    : receipt?.exam.stage === 'registered' && !examSittingClosed
      ? 'sit'
      : receipt?.exam.stage === 'awaiting-result' && examResultReady ? 'publish' : null
  const examShowsClosedSitting = receipt !== null
    && !receipt.exam.sitting
    && receipt.exam.stage !== 'idle'
    && examSittingClosed
  const openingFailure = error ? readOpeningFailure(error, 'create') : null
  const examStepIndex = receipt?.exam.stage === 'idle' ? 0
    : receipt?.exam.stage === 'registered' ? 1
      : receipt?.exam.stage === 'awaiting-result' ? 2 : 3

  const applyDocumentResult = (
    result: Awaited<ReturnType<typeof issueP7bOpeningDocument>>,
    focusDocumentId?: string,
    revealDocument = false,
  ) => {
    if (result.status === 'committed') {
      setView({ status: result.receipt.configCurrent ? 'ready' : 'stale', receipt: result.receipt })
      if (focusDocumentId) setSuccessFocus({ kind: 'document', documentId: focusDocumentId, reveal: revealDocument })
      setDocumentError(null)
    } else {
      if (result.receipt) setView({ status: result.receipt.configCurrent ? 'ready' : 'stale', receipt: result.receipt })
      setDocumentError({ reason: result.reason, committed: result.committed === true, refreshed: result.refreshed === true })
    }
    setDocumentPending(null)
  }

  const issue = async (kind: 'xiangwen' | 'chengwen') => {
    if (documentPending) return
    setDocumentPending(`issue:${kind}`)
    setDocumentError(null)
    const previousDocumentIds = new Set(receipt?.documentBoard.documents.map(document => document.id) ?? [])
    const result = await issueP7bOpeningDocument(kind, receipt?.streamHead)
    const issuedDocumentId = result.status === 'committed'
      ? result.receipt.documentBoard.documents.find(document => !previousDocumentIds.has(document.id))?.id
      : undefined
    applyDocumentResult(result, issuedDocumentId, true)
  }

  const decide = async (review: Extract<P7bDecisionReview, { kind: 'document' }>) => {
    if (documentPending) return
    setDocumentPending(review.documentId)
    setDocumentError(null)
    const result = await decideP7bOpeningDocument(review.documentId, review.action, review.note, receipt?.streamHead)
    applyDocumentResult(result, review.documentId)
    if (result.status === 'committed' || result.receipt) {
      setDecisionReview(null)
      setLeaveRequest(null)
    }
    if (result.status === 'committed') {
      setDocumentNotes(current => {
        const next = { ...current }
        delete next[review.documentId]
        return next
      })
    }
  }

  const transition = async (documentId: string, action: 'presented' | 'sealed' | 'filed') => {
    if (documentPending) return
    setDocumentPending(`${documentId}:${action}`)
    setDocumentError(null)
    applyDocumentResult(await transitionP7bOpeningDocument(documentId, action, receipt?.streamHead), documentId)
  }

  // 报部二选一：只入卷「选了哪一口径」，界面不代写数额、不预判差额性质。
  const report = async (choice: LedgerReportChoice) => {
    if (reportPending) return
    setReportPending(choice)
    setReportError(null)
    const result = await reportP7bLedger(choice, receipt?.streamHead)
    if (result.status === 'committed') {
      setView({ status: result.receipt.configCurrent ? 'ready' : 'stale', receipt: result.receipt })
      setSuccessFocus({ kind: 'report' })
      setReportError(null)
      setDecisionReview(null)
    } else {
      if (result.receipt) {
        setView({ status: result.receipt.configCurrent ? 'ready' : 'stale', receipt: result.receipt })
        setDecisionReview(null)
      }
      setReportError({ reason: result.reason, committed: result.committed === true, refreshed: result.refreshed === true })
    }
    setReportPending(null)
  }

  return (
    <motion.section className="overlay-backdrop p7b-opening-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduceMotion ? 0 : .18 }} onMouseDown={event => { if (event.target === event.currentTarget) requestLeave(onClose) }}>
      <motion.article
        ref={dialogRef}
        className="p7b-opening-paper"
        role="dialog"
        aria-modal="true"
        aria-labelledby="p7b-opening-title"
        tabIndex={-1}
        initial={{ opacity: 0, y: reduceMotion ? 0 : 24 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: reduceMotion ? 0 : 16 }}
        transition={{ type: 'spring', stiffness: 230, damping: 28 }}
        onKeyDown={event => {
          if (event.key !== 'Escape' || event.defaultPrevented) return
          event.preventDefault()
          event.stopPropagation()
          if (leaveRequest) {
            if (!documentPending) cancelLeave()
          } else {
            requestLeave(onClose)
          }
        }}
      >
        <header className="p7b-opening-head">
          <div><span className="eyebrow">P7b / 正式开局 · canonical genesis</span><h2 id="p7b-opening-title" tabIndex={-1}>嘉靖二年，从沛县起卷。</h2><p>正式世界、玩家与科举最小链共用同一账本；任官、关系与完整官场仍未开放，县治、县界、河段、设施、地图与官员辖权继续留白。</p></div>
          <div className="p7b-opening-head-actions">
            {returnContext && onReturnContext && <FolioSlip compact mark="回" label={returnContext.label} detail={returnContext.detail} onClick={() => requestLeave(onReturnContext)} />}
            <button type="button" className="icon-button" onClick={() => requestLeave(onClose)} aria-label="收起正式开局卷"><X size={20} /></button>
          </div>
        </header>

        <div className="p7b-opening-body">
          <div className="p7b-opening-grid">
            <section className="p7b-opening-card is-approved" aria-labelledby="p7b-approved-title">
              <header><Landmark size={18} /><div><span>已裁定 / 可写入</span><h3 id="p7b-approved-title">这一局从哪里开始</h3></div></header>
              <dl>
                <div><dt>历史坐标</dt><dd>{p7bOpeningConfig.historicalCoordinate.display}</dd></div>
                <div><dt>开局县名</dt><dd>{p7bOpeningConfig.location.display}</dd></div>
                <div><dt>预置关系</dt><dd>0 条</dd></div>
                <div><dt>开局历法</dt><dd>{p7bOpeningConfig.calendar.epochLabel}</dd></div>
                <div><dt>开局世界时</dt><dd>worldDay 1 · 晨</dd></div>
              </dl>
              <p>正式 genesis 只建立世界与玩家人物，不预置座师、同年、师友、官员或人情债。历法由 worldDay 只读换算；无已核明代朔闰表，不生成具体农历月日。</p>
            </section>

            <section className="p7b-opening-card is-blank" aria-labelledby="p7b-blank-title">
              <header><ScrollText size={18} /><div><span>仍留白 / 不写入</span><h3 id="p7b-blank-title">不知道的，先空着</h3></div></header>
              <ul>{p7bOpeningConfig.blanks.map(item => <li key={item}><Check size={13} />{item}</li>)}</ul>
              <p>不拼造县域、不画地图、不分配辖权；正式美术仍由 owner 生成。</p>
            </section>
          </div>

          <section className="p7b-exam-note" aria-label="provisional 科举参数">
            <header><Clock3 size={16} /><b>科举参数 · provisional</b><span>不是正式史实</span></header>
            <p>数值只读自已绑定的单一 provisional 配置；以下三轴状态描述参数可信度，不把临时值升格为正式史实。</p>
            <div className="p7b-parameter-table-wrap">
              <table className="p7b-parameter-table">
                <caption className="sr-only">provisional 科举参数注册表</caption>
                <thead><tr><th scope="col">参数</th><th scope="col">当前值</th><th scope="col">单位 / 范围</th><th scope="col">三轴状态</th><th scope="col">设计理由与验证</th></tr></thead>
                <tbody>{p7bParameterRegistry.map(item => (
                  <tr key={item.id} data-parameter-id={item.id}>
                    <th scope="row">{item.label}<code>{item.id}</code></th>
                    <td>{item.value}</td>
                    <td>{item.unit} / {item.range}</td>
                    <td><dl>{([
                      [p7bParameterStatusLabels.productRule, item.productRule],
                      [p7bParameterStatusLabels.historicalEvidence, item.historicalEvidence],
                      [p7bParameterStatusLabels.validation, item.validation],
                    ] as const).map(([label, status]) => <div key={label}><dt>{label}</dt><dd>{status}</dd></div>)}</dl></td>
                    <td><p>{item.designReason}</p><p>{item.validationMethod}</p><small>版本 {item.version} · 责任 {item.responsible}</small></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <code>参数指纹 {p7bOpeningConfig.examFingerprint}</code>
          </section>

          {view.status === 'loading' && <section className="p7b-opening-status" role="status"><RotateCcw size={18} /><div><b>正在检阅正式开局卷…</b><p>读取本机 W6 预约、账本与玩家绑定，不创建新世界。</p></div></section>}

          {view.status === 'error' && (() => {
            const failure = readOpeningFailure(view.reason, 'read')
            return <section className="p7b-opening-status is-error" role="alert" data-opening-reason={view.reason}><RotateCcw size={18} /><div><b>{failure.title}</b><p>{failure.detail}</p><button type="button" className="outline-button" onClick={() => void reload()}>重新检阅</button></div></section>
          })()}

          {(view.status === 'missing' || view.status === 'incomplete') && (
            <form className="p7b-opening-form" data-identity-locked={committedResume ? 'true' : 'false'} onSubmit={event => void submit(event)}>
              <div><span className="eyebrow">新档 / 空白关系</span><h3>{view.status === 'incomplete' ? '继续完成这一卷。' : '选择这一局的身份来源。'}</h3><p>{view.status === 'incomplete' ? committedResume ? `玩家事件已入卷；姓名与身份来源按正式账本锁定。继续只完成预约 ${view.worldId} 的校验与绑定，不改名、不换卷、不重复建人。` : `预约 ${view.worldId} 尚未完成；继续会复用同一预约与账本事件，不另开卷。` : '可新建玩家，也可只带入一卷预览里的唯一玩家角色；NPC、关系、事件与认知都不随迁。'}</p></div>
              <div className="p7b-opening-mode" role="group" aria-label="开局身份来源">
                <button type="button" className="outline-button" data-opening-mode="new" aria-pressed={openingMode === 'new'} disabled={pending || committedResume !== null} onClick={() => { setOpeningMode('new'); setError(null) }}>新建玩家角色</button>
                <button type="button" className="outline-button" data-opening-mode="preview" aria-pressed={openingMode === 'preview'} disabled={pending || committedResume !== null} onClick={() => { setOpeningMode('preview'); setError(null) }}>以预览卷玩家角色开局</button>
              </div>
              {openingMode === 'new' ? (
                <>
                  <label htmlFor="p7b-player-name">玩家姓名</label>
                  <input id="p7b-player-name" name="displayName" value={displayName} maxLength={40} autoComplete="off" readOnly={committedResume?.mode === 'new'} onChange={event => setDisplayName(event.target.value)} disabled={pending} placeholder="例如：陈生" />
                </>
              ) : (
                <>
                  <label htmlFor="p7b-preview-player">预览卷</label>
                  <select id="p7b-preview-player" data-preview-player-select value={selectedPreviewWorldId} disabled={pending || committedResume !== null || !previewSelectionReady} onChange={event => setSelectedPreviewWorldId(event.target.value)}>
                    {resumePreviewSource && !selectedPreviewSource && <option value={resumePreviewSource.previewWorldId}>本卷已提交来源 · {resumePreviewSource.previewWorldId} / {resumePreviewSource.slug}</option>}
                    {!resumePreviewSource && previewSources.length === 0
                      ? <option value="">没有已通过校验的玩家预览卷</option>
                      : previewSources.map(item => <option key={item.source.previewWorldId} value={item.source.previewWorldId}>{item.worldLabel} · {item.displayName} · 第 {item.worldDay} 日</option>)}
                  </select>
                  <div className="p7b-preview-source-note" data-preview-source={selectedPreviewWorldId} data-resume-from-ledger={resumePreviewSource && !selectedPreviewSource ? 'true' : 'false'}>
                    {selectedPreviewSource
                      ? <p>只带入玩家 <b>{selectedPreviewSource.displayName}</b> 的姓名与已确认出生；志向按正式 PlayerGoal 规则另立，不复制预览人物 ID 或整包状态。</p>
                      : resumePreviewSource
                        ? <p>本卷已有同源玩家事件，继续只认正式账本完成绑定；原预览目录暂不可读也不会换卷、换人或重复导入。</p>
                        : <p>无玩家、多玩家、损坏或尚未完成校验的预览卷均不可选；本目录不会创建 Owner 或正式世界。</p>}
                  </div>
                </>
              )}
              {error && openingFailure && (
                <div className="p7b-opening-error" role="alert" data-opening-reason={error} data-confirmed-no-write={openingFailure.confirmedNoWrite ? 'true' : 'false'}>
                  <b>{openingFailure.title}</b>
                  <span>{openingFailure.detail}</span>
                  {view.status === 'incomplete' && <small>本卷已入卷事实已保留；继续时复用同一预约与身份来源。</small>}
                </div>
              )}
              <footer><span>两种来源都只写 `world.initialized` 与一件 `person.created`；`guanyuan.save.v1` 不读、不写、不删。</span><button type="submit" className="primary-button" disabled={pending || (!committedResume && (openingMode === 'new' ? !displayName.trim() : !previewSelectionReady))}>{pending ? '正在建立正式开局卷…' : view.status === 'incomplete' ? '继续建立正式开局卷' : openingMode === 'preview' ? '以所选预览玩家立卷' : '建立正式开局卷'}<ArrowRight size={16} /></button></footer>
            </form>
          )}

          {view.status === 'stale' && (
            <section className="p7b-opening-stale" role="alert">
              <header><Clock3 size={17} /><b>旧参数包 · 只读保留</b></header>
              <p>本卷绑定 {view.receipt.contentPackVersion}；当前配置为 {p7bOpeningConfig.genesis.contentPackVersion}。旧卷没有迁移、重写或删除，也不会按新参数重新解释。科举、签发、批语、用印归档、报部与走时均已停用，只可检阅既有账本。</p>
            </section>
          )}

          {receipt && (
            <section className={`p7b-opening-receipt${view.status === 'stale' ? ' is-stale' : ''}`} data-world-id={receipt.worldId} data-world-day={receipt.worldTime.day} data-world-period={receipt.worldTime.period} data-config-current={receipt.configCurrent ? 'true' : 'false'} aria-labelledby="p7b-receipt-title">
              <header><FileCheck2 size={20} /><div><span>正式 genesis / 已持久化</span><h3 id="p7b-receipt-title">开局卷已经建立。</h3></div><b>{receipt.displayName}</b></header>
              <dl>
                <div><dt>世界</dt><dd>{receipt.worldId}</dd></div>
                <div><dt>玩家</dt><dd>{receipt.personId}</dd></div>
                <div><dt>身份来源</dt><dd data-player-origin={receipt.playerOrigin.kind}>{receipt.playerOrigin.kind === 'preview' ? `预览卷导入 · ${receipt.playerOrigin.previewWorldId} / ${receipt.playerOrigin.slug}` : '本卷新建玩家'}</dd></div>
                <div><dt>账本事件</dt><dd>{receipt.eventCount} 条 · 头 {receipt.streamHead}</dd></div>
                <div><dt>人物 / 关系</dt><dd>{receipt.personCount} 人 / {receipt.relationCount} 条关系</dd></div>
                <div><dt>场景包</dt><dd>{receipt.scenarioPackId}</dd></div>
                <div><dt>规则包</dt><dd>{receipt.rulesetVersion}</dd></div>
                <div><dt>参数包</dt><dd>{receipt.contentPackVersion}</dd></div>
                <div><dt>参数绑定</dt><dd>{receipt.configCurrent ? '当前配置' : '旧配置 · 只读'}</dd></div>
                <div><dt>地点代码</dt><dd>{receipt.locationCode}</dd></div>
                <div><dt>当前世界时</dt><dd>worldDay {receipt.worldTime.day} · {receipt.worldTime.period}</dd></div>
                <div><dt>历法投影</dt><dd>{receipt.calendarLabel ?? '超出已裁历史坐标'}</dd></div>
              </dl>

              <nav ref={sectionNavRef} className="p7b-section-nav" aria-label="卷内段落">
                <small>卷内目录</small>
                <div>
                  {openingSections.map(section => (
                    <button key={section.id} type="button" aria-current={activeSection === section.id ? 'location' : undefined} onClick={() => locateSection(section.id)}>{section.label}</button>
                  ))}
                </div>
              </nav>

              <section ref={node => { sectionRefs.current.goal = node }} className="p7b-player-goal" data-opening-section="goal" tabIndex={-1} data-player-goal={receipt.playerGoal?.aspirationCode ?? ''} aria-labelledby="p7b-player-goal-title">
                <header>
                  <Check size={15} />
                  <b id="p7b-player-goal-title">{receipt.playerGoal ? `立志 · ${currentAspiration?.label ?? '已立志向'}` : '开局先立一志'}</b>
                  <small>{receipt.playerGoal ? `worldDay ${receipt.playerGoal.chosenAt.day} · ${receipt.playerGoal.chosenAt.period}` : '独立入卷 · 可随时另立'}</small>
                </header>
                {receipt.playerGoal && (
                  <div className="p7b-player-goal-current">
                    <p data-player-goal-statement tabIndex={-1}>{receipt.playerGoal.statement}</p>
                    <button type="button" className="outline-button" data-player-goal-change disabled={configReadOnly || goalPending} aria-expanded={goalOptionsOpen} onClick={() => setGoalOptionsOpen(value => !value)}>{goalOptionsOpen ? '收起志向笺' : '另立一志'}</button>
                  </div>
                )}
                {(!receipt.playerGoal || goalOptionsOpen) && (
                  <>
                    <p className="p7b-player-goal-note">志向只写入正式 `player.goal.chosen`；不借用 NPC 目标，也不从预览旧档自动迁移。首版文案为 provisional 玩法配置。</p>
                    <div className="p7b-player-goal-options" role="group" aria-label="选择正式志向">
                      {p7bOpeningConfig.aspirations.map(item => (
                        <button key={item.code} type="button" data-player-goal-option={item.code} aria-pressed={receipt.playerGoal?.aspirationCode === item.code} disabled={configReadOnly || goalPending} onClick={() => void chooseGoal(item.code)}>
                          <span>{goalPending ? '正在入卷…' : item.label}</span><small>{item.statement}</small>
                        </button>
                      ))}
                    </div>
                  </>
                )}
                <P7bCommandErrorNotice error={goalError} subject="志向" onReload={() => void reload()} />
              </section>

              <section ref={node => { examChainRef.current = node; sectionRefs.current.exam = node }} className="p7b-exam-chain" tabIndex={-1} data-opening-section="exam" data-return-target="exam" data-return-highlight={returnHighlight === 'exam' ? 'true' : undefined} data-exam-stage={receipt.exam.stage} data-exam-code={receipt.exam.examCode ?? ''} data-exam-outcome={receipt.exam.outcome ?? ''} data-exam-result-ready={receipt.exam.stage === 'awaiting-result' ? String(examResultReady) : undefined} data-exam-sitting-closed={receipt.configCurrent && !receipt.exam.sitting ? String(examSittingClosed) : undefined} aria-labelledby="p7b-exam-chain-title">
                <header>
                  <GraduationCap size={16} />
                  <b id="p7b-exam-chain-title">科举 · 未定科次</b>
                  <small>{receipt.exam.result ? `放榜 seq ${receipt.exam.result.seq}` : '最小三事件链 · provisional'}</small>
                </header>
                <ol className="p7b-exam-chain-steps" aria-label="正式科举最小链">
                  {['报名', '应考', '放榜'].map((label, index) => {
                    const done = index < examStepIndex
                    const current = index === examStepIndex && receipt.exam.result === null
                    return <li key={label} className={`${done ? 'is-done' : ''}${current ? ' is-current' : ''}`} aria-current={current ? 'step' : undefined}><span>{done ? <Check size={11} /> : index + 1}</span><b>{label}</b></li>
                  })}
                </ol>
                <div className="p7b-exam-chain-facts" key={receipt.exam.stage} aria-live="polite">
                  <span data-exam-result="registration" tabIndex={-1}>{receipt.exam.registration ? `报名 seq ${receipt.exam.registration.seq}` : '尚未报名'}</span>
                  <span>{receipt.exam.sitting ? `应考 seq ${receipt.exam.sitting.seq}` : '尚未应考'}</span>
                  <span data-exam-result="outcome" tabIndex={-1}>{receipt.exam.result
                    ? receipt.exam.stage === 'candidate' ? '已放榜 · 候补候选' : '已放榜 · 未列名'
                    : receipt.exam.sitting
                      ? examResultReady
                        ? `已到可查时点 day ${receipt.exam.sitting.resultAvailableAt.day} · ${receipt.exam.sitting.resultAvailableAt.period} · 候规则放榜`
                        : `候榜至 day ${receipt.exam.sitting.resultAvailableAt.day} · ${receipt.exam.sitting.resultAvailableAt.period}`
                      : '结果未入卷'}</span>
                </div>
                <p className="p7b-exam-chain-note">报名与应考只接受玩家命令，放榜只由规则在可查时点后入卷；结果不由玩家选择。候补候选不是官职或授权，不生成题目、名次、座师同年与候补排期。</p>
                <AnimatePresence initial={false}>
                  {receipt.configCurrent && !receipt.exam.sitting && (
                    <motion.p className={`p7b-exam-deadline${examSittingClosed ? ' is-closed' : ''}`} id="p7b-exam-sitting-deadline" role="status" initial={{ opacity: 0, y: reduceMotion ? 0 : 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: reduceMotion ? 0 : -3 }} transition={{ duration: reduceMotion ? 0 : .18 }}>
                      <Clock3 size={12} />
                      <AnimatePresence mode="wait" initial={false}>
                        <motion.span key={`${examSittingClosed ? 'closed' : 'open'}-${receipt.exam.stage}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduceMotion ? 0 : .12 }}>
                          {examSittingClosed
                            ? receipt.exam.stage === 'idle'
                              ? `本链应考已于 ${examDeadlineLabel} 截止；仍可报名留痕，但不能应考，也不会自动形成放榜结果`
                              : `本链应考已于 ${examDeadlineLabel} 截止；不能再应考，也不会自动记作未列名或安排再试`
                            : `本链应考截止 ${examDeadlineLabel}；逾期不能入闱，报名仍只保留已提交事实`}
                        </motion.span>
                      </AnimatePresence>
                    </motion.p>
                  )}
                </AnimatePresence>
                <AnimatePresence initial={false} mode="wait">
                  {(examAction || examShowsClosedSitting) && (
                    <motion.div key={examShowsClosedSitting && !examAction ? 'sit-closed' : examAction ?? 'exam-action'} className="p7b-exam-chain-actions" initial={{ opacity: 0, y: reduceMotion ? 0 : 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: reduceMotion ? 0 : -3 }} transition={{ duration: reduceMotion ? 0 : .16 }}>
                      {examShowsClosedSitting && !examAction ? (
                        <button type="button" className="outline-button" data-exam-action="sit-closed" disabled aria-describedby="p7b-exam-sitting-deadline"><Clock3 size={14} />应考已截止</button>
                      ) : examAction && (
                        <button type="button" className="outline-button" data-exam-action={examAction} disabled={configReadOnly || examPending !== null} aria-describedby={examAction === 'sit' ? 'p7b-exam-sitting-deadline' : undefined} onClick={() => void runExam(examAction)}>
                          {examPending === examAction ? '正在入卷…' : examAction === 'register' ? '报名应试' : examAction === 'sit' ? '入闱应考' : '查阅放榜结果'}<ArrowRight size={14} />
                        </button>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
                <P7bCommandErrorNotice error={examError} subject="科举事实" onReload={() => void reload()} />
              </section>

              <div ref={node => { sectionRefs.current.trail = node }} className="p7b-opening-trail" data-opening-section="trail" tabIndex={-1} data-trail-head={receipt.trail.head} data-contiguous={receipt.trail.contiguous}>
                <header>
                  <ScrollText size={14} />
                  <b>本卷已入卷 {receipt.trail.head} 件</b>
                  <small>{receipt.trail.contiguous ? `序列 1–${receipt.trail.head} 连续` : `序列断档（头 ${receipt.trail.head}）· 须复核，不自动修复`}</small>
                </header>
                <ol aria-label="本卷已入卷事件">
                  {(trailExpanded ? receipt.trail.allEntries : receipt.trail.entries).map(entry => (
                    <WorldTrailEntryRow key={entry.seq} entry={entry} resetKey={trailExpanded ? 'all' : 'recent'} />
                  ))}
                </ol>
                {receipt.trail.total > receipt.trail.entries.length && (
                  <button type="button" className="p7b-opening-trail-toggle" data-replay-expanded={trailExpanded ? 'true' : 'false'} aria-expanded={trailExpanded} onClick={() => setTrailExpanded(value => !value)}>
                    {trailExpanded ? `收起至最近 ${receipt.trail.entries.length} 件` : `展开全卷 ${receipt.trail.total} 件回放`}
                  </button>
                )}
              </div>

              <section ref={node => { sectionRefs.current.documents = node }} className="p7b-opening-documents" data-opening-section="documents" tabIndex={-1} data-document-count={receipt.documentBoard.total} aria-labelledby="p7b-documents-title">
                <header>
                  <FileText size={14} />
                  <b id="p7b-documents-title">案头文书 {receipt.documentBoard.total} 件</b>
                  <small>{receipt.documentBoard.issueCount > 0 ? `投影 ${receipt.documentBoard.issueCount} 条问题 · 只报不改` : '账本唯一出处 · 只读回放'}</small>
                </header>
                {receipt.documentBoard.total === 0
                  ? <p className="p7b-documents-empty">尚无文书。签一份呈文或详文只入卷一条签发事件：不改世界时、不结算事务、不写存档。</p>
                  : (
                    <ol ref={documentListRef} className="p7b-documents-list" aria-label="本卷文书">
                      {receipt.documentBoard.documents.map(document => (
                        <li key={document.id} data-document-id={document.id} data-document-status={document.status} data-document-result={document.id} data-return-highlight={returnHighlight === document.id ? 'true' : undefined} tabIndex={-1}>
                          <div className="p7b-document-head">
                            <b>{document.kindLabel}</b>
                            <small>第 {document.version} 版</small>
                            <span data-document-status-label>{document.statusLabel}</span>
                          </div>
                          <p className="p7b-document-meta">
                            签发 seq {document.seq} · {document.issuedAt ?? '时点不可投影'}
                            {document.trace.map(item => (
                              <span className="p7b-document-trace" key={item.seq}>
                                {` · ${item.actionLabel} seq ${item.seq}`}
                                {(item.action === 'endorsed' || item.action === 'rejected') && <span className="p7b-document-note" data-document-note-text>{item.note === null ? '批语留白' : `批语：${item.note}`}</span>}
                              </span>
                            ))}
                          </p>
                          {document.canDecide && (
                            <div className="p7b-document-decision">
                              <label htmlFor={`p7b-note-${document.id}`}>玩家批语 <small>可留白 · 最多 {P7B_DOCUMENT_NOTE_MAX_LENGTH} 字</small></label>
                              <textarea
                                id={`p7b-note-${document.id}`}
                                data-document-note
                                rows={3}
                                maxLength={P7B_DOCUMENT_NOTE_MAX_LENGTH}
                                value={documentNotes[document.id] ?? ''}
                                disabled={configReadOnly || documentPending !== null || leaveRequest !== null || (decisionReview?.kind === 'document' && decisionReview.documentId === document.id)}
                                placeholder="只记你亲手写下的批语；空白仍记为未知"
                                onChange={event => setDocumentNotes(current => ({ ...current, [document.id]: event.target.value }))}
                              />
                              <div className="p7b-document-actions">
                                <button type="button" className="outline-button" data-document-decide="endorsed" aria-expanded={decisionReview?.kind === 'document' && decisionReview.documentId === document.id && decisionReview.action === 'endorsed'} disabled={configReadOnly || documentPending !== null} onClick={() => setDecisionReview({ kind: 'document', documentId: document.id, action: 'endorsed', note: documentNotes[document.id] ?? '' })}>批（准）</button>
                                <button type="button" className="outline-button" data-document-decide="rejected" aria-expanded={decisionReview?.kind === 'document' && decisionReview.documentId === document.id && decisionReview.action === 'rejected'} disabled={configReadOnly || documentPending !== null} onClick={() => setDecisionReview({ kind: 'document', documentId: document.id, action: 'rejected', note: documentNotes[document.id] ?? '' })}>批（驳）</button>
                              </div>
                              <AnimatePresence initial={false} mode="wait">
                                {decisionReview?.kind === 'document' && decisionReview.documentId === document.id && (
                                  <P7bDecisionReviewPanel
                                    key={`${document.id}:${decisionReview.action}`}
                                    title={decisionReview.action === 'endorsed' ? '复核批准这份文书' : '复核驳回这份文书'}
                                    detail="这一次批答会连同下方所示批语写入账本，并升到下一版；之后不能在原文书上改口。"
                                    note={decisionReview.note}
                                    pending={documentPending === document.id}
                                    reviewAttribute="data-document-review"
                                    confirmAttribute="data-document-confirm"
                                    cancelAttribute="data-document-cancel"
                                    attributeValue={decisionReview.action}
                                    confirmLabel={decisionReview.action === 'endorsed' ? '确认批准' : '确认驳回'}
                                    onConfirm={() => void decide(decisionReview)}
                                    onCancel={() => setDecisionReview(null)}
                                  />
                                )}
                              </AnimatePresence>
                              <AnimatePresence initial={false}>
                                {leaveRequest?.documentIds[0] === document.id && (
                                  <P7bDecisionReviewPanel
                                    key="leave-document-draft"
                                    title="舍弃未入卷批语并离开"
                                    detail={`这份批语尚未写入账本。离开后本次文字将被舍弃${leaveRequest.documentIds.length > 1 ? `，另有 ${leaveRequest.documentIds.length - 1} 份未提交批语也会一并舍弃` : ''}；已入卷的流转与批语不受影响。`}
                                    note={documentNotes[document.id] ?? ''}
                                    pending={false}
                                    restoreOpenerFocus={false}
                                    reviewAttribute="data-leave-review"
                                    confirmAttribute="data-leave-confirm"
                                    cancelAttribute="data-leave-cancel"
                                    attributeValue={document.id}
                                    confirmLabel="舍弃并离开"
                                    onCancel={cancelLeave}
                                    onConfirm={() => {
                                      const leave = leaveRequest.leave
                                      const discardedIds = leaveRequest.documentIds
                                      setLeaveRequest(null)
                                      setDocumentNotes(current => {
                                        const next = { ...current }
                                        discardedIds.forEach(id => delete next[id])
                                        return next
                                      })
                                      leave()
                                    }}
                                  />
                                )}
                              </AnimatePresence>
                            </div>
                          )}
                          {(document.canPresent || document.canSeal || document.canFile) && (
                            <div className="p7b-document-actions">
                              {document.canPresent && <button type="button" className="outline-button" data-document-transition="presented" disabled={configReadOnly || documentPending !== null} onClick={() => void transition(document.id, 'presented')}>{documentPending === `${document.id}:presented` ? '正在出示…' : '出示留痕'}</button>}
                              {document.canSeal && <button type="button" className="outline-button" data-document-transition="sealed" disabled={configReadOnly || documentPending !== null} onClick={() => void transition(document.id, 'sealed')}>{documentPending === `${document.id}:sealed` ? '正在用印…' : '用印'}</button>}
                              {document.canFile && <button type="button" className="outline-button" data-document-transition="filed" disabled={configReadOnly || documentPending !== null} onClick={() => void transition(document.id, 'filed')}>{documentPending === `${document.id}:filed` ? '正在归档…' : '归档'}</button>}
                            </div>
                          )}
                          {!document.canPresent && !document.canDecide && !document.canSeal && !document.canFile && (
                            <p className="p7b-document-closed">{document.status === 'filed' ? '此文书已归档；完整流转按账本回放。' : document.status === 'rejected' ? '此文书已驳回；流转与批语均按账本回放。' : '此文书已结批；流转与批语均按账本回放。'}</p>
                          )}
                        </li>
                      ))}
                    </ol>
                  )}
                <div className="p7b-documents-foot">
                  <button type="button" className="outline-button" data-issue-document="chengwen" disabled={configReadOnly || documentPending !== null} onClick={() => void issue('chengwen')}>{documentPending === 'issue:chengwen' ? '正在签发呈文…' : '签一份呈文'}</button>
                  <button type="button" className="outline-button" data-issue-document="xiangwen" disabled={configReadOnly || documentPending !== null} onClick={() => void issue('xiangwen')}>{documentPending === 'issue:xiangwen' ? '正在签发详文…' : '签一份详文'}</button>
                  <small>签发人与持有人都是本卷玩家；副本来源留空，不伪造抄本。</small>
                </div>
                <P7bCommandErrorNotice error={documentError} subject="文书" onReload={() => void reload()} />
              </section>

              {(() => {
                const reported = receipt.documentBoard.reports[0] ?? null
                return (
                  <section ref={node => { sectionRefs.current.report = node }} className="p7b-ledger-report" data-opening-section="report" tabIndex={-1} data-report-plan={receipt.documentBoard.reportPlan} data-report-choice={reported?.choice ?? ''} aria-labelledby="p7b-report-title">
                    <header>
                      <BookOpenCheck size={14} />
                      <b id="p7b-report-title">账房 · 报部</b>
                      <small>{reported ? `已报部 seq ${reported.seq}` : '两口径待选 · 只入卷一条'}</small>
                    </header>
                    {reported ? (
                      <p ref={reportResultRef} className="p7b-report-done" data-return-target="report" data-return-highlight={returnHighlight === 'report' ? 'true' : undefined} data-report-seq={reported.seq} data-report-result={reported.choice} tabIndex={-1}>
                        已报部 <b>{reported.label}</b> · {reported.at ?? '时点不可投影'}
                        <span>一经报部不再改口；账本只留这一句选择，差额性质未定，不改证据与真相。</span>
                      </p>
                    ) : (
                      <>
                        <p className="p7b-report-note">照簿开报与据实开报二选一。只入卷所选的那一个数：本版不录数额、不结算、不改世界时；报过之后不再改口。</p>
                        <div className="p7b-report-actions">
                          {(['book', 'actual'] as const).map(choice => (
                            <button key={choice} type="button" className="outline-button" data-ledger-report={choice} aria-expanded={decisionReview?.kind === 'report' && decisionReview.choice === choice} disabled={configReadOnly || reportPending !== null} onClick={() => { setReportError(null); setDecisionReview({ kind: 'report', choice }) }}>{reportPending === choice ? '正在报部…' : reportChoiceLabels[choice]}</button>
                          ))}
                        </div>
                        <AnimatePresence initial={false} mode="wait">
                          {decisionReview?.kind === 'report' && (
                            <P7bDecisionReviewPanel
                              key={decisionReview.choice}
                              title={`以「${reportChoiceLabels[decisionReview.choice]}」报部`}
                              detail="本次只把所选口径写入账本，不录数额、不判差额性质；报部后不能在原卷改口。"
                              pending={reportPending === decisionReview.choice}
                              reviewAttribute="data-report-review"
                              confirmAttribute="data-report-confirm"
                              cancelAttribute="data-report-cancel"
                              attributeValue={decisionReview.choice}
                              confirmLabel="确认报部"
                              onConfirm={() => void report(decisionReview.choice)}
                              onCancel={() => setDecisionReview(null)}
                            />
                          )}
                        </AnimatePresence>
                      </>
                    )}
                    <P7bCommandErrorNotice error={reportError} subject="报部" onReload={() => void reload()} />
                  </section>
                )
              })()}

              <div className="p7b-opening-advance" data-can-advance={receipt.nextStep ? 'true' : 'false'}>
                <Clock3 size={16} />
                <div>
                  <b>入下一时</b>
                  <p>
                    <span data-advance-result tabIndex={-1}>
                      {receipt.nextStep
                        ? <>把世界时从 worldDay {receipt.worldTime.day} · {receipt.worldTime.period} 推到 worldDay {receipt.nextStep.worldTime.day} · {receipt.nextStep.worldTime.period}（{receipt.nextStep.label}）。</>
                        : <>已到已裁历史坐标的边缘，不再往后推；不自动进嘉靖三年。</>}
                    </span>
                    只写 world.time.advanced 一条事件：不做政务、事务与人物日程结算——本版只开科举最小链、文书链与账房报部，其余业务 kind 不预支、不伪造。
                  </p>
                  <P7bCommandErrorNotice error={advanceError} subject="走时" onReload={() => void reload()} />
                </div>
                <button type="button" className="outline-button" data-advance="true" disabled={configReadOnly || advancing || !receipt.nextStep} onClick={() => void advance()}>{advancing ? '正在推进世界时…' : '入下一时'}<ArrowRight size={14} /></button>
              </div>

              <p>刷新后仍从同一 W6 账本回放；本面板没有迁移预览档，也没有触碰 `guanyuan.save.v1`。</p>
              <footer><button type="button" className="outline-button" onClick={() => void reload()}><RotateCcw size={14} />重新检阅</button><button type="button" className="primary-button" onClick={() => requestLeave(onReturnContext ?? onClose)}>{returnContext ? `返回${returnContext.label}` : '收起正式卷'}<ArrowRight size={15} /></button></footer>
            </section>
          )}
        </div>
      </motion.article>
    </motion.section>
  )
}
