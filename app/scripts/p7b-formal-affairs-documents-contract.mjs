/**
 * P7b 交接 F 补 / 事务盘正式卷文书线 定向契约。
 *
 * 两条真实用户路径：
 * A. 立卷 → 签一份详文并批准 → 据实报部 → 回事务盘：右侧出现
 *    「待用印 1」与最近活动文书「第 2 版 · 已批」，点该行定位并高亮该文书，报部回执仍在。
 * B. 重开页面（重新从 IndexedDB 读数）→ 进事务盘：同一行仍在、计数与口径不变、账本不新增。
 *
 * 边界：只读投影，不新增 kind / registry 版本 / 信封字段，不改世界时与存档形状；
 * guanyuan.save.v1 只作 sentinel，不读写删。
 */
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5524'
const out = process.env.P7B_AFFAIRS_OUT ?? `${process.env.TEMP ?? '/tmp'}/guanyuan-p7b-affairs`
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
const page = await context.newPage()
const pageErrors = []
page.on('pageerror', error => pageErrors.push(error.message))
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
  return rows.map(row => ({ seq: row.seq, kind: row.event?.kind })).sort((a, b) => a.seq - b.seq)
}, worldId)

const startGame = async () => {
  await page.locator('.goal-card').first().click()
  await page.locator('.start-button').click()
  await page.locator('.prologue').waitFor({ state: 'detached' })
  await page.locator('.today-aside').waitFor({ state: 'visible' })
}

const openFormalFromSave = async () => {
  await page.locator('.goal-seal').click()
  await page.locator('.save-folio').waitFor({ state: 'visible' })
  await page.locator('.save-folio-head').click()
  await page.locator('.save-folio-formal').waitFor({ state: 'visible' })
  await page.getByRole('button', { name: /P7b 嘉靖二年·沛县 · 正式开局/ }).click()
  await page.locator('.p7b-opening-paper').waitFor({ state: 'visible', timeout: 30000 })
}

const leaveOpening = async () => {
  await page.locator('.p7b-opening-paper footer .primary-button').click()
  await page.locator('.p7b-opening-paper').waitFor({ state: 'detached' })
}

const leavePrologue = async () => {
  const prologueVisible = await page.locator('.prologue').isVisible().catch(() => false)
  if (!prologueVisible) return
  const globalReturn = page.locator('.return-chip')
  const paperReturn = page.locator('.prologue-return-slip')
  if (await globalReturn.isVisible().catch(() => false)) await globalReturn.click()
  else if (await paperReturn.isVisible().catch(() => false)) await paperReturn.click()
  else {
    await startGame()
    return
  }
  await page.locator('.prologue').waitFor({ state: 'detached' })
}

const openAffairs = async () => {
  await leavePrologue()
  await page.locator('.main-nav .nav-items button').filter({ hasText: '事务' }).click()
  const line = page.locator('.affairs-side [data-formal-documents]')
  await line.waitFor({ state: 'visible' })
  return line
}

const lineFacts = async line => ({
  total: await line.getAttribute('data-document-total'),
  pending: await line.getAttribute('data-document-pending'),
  decided: await line.getAttribute('data-document-decided'),
  report: await line.getAttribute('data-report-state'),
  awaitingSeal: await line.getAttribute('data-document-awaiting-seal'),
  latestId: await line.getAttribute('data-document-latest-id'),
  text: flat(await line.innerText()),
})

const assertReadyLine = async (line, stage, expectedStatus = 'endorsed') => {
  const facts = await lineFacts(line)
  assert(facts.total === '1', `${stage}: 文书件数应为 1: ${facts.total}`)
  assert(facts.pending === '0' && facts.decided === '1', `${stage}: 待批/已批计数不符: ${facts.pending}/${facts.decided}`)
  assert(Boolean(facts.latestId), `${stage}: 最近文书定位 id 缺失`)
  assert(facts.report === 'reported', `${stage}: 报部状态应为 reported: ${facts.report}`)
  assert(facts.text.includes('正式卷文书 1 件') && facts.text.includes('报部 据实开报'), `${stage}: 行首文案缺文书/报部口径: ${facts.text}`)
  if (expectedStatus === 'endorsed') {
    assert(facts.awaitingSeal === '1' && facts.text.includes('待用印 1'), `${stage}: 下一步未区分待用印: ${facts.text}`)
    assert(facts.text.includes('最近 详文 · 第 2 版 · 已批'), `${stage}: 最近文书文案不符: ${facts.text}`)
  } else {
    assert(await line.getAttribute('data-document-archived') === '1' && facts.text.includes('已归档 1'), `${stage}: 重开后归档计数不符: ${facts.text}`)
    assert(facts.text.includes('最近 详文 · 第 4 版 · 已归档'), `${stage}: 重开后最近文书版本不符: ${facts.text}`)
  }
  return facts
}

try {
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.locator('.prologue').waitFor({ state: 'visible' })
  await page.evaluate(() => localStorage.setItem('guanyuan.save.v1', 'affairs-documents-sentinel'))
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.locator('.prologue').waitFor({ state: 'visible' })

  await startGame()
  await openFormalFromSave()
  await page.locator('#p7b-player-name').fill('陈生')
  await page.getByRole('button', { name: '建立正式开局卷' }).click()
  const receipt = page.locator('.p7b-opening-receipt')
  await receipt.waitFor({ state: 'visible', timeout: 30000 })
  const worldId = await receipt.getAttribute('data-world-id')
  assert(Boolean(worldId), '正式回执缺 data-world-id')

  await page.locator('[data-issue-document="xiangwen"]').click()
  await page.waitForFunction(() => document.querySelectorAll('.p7b-documents-list > li').length === 1, null, { timeout: 25000 })
  await page.locator('[data-document-decide="endorsed"]').click()
  await page.locator('[data-document-confirm="endorsed"]').click()
  await page.waitForFunction(() => document.querySelector('.p7b-documents-list > li')?.getAttribute('data-document-status') === 'endorsed', null, { timeout: 25000 })
  await page.locator('[data-ledger-report="actual"]').click()
  await page.locator('[data-report-confirm="actual"]').click()
  await page.waitForFunction(() => {
    const node = document.querySelector('.p7b-ledger-report')
    return Boolean(node) && node.getAttribute('data-report-plan') === 'already-reported'
  }, null, { timeout: 25000 })
  await leaveOpening()

  // 路径 A：事务盘出现只读文书线，点击回到同一正式卷。
  const line = await openAffairs()
  const first = await assertReadyLine(line, '路径A')
  await page.locator('.affairs-side').screenshot({ path: `${out}/1440-affairs.png` })
  await line.click()
  await page.locator('.p7b-opening-paper').waitFor({ state: 'visible', timeout: 30000 })
  await page.waitForFunction(id => document.activeElement?.getAttribute('data-document-result') === id, first.latestId)
  assert(await page.locator(`[data-document-id="${first.latestId}"]`).getAttribute('data-return-highlight') === 'true', '事务盘进入后未定位并高亮最近文书')
  assert(flat(await page.locator('.p7b-report-done').innerText()).includes('据实开报'), '从事务盘进入后报部回执丢失')
  await leaveOpening()
  assert(await page.locator('.main-nav .nav-items button').filter({ hasText: '事务' }).getAttribute('aria-current') === 'page',
    '事务盘回卷后未返回原工作面')
  await page.waitForFunction(() => document.activeElement?.getAttribute('data-formal-entry') === 'documents', null, { timeout: 8000 })

  // 同一文书继续用印、归档：事务盘的下一步必须随真实状态变化，定位 id 始终指向最近活动。
  for (const action of ['sealed', 'filed']) {
    const current = await openAffairs()
    await current.click()
    await page.locator('.p7b-opening-paper').waitFor({ state: 'visible', timeout: 30000 })
    await page.locator(`[data-document-transition="${action}"]`).click()
    const expectedStatus = action
    await page.waitForFunction(status => document.querySelector('.p7b-documents-list > li')?.getAttribute('data-document-status') === status, expectedStatus, { timeout: 25000 })
    await leaveOpening()
    const next = await openAffairs()
    const facts = await lineFacts(next)
    assert(facts.latestId === first.latestId, `${action}: 最近活动文书 id 不应改变`)
    if (action === 'sealed') {
      assert(await next.getAttribute('data-document-awaiting-file') === '1' && facts.text.includes('待归档 1'), `用印后未显示待归档: ${facts.text}`)
    } else {
      assert(await next.getAttribute('data-document-archived') === '1' && facts.text.includes('已归档 1') && facts.text.includes('第 4 版 · 已归档'), `归档后未显示已归档: ${facts.text}`)
    }
  }

  // 路径 B：重开页面后同一行仍在，账本不新增。
  await page.reload({ waitUntil: 'domcontentloaded' })
  const prologueBack = await page.locator('.prologue').waitFor({ state: 'visible', timeout: 6000 }).then(() => true).catch(() => false)
  if (prologueBack) await startGame()
  else await page.locator('.today-aside').waitFor({ state: 'visible' })
  const reopened = await openAffairs()
  await assertReadyLine(reopened, '路径B', 'filed')
  const rows = await ledgerRows(worldId)
  assert(rows.length === 7 && rows.filter(row => row.kind === 'document.transitioned').length === 3 && rows.some(row => row.kind === 'ledger.reported'), `重开后账本不符: ${rows.map(row => row.kind).join(',')}`)
  const sentinel = await page.evaluate(() => localStorage.getItem('guanyuan.save.v1'))
  assert(sentinel === 'affairs-documents-sentinel', `guanyuan.save.v1 被改写: ${sentinel}`)

  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: 980 })
    const box = await reopened.evaluate(node => ({ scroll: node.scrollWidth, client: node.clientWidth }))
    assert(box.scroll <= box.client + 1, `${width}px 事务盘文书线横向溢出: ${box.scroll}/${box.client}`)
    await page.locator('.affairs-side').screenshot({ path: `${out}/${width}-affairs.png` })
  }

  assert(pageErrors.length === 0, `浏览器运行时异常: ${pageErrors.join('; ')}`)
  console.log(`P7b affairs documents line contract: passed (total=1, seal/file/filed projected, report=actual, ledger=7, world=${worldId.slice(-8)})`)
} finally {
  await browser.close()
}
