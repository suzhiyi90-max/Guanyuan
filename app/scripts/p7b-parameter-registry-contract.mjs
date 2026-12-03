import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5199'
const out = process.env.P7B_PARAM_OUT ?? `${process.env.TEMP ?? '/tmp'}/guanyuan-p7b-parameter-registry`
mkdirSync(out, { recursive: true })
const assert = (condition, message) => { if (!condition) throw new Error(message) }
const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
const page = await context.newPage()
const pageErrors = []
page.on('pageerror', error => pageErrors.push(error.message))

try {
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.evaluate(() => {
    localStorage.setItem('guanyuan.save.v1', 'p7b-parameter-legacy-sentinel')
    localStorage.setItem('guanyuan.exam-preview.v1', '[]')
  })
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: 'P7b 嘉靖二年·沛县 · 正式开局', exact: true }).click()
  await page.locator('#p7b-opening-title').waitFor({ state: 'visible' })

  // Real user path: open the formal opening folio and inspect the bound parameters.
  const registry = await page.evaluate(async () => {
    const { p7bParameterRegistry } = await import('/src/game/p7b-parameter-registry.ts')
    const { p7bExamConfig } = await import('/src/game/p7b-exam.ts')
    const { fingerprintP7bExamConfig } = await import('/src/game/p7b-opening.ts')
    const before = JSON.stringify(p7bExamConfig)
    const fingerprintBefore = fingerprintP7bExamConfig(p7bExamConfig)
    const first = JSON.stringify(p7bParameterRegistry)
    const second = JSON.stringify(p7bParameterRegistry)
    return {
      rows: p7bParameterRegistry.map(item => ({
        id: item.id, value: item.value, unit: item.unit, range: item.range,
        productRule: item.productRule, historicalEvidence: item.historicalEvidence,
        validation: item.validation, version: item.version, responsible: item.responsible,
        designReason: item.designReason, validationMethod: item.validationMethod, sourceRef: item.sourceRef,
      })),
      inputUnchanged: before === JSON.stringify(p7bExamConfig),
      frozenRegistry: Object.isFrozen(p7bParameterRegistry) && p7bParameterRegistry.every(Object.isFrozen),
      idempotent: first === second,
      fingerprintStable: fingerprintBefore === fingerprintP7bExamConfig(p7bExamConfig),
      valuesMatch: p7bParameterRegistry[0].value === p7bExamConfig.examCode
        && p7bParameterRegistry[1].value === p7bExamConfig.resultDelayDays
        && p7bParameterRegistry[2].value === `day ${p7bExamConfig.sittingDeadline.day} · ${p7bExamConfig.sittingDeadline.period}`
        && p7bParameterRegistry[3].value === p7bExamConfig.outcome,
    }
  })
  assert(registry.rows.length === 4 && registry.valuesMatch, 'registry values drifted from the formal exam config')
  assert(registry.inputUnchanged && registry.frozenRegistry && registry.idempotent && registry.fingerprintStable,
    'registry is not frozen/read-only/idempotent or changed the bound parameter fingerprint')
  assert(registry.rows.every(row => row.productRule === '候选' && row.historicalEvidence === '无来源'
    && row.validation === '当前切片临时值' && row.unit && row.range && row.version && row.responsible
    && row.designReason && row.validationMethod && row.sourceRef), 'required parameter metadata/three-axis status missing')

  const table = page.locator('.p7b-parameter-table')
  await table.waitFor({ state: 'visible' })
  const text = await table.innerText()
  for (const row of registry.rows) {
    assert(text.includes(row.id) && text.includes(String(row.value)) && text.includes(row.unit)
      && text.includes(row.range) && text.includes(row.productRule) && text.includes(row.historicalEvidence)
      && text.includes(row.validation) && text.includes(row.version) && text.includes(row.responsible),
      `opening folio omitted registered metadata: ${row.id}`)
  }
  const renderedValues = await table.locator('tbody tr').evaluateAll(rows => rows.map(row => row.querySelectorAll('td')[0].textContent.trim()))
  assert(renderedValues.every((value, index) => value === String(registry.rows[index].value)),
    `rendered parameter values drifted from registry: ${renderedValues.join(',')}`)
  const headers = await table.locator('thead th').evaluateAll(nodes => nodes.map(node => node.textContent.trim()))
  assert(headers.join('|') === '参数|当前值|单位 / 范围|三轴状态|设计理由与验证', 'parameter table headers are not accessible')

  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: 1000 })
    await table.scrollIntoViewIfNeeded()
    const geometry = await page.locator('.p7b-opening-paper').evaluate(node => ({
      pageOverflow: document.documentElement.scrollWidth > window.innerWidth,
      paperOverflow: node.scrollWidth > node.clientWidth + 1,
      tableScrollable: node.querySelector('.p7b-parameter-table-wrap').scrollWidth >= node.querySelector('.p7b-parameter-table-wrap').clientWidth,
    }))
    assert(!geometry.pageOverflow && !geometry.paperOverflow && geometry.tableScrollable,
      `parameter table overflowed the opening folio at ${width}px`)
    await page.screenshot({ path: `${out}/parameter-registry-${width}.png`, fullPage: false })
  }

  const sentinel = await page.evaluate(() => localStorage.getItem('guanyuan.save.v1'))
  assert(sentinel === 'p7b-parameter-legacy-sentinel', 'legacy save sentinel changed')
  assert(pageErrors.length === 0, `browser runtime errors: ${pageErrors.join('; ')}`)
  console.log(JSON.stringify({ ok: true, rows: registry.rows, geometry: [1440, 720, 512], zeroWrite: true, sentinel }, null, 2))
} finally {
  await context.close()
  await browser.close()
}
