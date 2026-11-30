import type { WorldId } from '../domain/event-ledger'
import { brandedId } from '../domain/shared/ids'
import { field } from '../domain/shared/field'
import type { WorldTime } from '../domain/shared/world-time'
import type { WorldBootstrapMetadata } from '../domain/world/metadata'
import type { OwnerIdentityPort } from '../application/identity/owner'
import {
  startOwnerPlayerRuntime,
  type OwnerPlayerRuntimeStartupDependencies,
  type OwnerWorldInitializationPort,
} from '../application/identity/owner-player-runtime-startup'
import type { WorldCommandAuthorizationPolicy } from '../application/world/authorization-gate'
import type { WorldBootstrapRequest } from '../application/world/bootstrap'
import type { GenesisPersonFactoryPort } from '../application/world/genesis'
import { initializeWorldThroughPorts } from '../application/world/initialize'
import { createBrowserLocalDevelopmentOwnerIdentityPort } from '../infrastructure/local-owner-identity'
import { IndexedDbWorldRuntime } from '../persistence/indexeddb-world-runtime'
import { provisionalExamConfig } from './imperial-exam-preview'

export const p7bOpeningConfig = Object.freeze({
  id: 'p7b-jiajing-2-peixian',
  label: 'P7b · 嘉靖二年·沛县',
  historicalCoordinate: Object.freeze({
    display: '明嘉靖二年（1523）',
    dynasty: '明',
    reignTitle: '嘉靖',
    reignYear: 2,
    ceYear: 1523,
    authority: 'owner-approved-2026-11-30',
  }),
  location: Object.freeze({
    display: '南直隶徐州直隶州所属沛县',
    code: 'pei-county',
  }),
  exam: provisionalExamConfig,
  genesis: Object.freeze({
    scenarioPackId: 'scenario:p7b-jiajing-2-peixian',
    rulesetVersion: 'ruleset:p7b-provisional-1',
    contentPackVersion: 'content:p7b-opening-1',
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

export interface P7bOpeningReceipt {
  readonly worldId: string
  readonly personId: string
  readonly displayName: string
  readonly genesisEventId: string
  readonly scenarioPackId: string
  readonly locationCode: string
  readonly eventCount: number
  readonly personCount: number
  readonly relationCount: number
  readonly streamHead: number
}

export type P7bOpeningLoadResult =
  | { readonly status: 'missing' }
  | { readonly status: 'incomplete'; readonly worldId: string }
  | { readonly status: 'ready'; readonly receipt: P7bOpeningReceipt }
  | { readonly status: 'rejected'; readonly reason: string }

export type P7bOpeningCreateResult =
  | { readonly status: 'ready'; readonly receipt: P7bOpeningReceipt }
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
  identity: OwnerIdentityPort,
  worldId: WorldId,
): Promise<P7bOpeningLoadResult> {
  const ownerId = await identity.resolve()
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
  const metadata = initialized.payload as WorldBootstrapMetadata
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
  return Object.freeze({
    status: 'ready',
    receipt: Object.freeze({
      worldId: String(worldId),
      personId: String(binding.personId),
      displayName: player.person.displayName,
      genesisEventId: String(binding.genesisEventId),
      scenarioPackId: metadata.scenarioPackId,
      locationCode: metadata.locationCode,
      eventCount: loaded.ledger.events.length,
      personCount: aggregate.persons.length,
      relationCount: aggregate.society.relations.length,
      streamHead: loaded.metadata.streamHead.seq,
    }),
  })
}

export async function loadP7bOpening(): Promise<P7bOpeningLoadResult> {
  if (!import.meta.env.DEV) return { status: 'rejected', reason: 'p7b-opening-development-only' }
  try {
    const runtime = getBrowserRuntime()
    const identity = createBrowserLocalDevelopmentOwnerIdentityPort()
    const ownerId = await identity.resolve()
    const reservation = await runtime.readReservation(ownerId)
    if (!reservation) return { status: 'missing' }
    return await readReceipt(runtime, identity, reservation.worldId)
  } catch {
    return { status: 'rejected', reason: 'p7b-opening-storage-error' }
  }
}

export async function createP7bOpening(displayName: string): Promise<P7bOpeningCreateResult> {
  const normalized = displayName.trim()
  if (!normalized) return { status: 'rejected', reason: 'p7b-opening-name-empty' }
  if (!import.meta.env.DEV) return { status: 'rejected', reason: 'p7b-opening-development-only' }
  try {
    const runtime = getBrowserRuntime()
    const identity = createBrowserLocalDevelopmentOwnerIdentityPort()
    const result = await startOwnerPlayerRuntime(createDependencies(runtime, identity), normalized)
    if (result.status === 'rejected') return { status: 'rejected', reason: result.reason }
    const receipt = await readReceipt(runtime, identity, result.worldId)
    if (receipt.status !== 'ready') {
      return { status: 'rejected', reason: receipt.status === 'rejected' ? receipt.reason : 'p7b-opening-receipt-unavailable' }
    }
    return { status: 'ready', receipt: receipt.receipt }
  } catch {
    return { status: 'rejected', reason: 'p7b-opening-storage-error' }
  }
}
