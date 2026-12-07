/**
 * P7b 交接 C / 正式卷走时（第一条非 genesis 生产命令）定向契约。
 *
 * 两条真实用户路径：
 * A. 未立正式卷：开局卷没有回执、没有「入下一时」入口；全程不创建本地身份。
 * B. 立卷后连续走时：晨→午→暮→夜→次日晨，回执里的世界时与历法随之变化，
 *    第 4 步跨日后历法由「嘉靖二年正月初一」变为「嘉靖二年 · 第 2 日」，
 *    收卷后案头头条同步、存档尾迹 6 件且序列 1–6 连续。
 *
 * 边界（不掩盖）：
 * - 走时只写既有 world.time.advanced：不新增 kind、不升 registry 版本、不加信封字段。
 * - 不碰 guanyuan.save.v1（sentinel 前后一致），不迁移预览档。
 * - 只推进时钟，不做政务/事务/人物日程结算——契约不断言任何结算结果。
 * - 账本核对：每条 time.advanced 的 requestWorldTime 等于 payload.from（玩家发起时），
 *   committedAt 等于 payload.to（时钟实际入卷时）；跨日尾迹同时可读这两个时点。
 */
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5508'
const out = process.env.P7B_ADVANCE_OUT ?? `${process.env.TEMP ?? '/tmp'}/guanyuan-p7b-advance`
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
    requestWorldTime: row.event?.requestWorldTime,
    committedAt: row.event?.committedAt,
    from: row.event?.payload?.from,
    to: row.event?.payload?.to,
  })).sort((a, b) => a.seq - b.seq)
}, worldId)

const worldTimeOf = () => page.locator('.p7b-opening-receipt').evaluate(node => ({
  day: Number(node.getAttribute('data-world-day')),
  period: node.getAttribute('data-world-period'),
}))

const calendarOf = async () => {
  const row = page.locator('.p7b-opening-receipt dl > div').filter({ hasText: '历法投影' })
  return flat(await row.locator('dd').innerText())
}

const advanceTo = async (day, period) => {
  await page.locator('[data-advance="true"]').click()
  await page.waitForFunction(([expectedDay, expectedPeriod]) => {
    const node = document.querySelector('.p7b-opening-receipt')
    return Boolean(node)
      && Number(node.getAttribute('data-world-day')) === expectedDay
      && node.getAttribute('data-world-period') === expectedPeriod
  }, [day, period], { timeout: 25000 })
  await page.waitForFunction(() => document.activeElement?.hasAttribute('data-advance-result'), null, { timeout: 5000 })
}

try {
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.locator('.prologue').waitFor({ state: 'visible' })
  await page.evaluate(() => localStorage.setItem('guanyuan.save.v1', 'advance-sentinel'))
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.locator('.prologue').waitFor({ state: 'visible' })

  await page.locator('.goal-card').first().click()
  await page.locator('.start-button').click()
  await page.locator('.prologue').waitFor({ state: 'detached' })
  await page.locator('.today-aside').waitFor({ state: 'visible' })

  // 路径 A：未立正式卷时没有回执与走时入口，也不该因查看而建身份。
  await page.locator('.goal-seal').click()
  await page.locator('.save-folio').waitFor({ state: 'visible' })
  await page.getByRole('button', { name: /P7b 嘉靖二年·沛县 · 正式开局/ }).click()
  await page.locator('.p7b-opening-paper').waitFor({ state: 'visible' })
  await page.locator('.p7b-opening-form').waitFor({ state: 'visible' })
  assert(await page.locator('.p7b-opening-receipt').count() === 0, '未立正式卷时不应出现回执')
  assert(await page.locator('[data-advance="true"]').count() === 0, '未立正式卷时不应出现走时入口')
  const ownerBefore = await page.evaluate(() => localStorage.getItem('guanyuan:w6:local-owner:v1'))
  assert(ownerBefore === null, `只读查看建了本地身份: ${ownerBefore}`)

  // 路径 B：立卷 → 连续走时四步。
  await page.locator('#p7b-player-name').fill('陈生')
  await page.getByRole('button', { name: '建立正式开局卷' }).click()
  const receipt = page.locator('.p7b-opening-receipt')
  await receipt.waitFor({ state: 'visible', timeout: 30000 })
  const worldId = await receipt.getAttribute('data-world-id')
  assert(Boolean(worldId), '正式回执缺 data-world-id')
  const tail = worldId.slice(-8)

  assert((await worldTimeOf()).day === 1 && (await worldTimeOf()).period === '晨', '立卷后世界时应为 worldDay 1 · 晨')
  assert(await calendarOf() === '嘉靖二年正月初一', `立卷后历法投影不符: ${await calendarOf()}`)
  const trailRowsOf = () => page.locator('.p7b-opening-trail li').evaluateAll(nodes => nodes.map(node => ({
    seq: node.getAttribute('data-trail-seq'),
    text: node.textContent.replace(/\s+/g, ' ').trim(),
  })))
  const atCreation = await trailRowsOf()
  assert(atCreation.length === 2, `立卷后尾迹应为 2 件，实得 ${atCreation.length}`)

  const reloadButton = page.getByRole('button', { name: '重新检阅', exact: true })
  await reloadButton.scrollIntoViewIfNeeded()
  await page.waitForTimeout(250)
  const beforeReloadTop = await page.evaluate(() => Math.round(document.querySelector('.p7b-opening-paper').scrollTop))
  await reloadButton.click()
  await receipt.waitFor({ state: 'visible', timeout: 30000 })
  await page.waitForFunction(top => Math.abs(document.querySelector('.p7b-opening-paper').scrollTop - top) <= 4, beforeReloadTop, { timeout: 5000 })
  await page.waitForFunction(() => document.activeElement === document.querySelector('.p7b-opening-paper'), null, { timeout: 5000 })

  await advanceTo(1, '午')
  assert(await calendarOf() === '嘉靖二年正月初一', `同日走时不应改历法: ${await calendarOf()}`)
  await advanceTo(1, '暮')
  await advanceTo(1, '夜')
  await page.screenshot({ path: `${out}/1440-opening-day1-night.png` })
  await advanceTo(2, '晨')
  assert(await calendarOf() === '嘉靖二年 · 第 2 日', `跨日后历法应为第 2 日: ${await calendarOf()}`)
  const afterRows = await trailRowsOf()
  assert(afterRows.length === 6, `跨日后尾迹应为 6 件（上限 6），实得 ${afterRows.length}`)
  assert(afterRows[2].text.includes('推进世界时'), `第 3 件应为推进世界时: ${JSON.stringify(afterRows[2])}`)
  assert(afterRows[5].seq === '6', `末条 seq 应为 6: ${JSON.stringify(afterRows[5])}`)
  assert(afterRows[5].text.includes('入卷 嘉靖二年 · 第 2 日 · 发起 嘉靖二年正月初一'), `跨日尾迹未区分入卷与发起时点: ${JSON.stringify(afterRows[5])}`)
  assert(flat(await page.locator('.p7b-opening-trail header').innerText()).includes('序列 1–6 连续'), '序列自检结论不符')

  // 账本核对：2 件 genesis + 4 件走时；发起=from、入卷=to，序列连续。
  const rows = await ledgerRows(worldId)
  assert(rows.length === 6, `走时后账本应为 6 件，实得 ${rows.length}`)
  assert(rows.every((row, index) => row.seq === index + 1), `账本 seq 不连续: ${JSON.stringify(rows.map(r => r.seq))}`)
  assert(rows[0].kind === 'world.initialized' && rows[1].kind === 'person.created', 'genesis 两件被改写')
  const advances = rows.slice(2)
  assert(advances.every(row => row.kind === 'world.time.advanced'), `走时 kind 不符: ${JSON.stringify(advances.map(r => r.kind))}`)
  assert(advances.every(row => JSON.stringify(row.requestWorldTime) === JSON.stringify(row.from)), `玩家发起时点应等于 payload.from: ${JSON.stringify(advances)}`)
  assert(advances.every(row => JSON.stringify(row.to) === JSON.stringify(row.committedAt)), `payload.to 与 committedAt 不一致: ${JSON.stringify(advances)}`)
  assert(JSON.stringify(advances.at(-1).to) === JSON.stringify({ day: 2, period: '晨' }), `末次走时目标应为第 2 日晨: ${JSON.stringify(advances.at(-1).to)}`)

  const sentinel = await page.evaluate(() => localStorage.getItem('guanyuan.save.v1'))
  assert(sentinel === 'advance-sentinel', `guanyuan.save.v1 被改写: ${sentinel}`)

  // 收卷后案头与存档应读同一份账本（calendarLabel 改读当前世界时后必须同步）。
  await page.getByRole('button', { name: '收起正式开局卷' }).click()
  const strip = page.locator('.today-aside .formal-world-strip')
  await strip.waitFor({ state: 'visible' })
  // 收卷后的刷新是异步的：等文本真的转成走时后的结论，再读。
  await page.waitForFunction(() => {
    const node = document.querySelector('.today-aside .formal-world-strip')
    return Boolean(node) && node.textContent.includes('第 2 日')
  }, null, { timeout: 15000 })
  const stripText = flat(await strip.innerText())
  assert(stripText.includes('第 2 日'), `案头条未随走时更新: ${stripText}`)
  assert(stripText.includes('已入卷 6 件'), `案头条件数未更新: ${stripText}`)

  // 事务盘同源：正式卷线读同一份 describeFormalWorld，走时后必须同步。
  await page.getByRole('button', { name: '事务', exact: true }).click()
  const thread = page.locator('[data-formal-thread="true"]')
  await thread.waitFor({ state: 'visible' })
  const threadText = flat(await thread.innerText())
  assert(threadText.includes('第 2 日'), `事务盘正式卷线未随走时更新: ${threadText}`)
  assert(threadText.includes('已入卷 6 件'), `事务盘正式卷线件数未更新: ${threadText}`)

  await page.locator('.goal-seal').click()
  await page.locator('.save-folio').waitFor({ state: 'visible' })
  await page.locator('.save-folio-head').click()
  const formal = page.locator('.save-folio-formal')
  await formal.waitFor({ state: 'visible' })
  await page.waitForFunction(() => document.querySelectorAll('.save-folio-formal-trail li').length >= 6, null, { timeout: 15000 })
  assert(await page.locator('.save-folio-formal-trail li').count() === 6, '存档尾迹应为 6 件')
  const formalText = flat(await formal.innerText())
  assert(formalText.includes('第 2 日'), `存档正式卷栏抬头未随走时更新: ${formalText}`)
  const saveNote = page.locator('.save-folio-formal-trailnote')
  assert(flat(await saveNote.innerText()).includes('序列 1–6 连续'), `存档序列自检不符: ${await saveNote.innerText()}`)

  // 三档：存档正式卷栏不横向溢出（此时开局卷已收起，回执不在 DOM）。
  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: 980 })
    await formal.scrollIntoViewIfNeeded()
    const box = await formal.evaluate(node => ({ scroll: node.scrollWidth, client: node.clientWidth }))
    assert(box.scroll <= box.client + 1, `${width}px 正式卷栏横向溢出: ${box.scroll}/${box.client}`)
  }
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.getByRole('button', { name: /P7b 嘉靖二年·沛县 · 正式开局/ }).click()
  const reopened = page.locator('.p7b-opening-receipt')
  await reopened.waitFor({ state: 'visible' })
  assert((await reopened.getAttribute('data-world-day')) === '2', '重开开局卷未回到同一世界时')
  await page.screenshot({ path: `${out}/1440-opening-day2.png` })
  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: 980 })
    const box = await reopened.evaluate(node => ({ scroll: node.scrollWidth, client: node.clientWidth }))
    assert(box.scroll <= box.client + 1, `${width}px 开局回执横向溢出: ${box.scroll}/${box.client}`)
    await reopened.screenshot({ path: `${out}/${width}-opening-receipt.png` })
  }

  console.log(`P7b formal advance contract: passed (world=${tail}, worldTime=2·晨, ledger=6, contiguous=true)`)
} finally {
  await browser.close()
}
