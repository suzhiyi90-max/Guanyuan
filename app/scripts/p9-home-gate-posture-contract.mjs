import { chromium } from 'playwright'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5512'
const browser = await chromium.launch({ headless: true })
const assert = (condition, message) => { if (!condition) throw new Error(message) }

const expected = {
  allow: { kind: 'gift-accepted', status: '门包已收', title: '收了门包，门就难守' },
  forbid: { kind: 'gift-refused', status: '已却门', title: '门禁住了，耳目也少了' },
}

async function enterLifeHome(page) {
  await page.locator('.main-nav').waitFor({ state: 'visible' })
  const start = page.locator('.start-button')
  if (await start.count()) {
    // 新局：志向未选时开局键是禁用的，先照真实路径选一个志向。
    if (await start.isDisabled()) await page.locator('.goal-card').first().click()
    await start.click()
  }
  await page.locator('.main-nav').getByRole('button', { name: '生活', exact: true }).click()
  await page.locator('#life-tab-home').click()
  await page.locator('.home-spread').waitFor({ state: 'visible' })
}

async function readGateRow(page) {
  const row = page.locator('[data-station="门房"]')
  await row.waitFor({ state: 'visible' })
  const status = (await row.locator('b').innerText()).trim()
  const posture = await row.getAttribute('data-gate-posture')
  await row.click()
  const record = page.locator('.space-inspector [data-gate-record]')
  await record.waitFor({ state: 'visible' })
  const recordKind = await record.getAttribute('data-gate-record')
  const recordText = (await record.innerText()).replace(/\s+/g, ' ')
  const inspector = (await page.locator('.space-inspector').innerText()).replace(/\s+/g, ' ')
  return { status, posture, recordKind, recordText, inspector }
}

async function seedDecision(page, choice) {
  const domain = await page.evaluate(async (choice) => {
    const { createPreviewRuntimeSession, dispatchPreviewRuntimeIntent } = await import('/src/game/runtime-orchestrator.ts')
    const { deriveGateGiftDecisions } = await import('/src/game/gate-gift-decision.ts')
    const { deriveHomeGatePosture } = await import('/src/game/home-gate-posture.ts')
    const { createIndexedDbSaveRepository } = await import('/src/persistence/indexeddb-save-repository.ts')
    const { savePreviewRuntimeSession } = await import('/src/persistence/runtime-save-orchestrator.ts')
    let session = createPreviewRuntimeSession(`p9-gate-posture-${choice}`)
    let sequence = 0
    const send = intent => {
      sequence += 1
      const result = dispatchPreviewRuntimeIntent(session, intent, `gate-posture-${choice}-${sequence}`)
      if (result.status === 'rejected') throw new Error(`seed-rejected:${intent.kind}:${result.reason}`)
      session = result.session
    }
    send({ kind: 'goal.selected', payload: { goalId: 'network' } })
    for (let day = 1; day < 6; day += 1) {
      if (day === 2) send({ kind: 'world.event.resolved', payload: { eventId: 'material-arrival', optionId: 'weigh' } })
      if (day === 3) send({ kind: 'world.event.resolved', payload: { eventId: 'zhubu-visit', optionId: 'confront' } })
      if (day === 5) send({ kind: 'world.event.resolved', payload: { eventId: 'commissioner-arrival', optionId: 'inspect' } })
      send({ kind: 'day.advanced', payload: {} })
    }

    const empty = deriveHomeGatePosture([])
    const beforeDecision = deriveHomeGatePosture(deriveGateGiftDecisions(session.ledger))
    send({ kind: 'world.event.resolved', payload: { eventId: 'gate-gift', optionId: choice } })
    const decisions = deriveGateGiftDecisions(session.ledger)
    const ledgerBefore = JSON.stringify(session.ledger)
    const stateBefore = JSON.stringify(session.state)
    const posture = deriveHomeGatePosture(decisions)
    const frozen = JSON.stringify(session.ledger) === ledgerBefore && JSON.stringify(session.state) === stateBefore
    const idempotent = JSON.stringify(deriveHomeGatePosture(decisions)) === JSON.stringify(posture)
    const bogus = deriveHomeGatePosture([{ ...decisions[0], choice: 'sideways' }])

    while (session.state.day < 10) {
      if (session.state.pendingEvent === 'storm') send({ kind: 'world.event.resolved', payload: { eventId: 'storm', optionId: 'inspect' } })
      send({ kind: 'day.advanced', payload: {} })
    }
    const repository = createIndexedDbSaveRepository()
    const saved = await savePreviewRuntimeSession(session, repository)
    repository.close?.()
    if (saved.status !== 'saved') throw new Error(`save-rejected:${saved.issue}`)
    localStorage.setItem('guanyuan.save.v1', 'p9-gate-posture-sentinel')
    return {
      empty, beforeDecision: { kind: beforeDecision.kind, status: beforeDecision.status, record: beforeDecision.record },
      posture, frozen, idempotent, bogusKind: bogus.kind,
      decision: { choice: decisions[0].choice, seq: decisions[0].seq, day: decisions[0].occurredAt?.day, period: decisions[0].occurredAt?.period },
    }
  }, choice)
  return domain
}

async function geometry(page) {
  const out = {}
  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: 1000 })
    await page.waitForTimeout(220)
    out[width] = await page.evaluate(() => {
      const spread = document.querySelector('.home-spread')
      const row = document.querySelector('[data-station="门房"]')
      const record = document.querySelector('.space-inspector [data-gate-record]')
      const box = element => element ? { scroll: element.scrollWidth, client: element.clientWidth } : null
      return {
        doc: { scroll: document.documentElement.scrollWidth, inner: window.innerWidth },
        spread: box(spread), row: box(row), record: box(record),
      }
    })
  }
  return out
}

async function runWithoutDecision() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  const page = await context.newPage()
  try {
    await page.goto(base, { waitUntil: 'domcontentloaded' })
    await enterLifeHome(page)
    const view = await readGateRow(page)
    assert(view.posture === 'unrecorded', `no-decision: row posture should be unrecorded, got ${view.posture}`)
    assert(view.status === '未接触', `no-decision: row status should be 未接触, got ${view.status}`)
    assert(view.recordText.includes('尚无入卷记录'), `no-decision: record line should say 尚无入卷记录, got ${view.recordText}`)
    assert(view.inspector.includes('不显示仆役秘密'), 'no-decision: inspector must keep the secrecy boundary wording')
    return view
  } finally {
    await context.close()
  }
}

async function runChoice(choice) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  const page = await context.newPage()
  const want = expected[choice]
  try {
    await page.goto(base, { waitUntil: 'domcontentloaded' })
    await page.locator('.main-nav').waitFor({ state: 'visible' })
    const domain = await seedDecision(page, choice)
    assert(domain.empty.kind === 'unrecorded' && domain.empty.status === '未接触', `${choice}: empty decisions must stay unrecorded`)
    assert(domain.beforeDecision.kind === 'unrecorded', `${choice}: day-6 decision must not exist before resolving the event`)
    assert(domain.posture.kind === want.kind, `${choice}: posture kind ${domain.posture.kind} != ${want.kind}`)
    assert(domain.posture.status === want.status, `${choice}: posture status ${domain.posture.status} != ${want.status}`)
    assert(domain.posture.title === want.title, `${choice}: posture title drifted`)
    assert(domain.decision.day === 6 && domain.decision.choice === choice, `${choice}: decision metadata not from ledger`)
    assert(domain.posture.record.includes(`第 6 日`) && domain.posture.record.includes(`seq ${domain.decision.seq}`),
      `${choice}: record line must cite day and ledger seq, got ${domain.posture.record}`)
    assert(domain.posture.decidedAt?.day === 6 && domain.posture.decisionSeq === domain.decision.seq,
      `${choice}: posture provenance mismatch`)
    assert(!domain.posture.text.includes('两'), `${choice}: posture text must not invent a gate-gift amount`)
    assert(domain.frozen && domain.idempotent, `${choice}: derivation wrote state or is not idempotent`)
    assert(domain.bogusKind === 'unrecorded', `${choice}: unknown choice must fall back to unrecorded`)

    await page.reload({ waitUntil: 'domcontentloaded' })
    await enterLifeHome(page)
    const view = await readGateRow(page)
    assert(view.posture === want.kind, `${choice}: restored row posture ${view.posture} != ${want.kind}`)
    assert(view.status === want.status, `${choice}: restored row status ${view.status} != ${want.status}`)
    assert(view.recordKind === want.kind, `${choice}: record block kind drifted`)
    assert(view.recordText.includes('第 6 日') && view.recordText.includes(`seq ${domain.decision.seq}`),
      `${choice}: restored record line lost day/seq, got ${view.recordText}`)
    assert(view.inspector.includes(want.title), `${choice}: inspector title not same-source`)
    assert(view.inspector.includes('门包记录'), `${choice}: inspector missing record block label`)

    const sentinel = await page.evaluate(() => localStorage.getItem('guanyuan.save.v1'))
    assert(sentinel === 'p9-gate-posture-sentinel', `${choice}: legacy save sentinel changed`)

    const sizes = await geometry(page)
    for (const [width, measure] of Object.entries(sizes)) {
      assert(measure.doc.scroll <= measure.doc.inner + 1, `${choice}@${width}: page overflows horizontally (${measure.doc.scroll} > ${measure.doc.inner})`)
      for (const [name, box] of Object.entries({ spread: measure.spread, row: measure.row, record: measure.record })) {
        assert(box && box.scroll <= box.client + 1, `${choice}@${width}: ${name} overflows (${box?.scroll} > ${box?.client})`)
      }
    }
    return { choice, domain, view, sizes }
  } finally {
    await context.close()
  }
}

async function runLegacySave() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  const page = await context.newPage()
  try {
    await page.goto(base, { waitUntil: 'domcontentloaded' })
    await page.locator('.main-nav').waitFor({ state: 'visible' })
    const seeded = await page.evaluate(async () => {
      const { createPreviewRuntimeSession, dispatchPreviewRuntimeIntent } = await import('/src/game/runtime-orchestrator.ts')
      const { createIndexedDbSaveRepository } = await import('/src/persistence/indexeddb-save-repository.ts')
      const { savePreviewRuntimeSession } = await import('/src/persistence/runtime-save-orchestrator.ts')
      let session = createPreviewRuntimeSession('p9-gate-posture-legacy')
      let sequence = 0
      const send = intent => {
        sequence += 1
        const result = dispatchPreviewRuntimeIntent(session, intent, `legacy-${sequence}`)
        if (result.status === 'rejected') throw new Error(`legacy-seed-rejected:${intent.kind}:${result.reason}`)
        session = result.session
      }
      send({ kind: 'goal.selected', payload: { goalId: 'network' } })
      for (let day = 1; day < 4; day += 1) {
        if (day === 2) send({ kind: 'world.event.resolved', payload: { eventId: 'material-arrival', optionId: 'weigh' } })
        if (day === 3) send({ kind: 'world.event.resolved', payload: { eventId: 'zhubu-visit', optionId: 'confront' } })
        send({ kind: 'day.advanced', payload: {} })
      }
      const repository = createIndexedDbSaveRepository()
      const saved = await savePreviewRuntimeSession(session, repository)
      repository.close?.()
      if (saved.status !== 'saved') throw new Error(`legacy-save-rejected:${saved.issue}`)
      return { day: session.state.day, pending: session.state.pendingEvent }
    })
    assert(seeded.day === 4 && !seeded.pending, `legacy save should sit at day 4 without a pending event, got ${JSON.stringify(seeded)}`)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.locator('.main-nav').waitFor({ state: 'visible' })
    const start = page.locator('.start-button')
    if (await start.count()) {
      if (await start.isDisabled()) await page.locator('.goal-card').first().click()
      await start.click()
    }
    await page.locator('.main-nav').getByRole('button', { name: '生活', exact: true }).click()
    const accounts = await page.locator('.five-accounts').innerText()
    assert(!accounts.includes('门第难进') && !accounts.includes('门第清静'),
      'legacy save must not carry a gate tag before any decision is on the ledger')
    await page.locator('#life-tab-home').click()
    await page.locator('.home-spread').waitFor({ state: 'visible' })
    const view = await readGateRow(page)
    assert(view.posture === 'unrecorded' && view.status === '未接触', `legacy save drifted: ${view.posture}/${view.status}`)
    assert(view.recordText.includes('尚无入卷记录'), `legacy save record line drifted: ${view.recordText}`)
    return { day: seeded.day, status: view.status, record: view.recordText }
  } finally {
    await context.close()
  }
}

try {
  const none = await runWithoutDecision()
  const legacy = await runLegacySave()
  const allow = await runChoice('allow')
  const forbid = await runChoice('forbid')
  console.log(JSON.stringify({
    ok: true,
    none: { status: none.status, record: none.recordText },
    legacy: legacy,
    allow: { status: allow.view.status, record: allow.view.recordText, seq: allow.domain.decision.seq },
    forbid: { status: forbid.view.status, record: forbid.view.recordText, seq: forbid.domain.decision.seq },
  }, null, 2))
} finally {
  await browser.close()
}
