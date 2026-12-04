/**
 * P7b 交接 F / 正式卷账房报部二选一 定向契约。
 *
 * 两条真实用户路径：
 * A. 立卷后账房块出现「照簿开报／据实开报」两个口径；点「据实开报」后只入卷一条
 *    ledger.reported（来源 player-command、choice=actual），界面转为「已报部 据实开报 ·
 *    seq N」且不再有入口；本案头与存档栏同源显示已报部口径。
 * B. 收卷后重开开局卷（重新从 IndexedDB 读数）：报部口径仍在、入口不出现、账本不新增事件。
 *
 * 边界（不掩盖）：
 * - 只写既有 `ledger.report` 意图与当前冻结目录的 `ledger.reported`，不新增 kind、
 *   不升 registry 版本、不加信封字段、不改世界时。
 * - 不碰 guanyuan.save.v1（sentinel 前后一致），不迁移预览档。
 * - 报部只入卷所选口径：本版不录数额、不结算、不判差额性质，契约不验数额。
 */
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5522'
const out = process.env.P7B_REPORT_OUT ?? `${process.env.TEMP ?? '/tmp'}/guanyuan-p7b-report`
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
const page = await context.newPage()
const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}
const flat = value => value.replace(/\s+/g, ' ').trim()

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
  return rows.map(row => ({
    seq: row.seq,
    kind: row.event?.kind,
    source: row.event?.source,
    actor: row.event?.actor,
    choice: row.event?.payload?.choice,
    payloadKeys: row.event?.payload ? Object.keys(row.event.payload).sort().join(',') : '',
  })).sort((a, b) => a.seq - b.seq)
}, worldId)

const openFormalFromSave = async () => {
  await page.locator('.goal-seal').click()
  await page.locator('.save-folio').waitFor({ state: 'visible' })
  await page.locator('.save-folio-head').click()
  await page.locator('.save-folio-formal').waitFor({ state: 'visible' })
  await page.getByRole('button', { name: /P7b 嘉靖二年·沛县 · 正式开局/ }).click()
  await page.locator('.p7b-opening-paper').waitFor({ state: 'visible', timeout: 30000 })
}

try {
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.locator('.prologue').waitFor({ state: 'visible' })
  await page.evaluate(() => localStorage.setItem('guanyuan.save.v1', 'report-sentinel'))
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.locator('.prologue').waitFor({ state: 'visible' })

  await page.locator('.goal-card').first().click()
  await page.locator('.start-button').click()
  await page.locator('.prologue').waitFor({ state: 'detached' })
  await page.locator('.today-aside').waitFor({ state: 'visible' })

  // 立卷
  await openFormalFromSave()
  await page.locator('#p7b-player-name').fill('陈生')
  await page.getByRole('button', { name: '建立正式开局卷' }).click()
  const receipt = page.locator('.p7b-opening-receipt')
  await receipt.waitFor({ state: 'visible', timeout: 30000 })
  const worldId = await receipt.getAttribute('data-world-id')
  assert(Boolean(worldId), '正式回执缺 data-world-id')
  const tail = worldId.slice(-8)

  // 路径 A：立卷时尚未报部，两个口径都在。
  const block = page.locator('.p7b-ledger-report')
  await block.waitFor({ state: 'visible' })
  assert(await block.getAttribute('data-report-plan') === 'fresh', '立卷时报部判定应为 fresh')
  const initialButtons = await block.locator('[data-ledger-report]').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-ledger-report')))
  assert(initialButtons.join(',') === 'book,actual', `未报部时应给两个口径入口: ${initialButtons.join(',')}`)
  assert(flat(await block.innerText()).includes('照簿开报') && flat(await block.innerText()).includes('据实开报'), '两口径文案缺失')
  const initialRows = await ledgerRows(worldId)
  assert(initialRows.length === 2, `立卷后账本应为 2 件，实得 ${initialRows.length}`)

  // 选择口径只展开复核；取消不得写入，重新选择后须再次明确确认。
  await page.locator('[data-ledger-report="actual"]').click()
  const review = page.locator('[data-report-review="actual"]')
  await review.waitFor({ state: 'visible' })
  assert(await review.getAttribute('role') === 'group', '报部复核区应是可识别的分组')
  assert((await ledgerRows(worldId)).length === 2, '首次选择口径不应写入账本')
  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: 980 })
    const box = await review.evaluate(node => ({ scroll: node.scrollWidth, client: node.clientWidth }))
    assert(box.scroll <= box.client + 1, `${width}px 报部复核横向溢出: ${box.scroll}/${box.client}`)
    await review.screenshot({ path: `${out}/${width}-report-review.png` })
  }
  await page.setViewportSize({ width: 1440, height: 1000 })
  await review.press('Escape')
  await review.waitFor({ state: 'detached' })
  assert(await page.locator('.p7b-opening-receipt').isVisible(), 'Esc 只应取消复核，不应关闭正式卷')
  assert((await ledgerRows(worldId)).length === 2, '取消报部复核不应写入账本')
  assert(await block.getAttribute('data-report-plan') === 'fresh', '取消后应仍可重新选择口径')
  await page.locator('[data-ledger-report="actual"]').click()
  await page.locator('[data-report-confirm="actual"]').click()
  await page.waitForFunction(() => {
    const node = document.querySelector('.p7b-ledger-report')
    return Boolean(node) && node.getAttribute('data-report-plan') === 'already-reported'
  }, null, { timeout: 25000 })
  assert(await page.locator('.p7b-ledger-report [data-ledger-report]').count() === 0, '报部后仍出现报部入口')
  const doneText = flat(await page.locator('.p7b-report-done').innerText())
  assert(doneText.includes('据实开报'), `已报部文案未记口径: ${doneText}`)
  assert(doneText.includes('一经报部不再改口'), `已报部文案缺改口边界: ${doneText}`)
  assert(await block.getAttribute('data-report-choice') === 'actual', `机读钩子未记口径: ${await block.getAttribute('data-report-choice')}`)
  await page.waitForFunction(() => document.activeElement?.getAttribute('data-report-result') === 'actual')

  const afterReport = await ledgerRows(worldId)
  assert(afterReport.length === 3, `报部后账本应为 3 件，实得 ${afterReport.length}`)
  const reported = afterReport[2]
  assert(reported.kind === 'ledger.reported', `第 3 件应为 ledger.reported: ${reported.kind}`)
  assert(reported.source === 'player-command', `报部来源应为 player-command: ${reported.source}`)
  assert(reported.choice === 'actual', `报部口径应为 actual: ${reported.choice}`)
  assert(reported.payloadKeys === 'choice', `报部载荷应只有 choice: ${reported.payloadKeys}`)
  assert(flat(await page.locator('.p7b-opening-trail header').innerText()).includes('序列 1–3 连续'), '报部后账本序列自检不符')
  assert(flat(await page.locator('.p7b-opening-trail').innerText()).includes('账目报部'), '尾迹未把 ledger.reported 译成中文事件名')

  const sentinel = await page.evaluate(() => localStorage.getItem('guanyuan.save.v1'))
  assert(sentinel === 'report-sentinel', `guanyuan.save.v1 被改写: ${sentinel}`)

  await receipt.screenshot({ path: `${out}/1440-receipt-report.png` })

  // 案头与存档栏同源显示已报部口径。
  await page.getByRole('button', { name: '收起正式开局卷' }).click()
  const strip = page.locator('.today-aside .formal-world-strip')
  await strip.waitFor({ state: 'visible' })
  await page.waitForFunction(() => {
    const node = document.querySelector('.today-aside .formal-world-strip')
    return Boolean(node) && node.textContent.includes('报部 据实开报')
  }, null, { timeout: 15000 })
  const stripText = flat(await strip.innerText())
  assert(stripText.includes('已入卷 3 件'), `案头条件数未更新: ${stripText}`)
  // 案头小条沿用既有单行截断（长头条出现省略号），报部口径的可读处在开局卷与存档栏，
  // 本契约不以小条 textContent 冒充「用户可见」。

  // 报部并入头条后头条变长：三档量一次案头条横向几何，防止新增文案挤出容器。
  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: 980 })
    const box = await strip.evaluate(node => ({ scroll: node.scrollWidth, client: node.clientWidth }))
    assert(box.scroll <= box.client + 1, `${width}px 案头正式卷条横向溢出: ${box.scroll}/${box.client}`)
    if (width === 1440) await strip.screenshot({ path: `${out}/${width}-deskstrip.png` })
  }
  await page.setViewportSize({ width: 1440, height: 1000 })

  // 零文书但已报部：事务盘文书行仍应把玩家带到报部结果，而不是只开长卷。
  await page.locator('.main-nav .nav-items button').filter({ hasText: '事务' }).click()
  const reportLine = page.locator('.affairs-side [data-formal-documents]')
  await reportLine.waitFor({ state: 'visible' })
  assert(await reportLine.getAttribute('data-document-total') === '0', '本报部回卷路径应保持零文书')
  await reportLine.click()
  await page.locator('.p7b-opening-paper').waitFor({ state: 'visible', timeout: 30000 })
  await page.waitForFunction(() => {
    const target = document.activeElement
    const paper = document.querySelector('.p7b-opening-paper')
    if (target?.getAttribute('data-return-target') !== 'report' || target?.getAttribute('data-report-result') !== 'actual' || !paper) return false
    const targetRect = target.getBoundingClientRect()
    const paperRect = paper.getBoundingClientRect()
    const headerHeight = document.querySelector('.p7b-opening-head')?.getBoundingClientRect().height ?? 0
    return targetRect.top >= paperRect.top + headerHeight && targetRect.bottom <= paperRect.bottom
  }, null, { timeout: 5000 })
  await page.getByRole('button', { name: '收起正式开局卷' }).click()
  await page.locator('.p7b-opening-paper').waitFor({ state: 'detached' })

  await page.locator('.goal-seal').click()
  await page.locator('.save-folio').waitFor({ state: 'visible' })
  await page.locator('.save-folio-head').click()
  const formal = page.locator('.save-folio-formal')
  await formal.waitFor({ state: 'visible' })
  const formalText = flat(await formal.innerText())
  assert(formalText.includes('报部 据实开报'), `存档正式卷栏未带报部口径: ${formalText}`)
  await formal.screenshot({ path: `${out}/1440-formal-report.png` })

  // 路径 B：重开开局卷（重新从 IndexedDB 读数），报部只读回放且不新增事件。
  await page.getByRole('button', { name: /P7b 嘉靖二年·沛县 · 正式开局/ }).click()
  const reopened = page.locator('.p7b-opening-receipt')
  await reopened.waitFor({ state: 'visible', timeout: 30000 })
  await page.waitForFunction(() => {
    const node = document.querySelector('.p7b-ledger-report')
    return Boolean(node) && node.getAttribute('data-report-plan') === 'already-reported'
  }, null, { timeout: 25000 })
  assert(await page.locator('.p7b-ledger-report [data-ledger-report]').count() === 0, '重开后仍出现报部入口')
  const replayedText = flat(await page.locator('.p7b-report-done').innerText())
  assert(replayedText.includes('据实开报'), `重开后报部口径丢失: ${replayedText}`)
  await page.waitForTimeout(300)
  assert(!await page.evaluate(() => Boolean(document.activeElement?.closest('[data-report-result]'))), '只读重开不应把焦点抢到旧报部结果')

  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: 980 })
    const box = await page.locator('.p7b-ledger-report').evaluate(node => ({ scroll: node.scrollWidth, client: node.clientWidth }))
    assert(box.scroll <= box.client + 1, `${width}px 报部块横向溢出: ${box.scroll}/${box.client}`)
    await page.locator('.p7b-ledger-report').screenshot({ path: `${out}/${width}-report.png` })
  }

  await page.setViewportSize({ width: 1440, height: 1000 })
  const finalRows = await ledgerRows(worldId)
  assert(finalRows.length === 3, `只读重开后账本不应新增事件，实得 ${finalRows.length}`)
  const finalSentinel = await page.evaluate(() => localStorage.getItem('guanyuan.save.v1'))
  assert(finalSentinel === 'report-sentinel', `重开后 guanyuan.save.v1 被改写: ${finalSentinel}`)

  console.log(`P7b formal ledger report contract: passed (world=${tail}, ledger=3, choice=actual, seq=3)`)
} finally {
  await browser.close()
}
