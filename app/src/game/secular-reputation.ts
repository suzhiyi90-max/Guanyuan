import { ledgerThree } from '../data'
import type { GameState } from './model'
import type { GateGiftDecision } from './gate-gift-decision'

/**
 * P9 世俗风评同源链（provisional 预览口径）。
 *
 * 风评是标签组合，不是善恶数值：同一人的清与刻可以同时存在。
 * 只从已稳定持久化的 GameState 字段派生，零写入 —— 不新增事件 kind、
 * 不改 registry / 信封 / WorldTime / 历法 / genesis / 存档结构。
 *
 * 来源纪律（与提案 §3 / §6.5 / §7.1 对齐）：
 * - 礼簿三择（giftEntries）：亲赴 / 代往 / 闭门查旧册；
 * - 官方动作（officialActions）：覆勘 / 揭参 / 压文；
 * - 验收实迹（outcome）：河工结果只入风评，不改世俗账。
 * - 门包决策按 C-GATE 从 world.event.resolved(gate-gift) 事件流只读派生，
 *   不从 log.rumor 反推，也不因后续日程覆盖而丢失。
 */
export const provisionalSecularReputationConfig = {
  notice: '风评是标签，不是数值：同一人的清与刻可以同时存在。',
  empty: '到任日浅 风评未立',
  basis: '据礼簿往来、官方动作与验收实迹派生，不生成分值',
  banquetSpendThreshold: 40,
  privateFundsNotice: 'provisional 预览：私囊余数只读原状态，支出只按礼簿原文复述，不据余数倒推未记录的开销。',
} as const

export interface SecularReputationView {
  /** 风评标签（最多 5 条，空则「到任日浅 风评未立」） */
  readonly tags: readonly string[]
  /** 仅世俗标签（不含河工结果），供生活页五本账投影 */
  readonly secularTags: readonly string[]
  /** 生活页一句话摘要 */
  readonly summary: string
  /** 守项考语，与风评标签同源 */
  readonly integrity: { readonly text: string; readonly note: string }
  /** 依据来源 */
  readonly basis: string
}

/** 接风宴三择的既有事实投影（唯一判定处，供风评与身体账共用，避免两处内联分叉漂移）。 */
function readBanquetChoice(state: GameState): { attended: boolean; delegated: boolean; audited: boolean } {
  return {
    attended: state.giftEntries.some(item => item.includes('亲赴')),
    delegated: state.giftEntries.some(item => item.includes('代往')),
    audited: state.giftEntries.some(item => item.includes('闭门查旧册')),
  }
}

/** 从稳定事实派生世俗风评。纯函数：不修改 state，不读不写存档。 */
export function deriveSecularReputation(state: GameState, gateDecisions: readonly GateGiftDecision[] = []): SecularReputationView {
  const { attended, delegated, audited } = readBanquetChoice(state)
  const commissioner = state.officialActions.includes('commissioner')
  const impeached = state.officialActions.includes('impeach')
  const suppressed = state.officialActions.includes('suppress')
  const outcome = state.outcome
  const spentOnBanquet = state.privateFunds <= provisionalSecularReputationConfig.banquetSpendThreshold

  const secular: string[] = []
  if (attended) secular.push('通达人情')
  if (delegated) secular.push('礼数未失')
  if (audited) secular.push('不事酬酢')
  if (spentOnBanquet) secular.push('席面留痕')
  if (suppressed) secular.push('来文受压')
  if (impeached) secular.push('清刻并议')
  if (commissioner) secular.push('肯经覆勘')
  const gateDecision = gateDecisions.at(-1)
  if (gateDecision?.choice === 'allow') secular.push('门第难进')
  if (gateDecision?.choice === 'forbid') secular.push('门第清静')

  const river: string[] = []
  if (outcome && (outcome.grade === '合龙' || outcome.grade === '合式')) river.push('河工可靠')
  if (outcome?.grade === '苟延') river.push('须再巡守')
  if (outcome && (outcome.grade === '失事' || outcome.grade === '溃口')) river.push('抢险失宜')

  const tags = Array.from(new Set([...river, ...secular])).slice(0, 5)
  const safeTags = tags.length > 0 ? tags : [provisionalSecularReputationConfig.empty]

  const integrity = suppressed
    ? { text: '压文留隙 守字难称', note: '来文被压 把柄已留' }
    : attended
      ? { text: '勤勉于公 酬酢未检', note: '接风宴亲赴二十两' }
      : impeached
        ? { text: '持守过峻 清刻并见', note: '揭参已发 风评两端' }
        : { text: '簿册自警 未敢遽断', note: '只据已见账目措辞' }

  return {
    tags: safeTags,
    secularTags: secular,
    summary: secular.length > 0 ? secular.slice(0, 2).join(' · ') : '新到任',
    integrity,
    basis: provisionalSecularReputationConfig.basis,
  }
}

export interface PublicFundsAccountView {
  readonly value: string
  readonly note: string
  readonly detail: string
  readonly source: string
}

/**
 * 五本账「公帑」同源派生（provisional 预览口径）。
 * 只读 E-001 三数与已入卷的报部事实 state.ledgerReport：
 * - 未报：「实收」是一个数，差额三百尚未定性；
 * - 已报账面／实收：报部只记所选的那一个数，账页明说"报部不改证据真相"，
 *   不把差额写成贪墨，也不替证据定性。与账房 chip、三向对读共用同一权威事实。
 * 零写入：不改 GameState、不生成新事实、不新增事件 kind 或存档字段。
 */
export function derivePublicFundsAccount(state: GameState): PublicFundsAccountView {
  const format = (value: number) => value.toLocaleString('zh-CN')
  const report = state.ledgerReport
  const boundary = `账面 ${format(ledgerThree.book)} 实收 ${format(ledgerThree.actual)} 差额 ${format(ledgerThree.gap)}只记作差额 报部不改证据真相 不用生活账替证据定性`
  if (report === 'book') {
    return {
      value: `${format(ledgerThree.book)} 已报账面`,
      note: '已报账面 · 差额三百仍待定性',
      detail: `报部已记账面领出 ${format(ledgerThree.book)} 两；${boundary}`,
      source: 'E-001 / 账房三数 / 报部回执',
    }
  }
  if (report === 'actual') {
    return {
      value: `${format(ledgerThree.actual)} 已报实收`,
      note: '已报实收 · 差额三百仍待定性',
      detail: `报部已记河工实收 ${format(ledgerThree.actual)} 两；${boundary}`,
      source: 'E-001 / 账房三数 / 报部回执',
    }
  }
  return {
    value: `${format(ledgerThree.actual)} 实收`,
    note: '差额三百尚未定性',
    detail: boundary,
    source: 'E-001 / 账房三数',
  }
}

export interface PhysicalConditionView {
  readonly value: string
  readonly note: string
  readonly detail: string
  readonly source: string
}

/**
 * 五本账「身体」同源派生（provisional 预览口径）。
 * 只读既有礼簿三择事实：赴宴与闭门查旧册各耗一夜（疲劳+1），县丞代往不额外耗神。
 * 疲劳只影响信息质量、不扣行动点；不预写疾病或数值，不生成新事实。
 * 与风评共用 readBanquetChoice，避免"身体"与"风评"对同一夜事件各写一套口径。
 * 零写入：不改 GameState、不新增事件 kind、不改 registry / 信封 / WorldTime / 历法 / genesis / 存档结构。
 */
export function derivePhysicalCondition(state: GameState): PhysicalConditionView {
  const { attended, delegated, audited } = readBanquetChoice(state)
  if (attended) {
    return {
      value: '席后略显困倦',
      note: '疲劳影响信息质量，不扣行动点',
      detail: '接风宴亲赴一夜，席间言语与酒都费了神；疲劳只影响信息质量，不扣行动点，也不预写疾病或早衰。',
      source: '礼簿三择 / 亲赴 · 夜事件身体边界',
    }
  }
  if (audited) {
    return {
      value: '夜查旧册后困倦',
      note: '疲劳影响信息质量，不扣行动点',
      detail: '闭门查旧册熬了一夜，借领状虽见，精神已损；疲劳只影响信息质量，不扣行动点，也不预写疾病或早衰。',
      source: '礼簿三择 / 闭门查旧册 · 夜事件身体边界',
    }
  }
  if (delegated) {
    return {
      value: '尚可',
      note: '代往不额外耗神，疲劳只影响信息质量',
      detail: '请县丞代赴，你未赴席，故无席间劳顿；信息是二手的，但身体未因此受损。不预写"困倦"这种未发生的身体变化。',
      source: '礼簿三择 / 县丞代往 · 夜事件身体边界',
    }
  }
  return {
    value: '尚可',
    note: '疲劳影响信息质量，不扣行动点',
    detail: '尚无夜事件疲劳记录，不预写身体变化；疲劳只影响信息质量，不扣行动点。',
    source: '夜事件 / 身体账边界',
  }
}

export interface PrivateFundsAccountView {
  readonly value: string
  readonly note: string
  readonly detail: string
  readonly source: string
}

export interface HumanRelationAccountView {
  readonly value: string
  readonly note: string
  readonly detail: string
  readonly source: string
}

/**
 * 五本账「人情」同源派生（provisional 预览口径）。
 * 只复述礼簿原文与三择判定，不生成好感值、不预写承诺或旧欠；与风评/身体/私囊共用 readBanquetChoice，
 * 保证同一夜事件在五本账之间只有一套口径。零写入：不改 GameState、不新增 kind、不动存档结构。
 */
export function deriveHumanRelationAccount(state: GameState, activeIndex?: number): HumanRelationAccountView {
  const { attended, delegated, audited } = readBanquetChoice(state)
  const entries = state.giftEntries
  if (entries.length === 0) {
    return {
      value: '0 笔新账',
      note: '接风帖仍在案角，不补写往来',
      detail: '尚无夜事件人情新账；未发生的馈赠与应酬一律不预写，也不生成好感或承诺。',
      source: 'S-07 礼簿空态',
    }
  }
  const index = typeof activeIndex === 'number' && Number.isInteger(activeIndex) && activeIndex >= 0 && activeIndex < entries.length
    ? activeIndex
    : entries.length - 1
  const entry = entries[index]
  const note = attended
    ? '亲到一席 · 承诺仍只在礼簿'
    : delegated
      ? '县丞代往 · 人情记在代往一笔'
      : audited
        ? '未赴席 · 旧册在手，人情未兑'
        : '只复述礼簿原文，不折算好感'
  return {
    value: `${entries.length} 笔新账`,
    note,
    detail: `礼簿原文：${entry}。只记已发生的往来，不折算好感、不预写承诺或旧欠。`,
    source: `礼簿原文 / 五本账 · 人情 · 第 ${index + 1} 笔`,
  }
}

/**
 * 五本账「私囊」同源派生（provisional 预览口径）。
 * 余数只读 state.privateFunds；支出只复述礼簿三择的原文，不从余数倒推未发生的开销。
 * 与风评、身体账共用 readBanquetChoice，避免"私囊 / 身体 / 风评"对同一夜事件各写一套口径。
 * 零写入：不改 GameState、不新增事件 kind、不改 registry / 信封 / WorldTime / 历法 / genesis / 存档结构。
 */
export function derivePrivateFundsAccount(state: GameState): PrivateFundsAccountView {
  const { attended, delegated, audited } = readBanquetChoice(state)
  const banquetEntry = [...state.giftEntries].reverse().find(entry => entry.includes('接风宴')) ?? null
  const notice = provisionalSecularReputationConfig.privateFundsNotice
  const value = `${state.privateFunds} 两`
  if (attended) {
    return {
      value,
      note: '亲赴 · 支出已记礼簿',
      detail: `礼簿原文：${banquetEntry ?? '亲赴接风宴'}。${notice}`,
      source: '私囊原状态 / 礼簿三择 · 亲赴',
    }
  }
  if (delegated) {
    return {
      value,
      note: '县丞代往 · 备礼已记礼簿',
      detail: `礼簿原文：${banquetEntry ?? '县丞代往'}。${notice}`,
      source: '私囊原状态 / 礼簿三择 · 代往',
    }
  }
  if (audited) {
    return {
      value,
      note: '闭门查旧册 · 未赴宴不预写支出',
      detail: `礼簿原文：${banquetEntry ?? '未赴，闭门查旧册'}。${notice}`,
      source: '私囊原状态 / 礼簿三择 · 查账',
    }
  }
  return {
    value,
    note: '尚无夜宴取舍，不预写支出',
    detail: `接风帖仍在案，礼簿未记一笔。${notice}`,
    source: '私囊原状态 / 礼簿空态',
  }
}
