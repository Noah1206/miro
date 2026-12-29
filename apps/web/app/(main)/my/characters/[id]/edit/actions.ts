'use server'
import { defaultSessionPolicy } from '@miro/config'
import { ownedSite, removeSite } from '@/lib/work-site'
import { introMessages, introScenes } from '@/lib/intro-dialogue'

import { notFound } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { and, desc, eq, isNull, sql } from 'drizzle-orm'
import { characterVersions, db, messages, characters, worlds, contactProfiles, roleplaySessions, worldStates, relationships, characterVisualIdentities } from '@miro/db'
import { requireUser } from '@/lib/auth'
import { isMinor } from '@/lib/payments/minor'
import { getOwnedCharacter } from '@/lib/owned'
import { track } from '@/lib/analytics/track'
import { resolveCharacterImages } from '@/lib/storage/images'
import { parseCharacterForm, saveErrorOf, stripAdult, type SaveError } from '@/app/(main)/create/parse'
import { captureAgencyRevision, pinAgencyRevision, scheduleAgencyCompilation } from '@/lib/agency/revisions'
import { inWrittenOrder } from '@/lib/simulation/commit'
import { selectableEnsemble, selectableVoice } from '@/lib/voice'
import { scheduleRelationshipProfile } from '@/lib/relationship-profile'
import { scheduleVoiceCast } from '@/lib/voice-cast'
import { noteCarbonPass } from '@/lib/ops/alerts'
import { isForm } from '@/lib/form-input'
import { keepVersion } from '@/lib/character-versions'
import { isUuid } from '@/lib/uuid'
import { msg } from '@/lib/i18n'

/**
 * 편집 저장. 만들기와 같은 폼, 같은 읽는 법(parse.ts).
 * - 임시저장 상태에서 등록하면 그때 세션을 만들고 역할극으로 들어간다.
 * - 이미 등록한 캐릭터는 저장 후 소개 페이지로 돌아간다.
 * - 외형이 바뀌면 version 을 올려 이전 외형으로 만든 이미지를 재사용하지 않는다.
 */
/** 12/19 편집 폼이 부르는 저장 — 고칠 수 있는 실패는 오류 코드로 돌려준다(만들기의 saveCharacterForm 과 같다). */
export async function updateCharacterForm(characterId: string, form: FormData): Promise<string | { error: SaveError }> {
  if (!isForm(form)) return { error: 'NAME_REQUIRED' }
  try { return await updateCharacter(characterId, form) } catch (e) { const code = saveErrorOf(e); if (code) return { error: code }; throw e }
}

export async function updateCharacter(characterId: string, form: FormData): Promise<string> {
  if (!isForm(form)) throw new Error('NAME_REQUIRED')
  const user = await requireUser()
  const owned = await getOwnedCharacter(characterId, user.id)
  if (!owned) notFound()

  const p = parseCharacterForm(form, owned.character.experienceType)
  if (await isMinor(user.id)) stripAdult(p)
  // 편집기는 기본 도입부만 다룬다 — 다른 시작 상황(scene 이 붙은 인트로, 10/5)은 그대로 남긴다.
  const [firstScene] = introScenes(owned.character.sampleDialogue)
  // 11/10: 만들기 화면이 다른 시작 설정도 다루면(extraScenesPresent) 폼이 보낸 장면이 전부다 — 지운 장면은 지운 것이다.
  if (form.get('extraScenesPresent') !== '1') p.character.sampleDialogue = [...p.character.sampleDialogue,
    ...owned.character.sampleDialogue.filter((t) => t.purpose === 'intro' && (t.scene ?? '') !== (firstScene ?? ''))]
  const wasDraft = owned.character.isDraft
  const stillDraft = wasDraft && !p.publish
  const publishNow = wasDraft && p.publish
  const nowPublic = publishNow || (!wasDraft && owned.character.isPublic)
  const changeNote = String(form.get('changeNote') ?? '').replace(/\s+/g, ' ').trim().slice(0, 100)

  // 사진 — 만들기(actions.ts)와 같은 규칙.
  const images = await resolveCharacterImages(form, user.id)
  const voiceId = await selectableVoice(p.voiceId, user.id)
  // 12/26 폼은 만든 사람이 추가한 인물만 보낸다. 공식 작품(slug)의 나머지 이름은 운영자가 목소리를 정해 둔 것이라 남기고,
  // 유저 작품의 나머지는 저장 뒤 AI 가 지금 글에서 다시 뽑는다(지운 이름이 대화방 목록에 남지 않게).
  const ensembleVoices = { ...(owned.character.slug ? owned.character.ensembleVoices : {}), ...await selectableEnsemble(p.ensembleVoices, user.id) }
  // 12/8 기록관 사이트 — 이 사람이 올린 zip 사이트만(남의 사이트 id 를 붙여 넣지 못하게).
  const archiveSite = await ownedSite(p.character.archiveSite, user.id)
  // 12/8 대화방 화면 중 zip 사이트는 내가 올린 것만.
  p.character.uiComponents = (await Promise.all(p.character.uiComponents.map(async u => (u.kind !== 'site' || await ownedSite(u.code, user.id) ? u : null)))).filter((u): u is NonNullable<typeof u> => !!u)

  const result = await db.transaction(async (tx) => {
    await tx.update(characters).set({
      ...p.character, images, voiceId, ensembleVoices, archiveSite,
      // 12/26 소개를 고치면 옛 번역을 지운다 — 소개에서 뺀 글이 번역 화면에 계속 보였다. 번역은 등록 탭에서 다시 만든다.
      ...(p.character.personality !== owned.character.personality || p.character.tagline !== owned.character.tagline ? { translations: {} } : {}),
      ensemblePhotos: p.ensemblePhotos, ensembleCast: p.ensembleCast,
      // 12/26 달라진 점 한 줄 — 적었을 때만 바꾼다. 하던 사람이 방에 들어올 때 한 번 보인다.
      ...(changeNote && !wasDraft ? { workNotice: { ...owned.character.workNotice, change: { text: changeNote, at: new Date().toISOString() } } } : {}),
      isDraft: stillDraft,
      // The saved type owns the execution policy; editing cannot convert it.
      experienceType: owned.character.experienceType,
      // 12/29 사용자: 비공개는 없다 — 초안을 게시하면 공개. 이미 게시한 작품은 저장된 상태 그대로(내린 작품·운영자가 숨긴 작품이 저장만으로 다시 올라가지 않게). 초안은 절대 공개되지 않는다.
      isPublic: nowPublic,
      // 12/8 처음 공개하는 순간만 시각을 남긴다(이미 있으면 그대로).
      ...(nowPublic ? { publishedAt: sql`coalesce(${characters.publishedAt}, now())` } : {}),
    }).where(eq(characters.id, characterId))

    let worldId = owned.world?.id
    if (worldId) await tx.update(worlds).set(p.world).where(eq(worlds.id, worldId))
    else worldId = (await tx.insert(worlds).values({ characterId, ...p.world }).returning({ id: worlds.id }))[0]!.id

    if (owned.character.experienceType === 'chat' || !p.contact.enabled) await tx.update(roleplaySessions).set({ pendingRealityIntent: null })
      .where(eq(roleplaySessions.characterId, characterId))

    if (owned.contact) await tx.update(contactProfiles).set(p.contact).where(eq(contactProfiles.characterId, characterId))
    else await tx.insert(contactProfiles).values({ characterId, ...p.contact })

    // 11/12 외형 칸이 없어졌다 — 이미 정해진 외형(사진이 같은 사람을 그리는 근거)은 편집 저장으로 건드리지 않는다.
    if (!owned.visual) {
      await tx.insert(characterVisualIdentities).values({ characterId, ...p.visual, referenceSource: 'text' })
    }

    const revision = owned.character.experienceType === 'reality'
      ? await captureAgencyRevision(tx, characterId, { explicitFields: p.agencyExplicitFields }) : null
    if (!publishNow) return { sessionId: null, revisionId: revision?.id }
    // 12/26 초안으로 대화하던 방이 있으면 그 방을 이어 쓴다 — 같은 작품에 진행 중인 방이 둘 생기지 않게.
    const [room] = await tx.select({ id: roleplaySessions.id }).from(roleplaySessions).where(and(eq(roleplaySessions.characterId, characterId), eq(roleplaySessions.userId, user.id),
      eq(roleplaySessions.status, 'active'), isNull(roleplaySessions.deletedAt))).orderBy(desc(roleplaySessions.lastInteractionAt)).limit(1)
    if (room) return { sessionId: room.id, revisionId: revision?.id }
    const [session] = await tx.insert(roleplaySessions).values({
      userId: user.id, characterId, worldId, policyVersion: defaultSessionPolicy(owned.character.experienceType),
    }).returning({ id: roleplaySessions.id })
    await tx.insert(worldStates).values({ sessionId: session!.id, currentLocation: p.world.location ?? '어딘가', currentTime: p.startingTime ?? '저녁' })
    await tx.insert(relationships).values({ sessionId: session!.id, ...p.initialRelationship })
    const openingMessages = introMessages(session!.id, p.character.sampleDialogue)
    if (openingMessages.length) await tx.insert(messages).values(inWrittenOrder(openingMessages))
    if (revision) await pinAgencyRevision(tx, session!.id, revision)
    return { sessionId: session!.id, revisionId: revision?.id }
  })
  await keepVersion(characterId, form, images)   // 12/26 이전 판
  if (result.revisionId) await scheduleAgencyCompilation(result.revisionId, user.id)
  // 12/26 대화방을 열지 않은 초안은 성격표·목소리 배정을 미룬다 — 방을 열거나 게시할 때 만든다(임시저장마다 AI 를 부르지 않게).
  const [room] = stillDraft ? await db.select({ id: roleplaySessions.id }).from(roleplaySessions).where(and(eq(roleplaySessions.characterId, characterId), isNull(roleplaySessions.deletedAt))).limit(1) : [true]
  if (room && owned.character.experienceType === 'reality') await scheduleRelationshipProfile(characterId, user.id)
  if (room) await scheduleVoiceCast(characterId, user.id)   // 11/10 등장인물 목소리 칸 — 설정이 바뀌면 새 인물만 더한다
  if (nowPublic && !owned.character.publishedAt) void noteCarbonPass(user.id, characterId, p.character.name)   // 처음 공개한 순간만
  const sessionId = result.sessionId
  // 12/8 기록관 사이트를 바꾸거나 뺐으면 옛 폴더를 지운다(저장이 끝난 뒤 — 실패해도 디스크만 남는다).
  if (owned.character.archiveSite && owned.character.archiveSite !== archiveSite) await removeSite(owned.character.archiveSite)

  revalidatePath(`/character/${characterId}`)
  revalidatePath(`/character/${characterId}/archive`)
  revalidatePath('/my')
  revalidatePath('/my/characters')
  revalidatePath('/')
  revalidatePath('/miro')
  revalidatePath('/archive')
  if (sessionId) {
    void track(user.id, 'character_created', { sessionId })
    void track(user.id, 'rp_started', { sessionId, official: false })
    return `/chat/${sessionId}`
  }
  return stillDraft ? '/my/characters?filter=draft' : `/character/${characterId}`
}

/**
 * 12/26 작품 내리기·다시 올리기 — 내리면 홈·검색에서 빠지고 남이 새로 시작할 수 없지만 하던 방은 이어진다(삭제와 다르다). 적은 이유는 하던 방에 보인다. 주인만, 게시한 작품만.
 */
export async function setWorkDown(characterId: string, down: boolean, reason = ''): Promise<{ ok: true } | { error: string }> {
  const user = await requireUser()
  const owned = await getOwnedCharacter(characterId, user.id)
  if (!owned || owned.character.isDraft) return { error: msg('작품을 찾을 수 없어요.') }
  const { down: _before, ...rest } = owned.character.workNotice ?? {}
  await db.update(characters).set(down
    ? { isPublic: false, workNotice: { ...rest, down: { text: String(reason).replace(/\s+/g, ' ').trim().slice(0, 100), at: new Date().toISOString() } } }
    : { isPublic: true, publishedAt: sql`coalesce(${characters.publishedAt}, now())`, workNotice: rest }).where(eq(characters.id, characterId))
  for (const path of [`/character/${owned.character.slug ?? characterId}`, '/my/characters', '/']) revalidatePath(path)
  return { ok: true }
}

/** 12/26 이전 판 목록(새것부터) — 맨 앞이 지금 저장된 글이다. 주인만. */
export async function listVersions(characterId: string): Promise<Array<{ id: string; at: string }>> {
  const user = await requireUser()
  if (!await getOwnedCharacter(characterId, user.id)) return []
  const rows = await db.select({ id: characterVersions.id, at: characterVersions.createdAt }).from(characterVersions).where(eq(characterVersions.characterId, characterId)).orderBy(desc(characterVersions.createdAt)).limit(10)
  return rows.map(v => ({ id: v.id, at: v.at.toISOString() }))
}
export async function readVersion(characterId: string, versionId: string): Promise<Array<[string, string]> | null> {
  const user = await requireUser()
  if (!isUuid(versionId) || !await getOwnedCharacter(characterId, user.id)) return null
  const [v] = await db.select({ entries: characterVersions.entries }).from(characterVersions).where(and(eq(characterVersions.id, versionId), eq(characterVersions.characterId, characterId))).limit(1)
  return v?.entries ?? null
}

/** 11/20 작품 삭제 — 지운 표시(deletedAt)만 남기고 공개를 끈다. 이미 열린 대화방과 기록은 지우지 않는다. 주인만. */
export async function deleteCharacter(characterId: string): Promise<string> {
  const user = await requireUser()
  const owned = await getOwnedCharacter(characterId, user.id)
  if (!owned) notFound()
  await db.update(characters).set({ deletedAt: new Date(), isPublic: false }).where(eq(characters.id, characterId))
  revalidatePath(`/character/${characterId}`)
  revalidatePath('/my/characters')
  revalidatePath('/')
  return '/my/characters'
}
