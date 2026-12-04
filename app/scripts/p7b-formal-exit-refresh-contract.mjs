import { chromium } from 'playwright'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5533'
const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}
const flat = value => value.replace(/\s+/g, ' ').trim()

const browser = await chromium.launch({ headless: true })

async function runExitPath(exit) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  const page = await context.newPage()
  const pageErrors = []
  page.on('pageerror', error => pageErrors.push(error.message))
  try {
    await page.goto(base, { waitUntil: 'domcontentloaded' })
    await page.locator('.prologue').waitFor({ state: 'visible' })
    await page.evaluate(() => localStorage.setItem('guanyuan.save.v1', 'formal-exit-sentinel'))
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.locator('.prologue').waitFor({ state: 'visible' })
    await page.locator('.goal-card').first().click()
    await page.locator('.start-button').click()
    await page.locator('.today-aside').waitFor({ state: 'visible' })

    await page.locator('.goal-seal').click()
    await page.locator('.save-folio').waitFor({ state: 'visible' })
    await page.locator('.save-folio-head').click()
    await page.getByRole('button', { name: /P7b 嘉靖二年·沛县 · 正式开局/ }).click()
    await page.locator('#p7b-player-name').fill(exit === 'folio' ? '回签生' : '退卷生')
    await page.getByRole('button', { name: '建立正式开局卷', exact: true }).click()
    const receipt = page.locator('.p7b-opening-receipt')
    await receipt.waitFor({ state: 'visible', timeout: 30000 })
    const worldId = await receipt.getAttribute('data-world-id')
    assert(Boolean(worldId), `${exit}: missing formal world id`)
    await page.locator('[data-issue-document="xiangwen"]').click()
    await page.waitForFunction(() => document.querySelectorAll('.p7b-documents-list > li').length === 1, null, { timeout: 25000 })

    if (exit === 'folio') {
      await page.getByRole('button', { name: '回原处 · 立志纸 · P7b 正式开局', exact: true }).click()
      await page.locator('.save-folio').waitFor({ state: 'visible' })
      await page.locator('.save-folio-head').click()
      const headline = page.locator('.save-folio-formal-headline')
      await page.waitForFunction(() => document.querySelector('.save-folio-formal-headline')?.textContent?.includes('已入卷 3 件 · 文书 1 件'), null, { timeout: 8000 })
      assert(flat(await headline.innerText()).includes('已入卷 3 件 · 文书 1 件'), 'folio: save folio did not refresh the committed document')
    } else if (exit === 'affairs') {
      await page.getByRole('button', { name: '收起正式开局卷', exact: true }).click()
      await page.locator('.p7b-opening-paper').waitFor({ state: 'detached' })
      await page.locator('.main-nav .nav-items button').filter({ hasText: '事务' }).click()
      const line = page.locator('[data-formal-documents]')
      await line.waitFor({ state: 'visible' })
      await line.click()
      await page.locator('.p7b-opening-paper').waitFor({ state: 'visible', timeout: 30000 })
      const slip = page.locator('.p7b-opening-head .folio-slip')
      await slip.waitFor({ state: 'visible' })
      assert((await slip.getAttribute('aria-label'))?.includes('事务盘'), `affairs: return slip lost its origin: ${await slip.getAttribute('aria-label')}`)
      const returnButton = page.getByRole('button', { name: '返回事务盘', exact: true })
      await returnButton.click()
      await page.locator('.p7b-opening-paper').waitFor({ state: 'detached' })
      await line.waitFor({ state: 'visible' })
      await page.waitForFunction(() => document.activeElement?.getAttribute('data-formal-entry') === 'documents', null, { timeout: 5000 })
      assert(await line.getAttribute('data-document-total') === '1', 'affairs: document total changed after return')
    } else {
      await page.keyboard.press('Escape')
      await page.locator('.p7b-opening-paper').waitFor({ state: 'detached' })
      const strip = page.locator('.today-aside .formal-world-strip')
      await page.waitForFunction(() => document.querySelector('.today-aside .formal-world-strip')?.textContent?.includes('已入卷 3 件 · 文书 1 件'), null, { timeout: 8000 })
      assert(flat(await strip.innerText()).includes('已入卷 3 件 · 文书 1 件'), 'escape: desk strip did not refresh the committed document')
      await page.locator('.main-nav .nav-items button').filter({ hasText: '事务' }).click()
      const line = page.locator('[data-formal-documents]')
      await line.waitFor({ state: 'visible' })
      assert(await line.getAttribute('data-document-total') === '1', 'escape: affairs document total stayed stale')
    }

    const stored = await page.evaluate(async id => {
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open('guanyuan-w6-runtime', 1)
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error ?? new Error('indexeddb-open-failed'))
      })
      const rows = await new Promise((resolve, reject) => {
        const request = db.transaction('worldEvents', 'readonly').objectStore('worldEvents').index('worldId').getAll(id)
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error ?? new Error('indexeddb-read-failed'))
      })
      db.close()
      return {
        events: rows.map(row => row.event).sort((left, right) => left.seq - right.seq).map(event => ({ seq: event.seq, kind: event.kind })),
        sentinel: localStorage.getItem('guanyuan.save.v1'),
      }
    }, worldId)
    assert(stored.events.length === 3 && stored.events[2]?.kind === 'document.issued', `${exit}: leaving the opening changed the ledger: ${JSON.stringify(stored.events)}`)
    assert(stored.sentinel === 'formal-exit-sentinel', `${exit}: guanyuan.save.v1 was touched`)
    assert(pageErrors.length === 0, `${exit}: browser errors: ${pageErrors.join(' | ')}`)
    return { exit, worldId: worldId.slice(-8), events: stored.events.length }
  } finally {
    await context.close()
  }
}

try {
  const results = []
  results.push(await runExitPath('folio'))
  results.push(await runExitPath('affairs'))
  results.push(await runExitPath('escape'))
  console.log(`P7b formal exit refresh contract: passed (${results.map(item => `${item.exit}:world=${item.worldId},events=${item.events}`).join('; ')})`)
} finally {
  await browser.close()
}
