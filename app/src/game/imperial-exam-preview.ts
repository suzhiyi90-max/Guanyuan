export const provisionalExamConfig = {
  label: 'P7a · provisional 预览',
  notice: '县名、科次、资格与分支文案均为单一预览配置，不是史实结论，也不写正式 genesis。',
  place: '留白县名',
  examName: '未定科次',
  previewPacing: {
    waitDaysBeforeResults: 1,
    notice: '候榜一日仅为预览节奏，不是史实考期或放榜时限。',
  },
  chapter: {
    notice: '封卷只确认第一阶段已经发生的分支、关系、往来与计划；下一日只推进 provisional 世界日，不预写官职、收入或下一次考试。',
    sealedTitle: '这一阶段，可以收了。',
    nextDayTitle: '带着旧卷，进入下一日。',
    nextDayBody: '世界继续推进一日，已经形成的关系与准备仍留在原处。今天不预写新的结果，只把昨日带好。',
    work: {
      title: '把计划做成第一份成果。',
      notice: '第二阶段首日只把已定计划向前推一日；独自完成或请已形成的关系过目，都不预写任命、收入、考期或下一次结果。',
      options: {
        alone: { title: '独自完成', detail: '按已有准备把第一份成果整理出来，不新增往来，也不要求别人回应。', badge: '独作 · 一日' },
        review: { title: '请关系方过目', detail: '把同一份成果给已形成的关系看一次，只留下真实回看，不保证承诺或结果。', badge: '请益 · NPC 自主' },
      },
    },
    response: {
      title: '让成果再走一步。',
      notice: '把第一份成果送请回访，世界会继续一日；关系方只回看已经发生的成果，不替你承诺任命、收入、考期或下一次结果。',
      action: '送请回访 · 等一日',
      closedTitle: '第二阶段，已经收束。',
      closedBody: '成果与回访都已入卷。这里不替正式人生预写下一步，只把当前阶段完整留下。',
    },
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
  letter: {
    notice: '延时书信只验证 provisional 通信链，不是史实邮递时限或人物身份。',
    deliveryDays: 1,
    topics: {
      regards: { title: '问候近况', detail: '写一封短信，问候放榜后的近况，不追问未定结果。' },
      plans: { title: '问后续安排', detail: '问问对方接下来准备做什么，不要求承诺或预写答案。' },
    },
    replies: {
      close: { title: '收悉，暂不追问', outcome: '回信已寄出：你收下来意，暂不追问后续。' },
      continue: { title: '我会继续准备', outcome: '回信已寄出：你表明会继续准备，但没有预写结果。' },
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
      letterReply: '座师回信：候补履历已收；任官仍未落定，先把眼前的事做好。',
      followUp: { action: '缮写候补履历', detail: '把本次功名与师承关系整理成履历，不预写任官结果。', outcome: '候补履历已入卷，座师关系仍可在事件流回看。' },
      nextPlan: {
        title: '候补准备计划',
        notice: '候补计划只整理已有材料与问题，不虚构任命、官职或正式日程。',
        options: {
          materials: { title: '整理候补材料', detail: '把已有履历与关系列成清单，不虚构任命。', preparation: '用一日核对候补材料，留下待补项。', outcome: '候补材料清单已留卷；任命仍未落定。' },
          questions: { title: '列下座师问询', detail: '把想问座师的问题列成提纲，不预写答复。', preparation: '用一日整理座师问询提纲，只留问题。', outcome: '座师问询提纲已留卷；任官仍未落定。' },
          reading: { title: '温读候补旧闻', detail: '重读已有履历与消息，不添加史实或新任命。', preparation: '用一日温读旧闻，标出仍待确认之处。', outcome: '候补温读笔记已留卷；没有新增任命或功名。' },
        },
      },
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
      letterReply: '同年回信：旧卷与评点已收；再试约定仍在，不提前写下一次结果。',
      followUp: { action: '整理旧卷与评点', detail: '把本次试卷、评点与同年往来归入一册，不生成下一次考试结果。', outcome: '旧卷与评点已入册，再试目标保留但不预告结局。' },
      nextPlan: {
        title: '再试学习计划',
        notice: '再试计划只整理旧卷与学习次序，不预写考期、分数或下一次结果。',
        options: {
          review: { title: '重读旧卷错处', detail: '把旧卷与评点并排，先找可以修改的地方。', preparation: '用一日列出旧卷待改之处，不猜下一次题目。', outcome: '再试修改清单已留卷；不生成下一次考试结果。' },
          routine: { title: '安排温读次序', detail: '给已有旧卷与笔记排一个 provisional 温读次序。', preparation: '用一日排定温读次序，不写死考期。', outcome: '温读日程已留卷；考期与结果仍未预写。' },
          peer: { title: '与同年互评旧卷', detail: '和已形成的同年交换 provisional 评点，不新增关系。', preparation: '用一日整理互评记录，只写已讨论内容。', outcome: '互评记录已留卷；同年关系仍在，不提前写下次结果。' },
        },
      },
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
      letterReply: '师友回信：生计还须慢慢谋；先做手边能做的事，不补写收入。',
      followUp: { action: '拜访师友谋生计', detail: '与已形成的师友关系商议一项生计，不授予官职，也不补写收入。', outcome: '师友往来已入卷，非仕途生计仍待后续行动。' },
      livelihood: {
        notice: '生计计划只为 provisional 非仕途路径留痕，不预写收入、主顾、村名或官职。',
        options: {
          copywork: { title: '替人抄书', detail: '先接一处 provisional 抄写活，不写银钱数目。', preparation: '把纸墨与交卷要求列清，用一日做出第一份样本。', outcome: '第一份抄书样本已留卷；尚无收入入账，也不预写主顾。' },
          accounts: { title: '随师友学记账', detail: '请已形成的师友看看记账条目，不建立雇佣或分成。', preparation: '用一日整理试记，只练方法，不记真实钱数。', outcome: '生计试记已入卷；仍待后续行动，不补写收入或官职。' },
          reading: { title: '在乡塾帮读', detail: '先帮乡塾整理读物，不虚构村名、学生或报酬。', preparation: '用一日列出助读次序，先留一份 provisional 备课稿。', outcome: '助读次序与备课稿已留卷；没有预写报酬或任职。' },
        },
      },
      aftermath: {
        npc: { title: '师友回说生计着落', detail: '让已形成的师友关系回应这次来访；只写往来，不补收入。', outcome: '师友回了话，生计仍待后续行动；没有补写收入或官职。' },
        quiet: { title: '师友往来暂歇一日', detail: '世界推进一日，非仕途路径与关系继续，不补写生计结果。', outcome: '世界过去一日，非仕途路径继续，师友关系没有退回空白。' },
      },
    },
  },
} as const

export type ExamBranchId = keyof typeof provisionalExamConfig.branches
export type WaitingScheduleId = keyof typeof provisionalExamConfig.waitingSchedules.options
export type LetterTopicId = keyof typeof provisionalExamConfig.letter.topics
export type LetterReplyId = keyof typeof provisionalExamConfig.letter.replies
export type LivelihoodPlanId = keyof typeof provisionalExamConfig.branches.other.livelihood.options
export type BranchPlanId = keyof typeof provisionalExamConfig.branches.passed.nextPlan.options | keyof typeof provisionalExamConfig.branches.retry.nextPlan.options
export type BranchPlanBranch = 'passed' | 'retry'
export type ExamWorkMode = keyof typeof provisionalExamConfig.chapter.work.options
export type ExamStage = 'idle' | 'blank' | 'prepared' | 'registered' | 'examined' | 'settled'
export type LetterStatus = 'none' | 'sent' | 'received' | 'read' | 'replied'
export type LivelihoodStatus = 'none' | 'planned' | 'prepared'
export type BranchPlanStatus = 'none' | 'planned' | 'prepared'

export interface ExamRelation {
  id: string
  label: string
  kind: string
}

export interface ExamLetterState {
  status: LetterStatus
  topic: LetterTopicId | null
  sentDay: number | null
  receivedDay: number | null
  readDay: number | null
  replyChoice: LetterReplyId | null
  replyDay: number | null
  reply: string | null
}

export interface ExamLivelihoodState {
  status: LivelihoodStatus
  plan: LivelihoodPlanId | null
  preparedDay: number | null
  outcome: string | null
}

export interface ExamBranchPlanState {
  status: BranchPlanStatus
  branch: BranchPlanBranch | null
  plan: BranchPlanId | null
  preparedDay: number | null
  outcome: string | null
}

export interface ExamChapterState {
  status: 'open' | 'sealed'
  sealedDay: number | null
  nextDay: number | null
  workMode: ExamWorkMode | null
  workDay: number | null
  workOutcome: string | null
  responseDay: number | null
  response: string | null
}

export interface ExamChapterCheckpoint {
  id: 'followup' | 'aftermath' | 'letter' | 'plan'
  label: string
  detail: string
  done: boolean
}

export interface ExamState {
  stage: ExamStage
  worldDay: number
  resultReleaseDay: number
  waitingSchedule: WaitingScheduleId | null
  branch: ExamBranchId | null
  relations: ExamRelation[]
  letter: ExamLetterState
  livelihood: ExamLivelihoodState
  branchPlan: ExamBranchPlanState
  chapter: ExamChapterState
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
  | 'letter.sent'
  | 'letter.received'
  | 'letter.read'
  | 'letter.replied'
  | 'livelihood.planned'
  | 'livelihood.prepared'
  | 'branchplan.planned'
  | 'branchplan.prepared'
  | 'chapter.sealed'
  | 'chapter.next-day'
  | 'chapter.worked'
  | 'chapter.response-received'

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
  | { kind: 'letter.sent'; topic: LetterTopicId }
  | { kind: 'letter.waited' }
  | { kind: 'letter.read' }
  | { kind: 'letter.replied'; choice: LetterReplyId }
  | { kind: 'livelihood.planned'; plan: LivelihoodPlanId }
  | { kind: 'livelihood.prepared' }
  | { kind: 'branchplan.planned'; branch: BranchPlanBranch; plan: BranchPlanId }
  | { kind: 'branchplan.prepared' }
  | { kind: 'chapter.sealed' }
  | { kind: 'chapter.next-day' }
  | { kind: 'chapter.worked'; mode: ExamWorkMode }
  | { kind: 'chapter.response-awaited' }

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
    letter: { status: 'none', topic: null, sentDay: null, receivedDay: null, readDay: null, replyChoice: null, replyDay: null, reply: null },
    livelihood: { status: 'none', plan: null, preparedDay: null, outcome: null },
    branchPlan: { status: 'none', branch: null, plan: null, preparedDay: null, outcome: null },
    chapter: { status: 'open', sealedDay: null, nextDay: null, workMode: null, workDay: null, workOutcome: null, responseDay: null, response: null },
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

function branchPlanOption(branch: ExamBranchId | null, plan: BranchPlanId | null) {
  if (branch === 'passed') return provisionalExamConfig.branches.passed.nextPlan.options[plan as keyof typeof provisionalExamConfig.branches.passed.nextPlan.options] ?? null
  if (branch === 'retry') return provisionalExamConfig.branches.retry.nextPlan.options[plan as keyof typeof provisionalExamConfig.branches.retry.nextPlan.options] ?? null
  return null
}

export function examChapterCheckpoints(state: ExamState): ExamChapterCheckpoint[] {
  const planDone = state.branch === 'other' ? state.livelihood.status === 'prepared' : state.branchPlan.status === 'prepared'
  return [
    { id: 'followup', label: '分支后续行动', detail: state.followUpCompleted ? '已入卷' : '尚未完成', done: state.followUpCompleted },
    { id: 'aftermath', label: '考后关系日', detail: `${Number(state.aftermathNpcActed) + Number(state.aftermathQuietPeriod)} / 2 已入卷`, done: state.aftermathNpcActed && state.aftermathQuietPeriod },
    { id: 'letter', label: '书信往来', detail: state.letter.status === 'replied' ? '回信已寄出' : '尚未完成', done: state.letter.status === 'replied' },
    { id: 'plan', label: state.branch === 'other' ? '生计准备' : '下一轮准备', detail: planDone ? '准备已入卷' : '尚未完成', done: planDone },
  ]
}

function chapterReady(state: ExamState): boolean {
  return examChapterCheckpoints(state).every(checkpoint => checkpoint.done)
}

function chapterPlan(state: ExamState) {
  if (state.branch === 'other' && state.livelihood.status === 'prepared' && state.livelihood.plan && state.livelihood.outcome) {
    return { kind: 'livelihood' as const, branch: state.branch, plan: state.livelihood.plan, outcome: state.livelihood.outcome }
  }
  if ((state.branch === 'passed' || state.branch === 'retry') && state.branchPlan.status === 'prepared' && state.branchPlan.branch === state.branch && state.branchPlan.plan && state.branchPlan.outcome) {
    return { kind: 'branchplan' as const, branch: state.branch, plan: state.branchPlan.plan, outcome: state.branchPlan.outcome }
  }
  return null
}

function chapterWorkOutcome(state: ExamState, mode: ExamWorkMode): string {
  const plan = chapterPlan(state)
  if (!plan) throw new Error('exam-chapter-plan-required')
  const relation = state.relations[0]?.label ?? '关系方'
  return mode === 'review'
    ? `${plan.outcome} ${relation}已看过这份成果，只留下回看，不保证承诺或结果。`
    : `${plan.outcome} 第一份成果由你独自完成，没有新增往来。`
}

function chapterResponseOutcome(state: ExamState): string {
  const relation = state.relations[0]?.label ?? '关系方'
  return state.chapter.workMode === 'review'
    ? `${relation}回看了你送来的成果，补了一句：既已请益，就把仍待修改处留下；后续仍不预写结果。`
    : `${relation}在下一日看过你送来的成果，只留下回访；没有替你承诺结果。`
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
    case 'letter.sent': {
      if (state.stage !== 'settled' || !state.branch || !state.followUpCompleted) throw new Error('exam-letter-followup-required')
      if (state.letter.status !== 'none') throw new Error('exam-letter-already-started')
      const topic = event.payload.topic as LetterTopicId
      const option = provisionalExamConfig.letter.topics[topic]
      if (!option) throw new Error('exam-letter-topic-invalid')
      return { ...state, letter: { ...state.letter, status: 'sent', topic, sentDay: state.worldDay }, log: [...state.log, `寄出书信：${option.title}`] }
    }
    case 'letter.received': {
      if (state.stage !== 'settled' || !state.branch || state.letter.status !== 'sent') throw new Error('exam-letter-not-in-transit')
      const receivedDay = event.payload.receivedDay
      const expectedDay = state.worldDay + provisionalExamConfig.letter.deliveryDays
      if (typeof receivedDay !== 'number' || !Number.isSafeInteger(receivedDay) || receivedDay !== expectedDay) throw new Error('exam-letter-delivery-day-invalid')
      if (event.payload.topic !== state.letter.topic || event.payload.sentDay !== state.letter.sentDay) throw new Error('exam-letter-delivery-context-invalid')
      if (typeof event.payload.reply !== 'string' || !event.payload.reply.trim()) throw new Error('exam-letter-reply-invalid')
      return {
        ...state,
        worldDay: receivedDay,
        quietPeriods: state.quietPeriods + 1,
        letter: { ...state.letter, status: 'received', receivedDay, reply: event.payload.reply },
        log: [...state.log, `回信送达：世界第${receivedDay}日，封蜡完好，尚未拆读。`],
      }
    }
    case 'letter.read': {
      if (state.stage !== 'settled' || state.letter.status !== 'received' || !state.letter.reply) throw new Error('exam-letter-not-arrived')
      return { ...state, letter: { ...state.letter, status: 'read', readDay: state.worldDay }, log: [...state.log, `拆读回信：${state.letter.reply}`] }
    }
    case 'letter.replied': {
      if (state.stage !== 'settled' || state.letter.status !== 'read') throw new Error('exam-letter-unread')
      const choice = event.payload.choice as LetterReplyId
      const option = provisionalExamConfig.letter.replies[choice]
      if (!option) throw new Error('exam-letter-reply-choice-invalid')
      return { ...state, letter: { ...state.letter, status: 'replied', replyChoice: choice, replyDay: state.worldDay }, log: [...state.log, option.outcome] }
    }
    case 'livelihood.planned': {
      if (state.stage !== 'settled' || state.branch !== 'other' || !state.followUpCompleted) throw new Error('exam-livelihood-branch-required')
      if (state.livelihood.status !== 'none') throw new Error('exam-livelihood-already-planned')
      const plan = event.payload.plan as LivelihoodPlanId
      const option = provisionalExamConfig.branches.other.livelihood.options[plan]
      if (!option) throw new Error('exam-livelihood-plan-invalid')
      return { ...state, livelihood: { ...state.livelihood, status: 'planned', plan }, log: [...state.log, `生计计划：${option.title}`, option.detail] }
    }
    case 'livelihood.prepared': {
      if (state.stage !== 'settled' || state.branch !== 'other' || state.livelihood.status !== 'planned' || !state.livelihood.plan) throw new Error('exam-livelihood-not-planned')
      const plan = state.livelihood.plan
      if (event.payload.plan !== plan) throw new Error('exam-livelihood-plan-mismatch')
      const preparedDay = event.payload.preparedDay
      if (typeof preparedDay !== 'number' || !Number.isSafeInteger(preparedDay) || preparedDay !== state.worldDay + 1) throw new Error('exam-livelihood-prepared-day-invalid')
      if (typeof event.payload.outcome !== 'string' || !event.payload.outcome.trim()) throw new Error('exam-livelihood-outcome-invalid')
      const option = provisionalExamConfig.branches.other.livelihood.options[plan]
      return {
        ...state,
        worldDay: preparedDay,
        livelihood: { ...state.livelihood, status: 'prepared', preparedDay, outcome: event.payload.outcome },
        log: [...state.log, `生计准备：${option.preparation}`, event.payload.outcome],
      }
    }
    case 'branchplan.planned': {
      const branch = event.payload.branch as BranchPlanBranch
      if (state.stage !== 'settled' || (branch !== 'passed' && branch !== 'retry') || state.branch !== branch || !state.followUpCompleted) throw new Error('exam-branch-plan-not-available')
      if (state.branchPlan.status !== 'none') throw new Error('exam-branch-plan-already-planned')
      const plan = event.payload.plan as BranchPlanId
      const option = branchPlanOption(branch, plan)
      if (!option) throw new Error('exam-branch-plan-invalid')
      return { ...state, branchPlan: { ...state.branchPlan, status: 'planned', branch, plan }, log: [...state.log, `${branch === 'passed' ? '候补' : '再试'}计划：${option.title}`, option.detail] }
    }
    case 'branchplan.prepared': {
      const branch = state.branchPlan.branch
      const plan = state.branchPlan.plan
      if (state.stage !== 'settled' || !branch || !plan || state.branch !== branch || state.branchPlan.status !== 'planned') throw new Error('exam-branch-plan-not-planned')
      if (event.payload.branch !== branch || event.payload.plan !== plan) throw new Error('exam-branch-plan-mismatch')
      const preparedDay = event.payload.preparedDay
      if (typeof preparedDay !== 'number' || !Number.isSafeInteger(preparedDay) || preparedDay !== state.worldDay + 1) throw new Error('exam-branch-plan-prepared-day-invalid')
      if (typeof event.payload.outcome !== 'string' || !event.payload.outcome.trim()) throw new Error('exam-branch-plan-outcome-invalid')
      const option = branchPlanOption(branch, plan)!
      return {
        ...state,
        worldDay: preparedDay,
        branchPlan: { ...state.branchPlan, status: 'prepared', preparedDay, outcome: event.payload.outcome },
        log: [...state.log, `${branch === 'passed' ? '候补' : '再试'}准备：${option.preparation}`, event.payload.outcome],
      }
    }
    case 'chapter.sealed': {
      if (state.stage !== 'settled' || !state.branch || !chapterReady(state)) throw new Error('exam-chapter-incomplete')
      if (state.chapter.status !== 'open') throw new Error('exam-chapter-already-sealed')
      const sealedDay = event.payload.sealedDay
      if (typeof sealedDay !== 'number' || !Number.isSafeInteger(sealedDay) || sealedDay !== state.worldDay) throw new Error('exam-chapter-sealed-day-invalid')
      return { ...state, chapter: { ...state.chapter, status: 'sealed', sealedDay }, log: [...state.log, `第一阶段已封卷：世界第${sealedDay}日，分支、关系、往来与下一轮准备均已入卷。`] }
    }
    case 'chapter.next-day': {
      if (state.stage !== 'settled' || state.chapter.status !== 'sealed') throw new Error('exam-chapter-not-sealed')
      if (state.chapter.nextDay !== null) throw new Error('exam-chapter-next-day-already-spent')
      const nextDay = event.payload.nextDay
      if (typeof nextDay !== 'number' || !Number.isSafeInteger(nextDay) || nextDay !== state.worldDay + 1) throw new Error('exam-chapter-next-day-invalid')
      return { ...state, worldDay: nextDay, quietPeriods: state.quietPeriods + 1, chapter: { ...state.chapter, nextDay }, log: [...state.log, provisionalExamConfig.chapter.nextDayBody, `世界进入第${nextDay}日；第一阶段仍保持封卷。`] }
    }
    case 'chapter.worked': {
      if (state.stage !== 'settled' || state.chapter.nextDay === null) throw new Error('exam-chapter-next-day-required')
      if (state.chapter.workDay !== null) throw new Error('exam-chapter-work-already-completed')
      const plan = chapterPlan(state)
      if (!plan) throw new Error('exam-chapter-plan-required')
      const mode = event.payload.mode as ExamWorkMode
      if (!provisionalExamConfig.chapter.work.options[mode]) throw new Error('exam-chapter-work-mode-invalid')
      const workDay = event.payload.workDay
      if (typeof workDay !== 'number' || !Number.isSafeInteger(workDay) || workDay !== state.worldDay + 1) throw new Error('exam-chapter-work-day-invalid')
      if (event.payload.planKind !== plan.kind || event.payload.planBranch !== plan.branch || event.payload.plan !== plan.plan) throw new Error('exam-chapter-work-plan-mismatch')
      const outcome = event.payload.outcome
      if (typeof outcome !== 'string' || !outcome.trim()) throw new Error('exam-chapter-work-outcome-invalid')
      return { ...state, worldDay: workDay, npcActions: state.npcActions + (mode === 'review' ? 1 : 0), chapter: { ...state.chapter, workMode: mode, workDay, workOutcome: outcome }, log: [...state.log, `${provisionalExamConfig.chapter.work.title} ${provisionalExamConfig.chapter.work.options[mode].title}`, outcome] }
    }
    case 'chapter.response-received': {
      if (state.stage !== 'settled' || state.chapter.workDay === null || !state.chapter.workMode) throw new Error('exam-chapter-work-required')
      if (state.chapter.responseDay !== null) throw new Error('exam-chapter-response-already-received')
      const responseDay = event.payload.responseDay
      if (typeof responseDay !== 'number' || !Number.isSafeInteger(responseDay) || responseDay !== state.worldDay + 1) throw new Error('exam-chapter-response-day-invalid')
      if (event.payload.workMode !== state.chapter.workMode) throw new Error('exam-chapter-response-mode-mismatch')
      const response = event.payload.response
      if (typeof response !== 'string' || !response.trim()) throw new Error('exam-chapter-response-invalid')
      return { ...state, worldDay: responseDay, npcActions: state.npcActions + 1, chapter: { ...state.chapter, responseDay, response }, log: [...state.log, `${provisionalExamConfig.chapter.response.title} ${state.relations[0]?.label ?? '关系方'}回访`, response, provisionalExamConfig.chapter.response.closedBody] }
    }
  }
}

export function projectExamPreview(events: readonly ExamEvent[]): ExamState {
  return events.reduce(applyEvent, createInitialExamState())
}

export interface ExamEventFrame {
  event: ExamEvent
  state: ExamState
  day: number
}

export function examEventFrames(events: readonly ExamEvent[]): ExamEventFrame[] {
  let state = createInitialExamState()
  return events.map(event => {
    state = applyEvent(state, event)
    return { event, state, day: state.worldDay }
  })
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
  if (command.kind === 'letter.sent') {
    if (state.stage !== 'settled' || !state.branch || !state.followUpCompleted) return reject('followup-required')
    if (state.letter.status !== 'none') return reject('letter-already-started')
    if (!provisionalExamConfig.letter.topics[command.topic]) return reject('letter-topic-invalid')
    const next = append(events, command.kind, { topic: command.topic })
    return { events: next, state: projectExamPreview(next) }
  }
  if (command.kind === 'letter.waited') {
    if (state.stage !== 'settled' || !state.branch || state.letter.status !== 'sent') return reject('letter-not-in-transit')
    const receivedDay = state.worldDay + provisionalExamConfig.letter.deliveryDays
    const next = append(events, 'letter.received', { topic: state.letter.topic, sentDay: state.letter.sentDay, receivedDay, reply: provisionalExamConfig.branches[state.branch].letterReply })
    return { events: next, state: projectExamPreview(next) }
  }
  if (command.kind === 'letter.read') {
    if (state.stage !== 'settled' || state.letter.status !== 'received') return reject('letter-not-arrived')
    const next = append(events, command.kind)
    return { events: next, state: projectExamPreview(next) }
  }
  if (command.kind === 'letter.replied') {
    if (state.stage !== 'settled' || state.letter.status !== 'read') return reject('letter-unread')
    if (!provisionalExamConfig.letter.replies[command.choice]) return reject('letter-reply-choice-invalid')
    const next = append(events, command.kind, { choice: command.choice })
    return { events: next, state: projectExamPreview(next) }
  }
  if (command.kind === 'livelihood.planned') {
    if (state.stage !== 'settled' || state.branch !== 'other' || !state.followUpCompleted) return reject('livelihood-branch-required')
    if (state.livelihood.status !== 'none') return reject('livelihood-already-planned')
    if (!provisionalExamConfig.branches.other.livelihood.options[command.plan]) return reject('livelihood-plan-invalid')
    const next = append(events, command.kind, { plan: command.plan })
    return { events: next, state: projectExamPreview(next) }
  }
  if (command.kind === 'livelihood.prepared') {
    if (state.stage !== 'settled' || state.branch !== 'other' || state.livelihood.status !== 'planned' || !state.livelihood.plan) return reject('livelihood-not-planned')
    const option = provisionalExamConfig.branches.other.livelihood.options[state.livelihood.plan]
    const next = append(events, command.kind, { plan: state.livelihood.plan, preparedDay: state.worldDay + 1, outcome: option.outcome })
    return { events: next, state: projectExamPreview(next) }
  }
  if (command.kind === 'branchplan.planned') {
    if ((command.branch !== 'passed' && command.branch !== 'retry') || state.stage !== 'settled' || state.branch !== command.branch || !state.followUpCompleted) return reject('branch-plan-not-available')
    if (state.branchPlan.status !== 'none') return reject('branch-plan-already-planned')
    if (!branchPlanOption(command.branch, command.plan)) return reject('branch-plan-invalid')
    const next = append(events, command.kind, { branch: command.branch, plan: command.plan })
    return { events: next, state: projectExamPreview(next) }
  }
  if (command.kind === 'branchplan.prepared') {
    const branch = state.branchPlan.branch
    const plan = state.branchPlan.plan
    if (state.stage !== 'settled' || !branch || !plan || state.branch !== branch || state.branchPlan.status !== 'planned') return reject('branch-plan-not-planned')
    const option = branchPlanOption(branch, plan)!
    const next = append(events, command.kind, { branch, plan, preparedDay: state.worldDay + 1, outcome: option.outcome })
    return { events: next, state: projectExamPreview(next) }
  }
  if (command.kind === 'chapter.sealed') {
    if (state.stage !== 'settled' || !state.branch) return reject('branch-not-settled')
    if (state.chapter.status !== 'open') return reject('chapter-already-sealed')
    if (!chapterReady(state)) return reject('chapter-incomplete')
    const next = append(events, command.kind, { sealedDay: state.worldDay })
    return { events: next, state: projectExamPreview(next) }
  }
  if (command.kind === 'chapter.next-day') {
    if (state.chapter.status !== 'sealed') return reject('chapter-not-sealed')
    if (state.chapter.nextDay !== null) return reject('chapter-next-day-already-spent')
    const next = append(events, command.kind, { nextDay: state.worldDay + 1 })
    return { events: next, state: projectExamPreview(next) }
  }
  if (command.kind === 'chapter.worked') {
    if (state.chapter.nextDay === null) return reject('chapter-next-day-required')
    if (state.chapter.workDay !== null) return reject('chapter-work-already-completed')
    if (!provisionalExamConfig.chapter.work.options[command.mode]) return reject('chapter-work-mode-invalid')
    const plan = chapterPlan(state)
    if (!plan) return reject('chapter-plan-required')
    const next = append(events, command.kind, { mode: command.mode, workDay: state.worldDay + 1, planKind: plan.kind, planBranch: plan.branch, plan: plan.plan, outcome: chapterWorkOutcome(state, command.mode) })
    return { events: next, state: projectExamPreview(next) }
  }
  if (command.kind === 'chapter.response-awaited') {
    if (state.chapter.workDay === null || !state.chapter.workMode) return reject('chapter-work-required')
    if (state.chapter.responseDay !== null) return reject('chapter-response-already-received')
    const next = append(events, 'chapter.response-received', { responseDay: state.worldDay + 1, workMode: state.chapter.workMode, response: chapterResponseOutcome(state) })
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
    case 'letter.sent': {
      const topic = provisionalExamConfig.letter.topics[event.payload.topic as LetterTopicId]
      return topic ? `寄出书信 · ${topic.title}` : '寄出书信'
    }
    case 'letter.received': return `回信送达 · ${state?.relations[0]?.label ?? '关系方'}`
    case 'letter.read': return '拆读回信'
    case 'letter.replied': {
      const choice = provisionalExamConfig.letter.replies[event.payload.choice as LetterReplyId]
      return choice ? `写回书信 · ${choice.title}` : '写回书信'
    }
    case 'livelihood.planned': {
      const plan = provisionalExamConfig.branches.other.livelihood.options[event.payload.plan as LivelihoodPlanId]
      return plan ? `生计计划 · ${plan.title}` : '生计计划'
    }
    case 'livelihood.prepared': {
      const plan = provisionalExamConfig.branches.other.livelihood.options[event.payload.plan as LivelihoodPlanId]
      return plan ? `生计准备 · ${plan.title}` : '生计准备'
    }
    case 'branchplan.planned': {
      const branch = event.payload.branch as BranchPlanBranch
      const plan = branchPlanOption(branch, event.payload.plan as BranchPlanId)
      return plan ? `${branch === 'passed' ? '候补' : '再试'}计划 · ${plan.title}` : '分支计划'
    }
    case 'branchplan.prepared': {
      const branch = event.payload.branch as BranchPlanBranch
      const plan = branchPlanOption(branch, event.payload.plan as BranchPlanId)
      return plan ? `${branch === 'passed' ? '候补' : '再试'}准备 · ${plan.title}` : '分支准备'
    }
    case 'chapter.sealed': return '第一阶段封卷'
    case 'chapter.next-day': return '封卷后 · 进入下一日'
    case 'chapter.worked': return `第一份成果 · ${event.payload.mode === 'review' ? '请关系方过目' : '独自完成'}`
    case 'chapter.response-received': return `成果回访 · ${state?.relations[0]?.label ?? '关系方'}回应`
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
    case 'letter.sent': {
      const topic = provisionalExamConfig.letter.topics[event.payload.topic as LetterTopicId]
      return topic ? `书信已寄出：${topic.detail}` : '书信已寄出。'
    }
    case 'letter.received': return state?.letter.status === 'read' || state?.letter.status === 'replied'
      ? state.letter.reply ?? '回信已拆读。'
      : '回信已送达，封蜡完好；尚未拆读，内容不进入玩家认知。'
    case 'letter.read': return state?.letter.reply ?? '回信已拆读，内容进入玩家认知。'
    case 'letter.replied': {
      const choice = provisionalExamConfig.letter.replies[event.payload.choice as LetterReplyId]
      return choice?.outcome ?? '回信已寄出。'
    }
    case 'livelihood.planned': {
      const plan = provisionalExamConfig.branches.other.livelihood.options[event.payload.plan as LivelihoodPlanId]
      return plan ? `生计计划已定：${plan.detail}` : '生计计划已写入事件流。'
    }
    case 'livelihood.prepared': return typeof event.payload.outcome === 'string' ? event.payload.outcome : '生计准备已入卷。'
    case 'branchplan.planned': {
      const branch = event.payload.branch as BranchPlanBranch
      const plan = branchPlanOption(branch, event.payload.plan as BranchPlanId)
      return plan ? `${branch === 'passed' ? '候补' : '再试'}计划已定：${plan.detail}` : '分支计划已写入事件流。'
    }
    case 'branchplan.prepared': return typeof event.payload.outcome === 'string' ? event.payload.outcome : '分支准备已入卷。'
    case 'chapter.sealed': return typeof event.payload.sealedDay === 'number' ? `第一阶段在世界第${event.payload.sealedDay}日封卷；既有分支、关系、往来与计划保持不变。` : '第一阶段已封卷。'
    case 'chapter.next-day': return provisionalExamConfig.chapter.nextDayBody
    case 'chapter.worked': return typeof event.payload.outcome === 'string' ? event.payload.outcome : '第一份成果已入卷。'
    case 'chapter.response-received': return typeof event.payload.response === 'string' ? event.payload.response : '关系方已回访，第二阶段收束。'
  }
}

const eventKinds: readonly ExamEventKind[] = [
  'preview.started', 'life.prepared', 'registration.submitted', 'exam.sat', 'waiting.day.spent',
  'npc.acted', 'quiet.period', 'ai.toggled', 'branch.confirmed', 'followup.completed',
  'letter.sent', 'letter.received', 'letter.read', 'letter.replied',
  'livelihood.planned', 'livelihood.prepared',
  'branchplan.planned', 'branchplan.prepared',
  'chapter.sealed', 'chapter.next-day', 'chapter.worked', 'chapter.response-received',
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
      if (item.kind === 'letter.sent' && !provisionalExamConfig.letter.topics[payload.topic as LetterTopicId]) return null
      if (item.kind === 'letter.received' && (!provisionalExamConfig.letter.topics[payload.topic as LetterTopicId]
        || typeof payload.sentDay !== 'number' || !Number.isSafeInteger(payload.sentDay) || payload.sentDay < 1
        || typeof payload.receivedDay !== 'number' || !Number.isSafeInteger(payload.receivedDay) || payload.receivedDay < 1
        || typeof payload.reply !== 'string' || !payload.reply.trim())) return null
      if (item.kind === 'letter.replied' && !provisionalExamConfig.letter.replies[payload.choice as LetterReplyId]) return null
      if (item.kind === 'livelihood.planned' && !provisionalExamConfig.branches.other.livelihood.options[payload.plan as LivelihoodPlanId]) return null
      if (item.kind === 'livelihood.prepared' && (!provisionalExamConfig.branches.other.livelihood.options[payload.plan as LivelihoodPlanId]
        || typeof payload.preparedDay !== 'number' || !Number.isSafeInteger(payload.preparedDay) || payload.preparedDay < 1
        || typeof payload.outcome !== 'string' || !payload.outcome.trim())) return null
      if (item.kind === 'branchplan.planned' && ((payload.branch !== 'passed' && payload.branch !== 'retry') || !branchPlanOption(payload.branch as ExamBranchId, payload.plan as BranchPlanId))) return null
      if (item.kind === 'branchplan.prepared' && ((payload.branch !== 'passed' && payload.branch !== 'retry') || !branchPlanOption(payload.branch as ExamBranchId, payload.plan as BranchPlanId)
        || typeof payload.preparedDay !== 'number' || !Number.isSafeInteger(payload.preparedDay) || payload.preparedDay < 1
        || typeof payload.outcome !== 'string' || !payload.outcome.trim())) return null
      if (item.kind === 'chapter.sealed' && (typeof payload.sealedDay !== 'number' || !Number.isSafeInteger(payload.sealedDay) || payload.sealedDay < 1)) return null
      if (item.kind === 'chapter.next-day' && (typeof payload.nextDay !== 'number' || !Number.isSafeInteger(payload.nextDay) || payload.nextDay < 1)) return null
      if (item.kind === 'chapter.worked' && ((payload.mode !== 'alone' && payload.mode !== 'review')
        || typeof payload.workDay !== 'number' || !Number.isSafeInteger(payload.workDay) || payload.workDay < 1
        || (payload.planKind !== 'livelihood' && payload.planKind !== 'branchplan')
        || (payload.planBranch !== 'passed' && payload.planBranch !== 'retry' && payload.planBranch !== 'other')
        || typeof payload.plan !== 'string' || typeof payload.outcome !== 'string' || !payload.outcome.trim())) return null
      if (item.kind === 'chapter.response-received' && ((payload.workMode !== 'alone' && payload.workMode !== 'review')
        || typeof payload.responseDay !== 'number' || !Number.isSafeInteger(payload.responseDay) || payload.responseDay < 1
        || typeof payload.response !== 'string' || !payload.response.trim())) return null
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
