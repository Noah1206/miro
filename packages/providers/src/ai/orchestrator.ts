import { createHash, randomUUID } from 'node:crypto'
import { appendFileSync } from 'node:fs'
import { productionRuntime } from '@miro/config'
import type { ZodType } from 'zod'
import type { LLMProvider, ProviderInfo } from '../types'
import type { AIContext, AILeaseGuard, AIProvider, AIUsageRecord, BudgetGuard, GenerationRequest, GenerationResult } from './types'
import { AIContentBlockedError } from './types'
import { AI_TASKS, STRONG_TASKS, taskOf, type AITask } from './tasks'
import { responseJsonSchema } from './json-schema'
import { ModelRegistry, modelCost, routeModels, serves, type ModelDefinition, type RolloutPolicy } from './model-registry'
import { generationInputCeiling } from './turn-meter'

export class AIUnavailableError extends Error {
  constructor(public readonly attempts: number, public readonly last: string) { super(`ai unavailable after ${attempts} attempts: ${last}`) }
}
export class AIBudgetDeniedError extends Error {
  constructor(readonly reason: string) { super('AI budget denied: ' + reason) }
}
type ProviderLoad = { active: number; background: number; retryAfter: number }
// zod 4 는 invalid_type 오류에 받은 값의 종류 칸이 없다 — 기본 문구("…, received undefined")에서 읽는다.
const received = (i: { message: string }) => /received (\w+)/.exec(i.message)?.[1]

const providerLoad = new Map<string, ProviderLoad>()

function providerConcurrency(): number {
  const limit = Number(process.env.MIRO_AI_PROVIDER_CONCURRENCY ?? 4)
  if (!Number.isSafeInteger(limit) || limit < 1) throw new Error('invalid AI provider concurrency')
  return limit
}

function acquireProvider(key: string, background: boolean): (() => void) | null {
  const limit = providerConcurrency()
  const load = providerLoad.get(key) ?? { active: 0, background: 0, retryAfter: 0 }
  providerLoad.set(key, load)
  if (Date.now() < load.retryAfter || load.active >= limit || (background && (load.background >= 1 || load.active >= limit - 1))) return null
  load.active++
  if (background) load.background++
  return () => { load.active--; if (background) load.background-- }
}

function rateLimitProvider(key: string, backoffMs: number): void {
  const load = providerLoad.get(key)
  if (load) load.retryAfter = Math.max(load.retryAfter, Date.now() + backoffMs)
}
/**
 * 11/19 한도 소진 차단기 — 같은 모델이 429 를 연달아 3번 내면(중간에 성공 없음) 그 모델을 잠깐 건너뛴다(15초부터 두 배씩, 최대 10분).
 * 운영: Gemini 3.8 Flash 가 한도 소진으로 17시간 내내 429 였는데 호출마다 먼저 찔러 보고 예비로 넘어가 실패 기록만 하루 190건 쌓였다.
 * 모델 단위다 — 같은 공급자의 다른 모델(Flash-Lite)은 한도가 따로라 멀쩡했다. 쉬는 시간이 끝나면 한 번 찔러 보고, 성공하면 푼다.
 * ponytail: 프로세스 메모리(운영은 맥 한 대). 서버가 여러 대가 되면 ai_provider_leases 옆 표로.
 */
const quotaBreaker = new Map<string, { strikes: number; until: number }>()
const QUOTA_STRIKES = 3, QUOTA_BASE_MS = 15_000, QUOTA_MAX_MS = 600_000
function quotaStrike(key: string): void {
  const b = quotaBreaker.get(key) ?? { strikes: 0, until: 0 }
  b.strikes++
  if (b.strikes >= QUOTA_STRIKES) b.until = Date.now() + Math.min(QUOTA_MAX_MS, QUOTA_BASE_MS * 2 ** (b.strikes - QUOTA_STRIKES))
  quotaBreaker.set(key, b)
}
/**
 * 1/2 사용자: 잔액이 없는 동안 매번 Gemini 를 먼저 불러 보지 말고 바로 Claude 가 답하게. 선불 잔액은 공급자의 모든 모델이 같이 쓰므로 공급자 단위로 쉰다.
 * 10분마다 한 번은 불러 보므로 충전하면 저절로 돌아온다. 다음 후보가 없으면 쉬지 않고 부른다.
 */
const CREDIT_PAUSE_MS = 600_000
const creditPause = new Map<string, number>()
export type OrchestratorOptions = {
  chain: AIProvider[]; registry?: ModelRegistry; resolveModel?: (m: ModelDefinition) => AIProvider
  timeoutMs?: number; maxRetries?: number; rateLimitBackoffMs?: number; onUsage?: (r: AIUsageRecord) => void | Promise<void>
  leaseHeartbeatMs?: number; maxLeaseHoldMs?: number
  explicitModel?: ModelDefinition
  /** Trusted server configuration only. A pinned task never silently falls back to another model. */
  taskModels?: Partial<Record<AITask, string>>
  shadow?: { model: ModelDefinition; provider: AIProvider }
  context?: AIContext; budgetGuard?: BudgetGuard; leaseGuard?: AILeaseGuard; rollout?: RolloutPolicy
}

/** One entry point for every task. No provider data can reach Core before runtime validation. */
/** 일시 과부하(5xx) 전용 추가 재시도. 기존 횟수와 예산은 유지한다. */
const TRANSIENT_RETRIES = 2
const TRANSIENT_BACKOFF_MS = 1000
const TRANSIENT_BACKOFF_CAP_MS = 4000
/** 일시 과부하 — 500·502·503(공통), 529(Anthropic 과부하). 어댑터마다 provider_http_<상태> 로 맞춰 던진다. */
const TRANSIENT = /^provider_http_(50[023]|529)$/
/** 공급자 쪽 실패 — 같은 모델에 다시 보내도 대개 같다. 형식 오류(invalid_schema·empty_output·max_tokens)는 그 답의 일이라 여기 없다. */
const PROVIDER_FAILURE = /^(provider_http_|timeout|provider_error)/
/** 고른 Gemini 를 Claude 가 대신하는 경우 — 잔액 부족·키/프로젝트 차단·속도 제한·장애뿐. 요청이 잘못됐거나(400) 답의 형식이 어긋난 것은 아니다. */
const OUTAGE = /^(provider_http_(40[1238]|429|5\d\d)$|provider_overloaded$|timeout|provider_error)/
/**
 * 1/2 사용자: Gemini 가 막히면 다른 Gemini 를 거치지 않고 바로 Claude 로 — 급이 높은 Gemini 일수록 높은 Claude 가 받는다(Neon → Fable, Carbon·Argon → Opus, 나머지 → Sonnet).
 * Gemini 끼리는 선불 잔액이 하나라 함께 막힌다(성격표·목소리 배정이 Gemini 셋만 돌다 실패했다). 높은 Claude 도 막히거나 그 일을 못 맡으면 Sonnet.
 */
const SONNET = /claude-sonnet-/
const CLAUDE_FOR: Array<[gemini: RegExp, claude: RegExp]> = [[/gemini-4-neon$/, /claude-fable-/], [/gemini-4-(carbon|argon)$/, /claude-opus-/]]
function claudeBackups(registry: ModelRegistry, model: ModelDefinition, task: AITask, fits: (m: ModelDefinition) => boolean): ModelDefinition[] {
  if (!model.provider.startsWith('gemini')) return []
  const wanted = CLAUDE_FOR.find(([gemini]) => gemini.test(model.providerModelId))?.[1] ?? SONNET
  const found = [wanted, SONNET].flatMap(name => registry.models.find(m => m.enabled && m.provider.startsWith('anthropic') && name.test(m.providerModelId) && serves(m, task) && fits(m)) ?? [])
  return [...new Set(found)]
}

/** Backoff owns no provider slot or budget reservation, and cancellation must not wait for its timer. */
function waitForRetry(ms: number, signal: AbortSignal | undefined, attempts: number): Promise<void> {
  if (signal?.aborted) return Promise.reject(new AIUnavailableError(attempts, 'cancelled'))
  return new Promise((resolve, reject) => {
    const cancel = () => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', cancel)
      reject(new AIUnavailableError(attempts, 'cancelled'))
    }
    const timer = setTimeout(() => { signal?.removeEventListener('abort', cancel); resolve() }, ms)
    signal?.addEventListener('abort', cancel, { once: true })
    if (signal?.aborted) cancel()
  })
}

export class AIOrchestrator implements LLMProvider {
  readonly info: ProviderInfo
  readonly traceId: string
  readonly requestId: string
  shadowOutput: unknown = null
  lastModelId: string | null = null
  lastPromptVersion: string | null = null
  lastFallbackUsed = false
  private readonly timeoutMs: number
  private readonly maxLeaseHoldMs: number
  private readonly maxRetries: number
  /** 429 재시도 전 대기(ms). 테스트에서 0 으로 줄일 수 있게 주입 가능하다. */
  private readonly rateLimitBackoffMs: number
  constructor(private readonly opts: OrchestratorOptions) {
    if (!opts.chain.length) throw new Error('AI chain is empty')
    this.timeoutMs = Math.max(1, Math.min(60_000, opts.timeoutMs ?? 20_000))
    this.maxLeaseHoldMs = Math.max(this.timeoutMs + 1, Math.min(300_000, opts.maxLeaseHoldMs ?? 300_000))
    this.maxRetries = Math.min(1, Math.max(0, opts.maxRetries ?? 1))
    this.rateLimitBackoffMs = Math.max(0, opts.rateLimitBackoffMs ?? 1000)
    this.traceId = opts.context?.traceId ?? randomUUID()
    this.requestId = opts.context?.requestId ?? randomUUID()
    this.info = { ...opts.chain[0]!.info }
  }
  async execute<Out, In = Out>(opts: GenerationRequest & { schema: ZodType<Out, In>; maxRetries?: number; onAttempt?: () => void }): Promise<Out> {
    const { onAttempt, ...request } = opts
    // 12/7 언베일 방의 보조 작업(분류·기억·요약 등)은 스키마 없이 보내면 Gemini 가 JSON 대신 거절 문장을 돌려줬다(추천 답변 실측 4/4).
    // 호출마다 고치지 않고 여기서 zod 모양을 스키마로 바꿔 Gemini 에만 붙인다. 바꿀 수 없는 모양이면 예전처럼 스키마 없이.
    const task = taskOf(opts.task)
    // 12/7 대사도(언베일 방 일반 경로 — 자율성 경로는 자체 스키마가 있다): 스키마 없이 보내면 Gemini 가 거절 문장 21토큰으로 답해 턴이 실패했다.
    const geminiResponseSchema = !request.responseSchema && this.opts.context?.adult && (task === 'dialogue' || !STRONG_TASKS.includes(task))
      ? (() => { try { return responseJsonSchema(opts.schema as never) } catch { return undefined } })() : undefined
    const production = this.run({ ...request, task, json: true, ...(geminiResponseSchema ? { geminiResponseSchema } : {}) }, (text, truncated) => {
      // 잘린 답은 닫는 괄호를 채워 완성하지 않는다 — 없는 끝을 지어내는 것이다. 공급자가 다 썼다고 알린 답의 빠진 괄호만 채운다
      // (끝을 알리지 않는 공급자의 답은 채우지 않는다). 잘린 장면 답은 다 쓴 블록까지만 살린다(finishedPart).
      const value = extractJson(text, { closeUnclosed: truncated === false }) ?? (truncated && task === 'dialogue' ? finishedPart(text) : null)
      const parsed = opts.schema.safeParse(value)
      // Schema paths and issue codes only, never output text: enough to see which field a model keeps breaking.
      if (!parsed.success) {
        // 11/24 뿌리의 필수 칸이 통째로 없을 때는 모델이 대신 쓴 뿌리 키 이름도 남긴다(영숫자 16자·8개까지, 값은 아님) — 어떤 모양으로 어긋나는지 알아야 받아 줄 수 있다.
        const rootMissing = parsed.error.issues.some(i => i.path.length === 1 && i.code === 'invalid_type' && received(i) === 'undefined')
        const keys = rootMissing && value && typeof value === 'object' ? ` keys=${(Array.isArray(value) ? ['array'] : Object.keys(value)).slice(0, 8).map(k => k.replace(/[^A-Za-z0-9_]/g, '').slice(0, 16)).join(',')}` : ''
        throw new Error(`invalid_schema ${parsed.error.issues.slice(0, 4).map(i => `${i.path.join('.') || '$'}:${i.code}${i.code === 'invalid_type' ? `(${received(i)})` : ''}`).join(' ')}${keys}`)
      }
      return parsed.data
    }, opts.maxRetries, onAttempt)
    const shadow = this.opts.shadow
    if (shadow && shadow.model.capabilities.includes(taskOf(opts.task)) && this.opts.context?.allowEvaluation) {
      const ai = new AIOrchestrator({ chain: [shadow.provider], explicitModel: shadow.model,
        context: { ...this.opts.context, traceId: this.traceId, requestId: this.requestId, usageUnits: 0, shadow: true }, budgetGuard: this.opts.budgetGuard, leaseGuard: this.opts.leaseGuard,
        onUsage: this.opts.onUsage, maxRetries: 0, timeoutMs: Math.min(2000, this.timeoutMs) })
      const comparison = ai.execute({ ...opts, onText: undefined, onAttempt: undefined }).then(result => { this.shadowOutput = result }, () => {})
      const [result] = await Promise.all([production, comparison])
      return result
    }
    return production
  }
  async generateStructured<Out, In = Out>(opts: {
    schema: ZodType<Out, In>; system: string; prompt: string; maxRetries?: number
    task?: string; maxTokens?: number; temperature?: number; promptVersion?: string
    responseSchema?: GenerationRequest['responseSchema']; thinking?: GenerationRequest['thinking']; safety?: GenerationRequest['safety']
    onText?: GenerationRequest['onText']; onAttempt?: () => void; cacheSystemPrefix?: number; promptPrefix?: string[]
  }): Promise<Out> { return this.execute({ ...opts, task: taskOf(opts.task) }) }
  async generateText(opts: { system: string; prompt: string; task?: string; maxTokens?: number; temperature?: number; promptVersion?: string }): Promise<string> {
    return this.run({ ...opts, task: taskOf(opts.task) }, text => {
      if (!text.trim()) throw new Error('empty_output')
      return text.trim()
    })
  }
  private selections(req: GenerationRequest): Array<{ model: ModelDefinition; provider: AIProvider; /** 앞 모델이 장애(OUTAGE)일 때만 쓴다. */ outageOnly?: boolean }> {
    const pinned = this.opts.taskModels?.[taskOf(req.task)]
    if (pinned !== undefined) {
      if (!this.opts.registry || !this.opts.resolveModel) throw new Error('task model requires a registry and resolver')
      const model = this.opts.registry.get(pinned)
      const output = Math.min(req.maxTokens ?? model.maxOutputTokens, model.maxOutputTokens, this.opts.context?.turnMeter?.maxOutputTokens ?? Infinity)
      if (!serves(model, taskOf(req.task))) throw new Error('configured task model cannot serve ' + req.task)
      if (this.opts.context?.continuity && model.tier !== 'small') throw new Error('configured task model cannot serve continuity')
      if (generationInputCeiling(req) + output > model.maxContextTokens) throw new Error('configured task model cannot fit context')
      return [{ model, provider: this.opts.resolveModel(model) }]
    }
    if (this.opts.explicitModel) return [{ model: this.opts.explicitModel, provider: this.opts.chain[0]! }]
    if (this.opts.registry && this.opts.resolveModel) {
      const registry = this.opts.registry, tokens = generationInputCeiling(req)
      const fits = (m: ModelDefinition) => m.maxContextTokens >= tokens + m.maxOutputTokens
      if (req.task === 'dialogue' && this.opts.context?.dialogueModelId) {
        const model = registry.get(this.opts.context.dialogueModelId)
        if (!serves(model, 'dialogue') || !fits(model)) throw new Error('selected model cannot handle dialogue context')
        // 12/7 사용자 결정: 고른 모델 하나만 — 실패(시간 초과·장애·잔액 부족)하면 다른 모델이 몰래 답하지 않고 그 턴은 실패로 알린다(차감은 되돌린다).
        // 전엔 예비가 이어받아 Fable 을 고른 방에 Gemini 답이 표시 없이 나갔다(10/2 의 '예비 추가'를 뒤집음).
        // 1/1 사용자 결정: 구글 선불 잔액이 떨어져 Gemini 대화가 전부 멈췄다 — 고른 모델이 Gemini 이고 장애(OUTAGE)일 때만 Claude 가 그 턴을 대신한다(급은 claudeBackups).
        // 화면에 알리고(turn-action notice) 알파는 둘 중 싼 값으로 받는다(turn.ts). 거절·형식 오류는 전과 같이 실패로 알린다.
        return [model, ...claudeBackups(registry, model, 'dialogue', fits)].map((m, i) => ({ model: m, provider: this.opts.resolveModel!(m), ...(i ? { outageOnly: true } : {}) }))
      }
      let models = routeModels(registry, taskOf(req.task), tokens, this.opts.context?.userId ?? this.traceId, this.opts.rollout, this.opts.context?.continuity)
      const backups = this.opts.context?.continuity ? [] : claudeBackups(registry, models[0]!, taskOf(req.task), fits)
      if (backups.length) models = [models[0]!, ...backups]
      return models.map(model => ({ model, provider: this.opts.resolveModel!(model) }))
    }
    return this.opts.chain.map((provider, i) => ({ provider, model: {
      id: `legacy-${i}`, provider: provider.info.mode === 'mock' ? 'mock' : 'openai', providerModelId: provider.info.name,
      tier: 'standard', capabilities: [...AI_TASKS], enabled: true, version: 'legacy', maxContextTokens: 32768, maxOutputTokens: 1024, trainingAllowed: false,
    } }))
  }
  private async run<T>(req: GenerationRequest, validate: (text: string, truncated?: boolean) => T, overrideRetries?: number, onAttempt?: () => void): Promise<T> {
    if (req.signal?.aborted) throw new AIUnavailableError(0, 'cancelled')
    // 실측 도구(11/3): MIRO_PROMPT_DUMP=<파일> 이면 모델에 실제로 보낸 지시·입력을 한 줄씩 남긴다. 운영에서는 꺼져 있다.
    if (process.env.MIRO_PROMPT_DUMP && !productionRuntime()) appendFileSync(process.env.MIRO_PROMPT_DUMP, JSON.stringify({ task: req.task, promptVersion: req.promptVersion, system: req.system, promptPrefix: req.promptPrefix, prompt: req.prompt }) + '\n')
    let attempts = 0, last = 'unavailable', denied: string | null = null
    const selections = this.selections(req)
    for (let index = 0; index < selections.length; index++) {
      const { provider, model, outageOnly } = selections[index]!
      if (outageOnly && !OUTAGE.test(last)) break
      const providerKey = this.opts.registry || this.opts.explicitModel ? model.provider : provider.info.name.split('/')[0]!
      if (productionRuntime() && (provider.info.mode === 'mock' || !this.opts.budgetGuard
        || (process.env.MIRO_AI_DB_LEASES === '1' && !this.opts.leaseGuard))) {
        throw new AIBudgetDeniedError('production_guard_required')
      }
      const quotaKey = `${providerKey}/${model.providerModelId}`
      // 한도 소진으로 쉬는 모델은 부르지 않고 다음 후보로(기록도 남기지 않는다).
      if (Date.now() < (quotaBreaker.get(quotaKey)?.until ?? 0)) { last = 'provider_overloaded'; continue }
      if (selections[index + 1] && Date.now() < (creditPause.get(providerKey) ?? 0)) { last = 'provider_http_402'; continue }
      let transientLeft = TRANSIENT_RETRIES, transientFailures = 0
      for (let retry = 0; retry <= Math.min(this.maxRetries, overrideRetries ?? this.maxRetries); retry++) {
        if (transientFailures > 0 && TRANSIENT.test(last)) {
          // Direct REST guidance: 1s, 2s, 4s plus jitter, capped at 4s for interactive requests.
          // Includes the existing final regular retry when no fallback is available; no extra calls are added.
          const delay = Math.min(TRANSIENT_BACKOFF_CAP_MS,
            TRANSIENT_BACKOFF_MS * 2 ** (transientFailures - 1) + Math.random() * TRANSIENT_BACKOFF_MS)
          await waitForRetry(delay, req.signal, attempts)
        }
        // 속도 제한은 곧바로 다시 걸린다 — 재시도 전에 잠깐 기다린다.
        // 스키마 오류처럼 즉시 고쳐지는 실패에는 기다리지 않는다.
        // 타이머는 Date.now() 기준으로 1ms 일찍 깰 수 있다(실측 약 3.5%). 그러면 아래 입장 게이트(retryAfter)에
        // 자기 백오프로 막혀 재시도가 조용히 빠진다 — 게이트를 실제로 지날 때까지 남은 만큼 더 기다린다.
        if (retry > 0 && last === 'provider_http_429') {
          for (let wait = Math.max(this.rateLimitBackoffMs, (providerLoad.get(providerKey)?.retryAfter ?? 0) - Date.now()); wait > 0;
            wait = (providerLoad.get(providerKey)?.retryAfter ?? 0) - Date.now()) await waitForRetry(wait, req.signal, attempts)
        }
        const attemptId = randomUUID()
        // 다시 보낼 때는 어느 칸이 어떻게 어긋났는지(경로·코드만, 답의 글은 아님)도 알려 준다 — '형식대로' 만으로는 같은 실수를 되풀이했다(10/2 rules:too_big 두 번).
        const repairSchema = retry > 0 && req.json === true && /^invalid_schema(?: |$)/.test(last)
        const failed = repairSchema && last.startsWith('invalid_schema ') ? ` The previous output failed validation at: ${last.slice('invalid_schema '.length)}.` : ''
        // 11/24 속도: 예비 모델로 넘어간 대사는 생각을 끈다 — 고른 모델이 이미 실패해 사용자가 기다린 뒤다. 운영에서 예비(Grok)가 생각 '보통'으로
        // 500자 답에 4,000~5,600토큰·32~66초를 썼다(글이 나오기 전 대부분이 생각). 생각이 필수인 모델은 공급자 쪽이 최소값으로 바꾼다.
        const request = { ...req, ...(index > 0 && taskOf(req.task) === 'dialogue' ? { thinking: undefined } : {}), hardTokenCap: !!this.opts.context?.turnMeter,
          disableProviderFallback: !!this.opts.context?.turnMeter || !!this.opts.context?.dialogueModelId || this.opts.taskModels?.[taskOf(req.task)] !== undefined || req.disableProviderFallback,
          maxTokens: Math.min(req.maxTokens ?? model.maxOutputTokens, model.maxOutputTokens, this.opts.context?.turnMeter?.maxOutputTokens ?? Infinity),
          prompt: repairSchema ? req.prompt + '\nReturn only valid JSON matching the requested schema.' + failed : req.prompt,
          ...(this.opts.context?.sessionId ? { sessionKey: createHash('sha256').update(this.opts.context.sessionId).digest('hex').slice(0, 32) } : {}) }
        const context = { ...this.opts.context, traceId: this.traceId, requestId: this.requestId }
        const release = acquireProvider(providerKey, context.workload === 'background')
        if (!release) { last = 'provider_overloaded'; break }
        let lease: Awaited<ReturnType<AILeaseGuard['acquire']>> = null
        try {
          lease = await this.opts.leaseGuard?.acquire(providerKey, context.workload === 'background' ? 'background' : 'interactive') ?? null
        } catch {
          release()
          throw new AIUnavailableError(attempts, 'lease_store_unavailable')
        }
        if (this.opts.leaseGuard && !lease) { release(); last = 'provider_overloaded'; break }
        let admissionReleased = false
        const releaseAdmission = async () => {
          if (admissionReleased) return
          admissionReleased = true
          release()
          await lease?.release()
        }
        if (req.signal?.aborted) { await releaseAdmission(); throw new AIUnavailableError(attempts, 'cancelled') }
        // 대신 나선 모델이 더 비싸면 그 배수만큼 이 턴의 원가 한도를 넓힌다 — 아니면 싼 모델을 고른 긴 방은 예약에서 막혀 대신하지 못한다.
        if (outageOnly) context.turnMeter?.widen(request, selections[0]!.model, model)
        const ticket = context.turnMeter?.reserve(request, model)
        if (context.turnMeter && !ticket) { await releaseAdmission(); denied = 'turn_tokens'; break }
        if (this.opts.budgetGuard) {
          try {
            const decision = await this.opts.budgetGuard.authorize(request, model, context, attemptId)
            if (!decision.allowed) { ticket?.release(); await releaseAdmission(); denied = decision.reason; break }
          } catch (error) { ticket?.release(); await releaseAdmission(); throw error }
        }
        if (lease) {
          let valid = false
          try { valid = await lease.heartbeat() } catch {}
          if (!valid) {
            ticket?.release()
            await releaseAdmission().catch(() => {})
            const usage: AIUsageRecord = { task: req.task, traceId: this.traceId, requestId: this.requestId, attemptId,
              userId: context.userId ?? null, sessionId: context.sessionId ?? null, ip: context.ip ?? null, origin: context.origin ?? null,
              provider: model.provider, model: model.providerModelId, modelId: model.id, modelVersion: model.version,
              promptVersion: req.promptVersion ?? `${req.task}:v1`, inputTokens: null, outputTokens: null,
              estimatedCost: 0, actualCost: 0, usageUnits: 0, latencyMs: 0, ok: false, error: 'lease_lost_before_call',
              fallbackUsed: index > 0, shadow: context.shadow ?? false }
            await this.opts.onUsage?.(usage)
            throw new AIUnavailableError(attempts, 'lease_lost')
          }
        }
        attempts++
        const started = Date.now(), controller = new AbortController()
        let timer: ReturnType<typeof setTimeout> | undefined
        let cancel: (() => void) | undefined
        let heartbeatTimer: ReturnType<typeof setInterval> | undefined
        let heartbeatTimeout: ReturnType<typeof setTimeout> | undefined
        let maxHoldTimer: ReturnType<typeof setTimeout> | undefined
        let rejectLeaseLoss: ((reason: Error) => void) | undefined
        let rejectHoldExpiry: ((reason: Error) => void) | undefined
        let settled = false, leaseLost = false, holdExpired = false, renewing = false
        const leaseFailure = new Promise<never>((_, reject) => { rejectLeaseLoss = reject })
        const holdFailure = new Promise<never>((_, reject) => { rejectHoldExpiry = reject })
        const loseLease = () => {
          if (settled || leaseLost || holdExpired) return
          leaseLost = true
          controller.abort()
          rejectLeaseLoss?.(new Error('lease_lost'))
        }
        if (lease) heartbeatTimer = setInterval(() => {
          if (renewing || leaseLost || settled) return
          renewing = true
          heartbeatTimeout = setTimeout(loseLease, 5000)
          void lease.heartbeat().then(valid => {
            clearTimeout(heartbeatTimeout); renewing = false
            if (!valid) loseLease()
          }, () => {
            clearTimeout(heartbeatTimeout); renewing = false; loseLease()
          })
        }, this.opts.leaseHeartbeatMs ?? 10_000)
        maxHoldTimer = setTimeout(() => {
          if (settled || holdExpired) return
          holdExpired = true
          controller.abort()
          clearInterval(heartbeatTimer); clearTimeout(heartbeatTimeout)
          void releaseAdmission().catch(() => {})
          rejectHoldExpiry?.(new Error('lease_hold_expired'))
        }, this.maxLeaseHoldMs)
        let result: GenerationResult | undefined, output: T | undefined, ok = false
        // 11/10: 생각하는 동안은 글이 안 나온다 — 생각 강도만큼 조용한 시간 한도를 늘린다(운영: '높음'이 20초에 끊겨 턴 실패).
        const thinkFactor = request.thinking === 'max' ? 5 : request.thinking === 'xhigh' ? 4 : request.thinking === 'high' ? 3 : request.thinking === 'medium' ? 2 : 1
        // 11/19 뒤에서 도는 일(설정 컴파일 등)은 기다리는 사람이 없다 — 한도를 3배로. 운영: 예비 gpt-6.1-terra 의 컴파일이 20초에 79/79 끊겼고 Claude 도 최대 18초였다.
        const timeoutMs = (model.timeoutMs ?? this.timeoutMs) * thinkFactor * (context.workload === 'background' ? 3 : 1)
        // 12/7 사용자 결정: 모든 모델의 시간 한도를 없앤다(처음엔 Fable·Opus 만 — 말없이 생각하는 20초에 Fable 이 4/4 끊겼다).
        // 자리 잡기 상한(maxLeaseHoldMs, 기본 5분)은 그대로 남아 영영 멈춰 있지는 않는다. 되돌리려면 이 값을 false 로.
        const noTimeout = true
        try {
          // 시도마다 처음부터 — 받는 대로 보던 쪽은 앞 시도의 글을 버린다(재시도·다시 묻기·예비 모델).
          onAttempt?.()
          // 받는 대로 보는 호출은 글이 들어오는 동안 시간 한도를 다시 잰다 — 전체 시간에 걸면 길게 쓰는 답이 쓰는 도중에 끊겨
          // 예비 모델로 다시 썼다(10/17 운영: 20초에 끊김 3/6턴). 조용한 시간이 한도를 넘거나 전체가 한도의 3배를 넘으면 끊는다.
          let rejectTimeout!: (reason: Error) => void
          const timedOut = new Promise<never>((_, reject) => { rejectTimeout = reject })
          const deadline = started + timeoutMs * (request.onText ? 3 : 1)
          const arm = () => {
            clearTimeout(timer)
            if (noTimeout) return
            timer = setTimeout(() => { controller.abort(); rejectTimeout(new Error(`timeout ${timeoutMs}ms`)) }, Math.max(1, Math.min(timeoutMs, deadline - Date.now())))
          }
          arm()
          const onText = request.onText
          const generation = Promise.resolve().then(() => provider.generate({ ...request, signal: controller.signal, ...(onText ? { onText: (text: string) => { arm(); onText(text) } } : {}) }))
          const finish = () => {
            settled = true
            clearInterval(heartbeatTimer); clearTimeout(heartbeatTimeout); clearTimeout(maxHoldTimer)
            void releaseAdmission().catch(() => {})
          }
          void generation.then(finish, finish)
          const cancelled = new Promise<never>((_, reject) => {
            cancel = () => { controller.abort(); reject(new Error('cancelled')) }
            req.signal?.addEventListener('abort', cancel, { once: true })
            if (req.signal?.aborted) cancel()
          })
          result = await Promise.race([
            generation,
            cancelled,
            leaseFailure,
            holdFailure,
            timedOut,
          ])
          if (leaseLost) throw new Error('lease_lost')
          if (holdExpired) throw new Error('lease_hold_expired')
          if (result.blocked) throw new AIContentBlockedError(result.blockReason)
          output = validate(result.text, result.truncated)
          ok = true
        } catch (e) {
          // Never log provider response bodies, keys, prompts or private reasoning. 거절 사유(refusal·content_filter 등)는 모델이 붙인 분류라 안전하다.
          const message = e instanceof Error ? e.message : ''
          last = e instanceof AIContentBlockedError ? e.message : req.signal?.aborted ? 'cancelled' : leaseLost ? 'lease_lost' : holdExpired ? 'lease_hold_expired' : controller.signal.aborted ? `timeout ${timeoutMs}ms` : result?.truncated && message.startsWith('invalid_schema') ? 'max_tokens' : message.startsWith('invalid_schema') || message === 'empty_output' || /^provider_http_[45]\d\d$/.test(message) ? message : 'provider_error'
          if (last === 'provider_http_402') creditPause.set(providerKey, Date.now() + CREDIT_PAUSE_MS)
          if (last === 'provider_http_429') { rateLimitProvider(providerKey, this.rateLimitBackoffMs); quotaStrike(quotaKey) }
        } finally { clearTimeout(timer); if (cancel) req.signal?.removeEventListener('abort', cancel) }
        const input = result?.inputTokens ?? null, out = result?.outputTokens ?? null
        const usage: AIUsageRecord = { task: req.task, traceId: this.traceId, requestId: this.requestId, attemptId,
          userId: context.userId ?? null, sessionId: context.sessionId ?? null, ip: context.ip ?? null, origin: context.origin ?? null,
          provider: result?.provider ?? model.provider, model: result?.model ?? model.providerModelId,
          modelId: model.id, modelVersion: model.version, promptVersion: req.promptVersion ?? `${req.task}:v1`,
          inputTokens: input, outputTokens: out, estimatedCost: modelCost(model, input, out, result?.cachedInputTokens, result?.cacheWriteInputTokens), actualCost: null, cachedInputTokens: result?.cachedInputTokens ?? null,
          usageUnits: ok ? context.usageUnits ?? 0 : 0, latencyMs: Date.now() - started, ok, error: ok ? null : last, fallbackUsed: index > 0, shadow: context.shadow ?? false,
        }
        ticket?.settle(usage)
        await this.opts.onUsage?.(usage)
        if (result?.blocked) throw new AIContentBlockedError(result.blockReason)
        if (last === 'cancelled' || last === 'lease_lost' || last === 'lease_hold_expired') throw new AIUnavailableError(attempts, last)
        if (ok) {
          quotaBreaker.delete(quotaKey); creditPause.delete(providerKey)
          this.info.mode = provider.info.mode
          this.lastModelId = model.id; this.lastPromptVersion = req.promptVersion ?? `${req.task}:v1`; this.lastFallbackUsed = index > 0
          return output as T
        }
        if (TRANSIENT.test(last)) transientFailures++
        // 일시 과부하는 제한된 지수 백오프로 최대 2번 더 시도한다. 장기 장애는 기존 예비 모델 경로로 넘긴다.
        if (TRANSIENT.test(last) && transientLeft > 0) {
          transientLeft--
          retry--
          continue
        }
        // Repeating an unchanged invalid/auth/payment request cannot repair it. A separately configured fallback may still serve it.
        if (/^provider_http_4\d\d$/.test(last) && !['provider_http_408', 'provider_http_429'].includes(last)) break
        // 그래도 공급자 쪽 실패면(과부하가 이어짐·속도 제한·시간 초과·연결 실패) 같은 모델에 또 보내지 않고 다음 후보(예비)로 간다.
        // 다음 후보가 없을 때만 같은 모델에 한 번 더 — 예전 동작 그대로다.
        const next = selections[index + 1]
        if (next && (next.outageOnly ? OUTAGE : PROVIDER_FAILURE).test(last)) break
        // 11/23 빈 답(JSON 뿌리가 null) — 공급자가 조용히 거절한 것이다(운영: 언베일 방 Flash 3.7 호출의 절반, 7~9초씩 걸려 돌아옴). 같은 모델에 되물어도
        // 대개 또 비어 한 턴에 15초를 버렸다 — 예비 모델이 있으면 바로 넘어간다(없으면 예전처럼 한 번 더).
        if (next && !next.outageOnly && last.startsWith('invalid_schema $:invalid_type(null)')) break
      }
    }
    // If the primary already failed, an unaffordable backup does not turn that
    // outage into the user's budget failure. Keep the original failure so the
    // caller offers a retry, while still enforcing the unchanged envelope.
    if (denied && attempts === 0) throw new AIBudgetDeniedError(denied)
    throw new AIUnavailableError(attempts, last)
  }
}
export function extractJson(raw: string, opts: { closeUnclosed?: boolean } = {}): unknown {
  const trimmed = raw.trim().replace(/^```(?:json)?\s*|\s*```$/g, '')
  try { return JSON.parse(trimmed) } catch { /* tolerate surrounding prose, still validate the entire result */ }
  const start = trimmed.indexOf('{'), end = trimmed.lastIndexOf('}')
  if (start === -1 || end <= start) return null
  const body = trimmed.slice(start, end + 1)
  try { return JSON.parse(body) } catch { /* fall through to bracket repair */ }
  const balanced = dropUnmatchedClosers(body)
  try { return JSON.parse(balanced) } catch { if (!opts.closeUnclosed) return null }
  /**
   * 실측(2026-09-26, gemini-3.8-flash, 원문 2건): 다 쓴 답에서 `"rp":{"blocks":[…]` 뒤 rp 를 닫는 `}` 하나를 빠뜨린다.
   * 나머지 키가 rp 안으로 들어가고 끝에서 바깥 객체가 닫히지 않는다. 문자열 밖에서 열린 채 끝난 괄호만 닫는다 —
   * 끝이 문자열 한가운데면 잘린 것이라 손대지 않는다. 안으로 들어간 키를 제자리로 옮기는 것은 호출자의 스키마 몫이다.
   */
  // 마지막 `}` 뒤에 글이 남아 있으면 끝이 잘린 것이다(문자열 한가운데나 쉼표 뒤에서 끊김) — 채우지 않는다.
  if (trimmed.slice(end + 1).trim()) return null
  const closers = openClosers(balanced)
  if (!closers) return null
  try { return JSON.parse(balanced + closers) } catch { return null }
}

/**
 * 12/25 출력 한도에 잘린 장면 답(rp)에서 다 쓴 블록까지만 남긴다 — 마지막 `}` 뒤의 쓰다 만 글은 버리고 열린 괄호만 닫으므로 없는 끝을 지어내지 않는다
 * (글까지 못 간 반쪽 블록은 호출자의 스키마가 거른다). 성격표·배역표처럼 목록이 다 있어야 하는 답은 rp 가 없어 예전처럼 실패한다.
 * 운영 12/22: Carbon '아주 길게'(지시 9,000자 이상, 한도 8,192토큰)가 4/4 잘려, 2분 넘게 쓴 글을 버리고 처음부터 다시 쓰다 턴이 실패했다.
 * ponytail: 남은 JSON 이 2,000자(짧은 답 한 번쯤)에 못 미치면 null — 한 블록만 끝없이 쓴 답이나 일찍 끊긴 연결은 예전처럼 다시 받는다.
 */
function finishedPart(text: string): unknown {
  const body = text.slice(Math.max(0, text.indexOf('{')), text.lastIndexOf('}') + 1)
  const closers = body.length < 2000 ? null : openClosers(body)
  try {
    const value = closers && JSON.parse(body + closers)
    return value?.rp ? value : null
  } catch { return null }
}

/** 문자열 밖에서 열린 채 남은 괄호를 닫는 문자열. 끝이 문자열 안이거나 닫을 것이 없으면 null. */
function openClosers(text: string): string | null {
  const stack: string[] = []
  let inString = false, escaped = false
  for (const ch of text) {
    if (inString) {
      if (escaped) escaped = false
      else if (ch === '\\') escaped = true
      else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') inString = true
    else if (ch === '{' || ch === '[') stack.push(ch === '{' ? '}' : ']')
    else if (ch === '}' || ch === ']') stack.pop()
  }
  return inString || !stack.length ? null : stack.reverse().join('')
}

/**
 * 짝이 없는 닫는 괄호를 버린다. 실측: gemini-3.5-flash-lite 는 `"rp":{"blocks":[…]}]` 처럼
 * 객체를 닫은 뒤 `]` 를 하나 더 뱉는 일이 잦다(8회 중 3회). 문법 오류 하나로 대사 전체가 버려지므로,
 * 문자열 안은 건드리지 않고 스택과 맞지 않는 `]`/`}` 만 떨어뜨린다. 여는 괄호는 추가하지 않는다 —
 * 잘린 출력을 지어내 완성하는 것은 다른 문제다.
 */
function dropUnmatchedClosers(text: string): string {
  const stack: string[] = []
  let out = '', inString = false, escaped = false
  for (const ch of text) {
    if (inString) {
      out += ch
      if (escaped) escaped = false
      else if (ch === '\\') escaped = true
      else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') { inString = true; out += ch; continue }
    if (ch === '{' || ch === '[') { stack.push(ch === '{' ? '}' : ']'); out += ch; continue }
    if (ch === '}' || ch === ']') {
      if (stack[stack.length - 1] === ch) { stack.pop(); out += ch }
      // 짝이 없으면 버린다.
      continue
    }
    out += ch
  }
  return out
}
