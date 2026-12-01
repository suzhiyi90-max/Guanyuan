/**
 * R4 / C-R4 — 预览↔正式单向映射索引（只读派生）。
 *
 * 映射不是第二身份权威：每一条都从正式账本事件重建——
 * - `person.created` 且 `origin.kind === 'preview-imported'` → 一条 imported 别名；
 * - `person.import.rolled_back` → 把对应别名标记为 rolled_back，审计保留。
 *
 * 禁止写入、禁止缓存为事实：本模块只吃事件数组、只吐视图。UI / Projection 不得
 * 直接改映射；正式 PersonId 仍由账本分配，同一 slug 再次导入得到新 PersonId，
 * 旧别名（含 rolled_back）不覆盖、不删除。
 */
import type { EventId, PersonId } from '../../domain/shared/ids'
import type { LedgerEvent } from '../../domain/event-ledger'
import type { WorldDomainEventKind, PersonImportRollbackData } from './event-catalog'

export type PreviewPersonAliasStatus = 'imported' | 'rolled_back'

export interface PreviewPersonAlias {
  readonly previewWorldId: string
  readonly slug: string
  readonly person: PersonId
  /** 触发本次导入的 `person.created` 事件 id（回滚的 importEvent 必须指向它） */
  readonly importEvent: EventId
  readonly importClientRequestId: string
  readonly status: PreviewPersonAliasStatus
  readonly rolledBackBy: EventId | null
  readonly rolledBackReason: string | null
}

export interface PreviewPersonAliasIndex {
  readonly aliases: readonly PreviewPersonAlias[]
  /** 账本层可判定的异常；不阻塞重建，但必须显式暴露，不得静默吞掉 */
  readonly issues: readonly string[]
}

/**
 * 从正式账本事件重建映射索引。纯函数：按事件顺序扫一遍，不改入参、不读存档。
 * 回滚事件若指向不存在的导入、或指向别人的人、或对同一导入重复回滚，
 * 记 issue 并保留首次回滚（追加式不可变，不删除审计）。
 */
export function derivePreviewPersonAliases(
  events: readonly LedgerEvent<WorldDomainEventKind>[],
): PreviewPersonAliasIndex {
  const ordered = [...events].sort((left, right) => left.seq - right.seq)
  const aliases: PreviewPersonAlias[] = []
  const issues: string[] = []
  const byImportEvent = new Map<string, number>()

  for (const event of ordered) {
    if (event.kind === 'person.created') {
      const payload = event.payload as unknown as {
        readonly origin?: { readonly kind?: string; readonly previewWorldId?: string; readonly slug?: string; readonly importClientRequestId?: string }
      }
      const origin = payload.origin
      if (origin?.kind !== 'preview-imported') continue
      if (!origin.previewWorldId || !origin.slug || !origin.importClientRequestId) {
        issues.push(`import-origin-incomplete:${event.id}`)
        continue
      }
      const active = aliases.find(item => item.status === 'imported'
        && item.previewWorldId === origin.previewWorldId && item.slug === origin.slug)
      if (active) issues.push(`duplicate-active-alias:${origin.previewWorldId}/${origin.slug}`)
      byImportEvent.set(event.id, aliases.length)
      aliases.push({
        previewWorldId: origin.previewWorldId,
        slug: origin.slug,
        person: (payload as { readonly person: { readonly id: PersonId } }).person.id,
        importEvent: event.id,
        importClientRequestId: origin.importClientRequestId,
        status: 'imported',
        rolledBackBy: null,
        rolledBackReason: null,
      })
      continue
    }
    if (event.kind !== 'person.import.rolled_back') continue

    const payload = event.payload as unknown as PersonImportRollbackData
    const index = byImportEvent.get(payload.importEvent)
    if (index === undefined) {
      issues.push(`rollback-target-missing:${payload.importEvent}`)
      continue
    }
    const alias = aliases[index]!
    if (alias.person !== payload.person) {
      issues.push(`rollback-person-mismatch:${payload.importEvent}`)
      continue
    }
    if (alias.status === 'rolled_back') {
      issues.push(`duplicate-rollback:${payload.importEvent}`)
      continue
    }
    aliases[index] = {
      ...alias,
      status: 'rolled_back',
      rolledBackBy: event.id,
      rolledBackReason: payload.reason,
    }
  }

  return { aliases: Object.freeze(aliases), issues: Object.freeze(issues) }
}

/** 当前仍有效的导入别名（rolled_back 的不再可解析，但审计记录保留）。 */
export function activePreviewPersonAlias(
  index: PreviewPersonAliasIndex,
  previewWorldId: string,
  slug: string,
): PreviewPersonAlias | null {
  return index.aliases.find(item => item.status === 'imported'
    && item.previewWorldId === previewWorldId && item.slug === slug) ?? null
}
