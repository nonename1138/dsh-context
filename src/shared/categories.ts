import { TOKEN_PART_KEYS, type Category, type ContextBreakdown, type RequestRecord, type Snapshot, type TokenPartKey, type TokenUsage } from './types'

export interface PartsPart {
  key: string
  color: string
  value: number
  raw?: number
  label?: string
  group?: string
}

const HEADER_CATS = [
  { key: 'system', color: 'var(--color-indigo-500)' },
  { key: 'tools', color: 'var(--color-amber-500)' },
] as const

const MESSAGE_COLORS = {
  user: 'var(--color-green-500)',
  inject: 'var(--color-purple-500)',
  skill: 'var(--color-orange-500)',
  assistant: 'var(--color-blue-500)',
  tool: 'var(--color-teal-500)',
} satisfies Record<Category, string>

const messageKeys = Object.keys(MESSAGE_COLORS) as Category[]

export const CATS: { key: Category | 'system' | 'tools'; color: string }[] = [...HEADER_CATS, ...messageKeys.map(key => ({ key, color: MESSAGE_COLORS[key] }))]

export const CAT_COLOR = Object.fromEntries(CATS.map(c => [c.key, c.color])) as Record<Category | 'system' | 'tools', string>

export const MESSAGE_CATS: readonly (Category | 'system' | 'tools')[] = messageKeys

export function partsOf(breakdown: Snapshot['current'] | RequestRecord): PartsPart[] {
  return CATS.map(c => ({ key: c.key, color: c.color, value: breakdown[c.key] || 0 }))
}

function scaleShares(parts: PartsPart[], start: number, total: number, target: number, fractionFirst: boolean): void {
  if (total <= 0 || total === target) return
  const scale = target / total
  let largest = start
  let largestWeight = -1
  let remainder = target
  for (let i = start; i < parts.length; i++) {
    const part = parts[i]
    if (part.value > largestWeight) {
      largest = i
      largestWeight = part.value
    }
    part.value = Math.round(fractionFirst ? target * (part.value / total) : part.value * scale)
    remainder -= part.value
  }
  const first = parts[largest]
  first.value += remainder
  if (first.value < 0) {
    let excess = -first.value
    first.value = 0
    for (let i = start; i < parts.length && excess > 0; i++) {
      const take = Math.min(excess, parts[i].value)
      parts[i].value -= take
      excess -= take
    }
  }
}

export function officialParts(current: Snapshot['current'], breakdown: ContextBreakdown | null): PartsPart[]
// Keep the typed call contract while tolerating fields absent in older host payloads.
export function officialParts(current: Snapshot['current'], breakdown: Partial<ContextBreakdown> | null): PartsPart[] {
  const parts = partsOf(current)
  if (breakdown === null) return parts
  const [system, tools] = parts
  system.value = breakdown.systemTokens ?? current.system
  tools.value = breakdown.toolsTokens ?? current.tools
  if (breakdown.messageTokens !== undefined) {
    const moved = Math.max(0, current.system - system.value)
    system.value += moved
    let total = 0
    for (let i = HEADER_CATS.length; i < parts.length; i++) total += parts[i].value
    scaleShares(parts, HEADER_CATS.length, total, Math.max(0, breakdown.messageTokens - moved), true)
  }
  return parts
}

export function anchoredParts(parts: PartsPart[], target: number | null): PartsPart[] {
  const sourced = parts.map(p => ({ ...p, raw: p.raw ?? p.value }))
  if (target === null || target <= 0) return sourced
  let total = 0
  for (const p of sourced) total += p.raw
  if (total > 0) {
    for (const p of sourced) p.value = p.raw
    scaleShares(sourced, 0, total, target, false)
  }
  return sourced
}

const THINKING_COLOR = 'var(--color-violet-500)'

const ANSWERS_COLOR = 'var(--color-pink-500)'

const countOf = (value: number | undefined): number => (typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : 0)

export const RING_ORDER: readonly TokenPartKey[] = TOKEN_PART_KEYS

export const RING_COLOR: Record<string, string> = { ...CAT_COLOR, toolCalls: CAT_COLOR.tool, thinking: THINKING_COLOR, answers: ANSWERS_COLOR, unattributed: 'var(--color-gray-400)' }

export interface GeneratedTokens {
  reasoning?: number
  answers?: number
  calls?: number
}

export interface BilledLedger {
  parts: PartsPart[]
  prompt: PartsPart[]
  promptAssistant: { thinking: number; answers: number; calls: number }
  output: { thinking: number; answers: number; calls: number }
}

export function billedLedger(current: Snapshot['current'], breakdown: ContextBreakdown | null, usage: TokenUsage, generated: GeneratedTokens = {}): BilledLedger {
  const input = usage.uncachedInputTokens + usage.cacheReadTokens + usage.cacheWriteTokens
  const output = countOf(usage.outputTokens)
  const estimated = officialParts(current, breakdown)
  const prompt = input > 0 ? anchoredParts(estimated, input) : estimated.map(p => ({ ...p, value: 0 }))
  const liveAssistant = countOf(current.assistant)
  const liveReasoning = Math.min(countOf(current.assistantReasoning), liveAssistant)
  const liveAnswers = Math.min(countOf(current.assistantAnswerTokens), liveAssistant - liveReasoning)
  const liveCalls = Math.min(countOf(current.assistantCallTokens), liveAssistant - liveReasoning - liveAnswers)
  const liveContent = liveReasoning + liveAnswers + liveCalls
  const genReasoning = countOf(generated.reasoning)
  const genAnswers = countOf(generated.answers)
  const genCalls = countOf(generated.calls)
  let promptThinking = 0
  let promptAnswers = 0
  let promptCalls = 0
  let promptToolResults = 0
  const promptParts: PartsPart[] = []
  for (const p of prompt) {
    if (p.key === 'assistant') {
      const nonCall = liveContent > 0 ? Math.round((p.value * (liveReasoning + liveAnswers)) / liveContent) : 0
      promptThinking = liveContent > 0 ? Math.round((p.value * liveReasoning) / liveContent) : 0
      promptAnswers = nonCall - promptThinking
      promptCalls = Math.max(0, liveContent > 0 ? p.value - nonCall : p.value)
      continue
    }
    if (p.key === 'tool') promptToolResults = p.value
    promptParts.push(p)
  }
  const genThinking = Math.min(genReasoning, output)
  const nonThinking = output - genThinking
  const genNonThinking = genAnswers + genCalls
  let outThinking = genThinking
  let outAnswers = 0
  let outCalls = 0
  if (genNonThinking > 0) {
    outAnswers = Math.round((nonThinking * genAnswers) / genNonThinking)
    outCalls = nonThinking - outAnswers
  } else if (genThinking > 0) outThinking = output
  else outCalls = nonThinking
  const parts: PartsPart[] = [
    ...promptParts.map(p => (p.key === 'tool' ? { ...p, key: 'toolCalls', value: promptToolResults + promptCalls + outCalls } : p)),
    { key: 'thinking', color: THINKING_COLOR, value: promptThinking + outThinking },
    { key: 'answers', color: ANSWERS_COLOR, value: promptAnswers + outAnswers },
  ]
  return { parts, prompt, promptAssistant: { thinking: promptThinking, answers: promptAnswers, calls: promptCalls }, output: { thinking: outThinking, answers: outAnswers, calls: outCalls } }
}

export function billedParts(current: Snapshot['current'], breakdown: ContextBreakdown | null, usage: TokenUsage, generated: GeneratedTokens = {}): PartsPart[] {
  return billedLedger(current, breakdown, usage, generated).parts
}
