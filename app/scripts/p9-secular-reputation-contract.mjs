import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5199'
const out = process.env.P9_OUT ?? `${process.env.TEMP ?? '/tmp'}/guanyuan-p9-secular-reputation`
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
const shots = []
const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}

try {
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.locator('.main-nav').waitFor({ state: 'visible' })

  // 领域层定向：纯函数从稳定事实派生风评，零写入，旧卷兼容，幂等。
  const domain = await page.evaluate(async () => {
    const { deriveSecularReputation } = await import('/src/game/secular-reputation.ts')
    const baseState = {
      day: 10, periodIndex: 3, goalId: 'network', clues: [], comparisons: [], unlocked: [], asked: [],
      completedActions: [], plan: null, officialActions: [], officialRead: false,
      material: { arrived: 8, transit: 0, unsent: 0 }, outcome: null, ledgerReport: null,
      handledEvents: [], pendingEvent: null, probeKnown: false, privateFunds: 60,
      giftEntries: [], log: { done: '', stuck: '', rumor: '' },
    }
    const attend = deriveSecularReputation({ ...baseState, privateFunds: 40, giftEntries: ['桑宅接风宴 · 亲赴，花费二十两'] })
    const delegate = deriveSecularReputation({ ...baseState, privateFunds: 54, giftEntries: ['桑宅接风宴 · 县丞代往，备礼六两'] })
    const audit = deriveSecularReputation({ ...baseState, giftEntries: ['桑宅接风宴 · 未赴，闭门查旧册'] })
    const empty = deriveSecularReputation(baseState)
    const snap = JSON.stringify(baseState)
    const again = deriveSecularReputation(baseState)
    const frozen = JSON.stringify(baseState) === snap
    const impeach = deriveSecularReputation({ ...baseState, officialActions: ['impeach'] })
    return {
      attendTags: attend.tags, attendSummary: attend.summary, attendIntegrity: attend.integrity.text,
      delegateTags: delegate.tags, auditTags: audit.tags,
      emptyTags: empty.tags, emptySummary: empty.summary,
      frozen, idempotent: JSON.stringify(again) === JSON.stringify(empty),
      impeachIntegrity: impeach.integrity.text,
    }
  })
  assert(domain.attendTags.includes('通达人情') && domain.attendTags.includes('席面留痕'), 'attend reputation tags missing')
  assert(domain.attendIntegrity === '勤勉于公 酬酢未检', 'attend integrity not derived from banquet')
  assert(domain.delegateTags.includes('礼数未失') && !domain.delegateTags.includes('席面留痕'), 'delegate reputation tags mismatch')
  assert(domain.auditTags.includes('不事酬酢'), 'audit reputation tag missing')
  assert(domain.emptyTags.length === 1 && domain.emptyTags[0].includes('风评未立'), 'empty reputation not stable')
  assert(domain.frozen && domain.idempotent, 'deriveSecularReputation mutated state or is not idempotent')
  assert(domain.impeachIntegrity === '持守过峻 清刻并见', 'impeach integrity not derived')

  // 真实存档：赴宴 → 存档 → 恢复 → 生活页与章末同源投影。
  const seeded = await page.evaluate(async () => {
    const { createPreviewRuntimeSession, dispatchPreviewRuntimeIntent } = await import('/src/game/runtime-orchestrator.ts')
    const { createIndexedDbSaveRepository } = await import('/src/persistence/indexeddb-save-repository.ts')
    const { savePreviewRuntimeSession } = await import('/src/persistence/runtime-save-orchestrator.ts')
    let session = createPreviewRuntimeSession('world:p9-secular-reputation-contract')
    const send = intent => {
      const result = dispatchPreviewRuntimeIntent(session, intent, `p9-${session.requestSequence + 1}`)
      if (result.status === 'rejected') throw new Error(`p9-seed-rejected:${intent.kind}:${result.reason}`)
      session = result.session
    }
    send({ kind: 'goal.selected', payload: { goalId: 'network' } })
    send({ kind: 'river.probed', payload: {} })      // 晨 → 午
    send({ kind: 'records.audited', payload: {} })   // 午 → 暮
    send({ kind: 'person.asked', payload: { personId: 'liangshang' } }) // 暮 → 夜
    send({ kind: 'banquet.choice', payload: { choice: 'attend' } })
    const repository = createIndexedDbSaveRepository()
    const saved = await savePreviewRuntimeSession(session, repository)
    repository.close?.()
    if (saved.status !== 'saved') throw new Error(`p9-save-rejected:${saved.issue}`)
    return { day: session.state.day, funds: session.state.privateFunds, gifts: session.state.giftEntries.length }
  })
  assert(seeded.funds === 40 && seeded.gifts === 1, 'banquet seed did not persist privateFunds/giftEntries')

  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.locator('.main-nav').waitFor({ state: 'visible' })

  // 生活页五本账「风评」：随真实赴宴事实变化，不再是写死的「初见应酬」。
  await page.locator('.main-nav').getByRole('button', { name: '生活', exact: true }).click()
  await page.locator('.five-accounts').waitFor({ state: 'visible' })
  const accountList = await page.locator('.five-accounts .life-account-list').innerText()
  assert(accountList.includes('通达人情') && accountList.includes('席面留痕'), 'life reputation account value not derived from banquet fact')
  await page.locator('.five-accounts .life-account-button', { hasText: '风评' }).click()
  await page.locator('.five-accounts .life-account-inspector').filter({ hasText: '风评入册' }).waitFor({ state: 'visible' })
  const accountInspector = await page.locator('.five-accounts .life-account-inspector').innerText()
  assert(accountInspector.includes('风评入册') && accountInspector.includes('通达人情'), 'life reputation inspector not same-source')

  // 章末考语「守」与「风评入册」同源：day10 fixture 走「闭门查旧册」+揭参，
  // 领域层对同一事实派生的守项与标签须逐字出现在章末 UI（证明内联分叉已收敛到纯函数）。
  await page.goto(`${base}?smoke=day10`, { waitUntil: 'domcontentloaded' })
  await page.locator('.scene-panel').waitFor({ state: 'visible' })
  await page.locator('.main-nav button:has-text("事务")').click()
  await page.locator('.epilogue-entry').click()
  await page.locator('.career-record').waitFor({ state: 'visible' })
  const citationText = await page.locator('.citation-sheet').innerText()
  assert(citationText.includes('持守过峻 清刻并见'), 'chapter integrity not derived from impeach')
  assert(citationText.includes('不事酬酢') && citationText.includes('清刻并议'), 'chapter reputation tags not same-source')

  // 眼审三档：生活页风评账可读、无横向溢出。
  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: 1000 })
    await page.locator('.career-record').waitFor({ state: 'visible' })
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)
    assert(!overflow, `horizontal overflow at ${width}px`)
    const shot = `${out}/p9-reputation-${width}.png`
    await page.screenshot({ path: shot })
    shots.push(shot)
  }

  console.log(JSON.stringify({ ok: true, domain, seeded, shots }, null, 2))
} finally {
  await browser.close()
}
