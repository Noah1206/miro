import { officialStartingContext } from './editorial/official-copy'
import { and, or, eq, isNull, sql } from 'drizzle-orm'
import { db, characters, worlds, contactProfiles } from '@miro/db'

export type OfficialCard = {
  contactEnabled?: boolean | null
  /** 언베일 썸네일(11/4). veiled = 언베일을 안 켠 사람이라 흐리게 보여야 한다. */
  coverUnveil?: boolean
  veiled?: boolean
  startingContext?: string | null,
  id: string
  slug: string
  name: string
  role: string | null
  occupation: string | null
  relationshipKeywords: string[]
  accentA: string | null
  accentB: string | null
  /** 홈의 장르 행을 가르는 값. worlds.genre 는 '느와르 · 범죄 드라마' 처럼 여러 개가 붙어 온다. */
  genre: string | null
  /** 카드에 얹는 한 줄 — 캐릭터가 직접 하는 말. */
  tagline: string | null
  /** 사용자가 올린 사진. 첫 번째가 대표. */
  images: string[]
}

export type ExperienceType = 'chat' | 'reality'

/**
 * 공식 캐릭터 목록. 유형을 반드시 받는다 — 홈은 chat, 미로는 reality 만 보여준다.
 * Home 은 대량 Grid 가 아니라 3인 중심의 작품 포스터형 카드다 (명세서 2.1 표시).
 */
export async function listOfficials(type: ExperienceType): Promise<OfficialCard[]> {
  return db
    .select({
      id: characters.id,
      slug: characters.slug,
      ownerId: characters.ownerId,
      isOfficial: characters.isOfficial,
      isPublic: characters.isPublic,
      name: characters.name,
      role: characters.role,
      occupation: characters.occupation,
      relationshipKeywords: characters.relationshipKeywords,
      accentA: characters.accentA,
      accentB: characters.accentB,
      genre: sql<string | null>`(select w.genre from worlds w where w.character_id = ${characters.id} order by w.id limit 1)`,
      tagline: characters.tagline, startingContext: characters.startingContext,
      blurb: sql<string | null>`left(${characters.personality}, 200)`,
      images: characters.images,
      contactEnabled: contactProfiles.enabled,
    })
    .from(characters)
    .leftJoin(contactProfiles, eq(contactProfiles.characterId, characters.id))
    .where(and(eq(characters.isOfficial, true), eq(characters.isDraft, false), eq(characters.experienceType, type), isNull(characters.deletedAt)))
    .orderBy(characters.createdAt) as Promise<OfficialCard[]>
}

export type CharacterDetail = Awaited<ReturnType<typeof getOfficialBySlug>>

/** 상세는 핵심만 보여준다 — 긴 설정집을 강제하지 않는다 (명세서 2.1). */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

/**
 * 상세용 조회. 공식 캐릭터는 slug, 사용자 캐릭터는 id 로 온다 (카드가 `slug ?? id` 로 링크한다).
 * uuid 열에 아무 문자열이나 비교하면 Postgres 가 던지므로 모양을 보고 갈래를 정한다.
 * 보이는 조건: 공개했거나, 링크 공유했거나, 내 것(공식도 같다). 초안은 본인에게도 상세로 보이지 않는다 — 편집 화면이 그 자리다.
 */
export async function getCharacterByKey(key: string, viewerId: string | null) {
  if (typeof key !== 'string') return null
  const byKey = UUID.test(key) ? eq(characters.id, key) : eq(characters.slug, key)
  const visible = viewerId
    // 11/20 사용자: 공식이라도 비공개로 돌린 작품은 주소로도 열리지 않는다(전엔 공식이면 무조건 보였다 — 숨긴 공식 여성향이 주소로 열렸다).
    ? or(eq(characters.isPublic, true), eq(characters.linkShared, true), eq(characters.ownerId, viewerId))
    : or(eq(characters.isPublic, true), eq(characters.linkShared, true))
  return getOne(and(byKey, visible, eq(characters.isDraft, false), isNull(characters.deletedAt)))
}

/** 공식 캐릭터 slug 조회 — 예전 호출자용. 공개 캐릭터도 같은 규칙으로 보인다. */
export async function getOfficialBySlug(slug: string) {
  return getCharacterByKey(slug, null)
}

async function getOne(where: ReturnType<typeof and>) {
  const rows = await db
    .select({
      id: characters.id,
      slug: characters.slug,
      ownerId: characters.ownerId,
      isOfficial: characters.isOfficial,
      isPublic: characters.isPublic,
      linkShared: characters.linkShared,
      experienceType: characters.experienceType,
      audience: characters.audience,
      name: characters.name,
      role: characters.role,
      age: characters.age,
      nationality: characters.nationality,
      occupation: characters.occupation,
      relationshipKeywords: characters.relationshipKeywords,
      accentA: characters.accentA,
      accentB: characters.accentB,
      socialPosition: characters.socialPosition,
      startingContext: characters.startingContext,
      tagline: characters.tagline,
      sampleDialogue: characters.sampleDialogue,
      lore: characters.lore,
      mbti: characters.mbti,
      personality: characters.personality,
      values: characters.values,
      speechStyle: characters.speechStyle,
      hobbies: characters.hobbies,
      dislikes: characters.dislikes,
      startingTime: characters.startingTime,
      images: characters.images,
      coverUnveil: characters.coverUnveil,
      adultOnly: characters.adultOnly,
      endings: characters.endings,
      creatorComment: characters.creatorComment,
      profileDetails: characters.profileDetails,
      translations: characters.translations,
      archiveLink: characters.archiveLink,
      commentsEnabled: characters.commentsEnabled,
      contactEnabled: contactProfiles.enabled,
      worldLocation: worlds.location,
      worldEra: worlds.era,
      worldGenre: worlds.genre,
      worldSetting: worlds.worldSetting,
    })
    .from(characters)
    .leftJoin(worlds, eq(worlds.characterId, characters.id))
    .leftJoin(contactProfiles, eq(contactProfiles.characterId, characters.id))
    .where(where)
    .limit(1)

  return rows[0] ? { ...rows[0], startingContext: officialStartingContext(rows[0]) } : null
}
