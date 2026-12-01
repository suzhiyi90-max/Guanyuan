import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5199'
const out = process.env.P5A_OUT ?? `${process.env.TEMP ?? '/tmp'}/guanyuan-p5a-npc-autonomy`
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
    const { createIndexedDbSaveRepository } = await import('/src/persistence/indexeddb-save-repository.ts')
    const { savePreviewRuntimeSession } = await import('/src/persistence/runtime-save-orchestrator.ts')
    let session = createPreviewRuntimeSession('world:p5a-autonomy-contract')
    const send = intent => {
      const result = dispatchPreviewRuntimeIntent(session, intent, `p5a-${session.requestSequence + 1}`)
      if (result.status === 'rejected') throw new Error(`p5a-seed-rejected:${intent.kind}:${result.reason}`)
      session = result.session
    }
    send({ kind: 'day.advanced', payload: { tick: planNpcWorldTick(session.state, 2, 'L1') } })
    send({ kind: 'world.event.resolved', payload: { eventId: 'material-arrival', optionId: 'weigh' } })
    send({ kind: 'day.advanced', payload: { tick: planNpcWorldTick(session.state, 3, 'L0') } })
    send({ kind: 'world.event.resolved', payload: { eventId: 'zhubu-visit', optionId: 'confront' } })
    send({ kind: 'day.advanced', payload: { tick: planNpcWorldTick(session.state, 4, 'L1') } })
    const repository = createIndexedDbSaveRepository()
    const saved = await savePreviewRuntimeSession(session, repository)
    repository.close?.()
    if (saved.status !== 'saved') throw new Error(`p5a-save-rejected:${saved.issue}`)
    return { day: session.state.day, events: session.ledger.events.length }
  })
  assert(seeded.day === 4 && seeded.events === 5, 'valid autonomy event stream was not saved')

  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.locator('.main-nav').waitFor({ state: 'visible' })
  await page.locator('.npc-autonomy-paper').waitFor({ state: 'visible' })
  assert((await page.locator('.date-block span').innerText()) === '第四日', 'restored world day mismatch')
  assert((await page.locator('.npc-autonomy-tick').innerText()).includes('平静时段'), 'latest quiet tick missing after restore')
  assert((await page.locator('.npc-autonomy-tick').innerText()).includes('世界推进一日'), 'quiet tick result missing after restore')
  await page.locator('.npc-autonomy-history > summary').click()
  const history = await page.locator('.npc-autonomy-history').innerText()
  assert(['王慎之 · 重誊旧册', '林绍棠 · 核对会勘签押', '平静时段', '延迟 / 拒绝'].every(text => history.includes(text)), 'autonomy history missing accepted/deferred/quiet chain')
  const latest = await page.locator('.npc-autonomy-tick').innerText()
  assert(latest.includes('成本') && latest.includes('结果'), 'tick projection missing cost/result fields')

  await page.locator('.main-nav').getByRole('button', { name: '事务', exact: true }).click()
  await page.locator('.world-clock').waitFor({ state: 'visible' })
  assert(await page.locator('.world-day-rail button > i.has-autonomy').count() === 3, 'affairs day rail missing autonomy markers')
  await page.getByRole('button', { name: /^查验第2日/ }).click()
  await page.locator('.npc-autonomy-day[data-day="2"]').waitFor({ state: 'visible' })
  const acceptedDay = await page.locator('.npc-autonomy-day').innerText()
  assert(['王慎之', '已行动', '动机', '成本', '风险', '结果'].every(text => acceptedDay.includes(text)), 'affairs accepted autonomy day missing replay fields')
  await page.getByRole('button', { name: /^查验第3日/ }).click()
  await page.locator('.npc-autonomy-day[data-day="3"]').waitFor({ state: 'visible' })
  const deferredDay = await page.locator('.npc-autonomy-day').innerText()
  assert(['林绍棠', '延迟 / 拒绝', 'L0', 'lod-not-enabled'].every(text => deferredDay.includes(text)), 'affairs L0 deferred autonomy day missing degradation reason')
  await page.getByRole('button', { name: /^查验第4日/ }).click()
  await page.locator('.npc-autonomy-day[data-day="4"]').waitFor({ state: 'visible' })
  const quietDay = await page.locator('.npc-autonomy-day').innerText()
  assert(quietDay.includes('平静时段') && quietDay.includes('没有新的 NPC 行动'), 'affairs quiet autonomy day missing')
  await page.getByRole('button', { name: /^查验第3日/ }).click()
  await page.locator('.npc-autonomy-day[data-day="3"]').waitFor({ state: 'visible' })

  const domain = await page.evaluate(async () => {
    const { createInitialGameState } = await import('/src/game/initial-state.ts')
    const { planNpcWorldTick, isNpcWorldTick } = await import('/src/game/npc-autonomy.ts')
    const { createPreviewRuntimeSession, dispatchPreviewRuntimeIntent } = await import('/src/game/runtime-orchestrator.ts')
    const initial = createInitialGameState()
    const l0Accepted = planNpcWorldTick(initial, 2, 'L0')
    const l0Deferred = planNpcWorldTick({ day: 2, pendingEvent: null }, 3, 'L0')
    const l0Quiet = planNpcWorldTick({ day: 3, pendingEvent: null }, 4, 'L0')
    const pendingDeferred = planNpcWorldTick({ day: 2, pendingEvent: 'material-arrival' }, 3, 'L1')
    const invalidSession = createPreviewRuntimeSession('world:p5a-invalid-tick')
    const invalid = dispatchPreviewRuntimeIntent(invalidSession, { kind: 'day.advanced', payload: { tick: { ...l0Accepted, day: 3 } } }, 'p5a-invalid')
    const legacySession = createPreviewRuntimeSession('world:p5a-legacy-day')
    const legacy = dispatchPreviewRuntimeIntent(legacySession, { kind: 'day.advanced', payload: {} }, 'p5a-legacy')
    return {
      accepted: l0Accepted.outcome,
      deferred: l0Deferred.outcome,
      deferredReason: l0Deferred.reason,
      retainedIntention: l0Deferred.intention?.actorId,
      retainedRisk: l0Deferred.intention?.risk,
      quiet: l0Quiet.outcome,
      pendingDeferred: pendingDeferred.reason,
      validTick: isNpcWorldTick(l0Accepted),
      invalidRejected: invalid.status === 'rejected',
      invalidUnchanged: invalid.session.state === invalidSession.state,
      legacyAccepted: legacy.status === 'appended' && legacy.session.state.day === 2,
    }
  })
  assert(domain.accepted === 'accepted' && domain.deferred === 'deferred' && domain.deferredReason === 'lod-not-enabled' && domain.retainedIntention === 'xiancheng' && domain.retainedRisk && domain.quiet === 'quiet' && domain.pendingDeferred === 'world-event-pending' && domain.validTick && domain.invalidRejected && domain.invalidUnchanged && domain.legacyAccepted, 'L0/L1 degradation, pending-event deferral, invalid tick rejection or legacy payload compatibility failed')

  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 900 })
    await page.locator('.world-clock').scrollIntoViewIfNeeded()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    assert(!overflow, `affairs NPC autonomy clock horizontal overflow at ${width}px`)
    await page.locator('.world-clock').screenshot({ path: `${out}/p5a-npc-autonomy-${width}.png` })
  }

  console.log('P5a NPC autonomy contract PASS')
} finally {
  await browser.close()
}
