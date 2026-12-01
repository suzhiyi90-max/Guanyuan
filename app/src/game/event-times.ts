/**
 * R6 / C-R6 时间戳六义的只读投影。
 *
 * 权威边界：
 * - 只读换算，不写事件、不写 GameState、不改 WorldTime 类型、不新增信封字段。
 * - `recordedAt` 定义为 `committedAt` 的契约别名（同一引用），不落第二份物理字段，避免双写漂移。
 * - `occurredAt` 缺省读作 `requestWorldTime`（旧事件与即时事实同一口径）；迟报/补录由调用方显式传入，
 *   本模块只校验顺序，不替业务决定发生时间。
 * - `scheduledAt / dueAt` 是 Task/期限字段，不是 LedgerEvent 必填；当前未实现，显式返回 null。
 * - `seq` 只表示记录顺序：迟报的 `occurredAt` 允许早于此前写入事件，本模块不对 seq 与时间做交叉强制。
 * - 先后比较复用 `domain/shared/world-time` 的 `compareWorldTime`，不另立一套时辰序（红线 29 判定单源）。
 */
import { compareWorldTime, isValidWorldTime, type WorldTime } from '../domain/shared/world-time'

export type EventTimeIssue = 'occurred-after-request' | 'request-after-commit'

export interface EventTimeReading {
  readonly requestWorldTime: WorldTime
  /** 业务事实实际发生时间；缺省等于 requestWorldTime。 */
  readonly occurredAt: WorldTime
  /** 契约别名，恒等于 committedAt（同一引用），不是第二份事实。 */
  readonly recordedAt: WorldTime
  readonly committedAt: WorldTime
  readonly scheduledAt: null
  readonly dueAt: null
  /** 即时事实：发生与发起同刻。迟报为 false。 */
  readonly instant: boolean
  /** 顺序问题；有问题时也不改写任何时间，只报给调用方决定展示口径。 */
  readonly issues: readonly EventTimeIssue[]
}

interface EventTimeSource {
  readonly requestWorldTime: WorldTime
  readonly committedAt: WorldTime
}

function safeCompare(left: WorldTime, right: WorldTime): number {
  if (!isValidWorldTime(left) || !isValidWorldTime(right)) return 0
  return compareWorldTime(left, right)
}

/**
 * @param source 账本事件信封（必有 requestWorldTime 与 committedAt）
 * @param explicitOccurredAt 迟报/补录时由业务显式给出的发生时间；不传即视为即时事实
 */
export function readEventTimes(source: EventTimeSource, explicitOccurredAt?: WorldTime | null): EventTimeReading {
  const occurredAt = explicitOccurredAt ?? source.requestWorldTime
  const issues: EventTimeIssue[] = []
  if (safeCompare(occurredAt, source.requestWorldTime) > 0) issues.push('occurred-after-request')
  if (safeCompare(source.requestWorldTime, source.committedAt) > 0) issues.push('request-after-commit')
  return Object.freeze({
    requestWorldTime: Object.freeze({ ...source.requestWorldTime }),
    occurredAt: Object.freeze({ ...occurredAt }),
    recordedAt: source.committedAt,
    committedAt: source.committedAt,
    scheduledAt: null,
    dueAt: null,
    instant: occurredAt.day === source.requestWorldTime.day && occurredAt.period === source.requestWorldTime.period,
    issues: Object.freeze(issues),
  })
}

/** 只读展示：`世界第 3 日 · 晨`。时辰取值来自 WorldTime 自身，不补写、不翻译。 */
export function formatWorldMoment(time: WorldTime): string {
  return `世界第 ${time.day} 日 · ${String(time.period)}`
}
