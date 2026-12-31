import { cardImages } from '@/lib/card-images'
import { and, desc, eq, ilike, inArray, isNull, ne, or, sql } from 'drizzle-orm'
import { characterLikes, characterBookmarks, characterCommentLikes, characterComments, characters, db, opsAlerts, rechargeGrants, roleplaySessions, users, worlds } from '@miro/db'
import { notOfficialFemale } from './home'
import { genreKeywords } from './genres'
import { msg } from '@/lib/i18n'
import { isUuid } from '@/lib/uuid'
import { takeUserQuota } from '@/lib/usage/user-quota'
import { afterResponse } from '@/lib/defer'
import { observe } from '@/lib/observe'

export type CommentItem = {
  id: string
  body: string
  authorName: string
  createdAt: Date
  mine: boolean
  likeCount: number
  liked: boolean
  replies: CommentItem[]
}

/**
 * 최상위 댓글(+ 그 답글들)을 가져온다. 답글은 1단계만 — 부모 댓글 밑에 묶인다.
 * sort 'popular' 는 좋아요 많은 순, 'recent' 는 최신순. 카드 미리보기는 limit 로 자른다.
 */
export async function listComments(
  characterId: string, viewerId: string | null, limit = 20, sort: 'popular' | 'recent' = 'recent',
): Promise<CommentItem[]> {
  const all = await listAllComments(characterId, viewerId)
  const top = all.filter((c) => !c.parentId)
  const sorted = sort === 'popular'
    ? [...top].sort((a, b) => b.likeCount - a.likeCount || b.createdAt.getTime() - a.createdAt.getTime())
    : top // 이미 createdAt desc 로 가져온 상태
  return sorted.slice(0, limit)
}

type RawComment = CommentItem & { parentId: string | null }

/** 숨겨진 댓글은 목록에서 뺀다 — 원문은 검토 이력을 위해 DB 에 남는다. */
async function listAllComments(characterId: string, viewerId: string | null): Promise<RawComment[]> {
  const rows = await db.select({
    id: characterComments.id,
    body: characterComments.body,
    createdAt: characterComments.createdAt,
    userId: characterComments.userId,
    parentId: characterComments.parentId,
    displayName: users.displayName,
    email: users.email,
  })
    .from(characterComments)
    .innerJoin(users, eq(users.id, characterComments.userId))
    .where(and(eq(characterComments.characterId, characterId), isNull(characterComments.hiddenAt)))
    .orderBy(desc(characterComments.createdAt))

  if (rows.length === 0) return []

  const ids = rows.map((r) => r.id)
  const likeRows = await db.select({
    commentId: characterCommentLikes.commentId,
    n: sql<number>`count(*)::int`,
    likedByMe: sql<boolean>`bool_or(${characterCommentLikes.userId} = ${viewerId ?? sql`null`})`,
  })
    .from(characterCommentLikes)
    .where(inArray(characterCommentLikes.commentId, ids))
    .groupBy(characterCommentLikes.commentId)
  const likesByComment = new Map(likeRows.map((r) => [r.commentId, r]))

  const flat: RawComment[] = rows.map((r) => {
    const likes = likesByComment.get(r.id)
    return {
      id: r.id,
      body: r.body,
      createdAt: r.createdAt,
      // 이메일 전체를 남에게 보여주지 않는다 — 앞부분만.
      authorName: r.displayName ?? (r.email ? r.email.split('@')[0]! : msg('익명')),
      mine: r.userId === viewerId,
      likeCount: likes?.n ?? 0,
      liked: Boolean(likes?.likedByMe),
      parentId: r.parentId,
      replies: [],
    }
  })

  const byId = new Map(flat.map((c) => [c.id, c]))
  for (const c of flat) {
    if (c.parentId && byId.has(c.parentId)) byId.get(c.parentId)!.replies.push(c)
  }
  // 답글은 오래된 순으로 — 대화가 쌓인 순서 그대로 읽힌다.
  for (const c of flat) c.replies.reverse()
  return flat
}

export async function countComments(characterId: string): Promise<number> {
  const [r] = await db.select({ n: sql<number>`count(*)::int` })
    .from(characterComments)
    .where(and(eq(characterComments.characterId, characterId), isNull(characterComments.hiddenAt)))
  return r?.n ?? 0
}

/** 12/4 상세 페이지 통계. 12/18 사용자: 대화방을 연 사람 수 → 이 작품에서 오간 누적 대화 수(카드와 같은 turnCount 합). */
export async function countChats(characterId: string): Promise<number> {
  const [r] = await db.select({ n: sql<number>`coalesce(sum(${roleplaySessions.turnCount}), 0)::int` })
    .from(roleplaySessions).where(and(eq(roleplaySessions.characterId, characterId), eq(roleplaySessions.draft, false)))
  return r?.n ?? 0
}

export async function addComment(characterId: string, userId: string, body: string, parentId?: string | null): Promise<void> {
  const trimmed = body.trim()
  if (!trimmed) return
  // 12/8 제작자가 댓글을 닫은 작품은 쓰지 않는다.
  const [c] = await db.select({ on: characters.commentsEnabled, ownerId: characters.ownerId, name: characters.name, slug: characters.slug }).from(characters).where(eq(characters.id, characterId)).limit(1)
  if (!c?.on) return
  // 12/25 답글 대상은 서버가 확인한다 — 브라우저가 보낸 id 를 그대로 넣어, 다른 작품의 댓글·숨긴 댓글·답글에 붙인 답글이 화면 어디에도 안 보인 채
  // 댓글 수에만 잡혔고, 없는 id 는 서버 오류였다. 답글에 단 답글은 맨 위 댓글에 묶는다(답글은 1단계만 — 화면이 그렇게 그린다).
  let parent: string | null = null
  if (parentId) {
    const [p] = isUuid(parentId) ? await db.select({ parentId: characterComments.parentId }).from(characterComments)
      .where(and(eq(characterComments.id, parentId), eq(characterComments.characterId, characterId), isNull(characterComments.hiddenAt))).limit(1) : []
    if (!p) return
    parent = p.parentId ?? parentId
  }
  // 12/25 도배 방지 — 평소 쓰는 양으로는 닿지 않는 한도(1분 10개·하루 300개). 넘으면 저장하지 않는다.
  if (!(await takeUserQuota(userId, 'comment', [{ ms: 60_000, max: 10 }, { ms: 86_400_000, max: 300 }]))) return
  await db.insert(characterComments).values({ characterId, userId, parentId: parent, body: trimmed.slice(0, 500) })
  await grantCommentReward(userId)
  const ownerId = c.ownerId
  if (ownerId && ownerId !== userId) void afterResponse(() => notifyComment(ownerId, c.name, c.slug ?? characterId))
}

/** 12/26 댓글 알림 — 만든 사람에게 하루(한국 시간) 한 번, 그날 첫 댓글에만. 본문은 싣지 않는다. 나머지는 내 캐릭터 목록의 '새 댓글 n개'로 본다. */
async function notifyComment(ownerId: string, name: string, key: string): Promise<void> {
  try {
    const day = new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10)
    const [first] = await db.insert(opsAlerts).values({ key: `comment_push:${day}:${ownerId}`, lastSentAt: new Date(), detail: '' }).onConflictDoNothing().returning({ key: opsAlerts.key })
    if (first) await (await import('@/lib/push/to-user')).pushToUser(ownerId, { title: '새 댓글이 달렸어요', body: `'${name}'에 댓글이 달렸어요`, url: `/character/${key}/comments`, tag: `comment:${day}` })
  } catch (e) { observe('comment.push_failed', { error: (e as Error).message }) }
}

/** 만든 사람이 작품·댓글 화면을 봤다 — '새 댓글' 수를 비운다. */
export async function markCommentsSeen(characterId: string): Promise<void> {
  await db.update(characters).set({ commentsSeenAt: new Date() }).where(eq(characters.id, characterId))
}

/**
 * 11/27 사용자: 댓글 5개를 쓰면 500토큰(홈 배너). 계정당 한 번 — recharge_grants (provider 'comment5', 사용자 id) 고유 색인이 두 번 지급을 막는다.
 * 도배를 막으려고 서로 다른 작품 5개에 쓴 10자 이상 댓글(답글 제외, 숨김 제외)만 센다. 7일 유효(출석 보상과 같음).
 */
export const COMMENT_REWARD = { comments: 5, tokens: 500, minChars: 10, validDays: 7 } as const
async function grantCommentReward(userId: string): Promise<void> {
  const [row] = await db.select({ n: sql<number>`count(distinct ${characterComments.characterId})::int` }).from(characterComments)
    .where(and(eq(characterComments.userId, userId), isNull(characterComments.parentId), isNull(characterComments.hiddenAt), sql`char_length(${characterComments.body}) >= ${COMMENT_REWARD.minChars}`))
  if ((row?.n ?? 0) < COMMENT_REWARD.comments) return
  await db.insert(rechargeGrants).values({ userId, amount: COMMENT_REWARD.tokens, source: 'grant', provider: 'comment5', externalRef: userId,
    expiresAt: new Date(Date.now() + COMMENT_REWARD.validDays * 86_400_000) }).onConflictDoNothing()
}

/** 자기 댓글만 지울 수 있다. 운영자의 숨김과는 별개다. */
export async function removeComment(commentId: string, userId: string): Promise<void> {
  if (!isUuid(commentId)) return
  await db.delete(characterComments)
    .where(and(eq(characterComments.id, commentId), eq(characterComments.userId, userId)))
}

/** 좋아요 토글. 이미 눌렀으면 뗀다. */
export async function toggleCommentLike(commentId: string, userId: string): Promise<boolean> {
  if (!isUuid(commentId)) return false
  const [existing] = await db.select({ id: characterCommentLikes.id }).from(characterCommentLikes)
    .where(and(eq(characterCommentLikes.commentId, commentId), eq(characterCommentLikes.userId, userId))).limit(1)
  if (existing) {
    await db.delete(characterCommentLikes).where(eq(characterCommentLikes.id, existing.id))
    return false
  }
  await db.insert(characterCommentLikes).values({ commentId, userId }).onConflictDoNothing()
  return true
}

export async function isBookmarked(characterId: string, userId: string | null): Promise<boolean> {
  if (!userId) return false
  const [r] = await db.select({ id: characterBookmarks.id }).from(characterBookmarks)
    .where(and(eq(characterBookmarks.characterId, characterId), eq(characterBookmarks.userId, userId))).limit(1)
  return Boolean(r)
}

/** 토글. 이미 담겨 있으면 뺀다. 결과를 돌려줘 화면이 곧바로 맞춰지게 한다. */
export async function toggleBookmark(characterId: string, userId: string): Promise<boolean> {
  const on = await isBookmarked(characterId, userId)
  if (on) {
    await db.delete(characterBookmarks)
      .where(and(eq(characterBookmarks.characterId, characterId), eq(characterBookmarks.userId, userId)))
    return false
  }
  await db.insert(characterBookmarks).values({ characterId, userId }).onConflictDoNothing()
  return true
}

/**
 * 같은 장르의 다른 캐릭터. '비슷한 작품' 자리에 쓴다.
 * 홈의 행과 같은 분류를 쓴다 — 앞부분 문자열로 자르면 '현대 드라마' 와 '현대 로맨스' 가
 * 서로 다른 장르로 갈려 아무것도 매칭되지 않는다 (실제로 그 버그가 있었다).
 */
export async function similarCharacters(characterId: string, genre: string | null, type: 'chat' | 'reality', unveil = false, limit = 6) {
  const keywords = genreKeywords(genre)
  if (keywords.length === 0) return []
  const rows = await db.select({
    id: characters.id, slug: characters.slug, name: characters.name,
    role: characters.role, tagline: characters.tagline, accentA: characters.accentA,
    genre: worlds.genre, relationshipKeywords: characters.relationshipKeywords, images: cardImages, coverUnveil: characters.coverUnveil,
  })
    .from(characters)
    .innerJoin(worlds, eq(worlds.characterId, characters.id))
    .where(and(
      or(...keywords.map((k) => ilike(worlds.genre, `%${k}%`))),
      ne(characters.id, characterId),
      or(eq(characters.isOfficial, true), eq(characters.isPublic, true)),
      // 홈 캐릭터 상세에서 미로 캐릭터를, 그 반대도 권하지 않는다.
      eq(characters.experienceType, type),
      eq(characters.isDraft, false),
      isNull(characters.deletedAt),
      // 12/31 공식 여성향은 여성향 작품을 보고 있을 때만 권한다(홈과 같은 규칙).
      or(notOfficialFemale, sql`exists (select 1 from characters me where me.id = ${characterId} and me.audience = 'female')`),
      // 11/10 성인 전용은 언베일을 켠 사람에게만(홈과 같은 규칙).
      ...(unveil ? [] : [eq(characters.adultOnly, false)]),
    ))
    .limit(limit)
  return rows
}

export async function characterLikeState(characterId: string, userId: string | null) {
  const [row] = await db.select({ count: sql<number>`count(*)::int`, liked: sql<boolean>`coalesce(bool_or(${characterLikes.userId} = ${userId}), false)` })
    .from(characterLikes).where(eq(characterLikes.characterId, characterId))
  return row ?? { count: 0, liked: false }
}

export async function setCharacterLiked(characterId: string, userId: string, liked: boolean) {
  if (liked) await db.insert(characterLikes).values({ characterId, userId }).onConflictDoNothing()
  else await db.delete(characterLikes).where(and(eq(characterLikes.characterId, characterId), eq(characterLikes.userId, userId)))
  return characterLikeState(characterId, userId)
}
