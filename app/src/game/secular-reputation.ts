import { ledgerThree } from '../data'
import type { GameState } from './model'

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
 * - 门包决策只写 log.rumor，会被后续日程覆盖，无稳定结构化字段，
 *   故不纳入本链，避免标签跨日漂移；此项登记待裁（P9 家人事件结构化来源）。
 */
export const provisionalSecularReputationConfig = {
  notice: '风评是标签，不是数值：同一人的清与刻可以同时存在。',
  empty: '到任日浅 风评未立',
  basis: '据礼簿往来、官方动作与验收实迹派生，不生成分值',
  banquetSpendThreshold: 40,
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

/** 从稳定事实派生世俗风评。纯函数：不修改 state，不读不写存档。 */
export function deriveSecularReputation(state: GameState): SecularReputationView {
  const attended = state.giftEntries.some(item => item.includes('亲赴'))
  const delegated = state.giftEntries.some(item => item.includes('代往'))
  const audited = state.giftEntries.some(item => item.includes('闭门查旧册'))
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
