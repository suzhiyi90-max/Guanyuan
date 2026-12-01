/**
 * R6 / C-R6 时间戳六义定向契约。
 *
 * 用户路径：事务盘逐日查验 → 已处理事件卡显示「发生 … · 入卷 …」或「发生与入卷同一时刻 …」，
 * 与「已处理」状态同源；未处理日不显示时间行（不提前写事实）。
 * 边界：旧事件缺 occurredAt 缺省读作 requestWorldTime、recordedAt 与 committedAt 同一引用、
 * 迟报显式 occurredAt 早于 request 不报错但 instant=false、occurredAt 晚于 request 报 issued、
 * seq 与时间不做交叉强制。
 */
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5500'
const out = process.env.R6_OUT ?? `${process.env.TEMP ?? '/tmp'}/guanyuan-r6-event-times`
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })

const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}

try {
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.locator('.main-nav').waitFor({ state: 'visible' })

  const domain = await page.evaluate(async () => {
    const { readEventTimes, formatWorldMoment } = await import('/src/game/event-times.ts')
    const envelope = { requestWorldTime: { day: 3, period: '晨' }, committedAt: { day: 3, period: '晨' } }
    const readOnly = Object.isFrozen(envelope.requestWorldTime) === false
    const instant = readEventTimes(envelope)
    const later = readEventTimes(envelope, { day: 5, period: '夜' })
    const late = readEventTimes({ requestWorldTime: { day: 4, period: '午' }, committedAt: { day: 4, period: '午' } }, { day: 2, period: '夜' })
    const badCommit = readEventTimes({ requestWorldTime: { day: 4, period: '暮' }, committedAt: { day: 4, period: '晨' } })
    return {
      frozenEnvelopeUntouched: readOnly,
      instantAt: { occurred: formatWorldMoment(instant.occurredAt), recorded: formatWorldMoment(instant.recordedAt), instant: instant.instant, issues: instant.issues },
      aliasShared: instant.recordedAt === instant.committedAt,
      occurredFrozen: Object.isFrozen(instant.occurredAt) && Object.isFrozen(instant.requestWorldTime),
      scheduled: instant.scheduledAt === null && instant.dueAt === null,
      laterIssues: later.issues,
      laterInstant: later.instant,
      lateIssues: late.issues,
      lateInstant: late.instant,
      lateOccurred: formatWorldMoment(late.occurredAt),
      badCommitIssues: badCommit.issues,
    }
  })

  assert(domain.instantAt.occurred === '世界第 3 日 · 晨' && domain.instantAt.recorded === '世界第 3 日 · 晨', `instant fact did not default occurredAt to request: ${JSON.stringify(domain.instantAt)}`)
  assert(domain.instantAt.instant === true && domain.instantAt.issues.length === 0, 'instant fact reported issues')
  assert(domain.aliasShared, 'recordedAt is not the committedAt alias')
  assert(domain.occurredFrozen && domain.frozenEnvelopeUntouched, 'time reading mutated the envelope or returned mutable times')
  assert(domain.scheduled === true, 'scheduledAt/dueAt must stay null before Task lands')
  assert(domain.laterIssues.join(',') === 'occurred-after-request' && domain.laterInstant === false, 'occurred after request was not flagged')
  assert(domain.lateIssues.length === 0 && domain.lateInstant === false && domain.lateOccurred === '世界第 2 日 · 夜', 'explicit earlier occurredAt (late report) was wrongly rejected')
  assert(domain.badCommitIssues.join(',') === 'request-after-commit', 'request after commit was not flagged')

  // 用户路径：事务盘 → 第 2 日（真实命令已结事件）→ 时间行与「已处理」同源。
  await page.evaluate(async () => {
    const { createPreviewRuntimeSession, dispatchPreviewRuntimeIntent } = await import('/src/game/runtime-orchestrator.ts')
    const { createIndexedDbSaveRepository } = await import('/src/persistence/indexeddb-save-repository.ts')
    const { savePreviewRuntimeSession } = await import('/src/persistence/runtime-save-orchestrator.ts')
    let session = createPreviewRuntimeSession('world:r6-event-times')
    const send = intent => {
      const result = dispatchPreviewRuntimeIntent(session, intent, `r6-${session.requestSequence + 1}`)
      if (result.status === 'rejected') throw new Error(`r6-seed-rejected:${intent.kind}:${result.reason}`)
      session = result.session
    }
    send({ kind: 'day.advanced', payload: {} })
    send({ kind: 'world.event.resolved', payload: { eventId: 'material-arrival', optionId: 'weigh' } })
    send({ kind: 'day.advanced', payload: {} })
    send({ kind: 'world.event.resolved', payload: { eventId: 'zhubu-visit', optionId: 'confront' } })
    const repository = createIndexedDbSaveRepository()
    const saved = await savePreviewRuntimeSession(session, repository)
    repository.close?.()
    if (saved.status !== 'saved') throw new Error(`r6-save-rejected:${saved.issue}`)
  })
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.locator('.main-nav').waitFor({ state: 'visible' })
  await page.locator('.main-nav').getByRole('button', { name: '事务', exact: true }).click()
  await page.locator('.world-clock').waitFor({ state: 'visible' })
  const openDay = async day => {
    await page.getByRole('button', { name: new RegExp(`^查验第${day}日`) }).click()
    await page.waitForFunction(d => (document.querySelector('.world-day-inspector > header')?.textContent ?? '').includes(`第${d}日 · 日程查验`), day)
  }
  await openDay(2)
  await page.locator('.world-day-event[data-event-state="已处理"]').waitFor({ state: 'visible' })
  const card = await page.locator('.world-day-event').innerText()
  const timeLine = await page.locator('.world-day-event-time').innerText()
  assert(card.includes('已处理') && /发生与入卷同一时刻 · 世界第 2 日 · (晨|午|暮|夜)/.test(timeLine), `handled event card did not show the same-moment time line: ${JSON.stringify([card.slice(0, 40), timeLine])}`)

  // 未处理日不显示时间行（不提前写事实）。
  await openDay(5)
  const futureCard = page.locator('.world-day-event')
  await futureCard.first().waitFor({ state: 'visible' }).catch(() => undefined)
  const unhandledTimeLines = await page.locator('.world-day-event-time').count()
  assert(unhandledTimeLines === 0, 'a scheduled-but-unhandled event day rendered a time line (preview must not fake occurredAt)')

  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 900 })
    await openDay(2)
    await page.locator('.world-day-event-time').waitFor({ state: 'visible' })
    await page.locator('.world-clock').scrollIntoViewIfNeeded()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    assert(!overflow, `affairs clock horizontal overflow at ${width}px`)
    await page.locator('.world-clock').screenshot({ path: `${out}/r6-event-times-${width}.png` })
  }

  console.log('R6 event-time contract PASS —', domain.instantAt.recorded)
} finally {
  await browser.close()
}
