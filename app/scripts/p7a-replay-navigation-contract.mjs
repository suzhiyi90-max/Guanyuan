import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5199'
const out = process.env.P7A_REPLAY_OUT ?? `${process.env.TEMP ?? '/tmp'}/guanyuan-p7a-replay-navigation`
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
    events = dispatchExamCommand(events, { kind: 'waiting.day.spent', schedule: 'company' }).events
    events = dispatchExamCommand(events, { kind: 'branch.confirmed', branch: 'retry', confirmed: true }).events
    events = dispatchExamCommand(events, { kind: 'followup.completed' }).events
    events = dispatchExamCommand(events, { kind: 'npc.acted' }).events
    events = dispatchExamCommand(events, { kind: 'quiet.period' }).events
    events = dispatchExamCommand(events, { kind: 'letter.sent', topic: 'plans' }).events
    events = dispatchExamCommand(events, { kind: 'letter.waited' }).events
    localStorage.setItem(key, serializeExamEvents(events))
  }, storageKey)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: 'P7a 科举空白开局 · provisional' }).click()
  await page.locator('.exam-replay').waitFor({ state: 'visible' })
  assert(await page.locator('#exam-replay-list > li').count() === 11, 'replay did not list the validated event stream')

  await page.locator('#exam-event-11').click()
  assert((await page.locator('.exam-replay-detail').innerText()).includes('尚未拆读'), 'unread delivery detail missing')
  assert(!(await page.locator('.exam-replay-detail').innerText()).includes('旧卷与评点已收'), 'historical unread event leaked the reply')

  await page.getByRole('button', { name: '拆读回信' }).click()
  await page.locator('.exam-letter.is-read').waitFor({ state: 'visible' })
  await page.locator('#exam-event-11').click()
  assert(!(await page.locator('.exam-replay-detail').innerText()).includes('旧卷与评点已收'), 'reading later changed the historical unread projection')
  await page.locator('#exam-event-12').click()
  assert((await page.locator('.exam-replay-detail').innerText()).includes('旧卷与评点已收'), 'read event detail missing after letter.read')

  await page.locator('.exam-replay-filters').getByRole('button', { name: /往来与回访/ }).click()
  assert(await page.locator('#exam-replay-list > li').count() === 5, 'aftermath filter did not isolate relationship and letter events')
  await page.locator('.exam-replay-filters').getByRole('button', { name: /计划与封卷/ }).click()
  assert(await page.locator('#exam-replay-list > li').count() === 0, 'empty replay filter should not invent events')
  assert((await page.locator('.exam-replay-body').innerText()).includes('这一组尚无事件'), 'empty replay filter message missing')
  await page.locator('.exam-replay-filters').getByRole('button', { name: /全部/ }).click()

  const eventCountBefore = await page.locator('.exam-save-state').innerText()
  await page.getByRole('button', { name: '第一阶段复盘', exact: true }).click()
  await page.locator('.exam-recap').waitFor({ state: 'visible' })
  await page.getByRole('button', { name: '回查事件 8' }).click()
  await page.locator('.exam-recap').waitFor({ state: 'detached' })
  await page.waitForFunction(() => document.querySelector('#exam-event-8') === document.activeElement)
  assert(await page.locator('#exam-event-8').getAttribute('aria-pressed') === 'true', 'recap deep link did not select the source event')
  assert((await page.locator('.exam-replay-detail').innerText()).includes('关系后续日 · 同年回话'), 'recap deep link did not open the source event detail')
  assert((await page.locator('.exam-save-state').innerText()) === eventCountBefore, 'replay navigation changed the event stream')

  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 900 })
    await page.locator('.exam-replay').scrollIntoViewIfNeeded()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    assert(!overflow, `replay navigation horizontal overflow at ${width}px`)
    await page.screenshot({ path: `${out}/p7a-replay-${width}.png`, fullPage: true })
  }

  console.log('P7a replay navigation contract PASS')
} finally {
  await browser.close()
}
