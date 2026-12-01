/**
 * R9 / C-R9 术语命名空间（DEC-P1-06）：SIM-LOD 与 AI-COST 分名。
 *
 * 权威边界：
 * - 本文件是术语命名空间在代码侧的唯一映射；文档侧见 `17-前端架构.md` 附节 C-R9。
 * - 只做「名称 ↔ 取值」的只读换算与展示，不判定、不写 GameState、不进存档、不改 registry 版本。
 * - 旧的裸 `L0/L1` 只是历史别名，按 C-R9 回放条款一律解释为 SIM-LOD；不做字符串盲替换，
 *   也不把场景人物分类（populationTier / roleSlots.tier）混入 LOD。
 */

export const SIM_LOD_LEVELS = [0, 1, 2, 3] as const
export type SimLodLevel = (typeof SIM_LOD_LEVELS)[number]
export type SimLodId = `SIM-LOD-${SimLodLevel}`
/** 历史别名：仅用于读取旧卷/旧测试，不用于新代码书写。 */
export type SimLodAlias = `L${SimLodLevel}`
/** 与 `app/src/application/world/ports.ts` 的 `SimulationLod` 取值一一对应（人工核对，非运行时推断）。 */
export type SimLodDomainValue = 'near-field' | 'relationship-circle' | 'regional' | 'remote-world'

export interface SimLodTerm {
  readonly id: SimLodId
  readonly level: SimLodLevel
  /** 中文义项，与 C-R9 表一致。 */
  readonly label: string
  readonly alias: SimLodAlias
  readonly domainValue: SimLodDomainValue
  /** M1 只实现 0/1（C-Q4）；2/3 仅保留类型与拒绝入口，不生成远端事实。 */
  readonly m1: 'implemented' | 'interface-only'
}

export const SIM_LOD_TERMS: readonly SimLodTerm[] = Object.freeze([
  Object.freeze({ id: 'SIM-LOD-0', level: 0, label: '近场', alias: 'L0', domainValue: 'near-field', m1: 'implemented' }),
  Object.freeze({ id: 'SIM-LOD-1', level: 1, label: '关系圈', alias: 'L1', domainValue: 'relationship-circle', m1: 'implemented' }),
  Object.freeze({ id: 'SIM-LOD-2', level: 2, label: '地域圈', alias: 'L2', domainValue: 'regional', m1: 'interface-only' }),
  Object.freeze({ id: 'SIM-LOD-3', level: 3, label: '远端世界', alias: 'L3', domainValue: 'remote-world', m1: 'interface-only' }),
] as const)

export type AiCostId = `AI-COST-${SimLodLevel}`

export interface AiCostTerm {
  readonly id: AiCostId
  readonly level: SimLodLevel
  readonly label: string
  readonly detail: string
}

export const AI_COST_TERMS: readonly AiCostTerm[] = Object.freeze([
  Object.freeze({ id: 'AI-COST-0', level: 0, label: '确定性', detail: '规则或模板直接成句，无模型调用' }),
  Object.freeze({ id: 'AI-COST-1', level: 1, label: '模板', detail: '本地模板填槽，模型不参与判定' }),
  Object.freeze({ id: 'AI-COST-2', level: 2, label: '小模型', detail: '仅润色候选文本，仍须本地校验' }),
  Object.freeze({ id: 'AI-COST-3', level: 3, label: '大模型', detail: '叙事候选，未校验零写入' }),
] as const)

/** AI-COST 目前只有术语契约，代码侧尚未接线；叙事档案档位不是 AI-COST。 */
export const AI_COST_BINDING_NOTE = 'AI-COST 仅作术语契约：叙事档案档位 ProfileTier（daily/chapter）是模型档案档位，不等同 AI-COST，未做任何映射。'

/** 只读解析：接受完整命名空间、历史别名与域层取值；不认识则返回 null，不猜。 */
export function readSimLod(value: string): SimLodTerm | null {
  const text = typeof value === 'string' ? value.trim().toUpperCase() : ''
  if (!text) return null
  return SIM_LOD_TERMS.find(term => term.id === text || term.alias === text) ?? null
}

export function readSimLodByDomainValue(value: string): SimLodTerm | null {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!text) return null
  return SIM_LOD_TERMS.find(term => term.domainValue === text) ?? null
}

/** 展示用：`SIM-LOD-0 · 近场`；无法识别时返回 null，由调用方决定回退，不拼接假名称。 */
export function formatSimLod(value: string): string | null {
  const term = readSimLod(value)
  return term ? `${term.id} · ${term.label}` : null
}

/** 写回存储时只落历史别名，保持存档形状不变（不因术语升级改动持久化取值）。 */
export function toSimLodAlias(value: string): SimLodAlias | null {
  return readSimLod(value)?.alias ?? null
}

export function isM1SimLod(value: string): boolean {
  const term = readSimLod(value)
  return term !== null && term.m1 === 'implemented'
}

export function formatAiCost(value: string): string | null {
  const text = typeof value === 'string' ? value.trim().toUpperCase() : ''
  const term = AI_COST_TERMS.find(item => item.id === text)
  return term ? `${term.id} · ${term.label}` : null
}
