import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PgDialect } from 'drizzle-orm/pg-core'
const h = vi.hoisted(() => ({ row: null as any, user: { id: 'owner-only' } as any, queries: [] as any[], selectCalls: 0, ready: true, speak: vi.fn(), stream: vi.fn(), alpha: 10_000, pass: false, turning: false, spend: vi.fn(), beta: 5 }))
vi.mock('@miro/db', async () => {
  const schema = await import('../../../../packages/db/src/schema/index')
  return { ...schema, sql: (await import('drizzle-orm')).sql, db: { select: vi.fn(() => {
    h.selectCalls++
    let table: unknown
    const q: any = { from: (t: unknown) => { table = t; return q }, innerJoin: (_t: unknown, sql: unknown) => { h.queries.push(sql); return q },
      leftJoin: () => q, where: (sql: unknown) => { h.queries.push(sql); return q },
      limit: async () => table === schema.userSettings ? [{ language: 'ko' }] : h.row ? [h.row] : [] }
    return q
  }) } }
})
vi.mock('@/lib/auth', () => ({ currentUser: async () => h.user }))
// 11/10 합성 횟수 한도(분당 30·하루 600)는 DB 트랜잭션으로 센다 — 이 테스트의 가짜 DB 밖이라 늘 통과시킨다.
vi.mock('@/lib/usage/user-quota', () => ({ takeUserQuota: async () => true, takeVoiceWake: async () => true }))
// 12/25 알파가 부족하면 음성도 멈춘다 — 잔액·무료권·진행 중 턴과 베타 차감은 여기서 정한다.
vi.mock('@/lib/usage/guard', async importOriginal => ({ ...await importOriginal<object>(), usageStatus: async () => ({ remaining: 0, rechargeRemaining: h.alpha }) }))
vi.mock('@/lib/usage/creator-reward', () => ({ accrueVoiceReward: vi.fn(), carbonPassActive: async () => h.pass }))
vi.mock('@/lib/simulation/live-turns', () => ({ liveTurn: () => null, turnInProgress: () => h.turning }))
vi.mock('@/lib/speech/beta', () => ({ betaOn: () => true, spendBetaMinute: h.spend, betaMinutes: async () => h.beta }))
vi.mock('@miro/providers', () => ({ resolveTts: () => h.ready ? { speak: h.speak, speakStream: h.stream } : null }))
import { POST } from '../../app/api/tts/route'
const sessionId = '12345678-1234-1234-1234-123456789012', messageId = '12345678-1234-1234-1234-123456789013'
const req = (extra: object = {}) => new Request('http://localhost/api/tts', { method: 'POST', body: JSON.stringify({ sessionId, messageId, ...extra }) })
beforeEach(() => {
  vi.stubEnv('MIRO_FEATURE_CHARACTER_VOICE','1')
  vi.stubEnv('MIRO_TTS_QUEUE_ENABLED','0')
  h.user = { id: 'owner-only' }; h.queries = []; h.selectCalls = 0; h.ready = true
  h.alpha = 10_000; h.pass = false; h.turning = false; h.beta = 5; h.spend.mockReset().mockResolvedValue(true)
  h.speak.mockReset().mockResolvedValue({ audio: new ArrayBuffer(2), contentType: 'audio/wav' })
  h.row = { role: 'character', name: '토마스', voice: 'male-a', voiceStatus: 'active', content: 'whole text', blocks: [
    { type: 'narrative', text: '서술은 읽지 않는다.' },
    { type: 'dialogue', speaker: '토마스', text: '여기 있어.', delivery: { emotion: 'hurt', tone: 'whisper', pace: 'slow', intensity: 'soft', pauseAfterMs: 450 } },
    { type: 'dialogue', speaker: '토마스', text: '반가워.', delivery: { emotion: 'happy', tone: 'playful', pauseAfterMs: 100 } },
  ] }
})
afterEach(()=>vi.unstubAllEnvs())
describe('authenticated committed dialogue to TTS', () => {
  it('takes no beta for waking or listening while there is not enough alpha for a reply, but still replays', async () => {
    h.alpha = 499
    const wake = await POST(req({ wake: true }))
    expect(wake.status).toBe(409); expect(await wake.json()).toEqual({ error: 'alpha_balance_low' })
    expect((await POST(req({ beat: true }))).status).toBe(204)
    expect(h.spend).not.toHaveBeenCalled()
    h.pass = true   // 무료권이 있어도 카본이 아닌 모델을 고른 동안에는 답을 못 받는다
    expect((await POST(req({ wake: true, free: false }))).status).toBe(409)
    h.pass = false
    expect((await POST(req({ part: 0 }))).status).toBe(200)
    expect(h.spend).toHaveBeenCalledOnce()
    expect((await POST(req({ beat: true }))).status).toBe(204)
    expect(h.spend).toHaveBeenCalledOnce()
  })
  it.each([['enough alpha', { alpha: 500 }], ['a carbon pass', { alpha: 0, pass: true }], ['a reply in progress', { alpha: 0, turning: true }]])('wakes with %s without taking beta yet', async (_name, state) => {
    Object.assign(h, state)
    expect((await POST(req({ wake: true }))).status).toBe(204)
    expect(h.spend).not.toHaveBeenCalled()
  })
  it('does not call the sleeping voice server when someone without beta turns voice on and off', async () => {
    vi.useFakeTimers(); vi.stubEnv('MIRO_VOICE_UPLOAD_URL', 'http://voice.test')
    const call = vi.fn(async (_url: string) => new Response(null)); vi.stubGlobal('fetch', call)
    const leave = async () => { await POST(req({ leave: true })); await vi.advanceTimersByTimeAsync(2100) }
    try {
      await leave(); h.user = { id: 'no-beta' }; h.beta = 0   // 앞 시험의 듣는 사람을 내보내고
      expect((await POST(req({ wake: true }))).status).toBe(402); await leave()
      expect(call).not.toHaveBeenCalled()
      h.beta = 5
      expect((await POST(req({ wake: true }))).status).toBe(204); await leave(); await leave()
      expect(call.mock.calls.map(c => c[0])).toEqual(['http://voice.test/hold?active=1', 'http://voice.test/hold?active=0'])
    } finally { vi.unstubAllGlobals(); vi.useRealTimers() }
  })
  it('keeps the server up when a listener leaves during the free hours, and from 15 minutes before', async () => {
    vi.useFakeTimers(); vi.stubEnv('MIRO_VOICE_UPLOAD_URL', 'http://voice.test')
    const call = vi.fn(async (_url: string) => new Response(null)); vi.stubGlobal('fetch', call)
    const at = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString()
    try {
      vi.stubEnv('MIRO_VOICE_FREE', `${at(14)},${at(60)}`)
      expect((await POST(req({ wake: true }))).status).toBe(204)
      await POST(req({ leave: true })); await vi.advanceTimersByTimeAsync(2100)
      expect(call.mock.calls.map(c => c[0])).toEqual(['http://voice.test/hold?active=1'])
      vi.stubEnv('MIRO_VOICE_FREE', `${at(-60)},${at(-1)}`)
      await POST(req({ leave: true })); await vi.advanceTimersByTimeAsync(2100)
      expect(call.mock.calls.at(-1)![0]).toBe('http://voice.test/hold?active=0')
    } finally { vi.unstubAllGlobals(); vi.useRealTimers() }
  })
  it('takes beta only from the first sound: not while waiting for the server, not when the voice could not be made', async () => {
    h.user = { id: 'waiting-listener' }
    const beat = async () => { expect((await POST(req({ beat: true }))).status).toBe(204) }
    await POST(req({ wake: true })); await beat(); await beat()
    h.speak.mockRejectedValueOnce(new Error('down'))
    expect((await POST(req({ part: 0 }))).status).toBe(502); await beat()
    expect(h.spend).not.toHaveBeenCalled()
    expect((await POST(req({ part: 0 }))).status).toBe(200)
    expect(h.spend).toHaveBeenCalledOnce()
    await beat(); expect(h.spend).toHaveBeenCalledTimes(2)   // 듣기 시작한 뒤로는 1분마다(같은 분은 spendBetaMinute 가 한 번만 뺀다)
    h.spend.mockResolvedValue(false); expect((await POST(req({ beat: true }))).status).toBe(402)
  })
  it('takes beta for a streamed voice when the first piece of sound goes out, and nothing for an empty stream', async () => {
    h.user = { id: 'stream-listener' }
    const pieces = (list: number[]) => ({ sampleRate: 44100, stream: new ReadableStream<Uint8Array>({ start(c) { for (const n of list) c.enqueue(new Uint8Array(n)); c.close() } }) })
    h.stream.mockResolvedValueOnce(pieces([]))
    await (await POST(req({ part: 0, stream: true }))).arrayBuffer(); expect(h.spend).not.toHaveBeenCalled()
    h.stream.mockResolvedValueOnce(pieces([0, 8820, 8820]))
    const res = await POST(req({ part: 0, stream: true })); await res.arrayBuffer()
    expect(res.status).toBe(200); expect(h.spend).toHaveBeenCalledOnce()
  })
  it('never lets someone without beta start the voice, but lets the minute already paid finish', async () => {
    h.user = { id: 'empty-listener' }; h.beta = 0
    expect((await POST(req({ part: 0 }))).status).toBe(402); expect(h.speak).not.toHaveBeenCalled()
    h.beta = 1; expect((await POST(req({ part: 0 }))).status).toBe(200)
    h.beta = 0; expect((await POST(req({ part: 0 }))).status).toBe(200)
  })
  it('blocks even legacy synchronous requests before database or provider work when voice is deferred',async()=>{
    vi.stubEnv('MIRO_FEATURE_CHARACTER_VOICE','0')
    expect((await POST(req({part:0}))).status).toBe(404)
    expect(h.selectCalls).toBe(0)
    expect(h.speak).not.toHaveBeenCalled()
  })
  it('returns only a playback plan, without paid synthesis', async () => {
    const res = await POST(req({ plan: true }))
    // 11/11: 같은 사람이 이어 하는 말은 한 덩이로 묶어 한 번에 합성한다 — 쉼은 묶음의 마지막 줄 것.
    expect(await res.json()).toEqual({ segments: [{ part: 0, pauseAfterMs: 100 }] })
    expect(h.speak).not.toHaveBeenCalled()
    const dialect = new PgDialect()
    const params = h.queries.flatMap(sql => dialect.sqlToQuery(sql).params)
    expect(params).toContain('owner-only'); expect(params).toContain(messageId); expect(params).toContain(sessionId)
  })
  it('uses the selected stored utterance and directions, ignoring forged client text, voice and delivery', async () => {
    const res = await POST(req({ part: 0, text: 'forged', voice: 'other', delivery: { emotion: 'angry' } }))
    expect(res.status).toBe(200)
    expect(h.speak).toHaveBeenCalledOnce()
    // 묶음의 감정·말투는 첫 줄 것, 쉼은 마지막 줄 것(11/11).
    expect(h.speak.mock.calls[0]![0]).toEqual({ text: '여기 있어. 반가워.', voice: 'male-a', language: 'ko', style: 'whisper',
      delivery: { emotion: 'hurt', tone: 'whisper', pace: 'slow', intensity: 'soft', pauseAfterMs: 100 } })
    expect(h.speak.mock.calls[0]![1]).toBeInstanceOf(AbortSignal)
  })
  // 11/11: 한 사람의 이어진 두 줄은 한 덩이다 — 둘째 덩이는 없으므로 고를 수 없다(줄마다의 감정은 한 턴 합성의 parts 로 넘어간다, voice-delivery 테스트).
  it('has no second part to select when one speaker says both lines', async () => {
    expect((await POST(req({ part: 1 }))).status).toBe(400)
    expect(h.speak).not.toHaveBeenCalled()
  })
  it('rejects unauthenticated, missing, non-character and out-of-range requests without synthesis', async () => {
    h.user = null; expect((await POST(req())).status).toBe(401); expect(h.selectCalls).toBe(0)
    vi.stubEnv('MIRO_TTS_QUEUE_ENABLED','0')
  h.user = { id: 'owner-only' }; h.row = null; expect((await POST(req())).status).toBe(404)
    h.row = { role: 'user' }; expect((await POST(req())).status).toBe(403)
    expect((await POST(req({ part: -1 }))).status).toBe(400)
    expect(h.speak).not.toHaveBeenCalled()
  })
  it('does not synthesize narration-only messages and reports backend failures without voice substitution', async () => {
    const saved = h.row
    h.row = { ...saved, blocks: [{ type: 'narrative', text: '서술뿐인 답.' }, { type: 'action', text: '고개를 든다.' }] }
    expect((await POST(req({ plan: true }))).status).toBe(204)
    // 11/17: 속마음은 읽는다 — 속마음뿐인 답도 읽을 덩이가 하나 있다.
    h.row = { ...saved, blocks: [{ type: 'thought', text: '속마음' }] }
    expect(await (await POST(req({ plan: true }))).json()).toEqual({ segments: [{ part: 0, pauseAfterMs: 0 }] })
    h.row = saved; h.ready = false; expect((await POST(req({ plan: true }))).status).toBe(503)
    h.ready = true; h.speak.mockRejectedValue(new Error('private provider body'))
    const res = await POST(req({ part: 0 })); expect(res.status).toBe(502)
    expect(await res.json()).toEqual({ error: 'voice_generation_failed' })
  })
})
