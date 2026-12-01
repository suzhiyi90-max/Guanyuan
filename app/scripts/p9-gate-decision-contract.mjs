import { chromium } from 'playwright'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5199'
const browser = await chromium.launch({ headless: true })
const assert = (condition, message) => { if (!condition) throw new Error(message) }

async function runChoice(choice) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  const page = await context.newPage()
  const expected = choice === 'allow' ? '门第难进' : '门第清静'
  try {
    await page.goto(base, { waitUntil: 'domcontentloaded' })
    await page.locator('.main-nav').waitFor({ state: 'visible' })
    const domain = await page.evaluate(async ({ choice, expected }) => {
      const { createPreviewRuntimeSession, dispatchPreviewRuntimeIntent } = await import('/src/game/runtime-orchestrator.ts')
      const { deriveGateGiftDecisions } = await import('/src/game/gate-gift-decision.ts')
      const { deriveSecularReputation } = await import('/src/game/secular-reputation.ts')
      const { createIndexedDbSaveRepository } = await import('/src/persistence/indexeddb-save-repository.ts')
      const { savePreviewRuntimeSession } = await import('/src/persistence/runtime-save-orchestrator.ts')
      let session = createPreviewRuntimeSession(`p9-gate-${choice}`)
      let sequence = 0
      const send = intent => {
        sequence += 1
        const result = dispatchPreviewRuntimeIntent(session, intent, `gate-${choice}-${sequence}`)
        if (result.status === 'rejected') throw new Error(`gate-seed-rejected:${intent.kind}:${result.reason}`)
        session = result.session
      }
      send({ kind: 'goal.selected', payload: { goalId: 'network' } })
      for (let day = 1; day < 6; day += 1) {
        if (day === 2) send({ kind: 'world.event.resolved', payload: { eventId: 'material-arrival', optionId: 'weigh' } })
        if (day === 3) send({ kind: 'world.event.resolved', payload: { eventId: 'zhubu-visit', optionId: 'confront' } })
        if (day === 5) send({ kind: 'world.event.resolved', payload: { eventId: 'commissioner-arrival', optionId: 'inspect' } })
        send({ kind: 'day.advanced', payload: {} })
      }
      send({ kind: 'world.event.resolved', payload: { eventId: 'gate-gift', optionId: choice } })
      const ledgerBefore = JSON.stringify(session.ledger)
      const stateBefore = JSON.stringify(session.state)
      const decisions = deriveGateGiftDecisions(session.ledger)
      const reputation = deriveSecularReputation(session.state, decisions)
      const frozen = JSON.stringify(session.ledger) === ledgerBefore && JSON.stringify(session.state) === stateBefore
      const idempotent = JSON.stringify(deriveGateGiftDecisions(session.ledger)) === JSON.stringify(decisions)
      const retry = dispatchPreviewRuntimeIntent(session,
        { kind: 'world.event.resolved', payload: { eventId: 'gate-gift', optionId: choice } },
        `gate-${choice}-${sequence}`)
      const duplicate = retry.status === 'duplicate' && retry.event.id === decisions.at(-1).decisionEventId
      const invalid = dispatchPreviewRuntimeIntent(session,
        { kind: 'world.event.resolved', payload: { eventId: 'gate-gift', optionId: 'invalid' } },
        `gate-${choice}-invalid`)
      const rejected = invalid.status === 'rejected' && invalid.session.ledger.head === session.ledger.head
      const rumorOnly = deriveSecularReputation({ ...session.state, log: { done: '', stuck: '', rumor: expected } })
      const noRumorInference = !rumorOnly.tags.includes(expected)
      while (session.state.day < 10) {
        if (session.state.pendingEvent === 'storm') send({ kind: 'world.event.resolved', payload: { eventId: 'storm', optionId: 'inspect' } })
        send({ kind: 'day.advanced', payload: {} })
      }
      const repository = createIndexedDbSaveRepository()
      const saved = await savePreviewRuntimeSession(session, repository)
      repository.close?.()
      if (saved.status !== 'saved') throw new Error(`gate-save-rejected:${saved.issue}`)
      localStorage.setItem('guanyuan.save.v1', 'p9-gate-legacy-sentinel')
      return {
        count: decisions.length, choice: decisions[0]?.choice, seq: decisions[0]?.seq,
        actor: decisions[0]?.actor, occurredAt: decisions[0]?.occurredAt,
        clientRequestId: decisions[0]?.clientRequestId, tags: reputation.tags,
        frozen, idempotent, duplicate, rejected, noRumorInference,
      }
    }, { choice, expected })
    assert(domain.count === 1 && domain.choice === choice && domain.actor === 'player', `${choice}: decision not sourced from ledger`)
    assert(domain.seq > 0 && domain.occurredAt?.day === 6 && domain.clientRequestId, `${choice}: decision metadata missing`)
    assert(domain.tags.includes(expected), `${choice}: reputation tag missing`)
    assert(domain.frozen && domain.idempotent && domain.duplicate && domain.rejected && domain.noRumorInference,
      `${choice}: zero-write/idempotency/invalid/rumor boundary failed`)

    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.locator('.main-nav').waitFor({ state: 'visible' })
    if (await page.locator('.start-button').count()) await page.locator('.start-button').click()
    await page.locator('.main-nav').getByRole('button', { name: '生活', exact: true }).click()
    await page.locator('.five-accounts').waitFor({ state: 'visible' })
    const accounts = await page.locator('.five-accounts').innerText()
    assert(accounts.includes(expected), `${choice}: restored life account missing decision tag`)
    await page.locator('.five-accounts .life-account-button', { hasText: '风评' }).click()
    const reputationInspector = page.locator('.five-accounts .life-account-inspector').filter({ hasText: expected })
    await reputationInspector.waitFor({ state: 'visible' })
    const inspector = await reputationInspector.innerText()
    assert(inspector.includes(expected), `${choice}: restored reputation inspector missing tag`)
    await page.locator('.main-nav button:has-text("事务")').click()
    await page.locator('.epilogue-entry').click()
    await page.locator('.career-record').waitFor({ state: 'visible' })
    const citation = await page.locator('.citation-sheet').innerText()
    assert(citation.includes(expected), `${choice}: chapter reputation not same-source`)
    const sentinel = await page.evaluate(() => localStorage.getItem('guanyuan.save.v1'))
    assert(sentinel === 'p9-gate-legacy-sentinel', `${choice}: legacy save sentinel changed`)
    return { choice, expected, domain, restoredLife: true, restoredChapter: true }
  } finally {
    await context.close()
  }
}

try {
  const allow = await runChoice('allow')
  const forbid = await runChoice('forbid')
  console.log(JSON.stringify({ ok: true, allow, forbid }, null, 2))
} finally {
  await browser.close()
}
