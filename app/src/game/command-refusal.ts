/**
 * R5 / C-R5 受理前失败归因（命令受理与失败成本）。
 *
 * 权威边界：
 * - 本文件是拒绝码 → 中文归因的唯一映射；UI 只负责把 title/detail 显示出来，不再自行硬编码文案。
 * - 契约子集：C-R5 状态机目前只落地 `received → validated → rejected(pre-commit)` 一段；
 *   `accepted(Task) / running / succeeded / failed / refused / delayed / partially-completed / cancelled`
 *   与 `scheduledAt / dueAt` 属 Task 系统，未实现，此处只声明未实现、不伪造。
 * - 受理前失败必须零副作用：不产生权威事实、不扣业务成本、不推进时间。本文件只声明该不变量，
 *   真正的保证由命令层（commands.ts）返回同一 state 引用、运行时编排器返回同一 session 保证。
 */

export type CommandRefusalStage = 'pre-commit'

export interface CommandRefusalReading {
  readonly code: string
  /** 是否在册；未在册的码走中性归因，但绝不把原始码当作用户主语。 */
  readonly registered: boolean
  readonly stage: CommandRefusalStage
  readonly title: string
  readonly detail: string
}

interface RefusalTerm {
  readonly title: string
  readonly detail: string
}

/** 受理前失败的零成本声明：所有拒绝共用同一句，避免各入口口径分叉。 */
export const REFUSAL_ZERO_COST_NOTE = '未扣时段 · 时间未走 · 账本未增。'

const REFUSALS: Readonly<Record<string, RefusalTerm>> = Object.freeze({
  repeated: { title: '此动作已行', detail: '同一动作不重复结算；已经发生的时段与结果照旧，不会再扣一次。' },
  'unknown-command': { title: '命令未受理', detail: '命令类型不在允许清单内。' },
  'unknown-official': { title: '动作未执行', detail: '该批答动作不在县衙可行动作内。' },
  'unknown-event': { title: '事件未结算', detail: '未找到对应的世界事件，可能已被替换或不在本卷。' },
  'unknown-option': { title: '事件未结算', detail: '所选方案不在该事件的可选项内。' },
  'not-pending': { title: '事件未结算', detail: '此事件已不在待决队列。' },
  'already-handled': { title: '事件未结算', detail: '此事件已经结算，不会重复记账。' },
  'world-event-pending': { title: '次日未推进', detail: '正式世界事件尚待处理，生成事件不能抢占，日子也先不走。' },
  'effect-unavailable': { title: '事件未结算', detail: '当前条件不满足该效果，事件保持待决。' },
  'unknown-effect': { title: '事件未结算', detail: '该效果未在本地效果目录登记。' },
  'not-generated': { title: '事件未结算', detail: '生成事件来源校验失败。' },
  'not-generated-or-stale': { title: '事件未结算', detail: '生成事件已过期或来源不合法。' },
  'candidate-payload-invalid': { title: '状态未改变', detail: '候选内容未通过本地契约校验。' },
  'candidate-payload-conflict': { title: '状态未改变', detail: '同一候选编号对应的内容发生变化，拒绝重复提交。' },
  'candidate-submit-rejected': { title: '状态未改变', detail: '候选登记未通过。' },
  'candidate-terminal-rejected': { title: '状态未改变', detail: '该候选已被终局拒绝，不能再次提交。' },
  'validation-receipt-missing': { title: '事实没有写入', detail: '可信验证回执缺失。' },
  'replay-rejected': { title: '状态未改变', detail: '事实重放未通过，投影保持原样。' },
  'world-time-invalid': { title: '状态未改变', detail: '当前世界时刻无效。' },
  'client-request-id-empty': { title: '命令未受理', detail: '请求编号为空，无法保证幂等。' },
  'idempotency-conflict': { title: '命令未受理', detail: '同一请求编号已对应另一份内容，拒绝复用。' },
  'session-changed': { title: '状态未改变', detail: '期间会话已被替换（重立志、切档或恢复），回执不跨世界写入。' },
})

/** 载荷 schema 校验失败以 `schema-<status>` 形式出现，按前缀统一归因。 */
const SCHEMA_PREFIX = 'schema-'

export function readCommandRefusal(code: string): CommandRefusalReading {
  const key = typeof code === 'string' ? code.trim() : ''
  const term = REFUSALS[key]
  if (term) return Object.freeze({ code: key, registered: true, stage: 'pre-commit' as const, ...term })
  if (key.startsWith(SCHEMA_PREFIX)) {
    return Object.freeze({
      code: key,
      registered: true,
      stage: 'pre-commit' as const,
      title: '状态未改变',
      detail: '事件载荷未通过目录校验（字段或取值不合契约）。',
    })
  }
  return Object.freeze({
    code: key || 'unknown',
    registered: false,
    stage: 'pre-commit' as const,
    title: '状态未改变',
    detail: `未登记的拒绝原因「${key || '空'}」；按受理前失败处理。`,
  })
}

/** 反馈正文：归因 + 零成本声明。标题由调用方按语境覆盖（报部 / 批答 / 次日 / 善后）。 */
export function refusalFeedback(code: string): { readonly title: string; readonly body: string; readonly registered: boolean } {
  const reading = readCommandRefusal(code)
  return Object.freeze({
    title: reading.title,
    body: `${reading.detail}${REFUSAL_ZERO_COST_NOTE}`,
    registered: reading.registered,
  })
}

/** 供契约穷举：已登记的拒绝码清单。 */
export function registeredCommandRefusals(): readonly string[] {
  return Object.freeze(Object.keys(REFUSALS))
}
