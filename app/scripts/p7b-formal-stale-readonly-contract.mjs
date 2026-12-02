/**
 * C-R8 / 旧参数包正式卷只读闸定向契约。
 *
 * 两条真实路径：
 * A. 当前参数卷：立卷后可签发、可走时，命令正常入卷。
 * B. 同一卷变成旧参数绑定后：回执仍可只读检阅，但签发、批语、用印归档、报部、走时的
 *    UI 入口全部停用；直接调用五条命令也必须拒绝，账本与旧预览 sentinel 不变。
 *
 * 旧参数状态只在隔离浏览器上下文内通过既有 genesis 事件的 contentPackVersion
 * 制作历史账本夹具；不注入 GameState，不读写真实用户档案，不迁移旧档。
 */
import { chromium } from 'playwright'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5527'
const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
const page = await context.newPage()
const pageErrors = []
page.on('pageerror', error => pageErrors.push(error.message))

const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}

const ledgerEvents = worldId => page.evaluate(async id => {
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
  return rows.sort((left, right) => left.seq - right.seq).map(row => row.event)
}, worldId)

try {
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.evaluate(() => localStorage.setItem('guanyuan.save.v1', 'stale-readonly-sentinel'))
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: 'P7b 嘉靖二年·沛县 · 正式开局', exact: true }).click()
  await page.getByLabel('玩家姓名').fill('陈生')
  await page.getByRole('button', { name: '建立正式开局卷', exact: true }).click()
  const receipt = page.locator('.p7b-opening-receipt')
  await receipt.waitFor({ state: 'visible', timeout: 30000 })
  const worldId = await receipt.getAttribute('data-world-id')
  assert(worldId?.startsWith('world:w6:'), `正式世界 ID 缺失: ${worldId}`)

  // 路径 A：当前参数卷的两类代表命令可写；留下待批文书供旧卷批语闸复验。
  await page.locator('[data-issue-document="xiangwen"]').click()
  await page.locator('[data-document-id]').waitFor({ state: 'visible' })
  const documentId = await page.locator('[data-document-id]').getAttribute('data-document-id')
  assert(Boolean(documentId), '当前参数卷签发文书后没有文书 ID')
  await page.locator('[data-advance="true"]').click()
  await page.waitForFunction(() => document.querySelector('.p7b-opening-receipt')?.getAttribute('data-world-period') === '午')
  const currentEvents = await ledgerEvents(worldId)
  assert(currentEvents.length === 4, `当前参数卷应有 genesis 2＋签发 1＋走时 1，实得 ${currentEvents.length}`)
  assert(currentEvents[2]?.kind === 'document.issued' && currentEvents[3]?.kind === 'world.time.advanced',
    `当前参数卷命令落账顺序异常: ${currentEvents.map(event => event.kind).join(',')}`)

  // 路径 B 前置：把同一真实账本标成历史参数包；只改隔离夹具的版本坐标。
  await page.evaluate(async id => {
    const canonical = value => {
      if (value === null || typeof value !== 'object') return JSON.stringify(value)
      if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
      return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`
    }
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('guanyuan-w6-runtime', 1)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error ?? new Error('indexeddb-open-failed'))
    })
    const transaction = db.transaction(['worldEvents', 'idempotencyRecords'], 'readwrite')
    const events = transaction.objectStore('worldEvents')
    const idempotency = transaction.objectStore('idempotencyRecords')
    const rows = await new Promise((resolve, reject) => {
      const request = events.index('worldId').getAll(id)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error ?? new Error('indexeddb-read-failed'))
    })
    const genesis = rows.find(row => row.event?.kind === 'world.initialized')
    if (!genesis) throw new Error('stale-fixture-genesis-missing')
    genesis.event.payload.contentPackVersion = 'content:p7b-opening-legacy-contract'
    events.put(genesis)
    const records = await new Promise((resolve, reject) => {
      const request = idempotency.index('worldId').getAll(id)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error ?? new Error('indexeddb-read-failed'))
    })
    const genesisRecord = records.find(record => record.eventId === genesis.event.id)
    if (!genesisRecord) throw new Error('stale-fixture-idempotency-missing')
    genesisRecord.fingerprint = canonical([
      genesis.event.requestWorldTime.day,
      genesis.event.requestWorldTime.period,
      genesis.event.kind,
      genesis.event.payload,
    ])
    idempotency.put(genesisRecord)
    await new Promise((resolve, reject) => {
      transaction.oncomplete = () => resolve(undefined)
      transaction.onerror = () => reject(transaction.error ?? new Error('indexeddb-transaction-failed'))
      transaction.onabort = () => reject(transaction.error ?? new Error('indexeddb-transaction-aborted'))
    })
    db.close()
  }, worldId)

  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: 'P7b 嘉靖二年·沛县 · 正式开局', exact: true }).click()
  await page.locator('.p7b-opening-receipt, .p7b-opening-status.is-error').waitFor({ state: 'visible' })
  assert(await page.locator('.p7b-opening-stale').count() === 1,
    `旧参数夹具未进入 stale 视图: ${(await page.locator('.p7b-opening-paper').innerText()).replace(/\s+/g, ' ')}`)
  await receipt.waitFor({ state: 'visible' })
  assert((await receipt.innerText()).includes('旧配置 · 只读'), '旧参数卷没有只读绑定标识')
  assert(await receipt.getAttribute('data-world-period') === '午', '旧参数卷检阅没有恢复既有世界时')
  const staleBaseline = await ledgerEvents(worldId)

  const writeButtons = page.locator([
    '[data-issue-document="xiangwen"]',
    '[data-issue-document="chengwen"]',
    '[data-document-decide="endorsed"]',
    '[data-document-decide="rejected"]',
    '[data-ledger-report="book"]',
    '[data-ledger-report="actual"]',
    '[data-advance="true"]',
  ].join(','))
  assert(await writeButtons.count() === 7, `旧卷应保留七个可见但停用的写入口，实得 ${await writeButtons.count()}`)
  const enabled = await writeButtons.evaluateAll(nodes => nodes.filter(node => !node.disabled).map(node => node.textContent?.trim()))

  const direct = await page.evaluate(async id => {
    const commands = await import('/src/game/p7b-opening.ts')
    return {
      advance: await commands.advanceP7bWorldOnePeriod(),
      issue: await commands.issueP7bOpeningDocument('xiangwen'),
      decide: await commands.decideP7bOpeningDocument(id, 'endorsed'),
      transition: await commands.transitionP7bOpeningDocument(id, 'sealed'),
      report: await commands.reportP7bLedger('book'),
    }
  }, documentId)
  assert(direct.advance.status === 'blocked' && direct.advance.reason === 'p7b-advance-stale-config',
    `旧参数卷走时未被命令边界拒绝: ${JSON.stringify(direct.advance)}`)
  for (const [name, result] of Object.entries({ issue: direct.issue, decide: direct.decide, transition: direct.transition, report: direct.report })) {
    assert(result.status === 'blocked' && result.reason === 'p7b-document-stale-config',
      `旧参数卷 ${name} 未被命令边界拒绝: ${JSON.stringify(result)}`)
  }
  assert(enabled.length === 0, `旧参数卷仍有可点击写入口: ${enabled.join(' / ')}`)
  assert(JSON.stringify(await ledgerEvents(worldId)) === JSON.stringify(staleBaseline), '旧参数卷拒绝后账本发生变化')
  assert(await page.evaluate(() => localStorage.getItem('guanyuan.save.v1')) === 'stale-readonly-sentinel',
    'guanyuan.save.v1 sentinel 被改写')
  assert(pageErrors.length === 0, `浏览器运行时异常: ${pageErrors.join(' | ')}`)
  console.log(`P7b stale read-only contract: passed (world=${worldId.slice(-8)}, events=${staleBaseline.length}, writes=0)`)
} finally {
  await browser.close()
}
