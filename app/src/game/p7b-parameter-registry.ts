import { provisionalExamConfig } from './imperial-exam-preview'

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

// Values are read from the existing single provisional config. Metadata is not
// part of that config, so the bound content fingerprint and old saves do not change.
export const p7bParameterRegistry: readonly P7bParameterEntry[] = Object.freeze([
  entry(
    'p7a.exam.name',
    '科次',
    provisionalExamConfig.examName,
    '文本',
    '未定科次',
    '在正式科次定稿前明确留白，不把预览流程写成制度事实。',
    '人工核对开局纸仍显示未定，正式来源另开参数版本。',
    'provisionalExamConfig.examName',
  ),
  entry(
    'p7a.results.wait-days',
    '候榜节奏',
    provisionalExamConfig.previewPacing.waitDaysBeforeResults,
    '世界日',
    '1 日',
    '只维持预览的一日候榜节奏，不宣称明代考期或放榜时限。',
    '定向契约核对展示值与配置读取值一致；正式史实须核来源后另版。',
    'provisionalExamConfig.previewPacing.waitDaysBeforeResults',
  ),
  entry(
    'p7a.letter.delivery-days',
    '延时书信',
    provisionalExamConfig.letter.deliveryDays,
    '世界日',
    '1 日',
    '验证预览通信链的一日往返，不代表历史邮递速度。',
    '定向契约核对展示值与配置读取值一致；正式通信规则另开参数版本。',
    'provisionalExamConfig.letter.deliveryDays',
  ),
])

export const p7bParameterStatusLabels = Object.freeze({
  productRule: '产品规则',
  historicalEvidence: '历史证据',
  validation: '参数验证',
} as const)
