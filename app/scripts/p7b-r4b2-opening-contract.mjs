import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const base = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5530'
const out = process.env.P7B_OUT ?? `${process.env.TEMP ?? '/tmp'}/guanyuan-p7b-r4b2-opening`
mkdirSync(out, { recursive: true })
const assert = (condition, message) => { if (!condition) throw new Error(message) }
const flat = value => value.replace(/\s+/g, ' ').trim()

const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
const page = await context.newPage()
const pageErrors = []
page.on('pageerror', error => pageErrors.push(error.message))

async function openOpening() {
  const prologueEntry = page.getByRole('button', { name: 'P7b 嘉靖二年·沛县 · 正式开局', exact: true })
  if (await prologueEntry.count()) await prologueEntry.click()
  else await page.getByRole('button', { name: '检阅正式开局卷', exact: true }).click()
  await page.locator('#p7b-opening-title').waitFor({ state: 'visible' })
}

async function openAffairs() {
  await page.locator('.main-nav .nav-items button').filter({ hasText: '事务' }).click()
  const thread = page.locator('.affairs-side [data-formal-thread]')
  await thread.waitFor({ state: 'visible' })
  return thread
}

async function openSave() {
  await page.locator('.goal-seal').click()
  await page.locator('.save-folio').waitFor({ state: 'visible' })
  await page.locator('.save-folio-head').click()
  const formal = page.locator('.save-folio-formal')
  await formal.waitFor({ state: 'visible' })
  return formal
}

async function formalRows(worldId) {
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
  await page.evaluate(() => {
    localStorage.setItem('guanyuan.save.v1', 'legacy-sentinel')
    localStorage.setItem('guanyuan.exam-preview.v1', '[]')
  })
  await page.reload({ waitUntil: 'domcontentloaded' })

  // 通过真实 W6 命令与账本建立一卷合法预览和一卷无玩家预览；不注入 GameState。
  const fixture = await page.evaluate(async () => {
    const { IndexedDbWorldRuntime } = await import('/src/persistence/indexeddb-world-runtime.ts')
    const { startOwnerPlayerRuntime } = await import('/src/application/identity/owner-player-runtime-startup.ts')
    const { initializeWorldThroughPorts } = await import('/src/application/world/initialize.ts')
    const { brandedId } = await import('/src/domain/shared/ids.ts')
    const { field } = await import('/src/domain/shared/field.ts')
    const runtime = new IndexedDbWorldRuntime()
    const worldStartTime = Object.freeze({ day: 1, period: '晨' })
    const bootstrap = worldId => ({
      worldId,
      seed: 'r4b2-preview-source',
      scenarioPackId: 'scenario:r4b2-preview-source',
      rulesetVersion: 'ruleset:r4b2-preview-source',
      contentPackVersion: 'content:r4b2-preview-source',
      worldTime: worldStartTime,
      locationCode: 'preview-unset',
      roleSlots: Object.freeze([]),
      namePool: Object.freeze({ surnames: Object.freeze(['待']), givenNames: Object.freeze(['定']) }),
      historicalMinisters: Object.freeze([]),
    })
    const identity = { resolve: async () => 'owner:r4b2-preview-source' }
    const persons = {
      create: ({ worldId, displayName }) => {
        const prefix = `preview:${worldId}:player`
        return {
          id: brandedId(`person:${worldId}:preview-player`),
          displayName,
          birth: field.unknown,
          capability: brandedId(`${prefix}:capability`),
          stateDomains: {
            body: brandedId(`${prefix}:body`), mind: brandedId(`${prefix}:mind`),
            knowledge: brandedId(`${prefix}:knowledge`), goals: [],
            scheduleScope: brandedId(`${prefix}:schedule`), economy: brandedId(`${prefix}:economy`),
            location: brandedId(`${prefix}:location`),
          },
          history: brandedId(`${prefix}:history`),
        }
      },
    }
    const worldInitialization = {
      ensureInitialized: async ({ worldId, commands, queries }) => {
        const result = await initializeWorldThroughPorts(bootstrap(worldId), { commands, queries })
        return result.status === 'ready'
          ? { status: 'ready', worldId }
          : { status: result.status, worldId, reason: result.reason }
      },
    }
    const started = await startOwnerPlayerRuntime({
      identity,
      requestIds: { create: () => `req:r4b2-preview:${crypto.randomUUID()}` },
      clock: { current: async () => worldStartTime },
      persons,
      reservations: runtime,
      ledger: runtime,
      worldInitialization,
      authorizationPolicy: { schemaVersion: 'w6-command-authorization/1', policyId: 'policy:r4b2-preview', revision: '1', rules: [] },
    }, '沈预览')
    if (started.status !== 'ready') throw new Error(`preview fixture failed: ${started.reason}`)

    const emptyOwner = 'owner:r4b2-preview-empty'
    const reserved = await runtime.reserveWorld(emptyOwner, 'req:r4b2-preview-empty', worldStartTime)
    if (reserved.status !== 'reserved') throw new Error('empty preview reservation failed')
    const adapter = runtime.createWorldAdapter(reserved.reservation.worldId, worldStartTime)
    const initialized = await initializeWorldThroughPorts(bootstrap(reserved.reservation.worldId), adapter)
    if (initialized.status !== 'ready') throw new Error('empty preview initialization failed')
    return { previewWorldId: String(started.worldId), emptyWorldId: String(reserved.reservation.worldId) }
  })

  await openOpening()
  await page.locator('[data-opening-mode="preview"]').click()
  const select = page.locator('[data-preview-player-select]')
  await select.waitFor({ state: 'visible' })
  await page.waitForFunction(() => document.querySelectorAll('[data-preview-player-select] option').length === 1)
  assert(await select.inputValue() === fixture.previewWorldId, 'valid preview player was not selected')
  assert(!(await select.innerText()).includes(fixture.emptyWorldId), 'playerless preview became selectable')
  assert(await page.evaluate(() => localStorage.getItem('guanyuan:w6:local-owner:v1')) === null,
    'listing or switching source resolved an Owner before confirmation')

  const invalid = await page.evaluate(async emptyWorldId => {
    const { createP7bOpening } = await import('/src/game/p7b-opening.ts')
    return createP7bOpening({ mode: 'preview', previewWorldId: emptyWorldId, slug: 'player' })
  }, fixture.emptyWorldId)
  assert(invalid.status === 'rejected' && invalid.reason === 'p7b-preview-player-source-invalid',
    `invalid preview source was not rejected: ${JSON.stringify(invalid)}`)
  assert(await page.evaluate(() => localStorage.getItem('guanyuan:w6:local-owner:v1')) === null,
    'invalid source created an Owner')

  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: 900 })
    await page.locator('.p7b-opening-form').scrollIntoViewIfNeeded()
    const geometry = await page.locator('.p7b-opening-form').evaluate(element => ({
      overflow: element.scrollWidth > element.clientWidth + 1,
      pageOverflow: document.documentElement.scrollWidth > window.innerWidth,
    }))
    assert(!geometry.overflow && !geometry.pageOverflow, `opening source form overflow at ${width}`)
    await page.locator('.p7b-opening-paper').screenshot({ path: `${out}/r4b2-source-${width}.png` })
  }
  await page.setViewportSize({ width: 1440, height: 1000 })

  // 第一次只让绑定阶段失败；person.created 已入卷。恢复后不得重复导入或更换人物。
  await page.evaluate(async () => {
    const { IndexedDbWorldRuntime } = await import('/src/persistence/indexeddb-world-runtime.ts')
    const original = IndexedDbWorldRuntime.prototype.finalizeOwnerPersonBinding
    window.__r4b2OriginalFinalize = original
    window.__r4b2FailedOnce = false
    IndexedDbWorldRuntime.prototype.finalizeOwnerPersonBinding = async function (...args) {
      if (!window.__r4b2FailedOnce) {
        window.__r4b2FailedOnce = true
        throw new Error('r4b2-simulated-binding-interruption')
      }
      return original.apply(this, args)
    }
  })
  await page.getByRole('button', { name: '以所选预览玩家立卷', exact: true }).click()
  await page.locator('.p7b-opening-error').waitFor({ state: 'visible' })
  const interrupted = await page.evaluate(async () => {
    const { peekBrowserLocalOwnerId } = await import('/src/infrastructure/local-owner-identity.ts')
    const { IndexedDbWorldRuntime } = await import('/src/persistence/indexeddb-world-runtime.ts')
    const ownerId = peekBrowserLocalOwnerId()
    const runtime = new IndexedDbWorldRuntime()
    const reservation = ownerId ? await runtime.readReservation(ownerId) : null
    if (!reservation) return null
    const loaded = await runtime.loadLedger(reservation.worldId)
    return {
      worldId: String(reservation.worldId), state: reservation.state,
      personId: String(reservation.genesis?.personId), eventId: String(reservation.genesis?.eventId),
      events: loaded.status === 'loaded' ? loaded.ledger.events : [],
    }
  })
  assert(interrupted && interrupted.state === 'genesis-event-committed' && interrupted.events.length === 2,
    `binding interruption did not stop after canonical person.created: ${JSON.stringify(interrupted)}`)
  assert(interrupted.events[1]?.payload?.origin?.kind === 'preview-imported'
    && interrupted.events[1]?.payload?.origin?.playerCharacter === true,
  'preview opening pre-created a native player or omitted playerCharacter')

  const changedSource = await page.evaluate(async ({ emptyWorldId, worldId }) => {
    const { createP7bOpening } = await import('/src/game/p7b-opening.ts')
    const { IndexedDbWorldRuntime } = await import('/src/persistence/indexeddb-world-runtime.ts')
    const result = await createP7bOpening({ mode: 'preview', previewWorldId: emptyWorldId, slug: 'player' })
    const runtime = new IndexedDbWorldRuntime()
    const loaded = await runtime.loadLedger(worldId)
    return { result, eventCount: loaded.status === 'loaded' ? loaded.ledger.events.length : -1 }
  }, { emptyWorldId: fixture.emptyWorldId, worldId: interrupted.worldId })
  assert(changedSource.result.status === 'rejected'
    && changedSource.result.reason === 'p7b-preview-player-source-invalid' && changedSource.eventCount === 2,
  `a changed preview source bypassed canonical recovery or wrote an event: ${JSON.stringify(changedSource)}`)

  // 同源 person.created 已入卷后，即使预览目录暂不可读，也必须能从正式账本恢复。
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.evaluate(async previewWorldId => {
    const { IndexedDbWorldRuntime } = await import('/src/persistence/indexeddb-world-runtime.ts')
    const original = IndexedDbWorldRuntime.prototype.loadLedger
    IndexedDbWorldRuntime.prototype.loadLedger = async function (worldId, ...args) {
      if (String(worldId) === previewWorldId) return { status: 'rejected', reason: 'r4b2-simulated-preview-unavailable' }
      return original.call(this, worldId, ...args)
    }
  }, fixture.previewWorldId)
  await openOpening()
  await select.waitFor({ state: 'visible' })
  await page.waitForFunction(expected => {
    const source = document.querySelector('[data-preview-player-select]')
    return source instanceof HTMLSelectElement && source.value === expected
      && document.querySelectorAll('[data-resume-from-ledger="true"]').length === 1
  }, fixture.previewWorldId)
  const recoveryView = {
    selected: await select.inputValue(),
    ledgerResumeMarkers: await page.locator('[data-resume-from-ledger="true"]').count(),
    resumeEnabled: await page.getByRole('button', { name: '继续建立正式开局卷', exact: true }).isEnabled(),
    modeLocked: await page.locator('[data-opening-mode="new"]').isDisabled(),
    sourceLocked: await select.isDisabled(),
    formText: await page.locator('.p7b-opening-form').innerText(),
  }
  assert(recoveryView.selected === fixture.previewWorldId
    && recoveryView.ledgerResumeMarkers === 1 && recoveryView.resumeEnabled
    && recoveryView.modeLocked && recoveryView.sourceLocked,
  `canonical opening did not remain resumable while its preview source was unavailable: ${JSON.stringify(recoveryView)}`)
  await page.getByRole('button', { name: '继续建立正式开局卷', exact: true }).click()
  const receipt = page.locator('.p7b-opening-receipt')
  await receipt.waitFor({ state: 'visible' })
  const worldId = await receipt.getAttribute('data-world-id')
  assert(worldId === interrupted.worldId, 'recovery changed the reserved world')
  const receiptText = await receipt.innerText()
  assert(receiptText.includes('沈预览'), 'formal receipt did not read the imported player name')
  assert(receiptText.includes('2 条 · 头 2'), 'recovery appended a duplicate person or reinitialized the world')
  assert(receiptText.includes(`预览卷导入 · ${fixture.previewWorldId} / player`), 'receipt lost preview source coordinates')
  assert(await receipt.locator('[data-player-origin="preview"]').count() === 1, 'machine-readable origin missing')

  // 路径一：导入完成后经真实返回进入事务盘与存档，两处只能读正式账本的同源身份。
  await page.getByRole('button', { name: '返回立志纸', exact: true }).click()
  await page.locator('.prologue').waitFor({ state: 'visible' })
  await page.locator('.goal-card').first().click()
  await page.locator('.start-button').click()
  await page.locator('.prologue').waitFor({ state: 'detached' })
  const importedThread = await openAffairs()
  const sourceLabel = `预览卷导入 · ${fixture.previewWorldId} / player`
  assert(flat(await importedThread.innerText()).includes(`玩家 沈预览 · 身份来源 ${sourceLabel}`),
    'affairs did not project the imported player name and canonical source')
  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: 1000 })
    const overflow = await importedThread.evaluate(node => node.scrollWidth > node.clientWidth + 1
      || document.documentElement.scrollWidth > window.innerWidth)
    assert(!overflow, `imported player affairs identity overflow at ${width}`)
    await importedThread.screenshot({ path: `${out}/r4b2-affairs-${width}.png` })
  }
  const importedSave = await openSave()
  assert(flat(await importedSave.innerText()).includes(`玩家 沈预览 · 身份来源 ${sourceLabel}`),
    'save folio did not project the imported player name and canonical source')
  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: 1000 })
    const overflow = await importedSave.evaluate(node => node.scrollWidth > node.clientWidth + 1
      || document.documentElement.scrollWidth > window.innerWidth)
    assert(!overflow, `imported player save identity overflow at ${width}`)
    await importedSave.screenshot({ path: `${out}/r4b2-save-${width}.png` })
  }
  await page.setViewportSize({ width: 1440, height: 1000 })

  const stored = await formalRows(worldId)
  assert(stored.length === 2 && stored[0]?.kind === 'world.initialized' && stored[1]?.kind === 'person.created',
    'preview opening is not exactly world.initialized + person.created')
  const origin = stored[1]?.payload?.origin
  assert(origin?.kind === 'preview-imported' && origin.playerCharacter === true
    && origin.previewWorldId === fixture.previewWorldId && origin.slug === 'player'
    && origin.importClientRequestId === stored[1]?.clientRequestId,
  `import origin mismatch: ${JSON.stringify(origin)}`)
  assert(stored[1]?.payload?.person?.id === interrupted.personId && stored[1]?.id === interrupted.eventId,
    'recovery replaced the original imported person or event')
  assert(stored[1]?.payload?.person?.displayName === '沈预览', 'imported display name mismatch')
  assert(stored[1]?.payload?.person?.birth?.kind === 'unknown', 'unknown preview birth was fabricated')

  const authority = await page.evaluate(async id => {
    const { peekBrowserLocalOwnerId } = await import('/src/infrastructure/local-owner-identity.ts')
    const { IndexedDbWorldRuntime } = await import('/src/persistence/indexeddb-world-runtime.ts')
    const { derivePreviewPersonAliases } = await import('/src/application/world/preview-person-alias.ts')
    const ownerId = peekBrowserLocalOwnerId()
    const runtime = new IndexedDbWorldRuntime()
    const reservation = await runtime.readReservation(ownerId)
    const binding = await runtime.readOwnerPersonBinding(ownerId)
    const aggregate = await runtime.createWorldAdapter(id, { day: 1, period: '晨' }).queries.read(id)
    const loaded = await runtime.loadLedger(id)
    const aliases = loaded.status === 'loaded' ? derivePreviewPersonAliases(loaded.ledger.events).aliases : []
    return {
      bindingPerson: String(binding?.personId), bindingEvent: String(binding?.genesisEventId),
      reservationPerson: String(reservation?.genesis?.personId), aggregatePlayer: String(aggregate?.playerPersonId),
      aliasCount: aliases.length, aliasPerson: String(aliases[0]?.person), aliasStatus: aliases[0]?.status,
    }
  }, worldId)
  assert(authority.bindingPerson === interrupted.personId && authority.reservationPerson === interrupted.personId
    && authority.aggregatePlayer === interrupted.personId && authority.aliasPerson === interrupted.personId
    && authority.bindingEvent === interrupted.eventId && authority.aliasCount === 1 && authority.aliasStatus === 'imported',
  `Owner/aggregate/alias authority mismatch: ${JSON.stringify(authority)}`)

  // 路径二：整页重开后，事务盘与存档仍从同一正式账本恢复，不回读预览来源。
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.locator('.today-aside').waitFor({ state: 'visible' })
  const restoredThread = await openAffairs()
  const restoredSave = await openSave()
  assert(flat(await restoredThread.innerText()).includes(`玩家 沈预览 · 身份来源 ${sourceLabel}`)
    && flat(await restoredSave.innerText()).includes(`玩家 沈预览 · 身份来源 ${sourceLabel}`),
  'reload did not restore the same imported identity in affairs and save folio')
  await restoredSave.getByRole('button', { name: '检阅开局卷', exact: true }).click()
  await receipt.waitFor({ state: 'visible' })
  assert((await receipt.innerText()).includes('沈预览') && (await receipt.innerText()).includes('2 条 · 头 2'),
    'reload did not recover the same imported player and two-event ledger')
  assert((await formalRows(worldId)).length === 2, 'reload appended another genesis event')
  const sentinels = await page.evaluate(() => ({
    save: localStorage.getItem('guanyuan.save.v1'), preview: localStorage.getItem('guanyuan.exam-preview.v1'),
  }))
  assert(sentinels.save === 'legacy-sentinel' && sentinels.preview === '[]', 'legacy save or P7a preview was touched')

  // PlayerGoal 路径一：预览身份正式开局后首次立志，事件独立于两件 genesis。
  await receipt.locator('[data-player-goal-option="integrity"]').click()
  await page.waitForFunction(() => document.querySelector('.p7b-player-goal')?.getAttribute('data-player-goal') === 'integrity')
  await page.waitForFunction(() => document.activeElement?.hasAttribute('data-player-goal-statement'), null, { timeout: 5000 })
  const firstGoalRows = await formalRows(worldId)
  assert(firstGoalRows.length === 3 && firstGoalRows[2]?.kind === 'player.goal.chosen'
    && firstGoalRows[2]?.registryVersion === '1.7.0' && firstGoalRows[2]?.schemaVersion === 1
    && firstGoalRows[2]?.source === 'player-command'
    && firstGoalRows[2]?.payload?.playerGoal?.id === 'player'
    && firstGoalRows[2]?.payload?.playerGoal?.chosenAt?.day === firstGoalRows[2]?.requestWorldTime?.day
    && firstGoalRows[2]?.payload?.playerGoal?.chosenAt?.period === firstGoalRows[2]?.requestWorldTime?.period,
  `first PlayerGoal event violated its envelope or request time: ${JSON.stringify(firstGoalRows.at(-1))}`)

  // PlayerGoal 路径二：另立只追加不覆盖；整页重开后当前值与两段历史仍由同一账本恢复。
  await receipt.locator('[data-player-goal-change]').click()
  await receipt.locator('[data-player-goal-option="achievement"]').click()
  await page.waitForFunction(() => document.querySelector('.p7b-player-goal')?.getAttribute('data-player-goal') === 'achievement')
  await page.waitForFunction(() => document.activeElement?.hasAttribute('data-player-goal-statement'), null, { timeout: 5000 })
  const changedGoalRows = await formalRows(worldId)
  const goalRows = changedGoalRows.filter(event => event.kind === 'player.goal.chosen')
  assert(changedGoalRows.length === 4 && goalRows.length === 2
    && goalRows[0]?.payload?.playerGoal?.aspirationCode === 'integrity'
    && goalRows[1]?.payload?.playerGoal?.aspirationCode === 'achievement',
  'goal change did not preserve both immutable choices')
  const goalAuthority = await page.evaluate(async id => {
    const { IndexedDbWorldRuntime } = await import('/src/persistence/indexeddb-world-runtime.ts')
    const runtime = new IndexedDbWorldRuntime()
    const aggregate = await runtime.createWorldAdapter(id, { day: 1, period: '晨' }).queries.read(id)
    return { current: aggregate?.planning.playerGoal, npcGoals: aggregate?.planning.goals.length }
  }, worldId)
  assert(goalAuthority.current?.aspirationCode === 'achievement' && goalAuthority.npcGoals === 0,
    `aggregate PlayerGoal/NPC Goal isolation mismatch: ${JSON.stringify(goalAuthority)}`)
  await receipt.locator('[data-player-goal-change]').click()
  await receipt.locator('.p7b-player-goal-options').waitFor({ state: 'visible' })
  for (const width of [1440, 720, 512]) {
    await page.setViewportSize({ width, height: 900 })
    const goalPanel = receipt.locator('.p7b-player-goal')
    await goalPanel.scrollIntoViewIfNeeded()
    await page.locator('.toast').waitFor({ state: 'hidden' })
    const geometry = await goalPanel.evaluate(element => {
      const panel = element.getBoundingClientRect()
      const clippedButtons = [...element.querySelectorAll('button')].filter(button => {
        const rect = button.getBoundingClientRect()
        return rect.left < panel.left - 1 || rect.right > panel.right + 1
      }).map(button => button.textContent)
      const unhittableButtons = [...element.querySelectorAll('button')].filter(button => {
        const rect = button.getBoundingClientRect()
        const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
        return hit?.closest('button') !== button
      }).map(button => button.textContent)
      return {
        overflow: element.scrollWidth > element.clientWidth + 1,
        pageOverflow: document.documentElement.scrollWidth > window.innerWidth,
        clippedButtons,
        unhittableButtons,
      }
    })
    assert(!geometry.overflow && !geometry.pageOverflow
      && geometry.clippedButtons.length === 0 && geometry.unhittableButtons.length === 0,
    `PlayerGoal panel geometry failed at ${width}: ${JSON.stringify(geometry)}`)
    await goalPanel.screenshot({ path: `${out}/player-goal-${width}.png` })
  }
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.locator('.today-aside').waitFor({ state: 'visible' })
  const goalSave = await openSave()
  await goalSave.getByRole('button', { name: '检阅开局卷', exact: true }).click()
  await receipt.waitFor({ state: 'visible' })
  assert(await receipt.locator('.p7b-player-goal').getAttribute('data-player-goal') === 'achievement'
    && (await receipt.locator('[data-player-goal-statement]').innerText()).includes('经得起查验')
    && (await formalRows(worldId)).filter(event => event.kind === 'player.goal.chosen').length === 2,
  'reload did not restore the current PlayerGoal and its two-event history')
  assert(await page.evaluate(() => localStorage.getItem('guanyuan.save.v1')) === 'legacy-sentinel',
    'PlayerGoal path touched guanyuan.save.v1')
  await receipt.screenshot({ path: `${out}/r4b2-receipt-1440.png` })
  assert(pageErrors.length === 0, `browser errors: ${pageErrors.join(' | ')}`)
  console.log(`P7b R4-B-2 + PlayerGoal opening contract: passed (preview=${fixture.previewWorldId}, world=${worldId}, genesis=2, goals=2, recovered=${interrupted.personId})`)
} finally {
  await browser.close()
}
