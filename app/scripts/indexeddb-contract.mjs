import { chromium } from 'playwright'

// §5.4：IndexedDB 仓储专项契约浏览器真跑（独立于 smoke 的专项 CI 步）。
// 依赖已启动的 vite dev server（GUANYUAN_URL）；契约函数任一失败即 throw。
const BASE = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5199'
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage()
let passed
try {
  await page.goto(BASE, { waitUntil: 'domcontentloaded' })
  passed = await page.evaluate(async () => {
    const module = await import('/src/persistence/indexeddb-save-repository-contract-test.ts')
    return module.runIndexedDbSaveRepositoryContractTests()
  })
} catch (err) {
  console.error(`IndexedDB browser contracts FAILED: ${err.message}`)
  await browser.close()
  process.exit(1)
}
await browser.close()
if (passed.length !== 32) {
  console.error(`IndexedDB browser contracts ${passed.length}/32 (expected 32)`)
  process.exit(1)
}
console.log(`IndexedDB browser contracts ${passed.length}/32 PASS`)