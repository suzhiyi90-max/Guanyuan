import { people } from '../data'
import type { Period } from '../types'
import { formatSimLod, isM1SimLod, toSimLodAlias, type SimLodId } from './term-namespace'

/** 存储取值仍为历史别名 L0/L1（C-R9 回放：不改写历史事实，不动存档形状）；展示一律走 SIM-LOD 命名空间。 */
export type NpcAutonomyLod = 'L0' | 'L1'
/** 调用方既可写历史别名，也可写完整命名空间 SIM-LOD-0/1；写入前统一归一。 */
export type NpcAutonomyLodInput = NpcAutonomyLod | SimLodId
export type NpcAutonomyOutcome = 'accepted' | 'deferred' | 'refused' | 'quiet'

/** 只读展示名：`SIM-LOD-1 · 关系圈`。 */
export function npcAutonomyLodLabel(lod: NpcAutonomyLod): string {
  return formatSimLod(lod) ?? lod
}

/** 四种结果只用于只读投影；事务盘与世界纸共用同一份标签，避免语义分叉。 */
export const npcAutonomyOutcomeLabel: Record<NpcAutonomyOutcome, string> = {
  accepted: '已行动',
  deferred: '延迟',
  refused: '拒绝',
  quiet: '平静时段',
}

export interface NpcIntention {
  readonly id: string
  readonly actorId: string
  readonly actorName: string
  readonly actorRole: string
  readonly goal: string
  readonly motive: string
  readonly risk: string
}

export interface NpcSchedule {
  readonly day: number
  readonly period: Period
  readonly action: string
  readonly place: string
}

export interface NpcWorldTick {
  readonly id: string
  readonly day: number
  readonly period: Period
  readonly lod: NpcAutonomyLod
  readonly intention: NpcIntention | null
  readonly schedule: NpcSchedule | null
  readonly outcome: NpcAutonomyOutcome
  readonly reason: string | null
  readonly cost: { readonly actorPeriods: number; readonly playerPeriods: number }
  readonly result: string
}

export const provisionalNpcAutonomyConfig = {
  notice: 'P5a provisional：NPC 日程只验证“玩家不行动，世界也推进”，不是史实日程或正式制度。',
  cycle: [
    {
      actorId: 'zhubu',
      action: '重誊旧册',
      place: '县衙 · 库房',
      minimumLod: 'L0',
      outcome: 'accepted',
      result: '主簿重誊旧册，先把“运输损耗”的口径定下来；玩家时段未变。',
    },
    {
      actorId: 'xiancheng',
      action: '核对会勘签押',
      place: '县衙 · 签押房',
      minimumLod: 'L1',
      outcome: 'deferred',
      reason: '雨信未至，先等现场回报。',
      result: '县丞把会勘签押留到下一日；日程保留，今日没有新增公文。',
    },
    {
      actorId: null,
      action: null,
      place: null,
      minimumLod: 'L0',
      outcome: 'quiet',
      result: '世界推进一日，没有新的 NPC 行动；既有事实不丢失。',
    },
    {
      actorId: 'liangshang',
      action: '送料价清单',
      place: '街市 · 裕丰号',
      minimumLod: 'L0',
      outcome: 'refused',
      reason: '旧欠未清，不肯再留字据。',
      result: '阮裕丰把料价单收回：旧欠未清前不愿再留字据。没有新增证据、账目或承诺。',
    },
  ],
} as const

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function nonEmpty(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

export function isNpcWorldTick(value: unknown): value is NpcWorldTick {
  if (!isRecord(value) || value.id !== `npc-tick-${String(value.day)}`
    || !Number.isSafeInteger(value.day) || (value.day as number) < 2
    || !['晨', '午', '暮', '夜'].includes(String(value.period))
    || !['L0', 'L1'].includes(String(value.lod))
    // 旧卷/旧回放里 lod 是历史别名（C-R9：不自动改写历史事实），此处只认别名；
    // 完整命名空间只出现在展示与调用入参，不写入事件。
    || !['accepted', 'deferred', 'refused', 'quiet'].includes(String(value.outcome))
    || !nonEmpty(value.result) || (value.reason !== null && !nonEmpty(value.reason))) return false
  const cost = value.cost
  if (!isRecord(cost) || !Number.isSafeInteger(cost.actorPeriods) || !Number.isSafeInteger(cost.playerPeriods)
    || (cost.actorPeriods as number) < 0 || (cost.playerPeriods as number) < 0) return false
  // 只有实际 accepted 才记 NPC 1 时段；延迟、拒绝与平静均未行动，玩家始终为 0。
  const expectedActorPeriods = value.outcome === 'accepted' ? 1 : 0
  if (cost.actorPeriods !== expectedActorPeriods || cost.playerPeriods !== 0) return false
  if (value.outcome === 'quiet') return value.intention === null && value.schedule === null
  const intention = value.intention
  const schedule = value.schedule
  if (!isRecord(intention) || !nonEmpty(intention.id) || !nonEmpty(intention.actorId)
    || !nonEmpty(intention.actorName) || !nonEmpty(intention.actorRole)
    || !nonEmpty(intention.goal) || !nonEmpty(intention.motive) || !nonEmpty(intention.risk)) return false
  const actor = people.find(person => person.id === intention.actorId)
  if (!actor || actor.name !== intention.actorName || actor.role !== intention.actorRole) return false
  return isRecord(schedule) && schedule.day === value.day && schedule.period === value.period
    && nonEmpty(schedule.action) && nonEmpty(schedule.place)
}

/** 机器原因码只用于校验与回放；界面统一读这份解释，不改写已入卷原值。 */
export function npcAutonomyReasonLabel(reason: string): string {
  if (reason === 'lod-not-enabled') return '当前为近场粒度，关系圈日程保留，未补写未模拟时段'
  if (reason === 'world-event-pending') return '有未决世界事件，日程与风险保留，暂缓到事件办理之后'
  return reason
}

export function planNpcWorldTick(state: { readonly day: number; readonly pendingEvent: string | null }, targetDay: number, lodInput: NpcAutonomyLodInput): NpcWorldTick {
  if (!Number.isSafeInteger(targetDay) || targetDay !== state.day + 1 || targetDay < 2 || targetDay > 11) {
    throw new Error('npc-autonomy-target-day-invalid')
  }
  // C-R9/C-Q4：SIM-LOD-2/3 在 M1 只有拒绝入口，不生成远端事实。
  if (!isM1SimLod(lodInput)) throw new Error('npc-autonomy-lod-not-in-m1')
  const lod = toSimLodAlias(lodInput)
  if (lod !== 'L0' && lod !== 'L1') throw new Error('npc-autonomy-lod-invalid')
  const entry = provisionalNpcAutonomyConfig.cycle[(targetDay - 2) % provisionalNpcAutonomyConfig.cycle.length]
  const period: Period = '晨'
  if (entry.outcome === 'quiet' || !entry.actorId) {
    return Object.freeze({
      id: `npc-tick-${targetDay}`,
      day: targetDay,
      period,
      lod,
      intention: null,
      schedule: null,
      outcome: 'quiet',
      reason: null,
      cost: Object.freeze({ actorPeriods: 0, playerPeriods: 0 }),
      result: entry.result,
    })
  }
  const actor = people.find(person => person.id === entry.actorId)
  if (!actor) throw new Error('npc-autonomy-actor-missing')
  const intention: NpcIntention = Object.freeze({
    id: `npc-intention-${actor.id}-${targetDay}`,
    actorId: actor.id,
    actorName: actor.name,
    actorRole: actor.role,
    goal: actor.desire,
    motive: actor.desire,
    risk: actor.fear,
  })
  const schedule: NpcSchedule = Object.freeze({ day: targetDay, period, action: entry.action, place: entry.place })
  const deferredByLod = entry.minimumLod === 'L1' && lod === 'L0'
  const deferredByEvent = state.pendingEvent !== null
  const outcome: NpcAutonomyOutcome = deferredByLod || deferredByEvent ? 'deferred' : entry.outcome
  const reason = deferredByLod ? 'lod-not-enabled' : deferredByEvent ? 'world-event-pending' : ('reason' in entry ? entry.reason : null)
  const result = deferredByLod
    ? '当前 SIM-LOD-0（近场）只处理近场人物；这条 SIM-LOD-1（关系圈）日程仍保留，未丢失意图与风险。'
    : deferredByEvent
      ? '世界有未决事件，NPC 今日暂缓行动；日程与后果保留在事件中。'
      : entry.result
  return Object.freeze({
    id: `npc-tick-${targetDay}`,
    day: targetDay,
    period,
    lod,
    intention,
    schedule,
    outcome,
    reason,
    cost: Object.freeze({ actorPeriods: outcome === 'accepted' ? 1 : 0, playerPeriods: 0 }),
    result,
  })
}
