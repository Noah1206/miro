import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { like } from 'drizzle-orm'
import { db, aiBudgetCounters } from '@miro/db'
import { importWork } from '../import'
import { testDatabaseUrl } from '../../../../../../tooling/test-database'

// 한도(DB)만 진짜 — 로그인·AI·저장은 가짜로 바꾼다.
const fake = vi.hoisted(() => ({ userId: '', ask: vi.fn(), save: vi.fn() }))
vi.mock('@/lib/auth', () => ({ requireUser: async () => ({ id: fake.userId }) }))
vi.mock('@/lib/simulation/room-adult', () => ({ userAdult: async () => false }))
vi.mock('@miro/providers', async original => ({ ...(await original<typeof import('@miro/providers')>()), createAI: () => ({ execute: fake.ask }) }))
vi.mock('../actions', () => ({ saveCharacter: fake.save }))

const describeDb = testDatabaseUrl(process.env.DATABASE_URL) ? describe : describe.skip
const work = { name: '서린', tagline: '비밀을 숨긴 서점 주인', description: '말이 짧다.', worldSetting: '서울', rules: '', startingContext: '밤', intro: [{ role: 'character' as const, text: '왔어?' }],
  scenes: [], lore: [], examples: [], statusFormat: '', playGuide: '', firstReplies: [], hashtags: [], creatorComment: '', audience: 'male' as const }
const text = '서점 주인 서린의 설정. '.repeat(5)
const AI_FAILED = { error: '글을 나누지 못했어요. 조금 줄여서 다시 해 주세요.' }, SAVE_FAILED = { error: '옮긴 내용을 저장하지 못했어요. 다시 해 주세요.' }, OVER = { error: '오늘은 더 옮길 수 없어요. 내일 다시 해 주세요.' }

const made: string[] = []
function member() {
  fake.userId = randomUUID(); made.push(fake.userId)
  fake.ask.mockReset(); fake.save.mockReset().mockResolvedValue('/my/characters/x/edit')
}
afterEach(() => vi.restoreAllMocks())
afterAll(async () => { for (const id of made) await db.delete(aiBudgetCounters).where(like(aiBudgetCounters.key, `%:user:${id}:%`)) })

// 12/29 옮겨오기가 실패해도 하루 10회가 깎였고, 응답 제한(약 100초)을 넘기면 화면은 실패인데 초안이 생겼다.
describeDb('import limits', () => {
  it('does not count failed imports, never lets more than ten succeed, and stops returning the count after twenty failures', async () => {
    member()
    fake.ask.mockRejectedValue(new Error('provider_error'))
    for (let i = 0; i < 12; i++) expect(await importWork(text)).toEqual(AI_FAILED)
    fake.ask.mockResolvedValue(work); fake.save.mockRejectedValueOnce(new Error('db'))
    expect(await importWork(text)).toEqual(SAVE_FAILED)
    // 실패 13번 뒤에도 열 번이 그대로 남아 있다 — 동시에 15번 눌러도 열 번만 성공한다.
    const results = await Promise.all(Array.from({ length: 15 }, () => importWork(text)))
    expect(results.filter(r => 'href' in r)).toHaveLength(10)
    expect(results.filter(r => 'error' in r)).toEqual(Array(5).fill(OVER))

    // 실패만 되풀이하면 스무 번까지만 돌려준다 — 서른 번째 뒤로는 AI 를 부르지 않는다.
    member()
    fake.ask.mockRejectedValue(new Error('provider_error'))
    for (let i = 0; i < 30; i++) expect(await importWork(text)).toEqual(AI_FAILED)
    expect(await importWork(text)).toEqual(OVER)
    expect(fake.ask).toHaveBeenCalledTimes(30)
  })

  it('gives up at the deadline without saving a draft, even when the AI answers later, and does not count that attempt', async () => {
    member()
    const timeout = AbortSignal.timeout.bind(AbortSignal)
    vi.spyOn(AbortSignal, 'timeout').mockImplementationOnce(() => timeout(20))
    fake.ask.mockImplementation(() => new Promise(resolve => setTimeout(() => resolve(work), 80)))
    // 8,000자를 넘는 원고 — 조각을 동시에 보내는 길.
    expect(await importWork('서점 주인 서린의 설정.\n\n'.repeat(800))).toEqual(AI_FAILED)
    expect(fake.ask.mock.calls.length).toBeGreaterThan(1)
    expect(fake.ask.mock.calls.every(([request]) => request.signal.aborted)).toBe(true)
    await new Promise(resolve => setTimeout(resolve, 120))
    expect(fake.save).not.toHaveBeenCalled()

    fake.ask.mockReset().mockResolvedValue(work)
    for (let i = 0; i < 10; i++) expect(await importWork(text)).toEqual({ href: '/my/characters/x/edit', cuts: [] })
    expect(await importWork(text)).toEqual(OVER)
  })
})
