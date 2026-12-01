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
