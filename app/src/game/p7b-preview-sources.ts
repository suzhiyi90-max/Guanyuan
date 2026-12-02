import type { PersonCreationData } from '../application/world/event-catalog'
import type { PreviewPersonImportSource } from '../application/world/preview-person-import'
import type { WorldBootstrapMetadata } from '../domain/world/metadata'
import type { IndexedDbWorldRuntime } from '../persistence/indexeddb-world-runtime'

/** 一卷至多一个原生玩家；固定 slug 只指向这个角色，不复制预览 PersonId。 */
export const P7B_PREVIEW_PLAYER_SLUG = 'player'

export interface P7bPreviewPlayerSource {
  readonly source: PreviewPersonImportSource
  readonly worldLabel: string
  readonly displayName: string
  readonly birth: PersonCreationData['birth']
  readonly worldDay: number
}

/**
 * 只读预览来源目录。每卷都经既有 IndexedDbWorldRuntime 完整校验与回放；
 * 无原生玩家、多玩家、坏卷、非预览 scenario 均不列为可选，不补写任何字段。
 */
export async function listP7bPreviewPlayerSources(
  runtime: IndexedDbWorldRuntime,
  formalScenarioPackId: string,
): Promise<readonly P7bPreviewPlayerSource[]> {
  const sources: P7bPreviewPlayerSource[] = []
  for (const worldId of await runtime.listWorldIds()) {
    const loaded = await runtime.loadLedger(worldId)
    if (loaded.status !== 'loaded') continue
    const initialized = loaded.ledger.events[0]
    if (initialized?.kind !== 'world.initialized') continue
    const metadata = initialized.payload as unknown as WorldBootstrapMetadata
    if (metadata.scenarioPackId === formalScenarioPackId) continue
    const playerEvents = loaded.ledger.events.filter(event => {
      if (event.kind !== 'person.created') return false
      const payload = event.payload as unknown as { readonly origin?: { readonly kind?: unknown } }
      return payload.origin?.kind === 'player-character'
    })
    if (playerEvents.length !== 1) continue
    const payload = playerEvents[0]!.payload as unknown as { readonly person?: PersonCreationData }
    const person = payload.person
    if (!person || typeof person.displayName !== 'string' || !person.displayName.trim() || !person.birth) continue
    const aggregate = await runtime.createWorldAdapter(worldId, loaded.metadata.worldStartTime).queries.read(worldId)
    if (!aggregate || aggregate.playerPersonId !== person.id) continue
    sources.push(Object.freeze({
      source: Object.freeze({ previewWorldId: String(worldId), slug: P7B_PREVIEW_PLAYER_SLUG }),
      worldLabel: metadata.scenarioPackId,
      displayName: person.displayName.trim(),
      birth: person.birth,
      worldDay: aggregate.worldTime.day,
    }))
  }
  return Object.freeze(sources)
}

export async function readP7bPreviewPlayerSource(
  runtime: IndexedDbWorldRuntime,
  formalScenarioPackId: string,
  source: PreviewPersonImportSource,
): Promise<P7bPreviewPlayerSource | null> {
  const sources = await listP7bPreviewPlayerSources(runtime, formalScenarioPackId)
  return sources.find(item => item.source.previewWorldId === source.previewWorldId
    && item.source.slug === source.slug) ?? null
}
