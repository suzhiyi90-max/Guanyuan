import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5199'
const out = process.env.P7A_KEYBOARD_OUT ?? `${process.env.TEMP ?? '/tmp'}/guanyuan-p7a-replay-keyboard`
const storageKey = 'guanyuan.exam-preview.v1'
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })

const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}

try {
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.evaluate(async key => {
    const { dispatchExamCommand, serializeExamEvents } = await import('/src/game/imperial-exam-preview.ts')
    let events = dispatchExamCommand([], { kind: 'preview.started' }).events
    events = dispatchExamCommand(events, { kind: 'life.prepared' }).events
    events = dispatchExamCommand(events, { kind: 'registration.submitted' }).events
    events = dispatchExamCommand(events, { kind: 'exam.sat' }).events
    events = dispatchExamCommand(events, { kind: 'waiting.day.spent', schedule: 'review' }).events
    events = dispatchExamCommand(events, { kind: 'branch.confirmed', branch: 'retry', confirmed: true }).events
    events = dispatchExamCommand(events, { kind: 'followup.completed' }).events
    localStorage.setItem(key, serializeExamEvents(events))
  }, storageKey)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: 'P7a 科举空白开局 · provisional' }).click()
  await page.locator('.exam-replay').waitFor({ state: 'visible' })
  assert(await page.locator('#exam-replay-list button[tabindex="0"]').count() === 1, 'replay list does not use a single Tab stop')

  await page.locator('#exam-event-1').focus()
  await page.keyboard.press('ArrowDown')
  await page.waitForFunction(() => document.activeElement?.id === 'exam-event-2')
  assert(await page.locator('#exam-event-2').getAttribute('aria-pressed') === 'true', 'ArrowDown did not select the next event')
  assert((await page.locator('.exam-replay-detail').innerText()).includes('生活准备入卷'), 'ArrowDown did not update the detail projection')
  await page.keyboard.press('End')
  await page.waitForFunction(() => document.activeElement?.id === 'exam-event-7')
  await page.keyboard.press('Home')
  await page.waitForFunction(() => document.activeElement?.id === 'exam-event-1')

  await page.locator('.exam-replay-filters').getByRole('button', { name: /分支与关系/ }).click()
  assert(await page.locator('#exam-replay-list > li').count() === 2, 'branch filter did not isolate two events')
  await page.locator('#exam-event-6').focus()
  await page.keyboard.press('ArrowDown')
  await page.waitForFunction(() => document.activeElement?.id === 'exam-event-7')
  assert((await page.locator('.exam-replay-detail').innerText()).includes('完成分支后续行动'), 'filtered ArrowDown did not update the detail projection')
  await page.getByRole('button', { name: '上一条' }).click()
  assert(await page.locator('#exam-event-6').getAttribute('aria-pressed') === 'true', 'detail previous button did not select the previous event')
  await page.getByRole('button', { name: '下一条' }).click()
  assert(await page.locator('#exam-event-7').getAttribute('aria-pressed') === 'true', 'detail next button did not select the next event')

  const eventCountBefore = await page.locator('.exam-save-state').innerText()
  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 900 })
    await page.locator('.exam-replay').scrollIntoViewIfNeeded()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    assert(!overflow, `replay keyboard navigation horizontal overflow at ${width}px`)
    await page.screenshot({ path: `${out}/p7a-replay-keyboard-${width}.png`, fullPage: true })
  }
  assert((await page.locator('.exam-save-state').innerText()) === eventCountBefore, 'keyboard replay navigation changed the event stream')

  console.log('P7a replay keyboard contract PASS')
} finally {
  await browser.close()
}
