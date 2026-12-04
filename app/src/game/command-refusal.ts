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
  'world-command-ledger-report-duplicate': { title: '已经报部', detail: '本卷已有报部记录，不能改口或重复报部。' },
  'p7b-ledger-already-reported': { title: '已经报部', detail: '本卷已在别处完成报部；这里只显示最新口径。' },
  'world-command-expected-head-conflict': { title: '本卷已有新进展', detail: '另一处可能刚写入事实；本次没有重复提交，请按最新账本核对。' },
  'world-command-idempotency-conflict': { title: '请求未受理', detail: '同一请求编号对应了另一份内容，未替你覆盖原事实。' },
  'world-command-player-goal-player-missing': { title: '尚无正式玩家', detail: '立志只属于本卷正式玩家；请先完成正式开局或恢复玩家身份。' },
  'world-command-player-goal-request-time-mismatch': { title: '立志时点不一致', detail: '志向只能记在本次请求的当前时点，不能倒填历史；请重新选择。' },
  'p7b-document-not-open': { title: '文书状态已变化', detail: '这份文书可能已在别处批过或流转，当前不再接受此动作。' },
  'p7b-document-unknown': { title: '未找到这份文书', detail: '请按最新账本重新选择，不凭空补写文书。' },
  'p7b-document-present-requires-issued': { title: '当前不能出示', detail: '只有已签发且尚未流转的文书可以出示。' },
  'p7b-document-seal-requires-endorsed': { title: '当前不能用印', detail: '只有已批准的文书可以用印。' },
  'p7b-document-file-requires-sealed': { title: '当前不能归档', detail: '只有已用印的文书可以归档。' },
  'p7b-document-note-too-long': { title: '批语未写入', detail: '批语超过 240 字，请删短后再提交。' },
  'world-command-document-issue-status-requires-issued': { title: '文书未签发', detail: '首次入卷只能建立已签发状态；批准、驳回、用印与归档须沿后续流转写入。' },
  'world-command-document-transition-time-after-request': { title: '流转时点不一致', detail: '文书流转的发生时间晚于本次请求，不能提前写入尚未发生的进展；请按当前时点重新提交。' },
  'world-command-document-transition-unknown': { title: '文书状态已变化', detail: '命令层未找到可承接此次流转的文书版本，请重新检阅。' },
  'world-command-document-present-requires-issued': { title: '当前不能出示', detail: '只有仍在签发流转中的文书可以出示；已批、已驳或已收口的文书按账本回放。' },
  'world-command-document-decision-requires-issued': { title: '当前不能批答', detail: '只有已签发且尚未批结的文书可以批准或驳回。' },
  'world-command-document-seal-requires-endorsed': { title: '当前不能用印', detail: '只有已批准的文书可以用印；驳回、未批或已归档的文书不能跳步。' },
  'world-command-document-file-requires-sealed': { title: '当前不能归档', detail: '只有已用印的文书可以归档；归档后不再重复流转。' },
  'p7b-player-goal-option-unknown': { title: '志向未写入', detail: '所选志向不在当前配置内，请重新选择。' },
  'p7b-exam-registration-out-of-order': { title: '当前不能报名', detail: '本卷已有科举进度，不能重复或越序报名。' },
  'p7b-exam-sitting-out-of-order': { title: '当前不能应考', detail: '应考只接在有效报名之后，且不能重复赴考。' },
  'p7b-exam-sitting-deadline-passed': { title: '应考已截止', detail: '已过本链应考时点，不再写入赴考事实。' },
  'p7b-exam-result-out-of-order': { title: '结果尚未到可发布状态', detail: '放榜必须接在应考与候榜之后，不能跳步。' },
  'p7b-exam-result-not-yet-available': { title: '尚未到放榜时点', detail: '请沿用既有走时，到达结果可查时点后再查阅。' },
  'world-command-exam-sitting-deadline-passed': { title: '应考已截止', detail: '已过本链应考时点，不再写入赴考事实。' },
  'world-command-exam-registration-out-of-order': { title: '当前不能报名', detail: '本卷已有科举进度，不能重复或越序报名。' },
  'world-command-exam-sitting-out-of-order': { title: '当前不能应考', detail: '应考只接在有效报名之后，且不能重复赴考。' },
  'world-command-exam-result-out-of-order': { title: '结果尚未到可发布状态', detail: '放榜必须接在应考与候榜之后，不能跳步。' },
  'world-command-exam-result-not-yet-available': { title: '尚未到放榜时点', detail: '请沿用既有走时，到达结果可查时点后再查阅。' },
  'p7b-advance-beyond-coordinate': { title: '已到历史坐标边缘', detail: '本版不自动进入嘉靖三年，也不继续推演未裁历法。' },
  'p7b-advance-stale-config': { title: '旧参数卷只读', detail: '当前参数绑定已变化，本卷继续回放，但不按新配置写入。' },
  'p7b-document-stale-config': { title: '旧参数卷只读', detail: '当前参数绑定已变化，本卷继续回放，但不按新配置写入。' },
  'p7b-document-id-collision': { title: '文书编号未受理', detail: '账本已有同编号文书，请重新检阅后再签发。' },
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
