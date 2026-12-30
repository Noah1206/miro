import { describe, expect, it } from 'vitest'
import { TurnMeter } from './turn-meter'
import { ModelRegistry } from './model-registry'
import { AIOrchestrator } from './orchestrator'
import type { AIUsageRecord } from './types'
const model = new ModelRegistry([{ id: 'm', provider: 'openai', providerModelId: 'm', tier: 'standard', capabilities: ['dialogue'], inputCost: 1, outputCost: 2, maxContextTokens: 100000, maxOutputTokens: 2000 }]).models[0]!
const request = { task: 'dialogue', system: '', prompt: 'hello', maxTokens: 1000 }
const record = (cost: number | null, ok = true) => ({ estimatedCost: cost, ok } as AIUsageRecord)
describe('shared turn cost envelope', () => {
  it('reserves synchronously across concurrent analyses, then releases the unused estimate', () => {
    const meter = new TurnMeter(.003, 10000, 1000)
    const first = meter.reserve(request, model)!
    expect(first).toBeTruthy()
    expect(meter.reserve(request, model)).toBeNull()
    first.settle(record(.0001))
    expect(meter.customerCostUSD).toBe(.0001)
    expect(meter.reserve(request, model)).toBeTruthy()
  })
  it('does not bill unreported failures as measured usage; unknown successful usage blocks settlement', () => {
    const meter = new TurnMeter(.02, 10000, 1000)
    meter.reserve(request, model)!.settle(record(null, false))
    expect(meter.customerCostUSD).toBe(0)
    expect(meter.missingSuccessfulUsage).toBe(false)
    meter.reserve(request, model)!.settle(record(null))
    expect(meter.missingSuccessfulUsage).toBe(true)
  })
  it('counts the output tokens of the delivered reply only: the last draft plus its continuation (12/30)', () => {
    const meter = new TurnMeter(1, 10000, 1000)
    const out = (promptVersion: string, outputTokens: number | null, task = 'dialogue') => meter.reserve({ ...request, task, promptVersion }, model)!.settle({ estimatedCost: .0001, ok: true, outputTokens } as AIUsageRecord)
    out('dialogue:v1', 900); out('memory:v1', 400, 'memory_extraction')
    expect(meter.dialogueOutputTokens).toBe(900)
    out('dialogue:v1', 1200); out('dialogue:v1+cont', 700); out('dialogue:v1+cont', null)   // 다시 쓴 답 + 이어 쓴 부분, 버린 첫 초안은 세지 않는다
    expect(meter.dialogueOutputTokens).toBe(1900)
  })
  it('rejects oversized input and all further calls once the delivered turn is closed', () => {
    const meter = new TurnMeter(.1, 1000, 1000)
    // 11/10: 입력은 바이트가 아니라 글자 수로 잰다(한국어 1글자 ≈ 1토큰) — 글자 수 + 여유 512 가 한도 1000 을 넘어야 막힌다.
    expect(meter.reserve({ ...request, prompt: '가'.repeat(200) }, model)).toBeTruthy()
    expect(new TurnMeter(.1, 1000, 1000).reserve({ ...request, prompt: '가'.repeat(500) }, model)).toBeNull()
    meter.closed = true
    expect(meter.reserve(request, model)).toBeNull()
  })
  it('allows recovery after unreported provider failures while retaining the measured aggregate ceiling', () => {
    const meter = new TurnMeter(.003, 10000, 1000)
    for (let attempt = 0; attempt < 3; attempt++) {
      const ticket = meter.reserve(request, model)
      expect(ticket).not.toBeNull()
      ticket!.settle(record(null, false))
    }
    meter.reserve(request, model)!.settle(record(.002))
    expect(meter.customerCostUSD).toBe(.002)
    expect(meter.reserve(request, model)).toBeNull()
  })
  it('enforces output and aggregate cost in the actual orchestrator before invoking the provider', async () => {
    const calls: number[] = []
    const provider = { info: { mode: 'live' as const, name: 'test', notice: null }, healthCheck: async () => true,
      generate: async (r: { maxTokens?: number }) => { calls.push(r.maxTokens!); return { text: 'ok', provider: 'openai', model: 'm', inputTokens: 10, outputTokens: 100, latencyMs: 1 } } }
    const meter = new TurnMeter(.001, 10000, 200)
    const ai = new AIOrchestrator({ chain: [provider], explicitModel: model, context: { turnMeter: meter }, maxRetries: 0 })
    expect(await ai.generateText({ ...request, maxTokens: 9000 })).toBe('ok')
    expect(calls).toEqual([200])
    expect(meter.customerCostUSD).toBeCloseTo(.00021)
    await expect(ai.generateText({ ...request, maxTokens: 9000 })).rejects.toThrow('turn_tokens')
    expect(calls).toHaveLength(1)
  })
  it('reports the primary outage when the fallback cannot fit the unchanged turn envelope', async () => {
    const registry = new ModelRegistry([
      { ...model, id: 'primary', provider: 'gemini', inputCost: 1, outputCost: 2 },
      { ...model, id: 'backup', provider: 'anthropic', inputCost: 100, outputCost: 200, fallback: true },
    ])
    let primaryCalls = 0, backupCalls = 0
    const primary = { info: { mode: 'live' as const, name: 'outage', notice: null }, healthCheck: async () => true,
      generate: async () => { primaryCalls++; throw new Error('provider_http_503') } }
    const backup = { ...primary, generate: async () => { backupCalls++; throw new Error('must_not_be_called') } }
    const meter = new TurnMeter(.003, 10000, 1000)
    const ai = new AIOrchestrator({ chain: [primary], registry, resolveModel: m => m.id === 'primary' ? primary : backup,
      context: { turnMeter: meter }, maxRetries: 0 })
    await expect(ai.generateText(request)).rejects.toMatchObject({ attempts: 3, last: 'provider_http_503' })
    expect(primaryCalls).toBe(3)
    expect(backupCalls).toBe(0)
    expect(meter.customerCostUSD).toBe(0)
  })
})
