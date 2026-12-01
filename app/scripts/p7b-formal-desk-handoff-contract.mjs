/**
 * P7b 交接 A / 正式开局卷可见性定向契约。
 *
 * 用户路径：立志进入第一日 → 案头明示「正式开局卷未立」→ 立志纸里建立沛县正式世界
 * → 收起开局卷 → 案头转为「正式开局卷 · … · 已入卷 2 件」→ 立志纸/存档案卷出现
 * 「沛县 · 正式世界」分卷栏（独立库，不并入预览档）。
 *
 * 边界（不掩盖）：
 * - 只读查看不得创建本地身份：未进开局卷前 localStorage 不得出现 owner 键（C-R2：界面不得写身份）。
 * - 正式卷与预览档分库分栏：预览档头仍为「永济县 · 架空 · 预览夹具」，正式栏不列预览档、不提供导出/删除。
 * - 文案单源：视图只由 formal-world-status 的 describeFormalWorld 产出，源内不写死县名。
 */
import { chromium } from 'playwright'
import { mkdirSync, readFileSync } from 'node:fs'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5506'
const out = process.env.P7B_HANDOFF_OUT ?? `${process.env.TEMP ?? '/tmp'}/guanyuan-p7b-handoff`
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
const page = await context.newPage()
const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}
const flat = value => value.replace(/\s+/g, ' ').trim()

try {
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.locator('.prologue').waitFor({ state: 'visible' })

  // 进入第一日：立志纸选志向 → 进入案头。此时尚未接触正式开局卷。
  await page.locator('.goal-card').first().click()
  await page.locator('.start-button').click()
  await page.locator('.prologue').waitFor({ state: 'detached' })
  await page.locator('.today-aside').waitFor({ state: 'visible' })

  const strip = page.locator('.today-aside .formal-world-strip')
  await strip.waitFor({ state: 'visible' })
  assert(await strip.getAttribute('data-formal-state') === 'missing', `desk strip should start as missing, got ${await strip.getAttribute('data-formal-state')}`)
  const stripMissing = flat(await strip.innerText())
  assert(stripMissing.includes('沛县 · 正式世界'), `desk strip lost the formal scope label: ${stripMissing}`)
  assert(stripMissing.includes('正式开局卷未立'), `desk strip lost the missing headline: ${stripMissing}`)
  const stripDetail = await strip.getAttribute('title')
  assert((stripDetail ?? '').includes('永济县 · 架空预览'), `desk strip must say this page is still the fixture preview: ${stripDetail}`)
  assert(await strip.locator('button').count() === 1, 'desk strip must offer exactly one read-only entry')

  // 只读渲染不得创建身份：开局卷从未打开过，owner 键必须仍为空。
  const ownerBefore = await page.evaluate(() => window.localStorage.getItem('guanyuan:w6:local-owner:v1'))
  assert(ownerBefore === null, `read-only desk created an owner identity: ${ownerBefore}`)

  // 版式：案头条单行、不横向溢出（此时无遮罩）。
  const metrics = await page.evaluate(() => {
    const node = document.querySelector('.today-aside .formal-world-strip')
    const rect = node.getBoundingClientRect()
    return { height: rect.height, scroll: node.scrollWidth, client: node.clientWidth }
  })
  assert(metrics.height <= 34, `desk strip grew beyond one line: ${metrics.height}`)
  assert(metrics.scroll <= metrics.client + 1, `desk strip overflows horizontally: ${metrics.scroll}/${metrics.client}`)
  await page.screenshot({ path: `${out}/1440-desk.png` })

  // 存档案卷：正式卷分栏与预览档并列，未立时也明示「独立库」。
  await page.locator('.goal-seal').click()
  await page.locator('.save-folio').waitFor({ state: 'visible' })
  await page.locator('.save-folio-head').click()
  const formalMissing = page.locator('.save-folio-formal')
  await formalMissing.waitFor({ state: 'visible' })
  const missingText = flat(await formalMissing.innerText())
  assert(missingText.includes('沛县 · 正式世界') && missingText.includes('正式开局卷未立'), `save folio formal section lost missing copy: ${missingText}`)
  assert(missingText.includes('独立库') && missingText.includes('不导出、不删除、不迁移'), `save folio formal section lost the separate-store note: ${missingText}`)
  const previewHead = flat(await page.locator('.save-folio-head').innerText())
  assert(previewHead.includes('永济县 · 架空 · 预览夹具'), `preview save head lost the fixture scope label: ${previewHead}`)
  assert(!previewHead.includes('沛县'), `preview save head must not cite the formal county: ${previewHead}`)

  // 真路径：立志纸 → P7b 正式开局 → 建立正式世界。
  await page.getByRole('button', { name: /P7b 嘉靖二年·沛县 · 正式开局/ }).click()
  await page.locator('.p7b-opening-paper').waitFor({ state: 'visible' })
  await page.locator('#p7b-player-name').fill('陈生')
  await page.getByRole('button', { name: '建立正式开局卷' }).click()
  const receipt = page.locator('.p7b-opening-receipt')
  await receipt.waitFor({ state: 'visible', timeout: 30000 })
  const worldId = await receipt.getAttribute('data-world-id')
  assert(Boolean(worldId), 'formal receipt lost data-world-id')
  const tail = worldId.slice(-8)

  await page.getByRole('button', { name: '收起正式开局卷' }).click()
  await page.waitForFunction(() => document.querySelector('.today-aside .formal-world-strip')?.getAttribute('data-formal-state') !== 'missing', null, { timeout: 15000 }).catch(() => undefined)
  const deskState = await strip.getAttribute('data-formal-state')
  assert(deskState === 'ready', `desk strip did not turn ready after creation: ${deskState}`)

  const readyText = flat(await strip.innerText())
  const readyDetail = (await strip.getAttribute('title')) ?? ''
  assert(readyText.includes('正式开局卷') && readyText.includes('已入卷 2 件'), `desk strip lost the ready headline: ${readyText}`)
  assert(readyDetail.includes(tail), `desk strip lost the world tail ${tail}: ${readyDetail}`)
  assert(!readyText.includes('正式开局卷未立'), `desk strip kept the missing headline after creation: ${readyText}`)
  const ownerAfter = await page.evaluate(() => window.localStorage.getItem('guanyuan:w6:local-owner:v1'))
  assert(typeof ownerAfter === 'string' && ownerAfter.startsWith('owner:local:'), `creating a formal world did not persist an owner identity: ${ownerAfter}`)

  // 掌上案头：512 下从「案头」抽屉看到同一读法（与桌面同源），关闭后回到桌面案头。
  await page.setViewportSize({ width: 512, height: 1000 })
  await page.locator('.desk-tab').click()
  const drawerStrip = page.locator('.desk-sheet .formal-world-strip')
  await drawerStrip.waitFor({ state: 'visible' })
  const drawerText = flat(await drawerStrip.innerText())
  assert(drawerText.includes('已入卷 2 件'), `pocket desk lost the formal headline: ${drawerText}`)
  const drawerBox = await page.evaluate(() => {
    const node = document.querySelector('.desk-sheet .formal-world-strip')
    return { scroll: node.scrollWidth, client: node.clientWidth }
  })
  assert(drawerBox.scroll <= drawerBox.client + 1, `512: pocket desk strip overflows: ${drawerBox.scroll}/${drawerBox.client}`)
  await page.locator('.desk-drawer .drawer-header').waitFor({ state: 'visible' })
  await page.waitForTimeout(450)
  await page.screenshot({ path: `${out}/512-desk-drawer.png` })
  await page.getByRole('button', { name: '关闭今日案头' }).click()
  await page.setViewportSize({ width: 1440, height: 1000 })

  // 存档面：正式卷分栏读同一世界，预览档仍单列；三档宽度都不横向溢出。
  await page.locator('.goal-seal').click()
  await page.locator('.save-folio').waitFor({ state: 'visible' })
  await page.locator('.save-folio-head').click()
  await page.waitForFunction(() => document.querySelector('.save-folio-formal')?.getAttribute('data-formal-state') !== 'missing', null, { timeout: 15000 }).catch(() => undefined)
  const folioState = await page.locator('.save-folio-formal').getAttribute('data-formal-state')
  assert(folioState === 'ready', `save folio formal section did not turn ready: ${folioState}`)
  const formalReady = flat(await page.locator('.save-folio-formal').innerText())
  assert(formalReady.includes('沛县 · 正式世界') && formalReady.includes('已入卷 2 件'), `save folio formal section lost the ready headline: ${formalReady}`)
  assert(formalReady.includes(tail), `save folio formal section lost the world tail ${tail}: ${formalReady}`)
  assert(formalReady.includes('不导出、不删除、不迁移'), `save folio formal section lost its read-only note: ${formalReady}`)
  const headAfter = flat(await page.locator('.save-folio-head').innerText())
  assert(headAfter.includes('永济县 · 架空 · 预览夹具'), `preview save head was overwritten by the formal world: ${headAfter}`)
  assert(!headAfter.includes('沛县'), `preview save head must stay on the fixture world: ${headAfter}`)

  // 文案单源守卫：视图只由 describeFormalWorld 产出，源内不得写死县名。
  const statusSource = readFileSync(new URL('../src/game/formal-world-status.ts', import.meta.url), 'utf8')
  assert(statusSource.includes('formalWorldScopeLabel'), 'formal-world-status must read the scope label from region-scope')
  assert(!statusSource.includes('沛县'), 'formal-world-status must not hardcode the formal county name')
  const appSource = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
  assert(appSource.includes('describeFormalWorld(await loadP7bOpening())'), 'App must derive the formal view from loadP7bOpening via describeFormalWorld')
  assert(!appSource.includes('正式开局卷未立'), 'App must not duplicate the missing headline literal')

  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: 1000 })
    await page.locator('.save-folio-formal').waitFor({ state: 'visible' })
    const box = await page.evaluate(() => {
      const node = document.querySelector('.save-folio-formal')
      return { scroll: node.scrollWidth, client: node.clientWidth }
    })
    assert(box.scroll <= box.client + 1, `${width}: save folio formal section overflows horizontally: ${box.scroll}/${box.client}`)
    await page.locator('.save-folio').screenshot({ path: `${out}/${width}-save-folio-formal.png` })
  }

  console.log('PASS p7b-formal-desk-handoff: missing→ready, owner identity untouched until create, preview/formal split held')
} finally {
  await browser.close()
}
