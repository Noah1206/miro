import { afterEach, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { AIOrchestrator, AIUnavailableError } from '../ai/orchestrator'
import { ModelRegistry } from '../ai/model-registry'
import { AIContentBlockedError, type AIProvider, type AIUsageRecord, type GenerationRequest } from '../ai/types'
import { registryFromEnv, resolveAIChain } from '../ai/resolve'
import { TurnMeter } from '../ai/turn-meter'

const saved = { ...process.env }
afterEach(() => { process.env = { ...saved }; vi.useRealTimers(); vi.restoreAllMocks() })

function fake(name: string, answers: Array<string | Error>): AIProvider {
  let i = 0
  return {
    info: { mode: 'live', name, notice: null },
    async healthCheck() { return true },
    async generate(_req: GenerationRequest) {
      const a = answers[Math.min(i++, answers.length - 1)]!
      if (a instanceof Error) throw a
      return { text: a, provider: name, model: name, inputTokens: 10, outputTokens: 5, latencyMs: 1 }
    },
  }
}
const Schema = z.object({ message: z.string() })

describe('AIOrchestrator', () => {
  it('keeps the production budget path available when DB leases are disabled', async () => {
    process.env.VERCEL_ENV = 'production'
    process.env.MIRO_AI_DB_LEASES = '0'
    const provider = fake('production-test', ['ok'])
    const ai = new AIOrchestrator({ chain: [provider], budgetGuard: {
      authorize: async () => ({ allowed: true, reservationId: 'test', maxUsageUnits: 0 }),
    } })
    await expect(ai.generateText({ system: '', prompt: '' })).resolves.toBe('ok')
  })
  it('fails closed in production when DB leases are enabled without an installed guard', async () => {
    process.env.VERCEL_ENV = 'production'
    process.env.MIRO_AI_DB_LEASES = '1'
    const provider = fake('production-test', ['ok'])
    const ai = new AIOrchestrator({ chain: [provider], budgetGuard: {
      authorize: async () => ({ allowed: true, reservationId: 'test', maxUsageUnits: 0 }),
    } })
    await expect(ai.generateText({ system: '', prompt: '' })).rejects.toMatchObject({ reason: 'production_guard_required' })
  })
  it('retries a schema violation once, then falls back to the next provider, recording every attempt', async () => {
    const usage: AIUsageRecord[] = []
    const ai = new AIOrchestrator({
      chain: [fake('a', ['{"nope":1}', '{"nope":2}']), fake('b', ['```json\n{"message":"hi"}\n```'])],
      maxRetries: 1, onUsage: (r) => { usage.push(r) }, context: { userId: 'u1', sessionId: 's1' },
    })
    const out = await ai.generateStructured({ schema: Schema, system: 's', prompt: 'p' })
    expect(out).toEqual({ message: 'hi' })
    expect(usage.map((u) => `${u.provider}:${u.ok}`)).toEqual(['a:false', 'a:false', 'b:true'])
    expect(usage[0]).toMatchObject({ userId: 'u1', sessionId: 's1', inputTokens: 10, outputTokens: 5 })
    // 11/23: JSON 뿌리가 없는 답(조용한 거절)은 같은 모델에 되묻지 않고 바로 예비로 간다.
    const calls: string[] = []
    const quiet = new AIOrchestrator({ chain: [fake('a', ['not json']), fake('b', ['{"message":"hi"}'])], maxRetries: 1, onUsage: r => { calls.push(`${r.provider}:${r.ok}`) } })
    await expect(quiet.generateStructured({ schema: Schema, system: 's', prompt: 'p' })).resolves.toEqual({ message: 'hi' })
    expect(calls).toEqual(['a:false', 'b:true'])
  })
  it('throws AIUnavailableError when every provider fails, and records the failures', async () => {
    const usage: AIUsageRecord[] = []
    const ai = new AIOrchestrator({ chain: [fake('a', [new Error('boom')])], maxRetries: 0, onUsage: (r) => { usage.push(r) } })
    await expect(ai.generateText({ system: 's', prompt: 'p' })).rejects.toBeInstanceOf(AIUnavailableError)
    expect(usage).toHaveLength(1); expect(usage[0]!.ok).toBe(false); expect(usage[0]!.error).toBe('provider_error')
  })
  // 12/7 사용자 결정: 호출마다의 시간 한도는 없다 — 멈춘 호출은 자리 잡기 상한(maxLeaseHoldMs)에서만 끊긴다.
  it('cuts a hanging provider only at the maximum hold, not at the per-call timeout', async () => {
    const hang: AIProvider = { healthCheck: async () => true, info: { mode: 'live', name: 'slow', notice: null }, generate: (req) => new Promise((_, rej) => req.signal?.addEventListener('abort', () => rej(new Error('aborted')))) }
    const ai = new AIOrchestrator({ chain: [hang], maxRetries: 0, timeoutMs: 30, maxLeaseHoldMs: 80 })
    const started = Date.now()
    await expect(ai.generateText({ system: 's', prompt: 'p' })).rejects.toThrow(/lease_hold_expired/)
    expect(Date.now() - started).toBeGreaterThanOrEqual(70)
  })
  it('allows a bounded registry timeout for a slower selected model without changing the default', async () => {
    vi.useFakeTimers()
    const registry = new ModelRegistry([{ id: 'argon', provider: 'gemini', providerModelId: 'gemini-4-argon', tier: 'premium', capabilities: ['dialogue'],
      inputCost: 2, outputCost: 10, maxContextTokens: 1000000, timeoutMs: 45000 }])
    const slow: AIProvider = { healthCheck: async () => true, info: { mode: 'live', name: 'argon', notice: null }, generate: async () => {
      await new Promise(r => setTimeout(r, 25000))
      return { text: '안녕', model: 'gemini-4-argon', provider: 'gemini', inputTokens: 10, outputTokens: 2, latencyMs: 25000 }
    } }
    const response = new AIOrchestrator({ chain: [slow], registry, resolveModel: () => slow, timeoutMs: 20000, maxRetries: 0, context: { dialogueModelId: 'argon' } }).generateText({ task: 'dialogue', system: '', prompt: '' })
    const assertion = expect(response).resolves.toBe('안녕')
    await vi.advanceTimersByTimeAsync(25001)
    await assertion
  })
  it('keeps a streaming call alive while text arrives, and no longer cuts a silent one (12/7)', async () => {
    const streaming = (gapMs: number, chunks: number): AIProvider => ({ healthCheck: async () => true, info: { mode: 'live', name: 'stream', notice: null },
      generate: async (req) => {
        for (let i = 0; i < chunks; i++) { await new Promise(r => setTimeout(r, gapMs)); if (req.signal?.aborted) throw new Error('aborted'); req.onText?.('x'.repeat(i + 1)) }
        return { text: '{"v":"done"}', provider: 'stream', model: 'test', inputTokens: 1, outputTokens: 1, latencyMs: 1 }
      } })
    // 조각 사이 15ms, 총 75ms — 전체 시간으로 쟀다면 40ms 한도에 끊겼다.
    await expect(new AIOrchestrator({ chain: [streaming(15, 5)], maxRetries: 0, timeoutMs: 40 }).generateStructured({ schema: z.object({ v: z.string() }), system: 's', prompt: 'p', onText: () => {} })).resolves.toEqual({ v: 'done' })
    await expect(new AIOrchestrator({ chain: [streaming(80, 2)], maxRetries: 0, timeoutMs: 40 }).generateStructured({ schema: z.object({ v: z.string() }), system: 's', prompt: 'p', onText: () => {} })).resolves.toEqual({ v: 'done' })
  })
  it('resolves the chain from env and falls back to mock when nothing is configured', () => {
    delete process.env.AI_PROVIDER; delete process.env.AI_FALLBACK_PROVIDER
    expect(resolveAIChain(() => 'x').map((p) => p.info.mode)).toEqual(['mock'])
    process.env.AI_PROVIDER = 'gemini'; process.env.GEMINI_API_KEY = 'k'
    process.env.AI_FALLBACK_PROVIDER = 'cloudflare'; process.env.CLOUDFLARE_ACCOUNT_ID = 'a'; process.env.CLOUDFLARE_API_TOKEN = 't'
    expect(resolveAIChain(() => 'x').map((p) => p.info.name)).toEqual(['gemini/gemini-3.5-flash-lite', 'cloudflare/@cf/meta/llama-3.1-8b-instruct'])
  })

  it('waits before retrying a rate limit, but not a schema error', async () => {
    const delays: number[] = []
    let t = Date.now()
    const failing = (error: string) => ({
      info: { mode: 'live' as const, name: 'p', notice: null }, healthCheck: async () => true,
      generate: async () => { delays.push(Date.now() - t); t = Date.now(); throw new Error(error) },
    })
    for (const [error, expectWait, modelProvider] of [['provider_http_429', true, 'openai'], ['invalid_schema', false, 'gemini']] as const) {
      delays.length = 0; t = Date.now()
      const registry = new ModelRegistry([{ id: 'm', provider: modelProvider, providerModelId: 'm', tier: 'small', capabilities: ['dialogue'], maxContextTokens: 32000 }])
      const ai = new AIOrchestrator({ chain: [failing(error)], registry, resolveModel: () => failing(error), rateLimitBackoffMs: 120 })
      await expect(ai.generateText({ task: 'dialogue', system: '', prompt: 'x' })).rejects.toThrow()
      expect(delays.length).toBe(2)                      // 두 번 시도한다
      if (expectWait) expect(delays[1]).toBeGreaterThanOrEqual(100)
      else expect(delays[1]).toBeLessThan(100)           // 즉시 고쳐질 실패는 기다리지 않는다
    }
  })

  it('rides out a brief provider overload (5xx) with short extra retries, but gives up after them', async () => {
    vi.useFakeTimers()
    vi.spyOn(Math, 'random').mockReturnValue(.25)
    const registry = new ModelRegistry([{ id: 'm', provider: 'gemini', providerModelId: 'm', tier: 'small', capabilities: ['dialogue'], maxContextTokens: 32000 }])
    // 503 두 번 뒤 성공 — 일시 과부하는 짧게 쉬고 다시 보내 대화를 살린다.
    const flaky = fake('p', [new Error('provider_http_503'), new Error('provider_http_503'), 'ok'])
    let calls = 0
    const counted: AIProvider = { ...flaky, generate: async req => { calls++; return flaky.generate(req) } }
    const ai = new AIOrchestrator({ chain: [counted], registry, resolveModel: () => counted })
    const recovered = ai.generateText({ task: 'dialogue', system: '', prompt: 'x' })
    await vi.runAllTimersAsync()
    expect(await recovered).toBe('ok')
    expect(calls).toBe(3)
    // 계속 503 이면 추가 재시도 2번 + 기본 재시도 1번 = 4번 시도하고 멈춘다.
    let down = 0
    const started = Date.now(), calledAt: number[] = [], prompts: string[] = [], usage: AIUsageRecord[] = []
    const authorize = vi.fn(async () => ({ allowed: true as const, reservationId: 'test', maxUsageUnits: 0 }))
    const outage: AIProvider = { info: { mode: 'live', name: 'p', notice: null }, healthCheck: async () => true,
      generate: async req => { down++; calledAt.push(Date.now() - started); prompts.push(req.prompt); throw new Error('provider_http_503') } }
    const failing = new AIOrchestrator({ chain: [outage], registry, resolveModel: () => outage,
      budgetGuard: { authorize }, onUsage: record => { usage.push(record) } })
    const failed = expect(failing.generateText({ task: 'dialogue', system: '', prompt: 'x' })).rejects.toThrow('ai unavailable after 4 attempts: provider_http_503')
    await vi.runAllTimersAsync()
    await failed
    expect(down).toBe(4)
    expect(calledAt).toEqual([0, 1250, 3500, 7500]) // Exponential delay + jitter, total per-delay ceiling of 4 seconds.
    expect(prompts).toEqual(['x', 'x', 'x', 'x'])
    expect(authorize).toHaveBeenCalledTimes(4)
    expect(usage).toHaveLength(4)
    expect(usage.every(record => !record.ok && record.error === 'provider_http_503')).toBe(true)
  })

  it.each(['provider_http_503', 'provider_http_429'])('cancels %s backoff immediately without admitting or charging another attempt', async error => {
    vi.useFakeTimers()
    const controller = new AbortController(), provider = fake(`cancel-during-backoff-${error}`, [new Error(error)])
    const generate = vi.spyOn(provider, 'generate'), usage: AIUsageRecord[] = []
    const authorize = vi.fn(async () => ({ allowed: true as const, reservationId: 'test', maxUsageUnits: 0 }))
    const ai = new AIOrchestrator({ chain: [provider], budgetGuard: { authorize }, onUsage: record => { usage.push(record) } })
    const cancelled = expect(ai.execute({ schema: Schema, task: 'dialogue', system: '', prompt: 'original', signal: controller.signal }))
      .rejects.toMatchObject({ attempts: 1, last: 'cancelled' })
    await vi.advanceTimersByTimeAsync(0)
    expect(generate).toHaveBeenCalledTimes(1)
    controller.abort()
    await cancelled
    expect(vi.getTimerCount()).toBe(0)
    expect(authorize).toHaveBeenCalledTimes(1)
    expect(usage).toMatchObject([{ ok: false, error }])
  })

  it('keeps a provider outage classified as unavailable when the retry budget is denied', async () => {
    vi.useFakeTimers()
    let admissions = 0
    const provider = fake('outage-before-denied', [new Error('provider_http_503')]), generate = vi.spyOn(provider, 'generate')
    const ai = new AIOrchestrator({ chain: [provider], budgetGuard: { authorize: async () => ++admissions === 1
      ? { allowed: true, reservationId: 'first', maxUsageUnits: 0 } : { allowed: false, reason: 'global_cost' } } })
    const failed = expect(ai.generateText({ system: '', prompt: 'original' })).rejects.toMatchObject({ attempts: 1, last: 'provider_http_503' })
    await vi.runAllTimersAsync()
    await failed
    expect(generate).toHaveBeenCalledTimes(1)
    expect(admissions).toBe(2)
  })

  it('adds JSON repair instructions only after invalid structured output', async () => {
    vi.useFakeTimers()
    const cases = [
      { name: 'plain-empty', structured: false, first: '', expectedRepair: false },
      { name: 'plain-overload', structured: false, first: new Error('provider_http_503'), expectedRepair: false },
      { name: 'json-rate-limit', structured: true, first: new Error('provider_http_429'), expectedRepair: false },
      { name: 'json-request-timeout', structured: true, first: new Error('provider_http_408'), expectedRepair: false },
      { name: 'json-overload', structured: true, first: new Error('provider_http_503'), expectedRepair: false },
      { name: 'json-invalid', structured: true, first: '{"message":123}', expectedRepair: true },
    ]
    for (const c of cases) {
      const provider = fake(c.name, [c.first, c.structured ? '{"message":"ok"}' : 'ok'])
      const generate = vi.spyOn(provider, 'generate')
      const ai = new AIOrchestrator({ chain: [provider], rateLimitBackoffMs: 0 })
      const result = c.structured ? ai.generateStructured({ schema: Schema, system: '', prompt: 'original' }) : ai.generateText({ system: '', prompt: 'original' })
      await vi.runAllTimersAsync()
      await expect(result).resolves.toEqual(c.structured ? { message: 'ok' } : 'ok')
      expect(generate).toHaveBeenCalledTimes(2)
      expect(generate.mock.calls[1]![0].prompt).toBe(c.expectedRepair
        ? 'original\nReturn only valid JSON matching the requested schema. The previous output failed validation at: message:invalid_type(number).' : 'original')
    }
  })

  it.each([400, 401, 402, 403, 404])('does not retry an unchanged HTTP %s request, but permits a configured fallback', async status => {
    const primary = fake(`permanent-${status}`, [new Error(`provider_http_${status}`)]), first = vi.spyOn(primary, 'generate')
    const alone = new AIOrchestrator({ chain: [primary] })
    await expect(alone.generateText({ system: '', prompt: 'original' })).rejects.toMatchObject({ attempts: 1, last: `provider_http_${status}` })
    expect(first).toHaveBeenCalledTimes(1)
    const backup = fake(`backup-${status}`, ['ok']), second = vi.spyOn(backup, 'generate')
    const withFallback = new AIOrchestrator({ chain: [primary, backup] })
    await expect(withFallback.generateText({ system: '', prompt: 'original' })).resolves.toBe('ok')
    expect(first).toHaveBeenCalledTimes(2)
    expect(second).toHaveBeenCalledTimes(1)
    expect(withFallback.lastFallbackUsed).toBe(true)
  })

  // 10/2: 고른 대화 모델이 공급자 장애로 실패하면 예비(GPT-5.4 mini)로 — 형식 오류는 같은 모델에 한 번 더, 공급자 차단은 예비로 피하지 않는다.
  // 12/7 사용자 결정: 고른 모델 하나만 — 실패하면 다른 모델이 몰래 답하지 않고 그 턴은 실패한다(10/2 의 '예비로 넘기기'를 뒤집음).
  it('never moves a pinned dialogue to the backup: a provider failure fails the turn, a schema error is asked again', async () => {
    vi.useFakeTimers()
    // Other rate-limit tests intentionally leave a short shared-provider cooldown behind.
    await vi.advanceTimersByTimeAsync(1000)
    const registry = new ModelRegistry([
      { id: 'flash', provider: 'gemini', providerModelId: 'flash', tier: 'standard', capabilities: ['dialogue'], maxContextTokens: 32000 },
      { id: 'backup', provider: 'openai', providerModelId: 'backup', tier: 'standard', capabilities: ['dialogue'], maxContextTokens: 32000, fallback: true },
    ])
    const run = async (primary: AIProvider) => {
      const calls: string[] = []
      const providers: Record<string, AIProvider> = { flash: primary, backup: fake('backup', ['{"message":"backup"}']) }
      const counted = (id: string): AIProvider => ({ ...providers[id]!, generate: req => { calls.push(id); return providers[id]!.generate(req) } })
      const ai = new AIOrchestrator({ chain: [primary], registry, resolveModel: m => counted(m.id), rateLimitBackoffMs: 0, context: { dialogueModelId: 'flash' } })
      const pending = ai.generateStructured({ task: 'dialogue', schema: Schema, system: '', prompt: 'x' }).catch((e: unknown) => e)
      await vi.runAllTimersAsync()
      const out = await pending
      return { out, calls, backupUsed: ai.lastFallbackUsed }
    }
    for (const failure of ['provider_http_429', 'provider_http_400', 'fetch failed', 'provider_http_503']) {
      const failed = await run(fake('flash', [new Error(failure)]))
      expect(failed.out).toBeInstanceOf(AIUnavailableError)
      expect(failed.calls.length).toBeGreaterThan(0)
      expect(failed.calls.every(id => id === 'flash')).toBe(true)
      expect(failed.backupUsed).toBe(false)
    }
    // 400 은 같은 요청을 다시 보내도 같다 — 한 번만 부른다.
    expect((await run(fake('flash', [new Error('provider_http_400')]))).calls).toEqual(['flash'])
    expect(await run(fake('flash', ['not json', '{"message":"flash"}']))).toEqual({ out: { message: 'flash' }, calls: ['flash', 'flash'], backupUsed: false })
    const blocked: AIProvider = { ...fake('flash', ['']), generate: async () => ({ blocked: true, text: '', provider: 'flash', model: 'flash', inputTokens: 1, outputTokens: null, latencyMs: 1 }) }
    const refusal = await run(blocked)
    expect(refusal.out).toBeInstanceOf(AIContentBlockedError)
    expect(refusal.calls).toEqual(['flash'])
  })

  // 1/1 사용자 결정: 고른 Gemini 가 잔액 부족·장애면 Claude Sonnet 이 그 턴을 대신한다. 거절·잘못된 요청·형식 오류는 넘기지 않는다.
  it('hands a pinned Gemini dialogue to Claude Sonnet on an outage only', async () => {
    vi.useFakeTimers()
    await vi.advanceTimersByTimeAsync(700_000)
    const common = { tier: 'standard', capabilities: ['dialogue'], maxContextTokens: 32000, maxOutputTokens: 1000 }
    const registry = new ModelRegistry([
      { ...common, id: 'g', provider: 'gemini', providerModelId: 'gemini-3.7-flash', inputCost: 1, outputCost: 4 },
      { ...common, id: 'claude-sonnet', provider: 'anthropic', providerModelId: 'claude-sonnet-5-5', inputCost: 2, outputCost: 10, fallback: true },
      { ...common, id: 'claude-opus', provider: 'anthropic', providerModelId: 'claude-opus-5-5', inputCost: 4, outputCost: 20 },
    ])
    const run = async (failure: Error | string, pinned = 'g') => {
      await vi.advanceTimersByTimeAsync(600_000)   // 앞 시나리오의 402 로 쉬는 시간(creditPause)을 넘긴다
      const calls: string[] = []
      const resolveModel = (m: { id: string }): AIProvider => { const p = m.id === pinned ? fake(m.id, [failure]) : fake(m.id, ['{"message":"claude"}']); return { ...p, generate: req => { calls.push(m.id); return p.generate(req) } } }
      const meter = new TurnMeter(0.005, 64000, 1000)   // Gemini 만 겨우 들어가는 한도 — 값 차이만큼 넓어져야 Claude 가 받는다
      const ai = new AIOrchestrator({ chain: [fake('g', [])], registry, resolveModel, rateLimitBackoffMs: 0, context: { dialogueModelId: pinned, ...(pinned === 'g' ? { turnMeter: meter } : {}) } })
      const pending = ai.generateStructured({ task: 'dialogue', schema: Schema, system: '', prompt: 'x' }).catch((e: unknown) => e)
      await vi.runAllTimersAsync()
      return { out: await pending, calls: [...new Set(calls)], served: meter.dialogueModelId }
    }
    for (const failure of ['provider_http_402', 'provider_http_403', 'provider_http_503', 'provider_http_429'])
      expect(await run(new Error(failure))).toEqual({ out: { message: 'claude' }, calls: ['g', 'claude-sonnet'], served: 'claude-sonnet' })
    for (const failure of [new Error('provider_http_400'), 'not json']) expect(await run(failure)).toMatchObject({ out: expect.any(AIUnavailableError), calls: ['g'], served: null })
    expect((await run(new Error('provider_http_402'), 'claude-opus')).calls).toEqual(['claude-opus'])
  })

  // 1/2 사용자: 다른 Gemini 를 거치지 않고 바로 Claude 로, 급이 높은 Gemini 일수록 높은 Claude. 그 Claude 도 막히면 Sonnet.
  it('sends an outage straight to the Claude of the same grade, for chosen and unchosen models', async () => {
    vi.useFakeTimers()
    await vi.advanceTimersByTimeAsync(10_000_000)
    const m = (id: string, provider: string) => ({ id, provider, providerModelId: id, tier: 'standard', capabilities: ['dialogue'], maxContextTokens: 32000, maxOutputTokens: 1000, inputCost: 1, outputCost: 4 })
    const registry = new ModelRegistry([...['gemini-4-hydrogen', 'gemini-4-carbon', 'gemini-4-argon', 'gemini-4-neon', 'gemini-3.8-flash'].map(id => m(id, 'gemini')),
      ...['claude-opus-5-6', 'claude-fable-5-2'].map(id => m(id, 'anthropic')), { ...m('claude-sonnet-5-5', 'anthropic'), fallback: true }])
    const calls = async (dialogueModelId?: string, down = /gemini/) => {
      await vi.advanceTimersByTimeAsync(600_000)
      const seen: string[] = []
      const resolveModel = (d: { id: string }): AIProvider => { const p = fake(d.id, [down.test(d.id) ? new Error('provider_http_402') : '{"message":"ok"}']); return { ...p, generate: req => { seen.push(d.id); return p.generate(req) } } }
      const pending = new AIOrchestrator({ chain: [fake('g', [])], registry, resolveModel, context: { dialogueModelId } }).generateStructured({ task: 'dialogue', schema: Schema, system: '', prompt: 'x' })
      await vi.runAllTimersAsync()
      await expect(pending).resolves.toEqual({ message: 'ok' })
      return seen
    }
    expect(await calls()).toEqual(['gemini-4-hydrogen', 'claude-sonnet-5-5'])
    expect(await calls('gemini-3.8-flash')).toEqual(['gemini-3.8-flash', 'claude-sonnet-5-5'])
    expect(await calls('gemini-4-carbon')).toEqual(['gemini-4-carbon', 'claude-opus-5-6'])
    expect(await calls('gemini-4-argon')).toEqual(['gemini-4-argon', 'claude-opus-5-6'])
    expect(await calls('gemini-4-neon')).toEqual(['gemini-4-neon', 'claude-fable-5-2'])
    expect(await calls('gemini-4-neon', /gemini|fable/)).toEqual(['gemini-4-neon', 'claude-fable-5-2', 'claude-sonnet-5-5'])
  })

  it('skips a provider without credit until the pause ends, then returns to it', async () => {
    vi.useFakeTimers()
    await vi.advanceTimersByTimeAsync(20_000_000)
    const m = (id: string, provider: string) => ({ id, provider, providerModelId: id, tier: 'standard', capabilities: ['dialogue'], maxContextTokens: 32000, maxOutputTokens: 1000, inputCost: 1, outputCost: 4 })
    const registry = new ModelRegistry([m('gemini-3.8-flash', 'gemini'), m('gemini-4-carbon', 'gemini'), m('claude-opus-5-6', 'anthropic'), { ...m('claude-sonnet-5-5', 'anthropic'), fallback: true }])
    let credit = false
    const turn = async (dialogueModelId: string) => {
      const seen: string[] = []
      const resolveModel = (d: { id: string }): AIProvider => { const p = fake(d.id, [/gemini/.test(d.id) && !credit ? new Error('provider_http_402') : '{"message":"ok"}']); return { ...p, generate: req => { seen.push(d.id); return p.generate(req) } } }
      const pending = new AIOrchestrator({ chain: [fake('g', [])], registry, resolveModel, context: { dialogueModelId } }).generateStructured({ task: 'dialogue', schema: Schema, system: '', prompt: 'x' })
      await vi.runAllTimersAsync()
      await expect(pending).resolves.toEqual({ message: 'ok' })
      return seen
    }
    expect(await turn('gemini-3.8-flash')).toEqual(['gemini-3.8-flash', 'claude-sonnet-5-5'])
    expect(await turn('gemini-3.8-flash')).toEqual(['claude-sonnet-5-5'])
    expect(await turn('gemini-4-carbon')).toEqual(['claude-opus-5-6'])   // 잔액은 공급자의 모든 모델이 같이 쓴다
    credit = true
    await vi.advanceTimersByTimeAsync(600_000)
    expect(await turn('gemini-4-carbon')).toEqual(['gemini-4-carbon'])
    expect(await turn('gemini-3.8-flash')).toEqual(['gemini-3.8-flash'])
  })

  it('adds the GPT backup only when its key exists, and drops task names that no longer exist', () => {
    process.env.MIRO_MODEL_REGISTRY = JSON.stringify([{ id: 'flash', provider: 'gemini', providerModelId: 'gemini-3.8-flash', tier: 'standard',
      capabilities: ['dialogue', 'moderation'], inputCost: 0.75, outputCost: 3.75, maxContextTokens: 131072 }])
    process.env.GEMINI_API_KEY = 'k'
    delete process.env.OPENAI_API_KEY
    expect(registryFromEnv(() => null).registry.models.map(m => m.id)).toEqual(['flash'])
    process.env.OPENAI_API_KEY = 'k'
    const { registry } = registryFromEnv(() => null)
    expect(registry.models.map(m => m.id)).toEqual(['flash', 'gpt-mini'])
    expect(registry.get('gpt-mini')).toMatchObject({ provider: 'openai', providerModelId: 'gpt-5.4-mini', fallback: true })
    expect(registry.get('flash').capabilities).toEqual(['dialogue'])
  })

  it('still retries a rate limit when the timer wakes a little early', async () => {
    // Node 타이머가 Date.now() 기준으로 일찍 깨는 경우를 고정으로 만든다 (실제로는 약 3.5%).
    const real = globalThis.setTimeout
    const early = vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void, ms?: number) => real(fn, Math.max(0, (ms ?? 0) - 5))) as typeof setTimeout)
    try {
      let calls = 0
      const failing: AIProvider = { info: { mode: 'live', name: 'p', notice: null }, healthCheck: async () => true,
        generate: async () => { calls++; throw new Error('provider_http_429') } }
      const registry = new ModelRegistry([{ id: 'm', provider: 'anthropic', providerModelId: 'm', tier: 'small', capabilities: ['dialogue'], maxContextTokens: 32000 }])
      const ai = new AIOrchestrator({ chain: [failing], registry, resolveModel: () => failing, rateLimitBackoffMs: 50 })
      await expect(ai.generateText({ task: 'dialogue', system: '', prompt: 'x' })).rejects.toThrow()
      expect(calls).toBe(2)
    } finally { early.mockRestore() }
  })

  it('records which schema paths an invalid structured output broke, without its text', async () => {
    const usage: AIUsageRecord[] = []
    const provider: AIProvider = { info: { mode: 'live', name: 'p', notice: null }, healthCheck: async () => true,
      generate: async () => ({ text: '{"mood":5,"secret":"model text"}', inputTokens: 1, outputTokens: 1, latencyMs: 1, provider: 'p', model: 'm' }) }
    const ai = new AIOrchestrator({ chain: [provider], maxRetries: 0, onUsage: r => { usage.push(r) } })
    await expect(ai.generateStructured({ task: 'dialogue', system: '', prompt: 'x', schema: z.object({ mood: z.string() }).strict() })).rejects.toThrow('invalid_schema')
    expect(usage[0]!.error).toBe('invalid_schema mood:invalid_type(number) $:unrecognized_keys')
  })

  it('caps aggregate provider calls and reserves capacity for interactive work', async () => {
    process.env.MIRO_AI_PROVIDER_CONCURRENCY = '2'
    const usage: AIUsageRecord[] = []
    const reservations: string[] = []
    const releases: Array<() => void> = []
    const provider: AIProvider = {
      info: { mode: 'live', name: 'shared-capacity', notice: null }, healthCheck: async () => true,
      generate: async () => new Promise(resolve => {
        releases.push(() => resolve({ text: 'ok', provider: 'shared-capacity', model: 'test', inputTokens: 1, outputTokens: 1, latencyMs: 1 }))
      }),
    }
    const make = (workload: 'interactive' | 'background') => new AIOrchestrator({
      chain: [provider], maxRetries: 0, context: { workload, userId: randomUUID(), sessionId: randomUUID() }, onUsage: record => { usage.push(record) },
      budgetGuard: { authorize: async (_request, _model, _context, attemptId) => { reservations.push(attemptId); return { allowed: true, reservationId: attemptId, maxUsageUnits: 0 } } },
    })
    const background = make('background').generateText({ system: '', prompt: 'first' })
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(releases).toHaveLength(1)
    await expect(make('background').generateText({ system: '', prompt: 'second' })).rejects.toMatchObject({ attempts: 0, last: 'provider_overloaded' })
    const interactive = make('interactive').generateText({ system: '', prompt: 'third' })
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(releases).toHaveLength(2)
    await expect(make('interactive').generateText({ system: '', prompt: 'fourth' })).rejects.toMatchObject({ attempts: 0, last: 'provider_overloaded' })
    expect(reservations).toHaveLength(2)
    releases.forEach(release => release())
    await expect(Promise.all([background, interactive])).resolves.toEqual(['ok', 'ok'])
    expect(usage).toHaveLength(2)
  })

  it('shares a provider 429 cooldown without reserving or recording skipped calls', async () => {
    const usage: AIUsageRecord[] = []
    let calls = 0
    const provider: AIProvider = {
      info: { mode: 'live', name: 'shared-429', notice: null }, healthCheck: async () => true,
      generate: async () => {
        calls++
        if (calls === 1) throw new Error('provider_http_429')
        return { text: 'ok', provider: 'shared-429', model: 'test', inputTokens: 2, outputTokens: 1, latencyMs: 1 }
      },
    }
    const make = () => new AIOrchestrator({ chain: [provider], maxRetries: 0, rateLimitBackoffMs: 120,
      onUsage: record => { usage.push(record) } })
    await expect(make().generateText({ system: '', prompt: '' })).rejects.toMatchObject({ attempts: 1, last: 'provider_http_429' })
    await expect(make().generateText({ system: '', prompt: '' })).rejects.toMatchObject({ attempts: 0, last: 'provider_overloaded' })
    expect(calls).toBe(1)
    expect(usage).toHaveLength(1)
    expect(usage[0]).toMatchObject({ ok: false, error: 'provider_http_429' })
    await new Promise(resolve => setTimeout(resolve, 130))
    await expect(make().generateText({ system: '', prompt: '' })).resolves.toBe('ok')
    expect(usage).toHaveLength(2)
  })

  it('holds capacity until an aborted provider call actually settles', async () => {
    process.env.MIRO_AI_PROVIDER_CONCURRENCY = '2'
    let settle: (() => void) | undefined
    let calls = 0
    const provider: AIProvider = {
      info: { mode: 'live', name: 'ignores-abort', notice: null }, healthCheck: async () => true,
      generate: async () => {
        calls++
        if (calls === 1) return new Promise(resolve => {
          settle = () => resolve({ text: 'late', provider: 'ignores-abort', model: 'test', inputTokens: null, outputTokens: null, latencyMs: 1 })
        })
        return { text: 'ok', provider: 'ignores-abort', model: 'test', inputTokens: 1, outputTokens: 1, latencyMs: 1 }
      },
    }
    const make = () => new AIOrchestrator({ chain: [provider], maxRetries: 0, timeoutMs: 20, context: { workload: 'background' } })
    // 12/7 시간 한도가 없어졌다 — 호출이 도중에 끊기는 길은 취소다. 공급자가 취소를 무시해도 실제로 끝날 때까지 자리는 잡혀 있다.
    const controller = new AbortController()
    const first = make().execute({ schema: z.string(), task: 'dialogue', system: '', prompt: '', signal: controller.signal })
    await Promise.resolve(); await Promise.resolve()
    controller.abort()
    await expect(first).rejects.toMatchObject({ attempts: 1, last: 'cancelled' })
    await expect(make().generateText({ system: '', prompt: '' })).rejects.toMatchObject({ attempts: 0, last: 'provider_overloaded' })
    expect(settle).toBeTypeOf('function')
    settle!()
    await new Promise(resolve => setTimeout(resolve, 0))
    await expect(make().generateText({ system: '', prompt: '' })).resolves.toBe('ok')
  })

  it('stops renewing and releases a never-settling call after the maximum hold', async () => {
    process.env.MIRO_AI_PROVIDER_CONCURRENCY = '1'
    const heartbeat = vi.fn(async () => true)
    const release = vi.fn(async () => {})
    let calls = 0
    const provider: AIProvider = {
      info: { mode: 'live', name: 'never-settles', notice: null }, healthCheck: async () => true,
      generate: async () => {
        calls++
        if (calls === 1) return new Promise<never>(() => {})
        return { text: 'ok', provider: 'never-settles', model: 'test', inputTokens: 1, outputTokens: 1, latencyMs: 1 }
      },
    }
    const make = () => new AIOrchestrator({ chain: [provider], maxRetries: 0, timeoutMs: 20,
      maxLeaseHoldMs: 100, leaseHeartbeatMs: 15, leaseGuard: { acquire: async () => ({ heartbeat, release }) } })
    // 12/7 시간 한도가 없어져 멈춘 호출은 상한(100ms)까지 자리를 쥔다 — 그동안 다른 호출은 못 들어오고, 상한에서 끊기며 자리를 놓는다.
    const stuck = make().generateText({ system: '', prompt: '' }).catch((e: unknown) => e)
    await new Promise(resolve => setTimeout(resolve, 10))
    await expect(make().generateText({ system: '', prompt: '' })).rejects.toMatchObject({ attempts: 0, last: 'provider_overloaded' })
    expect(await stuck).toMatchObject({ attempts: 1, last: 'lease_hold_expired' })
    await new Promise(resolve => setTimeout(resolve, 30))
    expect(release).toHaveBeenCalledTimes(1)
    const count = heartbeat.mock.calls.length
    await new Promise(resolve => setTimeout(resolve, 45))
    expect(heartbeat).toHaveBeenCalledTimes(count)
    await expect(make().generateText({ system: '', prompt: '' })).resolves.toBe('ok')
  })

  it('cancels an active attempt and records its uncertain usage once', async () => {
    const controller = new AbortController()
    const usage: AIUsageRecord[] = []
    let calls = 0
    const provider: AIProvider = {
      info: { mode: 'live', name: 'cancelled-provider', notice: null }, healthCheck: async () => true,
      generate: async request => {
        calls++
        if (calls > 1) return { text: '{"message":"ok"}', provider: 'cancelled-provider', model: 'test', inputTokens: 1, outputTokens: 1, latencyMs: 1 }
        return new Promise((_, reject) => request.signal?.addEventListener('abort', () => reject(new Error('aborted')), { once: true }))
      },
    }
    const make = () => new AIOrchestrator({ chain: [provider], maxRetries: 1, onUsage: record => { usage.push(record) } })
    const pending = make().execute({ schema: Schema, task: 'dialogue', system: '', prompt: '', signal: controller.signal })
    await Promise.resolve(); await Promise.resolve()
    controller.abort()
    await expect(pending).rejects.toMatchObject({ attempts: 1, last: 'cancelled' })
    expect(usage).toMatchObject([{ ok: false, error: 'cancelled', inputTokens: null, outputTokens: null }])
    await expect(make().execute({ schema: Schema, task: 'dialogue', system: '', prompt: '' })).resolves.toEqual({ message: 'ok' })
    expect(calls).toBe(2)
  })

  it('fails a call when heartbeat loses ownership and holds capacity until it settles', async () => {
    process.env.MIRO_AI_PROVIDER_CONCURRENCY = '1'
    let settle!: () => void
    const heartbeat = vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false)
    const release = vi.fn(async () => {})
    const provider: AIProvider = {
      info: { mode: 'live', name: 'lost-heartbeat', notice: null }, healthCheck: async () => true,
      generate: async () => new Promise(resolve => {
        settle = () => resolve({ text: 'late', provider: 'lost-heartbeat', model: 'test', inputTokens: null, outputTokens: null, latencyMs: 1 })
      }),
    }
    const make = () => new AIOrchestrator({ chain: [provider], maxRetries: 0, leaseHeartbeatMs: 20,
      leaseGuard: { acquire: async () => ({ heartbeat, release }) } })
    const pending = make().generateText({ system: '', prompt: '' })
    await expect(pending).rejects.toMatchObject({ attempts: 1, last: 'lease_lost' })
    expect(release).not.toHaveBeenCalled()
    await expect(make().generateText({ system: '', prompt: '' })).rejects.toMatchObject({ attempts: 0, last: 'provider_overloaded' })
    settle()
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(release).toHaveBeenCalledTimes(1)
  })

})

describe('missing closing bracket', () => {
  const raw = '{"rp":{"blocks":[{"type":"dialogue","speaker":"유진","text":"왔어?"}],"worldDelta":null,"realityIntent":null}'
  const provider = (truncated: boolean | undefined): AIProvider => ({ info: { mode: 'live', name: 'raw/test', notice: null }, healthCheck: async () => true,
    generate: async () => ({ text: raw, provider: 'raw', model: 'test', inputTokens: 1, outputTokens: 1, latencyMs: 1, truncated }) })
  const schema = z.object({ rp: z.object({ blocks: z.array(z.object({ text: z.string() })) }) })

  it('closes it on a complete reply', async () => {
    const out = await new AIOrchestrator({ chain: [provider(false)], maxRetries: 0 }).execute({ task: 'dialogue', system: '', prompt: '', schema })
    expect(out.rp.blocks[0]?.text).toBe('왔어?')
  })

  it('does not guess for a provider that does not report how the reply ended', async () => {
    await expect(new AIOrchestrator({ chain: [provider(undefined)], maxRetries: 0 }).execute({ task: 'dialogue', system: '', prompt: '', schema }))
      .rejects.toThrow(/invalid_schema/)
  })

  it('does not complete a reply the output limit cut off', async () => {
    await expect(new AIOrchestrator({ chain: [provider(true)], maxRetries: 0 }).execute({ task: 'dialogue', system: '', prompt: '', schema }))
      .rejects.toThrow(/max_tokens/)
  })

  it('keeps the finished blocks of a long scene the output limit cut off, without a second call', async () => {
    const block = (i: number) => `{"type":"narrative","text":"${i} ${'가'.repeat(100)}"}`
    const cut = `{"rp":{"blocks":[${Array.from({ length: 30 }, (_, i) => block(i)).join(',')},{"type":"dialogue","speaker":"유진","text":"말하다가 끊`
    let calls = 0
    const cutProvider = (text: string): AIProvider => ({ info: { mode: 'live', name: 'raw/test', notice: null }, healthCheck: async () => true,
      generate: async () => { calls++; return { text, provider: 'raw', model: 'test', inputTokens: 1, outputTokens: 8192, latencyMs: 1, truncated: true } } })
    const out = await new AIOrchestrator({ chain: [cutProvider(cut)] }).execute({ task: 'dialogue', system: '', prompt: '', schema })
    expect(out.rp.blocks).toHaveLength(30)
    expect(calls).toBe(1)
    // 장면 답이 아닌 목록(성격표·배역표)과, 한 블록만 끝없이 쓴 답은 살리지 않는다.
    const list = cut.replace('{"rp":{"blocks":', '{"rules":{"items":'), runaway = `{"rp":{"blocks":[${block(0)},{"type":"dialogue","text":"${'아'.repeat(5000)}`
    await expect(new AIOrchestrator({ chain: [cutProvider(list)], maxRetries: 0 }).execute({ task: 'dialogue', system: '', prompt: '', schema: z.object({ rules: z.object({ items: z.array(z.unknown()) }) }) })).rejects.toThrow(/max_tokens/)
    await expect(new AIOrchestrator({ chain: [cutProvider(runaway)], maxRetries: 0 }).execute({ task: 'dialogue', system: '', prompt: '', schema })).rejects.toThrow(/max_tokens/)
  })
})
