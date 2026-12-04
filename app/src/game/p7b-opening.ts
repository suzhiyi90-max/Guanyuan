import { readLedgerEventEnvelope, type JsonValue, type LedgerEvent, type WorldId } from '../domain/event-ledger'
import type { StreamCursor } from '../domain/event-replay'
import { rebuildDocumentProjection, planLedgerReport, type LedgerReportChoice } from '../domain/world/document'
import { rebuildExamBoard, type ExamBoard } from '../domain/world/exam'
import { brandedId } from '../domain/shared/ids'
import { field } from '../domain/shared/field'
import { compareWorldTime, type WorldTime } from '../domain/shared/world-time'
import type { PlayerGoal } from '../domain/planning/model'
import type { WorldBootstrapMetadata } from '../domain/world/metadata'
import type { OwnerId, OwnerIdentityPort } from '../application/identity/owner'
import { isPlayerCharacterOrigin, type PersonOrigin } from '../domain/person/provenance'
import {
  startOwnerPlayerRuntime,
  type OwnerPlayerRuntimeStartupDependencies,
  type OwnerWorldInitializationPort,
} from '../application/identity/owner-player-runtime-startup'
import type { WorldCommandAuthorizationPolicy } from '../application/world/authorization-gate'
import type { WorldBootstrapRequest } from '../application/world/bootstrap'
import type { GenesisPersonFactoryPort, PlayerGenesisRequest } from '../application/world/genesis'
import type { OwnerWorldReservation } from '../application/world/durable-ports'
import type { PersonCreationData } from '../application/world/event-catalog'
import type { PreviewPersonImportSource } from '../application/world/preview-person-import'
import { initializeWorldThroughPorts } from '../application/world/initialize'
import { createBrowserLocalOwnerIdentityPort, peekBrowserLocalOwnerId } from '../infrastructure/local-owner-identity'
import { IndexedDbWorldRuntime } from '../persistence/indexeddb-world-runtime'
import { p7bExamConfig } from './p7b-exam'
import { examResultAvailableAt, isExamSittingOpenAt } from '../application/world/exam-policy'
import { p7bCalendarConfig, projectP7bCalendar } from './p7b-calendar'
import { projectP7bDocumentBoard, type P7bDocumentBoard } from './p7b-documents'
import {
  listP7bPreviewPlayerSources,
  readP7bPreviewPlayerSource,
  type P7bPreviewPlayerSource,
} from './p7b-preview-sources'

export type { P7bPreviewPlayerSource } from './p7b-preview-sources'

function stableJson(value: unknown): string {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value)
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('p7b-exam-config-not-json')
    return Object.is(value, -0) ? '0' : JSON.stringify(value)
  }
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>
    return `{${Object.keys(record).sort().map(key => `${JSON.stringify(key)}:${stableJson(record[key])}`).join(',')}}`
  }
  throw new Error('p7b-exam-config-not-json')
}

export function fingerprintP7bExamConfig(value: unknown): string {
  const encoded = stableJson(value)
  let hash = 0xcbf29ce484222325n
  for (let index = 0; index < encoded.length; index += 1) {
    hash ^= BigInt(encoded.charCodeAt(index))
    hash = BigInt.asUintN(64, hash * 0x100000001b3n)
  }
  return hash.toString(16).padStart(16, '0')
}

const examFingerprint = fingerprintP7bExamConfig(p7bExamConfig)

export const p7bOpeningConfig = Object.freeze({
  id: 'p7b-jiajing-2-peixian',
  label: 'P7b · 嘉靖二年·沛县',
  historicalCoordinate: p7bCalendarConfig.historicalCoordinate,
  calendar: p7bCalendarConfig,
  location: Object.freeze({
    display: '南直隶徐州直隶州所属沛县',
    code: 'pei-county',
  }),
  exam: p7bExamConfig,
  examFingerprint,
  /** 首版可选志向文案是 provisional 玩法配置，不是史实枚举或预览夹具随迁数据。 */
  aspirations: Object.freeze([
    Object.freeze({ code: 'achievement', label: '务实事', statement: '做成一件经得起查验的实事。' }),
    Object.freeze({ code: 'integrity', label: '守清名', statement: '守住分寸，让每件事都有明白交代。' }),
    Object.freeze({ code: 'network', label: '结同道', statement: '结识可共事之人，把托付做得有始有终。' }),
    Object.freeze({ code: 'survival', label: '慎自守', statement: '谨慎行事，给自己与家人留一条退路。' }),
  ]),
  genesis: Object.freeze({
    scenarioPackId: 'scenario:p7b-jiajing-2-peixian',
    rulesetVersion: 'ruleset:p7b-provisional-1',
    contentPackVersion: `content:p7b-opening-1:exam-${examFingerprint}`,
    seed: 'p7b-jiajing-2-peixian-v1',
    worldTime: Object.freeze({ day: 1, period: '晨' as const }),
    locationCode: 'pei-county',
  }),
  blanks: Object.freeze([
    '县治',
    '县界',
    '河段与设施位置',
    '地图',
    '官员辖权',
  ]),
})

export function p7bOpeningCompatibility(metadata: Pick<WorldBootstrapMetadata, 'rulesetVersion' | 'contentPackVersion'>): 'current' | 'stale' {
  return metadata.rulesetVersion === p7bOpeningConfig.genesis.rulesetVersion
    && metadata.contentPackVersion === p7bOpeningConfig.genesis.contentPackVersion
    ? 'current'
    : 'stale'
}

/**
 * C-R8 写入口径：旧规则包或旧参数包只读保留，不能追加新事实。
 * 所有正式卷玩家命令都读取 genesis 中实际绑定的版本，不以当前 UI 配置反推旧卷已升级。
 */
function hasCurrentP7bOpeningConfig(events: readonly LedgerEvent[]): boolean {
  const initialized = events[0]
  if (initialized?.kind !== 'world.initialized') return false
  const metadata = initialized.payload as unknown as WorldBootstrapMetadata
  return p7bOpeningCompatibility(metadata) === 'current'
}

export interface P7bOpeningReceipt {
  readonly worldId: string
  readonly personId: string
  readonly displayName: string
  /** 正式 PlayerGoal 单例只从聚合回放；null 表示尚未立志，不回读预览 goalId。 */
  readonly playerGoal: PlayerGoal | null
  /** 正式科举只由三个已裁事件回放；候补不是任官，也不复制 P7a 状态。 */
  readonly exam: ExamBoard
  readonly genesisEventId: string
  readonly playerOrigin:
    | { readonly kind: 'new' }
    | { readonly kind: 'preview'; readonly previewWorldId: string; readonly slug: string }
  readonly scenarioPackId: string
  readonly rulesetVersion: string
  readonly contentPackVersion: string
  readonly locationCode: string
  /** 当前世界时的历法只读投影（非 genesis 时点）：走时之后随之变化。 */
  readonly calendarLabel: string | null
  /** 聚合当前的权威世界时。 */
  readonly worldTime: WorldTime
  /** 下一步的世界时与其历法投影；超出已裁历史坐标时为 null（不预支第三年）。 */
  readonly nextStep: { readonly worldTime: WorldTime; readonly label: string } | null
  readonly configCurrent: boolean
  readonly eventCount: number
  readonly personCount: number
  readonly relationCount: number
  readonly streamHead: number
  /** 只读账本尾迹：本卷已入卷事件的投影，供案头/事务盘/存档检阅，不参与判定。 */
  readonly trail: P7bWorldTrail
  /** 只读文书板：由 document.issued / document.transitioned 重建，界面不得据文书名反推内容。 */
  readonly documentBoard: P7bDocumentBoard
}

/** 只读事件尾迹条目：标签由 kind 映射；入卷与发起时点分别只读投影，不改写账本。 */
export interface P7bWorldTrailEntry {
  readonly seq: number
  readonly kind: string
  readonly label: string
  /** 事实入卷时点（committedAt）的历法投影。 */
  readonly at: string | null
  /** 请求发起时点（requestWorldTime）的历法投影；与入卷同日同档时不重复展示。 */
  readonly requestAt: string | null
  /** 以下均为账本信封原值的只读投影，不补写缺失字段、不展开受限 payload。 */
  readonly eventId: string
  readonly source: string
  readonly actor: string
  readonly intentKind: string
  readonly clientRequestId: string
  readonly registryVersion: string
  readonly schemaVersion: number
  readonly envelopeDeclared: boolean
}

/**
 * 只读尾迹。`contiguous` 只做核对：序列不从 1 连续即如实报断档，
 * 界面不得据此补写、重排或修复账本。
 */
export interface P7bWorldTrail {
  /** 默认展示的最近若干件（保持既有界面与契约口径）。 */
  readonly entries: readonly P7bWorldTrailEntry[]
  /** 全卷只读回放链：由账本顺序映射而来，展开只改视图，不回写账本。 */
  readonly allEntries: readonly P7bWorldTrailEntry[]
  /** 账本实际件数，用于判断是否需要展开入口。 */
  readonly total: number
  readonly head: number
  readonly contiguous: boolean
}

const WORLD_TRAIL_KIND_LABEL: Readonly<Record<string, string>> = Object.freeze({
  'world.initialized': '建立世界',
  'person.created': '立玩家履历',
  'world.time.advanced': '推进世界时',
  'document.issued': '签发文书',
  'document.transitioned': '文书流转',
  'ledger.reported': '账目报部',
  'player.goal.chosen': '立下志向',
  'exam.registration.submitted': '科举报名',
  'exam.sat': '入闱赴考',
  'exam.result.published': '正式放榜',
})

export function projectP7bWorldTrail(events: readonly LedgerEvent[], limit = 6): P7bWorldTrail {
  const allEntries = Object.freeze(events.map(event => {
    const envelope = readLedgerEventEnvelope(event)
    return Object.freeze({
      seq: event.seq,
      kind: event.kind,
      label: WORLD_TRAIL_KIND_LABEL[event.kind] ?? event.kind,
      at: projectP7bCalendar(event.committedAt)?.label ?? null,
      requestAt: projectP7bCalendar(event.requestWorldTime)?.label ?? null,
      eventId: event.id,
      source: event.source,
      actor: event.actor,
      intentKind: event.intentKind,
      clientRequestId: event.clientRequestId,
      registryVersion: envelope.registryVersion,
      schemaVersion: envelope.schemaVersion,
      envelopeDeclared: event.registryVersion !== undefined && event.schemaVersion !== undefined,
    })
  }))
  const contiguous = events.length > 0 && events.every((event, index) => event.seq === index + 1)
  return Object.freeze({
    entries: Object.freeze(allEntries.slice(-limit)),
    allEntries,
    total: events.length,
    head: events.at(-1)?.seq ?? 0,
    contiguous,
  })
}

/**
 * 正式卷走时的单步定义：晨→午→暮→夜→次日晨。
 *
 * 只换算世界时，不做政务、事务与人物日程结算——那些业务 kind 尚未定稿（C-R3 未 frozen），
 * 本轮不为它们预支事件。跨日仍留在已裁的嘉靖二年坐标内。
 */
export function nextWorldTime(current: WorldTime): WorldTime {
  switch (current.period) {
    case '晨': return Object.freeze({ day: current.day, period: '午' as const })
    case '午': return Object.freeze({ day: current.day, period: '暮' as const })
    case '暮': return Object.freeze({ day: current.day, period: '夜' as const })
    case '夜': return Object.freeze({ day: current.day + 1, period: '晨' as const })
  }
}

function nextStepOf(current: WorldTime): { readonly worldTime: WorldTime; readonly label: string } | null {
  const next = nextWorldTime(current)
  const projected = projectP7bCalendar(next)
  return projected ? Object.freeze({ worldTime: next, label: projected.label }) : null
}

export type P7bOpeningLoadResult =
  | { readonly status: 'missing' }
  | { readonly status: 'incomplete'; readonly worldId: string; readonly resume: PlayerGenesisRequest | null }
  | { readonly status: 'ready'; readonly receipt: P7bOpeningReceipt }
  | { readonly status: 'stale'; readonly receipt: P7bOpeningReceipt }
  | { readonly status: 'rejected'; readonly reason: string }

export type P7bOpeningRequest =
  | { readonly mode: 'new'; readonly displayName: string }
  | ({ readonly mode: 'preview' } & PreviewPersonImportSource)

export type P7bOpeningCreateResult =
  | { readonly status: 'ready'; readonly receipt: P7bOpeningReceipt }
  | { readonly status: 'stale'; readonly receipt: P7bOpeningReceipt }
  | { readonly status: 'incomplete'; readonly worldId: string; readonly resume: PlayerGenesisRequest | null; readonly reason: string }
  | { readonly status: 'rejected'; readonly reason: string }

const authorizationPolicy: WorldCommandAuthorizationPolicy = Object.freeze({
  schemaVersion: 'w6-command-authorization/1',
  policyId: 'policy:p7b-opening',
  revision: '1',
  rules: Object.freeze([]),
})

let browserRuntime: IndexedDbWorldRuntime | null = null

/** 拒绝后只读回收他人已提交的事实；不重试命令，也不把同一流头伪装成已刷新。 */
async function recoverP7bFreshReceipt(
  runtime: IndexedDbWorldRuntime,
  ownerId: OwnerId,
  worldId: WorldId,
  previousHead: number,
): Promise<Pick<P7bBlockedResult, 'receipt' | 'refreshed'>> {
  try {
    const next = await readReceipt(runtime, ownerId, worldId)
    if ((next.status !== 'ready' && next.status !== 'stale')
      || next.receipt.streamHead <= previousHead) return {}
    return { receipt: next.receipt, refreshed: true }
  } catch {
    return {}
  }
}

function getBrowserRuntime(): IndexedDbWorldRuntime {
  browserRuntime ??= new IndexedDbWorldRuntime()
  return browserRuntime
}

export function createP7bBootstrapRequest(worldId: WorldId, worldStartTime: WorldTime = p7bOpeningConfig.genesis.worldTime): WorldBootstrapRequest {
  return Object.freeze({
    worldId,
    seed: p7bOpeningConfig.genesis.seed,
    scenarioPackId: p7bOpeningConfig.genesis.scenarioPackId,
    rulesetVersion: p7bOpeningConfig.genesis.rulesetVersion,
    contentPackVersion: p7bOpeningConfig.genesis.contentPackVersion,
    worldTime: Object.freeze({ ...worldStartTime }),
    locationCode: p7bOpeningConfig.genesis.locationCode,
    roleSlots: Object.freeze([]),
    // No population is seeded at opening; bootstrap still requires a non-empty pool.
    namePool: Object.freeze({ surnames: Object.freeze(['待']), givenNames: Object.freeze(['定']) }),
    historicalMinisters: Object.freeze([]),
  })
}

function createDependencies(runtime: IndexedDbWorldRuntime, identity: OwnerIdentityPort): OwnerPlayerRuntimeStartupDependencies {
  const worldInitialization: OwnerWorldInitializationPort = {
    async ensureInitialized({ worldId, worldStartTime, commands, queries }) {
      if (worldStartTime.day !== p7bOpeningConfig.genesis.worldTime.day
        || worldStartTime.period !== p7bOpeningConfig.genesis.worldTime.period) {
        return { status: 'rejected', worldId, reason: 'p7b-opening-start-time-mismatch' }
      }
      const result = await initializeWorldThroughPorts(createP7bBootstrapRequest(worldId, worldStartTime), { commands, queries })
      if (result.status === 'ready') return { status: 'ready', worldId }
      if (result.status === 'partial') return { status: 'partial', worldId, reason: result.reason }
      return { status: 'rejected', worldId, reason: result.reason }
    },
  }

  const persons: GenesisPersonFactoryPort = {
    create({ worldId, displayName, birth }) {
      const prefix = `p7b:${worldId}:player`
      return Object.freeze({
        id: brandedId<'PersonId'>(`person:${worldId}:player`),
        displayName,
        birth: birth ?? field.unknown,
        capability: brandedId<'CapabilityRef'>(`${prefix}:capability`),
        stateDomains: Object.freeze({
          body: brandedId<'BodyScopeRef'>(`${prefix}:body`),
          mind: brandedId<'MindScopeRef'>(`${prefix}:mind`),
          knowledge: brandedId<'KnowledgeScopeId'>(`${prefix}:knowledge`),
          goals: Object.freeze([]),
          scheduleScope: brandedId<'ScheduleScopeId'>(`${prefix}:schedule`),
          economy: brandedId<'EconomyScopeId'>(`${prefix}:economy`),
          location: brandedId<'LocationStateRef'>(`${prefix}:location`),
        }),
        history: brandedId<'LifeHistoryRef'>(`${prefix}:history`),
      })
    },
  }

  return Object.freeze({
    identity,
    requestIds: Object.freeze({ create: () => `req:p7b:${globalThis.crypto.randomUUID()}` }),
    clock: Object.freeze({ current: async () => Object.freeze({ ...p7bOpeningConfig.genesis.worldTime }) }),
    persons,
    reservations: runtime,
    ledger: runtime,
    worldInitialization,
    authorizationPolicy,
  })
}

/**
 * C-R4B2 恢复只认已提交的正式 person.created，不再要求原预览卷可读。
 * 这里只提取既有 genesis 请求所需的身份字段；事件、checkpoint 与 Owner 绑定
 * 仍由 runPlayerGenesis / readReceipt 逐项复核，UI 不得直接指定绑定。
 */
async function readCommittedGenesisRequest(
  runtime: IndexedDbWorldRuntime,
  reservation: OwnerWorldReservation,
): Promise<PlayerGenesisRequest | null> {
  if (reservation.state === 'reserved') return null
  try {
    const loaded = await runtime.loadLedger(reservation.worldId)
    if (loaded.status !== 'loaded') return null
    const matches = loaded.ledger.events.filter(event => event.clientRequestId === reservation.clientRequestId)
    if (matches.length !== 1) return null
    const event = matches[0]!
    if (event.kind !== 'person.created' || event.worldId !== reservation.worldId
      || event.actor !== reservation.ownerId || event.source !== 'player-command'
      || event.intentKind !== 'person.create'
      || event.requestWorldTime.day !== reservation.worldStartTime.day
      || event.requestWorldTime.period !== reservation.worldStartTime.period) return null
    const payload = event.payload as unknown as {
      readonly person?: PersonCreationData
      readonly origin?: PersonOrigin
    }
    const person = payload.person
    const origin = payload.origin
    if (!person || typeof person.id !== 'string' || typeof person.displayName !== 'string'
      || !person.displayName.trim() || !person.birth || !isPlayerCharacterOrigin(origin)) return null
    if (reservation.genesis && (reservation.genesis.eventId !== event.id
      || reservation.genesis.personId !== person.id)) return null
    if (origin?.kind === 'player-character') {
      return Object.freeze({ mode: 'new', displayName: person.displayName })
    }
    if (origin?.kind === 'preview-imported'
      && origin.importClientRequestId === reservation.clientRequestId) {
      return Object.freeze({
        mode: 'preview',
        displayName: person.displayName,
        birth: person.birth,
        source: Object.freeze({ previewWorldId: origin.previewWorldId, slug: origin.slug }),
      })
    }
    return null
  } catch {
    return null
  }
}

async function readReceipt(
  runtime: IndexedDbWorldRuntime,
  ownerId: OwnerId,
  worldId: WorldId,
): Promise<P7bOpeningLoadResult> {
  const reservation = await runtime.readReservation(ownerId)
  if (!reservation || reservation.worldId !== worldId) return { status: 'rejected', reason: 'p7b-opening-reservation-mismatch' }
  if (reservation.state !== 'binding-finalized') {
    return {
      status: 'incomplete',
      worldId: String(worldId),
      resume: await readCommittedGenesisRequest(runtime, reservation),
    }
  }
  const binding = await runtime.readOwnerPersonBinding(ownerId)
  if (!binding || binding.worldId !== worldId) return { status: 'rejected', reason: 'p7b-opening-binding-mismatch' }
  const loaded = await runtime.loadLedger(worldId)
  if (loaded.status !== 'loaded') return { status: 'rejected', reason: loaded.status === 'rejected' ? loaded.reason : 'p7b-opening-ledger-missing' }
  const initialized = loaded.ledger.events[0]
  const playerCreated = loaded.ledger.events[1]
  if (initialized?.kind !== 'world.initialized' || playerCreated?.kind !== 'person.created') {
    return { status: 'rejected', reason: 'p7b-opening-genesis-events-missing' }
  }
  const metadata = initialized.payload as unknown as WorldBootstrapMetadata
  if (metadata.scenarioPackId !== p7bOpeningConfig.genesis.scenarioPackId
    || metadata.locationCode !== p7bOpeningConfig.genesis.locationCode) {
    return { status: 'rejected', reason: 'p7b-opening-world-mismatch' }
  }
  const player = playerCreated.payload as {
    readonly person?: { readonly id?: unknown; readonly displayName?: unknown }
    readonly origin?: PersonOrigin
  }
  if (player.person?.id !== binding.personId || !isPlayerCharacterOrigin(player.origin)
    || typeof player.person.displayName !== 'string' || !player.person.displayName.trim()
    || playerCreated.id !== binding.genesisEventId || playerCreated.actor !== ownerId
    || playerCreated.clientRequestId !== reservation.clientRequestId
    || playerCreated.requestWorldTime.day !== reservation.worldStartTime.day
    || playerCreated.requestWorldTime.period !== reservation.worldStartTime.period) {
    return { status: 'rejected', reason: 'p7b-opening-player-genesis-mismatch' }
  }
  const playerOrigin: P7bOpeningReceipt['playerOrigin'] = player.origin?.kind === 'preview-imported'
    ? { kind: 'preview', previewWorldId: player.origin.previewWorldId, slug: player.origin.slug }
    : { kind: 'new' }
  const aggregate = await runtime.createWorldAdapter(worldId, reservation.worldStartTime).queries.read(worldId)
  if (!aggregate || aggregate.playerPersonId !== binding.personId) {
    return { status: 'rejected', reason: 'p7b-opening-projection-mismatch' }
  }
  const compatibility = p7bOpeningCompatibility(metadata)
  return Object.freeze({
    status: compatibility === 'current' ? 'ready' as const : 'stale' as const,
    receipt: Object.freeze({
      worldId: String(worldId),
      personId: String(binding.personId),
      displayName: player.person.displayName,
      playerGoal: aggregate.planning.playerGoal
        ? Object.freeze({
            ...aggregate.planning.playerGoal,
            chosenAt: Object.freeze({ ...aggregate.planning.playerGoal.chosenAt }),
          })
        : null,
      exam: rebuildExamBoard(loaded.ledger.events),
      genesisEventId: String(binding.genesisEventId),
      playerOrigin,
      scenarioPackId: metadata.scenarioPackId,
      rulesetVersion: metadata.rulesetVersion,
      contentPackVersion: metadata.contentPackVersion,
      locationCode: metadata.locationCode,
      calendarLabel: projectP7bCalendar(aggregate.worldTime)?.label ?? null,
      worldTime: Object.freeze({ ...aggregate.worldTime }),
      nextStep: nextStepOf(aggregate.worldTime),
      configCurrent: compatibility === 'current',
      eventCount: loaded.ledger.events.length,
      personCount: aggregate.persons.length,
      relationCount: aggregate.society.relations.length,
      streamHead: loaded.metadata.streamHead.seq,
      trail: projectP7bWorldTrail(loaded.ledger.events),
      documentBoard: projectP7bDocumentBoard(loaded.ledger.events),
    }),
  })
}

function openingRejectionReason(error: unknown): string {
  return error instanceof Error && error.message.startsWith('local-owner-identity-')
    ? error.message
    : 'p7b-opening-storage-error'
}

export async function loadP7bOpening(): Promise<P7bOpeningLoadResult> {
  try {
    const runtime = getBrowserRuntime()
    // 只读查看：不初始化、不修复、不替换本地身份（C-R2：界面不得写身份）。
    const ownerId = peekBrowserLocalOwnerId()
    if (!ownerId) return { status: 'missing' }
    const reservation = await runtime.readReservation(ownerId)
    if (!reservation) return { status: 'missing' }
    return await readReceipt(runtime, ownerId, reservation.worldId)
  } catch (error) {
    return { status: 'rejected', reason: openingRejectionReason(error) }
  }
}

export interface P7bBlockedResult {
  readonly status: 'blocked'
  readonly reason: string
  readonly committed?: true
  /** 受理前拒绝后读到的最新只读回执；仅在流头前进时返回。 */
  readonly receipt?: P7bOpeningReceipt
  readonly refreshed?: true
}

export type P7bAdvanceResult =
  | { readonly status: 'advanced'; readonly receipt: P7bOpeningReceipt }
  | P7bBlockedResult

/**
 * 同一页面会话的正式卷写命令共用队列；后一条命令在前一条完成后重读账本与真实 head。
 * 只消除同页跨区域的本地竞争，不吞错误、不自动重试，也不替代跨标签页 expectedHead 闸。
 */
let p7bSameSessionCommandTail: Promise<void> = Promise.resolve()

function serializeP7bSameSessionCommand<T>(command: () => Promise<T>): Promise<T> {
  const result = p7bSameSessionCommandTail.then(command)
  p7bSameSessionCommandTail = result.then(() => undefined, () => undefined)
  return result
}

/**
 * 把正式卷的世界时推进一个时段（晨→午→暮→夜→次日晨）。
 *
 * 这是正式卷的第一条非 genesis 命令，走的是既有 `world.time.advance` 意图与
 * 生产目录的 `world.time.advanced`（registry 1.4.0 已登记）——不新增 kind、
 * 不升 registry 版本、不加信封字段、不改 WorldTime 模型。
 *
 * 硬边界：
 * - 只用只读 peek 取本地身份；没有身份时如实 blocked，**不替界面创建身份**（C-R2）。
 * - 只推进时钟，不做政务、事务、人物日程结算：业务 kind 未定稿，不为它们预支事件。
 * - 下一时超出已裁历史坐标（嘉靖二年）即拒绝，不自动进第三年。
 * - 提交失败不吞：rejected / conflict 原样带出，界面据此如实告示，不重试掩盖。
 */
async function advanceP7bWorldOnePeriodUnlocked(viewHead?: number): Promise<P7bAdvanceResult> {
  let factCommitted = false
  try {
    const runtime = getBrowserRuntime()
    const ownerId = peekBrowserLocalOwnerId()
    if (!ownerId) return { status: 'blocked', reason: 'p7b-advance-no-owner' }
    const reservation = await runtime.readReservation(ownerId)
    if (!reservation) return { status: 'blocked', reason: 'p7b-advance-no-world' }
    if (reservation.state !== 'binding-finalized') return { status: 'blocked', reason: 'p7b-advance-world-incomplete' }
    const binding = await runtime.readOwnerPersonBinding(ownerId)
    if (!binding || binding.worldId !== reservation.worldId) {
      return { status: 'blocked', reason: 'p7b-advance-binding-mismatch' }
    }
    const loaded = await runtime.loadLedger(reservation.worldId)
    if (loaded.status !== 'loaded') {
      return { status: 'blocked', reason: loaded.status === 'rejected' ? loaded.reason : 'p7b-advance-ledger-missing' }
    }
    if (!hasCurrentP7bOpeningConfig(loaded.ledger.events)) {
      return { status: 'blocked', reason: 'p7b-advance-stale-config' }
    }
    const adapter = runtime.createWorldAdapter(reservation.worldId, reservation.worldStartTime)
    const aggregate = await adapter.queries.read(reservation.worldId)
    if (!aggregate) return { status: 'blocked', reason: 'p7b-advance-projection-unavailable' }
    const from = Object.freeze({ ...aggregate.worldTime })
    const to = nextWorldTime(from)
    if (!projectP7bCalendar(to)) {
      return {
        status: 'blocked',
        reason: 'p7b-advance-beyond-coordinate',
        ...await recoverP7bFreshReceipt(runtime, ownerId, reservation.worldId, viewHead ?? aggregate.streamHead.seq),
      }
    }
    const submitted = await adapter.commands.submit({
      worldId: reservation.worldId,
      clientRequestId: `req:p7b:advance:${globalThis.crypto.randomUUID()}`,
      actor: String(ownerId),
      source: 'player-command',
      intentKind: 'world.time.advance',
      requestedAt: from,
      expectedHead: aggregate.streamHead,
      payload: {
        from: { day: from.day, period: from.period },
        to: { day: to.day, period: to.period },
      },
    })
    if (submitted.status === 'rejected' || submitted.status === 'conflict') {
      return {
        status: 'blocked',
        reason: `p7b-advance-${submitted.status}:${submitted.reason}`,
        ...await recoverP7bFreshReceipt(runtime, ownerId, reservation.worldId, viewHead ?? aggregate.streamHead.seq),
      }
    }
    // committed/duplicate 都表示事实已在账本；后续回执失败不得再冒充零写入。
    factCommitted = true
    const next = await readReceipt(runtime, ownerId, reservation.worldId)
    if (next.status === 'ready' || next.status === 'stale') return { status: 'advanced', receipt: next.receipt }
    return { status: 'blocked', reason: next.status === 'rejected' ? next.reason : 'p7b-advance-receipt-unavailable', committed: true }
  } catch (error) {
    return { status: 'blocked', reason: openingRejectionReason(error), ...(factCommitted ? { committed: true as const } : {}) }
  }
}

export function advanceP7bWorldOnePeriod(viewHead?: number): Promise<P7bAdvanceResult> {
  return serializeP7bSameSessionCommand(() => advanceP7bWorldOnePeriodUnlocked(viewHead))
}

export async function loadP7bPreviewPlayerSources(): Promise<readonly P7bPreviewPlayerSource[]> {
  return listP7bPreviewPlayerSources(getBrowserRuntime(), p7bOpeningConfig.genesis.scenarioPackId)
}

/**
 * 开局任一阶段失败后，只读回收账本真相。
 * 已初始化或已建玩家都不是「旧卷未改写」：返回可继续的 incomplete，而不是让界面再次显示首次立卷。
 * 这里只补读，不重试写命令、不回滚事实、不删除预约；读取也失败时保留原始错误。
 */
async function recoverP7bOpeningAfterFailure(reason: string): Promise<P7bOpeningCreateResult> {
  try {
    const runtime = getBrowserRuntime()
    const ownerId = peekBrowserLocalOwnerId()
    if (!ownerId) return { status: 'rejected', reason }
    const reservation = await runtime.readReservation(ownerId)
    if (!reservation) return { status: 'rejected', reason }
    const recovered = await readReceipt(runtime, ownerId, reservation.worldId)
    if (recovered.status === 'ready' || recovered.status === 'stale') return recovered
    if (recovered.status === 'incomplete') return { ...recovered, reason }
  } catch { /* 保留触发恢复前的原始错误，不用二次读取故障覆盖它。 */ }
  return { status: 'rejected', reason }
}

export async function createP7bOpening(input: P7bOpeningRequest | string): Promise<P7bOpeningCreateResult> {
  const request: P7bOpeningRequest = typeof input === 'string' ? { mode: 'new', displayName: input } : input
  if (request.mode === 'new' && !request.displayName.trim()) {
    return { status: 'rejected', reason: 'p7b-opening-name-empty' }
  }
  try {
    const runtime = getBrowserRuntime()
    let genesisRequest: PlayerGenesisRequest
    if (request.mode === 'preview') {
      // 已有同源正式事件时，以账本恢复；原预览目录暂时不可读不应卡死绑定。
      const existingOwnerId = peekBrowserLocalOwnerId()
      const existingReservation = existingOwnerId ? await runtime.readReservation(existingOwnerId) : null
      const committed = existingReservation
        ? await readCommittedGenesisRequest(runtime, existingReservation)
        : null
      if (committed?.mode === 'preview'
        && committed.source.previewWorldId === request.previewWorldId
        && committed.source.slug === request.slug) {
        genesisRequest = committed
      } else {
        // 新开局来源非法时在 identity.resolve() 与 reserveWorld() 之前拒绝，零 Owner/世界写入。
        const selected = await readP7bPreviewPlayerSource(runtime, p7bOpeningConfig.genesis.scenarioPackId, request)
        if (!selected) return { status: 'rejected', reason: 'p7b-preview-player-source-invalid' }
        genesisRequest = {
          mode: 'preview',
          displayName: selected.displayName,
          birth: selected.birth,
          source: selected.source,
        }
      }
    } else {
      genesisRequest = { mode: 'new', displayName: request.displayName.trim() }
    }
    const identity = createBrowserLocalOwnerIdentityPort()
    const ownerId = await identity.resolve()
    const result = await startOwnerPlayerRuntime(createDependencies(runtime, identity), genesisRequest)
    if (result.status === 'rejected') return recoverP7bOpeningAfterFailure(result.reason)
    const receipt = await readReceipt(runtime, ownerId, result.worldId)
    if (receipt.status === 'ready' || receipt.status === 'stale') return { status: receipt.status, receipt: receipt.receipt }
    return recoverP7bOpeningAfterFailure(receipt.status === 'rejected' ? receipt.reason : 'p7b-opening-receipt-unavailable')
  } catch (error) {
    return recoverP7bOpeningAfterFailure(openingRejectionReason(error))
  }
}

/** 本轮可选签发种类：只放 C-BIZ 首版启用的详文与呈文，其余 kind 仍只登记枚举。 */
export type P7bIssuableDocumentKind = 'xiangwen' | 'chengwen'

export type P7bDocumentCommandResult =
  | { readonly status: 'committed'; readonly receipt: P7bOpeningReceipt }
  | P7bBlockedResult

interface P7bPlayerCommandContext {
  readonly worldId: WorldId
  readonly personId: string
  readonly worldTime: WorldTime
  readonly head: StreamCursor
  readonly events: readonly LedgerEvent[]
}

type P7bPlayerCommandPlan = {
  readonly intentKind: string
  readonly payload: JsonValue
  readonly source?: 'player-command' | 'rule'
  readonly actor?: string
}
type P7bPlayerCommandPlanResult = P7bPlayerCommandPlan | { readonly blocked: string }

/**
 * 正式卷玩家命令的公共前置：只读 peek 身份、读预约与绑定、读账本与聚合，再交回调组载荷。
 *
 * 与走时同一条通路：只经既有 `WorldCommandPort` 提交已裁意图；
 * 默认是玩家命令，放榜由可信应用层显式给出来源 `rule` 与规则 actor。
 * 受理失败原样带出，不重试掩盖。
 */
async function runP7bPlayerCommandUnlocked(
  build: (context: P7bPlayerCommandContext) => P7bPlayerCommandPlanResult,
  viewHead?: number,
): Promise<P7bDocumentCommandResult> {
  let factCommitted = false
  try {
    const runtime = getBrowserRuntime()
    const ownerId = peekBrowserLocalOwnerId()
    if (!ownerId) return { status: 'blocked', reason: 'p7b-document-no-owner' }
    const reservation = await runtime.readReservation(ownerId)
    if (!reservation) return { status: 'blocked', reason: 'p7b-document-no-world' }
    if (reservation.state !== 'binding-finalized') return { status: 'blocked', reason: 'p7b-document-world-incomplete' }
    const binding = await runtime.readOwnerPersonBinding(ownerId)
    if (!binding || binding.worldId !== reservation.worldId) {
      return { status: 'blocked', reason: 'p7b-document-binding-mismatch' }
    }
    const loaded = await runtime.loadLedger(reservation.worldId)
    if (loaded.status !== 'loaded') {
      return { status: 'blocked', reason: loaded.status === 'rejected' ? loaded.reason : 'p7b-document-ledger-missing' }
    }
    if (!hasCurrentP7bOpeningConfig(loaded.ledger.events)) {
      return { status: 'blocked', reason: 'p7b-document-stale-config' }
    }
    const adapter = runtime.createWorldAdapter(reservation.worldId, reservation.worldStartTime)
    const aggregate = await adapter.queries.read(reservation.worldId)
    if (!aggregate) return { status: 'blocked', reason: 'p7b-document-projection-unavailable' }
    const plan = build({
      worldId: reservation.worldId,
      personId: String(binding.personId),
      worldTime: Object.freeze({ ...aggregate.worldTime }),
      head: aggregate.streamHead,
      events: loaded.ledger.events,
    })
    if ('blocked' in plan) {
      return {
        status: 'blocked',
        reason: plan.blocked,
        ...await recoverP7bFreshReceipt(runtime, ownerId, reservation.worldId, viewHead ?? aggregate.streamHead.seq),
      }
    }
    const submitted = await adapter.commands.submit({
      worldId: reservation.worldId,
      clientRequestId: `req:p7b:${plan.intentKind}:${globalThis.crypto.randomUUID()}`,
      actor: plan.actor ?? String(binding.personId),
      source: plan.source ?? 'player-command',
      intentKind: plan.intentKind,
      requestedAt: Object.freeze({ ...aggregate.worldTime }),
      expectedHead: aggregate.streamHead,
      payload: plan.payload,
    })
    if (submitted.status === 'rejected' || submitted.status === 'conflict') {
      return {
        status: 'blocked',
        reason: `p7b-document-${submitted.status}:${submitted.reason}`,
        ...await recoverP7bFreshReceipt(runtime, ownerId, reservation.worldId, viewHead ?? aggregate.streamHead.seq),
      }
    }
    // 与走时同口径：事实提交后的回执故障是「已入卷待刷新」，不是受理前拒绝。
    factCommitted = true
    const next = await readReceipt(runtime, ownerId, reservation.worldId)
    if (next.status === 'ready' || next.status === 'stale') return { status: 'committed', receipt: next.receipt }
    return { status: 'blocked', reason: next.status === 'rejected' ? next.reason : 'p7b-document-receipt-unavailable', committed: true }
  } catch (error) {
    return { status: 'blocked', reason: openingRejectionReason(error), ...(factCommitted ? { committed: true as const } : {}) }
  }
}

function runP7bPlayerCommand(
  build: (context: P7bPlayerCommandContext) => P7bPlayerCommandPlanResult,
  viewHead?: number,
): Promise<P7bDocumentCommandResult> {
  return serializeP7bSameSessionCommand(() => runP7bPlayerCommandUnlocked(build, viewHead))
}

export function chooseP7bPlayerGoal(aspirationCode: string, viewHead?: number): Promise<P7bDocumentCommandResult> {
  return runP7bPlayerCommand(context => {
    const aspiration = p7bOpeningConfig.aspirations.find(item => item.code === aspirationCode)
    if (!aspiration) return { blocked: 'p7b-player-goal-option-unknown' }
    return {
      intentKind: 'player.goal.choose',
      payload: {
        playerGoal: {
          id: 'player',
          aspirationCode: aspiration.code,
          statement: aspiration.statement,
          chosenAt: { ...context.worldTime },
        },
      },
    }
  }, viewHead)
}

/** 正式科举最小链：三个动作都只读同一账本投影，不接受 UI 传入考生、科次或结果。 */
export function registerP7bExam(viewHead?: number): Promise<P7bDocumentCommandResult> {
  return runP7bPlayerCommand(context => {
    const projection = rebuildExamBoard(context.events)
    if (projection.stage !== 'idle') return { blocked: 'p7b-exam-registration-out-of-order' }
    return {
      intentKind: 'exam.register',
      payload: {
        examCode: p7bExamConfig.examCode,
        candidate: context.personId,
        registeredAt: { day: context.worldTime.day, period: context.worldTime.period },
      },
    }
  }, viewHead)
}

export function sitP7bExam(viewHead?: number): Promise<P7bDocumentCommandResult> {
  return runP7bPlayerCommand(context => {
    const projection = rebuildExamBoard(context.events)
    if (projection.stage !== 'registered') return { blocked: 'p7b-exam-sitting-out-of-order' }
    if (!isExamSittingOpenAt(context.worldTime)) return { blocked: 'p7b-exam-sitting-deadline-passed' }
    return {
      intentKind: 'exam.sit',
      payload: {
        examCode: p7bExamConfig.examCode,
        candidate: context.personId,
        satAt: { day: context.worldTime.day, period: context.worldTime.period },
        resultAvailableAt: (() => {
          const available = examResultAvailableAt(context.worldTime)
          return { day: available.day, period: available.period }
        })(),
      },
    }
  }, viewHead)
}

export function publishP7bExamResult(viewHead?: number): Promise<P7bDocumentCommandResult> {
  return runP7bPlayerCommand(context => {
    const projection = rebuildExamBoard(context.events)
    if (projection.stage !== 'awaiting-result' || !projection.sitting) return { blocked: 'p7b-exam-result-out-of-order' }
    if (compareWorldTime(context.worldTime, projection.sitting.resultAvailableAt) < 0) {
      return { blocked: 'p7b-exam-result-not-yet-available' }
    }
    return {
      intentKind: 'exam.publish-result',
      source: 'rule',
      actor: 'p7b-exam-rule',
      payload: {
        examCode: p7bExamConfig.examCode,
        candidate: context.personId,
        outcome: p7bExamConfig.outcome,
        publishedAt: {
          day: projection.sitting.resultAvailableAt.day,
          period: projection.sitting.resultAvailableAt.period,
        },
      },
    }
  }, viewHead)
}

/**
 * 案头签发一份文书（本版只开详文与呈文）。
 * - 签发人、持有人都是本卷玩家；副本来源记 `not-generated`，不伪造抄本。
 * - 文书 id 用「世界 + 签发时的账本长度」拼装；重复签发由命令层与投影两处拒。
 * - 只写一条 `document.issued`：不结算事务、不改世界时、不动存档。
 */
export async function issueP7bOpeningDocument(
  kind: P7bIssuableDocumentKind = 'xiangwen',
  viewHead?: number,
): Promise<P7bDocumentCommandResult> {
  return runP7bPlayerCommand(context => {
    const projection = rebuildDocumentProjection(context.events)
    const id = `document:${context.worldId}:${context.events.length + 1}`
    if (projection.documents.some(item => String(item.id) === id)) {
      return { blocked: 'p7b-document-id-collision' }
    }
    return {
      intentKind: 'document.issue',
      payload: {
        document: {
          id,
          kind,
          issuer: context.personId,
          holder: context.personId,
          copyOf: { kind: 'not-generated' },
          version: 1,
          subjectRefs: [],
          visibility: { observer: context.personId, level: 'private' },
          status: 'issued',
        },
      },
    }
  }, viewHead)
}

/** 玩家批语只作该次流转的 Field<string>；限制长度，空白仍保留 unknown 语义。 */
export const P7B_DOCUMENT_NOTE_MAX_LENGTH = 240

/**
 * 对一份「已签发」文书下一句批语（准／驳）。
 *
 * 前置只认账本投影里的当前状态：已经批过、驳过或未知文书一律拒绝，
 * 不在界面预扣、不凭本地缓存判重。批语只取玩家输入并去除首尾空白；
 * 空白仍写 unknown，界面与 AI 均不代写。
 */
export async function decideP7bOpeningDocument(
  documentId: string,
  action: 'endorsed' | 'rejected',
  note = '',
  viewHead?: number,
): Promise<P7bDocumentCommandResult> {
  return runP7bPlayerCommand(context => {
    const normalizedNote = note.trim()
    if (normalizedNote.length > P7B_DOCUMENT_NOTE_MAX_LENGTH) return { blocked: 'p7b-document-note-too-long' }
    const projection = rebuildDocumentProjection(context.events)
    const current = projection.documents.find(item => String(item.id) === documentId)
    if (!current) return { blocked: 'p7b-document-unknown' }
    if (current.status !== 'issued') return { blocked: 'p7b-document-not-open' }
    return {
      intentKind: 'document.transition',
      payload: {
        documentId,
        action,
        actor: context.personId,
        at: { day: context.worldTime.day, period: context.worldTime.period },
        note: normalizedNote ? field.value(normalizedNote) : field.unknown,
      },
    }
  }, viewHead)
}

/**
 * 文书流转：已签发 → 出示（仍可结批）；已批准 → 用印 → 归档。
 *
 * 出示保持已签发状态并递增版本；驳回不在本路径另行转正或归档。
 * 未知文书与越序动作在提交前拒绝；三类动作只追加既有 document.transitioned，
 * note 保持 unknown，不代写批语。
 */
export async function transitionP7bOpeningDocument(
  documentId: string,
  action: 'presented' | 'sealed' | 'filed',
  viewHead?: number,
): Promise<P7bDocumentCommandResult> {
  return runP7bPlayerCommand(context => {
    const projection = rebuildDocumentProjection(context.events)
    const current = projection.documents.find(item => String(item.id) === documentId)
    if (!current) return { blocked: 'p7b-document-unknown' }
    if (action === 'presented' && current.status !== 'issued') {
      return { blocked: 'p7b-document-present-requires-issued' }
    }
    if (action === 'sealed' && current.status !== 'endorsed') {
      return { blocked: 'p7b-document-seal-requires-endorsed' }
    }
    if (action === 'filed' && current.status !== 'sealed') {
      return { blocked: 'p7b-document-file-requires-sealed' }
    }
    return {
      intentKind: 'document.transition',
      payload: {
        documentId,
        action,
        actor: context.personId,
        at: { day: context.worldTime.day, period: context.worldTime.period },
        note: field.unknown,
      },
    }
  }, viewHead)
}

/**
 * 账房报部二选一（照簿开报 / 据实开报）。
 *
 * - 载荷只有 `choice`（C-BIZ 冻结形状）：本版不录数额、不结算、不改世界时。
 * - 前置由 `planLedgerReport` 按账本投影给出，界面不另立「报过没有」的一套；
 *   一经报部不再改口，重复报部由命令层与投影两处拒。
 * - 只写一条 `ledger.reported`，不动存档、不动预览档。
 */
export async function reportP7bLedger(choice: LedgerReportChoice, viewHead?: number): Promise<P7bDocumentCommandResult> {
  return runP7bPlayerCommand(context => {
    const projection = rebuildDocumentProjection(context.events)
    if (planLedgerReport(projection.reports) !== 'fresh') return { blocked: 'p7b-ledger-already-reported' }
    return { intentKind: 'ledger.report', payload: { choice } }
  }, viewHead)
}
