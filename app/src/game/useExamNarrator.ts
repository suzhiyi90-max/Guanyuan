import { useCallback, useEffect, useRef, useState } from 'react'
import type { ExamEvent, ExamState } from './imperial-exam-preview'
import {
  buildExamNarrationContext,
  examNarrationPrompt,
  parseExamNarrationCandidate,
  renderExamNarration,
  type RenderedExamNarration,
} from './imperial-exam-narration'
import { createProvider, readableFailure } from '../narrative/providers'
import { activeProfile, cacheGet, cacheSet, getKey, useNarrative, useNarrativeSecrets } from '../narrative/store'
import { contextHash } from '../narrative/context'
import type { NarrationRun } from '../narrative/types'

const ARCHIVE_MS = 420
const DRAFT_MS = 300
const MIN_MS = 1200
const FIRST_TOKEN_MS = 8000
const INK_PER_SEC = 26

const idleRun: NarrationRun = {
  phase: 'idle', beat: null, ink: '', event: null, quietNote: null, elapsed: 0, fromCache: false,
}

const beat = { scene: 'P7a · 旧卷', present: [], mood: '回看' }

export function useExamNarrator(events: readonly ExamEvent[], state: ExamState) {
  const store = useNarrative()
  useNarrativeSecrets()
  const [run, setRun] = useState<NarrationRun>(idleRun)
  const eventsRef = useRef(events)
  const stateRef = useRef(state)
  eventsRef.current = events
  stateRef.current = state
  const abortRef = useRef<AbortController | null>(null)
  const rafRef = useRef(0)
  const rawRef = useRef('')
  const renderedRef = useRef<RenderedExamNarration | null>(null)
  const quietRef = useRef<string | null>(null)
  const finishedRef = useRef(false)
  const skipRef = useRef(false)
  const visibleRef = useRef(0)
  const startRef = useRef(0)
  const lastFrameRef = useRef(0)
  const cacheRef = useRef(false)

  const profile = activeProfile()
  const ready = store.enabled && Boolean(profile) && Boolean(getKey(profile?.id ?? ''))

  const stop = useCallback(() => {
    abortRef.current?.abort()
    abortRef.current = null
    if (rafRef.current) cancelAnimationFrame(rafRef.current)
    rafRef.current = 0
  }, [])

  useEffect(() => stop, [stop])

  useEffect(() => {
    stop()
    setRun(idleRun)
  }, [events, stop])

  const awaitInk = useCallback(() => {
    stop()
    if (!eventsRef.current.length || !ready || !profile) {
      setRun({ ...idleRun, phase: 'quiet', quietNote: eventsRef.current.length ? '尚未备笔 · 本日照旧' : '旧卷未开 · 本日照旧' })
      return
    }
    const key = getKey(profile.id)
    if (!key) {
      setRun({ ...idleRun, phase: 'quiet', quietNote: '尚未备笔 · 本日照旧' })
      return
    }
    const { context, choices } = buildExamNarrationContext(eventsRef.current, stateRef.current)
    const hash = contextHash(context, profile.model)
    const cached = cacheGet(hash)
    cacheRef.current = Boolean(cached)
    const provider = createProvider(profile, { key }, examNarrationPrompt(context))
    const controller = new AbortController()
    abortRef.current = controller
    rawRef.current = ''
    renderedRef.current = null
    quietRef.current = null
    finishedRef.current = false
    skipRef.current = false
    visibleRef.current = 0
    startRef.current = performance.now()
    lastFrameRef.current = startRef.current
    setRun({ ...idleRun, phase: 'archive', beat, fromCache: cacheRef.current })

    const consume = async () => {
      let raw = ''
      if (cached) {
        rawRef.current = cached.raw
        const candidate = parseExamNarrationCandidate(cached.raw, choices)
        const rendered = candidate ? renderExamNarration(candidate, eventsRef.current) : null
        if (rendered) renderedRef.current = rendered
        else quietRef.current = '这一笔未能成卷 · 本日照旧'
        finishedRef.current = true
        return
      }
      try {
        for await (const chunk of provider.stream(context, controller.signal)) {
          if (chunk.type === 'text') { raw += chunk.delta; rawRef.current = raw }
          if (chunk.type === 'done') break
        }
      } catch (error) {
        if (controller.signal.aborted) return
        const { note } = readableFailure(error)
        quietRef.current = note.includes('跨域') ? '笔墨隔着一层纸 · 本日照旧' : '笔墨未至 · 本日照旧'
        finishedRef.current = true
        return
      }
      if (controller.signal.aborted) return
      rawRef.current = raw
      const candidate = parseExamNarrationCandidate(raw, choices)
      const rendered = candidate ? renderExamNarration(candidate, eventsRef.current) : null
      if (rendered) {
        renderedRef.current = rendered
        cacheSet(hash, raw)
      } else quietRef.current = '这一笔未能成卷 · 本日照旧'
      finishedRef.current = true
    }

    const tick = (now: number) => {
      const elapsed = now - startRef.current
      const dt = Math.min(0.12, (now - lastFrameRef.current) / 1000)
      lastFrameRef.current = now
      const rendered = renderedRef.current
      const quiet = quietRef.current
      const phase = elapsed < ARCHIVE_MS ? 'archive' : (!rendered || elapsed < ARCHIVE_MS + DRAFT_MS) ? 'draft' : 'ink'
      if (rendered && phase === 'ink') {
        visibleRef.current = skipRef.current ? rendered.body.length : Math.min(rendered.body.length, visibleRef.current + Math.max(1, Math.round(dt * INK_PER_SEC)))
      }
      if (!finishedRef.current && !rawRef.current && elapsed > FIRST_TOKEN_MS) {
        abortRef.current?.abort()
        quietRef.current = '候了八秒未见落笔 · 本日照旧'
        finishedRef.current = true
      }
      const canSettle = finishedRef.current && elapsed >= MIN_MS && (skipRef.current || !rendered || visibleRef.current >= rendered.body.length)
      if (canSettle) {
        if (rendered) setRun({ phase: 'settled', beat, ink: rendered.body, event: null, quietNote: null, elapsed, fromCache: cacheRef.current })
        else setRun({ phase: 'quiet', beat, ink: '', event: null, quietNote: quiet ?? '笔墨未至 · 本日照旧', elapsed, fromCache: cacheRef.current })
        rafRef.current = 0
        return
      }
      setRun({
        phase,
        beat,
        ink: rendered && phase === 'ink' ? rendered.body.slice(0, visibleRef.current) : '',
        event: null,
        quietNote: null,
        elapsed,
        fromCache: cacheRef.current,
      })
      rafRef.current = requestAnimationFrame(tick)
    }

    void consume()
    rafRef.current = requestAnimationFrame(tick)
  }, [profile, ready, stop])

  const skip = useCallback(() => { skipRef.current = true }, [])
  const cancel = useCallback(() => { stop(); setRun(idleRun) }, [stop])

  return { run, ready, enabled: store.enabled, profile, narration: renderedRef.current, awaitInk, skip, cancel }
}
