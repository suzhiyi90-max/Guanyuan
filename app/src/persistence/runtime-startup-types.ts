import type { SaveWorldSummary } from './save-repository'

export type RuntimeStartupView =
  | { readonly status: 'loading'; readonly retrying?: boolean; readonly lastCheckedAt?: string; readonly issue?: string }
  | { readonly status: 'selection-required'; readonly worlds: readonly SaveWorldSummary[] }
  | { readonly status: 'error'; readonly issue: string; readonly lastCheckedAt?: string }
