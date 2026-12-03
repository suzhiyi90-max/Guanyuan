import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5536'
const out = process.env.P7B_OPENING_OUT ?? `${process.env.TEMP ?? '/tmp'}/guanyuan-p7b-opening-feedback`
mkdirSync(out, { recursive: true })
const assert = (condition, message) => { if (!condition) throw new Error(message) }
const browser = await chromium.launch({ headless: true })
const pageErrors = []

async function openOpening(page) {
  const prologueEntry = page.locator('.prologue-exam-entry').filter({ hasText: 'P7b 嘉靖二年·沛县 · 正式开局' })
  await prologueEntry.waitFor({ state: 'visible' })
  await prologueEntry.click()
  await page.locator('#p7b-opening-title').waitFor({ state: 'visible' })
}

async function readFormalState(page) {
  return page.evaluate(async () => {
    const { peekBrowserLocalOwnerId } = await import('/src/infrastructure/local-owner-identity.ts')
    const { IndexedDbWorldRuntime } = await import('/src/persistence/indexeddb-world-runtime.ts')
    const ownerId = peekBrowserLocalOwnerId()
    const runtime = new IndexedDbWorldRuntime()
    const reservation = ownerId ? await runtime.readReservation(ownerId) : null
    if (!reservation) return null
    const loaded = await runtime.loadLedger(reservation.worldId)
    return {
      worldId: String(reservation.worldId),
      state: reservation.state,
      personId: reservation.genesis ? String(reservation.genesis.personId) : null,
      eventId: reservation.genesis ? String(reservation.genesis.eventId) : null,
      events: loaded.status === 'loaded' ? loaded.ledger.events.map(event => ({ id: event.id, kind: event.kind })) : [],
    }
  })
}

async function preparePage(context) {
  const page = await context.newPage()
  page.on('pageerror', error => pageErrors.push(error.message))
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.evaluate(() => localStorage.setItem('guanyuan.save.v1', 'opening-recovery-sentinel'))
  await page.reload({ waitUntil: 'domcontentloaded' })
  await openOpening(page)
  await page.locator('#p7b-player-name').fill('陈恢复')
  return page
}

async function assertInterruptedFeedback(page, expectedState, expectedEvents) {
  const error = page.locator('.p7b-opening-error')
  await error.waitFor({ state: 'visible' })
  const feedback = await error.innerText()
  const continueButton = page.getByRole('button', { name: '继续建立正式开局卷', exact: true })
  const state = await readFormalState(page)
  assert(feedback.includes('已保留') && !feedback.includes('旧卷未改写')
    && await continueButton.count() === 1,
  `partial opening was misreported instead of becoming resumable: ${feedback}`)
  assert(state?.state === expectedState && state.events.length === expectedEvents,
    `unexpected durable state after interruption: ${JSON.stringify(state)}`)
  return state
}

async function assertRecovered(page, interrupted) {
  await page.getByRole('button', { name: '继续建立正式开局卷', exact: true }).click()
  const receipt = page.locator('.p7b-opening-receipt')
  await receipt.waitFor({ state: 'visible' })
  assert(await receipt.getAttribute('data-world-id') === interrupted.worldId,
    'same-session recovery changed the reserved world')
  assert((await receipt.innerText()).includes('陈恢复') && (await receipt.innerText()).includes('2 条 · 头 2'),
    'same-session recovery did not finish exactly one player genesis')
  const completed = await readFormalState(page)
  assert(completed?.state === 'binding-finalized' && completed.events.length === 2
    && completed.events[0]?.kind === 'world.initialized' && completed.events[1]?.kind === 'person.created',
  `recovery duplicated or omitted genesis facts: ${JSON.stringify(completed)}`)
  if (interrupted.personId) {
    assert(completed.personId === interrupted.personId && completed.eventId === interrupted.eventId,
      'recovery replaced the already committed player or genesis event')
  }

  await page.reload({ waitUntil: 'domcontentloaded' })
  await openOpening(page)
  await receipt.waitFor({ state: 'visible' })
  const restored = await readFormalState(page)
  assert(await receipt.getAttribute('data-world-id') === interrupted.worldId
    && restored?.events.length === 2 && restored.personId === completed.personId
    && await page.evaluate(() => localStorage.getItem('guanyuan.save.v1')) === 'opening-recovery-sentinel',
  'reload did not preserve the recovered opening or legacy sentinel')
}

try {
  // 路径 A：world.initialized 已入卷，初始化后的预约复核失败；同会话继续须复用原世界。
  const initializationContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  const initializationPage = await preparePage(initializationContext)
  await initializationPage.evaluate(async () => {
    const { IndexedDbWorldRuntime } = await import('/src/persistence/indexeddb-world-runtime.ts')
    const original = IndexedDbWorldRuntime.prototype.readReservation
    let calls = 0
    IndexedDbWorldRuntime.prototype.readReservation = async function (...args) {
      calls += 1
      if (calls === 2) throw new Error('simulated-post-initialization-reservation-read-failure')
      return original.apply(this, args)
    }
  })
  await initializationPage.getByRole('button', { name: '建立正式开局卷', exact: true }).click()
  const initializationInterrupted = await assertInterruptedFeedback(initializationPage, 'reserved', 1)
  assert(await initializationPage.locator('#p7b-player-name').isEditable()
    && await initializationPage.locator('[data-opening-mode="preview"]').isEnabled(),
  'an initialization-only reservation must still allow choosing the player identity')
  await assertRecovered(initializationPage, initializationInterrupted)
  await initializationContext.close()

  // 路径 B：person.created 与 checkpoint 已存在，绑定写入失败；继续不得换人或重复导入。
  const bindingContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  const bindingPage = await preparePage(bindingContext)
  await bindingPage.evaluate(async () => {
    const { IndexedDbWorldRuntime } = await import('/src/persistence/indexeddb-world-runtime.ts')
    const original = IndexedDbWorldRuntime.prototype.finalizeOwnerPersonBinding
    let failed = false
    IndexedDbWorldRuntime.prototype.finalizeOwnerPersonBinding = async function (...args) {
      if (!failed) {
        failed = true
        throw new Error('simulated-binding-interruption')
      }
      return original.apply(this, args)
    }
  })
  await bindingPage.getByRole('button', { name: '建立正式开局卷', exact: true }).click()
  const bindingInterrupted = await assertInterruptedFeedback(bindingPage, 'genesis-event-committed', 2)
  const committedName = bindingPage.locator('#p7b-player-name')
  if (await committedName.isEditable()) await committedName.fill('陈误改')
  assert(await committedName.inputValue() === '陈恢复'
    && !(await committedName.isEditable())
    && await bindingPage.locator('[data-opening-mode="preview"]').isDisabled(),
  'a committed player name/source remained editable instead of continuing from the canonical genesis request')
  await assertRecovered(bindingPage, bindingInterrupted)
  await bindingContext.close()

  // 路径 C：已建卷后的只读读取故障。界面须给中文归因，不能把内部异常码当作用户文案；
  // 故障只作用于下一次 loadLedger，不写账本、不改预约，重新检阅后回到同一卷。
  const readContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  const readPage = await preparePage(readContext)
  await readPage.getByRole('button', { name: '建立正式开局卷', exact: true }).click()
  const receipt = readPage.locator('.p7b-opening-receipt')
  await receipt.waitFor({ state: 'visible' })
  const worldId = await receipt.getAttribute('data-world-id')
  await readPage.evaluate(async () => {
    const { IndexedDbWorldRuntime } = await import('/src/persistence/indexeddb-world-runtime.ts')
    const original = IndexedDbWorldRuntime.prototype.loadLedger
    let failed = false
    IndexedDbWorldRuntime.prototype.loadLedger = async function (...args) {
      if (!failed) {
        failed = true
        throw new Error('simulated-opening-read-failure')
      }
      return original.apply(this, args)
    }
  })
  await readPage.getByRole('button', { name: '重新检阅', exact: true }).first().click()
  const readFailure = readPage.locator('.p7b-opening-status.is-error')
  await readFailure.waitFor({ state: 'visible' })
  const failureText = await readFailure.innerText()
  assert(!failureText.includes('p7b-opening-storage-error')
    && failureText.includes('本地账本暂时无法读取')
    && failureText.includes('没有改写或删除任何旧卷'),
  `opening read failure exposed a raw code or unsafe guidance: ${failureText}`)
  assert(await readFailure.getAttribute('data-opening-reason') === 'p7b-opening-storage-error',
    'diagnostic reason missing from dedicated data attribute')
  for (const width of [1440, 720, 512]) {
    await readPage.setViewportSize({ width, height: 1000 })
    const geometry = await readFailure.evaluate(node => ({ scroll: node.scrollWidth, client: node.clientWidth }))
    assert(geometry.scroll <= geometry.client + 1, `${width}px opening failure overflow: ${geometry.scroll}/${geometry.client}`)
    if (width === 1440) await readPage.locator('.p7b-opening-paper').screenshot({ path: `${out}/1440-opening-read-failure.png` })
  }
  await readPage.setViewportSize({ width: 1440, height: 1000 })
  await readFailure.getByRole('button', { name: '重新检阅', exact: true }).click()
  await receipt.waitFor({ state: 'visible' })
  assert(await receipt.getAttribute('data-world-id') === worldId,
    'retry after transient read failure changed the world')
  assert((await readFormalState(readPage))?.events.length === 2,
    'read failure or retry appended genesis events')
  await readContext.close()

  assert(pageErrors.length === 0, `unexpected page errors: ${pageErrors.join(' | ')}`)
  console.log('P7b opening recovery contract passed: genesis recovery and readable transient read failures resume without duplicate facts.')
} finally {
  await browser.close()
}
