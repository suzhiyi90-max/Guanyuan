import type { PersonId } from '../shared/ids'
import type { WorldTime } from '../shared/world-time'

export type PersonPopulationTier = 'county' | 'grassroots' | 'other'

export type HistoricalPersonScope =
  | { readonly kind: 'world' }
  | { readonly kind: 'location'; readonly locationCode: string }

/**
 * Persisted creation provenance. County and grassroots personnel can only use
 * seeded-random provenance; fixed historical names are limited to evidenced
 * famous ministers and have no local-office role slot.
 */
export type PersonOrigin =
  | {
      readonly kind: 'seeded-random'
      readonly candidateId: string
      readonly seedFingerprint: string
      readonly roleCode: string
      readonly populationTier: PersonPopulationTier
    }
  | {
      readonly kind: 'historical-minister'
      readonly category: 'famous-minister'
      readonly evidenceRefs: readonly string[]
      readonly validFrom: WorldTime
      readonly validThrough: WorldTime | null
      readonly scope: HistoricalPersonScope
    }
  | { readonly kind: 'player-character' }
  /**
   * R4 / C-R4：预览卷导入的正式人物。只记录来源坐标（哪个预览世界、哪个 slug、
   * 哪一次导入请求），不携带预览侧 ID 成为第二身份权威——正式 PersonId 仍由账本分配。
   */
  | {
      readonly kind: 'preview-imported'
      readonly previewWorldId: string
      readonly slug: string
      readonly importClientRequestId: string
      /**
       * C-R4B2（2026-12-02 裁定）：首版只从预览卷导入「玩家角色」，故新导入
       * 必须显式带 `playerCharacter: true`，由 reducer 视作正式玩家角色候选。
       * 字段为可选是为兼容 R4 阶段已落盘的旧导入事件（缺省视为非玩家角色，
       * 不得据中文名或余数倒推），旧卷形状不变、不迁移。
       */
      readonly playerCharacter?: true
    }

/** C-R4B2：正式开局玩家只认原生玩家，或带显式玩家标记与完整来源坐标的预览导入。 */
export function isPlayerCharacterOrigin(origin: PersonOrigin | undefined): boolean {
  return origin?.kind === 'player-character' || (origin?.kind === 'preview-imported'
    && origin.playerCharacter === true
    && Boolean(origin.previewWorldId.trim() && origin.slug.trim() && origin.importClientRequestId.trim()))
}

export interface PersonOriginRecord {
  readonly person: PersonId
  readonly origin: PersonOrigin
}
