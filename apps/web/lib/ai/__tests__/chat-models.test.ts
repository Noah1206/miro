import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ModelRegistry, AIOrchestrator, TurnMeter } from '@miro/providers'
import { POLICY } from '@miro/config'
import { chatModelOptions, resolveChatModel, turnBudgetUSD } from '../chat-models'
const plan = vi.hoisted(() => vi.fn(async () => 'free'))
const pass = vi.hoisted(() => vi.fn(async () => false))
vi.mock('@/lib/usage/creator-reward', () => ({ PASS_MODEL: 'basic', carbonPassActive: pass }))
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
  it('charges a base plus the reply length, exactly as the 12/30 notice says', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'k'); vi.stubEnv('ANTHROPIC_API_KEY', 'k')
    const { NOTICES } = await import('@/lib/notices')
    const { turnAlpha } = await import('../chat-models')
    const tables = NOTICES.find(n => n.id === 'alpha-2026-12-30')!.body!.flatMap(b => typeof b === 'object' && 'table' in b ? [b.table] : [])
    const num = (v: string) => Number(v.replace(/[^0-9]/g, ''))
    // 운영 충전 상품과 같은 1알파 = 1원. 더 싸게 파는 상품을 넣으면 한 턴 알파도 그만큼 오른다.
    const packs = tables[0]!.slice(1).map((row, i) => ({ id: `krw_${i}`, name: row[0], units: num(row[2]!), priceMinor: num(row[0]!), currency: 'KRW' }))
    expect(packs.every(p => p.units === p.priceMinor)).toBe(true)
    vi.stubEnv('MIRO_RECHARGE_PRODUCTS', JSON.stringify(packs))
    const big = { ...models[0], maxContextTokens: 1048576, maxOutputTokens: 8192 }
    const ids: Record<string, string> = { 'Gemini 3.7 Flash': 'gemini-3.7-flash', 'Gemini 3.8 Flash': 'gemini-3.8-flash', 'Gemini 4 Hydrogen': 'gemini-4-hydrogen', 'Gemini 4 Neon': 'gemini-4-neon', 'Gemini 4 Carbon': 'gemini-4-carbon', 'Gemini 4 Argon': 'gemini-4-argon',
      'Claude Sonnet 5.5': 'claude-sonnet-5-5', 'Claude Opus 5.6': 'claude-opus-5-6', 'Claude Fable 5.2': 'claude-fable-5-2' }
    vi.stubEnv('MIRO_MODEL_REGISTRY', JSON.stringify(Object.values(ids).map((providerModelId, i) => ({ ...big, id: `m${i}`, provider: providerModelId.startsWith('claude') ? 'anthropic' : 'gemini', providerModelId, inputCost: 1.5, outputCost: 7.5 }))))
    const { choices } = await chatModelOptions('')
    const rows = tables[1]!.slice(1)
    expect(rows.map(r => r[0]).sort()).toEqual(Object.keys(ids).sort())
    for (const [name, base, per] of rows) for (const length of ['short', 'scene', 'saga']) {
      const c = choices.find(x => x.name === name && x.length === length)!
      expect([name, c.baseTokens, c.per100Tokens]).toEqual([name, num(base!), num(per!)])
    }
    // 답 길이만큼: 1,000토큰까지 기본, 넘으면 100토큰마다(올림). 화면의 '보통'은 그 길이의 예상 값이고, 그만큼 있으면 긴 방(4만 7천 자)도 시작한다.
    const flash = await resolveChatModel('', 'model:m1:scene'), definition = new ModelRegistry(JSON.parse(process.env.MIRO_MODEL_REGISTRY!)).get('m1')
    expect([0, 1000, 1001, 1700, 2553].map(out => turnAlpha(flash.rate!, out))).toEqual([85, 85, 90, 120, 165])
    expect([flash.floorTokens, flash.expectTokens, flash.capTokens]).toEqual([85, 160, 85 + 5 * 52])
    expect(choices.find(c => c.id === 'model:m1:scene')!.typicalTokens).toBe(160)
    expect((await resolveChatModel('', 'model:m1:saga')).expectTokens).toBe(85 + 5 * 70)
    const starts = (balance: number) => new TurnMeter(turnBudgetUSD(flash, balance), flash.quote.maxInputTokens, flash.quote.maxOutputTokens).reserve({ system: '가'.repeat(47_000), prompt: '', maxTokens: flash.tier.maxOutputTokens } as never, definition) !== null
    expect([starts(500), starts(160), starts(50)]).toEqual([true, true, false])
    // 턴마다 30%: 원가가 더 든 턴은 원가 ÷ 0.7 까지, 그래도 답 길이 값의 20% 는 넘기지 않는다(1달러 1,500원, 1알파 1원).
    const { guardedTurnAlpha } = await import('../chat-models')
    const charge = (out: number, krw: number) => guardedTurnAlpha(flash.rate!, out, krw / 1500, flash.pricing)
    expect([charge(1700, 60), charge(1700, 80), charge(1700, 91), charge(1700, 200), charge(1000, 70)]).toEqual([120, 120, 130, 144, 100])
    // 더 싼 충전 상품(1알파 0.5원)이 생기면 같은 답에 알파를 두 배 받는다.
    vi.stubEnv('MIRO_RECHARGE_PRODUCTS', JSON.stringify([{ id: 'sale', name: 'sale', units: 2000, priceMinor: 1000, currency: 'KRW' }]))
    expect((await resolveChatModel('', 'model:m1:scene')).floorTokens).toBe(170)
  })

  it("opens a room at the '기본' length whatever the work or the model list puts first (12/30)", async () => {
    const { chatModelOptions, defaultLength } = await import('../chat-models')
    const { choices } = await chatModelOptions('')
    expect(choices.length).toBeGreaterThan(0)
    for (const from of ['short', 'plus', 'long', 'saga']) expect(defaultLength(choices, choices[0]!.id.replace(/:[a-z]+$/, `:${from}`))).toBe(choices[0]!.id.replace(/:[a-z]+$/, ':scene'))
    expect(defaultLength(choices, 'model:gone:plus')).toBe('model:gone:plus')
    expect(defaultLength(choices, undefined)).toBeUndefined()
  })
  it('marks only the default model as alpha-free during the voice event, and never as plainly free (12/31)', async () => {
    vi.stubEnv('MIRO_CHAT_MODEL_ID', 'advanced')
    const { choices } = await chatModelOptions('u')
    expect([...new Set(choices.filter(c => c.voiceFree).map(c => c.name))]).toEqual(['advanced'])
    expect(choices.some(c => c.free)).toBe(false)
    vi.stubEnv('MIRO_CHAT_MODEL_ID', '')
    expect((await chatModelOptions('u')).choices.some(c => c.voiceFree)).toBe(false)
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
    // 초안 무료 대화는 이벤트 무료권 모델과 따로다(1/1) — 무료권 모델까지 열리지 않는다.
    expect((await chatModelOptions('u', false, true)).choices.some(c => c.free)).toBe(false)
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
