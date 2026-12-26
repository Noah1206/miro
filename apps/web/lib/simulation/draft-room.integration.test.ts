import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { characters, conversationRequests, db, roleplaySessions, users } from '@miro/db'
import { AIOrchestrator, ModelRegistry, type AIContext, type GenerationRequest } from '@miro/providers'

// 12/26 초안으로 대화해 보기 — 남은 못 열고, 카본 2턴은 무료이고, 그 방은 대화 수에 안 잡힌다. 게시·이전 글·내리기·댓글 알림까지 한 흐름으로 본다.
const state = vi.hoisted(() => ({ user: '', pushes: [] as string[], profiles: 0, voices: 0 }))
const definition = { id: 'gemini-carbon', provider: 'openai', providerModelId: 'test-carbon', tier: 'standard', capabilities: ['dialogue', 'memory_extraction', 'memory_summary', 'semantic_event'], inputCost: 0.1, outputCost: 0.2, maxContextTokens: 200000, maxOutputTokens: 8000, enabled: true, priority: 1 }
vi.mock('@/lib/simulation/mock-llm', () => {
  const llm = (name: string, context: AIContext) => new AIOrchestrator({ context, explicitModel: new ModelRegistry([definition as never]).models[0]!, maxRetries: 0, chain: [{ info: { mode: 'live', name: 'local-fixture', notice: null }, healthCheck: async () => true,
    generate: async (req: GenerationRequest) => ({ text: JSON.stringify(req.task === 'agency_verify' ? { complete: true, blocks: JSON.parse(req.prompt).blocks.map((b: { index: number }) => ({ blockIndex: b.index, noUserClaims: true, boundaryViolation: false, claims: [] })) }
      : req.task === 'dialogue' ? { rp: { blocks: [{ type: 'dialogue', speaker: name, text: `어서 와. ${randomUUID()}` }] } } : { memories: [], events: [] }), provider: 'openai', model: 'test-carbon', inputTokens: 100, outputTokens: 100, latencyMs: 1 }) }] })
  return { resolveRpLLM: llm, auxiliaryLLM: llm }
})
vi.mock('@/lib/auth', () => ({ requireUser: async () => ({ id: state.user }), currentUser: async () => ({ id: state.user }) }))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('@/lib/push/to-user', () => ({ pushToUser: async (id: string) => { state.pushes.push(id); return { devices: 0, sent: 0, gone: 0 } } }))
vi.mock('@/lib/relationship-profile', async (load) => ({ ...await load<object>(), scheduleRelationshipProfile: async () => { state.profiles++ } }))
vi.mock('@/lib/consent-gate', () => ({ consentRedirect: async () => null }))
vi.mock('@/lib/voice-cast', () => ({ scheduleVoiceCast: async () => { state.voices++ } }))
vi.mock('@/lib/ops/alerts', async (load) => ({ ...await load<object>(), noteCarbonPass: async () => {} }))

import { openDraftRoom, saveCharacter } from '@/app/(main)/create/actions'
import { listVersions, readVersion, setWorkDown, updateCharacter } from '@/app/(main)/my/characters/[id]/edit/actions'
import { playCounts } from '@/lib/home'
import { addComment, countChats } from '@/lib/social'
import { DRAFT_FREE, draftTurnsLeft } from '@/lib/usage/draft-turns'
import { loadSession } from './snapshot'
import { createRoleplaySession } from './start'
import { runConversationTurn } from './turn'

const describeDb = process.env.DATABASE_URL ? describe : describe.skip
const ids: string[] = []
const person = async () => { const [u] = await db.insert(users).values({ email: `draft-${randomUUID()}@miro.test`, displayName: '테스트' }).returning(); ids.push(u!.id); return u!.id }
const form = (intent: 'draft' | 'publish', extra: Record<string, string> = {}) => {
  const f = new FormData()
  for (const [k, v] of Object.entries({ experienceType: 'reality', intent, name: '서린', title: '서점 주인', personality: '말이 짧다.', startingContext: '비 오는 밤의 서점.', hashtags: '로맨스', isPublic: 'on', loreLimit: '2',
    lore: JSON.stringify([{ name: '규칙', keywords: [], content: '밤에는 문을 닫는다.' }, { name: '열쇠', keywords: ['열쇠'], content: '낡은 열쇠.' }, { name: '지도', keywords: ['지도'], content: '낡은 지도.' }]), ...extra })) f.set(k, v)
  return f
}
const say = (userId: string, sessionId: string, input = '안녕') => runConversationTurn({ userId, sessionId, input, requestId: randomUUID(), chatModel: 'miro' })

beforeEach(() => { vi.stubEnv('MIRO_MODEL_REGISTRY', JSON.stringify([definition])); vi.stubEnv('MIRO_CHAT_MODEL_ID', 'gemini-carbon') })
afterEach(() => vi.unstubAllEnvs())
afterAll(async () => { for (const id of ids) await db.delete(users).where(eq(users.id, id)) })

describeDb('draft room', () => {
  it('lets only the owner chat with a draft, free for the first turns, without counting it, and keeps the room after publishing', async () => {
    const owner = await person(), other = await person()
    state.user = owner
    const create = form('draft'); const id = randomUUID(); create.set('creationId', id)
    expect(await saveCharacter(create)).toBe(`/my/characters/${id}/edit`)
    await expect(createRoleplaySession(other, id, { unveil: false })).rejects.toThrow('CHARACTER_NOT_FOUND')
    const { sessionId } = await createRoleplaySession(owner, id, { unveil: false })
    expect(await loadSession(sessionId, other)).toBeNull()
    expect(await loadSession(sessionId, owner)).toMatchObject({ draft: true, ownWork: true, down: null, change: null })

    const first = await say(owner, sessionId, '열쇠랑 지도 어디 있어?')
    expect(first).toMatchObject({ ok: true, tokensCharged: 0, lore: { on: [{ name: '규칙', words: [] }, { name: '열쇠', words: ['열쇠'] }], cut: [{ name: '지도', words: ['지도'] }] } })
    expect(await draftTurnsLeft(owner, id)).toBe(DRAFT_FREE.perWork - 1)
    const [request] = await db.select({ result: conversationRequests.result }).from(conversationRequests).where(eq(conversationRequests.sessionId, sessionId))
    expect((request!.result as { lore?: unknown }).lore).toBeDefined()
    for (let n = 1; n < DRAFT_FREE.perWork; n++) expect((await say(owner, sessionId, `이야기 ${n}`)).ok).toBe(true)
    expect(await draftTurnsLeft(owner, id)).toBe(0)
    const paid = await say(owner, sessionId, '한 번 더')
    expect(paid.ok === false && paid.reason === 'usage' || paid.ok && (paid.tokensCharged ?? 0) > 0).toBe(true)

    // 게시 — 초안 방을 이어 쓰고, 방을 하나 더 만들지 않고, 대화 수는 0 이다.
    expect(await updateCharacter(id, form('publish'))).toBe(`/chat/${sessionId}`)
    expect(await db.select({ id: roleplaySessions.id }).from(roleplaySessions).where(eq(roleplaySessions.characterId, id))).toHaveLength(1)
    expect(await loadSession(sessionId, owner)).toMatchObject({ draft: false })
    expect(await countChats(id)).toBe(0)
    expect((await playCounts([id])).get(id) ?? 0).toBe(0)

    // 다른 사람의 대화는 센다. 이 사람에겐 쓰인 설정을 남기지 않는다.
    const visit = await createRoleplaySession(other, id, { unveil: false })
    await db.update(roleplaySessions).set({ turnCount: 3 }).where(eq(roleplaySessions.id, visit.sessionId))
    expect(await countChats(id)).toBe(3)
    expect((await playCounts([id])).get(id)).toBe(1)
    expect(await loadSession(visit.sessionId, other)).toMatchObject({ ownWork: false, draft: false, down: null, change: null })

    // 달라진 점 → 내리기 → 다시 올리기
    await updateCharacter(id, form('publish', { changeNote: '  2장을   더했어요 ', personality: '말이 짧고 다정하다.' }))
    expect(await loadSession(visit.sessionId, other)).toMatchObject({ change: { text: '2장을 더했어요' } })
    state.user = other
    await expect(setWorkDown(id, true)).resolves.toHaveProperty('error')
    expect(await listVersions(id)).toEqual([])
    state.user = owner
    expect(await setWorkDown(id, true, '그림을 다시 그려요')).toEqual({ ok: true })
    expect(await loadSession(visit.sessionId, other)).toMatchObject({ down: '그림을 다시 그려요' })
    await expect(createRoleplaySession(await person(), id, { unveil: false })).rejects.toThrow('CHARACTER_NOT_FOUND')
    expect(await setWorkDown(id, false)).toEqual({ ok: true })
    expect(await loadSession(visit.sessionId, other)).toMatchObject({ down: null, change: { text: '2장을 더했어요' } })

    // 이전 글 — 새것부터, 첫 저장 글까지. 남은 읽지 못한다.
    const versions = await listVersions(id)
    expect(versions.length).toBe(2)   // 글을 바꾸지 않고 게시한 것은 새 판이 아니다
    const oldest = await readVersion(id, versions.at(-1)!.id)
    expect(oldest).toContainEqual(['personality', '말이 짧다.'])
    expect(await readVersion(id, versions[0]!.id)).toContainEqual(['personality', '말이 짧고 다정하다.'])
    state.user = other
    expect(await readVersion(id, versions[0]!.id)).toBeNull()

    // 댓글 알림 — 하루 한 번, 만든 사람 것에만.
    await addComment(id, owner, '내 댓글'); await addComment(id, other, '재밌어요'); await addComment(id, other, '또 왔어요')
    await vi.waitFor(() => expect(state.pushes).toEqual([owner]))
    const [c] = await db.select({ seen: characters.commentsSeenAt }).from(characters).where(eq(characters.id, id))
    expect(c!.seen).toBeInstanceOf(Date)
  }, 60_000)

  it('does not call the model for a draft nobody has chatted with, only once a room opens or it is published', async () => {
    const owner = await person(); state.user = owner; state.profiles = state.voices = 0
    const id = randomUUID(), create = form('draft'); create.set('creationId', id)
    await saveCharacter(create); await updateCharacter(id, form('draft', { personality: '고침 1' })); await updateCharacter(id, form('draft', { personality: '고침 2' }))
    expect([state.profiles, state.voices]).toEqual([0, 0])
    const opened = await openDraftRoom(id)
    expect(opened).toHaveProperty('href')
    expect([state.profiles, state.voices]).toEqual([1, 1])
    expect(await openDraftRoom(id)).toEqual(opened)   // 있던 방으로 — 다시 부르지 않는다
    expect([state.profiles, state.voices]).toEqual([1, 1])
    await updateCharacter(id, form('draft', { personality: '고침 3' }))   // 대화 중인 초안은 고칠 때마다
    expect([state.profiles, state.voices]).toEqual([2, 2])
    await updateCharacter(id, form('publish', { personality: '고침 4' }))
    expect([state.profiles, state.voices]).toEqual([3, 3])
  }, 60_000)

  it('keeps ten versions and records the text that was there before the first tracked save', async () => {
    const owner = await person(); state.user = owner
    const [c] = await db.insert(characters).values({ ownerId: owner, name: '옛 작품', personality: '예전 소개', isPublic: true }).returning()
    await updateCharacter(c!.id, form('publish', { previousVersion: JSON.stringify([['name', '옛 작품'], ['personality', '예전 소개']]), personality: '새 소개' }))
    const list = await listVersions(c!.id)
    expect(list).toHaveLength(2)
    expect(await readVersion(c!.id, list[1]!.id)).toEqual([['name', '옛 작품'], ['personality', '예전 소개']])
    for (let n = 0; n < 12; n++) await updateCharacter(c!.id, form('publish', { personality: `소개 ${n}` }))
    await updateCharacter(c!.id, form('publish', { personality: '소개 11' }))   // 같은 글은 다시 남기지 않는다
    expect(await listVersions(c!.id)).toHaveLength(10)
  }, 60_000)
})
