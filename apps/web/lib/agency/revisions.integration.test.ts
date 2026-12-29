import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { asc, eq } from 'drizzle-orm'
import { db, characters, characterRevisions, characterRuntimeStates, contactProfiles, roleplaySessions, users, worlds } from '@miro/db'
import { hashAuthoredCharacter } from '@miro/engine'
import { saveCharacter } from '@/app/(main)/create/actions'
import { updateCharacter } from '@/app/(main)/my/characters/[id]/edit/actions'
import { createRoleplaySession } from '@/lib/simulation/start'
import { loadSession } from '@/lib/simulation/snapshot'
import { resolveRpLLM } from '@/lib/simulation/mock-llm'
import { captureAgencyRevision, pinAgencyRevision, precompileAgencyRevisions, scheduleAgencyCompilation } from './revisions'
import { loadAgencyRuntime } from './runtime'

const effects = vi.hoisted(() => ({
  userId: '', tasks: [] as Array<() => Promise<unknown>>, contexts: [] as Array<Record<string, unknown>>, generations: 0,
}))
vi.mock('@/lib/auth', () => ({ requireUser: async () => ({ id: effects.userId }) }))
vi.mock('@/lib/storage/images', () => ({ resolveCharacterImages: async () => [] }))
// Routine scheduling belongs to a different subsystem; these assertions count revision jobs only.
vi.mock('@/lib/reality/routine', () => ({ characterAvailability: async () => null }))
vi.mock('@/lib/analytics/track', () => ({ track: async () => {} }))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('next/navigation', () => ({ redirect: (url: string) => { throw new Error(`REDIRECT:${url}`) }, notFound: () => { throw new Error('NOT_FOUND') } }))
vi.mock('@/lib/defer', () => ({ afterResponse: async (task: () => Promise<unknown>) => { effects.tasks.push(task) } }))
// 관계 성격표도 저장 뒤 작업이지만 이 파일은 자율성 컴파일 예약만 센다.
vi.mock('@/lib/relationship-profile', () => ({ scheduleRelationshipProfile: async () => {} }))
vi.mock('@/lib/voice-cast', () => ({ scheduleVoiceCast: async () => {} }))
// Synthetic recorded extraction exercises the actual compiler, lease worker and database; never a paid provider.
vi.mock('@/lib/simulation/mock-llm', () => ({ resolveRpLLM: (_name: string, context: Record<string, unknown>) => {
  effects.contexts.push(context)
  return {
    info: { mode: 'mock', name: 'revision-recorded-extraction', notice: 'Synthetic fixture, not live model evaluation.' },
    async generateStructured(opts: { prompt: string; schema: { parse(value: unknown): unknown } }) {
      effects.generations++
      const { document } = JSON.parse(opts.prompt)
      const quote = document.fields['personality.personality']
      return opts.schema.parse({ rules: [{ id: 'authored-personality', domain: 'value', statement: quote,
        source: { field: 'personality.personality', quote }, origin: 'explicit', confidence: 1 }], unresolved: [] })
    },
  }
} }))

const describeDb = process.env.DATABASE_URL ? describe : describe.skip
const owners: string[] = []
async function newUser() {
  const [user] = await db.insert(users).values({ email: `agency-revision-${randomUUID()}@example.test` }).returning()
  owners.push(user!.id)
  return user!.id
}
function form(personality = '약속을 지키고 감정을 절제한다.') {
  const value = new FormData()
  value.set('experienceType', 'reality')
  value.set('creationId', randomUUID())
  for (const [key, text] of Object.entries({ name: '리비전', title: '소개', personality, category: '드라마',
    startingContext: '서울의 서점에서 만난다.', worldSetting: '현대 서울의 서점.', jealousy: '50', initiative: '50', emotionalExpression: '50', isPublic: 'on' })) value.set(key, text)
  return value
}
async function save(value = form()) {
  effects.userId = await newUser()
  expect(await saveCharacter(value)).toMatch(/^\/chat\//)
  const [character] = await db.select().from(characters).where(eq(characters.ownerId, effects.userId))
  const [session] = await db.select().from(roleplaySessions).where(eq(roleplaySessions.characterId, character!.id))
  return { character: character!, session: session!, userId: effects.userId }
}
async function revisions(characterId: string) {
  return db.select().from(characterRevisions).where(eq(characterRevisions.characterId, characterId)).orderBy(asc(characterRevisions.createdAt))
}
async function flush() {
  const tasks = effects.tasks.splice(0)
  for (const task of tasks) await task()
}
beforeEach(() => {
  vi.stubEnv('MIRO_CHARACTER_AGENCY_MODE', 'live')
  vi.stubEnv('MIRO_CHARACTER_AGENCY_SESSIONS', '*')
  effects.tasks = []; effects.contexts = []; effects.generations = 0
})
afterEach(() => vi.unstubAllEnvs())
afterAll(async () => {
  for (const ownerId of owners) {
    await db.delete(characters).where(eq(characters.ownerId, ownerId))
    await db.delete(users).where(eq(users.id, ownerId))
  }
})

describe('disabled revision helpers', () => {
  it('touches neither agency tables nor providers in off mode', async () => {
    vi.stubEnv('MIRO_CHARACTER_AGENCY_MODE', 'off')
    const forbidden = new Proxy({}, { get() { throw new Error('database accessed while off') } }) as Parameters<typeof captureAgencyRevision>[0]
    expect(await captureAgencyRevision(forbidden, 'unused')).toBeNull()
    expect(await pinAgencyRevision(forbidden, 'unused', null)).toBe(false)
    await scheduleAgencyCompilation('unused', 'unused')
    expect(effects.tasks).toEqual([])
    expect(effects.contexts).toEqual([])
  })
})

describeDb('authored revision save/edit/start lifecycle', () => {
  it('starts a standard chat without capturing or compiling agency state', async () => {
    const ownerId = await newUser()
    const viewerId = await newUser()
    const [character] = await db.insert(characters).values({
      ownerId, experienceType: 'chat', isPublic: true, isDraft: false,
      name: '일반 대화', personality: '차분하다.', images: ['https://img.test/chat.png'],
    }).returning({ id: characters.id })
    await db.insert(worlds).values({ characterId: character!.id, location: '서울' })
    // A stale contact setting must not turn a standard character into a Reality one.
    await db.insert(contactProfiles).values({ characterId: character!.id, enabled: true })

    const started = await createRoleplaySession(viewerId, character!.id)
    expect(started.created).toBe(true)
    expect(await revisions(character!.id)).toEqual([])
    expect(await db.select().from(characterRuntimeStates).where(eq(characterRuntimeStates.sessionId, started.sessionId))).toEqual([])
    expect(effects.tasks).toEqual([])
    expect(effects.contexts).toEqual([])
  })

  it('pins the initial pending source when a legacy session first opts in, even if edited before compilation', async () => {
    vi.stubEnv('MIRO_CHARACTER_AGENCY_MODE', 'off')
    const saved = await save()
    vi.stubEnv('MIRO_CHARACTER_AGENCY_MODE', 'live')
    const snapshot = (await loadSession(saved.session.id, saved.userId))!.snapshot
    const provider = resolveRpLLM('Recorded fixture', { userId: saved.userId })
    expect(await loadAgencyRuntime(saved.session.id, saved.userId, snapshot, provider)).toBeNull()
    const [original] = await revisions(saved.character.id)
    expect(original!.status).toBe('pending')
    const [pin] = await db.select().from(characterRuntimeStates).where(eq(characterRuntimeStates.sessionId, saved.session.id))
    expect(pin!.revisionId).toBe(original!.id)
    expect(await updateCharacter(saved.character.id, form('더 솔직하게 감정을 표현한다.'))).toMatch(/^\/character\//)
    await flush()
    const fresh = (await loadSession(saved.session.id, saved.userId))!.snapshot
    expect(fresh.character.personality.personality).toBe('더 솔직하게 감정을 표현한다.')
    const runtime = await loadAgencyRuntime(saved.session.id, saved.userId, fresh, provider)
    expect(runtime!.revision.id).toBe(original!.id)
    expect(runtime!.revision.profile.character.personality.personality).toBe(saved.character.personality)
  })

  it('captures and pins before async compile, preserving old sessions through an edit and a no-op save', async () => {
    const firstForm = form()
    firstForm.set('jealousy', '80'); firstForm.append('agencyExplicitField', 'personality.jealousy')
    const saved = await save(firstForm)
    const [first] = await revisions(saved.character.id)
    expect(first!.status).toBe('pending')
    expect(first!.sourceHash).toBe(hashAuthoredCharacter(first!.authored))
    expect(first!.authored.explicitFields).toContain('personality.jealousy')
    expect(first!.authored.explicitFields).not.toContain('personality.initiative')
    expect(first!.authored.explicitFields).not.toContain('personality.emotionalExpression')
    expect(first!.profile.worldGenre).toBe('드라마')
    expect(first!.authored.fields.worldGenre).toBe('드라마')
    expect(first!.profile.character.appearance).toBeDefined()
    const [pinned] = await db.select().from(characterRuntimeStates).where(eq(characterRuntimeStates.sessionId, saved.session.id))
    expect(pinned!.revisionId).toBe(first!.id)
    expect(effects.generations).toBe(0)

    // Editing before the original compilation finishes must not change the session's source.
    const changed = form('잘못을 인정하고 사과한다.')
    changed.set('jealousy', '80'); changed.set('initiative', '20')
    changed.set('category', '미스터리'); changed.append('agencyExplicitField', 'personality.initiative')
    expect(await updateCharacter(saved.character.id, changed)).toMatch(/^\/character\//)
    const [original, second] = await revisions(saved.character.id)
    expect(original).toEqual(first)
    expect(second!.authored.explicitFields).toEqual(expect.arrayContaining(['personality.jealousy', 'personality.initiative']))
    expect(second!.sourceHash).not.toBe(first!.sourceHash)
    expect((await db.select().from(characterRuntimeStates).where(eq(characterRuntimeStates.sessionId, saved.session.id)))[0]!.revisionId).toBe(first!.id)

    await flush()
    const ready = await revisions(saved.character.id)
    expect(ready.map(row => row.status)).toEqual(['ready', 'ready'])
    expect(ready.map(row => row.providerMode)).toEqual(['mock', 'mock'])
    expect(ready[0]!.compiled!.rules[0]!.statement).toBe(firstForm.get('personality'))
    expect(ready[1]!.compiled!.rules[0]!.statement).toBe(changed.get('personality'))
    expect(effects.contexts.every(context => context.userId === saved.userId && context.workload === 'background' && context.usageUnits === 0)).toBe(true)
    // ai_usage.request_id is a uuid column; anything else makes the budget reservation, and the compile, fail.
    expect(effects.contexts.every(context => /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(String(context.requestId)))).toBe(true)

    expect(await updateCharacter(saved.character.id, changed)).toMatch(/^\/character\//)
    await flush()
    expect(await revisions(saved.character.id)).toEqual(ready)
    expect(effects.generations).toBe(2) // Ready immutable rows cannot be recompiled by repeated saves.

    const viewer = await newUser()
    const next = await createRoleplaySession(viewer, saved.character.id)
    const [newPin] = await db.select().from(characterRuntimeStates).where(eq(characterRuntimeStates.sessionId, next.sessionId))
    expect(newPin!.revisionId).toBe(second!.id)
    expect(newPin!.state.sequence).toBe(0)
    expect((await createRoleplaySession(saved.userId, saved.character.id)).sessionId).toBe(saved.session.id)
    expect((await db.select().from(characterRuntimeStates).where(eq(characterRuntimeStates.sessionId, saved.session.id)))[0]!.revisionId).toBe(first!.id)
  })

  it('does not promote untouched numeric defaults and rolls profile/revision writes back together', async () => {
    const saved = await save()
    const [initial] = await revisions(saved.character.id)
    for (const field of ['personality.jealousy', 'personality.initiative', 'personality.emotionalExpression']) {
      expect(initial!.authored.fields[field]).toBe('50')
      expect(initial!.authored.explicitFields).not.toContain(field)
    }
    await expect(db.transaction(async tx => {
      await tx.update(characters).set({ personality: '롤백될 설정' }).where(eq(characters.id, saved.character.id))
      const pending = await captureAgencyRevision(tx, saved.character.id)
      expect(pending!.sourceHash).not.toBe(initial!.sourceHash)
      throw new Error('save interrupted')
    })).rejects.toThrow('save interrupted')
    expect(await revisions(saved.character.id)).toEqual([initial])
    expect((await db.select().from(characters).where(eq(characters.id, saved.character.id)))[0]!.personality).toBe(saved.character.personality)
  })

  it('captures shadow sources without inserting or changing a session runtime', async () => {
    vi.stubEnv('MIRO_CHARACTER_AGENCY_MODE', 'shadow')
    const saved = await save()
    expect(await revisions(saved.character.id)).toHaveLength(1)
    expect(await db.select().from(characterRuntimeStates).where(eq(characterRuntimeStates.sessionId, saved.session.id))).toHaveLength(0)
    await flush()
    expect(effects.contexts[0]!.shadow).toBe(true)
    const viewer = await newUser()
    const next = await createRoleplaySession(viewer, saved.character.id)
    expect(await db.select().from(characterRuntimeStates).where(eq(characterRuntimeStates.sessionId, next.sessionId))).toHaveLength(0)
  })

  it('with an explicit session cohort, saves and edits still capture, but a session is pinned only once it is listed', async () => {
    // 10/2 부터 저장은 코호트와 무관하게 잡는다 — 미로 캐릭터는 첫 대화의 첫 마디부터 그 사람이어야 해서(revisions.ts captureAllowed).
    // 코호트는 세션 쪽만 가른다: 목록에 없는 세션은 판을 고정하지 않고 자율성 경로로 들어가지 않는다.
    vi.stubEnv('MIRO_CHARACTER_AGENCY_SESSIONS', randomUUID())
    const saved = await save()
    expect((await revisions(saved.character.id)).map((r) => r.status)).toEqual(['pending'])
    expect(effects.tasks).toHaveLength(1)
    expect(await updateCharacter(saved.character.id, form('편집도 잡는다.'))).toMatch(/^\/character\//)
    expect(await revisions(saved.character.id)).toHaveLength(2)
    const snapshot = (await loadSession(saved.session.id, saved.userId))!.snapshot
    const llm = resolveRpLLM('Recorded fixture', { userId: saved.userId })
    expect(await loadAgencyRuntime(saved.session.id, saved.userId, snapshot, llm)).toBeNull()
    const runtimeOf = async () => (await db.select().from(characterRuntimeStates).where(eq(characterRuntimeStates.sessionId, saved.session.id)))[0]
    expect((await runtimeOf())?.revisionId ?? null).toBeNull()
    vi.stubEnv('MIRO_CHARACTER_AGENCY_SESSIONS', saved.session.id)
    expect(await loadAgencyRuntime(saved.session.id, saved.userId, snapshot, llm)).toBeNull() // 잡혔지만 아직 정리 전
    const pinnedId = (await runtimeOf())!.revisionId
    const pinned = (await revisions(saved.character.id)).find((r) => r.id === pinnedId)
    expect(pinned?.status).toBe('pending')
    await flush()
    expect((await revisions(saved.character.id)).find((r) => r.id === pinnedId)!.status).toBe('ready')
    expect(effects.contexts.at(-1)).toMatchObject({ userId: saved.userId, workload: 'background', usageUnits: 0 })
  })

  it('does not capture or enqueue on ordinary saves when disabled, or on unauthorized edits', async () => {
    vi.stubEnv('MIRO_CHARACTER_AGENCY_MODE', 'off')
    const saved = await save()
    expect(await revisions(saved.character.id)).toEqual([])
    expect(effects.tasks).toEqual([])
    vi.stubEnv('MIRO_CHARACTER_AGENCY_MODE', 'live')
    effects.userId = await newUser()
    await expect(updateCharacter(saved.character.id, form('남의 캐릭터 변경'))).rejects.toThrow('NOT_FOUND')
    expect(await revisions(saved.character.id)).toEqual([])
    expect(effects.tasks).toEqual([])
  })

  // 12/29 임시저장할 때마다 강한 모델로 성격 규칙을 정리했다 — 초안의 판은 방이 쓰거나 게시할 때만 정리한다(저장 예약·스케줄러 둘 다).
  it('compiles a draft revision only once a room uses it or the work is published, not on every draft save', async () => {
    await precompileAgencyRevisions()   // 앞선 시험이 남긴 캐릭터의 판을 먼저 거둔다 — 아래에서 이 초안의 판이 스케줄러가 보는 가장 새 대기 판이 되게
    effects.userId = await newUser()
    const draft = (personality: string) => { const value = form(personality); value.set('intent', 'draft'); return value }
    const first = draft('말이 짧다.'), id = String(first.get('creationId'))
    const state = async () => (await revisions(id)).map(row => `${row.status}:${row.attempts}`)
    expect(await saveCharacter(first)).toBe(`/my/characters/${id}/edit`)
    await updateCharacter(id, draft('고침 1'))
    await updateCharacter(id, draft('고침 2'))
    expect(effects.tasks).toEqual([])
    await precompileAgencyRevisions()
    expect(await state()).toEqual(['pending:0', 'pending:0', 'pending:0'])

    // 방을 열면 그 방이 쓰는 판을 정리한다 — 응답 뒤 작업이 유실돼도 스케줄러가 거둔다.
    await createRoleplaySession(effects.userId, id, { unveil: false })
    expect(effects.tasks.splice(0)).toHaveLength(1)
    await precompileAgencyRevisions()
    expect(await state()).toEqual(['pending:0', 'pending:0', 'ready:1'])

    // 방이 있는 초안을 다시 임시저장해도 새 판은 어느 방도 쓰지 않는다. 글을 바꾸지 않고 게시하면 대기 중이던 그 판을 정리한다.
    await updateCharacter(id, draft('고침 3'))
    expect(effects.tasks).toEqual([])
    await precompileAgencyRevisions()
    expect(await state()).toEqual(['pending:0', 'pending:0', 'ready:1', 'pending:0'])
    expect(await updateCharacter(id, form('고침 3'))).toMatch(/^\/chat\//)
    await flush()
    expect(await state()).toEqual(['pending:0', 'pending:0', 'ready:1', 'ready:1'])
  })
})
