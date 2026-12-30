import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { db, users, usageLedger, messages } from '@miro/db'
import { AIOrchestrator, ModelRegistry, type AIContext, type GenerationRequest } from '@miro/providers'
import { createRoleplaySession } from '@/lib/simulation/start'
import { runConversationTurn } from '@/lib/simulation/turn'
import { grantRecharge, rechargeBalance } from '../guard'
const fake = vi.hoisted(() => ({ calls: 0, fail: false, out: 100, input: 100 }))
const definition = { id: 'priced', provider: 'openai', providerModelId: 'test-priced', tier: 'standard', capabilities: ['dialogue', 'memory_extraction', 'memory_summary', 'semantic_event'], inputCost: 0.1, outputCost: 0.2, maxContextTokens: 100000, maxOutputTokens: 4096 }
vi.mock('@/lib/simulation/mock-llm', () => {
  const llm = (name: string, context: AIContext) => {
    const model = new ModelRegistry([definition]).models[0]!
    return new AIOrchestrator({ context, explicitModel: model, maxRetries: 0, chain: [{ info: { mode: 'live', name: 'local-fixture', notice: null }, healthCheck: async () => true,
      generate: async (req: GenerationRequest) => {
        fake.calls++
        if (fake.fail) throw new Error('provider_http_400')
        const value = req.task === 'agency_verify' ? { complete: true, blocks: JSON.parse(req.prompt).blocks.map((block: { index: number }) => ({ blockIndex: block.index, noUserClaims: true, boundaryViolation: false, claims: [] })) } : req.task.startsWith('memory_') ? { memories: [] } : req.task === 'semantic_event' ? { events: [] }
          : { rp: { blocks: [{ type: 'dialogue', speaker: name, text: '안녕. 오늘 하루는 어땠어?' }] } }
        return { text: JSON.stringify(value), provider: 'openai', model: 'test-priced', inputTokens: req.task === 'dialogue' ? fake.input : 100, outputTokens: req.task === 'dialogue' ? fake.out : 100, latencyMs: 1 }
      } }] })
  }
  return { resolveRpLLM: llm, auxiliaryLLM: llm }
})
const ids: string[] = []
const describeDb = process.env.DATABASE_URL ? describe : describe.skip
async function fixture(balance: number) {
  const [u] = await db.insert(users).values({ email: `token-turn-${randomUUID()}@miro.test`, displayName: '테스트' }).returning()
  ids.push(u!.id)
  if (balance) await grantRecharge({ userId: u!.id, amount: balance, source: 'grant' })
  const { sessionId } = await createRoleplaySession(u!.id, 'thomas')
  return { userId: u!.id, sessionId, input: '안녕', requestId: randomUUID() }
}
beforeEach(() => { fake.calls = 0; fake.fail = false; fake.out = 100; fake.input = 100; vi.stubEnv('MIRO_MODEL_REGISTRY', JSON.stringify([definition])); vi.stubEnv('MIRO_CHAT_MODEL_ID', '') })
afterEach(() => vi.unstubAllEnvs())
afterAll(async () => { for (const id of ids) await db.delete(users).where(eq(users.id, id)) })
describeDb('priced dialogue delivery', () => {
  it('charges even the former free choice, commits its exact fee with the answer, and replays without another charge', async () => {
    const opts = await fixture(1000)   // 11/10 잔액 500 미만은 대화를 시작하지 않는다
    const r = await runConversationTurn({ ...opts, chatModel: 'miro' })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.tokensCharged).toBeGreaterThan(0)
    expect(await rechargeBalance(opts.userId)).toBe(1000 - r.tokensCharged!)
    const calls = fake.calls
    const retry = await runConversationTurn({ ...opts, chatModel: 'miro' })
    expect(retry.ok).toBe(true)
    expect(fake.calls).toBe(calls)
    expect(await rechargeBalance(opts.userId)).toBe(1000 - r.tokensCharged!)
    const ledgers = await db.select().from(usageLedger).where(eq(usageLedger.userId, opts.userId))
    expect(ledgers).toHaveLength(1)
    expect(ledgers[0]!.status).toBe('committed')
    expect(ledgers[0]!.amount).toBe(r.tokensCharged)
  })
  // 12/30 표에 있는 모델(TURN_RATES)은 기본값 + 답 길이만큼: 3.8 Flash 85 + 넘는 100토큰마다 5(1,000토큰까지 기본).
  it('charges a listed model its base plus the length of the delivered reply', async () => {
    const listed = (providerModelId: string) => vi.stubEnv('MIRO_MODEL_REGISTRY', JSON.stringify([{ ...definition, providerModelId, maxContextTokens: 1048576, maxOutputTokens: 8192, inputCost: 1.5, outputCost: 7.5 }]))
    listed('gemini-3.8-flash')
    for (const [out, alpha] of [[800, 85], [1700, 120], [2553, 165]] as const) {
      fake.out = out
      const opts = await fixture(1000), r = await runConversationTurn({ ...opts, chatModel: 'model:priced:scene' })
      expect([out, r.ok && r.tokensCharged]).toEqual([out, alpha])
      expect(await rechargeBalance(opts.userId)).toBe(1000 - alpha)
    }
    // 원가가 더 든 턴(시험 모델 단가로 입력 60만 토큰 = 90원 → 30% 남기려면 129)은 더 받되, 답 길이 값(85)의 20% 까지만.
    fake.out = 800; fake.input = 600_000
    const heavy = await fixture(1000), topped = await runConversationTurn({ ...heavy, chatModel: 'model:priced:scene' })
    expect(topped.ok && topped.tokensCharged).toBe(102)
    fake.input = 100
    // 그 길이의 예상 값(Fable 기본 길이 1,678)만큼 없으면 AI 를 부르기 전에 막는다.
    listed('claude-fable-5-2')
    const calls = fake.calls, poor = await fixture(1000), blocked = await runConversationTurn({ ...poor, chatModel: 'model:priced:scene' })
    expect([blocked.ok, !blocked.ok && blocked.reason, fake.calls - calls]).toEqual([false, 'usage', 0])
    expect(await rechargeBalance(poor.userId)).toBe(1000)
  })
  // 12/4 보안: 브라우저가 보낸 상한(tokenCeiling)은 서버 견적 아래로 내릴 수 없다 — 숨은 폼 값을 낮게 고쳐 보내도 같은 턴과 같은 값이 빠진다(전엔 그 값까지만 냈다).
  it('does not let a lowered client ceiling cut the charge below what the same turn costs without it', async () => {
    const plain = await fixture(1000), lowered = await fixture(1000)
    const a = await runConversationTurn({ ...plain, chatModel: 'miro' })
    const b = await runConversationTurn({ ...lowered, chatModel: 'miro', tokenCeiling: 1 })
    expect(a.ok).toBe(true)
    expect(b.ok).toBe(true)
    if (a.ok && b.ok) expect(b.tokensCharged).toBe(a.tokensCharged)
  })
  it('rejects an invalid client ceiling without invoking any model', async () => {
    const opts = await fixture(300)
    const r = await runConversationTurn({ ...opts, tokenCeiling: -1 })
    expect(r.ok).toBe(false)
    expect(fake.calls).toBe(0)
    expect(await rechargeBalance(opts.userId)).toBe(300)
  })
  it('rejects an empty wallet before calling any model', async () => {
    const r = await runConversationTurn(await fixture(0))
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toBe('usage')
    expect(fake.calls).toBe(0)
  })
  it('refunds the full reservation and stores no generated answer on failure', async () => {
    const opts = await fixture(300)
    const before = await db.select().from(messages).where(eq(messages.sessionId, opts.sessionId))
    fake.fail = true
    const r = await runConversationTurn(opts)
    expect(r.ok).toBe(false)
    expect(await rechargeBalance(opts.userId)).toBe(300)
    expect(await db.select().from(messages).where(eq(messages.sessionId, opts.sessionId))).toHaveLength(before.length)
  })
})
