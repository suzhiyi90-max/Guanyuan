/**
 * P7b 交接 E/K / 正式卷文书链最小可用路径 定向契约。
 *
 * 两条真实用户路径：
 * A. 立卷后案头签一份详文，填写玩家批语并批准，再依次用印、归档；事务盘最近条目
 *    与存档栏同读账本，收卷重开后完整流转仍在。
 * B. 再签呈文、出示留痕后以空白批语批驳并再次重开，出示与驳回均按账本回放。
 *
 * 边界（不掩盖）：
 * - 只写既有 document.issued / document.transitioned 两条意图，不新增 kind、不升 registry 版本。
 * - 不碰 guanyuan.save.v1（sentinel 前后一致），不迁移预览档、不改世界时。
 * - 批语只取玩家输入并 trim；空白仍写 unknown，用印／归档不伪造批语。
 * - 驳回后不可进入本节点的用印／归档路径；不验并发双提交或文书正文。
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
  transitions: [...node.querySelectorAll('[data-document-transition]')].map(button => button.getAttribute('data-document-transition')),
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

  const playerRow = page.locator('.p7b-opening-receipt dl > div').filter({ has: page.locator('dt').getByText('玩家', { exact: true }) })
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
  await page.waitForFunction(() => {
    const active = document.activeElement
    if (!(active instanceof HTMLElement) || !active.hasAttribute('data-document-result')) return false
    const scroller = document.querySelector('.p7b-opening-paper')
    const header = document.querySelector('.p7b-opening-head')
    const nav = document.querySelector('.p7b-section-nav')
    const rect = active.getBoundingClientRect()
    const visible = scroller?.getBoundingClientRect()
    const headerBottom = header?.getBoundingClientRect().bottom ?? visible?.top ?? 0
    const navBottom = nav?.getAttribute('data-stuck') === 'true' ? nav.getBoundingClientRect().bottom : headerBottom
    return active.getAttribute('data-return-highlight') === 'true'
      && Boolean(visible) && rect.top >= navBottom - 1 && rect.bottom <= visible.bottom
  }, null, { timeout: 4000 })
  assert(await page.locator('.p7b-section-nav button[aria-current="location"]').innerText() === '文书',
    '签发后卷内目录未定位到文书段')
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
  const reloadWithDraft = await page.evaluate(() => {
    const event = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(event)
    return event.defaultPrevented
  })
  assert(reloadWithDraft, '有可批文书的未提交批语时，刷新／关闭应触发离开提醒')
  await page.locator('[data-document-decide="endorsed"]').first().click()
  const decisionReview = page.locator('[data-document-review="endorsed"]')
  await decisionReview.waitFor({ state: 'visible' })
  assert((await decisionReview.innerText()).includes('所陈尚可，准。'), '批答复核应固定展示将要入卷的批语')
  assert((await ledgerRows(worldId)).length === 3, '首次选择批准只应展开复核，不应写入')
  await page.locator('[data-document-cancel="endorsed"]').click()
  await decisionReview.waitFor({ state: 'detached' })
  assert((await ledgerRows(worldId)).length === 3, '取消批答复核不应写入')
  await page.locator('[data-document-decide="endorsed"]').first().click()
  await page.locator('[data-document-confirm="endorsed"]').click()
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
  await page.waitForFunction(id => document.activeElement?.getAttribute('data-document-result') === id, decided[0].id)

  const afterDecide = await ledgerRows(worldId)
  assert(afterDecide.length === 4, `批后账本应为 4 件，实得 ${afterDecide.length}`)
  assert(afterDecide[3].kind === 'document.transitioned', `第 4 件应为 document.transitioned: ${afterDecide[3].kind}`)
  assert(afterDecide[3].action === 'endorsed', `流转动作应为 endorsed: ${afterDecide[3].action}`)
  assert(JSON.stringify(afterDecide[3].note) === JSON.stringify({ kind: 'value', value: '所陈尚可，准。' }), `批语应为 trim 后的玩家原话: ${JSON.stringify(afterDecide[3].note)}`)
  assert(afterDecide[3].documentId === afterDecide[2].document?.id, '流转未指向同一份文书')

  // 路径 A 续：只有已批准才可用印，只有已用印才可归档；越序直调不得写账本。
  assert(decided[0].transitions.join(',') === 'sealed', `已批准文书应只出现用印入口: ${decided[0].transitions.join(',')}`)
  const prematureFile = await page.evaluate(async id => {
    const api = await import('/src/game/p7b-opening.ts')
    return api.transitionP7bOpeningDocument(id, 'filed')
  }, afterDecide[2].document?.id)
  assert(prematureFile.status === 'blocked' && prematureFile.reason === 'p7b-document-file-requires-sealed', `未用印即归档未被拒绝: ${JSON.stringify(prematureFile)}`)
  assert((await ledgerRows(worldId)).length === 4, '越序归档拒绝后账本不应新增事件')

  await page.locator('[data-document-transition="sealed"]').click()
  await page.waitForFunction(() => document.querySelector('.p7b-documents-list > li')?.getAttribute('data-document-status') === 'sealed', null, { timeout: 25000 })
  const sealed = await documentCards()
  assert(sealed[0].head.includes('第 3 版') && sealed[0].statusLabel === '已用印', `用印后状态或版本不符: ${JSON.stringify(sealed[0])}`)
  assert(sealed[0].meta.includes('用印 seq 5') && sealed[0].transitions.join(',') === 'filed', `用印后应只给归档入口: ${JSON.stringify(sealed[0])}`)
  assert(sealed[0].notes.length === 1, `用印不得伪造成第二条批语: ${JSON.stringify(sealed[0].notes)}`)
  const afterSeal = await ledgerRows(worldId)
  assert(afterSeal.length === 5 && afterSeal[4].action === 'sealed', `用印应只追加第 5 件 sealed 事件: ${JSON.stringify(afterSeal)}`)
  assert(JSON.stringify(afterSeal[4].note) === JSON.stringify({ kind: 'unknown' }), '用印不应代写玩家批语')

  await page.locator('[data-document-transition="filed"]').click()
  await page.waitForFunction(() => document.querySelector('.p7b-documents-list > li')?.getAttribute('data-document-status') === 'filed', null, { timeout: 25000 })
  const filed = await documentCards()
  assert(filed[0].head.includes('第 4 版') && filed[0].statusLabel === '已归档', `归档后状态或版本不符: ${JSON.stringify(filed[0])}`)
  assert(filed[0].meta.includes('归档 seq 6') && filed[0].transitions.length === 0 && filed[0].decide.length === 0, `归档后仍有写入口或溯源缺失: ${JSON.stringify(filed[0])}`)
  const afterFile = await ledgerRows(worldId)
  assert(afterFile.length === 6 && afterFile[5].action === 'filed', `归档应只追加第 6 件 filed 事件: ${JSON.stringify(afterFile)}`)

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
  assert(stripText.includes('已入卷 6 件'), `案头条件数未更新: ${stripText}`)
  assert(stripText.includes('文书 1 件'), `案头条未带文书件数: ${stripText}`)

  // 同一账本投影进入事务盘：最近条目显示已归档，批准历史仍计 1，不再待批。
  await page.locator('.main-nav .nav-items button').filter({ hasText: '事务' }).click()
  const affairsLine = page.locator('.affairs-side [data-formal-documents]')
  await affairsLine.waitFor({ state: 'visible' })
  assert(await affairsLine.getAttribute('data-document-pending') === '0', '归档后事务盘仍计待批')
  assert(await affairsLine.getAttribute('data-document-endorsed') === '1' && await affairsLine.getAttribute('data-document-rejected') === '0', '归档后事务盘批准／驳回计数漂移')
  assert(flat(await affairsLine.innerText()).includes('最近 详文 · 第 4 版 · 已归档'), `事务盘最近条目未同源归档: ${flat(await affairsLine.innerText())}`)
  await affairsLine.click()
  await receipt.waitFor({ state: 'visible', timeout: 30000 })
  await page.getByRole('button', { name: '收起正式开局卷' }).click()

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
  assert(formalText.includes('已入卷 6 件') && formalText.includes('文书 1 件'), `存档正式卷栏与案头不同源: ${formalText}`)

  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: 980 })
    await formal.scrollIntoViewIfNeeded()
    const box = await formal.evaluate(node => ({ scroll: node.scrollWidth, client: node.clientWidth }))
    assert(box.scroll <= box.client + 1, `${width}px 正式卷栏横向溢出: ${box.scroll}/${box.client}`)
  }

  // 路径 B：重开开局卷后，详文完整收口链与批语从 IndexedDB 一致回放；再签一份呈文并再次收卷重开。
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.getByRole('button', { name: /P7b 嘉靖二年·沛县 · 正式开局/ }).click()
  const reopened = page.locator('.p7b-opening-receipt')
  await reopened.waitFor({ state: 'visible', timeout: 30000 })
  await waitForDocuments(1)
  const replayed = await documentCards()
  assert(replayed[0].status === 'filed' && replayed[0].head.includes('第 4 版'), `重开后文书收口回放不符: ${JSON.stringify(replayed[0])}`)
  assert(replayed[0].decide.length === 0 && replayed[0].transitions.length === 0, '重开后已归档文书仍出现写入口')
  assert(replayed[0].meta.includes('批（准） seq 4') && replayed[0].meta.includes('用印 seq 5') && replayed[0].meta.includes('归档 seq 6'), `重开后完整流转溯源缺失: ${replayed[0].meta}`)
  assert(replayed[0].notes.length === 1 && replayed[0].notes.includes('批语：所陈尚可，准。'), `重开后玩家批语丢失或伪增: ${JSON.stringify(replayed[0].notes)}`)

  await page.setViewportSize({ width: 512, height: 980 })
  await page.locator('[data-issue-document="chengwen"]').click()
  await waitForDocuments(2)
  await page.waitForFunction(() => {
    const active = document.activeElement
    if (!(active instanceof HTMLElement) || active.getAttribute('data-document-result') === null) return false
    const scroller = document.querySelector('.p7b-opening-paper')
    const header = document.querySelector('.p7b-opening-head')
    const nav = document.querySelector('.p7b-section-nav')
    const rect = active.getBoundingClientRect()
    const visible = scroller?.getBoundingClientRect()
    const headerBottom = header?.getBoundingClientRect().bottom ?? visible?.top ?? 0
    const navBottom = nav?.getAttribute('data-stuck') === 'true' ? nav.getBoundingClientRect().bottom : headerBottom
    return active.getAttribute('data-document-id') === active.getAttribute('data-document-result')
      && active.getAttribute('data-return-highlight') === 'true'
      && Boolean(visible) && rect.top >= navBottom - 1 && rect.bottom <= visible.bottom
  }, null, { timeout: 4000 })
  await page.setViewportSize({ width: 1440, height: 1000 })
  const withChengwen = await documentCards()
  assert(withChengwen[1].head.includes('呈文') && withChengwen[1].head.includes('第 1 版'), `呈文签发卡不符: ${JSON.stringify(withChengwen[1])}`)
  assert(withChengwen[1].status === 'issued' && withChengwen[1].meta.includes('签发 seq 7'), `呈文签发状态或序号不符: ${JSON.stringify(withChengwen[1])}`)
  const afterChengwen = await ledgerRows(worldId)
  assert(afterChengwen.length === 7 && afterChengwen[6].kind === 'document.issued', `呈文应只追加第 7 件签发事件: ${JSON.stringify(afterChengwen)}`)
  assert(afterChengwen[6].source === 'player-command' && afterChengwen[6].document?.kind === 'chengwen', `呈文事件来源或种类不符: ${JSON.stringify(afterChengwen[6])}`)
  assert(afterChengwen[6].document?.issuer === personId && afterChengwen[6].document?.holder === personId, '呈文签发人/持有人应为本卷玩家')
  assert(withChengwen[1].transitions.join(',') === 'presented', `已签发呈文应给出示入口: ${withChengwen[1].transitions.join(',')}`)

  // 路径 B：出示只留一条 presented 事实，状态仍为已签发、版本递增，之后仍可批语。
  await page.locator('[data-document-transition="presented"]').click()
  await page.waitForFunction(() => {
    const cards = document.querySelectorAll('.p7b-documents-list > li')
    return cards.length === 2 && cards[1]?.querySelector('.p7b-document-meta')?.textContent?.includes('出示 seq 8')
  }, null, { timeout: 25000 })
  const presented = await documentCards()
  assert(presented[1].status === 'issued' && presented[1].head.includes('第 2 版'), `出示后应保持已签发并递增版本: ${JSON.stringify(presented[1])}`)
  assert(presented[1].decide.join(',') === 'endorsed,rejected', '出示后不应关闭批语入口')
  const afterPresent = await ledgerRows(worldId)
  assert(afterPresent.length === 8 && afterPresent[7].action === 'presented', `出示应只追加第 8 件 presented 事件: ${JSON.stringify(afterPresent)}`)
  assert(JSON.stringify(afterPresent[7].note) === JSON.stringify({ kind: 'unknown' }), '出示不应代写批语')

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
  assert((await ledgerRows(worldId)).length === 8, '超长批语拒绝后账本不应新增事件')

  // 路径 B：呈文出示后以纯空白批语批驳，仍按旧口径写 unknown，不伪造玩家意见。
  await page.locator('[data-document-note]').fill('   ')
  await page.locator('[data-document-decide="rejected"]').click()
  await page.locator('[data-document-confirm="rejected"]').click()
  await page.waitForFunction(() => {
    const cards = document.querySelectorAll('.p7b-documents-list > li')
    return cards.length === 2 && cards[1]?.getAttribute('data-document-status') === 'rejected'
  }, null, { timeout: 25000 })
  const rejected = await documentCards()
  assert(rejected[1].statusLabel === '已驳' && rejected[1].head.includes('第 3 版'), `呈文出示后批驳状态或版本不符: ${JSON.stringify(rejected[1])}`)
  assert(rejected[1].notes.includes('批语留白'), `空白批语应如实显示留白: ${JSON.stringify(rejected[1].notes)}`)
  assert(rejected[1].transitions.length === 0, `驳回文书不应再出现出示／用印／归档路径: ${rejected[1].transitions.join(',')}`)
  const afterReject = await ledgerRows(worldId)
  assert(afterReject.length === 9 && afterReject[8].kind === 'document.transitioned', `批驳应只追加第 9 件流转事件: ${JSON.stringify(afterReject)}`)
  assert(afterReject[8].action === 'rejected' && JSON.stringify(afterReject[8].note) === JSON.stringify({ kind: 'unknown' }), `空白批语应写 unknown: ${JSON.stringify(afterReject[8])}`)
  const rejectedFile = await page.evaluate(async id => {
    const api = await import('/src/game/p7b-opening.ts')
    return api.transitionP7bOpeningDocument(id, 'filed')
  }, rejected[1].id)
  assert(rejectedFile.status === 'blocked' && rejectedFile.reason === 'p7b-document-file-requires-sealed', `驳回后归档未被拒绝: ${JSON.stringify(rejectedFile)}`)
  assert((await ledgerRows(worldId)).length === 9, '驳回后归档拒绝不得新增事件')
  const rejectedPresent = await page.evaluate(async id => {
    const api = await import('/src/game/p7b-opening.ts')
    return api.transitionP7bOpeningDocument(id, 'presented')
  }, rejected[1].id)
  assert(rejectedPresent.status === 'blocked' && rejectedPresent.reason === 'p7b-document-present-requires-issued', `驳回后出示未被拒绝: ${JSON.stringify(rejectedPresent)}`)
  assert((await ledgerRows(worldId)).length === 9, '驳回后出示拒绝不得新增事件')

  await page.getByRole('button', { name: '收起正式开局卷' }).click()
  await openFormalFromSave()
  await waitForDocuments(2)
  const replayedBoth = await documentCards()
  assert(replayedBoth[0].head.includes('详文') && replayedBoth[0].status === 'filed' && replayedBoth[0].head.includes('第 4 版') && replayedBoth[0].notes.includes('批语：所陈尚可，准。'), `重开后详文收口或批语丢失: ${JSON.stringify(replayedBoth)}`)
  assert(replayedBoth[1].head.includes('呈文') && replayedBoth[1].head.includes('第 3 版') && replayedBoth[1].status === 'rejected' && replayedBoth[1].meta.includes('出示 seq 8') && replayedBoth[1].notes.includes('批语留白'), `重开后呈文出示、状态或留白丢失: ${JSON.stringify(replayedBoth)}`)

  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: 980 })
    const box = await page.locator('.p7b-opening-documents').evaluate(node => ({ scroll: node.scrollWidth, client: node.clientWidth }))
    assert(box.scroll <= box.client + 1, `${width}px 文书块横向溢出: ${box.scroll}/${box.client}`)
    const overlaps = await page.evaluate(() => {
      const slip = document.querySelector('.p7b-opening-head-actions .folio-slip')?.getBoundingClientRect()
      if (!slip) return []
      return [...document.querySelectorAll('.p7b-documents-foot button')].filter(button => {
        const rect = button.getBoundingClientRect()
        return rect.left < slip.right && rect.right > slip.left && rect.top < slip.bottom && rect.bottom > slip.top
      }).map(button => button.textContent?.trim() ?? '')
    })
    assert(overlaps.length === 0, `${width}px 返回浮签遮挡签发按钮: ${overlaps.join(' / ')}`)
    await page.mouse.move(0, 0)
    await page.locator('.p7b-opening-documents').screenshot({ path: `${out}/${width}-documents.png` })
  }

  const finalRows = await ledgerRows(worldId)
  assert(finalRows.length === 9, `只读重开后账本不应新增事件，实得 ${finalRows.length}`)
  const finalSentinel = await page.evaluate(() => localStorage.getItem('guanyuan.save.v1'))
  assert(finalSentinel === 'document-sentinel', `重开后 guanyuan.save.v1 被改写: ${finalSentinel}`)

  console.log(`P7b formal document contract: passed (world=${tail}, ledger=9, documents=2, xiangwen=filed-v4-player-note, chengwen=presented-rejected-v3-unknown-note)`)
} finally {
  await browser.close()
}
