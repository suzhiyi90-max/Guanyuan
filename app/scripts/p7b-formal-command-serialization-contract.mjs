/**
 * P7b 正式卷同会话写命令串行化定向契约。
 *
 * 两条真实用户路径：
 * A. 同一拍提交「签详文＋据实报部」：两条合法意图都入卷，不按陈旧 head 冲突。
 * B. 同一拍提交「出示＋入下一时」：文书版本与世界时都前进，账本只加两件。
 * C. 另一标签持 seq 2 旧视图，在 A/B 后重复报部：拒绝后只读回收到 seq 6，
 *    不重复写入，并显示可读归因；同 head 的非法动作不伪装成有新进展。
 *
 * 不注入 GameState，不新增 kind / registry / 信封 / 存档字段；跨标签页仍由 expectedHead 拒绝。
 */
import { chromium } from 'playwright'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5534'
const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
const page = await context.newPage()
const pageErrors = []
page.on('pageerror', error => pageErrors.push(error.message))
const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}

const ledgerRows = worldId => page.evaluate(async id => {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('guanyuan-w6-runtime', 1)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('indexeddb-open-failed'))
  })
  const rows = await new Promise((resolve, reject) => {
    const transaction = db.transaction('worldEvents', 'readonly')
    const request = transaction.objectStore('worldEvents').index('worldId').getAll(id)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('indexeddb-read-failed'))
  })
  db.close()
  return rows.sort((left, right) => left.seq - right.seq).map(row => ({
    seq: row.seq,
    kind: row.event?.kind,
    action: row.event?.payload?.action,
    choice: row.event?.payload?.choice,
  }))
}, worldId)

try {
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.locator('.prologue').waitFor({ state: 'visible' })
  await page.evaluate(() => localStorage.setItem('guanyuan.save.v1', 'command-serialization-sentinel'))
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.locator('.goal-card').first().click()
  await page.locator('.start-button').click()
  await page.locator('.today-aside').waitFor({ state: 'visible' })
  await page.locator('.goal-seal').click()
  await page.locator('.save-folio-head').click()
  await page.getByRole('button', { name: /P7b 嘉靖二年·沛县 · 正式开局/ }).click()
  await page.getByLabel('玩家姓名').fill('陈生')
  await page.getByRole('button', { name: '建立正式开局卷', exact: true }).click()
  const receipt = page.locator('.p7b-opening-receipt')
  await receipt.waitFor({ state: 'visible', timeout: 30000 })
  const worldId = await receipt.getAttribute('data-world-id')
  assert(Boolean(worldId), '正式回执缺 worldId')

  // 第二标签在 A/B 前保持 seq 2 的真实旧视图，不重载、不注入状态。
  const stale = await context.newPage()
  stale.on('pageerror', error => pageErrors.push(error.message))
  await stale.goto(base, { waitUntil: 'domcontentloaded' })
  await stale.waitForFunction(() => document.querySelector('.today-aside'), null, { timeout: 30000 })
  await stale.locator('.goal-seal').click()
  await stale.locator('.save-folio-head').click()
  await stale.getByRole('button', { name: /P7b 嘉靖二年·沛县 · 正式开局/ }).click()
  await stale.locator('.p7b-opening-receipt').waitFor({ state: 'visible', timeout: 30000 })
  await stale.waitForFunction(() => document.querySelector('.p7b-opening-trail')?.getAttribute('data-trail-head') === '2')

  // 路径 A：报部先展开复核，再让签发与报部确认在同一拍发起，共享写入队列。
  await page.locator('[data-ledger-report="actual"]').click()
  await page.locator('[data-report-confirm="actual"]').waitFor({ state: 'visible' })
  await page.locator('.p7b-opening-receipt').evaluate(() => {
    document.querySelector('[data-issue-document="xiangwen"]').click()
    document.querySelector('[data-report-confirm="actual"]').click()
  })
  await page.waitForFunction(() => document.querySelector('.p7b-opening-trail')?.getAttribute('data-trail-head') === '4', null, { timeout: 30000 }).catch(async () => {
    throw new Error(`路径 A 未完成两条命令: ${JSON.stringify({ rows: await ledgerRows(worldId), errors: await page.locator('.p7b-opening-error').allTextContents() })}`)
  })
  await page.waitForFunction(() => document.querySelectorAll('.p7b-documents-foot button:not([disabled])').length === 2, null, { timeout: 30000 })
  const afterA = await ledgerRows(worldId)
  const errorsA = await page.locator('.p7b-opening-error').allTextContents()
  assert(afterA.length === 4
    && afterA[2]?.kind === 'document.issued'
    && afterA[3]?.kind === 'ledger.reported'
    && afterA[3]?.choice === 'actual'
    && await page.locator('[data-document-id]').getAttribute('data-document-status') === 'issued'
    && errorsA.length === 0,
  `路径 A 应无冲突地依次入卷签发与报部: ${JSON.stringify({ afterA, errorsA })}`)

  // 路径 B：文书流转与走时也走同一队列；第二次计划必须读到第一次后的真实 head。
  await page.locator('.p7b-opening-documents').evaluate(() => {
    document.querySelector('[data-document-transition="presented"]').click()
    document.querySelector('[data-advance="true"]').click()
  })
  await page.waitForFunction(() => {
    return document.querySelector('.p7b-opening-receipt')?.getAttribute('data-world-period') === '午'
      && document.querySelector('.p7b-document-meta')?.textContent?.includes('出示 seq 5')
      && document.querySelector('[data-advance="true"]')?.disabled === false
  }, null, { timeout: 30000 })
  const afterB = await ledgerRows(worldId)
  const errorsB = await page.locator('.p7b-opening-error').allTextContents()
  const sentinel = await page.evaluate(() => localStorage.getItem('guanyuan.save.v1'))
  assert(afterB.length === 6
    && afterB[4]?.kind === 'document.transitioned'
    && afterB[4]?.action === 'presented'
    && afterB[5]?.kind === 'world.time.advanced'
    && await page.locator('[data-document-id]').getAttribute('data-document-status') === 'issued'
    && (await page.locator('.p7b-document-head').innerText()).includes('第 2 版')
    && errorsB.length === 0
    && sentinel === 'command-serialization-sentinel'
    && pageErrors.length === 0,
  `路径 B 应无冲突地依次入卷出示与走时: ${JSON.stringify({ afterB, errorsB, sentinel, pageErrors })}`)

  // 路径 C：旧标签真实点击旧报部按钮，拒绝后只读回收到 seq 6。
  const staleBlock = stale.locator('.p7b-ledger-report')
  assert(await staleBlock.getAttribute('data-report-plan') === 'fresh', '第二标签前置应为未报部旧视图')
  await stale.locator('[data-ledger-report="book"]').click()
  await stale.locator('[data-report-confirm="book"]').click()
  const staleNotice = staleBlock.locator('.p7b-opening-error')
  await staleNotice.waitFor({ state: 'visible', timeout: 20000 })
  await stale.waitForFunction(() => document.querySelector('.p7b-opening-trail')?.getAttribute('data-trail-head') === '6'
    && document.querySelector('.p7b-opening-receipt')?.getAttribute('data-world-period') === '午'
    && document.querySelector('[data-document-id]')?.getAttribute('data-document-status') === 'issued'
    && document.querySelector('.p7b-document-head')?.textContent?.includes('第 2 版'),
  null, { timeout: 20000 })
  const staleFeedback = (await staleNotice.innerText()).replace(/\s+/g, ' ').trim()
  assert((await staleNotice.getAttribute('data-recovered')) === 'true'
    && staleFeedback.includes('本次未重复写入') && !staleFeedback.includes('p7b-ledger-already-reported')
    && await stale.locator('[data-ledger-report]').count() === 0,
  `旧标签未恢复到最新真相或仍暴露内部码: ${staleFeedback}`)
  const afterC = await ledgerRows(worldId)
  assert(afterC.length === 6 && afterC.filter(row => row.kind === 'ledger.reported').length === 1,
    '恢复读取或重复报部增加了账本事件')
  await stale.close()

  console.log(`P7b formal command serialization contract: passed (world=${worldId.slice(-8)}, ledger=6, issue+report, present+advance, stale-head recovery)`)
} finally {
  await browser.close()
}
