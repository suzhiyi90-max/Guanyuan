/**
 * R7 / C-R7 区域作用域：正式历史坐标与预览夹具分离。
 *
 * 权威边界：
 * - 正式坐标（嘉靖二年 · 南直隶徐州直隶州所属沛县）的唯一权威仍是 `p7b-opening.ts` 的
 *   `p7bOpeningConfig.location` 与 `blanks`；本文件只做作用域判定与夹具配置，不复制正式坐标值。
 * - 预览夹具（永济县 · 河工十日）是**架空**，永不得写入正式世界事实，也不得据正式坐标推导，
 *   反之正式开局不得引用夹具。`assertNoCrossScope` 只做静态判定，不做运行时迁移。
 * - 县治 / 县界 / 河段与设施位置 / 地图 / 官员辖权继续留白：本文件不为任何作用域补写这些项。
 */

export type RegionScope = 'formal' | 'preview-fixture'

export interface PreviewFixtureRegion {
  readonly scope: 'preview-fixture'
  readonly name: string
  readonly statusLabel: string
  readonly note: string
  /** 夹具允许出现的地点口径（仅作说明，不构成地名权威）。 */
  readonly premise: string
}

/** 预览夹具：永济县与河工十日全部为架空样张，不是沛县史实，也不可迁移为正式。 */
export const PREVIEW_FIXTURE_REGION: PreviewFixtureRegion = Object.freeze({
  scope: 'preview-fixture',
  name: '永济县',
  statusLabel: '架空',
  note: '河工十日为架空预览夹具；不得写入正式世界事实，也不得据正式坐标推导。',
  premise: '县衙 · 东堤 · 街市 等场景名仅作文具，不构成地名或辖权权威。',
})

/** 正式坐标的不变量：这三项已由 owner 裁定，其余地名一律留白。 */
export const FORMAL_REGION_INVARIANTS = Object.freeze({
  era: '明嘉靖二年（1523）',
  county: '沛县',
  prefecture: '南直隶徐州直隶州',
})

/** 留白清单（C-R7）：任何作用域都不得补写。 */
export const REGION_BLANKS = Object.freeze(['县治', '县界', '河段与设施位置', '地图', '官员辖权'] as const)

/** 预览夹具的首行标签，如「永济县 · 架空」；只读展示，不参与判定。 */
export function previewFixtureLabel(): string {
  return `${PREVIEW_FIXTURE_REGION.name} · ${PREVIEW_FIXTURE_REGION.statusLabel}`
}

/**
 * 存档/档案面用的作用域标签，如「永济县 · 架空 · 预览夹具」。
 * 预览存档库（guanyuan-world-saves）与正式世界库（guanyuan-w6-runtime）是两条通道，此处不得混用。
 */
export function previewFixtureScopeLabel(): string {
  return `${previewFixtureLabel()} · 预览夹具`
}

/**
 * 正式世界的作用域标签，如「沛县 · 正式世界」。
 * 只由正式不变量拼装，不读预览夹具配置；与 `previewFixtureScopeLabel()` 并列使用、互不推导。
 */
export function formalWorldScopeLabel(): string {
  return `${FORMAL_REGION_INVARIANTS.county} · 正式世界`
}

/** 判定某地点代码是否属于正式坐标；正式代码只认 p7b-opening 里的 `pei-county`。 */
export function scopeOfLocationCode(code: string): RegionScope | null {
  if (code === 'pei-county') return 'formal'
  return null
}/**
 * 静态交叉守卫：正式文案里出现夹具县名、或夹具文案里出现正式县名，都视为串用。
 * 返回问题列表，空数组即未串用；本函数不改写任何文案。
 */
export function assertNoCrossScope(formalText: string, fixtureText: string): readonly string[] {
  const issues: string[] = []
  if (formalText.includes(PREVIEW_FIXTURE_REGION.name)) issues.push('formal-cites-fixture')
  if (fixtureText.includes(FORMAL_REGION_INVARIANTS.county)) issues.push('fixture-cites-formal')
  return Object.freeze(issues)
}
