import { chromium } from 'playwright'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5515'
const browser = await chromium.launch({ headless: true })
const assert = (condition, message) => { if (!condition) throw new Error(message) }

const CANONICAL_FRESH = '到任伊始 河工未固'

async function enterFreshToday(page) {
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.evaluate(() => {
    localStorage.clear()
    return new Promise(resolve => {
      const request = indexedDB.deleteDatabase('guanyuan-world-saves')
      request.onsuccess = request.onerror = request.onblocked = () => resolve(true)
    })
  })
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.locator('.main-nav').waitFor({ state: 'visible' })
  await page.locator('.goal-card').first().click()
  await page.locator('button:has-text("以此立志，进入第一日")').click()
  await page.locator('.main-nav').waitFor({ state: 'visible' })
}

async function domainChecks(page) {
  return page.evaluate(async () => {
    const { deriveOfficialCitation } = await import('/src/game/official-citation.ts')
    const plan = { day: 2, period: '晨', leaderName: '主簿', material: 3, labor: 20, guarantee: true }
    const fresh = { outcome: null, plan: null, officialActions: [] }
    const before = JSON.stringify(fresh)
    const out = {
      fresh: deriveOfficialCitation(fresh),
      plan: deriveOfficialCitation({ ...fresh, plan }),
      commissioner: deriveOfficialCitation({ ...fresh, plan, officialActions: ['commissioner'] }),
      helong: deriveOfficialCitation({ ...fresh, outcome: { grade: '合龙' } }),
      heshi: deriveOfficialCitation({ ...fresh, outcome: { grade: '合式' } }),
      other: deriveOfficialCitation({ ...fresh, outcome: { grade: '溃口' } }),
      frozen: JSON.stringify(fresh) === before,
      idempotent: deriveOfficialCitation(fresh) === deriveOfficialCitation(fresh),
    }
    return out
  })
}

// 真实路径 A：新局第一日 → 事务 → 上宪来文 → 拟考语入卷，读官评纸入卷行。
async function runOfficialPaper() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  const page = await context.newPage()
  try {
    await enterFreshToday(page)
    const domain = await domainChecks(page)
    assert(domain.fresh === '到任伊始 河工未固', `domain fresh fallback drifted: ${domain.fresh}`)
    assert(domain.plan === '办事勤勉 调度未纯', `domain plan branch drifted: ${domain.plan}`)
    assert(domain.commissioner === '才具开展 河工尚能集事', `domain commissioner branch drifted: ${domain.commissioner}`)
    assert(domain.helong === '才具开展 河工尚能集事', `domain 合龙 branch drifted: ${domain.helong}`)
    assert(domain.heshi === '办事勤勉 调度未纯', `domain 合式 branch drifted: ${domain.heshi}`)
    assert(domain.other === '抢护未固 担当与工法俱须再议', `domain other grade branch drifted: ${domain.other}`)
    assert(domain.frozen && domain.idempotent, 'deriveOfficialCitation wrote state or is not idempotent')

    await page.locator('.main-nav button:has-text("事务")').click()
    await page.locator('.thread-list button:has-text("上宪来文")').waitFor({ state: 'visible' })
    await page.locator('.thread-list button:has-text("上宪来文")').click()
    await page.locator('.review-paper [data-action-id="citation"]').waitFor({ state: 'visible' })
    await page.locator('[data-action-id="citation"]').click()
    await page.locator('.action-card header h3').filter({ hasText: '考语' }).waitFor({ state: 'visible' })
    await page.locator('.action-run').click()
    await page.locator('.review-paper[data-reply-state="archived"] .action-archive-seal').waitFor({ state: 'visible' })
    const line = (await page.locator('.citation-line').innerText()).trim()
    assert(line === `考语 · ${CANONICAL_FRESH}`, `official paper archived citation drifted: ${line}`)

    await page.evaluate(() => localStorage.setItem('guanyuan.save.v1', 'official-citation-sentinel'))
    const sentinel = await page.evaluate(() => localStorage.getItem('guanyuan.save.v1'))
    assert(sentinel === 'official-citation-sentinel', 'legacy save sentinel changed on official path')
    return { line, domain }
  } finally {
    await context.close()
  }
}

// 真实路径 B：新局第一日 → 自我履历 → 入卷 → 章末考语纸，读两句考语（考语页与志向对账页）。
async function runChapterPaper() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  const page = await context.newPage()
  try {
    await enterFreshToday(page)
    await page.locator('.nav-profile').click()
    await page.locator('.profile-folio').waitFor({ state: 'visible' })
    await page.locator('.profile-accum-group').filter({ hasText: '入卷' }).click()
    await page.locator('.career-record').waitFor({ state: 'visible' })
    const verdict = (await page.locator('.citation-verdict blockquote').innerText()).trim()
    assert(verdict === `“${CANONICAL_FRESH}”`, `chapter citation sheet drifted: ${verdict}`)

    await page.locator('#career-tab-reckoning').click()
    const closing = (await page.locator('.closing-citation').innerText()).trim()
    assert(closing === `考语 · ${CANONICAL_FRESH}`, `chapter closing citation drifted: ${closing}`)

    const sizes = {}
    for (const width of [1440, 720, 512]) {
      await page.setViewportSize({ width, height: 1000 })
      await page.waitForTimeout(220)
      sizes[width] = await page.evaluate(() => {
        const box = selector => {
          const el = document.querySelector(selector)
          return el ? { scroll: el.scrollWidth, client: el.clientWidth } : null
        }
        return {
          doc: { scroll: document.documentElement.scrollWidth, inner: window.innerWidth },
          record: box('.career-record'),
          closing: box('.closing-citation'),
        }
      })
      const measure = sizes[width]
      assert(measure.doc.scroll <= measure.doc.inner + 1, `chapter@${width}: page overflows horizontally`)
      for (const [name, box] of Object.entries({ record: measure.record, closing: measure.closing })) {
        assert(box && box.scroll <= box.client + 1, `chapter@${width}: ${name} overflows (${box?.scroll} > ${box?.client})`)
      }
    }

    await page.evaluate(() => localStorage.setItem('guanyuan.save.v1', 'official-citation-sentinel'))
    const sentinel = await page.evaluate(() => localStorage.getItem('guanyuan.save.v1'))
    assert(sentinel === 'official-citation-sentinel', 'legacy save sentinel changed on chapter path')
    return { verdict, closing, sizes }
  } finally {
    await context.close()
  }
}

try {
  const official = await runOfficialPaper()
  const chapter = await runChapterPaper()
  console.log(JSON.stringify({
    ok: true,
    canonicalFresh: CANONICAL_FRESH,
    official: official.line,
    chapter: { verdict: chapter.verdict, closing: chapter.closing },
    domain: official.domain,
  }, null, 2))
} finally {
  await browser.close()
}
