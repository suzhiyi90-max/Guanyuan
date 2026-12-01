/**
 * P9 世俗「人情」账同源派生定向契约。
 *
 * 两条真实用户路径（各自独立浏览器上下文，避免多世界启动分叉）：
 *  ① 亲赴接风宴 → 生活页五本账「人情」显示亲到口径，账页查验与列表同源。
 *  ② 县丞代往 → 同一账页改为代往口径，值与礼簿笔数一致。
 * 边界：空簿不补写往来、派生零写入与幂等、越界索引回落最近一笔。
 */
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5503'
const out = process.env.P9_OUT ?? `${process.env.TEMP ?? '/tmp'}/guanyuan-p9-human-relation`
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ headless: true })
const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}

const seedBanquet = async (page, choice) => {
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.locator('.main-nav').waitFor({ state: 'visible' })
  await page.evaluate(async picked => {
    const { createPreviewRuntimeSession, dispatchPreviewRuntimeIntent } = await import('/src/game/runtime-orchestrator.ts')
    const { createIndexedDbSaveRepository } = await import('/src/persistence/indexeddb-save-repository.ts')
    const { savePreviewRuntimeSession } = await import('/src/persistence/runtime-save-orchestrator.ts')
    let session = createPreviewRuntimeSession(`world:p9-human-relation-${picked}`)
    const send = intent => {
      const result = dispatchPreviewRuntimeIntent(session, intent, `p9hr-${session.requestSequence + 1}`)
      if (result.status === 'rejected') throw new Error(`p9hr-seed-rejected:${intent.kind}:${result.reason}`)
      session = result.session
    }
    send({ kind: 'goal.selected', payload: { goalId: 'network' } })
    send({ kind: 'river.probed', payload: {} })
    send({ kind: 'records.audited', payload: {} })
    send({ kind: 'person.asked', payload: { personId: 'liangshang' } })
    send({ kind: 'banquet.choice', payload: { choice: picked } })
    const repository = createIndexedDbSaveRepository()
    const saved = await savePreviewRuntimeSession(session, repository)
    repository.close?.()
    if (saved.status !== 'saved') throw new Error(`p9hr-save-rejected:${saved.issue}`)
  }, choice)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.locator('.main-nav').waitFor({ state: 'visible' })
  await page.locator('.main-nav').getByRole('button', { name: '生活', exact: true }).click()
  await page.locator('.five-accounts').waitFor({ state: 'visible' })
}

try {
  // 路径①：亲赴 + 领域层边界。
  const contextA = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  const pageA = await contextA.newPage()
  await pageA.goto(base, { waitUntil: 'domcontentloaded' })
  await pageA.locator('.main-nav').waitFor({ state: 'visible' })

  const domain = await pageA.evaluate(async () => {
    const { deriveHumanRelationAccount } = await import('/src/game/secular-reputation.ts')
    const baseState = {
      day: 1, periodIndex: 3, goalId: 'network', clues: [], comparisons: [], unlocked: [], asked: [],
      completedActions: [], plan: null, officialActions: [], officialRead: false,
      material: { arrived: 8, transit: 0, unsent: 0 }, outcome: null, ledgerReport: null,
      handledEvents: [], pendingEvent: null, probeKnown: false, privateFunds: 40,
      giftEntries: [], log: { done: '', stuck: '', rumor: '' },
    }
    const attend = deriveHumanRelationAccount({ ...baseState, giftEntries: ['桑宅接风宴 · 亲赴，花费二十两'] })
    const delegate = deriveHumanRelationAccount({ ...baseState, giftEntries: ['桑宅接风宴 · 县丞代往，备礼六两'] })
    const audit = deriveHumanRelationAccount({ ...baseState, giftEntries: ['桑宅接风宴 · 未赴，闭门查旧册'] })
    const empty = deriveHumanRelationAccount(baseState)
    const twoEntries = { ...baseState, giftEntries: ['桑宅接风宴 · 亲赴，花费二十两', '粮商留帖 · 未赴'] }
    const latest = deriveHumanRelationAccount(twoEntries)
    const outOfRange = deriveHumanRelationAccount(twoEntries, 9)
    const first = deriveHumanRelationAccount(twoEntries, 0)
    const snap = JSON.stringify(twoEntries)
    const again = deriveHumanRelationAccount(twoEntries)
    return {
      attend: { value: attend.value, note: attend.note, source: attend.source },
      delegate: { value: delegate.value, note: delegate.note },
      auditNote: audit.note,
      empty: { value: empty.value, note: empty.note, source: empty.source },
      latestDetail: latest.detail,
      outOfRangeDetail: outOfRange.detail,
      firstDetail: first.detail,
      frozen: JSON.stringify(twoEntries) === snap,
      idempotent: JSON.stringify(again) === JSON.stringify(latest),
    }
  })

  assert(domain.attend.value === '1 笔新账' && domain.attend.note.includes('亲到') && domain.attend.source.includes('第 1 笔'), `attend human-relation account wrong: ${JSON.stringify(domain.attend)}`)
  assert(domain.delegate.note.includes('代往'), `delegate note not attributed: ${domain.delegate.note}`)
  assert(domain.auditNote.includes('人情未兑'), `audit note not attributed: ${domain.auditNote}`)
  assert(domain.empty.value === '0 笔新账' && domain.empty.note.includes('不补写往来') && domain.empty.source === 'S-07 礼簿空态', 'empty ledger must not pre-write dealings')
  assert(domain.outOfRangeDetail === domain.latestDetail && domain.firstDetail.includes('亲赴'), 'index selection or out-of-range fallback is wrong')
  assert(domain.frozen && domain.idempotent, 'derivation mutated state or is not idempotent')

  await seedBanquet(pageA, 'attend')
  const listText = await pageA.locator('.five-accounts .life-account-list').innerText()
  assert(listText.includes('1 笔新账') && listText.includes('亲到一席'), `life human-relation account not derived: ${listText.slice(0, 80)}`)
  await pageA.locator('.five-accounts .life-account-button', { hasText: /^人情/ }).click()
  const humanInspector = pageA.locator('.five-accounts .life-account-inspector').filter({ hasText: '人情 · 账页查验' })
  await humanInspector.waitFor({ state: 'visible' })
  const inspector = await humanInspector.innerText()
  assert(inspector.includes('礼簿原文') && inspector.includes('不折算好感') && inspector.includes('五本账 · 人情'), `human-relation inspector not same-source: ${inspector.slice(0, 80)}`)

  for (const width of [1440, 720, 512]) {
    await pageA.setViewportSize({ width, height: 900 })
    await pageA.locator('.five-accounts').scrollIntoViewIfNeeded()
    const overflow = await pageA.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)
    assert(!overflow, `life accounts horizontal overflow at ${width}px`)
    await pageA.locator('.five-accounts').screenshot({ path: `${out}/p9-human-relation-${width}.png` })
  }
  await contextA.close()

  // 路径②：代往（独立上下文，避免多世界启动分叉）。
  const contextB = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  const pageB = await contextB.newPage()
  await seedBanquet(pageB, 'delegate')
  const delegateList = await pageB.locator('.five-accounts .life-account-list').innerText()
  assert(delegateList.includes('县丞代往') && !delegateList.includes('亲到一席'), `delegate path did not switch the account: ${delegateList.slice(0, 80)}`)
  await contextB.close()

  console.log('P9 human-relation account contract PASS —', domain.attend.value, '|', domain.delegate.note)
} finally {
  await browser.close()
}
