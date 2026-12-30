import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ModelRegistry, AIOrchestrator, TurnMeter } from '@miro/providers'
import { POLICY } from '@miro/config'
import { chatModelOptions, resolveChatModel, turnBudgetUSD } from '../chat-models'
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
  it('prices Gemini turns at a 30% margin on 1 Alpha = 1 won, exactly as the 12/30 notice says', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'k')
    const { NOTICES } = await import('@/lib/notices')
    const tables = NOTICES.find(n => n.id === 'alpha-2026-12-30')!.body!.flatMap(b => typeof b === 'object' && 'table' in b ? [b.table] : [])
    const num = (v: string) => Number(v.replace(/[^0-9]/g, ''))
    // 운영 충전 상품과 같은 1알파 = 1원. 더 싸게 파는 상품을 넣으면 한 턴 알파도 그만큼 오른다.
    vi.stubEnv('MIRO_RECHARGE_PRODUCTS', JSON.stringify(tables[0]!.slice(1).map((row, i) => ({ id: `krw_${i}`, name: row[0], units: num(row[2]!), priceMinor: num(row[0]!), currency: 'KRW' }))))
    expect(tables[0]!.slice(1).every(row => num(row[0]!) === num(row[2]!))).toBe(true)
    const big = { ...models[0], maxContextTokens: 1048576, maxOutputTokens: 8192, provider: 'gemini' as const }
    const g = (id: string, providerModelId: string, inputCost: number) => ({ ...big, id, providerModelId, inputCost, outputCost: inputCost * 5 })
    vi.stubEnv('MIRO_MODEL_REGISTRY', JSON.stringify([
      { ...g('f38', 'gemini-3.8-flash', 0.75), priceChanges: [{ effectiveAt: '2027-01-01T00:00:00Z', inputCost: 1.5, outputCost: 7.5 }] },
      g('f37', 'gemini-3.7-flash', 0.75), g('hydrogen', 'gemini-4-hydrogen', 1.5), g('neon', 'gemini-4-neon', 3), g('carbon', 'gemini-4-carbon', 4), g('argon', 'gemini-4-argon', 4)]))
    const at = async <T>(now: string, run: () => Promise<T>) => { vi.useFakeTimers({ now: Date.parse(now), toFake: ['Date'] }); try { return await run() } finally { vi.useRealTimers() } }
    for (const now of ['2026-12-30T21:00:00+09:00', '2027-01-02T00:00:00+09:00']) await at(now, async () => {
      const { choices } = await chatModelOptions('')
      const row = (name: string) => ['short', 'scene', 'plus', 'long', 'saga'].map(l => choices.find(c => c.name === name && c.length === l)?.typicalTokens)
      for (const line of tables[2]!.slice(1)) for (const name of line[0] === 'Gemini 4 Carbon·Argon' ? ['Gemini 4 Carbon', 'Gemini 4 Argon'] : [line[0]!]) expect([name, ...row(name)]).toEqual([name, ...line.slice(1).map(num)])
      for (const line of tables[1]!.slice(1)) expect([line[0], row(line[0]!)[1]]).toEqual([line[0], num(line[2]!)])
      // 실제로 빠지는 상한 = 화면에 보이는 값. 그만큼 있으면 긴 방(4만 7천 자)도 시작한다.
      for (const key of ['f38', 'carbon']) {
        const m = await resolveChatModel('', `model:${key}:plus`), definition = new ModelRegistry(JSON.parse(process.env.MIRO_MODEL_REGISTRY!)).get(key)
        expect(m.capTokens).toBe(choices.find(c => c.id === `model:${key}:plus`)!.typicalTokens)
        const starts = (balance: number) => new TurnMeter(turnBudgetUSD(m, balance), m.quote.maxInputTokens, m.quote.maxOutputTokens).reserve({ system: '가'.repeat(47_000), prompt: '', maxTokens: m.tier.maxOutputTokens } as never, definition) !== null
        expect(starts(m.capTokens!)).toBe(true)
        expect(starts(50)).toBe(false)
      }
    })
  })

  it("opens a room at the '기본' length whatever the work or the model list puts first (12/30)", async () => {
    const { chatModelOptions, defaultLength } = await import('../chat-models')
    const { choices } = await chatModelOptions('')
    expect(choices.length).toBeGreaterThan(0)
    for (const from of ['short', 'plus', 'long', 'saga']) expect(defaultLength(choices, choices[0]!.id.replace(/:[a-z]+$/, `:${from}`))).toBe(choices[0]!.id.replace(/:[a-z]+$/, ':scene'))
    expect(defaultLength(choices, 'model:gone:plus')).toBe('model:gone:plus')
    expect(defaultLength(choices, undefined)).toBeUndefined()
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
