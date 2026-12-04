/**
 * 未入卷批语的离开保护：真实立卷、签发、返回续写与明确舍弃。
 * 不注入 GameState，不新增事件；guanyuan.save.v1 只作 sentinel。
 */
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5574'
const out = process.env.P7B_DRAFT_LEAVE_OUT ?? `${process.env.TEMP ?? '/tmp'}/guanyuan-p7b-draft-leave`
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' })
const page = await context.newPage()
const pageErrors = []
page.on('pageerror', error => pageErrors.push(error.message))
const assert = (condition, message) => { if (!condition) throw new Error(message) }

const ledgerCount = worldId => page.evaluate(async id => {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('guanyuan-w6-runtime', 1)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('indexeddb-open-failed'))
  })
  const count = await new Promise((resolve, reject) => {
    const transaction = db.transaction('worldEvents', 'readonly')
    const request = transaction.objectStore('worldEvents').index('worldId').count(id)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('indexeddb-count-failed'))
  })
  db.close()
  return count
}, worldId)

const startGame = async () => {
  await page.locator('.goal-card').first().click()
  await page.locator('.start-button').click()
  await page.locator('.prologue').waitFor({ state: 'detached' })
  await page.locator('.today-aside').waitFor({ state: 'visible' })
}

const openFormalFromSave = async () => {
  await page.locator('.goal-seal').click()
  await page.locator('.save-folio').waitFor({ state: 'visible' })
  await page.locator('.save-folio-head').click()
  await page.locator('.save-folio-formal').waitFor({ state: 'visible' })
  await page.getByRole('button', { name: /P7b 嘉靖二年·沛县 · 正式开局/ }).click()
  await page.locator('.p7b-opening-paper').waitFor({ state: 'visible', timeout: 30000 })
}

try {
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.locator('.prologue').waitFor({ state: 'visible' })
  await page.evaluate(() => localStorage.setItem('guanyuan.save.v1', 'draft-leave-sentinel'))
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.locator('.prologue').waitFor({ state: 'visible' })
  await startGame()
  await openFormalFromSave()
  await page.locator('#p7b-player-name').fill('陈生')
  await page.getByRole('button', { name: '建立正式开局卷' }).click()
  const receipt = page.locator('.p7b-opening-receipt')
  await receipt.waitFor({ state: 'visible', timeout: 30000 })
  const worldId = await receipt.getAttribute('data-world-id')
  assert(Boolean(worldId), '正式回执缺 worldId')

  await page.locator('[data-issue-document="chengwen"]').click()
  const note = page.locator('[data-document-note]')
  await note.waitFor({ state: 'visible', timeout: 25000 })
  const beforeLeave = await ledgerCount(worldId)
  const draft = '东堤夫料仍须再核'
  await note.fill(draft)
  await page.getByRole('button', { name: '收起正式开局卷' }).click()
  const review = page.locator('[data-leave-review]')
  await review.waitFor({ state: 'visible', timeout: 5000 })
  assert(await page.locator('.p7b-opening-paper').isVisible(), '离开复核不应先卸载正式卷')
  assert((await review.innerText()).includes(draft), '离开复核未展示将舍弃的批语')
  await page.locator('[data-leave-cancel]').click()
  await review.waitFor({ state: 'detached' })
  assert(await note.inputValue() === draft, '返回续写后批语丢失')
  await page.waitForFunction(() => document.activeElement?.hasAttribute('data-document-note'), null, { timeout: 5000 })

  await note.focus()
  await page.keyboard.press('Escape')
  await review.waitFor({ state: 'visible', timeout: 5000 })
  await page.locator('[data-leave-confirm]').click()
  await page.locator('.p7b-opening-paper').waitFor({ state: 'detached' })
  assert(await ledgerCount(worldId) === beforeLeave, '舍弃批语并离开时不得追加事件')
  await openFormalFromSave()
  assert(await page.locator('[data-document-note]').inputValue() === '', '已舍弃草稿不应在重开后恢复')
  assert(await ledgerCount(worldId) === beforeLeave, '重新检阅不得补写或修复账本')
  const sentinel = await page.evaluate(() => localStorage.getItem('guanyuan.save.v1'))
  assert(sentinel === 'draft-leave-sentinel', `guanyuan.save.v1 被改写: ${sentinel}`)
  assert(pageErrors.length === 0, `浏览器运行时异常: ${pageErrors.join('; ')}`)
  console.log(`P7b draft leave contract: passed (cancel restores focus, discard zero-write, reopen blank, ledger=${beforeLeave})`)
} finally {
  await browser.close()
}
