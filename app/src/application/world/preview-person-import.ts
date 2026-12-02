/**
 * R4-B / C-R4 — 预览→正式「一次性显式导入」命令外壳（编排层）。
 *
 * 裁定的分工：
 * - 领域层（R4，已闭）负责 origin 分支、回滚 kind、只读别名索引；
 * - 本模块只做**编排**：读别名索引做前置决策、组装既有命令、把回执压成可判定结果。
 *
 * 三条硬边界（违反即篡改权威）：
 * 1. 只经 `WorldCommandPort.submit` 写入；本模块不得调用 appendLedgerEvent /
 *    reduceWorldDomainEvent，也不持有聚合或账本副本——正式 PersonId 只由账本分配。
 * 2. 别名索引是只读派生视图，不是第二权威：每次调用由调用方传入当前索引，
 *    本模块不缓存、不改写、不据索引伪造事件。
 * 3. 「一次性」由两个闸门保证：同一 previewWorldId+slug 已有生效别名时拒绝再导入
 *    （须先回滚）；同一 importClientRequestId 已被他人占用时拒绝（防跨人幂等串号）。
 *    真正的重复提交仍由命令层幂等表兜底（返回 duplicate + 原 eventId）。
 */
import type { StreamCursor } from '../../domain/event-replay'
import type { WorldId } from '../../domain/event-ledger'
import type { EventId, PersonId } from '../../domain/shared/ids'
import type { WorldTime } from '../../domain/shared/world-time'
import {
  createPersonCreatedEventInput,
  createPersonImportRolledBackEventInput,
  type PersonCreationData,
  type WorldDomainEventInput,
  type WorldDomainEventKind,
} from './event-catalog'
import type { WorldCommandPort, WorldCommandRequest, WorldCommandReceipt } from './ports'
import {
  activePreviewPersonAlias,
  type PreviewPersonAlias,
  type PreviewPersonAliasIndex,
} from './preview-person-alias'

/** 预览侧来源坐标：只表达「从哪一卷的哪一个人来」，不携带预览侧 id 作身份。 */
export interface PreviewPersonImportSource {
  readonly previewWorldId: string
  readonly slug: string
}

export type PreviewPersonImportBlockReason =
  | 'preview-import-source-invalid'
  | 'preview-import-request-id-reused'
  | 'preview-import-already-active'
  | 'preview-import-alias-not-active'
  | 'preview-import-rollback-reason-empty'

export type PreviewPersonImportPlan =
  | {
      readonly decision: 'fresh'
      readonly source: PreviewPersonImportSource
      readonly importClientRequestId: string
    }
  | {
      readonly decision: 'blocked'
      readonly reason: PreviewPersonImportBlockReason
      /** 触发拒绝的既有别名（来源无效时为 null），便于界面指出「应先回滚哪一笔」。 */
      readonly alias: PreviewPersonAlias | null
    }

function normalizeSource(source: PreviewPersonImportSource): PreviewPersonImportSource | null {
  const previewWorldId = source.previewWorldId.trim()
  const slug = source.slug.trim()
  if (!previewWorldId || !slug) return null
  if (slug.includes('/') || slug.includes(':')) return null
  return Object.freeze({ previewWorldId, slug })
}

function blocked(
  reason: PreviewPersonImportBlockReason,
  alias: PreviewPersonAlias | null = null,
): PreviewPersonImportPlan {
  return Object.freeze({ decision: 'blocked' as const, reason, alias })
}

/**
 * 纯函数前置决策：不发命令、不写账本、不改索引。
 * 同一 slug 的再导入必须在回滚之后（旧别名保留、新导入得新 PersonId）。
 */
export function planPreviewPersonImport(input: {
  readonly index: PreviewPersonAliasIndex
  readonly source: PreviewPersonImportSource
  readonly importClientRequestId: string
}): PreviewPersonImportPlan {
  const source = normalizeSource(input.source)
  const importClientRequestId = input.importClientRequestId.trim()
  if (!source || !importClientRequestId) return blocked('preview-import-source-invalid')

  const reused = input.index.aliases.find(alias => alias.importClientRequestId === importClientRequestId
    && (alias.previewWorldId !== source.previewWorldId || alias.slug !== source.slug))
  if (reused) return blocked('preview-import-request-id-reused', reused)

  const active = activePreviewPersonAlias(input.index, source.previewWorldId, source.slug)
  if (active) return blocked('preview-import-already-active', active)

  return Object.freeze({ decision: 'fresh' as const, source, importClientRequestId })
}

export interface PreviewPersonImportRequest {
  readonly commands: WorldCommandPort
  readonly worldId: WorldId
  readonly worldTime: WorldTime
  readonly expectedHead: StreamCursor
  readonly actor: string
  readonly person: PersonCreationData
  readonly source: PreviewPersonImportSource
  readonly importClientRequestId: string
  /** 调用方传入的当前只读索引（由正式账本派生）。 */
  readonly index: PreviewPersonAliasIndex
  /** 默认 player-command；规则层导入（如批量播种）须显式声明。 */
  readonly sourceKind?: Extract<WorldCommandRequest['source'], 'player-command' | 'rule'>
  /**
   * C-R4B2：首版从预览卷导入的是「玩家角色」时显式传 true，reducer 据此把它
   * 视作正式卷唯一玩家角色候选。缺省不写（兼容 R4 既有导入与回滚契约：
   * 不带标记的 preview-imported 不是玩家角色，不占「一世界一个」位）。
   */
  readonly playerCharacter?: true
}

export type PreviewPersonImportOutcome =
  | {
      readonly status: 'imported'
      readonly person: PersonId
      readonly eventId: EventId
      readonly streamHead: StreamCursor
      readonly source: PreviewPersonImportSource
    }
  | {
      readonly status: 'duplicate'
      readonly eventId: EventId
      readonly streamHead: StreamCursor
    }
  | {
      readonly status: 'blocked'
      readonly reason: PreviewPersonImportBlockReason
      readonly alias: PreviewPersonAlias | null
    }
  | {
      readonly status: 'rejected'
      readonly reason: string
      readonly streamHead: StreamCursor
    }

function submitCommand(
  commands: WorldCommandPort,
  request: WorldCommandRequest,
): Promise<WorldCommandReceipt> {
  return commands.submit(request)
}

function commandRequest(
  input: PreviewPersonImportRequest,
  event: WorldDomainEventInput<WorldDomainEventKind>,
): WorldCommandRequest {
  return {
    worldId: input.worldId,
    clientRequestId: input.importClientRequestId,
    actor: input.actor,
    source: input.sourceKind ?? 'player-command',
    intentKind: event.intentKind,
    requestedAt: input.worldTime,
    expectedHead: input.expectedHead,
    payload: event.payload as unknown as WorldCommandRequest['payload'],
  }
}

/**
 * 一次性显式导入：前置决策通过后，用既有 `person.created` 追加一条
 * `origin.kind='preview-imported'` 的事实。被拦下时不发命令、账本不变。
 */
export async function importPreviewPersonOnce(
  input: PreviewPersonImportRequest,
): Promise<PreviewPersonImportOutcome> {
  const plan = planPreviewPersonImport({
    index: input.index,
    source: input.source,
    importClientRequestId: input.importClientRequestId,
  })
  if (plan.decision === 'blocked') {
    return Object.freeze({ status: 'blocked' as const, reason: plan.reason, alias: plan.alias })
  }

  const personId = input.person.id as PersonId
  // C-R4B2：只有调用方显式声明「这是预览玩家角色」时才写 playerCharacter；
  // 缺省保持 R4 既有 origin 形状（不带该键），不改回放基线与回滚契约。
  const origin = input.playerCharacter === true
    ? Object.freeze({
        kind: 'preview-imported' as const,
        previewWorldId: plan.source.previewWorldId,
        slug: plan.source.slug,
        importClientRequestId: plan.importClientRequestId,
        playerCharacter: true as const,
      })
    : Object.freeze({
        kind: 'preview-imported' as const,
        previewWorldId: plan.source.previewWorldId,
        slug: plan.source.slug,
        importClientRequestId: plan.importClientRequestId,
      })
  const event = createPersonCreatedEventInput(
    input.person,
    origin,
    {
      actor: input.actor,
      source: input.sourceKind ?? 'player-command',
      requestWorldTime: input.worldTime,
      clientRequestId: plan.importClientRequestId,
    },
  )

  const receipt = await submitCommand(input.commands, commandRequest(input, event))
  // 回执联合按「有无 eventId」窄化（TS 对联合型判别字段的顺序比较不做窄化）。
  if ('eventId' in receipt) {
    if (receipt.status === 'duplicate') {
      return Object.freeze({ status: 'duplicate' as const, eventId: receipt.eventId, streamHead: receipt.streamHead })
    }
    return Object.freeze({
      status: 'imported' as const,
      person: personId,
      eventId: receipt.eventId,
      streamHead: receipt.streamHead,
      source: plan.source,
    })
  }
  return Object.freeze({ status: 'rejected' as const, reason: receipt.reason, streamHead: receipt.streamHead })
}

export interface PreviewPersonImportRollbackRequest {
  readonly commands: WorldCommandPort
  readonly worldId: WorldId
  readonly worldTime: WorldTime
  readonly expectedHead: StreamCursor
  readonly actor: string
  readonly source: PreviewPersonImportSource
  readonly reason: string
  readonly clientRequestId: string
  readonly index: PreviewPersonAliasIndex
  readonly sourceKind?: Extract<WorldCommandRequest['source'], 'player-command' | 'rule'>
}

export type PreviewPersonImportRollbackOutcome =
  | {
      readonly status: 'rolled-back'
      readonly person: PersonId
      readonly importEvent: EventId
      readonly eventId: EventId
      readonly streamHead: StreamCursor
    }
  | {
      readonly status: 'blocked'
      readonly reason: PreviewPersonImportBlockReason
      readonly alias: PreviewPersonAlias | null
    }
  | {
      readonly status: 'rejected'
      readonly reason: string
      readonly streamHead: StreamCursor
    }

/**
 * 回滚一次导入：只接受别名索引里**仍生效**的那一笔，理由非空。
 * 回滚是追加式治理事实，不删人、不删历史事件、不级联。
 */
export async function rollbackPreviewPersonImport(
  input: PreviewPersonImportRollbackRequest,
): Promise<PreviewPersonImportRollbackOutcome> {
  const source = normalizeSource(input.source)
  if (!source) return Object.freeze({ status: 'blocked' as const, reason: 'preview-import-source-invalid' as const, alias: null })
  if (!input.reason.trim()) {
    return Object.freeze({ status: 'blocked' as const, reason: 'preview-import-rollback-reason-empty' as const, alias: null })
  }
  const alias = activePreviewPersonAlias(input.index, source.previewWorldId, source.slug)
  if (!alias) {
    return Object.freeze({ status: 'blocked' as const, reason: 'preview-import-alias-not-active' as const, alias: null })
  }

  const event = createPersonImportRolledBackEventInput(alias.person, alias.importEvent, input.reason.trim(), {
    actor: input.actor,
    source: input.sourceKind ?? 'player-command',
    requestWorldTime: input.worldTime,
    clientRequestId: input.clientRequestId,
  })
  const receipt = await submitCommand(input.commands, {
    worldId: input.worldId,
    clientRequestId: input.clientRequestId,
    actor: input.actor,
    source: input.sourceKind ?? 'player-command',
    intentKind: event.intentKind,
    requestedAt: input.worldTime,
    expectedHead: input.expectedHead,
    payload: event.payload as unknown as WorldCommandRequest['payload'],
  })
  if ('eventId' in receipt) {
    // committed 与 duplicate（同一回滚请求重试，命令层已幂等）都视作已回滚，eventId 为首次那条。
    return Object.freeze({
      status: 'rolled-back' as const,
      person: alias.person,
      importEvent: alias.importEvent,
      eventId: receipt.eventId,
      streamHead: receipt.streamHead,
    })
  }
  return Object.freeze({ status: 'rejected' as const, reason: receipt.reason, streamHead: receipt.streamHead })
}
