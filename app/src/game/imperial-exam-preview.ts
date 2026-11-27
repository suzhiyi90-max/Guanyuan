export const provisionalExamConfig = {
  label: 'P7a · provisional 预览',
  notice: '县名、科次、资格与分支文案均为单一预览配置，不是史实结论，也不写正式 genesis。',
  place: '留白县名',
  examName: '未定科次',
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
    },
    retry: {
      title: '落第再试',
      result: '保留本次试卷与评点，约定再修一届。',
      relation: { id: 'peer', label: '同年', kind: '同路' },
      next: '再试路径已留痕，不预写下次结果。',
    },
    other: {
      title: '改途不入仕',
      result: '离开科场，转入生计与师友往来。',
      relation: { id: 'friend', label: '师友', kind: '亦师亦友' },
      next: '非仕途路径已开启，不继承官职。',
    },
  },
} as const

export type ExamBranchId = keyof typeof provisionalExamConfig.branches
export type ExamStage = 'idle' | 'blank' | 'prepared' | 'registered' | 'examined' | 'settled'

export interface ExamRelation {
  id: string
  label: string
  kind: string
}

export interface ExamState {
  stage: ExamStage
  branch: ExamBranchId | null
  relations: ExamRelation[]
  log: string[]
  npcActions: number
  quietPeriods: number
  aiEnabled: boolean
}

export type ExamEventKind =
  | 'preview.started'
  | 'life.prepared'
  | 'registration.submitted'
  | 'exam.sat'
  | 'npc.acted'
  | 'quiet.period'
  | 'ai.toggled'
  | 'branch.confirmed'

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
  | { kind: 'npc.acted' }
  | { kind: 'quiet.period' }
  | { kind: 'ai.toggled'; enabled: boolean }
  | { kind: 'branch.confirmed'; branch: ExamBranchId; confirmed: true }

export interface ExamDispatchResult {
  events: readonly ExamEvent[]
  state: ExamState
  rejected?: string
}

export function createInitialExamState(): ExamState {
  return {
    stage: 'idle',
    branch: null,
    relations: [],
    log: [],
    npcActions: 0,
    quietPeriods: 0,
    aiEnabled: false,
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
    case 'exam.sat':
      if (state.stage !== 'registered') throw new Error('exam-sit-registration-required')
      return { ...state, stage: 'examined', log: [...state.log, '考试已结束，进入 provisional 放榜分流。'] }
    case 'npc.acted':
      if (state.stage === 'idle' || state.stage === 'settled') throw new Error('exam-npc-action-stage-invalid')
      return { ...state, npcActions: state.npcActions + 1, log: [...state.log, 'NPC 自主：同路考生分享了一条备考信息，不改已入卷事实。'] }
    case 'quiet.period':
      if (state.stage === 'idle' || state.stage === 'settled') throw new Error('exam-quiet-period-stage-invalid')
      return { ...state, quietPeriods: state.quietPeriods + 1, log: [...state.log, '平静时段：没有新关系，也没有世界事件，只把时间向前挪了一步。'] }
    case 'ai.toggled':
      if (typeof event.payload.enabled !== 'boolean') throw new Error('exam-ai-toggle-invalid')
      return { ...state, aiEnabled: event.payload.enabled, log: [...state.log, `AI 叙事已${event.payload.enabled ? '开启' : '关闭'}；骨架通关不依赖 AI。`] }
    case 'branch.confirmed': {
      if (state.stage !== 'examined') throw new Error('exam-branch-stage-invalid')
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
    const next = append(events, command.kind)
    return { events: next, state: projectExamPreview(next) }
  }
  if (command.kind === 'npc.acted' || command.kind === 'quiet.period') {
    if (state.stage === 'settled') return reject('preview-settled')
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
    if (!provisionalExamConfig.branches[command.branch]) return reject('branch-invalid')
    if (command.confirmed !== true) return reject('branch-confirmation-required')
    const next = append(events, command.kind, { branch: command.branch, confirmed: true })
    return { events: next, state: projectExamPreview(next) }
  }
  return reject('unknown-command')
}

export function examEventLabel(event: ExamEvent): string {
  switch (event.kind) {
    case 'preview.started': return '开启空白预览档'
    case 'life.prepared': return '生活准备入卷'
    case 'registration.submitted': return '报名资格通过'
    case 'exam.sat': return '参加考试'
    case 'npc.acted': return 'NPC 自主一步'
    case 'quiet.period': return '留一日平静'
    case 'ai.toggled': return `AI 叙事${event.payload.enabled ? '开启' : '关闭'}`
    case 'branch.confirmed': {
      const branch = provisionalExamConfig.branches[event.payload.branch as ExamBranchId]
      return branch ? `确认分支 · ${branch.title}` : '确认分支'
    }
  }
}

const eventKinds: readonly ExamEventKind[] = [
  'preview.started', 'life.prepared', 'registration.submitted', 'exam.sat',
  'npc.acted', 'quiet.period', 'ai.toggled', 'branch.confirmed',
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
