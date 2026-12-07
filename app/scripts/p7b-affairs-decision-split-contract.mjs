/**
 * P7b 交接 G / 事务盘正式卷文书线「批语口径」定向契约。
 *
 * 病根：v1.180 把事务盘聚合计数的「已下批语」（endorsed+rejected）直接显示成「已批 N」，
 * 玩家「批驳」一份详文后，行内同时出现「已批 1」与「最近 详文 · 第 1 版 · 已驳」——
 * 计数把驳回误标成已批准，与最近条目自相矛盾。
 *
 * 两条真实用户路径（同一卷内混合批准与驳回，验证聚合口径）：
 * A. 立卷 → 签一份详文 → 批驳 → 回事务盘：行内应为「待批 0 · 已准 0 · 已驳 1」，
 *    最近条目「详文 · 第 2 版 · 已驳」（签发 v1 → 批驳流转递增为 v2），计数与最近条目同源一致。
 * B. 回开局卷再签一份详文 → 批准 → 回事务盘：行内应为「待批 0 · 已准 1 · 已驳 1」，
 *    最近条目「详文 · 第 2 版 · 已批」（第二份 seq 更大）。
 * 另验：重开页面后同一行计数不变、账本不新增；guanyuan.save.v1 只作 sentinel，不读写删。
 *
 * 边界：只读投影口径修正，不新增 kind / registry 版本 / 信封字段，不改世界时与存档形状。
 */
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5525'
const out = process.env.P7B_DECISION_OUT ?? `${process.env.TEMP ?? '/tmp'}/guanyuan-p7b-decision-split`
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
  endorsed: await line.getAttribute('data-document-endorsed'),
  rejected: await line.getAttribute('data-document-rejected'),
  text: flat(await line.innerText()),
})

// 同源断言：聚合的「已准/已驳」计数必须与最近条目状态一致，且不得把驳回并进「已批 N」计数。
const assertLine = async (line, stage, expect) => {
  const facts = await lineFacts(line)
  assert(facts.total === expect.total, `${stage}: 文书件数应 ${expect.total}: ${facts.total}`)
  assert(facts.pending === expect.pending, `${stage}: 待批应 ${expect.pending}: ${facts.pending}`)
  assert(facts.endorsed === expect.endorsed, `${stage}: 已准计数应 ${expect.endorsed}（机读钩子缺失即旧口径）: ${facts.endorsed}`)
  assert(facts.rejected === expect.rejected, `${stage}: 已驳计数应 ${expect.rejected}（机读钩子缺失即旧口径）: ${facts.rejected}`)
  assert(facts.text.includes(`待批 ${expect.pending} · 已准 ${expect.endorsed} · 已驳 ${expect.rejected}`),
    `${stage}: 行内批语口径不符: ${facts.text}`)
  assert(facts.text.includes(expect.latest), `${stage}: 最近条目应为「${expect.latest}」: ${facts.text}`)
  return facts
}

try {
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.locator('.prologue').waitFor({ state: 'visible' })
  await page.evaluate(() => localStorage.setItem('guanyuan.save.v1', 'decision-split-sentinel'))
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

  // 路径 A：签一份详文 → 批驳。
  await page.locator('[data-issue-document="xiangwen"]').click()
  await page.waitForFunction(() => document.querySelectorAll('.p7b-documents-list > li').length === 1, null, { timeout: 25000 })
  await page.locator('[data-document-decide="rejected"]').first().click()
  await page.locator('[data-document-confirm="rejected"]').click()
  await page.waitForFunction(() => {
    const node = document.querySelector('.p7b-documents-list > li')
    return Boolean(node) && node.getAttribute('data-document-status') === 'rejected'
  }, null, { timeout: 25000 })
  await leaveOpening()

  const lineA = await openAffairs()
  await assertLine(lineA, '路径A(批驳)', {
    total: '1', pending: '0', endorsed: '0', rejected: '1',
    latest: '最近 详文 · 第 2 版 · 已驳',
  })
  await page.locator('.affairs-side').screenshot({ path: `${out}/1440-affairs-rejected.png` })

  // 路径 B：回开局卷再签一份详文 → 批准，验证混合聚合。
  await lineA.click()
  await page.locator('.p7b-opening-paper').waitFor({ state: 'visible', timeout: 30000 })
  await page.locator('[data-issue-document="xiangwen"]').click()
  await page.waitForFunction(() => document.querySelectorAll('.p7b-documents-list > li').length === 2, null, { timeout: 25000 })
  await page.locator('[data-document-decide="endorsed"]').first().click()
  await page.locator('[data-document-confirm="endorsed"]').click()
  await page.waitForFunction(() => {
    return document.querySelector('.p7b-documents-list > li[data-document-status="issued"]') === null
      && document.querySelectorAll('.p7b-documents-list > li[data-document-status="endorsed"]').length === 1
  }, null, { timeout: 25000 })
  await leaveOpening()
  await page.waitForFunction(() => document.activeElement?.getAttribute('data-formal-entry') === 'documents', null, { timeout: 8000 })
  assert(await page.locator('.main-nav .nav-items button').filter({ hasText: '事务' }).getAttribute('aria-current') === 'page',
    '混合决策卷返回事务盘后未留在原工作面')

  const lineB = await openAffairs()
  await assertLine(lineB, '路径B(再签并批准)', {
    total: '2', pending: '0', endorsed: '1', rejected: '1',
    latest: '最近 详文 · 第 2 版 · 已批',
  })

  // 重开页面：同一行计数不变、账本不新增。
  await page.reload({ waitUntil: 'domcontentloaded' })
  const prologueBack = await page.locator('.prologue').waitFor({ state: 'visible', timeout: 6000 }).then(() => true).catch(() => false)
  if (prologueBack) await startGame()
  else await page.locator('.today-aside').waitFor({ state: 'visible' })
  const reopened = await openAffairs()
  await assertLine(reopened, '重开', {
    total: '2', pending: '0', endorsed: '1', rejected: '1',
    latest: '最近 详文 · 第 2 版 · 已批',
  })
  const rows = await ledgerRows(worldId)
  // genesis 2 + 签发 1 + 批驳 1 + 签发 1 + 批准 1 = 6 件。
  assert(rows.length === 6 && rows[3].kind === 'document.transitioned' && rows[5].kind === 'document.transitioned',
    `重开后账本不符: ${rows.map(row => row.kind).join(',')}`)
  const sentinel = await page.evaluate(() => localStorage.getItem('guanyuan.save.v1'))
  assert(sentinel === 'decision-split-sentinel', `guanyuan.save.v1 被改写: ${sentinel}`)

  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: 980 })
    const box = await reopened.evaluate(node => ({ scroll: node.scrollWidth, client: node.clientWidth }))
    assert(box.scroll <= box.client + 1, `${width}px 事务盘文书线横向溢出: ${box.scroll}/${box.client}`)
    await page.locator('.affairs-side').screenshot({ path: `${out}/${width}-affairs.png` })
  }

  assert(pageErrors.length === 0, `浏览器运行时异常: ${pageErrors.join('; ')}`)
  console.log(`P7b affairs decision-split contract: passed (total=2, endorsed=1, rejected=1, ledger=6, world=${worldId.slice(-8)})`)
} finally {
  await browser.close()
}
