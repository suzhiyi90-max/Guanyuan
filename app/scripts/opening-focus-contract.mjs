/**
 * FE-236 定向契约：主壳揭示后焦点必须落在主导航，不得留在 body。
 * 两条真实用户路径：
 * A. 首次立志开局：立志纸卸载（含退场动画）后，焦点落在主导航当前页按钮。
 * B. 刷新恢复进档：已立志世界重新载入后，焦点同样落在主导航。
 * 只移动 DOM 焦点，不触发点击、不改任何回调与判定。
 */
import { chromium } from 'playwright'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5500'
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' })
const errors = []
page.on('pageerror', error => errors.push(error.message))
const assert = (condition, message) => { if (!condition) throw new Error(message) }

const focusInMainNav = () => page.evaluate(() => {
  const nav = document.querySelector('.main-nav')
  const active = document.activeElement
  return { inNav: !!nav && nav.contains(active), isBody: active === document.body, tag: active?.tagName, cls: (active?.className || '').toString().slice(0, 24) }
})

try {
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.locator('.goal-card').first().waitFor({ state: 'visible' })
  await page.locator('.goal-card').first().click()
  await page.locator('.start-button').click()
  await page.locator('.prologue').waitFor({ state: 'detached', timeout: 30000 })
  await page.waitForFunction(() => {
    const nav = document.querySelector('.main-nav')
    return Boolean(nav && nav.contains(document.activeElement))
  }, null, { timeout: 9000 })
  const afterStart = await focusInMainNav()
  assert(afterStart.inNav && !afterStart.isBody, `开局后焦点应落在主导航: ${JSON.stringify(afterStart)}`)

  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.locator('.main-nav').waitFor({ state: 'visible', timeout: 15000 })
  await page.waitForFunction(() => {
    const nav = document.querySelector('.main-nav')
    return Boolean(nav && nav.contains(document.activeElement))
  }, null, { timeout: 9000 })
  const afterReload = await focusInMainNav()
  assert(afterReload.inNav && !afterReload.isBody, `恢复进档后焦点应落在主导航: ${JSON.stringify(afterReload)}`)

  assert(errors.length === 0, `页面运行错误: ${errors.join(' | ')}`)
  console.log('Opening focus contract: passed')
} finally {
  await browser.close()
}
