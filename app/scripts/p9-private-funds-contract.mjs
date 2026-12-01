import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5490'
const out = process.env.P9FUNDS_OUT ?? `${process.env.TEMP ?? '/tmp'}/guanyuan-p9-private-funds`
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ headless: true })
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

/** 每选择用独立 browser context，隔离 IndexedDB，避免两次 banquet.choice 互相覆盖。 */
async function seedBanquet(choice, worldSlug) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  const page = await context.newPage()
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.locator('.main-nav').waitFor({ state: 'visible' })
  const seeded = await page.evaluate(async ({ choice, worldSlug }) => {
    const { createPreviewRuntimeSession, dispatchPreviewRuntimeIntent } = await import('/src/game/runtime-orchestrator.ts')
    const { createIndexedDbSaveRepository } = await import('/src/persistence/indexeddb-save-repository.ts')
    const { savePreviewRuntimeSession } = await import('/src/persistence/runtime-save-orchestrator.ts')
    let session = createPreviewRuntimeSession(`world:p9-private-funds-${worldSlug}`)
    const send = intent => {
      const result = dispatchPreviewRuntimeIntent(session, intent, `p9-${session.requestSequence + 1}`)
      if (result.status === 'rejected') throw new Error(`p9-seed-rejected:${intent.kind}:${result.reason}`)
      session = result.session
    }
    send({ kind: 'goal.selected', payload: { goalId: 'network' } })
    send({ kind: 'river.probed', payload: {} })
    send({ kind: 'records.audited', payload: {} })
    send({ kind: 'person.asked', payload: { personId: 'liangshang' } })
    send({ kind: 'banquet.choice', payload: { choice } })
    const repository = createIndexedDbSaveRepository()
    const saved = await savePreviewRuntimeSession(session, repository)
    repository.close?.()
    if (saved.status !== 'saved') throw new Error(`p9-save-rejected:${saved.issue}`)
    return { gifts: session.state.giftEntries.slice(), funds: session.state.privateFunds }
  }, { choice, worldSlug })
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.locator('.main-nav').waitFor({ state: 'visible' })
  await page.locator('.main-nav').getByRole('button', { name: '生活', exact: true }).click()
  await page.locator('.five-accounts').waitFor({ state: 'visible' })
  await page.locator('.five-accounts .life-account-button', { hasText: '私囊' }).click()
  const inspector = page.locator('.five-accounts .life-account-inspector').filter({ hasText: '私囊 · 账页查验' })
  await inspector.waitFor({ state: 'visible' })
  return { context, page, seeded, list: await page.locator('.five-accounts .life-account-list').innerText(), detail: await inspector.innerText() }
}

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.locator('.main-nav').waitFor({ state: 'visible' })

  // 领域层：四态从既有礼簿三择派生；零写入、幂等；与风评共用 readBanquetChoice。
  const domain = await page.evaluate(async base => {
    const { derivePrivateFundsAccount, deriveSecularReputation } = await import('/src/game/secular-reputation.ts')
    const empty = derivePrivateFundsAccount(base)
    const attend = derivePrivateFundsAccount({ ...base, giftEntries: ['桑宅接风宴 · 亲赴，花费二十两'], privateFunds: 40 })
    const delegate = derivePrivateFundsAccount({ ...base, giftEntries: ['桑宅接风宴 · 县丞代往，备礼六两'], privateFunds: 54 })
    const audit = derivePrivateFundsAccount({ ...base, giftEntries: ['桑宅接风宴 · 未赴，闭门查旧册'] })
    const attendTags = deriveSecularReputation({ ...base, giftEntries: ['桑宅接风宴 · 亲赴，花费二十两'] }).secularTags
    const snap = JSON.stringify(base)
    const again = derivePrivateFundsAccount(base)
    // 边界：余数权威不被礼簿倒推；报部状态不串入私囊；多笔时按最近一笔接风宴复述；冻结 state 仍可读。
    const tampered = derivePrivateFundsAccount({ ...base, privateFunds: 999, giftEntries: ['桑宅接风宴 · 亲赴，花费二十两'] })
    const withReport = derivePrivateFundsAccount({ ...base, ledgerReport: 'book', giftEntries: ['桑宅接风宴 · 亲赴，花费二十两'] })
    const multi = derivePrivateFundsAccount({ ...base, giftEntries: ['桑宅接风宴 · 县丞代往，备礼六两', '桑宅接风宴 · 亲赴，花费二十两'] })
    const frozenState = Object.freeze({ ...base, giftEntries: Object.freeze(['桑宅接风宴 · 亲赴，花费二十两']) })
    const frozenRead = derivePrivateFundsAccount(frozenState)
    return { empty, attend, delegate, audit, attendTags, tampered, withReport, multi, frozenRead,
      frozen: JSON.stringify(base) === snap,
      idempotent: JSON.stringify(again) === JSON.stringify(empty) }
  }, baseState())
  assert(domain.empty.value === '60 两' && domain.empty.note.includes('不预写支出'), 'empty卷 must not pre-write banquet spend')
  assert(domain.attend.value === '40 两' && domain.attend.note.includes('亲赴') && domain.attend.detail.includes('花费二十两'), 'attend must quote banquet ledger source')
  assert(domain.delegate.value === '54 两' && domain.delegate.note.includes('代往') && domain.delegate.detail.includes('备礼六两'), 'delegate must quote delegated gift source')
  assert(domain.audit.note.includes('查旧册') && domain.audit.detail.includes('不据余数倒推'), 'audit must not infer spend from remainder')
  assert(domain.attendTags.includes('通达人情'), 'banquet choice must stay same-source with reputation')
  assert(domain.tampered.value === '999 两', 'purse remainder must stay authoritative, never inferred from ledger text')
  assert(domain.withReport.note === domain.attend.note, 'ledgerReport must not leak into private purse view')
  assert(domain.multi.detail.includes('花费二十两') && !domain.multi.detail.includes('备礼六两'), 'multi-entry view must quote latest banquet record')
  assert(domain.frozenRead.note.includes('亲赴'), 'frozen state must remain readable')
  assert(domain.frozen && domain.idempotent, 'derivePrivateFundsAccount mutated state or is not idempotent')

  // 真实路径 1（代往）：礼簿只记备礼，私囊账不得显示亲赴支出。
  const delegate = await seedBanquet('delegate', 'delegate')
  assert(delegate.list.includes('县丞代往 · 备礼已记礼簿') && !delegate.list.includes('亲赴 · 支出已记礼簿'), 'life private-funds account did not follow delegate fact')
  assert(delegate.detail.includes('备礼六两') && delegate.detail.includes('不据余数倒推'), 'delegate inspector not same-source with derived purse fact')

  // 真实路径 2（亲赴）：私囊账随真实赴宴事实变化，账页查验逐字命中派生。
  const attend = await seedBanquet('attend', 'attend')
  assert(attend.list.includes('亲赴 · 支出已记礼簿'), 'life private-funds account did not follow attend fact')
  assert(attend.detail.includes('花费二十两'), 'attend inspector not same-source with derived purse fact')

  // 跨面一致性：五本账私囊账、顶栏、三向对读与体面线同读一个权威余数，不出现第二权威。
  const cross = await attend.page.evaluate(() => ({
    header: document.querySelector('.private-purse b')?.textContent ?? '',
    read: document.querySelector('[data-readacross-strip] [data-folio-mount]:nth-child(3) span')?.textContent ?? '',
    decency: document.querySelector('[data-decency-fact="purse"]')?.textContent ?? '',
  }))
  assert(cross.header.includes('40') && cross.read.includes('40') && cross.decency.includes('40 两'), `purse remainder diverged across surfaces: ${JSON.stringify(cross)}`)

  // 眼审三档：关掉存档恢复提示后，把私囊账账页查验滚入视口，确认可读、无横向溢出。
  const closeToast = attend.page.getByRole('button', { name: '关闭提示' })
  if (await closeToast.count()) await closeToast.click()
  for (const width of [1440, 720, 512]) {
    await attend.page.setViewportSize({ width, height: 1000 })
    await attend.page.locator('.five-accounts').waitFor({ state: 'visible' })
    await attend.page.locator('.five-accounts .life-account-inspector').scrollIntoViewIfNeeded()
    const overflow = await attend.page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)
    assert(!overflow, `horizontal overflow at ${width}px`)
    const shot = `${out}/p9-private-funds-${width}.png`
    await attend.page.screenshot({ path: shot })
    shots.push(shot)
  }

  console.log(JSON.stringify({ ok: true, domain, delegate: delegate.seeded, attend: attend.seeded, shots }, null, 2))
} finally {
  await browser.close()
}
