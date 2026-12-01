/**
 * R9 / C-R9 术语命名空间定向契约（SIM-LOD）。
 * 两条真实用户路径：
 *  ① 事务盘逐日查验：第 2 日显示「SIM-LOD-1 · 关系圈」，第 3 日显示「SIM-LOD-0 · 近场」并保留延迟原因。
 *  ② 存档恢复后纸头「当前粒度」等于最新 tick 的真实粒度，不再写死 L1。
 * 边界：入参可用完整命名空间但事件内仍落历史别名（存档形状不变）、SIM-LOD-2/3 在 M1 只有拒绝入口。
 */
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5498'
const out = process.env.R9_OUT ?? `${process.env.TEMP ?? '/tmp'}/guanyuan-r9-sim-lod`
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })

const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}

try {
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.locator('.main-nav').waitFor({ state: 'visible' })
  const seeded = await page.evaluate(async () => {
    const { createPreviewRuntimeSession, dispatchPreviewRuntimeIntent } = await import('/src/game/runtime-orchestrator.ts')
    const { planNpcWorldTick } = await import('/src/game/npc-autonomy.ts')
    const { formatSimLod, readSimLod, readSimLodByDomainValue, toSimLodAlias, isM1SimLod, formatAiCost } = await import('/src/game/term-namespace.ts')
    const { createIndexedDbSaveRepository } = await import('/src/persistence/indexeddb-save-repository.ts')
    const { savePreviewRuntimeSession } = await import('/src/persistence/runtime-save-orchestrator.ts')
    let session = createPreviewRuntimeSession('world:r9-sim-lod-contract')
    const send = intent => {
      const result = dispatchPreviewRuntimeIntent(session, intent, `r9-${session.requestSequence + 1}`)
      if (result.status === 'rejected') throw new Error(`r9-seed-rejected:${intent.kind}:${result.reason}`)
      session = result.session
    }
    // 第 2 日：调用方写完整命名空间，验证新写法可用且落盘仍为历史别名。
    send({ kind: 'day.advanced', payload: { tick: planNpcWorldTick(session.state, 2, 'SIM-LOD-1') } })
    send({ kind: 'world.event.resolved', payload: { eventId: 'material-arrival', optionId: 'weigh' } })
    send({ kind: 'day.advanced', payload: { tick: planNpcWorldTick(session.state, 3, 'SIM-LOD-0') } })
    send({ kind: 'world.event.resolved', payload: { eventId: 'zhubu-visit', optionId: 'confront' } })
    send({ kind: 'day.advanced', payload: { tick: planNpcWorldTick(session.state, 4, 'L1') } })
    send({ kind: 'day.advanced', payload: { tick: planNpcWorldTick(session.state, 5, 'L1') } })
    send({ kind: 'world.event.resolved', payload: { eventId: 'commissioner-arrival', optionId: 'report' } })
    const storedLods = session.ledger.events
      .filter(event => event.kind === 'day.advanced')
      .map(event => event.payload.tick.lod)
    const namespace = {
      s0: formatSimLod('SIM-LOD-0'), s1: formatSimLod('SIM-LOD-1'), s2: formatSimLod('SIM-LOD-2'), s3: formatSimLod('SIM-LOD-3'),
      legacy0: readSimLod('L0')?.id, legacy1: readSimLod('L1')?.id,
      domainNear: readSimLodByDomainValue('near-field')?.id, domainRemote: readSimLodByDomainValue('remote-world')?.id,
      domainUnknown: readSimLodByDomainValue('county')?.id ?? null,
      unknown: formatSimLod('L9'),
      aliasFromFull: toSimLodAlias('SIM-LOD-2'),
      m1: [isM1SimLod('SIM-LOD-0'), isM1SimLod('SIM-LOD-1'), isM1SimLod('SIM-LOD-2'), isM1SimLod('SIM-LOD-3')],
      aiCost: [formatAiCost('AI-COST-0'), formatAiCost('AI-COST-3'), formatAiCost('AI-COST-9')],
    }
    const rejections = {}
    for (const lod of ['SIM-LOD-2', 'SIM-LOD-3']) {
      try {
        planNpcWorldTick({ day: 1, pendingEvent: null }, 2, lod)
        rejections[lod] = 'no-error'
      } catch (error) {
        rejections[lod] = String(error?.message ?? error)
      }
    }
    try {
      planNpcWorldTick({ day: 1, pendingEvent: null }, 2, 'L7')
      rejections.L7 = 'no-error'
    } catch (error) {
      rejections.L7 = String(error?.message ?? error)
    }
    const repository = createIndexedDbSaveRepository()
    const saved = await savePreviewRuntimeSession(session, repository)
    repository.close?.()
    if (saved.status !== 'saved') throw new Error(`r9-save-rejected:${saved.issue}`)
    return { storedLods, namespace, rejections }
  })

  // 存档形状不变：入参写的是完整命名空间，事件里仍是历史别名。
  assert(seeded.storedLods.length === 4 && seeded.storedLods.every(lod => lod === 'L1' || lod === 'L0'), `event payload lod drifted from legacy alias: ${JSON.stringify(seeded.storedLods)}`)
  assert(seeded.storedLods[0] === 'L1' && seeded.storedLods[1] === 'L0', `namespaced input was not normalized on write: ${JSON.stringify(seeded.storedLods)}`)
  const ns = seeded.namespace
  assert(ns.s0 === 'SIM-LOD-0 · 近场' && ns.s1 === 'SIM-LOD-1 · 关系圈' && ns.s2 === 'SIM-LOD-2 · 地域圈' && ns.s3 === 'SIM-LOD-3 · 远端世界', 'canonical SIM-LOD formatting mismatch')
  assert(ns.legacy0 === 'SIM-LOD-0' && ns.legacy1 === 'SIM-LOD-1' && ns.aliasFromFull === 'L2', 'legacy alias mapping mismatch')
  assert(ns.domainNear === 'SIM-LOD-0' && ns.domainRemote === 'SIM-LOD-3' && ns.domainUnknown === null && ns.unknown === null, 'domain value mapping or unknown rejection mismatch')
  assert(ns.m1.join(',') === 'true,true,false,false', 'M1 SIM-LOD boundary drifted from C-Q4')
  assert(seeded.rejections['SIM-LOD-2'] === 'npc-autonomy-lod-not-in-m1' && seeded.rejections['SIM-LOD-3'] === 'npc-autonomy-lod-not-in-m1' && seeded.rejections.L7 === 'npc-autonomy-lod-not-in-m1' && ns.aiCost[0] === 'AI-COST-0 · 确定性' && ns.aiCost[1] === 'AI-COST-3 · 大模型' && ns.aiCost[2] === null, `M1 rejection or AI-COST namespace mismatch: ${JSON.stringify(seeded.rejections)}`)

  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.locator('.main-nav').waitFor({ state: 'visible' })
  await page.locator('.npc-autonomy-paper').waitFor({ state: 'visible' })
  // 路径②：恢复后纸头「当前粒度」取自最新 tick，不再写死 L1 · 关系圈。
  const paperHeader = await page.locator('.npc-autonomy-paper > header').innerText()
  assert(paperHeader.includes('当前粒度 SIM-LOD-1 · 关系圈'), `autonomy paper header did not project latest tick namespace: ${paperHeader}`)
  const latestTick = await page.locator('.npc-autonomy-tick').first().innerText()
  assert(/SIM-LOD-1 · 关系圈 · 世界第 5 日 · 晨/.test(latestTick) && !/^\s*L1\s*·/m.test(latestTick), `latest tick header still shows bare legacy lod: ${latestTick.slice(0, 80)}`)

  await page.locator('.main-nav').getByRole('button', { name: '事务', exact: true }).click()
  await page.locator('.world-clock').waitFor({ state: 'visible' })
  // 路径①：逐日查验显示完整命名空间。
  await page.getByRole('button', { name: /^查验第2日/ }).click()
  await page.locator('.npc-autonomy-day[data-day="2"]').waitFor({ state: 'visible' })
  const day2 = await page.locator('.npc-autonomy-day').innerText()
  assert(day2.includes('SIM-LOD-1 · 关系圈'), `affairs day2 tick did not show SIM-LOD-1 namespace: ${day2.slice(0, 80)}`)
  assert(await page.locator('.npc-autonomy-day[data-day="2"]').getAttribute('data-sim-lod') === 'SIM-LOD-1', 'affairs day2 missing SIM-LOD data attribute')
  await page.getByRole('button', { name: /^查验第3日/ }).click()
  await page.locator('.npc-autonomy-day[data-day="3"]').waitFor({ state: 'visible' })
  const day3 = await page.locator('.npc-autonomy-day').innerText()
  assert(day3.includes('SIM-LOD-0 · 近场') && day3.includes('lod-not-enabled'), `affairs day3 degradation did not keep namespaced lod with reason: ${day3.slice(0, 120)}`)

  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 900 })
    await page.getByRole('button', { name: /^查验第2日/ }).click()
    await page.locator('.npc-autonomy-day[data-day="2"]').waitFor({ state: 'visible' })
    await page.locator('.world-clock').scrollIntoViewIfNeeded()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    assert(!overflow, `affairs clock horizontal overflow at ${width}px`)
    await page.locator('.world-clock').screenshot({ path: `${out}/r9-sim-lod-${width}.png` })
  }

  console.log(`R9 SIM-LOD namespace contract PASS — stored lod ${JSON.stringify(seeded.storedLods)}`)
} finally {
  await browser.close()
}
