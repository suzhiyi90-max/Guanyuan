/**
 * C-EXAM 正式卷科举纸 · 一条真实可见路径。
 * 立卷 → 报名 → 应考 → 规则放榜 passed → 刷新重读；
 * 账本只多三条 exam 事件，无 office/identity/relation/Goal 写入；
 * 第二世界核对逾期报名后不能应考、提交前拒绝零写入；
 * 1440/720/512 科举纸与截止说明不横向溢出。
 * 拒绝/未中与零写入由 exam-contract-test.ts 的第二条命令路径覆盖。
 */
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5525'
const out = process.env.P7B_EXAM_OUT ?? `${process.env.TEMP ?? '/tmp'}/guanyuan-p7b-exam`
mkdirSync(out, { recursive: true })
const assert = (condition, message) => { if (!condition) throw new Error(message) }
const flat = value => value.replace(/\s+/g, ' ').trim()

const browser = await chromium.launch({ headless: true })
let context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' })
let page = await context.newPage()
const pageErrors = []
page.on('pageerror', error => pageErrors.push(error.message))

async function openOpening() {
  await page.waitForFunction(() => [...document.querySelectorAll('button')]
    .some(button => (button.textContent ?? '').includes('P7b 嘉靖二年·沛县'))
    || Boolean(document.querySelector('[aria-label="检阅正式开局卷"]')), null, { timeout: 30000 })
  const direct = page.getByRole('button', { name: 'P7b 嘉靖二年·沛县 · 正式开局', exact: true })
  if (await direct.count()) {
    await direct.click()
  } else {
    const review = page.getByRole('button', { name: '检阅正式开局卷', exact: true })
    if (await review.count()) await review.first().click()
    else {
      await page.locator('.goal-seal').click()
      await page.locator('.save-folio').waitFor({ state: 'visible' })
      await page.locator('.save-folio-head').click()
      await page.locator('.save-folio-formal').waitFor({ state: 'visible' })
      await page.locator('.save-folio-formal').getByRole('button', { name: /检阅正式开局卷|P7b 嘉靖二年·沛县/ }).click()
    }
  }
  await page.locator('.p7b-opening-paper').waitFor({ state: 'visible', timeout: 30000 })
}

async function advanceTo(day, period) {
  for (let guard = 0; guard < 12; guard += 1) {
    const current = await page.locator('.p7b-opening-receipt').getAttribute('data-world-day')
    const currentPeriod = await page.locator('.p7b-opening-receipt').getAttribute('data-world-period')
    if (Number(current) === day && currentPeriod === period) return
    await page.locator('[data-advance="true"]').click()
    await page.waitForFunction(previous => {
      const receipt = document.querySelector('.p7b-opening-receipt')
      return Number(receipt?.getAttribute('data-world-day')) !== previous.day
        || receipt?.getAttribute('data-world-period') !== previous.period
    }, { day: Number(current), period: currentPeriod }, { timeout: 25000 })
  }
  throw new Error(`world time did not reach ${day}/${period}`)
}

async function leaveOpening() {
  await page.locator('.p7b-opening-paper footer .primary-button').click()
  await page.locator('.p7b-opening-paper').waitFor({ state: 'detached' })
}

async function leaveOpeningToAffairs() {
  await leaveOpening()
  const prologueBack = await page.locator('.prologue').isVisible().catch(() => false)
  if (prologueBack) {
    await page.waitForFunction(() => document.activeElement?.getAttribute('data-formal-entry') === 'prologue', null, { timeout: 8000 })
    await page.locator('.goal-card').first().click()
    await page.locator('.start-button').click()
    await page.locator('.prologue').waitFor({ state: 'detached' })
    await page.locator('.today-aside').waitFor({ state: 'visible' })
  }
  await page.locator('.main-nav .nav-items button').filter({ hasText: '事务' }).click()
  const line = page.locator('.affairs-side [data-formal-exam]')
  await line.waitFor({ state: 'visible', timeout: 12000 })
  return line
}

async function examRows(worldId) {
  return page.evaluate(async id => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('guanyuan-w6-runtime', 1)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error ?? new Error('indexeddb-open-failed'))
    })
    const rows = await new Promise((resolve, reject) => {
      const request = db.transaction('worldEvents', 'readonly').objectStore('worldEvents').index('worldId').getAll(id)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error ?? new Error('indexeddb-read-failed'))
    })
    db.close()
    return rows.sort((left, right) => left.seq - right.seq).map(row => row.event)
  }, worldId)
}

try {
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.evaluate(() => localStorage.setItem('guanyuan.save.v1', 'exam-ui-sentinel'))
  await page.reload({ waitUntil: 'domcontentloaded' })
  await openOpening()
  await page.locator('#p7b-player-name').fill('陈生')
  await page.getByRole('button', { name: '建立正式开局卷' }).click()
  const receipt = page.locator('.p7b-opening-receipt')
  await receipt.waitFor({ state: 'visible', timeout: 30000 })
  const worldId = await receipt.getAttribute('data-world-id')
  assert(Boolean(worldId), '正式回执缺 data-world-id')
  const chain = page.locator('.p7b-exam-chain')
  await chain.waitFor({ state: 'visible' })
  assert(await chain.getAttribute('data-exam-stage') === 'idle', '新卷科举 stage 应为 idle')

  await chain.locator('[data-exam-action="register"]').click()
  await page.waitForFunction(() => document.querySelector('.p7b-exam-chain')?.getAttribute('data-exam-stage') === 'registered', null, { timeout: 25000 })
  await page.waitForFunction(() => document.activeElement?.getAttribute('data-exam-result') === 'registration', null, { timeout: 5000 })
  await chain.locator('[data-exam-action="sit"]').click()
  await page.waitForFunction(() => document.querySelector('.p7b-exam-chain')?.getAttribute('data-exam-stage') === 'awaiting-result', null, { timeout: 25000 })
  await page.waitForFunction(() => document.activeElement?.getAttribute('data-exam-result') === 'outcome', null, { timeout: 5000 })
  assert(await chain.getAttribute('data-exam-result-ready') === 'false'
    && await chain.locator('[data-exam-action="publish"]').count() === 0,
  '未到 resultAvailableAt 却出现放榜入口')
  await advanceTo(2, '晨')
  await page.waitForFunction(() => document.querySelector('.p7b-exam-chain')?.getAttribute('data-exam-result-ready') === 'true', null, { timeout: 25000 })
  await chain.locator('[data-exam-action="publish"]').click()
  await page.waitForFunction(() => document.querySelector('.p7b-exam-chain')?.getAttribute('data-exam-stage') === 'candidate', null, { timeout: 25000 })
  await page.waitForFunction(() => document.activeElement?.getAttribute('data-exam-result') === 'outcome', null, { timeout: 5000 })
  assert(await chain.getAttribute('data-exam-outcome') === 'passed', '放榜 outcome 应为 passed')
  assert(flat(await chain.innerText()).includes('已放榜 · 候补候选'), '中举后未显示候补候选')
  assert(await chain.locator('[data-exam-action]').count() === 0, '放榜后仍显示可执行动作')

  await page.locator('[data-opening-section="documents"]').scrollIntoViewIfNeeded()
  const navVisible = await page.evaluate(() => {
    const nav = document.querySelector('.p7b-section-nav')
    const head = document.querySelector('.p7b-opening-head')
    const rect = nav?.getBoundingClientRect()
    const headRect = head?.getBoundingClientRect()
    return Boolean(rect && headRect) && rect.top >= headRect.bottom - 1 && rect.bottom <= innerHeight
  })
  assert(navVisible, '滚到文书段后卷内目录未留在卷头下方，无法随时跳段')

  await page.setViewportSize({ width: 720, height: 500 })
  await page.getByRole('button', { name: '科举', exact: true }).click()
  await page.waitForTimeout(700)
  const lowHeight = await page.evaluate(() => {
    const paper = document.querySelector('.p7b-opening-paper').getBoundingClientRect()
    const close = document.querySelector('.p7b-opening-head button[aria-label="收起正式开局卷"]').getBoundingClientRect()
    const chrome = document.querySelector('.p7b-opening-head').getBoundingClientRect().height
      + document.querySelector('.p7b-section-nav').getBoundingClientRect().height
    return { paperTop: paper.top, paperBottom: paper.bottom, closeTop: close.top, closeBottom: close.bottom, chrome }
  })
  assert(lowHeight.paperTop >= -1 && lowHeight.paperBottom <= 477
    && lowHeight.closeTop >= 0 && lowHeight.closeBottom <= 500
    && lowHeight.chrome <= 120, `720×500 矮视口卷体位移、离开钮不可见或阅读区被过度占用: ${JSON.stringify(lowHeight)}`)
  await page.setViewportSize({ width: 1440, height: 1000 })

  // 真实路径 A：放榜后离开开局卷，事务盘应能直接看到同一候补结果并回到本卷。
  const examLine = await leaveOpeningToAffairs()
  assert(await examLine.getAttribute('data-exam-stage') === 'candidate'
    && await examLine.getAttribute('data-exam-outcome') === 'passed',
  `事务盘科举阶段/结果与账本不一致: ${await examLine.getAttribute('data-exam-stage')}/${await examLine.getAttribute('data-exam-outcome')}`)
  assert(flat(await examLine.innerText()).includes('候补候选')
    && flat(await examLine.innerText()).includes('候补不是官职或授权'),
  `事务盘候补摘要缺结果或边界: ${flat(await examLine.innerText())}`)
  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: 1000 })
    const geometry = await examLine.evaluate(node => ({ scroll: node.scrollWidth, client: node.clientWidth }))
    assert(geometry.scroll <= geometry.client + 1, `${width}px 事务盘科举线横向溢出: ${geometry.scroll}/${geometry.client}`)
    await page.locator('.affairs-side').screenshot({ path: `${out}/${width}-affairs-exam.png` })
  }
  await page.setViewportSize({ width: 1440, height: 1000 })
  await examLine.click()
  await page.locator('.p7b-opening-paper').waitFor({ state: 'visible', timeout: 30000 })
  await page.waitForFunction(() => document.querySelector('.p7b-exam-chain')?.getAttribute('data-exam-stage') === 'candidate')
  await page.waitForFunction(() => document.activeElement?.getAttribute('data-return-target') === 'exam', null, { timeout: 5000 })

  const rows = await examRows(worldId)
  const exam = rows.filter(event => event.kind.startsWith('exam.'))
  assert(rows.length === 9 && exam.length === 3
    && exam.map(event => event.kind).join(',') === 'exam.registration.submitted,exam.sat,exam.result.published'
    && exam.map(event => event.source).join(',') === 'player-command,player-command,rule'
    && exam.every(event => event.registryVersion === '1.7.0' && event.schemaVersion === 1)
    && exam[0].payload.registeredAt.day === 1
    && exam[1].payload.resultAvailableAt.day === 2
    && exam[2].payload.publishedAt.day === 2
    && exam[2].requestWorldTime.day === 2,
  `科举三事件 envelope/顺序/来源/时点不符: ${JSON.stringify(exam)}`)
  assert(!rows.some(event => ['identity.assignment.added', 'authorization.granted', 'relation.created', 'goal.created', 'player.goal.chosen'].includes(event.kind)),
    '科举链越权写入身份/授权/关系/Goal')
  assert(rows.filter(event => event.kind === 'world.time.advanced').length === 4,
    '候榜未复用既有逐时段走时，或额外推进了世界时')
  const worldTime = await receipt.getAttribute('data-world-day')
  assert(worldTime === '2', '放榜回执未停在可查时点')

  await page.reload({ waitUntil: 'domcontentloaded' })
  await openOpening()
  const reopened = page.locator('.p7b-exam-chain')
  await reopened.waitFor({ state: 'visible', timeout: 30000 })
  assert(await reopened.getAttribute('data-exam-stage') === 'candidate'
    && flat(await reopened.innerText()).includes('已放榜 · 候补候选')
    && await reopened.locator('[data-exam-action]').count() === 0
    && await page.evaluate(() => document.activeElement?.getAttribute?.('data-exam-result') !== 'outcome'
      && document.activeElement?.getAttribute?.('data-return-target') !== 'exam'),
  '刷新后科举结果未从同一账本恢复，或普通重开抢走焦点')
  assert((await examRows(worldId)).length === 9, '刷新或重开追加了事件')

  // 真实路径 B：整页重开后不进开局卷，也能从事务盘读回同一放榜投影。
  await leaveOpening()
  await page.reload({ waitUntil: 'domcontentloaded' })
  const prologueRestored = await page.locator('.prologue').waitFor({ state: 'visible', timeout: 6000 }).then(() => true).catch(() => false)
  if (prologueRestored) {
    await page.locator('.goal-card').first().click()
    await page.locator('.start-button').click()
    await page.locator('.prologue').waitFor({ state: 'detached' })
  } else {
    await page.locator('.today-aside').waitFor({ state: 'visible' })
  }
  await page.locator('.main-nav .nav-items button').filter({ hasText: '事务' }).click()
  const reopenedLine = page.locator('.affairs-side [data-formal-exam]')
  await reopenedLine.waitFor({ state: 'visible', timeout: 12000 })
  assert(await reopenedLine.getAttribute('data-exam-stage') === 'candidate'
    && flat(await reopenedLine.innerText()).includes('放榜 seq 9'),
  '整页重开后事务盘未从账本恢复科举结果')
  assert((await examRows(worldId)).length === 9, '事务盘恢复或回跳追加了事件')

  await reopenedLine.click()
  await page.locator('.p7b-opening-paper').waitFor({ state: 'visible', timeout: 30000 })
  await page.waitForFunction(() => document.querySelector('.p7b-exam-chain')?.getAttribute('data-exam-stage') === 'candidate')

  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: 1000 })
    await reopened.scrollIntoViewIfNeeded()
    const geometry = await reopened.evaluate(node => {
      const paper = node.closest('.p7b-opening-paper')
      return {
        chain: node.scrollWidth <= node.clientWidth + 1,
        paper: paper.scrollWidth <= paper.clientWidth + 1,
        page: document.documentElement.scrollWidth <= window.innerWidth + 1,
      }
    })
    assert(geometry.chain && geometry.paper && geometry.page, `${width}px 科举纸横向溢出: ${JSON.stringify(geometry)}`)
    await reopened.screenshot({ path: `${out}/${width}-exam-chain.png` })
  }
  const sentinel = await page.evaluate(() => localStorage.getItem('guanyuan.save.v1'))
  assert(sentinel === 'exam-ui-sentinel', `guanyuan.save.v1 被改写: ${sentinel}`)

  // 第二世界：真实走时越过截止点。报名仍按已裁规则允许，但不能再应考。
  await context.close()
  context = await browser.newContext({ viewport: { width: 720, height: 500 }, reducedMotion: 'reduce' })
  page = await context.newPage()
  page.on('pageerror', error => pageErrors.push(error.message))
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.evaluate(() => localStorage.setItem('guanyuan.save.v1', 'exam-ui-sentinel'))
  await page.reload({ waitUntil: 'domcontentloaded' })
  await openOpening()
  await page.locator('#p7b-player-name').fill('陈失期')
  await page.getByRole('button', { name: '建立正式开局卷' }).click()
  const lateReceipt = page.locator('.p7b-opening-receipt')
  await lateReceipt.waitFor({ state: 'visible', timeout: 30000 })
  await page.setViewportSize({ width: 720, height: 500 })
  await page.getByRole('button', { name: '科举', exact: true }).click()
  await page.waitForTimeout(700)
  const freshLowHeight = await page.evaluate(() => {
    const backdrop = document.querySelector('.p7b-opening-backdrop')
    const paper = document.querySelector('.p7b-opening-paper').getBoundingClientRect()
    const close = document.querySelector('.p7b-opening-head button[aria-label="收起正式开局卷"]').getBoundingClientRect()
    return { backdropScrollTop: backdrop.scrollTop, paperTop: paper.top, closeTop: close.top, closeBottom: close.bottom }
  })
  assert(freshLowHeight.backdropScrollTop === 0 && freshLowHeight.paperTop >= -1
    && freshLowHeight.closeTop >= 0 && freshLowHeight.closeBottom <= 500,
  `720×500 新卷跳段后外层滚动推走卷头: ${JSON.stringify(freshLowHeight)}`)
  await page.setViewportSize({ width: 1440, height: 1000 })
  const lateWorldId = await lateReceipt.getAttribute('data-world-id')
  const lateChain = page.locator('.p7b-exam-chain')
  await lateChain.locator('[data-exam-action="register"]').waitFor({ state: 'visible' })
  assert((await lateChain.locator('.p7b-exam-deadline').innerText()).includes('截止'),
    '报名前未显示应考截止说明')
  await advanceTo(1, '夜')
  assert(await lateChain.locator('[data-exam-action="sit"]').count() === 0
    && await lateChain.locator('[data-exam-action="register"]').count() === 1,
  '第 1 日夜截止当时不应提前关闭报名；未报名阶段本来就不显示应考按钮')
  await advanceTo(2, '晨')
  assert(await lateChain.getAttribute('data-exam-sitting-closed') === 'true'
    && (await lateChain.locator('[data-exam-action="register"]').count()) === 1
    && (await lateChain.locator('.p7b-exam-deadline').innerText()).includes('仍可报名留痕'),
  '逾期未报名的截止说明或报名入口不符')
  const beforeLateRegister = (await examRows(lateWorldId)).length
  await lateChain.locator('[data-exam-action="register"]').click()
  await page.waitForFunction(() => document.querySelector('.p7b-exam-chain')?.getAttribute('data-exam-stage') === 'registered')
  assert(await lateChain.locator('[data-exam-action="sit"]').count() === 0
    && await lateChain.locator('[data-exam-action="sit-closed"]').isDisabled()
    && (await lateChain.locator('.p7b-exam-deadline').innerText()).includes('不能再应考'),
  '逾期报名后仍显示有效应考动作，或没有明确截止状态')
  const beforeBlockedSit = (await examRows(lateWorldId)).length
  const blockedSit = await page.evaluate(async () => {
    const { sitP7bExam } = await import('/src/game/p7b-opening.ts')
    return sitP7bExam()
  })
  assert(blockedSit.status === 'blocked' && blockedSit.reason.includes('deadline-passed'),
    `逾期应用层直调未在提交前拒绝: ${JSON.stringify(blockedSit)}`)
  assert((await examRows(lateWorldId)).length === beforeBlockedSit
    && beforeBlockedSit === beforeLateRegister + 1
    && !(await examRows(lateWorldId)).some(event => event.kind === 'exam.sat'),
  '逾期报名或被拒绝的应考额外写入事件')

  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: 1000 })
    await lateChain.scrollIntoViewIfNeeded()
    const geometry = await lateChain.evaluate(node => {
      const paper = node.closest('.p7b-opening-paper')
      const notice = node.querySelector('.p7b-exam-deadline')
      return {
        chain: node.scrollWidth <= node.clientWidth + 1,
        paper: paper.scrollWidth <= paper.clientWidth + 1,
        page: document.documentElement.scrollWidth <= window.innerWidth + 1,
        notice: notice ? notice.getBoundingClientRect().height > 0 : false,
      }
    })
    assert(geometry.chain && geometry.paper && geometry.page && geometry.notice,
      `${width}px 逾期科举纸或截止说明不可见/横向溢出: ${JSON.stringify(geometry)}`)
    await lateChain.screenshot({ path: `${out}/${width}-exam-deadline.png` })
  }
  assert(pageErrors.length === 0, `浏览器运行时异常: ${pageErrors.join('; ')}`)
  console.log(`P7b exam UI contract: passed (passed chain + late-registered closed deadline; world=${worldId.slice(-8)})`)
} finally {
  await context.close()
  await browser.close()
}
