import type { LedgerEvent, WorldId } from '../domain/event-ledger'
import { brandedId } from '../domain/shared/ids'
import { field } from '../domain/shared/field'
import type { WorldTime } from '../domain/shared/world-time'
import type { WorldBootstrapMetadata } from '../domain/world/metadata'
import type { OwnerId, OwnerIdentityPort } from '../application/identity/owner'
import {
  startOwnerPlayerRuntime,
  type OwnerPlayerRuntimeStartupDependencies,
  type OwnerWorldInitializationPort,
} from '../application/identity/owner-player-runtime-startup'
import type { WorldCommandAuthorizationPolicy } from '../application/world/authorization-gate'
import type { WorldBootstrapRequest } from '../application/world/bootstrap'
import type { GenesisPersonFactoryPort } from '../application/world/genesis'
import { initializeWorldThroughPorts } from '../application/world/initialize'
import { createBrowserLocalOwnerIdentityPort, peekBrowserLocalOwnerId } from '../infrastructure/local-owner-identity'
import { IndexedDbWorldRuntime } from '../persistence/indexeddb-world-runtime'
import { provisionalExamConfig } from './imperial-exam-preview'
import { p7bCalendarConfig, projectP7bCalendar } from './p7b-calendar'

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

export function fingerprintP7bExamConfig(value: unknown = provisionalExamConfig): string {
  const encoded = stableJson(value)
  let hash = 0xcbf29ce484222325n
  for (let index = 0; index < encoded.length; index += 1) {
    hash ^= BigInt(encoded.charCodeAt(index))
    hash = BigInt.asUintN(64, hash * 0x100000001b3n)
  }
  return hash.toString(16).padStart(16, '0')
}

const examFingerprint = fingerprintP7bExamConfig()

export const p7bOpeningConfig = Object.freeze({
  id: 'p7b-jiajing-2-peixian',
  label: 'P7b · 嘉靖二年·沛县',
  historicalCoordinate: p7bCalendarConfig.historicalCoordinate,
  calendar: p7bCalendarConfig,
  location: Object.freeze({
    display: '南直隶徐州直隶州所属沛县',
    code: 'pei-county',
  }),
  exam: provisionalExamConfig,
  examFingerprint,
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

export interface P7bOpeningReceipt {
  readonly worldId: string
  readonly personId: string
  readonly displayName: string
  readonly genesisEventId: string
  readonly scenarioPackId: string
  readonly rulesetVersion: string
  readonly contentPackVersion: string
  readonly locationCode: string
  readonly calendarLabel: string | null
  readonly configCurrent: boolean
  readonly eventCount: number
  readonly personCount: number
  readonly relationCount: number
  readonly streamHead: number
  /** 只读账本尾迹：本卷已入卷事件的投影，供案头/事务盘/存档检阅，不参与判定。 */
  readonly trail: P7bWorldTrail
}

/** 只读事件尾迹条目：标签由 kind 映射，时间由历法只读投影得出，不改写账本。 */
export interface P7bWorldTrailEntry {
  readonly seq: number
  readonly kind: string
  readonly label: string
  readonly at: string | null
}

/**
 * 只读尾迹。`contiguous` 只做核对：序列不从 1 连续即如实报断档，
 * 界面不得据此补写、重排或修复账本。
 */
export interface P7bWorldTrail {
  readonly entries: readonly P7bWorldTrailEntry[]
  readonly head: number
  readonly contiguous: boolean
}

const WORLD_TRAIL_KIND_LABEL: Readonly<Record<string, string>> = Object.freeze({
  'world.initialized': '建立世界',
  'person.created': '立玩家履历',
})

function projectWorldTrail(events: readonly LedgerEvent[], limit = 6): P7bWorldTrail {
  const entries = events.slice(-limit).map(event => Object.freeze({
    seq: event.seq,
    kind: event.kind,
    label: WORLD_TRAIL_KIND_LABEL[event.kind] ?? event.kind,
    at: projectP7bCalendar(event.requestWorldTime)?.label ?? null,
  }))
  const contiguous = events.length > 0 && events.every((event, index) => event.seq === index + 1)
  return Object.freeze({
    entries: Object.freeze(entries),
    head: events.at(-1)?.seq ?? 0,
    contiguous,
  })
}

export type P7bOpeningLoadResult =
  | { readonly status: 'missing' }
  | { readonly status: 'incomplete'; readonly worldId: string }
  | { readonly status: 'ready'; readonly receipt: P7bOpeningReceipt }
  | { readonly status: 'stale'; readonly receipt: P7bOpeningReceipt }
  | { readonly status: 'rejected'; readonly reason: string }

export type P7bOpeningCreateResult =
  | { readonly status: 'ready'; readonly receipt: P7bOpeningReceipt }
  | { readonly status: 'stale'; readonly receipt: P7bOpeningReceipt }
  | { readonly status: 'rejected'; readonly reason: string }

const authorizationPolicy: WorldCommandAuthorizationPolicy = Object.freeze({
  schemaVersion: 'w6-command-authorization/1',
  policyId: 'policy:p7b-opening',
  revision: '1',
  rules: Object.freeze([]),
})

let browserRuntime: IndexedDbWorldRuntime | null = null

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
    create({ worldId, displayName }) {
      const prefix = `p7b:${worldId}:player`
      return Object.freeze({
        id: brandedId<'PersonId'>(`person:${worldId}:player`),
        displayName,
        birth: field.unknown,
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

async function readReceipt(
  runtime: IndexedDbWorldRuntime,
  ownerId: OwnerId,
  worldId: WorldId,
): Promise<P7bOpeningLoadResult> {
  const reservation = await runtime.readReservation(ownerId)
  if (!reservation || reservation.worldId !== worldId) return { status: 'rejected', reason: 'p7b-opening-reservation-mismatch' }
  if (reservation.state !== 'binding-finalized') return { status: 'incomplete', worldId: String(worldId) }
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
    readonly origin?: { readonly kind?: unknown }
  }
  if (player.person?.id !== binding.personId || player.origin?.kind !== 'player-character'
    || typeof player.person.displayName !== 'string' || !player.person.displayName.trim()) {
    return { status: 'rejected', reason: 'p7b-opening-player-genesis-mismatch' }
  }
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
      genesisEventId: String(binding.genesisEventId),
      scenarioPackId: metadata.scenarioPackId,
      rulesetVersion: metadata.rulesetVersion,
      contentPackVersion: metadata.contentPackVersion,
      locationCode: metadata.locationCode,
      calendarLabel: projectP7bCalendar(initialized.requestWorldTime)?.label ?? null,
      configCurrent: compatibility === 'current',
      eventCount: loaded.ledger.events.length,
      personCount: aggregate.persons.length,
      relationCount: aggregate.society.relations.length,
      streamHead: loaded.metadata.streamHead.seq,
      trail: projectWorldTrail(loaded.ledger.events),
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

export async function createP7bOpening(displayName: string): Promise<P7bOpeningCreateResult> {
  const normalized = displayName.trim()
  if (!normalized) return { status: 'rejected', reason: 'p7b-opening-name-empty' }
  try {
    const runtime = getBrowserRuntime()
    const identity = createBrowserLocalOwnerIdentityPort()
    const ownerId = await identity.resolve()
    const result = await startOwnerPlayerRuntime(createDependencies(runtime, identity), normalized)
    if (result.status === 'rejected') return { status: 'rejected', reason: result.reason }
    const receipt = await readReceipt(runtime, ownerId, result.worldId)
    if (receipt.status === 'ready' || receipt.status === 'stale') return { status: receipt.status, receipt: receipt.receipt }
    return { status: 'rejected', reason: receipt.status === 'rejected' ? receipt.reason : 'p7b-opening-receipt-unavailable' }
  } catch (error) {
    return { status: 'rejected', reason: openingRejectionReason(error) }
  }
}
