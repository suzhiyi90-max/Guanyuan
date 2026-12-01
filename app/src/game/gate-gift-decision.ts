import type { EventLedger, LedgerEvent } from '../domain/event-ledger'
import type { WorldTime } from '../domain/shared/world-time'

/** C-GATE：门包决策的只读事实投影，不是状态，也不写回事件或快照。 */
export interface GateGiftDecision {
  readonly decisionEventId: LedgerEvent['id']
  readonly seq: number
  readonly occurredAt: WorldTime
  readonly actor: string
  readonly choice: 'allow' | 'forbid'
  readonly clientRequestId: string
}

/**
 * 唯一来源是已入卷的 world.event.resolved(gate-gift)。按账本顺序取最后一条，
 * 同 clientRequestId 重试不会重复入卷；不从 log.rumor 反推未记录的决策。
 */
export function deriveGateGiftDecisions(ledger: EventLedger): readonly GateGiftDecision[] {
  const decisions: GateGiftDecision[] = []
  for (const event of ledger.events) {
    if (event.kind !== 'world.event.resolved') continue
    const payload = event.payload as Record<string, unknown>
    if (payload?.eventId !== 'gate-gift') continue
    const choice = payload.optionId
    if (choice !== 'allow' && choice !== 'forbid') continue
    decisions.push(Object.freeze({
      decisionEventId: event.id,
      seq: event.seq,
      occurredAt: Object.freeze({ ...event.requestWorldTime }),
      actor: event.actor,
      choice,
      clientRequestId: event.clientRequestId,
    }))
  }
  return Object.freeze(decisions)
}

export function deriveGateGiftDecision(ledger: EventLedger): GateGiftDecision | null {
  return deriveGateGiftDecisions(ledger).at(-1) ?? null
}
