import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5199'
const out = process.env.STARTUP_GATE_OUT ?? `${process.env.TEMP ?? '/tmp'}/guanyuan-startup-gate`
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })

const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}

const seedBrokenWorld = async (worldId = 'world:startup-gate-broken') => {
  await page.evaluate(async id => {
    const checksum = `sha256:${'0'.repeat(64)}`
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('guanyuan-world-saves', 1)
      request.onupgradeneeded = () => {
        const database = request.result
        if (!database.objectStoreNames.contains('worlds')) database.createObjectStore('worlds', { keyPath: 'worldId' })
        if (!database.objectStoreNames.contains('packages')) {
          const store = database.createObjectStore('packages', { keyPath: 'key' })
          store.createIndex('worldId', 'worldId', { unique: false })
        }
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    await new Promise((resolve, reject) => {
      const tx = db.transaction('worlds', 'readwrite')
      tx.objectStore('worlds').put({
        worldId: id,
        latestPackageKey: `${id}::${checksum}`,
        streamHead: { kind: 'genesis', seq: 0 },
        savedAt: '2026-11-30T00:00:00.000Z',
        packageKind: 'full',
        checksum,
      })
      tx.oncomplete = resolve
      tx.onerror = () => reject(tx.error)
    })
    db.close()
  }, worldId)
}

const brokenWorldCount = async () => page.evaluate(async () => {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('guanyuan-world-saves', 1)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  const count = await new Promise((resolve, reject) => {
    const request = db.transaction('worlds', 'readonly').objectStore('worlds').count()
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  db.close()
  return count
})

try {
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.locator('.main-nav').waitFor({ state: 'visible' })
  await seedBrokenWorld()
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.locator('.runtime-startup-state h1').filter({ hasText: '旧卷暂不能开启' }).waitFor({ state: 'visible' })
  assert((await page.locator('.runtime-startup-diagnostics').innerText()).includes('save-repository-record-corrupt'), 'raw startup issue summary missing')
  const firstCheck = await page.locator('.runtime-startup-diagnostics > div').first().innerText()
  assert(!firstCheck.includes('尚未记录'), 'last checked time missing on initial error')

  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 900 })
    await page.locator('.runtime-startup-paper').scrollIntoViewIfNeeded()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    assert(!overflow, `startup error horizontal overflow at ${width}px`)
    await page.screenshot({ path: `${out}/runtime-startup-error-${width}.png`, fullPage: true })
  }
  await page.setViewportSize({ width: 1440, height: 1000 })

  await page.getByRole('button', { name: '重新检阅' }).click()
  const retrying = page.getByRole('button', { name: '正在重检旧卷…' })
  await retrying.waitFor({ state: 'visible' })
  assert(await retrying.isDisabled(), 'retry button is not disabled during the visible retry frame')
  await page.locator('.runtime-startup-state h1').filter({ hasText: '旧卷暂不能开启' }).waitFor({ state: 'visible' })
  const secondCheck = await page.locator('.runtime-startup-diagnostics > div').first().innerText()
  assert(secondCheck !== firstCheck, 'retry did not refresh the last checked time')

  await page.getByRole('button', { name: '旧卷清单 / 删除' }).click()
  await page.locator('#runtime-startup-library-title').waitFor({ state: 'visible' })
  await page.locator('.runtime-startup-world-list > li').waitFor({ state: 'visible' })
  await page.locator('.runtime-startup-world-list').getByRole('button', { name: '删除' }).click()
  await page.locator('.runtime-startup-delete-confirm').waitFor({ state: 'visible' })
  await page.getByRole('button', { name: '确认删除' }).click()
  await page.getByText('本机没有可列出的旧卷。损坏索引仍可能需要清理后重试。').waitFor({ state: 'visible' })
  assert(await brokenWorldCount() === 0, 'explicit delete did not remove the broken world row')

  await seedBrokenWorld('world:startup-gate-preserved')
  await page.getByRole('button', { name: '不带旧卷新开一局' }).click()
  await page.locator('.main-nav').waitFor({ state: 'visible' })
  assert((await page.locator('.date-block span').innerText()) === '第一日', 'fresh start did not create a new day-one session')
  assert(await brokenWorldCount() === 1, 'fresh start silently deleted the preserved broken world')

  console.log('Runtime startup gate contract PASS')
} finally {
  await browser.close()
}
