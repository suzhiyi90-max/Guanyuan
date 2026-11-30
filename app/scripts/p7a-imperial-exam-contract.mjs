import { chromium } from 'playwright'
import { mkdirSync, readFileSync } from 'node:fs'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5199'
const out = process.env.P7A_OUT ?? `${process.env.TEMP ?? '/tmp'}/guanyuan-p7a-imperial-exam`
const storageKey = 'guanyuan.exam-preview.v1'
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })

const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}

try {
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.evaluate(key => localStorage.removeItem(key), storageKey)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: 'P7a 科举空白开局 · provisional' }).click()
  await page.locator('.exam-preview-paper').waitFor({ state: 'visible' })
  assert((await page.locator('.exam-config-note').innerText()).includes('留白县名'), 'provisional config missing')
  assert((await page.locator('.exam-empty-relations').innerText()).includes('0 条预置关系'), 'new preview is not relation-free')

  await page.getByRole('button', { name: '开启空白预览档' }).click()
  await page.locator('.exam-stage').filter({ hasText: '先备笔墨与盘缠。' }).waitFor({ state: 'visible' })
  assert((await page.locator('.exam-world-state').filter({ hasText: 'NPC 自主' }).innerText()).includes('NPC 自主 1'), 'start did not append NPC autonomy')

  await page.getByRole('button', { name: '跳过准备，直接报名' }).click()
  await page.locator('.exam-feedback.is-rejected').waitFor({ state: 'visible' })
  assert((await page.locator('.exam-feedback').innerText()).includes('need-life-preparation'), 'registration rejection missing')
  assert((await page.locator('.exam-save-state').innerText()).includes('1 条'), 'rejection appended an event')

  await page.getByRole('button', { name: '备好笔墨与盘缠' }).click()
  await page.getByRole('button', { name: '留一日平静' }).click()
  await page.getByRole('button', { name: '提交报名资格' }).click()
  await page.getByRole('button', { name: '让 NPC 自主一步' }).click()
  await page.getByRole('button', { name: '参加考试' }).click()
  await page.locator('.exam-waiting-paper').waitFor({ state: 'visible' })
  assert((await page.locator('.exam-waiting-paper').innerText()).includes('世界第 2 日'), 'exam did not enter waiting on the current world day')
  assert((await page.locator('.exam-waiting-paper').innerText()).includes('放榜日 · 第 3 日'), 'provisional release day missing')
  assert(await page.locator('.exam-waiting-schedule-grid > button').count() === 3, 'waiting schedule did not offer three choices')
  assert(await page.locator('.exam-branch-grid button').first().isDisabled(), 'branches opened before the release day')
  assert((await page.locator('.exam-ai-toggle').getAttribute('aria-pressed')) === 'false', 'AI should be off by default')

  await page.getByRole('button', { name: '追问是否放榜' }).click()
  await page.locator('.exam-feedback.is-rejected').waitFor({ state: 'visible' })
  assert((await page.locator('.exam-feedback').innerText()).includes('results-not-released'), 'early results request was not rejected')
  assert((await page.locator('.exam-save-state').innerText()).includes('6 条'), 'rejected results request appended an event')

  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 900 })
    await page.locator('.exam-waiting-paper').scrollIntoViewIfNeeded()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    assert(!overflow, `waiting paper horizontal overflow at ${width}px`)
    await page.screenshot({ path: `${out}/p7a-waiting-${width}.png`, fullPage: true })
  }
  await page.setViewportSize({ width: 1440, height: 1000 })

  await page.locator('.exam-waiting-schedule').getByRole('button', { name: /与同路考生核对路程/ }).click()
  await page.locator('.exam-waiting-paper.is-released').waitFor({ state: 'visible' })
  assert((await page.locator('.exam-world-state').filter({ hasText: '世界第' }).innerText()).includes('世界第 3 日'), 'waiting schedule did not advance the world day')
  assert((await page.locator('.exam-world-state').filter({ hasText: 'NPC 自主' }).innerText()).includes('NPC 自主 3'), 'company schedule did not append NPC autonomy')
  assert((await page.locator('.exam-waiting-outcome').innerText()).includes('同路考生核对了返程与住处'), 'waiting schedule outcome missing')
  assert(!(await page.locator('.exam-branch-grid button').first().isDisabled()), 'branches stayed locked after the release day')
  await page.getByRole('button', { name: '查阅正式放榜' }).click()
  assert((await page.locator('.exam-save-state').innerText()).includes('7 条'), 'reading released results appended an event')

  await page.locator('.exam-branch-grid button').filter({ hasText: '落第再试' }).click()
  await page.locator('.exam-branch-confirm').waitFor({ state: 'visible' })
  await page.getByRole('button', { name: '确认入卷' }).click()
  await page.locator('.exam-settled').waitFor({ state: 'visible' })
  assert((await page.locator('.exam-result-card').innerText()).includes('落第再试'), 'selected branch did not settle')
  assert((await page.locator('.exam-result-card').innerText()).includes('候榜这一日 · 与同路考生核对路程'), 'waiting schedule did not carry into the result')
  assert((await page.locator('.exam-relation-card').innerText()).includes('同年'), 'branch relation event missing')
  assert((await page.locator('.exam-replay').innerText()).includes('确认分支 · 落第再试'), 'replay missing branch event')
  assert(await page.locator('.exam-step-list li.is-done').count() === 6 && (await page.locator('.exam-step-list li.is-current').innerText()).includes('人生分支'), 'settling a branch prematurely completed the whole ten-step chain')

  await page.getByRole('button', { name: '完成这一步' }).click()
  await page.locator('.exam-followup-card.is-complete').waitFor({ state: 'visible' })
  assert((await page.locator('.exam-followup-card').innerText()).includes('旧卷与评点已入册'), 'follow-up outcome missing')
  assert((await page.locator('.exam-replay').innerText()).includes('完成分支后续行动'), 'replay missing follow-up event')

  await page.locator('.exam-aftermath').waitFor({ state: 'visible' })
  assert((await page.locator('.exam-aftermath').innerText()).includes('0 / 2 已入卷'), 'aftermath did not open after follow-up')
  await page.locator('.exam-aftermath').getByRole('button', { name: '让同年回话' }).click()
  await page.locator('.exam-aftermath-actions article.is-complete').waitFor({ state: 'visible' })
  await page.locator('.exam-feedback').filter({ hasText: '同年循着旧卷来回话' }).waitFor({ state: 'visible' })
  assert((await page.locator('.exam-feedback').innerText()).includes('同年循着旧卷来回话'), 'relationship response outcome missing')
  assert((await page.locator('.exam-world-state').filter({ hasText: 'NPC 自主' }).innerText()).includes('NPC 自主 4'), 'relationship response did not append NPC autonomy after the company schedule')
  assert((await page.locator('.exam-aftermath').innerText()).includes('1 / 2 已入卷'), 'aftermath progress did not update')

  const domain = await page.evaluate(async () => {
    const {
      dispatchExamCommand,
      examEventDetail,
      parseExamEvents,
      projectExamPreview,
      serializeExamEvents,
    } = await import('/src/game/imperial-exam-preview.ts')
    const branches = ['passed', 'retry', 'other']
    const results = branches.map(branch => {
      const schedule = branch === 'passed' ? 'review' : branch === 'retry' ? 'company' : 'rest'
      const workMode = branch === 'passed' ? 'alone' : 'review'
      let events = dispatchExamCommand([], { kind: 'preview.started' }).events
      events = dispatchExamCommand(events, { kind: 'life.prepared' }).events
      events = dispatchExamCommand(events, { kind: 'registration.submitted' }).events
      const earlySchedule = dispatchExamCommand(events, { kind: 'waiting.day.spent', schedule })
      const examined = dispatchExamCommand(events, { kind: 'exam.sat' })
      const early = dispatchExamCommand(examined.events, { kind: 'results.checked' })
      const earlyBranch = dispatchExamCommand(examined.events, { kind: 'branch.confirmed', branch, confirmed: true })
      const waited = dispatchExamCommand(examined.events, { kind: 'waiting.day.spent', schedule })
      const repeatedWaiting = dispatchExamCommand(waited.events, { kind: 'waiting.day.spent', schedule })
      const checked = dispatchExamCommand(waited.events, { kind: 'results.checked' })
      const settled = dispatchExamCommand(checked.events, { kind: 'branch.confirmed', branch, confirmed: true })
      const beforeFollowUp = dispatchExamCommand(settled.events, { kind: 'npc.acted' })
      const followed = dispatchExamCommand(settled.events, { kind: 'followup.completed' })
      const repeated = dispatchExamCommand(followed.events, { kind: 'followup.completed' })
      const responded = dispatchExamCommand(followed.events, { kind: 'npc.acted' })
      const rested = dispatchExamCommand(responded.events, { kind: 'quiet.period' })
      const repeatedResponse = dispatchExamCommand(responded.events, { kind: 'npc.acted' })
      const repeatedRest = dispatchExamCommand(rested.events, { kind: 'quiet.period' })
      const letterSent = dispatchExamCommand(rested.events, { kind: 'letter.sent', topic: 'plans' })
      const earlyRead = dispatchExamCommand(letterSent.events, { kind: 'letter.read' })
      const earlyLetterReply = dispatchExamCommand(letterSent.events, { kind: 'letter.replied', choice: 'continue' })
      const letterReceived = dispatchExamCommand(letterSent.events, { kind: 'letter.waited' })
      const unreadDetail = examEventDetail(letterReceived.events.at(-1), letterReceived.state)
      const repeatedWait = dispatchExamCommand(letterReceived.events, { kind: 'letter.waited' })
      const letterRead = dispatchExamCommand(letterReceived.events, { kind: 'letter.read' })
      const repeatedRead = dispatchExamCommand(letterRead.events, { kind: 'letter.read' })
      const letterReplied = dispatchExamCommand(letterRead.events, { kind: 'letter.replied', choice: 'continue' })
      const prematureSeal = dispatchExamCommand(letterReplied.events, { kind: 'chapter.sealed' })
      const prematureNextDay = dispatchExamCommand(letterReplied.events, { kind: 'chapter.next-day' })
      const planned = branch === 'other'
        ? dispatchExamCommand(letterReplied.events, { kind: 'livelihood.planned', plan: 'accounts' })
        : dispatchExamCommand(letterReplied.events, { kind: 'branchplan.planned', branch, plan: branch === 'passed' ? 'materials' : 'review' })
      const prepared = branch === 'other'
        ? dispatchExamCommand(planned.events, { kind: 'livelihood.prepared' })
        : dispatchExamCommand(planned.events, { kind: 'branchplan.prepared' })
      const sealed = dispatchExamCommand(prepared.events, { kind: 'chapter.sealed' })
      const repeatedSeal = dispatchExamCommand(sealed.events, { kind: 'chapter.sealed' })
      const nextDay = dispatchExamCommand(sealed.events, { kind: 'chapter.next-day' })
      const repeatedNextDay = dispatchExamCommand(nextDay.events, { kind: 'chapter.next-day' })
      const prematureWork = dispatchExamCommand(sealed.events, { kind: 'chapter.worked', mode: workMode })
      const worked = dispatchExamCommand(nextDay.events, { kind: 'chapter.worked', mode: workMode })
      const repeatedWork = dispatchExamCommand(worked.events, { kind: 'chapter.worked', mode: workMode })
      const prematureResponse = dispatchExamCommand(nextDay.events, { kind: 'chapter.response-awaited' })
      const stageResponded = dispatchExamCommand(worked.events, { kind: 'chapter.response-awaited' })
      const repeatedStageResponse = dispatchExamCommand(stageResponded.events, { kind: 'chapter.response-awaited' })
      return { branch, schedule, stage: followed.state.stage, worldDay: letterReplied.state.worldDay, waitingSchedule: waited.state.waitingSchedule, npcDelta: waited.state.npcActions - examined.state.npcActions, quietDelta: waited.state.quietPeriods - examined.state.quietPeriods, relation: followed.state.relations[0]?.label, followUp: followed.state.followUpCompleted, outcome: letterReplied.state.log.at(-1), rejected: followed.rejected, repeatRejected: repeated.rejected, beforeFollowUp: beforeFollowUp.rejected, aftermathNpc: responded.state.aftermathNpcActed, aftermathQuiet: rested.state.aftermathQuietPeriod, repeatedResponse: repeatedResponse.rejected, repeatedRest: repeatedRest.rejected, responseEvents: responded.events.length, restEvents: rested.events.length, early: early.rejected, earlyBranch: earlyBranch.rejected, earlySchedule: earlySchedule.rejected, repeatedWaiting: repeatedWaiting.rejected, checked: checked.rejected, readChangedEvents: checked.events !== waited.events, letterStatus: letterReplied.state.letter.status, letterWorldDay: letterReplied.state.worldDay, letterReceivedDay: letterReceived.state.letter.receivedDay, letterReadDay: letterRead.state.letter.readDay, letterReplyDay: letterReplied.state.letter.replyDay, letterReply: letterReplied.state.letter.reply, unreadDetail, earlyRead: earlyRead.rejected, earlyLetterReply: earlyLetterReply.rejected, repeatedWait: repeatedWait.rejected, repeatedRead: repeatedRead.rejected, chapterStatus: nextDay.state.chapter.status, chapterSealedDay: sealed.state.chapter.sealedDay, chapterNextDay: nextDay.state.chapter.nextDay, chapterWorldDay: nextDay.state.worldDay, chapterEvents: nextDay.events.length, prematureSeal: prematureSeal.rejected, prematureNextDay: prematureNextDay.rejected, repeatedSeal: repeatedSeal.rejected, repeatedNextDay: repeatedNextDay.rejected, workMode: worked.state.chapter.workMode, workDay: worked.state.chapter.workDay, workWorldDay: worked.state.worldDay, workOutcome: worked.state.chapter.workOutcome, workNpcDelta: worked.state.npcActions - nextDay.state.npcActions, workEvents: worked.events.length, prematureWork: prematureWork.rejected, repeatedWork: repeatedWork.rejected, stageResponseDay: stageResponded.state.chapter.responseDay, stageResponseWorldDay: stageResponded.state.worldDay, stageResponse: stageResponded.state.chapter.response, stageResponseNpcDelta: stageResponded.state.npcActions - worked.state.npcActions, stageResponseEvents: stageResponded.events.length, prematureResponse: prematureResponse.rejected, repeatedStageResponse: repeatedStageResponse.rejected }
    })
    const rejected = dispatchExamCommand(dispatchExamCommand([], { kind: 'preview.started' }).events, { kind: 'registration.submitted' })
    const roundtrip = parseExamEvents(serializeExamEvents(dispatchExamCommand([], { kind: 'preview.started' }).events))
    let legacy = dispatchExamCommand([], { kind: 'preview.started' }).events
    legacy = dispatchExamCommand(legacy, { kind: 'life.prepared' }).events
    legacy = dispatchExamCommand(legacy, { kind: 'registration.submitted' }).events
    legacy = dispatchExamCommand(legacy, { kind: 'exam.sat' }).events
    const legacyParsed = parseExamEvents(JSON.stringify(legacy.map(event => event.kind === 'exam.sat' ? { ...event, payload: {} } : event)))
    const legacySettled = legacyParsed ? dispatchExamCommand(legacyParsed, { kind: 'branch.confirmed', branch: 'retry', confirmed: true }) : null
    const legacyFollowed = legacySettled ? dispatchExamCommand(legacySettled.events, { kind: 'followup.completed' }) : null
    const legacyAftermath = legacyFollowed ? dispatchExamCommand(legacyFollowed.events, { kind: 'npc.acted' }) : null
    const legacyChapter = legacyAftermath ? dispatchExamCommand(legacyAftermath.events, { kind: 'chapter.next-day' }) : null
    let other = dispatchExamCommand([], { kind: 'preview.started' }).events
    other = dispatchExamCommand(other, { kind: 'life.prepared' }).events
    other = dispatchExamCommand(other, { kind: 'registration.submitted' }).events
    other = dispatchExamCommand(other, { kind: 'exam.sat' }).events
    other = dispatchExamCommand(other, { kind: 'waiting.day.spent', schedule: 'rest' }).events
    other = dispatchExamCommand(other, { kind: 'branch.confirmed', branch: 'other', confirmed: true }).events
    other = dispatchExamCommand(other, { kind: 'followup.completed' }).events
    const earlyLivelihoodPrepare = dispatchExamCommand(other, { kind: 'livelihood.prepared' })
    const livelihoodPlanned = dispatchExamCommand(other, { kind: 'livelihood.planned', plan: 'accounts' })
    const repeatedLivelihoodPlan = dispatchExamCommand(livelihoodPlanned.events, { kind: 'livelihood.planned', plan: 'accounts' })
    const livelihoodPrepared = dispatchExamCommand(livelihoodPlanned.events, { kind: 'livelihood.prepared' })
    const repeatedLivelihoodPrepare = dispatchExamCommand(livelihoodPrepared.events, { kind: 'livelihood.prepared' })
    const wrongLivelihoodBranch = legacySettled ? dispatchExamCommand(legacySettled.events, { kind: 'livelihood.planned', plan: 'accounts' }) : null
    const branchPlans = ['passed', 'retry'].map(branch => {
      const plan = branch === 'passed' ? 'materials' : 'review'
      let events = dispatchExamCommand([], { kind: 'preview.started' }).events
      events = dispatchExamCommand(events, { kind: 'life.prepared' }).events
      events = dispatchExamCommand(events, { kind: 'registration.submitted' }).events
      events = dispatchExamCommand(events, { kind: 'exam.sat' }).events
      events = dispatchExamCommand(events, { kind: 'waiting.day.spent', schedule: 'review' }).events
      events = dispatchExamCommand(events, { kind: 'branch.confirmed', branch, confirmed: true }).events
      events = dispatchExamCommand(events, { kind: 'followup.completed' }).events
      const earlyPrepare = dispatchExamCommand(events, { kind: 'branchplan.prepared' })
      const planned = dispatchExamCommand(events, { kind: 'branchplan.planned', branch, plan })
      const repeatedPlan = dispatchExamCommand(planned.events, { kind: 'branchplan.planned', branch, plan })
      const prepared = dispatchExamCommand(planned.events, { kind: 'branchplan.prepared' })
      const repeatedPrepare = dispatchExamCommand(prepared.events, { kind: 'branchplan.prepared' })
      return { branch, plan, status: prepared.state.branchPlan.status, worldDay: prepared.state.worldDay, preparedDay: prepared.state.branchPlan.preparedDay, outcome: prepared.state.branchPlan.outcome, earlyPrepare: earlyPrepare.rejected, repeatedPlan: repeatedPlan.rejected, repeatedPrepare: repeatedPrepare.rejected }
    })
    const wrongBranchPlan = dispatchExamCommand(other, { kind: 'branchplan.planned', branch: 'retry', plan: 'review' })
    return { results, rejected: rejected.rejected, roundtrip: roundtrip ? projectExamPreview(roundtrip).stage : null, legacyStage: legacySettled?.state.stage ?? null, legacyDay: legacySettled?.state.worldDay ?? null, legacyAftermath: legacyAftermath?.state.aftermathNpcActed ?? false, legacyChapter: legacyChapter?.rejected ?? null, livelihood: { status: livelihoodPrepared.state.livelihood.status, plan: livelihoodPrepared.state.livelihood.plan, worldDay: livelihoodPrepared.state.worldDay, preparedDay: livelihoodPrepared.state.livelihood.preparedDay, outcome: livelihoodPrepared.state.livelihood.outcome, earlyPrepare: earlyLivelihoodPrepare.rejected, repeatedPlan: repeatedLivelihoodPlan.rejected, repeatedPrepare: repeatedLivelihoodPrepare.rejected, wrongBranch: wrongLivelihoodBranch?.rejected ?? null }, branchPlans, wrongBranchPlan: wrongBranchPlan.rejected }
  })
  assert(domain.results.every(item => item.stage === 'settled' && item.worldDay === 4 && item.waitingSchedule === item.schedule && item.npcDelta === (item.schedule === 'company' ? 1 : 0) && item.quietDelta === (item.schedule === 'rest' ? 1 : 0) && !item.rejected && item.relation && item.followUp && item.outcome && item.repeatRejected === 'followup-already-completed' && item.beforeFollowUp === 'followup-required' && item.aftermathNpc && item.aftermathQuiet && item.repeatedResponse === 'aftermath-npc-already-acted' && item.repeatedRest === 'aftermath-quiet-already-passed' && item.responseEvents === item.restEvents - 1 && item.early === 'results-not-released' && item.earlyBranch === 'results-not-released' && item.earlySchedule === 'exam-not-finished' && item.repeatedWaiting === 'waiting-already-spent' && !item.checked && !item.readChangedEvents && item.letterStatus === 'replied' && item.letterWorldDay === 4 && item.letterReceivedDay === 4 && item.letterReadDay === 4 && item.letterReplyDay === 4 && item.letterReply && !item.unreadDetail.includes(item.letterReply) && item.earlyRead === 'letter-not-arrived' && item.earlyLetterReply === 'letter-unread' && item.repeatedWait === 'letter-not-in-transit' && item.repeatedRead === 'letter-not-arrived' && item.chapterStatus === 'sealed' && item.chapterSealedDay === 5 && item.chapterNextDay === 6 && item.chapterWorldDay === 6 && item.chapterEvents === 17 && item.prematureSeal === 'chapter-incomplete' && item.prematureNextDay === 'chapter-not-sealed' && item.repeatedSeal === 'chapter-already-sealed' && item.repeatedNextDay === 'chapter-next-day-already-spent' && item.workMode === (item.branch === 'passed' ? 'alone' : 'review') && item.workDay === 7 && item.workWorldDay === 7 && item.workOutcome && item.workNpcDelta === (item.workMode === 'review' ? 1 : 0) && item.workEvents === 18 && item.prematureWork === 'chapter-next-day-required' && item.repeatedWork === 'chapter-work-already-completed' && item.stageResponseDay === 8 && item.stageResponseWorldDay === 8 && item.stageResponse && item.stageResponseNpcDelta === 1 && item.stageResponseEvents === 19 && item.prematureResponse === 'chapter-work-required' && item.repeatedStageResponse === 'chapter-response-already-received'), 'not all three branches complete a delayed letter, seal into a next day, produce one saved work result, and receive one relationship response without leaking unread content')
  assert(domain.rejected === 'need-life-preparation', 'domain rejection path missing')
  assert(domain.roundtrip === 'blank', 'event serialization/replay failed')
  assert(domain.legacyStage === 'settled' && domain.legacyDay === 1 && domain.legacyAftermath, 'legacy preview event stream no longer replays or continue')
  assert(domain.legacyChapter === 'chapter-not-sealed', 'legacy preview stream incorrectly entered a next day without sealing')
  assert(domain.livelihood.status === 'prepared' && domain.livelihood.plan === 'accounts' && domain.livelihood.worldDay === 3 && domain.livelihood.preparedDay === 3 && domain.livelihood.outcome && domain.livelihood.earlyPrepare === 'livelihood-not-planned' && domain.livelihood.repeatedPlan === 'livelihood-already-planned' && domain.livelihood.repeatedPrepare === 'livelihood-not-planned' && domain.livelihood.wrongBranch === 'livelihood-branch-required', 'livelihood plan did not prepare once or enforce branch and repeat boundaries')
  assert(domain.branchPlans.every(item => item.status === 'prepared' && item.worldDay === 3 && item.preparedDay === 3 && item.outcome && item.earlyPrepare === 'branch-plan-not-planned' && item.repeatedPlan === 'branch-plan-already-planned' && item.repeatedPrepare === 'branch-plan-not-planned') && domain.wrongBranchPlan === 'branch-plan-not-available', 'passed/retry plans did not prepare once or enforce branch and repeat boundaries')

  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: 'P7a 科举空白开局 · provisional' }).click()
  await page.locator('.exam-settled').waitFor({ state: 'visible' })
  assert((await page.locator('.exam-result-card').innerText()).includes('落第再试'), 'preview did not restore after reload')
  assert((await page.locator('.exam-result-card').innerText()).includes('候榜这一日 · 与同路考生核对路程'), 'waiting schedule did not restore after reload')
  assert((await page.locator('.exam-result-card').innerText()).includes('世界第 3 日'), 'world day did not restore after reload')
  assert((await page.locator('.exam-relation-card').innerText()).includes('同年'), 'relation did not restore after reload')
  assert((await page.locator('.exam-followup-card').innerText()).includes('旧卷与评点已入册'), 'follow-up did not restore after reload')
  assert((await page.locator('.exam-aftermath').innerText()).includes('1 / 2 已入卷'), 'relationship response did not restore after reload')

  await page.locator('.exam-relation-card').click()
  await page.locator('.exam-relation-archive').waitFor({ state: 'visible' })
  await page.waitForFunction(() => document.activeElement?.id === 'relation-archive-title')
  assert((await page.locator('#relation-archive-title').innerText()).includes('同路 · 同年'), 'relation archive title missing')
  assert((await page.locator('.exam-archive-timeline').innerText()).includes('确认分支 · 落第再试'), 'relation timeline missing branch event')
  assert((await page.locator('.exam-archive-timeline').innerText()).includes('完成分支后续行动'), 'relation timeline missing follow-up event')
  assert((await page.locator('.exam-archive-timeline').innerText()).includes('关系后续日 · 同年回话'), 'relation timeline missing aftermath response')
  await page.getByRole('tab', { name: '完整履历' }).click()
  assert((await page.locator('.exam-archive-timeline').innerText()).includes('开启空白预览档'), 'full biography timeline missing origin')
  assert((await page.locator('.exam-archive-timeline').innerText()).includes('候榜日程 · 与同路考生核对路程'), 'full biography timeline missing waiting schedule')
  await page.keyboard.press('Escape')
  await page.locator('.exam-settled').waitFor({ state: 'visible' })
  const focusAfterArchiveClose = await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 240) ?? 'none')
  assert(await page.locator('.exam-relation-card').evaluate(node => node === document.activeElement), `archive close did not return focus to relation card: ${focusAfterArchiveClose}`)

  await page.locator('.exam-aftermath').getByRole('button', { name: '留一日平静' }).click()
  await page.locator('.exam-aftermath.is-complete').waitFor({ state: 'visible' })
  assert((await page.locator('.exam-aftermath').innerText()).includes('2 / 2 已入卷'), 'quiet day did not complete the aftermath')
  assert((await page.locator('.exam-world-state').filter({ hasText: '世界第' }).innerText()).includes('世界第 4 日'), 'quiet day did not advance the world')
  await page.locator('.exam-feedback').filter({ hasText: '世界过去一日' }).waitFor({ state: 'visible' })
  assert((await page.locator('.exam-feedback').innerText()).includes('世界过去一日'), 'quiet day outcome missing')
  assert((await page.locator('.exam-replay').innerText()).includes('关系后续日 · 平静一日'), 'replay missing aftermath quiet day')

  await page.locator('.exam-letter.is-none').waitFor({ state: 'visible' })
  await page.locator('.exam-letter-topics').getByRole('button', { name: /问后续安排/ }).click()
  await page.locator('.exam-letter.is-sent').waitFor({ state: 'visible' })
  assert((await page.locator('.exam-save-state').innerText()).includes('12 条'), 'sending a letter did not append one event')
  await page.locator('.exam-letter').getByRole('button', { name: '等一日 · 世界继续' }).click()
  await page.locator('.exam-letter.is-received').waitFor({ state: 'visible' })
  assert((await page.locator('.exam-world-state').filter({ hasText: '世界第' }).innerText()).includes('世界第 5 日'), 'letter delivery did not advance the world day')
  assert((await page.locator('.exam-letter-sealed').innerText()).includes('封蜡完好'), 'sealed letter state missing')
  assert(!(await page.locator('body').innerText()).includes('旧卷与评点已收'), 'unread reply leaked into the visible page')
  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 900 })
    await page.locator('.exam-letter-sealed').scrollIntoViewIfNeeded()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    assert(!overflow, `sealed letter horizontal overflow at ${width}px`)
    await page.screenshot({ path: `${out}/p7a-letter-sealed-${width}.png`, fullPage: true })
  }
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.getByRole('button', { name: '第一阶段复盘', exact: true }).click()
  await page.locator('.exam-recap').waitFor({ state: 'visible' })
  assert(!(await page.locator('.exam-recap').innerText()).includes('旧卷与评点已收'), 'recap leaked an unread letter reply')
  await page.keyboard.press('Escape')
  await page.locator('.exam-settled').waitFor({ state: 'visible' })
  await page.locator('.exam-relation-card').click()
  await page.locator('.exam-relation-archive').waitFor({ state: 'visible' })
  await page.getByRole('tab', { name: '完整履历' }).click()
  assert((await page.locator('.exam-archive-timeline').innerText()).includes('回信送达'), 'full biography missing delivered letter')
  assert((await page.locator('.exam-archive-timeline').innerText()).includes('尚未拆读'), 'full biography missing unread boundary')
  assert(!(await page.locator('.exam-archive-timeline').innerText()).includes('旧卷与评点已收'), 'unread reply leaked into full biography')
  await page.keyboard.press('Escape')
  await page.locator('.exam-settled').waitFor({ state: 'visible' })
  await page.locator('.exam-letter').getByRole('button', { name: '拆读回信' }).click()
  await page.locator('.exam-letter.is-read').waitFor({ state: 'visible' })
  assert((await page.locator('.exam-letter-incoming').innerText()).includes('旧卷与评点已收'), 'read reply content missing')
  await page.locator('.exam-letter-replies').getByRole('button', { name: '我会继续准备' }).click()
  await page.locator('.exam-letter.is-replied').waitFor({ state: 'visible' })
  assert((await page.locator('.exam-letter-outgoing').innerText()).includes('回信已寄出'), 'letter reply outcome missing')
  assert((await page.locator('.exam-save-state').innerText()).includes('15 条'), 'letter chain did not append four events')

  await page.locator('.exam-branch-plan.is-none').waitFor({ state: 'visible' })
  await page.locator('.exam-branch-plan .exam-livelihood-options').getByRole('button', { name: /重读旧卷错处/ }).click()
  await page.locator('.exam-branch-plan.is-planned').waitFor({ state: 'visible' })
  await page.locator('.exam-branch-plan').getByRole('button', { name: '用一日准备' }).click()
  await page.locator('.exam-branch-plan.is-prepared').waitFor({ state: 'visible' })
  assert((await page.locator('.exam-world-state').filter({ hasText: '世界第' }).innerText()).includes('世界第 6 日'), 'retry plan preparation did not advance the world day')
  assert((await page.locator('.exam-branch-plan .exam-livelihood-result').innerText()).includes('再试修改清单已留卷'), 'retry plan outcome missing')
  assert((await page.locator('.exam-replay').innerText()).includes('再试准备 · 重读旧卷错处'), 'replay missing retry plan preparation')
  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 900 })
    await page.locator('.exam-branch-plan .exam-livelihood-result').scrollIntoViewIfNeeded()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    assert(!overflow, `branch plan horizontal overflow at ${width}px`)
    await page.screenshot({ path: `${out}/p7a-branch-plan-${width}.png`, fullPage: true })
  }
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.locator('.exam-chapter').scrollIntoViewIfNeeded()
  assert(await page.locator('.exam-chapter-checkpoints li.is-done').count() === 4, 'chapter sealing did not expose four completed checkpoints')
  await page.getByRole('button', { name: '封存第一阶段' }).click()
  await page.getByRole('button', { name: '确认封卷' }).click()
  await page.locator('.exam-chapter.is-sealed').waitFor({ state: 'visible' })
  assert((await page.locator('.exam-chapter > header').innerText()).includes('已封卷 · 待次日'), 'chapter sealing receipt missing')
  assert((await page.locator('.exam-save-state').innerText()).includes('18 条'), 'chapter seal did not append one event')
  assert((await page.locator('.exam-replay').innerText()).includes('第一阶段封卷'), 'replay missing chapter seal')
  await page.getByRole('button', { name: '进入下一日' }).click()
  await page.locator('.exam-chapter.is-next-day').waitFor({ state: 'visible' })
  assert((await page.locator('.exam-world-state').filter({ hasText: '世界第' }).innerText()).includes('世界第 7 日'), 'next day did not advance the world day')
  assert((await page.locator('.exam-save-state').innerText()).includes('19 条'), 'next day did not append one event')
  assert((await page.locator('.exam-nextday').innerText()).includes('第 6 日封卷'), 'next day lost its sealed-day provenance')
  assert((await page.locator('.exam-nextday').innerText()).includes('再试修改清单已留卷'), 'next day did not carry the prepared plan outcome')
  assert((await page.locator('.exam-replay').innerText()).includes('封卷后 · 进入下一日'), 'replay missing next day event')
  assert(await page.locator('.exam-step-list li.is-done').count() === 9 && (await page.locator('.exam-step-list li.is-current').innerText()).includes('AI 关闭可通关'), 'ten-step chain did not reach its final playable checkpoint')
  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 900 })
    await page.locator('.exam-chapter').scrollIntoViewIfNeeded()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    assert(!overflow, `chapter next day horizontal overflow at ${width}px`)
    await page.screenshot({ path: `${out}/p7a-next-day-${width}.png`, fullPage: true })
  }
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.locator('.exam-work').waitFor({ state: 'visible' })
  assert(await page.locator('.exam-work-options > button').count() === 2, 'second-stage first day did not offer both work modes')
  await page.locator('.exam-work-options').getByRole('button', { name: /请同年过目/ }).click()
  await page.getByRole('button', { name: '完成这一日' }).click()
  await page.locator('.exam-chapter.is-worked').waitFor({ state: 'visible' })
  assert((await page.locator('.exam-world-state').filter({ hasText: '世界第' }).innerText()).includes('世界第 8 日'), 'first work result did not advance the world day')
  assert((await page.locator('.exam-world-state').filter({ hasText: 'NPC 自主' }).innerText()).includes('NPC 自主 5'), 'review mode did not append one NPC action')
  assert((await page.locator('.exam-save-state').innerText()).includes('20 条'), 'first work result did not append one event')
  assert((await page.locator('.exam-work-result').innerText()).includes('同年已看过这份成果'), 'review-mode relationship consequence missing')
  assert((await page.locator('.exam-replay').innerText()).includes('第一份成果 · 请关系方过目'), 'replay missing first work result')
  assert(await page.locator('.exam-step-list li.is-done').count() === 10 && await page.locator('.exam-step-list li.is-current').count() === 0, 'completed work did not close the ten-step chain with AI off')
  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 900 })
    await page.locator('.exam-chapter').scrollIntoViewIfNeeded()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    assert(!overflow, `first work result horizontal overflow at ${width}px`)
    await page.screenshot({ path: `${out}/p7a-work-result-${width}.png`, fullPage: true })
  }
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.locator('.exam-response').waitFor({ state: 'visible' })
  await page.getByRole('button', { name: '送请回访 · 等一日' }).click()
  await page.locator('.exam-chapter.is-closed').waitFor({ state: 'visible' })
  assert((await page.locator('.exam-world-state').filter({ hasText: '世界第' }).innerText()).includes('世界第 9 日'), 'relationship response did not advance the world day')
  assert((await page.locator('.exam-world-state').filter({ hasText: 'NPC 自主' }).innerText()).includes('NPC 自主 6'), 'relationship response did not append one NPC action')
  assert((await page.locator('.exam-save-state').innerText()).includes('21 条'), 'relationship response did not append one event')
  assert((await page.locator('.exam-stage-closed').innerText()).includes('同年回看了你送来的成果'), 'relationship response consequence missing')
  assert((await page.locator('.exam-chapter > header').innerText()).includes('第二阶段已收束'), 'second-stage closure receipt missing')
  assert((await page.locator('.exam-replay').innerText()).includes('成果回访 · 同年回应'), 'replay missing relationship response')
  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 900 })
    await page.locator('.exam-chapter').scrollIntoViewIfNeeded()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    assert(!overflow, `second-stage closure horizontal overflow at ${width}px`)
    await page.screenshot({ path: `${out}/p7a-stage-closed-${width}.png`, fullPage: true })
  }
  await page.setViewportSize({ width: 1440, height: 1000 })

  await page.getByRole('button', { name: '便携存读档' }).click()
  await page.locator('#exam-portable-paper').waitFor({ state: 'visible' })
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出 JSON' }).click()
  const download = await downloadPromise
  const downloadPath = await download.path()
  assert(downloadPath, 'portable export did not produce a file')
  const exportedRaw = readFileSync(downloadPath, 'utf8')
  const exported = JSON.parse(exportedRaw)
  assert(exported.format === 'guanyuan.exam-preview' && exported.formatVersion === 1, 'portable export format invalid')
  assert(exported.events.some(event => event.kind === 'waiting.day.spent' && event.payload.schedule === 'company'), 'portable export missing waiting schedule event')
  assert(['letter.sent', 'letter.received', 'letter.read', 'letter.replied'].every(kind => exported.events.some(event => event.kind === kind)), 'portable export missing letter chain')
  assert(['branchplan.planned', 'branchplan.prepared'].every(kind => exported.events.some(event => event.kind === kind)), 'portable export missing branch plan')
  assert(['chapter.sealed', 'chapter.next-day', 'chapter.worked', 'chapter.response-received'].every(kind => exported.events.some(event => event.kind === kind)), 'portable export missing chapter closure, first work result, or relationship response')
  assert(exported.eventCount === 21 && /^sha256:[0-9a-f]{64}$/u.test(exported.checksum), 'portable export checksum or event count invalid')

  await page.locator('input[type="file"]').setInputFiles({ name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"broken"}') })
  await page.locator('.exam-import-error[role="alert"]').waitFor({ state: 'visible' })
  assert((await page.locator('.exam-import-error').innerText()).includes('format-invalid'), 'corrupt import was not rejected')
  assert((await page.locator('.exam-result-card').innerText()).includes('落第再试'), 'rejected import changed current preview')

  await page.locator('#exam-portable-paper').getByRole('button', { name: '收起' }).click()
  await page.getByRole('button', { name: '重开预览档' }).click()
  await page.getByRole('button', { name: '再点一次，确认重开' }).click()
  await page.locator('.exam-empty-relations').waitFor({ state: 'visible' })
  await page.getByRole('button', { name: '便携存读档' }).click()
  await page.locator('input[type="file"]').setInputFiles(downloadPath)
  await page.locator('.exam-import-preview').waitFor({ state: 'visible' })
  assert((await page.locator('.exam-import-preview').innerText()).includes('预检通过 · 尚未写入'), 'valid import preview missing')
  await page.getByRole('button', { name: '确认导入' }).click()
  await page.locator('.exam-settled').waitFor({ state: 'visible' })
  assert((await page.locator('.exam-result-card').innerText()).includes('落第再试'), 'import did not restore branch')
  assert((await page.locator('.exam-result-card').innerText()).includes('候榜这一日 · 与同路考生核对路程'), 'import did not restore waiting schedule')
  assert((await page.locator('.exam-result-card').innerText()).includes('世界第 9 日'), 'import did not restore the relationship response world day')
  assert((await page.locator('.exam-chapter').getAttribute('data-response-day')) === '9', 'import did not restore relationship response day')
  assert((await page.locator('.exam-stage-closed').innerText()).includes('同年回看了你送来的成果'), 'import lost relationship response')
  assert((await page.locator('.exam-chapter').getAttribute('data-work-day')) === '8', 'import did not restore first work result day')
  assert((await page.locator('.exam-work-result').innerText()).includes('同年已看过这份成果'), 'import lost review-mode relationship consequence')
  assert((await page.locator('.exam-chapter').getAttribute('data-next-day')) === '7', 'import did not restore chapter next day')
  assert((await page.locator('.exam-nextday').innerText()).includes('第 6 日封卷'), 'import lost chapter seal provenance')
  assert((await page.locator('.exam-branch-plan.is-prepared').innerText()).includes('再试修改清单已留卷'), 'import did not restore retry plan')
  assert((await page.locator('.exam-followup-card').innerText()).includes('旧卷与评点已入册'), 'import did not restore follow-up')
  assert((await page.locator('.exam-aftermath').innerText()).includes('2 / 2 已入卷'), 'import did not restore the relationship day')
  assert((await page.locator('.exam-letter.is-replied').innerText()).includes('回信已寄出'), 'import did not restore letter reply')
  assert((await page.locator('.exam-letter-incoming').innerText()).includes('旧卷与评点已收'), 'import did not restore read reply content')

  const recapEventCount = await page.locator('.exam-save-state').innerText()
  await page.getByRole('button', { name: '第一阶段复盘', exact: true }).click()
  await page.locator('.exam-recap').waitFor({ state: 'visible' })
  await page.waitForFunction(() => document.activeElement?.id === 'exam-recap-title')
  const recapText = await page.locator('.exam-recap').innerText()
  assert(['从空白到放榜', '放榜与关系', '考后往来', '下一轮安排', '再试修改清单已留卷', '旧卷与评点已收', '第一阶段封卷', '封卷后 · 进入下一日', '第一份成果', '请关系方过目', '同年已看过这份成果', '同年回看了你送来的成果'].every(text => recapText.includes(text)), 'recap missing one or more life stages, first work result, or relationship response')
  assert((await page.locator('.exam-save-state').innerText()) === recapEventCount, 'opening recap changed the event stream')
  await page.evaluate(() => { window.__recapPrintCalls = 0; window.print = () => { window.__recapPrintCalls += 1 } })
  await page.getByRole('button', { name: '打印复盘纸' }).click()
  await page.waitForFunction(() => window.__recapPrintCalls === 1 && document.documentElement.dataset.printSurface === 'exam-recap')
  await page.emulateMedia({ media: 'print' })
  assert(await page.locator('.exam-recap').evaluate(node => getComputedStyle(node).visibility === 'visible'), 'recap is not visible in print media')
  assert(await page.locator('.exam-preview-toolbar').evaluate(node => getComputedStyle(node).display === 'none'), 'toolbar remained visible in print media')
  await page.emulateMedia({ media: 'screen' })
  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 900 })
    await page.locator('.exam-recap').scrollIntoViewIfNeeded()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    assert(!overflow, `recap horizontal overflow at ${width}px`)
    await page.screenshot({ path: `${out}/p7a-recap-${width}.png`, fullPage: true })
  }
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.keyboard.press('Escape')
  await page.locator('.exam-settled').waitFor({ state: 'visible' })
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some(node => node.textContent?.includes('第一阶段复盘') && node === document.activeElement))
  assert(await page.getByRole('button', { name: '第一阶段复盘', exact: true }).evaluate(node => node === document.activeElement), 'recap close did not return focus to its trigger')

  await page.locator('.exam-relation-card').click()
  await page.locator('.exam-relation-archive').waitFor({ state: 'visible' })
  assert((await page.locator('.exam-archive-timeline').innerText()).includes('关系后续日 · 同年回话'), 'imported relation timeline missing response')
  assert((await page.locator('.exam-archive-timeline').innerText()).includes('关系后续日 · 平静一日'), 'imported relation timeline missing quiet day')
  assert((await page.locator('.exam-archive-timeline').innerText()).includes('寄出书信 · 问后续安排'), 'imported relation timeline missing outgoing letter')
  assert((await page.locator('.exam-archive-timeline').innerText()).includes('写回书信 · 我会继续准备'), 'imported relation timeline missing letter reply')
  assert((await page.locator('.exam-archive-timeline').innerText()).includes('第一份成果 · 请关系方过目'), 'imported relation timeline missing first work result')
  assert((await page.locator('.exam-archive-timeline').innerText()).includes('成果回访 · 同年回应'), 'imported relation timeline missing relationship response')
  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 900 })
    await page.locator('.exam-relation-archive').scrollIntoViewIfNeeded()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    assert(!overflow, `relation archive horizontal overflow at ${width}px`)
  }
  await page.getByRole('button', { name: '回结算页', exact: true }).click()
  await page.locator('.exam-aftermath.is-complete').waitFor({ state: 'visible' })
  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 900 })
    await page.locator('.exam-aftermath').scrollIntoViewIfNeeded()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    assert(!overflow, `relationship day horizontal overflow at ${width}px`)
    await page.screenshot({ path: `${out}/p7a-aftermath-${width}.png`, fullPage: true })
  }

  assert(await page.locator('.exam-livelihood:not(.exam-branch-plan)').count() === 0, 'livelihood plan leaked into a non-other branch')
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.getByRole('button', { name: '重开预览档' }).click()
  await page.getByRole('button', { name: '再点一次，确认重开' }).click()
  await page.locator('.exam-empty-relations').waitFor({ state: 'visible' })
  await page.getByRole('button', { name: '开启空白预览档' }).click()
  await page.getByRole('button', { name: '备好笔墨与盘缠' }).click()
  await page.getByRole('button', { name: '提交报名资格' }).click()
  await page.getByRole('button', { name: '参加考试' }).click()
  await page.locator('.exam-waiting-schedule').getByRole('button', { name: /在客栈歇一日/ }).click()
  await page.locator('.exam-branch-grid button').filter({ hasText: '改途不入仕' }).click()
  await page.getByRole('button', { name: '确认入卷' }).click()
  await page.locator('.exam-settled').waitFor({ state: 'visible' })
  await page.getByRole('button', { name: '完成这一步' }).click()
  await page.locator('.exam-livelihood.is-none').waitFor({ state: 'visible' })
  assert(await page.locator('.exam-branch-plan').count() === 0, 'branch plan leaked into the other branch')
  await page.locator('.exam-livelihood-options').getByRole('button', { name: /随师友学记账/ }).click()
  await page.locator('.exam-livelihood.is-planned').waitFor({ state: 'visible' })
  await page.locator('.exam-livelihood').getByRole('button', { name: '用一日准备' }).click()
  await page.locator('.exam-livelihood.is-prepared').waitFor({ state: 'visible' })
  assert((await page.locator('.exam-world-state').filter({ hasText: '世界第' }).innerText()).includes('世界第 3 日'), 'livelihood preparation did not advance the world day')
  assert((await page.locator('.exam-livelihood-result').innerText()).includes('生计试记已入卷'), 'livelihood outcome missing')
  assert((await page.locator('.exam-replay').innerText()).includes('生计准备 · 随师友学记账'), 'replay missing livelihood preparation')

  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: 'P7a 科举空白开局 · provisional' }).click()
  await page.locator('.exam-livelihood.is-prepared').waitFor({ state: 'visible' })
  assert((await page.locator('.exam-livelihood-result').innerText()).includes('生计试记已入卷'), 'livelihood preparation did not restore after reload')

  await page.getByRole('button', { name: '便携存读档' }).click()
  const livelihoodDownloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出 JSON' }).click()
  const livelihoodDownload = await livelihoodDownloadPromise
  const livelihoodDownloadPath = await livelihoodDownload.path()
  const livelihoodExport = JSON.parse(readFileSync(livelihoodDownloadPath, 'utf8'))
  assert(livelihoodExport.eventCount === 9 && livelihoodExport.events.some(event => event.kind === 'livelihood.prepared' && event.payload.plan === 'accounts'), 'portable export missing livelihood preparation')
  await page.locator('#exam-portable-paper').getByRole('button', { name: '收起' }).click()
  await page.getByRole('button', { name: '重开预览档' }).click()
  await page.getByRole('button', { name: '再点一次，确认重开' }).click()
  await page.locator('.exam-empty-relations').waitFor({ state: 'visible' })
  await page.getByRole('button', { name: '便携存读档' }).click()
  await page.locator('input[type="file"]').setInputFiles(livelihoodDownloadPath)
  await page.locator('.exam-import-preview').waitFor({ state: 'visible' })
  await page.getByRole('button', { name: '确认导入' }).click()
  await page.locator('.exam-livelihood.is-prepared').waitFor({ state: 'visible' })
  assert((await page.locator('.exam-livelihood-result').innerText()).includes('生计试记已入卷'), 'portable import did not restore livelihood preparation')
  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 900 })
    await page.locator('.exam-livelihood-result').scrollIntoViewIfNeeded()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    assert(!overflow, `livelihood result horizontal overflow at ${width}px`)
    await page.screenshot({ path: `${out}/p7a-livelihood-${width}.png`, fullPage: true })
  }

  console.log('P7a imperial exam preview contract PASS')
} finally {
  await browser.close()
}
