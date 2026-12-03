/**
 * W6-C — versioned production-world event catalogue.
 *
 * This is a new domain-event registry. It does not mutate the frozen preview
 * registry or alter W3 registry semantics.
 */
import type { JsonValue, LedgerEventInput, LedgerSource } from '../../domain/event-ledger'
import type { Person } from '../../domain/person/model'
import type { PersonOrigin } from '../../domain/person/provenance'
import type { IdentityAssignment, Authorization } from '../../domain/identity/model'
import type { Organization, Relation, RelationClaim, RelationEvidence, Membership, RelationLifecycleStatus } from '../../domain/relations/model'
import type { PersonExposure } from '../../domain/relations/exposure'
import type { EntityRef, FailureKind, KnowledgeEntry, Message, MessagePropagation } from '../../domain/cognition/model'
import type { Goal, PlayerGoal, ScheduleEntry, GoalStatus } from '../../domain/planning/model'
import type { Debt, Asset, AssetRightKind, RightGrant } from '../../domain/economy/model'
import type { WorldBootstrapMetadata } from '../../domain/world/metadata'
import type {
  Document,
  DocumentId,
  DocumentTransitionAction,
  LedgerReportChoice,
} from '../../domain/world/document'
import type { ExamOutcome } from '../../domain/world/exam'
import type { LifeStateFact } from '../../domain/life/state'
import type { WorldBootstrapDescriptor } from './bootstrap'
import {
  createEventRegistry,
  freezeEventRegistry,
  registerEventSchema,
  validateEventPayload,
  withHistoricalEventRegistries,
  type EventRegistry,
  type EventSchemaValidator,
  type EventSchemaValidationResult,
} from '../../domain/event-registry'
import type { PersonId, EventId } from '../../domain/shared/ids'
import type { WorldTime } from '../../domain/shared/world-time'
import { compareWorldTime, isValidWorldTime } from '../../domain/shared/world-time'

export type WorldDomainEventKind =
  | 'world.initialized'
  | 'world.time.advanced'
  | 'life.state.fact.recorded'
  | 'person.created'
  | 'organization.registered'
  | 'identity.assignment.added'
  | 'authorization.granted'
  | 'relation.created'
  | 'relation.claim.recorded'
  | 'relation.evidence.recorded'
  | 'knowledge.recorded'
  | 'message.sent'
  | 'message.stage.recorded'
  | 'message.failed'
  | 'message.propagated'
  | 'organization.membership.added'
  | 'organization.membership.ended'
  | 'relation.lifecycle.changed'
  | 'goal.created'
  | 'goal.status.changed'
  | 'player.goal.chosen'
  | 'schedule.entry.planned'
  | 'debt.recorded'
  | 'debt.settled'
  | 'asset.registered'
  | 'asset.custody.transferred'
  | 'asset.right.granted'
  | 'asset.right.revoked'
  | 'person.exposure.recorded'
  | 'schedule.entry.execution.recorded'
  | 'schedule.entry.deviation.recorded'
  | 'person.import.rolled_back'
  | 'document.issued'
  | 'document.transitioned'
  | 'ledger.reported'
  | 'exam.registration.submitted'
  | 'exam.sat'
  | 'exam.result.published'

export type PersonCreationData = Omit<Person, 'lifeState' | 'archiveState' | 'death'>
export type IdentityAssignmentCreationData = Omit<IdentityAssignment, 'validFrom' | 'validTo' | 'sourceEvent'>
export type AuthorizationGrantData = Omit<Authorization,
  'grantedBy' | 'validFrom' | 'validTo' | 'revokedBy' | 'revokedAt'>
export type RelationCreationData = Pick<Relation, 'id' | 'from' | 'to' | 'type' | 'visibility'>
export type RelationClaimCreationData = Omit<RelationClaim, 'assertedAt' | 'sourceEvent'>
export type RelationEvidenceCreationData = Omit<RelationEvidence, 'sourceEvent'>
export type KnowledgeCreationData = Omit<KnowledgeEntry, 'sourceEvent' | 'acquiredAt'>
export type MessageCreationData = Pick<Message, 'id' | 'sender' | 'recipient' | 'channel' | 'contentRefs' | 'parentMessage' | 'distortion'>
export type MessageStage = 'delivered' | 'read' | 'understood' | 'replied'
export type MessagePropagationCreationData = Omit<MessagePropagation, 'propagatedAt'>
export type MembershipCreationData = Omit<Membership, 'validFrom' | 'validTo' | 'sourceEvent'>
export type GoalCreationData = Pick<Goal, 'id' | 'person' | 'statement' | 'priority' | 'visibility'>
export type GoalTerminalStatus = Extract<GoalStatus, 'achieved' | 'abandoned' | 'failed'>
export type ScheduleEntryCreationData = Pick<ScheduleEntry, 'id' | 'scope' | 'person' | 'day' | 'period' | 'action' | 'place' | 'visibility'>
export type ScheduleExecutionData = { readonly scheduleId: ScheduleEntry['id']; readonly resultEventId: import('../../domain/shared/ids').EventId }
export type ScheduleDeviationData = { readonly scheduleId: ScheduleEntry['id']; readonly reason: string }
export type PersonImportRollbackData = {
  readonly person: PersonId
  readonly importEvent: EventId
  readonly reason: string
}
export interface DocumentTransitionData {
  readonly documentId: DocumentId
  readonly action: DocumentTransitionAction
  readonly actor: PersonId | string
  readonly at: WorldTime
  readonly note: { readonly kind: 'value'; readonly value: string }
    | { readonly kind: 'unknown' | 'not-generated' | 'n/a' }
}
export type DebtCreationData = Pick<Debt, 'id' | 'creditor' | 'debtor' | 'principal' | 'kind'>
export type AssetCreationData = Pick<Asset, 'id' | 'kind' | 'quantity' | 'custody' | 'valuation'>
export type AssetRightGrantData = Omit<RightGrant, 'grantedBy'>
export type PersonExposureCreationData = Pick<PersonExposure, 'id' | 'observer' | 'subject' | 'kind'>
export type LifeStateFactCreationData =
  | Omit<Extract<LifeStateFact, { readonly domain: 'body' }>, 'sourceEvent' | 'at'>
  | Omit<Extract<LifeStateFact, { readonly domain: 'mind' }>, 'sourceEvent' | 'at'>

export interface WorldDomainEventPayloadMap {
  readonly 'world.initialized': WorldBootstrapMetadata
  readonly 'world.time.advanced': { readonly from: WorldTime; readonly to: WorldTime }
  readonly 'life.state.fact.recorded': { readonly fact: LifeStateFactCreationData }
  readonly 'person.created': { readonly person: PersonCreationData; readonly origin: PersonOrigin }
  readonly 'organization.registered': { readonly organization: Organization }
  readonly 'identity.assignment.added': { readonly assignment: IdentityAssignmentCreationData }
  readonly 'authorization.granted': { readonly authorization: AuthorizationGrantData }
  readonly 'relation.created': { readonly relation: RelationCreationData }
  readonly 'relation.claim.recorded': { readonly claim: RelationClaimCreationData }
  readonly 'relation.evidence.recorded': { readonly evidence: RelationEvidenceCreationData }
  readonly 'knowledge.recorded': { readonly entry: KnowledgeCreationData }
  readonly 'message.sent': { readonly message: MessageCreationData }
  readonly 'message.stage.recorded': { readonly messageId: string; readonly stage: MessageStage }
  readonly 'message.failed': { readonly messageId: string; readonly failureCode: string }
  readonly 'message.propagated': { readonly propagation: MessagePropagationCreationData }
  readonly 'organization.membership.added': { readonly membership: MembershipCreationData }
  readonly 'organization.membership.ended': { readonly membershipId: string }
  readonly 'relation.lifecycle.changed': { readonly relationId: string; readonly status: RelationLifecycleStatus }
  readonly 'goal.created': { readonly goal: GoalCreationData }
  readonly 'goal.status.changed': { readonly goalId: string; readonly status: GoalTerminalStatus }
  readonly 'player.goal.chosen': { readonly playerGoal: PlayerGoal }
  readonly 'schedule.entry.planned': { readonly entry: ScheduleEntryCreationData }
  readonly 'debt.recorded': { readonly debt: DebtCreationData }
  readonly 'debt.settled': { readonly debtId: string }
  readonly 'asset.registered': { readonly asset: AssetCreationData }
  readonly 'asset.custody.transferred': { readonly assetId: string; readonly fromPersonId: string; readonly toPersonId: string }
  readonly 'asset.right.granted': { readonly assetId: string; readonly rightKind: AssetRightKind; readonly grant: AssetRightGrantData }
  readonly 'asset.right.revoked': { readonly grantId: string }
  readonly 'person.exposure.recorded': { readonly exposure: PersonExposureCreationData }
  readonly 'schedule.entry.execution.recorded': ScheduleExecutionData
  readonly 'schedule.entry.deviation.recorded': ScheduleDeviationData
  readonly 'person.import.rolled_back': PersonImportRollbackData
  readonly 'document.issued': { readonly document: Document }
  readonly 'document.transitioned': DocumentTransitionData
  readonly 'ledger.reported': { readonly choice: LedgerReportChoice }
  readonly 'exam.registration.submitted': {
    readonly examCode: string
    readonly candidate: PersonId
    readonly registeredAt: WorldTime
  }
  readonly 'exam.sat': {
    readonly examCode: string
    readonly candidate: PersonId
    readonly satAt: WorldTime
    readonly resultAvailableAt: WorldTime
  }
  readonly 'exam.result.published': {
    readonly examCode: string
    readonly candidate: PersonId
    readonly outcome: ExamOutcome
    readonly publishedAt: WorldTime
  }
}

export type WorldDomainEventInput<Kind extends WorldDomainEventKind = WorldDomainEventKind> =
  Omit<LedgerEventInput<Kind>, 'payload'> & { readonly payload: WorldDomainEventPayloadMap[Kind] }

type JsonRecord = { readonly [key: string]: JsonValue }

function isRecord(value: JsonValue): value is JsonRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function hasExactKeys(
  value: JsonRecord,
  required: readonly string[],
  optional: readonly string[] = [],
): boolean {
  const keys = Object.keys(value)
  const allowed = new Set([...required, ...optional])
  return required.every(key => Object.prototype.hasOwnProperty.call(value, key))
    && keys.every(key => allowed.has(key))
}

function isNonEmptyString(value: JsonValue | undefined): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function isStringArray(value: JsonValue | undefined): value is readonly string[] {
  return Array.isArray(value) && value.every(item => isNonEmptyString(item))
}

function isField<T extends JsonValue>(
  value: JsonValue | undefined,
  isValue: (value: JsonValue) => value is T,
): boolean {
  if (!value || !isRecord(value) || typeof value.kind !== 'string') return false
  if (value.kind === 'value') {
    return hasExactKeys(value, ['kind', 'value']) && isValue(value.value)
  }
  return ['unknown', 'not-generated', 'n/a'].includes(value.kind)
    && hasExactKeys(value, ['kind'])
}

function isWorldTimeValue(value: JsonValue): value is JsonValue {
  return isValidWorldTime(value as unknown as WorldTime)
}

function isHistoricalMinisterAllowListEntry(value: JsonValue): boolean {
  if (!isRecord(value) || !hasExactKeys(value, [
    'personId', 'displayName', 'category', 'evidenceRefs', 'validFrom', 'validThrough', 'scope',
  ])) return false
  if (![value.personId, value.displayName].every(isNonEmptyString)
    || value.category !== 'famous-minister'
    || !isStringArray(value.evidenceRefs)
    || value.evidenceRefs.length === 0
    || !isWorldTimeValue(value.validFrom)
    || (value.validThrough !== null && (!isWorldTimeValue(value.validThrough)
      || compareWorldTime(value.validThrough as unknown as WorldTime, value.validFrom as unknown as WorldTime) < 0))
    || !isRecord(value.scope)
    || typeof value.scope.kind !== 'string') return false
  if (value.scope.kind === 'world') return hasExactKeys(value.scope, ['kind'])
  return value.scope.kind === 'location'
    && hasExactKeys(value.scope, ['kind', 'locationCode'])
    && isNonEmptyString(value.scope.locationCode)
}

function isBootstrapMetadata(value: JsonValue): value is JsonValue {
  if (!isRecord(value) || !hasExactKeys(value, [
    'scenarioPackId', 'rulesetVersion', 'contentPackVersion', 'seed',
    'seedFingerprint', 'locationCode', 'populationPolicyVersion', 'historicalNameAllowList',
  ])) return false
  if (![value.scenarioPackId, value.rulesetVersion, value.contentPackVersion,
    value.seedFingerprint, value.locationCode, value.populationPolicyVersion].every(isNonEmptyString)
    || !Array.isArray(value.historicalNameAllowList)
    || !value.historicalNameAllowList.every(isHistoricalMinisterAllowListEntry)) return false
  const ids = value.historicalNameAllowList.map(entry => (entry as JsonRecord).personId)
  const names = value.historicalNameAllowList.map(entry => (entry as JsonRecord).displayName)
  return new Set(ids).size === ids.length && new Set(names).size === names.length
}

function isPersonOrigin(value: JsonValue | undefined): boolean {
  if (!value || !isRecord(value) || typeof value.kind !== 'string') return false
  if (value.kind === 'seeded-random') {
    return hasExactKeys(value, ['kind', 'candidateId', 'seedFingerprint', 'roleCode', 'populationTier'])
      && [value.candidateId, value.seedFingerprint, value.roleCode].every(isNonEmptyString)
      && ['county', 'grassroots', 'other'].includes(String(value.populationTier))
  }
  if (value.kind === 'historical-minister') {
    if (!hasExactKeys(value,
      ['kind', 'category', 'evidenceRefs', 'validFrom', 'validThrough', 'scope'])) return false
    if (value.category !== 'famous-minister' || !isStringArray(value.evidenceRefs)
      || value.evidenceRefs.length === 0 || !isWorldTimeValue(value.validFrom)) return false
    if (value.validThrough !== null && !isWorldTimeValue(value.validThrough)) return false
    if (!isRecord(value.scope) || typeof value.scope.kind !== 'string') return false
    if (value.scope.kind === 'world') return hasExactKeys(value.scope, ['kind'])
    return value.scope.kind === 'location'
      && hasExactKeys(value.scope, ['kind', 'locationCode'])
      && isNonEmptyString(value.scope.locationCode)
  }
  if (value.kind === 'preview-imported') {
    // C-R4：只带预览来源坐标与导入请求 id，不带预览侧人员 id（不双 id 并存）。
    // C-R4B2：可带 `playerCharacter: true` 标记玩家角色候选；旧卷缺省视为 false，
    // 不新增必填字段、不改旧档形状；出现 false / 其它值一律拒绝（不静默归一）。
    const baseKeys = ['kind', 'previewWorldId', 'slug', 'importClientRequestId']
    const coordinatesValid = [value.previewWorldId, value.slug, value.importClientRequestId].every(isNonEmptyString)
    if (!coordinatesValid) return false
    if (value.playerCharacter === undefined) return hasExactKeys(value, baseKeys)
    return value.playerCharacter === true
      && hasExactKeys(value, [...baseKeys, 'playerCharacter'])
  }
  return value.kind === 'player-character' && hasExactKeys(value, ['kind'])
}

function isPersonOriginForVersion(value: JsonValue | undefined, allowPreviewImport: boolean): boolean {
  if (value && isRecord(value) && value.kind === 'preview-imported' && !allowPreviewImport) return false
  return isPersonOrigin(value)
}

function isPersonCreationPayload(payload: JsonValue, allowPreviewImport = true): boolean {
  if (!isRecord(payload) || !hasExactKeys(payload, ['person', 'origin']) || !isRecord(payload.person)) return false
  const person = payload.person
  if (!hasExactKeys(person,
    ['id', 'displayName', 'birth', 'capability', 'stateDomains', 'history'],
    ['fixture'])) return false
  if (![person.id, person.displayName, person.capability, person.history].every(isNonEmptyString)) return false
  if (!isField(person.birth, isWorldTimeValue)) return false
  if (person.fixture !== undefined && !isField(person.fixture, isNonEmptyString)) return false
  if (!isRecord(person.stateDomains)
    || !hasExactKeys(person.stateDomains, ['body', 'mind', 'knowledge', 'goals', 'scheduleScope', 'economy', 'location'])) {
    return false
  }
  const domains = person.stateDomains
  return [domains.body, domains.mind, domains.knowledge, domains.scheduleScope, domains.economy, domains.location]
    .every(isNonEmptyString)
    && isStringArray(domains.goals)
    && isPersonOriginForVersion(payload.origin, allowPreviewImport)
}

function isOrganizationPayload(payload: JsonValue): boolean {
  if (!isRecord(payload) || !hasExactKeys(payload, ['organization']) || !isRecord(payload.organization)) return false
  const organization = payload.organization
  return hasExactKeys(organization, ['id', 'type', 'name', 'purpose', 'region', 'rules'])
    && [organization.id, organization.type, organization.name, organization.purpose, organization.region].every(isNonEmptyString)
    && isStringArray(organization.rules)
}

function isVisibility(value: JsonValue | undefined): boolean {
  return !!value && isRecord(value)
    && hasExactKeys(value, ['observer', 'level'])
    && (value.observer === 'player' || isNonEmptyString(value.observer))
    && ['public', 'contact', 'private', 'secret'].includes(String(value.level))
}

function isIdentityAssignmentPayload(payload: JsonValue): boolean {
  if (!isRecord(payload) || !hasExactKeys(payload, ['assignment']) || !isRecord(payload.assignment)) return false
  const assignment = payload.assignment
  return hasExactKeys(assignment, ['id', 'person', 'axis', 'code', 'visibility', 'certainty'])
    && [assignment.id, assignment.person, assignment.code].every(isNonEmptyString)
    && ['institutional', 'social', 'family', 'organizational'].includes(String(assignment.axis))
    && ['confirmed', 'reported', 'suspected', 'unverified'].includes(String(assignment.certainty))
    && isVisibility(assignment.visibility)
}

function isAuthorizationScope(value: JsonValue | undefined): boolean {
  if (!value || !isRecord(value) || typeof value.kind !== 'string') return false
  if (value.kind === 'world') return hasExactKeys(value, ['kind'])
  if (value.kind === 'institution') return hasExactKeys(value, ['kind', 'institution']) && isNonEmptyString(value.institution)
  if (value.kind === 'office') return hasExactKeys(value, ['kind', 'office']) && isNonEmptyString(value.office)
  if (value.kind === 'person') return hasExactKeys(value, ['kind', 'person']) && isNonEmptyString(value.person)
  return false
}

function isAuthorizationPayload(payload: JsonValue): boolean {
  if (!isRecord(payload) || !hasExactKeys(payload, ['authorization']) || !isRecord(payload.authorization)) return false
  const authorization = payload.authorization
  return hasExactKeys(authorization, ['id', 'principal', 'permission', 'scope', 'revocable'])
    && [authorization.id, authorization.principal, authorization.permission].every(isNonEmptyString)
    && typeof authorization.revocable === 'boolean'
    && isAuthorizationScope(authorization.scope)
}

function isRelationPayload(payload: JsonValue): boolean {
  if (!isRecord(payload) || !hasExactKeys(payload, ['relation']) || !isRecord(payload.relation)) return false
  const relation = payload.relation
  return hasExactKeys(relation, ['id', 'from', 'to', 'type', 'visibility'])
    && [relation.id, relation.from, relation.to, relation.type].every(isNonEmptyString)
    && isVisibility(relation.visibility)
}

function isRelationClaimPayload(payload: JsonValue): boolean {
  if (!isRecord(payload) || !hasExactKeys(payload, ['claim']) || !isRecord(payload.claim)) return false
  const claim = payload.claim
  return hasExactKeys(claim, ['id', 'relation', 'claimant', 'certainty'])
    && [claim.id, claim.relation].every(isNonEmptyString)
    && (claim.claimant === 'player' || isNonEmptyString(claim.claimant))
    && ['confirmed', 'reported', 'suspected', 'unverified'].includes(String(claim.certainty))
}

function isEvidenceReference(value: JsonValue | undefined): boolean {
  if (!value || !isRecord(value) || !hasExactKeys(value, ['kind', 'id']) || !isNonEmptyString(value.id)) {
    return false
  }
  return ['event', 'person', 'organization', 'document'].includes(String(value.kind))
}

function isRelationEvidencePayload(payload: JsonValue): boolean {
  if (!isRecord(payload) || !hasExactKeys(payload, ['evidence']) || !isRecord(payload.evidence)) return false
  const evidence = payload.evidence
  return hasExactKeys(evidence, ['id', 'claim', 'evidence', 'weight'])
    && [evidence.id, evidence.claim].every(isNonEmptyString)
    && isEvidenceReference(evidence.evidence)
    && ['direct', 'corroborating', 'hearsay'].includes(String(evidence.weight))
}

function isEntityRef(value: JsonValue | undefined): value is JsonValue {
  return !!value && isRecord(value)
    && hasExactKeys(value, ['kind', 'id'])
    && isNonEmptyString(value.id)
    && ['person', 'relation', 'claim', 'office', 'org', 'asset', 'debt', 'event', 'knowledge', 'message']
      .includes(String(value.kind))
}

function isKnowledgePayload(payload: JsonValue): boolean {
  if (!isRecord(payload) || !hasExactKeys(payload, ['entry']) || !isRecord(payload.entry)) return false
  const entry = payload.entry
  return hasExactKeys(entry, ['id', 'holder', 'subject', 'proposition', 'stance', 'secrecy'])
    && [entry.id, entry.holder, entry.proposition].every(isNonEmptyString)
    && isEntityRef(entry.subject)
    && ['known', 'believed', 'suspected', 'misunderstood'].includes(String(entry.stance))
    && ['public', 'private', 'secret'].includes(String(entry.secrecy))
}

function isMessagePayload(payload: JsonValue): boolean {
  if (!isRecord(payload) || !hasExactKeys(payload, ['message']) || !isRecord(payload.message)) return false
  const message = payload.message
  return hasExactKeys(message, ['id', 'sender', 'recipient', 'channel', 'contentRefs', 'parentMessage', 'distortion'])
    && [message.id, message.sender, message.recipient, message.channel].every(isNonEmptyString)
    && Array.isArray(message.contentRefs)
    && message.contentRefs.every(isEntityRef)
    && isField(message.parentMessage, isNonEmptyString)
    && typeof message.distortion === 'number'
    && Number.isFinite(message.distortion)
    && message.distortion >= 0
    && message.distortion <= 1
}

function isMessageStagePayload(payload: JsonValue): boolean {
  if (!isRecord(payload) || !hasExactKeys(payload, ['messageId', 'stage'])) return false
  return isNonEmptyString(payload.messageId)
    && ['delivered', 'read', 'understood', 'replied'].includes(String(payload.stage))
}

function isMessageFailurePayload(payload: JsonValue): boolean {
  return isRecord(payload) && hasExactKeys(payload, ['messageId', 'failureCode'])
    && isNonEmptyString(payload.messageId) && isNonEmptyString(payload.failureCode)
}

function isMessagePropagationPayload(payload: JsonValue): boolean {
  if (!isRecord(payload) || !hasExactKeys(payload, ['propagation']) || !isRecord(payload.propagation)) return false
  const item = payload.propagation
  return hasExactKeys(item, [
    'id', 'message', 'fromHolder', 'toHolder', 'sourceKnowledge', 'resultingKnowledge',
  ])
    && [item.id, item.message, item.fromHolder, item.toHolder].every(isNonEmptyString)
    && isStringArray(item.sourceKnowledge) && item.sourceKnowledge.length > 0
    && isStringArray(item.resultingKnowledge) && item.resultingKnowledge.length > 0
}

function isMembershipPayload(payload: JsonValue): boolean {
  if (!isRecord(payload) || !hasExactKeys(payload, ['membership']) || !isRecord(payload.membership)) return false
  const item = payload.membership
  return hasExactKeys(item, ['id', 'organization', 'person', 'role', 'obligations'])
    && [item.id, item.organization, item.person, item.role].every(isNonEmptyString)
    && isStringArray(item.obligations)
}

function isMembershipEndPayload(payload: JsonValue): boolean {
  return isRecord(payload) && hasExactKeys(payload, ['membershipId']) && isNonEmptyString(payload.membershipId)
}

function isRelationLifecyclePayload(payload: JsonValue): boolean {
  return isRecord(payload) && hasExactKeys(payload, ['relationId', 'status'])
    && isNonEmptyString(payload.relationId)
    && ['active', 'dormant', 'severed'].includes(String(payload.status))
}

function isGoalPayload(payload: JsonValue): boolean {
  if (!isRecord(payload) || !hasExactKeys(payload, ['goal']) || !isRecord(payload.goal)) return false
  const goal = payload.goal
  return hasExactKeys(goal, ['id', 'person', 'statement', 'priority', 'visibility'])
    && [goal.id, goal.person, goal.statement].every(isNonEmptyString)
    && typeof goal.priority === 'number' && Number.isFinite(goal.priority) && goal.priority >= 0
    && isVisibility(goal.visibility)
}

function isGoalStatusPayload(payload: JsonValue): boolean {
  return isRecord(payload) && hasExactKeys(payload, ['goalId', 'status'])
    && isNonEmptyString(payload.goalId)
    && ['achieved', 'abandoned', 'failed'].includes(String(payload.status))
}

function isPlayerGoalChosenPayload(payload: JsonValue): boolean {
  if (!isRecord(payload) || !hasExactKeys(payload, ['playerGoal']) || !isRecord(payload.playerGoal)) return false
  const goal = payload.playerGoal
  return hasExactKeys(goal, ['id', 'aspirationCode', 'statement', 'chosenAt'])
    && goal.id === 'player'
    && isNonEmptyString(goal.aspirationCode)
    && isNonEmptyString(goal.statement)
    && isWorldTimeValue(goal.chosenAt)
}

function isScheduleEntryPayload(payload: JsonValue): boolean {
  if (!isRecord(payload) || !hasExactKeys(payload, ['entry']) || !isRecord(payload.entry)) return false
  const entry = payload.entry
  return hasExactKeys(entry, ['id', 'scope', 'person', 'day', 'period', 'action', 'place', 'visibility'])
    && [entry.id, entry.scope, entry.person, entry.action, entry.place].every(isNonEmptyString)
    && typeof entry.day === 'number' && Number.isInteger(entry.day) && entry.day >= 1
    && ['晨', '午', '暮', '夜'].includes(String(entry.period))
    && isVisibility(entry.visibility)
}

function isDebtPayload(payload: JsonValue): boolean {
  if (!isRecord(payload) || !hasExactKeys(payload, ['debt']) || !isRecord(payload.debt)) return false
  const debt = payload.debt
  return hasExactKeys(debt, ['id', 'creditor', 'debtor', 'principal', 'kind'])
    && [debt.id, debt.creditor, debt.debtor, debt.kind].every(isNonEmptyString)
    && typeof debt.principal === 'number' && Number.isFinite(debt.principal) && debt.principal > 0
}

function isDebtSettlementPayload(payload: JsonValue): boolean {
  return isRecord(payload) && hasExactKeys(payload, ['debtId']) && isNonEmptyString(payload.debtId)
}

function isAssetPayload(payload: JsonValue): boolean {
  if (!isRecord(payload) || !hasExactKeys(payload, ['asset']) || !isRecord(payload.asset)) return false
  const asset = payload.asset
  return hasExactKeys(asset, ['id', 'kind', 'quantity', 'custody', 'valuation'])
    && [asset.id, asset.kind].every(isNonEmptyString)
    && typeof asset.quantity === 'number' && Number.isFinite(asset.quantity) && asset.quantity > 0
    && isField(asset.custody, isNonEmptyString)
    && isField(asset.valuation, (value): value is number => typeof value === 'number' && Number.isFinite(value))
}

function isAssetCustodyTransferPayload(payload: JsonValue): boolean {
  return isRecord(payload)
    && hasExactKeys(payload, ['assetId', 'fromPersonId', 'toPersonId'])
    && [payload.assetId, payload.fromPersonId, payload.toPersonId].every(isNonEmptyString)
    && payload.fromPersonId !== payload.toPersonId
}

function isAssetRightGrantPayload(payload: JsonValue): boolean {
  if (!isRecord(payload) || !hasExactKeys(payload, ['assetId', 'rightKind', 'grant']) || !isRecord(payload.grant)) return false
  const grant = payload.grant
  return isNonEmptyString(payload.assetId)
    && ['ownership', 'control', 'handling', 'disposal'].includes(String(payload.rightKind))
    && hasExactKeys(grant, ['id', 'holder', 'scope', 'revocable', 'transferable', 'expires'])
    && [grant.id, grant.holder, grant.scope].every(isNonEmptyString)
    && typeof grant.revocable === 'boolean'
    && typeof grant.transferable === 'boolean'
    && isField(grant.expires, isWorldTimeValue)
}

function isAssetRightRevocationPayload(payload: JsonValue): boolean {
  return isRecord(payload) && hasExactKeys(payload, ['grantId']) && isNonEmptyString(payload.grantId)
}

function isPersonExposurePayload(payload: JsonValue): boolean {
  if (!isRecord(payload) || !hasExactKeys(payload, ['exposure']) || !isRecord(payload.exposure)) return false
  const exposure = payload.exposure
  return hasExactKeys(exposure, ['id', 'observer', 'subject', 'kind'])
    && isNonEmptyString(exposure.id)
    && (exposure.observer === 'player' || isNonEmptyString(exposure.observer))
    && isNonEmptyString(exposure.subject)
    && ['heard-of', 'seen', 'met', 'conversed', 'corresponded'].includes(String(exposure.kind))
}

function isLifeStateValue(value: JsonValue): value is JsonValue {
  if (!isRecord(value) || typeof value.kind !== 'string') return false
  if (value.kind === 'qualitative') {
    return hasExactKeys(value, ['kind', 'code']) && isNonEmptyString(value.code)
  }
  if (value.kind === 'classified') {
    return hasExactKeys(value, ['kind', 'code', 'detail'])
      && isNonEmptyString(value.code) && isField(value.detail, isNonEmptyString)
  }
  if (value.kind === 'quantitative') {
    return hasExactKeys(value, ['kind', 'value', 'scale', 'unit'])
      && typeof value.value === 'number' && Number.isFinite(value.value)
      && isNonEmptyString(value.scale) && isField(value.unit, isNonEmptyString)
  }
  return false
}

function isLifeStateFactPayload(payload: JsonValue): boolean {
  if (!isRecord(payload) || !hasExactKeys(payload, ['fact']) || !isRecord(payload.fact)) return false
  const fact = payload.fact
  return hasExactKeys(fact, [
    'id', 'person', 'domain', 'scope', 'dimension', 'value', 'supersedes', 'visibility',
  ])
    && [fact.id, fact.person, fact.scope, fact.dimension].every(isNonEmptyString)
    && (fact.domain === 'body' || fact.domain === 'mind')
    && isField(fact.value, isLifeStateValue)
    && isField(fact.supersedes, isNonEmptyString)
    && isVisibility(fact.visibility)
}

function isWorldTimeAdvancedPayload(payload: JsonValue): boolean {
  if (!isRecord(payload) || !hasExactKeys(payload, ['from', 'to'])
    || !isWorldTimeValue(payload.from) || !isWorldTimeValue(payload.to)) return false
  return compareWorldTime(payload.to as unknown as WorldTime, payload.from as unknown as WorldTime) > 0
}

function isScheduleExecutionPayload(payload: JsonValue): boolean {
  return isRecord(payload) && hasExactKeys(payload, ['scheduleId', 'resultEventId'])
    && isNonEmptyString(payload.scheduleId) && isNonEmptyString(payload.resultEventId)
}

function isScheduleDeviationPayload(payload: JsonValue): boolean {
  return isRecord(payload) && hasExactKeys(payload, ['scheduleId', 'reason'])
    && isNonEmptyString(payload.scheduleId) && isNonEmptyString(payload.reason)
}

function isPersonImportRollbackPayload(payload: JsonValue): boolean {
  return isRecord(payload) && hasExactKeys(payload, ['person', 'importEvent', 'reason'])
    && isNonEmptyString(payload.person) && isNonEmptyString(payload.importEvent)
    && isNonEmptyString(payload.reason)
}

function hasExamIdentity(payload: Record<string, JsonValue>, keys: readonly string[]): boolean {
  return hasExactKeys(payload, keys)
    && isNonEmptyString(payload.examCode)
    && isNonEmptyString(payload.candidate)
}

function isExamRegistrationPayload(payload: JsonValue): boolean {
  if (!isRecord(payload) || !hasExamIdentity(payload, ['examCode', 'candidate', 'registeredAt'])) return false
  return isWorldTimeValue(payload.registeredAt)
}

function isExamSittingPayload(payload: JsonValue): boolean {
  if (!isRecord(payload) || !hasExamIdentity(payload, ['examCode', 'candidate', 'satAt', 'resultAvailableAt'])) return false
  if (!isWorldTimeValue(payload.satAt) || !isWorldTimeValue(payload.resultAvailableAt)) return false
  return compareWorldTime(
    payload.resultAvailableAt as unknown as WorldTime,
    payload.satAt as unknown as WorldTime,
  ) > 0
}

function isExamResultPayload(payload: JsonValue): boolean {
  if (!isRecord(payload) || !hasExamIdentity(payload, ['examCode', 'candidate', 'outcome', 'publishedAt'])) return false
  return (payload.outcome === 'passed' || payload.outcome === 'not-listed')
    && isWorldTimeValue(payload.publishedAt)
}

const DOCUMENT_KINDS = [
  'chengwen', 'bingtie', 'xiangwen', 'pi', 'weiren', 'kaoyu', 'jie', 'zha', 'tixiao',
] as const
const DOCUMENT_STATUSES = ['issued', 'endorsed', 'rejected', 'sealed', 'filed'] as const
const DOCUMENT_ACTIONS = ['presented', 'endorsed', 'rejected', 'sealed', 'filed'] as const

function isDocumentValue(value: JsonValue | undefined): boolean {
  if (!value || !isRecord(value) || !hasExactKeys(value, [
    'id', 'kind', 'issuer', 'holder', 'copyOf', 'version', 'subjectRefs', 'visibility', 'status',
  ])) return false
  return [value.id, value.issuer, value.holder].every(isNonEmptyString)
    && DOCUMENT_KINDS.includes(value.kind as typeof DOCUMENT_KINDS[number])
    && DOCUMENT_STATUSES.includes(value.status as typeof DOCUMENT_STATUSES[number])
    && isField(value.copyOf, isNonEmptyString)
    && typeof value.version === 'number' && Number.isInteger(value.version) && value.version >= 1
    && Array.isArray(value.subjectRefs) && value.subjectRefs.every(isEntityRef)
    && isVisibility(value.visibility)
}

function isDocumentIssuedPayload(payload: JsonValue): boolean {
  return isRecord(payload) && hasExactKeys(payload, ['document'])
    && isDocumentValue(payload.document)
}

function isDocumentTransitionPayload(payload: JsonValue): boolean {
  // C-BIZ 载荷固定五键；version 是文书状态，由事件回放递增，不作为请求字段。
  return isRecord(payload) && hasExactKeys(payload, ['documentId', 'action', 'actor', 'at', 'note'])
    && isNonEmptyString(payload.documentId)
    && DOCUMENT_ACTIONS.includes(payload.action as typeof DOCUMENT_ACTIONS[number])
    && isNonEmptyString(payload.actor)
    && isWorldTimeValue(payload.at)
    && isField(payload.note, isNonEmptyString)
}

function isLedgerReportPayload(payload: JsonValue): boolean {
  return isRecord(payload) && hasExactKeys(payload, ['choice'])
    && (payload.choice === 'book' || payload.choice === 'actual')
}

/** C-BIZ：allowedSources 是目录级准入，未列入的来源在命令层直接拒绝，不写账本。 */
export const C_BIZ_EVENT_SOURCES: Readonly<Record<
  'document.issued' | 'document.transitioned' | 'ledger.reported',
  readonly LedgerSource[]
>> = Object.freeze({
  'document.issued': Object.freeze(['rule', 'player-command'] as const),
  'document.transitioned': Object.freeze(['rule', 'player-command'] as const),
  'ledger.reported': Object.freeze(['player-command'] as const),
})

export function cBizSourceViolation(kind: WorldDomainEventKind, source: LedgerSource): string | null {
  const allowed = (C_BIZ_EVENT_SOURCES as Readonly<Record<string, readonly LedgerSource[] | undefined>>)[kind]
  if (!allowed) return null
  return allowed.includes(source)
    ? null
    : `world-command-source-not-allowed:${kind}:${source}`
}

export const EXAM_EVENT_SOURCES: Readonly<Record<
  'exam.registration.submitted' | 'exam.sat' | 'exam.result.published',
  readonly LedgerSource[]
>> = Object.freeze({
  'exam.registration.submitted': Object.freeze(['player-command'] as const),
  'exam.sat': Object.freeze(['player-command'] as const),
  'exam.result.published': Object.freeze(['rule'] as const),
})

export function examSourceViolation(kind: WorldDomainEventKind, source: LedgerSource): string | null {
  const allowed = (EXAM_EVENT_SOURCES as Readonly<Record<string, readonly LedgerSource[] | undefined>>)[kind]
  if (!allowed) return null
  return allowed.includes(source) ? null : `world-command-source-not-allowed:${kind}:${source}`
}

const schemas: ReadonlyArray<{ readonly kind: WorldDomainEventKind; readonly validate: EventSchemaValidator }> = [
  { kind: 'world.initialized', validate: isBootstrapMetadata },
  { kind: 'world.time.advanced', validate: isWorldTimeAdvancedPayload },
  { kind: 'life.state.fact.recorded', validate: isLifeStateFactPayload },
  { kind: 'person.created', validate: isPersonCreationPayload },
  { kind: 'organization.registered', validate: isOrganizationPayload },
  { kind: 'identity.assignment.added', validate: isIdentityAssignmentPayload },
  { kind: 'authorization.granted', validate: isAuthorizationPayload },
  { kind: 'relation.created', validate: isRelationPayload },
  { kind: 'relation.claim.recorded', validate: isRelationClaimPayload },
  { kind: 'relation.evidence.recorded', validate: isRelationEvidencePayload },
  { kind: 'knowledge.recorded', validate: isKnowledgePayload },
  { kind: 'message.sent', validate: isMessagePayload },
  { kind: 'message.stage.recorded', validate: isMessageStagePayload },
  { kind: 'message.failed', validate: isMessageFailurePayload },
  { kind: 'message.propagated', validate: isMessagePropagationPayload },
  { kind: 'organization.membership.added', validate: isMembershipPayload },
  { kind: 'organization.membership.ended', validate: isMembershipEndPayload },
  { kind: 'relation.lifecycle.changed', validate: isRelationLifecyclePayload },
  { kind: 'goal.created', validate: isGoalPayload },
  { kind: 'goal.status.changed', validate: isGoalStatusPayload },
  { kind: 'player.goal.chosen', validate: isPlayerGoalChosenPayload },
  { kind: 'schedule.entry.planned', validate: isScheduleEntryPayload },
  { kind: 'debt.recorded', validate: isDebtPayload },
  { kind: 'debt.settled', validate: isDebtSettlementPayload },
  { kind: 'asset.registered', validate: isAssetPayload },
  { kind: 'asset.custody.transferred', validate: isAssetCustodyTransferPayload },
  { kind: 'asset.right.granted', validate: isAssetRightGrantPayload },
  { kind: 'asset.right.revoked', validate: isAssetRightRevocationPayload },
  { kind: 'person.exposure.recorded', validate: isPersonExposurePayload },
  { kind: 'schedule.entry.execution.recorded', validate: isScheduleExecutionPayload },
  { kind: 'schedule.entry.deviation.recorded', validate: isScheduleDeviationPayload },
  { kind: 'person.import.rolled_back', validate: isPersonImportRollbackPayload },
  { kind: 'document.issued', validate: isDocumentIssuedPayload },
  { kind: 'document.transitioned', validate: isDocumentTransitionPayload },
  { kind: 'ledger.reported', validate: isLedgerReportPayload },
  { kind: 'exam.registration.submitted', validate: isExamRegistrationPayload },
  { kind: 'exam.sat', validate: isExamSittingPayload },
  { kind: 'exam.result.published', validate: isExamResultPayload },
]

/**
 * 保留已发布的 1.0.0–1.6.0 只读目录，避免旧 envelope 在升 1.7.0 后
 * 被迫按当前 schema 校验。kind 集合依据发布快照：1.0/1.1=28、1.2=29、
 * 1.3=30、1.4=31、1.5=34、1.6=35；唯一已核实的既有 payload 原位差异是
 * 1.4.0 才允许 preview-imported origin（1.4 最终形态允许可选 playerCharacter）。
 * 历史 validator 只用于回放，不参与新事件写入，也不是 upcaster。
 */
const HISTORICAL_REGISTRY_EXCLUDES: Readonly<Record<string, ReadonlySet<string>>> = Object.freeze({
  '1.0.0': new Set([
    'life.state.fact.recorded', 'asset.custody.transferred', 'person.import.rolled_back',
    'document.issued', 'document.transitioned', 'ledger.reported', 'player.goal.chosen',
    'exam.registration.submitted', 'exam.sat', 'exam.result.published',
  ]),
  '1.1.0': new Set([
    'life.state.fact.recorded', 'asset.custody.transferred', 'person.import.rolled_back',
    'document.issued', 'document.transitioned', 'ledger.reported', 'player.goal.chosen',
    'exam.registration.submitted', 'exam.sat', 'exam.result.published',
  ]),
  '1.2.0': new Set([
    'asset.custody.transferred', 'person.import.rolled_back',
    'document.issued', 'document.transitioned', 'ledger.reported', 'player.goal.chosen',
    'exam.registration.submitted', 'exam.sat', 'exam.result.published',
  ]),
  '1.3.0': new Set([
    'person.import.rolled_back',
    'document.issued', 'document.transitioned', 'ledger.reported', 'player.goal.chosen',
    'exam.registration.submitted', 'exam.sat', 'exam.result.published',
  ]),
  '1.4.0': new Set([
    'document.issued', 'document.transitioned', 'ledger.reported', 'player.goal.chosen',
    'exam.registration.submitted', 'exam.sat', 'exam.result.published',
  ]),
  '1.5.0': new Set([
    'player.goal.chosen',
    'exam.registration.submitted', 'exam.sat', 'exam.result.published',
  ]),
  '1.6.0': new Set([
    'exam.registration.submitted', 'exam.sat', 'exam.result.published',
  ]),
})

function createHistoricalWorldRegistry(version: string): EventRegistry<WorldDomainEventKind> {
  const excluded = HISTORICAL_REGISTRY_EXCLUDES[version]
  if (!excluded) throw new Error(`world-event-historical-version-unknown:${version}`)
  let registry = createEventRegistry<WorldDomainEventKind>('guanyuan.world-domain', version)
  for (const schema of schemas) {
    if (excluded.has(schema.kind)) continue
    const validate = schema.kind === 'person.created' && ['1.0.0', '1.1.0', '1.2.0', '1.3.0'].includes(version)
      ? (payload: JsonValue) => isPersonCreationPayload(payload, false)
      : schema.validate
    const result = registerEventSchema(registry, { kind: schema.kind, schemaVersion: 1, validate })
    if (result.status !== 'registered') throw new Error(`world-event-historical-register-failed:${version}:${schema.kind}`)
    registry = result.registry
  }
  const frozen = freezeEventRegistry(registry)
  if (frozen.status !== 'frozen') throw new Error(`world-event-historical-freeze-failed:${version}`)
  return frozen.registry
}

export function createWorldDomainEventRegistry(): EventRegistry<WorldDomainEventKind> {
  let registry = createEventRegistry<WorldDomainEventKind>('guanyuan.world-domain', '1.7.0')
  registry = withHistoricalEventRegistries(
    registry,
    ['1.0.0', '1.1.0', '1.2.0', '1.3.0', '1.4.0', '1.5.0', '1.6.0'].map(createHistoricalWorldRegistry),
  )
  for (const schema of schemas) {
    const result = registerEventSchema(registry, {
      kind: schema.kind,
      schemaVersion: 1,
      validate: schema.validate,
    })
    if (result.status !== 'registered') throw new Error(`world-event-schema-register-failed:${schema.kind}:${result.status}`)
    registry = result.registry
  }
  const frozen = freezeEventRegistry(registry)
  if (frozen.status !== 'frozen') throw new Error(`world-event-registry-freeze-failed:${frozen.status}`)
  return frozen.registry
}

export function validateWorldDomainEventPayload<Kind extends WorldDomainEventKind>(
  registry: EventRegistry<WorldDomainEventKind>,
  kind: Kind,
  payload: JsonValue,
): EventSchemaValidationResult<WorldDomainEventKind> {
  return validateEventPayload(registry, kind, payload)
}

export function createWorldInitializationEventInput(
  descriptor: WorldBootstrapDescriptor,
  clientRequestId: string,
): WorldDomainEventInput<'world.initialized'> {
  return {
    source: 'rule',
    kind: 'world.initialized',
    intentKind: 'world.initialize',
    actor: 'system',
    requestWorldTime: descriptor.startedAt,
    clientRequestId,
    payload: {
      scenarioPackId: descriptor.scenarioPackId,
      rulesetVersion: descriptor.rulesetVersion,
      contentPackVersion: descriptor.contentPackVersion,
      seed: descriptor.seed,
      seedFingerprint: descriptor.seedFingerprint,
      locationCode: descriptor.locationCode,
      populationPolicyVersion: descriptor.populationPolicyVersion,
      historicalNameAllowList: descriptor.historicalNameAllowList,
    },
  }
}

export function createOrganizationRegisteredEventInput(
  organization: Organization,
  options: {
    readonly actor: string
    readonly source: Extract<LedgerSource, 'player-command' | 'rule'>
    readonly requestWorldTime: WorldTime
    readonly clientRequestId: string
  },
): WorldDomainEventInput<'organization.registered'> {
  return {
    source: options.source,
    kind: 'organization.registered',
    intentKind: 'organization.register',
    actor: options.actor,
    requestWorldTime: options.requestWorldTime,
    clientRequestId: options.clientRequestId,
    payload: { organization },
  }
}

export function createPersonCreatedEventInput(
  person: PersonCreationData,
  origin: PersonOrigin,
  options: {
    readonly actor: string
    readonly source: Extract<LedgerSource, 'player-command' | 'rule'>
    readonly requestWorldTime: WorldTime
    readonly clientRequestId: string
  },
): WorldDomainEventInput<'person.created'> {
  return {
    source: options.source,
    kind: 'person.created',
    intentKind: 'person.create',
    actor: options.actor,
    requestWorldTime: options.requestWorldTime,
    clientRequestId: options.clientRequestId,
    payload: { person, origin },
  }
}

export function createPersonImportRolledBackEventInput(
  person: PersonId,
  importEvent: EventId,
  reason: string,
  options: {
    readonly actor: string
    readonly source: Extract<LedgerSource, 'player-command' | 'rule'>
    readonly requestWorldTime: WorldTime
    readonly clientRequestId: string
  },
): WorldDomainEventInput<'person.import.rolled_back'> {
  return {
    source: options.source,
    kind: 'person.import.rolled_back',
    intentKind: 'person.import.rollback',
    actor: options.actor,
    requestWorldTime: options.requestWorldTime,
    clientRequestId: options.clientRequestId,
    payload: { person, importEvent, reason },
  }
}

export function createDocumentIssuedEventInput(
  document: Document,
  options: {
    readonly actor: string
    readonly source: Extract<LedgerSource, 'player-command' | 'rule'>
    readonly requestWorldTime: WorldTime
    readonly clientRequestId: string
  },
): WorldDomainEventInput<'document.issued'> {
  return {
    source: options.source,
    kind: 'document.issued',
    intentKind: 'document.issue',
    actor: options.actor,
    requestWorldTime: options.requestWorldTime,
    clientRequestId: options.clientRequestId,
    payload: { document },
  }
}

export function createDocumentTransitionedEventInput(
  transition: DocumentTransitionData,
  options: {
    readonly actor: string
    readonly source: Extract<LedgerSource, 'player-command' | 'rule'>
    readonly requestWorldTime: WorldTime
    readonly clientRequestId: string
  },
): WorldDomainEventInput<'document.transitioned'> {
  return {
    source: options.source,
    kind: 'document.transitioned',
    intentKind: 'document.transition',
    actor: options.actor,
    requestWorldTime: options.requestWorldTime,
    clientRequestId: options.clientRequestId,
    payload: { ...transition },
  }
}

export function createLedgerReportedEventInput(
  choice: LedgerReportChoice,
  options: {
    readonly actor: string
    readonly requestWorldTime: WorldTime
    readonly clientRequestId: string
  },
): WorldDomainEventInput<'ledger.reported'> {
  return {
    source: 'player-command',
    kind: 'ledger.reported',
    intentKind: 'ledger.report',
    actor: options.actor,
    requestWorldTime: options.requestWorldTime,
    clientRequestId: options.clientRequestId,
    payload: { choice },
  }
}

export function createExamRegistrationSubmittedEventInput(
  registration: WorldDomainEventPayloadMap['exam.registration.submitted'],
  options: {
    readonly actor: string
    readonly requestWorldTime: WorldTime
    readonly clientRequestId: string
  },
): WorldDomainEventInput<'exam.registration.submitted'> {
  return {
    source: 'player-command', kind: 'exam.registration.submitted', intentKind: 'exam.register',
    actor: options.actor, requestWorldTime: options.requestWorldTime, clientRequestId: options.clientRequestId,
    payload: { ...registration },
  }
}

export function createExamSatEventInput(
  sitting: WorldDomainEventPayloadMap['exam.sat'],
  options: {
    readonly actor: string
    readonly requestWorldTime: WorldTime
    readonly clientRequestId: string
  },
): WorldDomainEventInput<'exam.sat'> {
  return {
    source: 'player-command', kind: 'exam.sat', intentKind: 'exam.sit',
    actor: options.actor, requestWorldTime: options.requestWorldTime, clientRequestId: options.clientRequestId,
    payload: { ...sitting },
  }
}

export function createExamResultPublishedEventInput(
  result: WorldDomainEventPayloadMap['exam.result.published'],
  options: {
    readonly actor: string
    readonly requestWorldTime: WorldTime
    readonly clientRequestId: string
  },
): WorldDomainEventInput<'exam.result.published'> {
  return {
    source: 'rule', kind: 'exam.result.published', intentKind: 'exam.publish-result',
    actor: options.actor, requestWorldTime: options.requestWorldTime, clientRequestId: options.clientRequestId,
    payload: { ...result },
  }
}

export function createRelationCreatedEventInput(
  relation: RelationCreationData,
  options: {
    readonly actor: string
    readonly source: Extract<LedgerSource, 'player-command' | 'rule'>
    readonly requestWorldTime: WorldTime
    readonly clientRequestId: string
  },
): WorldDomainEventInput<'relation.created'> {
  return {
    source: options.source,
    kind: 'relation.created',
    intentKind: 'relation.create',
    actor: options.actor,
    requestWorldTime: options.requestWorldTime,
    clientRequestId: options.clientRequestId,
    payload: { relation },
  }
}

export function createRelationClaimRecordedEventInput(
  claim: RelationClaimCreationData,
  options: {
    readonly actor: string
    readonly source: Extract<LedgerSource, 'player-command' | 'rule'>
    readonly requestWorldTime: WorldTime
    readonly clientRequestId: string
  },
): WorldDomainEventInput<'relation.claim.recorded'> {
  return {
    source: options.source,
    kind: 'relation.claim.recorded',
    intentKind: 'relation.claim',
    actor: options.actor,
    requestWorldTime: options.requestWorldTime,
    clientRequestId: options.clientRequestId,
    payload: { claim },
  }
}

export function createRelationEvidenceRecordedEventInput(
  evidence: RelationEvidenceCreationData,
  options: {
    readonly actor: string
    readonly source: Extract<LedgerSource, 'player-command' | 'rule'>
    readonly requestWorldTime: WorldTime
    readonly clientRequestId: string
  },
): WorldDomainEventInput<'relation.evidence.recorded'> {
  return {
    source: options.source,
    kind: 'relation.evidence.recorded',
    intentKind: 'relation.evidence.record',
    actor: options.actor,
    requestWorldTime: options.requestWorldTime,
    clientRequestId: options.clientRequestId,
    payload: { evidence },
  }
}

export function createKnowledgeRecordedEventInput(
  entry: KnowledgeCreationData,
  options: {
    readonly actor: string
    readonly source: Extract<LedgerSource, 'player-command' | 'rule'>
    readonly requestWorldTime: WorldTime
    readonly clientRequestId: string
  },
): WorldDomainEventInput<'knowledge.recorded'> {
  return {
    source: options.source,
    kind: 'knowledge.recorded',
    intentKind: 'knowledge.record',
    actor: options.actor,
    requestWorldTime: options.requestWorldTime,
    clientRequestId: options.clientRequestId,
    payload: { entry },
  }
}

export function createMessageSentEventInput(
  message: MessageCreationData,
  options: {
    readonly actor: string
    readonly source: Extract<LedgerSource, 'player-command' | 'rule'>
    readonly requestWorldTime: WorldTime
    readonly clientRequestId: string
  },
): WorldDomainEventInput<'message.sent'> {
  return {
    source: options.source,
    kind: 'message.sent',
    intentKind: 'message.send',
    actor: options.actor,
    requestWorldTime: options.requestWorldTime,
    clientRequestId: options.clientRequestId,
    payload: { message },
  }
}

export function createMessageStageRecordedEventInput(
  messageId: string,
  stage: MessageStage,
  options: {
    readonly actor: string
    readonly source: Extract<LedgerSource, 'player-command' | 'rule'>
    readonly requestWorldTime: WorldTime
    readonly clientRequestId: string
  },
): WorldDomainEventInput<'message.stage.recorded'> {
  return {
    source: options.source,
    kind: 'message.stage.recorded',
    intentKind: 'message.stage',
    actor: options.actor,
    requestWorldTime: options.requestWorldTime,
    clientRequestId: options.clientRequestId,
    payload: { messageId, stage },
  }
}

export function createMessageFailureRecordedEventInput(
  messageId: string,
  failureCode: FailureKind,
  options: {
    readonly actor: string
    readonly source: Extract<LedgerSource, 'player-command' | 'rule'>
    readonly requestWorldTime: WorldTime
    readonly clientRequestId: string
  },
): WorldDomainEventInput<'message.failed'> {
  return {
    source: options.source,
    kind: 'message.failed',
    intentKind: 'message.fail',
    actor: options.actor,
    requestWorldTime: options.requestWorldTime,
    clientRequestId: options.clientRequestId,
    payload: { messageId, failureCode },
  }
}

export function createMessagePropagationRecordedEventInput(
  propagation: MessagePropagationCreationData,
  options: {
    readonly actor: string
    readonly source: Extract<LedgerSource, 'player-command' | 'rule'>
    readonly requestWorldTime: WorldTime
    readonly clientRequestId: string
  },
): WorldDomainEventInput<'message.propagated'> {
  return {
    source: options.source,
    kind: 'message.propagated',
    intentKind: 'message.propagate',
    actor: options.actor,
    requestWorldTime: options.requestWorldTime,
    clientRequestId: options.clientRequestId,
    payload: { propagation },
  }
}

export function createMembershipAddedEventInput(
  membership: MembershipCreationData,
  options: {
    readonly actor: string
    readonly source: Extract<LedgerSource, 'player-command' | 'rule'>
    readonly requestWorldTime: WorldTime
    readonly clientRequestId: string
  },
): WorldDomainEventInput<'organization.membership.added'> {
  return {
    source: options.source,
    kind: 'organization.membership.added',
    intentKind: 'organization.membership.add',
    actor: options.actor,
    requestWorldTime: options.requestWorldTime,
    clientRequestId: options.clientRequestId,
    payload: { membership },
  }
}

export function createMembershipEndedEventInput(
  membershipId: string,
  options: {
    readonly actor: string
    readonly source: Extract<LedgerSource, 'player-command' | 'rule'>
    readonly requestWorldTime: WorldTime
    readonly clientRequestId: string
  },
): WorldDomainEventInput<'organization.membership.ended'> {
  return {
    source: options.source,
    kind: 'organization.membership.ended',
    intentKind: 'organization.membership.end',
    actor: options.actor,
    requestWorldTime: options.requestWorldTime,
    clientRequestId: options.clientRequestId,
    payload: { membershipId },
  }
}

export function createRelationLifecycleChangedEventInput(
  relationId: string,
  status: RelationLifecycleStatus,
  options: {
    readonly actor: string
    readonly source: Extract<LedgerSource, 'player-command' | 'rule'>
    readonly requestWorldTime: WorldTime
    readonly clientRequestId: string
  },
): WorldDomainEventInput<'relation.lifecycle.changed'> {
  return {
    source: options.source,
    kind: 'relation.lifecycle.changed',
    intentKind: 'relation.lifecycle.change',
    actor: options.actor,
    requestWorldTime: options.requestWorldTime,
    clientRequestId: options.clientRequestId,
    payload: { relationId, status },
  }
}

export function createGoalCreatedEventInput(
  goal: GoalCreationData,
  options: {
    readonly actor: string
    readonly source: Extract<LedgerSource, 'player-command' | 'rule'>
    readonly requestWorldTime: WorldTime
    readonly clientRequestId: string
  },
): WorldDomainEventInput<'goal.created'> {
  return {
    source: options.source,
    kind: 'goal.created',
    intentKind: 'goal.create',
    actor: options.actor,
    requestWorldTime: options.requestWorldTime,
    clientRequestId: options.clientRequestId,
    payload: { goal },
  }
}

export function createGoalStatusChangedEventInput(
  goalId: string,
  status: GoalTerminalStatus,
  options: {
    readonly actor: string
    readonly source: Extract<LedgerSource, 'player-command' | 'rule'>
    readonly requestWorldTime: WorldTime
    readonly clientRequestId: string
  },
): WorldDomainEventInput<'goal.status.changed'> {
  return {
    source: options.source,
    kind: 'goal.status.changed',
    intentKind: 'goal.status.change',
    actor: options.actor,
    requestWorldTime: options.requestWorldTime,
    clientRequestId: options.clientRequestId,
    payload: { goalId, status },
  }
}

export function createPlayerGoalChosenEventInput(
  playerGoal: PlayerGoal,
  options: {
    readonly actor: string
    readonly source: Extract<LedgerSource, 'player-command'>
    readonly requestWorldTime: WorldTime
    readonly clientRequestId: string
  },
): WorldDomainEventInput<'player.goal.chosen'> {
  return {
    source: options.source,
    kind: 'player.goal.chosen',
    intentKind: 'player.goal.choose',
    actor: options.actor,
    requestWorldTime: options.requestWorldTime,
    clientRequestId: options.clientRequestId,
    payload: { playerGoal },
  }
}

export function createScheduleEntryPlannedEventInput(
  entry: ScheduleEntryCreationData,
  options: {
    readonly actor: string
    readonly source: Extract<LedgerSource, 'player-command' | 'rule' | 'schedule'>
    readonly requestWorldTime: WorldTime
    readonly clientRequestId: string
  },
): WorldDomainEventInput<'schedule.entry.planned'> {
  return {
    source: options.source,
    kind: 'schedule.entry.planned',
    intentKind: 'schedule.entry.plan',
    actor: options.actor,
    requestWorldTime: options.requestWorldTime,
    clientRequestId: options.clientRequestId,
    payload: { entry },
  }
}

export function createDebtRecordedEventInput(
  debt: DebtCreationData,
  options: {
    readonly actor: string
    readonly source: Extract<LedgerSource, 'player-command' | 'rule'>
    readonly requestWorldTime: WorldTime
    readonly clientRequestId: string
  },
): WorldDomainEventInput<'debt.recorded'> {
  return {
    source: options.source,
    kind: 'debt.recorded',
    intentKind: 'debt.record',
    actor: options.actor,
    requestWorldTime: options.requestWorldTime,
    clientRequestId: options.clientRequestId,
    payload: { debt },
  }
}

export function createDebtSettledEventInput(
  debtId: string,
  options: {
    readonly actor: string
    readonly source: Extract<LedgerSource, 'player-command' | 'rule'>
    readonly requestWorldTime: WorldTime
    readonly clientRequestId: string
  },
): WorldDomainEventInput<'debt.settled'> {
  return {
    source: options.source,
    kind: 'debt.settled',
    intentKind: 'debt.settle',
    actor: options.actor,
    requestWorldTime: options.requestWorldTime,
    clientRequestId: options.clientRequestId,
    payload: { debtId },
  }
}

export function createAssetRegisteredEventInput(
  asset: AssetCreationData,
  options: {
    readonly actor: string
    readonly source: Extract<LedgerSource, 'player-command' | 'rule'>
    readonly requestWorldTime: WorldTime
    readonly clientRequestId: string
  },
): WorldDomainEventInput<'asset.registered'> {
  return {
    source: options.source,
    kind: 'asset.registered',
    intentKind: 'asset.register',
    actor: options.actor,
    requestWorldTime: options.requestWorldTime,
    clientRequestId: options.clientRequestId,
    payload: { asset },
  }
}

export function createAssetCustodyTransferredEventInput(
  assetId: string,
  fromPersonId: string,
  toPersonId: string,
  options: {
    readonly actor: string
    readonly source: Extract<LedgerSource, 'player-command' | 'rule'>
    readonly requestWorldTime: WorldTime
    readonly clientRequestId: string
  },
): WorldDomainEventInput<'asset.custody.transferred'> {
  return {
    source: options.source,
    kind: 'asset.custody.transferred',
    intentKind: 'asset.custody.transfer',
    actor: options.actor,
    requestWorldTime: options.requestWorldTime,
    clientRequestId: options.clientRequestId,
    payload: { assetId, fromPersonId, toPersonId },
  }
}

export function createAssetRightGrantedEventInput(
  assetId: string,
  rightKind: AssetRightKind,
  grant: AssetRightGrantData,
  options: {
    readonly actor: string
    readonly source: Extract<LedgerSource, 'player-command' | 'rule'>
    readonly requestWorldTime: WorldTime
    readonly clientRequestId: string
  },
): WorldDomainEventInput<'asset.right.granted'> {
  return {
    source: options.source,
    kind: 'asset.right.granted',
    intentKind: 'asset.right.grant',
    actor: options.actor,
    requestWorldTime: options.requestWorldTime,
    clientRequestId: options.clientRequestId,
    payload: { assetId, rightKind, grant },
  }
}

export function createAssetRightRevokedEventInput(
  grantId: string,
  options: {
    readonly actor: string
    readonly source: Extract<LedgerSource, 'player-command' | 'rule'>
    readonly requestWorldTime: WorldTime
    readonly clientRequestId: string
  },
): WorldDomainEventInput<'asset.right.revoked'> {
  return {
    source: options.source,
    kind: 'asset.right.revoked',
    intentKind: 'asset.right.revoke',
    actor: options.actor,
    requestWorldTime: options.requestWorldTime,
    clientRequestId: options.clientRequestId,
    payload: { grantId },
  }
}

export function createPersonExposureRecordedEventInput(
  exposure: PersonExposureCreationData,
  options: {
    readonly actor: string
    readonly source: Extract<LedgerSource, 'player-command' | 'rule'>
    readonly requestWorldTime: WorldTime
    readonly clientRequestId: string
  },
): WorldDomainEventInput<'person.exposure.recorded'> {
  return {
    source: options.source,
    kind: 'person.exposure.recorded',
    intentKind: 'person.exposure.record',
    actor: options.actor,
    requestWorldTime: options.requestWorldTime,
    clientRequestId: options.clientRequestId,
    payload: { exposure },
  }
}

export function createLifeStateFactRecordedEventInput(
  fact: LifeStateFactCreationData,
  options: {
    readonly actor: string
    readonly source: Extract<LedgerSource, 'player-command' | 'rule'>
    readonly requestWorldTime: WorldTime
    readonly clientRequestId: string
  },
): WorldDomainEventInput<'life.state.fact.recorded'> {
  return {
    source: options.source,
    kind: 'life.state.fact.recorded',
    intentKind: 'life.state.fact.record',
    actor: options.actor,
    requestWorldTime: options.requestWorldTime,
    clientRequestId: options.clientRequestId,
    payload: { fact },
  }
}

export function createWorldTimeAdvancedEventInput(
  from: WorldTime,
  to: WorldTime,
  options: {
    readonly actor: string
    readonly requestWorldTime: WorldTime
    readonly clientRequestId: string
  },
): WorldDomainEventInput<'world.time.advanced'> {
  return {
    source: 'rule',
    kind: 'world.time.advanced',
    intentKind: 'world.time.advance',
    actor: options.actor,
    requestWorldTime: options.requestWorldTime,
    clientRequestId: options.clientRequestId,
    payload: { from, to },
  }
}

export function createScheduleEntryExecutionRecordedEventInput(
  scheduleId: ScheduleEntry['id'],
  resultEventId: import('../../domain/shared/ids').EventId,
  options: {
    readonly actor: string
    readonly source: Extract<LedgerSource, 'player-command' | 'rule' | 'schedule'>
    readonly requestWorldTime: WorldTime
    readonly clientRequestId: string
  },
): WorldDomainEventInput<'schedule.entry.execution.recorded'> {
  return {
    source: options.source,
    kind: 'schedule.entry.execution.recorded',
    intentKind: 'schedule.entry.execution',
    actor: options.actor,
    requestWorldTime: options.requestWorldTime,
    clientRequestId: options.clientRequestId,
    payload: { scheduleId, resultEventId },
  }
}

export function createScheduleEntryDeviationRecordedEventInput(
  scheduleId: ScheduleEntry['id'],
  reason: string,
  options: {
    readonly actor: string
    readonly source: Extract<LedgerSource, 'player-command' | 'rule' | 'schedule'>
    readonly requestWorldTime: WorldTime
    readonly clientRequestId: string
  },
): WorldDomainEventInput<'schedule.entry.deviation.recorded'> {
  return {
    source: options.source,
    kind: 'schedule.entry.deviation.recorded',
    intentKind: 'schedule.entry.deviation',
    actor: options.actor,
    requestWorldTime: options.requestWorldTime,
    clientRequestId: options.clientRequestId,
    payload: { scheduleId, reason },
  }
}

/** Convert the typed payload envelope to the W3 JSON-only ledger contract. */
export function toLedgerEventInput<Kind extends WorldDomainEventKind>(
  input: WorldDomainEventInput<Kind>,
): LedgerEventInput<Kind> {
  return { ...input, payload: input.payload as unknown as JsonValue }
}
