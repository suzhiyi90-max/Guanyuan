/**
 * P7b 交接 D / 正式卷全事件回放（按需展开）定向契约。
 *
 * 一条真实用户路径：立志纸建正式卷 → 连推六次世界时到 8 件 →
 * 开局卷默认看最近 6 件、点「展开全卷 8 件回放」看全链、再收起 →
 * 收卷 → 存档案卷同样默认 6 件、展开 8 件、收起 6 件。
 *
 * 边界（不掩盖）：
 * - 展开/收起只改视图：账本 rows 快照前后逐字节相同，guanyuan.save.v1 sentinel 不变。
 * - 不新增 kind / registry 版本 / 信封字段，不改历法与 genesis；不注入 GameState。
 * - 断档分支不在此脚本造缺号账本，由 formal-world-trail-view-test.ts 纯视图契约覆盖。
 */
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5510'
const out = process.env.P7B_REPLAY_OUT ?? `${process.env.TEMP ?? '/tmp'}/guanyuan-p7b-replay`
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
  return rows.map(row => ({ id: row.event?.id, seq: row.seq, kind: row.event?.kind, committedAt: row.event?.committedAt }))
    .sort((a, b) => a.seq - b.seq)
}, worldId)

const clockOf = () => page.locator('.p7b-opening-receipt').evaluate(node => ({
  day: Number(node.getAttribute('data-world-day')),
  period: node.getAttribute('data-world-period'),
}))

const advanceOnce = async () => {
  const before = await clockOf()
  await page.locator('[data-advance="true"]').click()
  await page.waitForFunction(([day, period]) => {
    const node = document.querySelector('.p7b-opening-receipt')
    return Boolean(node)
      && (Number(node.getAttribute('data-world-day')) !== day
        || node.getAttribute('data-world-period') !== period)
  }, [before.day, before.period], { timeout: 25000 })
}

const seqs = rows => rows.map(row => row.seq)

try {
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.locator('.prologue').waitFor({ state: 'visible' })
  await page.evaluate(() => localStorage.setItem('guanyuan.save.v1', 'replay-sentinel'))
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.locator('.prologue').waitFor({ state: 'visible' })

  await page.locator('.goal-card').first().click()
  await page.locator('.start-button').click()
  await page.locator('.prologue').waitFor({ state: 'detached' })
  await page.locator('.today-aside').waitFor({ state: 'visible' })

  await page.locator('.goal-seal').click()
  await page.locator('.save-folio').waitFor({ state: 'visible' })
  await page.getByRole('button', { name: /P7b 嘉靖二年·沛县 · 正式开局/ }).click()
  await page.locator('.p7b-opening-paper').waitFor({ state: 'visible' })
  await page.locator('#p7b-player-name').fill('陈生')
  await page.getByRole('button', { name: '建立正式开局卷' }).click()
  const receipt = page.locator('.p7b-opening-receipt')
  await receipt.waitFor({ state: 'visible', timeout: 30000 })
  const worldId = await receipt.getAttribute('data-world-id')
  assert(Boolean(worldId), '正式回执缺 data-world-id')

  // 连推六步：2 件 genesis + 6 件 world.time.advanced = 8 件。
  for (let step = 0; step < 6; step += 1) await advanceOnce()
  const rowsBefore = await ledgerRows(worldId)
  assert(rowsBefore.length === 8, `账本应为 8 件，实得 ${rowsBefore.length}`)
  assert(JSON.stringify(seqs(rowsBefore)) === JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8]), `账本 seq 不连续: ${JSON.stringify(seqs(rowsBefore))}`)

  // 长卷目录：从卷首直达文书区，不改变事件、回放展开或任何世界事实。
  const sectionNav = page.locator('.p7b-section-nav')
  await sectionNav.waitFor({ state: 'visible', timeout: 5000 })
  await sectionNav.getByRole('button', { name: '文书', exact: true }).click()
  await page.waitForFunction(() => {
    const active = document.activeElement
    const paper = document.querySelector('.p7b-opening-paper')
    const documents = document.querySelector('[data-opening-section="documents"]')
    if (!paper || !documents || active !== documents) return false
    const target = documents.getBoundingClientRect()
    const scroller = paper.getBoundingClientRect()
    const headerHeight = document.querySelector('.p7b-opening-head')?.getBoundingClientRect().height ?? 0
    return target.top >= scroller.top + headerHeight && target.bottom <= scroller.bottom
  }, null, { timeout: 5000 })
  await page.waitForFunction(() => document.querySelector('.p7b-section-nav [aria-current="location"]')?.textContent === '文书', null, { timeout: 5000 })
  assert(await sectionNav.getByRole('button', { name: '文书', exact: true }).getAttribute('aria-current') === 'location', '文书目录项缺少当前位置反馈')
  await sectionNav.getByRole('button', { name: '报部', exact: true }).click()
  await page.waitForFunction(() => document.activeElement === document.querySelector('[data-opening-section="report"]'), null, { timeout: 5000 })
  assert(await page.locator('[data-ledger-report]').count() === 2, '未报部世界的报部操作不应因目录而丢失')
  await sectionNav.getByRole('button', { name: '时序', exact: true }).click()
  await page.waitForFunction(() => document.activeElement === document.querySelector('[data-opening-section="trail"]'), null, { timeout: 5000 })
  await page.locator('.p7b-opening-paper').hover({ position: { x: 420, y: 320 } })
  await page.mouse.wheel(0, -6000)
  await page.waitForFunction(() => document.querySelector('.p7b-section-nav [aria-current="location"]')?.textContent === '志向', null, { timeout: 5000 })

  // 开局卷：默认最近 6 件 + 展开全链 + 收起。
  const openingRows = () => page.locator('.p7b-opening-trail li').evaluateAll(nodes => nodes.map(node => Number(node.getAttribute('data-trail-seq'))))
  assert(JSON.stringify(await openingRows()) === JSON.stringify([3, 4, 5, 6, 7, 8]), `开局卷默认应显示最近 6 件: ${JSON.stringify(await openingRows())}`)
  const openingToggle = page.locator('.p7b-opening-trail-toggle')
  assert(await openingToggle.count() === 1, '超过 6 件时开局卷应出现展开入口')
  assert(flat(await openingToggle.innerText()).includes('展开全卷 8 件'), `展开入口件数不符: ${await openingToggle.innerText()}`)
  assert(flat(await page.locator('.p7b-opening-trail header').innerText()).includes('序列 1–8 连续'), '开局卷序列自检未覆盖全卷')
  await openingToggle.click()
  assert(JSON.stringify(await openingRows()) === JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8]), `展开后应显示全 8 件: ${JSON.stringify(await openingRows())}`)
  assert(await openingToggle.getAttribute('data-replay-expanded') === 'true', '展开态钩子未更新')
  const openingFirst = flat(await page.locator('.p7b-opening-trail li').first().innerText())
  assert(openingFirst.includes('建立世界'), `展开后首件应为建立世界: ${openingFirst}`)
  const credentialButton = page.locator('[data-trail-credential="3"]')
  await credentialButton.click()
  const credential = page.locator('[data-trail-credential-panel="3"]')
  await credential.waitFor({ state: 'visible' })
  const credentialText = flat(await credential.innerText())
  const targetRow = rowsBefore.find(row => row.seq === 3)
  assert(credentialText.includes(targetRow.id), '凭据应显示账本事件 ID')
  assert(credentialText.includes(targetRow.kind) && credentialText.includes('玩家命令'), `凭据应显示 kind 与来源: ${credentialText}`)
  assert(credentialText.includes('1.7.0') && credentialText.includes('schemaVersion 1'), `凭据应显示原目录与 schema 版本: ${credentialText}`)
  assert(await credentialButton.getAttribute('aria-expanded') === 'true', '凭据按钮 aria-expanded 未更新')
  await receipt.screenshot({ path: `${out}/1440-opening-receipt-expanded.png` })
  await openingToggle.click()
  assert(JSON.stringify(await openingRows()) === JSON.stringify([3, 4, 5, 6, 7, 8]), '收起后应回到最近 6 件')
  await credential.waitFor({ state: 'detached' })
  assert(await page.locator('[data-trail-credential-panel="3"]').count() === 0, '收起全卷时应同时卸载展开的凭据')
  await openingToggle.click()
  assert(await page.locator('[data-trail-credential="3"]').getAttribute('aria-expanded') === 'false', '重新展开全卷后凭据应保持收起')
  await openingToggle.click()

  const rowsAfterOpening = await ledgerRows(worldId)
  assert(JSON.stringify(rowsAfterOpening) === JSON.stringify(rowsBefore), '开局卷展开改写账本')

  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: 980 })
    await page.locator('.p7b-section-nav').screenshot({ path: `${out}/${width}-section-nav.png` })
  }
  await page.setViewportSize({ width: 1440, height: 1000 })

  await page.getByRole('button', { name: '收起正式开局卷' }).click()
  await page.locator('.goal-seal').click()
  await page.locator('.save-folio').waitFor({ state: 'visible' })
  await page.locator('.save-folio-head').click()
  const formal = page.locator('.save-folio-formal')
  await formal.waitFor({ state: 'visible' })
  const saveRows = () => page.locator('.save-folio-formal-trail li').evaluateAll(nodes => nodes.map(node => Number(node.getAttribute('data-trail-seq'))))
  await page.waitForFunction(() => document.querySelectorAll('.save-folio-formal-trail li').length >= 6, null, { timeout: 15000 })
  assert(JSON.stringify(await saveRows()) === JSON.stringify([3, 4, 5, 6, 7, 8]), `存档默认应显示最近 6 件: ${JSON.stringify(await saveRows())}`)
  const saveToggle = page.locator('.save-folio-trail-toggle')
  assert(await saveToggle.count() === 1, '超过 6 件时存档卷应出现展开入口')
  assert(flat(await saveToggle.innerText()).includes('展开全卷 8 件'), `存档展开入口件数不符: ${await saveToggle.innerText()}`)
  assert(flat(await page.locator('.save-folio-formal-trailnote').innerText()).includes('序列 1–8 连续'), '存档序列自检未覆盖全卷')
  await saveToggle.click()
  assert(JSON.stringify(await saveRows()) === JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8]), `存档展开后应显示全 8 件: ${JSON.stringify(await saveRows())}`)
  assert(await page.locator('.save-folio-formal-trail').getAttribute('data-replay-expanded') === 'true', '存档展开态钩子未更新')
  const saveFirst = flat(await page.locator('.save-folio-formal-trail li').first().innerText())
  assert(saveFirst.includes('建立世界'), `存档展开后首件应为建立世界: ${saveFirst}`)
  await page.locator('.save-folio-formal [data-trail-credential="3"]').click()
  const saveCredential = page.locator('.save-folio-formal [data-trail-credential-panel="3"]')
  await saveCredential.waitFor({ state: 'visible' })
  assert(flat(await saveCredential.innerText()).includes(targetRow.id), '存档卷凭据应与开局卷引用同一事件 ID')
  assert(flat(await saveCredential.innerText()).includes('1.7.0'), '存档卷凭据应显示原目录版本')
  await page.locator('.save-folio-formal [data-trail-credential="3"]').click()
  await saveCredential.waitFor({ state: 'detached' })
  assert(flat(await saveToggle.innerText()).includes('收起至最近 6 件'), `展开后入口文案不符: ${await saveToggle.innerText()}`)

  // 三档几何：展开后长链在存档栏内不横向溢出。
  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: 980 })
    await formal.scrollIntoViewIfNeeded()
    const box = await formal.evaluate(node => ({ scroll: node.scrollWidth, client: node.clientWidth }))
    assert(box.scroll <= box.client + 1, `${width}px 展开后的正式卷栏横向溢出: ${box.scroll}/${box.client}`)
    await formal.screenshot({ path: `${out}/${width}-save-formal-expanded.png` })
  }
  await page.setViewportSize({ width: 1440, height: 1000 })
  await saveToggle.click()
  assert(JSON.stringify(await saveRows()) === JSON.stringify([3, 4, 5, 6, 7, 8]), '存档收起后应回到最近 6 件')

  const rowsAfterSave = await ledgerRows(worldId)
  assert(JSON.stringify(rowsAfterSave) === JSON.stringify(rowsBefore), '存档展开/收起改写账本')
  const sentinel = await page.evaluate(() => localStorage.getItem('guanyuan.save.v1'))
  assert(sentinel === 'replay-sentinel', `guanyuan.save.v1 被改写: ${sentinel}`)

  console.log(`P7b formal full replay contract: passed (world=${worldId.slice(-8)}, ledger=8, replay=6→8→6, read-only)`)
} finally {
  await browser.close()
}
