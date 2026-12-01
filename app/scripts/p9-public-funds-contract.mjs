import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5488'
const out = process.env.P9F_OUT ?? `${process.env.TEMP ?? '/tmp'}/guanyuan-p9-public-funds`
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
const shots = []
const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}
const baseState = () => ({
  day: 10, periodIndex: 3, goalId: 'network', clues: [], comparisons: [], unlocked: ['E-001'], asked: [],
  completedActions: [], plan: [], officialActions: [], officialRead: false,
  material: { arrived: 8, transit: 0, unsent: 0 }, outcome: null, ledgerReport: null,
  handledEvents: [], pendingEvent: null, probeKnown: false, privateFunds: 60,
  giftEntries: [], log: { done: '', stuck: '', rumor: '' },
})

try {
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.locator('.main-nav').waitFor({ state: 'visible' })

  // 领域层：公帑账从 ledgerThree + 已入卷报部事实派生，零写入、幂等、守住"报部不改证据真相"。
  const domain = await page.evaluate(async (base) => {
    const { derivePublicFundsAccount } = await import('/src/game/secular-reputation.ts')
    const pending = derivePublicFundsAccount(base)
    const book = derivePublicFundsAccount({ ...base, ledgerReport: 'book' })
    const actual = derivePublicFundsAccount({ ...base, ledgerReport: 'actual' })
    const snap = JSON.stringify(base)
    const again = derivePublicFundsAccount(base)
    return {
      pending, book, actual,
      frozen: JSON.stringify(base) === snap,
      idempotent: JSON.stringify(again) === JSON.stringify(pending),
    }
  }, baseState())
  assert(domain.pending.value.includes('4,200'), 'pending public funds should show actual 4,200')
  assert(domain.pending.note.includes('尚未定性'), 'pending gap must stay undetermined')
  assert(domain.book.value.includes('4,500') && domain.book.note.includes('账面'), 'book report not reflected in public funds')
  assert(domain.actual.value.includes('4,200') && domain.actual.note.includes('实收'), 'actual report not reflected in public funds')
  for (const row of [domain.pending, domain.book, domain.actual]) {
    assert(row.detail.includes('差额') && row.detail.includes('不改证据'), 'report must not redefine evidence truth')
  }
  assert(domain.frozen && domain.idempotent, 'derivePublicFundsAccount mutated state or is not idempotent')

  // 真实路径：day8 账房报部（账面 4,500）→ 生活页五本账公帑随已入卷事实变化，不再写死 4,200。
  await page.goto(`${base}/?smoke=day8`, { waitUntil: 'domcontentloaded' })
  await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
  if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
  await page.locator('.main-nav button:has-text("账房")').click()
  await page.locator('.money-ledger-strip').waitFor({ state: 'visible' })
  await page.locator('.report-pending-button').click()
  await page.locator('#ledger-report-paper').waitFor({ state: 'visible' })
  await page.locator('.ledger-report-choices button').filter({ hasText: '账面领出' }).click()
  await page.getByRole('button', { name: '提交报部', exact: true }).click()
  await page.locator('#ledger-report-paper[data-report-state="accepted"]').waitFor({ state: 'visible' })

  await page.locator('.main-nav').getByRole('button', { name: '生活', exact: true }).click()
  await page.locator('.five-accounts').waitFor({ state: 'visible' })
  const accountList = await page.locator('.five-accounts .life-account-list').innerText()
  assert(accountList.includes('4,500'), 'life public-funds account did not follow reported book 4,500')
  await page.locator('.five-accounts .life-account-button', { hasText: '公帑' }).click()
  const publicInspector = page.locator('.five-accounts .life-account-inspector').filter({ hasText: '公帑 · 账页查验' })
  await publicInspector.waitFor({ state: 'visible' })
  const inspector = await publicInspector.innerText()
  assert(inspector.includes('账面') && inspector.includes('差额') && inspector.includes('不改证据'), 'public-funds inspector not same-source')

  // 眼审三档：公帑账列表与账页查验在代表宽度下可读、无横向溢出。
  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: 1000 })
    await page.locator('.five-accounts').waitFor({ state: 'visible' })
    await page.locator('.five-accounts .life-account-list').scrollIntoViewIfNeeded()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)
    assert(!overflow, `horizontal overflow at ${width}px`)
    const shot = `${out}/p9-public-funds-${width}.png`
    await page.screenshot({ path: shot })
    shots.push(shot)
  }

  // 账房 chip 与公帑账同报部事实，不出现两个权威数。
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.locator('.main-nav button:has-text("账房")').click()
  await page.locator('.money-ledger-strip').waitFor({ state: 'visible' })
  const reportChip = await page.locator('.report-pending-button').innerText()
  assert(reportChip.includes('已记 4,500'), 'ledger report chip diverged from public funds account')

  console.log(JSON.stringify({ ok: true, domain, shots }, null, 2))
} finally {
  await browser.close()
}
