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

  await page.getByRole('button', { name: '候榜一日 · 世界继续' }).click()
  await page.locator('.exam-waiting-paper.is-released').waitFor({ state: 'visible' })
  assert((await page.locator('.exam-world-state').filter({ hasText: '世界第' }).innerText()).includes('世界第 3 日'), 'waiting did not advance the world day')
  assert(!(await page.locator('.exam-branch-grid button').first().isDisabled()), 'branches stayed locked after the release day')
  await page.getByRole('button', { name: '查阅正式放榜' }).click()
  assert((await page.locator('.exam-save-state').innerText()).includes('7 条'), 'reading released results appended an event')

  await page.locator('.exam-branch-grid button').filter({ hasText: '落第再试' }).click()
  await page.locator('.exam-branch-confirm').waitFor({ state: 'visible' })
  await page.getByRole('button', { name: '确认入卷' }).click()
  await page.locator('.exam-settled').waitFor({ state: 'visible' })
  assert((await page.locator('.exam-result-card').innerText()).includes('落第再试'), 'selected branch did not settle')
  assert((await page.locator('.exam-relation-card').innerText()).includes('同年'), 'branch relation event missing')
  assert((await page.locator('.exam-replay').innerText()).includes('确认分支 · 落第再试'), 'replay missing branch event')

  await page.getByRole('button', { name: '完成这一步' }).click()
  await page.locator('.exam-followup-card.is-complete').waitFor({ state: 'visible' })
  assert((await page.locator('.exam-followup-card').innerText()).includes('旧卷与评点已入册'), 'follow-up outcome missing')
  assert((await page.locator('.exam-replay').innerText()).includes('完成分支后续行动'), 'replay missing follow-up event')

  const domain = await page.evaluate(async () => {
    const {
      dispatchExamCommand,
      parseExamEvents,
      projectExamPreview,
      serializeExamEvents,
    } = await import('/src/game/imperial-exam-preview.ts')
    const branches = ['passed', 'retry', 'other']
    const results = branches.map(branch => {
      let events = dispatchExamCommand([], { kind: 'preview.started' }).events
      events = dispatchExamCommand(events, { kind: 'life.prepared' }).events
      events = dispatchExamCommand(events, { kind: 'registration.submitted' }).events
      events = dispatchExamCommand(events, { kind: 'exam.sat' }).events
      const early = dispatchExamCommand(events, { kind: 'results.checked' })
      const earlyBranch = dispatchExamCommand(events, { kind: 'branch.confirmed', branch, confirmed: true })
      const waited = dispatchExamCommand(events, { kind: 'quiet.period' })
      const checked = dispatchExamCommand(waited.events, { kind: 'results.checked' })
      const settled = dispatchExamCommand(checked.events, { kind: 'branch.confirmed', branch, confirmed: true })
      const followed = dispatchExamCommand(settled.events, { kind: 'followup.completed' })
      const repeated = dispatchExamCommand(followed.events, { kind: 'followup.completed' })
      return { branch, stage: followed.state.stage, worldDay: followed.state.worldDay, relation: followed.state.relations[0]?.label, followUp: followed.state.followUpCompleted, outcome: followed.state.log.at(-1), rejected: followed.rejected, repeatRejected: repeated.rejected, early: early.rejected, earlyBranch: earlyBranch.rejected, checked: checked.rejected, readChangedEvents: checked.events !== waited.events }
    })
    const rejected = dispatchExamCommand(dispatchExamCommand([], { kind: 'preview.started' }).events, { kind: 'registration.submitted' })
    const roundtrip = parseExamEvents(serializeExamEvents(dispatchExamCommand([], { kind: 'preview.started' }).events))
    let legacy = dispatchExamCommand([], { kind: 'preview.started' }).events
    legacy = dispatchExamCommand(legacy, { kind: 'life.prepared' }).events
    legacy = dispatchExamCommand(legacy, { kind: 'registration.submitted' }).events
    legacy = dispatchExamCommand(legacy, { kind: 'exam.sat' }).events
    const legacyParsed = parseExamEvents(JSON.stringify(legacy.map(event => event.kind === 'exam.sat' ? { ...event, payload: {} } : event)))
    const legacySettled = legacyParsed ? dispatchExamCommand(legacyParsed, { kind: 'branch.confirmed', branch: 'retry', confirmed: true }) : null
    return { results, rejected: rejected.rejected, roundtrip: roundtrip ? projectExamPreview(roundtrip).stage : null, legacyStage: legacySettled?.state.stage ?? null, legacyDay: legacySettled?.state.worldDay ?? null }
  })
  assert(domain.results.every(item => item.stage === 'settled' && item.worldDay === 2 && !item.rejected && item.relation && item.followUp && item.outcome && item.repeatRejected === 'followup-already-completed' && item.early === 'results-not-released' && item.earlyBranch === 'results-not-released' && !item.checked && !item.readChangedEvents), 'not all three branches wait, reject early results, settle and complete one follow-up')
  assert(domain.rejected === 'need-life-preparation', 'domain rejection path missing')
  assert(domain.roundtrip === 'blank', 'event serialization/replay failed')
  assert(domain.legacyStage === 'settled' && domain.legacyDay === 1, 'legacy preview event stream no longer replays')

  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: 'P7a 科举空白开局 · provisional' }).click()
  await page.locator('.exam-settled').waitFor({ state: 'visible' })
  assert((await page.locator('.exam-result-card').innerText()).includes('落第再试'), 'preview did not restore after reload')
  assert((await page.locator('.exam-result-card').innerText()).includes('世界第 3 日'), 'world day did not restore after reload')
  assert((await page.locator('.exam-relation-card').innerText()).includes('同年'), 'relation did not restore after reload')
  assert((await page.locator('.exam-followup-card').innerText()).includes('旧卷与评点已入册'), 'follow-up did not restore after reload')

  await page.locator('.exam-relation-card').click()
  await page.locator('.exam-relation-archive').waitFor({ state: 'visible' })
  await page.waitForFunction(() => document.activeElement?.id === 'relation-archive-title')
  assert((await page.locator('#relation-archive-title').innerText()).includes('同路 · 同年'), 'relation archive title missing')
  assert((await page.locator('.exam-archive-timeline').innerText()).includes('确认分支 · 落第再试'), 'relation timeline missing branch event')
  assert((await page.locator('.exam-archive-timeline').innerText()).includes('完成分支后续行动'), 'relation timeline missing follow-up event')
  await page.getByRole('tab', { name: '完整履历' }).click()
  assert((await page.locator('.exam-archive-timeline').innerText()).includes('开启空白预览档'), 'full biography timeline missing origin')
  await page.keyboard.press('Escape')
  await page.locator('.exam-settled').waitFor({ state: 'visible' })
  const focusAfterArchiveClose = await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 240) ?? 'none')
  assert(await page.locator('.exam-relation-card').evaluate(node => node === document.activeElement), `archive close did not return focus to relation card: ${focusAfterArchiveClose}`)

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
  assert(exported.eventCount === 9 && /^sha256:[0-9a-f]{64}$/u.test(exported.checksum), 'portable export checksum or event count invalid')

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
  assert((await page.locator('.exam-result-card').innerText()).includes('世界第 3 日'), 'import did not restore world day')
  assert((await page.locator('.exam-followup-card').innerText()).includes('旧卷与评点已入册'), 'import did not restore follow-up')

  await page.locator('.exam-relation-card').click()
  await page.locator('.exam-relation-archive').waitFor({ state: 'visible' })
  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 900 })
    await page.locator('.exam-relation-archive').scrollIntoViewIfNeeded()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    assert(!overflow, `relation archive horizontal overflow at ${width}px`)
  }

  console.log('P7a imperial exam preview contract PASS')
} finally {
  await browser.close()
}
