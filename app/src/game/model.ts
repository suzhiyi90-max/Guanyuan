import type { TaskOutcome } from './schedule'
import type { Clue, Comparison, GameLog, OfficialActionId, RiverPlan, TaskStage, ToastMessage } from '../types'

export type LedgerReportChoice = 'book' | 'actual'
export const AFTERMATH_CLOSED_EVENT = 'aftermath-closed'

export function aftermathClosedOf(state: GameState): boolean {
  return state.handledEvents.includes(AFTERMATH_CLOSED_EVENT)
}

/** 只有签押文书明确带县丞会勘，才能投影会勘在场、履历与责任。 */
export function planHasSurvey(plan: Pick<RiverPlan, 'supervisor'> | null | undefined): boolean {
  return Boolean(plan?.supervisor.includes('县丞会勘'))
}

export interface GameState {
  goalId: string | null
  day: number
  periodIndex: number
  clues: Clue[]
  comparisons: Comparison[]
  unlocked: string[]
  asked: string[]
  completedActions: string[]
  plan: RiverPlan | null
  officialActions: OfficialActionId[]
  officialRead: boolean
  material: { arrived: number; transit: number; unsent: number }
  outcome: TaskOutcome | null
  ledgerReport: LedgerReportChoice | null
  handledEvents: string[]
  pendingEvent: string | null
  probeKnown: boolean
  privateFunds: number
  giftEntries: string[]
  log: GameLog
}

export type { TaskStage, ToastMessage }
