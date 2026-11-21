import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

// 200% 浏览器页面缩放的等效 CSS 视口：1440→720、1024→512。
// 依赖已启动的 vite dev server；只测既有页面，不注入字号或改写产品 DOM。
const BASE = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5199'
const OUT = process.env.TEXT_ZOOM_OUT ?? `${process.env.TEMP ?? '/tmp'}/guanyuan-text-zoom`
mkdirSync(OUT, { recursive: true })

const surfaces = [
  ['prologue', '立志'],
  ['today', '今日案头'],
  ['affairs', '事务盘'],
  ['people', '人情'],
  ['ledger', '账房'],
  ['cases', '案卷'],
  ['life', '生活'],
]
const results = []
const check = (name, ok, detail = '') => {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({
  viewport: { width: 720, height: 900 },
  reducedMotion: 'reduce',
})
page.setDefaultTimeout(8000)

async function ready(selector) {
  await page.locator(selector).first().waitFor({ state: 'visible' })
  await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  })
}

async function inspect(width, id, label) {
  const selector = id === 'prologue' ? '.prologue' : id === 'today' ? '.scene-panel' : id === 'cases' ? '.document-sheet' : '.content-section'
  await ready(selector)
  const evidence = await page.evaluate(() => {
    const clipped = []
    for (const el of document.querySelectorAll('body *')) {
      const style = getComputedStyle(el)
      const rect = el.getBoundingClientRect()
      if (style.display === 'none' || style.visibility === 'hidden' || rect.width < 2 || rect.height < 2) continue
      const directText = Array.from(el.childNodes).some(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim())
      if (!directText) continue
      const x = el.scrollWidth - el.clientWidth
      const y = el.scrollHeight - el.clientHeight
      const hiddenX = x > 1 && ['hidden', 'clip'].includes(style.overflowX)
      const hiddenY = y > 1 && ['hidden', 'clip'].includes(style.overflowY)
      if (!hiddenX && !hiddenY) continue
      clipped.push({
        element: `${el.tagName.toLowerCase()}.${Array.from(el.classList).join('.')}`,
        text: el.textContent.trim().replace(/\s+/g, ' ').slice(0, 60),
        x,
        y,
      })
    }
    return {
      clientWidth: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
      clipped,
    }
  })
  const ok = evidence.clientWidth === width && evidence.scrollWidth <= width + 1 && evidence.clipped.length === 0
  check(`200% ${width}px ${label}无横向溢出或文本裁切`, ok, JSON.stringify(evidence))
  await page.screenshot({ path: `${OUT}/${id}-${width}.png`, fullPage: true, animations: 'disabled' })
}

try {
  for (const width of [720, 512]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto(BASE, { waitUntil: 'domcontentloaded' })
    await page.evaluate(() => {
      localStorage.clear()
      return new Promise(resolve => {
        const request = indexedDB.deleteDatabase('guanyuan-world-saves')
        request.onsuccess = request.onerror = request.onblocked = () => resolve(true)
      })
    })
    await page.reload({ waitUntil: 'domcontentloaded' })

    for (const [id, label] of surfaces) {
      if (id === 'today') {
        await page.locator('.goal-card').first().click()
        await page.locator('button:has-text("以此立志，进入第一日")').click()
      } else if (!['prologue', 'today', 'cases'].includes(id)) {
        const navLabel = { affairs: '事务', people: '人情', ledger: '账房', life: '生活' }[id]
        await page.locator(`.main-nav button:has-text("${navLabel}")`).click()
        await page.locator(`.main-nav button:has-text("${navLabel}")[aria-current="page"]`).waitFor({ state: 'visible' })
      } else if (id === 'cases') {
        await page.locator('.main-nav button:has-text("案卷")').click()
      }
      await inspect(width, id, label)
      if (id === 'cases') await page.locator('.document-close').click()
    }
  }
} catch (error) {
  check('200% 浏览器契约执行完成', false, error.message)
}

await browser.close()
const passed = results.filter(result => result.ok).length
const expected = surfaces.length * 2
console.log(`Text zoom contracts ${passed}/${expected}${passed === expected && results.length === expected ? ' PASS' : ' FAIL'}`)
if (passed !== expected || results.length !== expected) process.exit(1)
