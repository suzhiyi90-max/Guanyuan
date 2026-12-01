/**
 * S-23 人情簿（P9）计数口径单一权威（provisional 预览口径）。
 *
 * 人情簿的三栏是「名目笔数」，不是「人数」：同一人可同时有多笔同类名目
 * （例如粮商 hook=2），所以栏头数、条目标记数、页脚合计必须同为一套口径，
 * 否则出现「栏头 2 / 标记 3 / 合计 6」的三方不一致——UI 会变成第二权威。
 *
 * 只读既有 Person.tokens，不新增字段、不折算好感值、不写存档；
 * 礼簿（giftEntries）是与名目并列的另一来源，只在页脚分列笔数，不并入名目合计。
 */
export interface RelationTokenCounts {
  readonly owesYou: number
  readonly youOwe: number
  readonly hook: number
}

export interface RelationLedgerCounts {
  /** 人欠我（笔） */
  readonly owed: number
  /** 我欠人（笔） */
  readonly owe: number
  /** 把柄（笔） */
  readonly hook: number
  /** 三栏名目合计（笔） */
  readonly total: number
}

export type RelationLedgerKind = 'owed' | 'owe' | 'hook'

/** 逐人累加实际笔数：同一人的多笔同类名目按笔计入，不按人去重。纯函数，不改入参。 */
export function countRelationEntries(source: readonly { readonly tokens: RelationTokenCounts }[]): RelationLedgerCounts {
  let owed = 0
  let owe = 0
  let hook = 0
  for (const person of source) {
    owed += person.tokens.owesYou
    owe += person.tokens.youOwe
    hook += person.tokens.hook
  }
  return { owed, owe, hook, total: owed + owe + hook }
}

/**
 * 页脚口径：名目与礼簿分列，避免读者把礼簿当作已计入名目。
 * 礼簿笔数由调用方传入（与 S-07 礼簿同源），此处不读不推。
 */
export function relationLedgerFoot(counts: RelationLedgerCounts, giftCount: number): string {
  return `共 ${counts.total} 笔名目 · 礼簿 ${giftCount} 笔 · 只读 tokens 与礼簿 · 不折算人情数值 · 不写存档`
}
