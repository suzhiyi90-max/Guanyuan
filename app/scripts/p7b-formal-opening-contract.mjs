import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5199'
const out = process.env.P7B_OUT ?? `${process.env.TEMP ?? '/tmp'}/guanyuan-p7b-formal-opening`
mkdirSync(out, { recursive: true })

const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}

const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
const page = await context.newPage()
const pageErrors = []
page.on('pageerror', error => pageErrors.push(error.message))

try {
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.evaluate(() => {
    localStorage.setItem('guanyuan.save.v1', 'legacy-sentinel')
    localStorage.setItem('guanyuan.exam-preview.v1', '[]')
  })
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: 'P7b 嘉靖二年·沛县 · 正式开局', exact: true }).click()
  await page.locator('#p7b-opening-title').waitFor({ state: 'visible' })

  const openingText = await page.locator('.p7b-opening-paper').innerText()
  assert(openingText.includes('明嘉靖二年（1523）'), 'approved historical coordinate missing')
  assert(openingText.includes('南直隶徐州直隶州所属沛县'), 'approved county missing')
  assert(openingText.includes('不是正式史实'), 'provisional exam parameters are not labelled')
  assert(openingText.includes('嘉靖二年正月初一'), 'approved epoch label missing')

  const calendar = await page.evaluate(async () => {
    const { projectP7bCalendar, p7bCalendarConfig } = await import('/src/game/p7b-calendar.ts')
    const day1 = Object.freeze({ day: 1, period: '晨' })
    const day2 = Object.freeze({ day: 2, period: '午' })
    const before = JSON.stringify({ day1, day2 })
    const first = projectP7bCalendar(day1)
    const second = projectP7bCalendar(day2)
    return {
      epoch: first?.label,
      next: second?.label,
      deterministic: first?.label === projectP7bCalendar(day1)?.label,
      outside: projectP7bCalendar({ day: p7bCalendarConfig.maxDisplayWorldDay + 1, period: '晨' }),
      invalid: projectP7bCalendar({ day: 0, period: '晨' }),
      zeroWrite: before === JSON.stringify({ day1, day2 }),
      projectionSource: first?.source,
    }
  })
  assert(calendar.epoch === '嘉靖二年正月初一', 'worldDay 1 epoch projection mismatch')
  assert(calendar.next === '嘉靖二年 · 第 2 日', 'worldDay 2 invented a lunar date or changed the reign year')
  assert(calendar.deterministic && calendar.zeroWrite, 'calendar projection is not deterministic and read-only')
  assert(calendar.outside === null && calendar.invalid === null, 'out-of-coordinate or invalid time was rendered as history')
  assert(calendar.projectionSource === 'worldDay-readonly-projection', 'calendar projection authority boundary missing')
  for (const blank of ['县治', '县界', '河段与设施位置', '地图', '官员辖权']) {
    assert(openingText.includes(blank), `blank boundary missing: ${blank}`)
  }

  const parameterBinding = await page.evaluate(async () => {
    const { fingerprintP7bExamConfig, p7bOpeningCompatibility, p7bOpeningConfig } = await import('/src/game/p7b-opening.ts')
    const { p7bExamConfig } = await import('/src/game/p7b-exam.ts')
    const fingerprint = fingerprintP7bExamConfig(p7bExamConfig)
    const orderedA = fingerprintP7bExamConfig({ b: 2, a: 1 })
    const orderedB = fingerprintP7bExamConfig({ a: 1, b: 2 })
    return {
      fingerprint,
      deterministic: fingerprint === fingerprintP7bExamConfig(p7bExamConfig) && orderedA === orderedB,
      changesWithValues: orderedA !== fingerprintP7bExamConfig({ a: 1, b: 3 }),
      legacyStatus: p7bOpeningCompatibility({ rulesetVersion: 'ruleset:p7b-provisional-1', contentPackVersion: 'content:p7b-opening-1' }),
      currentStatus: p7bOpeningCompatibility(p7bOpeningConfig.genesis),
      contentPackVersion: p7bOpeningConfig.genesis.contentPackVersion,
    }
  })
  assert(/^[0-9a-f]{16}$/.test(parameterBinding.fingerprint), 'exam config fingerprint format invalid')
  assert(parameterBinding.deterministic, 'exam config fingerprint is not stable across key order')
  assert(parameterBinding.changesWithValues, 'exam config fingerprint does not change with values')
  assert(parameterBinding.legacyStatus === 'stale', 'legacy unversioned opening was not classified as stale')
  assert(parameterBinding.currentStatus === 'current', 'current opening configuration was not classified as current')
  assert(parameterBinding.contentPackVersion.endsWith(`:exam-${parameterBinding.fingerprint}`), 'content pack version does not bind the exam fingerprint')
  assert(openingText.includes(`参数指纹 ${parameterBinding.fingerprint}`), 'parameter fingerprint is not visible')

  await page.getByLabel('玩家姓名').fill('陈生')
  await page.getByRole('button', { name: '建立正式开局卷', exact: true }).click()
  const receipt = page.locator('.p7b-opening-receipt')
  await receipt.waitFor({ state: 'visible' })
  const worldId = await receipt.getAttribute('data-world-id')
  assert(worldId?.startsWith('world:w6:'), 'canonical W6 world id missing')
  const receiptText = await receipt.innerText()
  assert(receiptText.includes('2 条 · 头 2'), 'genesis did not commit exactly world and player events')
  assert(receiptText.includes('1 人 / 0 条关系'), 'new opening is not relation-free')
  assert(receiptText.includes('当前配置'), 'current parameter binding missing')
  assert(receiptText.includes(parameterBinding.contentPackVersion), 'parameter package version missing from receipt')
  assert(receiptText.includes('历法投影\n嘉靖二年正月初一'), 'receipt did not derive its calendar label from the genesis event worldDay')

  const stored = await page.evaluate(async id => {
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
  assert(stored.length === 2, 'stored genesis event count mismatch')
  const registryVersion = await page.evaluate(async () => {
    const { createWorldDomainEventRegistry } = await import('/src/application/world/event-catalog.ts')
    return createWorldDomainEventRegistry().registryVersion
  })
  assert(stored.every(event => event.registryVersion === registryVersion && event.schemaVersion === 1
    && Array.isArray(event.visibility) && event.visibility.length === 0 && event.causedBy === null),
  `formal genesis did not record the explicit R3 envelope for ${registryVersion}`)
  assert(stored[0]?.kind === 'world.initialized', 'canonical world.initialized is not first')
  assert(stored[0]?.payload?.scenarioPackId === 'scenario:p7b-jiajing-2-peixian', 'scenario pack id mismatch')
  assert(stored[0]?.payload?.contentPackVersion === parameterBinding.contentPackVersion, 'genesis did not persist the parameter package version')
  assert(stored[0]?.payload?.locationCode === 'pei-county', 'location code mismatch')
  assert(Array.isArray(stored[0]?.payload?.historicalNameAllowList) && stored[0].payload.historicalNameAllowList.length === 0, 'opening seeded a fixed historical name')
  assert(stored[0]?.requestWorldTime?.day === 1 && stored[0]?.requestWorldTime?.period === '晨', 'opening world time mismatch')
  assert(!JSON.stringify(stored).includes('calendarLabel') && !JSON.stringify(stored).includes('epochWorldDay'), 'calendar display leaked into the ledger schema')
  assert(stored[1]?.kind === 'person.created' && stored[1]?.payload?.person?.displayName === '陈生', 'player genesis mismatch')
  assert(stored[1]?.payload?.origin?.kind === 'player-character', 'player origin mismatch')
  assert(!stored.some(event => event.kind.startsWith('relation.')), 'opening created a relation')

  const legacy = await page.evaluate(() => ({
    save: localStorage.getItem('guanyuan.save.v1'),
    preview: localStorage.getItem('guanyuan.exam-preview.v1'),
  }))
  assert(legacy.save === 'legacy-sentinel', 'guanyuan.save.v1 was touched')
  assert(legacy.preview === '[]', 'P7a preview storage was touched')

  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: 'P7b 嘉靖二年·沛县 · 正式开局', exact: true }).click()
  await receipt.waitFor({ state: 'visible' })
  assert(await receipt.getAttribute('data-world-id') === worldId, 'reload did not recover the same formal world')
  assert((await receipt.innerText()).includes('2 条 · 头 2'), 'reload duplicated genesis events')

  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 900 })
    await receipt.scrollIntoViewIfNeeded()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    assert(!overflow, `formal opening horizontal overflow at ${width}px`)
    await page.locator('.p7b-opening-paper').screenshot({ path: `${out}/p7b-opening-${width}.png` })
  }

  assert(pageErrors.length === 0, `browser errors: ${pageErrors.join(' | ')}`)
  console.log(`P7b formal opening contract: passed (world=${worldId}, events=2, relations=0, exam=${parameterBinding.fingerprint})`)
} finally {
  await browser.close()
}
