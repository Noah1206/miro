import { z } from 'zod'
import { tokenRates } from '@miro/config'
import { AI_TASKS, STRONG_TASKS, type AITask } from './tasks'

const isTask = (task: string): task is AITask => (AI_TASKS as readonly string[]).includes(task)
export const ModelDefinitionSchema = z.object({
  id: z.string().min(1), provider: z.enum(['gemini', 'gemini-adult', 'openai', 'anthropic', 'anthropic-adult', 'cloudflare', 'gateway', 'miro-slm', 'mock', 'replicate', 'openrouter', 'deepseek', 'xai', 'groq']),
  providerModelId: z.string().min(1), tier: z.enum(['small', 'standard', 'premium']),
  /** 없어진 작업 이름(10/2 moderation)은 버린다 — env 의 레지스트리를 고치기 전에 배포돼도 AI 전체가 멈추지 않게. */
  capabilities: z.array(z.string()).min(1).transform(list => list.filter(isTask)),
  inputCost: z.number().nonnegative().optional(), outputCost: z.number().nonnegative().optional(),
  cachedInputCost: z.number().nonnegative().optional(),
  priceTiers: z.array(z.object({ aboveInputTokens: z.number().int().nonnegative(), inputCost: z.number().nonnegative(), outputCost: z.number().nonnegative(), cachedInputCost: z.number().nonnegative().optional() })).optional(),
  priceChanges: z.array(z.object({ effectiveAt: z.string().datetime(), inputCost: z.number().nonnegative(), outputCost: z.number().nonnegative(), cachedInputCost: z.number().nonnegative().optional(),
    priceTiers: z.array(z.object({ aboveInputTokens: z.number().int().nonnegative(), inputCost: z.number().nonnegative(), outputCost: z.number().nonnegative(), cachedInputCost: z.number().nonnegative().optional() })).optional() })).optional(),
  /** User selection is independent of automatic failover. */
  chatSelectable: z.boolean().optional(),
  maxContextTokens: z.number().int().positive(), maxOutputTokens: z.number().int().positive().default(1024),
  timeoutMs: z.number().int().min(1).max(60_000).optional(),
  enabled: z.boolean().default(true), version: z.string().default('unversioned'),
  trainingAllowed: z.boolean().default(false),
  /** 예비 — 기본 모델이 공급자 장애로 실패할 때만 쓴다. 직접 선택은 chatSelectable 로 별도 설정한다. */
  fallback: z.boolean().optional(),
})
export type ModelDefinition = z.infer<typeof ModelDefinitionSchema>
export class ModelRegistry {
  readonly models: ModelDefinition[]
  constructor(input: unknown) {
    this.models = z.array(ModelDefinitionSchema).min(1).parse(input)
    if (new Set(this.models.map(m => m.id)).size !== this.models.length) throw new Error('duplicate model id')
  }
  get(id: string): ModelDefinition {
    const model = this.models.find(m => m.id === id && m.enabled)
    if (!model) throw new Error('model unavailable: ' + id)
    return model
  }
}

/** 이 모델이 이 일을 맡는가 — 레지스트리에 적었거나, 강한 일이면 대사를 맡은 모델이다. */
export function serves(m: ModelDefinition, task: AITask): boolean {
  return m.capabilities.includes(task) || (STRONG_TASKS.includes(task) && m.capabilities.includes('dialogue'))
}

export type RolloutPolicy = { canaryModel?: string; canaryPercent?: number; approved?: boolean; rollback?: boolean; shadowModel?: string }
export function cohort(key: string): number {
  let hash = 2166136261
  for (const c of key) { hash ^= c.charCodeAt(0); hash = Math.imul(hash, 16777619) }
  return (hash >>> 0) % 10_000 / 100
}
/**
 * 후보 순서: 기본 모델 → 예비. 같은 무리 안에서는 작업의 등급(강한 일 standard, 분류·기억 small)에 가까운 모델이 먼저다.
 * 등급을 프롬프트 길이로 짐작하지 않는다 — 전에는 300자만 넘어도 보조 호출이 가장 비싼 모델을 노렸다(10/2).
 */
export function routeModels(registry: ModelRegistry, task: AITask, tokens: number,
  key: string, rollout: RolloutPolicy = {}, continuity = false): ModelDefinition[] {
  const tier = continuity || !STRONG_TASKS.includes(task) ? 'small' : 'standard'
  const rank = { small: 0, standard: 1, premium: 2 }
  const eligible = registry.models.filter(m => m.enabled && serves(m, task) && m.maxContextTokens >= tokens + m.maxOutputTokens && (!continuity || m.tier === 'small'))
  const regular = eligible.filter(m => m.id !== rollout.canaryModel && m.id !== rollout.shadowModel && m.provider !== 'miro-slm').sort((a,b) =>
    // 그 일을 레지스트리에 직접 적은 모델이 먼저(11/15) — 고르는 목록용 대사 전용 모델이 늘면서 강한 일이 전부 그쪽(gpt-6.1-terra)으로 가 20초 시간 초과만 냈다.
    Number(!a.capabilities.includes(task)) - Number(!b.capabilities.includes(task)) ||
    Number(!!a.fallback) - Number(!!b.fallback) || Math.abs(rank[a.tier]-rank[tier]) - Math.abs(rank[b.tier]-rank[tier]) || rank[a.tier]-rank[b.tier])
  const canary = eligible.find(m => m.id === rollout.canaryModel)
  if (!continuity && !rollout.rollback && rollout.approved && canary && cohort(key) < Math.min(100, Math.max(0, rollout.canaryPercent ?? 0))) regular.unshift(canary)
  if (!regular.length) throw new Error('no capable model fits context')
  return regular.slice(0, 3)
}
/** USD per million tokens. Unknown prices stay unknown, never silently free. */
/** 11/22 캐시 쓰기는 정가의 1.25배(Anthropic 5분 캐시) — 전엔 일반 입력값으로 셌다. */
const CACHE_WRITE_PREMIUM = 0.25
/** 11/26 사용자(가격): Opus·Fable 은 캐시를 1시간 둔다 — 천천히 대화해도 매 턴 캐시로 읽게(5분이면 거의 매번 새로 써서 원가가 두 배였다). 1시간 쓰기는 정가의 2배. */
export const longCacheModel = (providerModelId: string) => /(^|\/)claude-(opus|fable)-/.test(providerModelId)
const LONG_CACHE_WRITE_PREMIUM = 1
export function modelCost(m: ModelDefinition, input: number | null, output: number | null, cachedInput = 0, cacheWrite = 0): number | null {
  if (m.provider === 'mock') return 0
  if (m.inputCost === undefined || m.outputCost === undefined || input === null || output === null) return null
  const rates = tokenRates(m, input)
  const cached = Math.min(input, Math.max(0, cachedInput))
  const written = Math.min(input - cached, Math.max(0, cacheWrite))
  return Math.ceil(((input - cached) * rates.inputCost + written * rates.inputCost * (longCacheModel(m.providerModelId) ? LONG_CACHE_WRITE_PREMIUM : CACHE_WRITE_PREMIUM) + cached * rates.cachedInputCost + output * rates.outputCost) / 1_000_000 * 1e8) / 1e8
}
