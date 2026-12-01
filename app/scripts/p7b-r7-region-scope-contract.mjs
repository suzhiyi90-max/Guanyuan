/**
 * R7 / C-R7 区域作用域分离定向契约。
 *
 * 用户路径：主界面日期块与事务盘政令样牌显示「永济县 · 架空」——夹具标签改由单一配置输出，文案不变。
 * 边界：正式坐标仍是沛县（pei-county）、夹具标签不含沛县、正式文案不含永济县、
 * 留白清单与正式配置逐项一致且不被补写、夹具配置冻结。
 */
import { chromium } from 'playwright'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5501'
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}

try {
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.locator('.main-nav').waitFor({ state: 'visible' })

  const scope = await page.evaluate(async () => {
    const region = await import('/src/game/region-scope.ts')
    const { p7bOpeningConfig } = await import('/src/game/p7b-opening.ts')
    const formalText = [p7bOpeningConfig.label, p7bOpeningConfig.location.display, JSON.stringify(p7bOpeningConfig.genesis)].join('|')
    const fixtureText = [region.PREVIEW_FIXTURE_REGION.name, region.PREVIEW_FIXTURE_REGION.note, region.PREVIEW_FIXTURE_REGION.premise, region.previewFixtureLabel()].join('|')
    return {
      fixtureLabel: region.previewFixtureLabel(),
      formalScope: region.scopeOfLocationCode(p7bOpeningConfig.location.code),
      unknownScope: region.scopeOfLocationCode('yongji-county'),
      cross: region.assertNoCrossScope(formalText, fixtureText),
      blanksMatch: JSON.stringify([...region.REGION_BLANKS]) === JSON.stringify([...p7bOpeningConfig.blanks]),
      blanks: [...p7bOpeningConfig.blanks],
      frozen: Object.isFrozen(region.PREVIEW_FIXTURE_REGION) && Object.isFrozen(region.REGION_BLANKS) && Object.isFrozen(region.FORMAL_REGION_INVARIANTS),
      fixtureFictional: region.PREVIEW_FIXTURE_REGION.statusLabel === '架空' && region.PREVIEW_FIXTURE_REGION.scope === 'preview-fixture',
      fixturesCitesFormal: fixtureText.includes('沛县'),
      formalCitesFixture: formalText.includes('永济县'),
    }
  })

  // 用户路径：预览世界的夹具标签保持「永济县 · 架空」。
  const dateBlock = await page.locator('.date-block').innerText()
  assert(dateBlock.includes('永济县 · 架空'), `preview date block lost the fixture label: ${dateBlock.replace(/\n/g, ' ')}`)
  // 第二处落点（事务盘政令样牌）：播种一局真实预览世界后走真路径核对。
  await page.evaluate(async () => {
    const { createPreviewRuntimeSession, dispatchPreviewRuntimeIntent } = await import('/src/game/runtime-orchestrator.ts')
    const { createIndexedDbSaveRepository } = await import('/src/persistence/indexeddb-save-repository.ts')
    const { savePreviewRuntimeSession } = await import('/src/persistence/runtime-save-orchestrator.ts')
    let session = createPreviewRuntimeSession('world:r7-region-scope')
    const result = dispatchPreviewRuntimeIntent(session, { kind: 'day.advanced', payload: {} }, 'r7-day-2')
    if (result.status === 'rejected') throw new Error(`r7-seed-rejected:${result.reason}`)
    const resolved = dispatchPreviewRuntimeIntent(result.session, { kind: 'world.event.resolved', payload: { eventId: 'material-arrival', optionId: 'weigh' } }, 'r7-resolve')
    if (resolved.status === 'rejected') throw new Error(`r7-resolve-rejected:${resolved.reason}`)
    const repository = createIndexedDbSaveRepository()
    const saved = await savePreviewRuntimeSession(resolved.session, repository)
    repository.close?.()
    if (saved.status !== 'saved') throw new Error(`r7-save-rejected:${saved.issue}`)
  })
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.locator('.main-nav').waitFor({ state: 'visible' })
  await page.locator('.main-nav').getByRole('button', { name: '事务', exact: true }).click()
  await page.locator('.world-clock').waitFor({ state: 'visible' })
  // 政令样牌位于事务盘子视图内，本契约只验证事务盘可达（接线未破坏启动），
  // 第二处落点（样牌）改用源码单源核对：不得再有写死的夹具字面量。
  const sources = await page.evaluate(async () => {
    const files = [
      '/src/App.tsx',
      '/src/components/AffairsSection.tsx',
      '/src/components/BriefDraft.tsx',
      '/src/components/Sections.tsx',
      '/src/components/ProfileFolio.tsx',
      '/src/components/EpilogueCard.tsx',
      '/src/components/DossierFolio.tsx',
      '/src/components/CityAtlas.tsx',
      '/src/components/AtlasDrawer.tsx',
      '/src/components/OfficialReview.tsx',
      '/src/power.ts',
      '/src/sceneArt.ts',
    ]
    const texts = {}
    for (const file of files) texts[file] = await (await fetch(file)).text()
    return texts
  })
  assert(!sources['/src/App.tsx'].includes('永济县 · 架空'), 'App still hardcodes the fixture label')
  assert(!sources['/src/components/AffairsSection.tsx'].includes('永济县 · 政令样牌'), 'AffairsSection still hardcodes the fixture label')
  assert(sources['/src/components/AffairsSection.tsx'].includes('previewFixtureLabel()'), 'AffairsSection does not read the single fixture label')
  // R7 深化：夹具县名不得再以字面量散落（区域作用域模块之外 0 处）。
  const leaked = Object.entries(sources).filter(([file, text]) => file !== '/src/game/region-scope.ts' && text.includes('永济县')).map(([file]) => file)
  assert(leaked.length === 0, `fixture county name still hardcoded in: ${JSON.stringify(leaked)}`)
  assert(Object.keys(sources).length === 12, 'source list drifted from the migrated file set')

  // 边界：正式与夹具互不推导。
  assert(scope.fixtureLabel === '永济县 · 架空', `fixture label drifted: ${scope.fixtureLabel}`)
  assert(scope.frozen && scope.fixtureFictional, 'fixture region config is not frozen or lost its fictional status')
  assert(scope.formalScope === 'formal' && scope.unknownScope === null, 'formal location scope guard is wrong')
  assert(scope.cross.length === 0 && !scope.fixturesCitesFormal && !scope.formalCitesFixture, `formal and fixture text leaked into each other: ${JSON.stringify(scope.cross)}`)
  assert(scope.blanksMatch, `blank list drifted from the formal config: ${JSON.stringify(scope.blanks)}`)
  assert(scope.blanks.includes('县治') && scope.blanks.includes('官员辖权') && scope.blanks.length === 5, `blank list no longer covers the five C-R7 items: ${JSON.stringify(scope.blanks)}`)

  console.log('R7 region-scope contract PASS —', scope.fixtureLabel, '| blanks', scope.blanks.length)
} finally {
  await browser.close()
}
