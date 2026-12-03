/**
 * P7b 正式卷「事实已入卷、回执读取失败」定向契约。
 *
 * 两条真实用户路径：
 * A. 签发详文已提交，随后回执读取失败：界面不得误报零写入；重新检阅后只保留一件。
 * B. 入下一时已提交，随后回执读取失败：界面不得误报零写入；重新检阅后世界时已前进。
 *
 * 故障只注入提交后的存储读取边界，不注入 GameState、不改事件载荷或账本记录。
 */
import { chromium } from 'playwright'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5535'
const browser = await chromium.launch({ headless: true })
const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}

async function ledgerRows(page, worldId) {
  return page.evaluate(async id => {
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
    return rows.sort((left, right) => left.seq - right.seq).map(row => ({
      seq: row.seq,
      kind: row.event?.kind,
      documentKind: row.event?.payload?.document?.kind,
    }))
  }, worldId)
}

async function openReadyWorld(page, displayName) {
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.locator('.prologue').waitFor({ state: 'visible' })
  await page.evaluate(() => localStorage.setItem('guanyuan.save.v1', 'post-commit-readback-sentinel'))
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.locator('.goal-card').first().click()
  await page.locator('.start-button').click()
  await page.locator('.today-aside').waitFor({ state: 'visible' })
  await page.locator('.goal-seal').click()
  await page.locator('.save-folio-head').click()
  await page.getByRole('button', { name: /P7b 嘉靖二年·沛县 · 正式开局/ }).click()
  await page.getByLabel('玩家姓名').fill(displayName)
  await page.getByRole('button', { name: '建立正式开局卷', exact: true }).click()
  const receipt = page.locator('.p7b-opening-receipt')
  await receipt.waitFor({ state: 'visible', timeout: 30000 })
  const worldId = await receipt.getAttribute('data-world-id')
  assert(Boolean(worldId), '正式回执缺 worldId')
  return worldId
}

async function armPostCommitReadFailure(page, mode) {
  await page.evaluate(async mode => {
    const { IndexedDbWorldRuntime } = await import('/src/persistence/indexeddb-world-runtime.ts')
    const prototype = IndexedDbWorldRuntime.prototype
    const original = prototype.createWorldAdapter
    let reads = 0
    prototype.createWorldAdapter = function (...args) {
      const adapter = original.apply(this, args)
      return Object.freeze({
        ...adapter,
        queries: Object.freeze({
          ...adapter.queries,
          read: async worldId => {
            reads += 1
            // 第一次是命令前置读取；第二次发生在 submit 之后的 readReceipt。
            if (reads === 2) {
              if (mode === 'null') return null
              throw new Error('p7b-contract-post-commit-readback-failed')
            }
            return adapter.queries.read(worldId)
          },
        }),
      })
    }
    window.__restoreP7bReadback = () => { prototype.createWorldAdapter = original }
  }, mode)
}

async function restoreReadback(page) {
  await page.evaluate(() => window.__restoreP7bReadback?.())
}

async function runPath(kind) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  const page = await context.newPage()
  const pageErrors = []
  page.on('pageerror', error => pageErrors.push(error.message))
  try {
    const isDocument = kind === 'document'
    const worldId = await openReadyWorld(page, isDocument ? '陈回执' : '陈走时')
    await armPostCommitReadFailure(page, isDocument ? 'throw' : 'null')
    await page.locator(isDocument ? '[data-issue-document="xiangwen"]' : '[data-advance="true"]').click()

    const expectedFeedback = isDocument ? '文书已入卷，但回执未能刷新' : '走时已入卷，但回执未能刷新'
    await page.waitForFunction(expected => {
      return [...document.querySelectorAll('.p7b-opening-error')]
        .some(element => element.textContent?.includes(expected))
    }, expectedFeedback, { timeout: 10000 }).catch(async () => {
      throw new Error(`${kind}: 提交后读取失败被误报: ${JSON.stringify(await page.locator('.p7b-opening-error').allTextContents())}`)
    })
    const feedback = (await page.locator('.p7b-opening-error').allTextContents()).join(' | ')
    const rows = await ledgerRows(page, worldId)
    assert(!feedback.includes('未改写') && rows.length === 3
      && rows[2]?.kind === (isDocument ? 'document.issued' : 'world.time.advanced')
      && (!isDocument || rows[2]?.documentKind === 'xiangwen'),
    `${kind}: 已入卷事实与提示不一致: ${JSON.stringify({ feedback, rows })}`)

    await restoreReadback(page)
    await page.getByRole('button', { name: '重新检阅', exact: true }).click()
    await page.waitForFunction(({ isDocument }) => {
      const receipt = document.querySelector('.p7b-opening-receipt')
      const documents = document.querySelector('.p7b-opening-documents')
      return receipt?.getAttribute('data-world-id')
        && (isDocument
          ? documents?.getAttribute('data-document-count') === '1'
          : receipt.getAttribute('data-world-period') === '午')
    }, { isDocument }, { timeout: 30000 })
    const restoredRows = await ledgerRows(page, worldId)
    const preaccept = isDocument ? await page.evaluate(async () => {
      const { decideP7bOpeningDocument } = await import('/src/game/p7b-opening.ts')
      return decideP7bOpeningDocument('document:contract-missing', 'endorsed')
    }) : null
    const afterPreacceptRows = await ledgerRows(page, worldId)
    const sentinel = await page.evaluate(() => localStorage.getItem('guanyuan.save.v1'))
    assert(restoredRows.length === 3 && afterPreacceptRows.length === 3
      && (!isDocument || (preaccept?.status === 'blocked' && preaccept.committed !== true))
      && sentinel === 'post-commit-readback-sentinel' && pageErrors.length === 0,
      `${kind}: 重新检阅与受理前拒绝不得重复写入或误标已提交: ${JSON.stringify({ restoredRows, afterPreacceptRows, preaccept, sentinel, pageErrors })}`)
    return { kind, worldId: worldId.slice(-8), restoredHead: restoredRows.at(-1)?.seq }
  } finally {
    await context.close()
  }
}

try {
  const document = await runPath('document')
  const advance = await runPath('advance')
  console.log(JSON.stringify({ ok: true, document, advance }))
} finally {
  await browser.close()
}
