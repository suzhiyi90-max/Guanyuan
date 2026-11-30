import { chromium } from 'playwright'
import { mkdirSync, readFileSync } from 'node:fs'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5199'
const out = process.env.P7A_RECOVERY_OUT ?? `${process.env.TEMP ?? '/tmp'}/guanyuan-p7a-save-recovery`
const storageKey = 'guanyuan.exam-preview.v1'
const corruptRaw = '{"seq":1,"kind":"preview.started","payload":'
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })

const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}

const openPreview = async () => {
  await page.getByRole('button', { name: 'P7a 科举空白开局 · provisional' }).click()
  await page.locator('.exam-preview-paper').waitFor({ state: 'visible' })
}

try {
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.evaluate(({ key, raw }) => localStorage.setItem(key, raw), { key: storageKey, raw: corruptRaw })
  await page.reload({ waitUntil: 'domcontentloaded' })
  await openPreview()
  await page.locator('.exam-recovery').waitFor({ state: 'visible' })
  await page.waitForFunction(() => document.activeElement?.id === 'exam-recovery-title')
  assert(await page.locator('.exam-preview-layout').count() === 0, 'corrupt preview silently rendered the normal empty state')
  assert((await page.evaluate(key => localStorage.getItem(key), storageKey)) === corruptRaw, 'corrupt preview was overwritten before recovery')
  assert((await page.locator('.exam-recovery-facts').innerText()).includes('未触碰'), 'recovery screen does not preserve the formal save boundary')

  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 900 })
    await page.locator('.exam-recovery').scrollIntoViewIfNeeded()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    assert(!overflow, `recovery horizontal overflow at ${width}px`)
    await page.screenshot({ path: `${out}/p7a-recovery-${width}.png`, fullPage: true })
  }
  await page.setViewportSize({ width: 1440, height: 1000 })

  const corruptDownloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出坏档' }).click()
  const corruptDownload = await corruptDownloadPromise
  const corruptDownloadPath = await corruptDownload.path()
  assert(corruptDownloadPath && readFileSync(corruptDownloadPath, 'utf8') === corruptRaw, 'corrupt preview export did not preserve the original raw file')
  assert((await page.evaluate(key => localStorage.getItem(key), storageKey)) === corruptRaw, 'exporting the corrupt preview changed local storage')

  await page.getByRole('button', { name: '保留坏档并重开' }).click()
  await page.getByRole('button', { name: '确认重开' }).click()
  await page.locator('.exam-preview-layout').waitFor({ state: 'visible' })
  assert((await page.evaluate(key => localStorage.getItem(key), storageKey)) === null, 'confirmed recovery did not clear the corrupt local preview')
  assert((await page.locator('.exam-empty-relations').innerText()).includes('0 条预置关系'), 'recovery did not open a clean preview')

  const portableRaw = await page.evaluate(async () => {
    const { dispatchExamCommand } = await import('/src/game/imperial-exam-preview.ts')
    const { createExamPreviewEnvelope, serializeExamPreviewEnvelope } = await import('/src/game/imperial-exam-portable.ts')
    const events = dispatchExamCommand([], { kind: 'preview.started' }).events
    return serializeExamPreviewEnvelope(await createExamPreviewEnvelope(events, '2026-11-30T00:00:00.000Z'))
  })

  await page.evaluate(({ key, raw }) => localStorage.setItem(key, raw), { key: storageKey, raw: corruptRaw })
  await page.reload({ waitUntil: 'domcontentloaded' })
  await openPreview()
  await page.locator('.exam-recovery').waitFor({ state: 'visible' })
  await page.locator('input[type="file"]').setInputFiles({ name: 'valid-preview.json', mimeType: 'application/json', buffer: Buffer.from(portableRaw) })
  await page.locator('.exam-recovery .exam-import-preview').waitFor({ state: 'visible' })
  assert((await page.locator('.exam-recovery .exam-import-preview').innerText()).includes('预检通过 · 尚未写入'), 'valid portable recovery preflight missing')
  assert((await page.evaluate(key => localStorage.getItem(key), storageKey)) === corruptRaw, 'portable recovery overwrote the corrupt preview before confirmation')
  await page.getByRole('button', { name: '确认导入并替换坏档' }).click()
  await page.locator('.exam-preview-layout').waitFor({ state: 'visible' })
  assert((await page.locator('.exam-stage').innerText()).includes('先备笔墨与盘缠。'), 'portable recovery did not restore the imported preview')
  const restoredRaw = await page.evaluate(key => localStorage.getItem(key), storageKey)
  assert(restoredRaw && JSON.parse(restoredRaw).length === 1 && JSON.parse(restoredRaw)[0].kind === 'preview.started', 'portable recovery did not persist the validated event stream')

  console.log('P7a corrupt save recovery contract PASS')
} finally {
  await browser.close()
}
