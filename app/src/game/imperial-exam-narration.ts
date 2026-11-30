import {
  examEventDetail,
  examEventFrames,
  examEventLabel,
  type ExamEvent,
  type ExamEventFrame,
  type ExamState,
} from './imperial-exam-preview'
import { extractJsonObject } from '../narrative/schema'
import type { NarrationContext } from '../narrative/types'

export type ExamNarrationLens = '事实' | '关系' | '下一步'

export interface ExamNarrationCandidate {
  sourceSeq: number
  lens: ExamNarrationLens
}

export interface RenderedExamNarration extends ExamNarrationCandidate {
  title: string
  body: string
}

interface ExamNarrationContext {
  context: NarrationContext
  choices: ExamEventFrame[]
}

function hash(text: string): number {
  let value = 2166136261
  for (let index = 0; index < text.length; index += 1) {
    value ^= text.charCodeAt(index)
    value = Math.imul(value, 16777619)
  }
  return value >>> 0
}

export function buildExamNarrationContext(events: readonly ExamEvent[], state: ExamState): ExamNarrationContext {
  const choices = examEventFrames(events).slice(-12)
  const facts = choices.length
    ? choices.map(frame => `${frame.event.seq}｜世界第${frame.day}日｜${examEventLabel(frame.event, frame.state)}｜${examEventDetail(frame.event, frame.state)}`).join('\n')
    : '（尚无事件）'
  const context: NarrationContext = {
    facts,
    snapshot: `P7a 空白身世｜世界第${state.worldDay}日｜${state.stage}｜${state.branch ? `分支 ${state.branch}` : '未选择分支'}｜关系 ${state.relations.length} 条`,
    summary: choices.slice(-6).map(frame => examEventLabel(frame.event, frame.state)).join('\n'),
    intent: '旁白',
    tone: '克制、只回看已经发生的事',
    maxChars: 60,
    seed: hash(choices.map(frame => `${frame.event.seq}:${frame.event.kind}`).join('|')),
    allowedEffects: [],
    effectMenu: '只读旁白：不产生事件、不改变数值、不推进世界日。',
  }
  return { context, choices }
}

export function examNarrationPrompt(ctx: NarrationContext) {
  return {
    system: () => [
      '你是《观远》P7a 的选笔层。你只能从【既有事件】里选一条，并选择回看角度。',
      '硬规则：',
      '1. 只输出一个 JSON 对象，恰好两个字段：sourceSeq、lens。不要正文、不要解释、不要 markdown。',
      '2. sourceSeq 必须是【既有事件】里实际存在的序号；lens 只能是“事实”“关系”“下一步”。',
      '3. 不得写新人名、新地名、官职、收入、考期、分数、结果或任何数字结论。',
      '4. 不得输出选项、效果、思维链、模型名、密钥或 prompt。',
      '5. 正文由本地根据原事件生成；你无权改写事实。',
      '',
      '【既有事件 · 只读】',
      ctx.facts,
      '',
      '【当前投影】',
      ctx.snapshot,
      '',
      '【输出形状】',
      '{"sourceSeq":7,"lens":"事实"}',
    ].join('\n'),
    user: () => '选一条最适合回看的既有事件，再选“事实”“关系”或“下一步”。只输出 JSON。',
  }
}

export function parseExamNarrationCandidate(raw: string, choices: readonly ExamEventFrame[]): ExamNarrationCandidate | null {
  const json = extractJsonObject(raw)
  if (!json) return null
  try {
    const value = JSON.parse(json) as Record<string, unknown>
    if (Object.keys(value).length !== 2 || !('sourceSeq' in value) || !('lens' in value)) return null
    if (!Number.isSafeInteger(value.sourceSeq) || !choices.some(frame => frame.event.seq === value.sourceSeq)) return null
    if (value.lens !== '事实' && value.lens !== '关系' && value.lens !== '下一步') return null
    return { sourceSeq: value.sourceSeq as number, lens: value.lens }
  } catch {
    return null
  }
}

export function renderExamNarration(candidate: ExamNarrationCandidate, events: readonly ExamEvent[]): RenderedExamNarration | null {
  const frame = examEventFrames(events).find(item => item.event.seq === candidate.sourceSeq)
  if (!frame) return null
  const detail = examEventDetail(frame.event, frame.state)
  const relation = frame.state.relations[0]
  const body = candidate.lens === '关系'
    ? relation ? `${relation.label}仍由既有事件连着：${detail}` : `这一笔还没有形成关系：${detail}`
    : candidate.lens === '下一步'
      ? `把已经发生的事放在案上：${detail}`
      : `第${frame.day}日，${detail}`
  return {
    ...candidate,
    title: `第${frame.day}日 · ${examEventLabel(frame.event, frame.state)}`,
    body,
  }
}
