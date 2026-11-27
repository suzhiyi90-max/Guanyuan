import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5199'
const out = process.env.V1B_OUT ?? `${process.env.TEMP ?? '/tmp'}/guanyuan-v1b-ledger-report`
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })

const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}

try {
  await page.goto(`${base}/?smoke=day8`, { waitUntil: 'domcontentloaded' })
  await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
  if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
  await page.locator('.main-nav button:has-text("账房")').click()
  await page.locator('.money-ledger-strip').waitFor({ state: 'visible' })
  assert((await page.locator('.report-pending-button').innerText()) === '报部 · 待定', 'ledger report did not start pending')

  await page.locator('.report-pending-button').click()
  await page.locator('#ledger-report-paper').waitFor({ state: 'visible' })
  await page.locator('.ledger-report-choices button').filter({ hasText: '河工实收' }).click()
  await page.getByRole('button', { name: '提交报部', exact: true }).click()
  await page.locator('#ledger-report-paper[data-report-state="accepted"]').waitFor({ state: 'visible' })
  assert((await page.locator('.ledger-report-receipt').innerText()).includes('报部已入卷 · 河工实收 4,200 两'), 'accepted report receipt missing')
  assert((await page.locator('.report-pending-button').innerText()) === '报部 · 已记 4,200', 'ledger report chip did not update')
  assert(await page.getByRole('button', { name: '已入卷 · 不重复提交' }).isDisabled(), 'repeat submit should be disabled after acceptance')

  await page.locator('.main-nav button:has-text("今日")').click()
  await page.locator('.three-line-log').waitFor({ state: 'visible' })
  const log = await page.locator('.three-line-log').innerText()
  assert(log.includes('报部已记：河工实收 4,200 两'), 'accepted report did not update today log')
  assert(log.includes('差额三百两仍记差额，报部选择不改证据真相'), 'report boundary missing from today log')

  await page.locator('.main-nav button:has-text("账房")').click()
  await page.locator('.report-pending-button').click()
  await page.locator('#ledger-report-paper[data-report-state="accepted"]').waitFor({ state: 'visible' })

  const command = await page.evaluate(async () => {
    const { createPreviewRuntimeSession, dispatchPreviewRuntimeIntent } = await import('/src/game/runtime-orchestrator.ts')
    const { savePreviewRuntimeSession } = await import('/src/persistence/runtime-save-orchestrator.ts')
    const { restorePreviewRuntimeSession } = await import('/src/persistence/runtime-restore-orchestrator.ts')
    const session = createPreviewRuntimeSession('v1b-ledger-report-world')
    const accepted = dispatchPreviewRuntimeIntent(session, { kind: 'ledger.reported', payload: { choice: 'actual' } }, 'v1b-report-accept')
    if (accepted.status !== 'appended') throw new Error(`report-rejected:${accepted.reason}`)
    const repeated = dispatchPreviewRuntimeIntent(accepted.session, { kind: 'ledger.reported', payload: { choice: 'book' } }, 'v1b-report-repeat')
    if (repeated.status !== 'rejected') throw new Error('repeat report was not rejected')
    if (repeated.session.state !== accepted.session.state) throw new Error('rejected report changed state')
    const invalid = dispatchPreviewRuntimeIntent(accepted.session, { kind: 'ledger.reported', payload: { choice: 'both' } }, 'v1b-report-invalid')
    if (invalid.status !== 'rejected') throw new Error('invalid report choice was not rejected')

    const worlds = new Map()
    const repository = {
      async loadWorld(worldId) { return { status: 'success', value: worlds.get(worldId) ?? null } },
      async commitWorld(input) {
        const value = { worldId: input.worldId, packageChain: input.packageChain, streamHead: input.packageChain.snapshot.streamHead, savedAt: input.savedAt }
        worlds.set(input.worldId, value)
        return { status: 'success', value }
      },
      async importWorld(input) {
        const value = { worldId: input.worldId, packageChain: input.packageChain, streamHead: input.streamHead, savedAt: input.savedAt }
        worlds.set(input.worldId, value)
        return { status: 'success', value }
      },
      async listWorlds() { return { status: 'success', value: [...worlds.values()].map(row => ({ worldId: row.worldId, streamHead: row.streamHead, savedAt: row.savedAt, packageKind: row.packageChain.packageKind, checksum: row.packageChain.checksum })) } },
      async deleteWorld(worldId) { return { status: 'success', value: worlds.delete(worldId) } },
    }
    const saved = await savePreviewRuntimeSession(accepted.session, repository)
    if (saved.status !== 'saved') throw new Error(`save-rejected:${saved.issue}`)
    const restored = await restorePreviewRuntimeSession(accepted.session.worldId, repository)
    if (restored.status !== 'restored') throw new Error(`restore-rejected:${restored.issue}`)
    return {
      repeatedRejected: repeated.status === 'rejected',
      invalidRejected: invalid.status === 'rejected',
      restoredChoice: restored.session.state.ledgerReport,
      restoredLog: restored.session.state.log.done,
    }
  })
  assert(command.repeatedRejected && command.invalidRejected, 'command rejection checks failed')
  assert(command.restoredChoice === 'actual' && command.restoredLog.includes('河工实收 4,200 两'), 'report did not survive save/load')

  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 900 })
    await page.locator('#ledger-report-paper').scrollIntoViewIfNeeded()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    assert(!overflow, `horizontal overflow at ${width}px`)
    await page.screenshot({ path: `${out}/ledger-report-${width}.png`, fullPage: true })
  }

  console.log('V1-B ledger report contract PASS')
} finally {
  await browser.close()
}
