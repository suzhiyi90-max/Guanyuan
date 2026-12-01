/**
 * R5 / C-R5 受理前失败归因定向契约（命令受理与失败成本，本轮只覆盖 pre-commit 一段）。
 *
 * 两条真实用户路径：
 *  ① 重复批答：同一批语动作再点一次 → 命令层拒绝，提示为中文归因「此动作已行」，时段/世界日/账本零变化。
 *  ② 世界事件非法方案：所选方案不在事件可选项内 → 拒绝，提示为中文归因「事件未结算」，会话与账本引用不变。
 * 边界：真实路径收集到的拒绝码必须全部在册；未登记码走中性归因；UI 源码不再拼原始英文码、不再保留第二份归因表。
 */
import { chromium } from 'playwright'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5499'
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })

const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}

const ZERO_COST = '未扣时段 · 时间未走 · 账本未增。'

try {
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.locator('.main-nav').waitFor({ state: 'visible' })

  const paths = await page.evaluate(async () => {
    const { createInitialGameState } = await import('/src/game/initial-state.ts')
    const { executeCommand } = await import('/src/game/commands.ts')
    const { createPreviewRuntimeSession, dispatchPreviewRuntimeIntent } = await import('/src/game/runtime-orchestrator.ts')
    const { readCommandRefusal, refusalFeedback, registeredCommandRefusals, REFUSAL_ZERO_COST_NOTE } = await import('/src/game/command-refusal.ts')

    const base = createInitialGameState()
    const first = executeCommand(base, { kind: 'official', key: 'commissioner' })
    const second = executeCommand(first.state, { kind: 'official', key: 'commissioner' })
    const duplicated = refusalFeedback(second.rejected ?? '')

    // 会话路径：非法 option。
    let session = createPreviewRuntimeSession('world:r5-refusal-contract')
    session = (() => {
      const advanced = dispatchPreviewRuntimeIntent(session, { kind: 'day.advanced', payload: {} }, 'r5-day-2')
      if (advanced.status === 'rejected') throw new Error(`r5-seed-rejected:${advanced.reason}`)
      return advanced.session
    })()
    const before = session
    const badOption = dispatchPreviewRuntimeIntent(session, { kind: 'world.event.resolved', payload: { eventId: 'material-arrival', optionId: 'not-an-option' } }, 'r5-bad-option')
    const badOptionFeedback = refusalFeedback(badOption.status === 'rejected' ? badOption.reason : '')

    // 未执行动作、未推进日：再用同一 requestId 重试同一非法命令，仍是同一条拒绝。
    const retry = dispatchPreviewRuntimeIntent(session, { kind: 'world.event.resolved', payload: { eventId: 'material-arrival', optionId: 'not-an-option' } }, 'r5-bad-option')

    return {
      firstRejected: first.rejected ?? null,
      secondRejected: second.rejected ?? null,
      stateIdentity: second.state === first.state,
      sessionsIdentity: badOption.session.state === before.state && badOption.session.ledger === before.ledger && retry.session.state === before.state && retry.session.ledger === before.ledger,
      ledgerLength: [before.ledger.events.length, badOption.session.ledger.events.length],
      day: base.day,
      periodsLeft: [base.periodIndex, first.state.periodIndex, second.state.periodIndex],
      completed: [base.completedActions.length, first.state.completedActions.length, second.state.completedActions.length],
      duplicates: duplicated,
      badOption: badOption.status === 'rejected' ? badOption.reason : badOption.status,
      badOptionFeedback,
      zeroCost: REFUSAL_ZERO_COST_NOTE,
      registered: registeredCommandRefusals(),
      unknown: readCommandRefusal('weird-unregistered-code'),
      schema: readCommandRefusal('schema-invalid'),
      empty: readCommandRefusal(''),
      feedbackHasCode: [duplicated.body, badOptionFeedback.body].some(body => /repeated|unknown-option/.test(body)),
    }
  })

  // 路径①：重复批答拒绝，零成本。
  assert(paths.firstRejected === null && paths.secondRejected === 'repeated', `repeat official action was not refused: ${JSON.stringify([paths.firstRejected, paths.secondRejected])}`)
  assert(paths.stateIdentity, 'refused command did not return the same state reference')
  assert(paths.periodsLeft[1] === paths.periodsLeft[2] && paths.completed[1] === paths.completed[2], `refused command spent periods: ${JSON.stringify([paths.periodsLeft, paths.completed])}`)
  assert(paths.duplicates.title === '此动作已行' && paths.duplicates.body.includes(paths.zeroCost) && !paths.feedbackHasCode, `repeat refusal feedback not attributed in Chinese: ${JSON.stringify(paths.duplicates)}`)

  // 路径②：非法方案拒绝，会话与账本不变。
  assert(paths.badOption === 'replay-rejected', `invalid option was not refused at the session boundary: ${paths.badOption}`)
  assert(paths.sessionsIdentity && paths.ledgerLength[0] === paths.ledgerLength[1], 'refused event resolution changed world state or ledger')
  const commandLevel = await page.evaluate(async () => {
    const { createInitialGameState } = await import('/src/game/initial-state.ts')
    const { executeCommand } = await import('/src/game/commands.ts')
    const { refusalFeedback } = await import('/src/game/command-refusal.ts')
    const state = createInitialGameState()
    const result = executeCommand({ ...state, pendingEvent: 'material-arrival' }, { kind: 'event', eventId: 'material-arrival', optionId: 'not-an-option' })
    return { rejected: result.rejected ?? null, feedback: refusalFeedback(result.rejected ?? '') }
  })
  assert(commandLevel.rejected === 'unknown-option' && commandLevel.feedback.title === '事件未结算' && commandLevel.feedback.body.includes(paths.zeroCost), `command-layer unknown option attribution mismatch: ${JSON.stringify(commandLevel)}`)

  // 边界：在册覆盖、未登记走中性归因、schema 前缀、空码。
  for (const code of ['repeated', 'unknown-command', 'unknown-official', 'unknown-event', 'unknown-option', 'not-pending', 'already-handled', 'world-event-pending', 'effect-unavailable', 'unknown-effect', 'not-generated', 'not-generated-or-stale', 'candidate-payload-invalid', 'candidate-payload-conflict', 'candidate-submit-rejected', 'candidate-terminal-rejected', 'validation-receipt-missing', 'replay-rejected', 'world-time-invalid', 'client-request-id-empty', 'idempotency-conflict', 'session-changed']) {
    assert(paths.registered.includes(code), `refusal code missing from registry: ${code}`)
  }
  assert(paths.unknown.registered === false && paths.unknown.title === '状态未改变' && paths.unknown.code === 'weird-unregistered-code', 'unregistered code did not fall back to neutral attribution')
  assert(paths.schema.registered === true && paths.schema.code === 'schema-invalid' && paths.schema.title === '状态未改变', 'schema-prefixed refusal not attributed')
  assert(paths.empty.code === 'unknown' && paths.empty.registered === false, 'empty refusal code not normalized')

  // UI 单源：源码不再拼原始码，也不再保留第二份归因表。
  const appSource = await page.evaluate(async () => (await fetch('/src/App.tsx')).text())
  assert(!appSource.includes('命令层拒绝') && !appSource.includes('结算被拒绝'), 'App still interpolates raw refusal codes into user copy')
  assert(!appSource.includes('const reasons: Record<string, string>'), 'App still keeps a second refusal attribution table')

  console.log('R5 pre-commit refusal contract PASS — paths:', paths.firstRejected === null ? 'repeat-refused' : '', paths.badOption)
} finally {
  await browser.close()
}
