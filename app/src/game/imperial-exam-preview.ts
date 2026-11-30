export const provisionalExamConfig = {
  label: 'P7a · provisional 预览',
  notice: '县名、科次、资格与分支文案均为单一预览配置，不是史实结论，也不写正式 genesis。',
  place: '留白县名',
  examName: '未定科次',
  previewPacing: {
    waitDaysBeforeResults: 1,
    notice: '候榜一日仅为预览节奏，不是史实考期或放榜时限。',
  },
  waitingSchedules: {
    notice: '候榜一日只是 provisional 生活取舍，不是史实考期或生活规范。',
    options: {
      review: {
        title: '温读旧卷',
        detail: '把赴考前的旧卷与笔记再读一遍，不猜题、不预写放榜结果。',
        outcome: '旧卷与笔记已温读；这一日没有新增关系，也没有提前泄露结果。',
        effect: 'study',
        badge: '独处 · 读',
      },
      company: {
        title: '与同路考生核对路程',
        detail: '找同路考生核对返程与住处，只增进往来，不形成正式关系。',
        outcome: '同路考生核对了返程与住处；NPC 自主多走一步，正式关系仍未提前形成。',
        effect: 'npc',
        badge: '往来 · NPC 自主',
      },
      rest: {
        title: '在客栈歇一日',
        detail: '把行李留在客房，安静等消息；世界会继续走到放榜日。',
        outcome: '你在客栈歇了一日，世界推进到放榜日，没有新关系或额外消息。',
        effect: 'quiet',
        badge: '休息 · 世界推进',
      },
    },
  },
  steps: [
    '空白关系',
    '生活准备',
    '报名资格',
    '参加考试',
    '放榜分流',
    '关系形成',
    '人生分支',
    '存读档',
    '事件回放',
    'AI 关闭可通关',
  ],
  branches: {
    passed: {
      title: '中举',
      result: '取得 provisional 功名，进入候补准备。',
      relation: { id: 'mentor', label: '座师', kind: '师承' },
      next: '候补与任官仍待正式规则。',
      followUp: { action: '缮写候补履历', detail: '把本次功名与师承关系整理成履历，不预写任官结果。', outcome: '候补履历已入卷，座师关系仍可在事件流回看。' },
      aftermath: {
        npc: { title: '座师问起候补履历', detail: '让已形成的座师关系对这份履历作出回应；只写往来，不补任官。', outcome: '座师看过候补履历，留下了一句 provisional 回话；任官仍未落定。' },
        quiet: { title: '把候补履历暂放一日', detail: '世界推进一日，履历与关系留在原处，不生成新任命。', outcome: '世界过去一日，候补仍待正式规则，履历没有变成任命。' },
      },
    },
    retry: {
      title: '落第再试',
      result: '保留本次试卷与评点，约定再修一届。',
      relation: { id: 'peer', label: '同年', kind: '同路' },
      next: '再试路径已留痕，不预写下次结果。',
      followUp: { action: '整理旧卷与评点', detail: '把本次试卷、评点与同年往来归入一册，不生成下一次考试结果。', outcome: '旧卷与评点已入册，再试目标保留但不预告结局。' },
      aftermath: {
        npc: { title: '同年送回旧卷评点', detail: '让已形成的同年关系循着旧卷来回话；不改变已入卷的评点。', outcome: '同年循着旧卷来回话，再试约定仍在，下一次结果没有提前写入。' },
        quiet: { title: '旧卷暂歇一日', detail: '世界推进一日，旧卷与再试目标都留在原处，不生成新考试结果。', outcome: '世界过去一日，旧卷与再试目标都保留，没有新考试结果。' },
      },
    },
    other: {
      title: '改途不入仕',
      result: '离开科场，转入生计与师友往来。',
      relation: { id: 'friend', label: '师友', kind: '亦师亦友' },
      next: '非仕途路径已开启，不继承官职。',
      followUp: { action: '拜访师友谋生计', detail: '与已形成的师友关系商议一项生计，不授予官职，也不补写收入。', outcome: '师友往来已入卷，非仕途生计仍待后续行动。' },
      aftermath: {
        npc: { title: '师友回说生计着落', detail: '让已形成的师友关系回应这次来访；只写往来，不补收入。', outcome: '师友回了话，生计仍待后续行动；没有补写收入或官职。' },
        quiet: { title: '师友往来暂歇一日', detail: '世界推进一日，非仕途路径与关系继续，不补写生计结果。', outcome: '世界过去一日，非仕途路径继续，师友关系没有退回空白。' },
      },
    },
  },
} as const

export type ExamBranchId = keyof typeof provisionalExamConfig.branches
export type WaitingScheduleId = keyof typeof provisionalExamConfig.waitingSchedules.options
export type ExamStage = 'idle' | 'blank' | 'prepared' | 'registered' | 'examined' | 'settled'

export interface ExamRelation {
  id: string
  label: string
  kind: string
}

export interface ExamState {
  stage: ExamStage
  worldDay: number
  resultReleaseDay: number
  waitingSchedule: WaitingScheduleId | null
  branch: ExamBranchId | null
  relations: ExamRelation[]
  log: string[]
  npcActions: number
  quietPeriods: number
  aiEnabled: boolean
  followUpCompleted: boolean
  aftermathNpcActed: boolean
  aftermathQuietPeriod: boolean
}

export type ExamEventKind =
  | 'preview.started'
  | 'life.prepared'
  | 'registration.submitted'
  | 'exam.sat'
  | 'waiting.day.spent'
  | 'npc.acted'
  | 'quiet.period'
  | 'ai.toggled'
  | 'branch.confirmed'
  | 'followup.completed'

export interface ExamEvent {
  seq: number
  kind: ExamEventKind
  payload: Record<string, unknown>
}

export type ExamCommand =
  | { kind: 'preview.started' }
  | { kind: 'life.prepared' }
  | { kind: 'registration.submitted' }
  | { kind: 'exam.sat' }
  | { kind: 'waiting.day.spent'; schedule: WaitingScheduleId }
  | { kind: 'results.checked' }
  | { kind: 'npc.acted' }
  | { kind: 'quiet.period' }
  | { kind: 'ai.toggled'; enabled: boolean }
  | { kind: 'branch.confirmed'; branch: ExamBranchId; confirmed: true }
  | { kind: 'followup.completed' }

export interface ExamDispatchResult {
  events: readonly ExamEvent[]
  state: ExamState
  rejected?: string
}

export function createInitialExamState(): ExamState {
  return {
    stage: 'idle',
    worldDay: 1,
    resultReleaseDay: 1,
    waitingSchedule: null,
    branch: null,
    relations: [],
    log: [],
    npcActions: 0,
    quietPeriods: 0,
    aiEnabled: false,
    followUpCompleted: false,
    aftermathNpcActed: false,
    aftermathQuietPeriod: false,
  }
}

function append(events: readonly ExamEvent[], kind: ExamEventKind, payload: Record<string, unknown> = {}): ExamEvent[] {
  return [...events, { seq: events.length + 1, kind, payload: Object.freeze({ ...payload }) }]
}

function applyEvent(state: ExamState, event: ExamEvent): ExamState {
  switch (event.kind) {
    case 'preview.started':
      if (state.stage !== 'idle') throw new Error('exam-preview-already-started')
      return {
        ...state,
        stage: 'blank',
        npcActions: 1,
        log: [...state.log, 'NPC 自主：邻里送来一句考场旧规（provisional），关系仍未建立。'],
      }
    case 'life.prepared':
      if (state.stage !== 'blank') throw new Error('exam-life-preparation-stage-invalid')
      return { ...state, stage: 'prepared', log: [...state.log, '生活准备已入卷：笔墨、盘缠与报名资格各自留位。'] }
    case 'registration.submitted':
      if (state.stage !== 'prepared') throw new Error('exam-registration-preparation-required')
      return { ...state, stage: 'registered', log: [...state.log, '报名资格校验通过（provisional），尚未参加考试。'] }
    case 'exam.sat': {
      if (state.stage !== 'registered') throw new Error('exam-sit-registration-required')
      const legacyReleaseDay = event.payload.resultReleaseDay === undefined
      const resultReleaseDay = legacyReleaseDay ? state.worldDay : event.payload.resultReleaseDay
      if (typeof resultReleaseDay !== 'number' || !Number.isSafeInteger(resultReleaseDay) || resultReleaseDay < state.worldDay) throw new Error('exam-result-release-day-invalid')
      return { ...state, stage: 'examined', resultReleaseDay, log: [...state.log, `考试已结束；世界第${state.worldDay}日，正式放榜日在第${resultReleaseDay}日。`] }
    }
    case 'waiting.day.spent': {
      if (state.stage !== 'examined') throw new Error('exam-waiting-schedule-stage-invalid')
      if (state.waitingSchedule !== null) throw new Error('exam-waiting-schedule-already-spent')
      if (state.worldDay >= state.resultReleaseDay) throw new Error('exam-results-already-released')
      if (state.worldDay + 1 !== state.resultReleaseDay) throw new Error('exam-waiting-schedule-window-invalid')
      const schedule = event.payload.schedule as WaitingScheduleId
      const option = provisionalExamConfig.waitingSchedules.options[schedule]
      if (!option) throw new Error('exam-waiting-schedule-invalid')
      return {
        ...state,
        worldDay: state.worldDay + 1,
        waitingSchedule: schedule,
        npcActions: state.npcActions + (option.effect === 'npc' ? 1 : 0),
        quietPeriods: state.quietPeriods + (option.effect === 'quiet' ? 1 : 0),
        log: [...state.log, `候榜日程：${option.title}`, option.outcome],
      }
    }
    case 'npc.acted':
      if (state.stage === 'idle' || (state.stage === 'settled' && (!state.followUpCompleted || !state.branch))) throw new Error('exam-npc-action-stage-invalid')
      if (state.stage === 'settled') {
        if (state.aftermathNpcActed) throw new Error('exam-aftermath-npc-already-acted')
        const config = provisionalExamConfig.branches[state.branch!]
        return { ...state, npcActions: state.npcActions + 1, aftermathNpcActed: true, log: [...state.log, `关系后续日：${config.aftermath.npc.title}`, config.aftermath.npc.outcome] }
      }
      return { ...state, npcActions: state.npcActions + 1, log: [...state.log, 'NPC 自主：同路考生分享了一条备考信息，不改已入卷事实。'] }
    case 'quiet.period':
      if (state.stage === 'idle' || (state.stage === 'settled' && (!state.followUpCompleted || !state.branch))) throw new Error('exam-quiet-period-stage-invalid')
      if (state.stage === 'settled') {
        if (state.aftermathQuietPeriod) throw new Error('exam-aftermath-quiet-already-passed')
        const config = provisionalExamConfig.branches[state.branch!]
        return { ...state, worldDay: state.worldDay + 1, quietPeriods: state.quietPeriods + 1, aftermathQuietPeriod: true, log: [...state.log, `关系后续日：${config.aftermath.quiet.title}`, config.aftermath.quiet.outcome] }
      }
      return { ...state, worldDay: state.worldDay + 1, quietPeriods: state.quietPeriods + 1, log: [...state.log, `平静时段：世界推进到第${state.worldDay + 1}日，没有新关系，也没有提前泄露放榜结果。`] }
    case 'ai.toggled':
      if (typeof event.payload.enabled !== 'boolean') throw new Error('exam-ai-toggle-invalid')
      return { ...state, aiEnabled: event.payload.enabled, log: [...state.log, `AI 叙事已${event.payload.enabled ? '开启' : '关闭'}；骨架通关不依赖 AI。`] }
    case 'branch.confirmed': {
      if (state.stage !== 'examined') throw new Error('exam-branch-stage-invalid')
      if (state.worldDay < state.resultReleaseDay) throw new Error('exam-results-not-released')
      if (event.payload.confirmed !== true) throw new Error('exam-branch-confirmation-required')
      const branch = event.payload.branch as ExamBranchId
      const config = provisionalExamConfig.branches[branch]
      if (!config) throw new Error('exam-branch-invalid')
      return {
        ...state,
        stage: 'settled',
        branch,
        relations: [...state.relations, { ...config.relation }],
        log: [...state.log, `${config.title}：${config.result}`, `关系形成事件：${config.relation.kind} · ${config.relation.label}`],
      }
    }
    case 'followup.completed': {
      if (state.stage !== 'settled' || !state.branch) throw new Error('exam-followup-branch-required')
      if (state.followUpCompleted) throw new Error('exam-followup-already-completed')
      const config = provisionalExamConfig.branches[state.branch]
      return { ...state, followUpCompleted: true, log: [...state.log, `后续行动：${config.followUp.action}`, config.followUp.outcome] }
    }
  }
}

export function projectExamPreview(events: readonly ExamEvent[]): ExamState {
  return events.reduce(applyEvent, createInitialExamState())
}

export function dispatchExamCommand(events: readonly ExamEvent[], command: ExamCommand): ExamDispatchResult {
  const state = projectExamPreview(events)
  const reject = (reason: string): ExamDispatchResult => ({ events, state, rejected: reason })
  if (command.kind === 'preview.started') {
    if (state.stage !== 'idle') return reject('already-started')
    const next = append(events, command.kind)
    return { events: next, state: projectExamPreview(next) }
  }
  if (state.stage === 'idle') return reject('preview-not-started')
  if (command.kind === 'life.prepared') {
    if (state.stage !== 'blank') return reject('life-preparation-stage-invalid')
    const next = append(events, command.kind)
    return { events: next, state: projectExamPreview(next) }
  }
  if (command.kind === 'registration.submitted') {
    if (state.stage !== 'prepared') return reject('need-life-preparation')
    const next = append(events, command.kind)
    return { events: next, state: projectExamPreview(next) }
  }
  if (command.kind === 'exam.sat') {
    if (state.stage !== 'registered') return reject('registration-required')
    const next = append(events, command.kind, { resultReleaseDay: state.worldDay + provisionalExamConfig.previewPacing.waitDaysBeforeResults })
    return { events: next, state: projectExamPreview(next) }
  }
  if (command.kind === 'waiting.day.spent') {
    if (state.stage !== 'examined') return reject('exam-not-finished')
    if (state.waitingSchedule !== null) return reject('waiting-already-spent')
    if (state.worldDay >= state.resultReleaseDay) return reject('results-already-released')
    if (state.worldDay + 1 !== state.resultReleaseDay) return reject('waiting-schedule-window-invalid')
    if (!provisionalExamConfig.waitingSchedules.options[command.schedule]) return reject('waiting-schedule-invalid')
    const next = append(events, command.kind, { schedule: command.schedule })
    return { events: next, state: projectExamPreview(next) }
  }
  if (command.kind === 'results.checked') {
    if (state.stage !== 'examined') return reject('exam-not-finished')
    if (state.worldDay < state.resultReleaseDay) return reject('results-not-released')
    return { events, state }
  }
  if (command.kind === 'npc.acted' || command.kind === 'quiet.period') {
    if (state.stage === 'settled') {
      if (!state.followUpCompleted) return reject('followup-required')
      if (command.kind === 'npc.acted' && state.aftermathNpcActed) return reject('aftermath-npc-already-acted')
      if (command.kind === 'quiet.period' && state.aftermathQuietPeriod) return reject('aftermath-quiet-already-passed')
      const next = append(events, command.kind, { phase: 'aftermath' })
      return { events: next, state: projectExamPreview(next) }
    }
    const next = append(events, command.kind)
    return { events: next, state: projectExamPreview(next) }
  }
  if (command.kind === 'ai.toggled') {
    if (typeof command.enabled !== 'boolean') return reject('ai-toggle-invalid')
    const next = append(events, command.kind, { enabled: command.enabled })
    return { events: next, state: projectExamPreview(next) }
  }
  if (command.kind === 'branch.confirmed') {
    if (state.stage !== 'examined') return reject('exam-not-finished')
    if (state.worldDay < state.resultReleaseDay) return reject('results-not-released')
    if (!provisionalExamConfig.branches[command.branch]) return reject('branch-invalid')
    if (command.confirmed !== true) return reject('branch-confirmation-required')
    const next = append(events, command.kind, { branch: command.branch, confirmed: true })
    return { events: next, state: projectExamPreview(next) }
  }
  if (command.kind === 'followup.completed') {
    if (state.stage !== 'settled' || !state.branch) return reject('branch-not-settled')
    if (state.followUpCompleted) return reject('followup-already-completed')
    const next = append(events, command.kind)
    return { events: next, state: projectExamPreview(next) }
  }
  return reject('unknown-command')
}

export function examEventLabel(event: ExamEvent, state?: ExamState): string {
  switch (event.kind) {
    case 'preview.started': return '开启空白预览档'
    case 'life.prepared': return '生活准备入卷'
    case 'registration.submitted': return '报名资格通过'
    case 'exam.sat': return '参加考试 · 进入候榜'
    case 'waiting.day.spent': {
      const schedule = provisionalExamConfig.waitingSchedules.options[event.payload.schedule as WaitingScheduleId]
      return schedule ? `候榜日程 · ${schedule.title}` : '候榜日程'
    }
    case 'npc.acted': return event.payload.phase === 'aftermath' ? `关系后续日 · ${state?.relations[0]?.label ?? '关系方'}回话` : 'NPC 自主一步'
    case 'quiet.period': return event.payload.phase === 'aftermath' ? '关系后续日 · 平静一日' : '世界推进一日'
    case 'ai.toggled': return `AI 叙事${event.payload.enabled ? '开启' : '关闭'}`
    case 'branch.confirmed': {
      const branch = provisionalExamConfig.branches[event.payload.branch as ExamBranchId]
      return branch ? `确认分支 · ${branch.title}` : '确认分支'
    }
    case 'followup.completed': return '完成分支后续行动'
  }
}

export function examEventDetail(event: ExamEvent, state?: ExamState): string {
  const config = state?.branch ? provisionalExamConfig.branches[state.branch] : null
  switch (event.kind) {
    case 'preview.started': return '空白预览档开启，未预置任何关系。'
    case 'life.prepared': return '笔墨、盘缠与报名资格各自留位。'
    case 'registration.submitted': return '报名资格校验通过，尚未参加考试。'
    case 'exam.sat': {
      const releaseDay = event.payload.resultReleaseDay
      return typeof releaseDay === 'number' ? `考试结束，正式放榜日在世界第${releaseDay}日；候榜期间不预写结果。` : '考试结束，进入 provisional 放榜分流。'
    }
    case 'waiting.day.spent': {
      const schedule = provisionalExamConfig.waitingSchedules.options[event.payload.schedule as WaitingScheduleId]
      return schedule?.outcome ?? '候榜日程已写入事件流。'
    }
    case 'npc.acted': return event.payload.phase === 'aftermath'
      ? config?.aftermath.npc.outcome ?? '关系方自主回话，后果已写入事件流。'
      : 'NPC 自主事件入卷，不直接形成关系，也不提前泄露放榜结果。'
    case 'quiet.period': return event.payload.phase === 'aftermath'
      ? config?.aftermath.quiet.outcome ?? '世界日推进一日，后果已写入事件流。'
      : '世界日推进一日，没有新关系或额外世界事件。'
    case 'ai.toggled': return `AI 叙事已${event.payload.enabled ? '开启' : '关闭'}，不参与骨架判定。`
    case 'branch.confirmed': {
      const branch = provisionalExamConfig.branches[event.payload.branch as ExamBranchId]
      return branch ? `${branch.result} 关系形成：${branch.relation.kind} · ${branch.relation.label}。` : '分支事件缺少有效配置。'
    }
    case 'followup.completed': return config?.followUp.outcome ?? '分支后续行动完成，后果已写入事件流。'
  }
}

const eventKinds: readonly ExamEventKind[] = [
  'preview.started', 'life.prepared', 'registration.submitted', 'exam.sat', 'waiting.day.spent',
  'npc.acted', 'quiet.period', 'ai.toggled', 'branch.confirmed', 'followup.completed',
]

export function parseExamEvents(raw: string | null): ExamEvent[] | null {
  if (!raw) return []
  try {
    const value = JSON.parse(raw) as unknown
    if (!Array.isArray(value)) return null
    const events: ExamEvent[] = []
    for (let index = 0; index < value.length; index += 1) {
      const item = value[index] as Record<string, unknown>
      if (!item || item.seq !== index + 1 || !eventKinds.includes(item.kind as ExamEventKind)
        || !item.payload || typeof item.payload !== 'object' || Array.isArray(item.payload)) return null
      const payload = item.payload as Record<string, unknown>
      if (item.kind === 'ai.toggled' && typeof payload.enabled !== 'boolean') return null
      if (item.kind === 'waiting.day.spent' && !provisionalExamConfig.waitingSchedules.options[payload.schedule as WaitingScheduleId]) return null
      if ((item.kind === 'npc.acted' || item.kind === 'quiet.period') && payload.phase !== undefined && payload.phase !== 'aftermath') return null
      if (item.kind === 'exam.sat' && payload.resultReleaseDay !== undefined
        && (typeof payload.resultReleaseDay !== 'number' || !Number.isSafeInteger(payload.resultReleaseDay) || payload.resultReleaseDay < 1)) return null
      if (item.kind === 'branch.confirmed' && (payload.confirmed !== true || !provisionalExamConfig.branches[payload.branch as ExamBranchId])) return null
      events.push({ seq: index + 1, kind: item.kind as ExamEventKind, payload })
    }
    projectExamPreview(events)
    return events
  } catch {
    return null
  }
}

export function serializeExamEvents(events: readonly ExamEvent[]): string {
  return JSON.stringify(events)
}
