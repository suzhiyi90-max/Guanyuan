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
    send({ kind: 'day.advanced', payload: { tick: planNpcWorldTick(session.state, 5, 'L1') } })
    send({ kind: 'world.event.resolved', payload: { eventId: 'commissioner-arrival', optionId: 'report' } })
    const repository = createIndexedDbSaveRepository()
    const saved = await savePreviewRuntimeSession(session, repository)
    repository.close?.()
    if (saved.status !== 'saved') throw new Error(`p5a-save-rejected:${saved.issue}`)
    return { day: session.state.day, events: session.ledger.events.length }
  })
  assert(seeded.day === 5 && seeded.events === 7, 'valid autonomy event stream was not saved')

  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.locator('.main-nav').waitFor({ state: 'visible' })
  await page.locator('.npc-autonomy-paper').waitFor({ state: 'visible' })
  assert((await page.locator('.date-block span').innerText()) === '第五日', 'restored world day mismatch')
  const latestRestored = await page.locator('.npc-autonomy-tick').innerText()
  assert(['拒绝', '拒绝理由', '旧欠未清', 'NPC 0 时段 · 玩家 0 时段', '没有新增证据'].every(text => latestRestored.includes(text)), 'latest refused tick missing reason or zero-cost boundary after restore')
  await page.locator('.npc-autonomy-history > summary').click()
  const history = await page.locator('.npc-autonomy-history').innerText()
  assert(['王慎之 · 重誊旧册', '林绍棠 · 核对会勘签押', '平静时段', '阮裕丰 · 送料价清单', '延迟', '拒绝'].every(text => history.includes(text)), 'autonomy history missing accepted/deferred/refused/quiet chain')
  const latest = await page.locator('.npc-autonomy-tick').innerText()
  assert(latest.includes('成本') && latest.includes('结果'), 'tick projection missing cost/result fields')

  await page.locator('.main-nav').getByRole('button', { name: '事务', exact: true }).click()
  await page.locator('.world-clock').waitFor({ state: 'visible' })
  assert(await page.locator('.world-day-rail button > i.has-autonomy').count() === 4, 'affairs day rail missing autonomy markers')
  await page.getByRole('button', { name: /^查验第2日/ }).click()
  await page.locator('.npc-autonomy-day[data-day="2"]').waitFor({ state: 'visible' })
  const acceptedDay = await page.locator('.npc-autonomy-day').innerText()
  assert(['王慎之', '已行动', '动机', '成本', '风险', '结果'].every(text => acceptedDay.includes(text)), 'affairs accepted autonomy day missing replay fields')
  await page.getByRole('button', { name: /^查验第3日/ }).click()
  await page.locator('.npc-autonomy-day[data-day="3"]').waitFor({ state: 'visible' })
  const deferredDay = await page.locator('.npc-autonomy-day').innerText()
  assert(['林绍棠', '延迟', 'SIM-LOD-0 · 近场', '当前为近场粒度', 'NPC 0 时段 · 玩家 0 时段'].every(text => deferredDay.includes(text))
    && !deferredDay.includes('lod-not-enabled')
    && await page.locator('.npc-autonomy-day[data-day="3"] [data-reason-code="lod-not-enabled"]').count() === 1,
  'affairs L0 deferred autonomy day missing readable degradation reason or raw code leaked into visible copy')
  await page.getByRole('button', { name: /^查验第4日/ }).click()
  await page.locator('.npc-autonomy-day[data-day="4"]').waitFor({ state: 'visible' })
  const quietDay = await page.locator('.npc-autonomy-day').innerText()
  assert(quietDay.includes('平静时段') && quietDay.includes('没有新的 NPC 行动'), 'affairs quiet autonomy day missing')
  await page.getByRole('button', { name: /^查验第5日/ }).click()
  await page.locator('.npc-autonomy-day[data-day="5"]').waitFor({ state: 'visible' })
  const refusedDay = await page.locator('.npc-autonomy-day').innerText()
  assert(['阮裕丰', '拒绝', '拒绝理由', '旧欠未清', 'NPC 0 时段 · 玩家 0 时段'].every(text => refusedDay.includes(text)), 'affairs refused autonomy day missing reason or zero-cost replay')

  const domain = await page.evaluate(async () => {
    const { createInitialGameState } = await import('/src/game/initial-state.ts')
    const { planNpcWorldTick, isNpcWorldTick, npcAutonomyReasonLabel } = await import('/src/game/npc-autonomy.ts')
    const { createPreviewRuntimeSession, dispatchPreviewRuntimeIntent } = await import('/src/game/runtime-orchestrator.ts')
    const initial = createInitialGameState()
    const l0Accepted = planNpcWorldTick(initial, 2, 'L0')
    const l0Deferred = planNpcWorldTick({ day: 2, pendingEvent: null }, 3, 'L0')
    const l0Quiet = planNpcWorldTick({ day: 3, pendingEvent: null }, 4, 'L0')
    const l1Refused = planNpcWorldTick({ day: 4, pendingEvent: null }, 5, 'L1')
    const pendingDeferred = planNpcWorldTick({ day: 2, pendingEvent: 'material-arrival' }, 3, 'L1')
    const forgedPlan = { ...l0Accepted, result: '王慎之已改听玩家号令，伪造一条本日未计划的行动结果。' }
    const forgedPlanSession = createPreviewRuntimeSession('world:p5a-forged-plan')
    const forgedPlanResult = dispatchPreviewRuntimeIntent(forgedPlanSession, { kind: 'day.advanced', payload: { tick: forgedPlan } }, 'p5a-forged-plan')
    const quietDay2 = dispatchPreviewRuntimeIntent(createPreviewRuntimeSession('world:p5a-forged-quiet-cost'), { kind: 'day.advanced', payload: { tick: l0Accepted } }, 'p5a-quiet-day-2')
    if (quietDay2.status === 'rejected') throw new Error(`p5a-quiet-day-2-rejected:${quietDay2.reason}`)
    const quietReady2 = dispatchPreviewRuntimeIntent(quietDay2.session, { kind: 'world.event.resolved', payload: { eventId: 'material-arrival', optionId: 'weigh' } }, 'p5a-quiet-ready-2')
    if (quietReady2.status === 'rejected') throw new Error(`p5a-quiet-ready-2-rejected:${quietReady2.reason}`)
    const quietDay3 = dispatchPreviewRuntimeIntent(quietReady2.session, { kind: 'day.advanced', payload: { tick: planNpcWorldTick(quietReady2.session.state, 3, 'L1') } }, 'p5a-quiet-day-3')
    if (quietDay3.status === 'rejected') throw new Error(`p5a-quiet-day-3-rejected:${quietDay3.reason}`)
    const quietReady3 = dispatchPreviewRuntimeIntent(quietDay3.session, { kind: 'world.event.resolved', payload: { eventId: 'zhubu-visit', optionId: 'confront' } }, 'p5a-quiet-ready-3')
    if (quietReady3.status === 'rejected') throw new Error(`p5a-quiet-ready-3-rejected:${quietReady3.reason}`)
    const forgedQuiet = { ...planNpcWorldTick(quietReady3.session.state, 4, 'L1'), cost: { actorPeriods: 1, playerPeriods: 0 } }
    const forgedQuietResult = dispatchPreviewRuntimeIntent(quietReady3.session, { kind: 'day.advanced', payload: { tick: forgedQuiet } }, 'p5a-forged-quiet-cost')
    const forgedSession = createPreviewRuntimeSession('world:p5a-forged-cost')
    const forged = dispatchPreviewRuntimeIntent(forgedSession, { kind: 'day.advanced', payload: { tick: { ...l1Refused, cost: { actorPeriods: 1, playerPeriods: 0 } } } }, 'p5a-forged')
    const forgedDeferredSeed = createPreviewRuntimeSession('world:p5a-forged-deferred-cost')
    const forgedDeferredBase = dispatchPreviewRuntimeIntent(forgedDeferredSeed, { kind: 'day.advanced', payload: { tick: l0Accepted } }, 'p5a-before-forged-deferred')
    if (forgedDeferredBase.status === 'rejected') throw new Error(`p5a-forged-deferred-seed-rejected:${forgedDeferredBase.reason}`)
    const forgedDeferredReady = dispatchPreviewRuntimeIntent(forgedDeferredBase.session, { kind: 'world.event.resolved', payload: { eventId: 'material-arrival', optionId: 'weigh' } }, 'p5a-before-forged-deferred-resolution')
    if (forgedDeferredReady.status === 'rejected') throw new Error(`p5a-forged-deferred-resolution-rejected:${forgedDeferredReady.reason}`)
    const forgedDeferred = dispatchPreviewRuntimeIntent(forgedDeferredReady.session, { kind: 'day.advanced', payload: { tick: { ...l0Deferred, cost: { actorPeriods: 1, playerPeriods: 0 } } } }, 'p5a-forged-deferred')
    const invalidSession = createPreviewRuntimeSession('world:p5a-invalid-tick')
    const invalid = dispatchPreviewRuntimeIntent(invalidSession, { kind: 'day.advanced', payload: { tick: { ...l0Accepted, day: 3 } } }, 'p5a-invalid')
    const legacySession = createPreviewRuntimeSession('world:p5a-legacy-day')
    const legacy = dispatchPreviewRuntimeIntent(legacySession, { kind: 'day.advanced', payload: {} }, 'p5a-legacy')
    return {
      accepted: l0Accepted.outcome,
      acceptedCostPreserved: l0Accepted.cost.actorPeriods === 1 && l0Accepted.cost.playerPeriods === 0,
      deferred: l0Deferred.outcome,
      deferredReason: l0Deferred.reason,
      deferredReasonLabel: npcAutonomyReasonLabel(l0Deferred.reason),
      pendingReasonLabel: npcAutonomyReasonLabel(pendingDeferred.reason),
      retainedIntention: l0Deferred.intention?.actorId,
      retainedRisk: l0Deferred.intention?.risk,
      quiet: l0Quiet.outcome,
      refused: l1Refused.outcome,
      refusedReason: l1Refused.reason,
      refusedZeroCost: l1Refused.cost.actorPeriods === 0 && l1Refused.cost.playerPeriods === 0,
      refusedValid: isNpcWorldTick(l1Refused),
      forgedRejected: forged.status === 'rejected',
      forgedUnchanged: forged.session.state === forgedSession.state,
      forgedDeferredRejected: forgedDeferred.status === 'rejected',
      forgedDeferredUnchanged: forgedDeferred.session.state === forgedDeferredReady.session.state,
      pendingDeferred: pendingDeferred.reason,
      pendingDeferredZeroCost: pendingDeferred.cost.actorPeriods === 0 && pendingDeferred.cost.playerPeriods === 0,
      forgedPlanShapeValid: isNpcWorldTick(forgedPlan),
      forgedPlanRejected: forgedPlanResult.status === 'rejected',
      forgedPlanUnchanged: forgedPlanResult.session.state === forgedPlanSession.state && forgedPlanResult.session.ledger === forgedPlanSession.ledger,
      forgedQuietShapeInvalid: !isNpcWorldTick(forgedQuiet),
      acceptedZeroCostInvalid: !isNpcWorldTick({ ...l0Accepted, cost: { actorPeriods: 0, playerPeriods: 0 } }),
      acceptedPlayerCostInvalid: !isNpcWorldTick({ ...l0Accepted, cost: { actorPeriods: 1, playerPeriods: 1 } }),
      forgedQuietRejected: forgedQuietResult.status === 'rejected',
      forgedQuietUnchanged: forgedQuietResult.session.state === quietReady3.session.state && forgedQuietResult.session.ledger === quietReady3.session.ledger,
      validTick: isNpcWorldTick(l0Accepted),
      legacyDeferredValid: isNpcWorldTick(l0Deferred),
      invalidRejected: invalid.status === 'rejected',
      invalidUnchanged: invalid.session.state === invalidSession.state,
      legacyAccepted: legacy.status === 'appended' && legacy.session.state.day === 2,
    }
  })
  assert(domain.accepted === 'accepted' && domain.acceptedCostPreserved && domain.deferred === 'deferred' && domain.deferredReason === 'lod-not-enabled' && domain.deferredReasonLabel.includes('近场粒度') && domain.pendingReasonLabel.includes('未决世界事件') && domain.retainedIntention === 'xiancheng' && domain.retainedRisk && domain.quiet === 'quiet' && domain.pendingDeferred === 'world-event-pending' && domain.pendingDeferredZeroCost && domain.forgedPlanShapeValid && domain.forgedPlanRejected && domain.forgedPlanUnchanged && domain.forgedQuietShapeInvalid && domain.acceptedZeroCostInvalid && domain.acceptedPlayerCostInvalid && domain.forgedQuietRejected && domain.forgedQuietUnchanged && domain.validTick && domain.legacyDeferredValid && domain.invalidRejected && domain.invalidUnchanged && domain.legacyAccepted && domain.refused === 'refused' && domain.refusedReason === '旧欠未清，不肯再留字据。' && domain.refusedZeroCost && domain.refusedValid && domain.forgedRejected && domain.forgedUnchanged && domain.forgedDeferredRejected && domain.forgedDeferredUnchanged, 'L0/L1 degradation, deferred/refusal zero-cost invariants, pending-event deferral, deterministic tick replay, invalid tick rejection or legacy payload compatibility failed')

  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 900 })
    await page.goto(base, { waitUntil: 'domcontentloaded' })
    await page.locator('.main-nav').waitFor({ state: 'visible' })
    if (width < 960) await page.locator('.desk-tab').click()
    const autonomyPaper = width < 960
      ? page.locator('.desk-drawer .npc-autonomy-paper')
      : page.locator('.scene-layout > .today-aside .npc-autonomy-paper')
    await autonomyPaper.waitFor({ state: 'visible' })
    await autonomyPaper.scrollIntoViewIfNeeded()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    assert(!overflow, `NPC autonomy LOD picker horizontal overflow at ${width}px`)
    await autonomyPaper.screenshot({ path: `${out}/p5a-npc-autonomy-${width}.png` })
  }

  for (const [lod, expectedReason, expectedPreviewReason] of [['L0', 'lod-not-enabled', '近场粒度'], ['L1', '雨信未至', '雨信未至']]) {
    const choicePage = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
    await choicePage.goto(`${base}?smoke=day10`, { waitUntil: 'domcontentloaded' })
    await choicePage.locator('.main-nav').waitFor({ state: 'visible' })
    const lodChoice = choicePage.locator(`.npc-autonomy-lod-picker button[data-lod="${lod}"]`)
    await lodChoice.click()
    assert(await lodChoice.getAttribute('aria-pressed') === 'true', `${lod} next-day simulation choice was not selected`)
    const nextPreview = choicePage.locator('.npc-autonomy-next-preview')
    await nextPreview.waitFor({ state: 'visible', timeout: 5000 })
    const nextPreviewText = await nextPreview.innerText()
    assert(await nextPreview.getAttribute('data-lod') === lod && await nextPreview.getAttribute('data-day') === '11'
      && ['林绍棠', '核对会勘签押', '动机', '风险', '事前条件', expectedPreviewReason].every(text => nextPreviewText.includes(text))
      && !nextPreviewText.includes('行动结果') && !nextPreviewText.includes('lod-not-enabled'), `${lod} next-day schedule preview did not share readable preconditions without revealing its outcome`)
    await choicePage.locator('.main-nav').getByRole('button', { name: '事务', exact: true }).click()
    await choicePage.locator('.epilogue-entry').first().click()
    for (const label of ['续读 行状', '续读 志向对账', '续读 留下的账']) {
      await choicePage.getByRole('button', { name: label, exact: true }).click()
    }
    await choicePage.getByRole('button', { name: '合上册子 · 进入第十一日', exact: true }).click()
    await choicePage.locator('.app-shell[data-day="11"]').waitFor({ state: 'visible' })
    await choicePage.locator('.nav-items button').first().click()
    const chosenTick = await choicePage.locator('.npc-autonomy-tick').innerText()
    assert(chosenTick.includes(`SIM-LOD-${lod === 'L0' ? '0' : '1'}`)
      && chosenTick.includes(lod === 'L0' ? '当前为近场粒度' : expectedReason)
      && !chosenTick.includes('lod-not-enabled'), `real chapter advance did not commit the selected ${lod} simulation plan with readable reason`)
    assert(await choicePage.locator('.npc-autonomy-lod-picker button[data-lod="L1"]').getAttribute('aria-pressed') === 'true', `${lod} one-shot simulation choice was not released after a successful day advance`)
    await choicePage.locator('.nav-brand').click()
    await choicePage.locator('.save-folio-head').click()
    await choicePage.getByRole('button', { name: '清空重立志', exact: true }).click()
    await choicePage.locator('.save-folio-act.is-danger.is-armed').click()
    await choicePage.locator('.goal-card').first().click()
    await choicePage.getByRole('button', { name: '以此立志，进入第一日', exact: true }).click()
    assert(await choicePage.locator('.npc-autonomy-lod-picker button[data-lod="L1"]').getAttribute('aria-pressed') === 'true', 'next-day simulation choice leaked into a new preview world')
    await choicePage.close()
  }

  console.log('P5a NPC autonomy contract PASS')
} finally {
  await browser.close()
}
