import { formalExamPolicy } from '../application/world/exam-policy'

export { formalExamPolicy }

/** 界面只读配置；examId 与结果都只从可信应用层规则取得。 */
export const p7bExamConfig = Object.freeze({
  ...formalExamPolicy,
  notice: '未定科次；本链只验证报名、赴考、放榜与候补投影，不生成题目、分数、名次、关系或官职。',
})
