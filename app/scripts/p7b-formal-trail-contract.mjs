/**
 * P7b 交接 B / 正式卷只读事件尾迹定向契约。
 *
 * 两条真实用户路径：
 * A. 未立正式卷：存档正式卷栏没有尾迹、事务盘不占版面；全程不创建本地身份。
 * B. 立卷后：事务盘「同时在走的几条线」出现同一世界的一条线并点回开局卷；
 *    存档正式卷栏列出本卷两件（建立世界 / 立玩家履历），序列 1–2 连续。
 *
 * 边界（不掩盖）：
 * - 尾迹是只读投影：查看前后账本事件数与 seq 不变，不追加事件、不写 guanyuan.save.v1。
 * - 序列断档只如实报，不自动修复；破腿验证「连续」不是写死的字面量。
 */
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5507'
const out = process.env.P7B_TRAIL_OUT ?? `${process.env.TEMP ?? '/tmp'}/guanyuan-p7b-trail`
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
const page = await context.newPage()
const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}
const flat = value => value.replace(/\s+/g, ' ').trim()

try {
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.locator('.prologue').waitFor({ state: 'visible' })
  await page.evaluate(() => localStorage.setItem('guanyuan.save.v1', 'trail-sentinel'))
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.locator('.prologue').waitFor({ state: 'visible' })

  await page.locator('.goal-card').first().click()
  await page.locator('.start-button').click()
  await page.locator('.prologue').waitFor({ state: 'detached' })
  await page.locator('.today-aside').waitFor({ state: 'visible' })

  // 路径 A：未立时，事务盘与存档都不该出现尾迹，也不该因查看而建身份。
  await page.getByRole('button', { name: '事务', exact: true }).click()
  await page.locator('.affairs-side').waitFor({ state: 'visible' })
  assert(await page.locator('[data-formal-thread="true"]').count() === 0, '未立正式卷时事务盘不应出现正式卷线')

  await page.locator('.goal-seal').click()
  await page.locator('.save-folio').waitFor({ state: 'visible' })
  await page.locator('.save-folio-head').click()
  await page.locator('.save-folio-formal').waitFor({ state: 'visible' })
  assert(await page.locator('.save-folio-formal-trail').count() === 0, '未立正式卷时存档不应列出尾迹')
  const ownerBefore = await page.evaluate(() => localStorage.getItem('guanyuan:w6:local-owner:v1'))
  assert(ownerBefore === null, `只读查看建了本地身份: ${ownerBefore}`)

  // 路径 B：立志纸立正式卷。
  await page.getByRole('button', { name: /P7b 嘉靖二年·沛县 · 正式开局/ }).click()
  await page.locator('.p7b-opening-paper').waitFor({ state: 'visible' })
  await page.locator('#p7b-player-name').fill('陈生')
  await page.getByRole('button', { name: '建立正式开局卷' }).click()
  const receipt = page.locator('.p7b-opening-receipt')
  await receipt.waitFor({ state: 'visible', timeout: 30000 })
  const worldId = await receipt.getAttribute('data-world-id')
  assert(Boolean(worldId), '正式回执缺 data-world-id')
  const tail = worldId.slice(-8)

  const ledgerRows = () => page.evaluate(async id => {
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
    return rows.map(row => ({ seq: row.seq, kind: row.event?.kind })).sort((a, b) => a.seq - b.seq)
  }, worldId)
  const before = await ledgerRows()
  assert(before.length === 2, `genesis 应恰好两件，实得 ${before.length}`)

  await page.getByRole('button', { name: '收起正式开局卷' }).click()
  await page.locator('.today-aside, .affairs-side').first().waitFor({ state: 'visible' })

  // 事务盘：同一世界的一条线，点开只进开局卷。
  await page.getByRole('button', { name: '事务', exact: true }).click()
  const thread = page.locator('[data-formal-thread="true"]')
  await thread.waitFor({ state: 'visible' })
  const threadText = flat(await thread.innerText())
  assert(threadText.includes('沛县 · 正式世界'), `事务盘线丢了作用域: ${threadText}`)
  assert(threadText.includes('已入卷 2 件'), `事务盘线丢了结论: ${threadText}`)
  await page.screenshot({ path: `${out}/1440-affairs-formal-thread.png` })
  await thread.click()
  await page.locator('.p7b-opening-paper').waitFor({ state: 'visible' })
  const reopened = flat(await page.locator('.p7b-opening-receipt').innerText())
  assert(reopened.includes(tail), `点开事务盘线未回到同一世界 ${tail}: ${reopened}`)
  await page.getByRole('button', { name: '收起正式开局卷' }).click()
  await page.locator('.affairs-side').waitFor({ state: 'visible' })

  // 存档面：尾迹两条、名目正确、序列连续。
  await page.locator('.goal-seal').click()
  await page.locator('.save-folio').waitFor({ state: 'visible' })
  await page.locator('.save-folio-head').click()
  const formal = page.locator('.save-folio-formal')
  await formal.waitFor({ state: 'visible' })
  await page.waitForFunction(() => document.querySelectorAll('.save-folio-formal-trail li').length > 0, null, { timeout: 15000 }).catch(() => undefined)
  const trailRows = await page.locator('.save-folio-formal-trail li').evaluateAll(nodes => nodes.map(node => ({
    seq: node.getAttribute('data-trail-seq'),
    text: node.textContent.replace(/\s+/g, ' ').trim(),
  })))
  assert(trailRows.length === 2, `存档尾迹条数应为 2，实得 ${trailRows.length}: ${JSON.stringify(trailRows)}`)
  assert(trailRows[0].seq === '1' && trailRows[0].text.includes('建立世界'), `第 1 件应为建立世界: ${JSON.stringify(trailRows[0])}`)
  assert(trailRows[1].seq === '2' && trailRows[1].text.includes('立玩家履历'), `第 2 件应为立玩家履历: ${JSON.stringify(trailRows[1])}`)
  assert(trailRows.every(row => row.text.includes('嘉靖二年正月初一')), `尾迹时点应由历法只读投影得出: ${JSON.stringify(trailRows)}`)
  const trailNote = page.locator('.save-folio-formal-trailnote')
  assert(await trailNote.getAttribute('data-contiguous') === 'true', '序列连续标记丢失')
  assert(flat(await trailNote.innerText()).includes('序列 1–2 连续'), `序列自检结论不符: ${await trailNote.innerText()}`)

  // 只读核对：查看尾迹前后账本不变、预览档 sentinel 不变。
  const after = await ledgerRows()
  assert(JSON.stringify(after) === JSON.stringify(before), `查看尾迹改动了账本: ${JSON.stringify(before)} -> ${JSON.stringify(after)}`)
  const sentinel = await page.evaluate(() => localStorage.getItem('guanyuan.save.v1'))
  assert(sentinel === 'trail-sentinel', `guanyuan.save.v1 被改写: ${sentinel}`)

  // 三档不横向溢出（存档正式卷栏）。
  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: 980 })
    await formal.scrollIntoViewIfNeeded()
    const box = await formal.evaluate(node => ({ scroll: node.scrollWidth, client: node.clientWidth }))
    assert(box.scroll <= box.client + 1, `${width}px 正式卷栏横向溢出: ${box.scroll}/${box.client}`)
    await formal.screenshot({ path: `${out}/formal-trail-${width}.png` })
  }

  console.log(`P7b formal trail contract: passed (world=${worldId}, trail=2, contiguous=true, read-only)`)
} finally {
  await browser.close()
}
