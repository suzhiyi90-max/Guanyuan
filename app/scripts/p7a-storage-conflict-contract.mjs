import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5199'
const out = process.env.P7A_CONFLICT_OUT ?? `${process.env.TEMP ?? '/tmp'}/guanyuan-p7a-storage-conflict`
const storageKey = 'guanyuan.exam-preview.v1'
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
const first = await context.newPage()
const second = await context.newPage()

const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}

const openPreview = async page => {
  await page.getByRole('button', { name: 'P7a 科举空白开局 · provisional' }).click()
  await page.locator('.exam-preview-paper').waitFor({ state: 'visible' })
}

try {
  await first.goto(base, { waitUntil: 'domcontentloaded' })
  await first.evaluate(key => localStorage.removeItem(key), storageKey)
  await first.reload({ waitUntil: 'domcontentloaded' })
  await second.goto(base, { waitUntil: 'domcontentloaded' })
  await second.reload({ waitUntil: 'domcontentloaded' })
  await openPreview(first)
  await openPreview(second)

  await first.getByRole('button', { name: '开启空白预览档' }).click()
  await second.reload({ waitUntil: 'domcontentloaded' })
  await openPreview(second)
  await second.getByRole('button', { name: '备好笔墨与盘缠' }).click()
  await first.locator('.exam-storage-conflict').waitFor({ state: 'visible' })
  assert((await first.locator('.exam-storage-conflict').innerText()).includes('世界第 1 日 · 准备完成'), 'external change summary missing')
  assert((await first.locator('.exam-save-state').innerText()).includes('1 条'), 'external change silently replaced the current event stream')
  await first.getByRole('button', { name: '让 NPC 自主一步' }).click()
  await first.locator('.exam-feedback.is-rejected').filter({ hasText: '请先选择载入那一边' }).waitFor({ state: 'visible' })
  assert((await first.locator('.exam-feedback').innerText()).includes('请先选择载入那一边'), 'current command was not blocked by the storage conflict')
  assert((await first.locator('.exam-save-state').innerText()).includes('1 条'), 'blocked command appended an event')

  for (const width of [1440, 720, 512]) {
    await first.setViewportSize({ width, height: width === 1440 ? 1000 : 900 })
    await first.locator('.exam-storage-conflict').scrollIntoViewIfNeeded()
    const overflow = await first.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    assert(!overflow, `storage conflict horizontal overflow at ${width}px`)
    await first.screenshot({ path: `${out}/p7a-storage-conflict-${width}.png`, fullPage: true })
  }
  await first.setViewportSize({ width: 1440, height: 1000 })

  await first.getByRole('button', { name: '载入那一边' }).click()
  await first.getByRole('button', { name: '确认载入' }).click()
  await first.locator('.exam-stage').filter({ hasText: '资格校验，不预写结果。' }).waitFor({ state: 'visible' })
  assert((await first.locator('.exam-save-state').innerText()).includes('2 条'), 'load-external did not adopt the other tab event stream')

  await first.getByRole('button', { name: '提交报名资格' }).click()
  await second.locator('.exam-storage-conflict').waitFor({ state: 'visible' })
  await second.getByRole('button', { name: '保留当前并覆盖' }).click()
  await second.getByRole('button', { name: '确认覆盖' }).click()
  await first.locator('.exam-storage-conflict').waitFor({ state: 'visible' })
  assert((await first.locator('.exam-storage-conflict').innerText()).includes('2 条事件'), 'overwrite did not publish the retained event stream to the other tab')
  await first.getByRole('button', { name: '载入那一边' }).click()
  await first.getByRole('button', { name: '确认载入' }).click()
  await first.locator('.exam-stage').filter({ hasText: '资格校验，不预写结果。' }).waitFor({ state: 'visible' })
  const stored = await first.evaluate(key => JSON.parse(localStorage.getItem(key) ?? '[]'), storageKey)
  assert(stored.length === 2 && stored[1].kind === 'life.prepared', 'tabs did not converge on the explicitly retained event stream')

  console.log('P7a storage conflict contract PASS')
} finally {
  await browser.close()
}
