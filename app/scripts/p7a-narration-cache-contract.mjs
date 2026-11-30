import { chromium } from 'playwright'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5199'
const storageKey = 'guanyuan.exam-preview.v1'
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
let requests = 0

const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}

await page.route('**/chat/completions', async route => {
  requests += 1
  const payload = { choices: [{ delta: { content: '{"sourceSeq":1,"lens":"事实"}' } }] }
  await route.fulfill({ status: 200, contentType: 'text/event-stream', body: `data: ${JSON.stringify(payload)}\n\ndata: [DONE]\n\n` })
})

try {
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.evaluate(async ({ key, narrativeKey, secretKey }) => {
    const { dispatchExamCommand, serializeExamEvents } = await import('/src/game/imperial-exam-preview.ts')
    let events = dispatchExamCommand([], { kind: 'preview.started' }).events
    events = dispatchExamCommand(events, { kind: 'ai.toggled', enabled: true }).events
    localStorage.setItem(key, serializeExamEvents(events))
    localStorage.setItem(narrativeKey, JSON.stringify({
      installId: 'cache-test', enabled: true, activeId: 'pf-cache',
      profiles: [{ id: 'pf-cache', label: '缓存测试', family: 'openai-compat', baseURL: 'https://mock.local/v1', model: 'mock-model', tier: 'daily' }],
      events: [], summary: [], usage: [], cache: {},
    }))
    localStorage.setItem(secretKey, JSON.stringify({ 'pf-cache': 'sk-test-not-a-real-key' }))
  }, { key: storageKey, narrativeKey: 'guanyuan.narrative.v1', secretKey: 'guanyuan.narrative.secret.v1' })
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: 'P7a 科举空白开局 · provisional' }).click()
  await page.locator('.exam-narration').waitFor({ state: 'visible' })
  const eventCountBefore = await page.locator('.exam-save-state').innerText()

  await page.getByRole('button', { name: '候一段旁白' }).click()
  await page.locator('.exam-narration-source').waitFor({ state: 'visible' })
  assert(requests === 1, 'first narration did not make exactly one provider request')
  assert(!(await page.locator('.narration-elapsed').innerText()).includes('旧稿重放'), 'first narration incorrectly reported a cache hit')

  await page.getByRole('button', { name: '候一段旁白' }).click()
  await page.locator('.exam-narration-source').waitFor({ state: 'visible' })
  await page.locator('.narration-elapsed').filter({ hasText: '旧稿重放 · 不计费' }).waitFor({ state: 'visible' })
  assert(requests === 1, 'same-context narration made a second provider request')
  assert((await page.locator('.exam-save-state').innerText()) === eventCountBefore, 'cached narration changed the event stream')

  console.log('P7a narration cache contract PASS')
} finally {
  await browser.close()
}
