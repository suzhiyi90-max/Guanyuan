import {
  parseExamEvents,
  projectExamPreview,
  serializeExamEvents,
  type ExamEvent,
  type ExamState,
} from './imperial-exam-preview'

export const EXAM_PREVIEW_FORMAT = 'guanyuan.exam-preview'
export const EXAM_PREVIEW_FORMAT_VERSION = 1
export const EXAM_PREVIEW_MAX_BYTES = 1_000_000

export interface ExamPreviewEnvelope {
  format: typeof EXAM_PREVIEW_FORMAT
  formatVersion: typeof EXAM_PREVIEW_FORMAT_VERSION
  exportedAt: string
  eventCount: number
  events: ExamEvent[]
  checksum: string
}

export type ExamPreviewValidation =
  | { status: 'valid'; envelope: ExamPreviewEnvelope; events: ExamEvent[]; state: ExamState }
  | { status: 'rejected'; issue: 'file-too-large' | 'json-invalid' | 'format-invalid' | 'checksum-invalid' | 'events-invalid' }

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
      .map(([key, item]) => [key, canonicalize(item)]))
  }
  return value
}

function canonicalJson(value: unknown): string {
  return JSON.stringify(canonicalize(value))
}

async function checksumOf(value: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(canonicalJson(value))
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes)
  return `sha256:${Array.from(new Uint8Array(digest)).map(byte => byte.toString(16).padStart(2, '0')).join('')}`
}

export async function createExamPreviewEnvelope(events: readonly ExamEvent[], exportedAt = new Date().toISOString()): Promise<ExamPreviewEnvelope> {
  const parsed = parseExamEvents(serializeExamEvents(events))
  if (!parsed) throw new Error('exam-preview-events-invalid')
  if (!Number.isFinite(Date.parse(exportedAt))) throw new Error('exam-preview-export-time-invalid')
  projectExamPreview(parsed)
  const payload = {
    format: EXAM_PREVIEW_FORMAT,
    formatVersion: EXAM_PREVIEW_FORMAT_VERSION,
    exportedAt,
    eventCount: parsed.length,
    events: parsed,
  } satisfies Omit<ExamPreviewEnvelope, 'checksum'>
  return Object.freeze({ ...payload, checksum: await checksumOf(payload) })
}

export function serializeExamPreviewEnvelope(envelope: ExamPreviewEnvelope): string {
  return JSON.stringify(envelope)
}

export async function validateExamPreviewEnvelope(input: unknown): Promise<ExamPreviewValidation> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { status: 'rejected', issue: 'format-invalid' }
  const value = input as Record<string, unknown>
  const keys = ['format', 'formatVersion', 'exportedAt', 'eventCount', 'events', 'checksum']
  if (Object.keys(value).length !== keys.length || keys.some(key => !(key in value))) return { status: 'rejected', issue: 'format-invalid' }
  if (value.format !== EXAM_PREVIEW_FORMAT || value.formatVersion !== EXAM_PREVIEW_FORMAT_VERSION
    || typeof value.exportedAt !== 'string' || !Number.isFinite(Date.parse(value.exportedAt))
    || !Number.isSafeInteger(value.eventCount) || Number(value.eventCount) < 0
    || typeof value.checksum !== 'string' || !/^sha256:[0-9a-f]{64}$/u.test(value.checksum)) {
    return { status: 'rejected', issue: 'format-invalid' }
  }
  const events = parseExamEvents(JSON.stringify(value.events) ?? null)
  if (!events || events.length !== value.eventCount) return { status: 'rejected', issue: 'events-invalid' }
  const payload = {
    format: EXAM_PREVIEW_FORMAT,
    formatVersion: EXAM_PREVIEW_FORMAT_VERSION,
    exportedAt: value.exportedAt,
    eventCount: events.length,
    events,
  }
  if (await checksumOf(payload) !== value.checksum) return { status: 'rejected', issue: 'checksum-invalid' }
  return { status: 'valid', envelope: value as unknown as ExamPreviewEnvelope, events, state: projectExamPreview(events) }
}

export async function parseExamPreviewFile(raw: string): Promise<ExamPreviewValidation> {
  if (raw.length > EXAM_PREVIEW_MAX_BYTES) return { status: 'rejected', issue: 'file-too-large' }
  let input: unknown
  try { input = JSON.parse(raw) as unknown } catch { return { status: 'rejected', issue: 'json-invalid' } }
  return validateExamPreviewEnvelope(input)
}
