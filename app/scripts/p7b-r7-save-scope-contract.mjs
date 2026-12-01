/**
 * R7 / C-R7 存档作用域标注定向契约。
 *
 * 用户路径：新开局进入立志纸 → 存档案卷头部明示「永济县 · 架空 · 预览夹具 · 已入卷 N 件」，
 * 一眼可辨这不是嘉靖二年沛县正式档。
 * 边界：作用域标签来自 region-scope 单一配置（源码不得写死）、事件数为只读账本统计、不含正式县名。
 */
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5504'
const out = process.env.R7_SAVE_OUT ?? `${process.env.TEMP ?? '/tmp'}/guanyuan-r7-save-scope`
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}

try {
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.locator('.main-nav').waitFor({ state: 'visible' })

  // 播种一局真实预览世界（立志 + 跨日 + 结一件世界事件），再走「志向印 → 存档案卷」真路径。
  await page.evaluate(async () => {
    const { createPreviewRuntimeSession, dispatchPreviewRuntimeIntent } = await import('/src/game/runtime-orchestrator.ts')
    const { createIndexedDbSaveRepository } = await import('/src/persistence/indexeddb-save-repository.ts')
    const { savePreviewRuntimeSession } = await import('/src/persistence/runtime-save-orchestrator.ts')
    let session = createPreviewRuntimeSession('world:r7-save-scope')
    const send = intent => {
      const result = dispatchPreviewRuntimeIntent(session, intent, `r7save-${session.requestSequence + 1}`)
      if (result.status === 'rejected') throw new Error(`r7save-seed-rejected:${intent.kind}:${result.reason}`)
      session = result.session
    }
    send({ kind: 'goal.selected', payload: { goalId: 'network' } })
    send({ kind: 'day.advanced', payload: {} })
    send({ kind: 'world.event.resolved', payload: { eventId: 'material-arrival', optionId: 'weigh' } })
    const repository = createIndexedDbSaveRepository()
    const saved = await savePreviewRuntimeSession(session, repository)
    repository.close?.()
    if (saved.status !== 'saved') throw new Error(`r7save-save-rejected:${saved.issue}`)
  })
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.locator('.main-nav').waitFor({ state: 'visible' })
  await page.locator('.goal-seal').click()
  await page.locator('.save-folio').waitFor({ state: 'visible' })
  const head = await page.locator('.save-folio-head').innerText()
  assert(head.includes('永济县 · 架空 · 预览夹具'), `save folio header lost the fixture scope label: ${head.replace(/\n/g, ' | ')}`)
  assert(head.includes('已入卷 1 件'), `save folio header lost the ledger event count: ${head.replace(/\n/g, ' | ')}`)
  assert(!head.includes('沛县'), 'preview save must not cite the formal county')

  // 档案目录：多档列表每项同样标作用域（同一单一标签，不是第二份文案）。
  await page.locator('.save-folio-head').click()
  await page.locator('.save-folio-world-list li').first().waitFor({ state: 'visible' })
  const worldItem = await page.locator('.save-folio-world-list li').first().innerText()
  assert(worldItem.includes('永济县 · 架空 · 预览夹具') && worldItem.includes('人生档案'), `world list item lost the scope label: ${worldItem}`)

  // 版式客观核对：作用域那行不得被案卷头部裁切，也不得挤到右侧日期之下。
  const metrics = await page.evaluate(() => {
    const head = document.querySelector('.save-folio-head')
    const small = document.querySelector('.save-folio-title small')
    if (!head || !small) return null
    const h = head.getBoundingClientRect()
    const s = small.getBoundingClientRect()
    return { headBottom: h.bottom, headRight: h.right, smallBottom: s.bottom, smallRight: s.right, smallHeight: s.height }
  })
  assert(metrics !== null, 'save folio header metrics missing')
  assert(metrics.smallBottom <= metrics.headBottom + 1, `scope line clipped by the folio header: ${JSON.stringify(metrics)}`)
  assert(metrics.smallRight <= metrics.headRight + 1, `scope line overflows the header width: ${JSON.stringify(metrics)}`)
  assert(metrics.smallHeight <= 30, `scope line wrapped into too many rows: ${JSON.stringify(metrics)}`)

  // 边界：作用域标签由单一配置构造，源码不写死；计数只读账本。
  const wiring = await page.evaluate(async () => {
    const { PREVIEW_FIXTURE_REGION } = await import('/src/game/region-scope.ts')
    const app = await (await fetch('/src/App.tsx')).text()
    const folio = await (await fetch('/src/components/SaveFolio.tsx')).text()
    return {
      fixtureName: PREVIEW_FIXTURE_REGION.name,
      appUsesLabel: app.includes('previewFixtureLabel()'),
      appHardcodes: app.includes('永济县 · 架空'),
      appCountsLedger: app.includes('Object.keys(game.worldEventTimes).length'),
      folioHasScope: folio.includes('summary.scopeLabel') && folio.includes('summary.events'),
    }
  })
  assert(wiring.appUsesLabel && !wiring.appHardcodes, 'scope label is not built from the single fixture config')
  assert(wiring.appCountsLedger, 'event count is not read from the ledger projection')
  assert(wiring.folioHasScope, 'save folio does not render the scope label or event count')

  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: 900 })
    await page.locator('.save-folio').scrollIntoViewIfNeeded()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)
    assert(!overflow, `save folio horizontal overflow at ${width}px`)
    await page.locator('.save-folio').screenshot({ path: `${out}/r7-save-scope-${width}.png` })
  }

  console.log('R7 save-scope contract PASS —', head.replace(/\n/g, ' | '))
} finally {
  await browser.close()
}
