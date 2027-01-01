import { randomUUID } from 'node:crypto'
import { eq, inArray } from 'drizzle-orm'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { analyticsEvents, characters, db, roleplaySessions, users, userSettings, worlds } from '@miro/db'
import { testDatabaseUrl } from '../../../tooling/test-database'
import { recommendFor, setTaste, tasteLine } from './taste'

const databaseUrl = process.env.DATABASE_URL
const describeDb = databaseUrl && (() => { try { return !!testDatabaseUrl(databaseUrl) } catch { return false } })() ? describe : describe.skip

describeDb('취향 맞춤', () => {
  const people: string[] = [], works: string[] = []
  afterAll(async () => {
    vi.useRealTimers()
    if (people.length) await db.delete(roleplaySessions).where(inArray(roleplaySessions.userId, people))
    if (works.length) await db.delete(characters).where(inArray(characters.id, works))
    if (people.length) await db.delete(users).where(inArray(users.id, people))
  })
  const person = async () => { const [u] = await db.insert(users).values({ email: `${randomUUID()}@test.invalid` }).returning(); people.push(u!.id); return u!.id }
  const work = async (ownerId: string, audience: 'male' | 'female', genre: string, adultOnly = false) => {
    const [c] = await db.insert(characters).values({ ownerId, name: genre, experienceType: 'chat', personality: 't', isPublic: true, audience, adultOnly }).returning()
    works.push(c!.id)
    const [w] = await db.insert(worlds).values({ characterId: c!.id, name: 'w', genre } as typeof worlds.$inferInsert).returning()
    return { id: c!.id, world: w!.id, genre, relationshipKeywords: [], audience, plays: 3 }
  }
  const play = async (userId: string, w: { id: string; world: string }, turnCount: number, adultSince: Date | null = null) =>
    (await db.insert(roleplaySessions).values({ userId, characterId: w.id, worldId: w.world, turnCount, adultSince } as typeof roleplaySessions.$inferInsert).returning())[0]!.id

  it('시행일 전에는 쓰지 않고, 그 뒤에는 저절로, 언베일은 세지 않고, 끄면 멈추고 이유를 지운다', async () => {
    const me = await person()
    const seed = await work(me, 'male', '로맨스'), near = await work(me, 'male', '로맨스'), far = await work(me, 'male', '스릴러'), girl = await work(me, 'female', '로맨스'), adult = await work(me, 'male', '스릴러', true)
    const all = [far, near, seed, girl, adult]
    const room = await play(me, seed, 40); await play(me, adult, 90); await play(me, far, 0, new Date())
    await db.insert(analyticsEvents).values({ userId: me, event: 'rp_message_sent', props: { sessionId: room } })
    for (let i = 0; i < 3; i++) { const fan = await person(); await play(fan, seed, 30); await play(fan, near, 30) }
    for (let i = 0; i < 3; i++) await db.insert(analyticsEvents).values({ userId: me, event: 'reply_undone', props: { characterId: seed.id, reason: 'repeat' }, createdAt: new Date('2027-02-01T00:00:00Z') })

    vi.useFakeTimers({ now: new Date('2027-01-30T03:00:00Z'), toFake: ['Date'] })
    expect(await recommendFor(me, all, 'male')).toBeNull(); expect(await tasteLine(me)).toBe('')
    vi.setSystemTime(new Date('2027-02-02T03:00:00Z'))
    const got = (await recommendFor(me, all, 'male'))!.map(c => c.id)
    expect(got[0]).toBe(near.id); expect(got).not.toContain(girl.id); expect(got).not.toContain(seed.id)
    expect(await recommendFor(me, all, 'female')).toBeNull()
    expect(await tasteLine(me)).toContain('되풀이하지')

    await setTaste(me, false)
    expect(await recommendFor(me, all, 'male')).toBeNull()
    await setTaste(me, true)
    expect(await tasteLine(me)).toBe('')
    await db.delete(userSettings).where(eq(userSettings.userId, me))
  })
})
