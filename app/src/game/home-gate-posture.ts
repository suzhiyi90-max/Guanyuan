import type { Period } from '../types'
import type { GateGiftDecision } from './gate-gift-decision'

/**
 * P9 世俗层 · 内宅门簿「门房」行的只读姿态（provisional 预览口径）。
 *
 * 唯一来源是已入卷的 `world.event.resolved(gate-gift)`（C-GATE 同源派生）。
 * 第 6 日的门包题一旦落卷，门房就不再是「未接触」——否则界面变成第二权威：
 * 账本说已放任/已禁绝，门簿却说没人来过。
 *
 * 纪律：
 * - 不据 `log.rumor` 反推决策，也不把风评标签当记录；
 * - 不显示门包数额、不补写仆役秘密、不给善恶分数（三层信息隔离）；
 * - 零写入：不改 GameState、不新增 kind / 存档字段 / 事件。
 */

export type HomeGatePostureKind = 'unrecorded' | 'gift-accepted' | 'gift-refused'

export interface HomeGatePosture {
  readonly kind: HomeGatePostureKind
  /** 门房行右端状态（原文案为「未接触」） */
  readonly status: string
  /** 门房查验标题 */
  readonly title: string
  /** 门房查验正文：只说已入卷的那一件事与设计给定的代价 */
  readonly text: string
  /** 门包记录来源行：无记录时也说清楚「尚无」，不伪装成未发生 */
  readonly record: string
  /** 关联网账口径与门簿其余两行并列，不随决策改动 */
  readonly accounts: string
  readonly decidedAt: { readonly day: number; readonly period: Period } | null
  readonly decisionSeq: number | null
}

const accounts = '私囊 · 人情 · 风评'

const unrecorded: HomeGatePosture = Object.freeze({
  kind: 'unrecorded',
  status: '未接触',
  title: '门外发生的事也会回到案头',
  text: '来客 门包与泄密只记录有来源的说法 未接触时不显示仆役秘密 不生成未发生的收支',
  record: '门包 · 尚无入卷记录',
  accounts,
  decidedAt: null,
  decisionSeq: null,
})

/**
 * 门包已在卷：只复述「放任 / 禁绝」这一件事与它自带的代价。
 * 金额不写（门包归门房私账，账本没记数额），仆役私事不写（未接触即不显示）。
 */
const accepted: Omit<HomeGatePosture, 'decidedAt' | 'decisionSeq'> = Object.freeze({
  kind: 'gift-accepted',
  status: '门包已收',
  title: '收了门包，门就难守',
  text: '门包不入公账、不耗时段；账本只记「放任」这一件事。门房替你留门，也替外人留了话头——门第自此难进。',
  record: '',
  accounts,
})

const refused: Omit<HomeGatePosture, 'decidedAt' | 'decisionSeq'> = Object.freeze({
  kind: 'gift-refused',
  status: '已却门',
  title: '门禁住了，耳目也少了',
  text: '禁绝门包的代价记在门上：门房怨望，门下少了耳目；门第因此清静。此处不补写仆役秘密，也不折算分数。',
  record: '',
  accounts,
})

/** 决策按账本顺序传入时取最后一条；非法/空输入一律回落「未接触」，不臆造记录。 */
export function deriveHomeGatePosture(decisions: readonly GateGiftDecision[] = []): HomeGatePosture {
  const decision = decisions.at(-1)
  if (!decision || (decision.choice !== 'allow' && decision.choice !== 'forbid')) return unrecorded
  const day = decision.occurredAt?.day
  const period = decision.occurredAt?.period
  if (!Number.isSafeInteger(day) || typeof period !== 'string') return unrecorded
  const posture = decision.choice === 'allow' ? accepted : refused
  return Object.freeze({
    ...posture,
    record: `门包 · 第 ${day} 日 · ${period} · 已入卷 seq ${decision.seq}`,
    decidedAt: Object.freeze({ day, period }),
    decisionSeq: decision.seq,
  })
}
