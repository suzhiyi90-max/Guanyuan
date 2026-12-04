import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5199'
const out = process.env.MOBILE_RETURN_OUT ?? `${process.env.TEMP ?? '/tmp'}/guanyuan-mobile-return`
const fe203Widths = process.env.MOBILE_RETURN_WIDTH ? [Number(process.env.MOBILE_RETURN_WIDTH)] : [1440, 1024, 390]
const fe204Widths = process.env.MOBILE_RETURN_WIDTH ? [Number(process.env.MOBILE_RETURN_WIDTH)] : [1440, 1024, 390]
const fe205Widths = process.env.MOBILE_RETURN_WIDTH ? [Number(process.env.MOBILE_RETURN_WIDTH)] : [1440, 1024, 390]
const fe206Widths = process.env.MOBILE_RETURN_WIDTH ? [Number(process.env.MOBILE_RETURN_WIDTH)] : [1440, 1024, 390]
const returnScope = process.env.MOBILE_RETURN_SCOPE
const fixtureUrl = (name = 'day8') => {
  const url = new URL(base)
  url.searchParams.set('smoke', name)
  return url.toString()
}
mkdirSync(out, { recursive: true })

const results = []
const check = (name, ok, detail = '') => {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const visible = locator => locator.isVisible().catch(() => false)
const last = selector => page.locator(selector).last()

async function waitForStable(selector) {
  await last(selector).waitFor({ state: 'visible' })
  await page.waitForFunction(target => {
    const nodes = document.querySelectorAll(target)
    const node = nodes[nodes.length - 1]
    if (!node) return false
    const rect = node.getBoundingClientRect()
    const signature = `${rect.x}:${rect.y}:${rect.width}:${rect.height}:${getComputedStyle(node).opacity}:${getComputedStyle(node).transform}`
    if (getComputedStyle(node).opacity !== '1') return false
    return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => {
      const next = node.getBoundingClientRect()
      const nextSignature = `${next.x}:${next.y}:${next.width}:${next.height}:${getComputedStyle(node).opacity}:${getComputedStyle(node).transform}`
      resolve(signature === nextSignature)
    })))
  }, selector)
}

async function enterDocumentFromIntelligence() {
  await page.goto(fixtureUrl(), { waitUntil: 'domcontentloaded' })
  await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
  if (await visible(page.locator('.world-card'))) {
    await page.locator('.world-later').click()
    await page.locator('.world-card').waitFor({ state: 'hidden' })
  }
  await page.locator('.main-nav .nav-intel').click()
  await page.locator('.intelligence-drawer').waitFor({ state: 'visible' })
  await page.locator('.knowledge-legend button:has-text("已核实")').click()
  await page.locator('.fact-row .clue-source').first().click()
  await page.locator('#document-panel[data-doc-mode="compare"]').waitFor({ state: 'visible' })
  await waitForStable('.document-sheet')
}

async function enterArchiveHistory() {
  await page.goto(fixtureUrl(), { waitUntil: 'domcontentloaded' })
  await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
  if (await visible(page.locator('.world-card'))) {
    await page.locator('.world-later').click()
    await page.locator('.world-card').waitFor({ state: 'hidden' })
  }
  await page.locator('.main-nav button:has-text("人情")').click()
  await page.locator('.person-card:has-text("王慎之")').click()
  await page.locator('.archive-entry').click()
  await page.locator('.archive-module:has-text("历史与公文")').click()
  await page.waitForFunction(() => document.querySelector('.archive-title')?.textContent?.includes('历史与公文'))
}

async function enterEpilogue(tab = 'citation') {
  await page.goto(fixtureUrl('day10'), { waitUntil: 'domcontentloaded' })
  await page.locator('.scene-panel').waitFor({ state: 'visible' })
  await page.locator('.main-nav button:has-text("事务")').click()
  await page.locator('.epilogue-entry').click()
  await page.locator('.career-record').waitFor({ state: 'visible' })
  if (tab !== 'citation') {
    await page.locator(`#career-tab-${tab}`).click()
    await page.waitForFunction(target => document.querySelector(`#career-tab-${target}`)?.getAttribute('aria-selected') === 'true', tab)
  }
}

async function enterLocation(location) {
  await page.goto(fixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
  await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
  if (await visible(page.locator('.world-card'))) {
    await page.locator('.world-later').click()
    await page.locator('.world-card').waitFor({ state: 'hidden' })
  }
  await page.locator('.scene-atlas-button').click()
  await page.locator('.atlas-drawer').waitFor({ state: 'visible' })
  await page.locator('[data-node-id="ferry"]').click()
  await page.locator('.atlas-node-inspector .primary-button').filter({ hasText: '进入河湾渡口场景样张' }).waitFor({ state: 'visible' })
  await page.locator('.atlas-node-inspector .primary-button').filter({ hasText: '进入河湾渡口场景样张' }).click()
  await page.locator('.location-scene[data-location="ferry"]').waitFor({ state: 'visible' })
  if (location === 'station') {
    await page.locator('.location-switch button:has-text("驿铺")').click()
    await page.locator('.location-scene[data-location="station"]').waitFor({ state: 'visible' })
  }
  if (location === 'town' || location === 'manor') {
    await page.locator('.location-foot .outline-button').click()
    await page.locator('.scene-atlas-button').click()
    await page.locator(`[data-node-id="${location}"]`).click()
    const action = location === 'town' ? '进入青石镇场景样张' : '进入桑家庄场景样张'
    await page.locator('.atlas-node-inspector .primary-button').filter({ hasText: action }).waitFor({ state: 'visible' })
    await page.locator('.atlas-node-inspector .primary-button').filter({ hasText: action }).click()
    await page.locator(`.location-scene[data-location="${location}"]`).waitFor({ state: 'visible' })
  }
}

async function enterAtlasCity(location, freshNight = false) {
  if (freshNight) {
    await page.goto(base, { waitUntil: 'domcontentloaded' })
    await page.locator('.prologue, .scene-panel').first().waitFor({ state: 'visible' })
    if (await visible(page.locator('.prologue'))) {
      await page.locator('.goal-card').first().click()
      await page.locator('button:has-text("以此立志，进入第一日")').click()
      await page.locator('.scene-panel').waitFor({ state: 'visible' })
      for (const [name, period] of [['王慎之', '午'], ['阮裕丰', '暮'], ['顾逢源', '夜']]) {
        await page.locator('.main-nav button:has-text("人情")').click()
        await page.locator(`.person-card:has-text("${name}")`).click()
        await page.locator('.person-drawer .drawer-footer .primary-button').click()
        await page.waitForFunction(expected => document.querySelector('.app-shell')?.getAttribute('data-period') === expected, period)
        await page.locator('.person-drawer .drawer-header .icon-button').click()
      }
    }
    await page.waitForFunction(() => document.querySelector('.app-shell')?.getAttribute('data-period') === '夜')
    if (await visible(page.locator('.world-card'))) {
      await page.locator('.world-later').click()
      await page.locator('.world-card').waitFor({ state: 'hidden' })
    }
    await page.locator('.main-nav button:has-text("今日")').click()
  } else {
    await page.goto(fixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await visible(page.locator('.world-card'))) {
      await page.locator('.world-later').click()
      await page.locator('.world-card').waitFor({ state: 'hidden' })
    }
  }
  await page.locator('.scene-atlas-button').click()
  await page.locator('.atlas-drawer').waitFor({ state: 'visible' })
  await page.locator('[data-node-id="county"]').click()
  await page.locator('.atlas-node-inspector .primary-button').filter({ hasText: '展开县治城郭图' }).waitFor({ state: 'visible' })
  await page.locator('.atlas-node-inspector .primary-button').filter({ hasText: '展开县治城郭图' }).click()
  await page.locator('.city-atlas').waitFor({ state: 'visible' })
  await page.locator(`[data-city-location="${location}"]`).click()
  await page.waitForFunction(expected => document.querySelector('.city-atlas')?.getAttribute('data-city-location-active') === expected, location)
}

async function enterPlanFromDay8() {
  await page.goto(fixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
  await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
  if (await visible(page.locator('.world-card'))) {
    await page.locator('.world-later').click()
    await page.locator('.world-card').waitFor({ state: 'hidden' })
  }
  await page.locator('.hotspot-seal').click()
  await page.locator('.plan-drawer').waitFor({ state: 'visible' })
}

async function enterBriefFromDocument() {
  await page.goto(fixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
  await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
  if (await visible(page.locator('.world-card'))) {
    await page.locator('.world-later').click()
    await page.locator('.world-card').waitFor({ state: 'hidden' })
  }
  await page.locator('.hotspot-document').click()
  await page.locator('.document-sheet').waitFor({ state: 'visible' })
  await page.locator('#document-tab-dossier').click()
  await page.locator('#document-panel[data-doc-mode="dossier"]').waitFor({ state: 'visible' })
  await page.locator('button:has-text("据卷拟稿")').click()
  await page.locator('.brief-folio').waitFor({ state: 'visible' })
}

async function enterProfile(fixture = 'day8') {
  await page.goto(fixtureUrl(fixture), { waitUntil: 'domcontentloaded' })
  await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
  if (await visible(page.locator('.world-card'))) {
    await page.locator('.world-later').click()
    await page.locator('.world-card').waitFor({ state: 'hidden' })
  }
  await page.locator('.nav-profile').click()
  await page.locator('.profile-folio').waitFor({ state: 'visible' })
}

async function enterPeople() {
  await page.goto(fixtureUrl(), { waitUntil: 'domcontentloaded' })
  await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
  if (await visible(page.locator('.world-card'))) {
    await page.locator('.world-later').click()
    await page.locator('.world-card').waitFor({ state: 'hidden' })
  }
  await page.locator('.main-nav button:has-text("人情")').click()
  await page.locator('.people-section').waitFor({ state: 'visible' })
}

async function enterGoal() {
  await page.goto(fixtureUrl(), { waitUntil: 'domcontentloaded' })
  await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
  if (await visible(page.locator('.world-card'))) {
    await page.locator('.world-later').click()
    await page.locator('.world-card').waitFor({ state: 'hidden' })
  }
  await page.locator('.goal-seal').click()
  await page.locator('.prologue').waitFor({ state: 'visible' })
}

async function enterDocumentDossier(fixture = 'day8') {
  await page.goto(fixtureUrl(fixture), { waitUntil: 'domcontentloaded' })
  await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
  if (await visible(page.locator('.world-card'))) {
    await page.locator('.world-later').click()
    await page.locator('.world-card').waitFor({ state: 'hidden' })
  }
  await page.locator('.hotspot-document').click()
  await page.locator('.document-sheet').waitFor({ state: 'visible' })
  await page.locator('#document-tab-dossier').click()
  await page.locator('#document-panel[data-doc-mode="dossier"]').waitFor({ state: 'visible' })
  await waitForStable('.dossier-folio')
}

async function enterIntelligence() {
  await page.goto(fixtureUrl(), { waitUntil: 'domcontentloaded' })
  await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
  if (await visible(page.locator('.world-card'))) {
    await page.locator('.world-later').click()
    await page.locator('.world-card').waitFor({ state: 'hidden' })
  }
  await page.locator('.nav-intel').click()
  await page.locator('.intelligence-drawer').waitFor({ state: 'visible' })
}

async function enterPower() {
  await page.goto(fixtureUrl(), { waitUntil: 'domcontentloaded' })
  await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
  if (await visible(page.locator('.world-card'))) {
    await page.locator('.world-later').click()
    await page.locator('.world-card').waitFor({ state: 'hidden' })
  }
  await page.locator('.power-seal').click()
  await page.locator('.pw-folio').waitFor({ state: 'visible' })
  await page.locator('#pw-seat-river').click()
  await page.locator('#pw-echo-tab-gift').click()
}

async function enterLedger() {
  await page.goto(fixtureUrl(), { waitUntil: 'domcontentloaded' })
  await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
  if (await visible(page.locator('.world-card'))) {
    await page.locator('.world-later').click()
    await page.locator('.world-card').waitFor({ state: 'hidden' })
  }
  await page.locator('.main-nav button:has-text("账房")').click()
  await page.locator('.ledger-section').waitFor({ state: 'visible' })
}

async function enterLifeGift() {
  await page.goto(fixtureUrl(), { waitUntil: 'domcontentloaded' })
  await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
  if (await visible(page.locator('.world-card'))) {
    await page.locator('.world-later').click()
    await page.locator('.world-card').waitFor({ state: 'hidden' })
  }
  await page.locator('.main-nav button:has-text("生活")').click()
  await page.locator('.life-section').waitFor({ state: 'visible' })
  await page.locator('#life-tab-gift').click()
  await page.locator('#life-panel-gift').waitFor({ state: 'visible' })
}

async function openFolioTarget(key) {
  const inline = last(`.folio-index.is-inline [data-folio-index-key="${key}"]`)
  if (await visible(inline)) {
    await inline.click()
    return
  }
  await page.locator('.folio-fold summary').click()
  await page.locator(`.folio-fold [data-folio-index-key="${key}"]`).click()
}

async function enterDesk() {
  await page.goto(fixtureUrl(), { waitUntil: 'domcontentloaded' })
  await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
  if (await visible(page.locator('.world-card'))) {
    await page.locator('.world-later').click()
    await page.locator('.world-card').waitFor({ state: 'hidden' })
  }
  if (await page.evaluate(() => window.innerWidth <= 700)) {
    await page.locator('.desk-tab').click()
    await page.locator('.desk-drawer').waitFor({ state: 'visible' })
  }
}

async function prepareDocumentFocus(fixture = 'day8') {
  await page.goto(fixtureUrl(fixture), { waitUntil: 'domcontentloaded' })
  await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
  if (await visible(page.locator('.world-card'))) {
    await page.locator('.world-later').click()
    await page.locator('.world-card').waitFor({ state: 'hidden' })
  }
  await page.locator('.hotspot-document').click()
  await page.locator('.document-sheet').waitFor({ state: 'visible' })
  await page.waitForFunction(() => document.querySelector('#document-panel')?.getAttribute('data-review-group'))
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  await page.locator('.document-close').click()
  await page.locator('.document-sheet').waitFor({ state: 'hidden' })
}

async function inspectOverlayReturn(slipSelector, dialogSelector) {
  return page.evaluate(({ slipSelector, dialogSelector }) => {
    const slips = document.querySelectorAll(slipSelector)
    const slip = slips[slips.length - 1]
    const dialogs = document.querySelectorAll(dialogSelector)
    const dialog = dialogs[dialogs.length - 1]
    const rect = slip?.getBoundingClientRect()
    const dialogRect = dialog?.getBoundingClientRect()
    const style = slip ? getComputedStyle(slip) : null
    const globalSlip = document.querySelector('.return-chip')
    return {
      mobile: window.innerWidth <= 700,
      display: style?.display ?? null,
      label: slip?.getAttribute('aria-label') ?? null,
      insideDialog: Boolean(rect && dialogRect && rect.left >= dialogRect.left - 1 && rect.right <= dialogRect.right + 1 && rect.top >= dialogRect.top - 1 && rect.bottom <= dialogRect.bottom + 1),
      insideViewport: Boolean(rect && rect.left >= 0 && rect.right <= window.innerWidth + 1 && rect.top >= 0 && rect.bottom <= window.innerHeight + 1),
      textFits: Boolean(slip && slip.scrollWidth <= slip.clientWidth + 1),
      globalDisplay: globalSlip ? getComputedStyle(globalSlip).display : null,
      horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
    }
  }, { slipSelector, dialogSelector })
}

const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
const runtimeErrors = []
page.on('pageerror', error => runtimeErrors.push(error.message))

try {
  if (!['fe203', 'fe204', 'fe205', 'fe206'].includes(returnScope)) {
  for (const width of [1440, 1024, 390]) {
    const height = width === 390 ? 844 : 900
    await page.setViewportSize({ width, height })
    await enterDocumentFromIntelligence()
    const state = await page.evaluate(() => {
      const slip = document.querySelectorAll('.document-return-slip')
      const mobileSlip = slip[slip.length - 1]
      const globalSlip = document.querySelector('.return-chip')
      const sheet = document.querySelectorAll('.document-sheet')
      const dialog = sheet[sheet.length - 1]
      const meta = mobileSlip?.closest('.document-meta')
      const rect = mobileSlip?.getBoundingClientRect()
      const metaRect = meta?.getBoundingClientRect()
      const dialogRect = dialog?.getBoundingClientRect()
      const style = mobileSlip ? getComputedStyle(mobileSlip) : null
      return {
        mobile: window.innerWidth <= 700,
        mobileDisplay: style?.display ?? null,
        mobileRect: rect ? { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height } : null,
        mobileInsideMeta: Boolean(rect && metaRect && rect.left >= metaRect.left - 1 && rect.right <= metaRect.right + 1 && rect.top >= metaRect.top - 1 && rect.bottom <= metaRect.bottom + 1),
        mobileInsideDialog: Boolean(rect && dialogRect && rect.left >= dialogRect.left - 1 && rect.right <= dialogRect.right + 1 && rect.top >= dialogRect.top - 1 && rect.bottom <= dialogRect.bottom + 1),
        mobileInsideViewport: Boolean(rect && rect.left >= 0 && rect.right <= window.innerWidth + 1 && rect.top >= 0 && rect.bottom <= window.innerHeight + 1),
        mobileTextFits: Boolean(mobileSlip && mobileSlip.scrollWidth <= mobileSlip.clientWidth + 1),
        mobileLabel: mobileSlip?.getAttribute('aria-label') ?? null,
        globalDisplay: globalSlip ? getComputedStyle(globalSlip).display : null,
        horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      }
    })
    check(`FE-195 ${width}px 回跳入口按断点分工`, state.mobile
      ? state.mobileDisplay !== 'none' && state.globalDisplay === 'none'
      : state.mobileDisplay === 'none' && state.globalDisplay !== 'none', JSON.stringify(state))
    check(`FE-195 ${width}px 页面无横向溢出`, !state.horizontalOverflow)
    await page.screenshot({ path: `${out}/FE195-document-${width}.png` })
    if (state.mobile) {
      check('FE-195 390px 文书回跳纸签完整落在卷头条与视口内', state.mobileInsideMeta && state.mobileInsideDialog && state.mobileInsideViewport, JSON.stringify(state.mobileRect))
      check('FE-195 390px 回跳纸签文字不被压缩裁切', state.mobileTextFits)
      check('FE-195 390px 卷头条只保留一个回跳纸签', await page.locator('.document-meta .folio-slip:visible').count() === 1)
      check('FE-195 390px 回跳纸签保留来源语义', Boolean(state.mobileLabel?.includes('情报台账') && state.mobileLabel.includes('cause-1')), state.mobileLabel ?? '')
      await last('.document-return-slip').focus()
      check('FE-195 390px 回跳纸签位于文书模态焦点圈内', await page.evaluate(() => {
        const sheets = document.querySelectorAll('.document-sheet')
        return Boolean(sheets[sheets.length - 1]?.contains(document.activeElement))
      }))
      await page.keyboard.press('Enter')
    } else {
      await page.locator('.return-chip').click()
    }
    await page.locator('.intelligence-drawer').waitFor({ state: 'visible' })
    await last('.document-sheet').waitFor({ state: 'hidden' })
    await page.waitForFunction(() => {
      const drawers = document.querySelectorAll('.intelligence-drawer')
      const drawer = drawers[drawers.length - 1]
      const selected = drawer?.querySelector('.knowledge-legend button[aria-pressed="true"]')
      return Boolean(drawer && selected?.textContent.includes('已核实') && drawer.contains(document.activeElement))
    })
    check(`FE-195 ${width}px 回跳恢复情报来源与筛选`, await last('.knowledge-legend button[aria-pressed="true"]').innerText().then(text => text.includes('已核实')))
  }
  for (const width of [1440, 1024, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    for (const target of ['evidence', 'intelligence']) {
      await enterArchiveHistory()
      if (target === 'evidence') {
        await page.locator('.archive-chips .is-link').filter({ hasText: 'E-002' }).click()
        await page.locator('.evidence-board').waitFor({ state: 'visible' })
        await waitForStable('.evidence-board')
      } else {
        await page.locator('.archive-jumps .text-link').filter({ hasText: '回情报台账' }).click()
        await page.locator('.intelligence-drawer').waitFor({ state: 'visible' })
        await waitForStable('.intelligence-drawer')
      }
      const slipSelector = target === 'evidence' ? '.evidence-return-slip' : '.drawer-return-slip'
      const dialogSelector = target === 'evidence' ? '.evidence-board' : '.intelligence-drawer'
      const state = await inspectOverlayReturn(slipSelector, dialogSelector)
      check(`FE-196 ${target} ${width}px 回跳入口按断点分工`, state.mobile
        ? state.display !== 'none' && state.globalDisplay === 'none'
        : state.display === 'none' && state.globalDisplay !== 'none', JSON.stringify(state))
      check(`FE-196 ${target} ${width}px 页面无横向溢出`, !state.horizontalOverflow)
      await page.screenshot({ path: `${out}/FE196-${target}-${width}.png` })
      if (state.mobile) {
        check(`FE-196 ${target} 390px 来源纸签完整落在模态与视口内`, state.insideDialog && state.insideViewport)
        check(`FE-196 ${target} 390px 来源纸签文字不被裁切`, state.textFits)
        check(`FE-196 ${target} 390px 来源纸签保留人物档案语义`, Boolean(state.label?.includes('人物档案')), state.label ?? '')
        await last(slipSelector).focus()
        check(`FE-196 ${target} 390px 来源纸签位于模态焦点圈内`, await page.evaluate(selector => {
          const dialogs = document.querySelectorAll(selector)
          return Boolean(dialogs[dialogs.length - 1]?.contains(document.activeElement))
        }, dialogSelector))
        await page.keyboard.press('Enter')
      } else {
        await page.locator('.return-chip').click()
      }
      await page.locator('.person-archive').waitFor({ state: 'visible' })
      await page.waitForFunction(() => {
        const title = document.querySelector('.archive-title')
        return Boolean(title?.textContent?.includes('历史与公文') && document.activeElement === title)
      })
      check(`FE-196 ${target} ${width}px 回跳恢复原人物历史子页与焦点`, await page.locator('.archive-crumb b').innerText().then(text => text.includes('王慎之')))
    }
  }
  for (const width of [1440, 1024, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    for (const target of ['review', 'causality']) {
      const tab = target === 'review' ? 'citation' : 'reckoning'
      await enterEpilogue(tab)
      if (target === 'review') {
        await page.locator('.citation-facts .career-locate').filter({ hasText: '回上宪' }).click()
        await page.locator('.review-paper').waitFor({ state: 'visible' })
        await waitForStable('.review-paper')
      } else {
        await page.locator('.closing-causal-link').click()
        await page.locator('.causal-folio').waitFor({ state: 'visible' })
        await waitForStable('.causal-folio')
      }
      const slipSelector = target === 'review' ? '.review-return-slip' : '.causal-return-slip'
      const dialogSelector = target === 'review' ? '.review-paper' : '.causal-folio'
      const state = await inspectOverlayReturn(slipSelector, dialogSelector)
      check(`FE-197 ${target} ${width}px 回跳入口按断点分工`, state.mobile
        ? state.display !== 'none' && state.globalDisplay === 'none'
        : state.display === 'none' && state.globalDisplay !== 'none', JSON.stringify(state))
      check(`FE-197 ${target} ${width}px 页面无横向溢出`, !state.horizontalOverflow)
      await page.screenshot({ path: `${out}/FE197-${target}-${width}.png` })
      if (state.mobile) {
        check(`FE-197 ${target} 390px 来源纸签完整落在模态与视口内`, state.insideDialog && state.insideViewport)
        check(`FE-197 ${target} 390px 来源纸签文字不被裁切`, state.textFits)
        check(`FE-197 ${target} 390px 来源纸签保留章末语义`, Boolean(state.label?.includes('章末四页')), state.label ?? '')
        await last(slipSelector).focus()
        check(`FE-197 ${target} 390px 来源纸签位于模态焦点圈内`, await page.evaluate(selector => {
          const dialogs = document.querySelectorAll(selector)
          return Boolean(dialogs[dialogs.length - 1]?.contains(document.activeElement))
        }, dialogSelector))
        await page.keyboard.press('Enter')
      } else {
        await page.locator('.return-chip').click()
      }
      await page.locator('.career-record').waitFor({ state: 'visible' })
      await page.waitForFunction(target => {
        const selected = document.querySelector(`#career-tab-${target}`)
        return Boolean(selected?.getAttribute('aria-selected') === 'true' && document.activeElement === selected)
      }, tab)
      check(`FE-197 ${target} ${width}px 回跳恢复原章末页与焦点`, await page.locator(`#career-tab-${tab}`).getAttribute('aria-selected') === 'true')
    }
  }
  for (const width of [1440, 1024, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    for (const target of ['ledger', 'review', 'evidence']) {
      const location = target === 'ledger' ? 'ferry' : target === 'review' ? 'station' : 'town'
      const label = location === 'ferry' ? '河湾渡口' : location === 'station' ? '北驿铺' : '青石镇'
      await enterLocation(location)
      if (target === 'ledger') {
        await page.locator('.location-inspector .primary-button').filter({ hasText: '回账房核对料船' }).click()
        await page.locator('.ledger-section').waitFor({ state: 'visible' })
        const chip = page.locator('.return-chip')
        check(`FE-198 ledger ${width}px 保留地点来源纸签`, await chip.isVisible() && await chip.getAttribute('data-overlay') === 'false' && (await chip.getAttribute('aria-label'))?.includes(label))
        check(`FE-198 ledger ${width}px 页面无横向溢出`, !(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)))
        await page.screenshot({ path: `${out}/FE198-${target}-${width}.png` })
        await chip.click()
      } else {
        const actionText = target === 'review' ? '回上宪来文' : '回证据并置'
        await page.locator('.location-inspector .primary-button').filter({ hasText: actionText }).click()
        const dialogSelector = target === 'review' ? '.review-paper' : '.evidence-board'
        const slipSelector = target === 'review' ? '.review-return-slip' : '.evidence-return-slip'
        await page.locator(dialogSelector).waitFor({ state: 'visible' })
        await waitForStable(dialogSelector)
        const state = await inspectOverlayReturn(slipSelector, dialogSelector)
        check(`FE-198 ${target} ${width}px 回跳入口按断点分工`, state.mobile
          ? state.display !== 'none' && state.globalDisplay === 'none'
          : state.display === 'none' && state.globalDisplay !== 'none', JSON.stringify(state))
        check(`FE-198 ${target} ${width}px 保留地点来源语义`, Boolean(state.label?.includes(label)), state.label ?? '')
        check(`FE-198 ${target} ${width}px 页面无横向溢出`, !state.horizontalOverflow)
        await page.screenshot({ path: `${out}/FE198-${target}-${width}.png` })
        if (state.mobile) {
          check(`FE-198 ${target} 390px 来源纸签完整落在模态与视口内`, state.insideDialog && state.insideViewport)
          check(`FE-198 ${target} 390px 来源纸签文字不被裁切`, state.textFits)
          await last(slipSelector).focus()
          check(`FE-198 ${target} 390px 来源纸签位于模态焦点圈内`, await page.evaluate(selector => {
            const dialogs = document.querySelectorAll(selector)
            return Boolean(dialogs[dialogs.length - 1]?.contains(document.activeElement))
          }, dialogSelector))
          await page.keyboard.press('Enter')
        } else {
          await page.locator('.return-chip').click()
        }
      }
      await page.locator(`.location-scene[data-location="${location}"]`).waitFor({ state: 'visible' })
      await page.waitForFunction(expected => {
        const scene = document.querySelector('.location-scene')
        const active = document.activeElement
        return Boolean(scene?.getAttribute('data-location') === expected && scene.contains(active) && active?.matches('[data-location-anchor][aria-pressed="true"], [data-settlement-anchor][aria-pressed="true"]'))
      }, location)
      check(`FE-198 ${target} ${width}px 回跳恢复原地点尺度与锚点焦点`, await page.locator(`.location-scene[data-location="${location}"]`).getAttribute('data-location') === location)
    }
  }
  for (const width of [1440, 1024, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    for (const target of ['person', 'plan']) {
      const anchor = target === 'person' ? 'ancestral' : 'soil'
      await enterLocation('manor')
      if (target === 'plan') {
        await page.locator('[data-settlement-anchor="soil"]').click()
        await page.locator('.location-inspector-title h3').filter({ hasText: '堤边土源' }).waitFor({ state: 'visible' })
      }
      const action = target === 'person' ? '回桑鹤龄人物卷' : '回抢护委牌'
      await page.locator('.location-inspector .primary-button').filter({ hasText: action }).click()
      const dialogSelector = target === 'person' ? '.person-drawer' : '.plan-drawer'
      await page.locator(dialogSelector).waitFor({ state: 'visible' })
      await waitForStable(dialogSelector)
      const state = await inspectOverlayReturn('.drawer-return-slip', dialogSelector)
      check(`FE-199 ${target} ${width}px 回跳入口按断点分工`, state.mobile
        ? state.display !== 'none' && state.globalDisplay === 'none'
        : state.display === 'none' && state.globalDisplay !== 'none', JSON.stringify(state))
      check(`FE-199 ${target} ${width}px 保留地点来源语义`, Boolean(state.label?.includes('桑家庄')), state.label ?? '')
      check(`FE-199 ${target} ${width}px 页面无横向溢出`, !state.horizontalOverflow)
      await page.screenshot({ path: `${out}/FE199-${target}-${width}.png` })
      if (state.mobile) {
        check(`FE-199 ${target} 390px 来源纸签完整落在模态与视口内`, state.insideDialog && state.insideViewport)
        check(`FE-199 ${target} 390px 来源纸签文字不被裁切`, state.textFits)
        await last('.drawer-return-slip').focus()
        check(`FE-199 ${target} 390px 来源纸签位于模态焦点圈内`, await page.evaluate(selector => {
          const dialogs = document.querySelectorAll(selector)
          return Boolean(dialogs[dialogs.length - 1]?.contains(document.activeElement))
        }, dialogSelector))
        await page.keyboard.press('Enter')
      } else {
        await page.locator('.return-chip').click()
      }
      await page.locator('.location-scene[data-location="manor"]').waitFor({ state: 'visible' })
      await page.waitForFunction(expected => {
        const active = document.activeElement
        return Boolean(active?.matches(`[data-settlement-anchor="${expected}"][aria-pressed="true"]`))
      }, anchor)
      check(`FE-199 ${target} ${width}px 回跳恢复原地点与非默认锚点焦点`, await page.locator(`[data-settlement-anchor="${anchor}"]`).getAttribute('aria-pressed') === 'true')
    }
  }
  for (const width of [1440, 1024, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    for (const target of ['person', 'ledger', 'banquet']) {
      const location = target === 'ledger' ? 'county' : 'sang'
      await enterAtlasCity(location, target === 'banquet')
      if (target === 'ledger') {
        await page.locator('.city-actions .outline-button').filter({ hasText: '查看旧账与三数' }).click()
        await page.locator('.ledger-section').waitFor({ state: 'visible' })
        const chip = page.locator('.return-chip')
        check(`FE-200 ledger ${width}px 保留舆图来源纸签`, await chip.isVisible() && (await chip.getAttribute('aria-label'))?.includes('一县舆图'))
        check(`FE-200 ledger ${width}px 页面无横向溢出`, !(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)))
        await page.screenshot({ path: `${out}/FE200-${target}-${width}.png` })
        await chip.click()
      } else {
        const action = target === 'person' ? '回看桑鹤龄名帖' : '展开原接风请帖'
        await page.locator('.city-actions button').filter({ hasText: action }).click()
        const dialogSelector = target === 'person' ? '.person-drawer' : '.banquet-modal'
        const slipSelector = target === 'person' ? '.drawer-return-slip' : '.banquet-return-slip'
        await page.locator(dialogSelector).waitFor({ state: 'visible' })
        await waitForStable(dialogSelector)
        const state = await inspectOverlayReturn(slipSelector, dialogSelector)
        check(`FE-200 ${target} ${width}px 回跳入口按断点分工`, state.mobile
          ? state.display !== 'none' && state.globalDisplay === 'none'
          : state.display === 'none' && state.globalDisplay !== 'none', JSON.stringify(state))
        check(`FE-200 ${target} ${width}px 保留舆图来源语义`, Boolean(state.label?.includes('一县舆图')), state.label ?? '')
        check(`FE-200 ${target} ${width}px 页面无横向溢出`, !state.horizontalOverflow)
        await page.screenshot({ path: `${out}/FE200-${target}-${width}.png` })
        if (state.mobile) {
          check(`FE-200 ${target} 390px 来源纸签完整落在模态与视口内`, state.insideDialog && state.insideViewport)
          check(`FE-200 ${target} 390px 来源纸签文字不被裁切`, state.textFits)
          await last(slipSelector).focus()
          check(`FE-200 ${target} 390px 来源纸签位于模态焦点圈内`, await page.evaluate(selector => {
            const dialogs = document.querySelectorAll(selector)
            return Boolean(dialogs[dialogs.length - 1]?.contains(document.activeElement))
          }, dialogSelector))
          await page.keyboard.press('Enter')
        } else {
          await page.locator('.return-chip').click()
        }
      }
      await page.locator('.atlas-drawer[data-atlas-view="city"]').waitFor({ state: 'visible' })
      await page.waitForFunction(expected => {
        const active = document.activeElement
        return Boolean(document.querySelector('.city-atlas')?.getAttribute('data-city-location-active') === expected && active?.id === 'atlas-tab-city')
      }, location)
      check(`FE-200 ${target} ${width}px 回跳恢复原舆图城郭地点与焦点`, await page.locator('.city-atlas').getAttribute('data-city-location-active') === location)
    }
  }
  for (const width of [1440, 1024, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    await enterPlanFromDay8()
    await page.locator('.plan-drawer .rb-chip').first().click()
    await page.locator('.rb-folio').waitFor({ state: 'visible' })
    await waitForStable('.rb-folio')
    const ruleFromPlan = await inspectOverlayReturn('.rb-return-slip', '.rb-folio')
    check(`FE-201 rule-from-plan ${width}px 回跳入口按断点分工`, ruleFromPlan.mobile
      ? ruleFromPlan.display !== 'none' && ruleFromPlan.globalDisplay === 'none'
      : ruleFromPlan.display === 'none' && ruleFromPlan.globalDisplay !== 'none', JSON.stringify(ruleFromPlan))
    check(`FE-201 rule-from-plan ${width}px 保留委牌来源语义`, Boolean(ruleFromPlan.label?.includes('抢护委牌')), ruleFromPlan.label ?? '')
    check(`FE-201 rule-from-plan ${width}px 页面无横向溢出`, !ruleFromPlan.horizontalOverflow)
    await page.screenshot({ path: `${out}/FE201-rule-plan-${width}.png` })
    if (ruleFromPlan.mobile) {
      await last('.rb-return-slip').focus()
      await page.keyboard.press('Enter')
    } else {
      await page.locator('.return-chip').click()
    }
    await page.locator('.plan-drawer').waitFor({ state: 'visible' })
    await page.waitForFunction(() => document.activeElement?.matches('.plan-drawer .choice-list button[aria-pressed="true"]'))
    check(`FE-201 rule-from-plan ${width}px 回跳恢复委牌与主办焦点`, await page.locator('.plan-drawer .choice-list button[aria-pressed="true"]').count() === 1)

    await enterBriefFromDocument()
    await waitForStable('.brief-folio')
    const briefState = await inspectOverlayReturn('.brief-return-slip', '.brief-folio')
    check(`FE-201 brief ${width}px 回跳入口按断点分工`, briefState.mobile
      ? briefState.display !== 'none' && briefState.globalDisplay === 'none'
      : briefState.display === 'none' && briefState.globalDisplay !== 'none', JSON.stringify(briefState))
    check(`FE-201 brief ${width}px 保留案卷来源语义`, Boolean(briefState.label?.includes('案卷')), briefState.label ?? '')
    check(`FE-201 brief ${width}px 页面无横向溢出`, !briefState.horizontalOverflow)
    await page.screenshot({ path: `${out}/FE201-brief-${width}.png` })
    const nestedSource = width === 390 ? '抢护委牌' : '拟稿'
    if (width === 390) {
      await page.locator('.brief-actions .text-link').filter({ hasText: '回委牌' }).click()
      await page.locator('.plan-drawer').waitFor({ state: 'visible' })
      await page.locator('.plan-drawer .rb-chip').first().click()
    } else {
      await page.locator('.brief-head .rb-chip').click()
    }
    await page.locator('.rb-folio').waitFor({ state: 'visible' })
    await waitForStable('.rb-folio')
    const ruleFromBrief = await inspectOverlayReturn('.rb-return-slip', '.rb-folio')
    check(`FE-201 rule-from-brief ${width}px 回跳入口按断点分工`, ruleFromBrief.mobile
      ? ruleFromBrief.display !== 'none' && ruleFromBrief.globalDisplay === 'none'
      : ruleFromBrief.display === 'none' && ruleFromBrief.globalDisplay !== 'none', JSON.stringify(ruleFromBrief))
    check(`FE-201 rule-from-brief ${width}px 保留中间来源语义`, Boolean(ruleFromBrief.label?.includes(nestedSource)), ruleFromBrief.label ?? '')
    check(`FE-201 rule-from-brief ${width}px 页面无横向溢出`, !ruleFromBrief.horizontalOverflow)
    await page.screenshot({ path: `${out}/FE201-rule-brief-${width}.png` })
    if (ruleFromBrief.mobile) {
      await last('.rb-return-slip').focus()
      await page.keyboard.press('Enter')
      await page.locator('.plan-drawer').waitFor({ state: 'visible' })
      await page.waitForFunction(() => document.activeElement?.matches('.plan-drawer .choice-list button[aria-pressed="true"]'))
      check('FE-201 390px 则例回跳先恢复委牌并保留拟稿父来源', (await last('.plan-drawer .drawer-return-slip').getAttribute('aria-label'))?.includes('拟稿'))
      await last('.plan-drawer .drawer-return-slip').focus()
      await page.keyboard.press('Enter')
    } else {
      await page.locator('.return-chip').click()
    }
    await page.locator('.brief-folio').waitFor({ state: 'visible' })
    await page.waitForFunction(() => document.activeElement?.matches('.brief-folio .brief-tabs button[aria-selected="true"]'))
    check(`FE-201 rule-from-brief ${width}px 回跳恢复拟稿并保留父案卷来源`, (await last('.brief-return-slip').getAttribute('aria-label'))?.includes('案卷'))
    if (briefState.mobile) {
      await last('.brief-return-slip').focus()
      await page.keyboard.press('Enter')
    } else {
      await page.locator('.return-chip').click()
    }
    await page.locator('.document-sheet').waitFor({ state: 'visible' })
    await page.waitForFunction(() => document.activeElement?.id === 'document-tab-dossier')
    check(`FE-201 nested ${width}px 二次回跳恢复案卷目录与焦点`, await page.locator('#document-tab-dossier').getAttribute('aria-selected') === 'true')
  }
  for (const width of [1440, 1024, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    for (const target of ['power', 'intelligence', 'epilogue']) {
      const anchor = target === 'power' ? 'power' : 'accum'
      await enterProfile(target === 'epilogue' ? 'day10' : 'day8')
      await page.locator(`.profile-anchors button:has-text("${anchor === 'power' ? '权' : '积累'}")`).click()
      if (target === 'power') {
        await page.locator('.profile-return').filter({ hasText: '回权界纸' }).click()
        await page.locator('.pw-folio').waitFor({ state: 'visible' })
        await waitForStable('.pw-folio')
      } else if (target === 'intelligence') {
        await page.locator('.profile-accum-group[aria-label^="记疑"]').click()
        await page.locator('.intelligence-drawer').waitFor({ state: 'visible' })
        await waitForStable('.intelligence-drawer')
      } else {
        await page.locator('.profile-accum-group[aria-label^="入卷"]').click()
        await page.locator('.career-record').waitFor({ state: 'visible' })
        await waitForStable('.career-record')
      }
      const slipSelector = target === 'power' ? '.pw-return-slip' : target === 'intelligence' ? '.drawer-return-slip' : '.epilogue-return-slip'
      const dialogSelector = target === 'power' ? '.pw-folio' : target === 'intelligence' ? '.intelligence-drawer' : '.career-record'
      const state = await inspectOverlayReturn(slipSelector, dialogSelector)
      check(`FE-202 ${target} ${width}px 回跳入口按断点分工`, state.mobile
        ? state.display !== 'none' && state.globalDisplay === 'none'
        : state.display === 'none' && state.globalDisplay !== 'none', JSON.stringify(state))
      check(`FE-202 ${target} ${width}px 保留履历来源语义`, Boolean(state.label?.includes('自我履历')), state.label ?? '')
      check(`FE-202 ${target} ${width}px 页面无横向溢出`, !state.horizontalOverflow)
      await page.screenshot({ path: `${out}/FE202-${target}-${width}.png` })
      if (state.mobile) {
        check(`FE-202 ${target} 390px 来源纸签完整落在模态与视口内`, state.insideDialog && state.insideViewport)
        check(`FE-202 ${target} 390px 来源纸签文字不被裁切`, state.textFits)
        await last(slipSelector).focus()
        check(`FE-202 ${target} 390px 来源纸签位于模态焦点圈内`, await page.evaluate(selector => {
          const dialogs = document.querySelectorAll(selector)
          return Boolean(dialogs[dialogs.length - 1]?.contains(document.activeElement))
        }, dialogSelector))
        await page.keyboard.press('Enter')
      } else {
        await page.locator('.return-chip').click()
      }
      await page.locator('.profile-folio').waitFor({ state: 'visible' })
      await page.waitForFunction(expected => {
        const active = document.querySelector('.profile-anchors button[aria-current="true"]')
        return Boolean(active?.textContent?.includes(expected) && document.activeElement === active)
      }, anchor === 'power' ? '权' : '积累')
      check(`FE-202 ${target} ${width}px 回跳恢复履历原锚段与焦点`, await page.locator('.profile-anchors button[aria-current="true"]').innerText().then(text => text.includes(anchor === 'power' ? '权' : '积累')))
    }
  }
  }
  if (!['fe204', 'fe205', 'fe206'].includes(returnScope)) {
  for (const width of fe203Widths) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    await enterPeople()
    await page.locator('.people-debt-button').click()
    await page.locator('.debt-folio').waitFor({ state: 'visible' })
    await waitForStable('.debt-folio')
    const debtState = await inspectOverlayReturn('.debt-return-slip', '.debt-folio')
    check(`FE-203 debt ${width}px 回跳入口按断点分工`, debtState.mobile
      ? debtState.display !== 'none' && debtState.globalDisplay === 'none'
      : debtState.display === 'none' && debtState.globalDisplay !== 'none', JSON.stringify(debtState))
    check(`FE-203 debt ${width}px 保留名册来源语义`, Boolean(debtState.label?.includes('人情')), debtState.label ?? '')
    check(`FE-203 debt ${width}px 页面无横向溢出`, !debtState.horizontalOverflow)
    await page.screenshot({ path: `${out}/FE203-debt-${width}.png` })
    if (debtState.mobile) {
      check(`FE-203 debt 390px 来源纸签完整落在模态与视口内`, debtState.insideDialog && debtState.insideViewport)
      check(`FE-203 debt 390px 来源纸签文字不被裁切`, debtState.textFits)
      await last('.debt-return-slip').focus()
      await page.keyboard.press('Enter')
    } else {
      await page.locator('.return-chip').click()
    }
    await page.locator('.debt-folio').waitFor({ state: 'hidden' })
    await page.waitForFunction(() => document.activeElement?.matches('.people-view-tabs button[aria-selected="true"]'))
    check(`FE-203 debt ${width}px 回跳恢复名册工作面与焦点`, await page.locator('#people-tab-roster').getAttribute('aria-selected') === 'true')
    check(`FE-203 debt ${width}px 回跳后不残留旧纸签`, await page.locator('.return-chip').count() === 0)

    await enterPeople()
    await page.locator('#people-tab-network').click()
    await page.locator('.network-node[aria-label*="王慎之"]').click()
    await page.waitForFunction(() => document.querySelector('.network-person-title h3')?.textContent?.includes('王慎之'))
    await page.locator('.network-debt-open').focus()
    await page.keyboard.press('Enter')
    await page.locator('.debt-folio').waitFor({ state: 'visible' })
    await page.locator('.debt-entry[data-debt-focus="true"] footer button').click()
    await page.locator('.person-drawer').waitFor({ state: 'visible' })
    await waitForStable('.person-drawer')
    const personState = await inspectOverlayReturn('.drawer-return-slip', '.person-drawer')
    check(`FE-203 person-from-debt ${width}px 回跳入口按断点分工`, personState.mobile
      ? personState.display !== 'none' && personState.globalDisplay === 'none'
      : personState.display === 'none' && personState.globalDisplay !== 'none', JSON.stringify(personState))
    check(`FE-203 person-from-debt ${width}px 保留人情簿来源语义`, Boolean(personState.label?.includes('人情簿')), personState.label ?? '')
    check(`FE-203 person-from-debt ${width}px 页面无横向溢出`, !personState.horizontalOverflow)
    await page.screenshot({ path: `${out}/FE203-person-debt-${width}.png` })
    if (personState.mobile) {
      await last('.drawer-return-slip').focus()
      await page.keyboard.press('Enter')
    } else {
      await page.locator('.return-chip').click()
    }
    await page.locator('.debt-folio').waitFor({ state: 'visible' })
    await page.waitForFunction(() => document.activeElement?.matches('.debt-entry[data-debt-focus="true"] footer button'))
    check(`FE-203 person-from-debt ${width}px 回跳恢复原人物名目与焦点`, await page.locator('.debt-entry[data-debt-focus="true"]').getAttribute('data-person-id') === 'zhubu')
    check(`FE-203 person-from-debt ${width}px 保留人情谱父来源`, (await last('.debt-return-slip').getAttribute('aria-label'))?.includes('人情谱'))
    if (personState.mobile) {
      await last('.debt-return-slip').focus()
      await page.keyboard.press('Enter')
    } else {
      await page.locator('.return-chip').click()
    }
    await page.locator('.debt-folio').waitFor({ state: 'hidden' })
    await page.waitForFunction(() => document.activeElement?.matches('.network-node[aria-label*="王慎之"]'))
    check(`FE-203 person-from-debt ${width}px 二次回跳恢复人情谱原人物`, await page.locator('.network-node[aria-label*="王慎之"]').getAttribute('aria-pressed') === 'true')

    await page.locator('.network-open-person').click()
    await page.locator('.person-drawer').waitFor({ state: 'visible' })
    const directPersonState = await inspectOverlayReturn('.drawer-return-slip', '.person-drawer')
    check(`FE-203 person-direct-network ${width}px 保留人情谱来源`, Boolean(directPersonState.label?.includes('人情谱')), directPersonState.label ?? '')
    if (directPersonState.mobile) {
      await last('.drawer-return-slip').focus()
      await page.keyboard.press('Enter')
    } else {
      await page.locator('.return-chip').click()
    }
    await page.locator('.person-drawer').waitFor({ state: 'hidden' })
    await page.waitForFunction(() => document.activeElement?.matches('.network-node[aria-label*="王慎之"]'))
    check(`FE-203 person-direct-network ${width}px 返回恢复原人物与焦点`, await page.locator('.network-node[aria-label*="王慎之"]').getAttribute('aria-pressed') === 'true')

    await enterGoal()
    await waitForStable('.prologue')
    const goalState = await inspectOverlayReturn('.prologue-return-slip', '.prologue')
    check(`FE-203 goal ${width}px 回跳入口按断点分工`, goalState.mobile
      ? goalState.display !== 'none' && goalState.globalDisplay === 'none'
      : goalState.display === 'none' && goalState.globalDisplay !== 'none', JSON.stringify(goalState))
    check(`FE-203 goal ${width}px 保留案头来源语义`, Boolean(goalState.label?.includes('县衙')), goalState.label ?? '')
    check(`FE-203 goal ${width}px 页面无横向溢出`, !goalState.horizontalOverflow)
    await page.screenshot({ path: `${out}/FE203-goal-${width}.png` })
    await page.locator('.save-folio-head').click()
    await page.locator('.save-folio-body').waitFor({ state: 'visible' })
    check(`FE-203 save ${width}px 折页可展开且保留志向纸`, await page.locator('.prologue').isVisible())
    await page.screenshot({ path: `${out}/FE203-save-${width}.png` })
    await page.keyboard.press('Escape')
    await page.locator('.save-folio-body').waitFor({ state: 'hidden' })
    check(`FE-203 save ${width}px Esc 折页后焦点归还压角签`, await page.evaluate(() => document.activeElement?.matches('.save-folio-head')) === true)
    await page.locator('.prologue-paper').evaluate(node => { node.scrollTop = 0 })
    if (goalState.mobile) {
      check(`FE-203 goal 390px 来源纸签完整落在视口内`, goalState.insideViewport)
      check(`FE-203 goal 390px 来源纸签文字不被裁切`, goalState.textFits)
      await last('.prologue-return-slip').focus()
      await page.keyboard.press('Enter')
    } else {
      await page.locator('.return-chip').click()
    }
    await page.locator('.prologue').waitFor({ state: 'hidden' })
    await page.waitForFunction(() => document.activeElement?.matches('.goal-seal'))
    check(`FE-203 goal ${width}px 回跳恢复原入口焦点`, await page.evaluate(() => document.activeElement?.matches('.goal-seal')) === true)
    check(`FE-203 goal ${width}px 回跳后不残留旧纸签`, await page.locator('.return-chip').count() === 0)
  }
  }
  if (!['fe203', 'fe205', 'fe206'].includes(returnScope)) {
    for (const width of fe204Widths) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
      for (const target of ['review', 'evidence', 'epilogue']) {
        await enterDocumentDossier(target === 'epilogue' ? 'day10' : 'day8')
        const entry = target === 'epilogue' ? 'outcome' : target
        await page.locator(`.dossier-flow [data-entry-id="${entry}"]`).click()
        await page.locator('.dossier-inspector-actions .primary-button').click()
        const dialogSelector = target === 'review' ? '.review-paper' : target === 'evidence' ? '.evidence-board' : '.career-record'
        const slipSelector = target === 'review' ? '.review-return-slip' : target === 'evidence' ? '.evidence-return-slip' : '.epilogue-return-slip'
        await last(dialogSelector).waitFor({ state: 'visible' })
        await waitForStable(dialogSelector)
        const state = await inspectOverlayReturn(slipSelector, dialogSelector)
        check(`FE-204 document-${target} ${width}px 回跳入口按断点分工`, state.mobile
          ? state.display !== 'none' && state.globalDisplay === 'none'
          : state.display === 'none' && state.globalDisplay !== 'none', JSON.stringify(state))
        check(`FE-204 document-${target} ${width}px 保留案卷来源语义`, Boolean(state.label?.includes('案卷')), state.label ?? '')
        check(`FE-204 document-${target} ${width}px 页面无横向溢出`, !state.horizontalOverflow)
        await page.screenshot({ path: `${out}/FE204-document-${target}-${width}.png` })
        if (state.mobile) {
          check(`FE-204 document-${target} 390px 来源纸签完整落在模态与视口内`, state.insideDialog && state.insideViewport)
          check(`FE-204 document-${target} 390px 来源纸签文字不被裁切`, state.textFits)
          await last(slipSelector).focus()
          await page.keyboard.press('Enter')
        } else {
          await page.locator('.return-chip').click()
        }
        await page.locator('.document-sheet').waitFor({ state: 'visible' })
        await page.waitForFunction(() => document.activeElement?.id === 'document-tab-dossier')
        check(`FE-204 document-${target} ${width}px 回跳恢复卷宗页签与焦点`, await page.locator('#document-tab-dossier').getAttribute('aria-selected') === 'true')
      }

      await enterIntelligence()
      await page.locator('.knowledge-legend button:has-text("已核实")').click()
      await page.locator('.evidence-entry').click()
      await page.locator('.evidence-board').waitFor({ state: 'visible' })
      await waitForStable('.evidence-board')
      const intelState = await inspectOverlayReturn('.evidence-return-slip', '.evidence-board')
      check(`FE-204 intelligence-evidence ${width}px 回跳入口按断点分工`, intelState.mobile
        ? intelState.display !== 'none' && intelState.globalDisplay === 'none'
        : intelState.display === 'none' && intelState.globalDisplay !== 'none', JSON.stringify(intelState))
      check(`FE-204 intelligence-evidence ${width}px 保留情报来源语义`, Boolean(intelState.label?.includes('情报台账')), intelState.label ?? '')
      check(`FE-204 intelligence-evidence ${width}px 页面无横向溢出`, !intelState.horizontalOverflow)
      await page.screenshot({ path: `${out}/FE204-intelligence-evidence-${width}.png` })
      if (intelState.mobile) {
        check(`FE-204 intelligence-evidence 390px 来源纸签完整落在模态与视口内`, intelState.insideDialog && intelState.insideViewport)
        await last('.evidence-return-slip').focus()
        await page.keyboard.press('Enter')
      } else {
        await page.locator('.return-chip').click()
      }
      await page.locator('.intelligence-drawer').waitFor({ state: 'visible' })
      await page.waitForFunction(() => {
        const active = document.querySelector('.knowledge-legend button[aria-pressed="true"]')
        return active?.textContent?.includes('已核实') && document.activeElement === active
      })
      check(`FE-204 intelligence-evidence ${width}px 回跳恢复原筛选与焦点`, (await page.locator('.knowledge-legend button[aria-pressed="true"]').innerText()).includes('已核实'))

      await enterPower()
      await page.locator('.pw-entry').filter({ hasText: '账房 · 河工料账' }).click()
      await page.locator('.ledger-section').waitFor({ state: 'visible' })
      const powerState = await page.evaluate(() => ({
        label: document.querySelector('.return-chip')?.getAttribute('aria-label') ?? null,
        display: document.querySelector('.return-chip') ? getComputedStyle(document.querySelector('.return-chip')).display : null,
        horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      }))
      check(`FE-204 power-ledger ${width}px 保留权界来源语义`, Boolean(powerState.label?.includes('权界纸')), powerState.label ?? '')
      check(`FE-204 power-ledger ${width}px 回跳入口可见`, powerState.display !== 'none', powerState.display ?? '')
      check(`FE-204 power-ledger ${width}px 页面无横向溢出`, !powerState.horizontalOverflow)
      await page.screenshot({ path: `${out}/FE204-power-ledger-${width}.png` })
      await page.locator('.return-chip').click()
      await page.locator('.pw-folio').waitFor({ state: 'visible' })
      await page.waitForFunction(() => {
        const context = document.querySelector('.pw-seat-tabs button[aria-selected="true"]')
        const echo = document.querySelector('.pw-echo-tabs button[aria-selected="true"]')
        return context?.id === 'pw-seat-river' && echo?.id === 'pw-echo-tab-gift' && document.activeElement === context
      })
      check(`FE-204 power-ledger ${width}px 回跳恢复河工场合与礼簿回声`, await page.locator('#pw-seat-river').getAttribute('aria-selected') === 'true' && await page.locator('#pw-echo-tab-gift').getAttribute('aria-selected') === 'true')
    }
  }
  if (!returnScope || returnScope === 'fe205') {
    for (const width of fe205Widths) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
      await enterDocumentDossier()
      await openFolioTarget('ledger')
      await page.locator('.ledger-section').waitFor({ state: 'visible' })
      await waitForStable('.ledger-section')
      const folioDocumentLedger = await page.evaluate(() => ({
        label: document.querySelector('.return-chip')?.getAttribute('aria-label') ?? null,
        display: document.querySelector('.return-chip') ? getComputedStyle(document.querySelector('.return-chip')).display : null,
        horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      }))
      check(`FE-205 folio-document-ledger ${width}px 保留文书来源`, Boolean(folioDocumentLedger.label?.includes('文书四视图')), folioDocumentLedger.label ?? '')
      check(`FE-205 folio-document-ledger ${width}px 回跳入口可见且无溢出`, folioDocumentLedger.display !== 'none' && !folioDocumentLedger.horizontalOverflow)
      await page.screenshot({ path: `${out}/FE205-folio-document-ledger-${width}.png` })
      await page.locator('.return-chip').click()
      await page.locator('.document-sheet').waitFor({ state: 'visible' })
      await page.waitForFunction(() => document.activeElement?.id === 'document-tab-dossier')
      check(`FE-205 folio-document-ledger ${width}px 回跳恢复卷宗页签与焦点`, await page.locator('#document-tab-dossier').getAttribute('aria-selected') === 'true')

      await enterDocumentDossier('day10')
      await openFolioTarget('epilogue')
      await page.locator('.career-record').waitFor({ state: 'visible' })
      await waitForStable('.career-record')
      const folioDocumentEpilogue = await inspectOverlayReturn('.epilogue-return-slip', '.career-record')
      check(`FE-205 folio-document-epilogue ${width}px 回跳入口按断点分工`, folioDocumentEpilogue.mobile
        ? folioDocumentEpilogue.display !== 'none' && folioDocumentEpilogue.globalDisplay === 'none'
        : folioDocumentEpilogue.display === 'none' && folioDocumentEpilogue.globalDisplay !== 'none', JSON.stringify(folioDocumentEpilogue))
      check(`FE-205 folio-document-epilogue ${width}px 保留文书来源`, Boolean(folioDocumentEpilogue.label?.includes('文书四视图')), folioDocumentEpilogue.label ?? '')
      check(`FE-205 folio-document-epilogue ${width}px 页面无横向溢出`, !folioDocumentEpilogue.horizontalOverflow)
      await page.screenshot({ path: `${out}/FE205-folio-document-epilogue-${width}.png` })
      if (folioDocumentEpilogue.mobile) {
        await last('.epilogue-return-slip').focus()
        await page.keyboard.press('Enter')
      } else {
        await page.locator('.return-chip').click()
      }
      await page.locator('.document-sheet').waitFor({ state: 'visible' })
      await page.waitForFunction(() => document.activeElement?.id === 'document-tab-dossier')
      check(`FE-205 folio-document-epilogue ${width}px 回跳恢复卷宗页签与焦点`, await page.locator('#document-tab-dossier').getAttribute('aria-selected') === 'true')

      await enterLedger()
      await openFolioTarget('document')
      await page.locator('.document-sheet').waitFor({ state: 'visible' })
      await waitForStable('.document-sheet')
      const folioLedgerDocument = await inspectOverlayReturn('.document-return-slip', '.document-sheet')
      check(`FE-205 folio-ledger-document ${width}px 回跳入口按断点分工`, folioLedgerDocument.mobile
        ? folioLedgerDocument.display !== 'none' && folioLedgerDocument.globalDisplay === 'none'
        : folioLedgerDocument.display === 'none' && folioLedgerDocument.globalDisplay !== 'none', JSON.stringify(folioLedgerDocument))
      check(`FE-205 folio-ledger-document ${width}px 保留账房来源`, Boolean(folioLedgerDocument.label?.includes('账房三分签')), folioLedgerDocument.label ?? '')
      check(`FE-205 folio-ledger-document ${width}px 页面无横向溢出`, !folioLedgerDocument.horizontalOverflow)
      await page.screenshot({ path: `${out}/FE205-folio-ledger-document-${width}.png` })
      if (folioLedgerDocument.mobile) {
        await last('.document-return-slip').focus()
        await page.keyboard.press('Enter')
      } else {
        await page.locator('.return-chip').click()
      }
      await page.locator('.ledger-section').waitFor({ state: 'visible' })
      await page.locator('.document-sheet').waitFor({ state: 'hidden' })
      await page.waitForFunction(() => document.activeElement?.matches('.money-ledger-strip .money-number'))
      check(`FE-205 folio-ledger-document ${width}px 回跳恢复账房三数焦点`, await page.evaluate(() => document.activeElement?.matches('.money-ledger-strip .money-number')) === true)

      await enterEpilogue()
      await openFolioTarget('ledger')
      await page.locator('.ledger-section').waitFor({ state: 'visible' })
      const folioEpilogueLedger = await page.evaluate(() => ({
        label: document.querySelector('.return-chip')?.getAttribute('aria-label') ?? null,
        horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      }))
      check(`FE-205 folio-epilogue-ledger ${width}px 保留章末来源`, Boolean(folioEpilogueLedger.label?.includes('章末四页')), folioEpilogueLedger.label ?? '')
      check(`FE-205 folio-epilogue-ledger ${width}px 页面无横向溢出`, !folioEpilogueLedger.horizontalOverflow)
      await page.screenshot({ path: `${out}/FE205-folio-epilogue-ledger-${width}.png` })
      await page.locator('.return-chip').click()
      await page.locator('.career-record').waitFor({ state: 'visible' })
      await page.waitForFunction(() => document.activeElement?.matches('.career-record .career-tabs button[aria-selected="true"]'))
      check(`FE-205 folio-epilogue-ledger ${width}px 回跳恢复章末页签焦点`, await page.locator('#career-tab-citation').getAttribute('aria-selected') === 'true')

      await enterIntelligence()
      await page.locator('.knowledge-legend button:has-text("已核实")').click()
      await page.locator('.read-across.is-strip button[aria-label^="账房三数"]').click()
      await page.locator('.ledger-section').waitFor({ state: 'visible' })
      const acrossIntelLedger = await page.evaluate(() => ({
        label: document.querySelector('.return-chip')?.getAttribute('aria-label') ?? null,
        horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      }))
      check(`FE-205 across-intel-ledger ${width}px 保留情报来源`, Boolean(acrossIntelLedger.label?.includes('情报台账')), acrossIntelLedger.label ?? '')
      check(`FE-205 across-intel-ledger ${width}px 页面无横向溢出`, !acrossIntelLedger.horizontalOverflow)
      await page.screenshot({ path: `${out}/FE205-across-intel-ledger-${width}.png` })
      await page.locator('.return-chip').click()
      await page.locator('.intelligence-drawer').waitFor({ state: 'visible' })
      await page.waitForFunction(() => {
        const selected = document.querySelector('.knowledge-legend button[aria-pressed="true"]')
        return selected?.textContent?.includes('已核实') && document.activeElement === selected
      })
      check(`FE-205 across-intel-ledger ${width}px 回跳恢复情报筛选与焦点`, (await page.locator('.knowledge-legend button[aria-pressed="true"]').innerText()).includes('已核实'))

      await enterLedger()
      await page.locator('.read-across.is-strip button[aria-label^="情报台账"]').click()
      await page.locator('.intelligence-drawer').waitFor({ state: 'visible' })
      await waitForStable('.intelligence-drawer')
      const acrossLedgerIntel = await inspectOverlayReturn('.drawer-return-slip', '.intelligence-drawer')
      check(`FE-205 across-ledger-intel ${width}px 回跳入口按断点分工`, acrossLedgerIntel.mobile
        ? acrossLedgerIntel.display !== 'none' && acrossLedgerIntel.globalDisplay === 'none'
        : acrossLedgerIntel.display === 'none' && acrossLedgerIntel.globalDisplay !== 'none', JSON.stringify(acrossLedgerIntel))
      check(`FE-205 across-ledger-intel ${width}px 保留账房来源`, Boolean(acrossLedgerIntel.label?.includes('账房')), acrossLedgerIntel.label ?? '')
      check(`FE-205 across-ledger-intel ${width}px 页面无横向溢出`, !acrossLedgerIntel.horizontalOverflow)
      await page.screenshot({ path: `${out}/FE205-across-ledger-intel-${width}.png` })
      if (acrossLedgerIntel.mobile) {
        await last('.drawer-return-slip').focus()
        await page.keyboard.press('Enter')
      } else {
        await page.locator('.return-chip').click()
      }
      await page.locator('.ledger-section').waitFor({ state: 'visible' })
      await page.locator('.intelligence-drawer').waitFor({ state: 'hidden' })
      await page.waitForFunction(() => document.activeElement?.matches('.money-ledger-strip .money-number'))
      check(`FE-205 across-ledger-intel ${width}px 回跳恢复账房三数焦点`, await page.evaluate(() => document.activeElement?.matches('.money-ledger-strip .money-number')) === true)

      await enterLifeGift()
      await page.locator('.read-across.is-strip button[aria-label^="账房三数"]').click()
      await page.locator('.ledger-section').waitFor({ state: 'visible' })
      const acrossGiftLedger = await page.evaluate(() => ({
        label: document.querySelector('.return-chip')?.getAttribute('aria-label') ?? null,
        horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      }))
      check(`FE-205 across-gift-ledger ${width}px 保留礼簿来源`, Boolean(acrossGiftLedger.label?.includes('生活 · 礼簿')), acrossGiftLedger.label ?? '')
      check(`FE-205 across-gift-ledger ${width}px 页面无横向溢出`, !acrossGiftLedger.horizontalOverflow)
      await page.screenshot({ path: `${out}/FE205-across-gift-ledger-${width}.png` })
      await page.locator('.return-chip').click()
      await page.locator('.life-section').waitFor({ state: 'visible' })
      await page.waitForFunction(() => document.activeElement?.id === 'life-tab-gift')
      check(`FE-205 across-gift-ledger ${width}px 回跳恢复礼簿页签与焦点`, await page.locator('#life-tab-gift').getAttribute('aria-selected') === 'true')
    }
  }
  if (!returnScope || returnScope === 'fe206') {
    for (const width of fe206Widths) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
      await enterDesk()
      const deskRumorSelector = width === 390 ? '.desk-drawer .rumor-chip' : '.today-aside .rumor-chip'
      await page.locator(deskRumorSelector).click()
      await page.locator('.life-section').waitFor({ state: 'visible' })
      await page.locator('.desk-drawer').waitFor({ state: 'hidden' })
      await waitForStable('.life-section')
      const rumorDesk = await page.evaluate(() => ({
        label: document.querySelector('.return-chip')?.getAttribute('aria-label') ?? null,
        horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      }))
      check(`FE-206 rumor-desk ${width}px 保留案头来源`, Boolean(rumorDesk.label?.includes('今日案头')), rumorDesk.label ?? '')
      check(`FE-206 rumor-desk ${width}px 页面无横向溢出`, !rumorDesk.horizontalOverflow)
      await page.screenshot({ path: `${out}/FE206-rumor-desk-${width}.png` })
      await page.locator('.return-chip').click()
      if (width === 390) await page.locator('.desk-drawer').waitFor({ state: 'visible' })
      else await page.locator('.today-aside').waitFor({ state: 'visible' })
      await page.waitForFunction(selector => document.activeElement?.matches(selector), deskRumorSelector)
      check(`FE-206 rumor-desk ${width}px 回跳恢复案头${width === 390 ? '抽屉' : '纸面'}与风闻签焦点`, await page.evaluate(selector => document.activeElement?.matches(selector), deskRumorSelector) === true)

      await enterIntelligence()
      await page.locator('.knowledge-legend button:has-text("听说")').click()
      await page.locator('.rumor-trail.is-strip button[aria-label^="街市 · 茶楼"]').click()
      await page.locator('.life-section').waitFor({ state: 'visible' })
      await page.locator('.intelligence-drawer').waitFor({ state: 'hidden' })
      await waitForStable('.life-section')
      const rumorIntel = await page.evaluate(() => ({
        label: document.querySelector('.return-chip')?.getAttribute('aria-label') ?? null,
        horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      }))
      check(`FE-206 rumor-intel ${width}px 保留情报来源`, Boolean(rumorIntel.label?.includes('情报台账')), rumorIntel.label ?? '')
      check(`FE-206 rumor-intel ${width}px 页面无横向溢出`, !rumorIntel.horizontalOverflow)
      await page.screenshot({ path: `${out}/FE206-rumor-intel-${width}.png` })
      await page.locator('.return-chip').click()
      await page.locator('.intelligence-drawer').waitFor({ state: 'visible' })
      await page.waitForFunction(() => {
        const selected = document.querySelector('.knowledge-legend button[aria-pressed="true"]')
        return selected?.textContent?.includes('听说') && document.activeElement === selected
      })
      check(`FE-206 rumor-intel ${width}px 回跳恢复听说筛选与焦点`, (await page.locator('.knowledge-legend button[aria-pressed="true"]').innerText()).includes('听说'))

      await enterEpilogue()
      await page.locator('#career-tab-legacy').click()
      await page.locator('.rumor-trail.is-page button[aria-label^="街市 · 茶楼"]').click()
      await page.locator('.life-section').waitFor({ state: 'visible' })
      await page.locator('.career-record').waitFor({ state: 'hidden' })
      await waitForStable('.life-section')
      const rumorEpilogue = await page.evaluate(() => ({
        label: document.querySelector('.return-chip')?.getAttribute('aria-label') ?? null,
        horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      }))
      check(`FE-206 rumor-epilogue ${width}px 保留章末来源`, Boolean(rumorEpilogue.label?.includes('章末四页')), rumorEpilogue.label ?? '')
      check(`FE-206 rumor-epilogue ${width}px 页面无横向溢出`, !rumorEpilogue.horizontalOverflow)
      await page.screenshot({ path: `${out}/FE206-rumor-epilogue-${width}.png` })
      await page.locator('.return-chip').click()
      await page.locator('.career-record').waitFor({ state: 'visible' })
      await page.waitForFunction(() => document.activeElement?.id === 'career-tab-legacy')
      check(`FE-206 rumor-epilogue ${width}px 回跳恢复章末原页签与焦点`, await page.locator('#career-tab-legacy').getAttribute('aria-selected') === 'true')

      await prepareDocumentFocus()
      await page.locator('.main-nav button:has-text("账房")').click()
      await page.locator('.ledger-section').waitFor({ state: 'visible' })
      await page.locator('.last-review-chip').click()
      await page.locator('.document-sheet').waitFor({ state: 'visible' })
      check(`FE-206 review-ledger ${width}px 批阅来处标注正确`, (await page.locator('.doc-review-origin').innerText()).includes('账房'))
      await page.locator('.document-meta .folio-slip').filter({ hasText: '回那处' }).click()
      await page.locator('.ledger-section').waitFor({ state: 'visible' })
      await page.locator('.document-sheet').waitFor({ state: 'hidden' })
      await page.waitForFunction(() => document.activeElement?.matches('.ledger-section .last-review-chip'))
      check(`FE-206 review-ledger ${width}px 回源恢复原批阅签焦点`, await page.evaluate(() => document.activeElement?.matches('.ledger-section .last-review-chip')) === true)

      await prepareDocumentFocus()
      await page.locator('.nav-intel').click()
      await page.locator('.intelligence-drawer').waitFor({ state: 'visible' })
      await page.locator('.last-review-chip').click()
      await page.locator('.document-sheet').waitFor({ state: 'visible' })
      check(`FE-206 review-intel ${width}px 批阅来处标注正确`, (await page.locator('.doc-review-origin').innerText()).includes('情报台账'))
      await page.locator('.document-meta .folio-slip').filter({ hasText: '回那处' }).click()
      await page.locator('.intelligence-drawer').waitFor({ state: 'visible' })
      await page.locator('.document-sheet').waitFor({ state: 'hidden' })
      await page.waitForFunction(() => document.activeElement?.matches('.intelligence-drawer .last-review-chip'))
      check(`FE-206 review-intel ${width}px 回源恢复原批阅签焦点`, await page.evaluate(() => document.activeElement?.matches('.intelligence-drawer .last-review-chip')) === true)

      await prepareDocumentFocus('day10')
      await page.locator('.main-nav button:has-text("事务")').click()
      await page.locator('.epilogue-entry').click()
      await page.locator('.career-record').waitFor({ state: 'visible' })
      await page.locator('#career-tab-legacy').click()
      await page.locator('.last-review-chip').click()
      await page.locator('.document-sheet').waitFor({ state: 'visible' })
      check(`FE-206 review-epilogue ${width}px 批阅来处标注正确`, (await page.locator('.doc-review-origin').innerText()).includes('章末四页'))
      await page.locator('.document-meta .folio-slip').filter({ hasText: '回那处' }).click()
      await page.locator('.career-record').waitFor({ state: 'visible' })
      await page.locator('.document-sheet').waitFor({ state: 'hidden' })
      await page.waitForFunction(() => document.activeElement?.matches('.career-record .last-review-chip'))
      check(`FE-206 review-epilogue ${width}px 回源恢复原批阅签焦点`, await page.evaluate(() => document.activeElement?.matches('.career-record .last-review-chip')) === true)
    }
  }
  check('FE-195/FE-196/FE-197/FE-198/FE-199/FE-200/FE-201/FE-202/FE-203/FE-204/FE-205/FE-206 无运行时错误', runtimeErrors.length === 0, runtimeErrors.join(' | '))
} finally {
  await browser.close()
}

const failed = results.filter(result => !result.ok)
console.log(`FE-195/FE-196/FE-197/FE-198/FE-199/FE-200/FE-201/FE-202/FE-203/FE-204/FE-205/FE-206 mobile return contract: ${results.length - failed.length}/${results.length} passed`)
if (failed.length) process.exitCode = 1
