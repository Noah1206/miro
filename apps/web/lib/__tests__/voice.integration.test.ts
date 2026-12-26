import { createHash, randomUUID } from 'node:crypto'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { eq, inArray } from 'drizzle-orm'
import { db, users, characters, officialVoices } from '@miro/db'
import { saveCharacter } from '@/app/(main)/create/actions'
import { updateCharacter } from '@/app/(main)/my/characters/[id]/edit/actions'
import { selectableVoice, voiceOptions } from '../voice'
import { testDatabaseUrl } from '../../../../tooling/test-database'

const auth = vi.hoisted(() => ({ userId: '' }))
vi.mock('@/lib/auth', () => ({ requireUser: async () => ({ id: auth.userId }) }))
vi.mock('@/lib/storage/images', () => ({ resolveCharacterImages: async () => [] }))
vi.mock('@/lib/analytics/track', () => ({ track: async () => {} }))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('next/navigation', () => ({ redirect: (url: string) => { throw new Error(`REDIRECT:${url}`) }, notFound: () => { throw new Error('NOT_FOUND') } }))

const describeDb = testDatabaseUrl(process.env.DATABASE_URL) ? describe : describe.skip
const tag = randomUUID().slice(0, 8)
const active = `it-on-${tag}`, retired = `it-off-${tag}`
const users_: string[] = []
afterAll(async () => {
  if (!process.env.DATABASE_URL) return
  for (const id of users_) { await db.delete(characters).where(eq(characters.ownerId, id)); await db.delete(users).where(eq(users.id, id)) }
  await db.delete(officialVoices).where(inArray(officialVoices.id, [active, retired]))
})

async function creator(voiceId: string, experienceType: 'chat' | 'reality') {
  const [u] = await db.insert(users).values({ email: `voice-${randomUUID()}@example.test` }).returning()
  auth.userId = u!.id; users_.push(u!.id)
  const fd = new FormData()
  for (const [k, v] of Object.entries({ creationId: randomUUID(), experienceType, name: '목소리 테스트', title: 'hi', personality: 'calm', startingContext: 'at home', voiceId })) fd.set(k, v)
  const target = await saveCharacter(fd)
  expect(target).toMatch(/^\/chat\//)
  expect(await saveCharacter(fd)).toBe(target)
  const [c] = await db.select().from(characters).where(eq(characters.ownerId, u!.id))
  return { c: c!, userId: u!.id, fd }
}

describeDb('official voices in Miro', () => {
  it('lists only active voices, and creators can only save a voice that is active right now', async () => {
    const record = { provider: 'chatterbox' as const, samples: [], rights: { basis: 'own_voice' }, approval: { decision: 'approved' } }
    const artifact = (seed: string) => createHash('sha256').update(seed).digest('hex')
    await db.insert(officialVoices).values([
      { id: active, label: '맑은 소년', providerVoiceId: artifact(active), status: 'active', ...record },
      { id: retired, label: '내린 목소리', providerVoiceId: artifact(retired), status: 'retired', retiredAt: new Date(), ...record },
    ])
    const options = await voiceOptions(randomUUID())
    expect(options).toContainEqual({ id: active, label: '맑은 소년', mine: false, image: null, gender: null, description: null })
    expect(options.map(o => o.id)).not.toContain(retired)
    // 엔진 쪽 목소리 ID 는 싣지 않는다.
    expect(Object.keys(options[0]!).sort()).toEqual(['description', 'gender', 'id', 'image', 'label', 'mine'])
    expect(await selectableVoice(retired, randomUUID())).toBeNull()
    expect(await selectableVoice('nope', randomUUID())).toBeNull()

    for (const type of ['chat', 'reality'] as const) {
      const { c, fd } = await creator(active, type)
      expect(c.voiceId).toBe(active)
      expect(c.experienceType).toBe(type)
      fd.set('voiceId', retired)
      expect(await updateCharacter(c.id, fd)).toBe(`/character/${c.id}`)
      expect((await db.select().from(characters).where(eq(characters.id, c.id)))[0]!.voiceId).toBeNull()
      expect((await creator('made-up', type)).c.voiceId).toBeNull()
    }
  })
})
