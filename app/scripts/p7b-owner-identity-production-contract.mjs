import { chromium } from 'playwright'

const base = process.env.GUANYUAN_URL
const enabled = process.env.P7B_OWNER_ENABLED === 'true'
const assert = (condition, message) => { if (!condition) throw new Error(message) }
assert(base, 'GUANYUAN_URL is required')

const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
const page = await context.newPage()
const errors = []
page.on('pageerror', error => errors.push(error.message))
const storageKey = 'guanyuan:w6:local-owner:v1'

try {
  await page.goto(base, { waitUntil: 'networkidle' })
  await page.evaluate(() => {
    localStorage.setItem('guanyuan.save.v1', 'legacy-sentinel')
    localStorage.removeItem('guanyuan:w6:local-owner:v1')
  })
  await page.reload({ waitUntil: 'networkidle' })
  await page.getByRole('button', { name: 'P7b 嘉靖二年·沛县 · 正式开局', exact: true }).click()
  await page.locator('#p7b-opening-title').waitFor({ state: 'visible' })
  assert(errors.length === 0, `production page errors: ${errors.join('; ')}`)

  if (!enabled) {
    await page.getByRole('alert').filter({ hasText: 'local-owner-identity-disabled' }).waitFor({ state: 'visible' })
    assert(await page.getByLabel('玩家姓名').count() === 0, 'disabled production exposed the creation form')
    const state = await page.evaluate(key => ({
      owner: localStorage.getItem(key),
      save: localStorage.getItem('guanyuan.save.v1'),
    }), storageKey)
    assert(state.owner === null, 'disabled production allocated a fallback OwnerId')
    assert(state.save === 'legacy-sentinel', 'disabled production touched the legacy save key')
    console.log('P7b production default-off: passed')
  } else {
    await page.getByLabel('玩家姓名').waitFor({ state: 'visible' })
    await page.getByLabel('玩家姓名').fill('陈生')
    await page.getByRole('button', { name: '建立正式开局卷', exact: true }).click()
    const receipt = page.locator('.p7b-opening-receipt')
    await receipt.waitFor({ state: 'visible' })
    const worldId = await receipt.getAttribute('data-world-id')
    assert(worldId?.startsWith('world:w6:'), 'enabled production did not create a canonical world')
    const first = await page.evaluate(key => ({
      owner: localStorage.getItem(key),
      save: localStorage.getItem('guanyuan.save.v1'),
    }), storageKey)
    assert(/^owner:local:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(first.owner ?? ''), 'enabled production OwnerId format mismatch')
    assert(first.save === 'legacy-sentinel', 'enabled production touched the legacy save key')

    await page.reload({ waitUntil: 'networkidle' })
    await page.getByRole('button', { name: 'P7b 嘉靖二年·沛县 · 正式开局', exact: true }).click()
    await page.locator('.p7b-opening-receipt').waitFor({ state: 'visible' })
    const restored = await page.evaluate(key => ({
      owner: localStorage.getItem(key),
      save: localStorage.getItem('guanyuan.save.v1'),
      worldId: document.querySelector('.p7b-opening-receipt')?.getAttribute('data-world-id'),
    }), storageKey)
    assert(restored.owner === first.owner, 'enabled production OwnerId changed after restart')
    assert(restored.worldId === worldId, 'enabled production opening did not restore the same world')
    assert(restored.save === 'legacy-sentinel', 'restore touched the legacy save key')
    assert(errors.length === 0, `production page errors: ${errors.join('; ')}`)
    console.log('P7b production explicit-on create and restart: passed')
  }
} finally {
  await browser.close()
}
