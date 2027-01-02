'use server'
import { defaultSessionPolicy } from '@miro/config'
import { SITE_ZIP_MAX, ownedSite, readScreensZip, readSiteZip, siteUrl, writeSite } from '@/lib/work-site'
import { introMessages } from '@/lib/intro-dialogue'

import { revalidatePath } from 'next/cache'
import { and, eq, asc, desc, isNull, sql } from 'drizzle-orm'
import {
  db, messages, characters, worlds, contactProfiles, roleplaySessions, worldStates, relationships, characterVisualIdentities } from '@miro/db'
import { requireUser } from '@/lib/auth'
import { isMinor } from '@/lib/payments/minor'
import { msg } from '@/lib/i18n'
import { track } from '@/lib/analytics/track'
import { resolveCharacterImages, uploadCharacterImage } from '@/lib/storage/images'
import { randomUUID } from 'crypto'
import { PUBLIC_BUCKET, publicMediaName, publicMediaUrl, writeMedia } from '@/lib/storage/media'
import { tagPhoto, type PhotoTagging } from '@/lib/photo-tags'
import { carbonPassActive } from '@/lib/usage/creator-reward'
import { noteCarbonPass } from '@/lib/ops/alerts'
import { takeUserQuota } from '@/lib/usage/user-quota'
import { BGM_LIMITS, BGM_TYPES } from '@/lib/bgm'
import { normalizeUi, parseCharacterForm, saveErrorOf, stripAdult, type SaveError } from './parse'
import { captureAgencyRevision, pinAgencyRevision, scheduleAgencyCompilation } from '@/lib/agency/revisions'
import { inWrittenOrder } from '@/lib/simulation/commit'
import { selectableEnsemble, selectableVoice } from '@/lib/voice'
import { scheduleRelationshipProfile } from '@/lib/relationship-profile'
import { scheduleSettingDigest } from '@/lib/setting-digest'
import { uiKit, type UiKit } from '@/lib/ui-kit'
import { scheduleVoiceCast } from '@/lib/voice-cast'
import { keepVersion } from '@/lib/character-versions'
import { createRoleplaySession } from '@/lib/simulation/start'
import { isUuid } from '@/lib/uuid'
import { asForm, isForm } from '@/lib/form-input'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

/**
 * 저장. 읽는 법은 parse.ts — 편집과 같다.
 *
 * intent=draft 면 isDraft 로 저장만 하고 편집 화면으로 보낸다 (명세서 2.2 예외: 임시저장).
 * intent=publish 면 세션까지 만들고 역할극으로 들어간다.
 *
 * 사진은 트랜잭션 밖에서 먼저 올린다 — Storage 업로드는 롤백할 수 없어서, DB 실패 시
 * 고아 파일이 남을지언정(드문 경우) 반대로 사진 없이 저장되는 쪽보다 안전하다.
 */
/** 12/19 만들기 폼이 부르는 저장 — 고칠 수 있는 실패는 오류 코드로 돌려준다(그 밖은 그대로 던진다). */
export async function saveCharacterForm(form: FormData): Promise<string | { error: SaveError }> {
  if (!isForm(form)) return { error: 'NAME_REQUIRED' }
  try { return await saveCharacter(form) } catch (e) { const code = saveErrorOf(e); if (code) return { error: code }; throw e }
}

export async function saveCharacter(form: FormData): Promise<string> {
  if (!isForm(form)) throw new Error('NAME_REQUIRED')
  const user = await requireUser()
  const p = parseCharacterForm(form)
  if (await isMinor(user.id)) stripAdult(p)
  const creationId = String(form.get('creationId') ?? '')
  if (!UUID.test(creationId)) throw new Error('INVALID_CREATION_ID')

  // A retried submission keeps its draft ID. Return the existing result before uploading files again.
  const [already] = await db.select({ ownerId: characters.ownerId, experienceType: characters.experienceType, isDraft: characters.isDraft })
    .from(characters).where(eq(characters.id, creationId)).limit(1)
  if (already) {
    if (already.ownerId !== user.id || already.experienceType !== p.experienceType) throw new Error('INVALID_CREATION_ID')
    if (already.isDraft) return `/my/characters/${creationId}/edit`
    const [session] = await db.select({ id: roleplaySessions.id }).from(roleplaySessions)
      .where(and(eq(roleplaySessions.characterId, creationId), eq(roleplaySessions.userId, user.id)))
      .orderBy(asc(roleplaySessions.createdAt)).limit(1)
    return session ? `/chat/${session.id}` : `/character/${creationId}`
  }

  const images = await resolveCharacterImages(form, user.id)
  const voiceId = await selectableVoice(p.voiceId, user.id)
  const ensembleVoices = await selectableEnsemble(p.ensembleVoices, user.id)
  // 12/8 기록관 사이트 — 이 사람이 올린 zip 사이트만(남의 사이트 id 를 붙여 넣지 못하게).
  const archiveSite = await ownedSite(p.character.archiveSite, user.id)
  // 12/8 대화방 화면 중 zip 사이트는 내가 올린 것만.
  p.character.uiComponents = (await Promise.all(p.character.uiComponents.map(async u => (u.kind !== 'site' || await ownedSite(u.code, user.id) ? u : null)))).filter((u): u is NonNullable<typeof u> => !!u)

  const result = await db.transaction(async (tx) => {
    const [character] = await tx.insert(characters).values({
      id: creationId, ownerId: user.id, isOfficial: false, ...p.character, images, voiceId, ensembleVoices, archiveSite, ensemblePhotos: p.ensemblePhotos, ensembleCast: p.ensembleCast,
      isDraft: !p.publish,
      experienceType: p.experienceType,
      // 12/29 사용자: 비공개는 없다 — 임시저장이 아니면 공개다(초안은 절대 공개되지 않는다).
      isPublic: p.publish,
      publishedAt: p.publish ? new Date() : null,
    }).onConflictDoNothing({ target: characters.id }).returning({ id: characters.id })
    if (!character) {
      const [existing] = await tx.select({ ownerId: characters.ownerId, experienceType: characters.experienceType, isDraft: characters.isDraft })
        .from(characters).where(eq(characters.id, creationId)).limit(1)
      if (!existing || existing.ownerId !== user.id || existing.experienceType !== p.experienceType) throw new Error('INVALID_CREATION_ID')
      const [session] = await tx.select({ id: roleplaySessions.id }).from(roleplaySessions)
        .where(and(eq(roleplaySessions.characterId, creationId), eq(roleplaySessions.userId, user.id)))
        .orderBy(asc(roleplaySessions.createdAt)).limit(1)
      return { characterId: creationId, sessionId: session?.id ?? null, revisionId: null, duplicate: true }
    }
    const characterId = character.id

    const [w] = await tx.insert(worlds).values({ characterId, ...p.world }).returning({ id: worlds.id })
    await tx.insert(contactProfiles).values({ characterId, ...p.contact })
    await tx.insert(characterVisualIdentities).values({ characterId, ...p.visual, referenceSource: 'text' })
    const revision = p.experienceType === 'reality'
      ? await captureAgencyRevision(tx, characterId, { explicitFields: p.agencyExplicitFields }) : null

    if (!p.publish) return { characterId, sessionId: null, revisionId: revision?.id ?? null, duplicate: false }

    const [session] = await tx.insert(roleplaySessions).values({
      userId: user.id, characterId, worldId: w!.id, policyVersion: defaultSessionPolicy(p.experienceType),
    }).returning({ id: roleplaySessions.id })
    await tx.insert(worldStates).values({ sessionId: session!.id, currentLocation: p.world.location ?? '어딘가', currentTime: p.startingTime ?? '저녁' })
    await tx.insert(relationships).values({ sessionId: session!.id, ...p.initialRelationship })
    const openingMessages = introMessages(session!.id, p.character.sampleDialogue)
    if (openingMessages.length) await tx.insert(messages).values(inWrittenOrder(openingMessages))
    if (revision) await pinAgencyRevision(tx, session!.id, revision)
    return { characterId, sessionId: session!.id, revisionId: revision?.id ?? null, duplicate: false }
  })
  if (!result.duplicate) await keepVersion(result.characterId, form, images)   // 12/26 이전 판
  // 12/29 초안의 성격 규칙 정리(강한 모델)도 대화방을 열 때(createRoleplaySession)나 게시할 때 한다 — 긴 초안을 임시저장할 때마다 불렀다(언베일 계정은 한 번에 약 $0.02).
  if (!result.duplicate && result.revisionId && p.publish) await scheduleAgencyCompilation(result.revisionId, user.id)
  // 관계 성격표는 저장 뒤에 성격 설명에서 만든다 — 편집기에서 확인하고 고친다(설정이 그대로면 모델을 부르지 않는다).
  // 12/26 초안은 대화방을 열 때 만든다(openDraftRoom) — 대화하지 않을 초안을 임시저장할 때마다 AI 를 불렀다.
  if (!result.duplicate && p.publish) await scheduleRelationshipProfile(result.characterId, user.id)
  if (!result.duplicate && p.publish) await scheduleSettingDigest(result.characterId, true)   // 1/2 긴 비밀설정의 핵심 요약(12,000자 이하면 아무것도 안 한다)
  if (!result.duplicate && p.publish) await scheduleVoiceCast(result.characterId, user.id)   // 11/10 등장인물 목소리 칸
  if (!result.duplicate && p.publish) void noteCarbonPass(user.id, result.characterId, p.character.name)

  revalidatePath('/')
  revalidatePath('/miro')
  revalidatePath('/my')

  if (!result.sessionId) {
    // 임시저장 — 이어서 고칠 수 있는 편집 화면으로.
    return `/my/characters/${result.characterId}/edit`
  }
  if (!result.duplicate) {
    void track(user.id, 'character_created', { sessionId: result.sessionId })
    void track(user.id, 'rp_started', { sessionId: result.sessionId, official: false })
  }
  return `/chat/${result.sessionId}`
}

/** 12/26 초안으로 대화해 보기 — 임시저장한 내 작품으로 나만의 방을 연다(이미 있으면 그 방). 규칙·상태창·설정집·인물이 모두 실제 대화와 같은 길로 들어간다. */
export async function openDraftRoom(characterId: string): Promise<{ href: string } | { error: string }> {
  const user = await requireUser()
  if (!isUuid(characterId)) return { error: msg('작품을 찾을 수 없어요.') }
  if (await (await import('@/lib/consent-gate')).consentRedirect(user.id)) return { error: msg('지금은 새 대화방을 열 수 없어요. 잠시 뒤 다시 시도해 주세요.') }
  try {
    const room = await createRoleplaySession(user.id, characterId, { unveil: false })
    // 방이 처음 열릴 때 미뤄 둔 성격표·목소리 배정을 한다. 이미 있던 방이면 저장할 때 했다(edit/actions updateCharacter).
    if (room.created) { await scheduleRelationshipProfile(characterId, user.id); await scheduleVoiceCast(characterId, user.id); await scheduleSettingDigest(characterId, true) }
    return { href: `/chat/${room.sessionId}` }
  }
  catch { return { error: msg('임시저장은 됐는데 대화방을 열지 못했어요. 다시 눌러 주세요.') } }
}

/** 상황별 사진 한 장(10/28) — 고르자마자 올리고 URL 만 폼에 남긴다. 저장 한 번에 실으면 서버 액션 본문 한도(4MB)를 넘는다. */
export async function uploadSituationImage(form: FormData): Promise<{ url: string } | { error: string }> {
  form = asForm(form)
  const user = await requireUser()
  const file = form.get('file')
  if (!(file instanceof File) || file.size === 0) return { error: msg('사진을 고르지 못했어요.') }
  const r = await uploadCharacterImage(file, user.id)
  return r.ok ? { url: r.url } : { error: r.error }
}

/**
 * 11/23 사진 자동 태그 — 방금 올린 상황 사진을 비전 AI 가 보고 태그·옷차림·한 줄 설명을 붙인다(lib/photo-tags.ts). 본인이 올린 사진만, 회원당 분당 30장·하루 500장.
 * 올린 사진을 외부 AI(Google)로 보내는 일이라 처리방침 국외 이전 표에 항목이 들어가기 전까지는 MIRO_PHOTO_AUTOTAG=1(전체) 또는 MIRO_PHOTO_AUTOTAG_USERS(회원 id 목록)일 때만 동작한다.
 * 꺼져 있거나 실패하면 { off: true } — 화면은 조용히 넘어가고 제작자가 직접 쓴다.
 */
export async function tagSituationImage(url: string, hint = ''): Promise<PhotoTagging | { off: true }> {
  const user = await requireUser()
  // 11/24 사용자: "돈이 없어서 태그는 그만 붙이자" — 자동 태그는 꺼 둔다. 시행일(12/23)에 저절로 켜지던 것도 뺐다: 켜려면 MIRO_PHOTO_AUTOTAG=1(전체) 또는 MIRO_PHOTO_AUTOTAG_USERS 를 직접 넣는다(사진 한 장마다 비전 AI 요금이 든다).
  const enabled = process.env.MIRO_PHOTO_AUTOTAG === '1' || (process.env.MIRO_PHOTO_AUTOTAG_USERS ?? '').split(',').map(x => x.trim()).includes(user.id)
  if (!enabled || !publicMediaName(url)?.startsWith(`${user.id}/`)) return { off: true }
  if (!(await takeUserQuota(user.id, 'photo_tag', [{ ms: 60_000, max: 30 }, { ms: 86_400_000, max: 500 }]))) return { off: true }
  return await tagPhoto(url, typeof hint === 'string' ? hint : '').catch(() => null) ?? { off: true }
}

/**
 * 12/8 작품 기록관 사이트 올리기 — 제작자가 만든 정적 사이트 zip(index.html 포함, 30MB 까지)을 풀어 새 id 로 저장한다.
 * 작품에 붙는 건 저장할 때(그때 본인이 올린 것인지 다시 본다). 회원당 하루 20번.
 */
export async function uploadArchiveSite(form: FormData): Promise<{ id: string; url: string } | { error: string }> {
  form = asForm(form)
  const user = await requireUser()
  const file = form.get('file')
  if (!(file instanceof File) || file.size === 0) return { error: msg('zip 파일을 고르지 못했어요.') }
  if (file.size > SITE_ZIP_MAX) return { error: msg('zip 파일은 30MB까지 올릴 수 있어요.') }
  if (!(await takeUserQuota(user.id, 'archive_site', [{ ms: 86_400_000, max: 20 }]))) return { error: msg('오늘은 사이트를 더 올릴 수 없어요. 내일 다시 시도해 주세요.') }
  const read = readSiteZip(new Uint8Array(await file.arrayBuffer()))
  if ('error' in read) return { error: msg(read.error) }
  const id = await writeSite(read.files, user.id)
  return { id, url: siteUrl(id) }
}

/** 12/8 에덴 'AI 설명 생성' — 만드는 사람이 누를 때만(자동 태그와 별개) 사진을 보고 상황 설명·태그를 채운다. 내가 올린 사진만, 하루 300장. */
export async function describeSituationImage(url: string): Promise<PhotoTagging | { error: string }> {
  const user = await requireUser()
  if (!publicMediaName(url)?.startsWith(`${user.id}/`)) return { error: msg('내가 올린 사진만 설명을 만들 수 있어요.') }
  if (!(await takeUserQuota(user.id, 'photo_describe', [{ ms: 86_400_000, max: 300 }]))) return { error: msg('오늘은 더 만들 수 없어요.') }
  return (await tagPhoto(url).catch(() => null)) ?? { error: msg('설명을 만들지 못했어요.') }
}

/** 12/8 대화방 화면 zip 올리기 — index.html 사이트면 화면 하나(사이트), 아니면 .jsx·.html 파일마다 화면 하나. 하루 20번. */
export async function uploadScreensZip(form: FormData): Promise<{ screens: Array<{ name: string; kind: 'html' | 'jsx' | 'site'; code: string }>; skipped?: number } | { error: string }> {
  form = asForm(form)
  const user = await requireUser()
  const file = form.get('file')
  if (!(file instanceof File) || file.size === 0) return { error: msg('zip 파일을 고르지 못했어요.') }
  if (file.size > SITE_ZIP_MAX) return { error: msg('zip 파일은 30MB까지 올릴 수 있어요.') }
  if (!(await takeUserQuota(user.id, 'archive_site', [{ ms: 86_400_000, max: 20 }]))) return { error: msg('오늘은 더 올릴 수 없어요. 내일 다시 해 주세요.') }
  const r = readScreensZip(new Uint8Array(await file.arrayBuffer()))
  if ('error' in r) return { error: msg(r.error) }
  if ('site' in r) return { screens: [{ name: r.title || msg('화면'), kind: 'site', code: await writeSite(r.site, user.id) }] }
  return { screens: r.files, ...(r.skipped ? { skipped: r.skipped } : {}) }
}

/** 1/2 만들기의 JSX 미리보기 — 코드를 변환만 하고 저장하지 않는다. 그리는 것은 샌드박스 iframe(components/ui-inline). 하루 2,000번(글이 멈출 때마다 한 번). */
export async function previewScreens(source: string): Promise<UiKit | null> {
  const user = await requireUser()
  if (typeof source !== 'string' || source.length > 2_500_000) return null
  let raw: unknown
  try { raw = JSON.parse(source) } catch { return null }
  const list = normalizeUi(raw)
  if (!list.length || !(await takeUserQuota(user.id, 'ui_preview', [{ ms: 86_400_000, max: 2000 }]))) return null
  return uiKit(list)
}

/** 11/19 상황별 BGM 파일 하나 올리기 — 사진과 같은 서버 디스크(공개 읽기). */
export async function uploadBgm(form: FormData): Promise<{ url: string } | { error: string }> {
  form = asForm(form)
  const user = await requireUser()
  const file = form.get('file')
  if (!(file instanceof File) || file.size === 0) return { error: msg('음악 파일을 고르지 못했어요.') }
  const ext = BGM_TYPES[file.type] ?? ({ mp3: 'mp3', m4a: 'm4a', aac: 'aac', ogg: 'ogg', wav: 'wav' } as Record<string, string>)[file.name.split('.').pop()?.toLowerCase() ?? '']
  if (!ext) return { error: msg('mp3·m4a·ogg·wav 파일만 올릴 수 있어요.') }
  if (file.size > BGM_LIMITS.bytes) return { error: msg('8MB 이하 음악만 올릴 수 있어요.') }
  if (!(await takeUserQuota(user.id, 'upload_bgm', [{ ms: 86_400_000, max: 50 }]))) return { error: msg('오늘 올릴 수 있는 파일 수를 넘었어요. 내일 다시 시도해 주세요.') }   // 12/4 보안: 디스크 채우기 방지
  const path = `${user.id}/${randomUUID()}.${ext}`
  try { await writeMedia(PUBLIC_BUCKET, path, new Uint8Array(await file.arrayBuffer())) } catch { return { error: msg('음악을 올리지 못했어요.') } }
  return { url: publicMediaUrl(path) }
}

/** 11/21 사용자: 만들기 머리의 '불러오기' — 내 임시저장 목록(최신순). 고르면 그 작품의 편집 화면으로 간다. */
export async function myDrafts(): Promise<Array<{ id: string; name: string; createdAt: string }>> {
  const user = await requireUser()
  const rows = await db.select({ id: characters.id, name: characters.name, createdAt: characters.createdAt }).from(characters)
    .where(and(eq(characters.ownerId, user.id), eq(characters.isDraft, true), isNull(characters.deletedAt)))
    .orderBy(desc(characters.createdAt)).limit(50)
  return rows.map(r => ({ id: r.id, name: r.name, createdAt: r.createdAt.toISOString() }))
}

/** 12/4 창작자 이벤트 — 공개를 마친 직후 폼이 묻는다: 지금 카본 무료(공개한 날부터 7일)를 받는 중인지. */
export async function carbonPassNotice(): Promise<boolean> {
  const user = await requireUser()
  return carbonPassActive(user.id)
}
