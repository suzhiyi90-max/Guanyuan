import { chromium } from 'playwright'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5603'
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' })
const errors = []
page.on('pageerror', error => errors.push(error.message))
const assert = (condition, message) => { if (!condition) throw new Error(message) }

try {
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.locator('.goal-card').first().waitFor({ state: 'visible' })
  await page.locator('.goal-card').first().click()
  await page.locator('.start-button').click()
  await page.locator('.prologue').waitFor({ state: 'detached', timeout: 30000 })
  const trigger = page.getByRole('button', { name: /与林绍棠接谈/ }).first()
  await trigger.click()
  const dialog = page.locator('.parley-paper')
  await dialog.waitFor({ state: 'visible' })
  const ask = dialog.locator('.parley-ask')
  assert(await ask.isEnabled(), '首次问询前主按钮应可用')
  await ask.click()
  await page.waitForFunction(() => document.querySelector('.parley-ask')?.getAttribute('aria-disabled') === 'true', null, { timeout: 5000 })
  const askedLabel = (await ask.innerText()).replace(/\s+/g, ' ')
  assert(askedLabel.includes('已正式问过'), `首次问询后缺少持久已问文案: ${askedLabel}`)
  assert(await ask.evaluate(button => document.activeElement === button), '问询成功后焦点不应因禁用落到 body')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(100)
  assert(!(await page.locator('body').innerText()).includes('重复口供'), '已问按钮再次激活不应发出重复问询')
  await dialog.getByRole('button', { name: '合上', exact: true }).click()
  await dialog.waitFor({ state: 'detached' })
  await trigger.click()
  const reopened = page.locator('.parley-paper')
  await reopened.waitFor({ state: 'visible' })
  assert(await reopened.locator('.parley-ask').getAttribute('aria-disabled') === 'true', '关闭重开后已问状态应保持且不可重复空点')
  await page.setViewportSize({ width: 512, height: 1000 })
  const layout = await reopened.evaluate(() => {
    const paper = document.querySelector('.parley-paper').getBoundingClientRect()
    const actions = document.querySelector('.parley-foot-actions').getBoundingClientRect()
    return { left: paper.left, right: paper.right, actionsRight: actions.right, viewport: innerWidth, overflow: document.documentElement.scrollWidth > innerWidth + 1 }
  })
  assert(layout.left >= 0 && layout.right <= 513 && layout.actionsRight <= 513 && !layout.overflow, `512px 已问底部操作溢出: ${JSON.stringify(layout)}`)
  const claimLookup = reopened.getByRole('button', { name: /从情报台账查/ })
  assert(await claimLookup.count() === 1, '已问接谈纸应提供人物说法回查入口')
  await claimLookup.click()
  const claimCard = page.locator('.claim-card[data-claim-id="P-002"]')
  await claimCard.waitFor({ state: 'visible' })
  assert(await claimCard.evaluate(card => document.activeElement === card), '情报台账应精确聚焦 P-002 人物说法卡')
  await page.locator('.intelligence-drawer .drawer-return-slip').click()
  await page.locator('.intelligence-drawer').waitFor({ state: 'detached' })
  await trigger.click()
  await page.locator('.parley-paper').waitFor({ state: 'visible' })
  await page.getByRole('button', { name: '合上', exact: true }).last().click()
  await trigger.click()
  await page.locator('.parley-paper').waitFor({ state: 'visible' })
  await page.getByRole('button', { name: '看人物卷' }).click()
  await page.waitForTimeout(500)
  const personOpened = await page.evaluate(() => ({
    text: document.body.innerText.includes('林绍棠'),
    close: [...document.querySelectorAll('button')].some(button => button.offsetParent && /合上人物|返回人物|关闭人物/.test(button.getAttribute('aria-label') || button.textContent)),
    overlays: [...document.querySelectorAll('[role="dialog"]')].filter(node => node.offsetParent).map(node => node.className),
  }))
  assert(personOpened.close || personOpened.overlays.some(name => /person|profile|archive/i.test(name)), `已问状态禁用主按钮不应阻断人物卷入口: ${JSON.stringify(personOpened)}`)
  // 关闭人物抽屉后焦点应归还底下仍开着的接谈纸，不得落到 body（嵌套叠层焦点归还）
  const personClose = page.locator('.person-drawer button[aria-label^="关闭"]').first()
  assert(await personClose.count() === 1, `人物卷应有关闭钮: ${JSON.stringify(personOpened)}`)
  await personClose.click()
  await page.locator('.person-drawer').waitFor({ state: 'detached', timeout: 5000 })
  const focusAfterClose = await page.evaluate(() => {
    const parley = document.querySelector('.parley-paper')
    const ae = document.activeElement
    return { inParley: !!parley && parley.contains(ae), isBody: ae === document.body, tag: ae?.tagName, cls: (ae?.className || '').toString().slice(0, 30) }
  })
  assert(focusAfterClose.inParley && !focusAfterClose.isBody, `关闭人物卷后焦点应归还接谈纸: ${JSON.stringify(focusAfterClose)}`)
  assert(errors.length === 0, `页面运行错误: ${errors.join(' | ')}`)
  console.log('Parley asked-state contract: passed')
} finally {
  await browser.close()
}
