import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5199'
const out = process.env.P7A_NARRATION_OUT ?? `${process.env.TEMP ?? '/tmp'}/guanyuan-p7a-ai-narration`
const storageKey = 'guanyuan.exam-preview.v1'
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
let candidateRaw = '{"sourceSeq":11,"lens":"事实"}'

const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}

await page.route('**/chat/completions', async route => {
  const payload = { choices: [{ delta: { content: candidateRaw } }] }
  await route.fulfill({
    status: 200,
    contentType: 'text/event-stream',
    body: `data: ${JSON.stringify(payload)}\n\ndata: [DONE]\n\n`,
  })
})

try {
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.evaluate(async ({ key, narrativeKey, secretKey }) => {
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
    events = dispatchExamCommand(events, { kind: 'ai.toggled', enabled: true }).events
    localStorage.setItem(key, serializeExamEvents(events))
    localStorage.setItem(narrativeKey, JSON.stringify({
      installId: 'test-install', enabled: true, activeId: 'pf-test',
      profiles: [{ id: 'pf-test', label: '测试笔', family: 'openai-compat', baseURL: 'https://mock.local/v1', model: 'mock-model', tier: 'daily' }],
      events: [], summary: [], usage: [], cache: {},
    }))
    localStorage.setItem(secretKey, JSON.stringify({ 'pf-test': 'sk-test-not-a-real-key' }))
  }, { key: storageKey, narrativeKey: 'guanyuan.narrative.v1', secretKey: 'guanyuan.narrative.secret.v1' })
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: 'P7a 科举空白开局 · provisional' }).click()
  await page.locator('.exam-narration').waitFor({ state: 'visible' })
  const eventCountBefore = await page.locator('.exam-save-state').innerText()
  await page.getByRole('button', { name: '候一段旁白' }).click()
  await page.locator('.exam-narration-source').waitFor({ state: 'visible' })
  assert((await page.locator('.narration-body').innerText()).includes('尚未拆读'), 'accepted AI selection did not render the source event detail')
  assert(!(await page.locator('.narration-body').innerText()).includes('旧卷与评点已收'), 'AI narration leaked an unread reply')
  assert((await page.locator('.exam-save-state').innerText()) === eventCountBefore, 'AI narration appended a world event')
  await page.getByRole('button', { name: '回查原事件' }).click()
  await page.waitForFunction(() => document.querySelector('#exam-event-11') === document.activeElement)
  assert(!(await page.locator('.exam-replay-detail').innerText()).includes('旧卷与评点已收'), 'AI narration source link lost the historical unread boundary')

  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 900 })
    await page.locator('.exam-narration').scrollIntoViewIfNeeded()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    assert(!overflow, `AI narration horizontal overflow at ${width}px`)
    await page.screenshot({ path: `${out}/p7a-ai-narration-${width}.png`, fullPage: true })
  }
  await page.setViewportSize({ width: 1440, height: 1000 })

  candidateRaw = '{"sourceSeq":999,"lens":"事实"}'
  await page.getByRole('button', { name: '候一段旁白' }).click()
  await page.locator('.narration-quiet').waitFor({ state: 'visible' })
  assert((await page.locator('.narration-quiet').innerText()).includes('未能成卷'), 'invalid AI candidate did not fall back quietly')
  assert(await page.locator('.exam-narration-source').count() === 0, 'invalid AI candidate rendered a narration')
  assert((await page.locator('.exam-save-state').innerText()) === eventCountBefore, 'invalid AI candidate changed the event stream')

  console.log('P7a read-only AI narration contract PASS')
} finally {
  await browser.close()
}
