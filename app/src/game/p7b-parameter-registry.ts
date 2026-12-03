import { p7bExamConfig } from './p7b-exam'

export type ProductRuleStatus = '已确认' | '候选' | '待裁决' | '已替代'
export type HistoricalEvidenceStatus = '原文已核' | '二手来源' | '统计待核' | '有争议' | '无来源'
export type ParameterValidationStatus = '未测' | '纸面验证' | 'M0-M1测试' | '已校准' | '当前切片临时值'

export interface P7bParameterEntry {
  readonly id: string
  readonly label: string
  readonly value: string | number
  readonly unit: string
  readonly range: string
  readonly designReason: string
  readonly validationMethod: string
  readonly version: string
  readonly responsible: string
  readonly productRule: ProductRuleStatus
  readonly historicalEvidence: HistoricalEvidenceStatus
  readonly validation: ParameterValidationStatus
  readonly sourceRef: string
}

const metadata = {
  version: 'provisional:1',
  responsible: 'owner（规则） / 施工 agent（临时值）',
  productRule: '候选',
  historicalEvidence: '无来源',
  validation: '当前切片临时值',
} as const

function entry(
  id: string,
  label: string,
  value: string | number,
  unit: string,
  range: string,
  designReason: string,
  validationMethod: string,
  sourceRef: string,
): P7bParameterEntry {
  return Object.freeze({ id, label, value, unit, range, designReason, validationMethod, sourceRef, ...metadata })
}

// Values are read from the single formal-exam provisional config included in
// the genesis content fingerprint. Metadata is display-only and not hashed.
export const p7bParameterRegistry: readonly P7bParameterEntry[] = Object.freeze([
  entry(
    'p7b.exam.code',
    '科次代码',
    p7bExamConfig.examCode,
    '文本',
    '单一 provisional 科次',
    '只标识本最小链，不把未定科次包装成正式史实。',
    '科举契约核对三事件 examCode 与唯一配置一致。',
    'p7bExamConfig.examCode',
  ),
  entry(
    'p7b.exam.result-delay-days',
    '候榜节奏',
    p7bExamConfig.resultDelayDays,
    '世界日',
    '1 日',
    '只决定可查结果时点，不宣称明代考期或放榜时限。',
    '真实路径核对未到时点无放榜入口，既有走时到次日晨后才可放榜。',
    'p7bExamConfig.resultDelayDays',
  ),
  entry(
    'p7b.exam.sitting-deadline',
    '应考截止',
    `day ${p7bExamConfig.sittingDeadline.day} · ${p7bExamConfig.sittingDeadline.period}`,
    '世界坐标',
    '首日入夜前',
    '只约束本最小链的应考时点，不是正式科举考期。',
    '命令层以同一世界时比较截断；考期不是正式史实。',
    'p7bExamConfig.sittingDeadline',
  ),
  entry(
    'p7b.exam.outcome',
    '放榜结果',
    p7bExamConfig.outcome,
    '枚举',
    'passed / not-listed',
    '本切片固定验证中举路径；结果只能由规则入卷，玩家不能选择。',
    '领域契约另验 not-listed 不形成候补，玩家直调结果零写入。',
    'p7bExamConfig.outcome',
  ),
])

export const p7bParameterStatusLabels = Object.freeze({
  productRule: '产品规则',
  historicalEvidence: '历史证据',
  validation: '参数验证',
} as const)
