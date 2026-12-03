import type { ExamOutcome } from '../../domain/world/exam'
import type { WorldTime } from '../../domain/shared/world-time'

/** 正式最小链唯一的 provisional 科举规则；不是科次、考期或结果的史实断言。 */
export const formalExamPolicy = Object.freeze({
  examCode: 'p7b-jiajing-2-peixian-provisional-1',
  sittingDeadline: Object.freeze({ day: 1, period: '夜' as const }),
  /** 候榜一日只决定可查结果的时点，不是放榜事实已发生。 */
  resultDelayDays: 1,
  outcome: 'passed' as ExamOutcome,
})

export function examResultAvailableAt(satAt: WorldTime): WorldTime {
  return Object.freeze({ day: satAt.day + formalExamPolicy.resultDelayDays, period: satAt.period })
}
