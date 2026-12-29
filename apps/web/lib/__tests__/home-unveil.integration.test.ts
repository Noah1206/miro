import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import { db, characters, characterVisualIdentities, memories, users, userSettings, worlds, roleplaySessions } from '@miro/db'
import * as providers from '@miro/providers'
import { testDatabaseUrl } from '../../../../tooling/test-database'
import { homeUnveilEnabled, setHomeUnveilFor } from '../home-mode'
import { homeCatalog } from '../home'
import { createRoleplaySession } from '../simulation/start'
import { memoryRetriever } from '../ai/memory'
import { listSessions } from '../ops/archive'
import { loadSession } from '../simulation/snapshot'

const describeDb = testDatabaseUrl(process.env.DATABASE_URL) ? describe : describe.skip
const made: string[] = []
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs() })
afterAll(async () => { for (const id of made) await db.delete(users).where(eq(users.id, id)) })
async function owner(verified = true) {
  const [u] = await db.insert(users).values({ email: `home-mode-${randomUUID()}@example.test`, ...(verified ? { adultVerifiedAt: new Date(), maturePolicyAgreedAt: new Date() } : {}) }).returning()
  made.push(u!.id)
  vi.spyOn(providers, 'adultModelReady').mockReturnValue(true)
  return u!.id
}
async function character(userId: string) {
  const [c] = await db.insert(characters).values({ ownerId: userId, name: '모드 분리 확인', personality: '신중한 성인 안내인', age: '30', experienceType: 'chat', startingContext: '닫히기 직전의 기록실에서 잃어버린 편지를 함께 찾는다.' }).returning()
  await db.insert(worlds).values({ characterId: c!.id })
  await db.insert(characterVisualIdentities).values({ characterId: c!.id, baseFace: { eyes: '갈색 눈' } })
  return c!
}
describeDb('home unveil consent and isolated conversations', () => {
  it('never persists an unverified browser request to enable unveil', async () => {
    const userId = await owner(false)
    expect(await setHomeUnveilFor(userId, true, true)).toMatchObject({ ok: false, reason: 'verification' })
    expect(await homeUnveilEnabled(userId)).toBe(false)
  })
  it('reuses persisted verification across off/on cycles without verifying again', async () => {
    const userId = await owner()
    expect(await setHomeUnveilFor(userId, true)).toMatchObject({ ok: true, enabled: true })
    expect(await setHomeUnveilFor(userId, false)).toMatchObject({ ok: true, enabled: false })
    expect(await setHomeUnveilFor(userId, true)).toMatchObject({ ok: true, enabled: true })
    expect(await homeUnveilEnabled(userId)).toBe(true)
    await db.update(users).set({ adultVerifiedAt: null }).where(eq(users.id, userId))
    expect(await homeUnveilEnabled(userId)).toBe(false)
  })
  it('keeps one room across the unveil switch, with its memories, list entry and direct access', async () => {
    const userId = await owner(), c = await character(userId)
    const room = await createRoleplaySession(userId, c.id)
    await db.insert(memories).values({ sessionId: room.sessionId, characterId: c.id, type: 'fact', content: '함께 나눈 약속', importance: 90, persistence: 90, confidence: 90 })
    for (const enabled of [true, false]) {
      await setHomeUnveilFor(userId, enabled)
      expect((await createRoleplaySession(userId, c.id)).sessionId).toBe(room.sessionId)
      expect((await listSessions(userId)).items.map(i => i.id)).toEqual([room.sessionId])
      expect((await loadSession(room.sessionId, userId))!.adult.turn).toBe(enabled)
      expect((await memoryRetriever.retrieve({ sessionId: room.sessionId, userId, query: '약속', limit: 10 }))[0]!.content).toBe('함께 나눈 약속')
    }
    expect((await db.select().from(roleplaySessions).where(eq(roleplaySessions.userId, userId)))).toHaveLength(1)
  })
  it('separates session IDs, memories, archive and direct access when rooms are split, and re-enters each existing conversation', async () => {
    vi.stubEnv('MIRO_INLINE_MIRROR', '0')
    const userId = await owner(), c = await character(userId)
    const normal = await createRoleplaySession(userId, c.id)
    await db.insert(memories).values({ sessionId: normal.sessionId, characterId: c.id, type: 'fact', content: '일반에서만 나눈 약속', importance: 90, persistence: 90, confidence: 90 })
    await setHomeUnveilFor(userId, true)
    const adult = await createRoleplaySession(userId, c.id)
    expect(adult.sessionId).not.toBe(normal.sessionId)
    expect((await db.select().from(roleplaySessions).where(eq(roleplaySessions.id, adult.sessionId)))[0]).toMatchObject({ adultMode: true })
    expect(await memoryRetriever.retrieve({ sessionId: adult.sessionId, userId, query: '약속', limit: 10 })).toEqual([])
    expect((await listSessions(userId)).items.map(i => i.id)).toEqual([adult.sessionId])
    expect(await loadSession(normal.sessionId, userId)).toBeNull()
    expect((await createRoleplaySession(userId, c.id)).sessionId).toBe(adult.sessionId)
    await setHomeUnveilFor(userId, false)
    expect((await createRoleplaySession(userId, c.id)).sessionId).toBe(normal.sessionId)
    expect((await listSessions(userId)).items.map(i => i.id)).toEqual([normal.sessionId])
    expect(await loadSession(adult.sessionId, userId)).toBeNull()
    expect((await memoryRetriever.retrieve({ sessionId: normal.sessionId, userId, query: '약속', limit: 10 }))[0]!.content).toBe('일반에서만 나눈 약속')
  })
  it('concurrent entries create one conversation per mode', async () => {
    const userId = await owner(), c = await character(userId)
    await setHomeUnveilFor(userId, true)
    const runs = await Promise.all([createRoleplaySession(userId, c.id), createRoleplaySession(userId, c.id)])
    expect(new Set(runs.map(r => r.sessionId)).size).toBe(1)
  })
  it('cannot enter an underage character in unveil — the home toggle alone opens a normal room instead of failing', async () => {
    const userId = await owner(), c = await character(userId)
    await db.update(characters).set({ age: '16' }).where(eq(characters.id, c.id))
    await setHomeUnveilFor(userId, true)
    await expect(createRoleplaySession(userId, c.id, { unveil: true })).rejects.toThrow('UNVEIL_UNAVAILABLE')
    const room = await createRoleplaySession(userId, c.id)
    expect((await db.select().from(roleplaySessions).where(eq(roleplaySessions.id, room.sessionId)))[0]).toMatchObject({ adultMode: false, adultSince: null })
  })
  it('opens a normal room for a work without an age (user works) when the home toggle is on', async () => {
    const userId = await owner(), c = await character(userId)
    await db.update(characters).set({ age: null }).where(eq(characters.id, c.id))
    await setHomeUnveilFor(userId, true)
    const room = await createRoleplaySession(userId, c.id)
    expect((await db.select().from(roleplaySessions).where(eq(roleplaySessions.id, room.sessionId)))[0]).toMatchObject({ adultMode: false, adultSince: null })
    expect((await createRoleplaySession(userId, c.id)).sessionId).toBe(room.sessionId)
  })
  // 12/29 나이 칸이 없는 만들기로 올린 '전체 이용자' 작품이 19 토글을 켠 사람의 목록에서 통째로 빠졌다.
  it('lists a public work without an age when the home toggle is on — as a normal-mode card; under-19, student and real-person works stay hidden', async () => {
    const creator = await owner(), viewer = await owner()
    const safe = `/media/character-images/${creator}/a.jpg`, explicit = `/media/character-images/${creator}/unveil-u1.jpg`
    const work = async (over: Partial<typeof characters.$inferInsert>) =>
      (await db.insert(characters).values({ ownerId: creator, name: '목록 확인', personality: '신중한 안내인', isPublic: true, images: [safe, explicit], ...over }).returning())[0]!.id
    const [blank, adult, under, wideDigits, wordAge, student, realPerson] = await Promise.all([
      work({ age: null }), work({ age: '30' }), work({ age: '17' }), work({ age: '１７세' }), work({ age: '미성년' }), work({ age: null, occupation: '고등학생' }), work({ age: null }),
    ])
    await db.insert(characterVisualIdentities).values({ characterId: realPerson, hasRealPersonReference: true })
    // 12/29 나이가 비면 언베일 관문의 낱말만으로는 '여고생'·한 줄 소개의 '17살'이 목록에 나왔다 — 목록에서만 더 넓게 본다(대학생·나이 차이·재벌 3세·동창은 숨기지 않는다).
    const students = await Promise.all([{ tagline: '17살 여고생과의 비밀 과외' }, { role: '여고생' }, { occupation: '고등학교 2학년' }, { occupation: '중학교 3학년' }, { role: '高校生' }, { age: '열일곱 살' }, { tagline: '１６살 소꿉친구' }, { tagline: 'a high school student' }, { tagline: '옆집 학생' }].map(work))
    const grownUps = await Promise.all([{ tagline: '3살 연상 대학생 선배' }, { tagline: '재벌 3세 본부장' }, { occupation: '대학교 2학년' }, { tagline: '고등학교 동창과 10년 만의 재회' }].map(work))
    // 다른 사람에게도, 만든 본인에게도 같다.
    for (const userId of [viewer, creator]) {
      await setHomeUnveilFor(userId, true)
      const items = (await homeCatalog(userId)).items
      expect(items.map(c => c.id)).toEqual(expect.arrayContaining([blank, adult, ...grownUps]))
      for (const hidden of [under, wideDigits, wordAge, student, realPerson, ...students]) expect(items.map(c => c.id)).not.toContain(hidden)
      // 나이를 판정할 수 없는 작품의 카드에는 19 사진을 싣지 않는다 — 언베일 관문을 지나는 작품만 예전처럼 19 카드.
      expect(items.find(c => c.id === blank)).toMatchObject({ veiled: true, images: [safe] })
      expect(items.find(c => c.id === adult)).toMatchObject({ veiled: false, images: [safe, explicit] })
    }
    // 토글을 끄면 예전 그대로 — 나이와 상관없이 다 보이고 모두 일반 모드 카드.
    await setHomeUnveilFor(viewer, false)
    const off = (await homeCatalog(viewer)).items
    expect(off.map(c => c.id)).toEqual(expect.arrayContaining([blank, adult, under, student, ...students]))
    expect(off.find(c => c.id === adult)).toMatchObject({ veiled: true, images: [safe] })
  })
})
