import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5489'
const out = process.env.P9C_OUT ?? `${process.env.TEMP ?? '/tmp'}/guanyuan-p9-physical-condition`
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
    let session = createPreviewRuntimeSession(`world:p9-physical-${worldSlug}`)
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
  await page.locator('.five-accounts .life-account-button', { hasText: '身体' }).click()
  const inspector = page.locator('.five-accounts .life-account-inspector').filter({ hasText: '身体 · 账页查验' })
  await inspector.waitFor({ state: 'visible' })
  return { context, page, seeded, list: await page.locator('.five-accounts .life-account-list').innerText(), detail: await inspector.innerText() }
}

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.locator('.main-nav').waitFor({ state: 'visible' })

  // 领域层：四态从既有礼簿三择派生；零写入、幂等；与风评共用 readBanquetChoice。
  const domain = await page.evaluate(async (base) => {
    const { derivePhysicalCondition, deriveSecularReputation } = await import('/src/game/secular-reputation.ts')
    const empty = derivePhysicalCondition(base)
    const attend = derivePhysicalCondition({ ...base, giftEntries: ['桑宅接风宴 · 亲赴，花费二十两'] })
    const delegate = derivePhysicalCondition({ ...base, giftEntries: ['桑宅接风宴 · 县丞代往，备礼六两'] })
    const audit = derivePhysicalCondition({ ...base, giftEntries: ['桑宅接风宴 · 未赴，闭门查旧册'] })
    const attendTags = deriveSecularReputation({ ...base, giftEntries: ['桑宅接风宴 · 亲赴，花费二十两'] }).secularTags
    const snap = JSON.stringify(base)
    const again = derivePhysicalCondition(base)
    return { empty, attend, delegate, audit, attendTags,
      frozen: JSON.stringify(base) === snap,
      idempotent: JSON.stringify(again) === JSON.stringify(empty) }
  }, baseState())
  assert(domain.attend.value.includes('困倦') && domain.attend.detail.includes('亲赴'), 'attend must derive fatigue from banquet fact')
  assert(domain.audit.value.includes('困倦') && domain.audit.detail.includes('旧册'), 'audit must derive fatigue from late-night records')
  assert(domain.delegate.value === '尚可' && !domain.delegate.value.includes('困倦') && domain.delegate.detail.includes('未赴席'), 'delegate must NOT fabricate fatigue')
  assert(domain.empty.value === '尚可' && domain.empty.detail.includes('不预写'), 'empty卷 must not pre-write body change')
  assert(domain.attendTags.includes('通达人情'), 'banquet choice must stay same-source with reputation')
  assert(domain.frozen && domain.idempotent, 'derivePhysicalCondition mutated state or is not idempotent')

  // 真实路径 1（代往）：有礼簿一笔但身体未受损，不得写死"有账就困倦"。
  const delegate = await seedBanquet('delegate', 'delegate')
  assert(delegate.list.includes('尚可') && !delegate.list.includes('略显困倦'), 'life body account fabricated fatigue on delegate path')
  assert(delegate.detail.includes('未赴席'), 'delegate inspector not same-source with derived body fact')

  // 真实路径 2（亲赴）：身体账随真实赴宴事实变化，账页查验逐字命中派生。
  const attend = await seedBanquet('attend', 'attend')
  assert(attend.list.includes('席后略显困倦'), 'life body account did not follow attend fact')
  assert(attend.detail.includes('亲赴'), 'attend inspector not same-source with derived body fact')

  // 眼审三档：关掉存档恢复提示后，把身体账账页查验滚入视口，确认可读、无横向溢出。
  const closeToast = attend.page.getByRole('button', { name: '关闭提示' })
  if (await closeToast.count()) await closeToast.click()
  for (const width of [1440, 720, 512]) {
    await attend.page.setViewportSize({ width, height: 1000 })
    await attend.page.locator('.five-accounts').waitFor({ state: 'visible' })
    await attend.page.locator('.five-accounts .life-account-inspector').scrollIntoViewIfNeeded()
    const overflow = await attend.page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)
    assert(!overflow, `horizontal overflow at ${width}px`)
    const shot = `${out}/p9-physical-${width}.png`
    await attend.page.screenshot({ path: shot })
    shots.push(shot)
  }

  console.log(JSON.stringify({ ok: true, domain, delegate: delegate.seeded, attend: attend.seeded, shots }, null, 2))
} finally {
  await browser.close()
}
