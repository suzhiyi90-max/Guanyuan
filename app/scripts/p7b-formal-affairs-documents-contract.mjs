/**
 * P7b 交接 F 补 / 事务盘正式卷文书线 定向契约。
 *
 * 两条真实用户路径：
 * A. 立卷 → 签一份详文 → 据实报部 → 回事务盘：右侧「同时在走的几条线」出现
 *    「正式卷文书 1 件 · 报部 据实开报」，行内「待批 1 · 已批 0 · 最近 详文 · 第 1 版 · 已签发」，
 *    点该行回到正式开局卷，报部回执仍在。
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

const openAffairs = async () => {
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
  text: flat(await line.innerText()),
})

const assertReadyLine = async (line, stage) => {
  const facts = await lineFacts(line)
  assert(facts.total === '1', `${stage}: 文书件数应为 1: ${facts.total}`)
  assert(facts.pending === '1' && facts.decided === '0', `${stage}: 待批/已批计数不符: ${facts.pending}/${facts.decided}`)
  assert(facts.report === 'reported', `${stage}: 报部状态应为 reported: ${facts.report}`)
  assert(facts.text.includes('正式卷文书 1 件') && facts.text.includes('报部 据实开报'), `${stage}: 行首文案缺文书/报部口径: ${facts.text}`)
  assert(facts.text.includes('待批 1 · 已准 0 · 已驳 0'), `${stage}: 待批/已准/已驳文案不符: ${facts.text}`)
  assert(facts.text.includes('最近 详文 · 第 1 版 · 已签发'), `${stage}: 最近文书文案不符: ${facts.text}`)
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
  await page.locator('[data-ledger-report="actual"]').click()
  await page.locator('[data-report-confirm="actual"]').click()
  await page.waitForFunction(() => {
    const node = document.querySelector('.p7b-ledger-report')
    return Boolean(node) && node.getAttribute('data-report-plan') === 'already-reported'
  }, null, { timeout: 25000 })
  await page.getByRole('button', { name: '返回立志纸' }).click()
  await page.locator('.p7b-opening-paper').waitFor({ state: 'detached' })

  // 路径 A：事务盘出现只读文书线，点击回到同一正式卷。
  const line = await openAffairs()
  const first = await assertReadyLine(line, '路径A')
  await page.locator('.affairs-side').screenshot({ path: `${out}/1440-affairs.png` })
  await line.click()
  await page.locator('.p7b-opening-paper').waitFor({ state: 'visible', timeout: 30000 })
  assert(flat(await page.locator('.p7b-report-done').innerText()).includes('据实开报'), '从事务盘进入后报部回执丢失')
  await page.getByRole('button', { name: '返回立志纸' }).click()
  await page.locator('.p7b-opening-paper').waitFor({ state: 'detached' })

  // 路径 B：重开页面后同一行仍在，账本不新增。
  await page.reload({ waitUntil: 'domcontentloaded' })
  const prologueBack = await page.locator('.prologue').waitFor({ state: 'visible', timeout: 6000 }).then(() => true).catch(() => false)
  if (prologueBack) await startGame()
  else await page.locator('.today-aside').waitFor({ state: 'visible' })
  const reopened = await openAffairs()
  await assertReadyLine(reopened, '路径B')
  const rows = await ledgerRows(worldId)
  assert(rows.length === 4 && rows[3].kind === 'ledger.reported', `重开后账本不符: ${rows.map(row => row.kind).join(',')}`)
  const sentinel = await page.evaluate(() => localStorage.getItem('guanyuan.save.v1'))
  assert(sentinel === 'affairs-documents-sentinel', `guanyuan.save.v1 被改写: ${sentinel}`)

  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: 980 })
    const box = await reopened.evaluate(node => ({ scroll: node.scrollWidth, client: node.clientWidth }))
    assert(box.scroll <= box.client + 1, `${width}px 事务盘文书线横向溢出: ${box.scroll}/${box.client}`)
    await page.locator('.affairs-side').screenshot({ path: `${out}/${width}-affairs.png` })
  }

  assert(pageErrors.length === 0, `浏览器运行时异常: ${pageErrors.join('; ')}`)
  console.log(`P7b affairs documents line contract: passed (total=1, pending=1, report=actual, ledger=4, world=${worldId.slice(-8)})`)
} finally {
  await browser.close()
}
