/**
 * P7b 交接 E / 正式卷文书链最小可用路径 定向契约。
 *
 * 两条真实用户路径：
 * A. 立卷后案头签一份详文：入卷一条 document.issued、文书卡显示「详文 · 第 1 版 · 已签发」，
 *    账本第 3 件即该签发事件；填写玩家批语后「批（准）」升至第 2 版，流转与批语同源回放。
 * B. 收卷 → 存档栏与案头头条同源显示「文书 1 件」；重开开局卷（重新从 IndexedDB 读数）
 *    详文与批语仍在；再签呈文、以空白批语批驳并再次重开，呈文状态与 unknown 留白一致。
 *
 * 边界（不掩盖）：
 * - 只写既有 document.issued / document.transitioned 两条意图，不新增 kind、不升 registry 版本。
 * - 不碰 guanyuan.save.v1（sentinel 前后一致），不迁移预览档、不改世界时。
 * - 批语只取玩家输入并 trim；空白仍写 unknown，不由界面或 AI 代写。
 * - 不验并发双提交、不验文书正文（Document 契约没有正文字段）。
 */
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5521'
const out = process.env.P7B_DOCUMENT_OUT ?? `${process.env.TEMP ?? '/tmp'}/guanyuan-p7b-document`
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
    document: row.event?.payload?.document,
    documentId: row.event?.payload?.documentId,
    action: row.event?.payload?.action,
    note: row.event?.payload?.note,
  })).sort((a, b) => a.seq - b.seq)
}, worldId)

const documentCards = () => page.locator('.p7b-documents-list > li').evaluateAll(nodes => nodes.map(node => ({
  id: node.getAttribute('data-document-id'),
  status: node.getAttribute('data-document-status'),
  statusLabel: node.querySelector('[data-document-status-label]')?.textContent?.trim() ?? '',
  head: node.querySelector('.p7b-document-head')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
  meta: node.querySelector('.p7b-document-meta')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
  notes: [...node.querySelectorAll('[data-document-note-text]')].map(item => item.textContent?.replace(/\s+/g, ' ').trim() ?? ''),
  decide: [...node.querySelectorAll('[data-document-decide]')].map(button => button.getAttribute('data-document-decide')),
})))

const waitForDocuments = count => page.waitForFunction(expected => {
  return document.querySelectorAll('.p7b-documents-list > li').length === expected
}, count, { timeout: 25000 })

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
  await page.evaluate(() => localStorage.setItem('guanyuan.save.v1', 'document-sentinel'))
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

  const playerRow = page.locator('.p7b-opening-receipt dl > div').filter({ hasText: '玩家' })
  const personId = flat(await playerRow.locator('dd').innerText())
  assert(personId.length > 0, '回执缺玩家 personId')

  // 路径 A：立卷时还没有文书。
  const board = page.locator('.p7b-opening-documents')
  await board.waitFor({ state: 'visible' })
  assert(await board.getAttribute('data-document-count') === '0', '立卷时文书件数应为 0')
  assert(await page.locator('.p7b-documents-list > li').count() === 0, '立卷时不应有文书卡')
  assert(flat(await board.innerText()).includes('尚无文书'), `空态文案不符: ${flat(await board.innerText())}`)

  // 签发一份详文
  await page.locator('[data-issue-document="xiangwen"]').click()
  await waitForDocuments(1)
  const issued = await documentCards()
  assert(issued.length === 1, `签发后应有一张文书卡，实得 ${issued.length}`)
  assert(issued[0].head.includes('详文'), `文书种类应为详文: ${issued[0].head}`)
  assert(issued[0].head.includes('第 1 版'), `新签发应为第 1 版: ${issued[0].head}`)
  assert(issued[0].status === 'issued' && issued[0].statusLabel === '已签发', `新签发状态不符: ${JSON.stringify(issued[0])}`)
  assert(issued[0].meta.includes('签发 seq 3'), `签发序号应为账本第 3 件: ${issued[0].meta}`)
  assert(issued[0].decide.join(',') === 'endorsed,rejected', `已签发文书应给两条批语入口: ${issued[0].decide.join(',')}`)
  assert(await board.getAttribute('data-document-count') === '1', '文书件数未随签发更新')
  assert(flat(await page.locator('.p7b-opening-trail header').innerText()).includes('序列 1–3 连续'), '签发后账本序列自检不符')

  const afterIssue = await ledgerRows(worldId)
  assert(afterIssue.length === 3, `签发后账本应为 3 件，实得 ${afterIssue.length}`)
  assert(afterIssue[2].kind === 'document.issued', `第 3 件应为 document.issued: ${afterIssue[2].kind}`)
  assert(afterIssue[2].source === 'player-command', `签发来源应为 player-command: ${afterIssue[2].source}`)
  assert(afterIssue[2].document?.kind === 'xiangwen', `签发种类应为 xiangwen: ${JSON.stringify(afterIssue[2].document)}`)
  assert(afterIssue[2].document?.version === 1 && afterIssue[2].document?.status === 'issued', '签发文书的版本/状态不符')
  assert(afterIssue[2].document?.issuer === personId && afterIssue[2].document?.holder === personId, `签发人/持有人应为本卷玩家: ${JSON.stringify(afterIssue[2].document)}`)
  assert(JSON.stringify(afterIssue[2].document?.copyOf) === JSON.stringify({ kind: 'not-generated' }), `副本来源应留空: ${JSON.stringify(afterIssue[2].document?.copyOf)}`)

  // 批（准）：批语完全来自玩家输入，命令边界只去除首尾空白。
  await page.locator('[data-document-note]').first().fill('  所陈尚可，准。  ')
  await page.locator('[data-document-decide="endorsed"]').first().click()
  await page.waitForFunction(() => {
    const node = document.querySelector('.p7b-documents-list > li')
    return Boolean(node) && node.getAttribute('data-document-status') === 'endorsed'
  }, null, { timeout: 25000 })
  const decided = await documentCards()
  assert(decided[0].head.includes('第 2 版'), `批后应升到第 2 版: ${decided[0].head}`)
  assert(decided[0].statusLabel === '已批', `批后状态应为已批: ${decided[0].statusLabel}`)
  assert(decided[0].meta.includes('批（准） seq 4'), `流转行应记批（准）: ${decided[0].meta}`)
  assert(decided[0].notes.includes('批语：所陈尚可，准。'), `文书卡未回放玩家批语: ${JSON.stringify(decided[0].notes)}`)
  assert(decided[0].decide.length === 0, `已批文书不应再出现批语入口: ${decided[0].decide.join(',')}`)

  const afterDecide = await ledgerRows(worldId)
  assert(afterDecide.length === 4, `批后账本应为 4 件，实得 ${afterDecide.length}`)
  assert(afterDecide[3].kind === 'document.transitioned', `第 4 件应为 document.transitioned: ${afterDecide[3].kind}`)
  assert(afterDecide[3].action === 'endorsed', `流转动作应为 endorsed: ${afterDecide[3].action}`)
  assert(JSON.stringify(afterDecide[3].note) === JSON.stringify({ kind: 'value', value: '所陈尚可，准。' }), `批语应为 trim 后的玩家原话: ${JSON.stringify(afterDecide[3].note)}`)
  assert(afterDecide[3].documentId === afterDecide[2].document?.id, '流转未指向同一份文书')

  const sentinel = await page.evaluate(() => localStorage.getItem('guanyuan.save.v1'))
  assert(sentinel === 'document-sentinel', `guanyuan.save.v1 被改写: ${sentinel}`)

  await receipt.screenshot({ path: `${out}/1440-receipt-document.png` })

  // 路径 B：收卷 → 存档栏与案头头条同源。
  await page.getByRole('button', { name: '收起正式开局卷' }).click()
  const strip = page.locator('.today-aside .formal-world-strip')
  await strip.waitFor({ state: 'visible' })
  await page.waitForFunction(() => {
    const node = document.querySelector('.today-aside .formal-world-strip')
    return Boolean(node) && node.textContent.includes('文书 1 件')
  }, null, { timeout: 15000 })
  const stripText = flat(await strip.innerText())
  assert(stripText.includes('已入卷 4 件'), `案头条件数未更新: ${stripText}`)
  assert(stripText.includes('文书 1 件'), `案头条未带文书件数: ${stripText}`)

  await page.locator('.goal-seal').click()
  await page.locator('.save-folio').waitFor({ state: 'visible' })
  await page.locator('.save-folio-head').click()
  const formal = page.locator('.save-folio-formal')
  await formal.waitFor({ state: 'visible' })
  await page.waitForFunction(() => {
    const node = document.querySelector('.save-folio-formal-headline')
    return Boolean(node) && node.textContent.includes('文书 1 件')
  }, null, { timeout: 15000 })
  const formalText = flat(await formal.innerText())
  assert(formalText.includes('已入卷 4 件') && formalText.includes('文书 1 件'), `存档正式卷栏与案头不同源: ${formalText}`)

  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: 980 })
    await formal.scrollIntoViewIfNeeded()
    const box = await formal.evaluate(node => ({ scroll: node.scrollWidth, client: node.clientWidth }))
    assert(box.scroll <= box.client + 1, `${width}px 正式卷栏横向溢出: ${box.scroll}/${box.client}`)
  }

  // 路径 B：重开开局卷后，详文与批语从 IndexedDB 一致回放；再签一份呈文并再次收卷重开。
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.getByRole('button', { name: /P7b 嘉靖二年·沛县 · 正式开局/ }).click()
  const reopened = page.locator('.p7b-opening-receipt')
  await reopened.waitFor({ state: 'visible', timeout: 30000 })
  await waitForDocuments(1)
  const replayed = await documentCards()
  assert(replayed[0].status === 'endorsed' && replayed[0].head.includes('第 2 版'), `重开后文书回放不符: ${JSON.stringify(replayed[0])}`)
  assert(replayed[0].decide.length === 0, '重开后已批文书仍出现批语入口')
  assert(replayed[0].meta.includes('批（准） seq 4'), `重开后流转溯源缺失: ${replayed[0].meta}`)
  assert(replayed[0].notes.includes('批语：所陈尚可，准。'), `重开后玩家批语丢失: ${JSON.stringify(replayed[0].notes)}`)

  await page.locator('[data-issue-document="chengwen"]').click()
  await waitForDocuments(2)
  const withChengwen = await documentCards()
  assert(withChengwen[1].head.includes('呈文') && withChengwen[1].head.includes('第 1 版'), `呈文签发卡不符: ${JSON.stringify(withChengwen[1])}`)
  assert(withChengwen[1].status === 'issued' && withChengwen[1].meta.includes('签发 seq 5'), `呈文签发状态或序号不符: ${JSON.stringify(withChengwen[1])}`)
  const afterChengwen = await ledgerRows(worldId)
  assert(afterChengwen.length === 5 && afterChengwen[4].kind === 'document.issued', `呈文应只追加第 5 件签发事件: ${JSON.stringify(afterChengwen)}`)
  assert(afterChengwen[4].source === 'player-command' && afterChengwen[4].document?.kind === 'chengwen', `呈文事件来源或种类不符: ${JSON.stringify(afterChengwen[4])}`)
  assert(afterChengwen[4].document?.issuer === personId && afterChengwen[4].document?.holder === personId, '呈文签发人/持有人应为本卷玩家')

  // 同一真实路径补看输入态：窄屏可完整输入，随后用纯空白覆盖以验 unknown。
  await page.locator('[data-document-note]').fill('待核，不预写结论')
  await page.setViewportSize({ width: 512, height: 980 })
  const inputBox = await page.locator('.p7b-opening-documents').evaluate(node => ({ scroll: node.scrollWidth, client: node.clientWidth }))
  assert(inputBox.scroll <= inputBox.client + 1, `512px 批语输入态横向溢出: ${inputBox.scroll}/${inputBox.client}`)
  await page.locator('.p7b-opening-documents').screenshot({ path: `${out}/512-document-note-input.png` })
  await page.setViewportSize({ width: 1440, height: 1000 })

  // 绕过 textarea maxLength 直调命令：超长批语在提交前拒绝，账本不变。
  const overlong = await page.evaluate(async id => {
    const api = await import('/src/game/p7b-opening.ts')
    return api.decideP7bOpeningDocument(id, 'rejected', '长'.repeat(241))
  }, withChengwen[1].id)
  assert(overlong.status === 'blocked' && overlong.reason === 'p7b-document-note-too-long', `超长批语未被命令边界拒绝: ${JSON.stringify(overlong)}`)
  assert((await ledgerRows(worldId)).length === 5, '超长批语拒绝后账本不应新增事件')

  // 路径 B：呈文以纯空白批语批驳，仍按旧口径写 unknown，不伪造玩家意见。
  await page.locator('[data-document-note]').fill('   ')
  await page.locator('[data-document-decide="rejected"]').click()
  await page.waitForFunction(() => {
    const cards = document.querySelectorAll('.p7b-documents-list > li')
    return cards.length === 2 && cards[1]?.getAttribute('data-document-status') === 'rejected'
  }, null, { timeout: 25000 })
  const rejected = await documentCards()
  assert(rejected[1].statusLabel === '已驳' && rejected[1].head.includes('第 2 版'), `呈文批驳状态不符: ${JSON.stringify(rejected[1])}`)
  assert(rejected[1].notes.includes('批语留白'), `空白批语应如实显示留白: ${JSON.stringify(rejected[1].notes)}`)
  const afterReject = await ledgerRows(worldId)
  assert(afterReject.length === 6 && afterReject[5].kind === 'document.transitioned', `批驳应只追加第 6 件流转事件: ${JSON.stringify(afterReject)}`)
  assert(afterReject[5].action === 'rejected' && JSON.stringify(afterReject[5].note) === JSON.stringify({ kind: 'unknown' }), `空白批语应写 unknown: ${JSON.stringify(afterReject[5])}`)

  await page.getByRole('button', { name: '收起正式开局卷' }).click()
  await openFormalFromSave()
  await waitForDocuments(2)
  const replayedBoth = await documentCards()
  assert(replayedBoth[0].head.includes('详文') && replayedBoth[0].status === 'endorsed' && replayedBoth[0].notes.includes('批语：所陈尚可，准。'), `重开后详文或批语丢失: ${JSON.stringify(replayedBoth)}`)
  assert(replayedBoth[1].head.includes('呈文') && replayedBoth[1].status === 'rejected' && replayedBoth[1].notes.includes('批语留白'), `重开后呈文状态或留白丢失: ${JSON.stringify(replayedBoth)}`)

  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: 980 })
    const box = await page.locator('.p7b-opening-documents').evaluate(node => ({ scroll: node.scrollWidth, client: node.clientWidth }))
    assert(box.scroll <= box.client + 1, `${width}px 文书块横向溢出: ${box.scroll}/${box.client}`)
    await page.mouse.move(0, 0)
    await page.locator('.p7b-opening-documents').screenshot({ path: `${out}/${width}-documents.png` })
  }

  const finalRows = await ledgerRows(worldId)
  assert(finalRows.length === 6, `只读重开后账本不应新增事件，实得 ${finalRows.length}`)
  const finalSentinel = await page.evaluate(() => localStorage.getItem('guanyuan.save.v1'))
  assert(finalSentinel === 'document-sentinel', `重开后 guanyuan.save.v1 被改写: ${finalSentinel}`)

  console.log(`P7b formal document contract: passed (world=${tail}, ledger=6, documents=2, xiangwen=endorsed-v2-player-note, chengwen=rejected-v2-unknown-note)`)
} finally {
  await browser.close()
}
