import {
  createEventRegistry,
  freezeEventRegistry,
  registerEventSchema,
  type EventRegistry,
  type EventSchemaValidator,
} from '../domain/event-registry'
import { isNpcWorldTick } from './npc-autonomy'

export type PreviewRuntimeEventKind =
  | 'goal.selected'
  | 'document.remembered'
  | 'ledger.remembered'
  | 'ledger.reported'
  | 'person.asked'
  | 'records.audited'
  | 'river.probed'
  | 'plan.previewed'
  | 'river.plan.confirmed'
  | 'banquet.choice'
  | 'official.action'
  | 'world.event.resolved'
  | 'day.advanced'
  | 'aftermath.closed'
  | 'candidate.validated'
  | 'ai.generated-event.resolved'

export const PREVIEW_RUNTIME_REGISTRY_ID = 'guanyuan.preview-runtime'
export const PREVIEW_RUNTIME_REGISTRY_VERSION = '0.3.0'
export const PREVIEW_RUNTIME_SCHEMA_VERSION = 1

type RecordValue = Record<string, unknown>

function isRecord(value: unknown): value is RecordValue {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function hasExactKeys(value: RecordValue, keys: readonly string[]): boolean {
  const actual = Object.keys(value)
  return actual.length === keys.length && actual.every(key => keys.includes(key))
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function stringList(value: unknown, minimum = 0): value is string[] {
  return Array.isArray(value) && value.length >= minimum
    && value.every(item => nonEmptyString(item))
}

function emptyPayload(value: unknown): boolean {
  return isRecord(value) && hasExactKeys(value, [])
}

function dayAdvancedPayload(value: unknown): boolean {
  if (emptyPayload(value)) return true
  return isRecord(value) && hasExactKeys(value, ['tick']) && isNpcWorldTick(value.tick)
}

function oneString(key: string): EventSchemaValidator {
  return payload => isRecord(payload) && hasExactKeys(payload, [key]) && nonEmptyString(payload[key])
}

function selectedIdsPayload(payload: unknown): boolean {
  if (!isRecord(payload) || !hasExactKeys(payload, ['selectedIds']) || !stringList(payload.selectedIds, 2)) return false
  return payload.selectedIds.length <= 8 && new Set(payload.selectedIds).size === payload.selectedIds.length
}

function ledgerReportPayload(payload: unknown): boolean {
  return isRecord(payload) && hasExactKeys(payload, ['choice'])
    && (payload.choice === 'book' || payload.choice === 'actual')
}

function riverPlanPayload(payload: unknown): boolean {
  if (!isRecord(payload) || !hasExactKeys(payload, ['plan']) || !isRecord(payload.plan)) return false
  const plan = payload.plan
  const legacyKeys = ['leader', 'leaderName', 'material', 'labor', 'supervisor', 'detail']
  const currentKeys = [...legacyKeys, 'guarantee']
  const legacyPayload = hasExactKeys(plan, legacyKeys)
  const currentPayload = hasExactKeys(plan, currentKeys) && plan.guarantee === true
  if (!legacyPayload && !currentPayload) return false
  return plan.leader === 'foreman'
    && plan.leaderName === '赵九河'
    && typeof plan.material === 'number' && Number.isInteger(plan.material) && plan.material >= 8 && plan.material <= 10
    && typeof plan.labor === 'number' && Number.isInteger(plan.labor) && plan.labor >= 30 && plan.labor <= 50
    && plan.labor % 5 === 0
    && ['县丞会勘 · 工头监作', '仅工头监作 · 暂无会勘', '请河工幕友估工 · 县丞会勘'].includes(String(plan.supervisor))
    && plan.detail === `${plan.leaderName}主办 · 料${plan.material}垛 · 夫${plan.labor}人 · ${plan.supervisor}`
}

function banquetChoicePayload(payload: unknown): boolean {
  return isRecord(payload) && hasExactKeys(payload, ['choice'])
    && (payload.choice === 'attend' || payload.choice === 'delegate' || payload.choice === 'audit')
}

function officialActionPayload(payload: unknown): boolean {
  return isRecord(payload) && hasExactKeys(payload, ['key'])
    && ['endorse', 'commissioner', 'files', 'citation', 'impeach', 'suppress'].includes(String(payload.key))
}

function worldEventPayload(payload: unknown): boolean {
  return isRecord(payload) && hasExactKeys(payload, ['eventId', 'optionId'])
    && nonEmptyString(payload.eventId) && nonEmptyString(payload.optionId)
}

function generatedEventResolutionPayload(payload: unknown): boolean {
  if (!isRecord(payload) || !hasExactKeys(payload, ['generatedEventId', 'optionId', 'effect', 'result', 'refs'])) return false
  return typeof payload.generatedEventId === 'string' && payload.generatedEventId.startsWith('ai-')
    && nonEmptyString(payload.optionId) && nonEmptyString(payload.effect)
    && typeof payload.result === 'string' && payload.result.length >= 1 && payload.result.length <= 140
    && Array.isArray(payload.refs) && payload.refs.length <= 4 && payload.refs.every(nonEmptyString)
}

const definitions: readonly {
  readonly kind: Exclude<PreviewRuntimeEventKind, 'candidate.validated'>
  readonly validate: EventSchemaValidator
}[] = [
  { kind: 'goal.selected', validate: oneString('goalId') },
  { kind: 'document.remembered', validate: selectedIdsPayload },
  { kind: 'ledger.remembered', validate: selectedIdsPayload },
  { kind: 'ledger.reported', validate: ledgerReportPayload },
  { kind: 'person.asked', validate: oneString('personId') },
  { kind: 'records.audited', validate: emptyPayload },
  { kind: 'river.probed', validate: emptyPayload },
  { kind: 'plan.previewed', validate: emptyPayload },
  { kind: 'river.plan.confirmed', validate: riverPlanPayload },
  { kind: 'banquet.choice', validate: banquetChoicePayload },
  { kind: 'official.action', validate: officialActionPayload },
  { kind: 'world.event.resolved', validate: worldEventPayload },
  { kind: 'day.advanced', validate: dayAdvancedPayload },
  { kind: 'aftermath.closed', validate: emptyPayload },
  { kind: 'ai.generated-event.resolved', validate: generatedEventResolutionPayload },
]

/**
 * Creates the finite v0.3.0 registry for the current playable preview.
 * Existing kind schemas are unchanged from 0.2.0; no Q17 draft kind is admitted.
 * candidate.validated is intentionally not registered here: W3-D/W3-E
 * validate it as a fixed built-in ledger control event.
 */
export function createPreviewRuntimeRegistry(): EventRegistry<PreviewRuntimeEventKind> {
  let registry = createEventRegistry<PreviewRuntimeEventKind>(
    PREVIEW_RUNTIME_REGISTRY_ID,
    PREVIEW_RUNTIME_REGISTRY_VERSION,
  )
  for (const definition of definitions) {
    const result = registerEventSchema(registry, {
      kind: definition.kind,
      schemaVersion: PREVIEW_RUNTIME_SCHEMA_VERSION,
      validate: definition.validate,
    })
    if (result.status !== 'registered') throw new Error(`preview-runtime-registry-${result.status}`)
    registry = result.registry
  }
  const frozen = freezeEventRegistry(registry)
  if (frozen.status !== 'frozen') throw new Error(`preview-runtime-registry-${frozen.status}`)
  return frozen.registry
}
