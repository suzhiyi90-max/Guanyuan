import { isValidWorldTime, type WorldTime } from '../domain/shared/world-time'

/** C-R1: worldDay remains the only time fact. This config is display-only. */
export const p7bCalendarConfig = Object.freeze({
  epochWorldDay: 1,
  epochLabel: '嘉靖二年正月初一',
  historicalCoordinate: Object.freeze({
    display: '明嘉靖二年（1523）',
    dynasty: '明',
    reignTitle: '嘉靖',
    reignYear: 2,
    ceYear: 1523,
    authority: 'owner-approved-2026-11-30',
  }),
  // Display guard only: never a lunar-month conversion or a claimed year length.
  maxDisplayWorldDay: 366,
})

export interface P7bCalendarProjection {
  readonly label: string
  readonly worldDay: number
  readonly epochLabel: string
  readonly withinApprovedCoordinate: boolean
  readonly source: 'worldDay-readonly-projection'
}

/**
 * C-R1 readonly projection. No lunar month/day is invented without a verified
 * Ming intercalation table; invalid or out-of-coordinate times are not rendered
 * as a new reign year. This function never writes WorldTime or ledger state.
 */
export function projectP7bCalendar(worldTime: WorldTime): P7bCalendarProjection | null {
  if (!isValidWorldTime(worldTime)
    || worldTime.day < p7bCalendarConfig.epochWorldDay
    || worldTime.day > p7bCalendarConfig.maxDisplayWorldDay) return null
  const label = worldTime.day === p7bCalendarConfig.epochWorldDay
    ? p7bCalendarConfig.epochLabel
    : `嘉靖二年 · 第 ${worldTime.day} 日`
  return Object.freeze({
    label,
    worldDay: worldTime.day,
    epochLabel: p7bCalendarConfig.epochLabel,
    withinApprovedCoordinate: true,
    source: 'worldDay-readonly-projection' as const,
  })
}
