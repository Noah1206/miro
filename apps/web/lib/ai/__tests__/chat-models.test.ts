import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ModelRegistry, AIOrchestrator, TurnMeter } from '@miro/providers'
import { POLICY } from '@miro/config'
import { JANUARY_PRICE_UP, chatModelOptions, resolveChatModel, turnBudgetUSD } from '../chat-models'
const plan = vi.hoisted(() => vi.fn(async () => 'free'))
const pass = vi.hoisted(() => vi.fn(async () => false))
vi.mock('@/lib/usage/creator-reward', () => ({ CARBON_PASS_MODEL: 'basic', carbonPassActive: pass }))
vi.mock('@/lib/usage/guard', () => ({ effectivePlan: plan }))
// 11/26 가입 1년 할인: 값을 낼 때 가입일을 DB 에서 읽는다 — 단위 테스트는 DB 없이, '회원 없음'(= 할인 받는 사람, 방문자와 같은 값)으로 답하는 가짜 조회를 쓴다.
vi.mock('@miro/db', async original => {
  const query = { from: () => query, where: () => query, limit: async () => [] }
  return { ...(await original<typeof import('@miro/db')>()), db: { select: () => query } }
})
const models = [
  { id: 'basic', provider: 'mock', providerModelId: 'basic', tier: 'small', capabilities: ['dialogue'], maxContextTokens: 32768, inputCost: 0.3, outputCost: 2.5, maxOutputTokens: 8192 },
  { id: 'advanced', provider: 'mock', providerModelId: 'advanced', tier: 'premium', capabilities: ['dialogue'], maxContextTokens: 32768, inputCost: 0.3, outputCost: 2.5, maxOutputTokens: 8192 },
]
beforeEach(() => { plan.mockResolvedValue('free'); vi.stubEnv('MIRO_MODEL_REGISTRY', JSON.stringify(models)); vi.stubEnv('MIRO_CHAT_MODEL_ID', ''); vi.stubEnv('MIRO_AGENCY_VERIFY_MODEL_ID', '') })
afterEach(() => vi.unstubAllEnvs())
describe('chat model choice', () => {
  it('raises 3.8 Flash and Carbon only from the announced day (the home notice says 66 → 91, 114 → 233), and 500 Alpha still starts a turn', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'k')
    // 값은 가장 싼 충전 상품의 알파당 가격에도 달렸다 — 운영에서 가장 싼 상품(70,000알파 46,500원)을 넣어야 화면에 나오는 값이 된다(빼고 계산해 공지에 64 로 잘못 적었다).
    vi.stubEnv('MIRO_RECHARGE_PRODUCTS', JSON.stringify([{ id: 'krw_max', name: '최대 충전', units: 70000, priceMinor: 46500, currency: 'KRW' }]))
    const big = { maxContextTokens: 1048576, maxOutputTokens: 8192, provider: 'gemini' as const }
    vi.stubEnv('MIRO_MODEL_REGISTRY', JSON.stringify([
      { ...models[0], ...big, id: 'gemini-flash', providerModelId: 'gemini-3.8-flash', inputCost: 0.75, outputCost: 3.75, cachedInputCost: 0.075, priceChanges: [{ effectiveAt: '2027-01-01T00:00:00Z', inputCost: 1.5, outputCost: 7.5, cachedInputCost: 0.15 }] },
      { ...models[0], ...big, id: 'gemini-carbon', providerModelId: 'gemini-4-carbon', inputCost: 4, outputCost: 20, cachedInputCost: 0.2 }]))
    const at = async <T>(now: number, run: () => Promise<T>) => { vi.useFakeTimers({ now, toFake: ['Date'] }); try { return await run() } finally { vi.useRealTimers() } }
    const typical = async () => { const { choices } = await chatModelOptions(''); return ['scene', 'plus'].flatMap(l => ['gemini-flash', 'gemini-carbon'].map(k => choices.find(c => c.id === `model:${k}:${l}`)?.typicalTokens)) }
    expect(await at(JANUARY_PRICE_UP - 1, typical)).toEqual([62, 108, 66, 114])
    expect(await at(JANUARY_PRICE_UP + 10 * 3_600_000, typical)).toEqual([86, 221, 91, 233])
    // 긴 방(지시문·대화 4만 7천 자)도 잔액 500 이면 시작한다. 잔액이 한 턴 상한보다 적으면 예전처럼 잔액만큼만.
    await at(JANUARY_PRICE_UP + 10 * 3_600_000, async () => {
      for (const key of ['gemini-flash', 'gemini-carbon']) {
        const m = await resolveChatModel('', `model:${key}:plus`)
        const definition = new ModelRegistry(JSON.parse(process.env.MIRO_MODEL_REGISTRY!)).get(key)
        const starts = (balance: number) => new TurnMeter(turnBudgetUSD(m, balance), m.quote.maxInputTokens, m.quote.maxOutputTokens).reserve({ system: '가'.repeat(47_000), prompt: '', maxTokens: m.tier.maxOutputTokens } as never, definition) !== null
        expect(starts(500)).toBe(true)
        expect(starts(50)).toBe(false)
      }
    })
  })
  it('charges Hydrogen what the 12/30 notice says (91 → 150)', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'k')
    vi.stubEnv('MIRO_RECHARGE_PRODUCTS', JSON.stringify([{ id: 'krw_max', name: '최대 충전', units: 70000, priceMinor: 46500, currency: 'KRW' }]))
    vi.stubEnv('MIRO_MODEL_REGISTRY', JSON.stringify([{ ...models[0], maxContextTokens: 1048576, provider: 'gemini', id: 'gemini-hydrogen', providerModelId: 'gemini-4-hydrogen', inputCost: 1.5, outputCost: 7.5, cachedInputCost: 0.075 }]))
    const { choices } = await chatModelOptions('')
    expect(['scene', 'plus'].map(l => choices.find(c => c.id === `model:gemini-hydrogen:${l}`)?.typicalTokens)).toEqual([143, 150])
    expect((await resolveChatModel('', 'model:gemini-hydrogen:plus')).capTokens).toBe(150)
  })

  it("opens a room at the '기본' length whatever the work or the model list puts first (12/30)", async () => {
    const { chatModelOptions, defaultLength } = await import('../chat-models')
    const { choices } = await chatModelOptions('')
    expect(choices.length).toBeGreaterThan(0)
    for (const from of ['short', 'plus', 'long', 'saga']) expect(defaultLength(choices, choices[0]!.id.replace(/:[a-z]+$/, `:${from}`))).toBe(choices[0]!.id.replace(/:[a-z]+$/, ':scene'))
    expect(defaultLength(choices, 'model:gone:plus')).toBe('model:gone:plus')
    expect(defaultLength(choices, undefined)).toBeUndefined()
  })
  it('trims the continuation only where the first request is not cached (12/30)', async () => {
    const { slimContinuation } = await import('../chat-models')
    const before = Date.parse('2027-01-11T12:00:00Z'), after = Date.parse('2027-01-12T12:00:00Z')
    expect(['gemini-flash', 'shared-gemini-hydrogen', 'claude-sonnet', 'gpt-terra'].map(id => slimContinuation(id, before))).toEqual([true, true, false, false])
    expect(['gemini-flash', 'gemini-37-flash', 'shared-gemini-hydrogen', 'gemini-carbon'].map(id => slimContinuation(id, after))).toEqual([true, true, false, false])
  })
  it('serves MIRO and ECHO from the same model', async () => {
    plan.mockResolvedValue('pro')
    const miro = await resolveChatModel('u', 'miro')
    const echo = await resolveChatModel('u', 'pro')
    expect(echo.modelId).toBe(miro.modelId)
  })
  it('separates the two by what each turn spends, not by the backend', async () => {
    plan.mockResolvedValue('pro')
    const miro = await resolveChatModel('u', 'miro')
    const echo = await resolveChatModel('u', 'pro')
    expect(miro.metered).toBe(true)
    expect(echo.metered).toBe(true)
    // ECHO 는 같은 모델에 더 들인다 — 맥락도, 응답 길이도, 보조 분석도.
    expect(echo.tier.contextScale).toBeGreaterThan(miro.tier.contextScale)
    expect(echo.tier.maxOutputTokens).toBeGreaterThan(miro.tier.maxOutputTokens)
    expect(echo.tier.auxiliary).toBe('always')
    // 상한만 올리면 모델은 지시대로 500~900자에 멈춘다 — 긴 장면은 지시가 정한다.
    expect(echo.tier.replyLength).toBe('long')
    expect(miro.tier.replyLength).toBe('scene')
    expect(miro.tier.auxiliary).toBe('planned')
  })
  it('never hands the backup model to a user as the chat model, even when it is listed first', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'k')
    vi.stubEnv('MIRO_MODEL_REGISTRY', JSON.stringify([{ ...models[0], id: 'backup', provider: 'openai', providerModelId: 'gpt-x', fallback: true }, ...models]))
    expect((await resolveChatModel('u', 'miro')).modelId).toBe('basic')
  })
  it('allows registered Gemini and explicitly selectable fallback models alongside primary models', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'k')
    vi.stubEnv('MIRO_MODEL_REGISTRY', JSON.stringify([
      ...models,
      { ...models[0], id: 'claude', provider: 'anthropic', providerModelId: 'claude-sonnet-5-5', fallback: true, chatSelectable: true },
      { ...models[0], id: 'gemini', provider: 'gemini', providerModelId: 'gemini-4-argon', chatSelectable: true },
      { ...models[0], id: 'fable', provider: 'anthropic', providerModelId: 'claude-fable-5' },
      { ...models[0], id: 'hidden', chatSelectable: false },
    ]))
    const choices = (await chatModelOptions('u')).choices
    expect(choices.some(c => c.name === 'Claude Sonnet 5.5')).toBe(true)
    expect(choices.some(c => c.name === 'Gemini 4 Argon')).toBe(true)
    expect(choices.some(c => c.name === 'Claude Fable 5')).toBe(true)
    expect(choices.some(c => c.name === 'hidden')).toBe(false)
    expect((await resolveChatModel('u', 'model:claude:scene')).modelId).toBe('claude')
    expect((await resolveChatModel('u', 'model:gemini:long')).modelId).toBe('gemini')
  })
  it('includes a more expensive pinned verifier in the same displayed and enforced ceiling', async () => {
    vi.stubEnv('MIRO_MODEL_REGISTRY', JSON.stringify([
      { ...models[0], inputCost: .1, outputCost: .5 },
      { ...models[1], inputCost: 2, outputCost: 10 },
    ]))
    const previous = await resolveChatModel('u', 'model:basic:scene')
    vi.stubEnv('MIRO_AGENCY_VERIFY_MODEL_ID', 'advanced')
    const selected = await resolveChatModel('u', 'model:basic:scene')
    expect(selected.quote.maximumTokens).toBeGreaterThan(previous.quote.maximumTokens)
    expect((await chatModelOptions('u')).choices.find(c => c.id === 'model:basic:scene')!.maximumTokens).toBe(selected.quote.maximumTokens)
  })
  it('honours a pinned model id for both', async () => {
    plan.mockResolvedValue('pro')
    vi.stubEnv('MIRO_CHAT_MODEL_ID', 'advanced')
    expect((await resolveChatModel('u', 'miro')).modelId).toBe('advanced')
    expect((await resolveChatModel('u', 'pro')).modelId).toBe('advanced')
  })
  it('lets a Free account pick ECHO — the plan only sizes the allowance it draws from (2026-09-29)', async () => {
    plan.mockResolvedValue('free')
    const echo = await resolveChatModel('u', 'pro')
    expect(echo.metered).toBe(true)
    expect(echo.tier).toBe(POLICY.chatTier.echo)
  })
  it('rejects arbitrary model IDs as a chat choice', async () => {
    await expect(resolveChatModel('u', 'advanced')).rejects.toThrow('invalid')
  })
  it('never lets an unknown choice pass itself off as unmetered chat', async () => {
    for (const forged of ['echo', 'MIRO', 'free', '']) await expect(resolveChatModel('u', forged)).rejects.toThrow('invalid')
  })
  it('marks only the pass model as sendable without alpha while the carbon pass is on', async () => {
    expect((await chatModelOptions('u')).choices.some(c => c.free)).toBe(false)
    pass.mockResolvedValueOnce(true)
    const free = (await chatModelOptions('u')).choices.filter(c => c.free)
    expect(free.length).toBeGreaterThan(0)
    expect(free.every(c => c.id.startsWith('model:basic:'))).toBe(true)
  })
  it('both are ready together, and neither without a dialogue model', async () => {
    expect(await chatModelOptions('u')).toMatchObject({ freeReady: true, proReady: true })
    vi.stubEnv('MIRO_MODEL_REGISTRY', JSON.stringify([{ ...models[0], capabilities: ['image_prompt'] }]))
    expect(await chatModelOptions('u')).toEqual({ freeReady: false, proReady: false, choices: [] })
  })
  it('routes dialogue to the selected model rather than another tier', async () => {
    const registry = new ModelRegistry(models)
    const calls: string[] = []
    const provider = (id: string) => ({ info: { mode: 'mock' as const, name: id, notice: null }, healthCheck: async () => true,
      generate: async () => { calls.push(id); return { text: '안녕', provider: 'mock', model: id, inputTokens: 1, outputTokens: 1, latencyMs: 1 } } })
    for (const id of ['basic', 'advanced']) {
      const ai = new AIOrchestrator({ chain: [provider('basic')], registry, resolveModel: m => provider(m.id), context: { dialogueModelId: id } })
      expect(await ai.generateText({ task: 'dialogue', system: '', prompt: '안녕' })).toBe('안녕')
    }
    expect(calls).toEqual(['basic', 'advanced'])
  })
  it('keeps the tiers as policy values rather than hardcoded numbers', () => {
    expect(POLICY.chatTier.miro.contextScale).toBe(1)
    expect(POLICY.chatTier.echo.contextScale).toBeGreaterThan(1)
  })
})
