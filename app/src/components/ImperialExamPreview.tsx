import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { ArrowRight, BookCheck, BookOpen, Check, ChevronDown, ChevronLeft, ChevronRight, CircleUserRound, Clock3, Download, FileCheck2, Mail, MailOpen, MessagesSquare, Network, PenLine, RotateCcw, ScrollText, Send, Sparkles, Sunrise, Upload, X } from 'lucide-react'
import { useOverlayDialog } from './Overlays'
import { ScenePlate } from './ScenePlate'
import { FolioSlip } from './FolioSlip'
import { ExamRecap } from './ExamRecap'
import { NarratorConfig } from './NarratorConfig'
import { NarrationStage } from './NarrationStage'
import { useExamNarrator } from '../game/useExamNarrator'
import {
  dispatchExamCommand,
  examChapterCheckpoints,
  examEventDetail,
  examEventFrames,
  examEventLabel,
  parseExamEvents,
  projectExamPreview,
  provisionalExamConfig,
  serializeExamEvents,
  type ExamBranchId,
  type ExamCommand,
  type ExamEvent,
  type ExamWorkMode,
  type BranchPlanId,
  type LetterReplyId,
  type LetterTopicId,
  type LivelihoodPlanId,
  type WaitingScheduleId,
} from '../game/imperial-exam-preview'
import {
  createExamPreviewEnvelope,
  EXAM_PREVIEW_MAX_BYTES,
  parseExamPreviewFile,
  serializeExamPreviewEnvelope,
  type ExamPreviewValidation,
} from '../game/imperial-exam-portable'

const STORAGE_KEY = 'guanyuan.exam-preview.v1'

const stageCopy = {
  idle: { eyebrow: 'P7a / 空白开局', title: '先从没有关系开始。', body: '这张预览档不预置人物、功名或师承。所有变化都由命令写入事件流，再回放成眼前这张纸。' },
  blank: { eyebrow: '第一步 / 生活准备', title: '先备笔墨与盘缠。', body: '报名之前，生活准备必须入卷。你也可以故意跳过，看看命令层怎样拒绝。' },
  prepared: { eyebrow: '第二步 / 报名资格', title: '资格校验，不预写结果。', body: '使用 provisional 配置校验报名条件；县名与科次仍留白，不冒充史实。' },
  registered: { eyebrow: '第三步 / 参加考试', title: '入场以后，才有放榜。', body: '考试只推进骨架阶段，不生成史实题目、分数或录取概率。' },
  examined: { eyebrow: '第四步 / 候榜与放榜', title: '这一日，怎么过？', body: '考完不等于放榜。温读、往来或休息都会写入事件流并推进世界日；街市消息不会提前泄露结果，正式放榜日后才能选择分支。' },
  settled: { eyebrow: '骨架闭环 / 关系已形成', title: '路已走出第一步。', body: '功名与关系都由事件生成；正式科举、县名与参数仍等 P1 裁决。' },
} as const

const stepIndexByStage = { idle: 0, blank: 1, prepared: 2, registered: 3, examined: 4, settled: 9 } as const
const stageShort = { idle: '尚未开局', blank: '生活准备', prepared: '准备完成', registered: '已报名', examined: '待分支', settled: '已结算' } as const
const waitingScheduleIds = Object.keys(provisionalExamConfig.waitingSchedules.options) as WaitingScheduleId[]
const waitingScheduleIcons = { review: BookOpen, company: MessagesSquare, rest: Sunrise } as const
const letterTopicIds = Object.keys(provisionalExamConfig.letter.topics) as LetterTopicId[]
const letterReplyIds = Object.keys(provisionalExamConfig.letter.replies) as LetterReplyId[]
const letterStatusCopy = { none: '尚未寄信', sent: '书信在途', received: '已送达 · 未拆读', read: '已拆读 · 待回信', replied: '回信已寄出' } as const
const livelihoodPlanIds = Object.keys(provisionalExamConfig.branches.other.livelihood.options) as LivelihoodPlanId[]
const livelihoodPlanIcons = { copywork: ScrollText, accounts: MessagesSquare, reading: BookOpen } as const
const livelihoodStatusCopy = { none: '尚未定计', planned: '计划已定 · 待准备', prepared: '准备已入卷' } as const
const workModeIds = Object.keys(provisionalExamConfig.chapter.work.options) as ExamWorkMode[]
const workModeIcons = { alone: PenLine, review: MessagesSquare } as const

type ReplayFilter = 'all' | 'origin' | 'branch' | 'after' | 'next'
const replayFilters: readonly { id: ReplayFilter; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'origin', label: '开局与放榜' },
  { id: 'branch', label: '分支与关系' },
  { id: 'after', label: '往来与回访' },
  { id: 'next', label: '计划与封卷' },
]
const replayGroupLabels: Record<Exclude<ReplayFilter, 'all'>, string> = {
  origin: '开局与放榜',
  branch: '分支与关系',
  after: '往来与回访',
  next: '计划与封卷',
}

function replayGroupOf(event: ExamEvent): Exclude<ReplayFilter, 'all'> {
  if (['preview.started', 'life.prepared', 'registration.submitted', 'exam.sat', 'waiting.day.spent', 'ai.toggled'].includes(event.kind)) return 'origin'
  if ((event.kind === 'npc.acted' || event.kind === 'quiet.period') && event.payload.phase !== 'aftermath') return 'origin'
  if (event.kind === 'branch.confirmed' || event.kind === 'followup.completed') return 'branch'
  if (event.payload.phase === 'aftermath' || event.kind.startsWith('letter.') || event.kind === 'chapter.response-received') return 'after'
  return 'next'
}

function readInitialPreview(): { events: ExamEvent[]; corruptRaw: string | null } {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(STORAGE_KEY)
    const parsed = parseExamEvents(raw)
    return { events: parsed ?? [], corruptRaw: raw && parsed === null ? raw : null }
  } catch {
    return { events: [], corruptRaw: null }
  }
}

interface ExternalPreviewChange {
  raw: string | null
  events: ExamEvent[] | null
  summary: string
}

type SaveStatus = 'empty' | 'saved' | 'error'

export function ImperialExamPreview({ onClose, returnContext, onReturnContext }: { onClose: () => void, returnContext?: { label: string; detail: string } | null, onReturnContext?: () => void }) {
  const reduceMotion = useReducedMotion()
  const [initialPreview] = useState(readInitialPreview)
  const [events, setEvents] = useState<ExamEvent[]>(initialPreview.events)
  const [saveStatus, setSaveStatus] = useState<SaveStatus>(initialPreview.corruptRaw ? 'error' : initialPreview.events.length ? 'saved' : 'empty')
  const [corruptRaw, setCorruptRaw] = useState<string | null>(initialPreview.corruptRaw)
  const dialogRef = useOverlayDialog<HTMLElement>(corruptRaw !== null ? '#exam-recovery-title' : undefined)
  const [recoveryConfirm, setRecoveryConfirm] = useState(false)
  const [corruptExported, setCorruptExported] = useState(false)
  const [recoveryError, setRecoveryError] = useState<string | null>(null)
  const [externalChange, setExternalChange] = useState<ExternalPreviewChange | null>(null)
  const [externalConfirm, setExternalConfirm] = useState<'load' | 'overwrite' | null>(null)
  const state = useMemo(() => projectExamPreview(events), [events])
  const narrator = useExamNarrator(events, state)
  const [feedback, setFeedback] = useState<{ kind: 'accepted' | 'rejected' | 'save-error'; text: string } | null>(null)
  const [selectedBranch, setSelectedBranch] = useState<ExamBranchId | null>(null)
  const [replayOpen, setReplayOpen] = useState(true)
  const [replayFilter, setReplayFilter] = useState<ReplayFilter>('all')
  const [selectedEventSeq, setSelectedEventSeq] = useState<number | null>(null)
  const [resetConfirm, setResetConfirm] = useState(false)
  const [sealConfirm, setSealConfirm] = useState(false)
  const [workChoice, setWorkChoice] = useState<ExamWorkMode | null>(null)
  const [portableOpen, setPortableOpen] = useState(false)
  const [importPreview, setImportPreview] = useState<Extract<ExamPreviewValidation, { status: 'valid' }> | null>(null)
  const [importError, setImportError] = useState<string | null>(null)
  const [relationArchiveOpen, setRelationArchiveOpen] = useState(false)
  const [recapOpen, setRecapOpen] = useState(false)
  const [archiveTab, setArchiveTab] = useState<'relation' | 'life'>('relation')
  const eventFrames = useMemo(() => examEventFrames(events), [events])
  const filteredEventFrames = useMemo(() => eventFrames.filter(frame => replayFilter === 'all' || replayGroupOf(frame.event) === replayFilter), [eventFrames, replayFilter])
  const selectedEventFrame = eventFrames.find(frame => frame.event.seq === selectedEventSeq) ?? null
  const selectedFilteredIndex = filteredEventFrames.findIndex(frame => frame.event.seq === selectedEventSeq)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const relationCardRef = useRef<HTMLButtonElement>(null)
  const recapButtonRef = useRef<HTMLButtonElement>(null)
  const relationReturnFocusRef = useRef(false)
  const recapReturnFocusRef = useRef(false)
  const archiveHeadingRef = useRef<HTMLHeadingElement>(null)
  const archiveFocusPendingRef = useRef(false)
  const contentRef = useRef<HTMLDivElement>(null)
  const recoveryHeadingRef = useRef<HTMLHeadingElement>(null)
  const eventsRef = useRef(events)
  eventsRef.current = events

  useEffect(() => {
    if (corruptRaw === null) return
    recoveryHeadingRef.current?.focus({ preventScroll: true })
    recoveryHeadingRef.current?.scrollIntoView({ block: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' })
  }, [corruptRaw, reduceMotion])

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== STORAGE_KEY) return
      if (event.newValue === serializeExamEvents(eventsRef.current)) return
      const parsed = parseExamEvents(event.newValue)
      if (!parsed) {
        setExternalChange({ raw: event.newValue, events: null, summary: `无法回放 · ${event.newValue?.length ?? 0} 字符` })
      } else {
        const projected = projectExamPreview(parsed)
        const branch = projected.branch ? provisionalExamConfig.branches[projected.branch].title : '未选择分支'
        setExternalChange({ raw: event.newValue, events: parsed, summary: `世界第 ${projected.worldDay} 日 · ${stageShort[projected.stage]} · ${branch} · ${parsed.length} 条事件` })
      }
      setExternalConfirm(null)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  useEffect(() => {
    if (saveStatus !== 'error' || !events.length) return
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warnBeforeUnload)
    return () => window.removeEventListener('beforeunload', warnBeforeUnload)
  }, [events.length, saveStatus])

  useEffect(() => {
    if (!eventFrames.length) { setSelectedEventSeq(null); return }
    if (!eventFrames.some(frame => frame.event.seq === selectedEventSeq)) setSelectedEventSeq(eventFrames.at(-1)?.event.seq ?? null)
  }, [eventFrames, selectedEventSeq])

  useEffect(() => {
    if (filteredEventFrames.length && !filteredEventFrames.some(frame => frame.event.seq === selectedEventSeq)) setSelectedEventSeq(filteredEventFrames[0].event.seq)
  }, [filteredEventFrames, selectedEventSeq])

  const persistEvents = (nextEvents: ExamEvent[]) => {
    try {
      if (nextEvents.length) localStorage.setItem(STORAGE_KEY, serializeExamEvents(nextEvents))
      else localStorage.removeItem(STORAGE_KEY)
      setSaveStatus(nextEvents.length ? 'saved' : 'empty')
      return true
    } catch {
      setSaveStatus('error')
      return false
    }
  }

  const retrySave = () => {
    if (persistEvents(eventsRef.current)) setFeedback({ kind: 'accepted', text: '预览档已写入本机；当前事件流已保存。' })
    else setFeedback({ kind: 'save-error', text: '仍未写入；当前事件只保留在本页，可先导出便携档。' })
  }

  const run = (command: ExamCommand) => {
    if (externalChange) {
      setFeedback({ kind: 'rejected', text: '另一标签页更新了预览档；请先选择载入那一边，或确认保留当前。状态未改变。' })
      return false
    }
    const result = dispatchExamCommand(events, command)
    if (result.rejected) {
      setFeedback({ kind: 'rejected', text: `命令层拒绝：${result.rejected}。状态未改变。` })
      return false
    }
    const nextEvents = [...result.events]
    const changed = result.events !== events
    setEvents(nextEvents)
    if (changed && !persistEvents(nextEvents)) {
      setFeedback({ kind: 'save-error', text: '事件已进入当前会话，但本机预览存档未写成；可重试或先导出便携档。' })
      return true
    }
    const latestEvent = result.events.at(-1)
    setFeedback({ kind: 'accepted', text: !changed
      ? '查阅完成；没有新事实写入。'
      : latestEvent ? examEventDetail(latestEvent, result.state) : '命令已接受，事件流已追加并完成回放。' })
    return true
  }

  const toggleAi = () => {
    const enabled = !state.aiEnabled
    if (run({ kind: 'ai.toggled', enabled }) && !enabled) narrator.cancel()
  }

  const reset = () => {
    if (externalChange) {
      setFeedback({ kind: 'rejected', text: '另一标签页更新了预览档；请先处理冲突，当前档案未改变。' })
      return
    }
    if (!resetConfirm) { setResetConfirm(true); return }
    if (!persistEvents([])) {
      setFeedback({ kind: 'save-error', text: '本机预览档未能清除；当前档案未改变。' })
      return
    }
    setEvents([])
    setSelectedBranch(null)
    setSealConfirm(false)
    setWorkChoice(null)
    setRecapOpen(false)
    setRelationArchiveOpen(false)
    setFeedback(null)
    setResetConfirm(false)
  }

  const exportCorruptPreview = () => {
    if (corruptRaw === null) return
    const blob = new Blob([corruptRaw], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `观远-P7a-损坏预览档-${new Date().toISOString().replace(/[:.]/g, '-')}.json`
    anchor.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 0)
    setCorruptExported(true)
    setRecoveryError(null)
  }

  const recoverWithReset = () => {
    if (!recoveryConfirm) { setRecoveryConfirm(true); return }
    if (!persistEvents([])) {
      setRecoveryError('本机坏档未能清除；原文件仍保留，请稍后重试。')
      return
    }
    setCorruptRaw(null)
    setEvents([])
    setRecoveryConfirm(false)
    setCorruptExported(false)
    setRecoveryError(null)
    setFeedback({ kind: 'accepted', text: '损坏预览档已导出并清除，当前为空预览档。' })
  }

  const loadExternalChange = () => {
    if (!externalChange?.events) return
    setEvents([...externalChange.events])
    setSaveStatus(externalChange.events.length ? 'saved' : 'empty')
    setSelectedBranch(null)
    setSealConfirm(false)
    setWorkChoice(null)
    setRecapOpen(false)
    setRelationArchiveOpen(false)
    setResetConfirm(false)
    setExternalChange(null)
    setExternalConfirm(null)
    setFeedback({ kind: 'accepted', text: '已载入另一标签页的预览档；当前事件流与那一边一致。' })
  }

  const overwriteExternalChange = () => {
    if (!externalChange) return
    if (!persistEvents(eventsRef.current)) {
      setFeedback({ kind: 'save-error', text: '当前预览档未能写入；外部更新仍保留，冲突未解决。' })
      return
    }
    setExternalChange(null)
    setExternalConfirm(null)
    setFeedback({ kind: 'accepted', text: '已保留当前预览档并覆盖那一边；其他标签页会收到同一份事件流。' })
  }

  const exportExternalChange = () => {
    if (!externalChange?.raw) return
    const blob = new Blob([externalChange.raw], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `观远-P7a-外部预览档-${new Date().toISOString().replace(/[:.]/g, '-')}.json`
    anchor.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 0)
  }

  const exportPreview = async () => {
    try {
      const envelope = await createExamPreviewEnvelope(events)
      const blob = new Blob([serializeExamPreviewEnvelope(envelope)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = '观远-P7a-预览档.json'
      anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 0)
      setFeedback({ kind: 'accepted', text: `便携预览档已导出 · ${envelope.eventCount} 条事件 · 校验和已写入。` })
    } catch {
      setFeedback({ kind: 'save-error', text: '便携预览档导出失败，当前事件流未改变。' })
    }
  }

  const readImport = async (file: File) => {
    setImportError(null)
    setRecoveryError(null)
    setImportPreview(null)
    if (file.size > EXAM_PREVIEW_MAX_BYTES) {
      setImportError('预检拒绝：file-too-large。文件超过预览档上限。')
      return
    }
    const result = await parseExamPreviewFile(await file.text())
    if (result.status === 'rejected') {
      setImportError(`预检拒绝：${result.issue}。当前事件流未改变。`)
      return
    }
    setImportPreview(result)
  }

  const confirmImport = () => {
    if (!importPreview) return
    const importedEvents = [...importPreview.events]
    if (!persistEvents(importedEvents)) {
      if (corruptRaw !== null) setRecoveryError('便携档预检通过，但本机写入失败；损坏预览档仍保留。')
      else setFeedback({ kind: 'save-error', text: '便携预览档导入未写入，当前事件流未改变。' })
      return
    }
    setEvents(importedEvents)
    setCorruptRaw(null)
    setExternalChange(null)
    setExternalConfirm(null)
    setSelectedBranch(null)
    setSealConfirm(false)
    setWorkChoice(null)
    setRecapOpen(false)
    setRelationArchiveOpen(false)
    setResetConfirm(false)
    setRecoveryConfirm(false)
    setCorruptExported(false)
    setRecoveryError(null)
    setImportPreview(null)
    setPortableOpen(false)
    setFeedback({ kind: 'accepted', text: `便携预览档已导入 · ${importedEvents.length} 条事件 · 回放完成。` })
  }

  const openRelationArchive = () => {
    setArchiveTab('relation')
    archiveFocusPendingRef.current = true
    setRelationArchiveOpen(true)
  }

  const registerArchiveHeading = (node: HTMLHeadingElement | null) => {
    archiveHeadingRef.current = node
    if (node && archiveFocusPendingRef.current) {
      archiveFocusPendingRef.current = false
      requestAnimationFrame(() => {
        node.focus({ preventScroll: true })
        node.scrollIntoView({ block: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' })
      })
    }
  }

  const closeRelationArchive = () => {
    relationReturnFocusRef.current = true
    setRelationArchiveOpen(false)
  }

  const openRecap = () => {
    setRelationArchiveOpen(false)
    setRecapOpen(true)
  }

  const closeRecap = () => {
    recapReturnFocusRef.current = true
    setRecapOpen(false)
  }

  const openFullReplay = () => {
    setRelationArchiveOpen(false)
    setReplayOpen(true)
    requestAnimationFrame(() => document.getElementById('exam-replay-list')?.scrollIntoView({ block: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' }))
  }

  const openReplayEvent = (seq: number) => {
    setRelationArchiveOpen(false)
    setRecapOpen(false)
    setReplayOpen(true)
    setReplayFilter('all')
    setSelectedEventSeq(seq)
    requestAnimationFrame(() => {
      const node = document.getElementById(`exam-event-${seq}`)
      node?.focus({ preventScroll: true })
      node?.scrollIntoView({ block: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' })
    })
  }

  const openReplayKind = (predicate: (event: ExamEvent) => boolean) => {
    for (let index = events.length - 1; index >= 0; index -= 1) {
      if (predicate(events[index])) { openReplayEvent(events[index].seq); return }
    }
    openFullReplay()
  }

  const moveReplaySelection = (index: number, focus = true) => {
    const frame = filteredEventFrames[Math.max(0, Math.min(filteredEventFrames.length - 1, index))]
    if (!frame) return
    setSelectedEventSeq(frame.event.seq)
    if (focus) requestAnimationFrame(() => document.getElementById(`exam-event-${frame.event.seq}`)?.focus({ preventScroll: true }))
  }

  const handleReplayKeys = (event: KeyboardEvent<HTMLOListElement>) => {
    if (!(event.target instanceof HTMLButtonElement)) return
    const current = filteredEventFrames.findIndex(frame => frame.event.seq === selectedEventSeq)
    if (['ArrowDown', 'ArrowUp', 'Home', 'End', 'PageDown', 'PageUp'].includes(event.key)) event.preventDefault()
    if (event.key === 'ArrowDown') moveReplaySelection(current < 0 ? 0 : current + 1)
    else if (event.key === 'ArrowUp') moveReplaySelection(current < 0 ? 0 : current - 1)
    else if (event.key === 'Home') moveReplaySelection(0)
    else if (event.key === 'End') moveReplaySelection(filteredEventFrames.length - 1)
    else if (event.key === 'PageDown') moveReplaySelection(current + 5)
    else if (event.key === 'PageUp') moveReplaySelection(current - 5)
  }

  const handleArchiveKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const next = event.key === 'Home' ? 'relation' : event.key === 'End' ? 'life' : archiveTab === 'relation' ? 'life' : 'relation'
    setArchiveTab(next)
    requestAnimationFrame(() => document.getElementById(`exam-archive-tab-${next}`)?.focus())
  }

  const copy = stageCopy[state.stage]
  const activeStep = state.stage === 'settled'
    ? state.chapter.nextDay !== null ? 9 : state.chapter.status === 'sealed' ? 8 : state.followUpCompleted ? 7 : 6
    : stepIndexByStage[state.stage]
  const chainComplete = state.chapter.workDay !== null && !state.aiEnabled
  const selectedWorkConfig = workChoice ? provisionalExamConfig.chapter.work.options[workChoice] : null
  const branchConfig = selectedBranch ? provisionalExamConfig.branches[selectedBranch] : null
  const followUpConfig = state.branch ? provisionalExamConfig.branches[state.branch].followUp : null
  const aftermathConfig = state.branch ? provisionalExamConfig.branches[state.branch].aftermath : null
  const aftermathDone = Number(state.aftermathNpcActed) + Number(state.aftermathQuietPeriod)
  const aftermathComplete = aftermathDone === 2
  const resultsReleased = state.worldDay >= state.resultReleaseDay
  const daysToResults = Math.max(0, state.resultReleaseDay - state.worldDay)
  const waitingConfig = state.waitingSchedule ? provisionalExamConfig.waitingSchedules.options[state.waitingSchedule] : null
  const letterTopicConfig = state.letter.topic ? provisionalExamConfig.letter.topics[state.letter.topic] : null
  const letterReplyConfig = state.letter.replyChoice ? provisionalExamConfig.letter.replies[state.letter.replyChoice] : null
  const livelihoodConfig = state.livelihood.plan ? provisionalExamConfig.branches.other.livelihood.options[state.livelihood.plan] : null
  const branchPlanConfig = state.branch === 'passed' ? provisionalExamConfig.branches.passed.nextPlan : state.branch === 'retry' ? provisionalExamConfig.branches.retry.nextPlan : null
  const branchPlanIds = state.branch === 'passed'
    ? Object.keys(provisionalExamConfig.branches.passed.nextPlan.options) as BranchPlanId[]
    : state.branch === 'retry' ? Object.keys(provisionalExamConfig.branches.retry.nextPlan.options) as BranchPlanId[] : []
  const branchPlanOptionConfig = state.branchPlan.branch === 'passed' && state.branchPlan.plan
    ? provisionalExamConfig.branches.passed.nextPlan.options[state.branchPlan.plan as keyof typeof provisionalExamConfig.branches.passed.nextPlan.options]
    : state.branchPlan.branch === 'retry' && state.branchPlan.plan
      ? provisionalExamConfig.branches.retry.nextPlan.options[state.branchPlan.plan as keyof typeof provisionalExamConfig.branches.retry.nextPlan.options]
      : null
  const chapterCheckpoints = examChapterCheckpoints(state)
  const chapterDoneCount = chapterCheckpoints.filter(checkpoint => checkpoint.done).length
  const chapterReady = chapterDoneCount === chapterCheckpoints.length
  const chapterPlanOutcome = state.branch === 'other' ? state.livelihood.outcome : state.branchPlan.outcome
  const chapterPlanTitle = state.branch === 'other' ? livelihoodConfig?.title : branchPlanOptionConfig?.title
  const relationEvents = events.filter(event => event.kind === 'branch.confirmed' || event.kind === 'followup.completed' || event.payload.phase === 'aftermath' || event.kind.startsWith('letter.') || event.kind.startsWith('chapter.'))
  const archiveEvents = archiveTab === 'relation' ? relationEvents : events

  return (
    <motion.section className="overlay-backdrop exam-preview-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduceMotion ? 0 : .18 }} onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}>
      <motion.article ref={dialogRef} className="exam-preview-paper" role="dialog" aria-modal="true" aria-labelledby="exam-preview-title" tabIndex={-1} initial={{ opacity: 0, y: reduceMotion ? 0 : 24, rotate: reduceMotion ? 0 : .4 }} animate={{ opacity: 1, y: 0, rotate: 0 }} exit={{ opacity: 0, y: reduceMotion ? 0 : 16 }} transition={{ type: 'spring', stiffness: 230, damping: 28 }}>
        <header className="exam-preview-head">
          <div><span className="eyebrow">P7a 科举空白开局 / 事件流骨架</span><h2 id="exam-preview-title">一张可回放的空白身世。</h2><p>{provisionalExamConfig.notice}</p></div>
          <div className="exam-preview-head-actions">
            {returnContext && onReturnContext && <FolioSlip compact mark="回" label={returnContext.label} detail={returnContext.detail} onClick={onReturnContext} />}
            <button type="button" className="icon-button" onClick={onClose} aria-label="收起科举骨架"><X size={20} /></button>
          </div>
        </header>

        {corruptRaw !== null ? (
          <section className="exam-recovery" aria-labelledby="exam-recovery-title">
            <div className="exam-recovery-paper">
              <header>
                <span className="eyebrow">P7a 预览档恢复 / 尚未写入</span>
                <h3 ref={recoveryHeadingRef} id="exam-recovery-title" tabIndex={-1}>这张预览档没能回放。</h3>
                <p>本机文件已隔离，没有被当成空档，也不会自动覆盖。先导出坏档留存，或用一份通过校验的便携档恢复。</p>
              </header>
              <div className="exam-recovery-facts">
                <article><span>本机文件</span><b>{corruptRaw.length.toLocaleString('zh-CN')} 字符</b></article>
                <article><span>当前处理</span><b>已隔离 · 未覆盖</b></article>
                <article><span>正式存档</span><b>未触碰</b></article>
              </div>
              <div className="exam-recovery-grid">
                <article><Download size={20} /><h4>先导出坏档</h4><p>保留原始内容供排查；导出后仍不会修改本机文件。</p><button type="button" className="outline-button" disabled={corruptExported} onClick={exportCorruptPreview}>{corruptExported ? '坏档已导出' : '导出坏档'}</button></article>
                <article><Upload size={20} /><h4>用便携档恢复</h4><p>先校验格式、事件序列与校验和；预检通过后才允许覆盖坏档。</p><input ref={fileInputRef} type="file" accept=".json,application/json" aria-label="选择 P7a 便携预览档恢复" onChange={event => { const file = event.target.files?.[0]; if (file) void readImport(file); event.currentTarget.value = '' }} /><button type="button" className="outline-button" onClick={() => fileInputRef.current?.click()}>选择 JSON 文件</button></article>
              </div>
              {importError && <div className="exam-import-error" role="alert">{importError}</div>}
              {recoveryError && <div className="exam-import-error" role="alert">{recoveryError}</div>}
              {importPreview ? (
                <div className="exam-import-preview" role="status">
                  <header><Check size={15} /><b>预检通过 · 尚未写入</b></header>
                  <dl><div><dt>事件</dt><dd>{importPreview.events.length} 条</dd></div><div><dt>阶段</dt><dd>{stageShort[importPreview.state.stage]}</dd></div><div><dt>分支</dt><dd>{importPreview.state.branch ? provisionalExamConfig.branches[importPreview.state.branch].title : '未选择'}</dd></div><div><dt>关系</dt><dd>{importPreview.state.relations.length} 条</dd></div></dl>
                  <div><button type="button" className="text-link" onClick={() => setImportPreview(null)}>取消</button><button type="button" className="primary-button" onClick={confirmImport}>确认导入并替换坏档</button></div>
                </div>
              ) : (
                <footer className="exam-recovery-foot">
                  <span>{corruptExported ? '坏档已导出，可以安全重开。' : '导出坏档后才可重开，避免无声丢失。'}</span>
                  {corruptExported && !recoveryConfirm && <button type="button" className="primary-button" onClick={() => setRecoveryConfirm(true)}>保留坏档并重开</button>}
                  {corruptExported && recoveryConfirm && <><button type="button" className="outline-button" onClick={() => setRecoveryConfirm(false)}>取消</button><button type="button" className="primary-button" onClick={recoverWithReset}>确认重开</button></>}
                </footer>
              )}
            </div>
          </section>
        ) : (
        <div className="exam-preview-layout">
          <aside className="exam-preview-rail">
            <div className="exam-preview-scene"><ScenePlate id="prologue-night" className="exam-preview-art" /><div className="exam-preview-scene-shade" /><span>留白县名 · 未定科次</span></div>
            <section className="exam-config-note"><span>provisional 配置</span><dl><div><dt>县名</dt><dd>{provisionalExamConfig.place}</dd></div><div><dt>科次</dt><dd>{provisionalExamConfig.examName}</dd></div><div><dt>预置关系</dt><dd>{state.relations.length} 条</dd></div></dl></section>
            <ol className="exam-step-list" aria-label="P7a 十步链">
              {provisionalExamConfig.steps.map((step, index) => {
                const done = chainComplete || index < activeStep
                const current = !chainComplete && index === activeStep
                return <li key={step} className={`${done ? 'is-done' : ''} ${current ? 'is-current' : ''}`} aria-current={current ? 'step' : undefined}><span>{done ? <Check size={12} /> : String(index + 1).padStart(2, '0')}</span><b>{step}</b></li>
              })}
            </ol>
          </aside>

          <div className="exam-preview-content" ref={contentRef}>
            {externalChange && (
              <section className="exam-storage-conflict" role="alert" aria-labelledby="exam-storage-conflict-title">
                <header><span><RotateCcw size={15} />另一标签页更新了预览档</span><b>当前写入已阻断</b></header>
                <h4 id="exam-storage-conflict-title">先决定保留哪一边。</h4>
                <p>{externalChange.summary}。未处理前，当前页不会追加事件或覆盖本机档。</p>
                <div>
                  {externalChange.events && externalConfirm === null && <button type="button" className="primary-button" onClick={() => setExternalConfirm('load')}>载入那一边<RotateCcw size={14} /></button>}
                  {externalConfirm === null && <button type="button" className="outline-button" onClick={() => setExternalConfirm('overwrite')}>保留当前并覆盖</button>}
                  {externalChange.raw && externalConfirm === null && <button type="button" className="text-link" onClick={exportExternalChange}>导出外部档</button>}
                  {externalConfirm === 'load' && <><button type="button" className="outline-button" onClick={() => setExternalConfirm(null)}>取消</button><button type="button" className="primary-button" onClick={loadExternalChange}>确认载入</button></>}
                  {externalConfirm === 'overwrite' && <><button type="button" className="outline-button" onClick={() => setExternalConfirm(null)}>取消</button><button type="button" className="primary-button" onClick={overwriteExternalChange}>确认覆盖</button></>}
                </div>
              </section>
            )}
            <div className="exam-preview-toolbar">
              <button type="button" className="exam-ai-toggle" aria-pressed={state.aiEnabled} onClick={toggleAi}><Sparkles size={14} />AI 叙事 · {state.aiEnabled ? '开' : '关'}<small>{state.aiEnabled ? '只选旧事 · 本地成句' : '骨架可通关'}</small></button>
              <span className={`exam-save-state is-${saveStatus}`} data-save-status={saveStatus} role="status">{saveStatus === 'error' ? <RotateCcw size={14} /> : <FileCheck2 size={14} />}{saveStatus === 'error' ? `尚未写入 · ${events.length} 条仅在当前页` : events.length ? `事件流已存本机 · ${events.length} 条` : '尚未开局'}{saveStatus === 'error' && <button type="button" onClick={retrySave}>重试保存</button>}</span>
              <button type="button" className="exam-portable-open" aria-expanded={portableOpen} aria-controls="exam-portable-paper" onClick={() => setPortableOpen(value => !value)}><Download size={14} />便携存读档</button>
              <span className="exam-world-state"><Clock3 size={14} />世界第 {state.worldDay} 日</span>
              <span className="exam-world-state"><Network size={14} />NPC 自主 {state.npcActions}</span>
              <span className="exam-world-state"><Clock3 size={14} />平静 {state.quietPeriods}</span>
            </div>

            <AnimatePresence mode="wait" initial={false}>
              {feedback && <motion.div key={`${feedback.kind}-${feedback.text}`} className={`exam-feedback is-${feedback.kind}`} role="status" initial={{ opacity: 0, y: reduceMotion ? 0 : -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: reduceMotion ? 0 : .16 }}>{feedback.text}</motion.div>}
            </AnimatePresence>

            {state.aiEnabled && (
              <section className="exam-narration" aria-label="P7a 只读 AI 选笔叙事">
                <header><span><Sparkles size={15} />AI 选笔 / 只读旁白</span><b>{narrator.ready ? '笔墨已备' : '先备笔'}</b></header>
                <p>AI 只能选择一条既有事件与回看角度，正文由本地按原事件生成；候选越界、断网或超时都不写事件、不推进世界日。</p>
                <NarratorConfig defaultOpen={!narrator.ready} />
                {narrator.run.phase !== 'idle' && <NarrationStage run={narrator.run} onSkip={narrator.skip} onCancel={narrator.cancel} />}
                {narrator.run.phase === 'settled' && narrator.narration && (
                  <div className="exam-narration-source" role="status"><span>本地成句 · 来源事件 {narrator.narration.sourceSeq}</span><b>{narrator.narration.title}</b><button type="button" className="text-link" onClick={() => openReplayEvent(narrator.narration!.sourceSeq)}>回查原事件<ArrowRight size={12} /></button></div>
                )}
                <footer><button type="button" className="primary-button" disabled={!narrator.ready || !events.length || Boolean(externalChange) || ['archive', 'draft', 'ink'].includes(narrator.run.phase)} onClick={narrator.awaitInk}>候一段旁白<Sparkles size={14} /></button><span>不写事件 · 不判成败 · 不暴露模型名</span></footer>
              </section>
            )}

            <AnimatePresence mode="wait" initial={false}>
              <motion.section key={state.stage} className="exam-stage" initial={{ opacity: 0, x: reduceMotion ? 0 : 14 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: reduceMotion ? 0 : -10 }} transition={{ duration: reduceMotion ? 0 : .2 }}>
                <header><span className="eyebrow">{copy.eyebrow}</span><h3>{copy.title}</h3><p>{copy.body}</p></header>

                {state.stage === 'idle' && (
                  <div className="exam-empty-relations"><CircleUserRound size={30} /><div><b>0 条预置关系</b><p>人物、座师、同年与师友都还没有出现。开启后才会写入第一条 NPC 自主事件。</p></div><button type="button" className="primary-button" onClick={() => run({ kind: 'preview.started' })}>开启空白预览档<ArrowRight size={16} /></button></div>
                )}

                {(state.stage === 'blank' || state.stage === 'prepared' || state.stage === 'registered') && (
                  <>
                    <div className="exam-fact-strip">
                      <article><BookOpen size={17} /><span>当前阶段</span><b>{state.stage === 'blank' ? '生活准备' : state.stage === 'prepared' ? '资格待报名' : '已报名'}</b></article>
                      <article><Network size={17} /><span>关系</span><b>{state.relations.length} 条</b></article>
                      <article><ScrollText size={17} /><span>事件</span><b>{events.length} 条</b></article>
                    </div>
                    <div className="exam-stage-actions">
                      {state.stage === 'blank' && <button type="button" className="primary-button" onClick={() => run({ kind: 'life.prepared' })}>备好笔墨与盘缠<ArrowRight size={16} /></button>}
                      {state.stage === 'blank' && <button type="button" className="outline-button" onClick={() => run({ kind: 'registration.submitted' })}>跳过准备，直接报名</button>}
                      {state.stage === 'prepared' && <button type="button" className="primary-button" onClick={() => run({ kind: 'registration.submitted' })}>提交报名资格<ArrowRight size={16} /></button>}
                      {state.stage === 'registered' && <button type="button" className="primary-button" onClick={() => run({ kind: 'exam.sat' })}>参加考试<ArrowRight size={16} /></button>}
                      <button type="button" className="text-link" onClick={() => run({ kind: 'npc.acted' })}>让 NPC 自主一步</button>
                      <button type="button" className="text-link" onClick={() => run({ kind: 'quiet.period' })}>留一日平静</button>
                    </div>
                  </>
                )}

                {state.stage === 'examined' && (
                  <div className="exam-branch-area">
                    <section id="exam-results-status" className={`exam-waiting-paper ${resultsReleased ? 'is-released' : ''}`} data-released={resultsReleased} aria-label="候榜日序与正式放榜">
                      <header><span>{resultsReleased ? '正式消息 / 已到放榜日' : '候榜中 / 正式消息未到'}</span>{resultsReleased ? <Check size={17} /> : <Clock3 size={17} />}</header>
                      <div className="exam-waiting-main">
                        <div><span className="eyebrow">世界第 {state.worldDay} 日</span><h4>{resultsReleased ? '放榜日到了，可以择路。' : `还需候榜 ${daysToResults} 日。`}</h4><p>{resultsReleased ? '分支结果来自 provisional 配置；确认后才会写入关系事件。' : provisionalExamConfig.previewPacing.notice}</p></div>
                        <button type="button" className={resultsReleased ? 'outline-button' : 'primary-button'} onClick={() => run({ kind: 'results.checked' })}>{resultsReleased ? '查阅正式放榜' : '追问是否放榜'}<ArrowRight size={15} /></button>
                      </div>
                      <div className="exam-day-seam" aria-hidden="true"><span>考试日</span><i /><b>放榜日 · 第 {state.resultReleaseDay} 日</b></div>
                      {!resultsReleased && (
                        <section className="exam-waiting-schedule" aria-label="候榜生活日程">
                          <header><span>候榜一日 / 三选一</span><b>{provisionalExamConfig.waitingSchedules.notice}</b></header>
                          <div className="exam-waiting-schedule-grid">
                            {waitingScheduleIds.map((id, index) => {
                              const option = provisionalExamConfig.waitingSchedules.options[id]
                              const Icon = waitingScheduleIcons[id]
                              return <button key={id} type="button" onClick={() => run({ kind: 'waiting.day.spent', schedule: id })}><header><Icon size={17} /><span>{String(index + 1).padStart(2, '0')}</span></header><b>{option.title}</b><p>{option.detail}</p><small>{option.badge}</small><em>选这一日<ArrowRight size={13} /></em></button>
                            })}
                          </div>
                          <footer><span>三者都只推进到放榜日，不预览分支结果；选定后不能反悔。</span></footer>
                        </section>
                      )}
                      {resultsReleased && waitingConfig && <div className="exam-waiting-outcome" role="status"><Check size={17} /><div><span>候榜日程 · 已入卷</span><b>{waitingConfig.title}</b><p>{waitingConfig.outcome}</p></div></div>}
                    </section>
                    <div className="exam-branch-grid" role="group" aria-label="选择 provisional 分支" aria-describedby="exam-results-status">
                      {(Object.keys(provisionalExamConfig.branches) as ExamBranchId[]).map(id => {
                        const branch = provisionalExamConfig.branches[id]
                        const selected = selectedBranch === id
                        return <button key={id} type="button" className={selected ? 'selected' : ''} aria-pressed={selected} disabled={!resultsReleased} onClick={() => setSelectedBranch(id)}><span>{branch.title}</span><p>{branch.result}</p><small>关系 · {branch.relation.kind} / {branch.relation.label}</small>{selected && <Check size={16} />}</button>
                      })}
                    </div>
                    {branchConfig && (
                      <motion.div className="exam-branch-confirm" initial={{ opacity: 0, y: reduceMotion ? 0 : 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reduceMotion ? 0 : .18 }}>
                        <div><span>重大不可逆决定 · 需明确确认</span><b>{branchConfig.title}</b><p>{branchConfig.next}</p></div>
                        <button type="button" className="primary-button" onClick={() => { if (run({ kind: 'branch.confirmed', branch: selectedBranch!, confirmed: true })) setSelectedBranch(null) }}>确认入卷<ArrowRight size={16} /></button>
                      </motion.div>
                    )}
                  </div>
                )}

                {state.stage === 'settled' && state.branch && (
                  <AnimatePresence mode="wait" initial={false}>
                    {recapOpen ? (
                      <ExamRecap key="recap" state={state} events={events} onClose={closeRecap} onOpenEvent={openReplayEvent} />
                    ) : relationArchiveOpen ? (
                      <motion.section key="relation-archive" className="exam-relation-archive" role="region" aria-labelledby="relation-archive-title" onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); closeRelationArchive() } }} initial={{ opacity: 0, x: reduceMotion ? 0 : 14 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: reduceMotion ? 0 : -10 }} transition={{ duration: reduceMotion ? 0 : .2 }}>
                        <header className="exam-archive-head">
                          <button type="button" className="text-link" onClick={closeRelationArchive}>返回结算页</button>
                          <span className="eyebrow">provisional 关系档案 / 只读回放</span>
                          <h4 ref={registerArchiveHeading} id="relation-archive-title" tabIndex={-1}>{state.relations[0]?.kind} · {state.relations[0]?.label}</h4>
                          <p>未命名关系，只由分支事件生成。这里回看它如何形成、后来发生过什么，不补写人物身份或史实。</p>
                        </header>
                        <div className="exam-archive-summary">
                          <article><span>来源分支</span><b>{provisionalExamConfig.branches[state.branch].title}</b></article>
                          <article><span>关系类型</span><b>{state.relations[0]?.kind}</b></article>
                          <article><span>后续行动</span><b>{state.followUpCompleted ? '已入卷' : '尚未完成'}</b></article>
                          <article><span>考后关系日</span><b>{aftermathDone} / 2 已入卷</b></article>
                        </div>
                        <div className="exam-archive-tabs" role="tablist" aria-label="关系档案视图" onKeyDown={handleArchiveKeys}>
                          <button id="exam-archive-tab-relation" type="button" role="tab" aria-selected={archiveTab === 'relation'} aria-controls="exam-archive-panel" tabIndex={archiveTab === 'relation' ? 0 : -1} onClick={() => setArchiveTab('relation')}>关系时间线</button>
                          <button id="exam-archive-tab-life" type="button" role="tab" aria-selected={archiveTab === 'life'} aria-controls="exam-archive-panel" tabIndex={archiveTab === 'life' ? 0 : -1} onClick={() => setArchiveTab('life')}>完整履历</button>
                        </div>
                        <ol id="exam-archive-panel" role="tabpanel" aria-labelledby={`exam-archive-tab-${archiveTab}`} className="exam-archive-timeline">
                          {archiveEvents.map(event => <li key={event.seq}><span>{String(event.seq).padStart(2, '0')}</span><div><b>{examEventLabel(event, state)}</b><p>{examEventDetail(event, state)}</p></div>{event.kind === 'branch.confirmed' && <small>关系形成</small>}{event.kind === 'followup.completed' && <small>后续往来</small>}{event.payload.phase === 'aftermath' && <small>考后关系日</small>}{event.kind.startsWith('letter.') && <small>书信往来</small>}{event.kind === 'chapter.worked' && <small>首日成果</small>}{event.kind === 'chapter.response-received' && <small>成果回访</small>}<button type="button" className="text-link exam-archive-event-link" aria-label={`回查事件 ${event.seq}`} onClick={() => openReplayEvent(event.seq)}>回查</button></li>)}
                        </ol>
                        <footer className="exam-archive-actions"><button type="button" className="outline-button" onClick={closeRelationArchive}>回结算页</button><button type="button" className="text-link" onClick={openFullReplay}>回放完整事件流<ArrowRight size={12} /></button></footer>
                      </motion.section>
                    ) : (
                      <motion.div key="settled" className="exam-settled" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduceMotion ? 0 : .16 }} onAnimationComplete={() => { if (relationReturnFocusRef.current) { relationCardRef.current?.focus({ preventScroll: true }); relationReturnFocusRef.current = false } if (recapReturnFocusRef.current) { recapButtonRef.current?.focus({ preventScroll: true }); recapReturnFocusRef.current = false } }}>
                        <section className={`exam-chapter is-${state.chapter.status} ${state.chapter.nextDay !== null ? 'is-next-day' : ''} ${state.chapter.workDay !== null ? 'is-worked' : ''} ${state.chapter.responseDay !== null ? 'is-closed' : ''}`} aria-label="第一阶段封卷与次日推进" data-sealed={state.chapter.status} data-next-day={state.chapter.nextDay ?? ''} data-work-day={state.chapter.workDay ?? ''} data-response-day={state.chapter.responseDay ?? ''}>
                          <header><span><BookCheck size={15} />第一阶段 / 封卷</span><b>{state.chapter.responseDay !== null ? '第二阶段已收束' : state.chapter.workDay !== null ? '首日成果已入卷' : state.chapter.nextDay !== null ? '下一日已入卷' : state.chapter.status === 'sealed' ? '已封卷 · 待次日' : `${chapterDoneCount} / ${chapterCheckpoints.length} 已入卷`}</b></header>
                          <div className="exam-chapter-lead">
                            <div><span className="eyebrow">世界第 {state.worldDay} 日 · {state.branch ? provisionalExamConfig.branches[state.branch].title : '尚未确定分支'}</span><h4>{state.chapter.responseDay !== null ? provisionalExamConfig.chapter.response.closedTitle : state.chapter.workDay !== null ? '第一份成果，已经留下。' : state.chapter.nextDay !== null ? provisionalExamConfig.chapter.nextDayTitle : state.chapter.status === 'sealed' ? '旧事已入卷，明日仍可走。' : chapterReady ? provisionalExamConfig.chapter.sealedTitle : '先把未竟之事办完。'}</h4><p>{state.chapter.response ?? state.chapter.workOutcome ?? (state.chapter.nextDay !== null ? provisionalExamConfig.chapter.nextDayBody : provisionalExamConfig.chapter.notice)}</p></div>
                            {state.chapter.nextDay !== null && <button type="button" className="outline-button" onClick={openRecap}>看第一阶段复盘<ScrollText size={14} /></button>}
                          </div>
                          <ol className="exam-chapter-checkpoints" aria-label="封卷条件">
                            {chapterCheckpoints.map((checkpoint, index) => <li key={checkpoint.id} className={checkpoint.done ? 'is-done' : ''}><span>{checkpoint.done ? <Check size={13} /> : String(index + 1).padStart(2, '0')}</span><div><b>{checkpoint.label}</b><small>{checkpoint.detail}</small></div></li>)}
                          </ol>
                          {state.chapter.nextDay !== null ? (
                            <>
                              <div className="exam-nextday" role="status"><span>第 {state.chapter.sealedDay} 日封卷</span><i /><b>世界第 {state.chapter.nextDay} 日</b><p>{chapterPlanTitle ? `带着「${chapterPlanTitle}」进入下一日。` : '带着已经形成的关系与往来进入下一日。'}{chapterPlanOutcome ? ` ${chapterPlanOutcome}` : ''}</p></div>
                              {state.chapter.workDay !== null ? (
                                <>
                                  <div className="exam-work-result" role="status"><Check size={20} /><div><span>第二阶段首日 / 第 {state.chapter.workDay} 日已入卷</span><b>{state.chapter.workMode ? provisionalExamConfig.chapter.work.options[state.chapter.workMode].title : '第一份成果'}</b><p>{state.chapter.workOutcome}</p></div><button type="button" className="text-link" onClick={openRelationArchive}>回看关系时间线<ArrowRight size={12} /></button></div>
                                  {state.chapter.responseDay !== null ? (
                                    <div className="exam-stage-closed" role="status"><header><span><Check size={16} />第二阶段已收束</span><b>第 {state.chapter.responseDay} 日</b></header><h5>{provisionalExamConfig.chapter.response.closedTitle}</h5><p>{state.chapter.response}</p><footer><span>{provisionalExamConfig.chapter.response.closedBody}</span><button type="button" className="text-link" onClick={openRelationArchive}>回看成果与回访<ArrowRight size={12} /></button></footer></div>
                                  ) : (
                                    <section className="exam-response" aria-label="成果送请回访">
                                      <header><span><MessagesSquare size={15} />成果回访 / 关系方自主</span><b>世界第 {state.worldDay + 1} 日回应</b></header>
                                      <div><span className="eyebrow">致 / 来自 {state.relations[0]?.label ?? '关系方'}</span><h5>{provisionalExamConfig.chapter.response.title}</h5><p>{provisionalExamConfig.chapter.response.notice}</p></div>
                                      <footer><span>送请后真实推进一日；回应进入关系时间线与复盘。</span><button type="button" className="primary-button" onClick={() => run({ kind: 'chapter.response-awaited' })}>{provisionalExamConfig.chapter.response.action}<ArrowRight size={15} /></button></footer>
                                    </section>
                                  )}
                                </>
                              ) : (
                                <section className="exam-work" aria-label="第二阶段首日投入方式">
                                  <header><span><PenLine size={15} />第二阶段首日 / 第一份成果</span><b>{provisionalExamConfig.chapter.work.title}</b></header>
                                  <p>{provisionalExamConfig.chapter.work.notice}</p>
                                  <div className="exam-work-options" role="group" aria-label="选择首日投入方式">
                                    {workModeIds.map((mode, index) => {
                                      const option = provisionalExamConfig.chapter.work.options[mode]
                                      const Icon = workModeIcons[mode]
                                      return <button key={mode} type="button" className={workChoice === mode ? 'selected' : ''} aria-pressed={workChoice === mode} onClick={() => setWorkChoice(mode)}><header><Icon size={17} /><span>{String(index + 1).padStart(2, '0')}</span></header><b>{mode === 'review' ? `请${state.relations[0]?.label ?? '关系方'}过目` : option.title}</b><p>{option.detail}</p><small>{option.badge}</small><em>{workChoice === mode ? '已选定' : '选这一日'}<ArrowRight size={13} /></em></button>
                                    })}
                                  </div>
                                  <footer><span>{selectedWorkConfig ? `已选「${selectedWorkConfig.title}」；提交后真实推进世界日一日。` : '先选独自完成，或请已形成的关系过目。'}</span>{selectedWorkConfig && <button type="button" className="primary-button" onClick={() => { if (run({ kind: 'chapter.worked', mode: workChoice! })) setWorkChoice(null) }}>完成这一日<ArrowRight size={15} /></button>}</footer>
                                </section>
                              )}
                            </>
                          ) : state.chapter.status === 'sealed' ? (
                            <div className="exam-chapter-actions"><span>封卷不会改写任何既有事件。</span><button type="button" className="primary-button" onClick={() => run({ kind: 'chapter.next-day' })}>进入下一日<ArrowRight size={15} /></button></div>
                          ) : (
                            <div className="exam-chapter-actions"><span>{chapterReady ? '四项都已入卷，可以封存第一阶段。' : '尚有事未完成；补齐后按钮才会开放。'}</span>{chapterReady && !sealConfirm && <button type="button" className="primary-button" onClick={() => setSealConfirm(true)}>封存第一阶段<BookCheck size={15} /></button>}{chapterReady && sealConfirm && <><button type="button" className="outline-button" onClick={() => setSealConfirm(false)}>再想一想</button><button type="button" className="primary-button" onClick={() => { if (run({ kind: 'chapter.sealed' })) setSealConfirm(false) }}>确认封卷<Check size={15} /></button></>}</div>
                          )}
                        </section>
                        <section className="exam-result-card"><span>放榜结果 · 世界第 {state.worldDay} 日</span><h4>{provisionalExamConfig.branches[state.branch].title}</h4><p>{provisionalExamConfig.branches[state.branch].result}</p>{waitingConfig && <small>候榜这一日 · {waitingConfig.title}</small>}<small>{provisionalExamConfig.branches[state.branch].next}</small></section>
                        <button ref={relationCardRef} type="button" autoFocus={relationReturnFocusRef.current} className="exam-relation-card" onClick={openRelationArchive}><span>新形成关系</span><h4>{state.relations[0]?.kind} · {state.relations[0]?.label}</h4><p>这条关系由 `branch.confirmed` 事件生成，打开档案可回看形成与后续往来。</p><em>打开关系档案<ArrowRight size={12} /></em></button>
                        {followUpConfig && (
                          <section className={`exam-followup-card ${state.followUpCompleted ? 'is-complete' : ''}`} aria-label="分支后续行动">
                            <header><span>{state.followUpCompleted ? '后续行动 · 已入卷' : '下一步 · 有后果的一步'}</span>{state.followUpCompleted ? <Check size={17} /> : <ArrowRight size={17} />}</header>
                            <h4>{followUpConfig.action}</h4>
                            <p>{state.followUpCompleted ? followUpConfig.outcome : followUpConfig.detail}</p>
                            {state.followUpCompleted
                              ? <button type="button" className="text-link" onClick={() => openReplayKind(event => event.kind === 'followup.completed')}>回看后续事件<ArrowRight size={12} /></button>
                              : <button type="button" className="primary-button" onClick={() => run({ kind: 'followup.completed' })}>完成这一步<ArrowRight size={16} /></button>}
                          </section>
                        )}
                        {state.followUpCompleted && aftermathConfig && (
                          <section className={`exam-aftermath ${aftermathComplete ? 'is-complete' : ''}`} aria-label="考后关系后续日">
                            <header><span>考后关系后续日 / 只写已经形成的关系</span><b>{aftermathDone} / 2 已入卷</b></header>
                            <div className="exam-aftermath-lead">
                              <div><span className="eyebrow">世界第 {state.worldDay} 日 · {state.relations[0]?.kind} / {state.relations[0]?.label}</span><h4>{aftermathComplete ? '这一日的往来，已经留下。' : '路已定下，关系还会回话。'}</h4><p>{aftermathComplete ? '两条后果都进入了关系档案。后续人生仍待正式规则，这里不预写官职、收入或下一次考试。' : '先听关系方回话，还是留一日平静，由你决定。两条各发生一次，都会写入同一条事件流。'}</p></div>
                              <button type="button" className="text-link" onClick={openRelationArchive}>回看关系时间线<ArrowRight size={12} /></button>
                            </div>
                            <div className="exam-aftermath-actions">
                              <article className={state.aftermathNpcActed ? 'is-complete' : ''}>
                                <header><MessagesSquare size={16} /><span>关系方自主</span>{state.aftermathNpcActed ? <Check size={15} /> : <b>01</b>}</header>
                                <h5>{aftermathConfig.npc.title}</h5>
                                <p>{state.aftermathNpcActed ? aftermathConfig.npc.outcome : aftermathConfig.npc.detail}</p>
                                {state.aftermathNpcActed
                                  ? <small><Check size={12} />已入卷 · 不新增关系</small>
                                  : <button type="button" className="outline-button" onClick={() => run({ kind: 'npc.acted' })}>让{state.relations[0]?.label}回话<ArrowRight size={14} /></button>}
                              </article>
                              <article className={state.aftermathQuietPeriod ? 'is-complete' : ''}>
                                <header><Sunrise size={16} /><span>世界继续</span>{state.aftermathQuietPeriod ? <Check size={15} /> : <b>02</b>}</header>
                                <h5>{aftermathConfig.quiet.title}</h5>
                                <p>{state.aftermathQuietPeriod ? aftermathConfig.quiet.outcome : aftermathConfig.quiet.detail}</p>
                                {state.aftermathQuietPeriod
                                  ? <small><Check size={12} />已入卷 · 世界推进一日</small>
                                  : <button type="button" className="outline-button" onClick={() => run({ kind: 'quiet.period' })}>留一日平静<ArrowRight size={14} /></button>}
                              </article>
                            </div>
                            <footer><span>{aftermathComplete ? '本页可回看、可带走；正式后续仍受 P1 与 P7b 闸门约束。' : '重复提交会由命令层拒绝，已入卷事件不会被覆盖。'}</span><button type="button" className="text-link" onClick={() => openReplayKind(event => event.payload.phase === 'aftermath')}>回放这两步<ArrowRight size={12} /></button></footer>
                          </section>
                        )}
                        {state.branch === 'other' && state.followUpCompleted && (
                          <section className={`exam-livelihood is-${state.livelihood.status}`} aria-label="改途分支生计计划">
                            <header><span><ScrollText size={15} />改途分支 / 生计计划</span><b>{livelihoodStatusCopy[state.livelihood.status]}</b></header>
                            <div className="exam-livelihood-lead">
                              <div><span className="eyebrow">世界第 {state.worldDay} 日 · 非仕途路径</span><h4>{state.livelihood.status === 'none' ? '先选一件能动手的事。' : state.livelihood.status === 'planned' ? '计划已定，用一日做准备。' : '第一份生计准备，已经留下。'}</h4><p>{provisionalExamConfig.branches.other.livelihood.notice}</p></div>
                              <button type="button" className="text-link" onClick={() => openReplayKind(event => event.kind.startsWith('livelihood.'))}>回放生计事件<ArrowRight size={12} /></button>
                            </div>
                            {state.livelihood.status === 'none' && (
                              <div className="exam-livelihood-options">
                                {livelihoodPlanIds.map((id, index) => {
                                  const option = provisionalExamConfig.branches.other.livelihood.options[id]
                                  const Icon = livelihoodPlanIcons[id]
                                  return <button key={id} type="button" onClick={() => run({ kind: 'livelihood.planned', plan: id })}><header><Icon size={17} /><span>{String(index + 1).padStart(2, '0')}</span></header><b>{option.title}</b><p>{option.detail}</p><em>定下这个方向<ArrowRight size={13} /></em></button>
                                })}
                              </div>
                            )}
                            {state.livelihood.status === 'planned' && livelihoodConfig && (
                              <div className="exam-livelihood-planned" role="status"><BookOpen size={22} /><div><span>已定计划 / 尚未准备</span><b>{livelihoodConfig.title}</b><p>{livelihoodConfig.preparation}</p></div><button type="button" className="primary-button" onClick={() => run({ kind: 'livelihood.prepared' })}>用一日准备<ArrowRight size={15} /></button></div>
                            )}
                            {state.livelihood.status === 'prepared' && livelihoodConfig && (
                              <div className="exam-livelihood-result" role="status"><Check size={20} /><div><span>生计准备 / 第 {state.livelihood.preparedDay} 日已入卷</span><b>{livelihoodConfig.title}</b><p>{state.livelihood.outcome}</p></div></div>
                            )}
                            <footer><span>选择→准备→留痕；准备真实推进世界日，但不生成收入、主顾、村名或官职。</span></footer>
                          </section>
                        )}
                        {state.followUpCompleted && branchPlanConfig && (
                          <section className={`exam-livelihood exam-branch-plan is-${state.branchPlan.status}`} aria-label={branchPlanConfig.title}>
                            <header><span><ScrollText size={15} />{state.branch === 'passed' ? '中举分支' : '落第分支'} / 下一轮计划</span><b>{livelihoodStatusCopy[state.branchPlan.status]}</b></header>
                            <div className="exam-livelihood-lead">
                              <div><span className="eyebrow">世界第 {state.worldDay} 日 · {branchPlanConfig.title}</span><h4>{state.branchPlan.status === 'none' ? '给下一步定一个方向。' : state.branchPlan.status === 'planned' ? '方向已定，用一日准备。' : '下一轮准备，已经留痕。'}</h4><p>{branchPlanConfig.notice}</p></div>
                              <button type="button" className="text-link" onClick={() => openReplayKind(event => event.kind.startsWith('branchplan.'))}>回放计划事件<ArrowRight size={12} /></button>
                            </div>
                            {state.branchPlan.status === 'none' && (
                              <div className="exam-livelihood-options">
                                {branchPlanIds.map((id, index) => {
                                  const option = state.branch === 'passed'
                                    ? provisionalExamConfig.branches.passed.nextPlan.options[id as keyof typeof provisionalExamConfig.branches.passed.nextPlan.options]
                                    : provisionalExamConfig.branches.retry.nextPlan.options[id as keyof typeof provisionalExamConfig.branches.retry.nextPlan.options]
                                  return <button key={id} type="button" onClick={() => run({ kind: 'branchplan.planned', branch: state.branch as 'passed' | 'retry', plan: id })}><header><ScrollText size={17} /><span>{String(index + 1).padStart(2, '0')}</span></header><b>{option.title}</b><p>{option.detail}</p><em>定下这个方向<ArrowRight size={13} /></em></button>
                                })}
                              </div>
                            )}
                            {state.branchPlan.status === 'planned' && branchPlanOptionConfig && (
                              <div className="exam-livelihood-planned" role="status"><BookOpen size={22} /><div><span>已定计划 / 尚未准备</span><b>{branchPlanOptionConfig.title}</b><p>{branchPlanOptionConfig.preparation}</p></div><button type="button" className="primary-button" onClick={() => run({ kind: 'branchplan.prepared' })}>用一日准备<ArrowRight size={15} /></button></div>
                            )}
                            {state.branchPlan.status === 'prepared' && branchPlanOptionConfig && (
                              <div className="exam-livelihood-result" role="status"><Check size={20} /><div><span>{branchPlanConfig.title} / 第 {state.branchPlan.preparedDay} 日已入卷</span><b>{branchPlanOptionConfig.title}</b><p>{state.branchPlan.outcome}</p></div></div>
                            )}
                            <footer><span>选择→准备→留痕；准备真实推进世界日，但不预写任命、考期、分数或下一次结果。</span></footer>
                          </section>
                        )}
                        {state.followUpCompleted && (
                          <section className={`exam-letter is-${state.letter.status}`} aria-label="放榜后延时书信">
                            <header><span><Mail size={15} />放榜后延时书信</span><b>{letterStatusCopy[state.letter.status]}</b></header>
                            <div className="exam-letter-lead">
                              <div><span className="eyebrow">世界第 {state.worldDay} 日 · 致 / 来自 {state.relations[0]?.label}</span><h4>{state.letter.status === 'none' ? '写一封信，让关系继续走。' : state.letter.status === 'sent' ? '信已寄出，世界不会停等。' : state.letter.status === 'received' ? '回信到了，但还没有拆。' : state.letter.status === 'read' ? '读到了，再决定怎么回。' : '这一封往来，已经入卷。'}</h4><p>{provisionalExamConfig.letter.notice}</p></div>
                              <button type="button" className="text-link" onClick={openRelationArchive}>回看书信往来<ArrowRight size={12} /></button>
                            </div>
                            {state.letter.status === 'none' && (
                              <div className="exam-letter-topics">
                                {letterTopicIds.map((id, index) => {
                                  const topic = provisionalExamConfig.letter.topics[id]
                                  return <button key={id} type="button" onClick={() => run({ kind: 'letter.sent', topic: id })}><header><Send size={16} /><span>{String(index + 1).padStart(2, '0')}</span></header><b>{topic.title}</b><p>{topic.detail}</p><em>写这一封<ArrowRight size={13} /></em></button>
                                })}
                              </div>
                            )}
                            {state.letter.status === 'sent' && (
                              <div className="exam-letter-transit" role="status"><Clock3 size={20} /><div><span>书信在途 / 尚未收到回信</span><b>{letterTopicConfig?.title} · 第 {state.letter.sentDay} 日寄出</b><p>预计世界第 {(state.letter.sentDay ?? state.worldDay) + provisionalExamConfig.letter.deliveryDays} 日送达；等待会真实推进世界日。</p></div><button type="button" className="primary-button" onClick={() => run({ kind: 'letter.waited' })}>等一日 · 世界继续<ArrowRight size={15} /></button></div>
                            )}
                            {state.letter.status === 'received' && (
                              <div className="exam-letter-sealed" role="status"><Mail size={24} /><div><span>回信已送达 / 封蜡完好</span><b>来自 {state.relations[0]?.label} 的回信</b><p>内容尚未进入你的认知。只有拆读后，正文才会出现在书信纸与关系档案。</p></div><button type="button" className="primary-button" onClick={() => run({ kind: 'letter.read' })}>拆读回信<MailOpen size={15} /></button></div>
                            )}
                            {(state.letter.status === 'read' || state.letter.status === 'replied') && state.letter.reply && (
                              <div className="exam-letter-opened">
                                <article className="exam-letter-incoming"><header><MailOpen size={16} /><span>来自 {state.relations[0]?.label} / 第 {state.letter.receivedDay} 日送达</span></header><p>{state.letter.reply}</p></article>
                                {state.letter.status === 'read' && (
                                  <div className="exam-letter-replies"><span>选择回信口径</span><div>{letterReplyIds.map(id => {
                                    const reply = provisionalExamConfig.letter.replies[id]
                                    return <button key={id} type="button" className="outline-button" onClick={() => run({ kind: 'letter.replied', choice: id })}>{reply.title}<ArrowRight size={14} /></button>
                                  })}</div></div>
                                )}
                                {state.letter.status === 'replied' && letterReplyConfig && <div className="exam-letter-outgoing" role="status"><Check size={16} /><div><span>回信已寄出 / 第 {state.letter.replyDay} 日</span><b>{letterReplyConfig.title}</b><p>{letterReplyConfig.outcome}</p></div></div>}
                              </div>
                            )}
                            <footer><span>寄出→在途→送达→拆读→回信；每一步都由独立事件提交，拒绝不会推进世界日。</span><button type="button" className="text-link" onClick={() => openReplayKind(event => event.kind.startsWith('letter.'))}>回放书信事件<ArrowRight size={12} /></button></footer>
                          </section>
                        )}
                        <div className="exam-settled-actions"><button ref={recapButtonRef} type="button" className="outline-button" onClick={openRecap}>第一阶段复盘<ScrollText size={14} /></button><button type="button" className="outline-button" onClick={openFullReplay}>回放事件流</button><button type="button" className="text-link" onClick={reset}>{resetConfirm ? '再点一次，确认重开' : '重开预览档'}</button></div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                )}
              </motion.section>
            </AnimatePresence>

            <section className="exam-replay">
              <button type="button" className="exam-replay-toggle" aria-expanded={replayOpen} aria-controls="exam-replay-list" onClick={() => setReplayOpen(value => !value)}><ScrollText size={15} />事件流回放<span>{events.length} 条</span><ChevronDown size={14} className={replayOpen ? 'is-open' : ''} /></button>
              {replayOpen && (
                <div className="exam-replay-body">
                  <div className="exam-replay-filters" role="group" aria-label="筛选事件流">
                    {replayFilters.map(filter => {
                      const count = filter.id === 'all' ? eventFrames.length : eventFrames.filter(frame => replayGroupOf(frame.event) === filter.id).length
                      return <button key={filter.id} type="button" aria-pressed={replayFilter === filter.id} onClick={() => { setReplayFilter(filter.id); const first = filter.id === 'all' ? eventFrames[0] : eventFrames.find(frame => replayGroupOf(frame.event) === filter.id); setSelectedEventSeq(first?.event.seq ?? null) }}>{filter.label}<span>{count}</span></button>
                    })}
                  </div>
                  {filteredEventFrames.length ? (
                    <div className="exam-replay-grid">
                      <ol id="exam-replay-list" aria-label="事件列表，使用上下方向键巡览" onKeyDown={handleReplayKeys}>
                        {filteredEventFrames.map((frame, index) => {
                          const group = replayGroupOf(frame.event)
                          const selected = frame.event.seq === selectedEventSeq
                          return <li key={frame.event.seq} aria-posinset={index + 1} aria-setsize={filteredEventFrames.length}><button id={`exam-event-${frame.event.seq}`} type="button" data-event-seq={frame.event.seq} className={selected ? 'selected' : ''} aria-pressed={selected} aria-controls="exam-replay-detail" tabIndex={selected ? 0 : -1} onClick={() => setSelectedEventSeq(frame.event.seq)}><span>{String(frame.event.seq).padStart(2, '0')}</span><div><b>{examEventLabel(frame.event, frame.state)}</b><small>世界第 {frame.day} 日 · {replayGroupLabels[group]}</small></div><ArrowRight size={13} /></button></li>
                        })}
                      </ol>
                      <aside id="exam-replay-detail" className="exam-replay-detail" aria-live="polite" aria-label="所选事件只读详情">
                        {selectedEventFrame ? (
                          <>
                            <header><span>事件 {String(selectedEventFrame.event.seq).padStart(2, '0')} · 世界第 {selectedEventFrame.day} 日</span><b>{replayGroupLabels[replayGroupOf(selectedEventFrame.event)]}</b></header>
                            <h4>{examEventLabel(selectedEventFrame.event, selectedEventFrame.state)}</h4>
                            <p>{examEventDetail(selectedEventFrame.event, selectedEventFrame.state)}</p>
                            <nav className="exam-replay-detail-nav" aria-label="事件巡览">
                              <button type="button" disabled={selectedFilteredIndex <= 0} onClick={() => moveReplaySelection(selectedFilteredIndex - 1, false)}><ChevronLeft size={13} />上一条</button>
                              <span>{selectedFilteredIndex + 1} / {filteredEventFrames.length}</span>
                              <button type="button" disabled={selectedFilteredIndex < 0 || selectedFilteredIndex >= filteredEventFrames.length - 1} onClick={() => moveReplaySelection(selectedFilteredIndex + 1, false)}>下一条<ChevronRight size={13} /></button>
                            </nav>
                            <footer><ScrollText size={13} />只读回放 · 按事件发生当时的认知投影</footer>
                          </>
                        ) : <p className="exam-replay-empty">选择一条事件，查看当时可知的详情。</p>}
                      </aside>
                    </div>
                  ) : <p className="exam-replay-empty">这一组尚无事件。</p>}
                </div>
              )}
            </section>

            <AnimatePresence initial={false}>
              {portableOpen && (
                <motion.section id="exam-portable-paper" className="exam-portable-paper" aria-label="P7a 便携存读档" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: reduceMotion ? 0 : .2 }}>
                  <div className="exam-portable-inner">
                    <header><div><span className="eyebrow">便携存读档 / 只搬运事件流</span><h3>把这张空白身世带走。</h3></div><button type="button" className="text-link" onClick={() => { setPortableOpen(false); setImportPreview(null); setImportError(null) }}>收起</button></header>
                    <div className="exam-portable-grid">
                      <article className="exam-portable-export">
                        <Download size={20} />
                        <h4>导出预览档</h4>
                        <p>输出完整事件流、候榜日程、书信往来、生计与分支计划、关系后果，附 SHA-256 校验和。</p>
                        <button type="button" className="primary-button" disabled={!events.length} onClick={() => void exportPreview()}>导出 JSON</button>
                      </article>
                      <article className="exam-portable-import">
                        <Upload size={20} />
                        <h4>导入预览档</h4>
                        <p>先校验格式、事件序列与校验和；预检通过后才允许覆盖当前预览档。</p>
                        <input ref={fileInputRef} type="file" accept=".json,application/json" aria-label="选择 P7a 便携预览档" onChange={event => { const file = event.target.files?.[0]; if (file) void readImport(file); event.currentTarget.value = '' }} />
                        <button type="button" className="outline-button" onClick={() => fileInputRef.current?.click()}>选择 JSON 文件</button>
                        {importError && <div className="exam-import-error" role="alert">{importError}</div>}
                        {importPreview && (
                          <div className="exam-import-preview" role="status">
                            <header><Check size={15} /><b>预检通过 · 尚未写入</b></header>
                            <dl><div><dt>事件</dt><dd>{importPreview.events.length} 条</dd></div><div><dt>阶段</dt><dd>{stageShort[importPreview.state.stage]}</dd></div><div><dt>分支</dt><dd>{importPreview.state.branch ? provisionalExamConfig.branches[importPreview.state.branch].title : '未选择'}</dd></div><div><dt>关系</dt><dd>{importPreview.state.relations.length} 条</dd></div></dl>
                            <div><button type="button" className="text-link" onClick={() => setImportPreview(null)}>取消</button><button type="button" className="primary-button" onClick={confirmImport}>确认导入</button></div>
                          </div>
                        )}
                      </article>
                    </div>
                    <footer>导入只替换 P7a 预览事件流，不读取、不写入、不删除 `guanyuan.save.v1`。</footer>
                  </div>
                </motion.section>
              )}
            </AnimatePresence>
          </div>
        </div>
        )}
      </motion.article>
    </motion.section>
  )
}
