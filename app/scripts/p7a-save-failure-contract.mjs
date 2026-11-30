import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5199'
const out = process.env.P7A_SAVE_FAILURE_OUT ?? `${process.env.TEMP ?? '/tmp'}/guanyuan-p7a-save-failure`
const storageKey = 'guanyuan.exam-preview.v1'
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })

const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}

await page.addInitScript(key => {
  const originalSet = Storage.prototype.setItem
  Storage.prototype.setItem = function (itemKey, value) {
    if (itemKey === key && window.__failNextPreviewSave) {
      window.__failNextPreviewSave = false
      throw new DOMException('quota', 'QuotaExceededError')
    }
    return originalSet.call(this, itemKey, value)
  }
  window.__failNextPreviewSave = true
}, storageKey)

try {
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.evaluate(key => localStorage.removeItem(key), storageKey)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: 'P7a 科举空白开局 · provisional' }).click()
  await page.getByRole('button', { name: '开启空白预览档' }).click()
  await page.locator('.exam-save-state[data-save-status="error"]').waitFor({ state: 'visible' })
  assert((await page.locator('.exam-save-state').innerText()).includes('尚未写入'), 'save failure is not reflected in the toolbar')
  assert((await page.locator('.exam-save-state').innerText()).includes('1 条仅在当前页'), 'unsaved event count missing')
  assert((await page.evaluate(key => localStorage.getItem(key), storageKey)) === null, 'failed save unexpectedly persisted the event stream')
  const beforeUnloadPrevented = await page.evaluate(() => {
    const event = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(event)
    return event.defaultPrevented
  })
  assert(beforeUnloadPrevented, 'unsaved preview does not warn before leaving')

  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 900 })
    await page.locator('.exam-preview-toolbar').scrollIntoViewIfNeeded()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    assert(!overflow, `save failure state horizontal overflow at ${width}px`)
    await page.screenshot({ path: `${out}/p7a-save-failure-${width}.png`, fullPage: true })
  }
  await page.setViewportSize({ width: 1440, height: 1000 })

  await page.evaluate(() => { window.__failNextPreviewSave = true })
  await page.getByRole('button', { name: '重试保存' }).click()
  assert(await page.locator('.exam-save-state').getAttribute('data-save-status') === 'error', 'failed retry incorrectly reported success')
  await page.getByRole('button', { name: '重试保存' }).click()
  await page.locator('.exam-save-state[data-save-status="saved"]').waitFor({ state: 'visible' })
  const stored = await page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? '[]'), storageKey)
  assert(stored.length === 1 && stored[0].kind === 'preview.started', 'successful retry did not persist the current event stream')
  assert((await page.locator('.exam-save-state').innerText()).includes('事件流已存本机 · 1 条'), 'successful retry did not restore the saved label')

  console.log('P7a save failure contract PASS')
} finally {
  await browser.close()
}
