import type { GameState } from './model'

/**
 * 一句考语的唯一派生来源（C-考语同源）。
 *
 * 官评纸入卷行与章末纸收卷行共用本函数，同一 GameState 只读出同一句考语，
 * 消除两处各自内联 citationOf 导致的「同一局两处不同考语」第二权威。
 *
 * 口径与 S-10 考语一致：验收已下时以结果为先；未下时看签押与委员覆勘；
 * 无实迹时统一回落为「到任伊始 河工未固」（原官评纸口径，章末纸旧回落
 * 「河工未举 考语无实迹可附」就此收敛）。不预写卓异、不显示权重、不把
 * 一句考语当分数。纯函数：不改 state、不读写存档、不产生事件。
 */
export function deriveOfficialCitation(state: GameState): string {
  if (state.outcome) {
    if (state.outcome.grade === '合龙') return '才具开展 河工尚能集事'
    if (state.outcome.grade === '合式') return '办事勤勉 调度未纯'
    return '抢护未固 担当与工法俱须再议'
  }
  if (state.plan && state.officialActions.includes('commissioner')) return '才具开展 河工尚能集事'
  if (state.plan) return '办事勤勉 调度未纯'
  return '到任伊始 河工未固'
}
