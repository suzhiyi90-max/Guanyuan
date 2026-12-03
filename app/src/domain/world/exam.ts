import type { LedgerEvent } from '../event-ledger'
import type { PersonId } from '../shared/ids'
import { compareWorldTime, isValidWorldTime, type WorldTime } from '../shared/world-time'

export type ExamOutcome = 'passed' | 'not-listed'
export type ExamStage = 'idle' | 'registered' | 'awaiting-result' | 'candidate' | 'not-listed'

export interface ExamFact {
  readonly seq: number
  readonly at: WorldTime
}

export interface ExamSittingFact extends ExamFact {
  readonly resultAvailableAt: WorldTime
}

export interface ExamResultFact extends ExamFact {
  readonly publishedAt: WorldTime
}

export interface ExamBoard {
  readonly examCode: string | null
  readonly candidate: PersonId | null
  readonly stage: ExamStage
  readonly outcome: ExamOutcome | null
  readonly registration: ExamFact | null
  readonly sitting: ExamSittingFact | null
  readonly result: ExamResultFact | null
  readonly issues: readonly { readonly code: string; readonly seq: number }[]
}

type ProjectionEvent = Pick<LedgerEvent, 'kind' | 'payload' | 'seq' | 'requestWorldTime'>

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function nonEmpty(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Object.keys(value)
  return actual.length === keys.length && keys.every(key => Object.hasOwn(value, key))
}

function readTime(value: unknown): WorldTime | null {
  if (!isRecord(value) || !isValidWorldTime(value as unknown as WorldTime)) return null
  return Object.freeze({ day: value.day, period: value.period } as WorldTime)
}

function readRegistration(payload: unknown): { examCode: string; candidate: PersonId; registeredAt: WorldTime } | null {
  if (!isRecord(payload) || !hasExactKeys(payload, ['examCode', 'candidate', 'registeredAt'])
    || !nonEmpty(payload.examCode) || !nonEmpty(payload.candidate)) return null
  const registeredAt = readTime(payload.registeredAt)
  return registeredAt
    ? { examCode: payload.examCode.trim(), candidate: payload.candidate as PersonId, registeredAt }
    : null
}

function readSitting(payload: unknown): {
  examCode: string; candidate: PersonId; satAt: WorldTime; resultAvailableAt: WorldTime
} | null {
  if (!isRecord(payload) || !hasExactKeys(payload, ['examCode', 'candidate', 'satAt', 'resultAvailableAt'])
    || !nonEmpty(payload.examCode) || !nonEmpty(payload.candidate)) return null
  const satAt = readTime(payload.satAt)
  const resultAvailableAt = readTime(payload.resultAvailableAt)
  if (!satAt || !resultAvailableAt || compareWorldTime(resultAvailableAt, satAt) <= 0) return null
  return {
    examCode: payload.examCode.trim(),
    candidate: payload.candidate as PersonId,
    satAt,
    resultAvailableAt,
  }
}

function readResult(payload: unknown): {
  examCode: string; candidate: PersonId; outcome: ExamOutcome; publishedAt: WorldTime
} | null {
  if (!isRecord(payload) || !hasExactKeys(payload, ['examCode', 'candidate', 'outcome', 'publishedAt'])
    || !nonEmpty(payload.examCode) || !nonEmpty(payload.candidate)
    || (payload.outcome !== 'passed' && payload.outcome !== 'not-listed')) return null
  const publishedAt = readTime(payload.publishedAt)
  return publishedAt
    ? {
        examCode: payload.examCode.trim(),
        candidate: payload.candidate as PersonId,
        outcome: payload.outcome,
        publishedAt,
      }
    : null
}

function factAt(event: ProjectionEvent, at: WorldTime): ExamFact {
  return Object.freeze({ seq: event.seq, at: Object.freeze({ ...at }) })
}

/** 正式科举最小链只读回放；不新增聚合字段，也不修复、推断或回写账本。 */
export function rebuildExamBoard(events: readonly ProjectionEvent[]): ExamBoard {
  let examCode: string | null = null
  let candidate: PersonId | null = null
  let outcome: ExamOutcome | null = null
  let registration: ExamFact | null = null
  let sitting: ExamSittingFact | null = null
  let result: ExamResultFact | null = null
  const issues: { code: string; seq: number }[] = []

  for (const event of events) {
    if (event.kind === 'exam.registration.submitted') {
      const next = readRegistration(event.payload)
      if (!next) issues.push({ code: 'exam-registration-payload-invalid', seq: event.seq })
      else if (registration || sitting || result) issues.push({ code: 'exam-registration-out-of-order', seq: event.seq })
      else if (compareWorldTime(next.registeredAt, event.requestWorldTime) !== 0) {
        issues.push({ code: 'exam-registration-time-mismatch', seq: event.seq })
      } else {
        examCode = next.examCode
        candidate = next.candidate
        registration = factAt(event, next.registeredAt)
      }
    } else if (event.kind === 'exam.sat') {
      const next = readSitting(event.payload)
      if (!next) issues.push({ code: 'exam-sitting-payload-invalid', seq: event.seq })
      else if (!registration || sitting || result) issues.push({ code: 'exam-sitting-out-of-order', seq: event.seq })
      else if (next.candidate !== candidate || next.examCode !== examCode) {
        issues.push({ code: 'exam-sitting-identity-mismatch', seq: event.seq })
      } else if (compareWorldTime(next.satAt, event.requestWorldTime) !== 0) {
        issues.push({ code: 'exam-sitting-time-mismatch', seq: event.seq })
      } else {
        sitting = Object.freeze({
          ...factAt(event, next.satAt),
          resultAvailableAt: next.resultAvailableAt,
        })
      }
    } else if (event.kind === 'exam.result.published') {
      const next = readResult(event.payload)
      if (!next) issues.push({ code: 'exam-result-payload-invalid', seq: event.seq })
      else if (!registration || !sitting || result) issues.push({ code: 'exam-result-out-of-order', seq: event.seq })
      else if (next.candidate !== candidate || next.examCode !== examCode) {
        issues.push({ code: 'exam-result-identity-mismatch', seq: event.seq })
      } else if (compareWorldTime(next.publishedAt, sitting.resultAvailableAt) !== 0
        || compareWorldTime(event.requestWorldTime, next.publishedAt) < 0) {
        issues.push({ code: 'exam-result-time-mismatch', seq: event.seq })
      } else {
        outcome = next.outcome
        result = Object.freeze({ ...factAt(event, next.publishedAt), publishedAt: next.publishedAt })
      }
    }
  }

  const stage: ExamStage = result
    ? outcome === 'passed' ? 'candidate' : 'not-listed'
    : sitting ? 'awaiting-result' : registration ? 'registered' : 'idle'
  return Object.freeze({
    examCode,
    candidate,
    stage,
    outcome,
    registration,
    sitting,
    result,
    issues: Object.freeze(issues.map(issue => Object.freeze(issue))),
  })
}
