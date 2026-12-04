import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5199'
const out = process.env.V1A_OUT ?? `${process.env.TEMP ?? '/tmp'}/guanyuan-v1a-chapter-rollover`
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })

const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}

try {
  await page.goto(`${base}/?smoke=day10`, { waitUntil: 'domcontentloaded' })
  await page.locator('.scene-panel').waitFor({ state: 'visible' })
  assert((await page.locator('.date-block span').innerText()) === '第十日', 'fixture did not start on day 10')

  await page.locator('.main-nav button:has-text("事务")').click()
  await page.locator('.task-outcome').waitFor({ state: 'visible' })
  await page.locator('.epilogue-entry').click()
  await page.locator('.career-record').waitFor({ state: 'visible' })
  await page.locator('#career-tab-legacy').click()
  await page.locator('#career-panel-legacy').waitFor({ state: 'visible' })
  await page.getByRole('button', { name: '合上册子 · 进入第十一日' }).click()
  await page.waitForFunction(() => document.querySelector('.date-block span')?.textContent === '第十一日')
  assert(await page.locator('.affairs-section').isVisible(), 'chapter advance did not land on affairs')
  assert((await page.locator('.chapter-aftermath').innerText()).includes('验收 合龙'), 'chapter aftermath missing outcome')
  assert((await page.locator('.task-state').innerText()) === '已验收', 'task state did not become settled')
  assert((await page.locator('.world-clock h3').innerText()) === '汛后世界时钟', 'world clock did not roll over')
  assert(await page.locator('.world-day-rail button[aria-current="date"]').getAttribute('aria-label') === '查验第11日', 'day 11 is not current in world clock')
  assert(await page.getByRole('button', { name: '办理汛后善后' }).isVisible(), 'day 11 aftermath command entry missing')
  await page.getByRole('button', { name: '办理汛后善后' }).click()
  await page.locator('.chapter-aftermath[data-closed="true"]').waitFor({ state: 'visible' })
  assert((await page.locator('.chapter-aftermath').innerText()).includes('第一章已收束'), 'aftermath close receipt missing')
  assert((await page.locator('.chapter-aftermath').innerText()).includes('汛后善后已结'), 'aftermath close log missing')
  assert(await page.getByRole('button', { name: '办理汛后善后' }).count() === 0, 'closed aftermath still offers the command')

  await page.locator('.main-nav button:has-text("今日")').click()
  await page.locator('.today-docket').waitFor({ state: 'visible' })
  assert((await page.locator('.today-docket').innerText()).includes('汛后善后'), 'today docket missing day 11 aftermath')
  assert((await page.locator('.docket-done').innerText()).includes('汛后善后'), 'today docket did not mark aftermath closed')
  assert((await page.locator('.aside-topline small').innerText()).includes('第十一日'), 'today aside missing day 11 label')
  const autonomyPicker = page.locator('.npc-autonomy-lod-picker')
  assert(await autonomyPicker.getAttribute('data-next-day') === 'closed'
    && await autonomyPicker.locator('button[data-lod]:not(:disabled)').count() === 0
    && (await autonomyPicker.innerText()).includes('已无下一次跨日'),
  'day 11 still accepts a next-day simulation choice without a following day')
  await page.locator('.main-nav button:has-text("事务")').click()
  await page.locator('.chapter-aftermath').waitFor({ state: 'visible' })

  const persistence = await page.evaluate(async () => {
    const { createRuntimeSmokeFixture } = await import('/src/game/runtime-smoke-fixture.ts')
    const { dispatchPreviewRuntimeIntent } = await import('/src/game/runtime-orchestrator.ts')
    const { savePreviewRuntimeSession } = await import('/src/persistence/runtime-save-orchestrator.ts')
    const { restorePreviewRuntimeSession } = await import('/src/persistence/runtime-restore-orchestrator.ts')
    const session = createRuntimeSmokeFixture('day10')
    const earlyClose = dispatchPreviewRuntimeIntent(session, { kind: 'aftermath.closed', payload: {} }, `v1a-early-close-${Date.now()}`)
    const advanced = dispatchPreviewRuntimeIntent(session, { kind: 'day.advanced', payload: {} }, `v1a-rollover-${Date.now()}`)
    if (advanced.status === 'rejected') throw new Error(`day-advance-rejected:${advanced.reason}`)
    const closed = dispatchPreviewRuntimeIntent(advanced.session, { kind: 'aftermath.closed', payload: {} }, `v1a-close-${Date.now()}`)
    if (closed.status === 'rejected') throw new Error(`aftermath-close-rejected:${closed.reason}`)
    const repeatedClose = dispatchPreviewRuntimeIntent(closed.session, { kind: 'aftermath.closed', payload: {} }, `v1a-repeat-close-${Date.now()}`)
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
    const saved = await savePreviewRuntimeSession(closed.session, repository)
    if (saved.status !== 'saved') throw new Error(`save-rejected:${saved.issue}`)
    const restored = await restorePreviewRuntimeSession(closed.session.worldId, repository)
    if (restored.status !== 'restored') throw new Error(`restore-rejected:${restored.issue}`)
    return {
      day: restored.session.state.day,
      periodIndex: restored.session.state.periodIndex,
      grade: restored.session.state.outcome?.grade ?? null,
      sameOutcome: JSON.stringify(restored.session.state.outcome) === JSON.stringify(closed.session.state.outcome),
      closed: restored.session.state.handledEvents.includes('aftermath-closed'),
      closeLog: restored.session.state.log.done,
      earlyRejected: earlyClose.status === 'rejected',
      earlyUnchanged: earlyClose.session.state === session.state,
      repeatedRejected: repeatedClose.status === 'rejected',
      repeatedUnchanged: repeatedClose.session.state === closed.session.state,
    }
  })
  assert(persistence.day === 11 && persistence.periodIndex === 0, 'saved day 11 state did not restore at morning')
  assert(persistence.grade === '合龙' && persistence.sameOutcome, 'outcome changed across save/load')
  assert(persistence.closed && persistence.closeLog.includes('汛后善后已结'), 'closed aftermath did not restore from save')
  assert(persistence.earlyRejected && persistence.earlyUnchanged, 'early aftermath close was not rejected atomically')
  assert(persistence.repeatedRejected && persistence.repeatedUnchanged, 'repeated aftermath close was not rejected atomically')

  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 900 })
    await page.locator('.chapter-aftermath').scrollIntoViewIfNeeded()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    assert(!overflow, `horizontal overflow at ${width}px`)
    await page.screenshot({ path: `${out}/chapter-aftermath-${width}.png`, fullPage: true })
  }

  console.log('V1-A chapter rollover contract PASS')
} finally {
  await browser.close()
}
