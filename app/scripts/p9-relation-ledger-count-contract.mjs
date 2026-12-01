import { chromium } from 'playwright'
import { mkdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5503'
const here = dirname(fileURLToPath(import.meta.url))
const out = process.env.P9RL_OUT ?? `${process.env.TEMP ?? '/tmp'}/guanyuan-p9-relation-ledger`
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ headless: true })
const shots = []
const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}
const flatten = text => text.replace(/\s+/g, ' ').trim()

/** 每个场景独立 browser context，隔离 IndexedDB，避免两次播种互相覆盖。 */
async function openLedger(choice, slug, viewport = { width: 1440, height: 1000 }) {
  const context = await browser.newContext({ viewport })
  const page = await context.newPage()
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.locator('.main-nav').waitFor({ state: 'visible' })
  await page.evaluate(async ({ choice, slug }) => {
    const { createPreviewRuntimeSession, dispatchPreviewRuntimeIntent } = await import('/src/game/runtime-orchestrator.ts')
    const { createIndexedDbSaveRepository } = await import('/src/persistence/indexeddb-save-repository.ts')
    const { savePreviewRuntimeSession } = await import('/src/persistence/runtime-save-orchestrator.ts')
    let session = createPreviewRuntimeSession(`world:p9-relation-${slug}`)
    const send = intent => {
      const result = dispatchPreviewRuntimeIntent(session, intent, `p9-relation-${session.requestSequence + 1}`)
      if (result.status === 'rejected') throw new Error(`seed-rejected:${intent.kind}:${result.reason}`)
      session = result.session
    }
    send({ kind: 'goal.selected', payload: { goalId: 'network' } })
    if (choice) {
      send({ kind: 'river.probed', payload: {} })
      send({ kind: 'records.audited', payload: {} })
      send({ kind: 'person.asked', payload: { personId: 'liangshang' } })
      send({ kind: 'banquet.choice', payload: { choice } })
    }
    const repository = createIndexedDbSaveRepository()
    const saved = await savePreviewRuntimeSession(session, repository)
    repository.close?.()
    if (saved.status !== 'saved') throw new Error(`save-rejected:${saved.issue}`)
  }, { choice, slug })
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.locator('.main-nav').waitFor({ state: 'visible' })
  await page.locator('.main-nav').getByRole('button', { name: /^人情/ }).click()
  await page.locator('.people-debt-button').click()
  await page.locator('.debt-folio').waitFor({ state: 'visible' })
  const columns = await page.evaluate(() => Array.from(document.querySelectorAll('.debt-column')).map(column => ({
    kind: column.className.replace('debt-column is-', ''),
    header: Number(column.querySelector('header em')?.textContent ?? 'nan'),
    headerLabel: column.querySelector('header em')?.getAttribute('aria-label') ?? '',
    entries: column.querySelectorAll('.debt-entry').length,
    dashes: column.querySelectorAll('.debt-entry header i u').length,
  })))
  const foot = flatten(await page.locator('.debt-foot').innerText())
  const giftHead = flatten(await page.locator('.debt-gift header').innerText())
  const giftEntries = await page.locator('.debt-gift > p:not(.is-empty)').count()
  return { context, page, columns, foot, giftHead, giftEntries }
}

try {
  // ① 真实路径 A：第 1 日未赴宴（礼簿空卷）——三栏栏头、明细标记、页脚合计必须同口径。
  const empty = await openLedger(null, 'empty')
  const emptyByKind = Object.fromEntries(empty.columns.map(column => [column.kind, column]))
  assert(empty.columns.length === 3, `人情簿应有 3 栏，实测 ${empty.columns.length}`)
  for (const column of empty.columns) {
    assert(column.header === column.dashes, `「${column.kind}」栏头 ${column.header} 与明细标记 ${column.dashes} 不一致`)
    assert(column.headerLabel.includes('笔名目'), `「${column.kind}」栏头缺少「笔名目」单位：${column.headerLabel}`)
  }
  const emptyTotal = empty.columns.reduce((sum, column) => sum + column.header, 0)
  assert(emptyTotal === 7, `空卷态三栏名目合计应为 7 笔，实测 ${emptyTotal}`)
  assert(empty.foot.startsWith('共 7 笔名目 · 礼簿 0 笔'), `空卷态页脚口径不符：${empty.foot}`)
  assert(empty.giftHead.includes('0 笔') && empty.giftEntries === 0, `空卷态礼簿应 0 笔且无条目：${empty.giftHead} / ${empty.giftEntries}`)
  assert(emptyByKind.hook.header === 3 && emptyByKind.hook.entries === 2, `把柄栏应为 2 人 3 笔，实测 ${emptyByKind.hook.entries} 人 ${emptyByKind.hook.header} 笔`)

  // 眼审：1440 / 512 两档，确认页脚变长后不溢出。
  for (const width of [1440, 512]) {
    const view = width === 1440 ? empty.page : (await openLedger(null, `shot-${width}`, { width: 512, height: 1000 })).page
    await view.screenshot({ path: `${out}/debt-${width}.png`, fullPage: false })
    shots.push(`${out}/debt-${width}.png`)
    const overflow = await view.evaluate(() => ({
      docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      footHeight: document.querySelector('.debt-foot')?.getBoundingClientRect().height ?? 0,
    }))
    assert(overflow.docOverflow <= 1, `${width}px 横向溢出 ${overflow.docOverflow}px`)
    assert(overflow.footHeight > 0 && overflow.footHeight < 120, `${width}px 页脚高度异常 ${overflow.footHeight}px`)
    if (width !== 1440) await view.context().close()
  }

  // ② 真实路径 B：赴宴后礼簿 1 笔——名目不变，礼簿分列计数，礼簿原文与 S-07 同源。
  const attend = await openLedger('attend', 'attend')
  assert(attend.foot.startsWith('共 7 笔名目 · 礼簿 1 笔'), `赴宴后页脚应分列礼簿 1 笔：${attend.foot}`)
  assert(attend.giftHead.includes('1 笔') && attend.giftEntries === 1, `赴宴后礼簿往来应 1 笔：${attend.giftHead} / ${attend.giftEntries}`)
  const attendTotal = attend.columns.reduce((sum, column) => sum + column.header, 0)
  assert(attendTotal === 7, `赴宴不改变名目合计，实测 ${attendTotal}`)
  const giftText = flatten(await attend.page.locator('.debt-gift > p').first().innerText())
  assert(giftText.includes('亲赴'), `礼簿原文应复述亲赴一笔：${giftText}`)

  // ③ 领域层：逐人累加实际笔数（同一人多笔按笔计），纯函数、不改入参。
  const domain = await empty.page.evaluate(async () => {
    const { countRelationEntries, relationLedgerFoot } = await import('/src/game/relation-ledger.ts')
    const { people } = await import('/src/data.ts')
    const fixture = [
      { tokens: { owesYou: 2, youOwe: 1, hook: 3 } },
      { tokens: { owesYou: 1, youOwe: 1, hook: 2 } },
      { tokens: { owesYou: 0, youOwe: 0, hook: 0 } },
    ]
    const snapshot = JSON.stringify(fixture)
    const summed = countRelationEntries(fixture)
    const live = countRelationEntries(people)
    return {
      summed,
      frozen: JSON.stringify(fixture) === snapshot,
      idempotent: JSON.stringify(countRelationEntries(fixture)) === JSON.stringify(summed),
      live,
      livePeople: people.length,
      foot: relationLedgerFoot(summed, 3),
      emptyFoot: relationLedgerFoot({ owed: 0, owe: 0, hook: 0, total: 0 }, 0),
    }
  })
  assert(domain.summed.owed === 3 && domain.summed.owe === 2 && domain.summed.hook === 5 && domain.summed.total === 10,
    `领域层应逐人累加为 3/2/5/10，实测 ${JSON.stringify(domain.summed)}`)
  assert(domain.frozen && domain.idempotent, '计数函数必须零写入且幂等')
  assert(domain.live.total === emptyTotal, `领域层合计 ${domain.live.total} 必须等于界面三栏合计 ${emptyTotal}`)
  assert(domain.livePeople > 0 && domain.live.owe > 0 && domain.live.hook > 0, `live 计数不应为空：${JSON.stringify(domain.live)}`)
  assert(domain.foot.includes('礼簿 3 笔') && domain.emptyFoot.startsWith('共 0 笔名目 · 礼簿 0 笔'), `页脚口径应分列礼簿：${domain.foot} / ${domain.emptyFoot}`)

  // ④ 源码单源：栏头不得退回「人数」口径（list.length），页脚不得再写死合计。
  const source = readFileSync(resolve(here, '../src/components/DebtLedger.tsx'), 'utf8')
  assert(!/<em>\{list\.length\}<\/em>/.test(source), '栏头计数退回了人数口径 list.length')
  assert(!/共 \{total\} 笔名目/.test(source), '页脚仍写死 total，未走单源分列')
  assert(/countRelationEntries\(people\)/.test(source), '人情簿未使用 relation-ledger 单源计数')

  await empty.context.close()
  await attend.context.close()
  console.log(JSON.stringify({ empty: { foot: empty.foot, columns: empty.columns }, attend: { foot: attend.foot, gift: giftText }, domain, shots }, null, 2))
  console.log('P9 relation-ledger count contract: PASS')
} finally {
  await browser.close()
}
