import { cardImages } from '@/lib/card-images'
import { officialStartingContext } from './editorial/official-copy'
import { homeUnveilEnabled } from './home-mode'
import { knownMinor } from './payments/minor'
import { OFFICIAL_OWNER_ID } from './creators'
import { safePhotos, VEILED_SRC } from './unveil-photo'
import { adultCharacter, mentionsMinor } from '@miro/domain'
import { and, desc, eq, gt, inArray, isNull, lt, ne, or, sql, type SQL, type SQLWrapper } from 'drizzle-orm'
import { db, characters, roleplaySessions, contactProfiles, users } from '@miro/db'
import { adultVerified } from './adult-valid'
import { mixAudience } from './mix-audience'
import { periodList, type Period, type PeriodCounts } from './period-order'
import { listOfficials, type ExperienceType, type OfficialCard } from './characters'
import { indexedDiscoveryEnabled, rankedPopularIds } from './search-index'
import { searchGenres, searchNeedle, searchNeedles } from './search-params'
import { msg } from '@/lib/i18n'
import { creatorName } from './creator-name'
import { genreValues } from './genres'
import { availableDiscoveryGroups, discoveryTagGroups, discoveryTagNeedle, type DiscoveryGroup } from './discovery-filters'

export type HomeCard = OfficialCard & {
  /** 실제로 이 캐릭터와 대화한 사람 수. 초기에는 0 이며 그때는 표시하지 않는다. */
  plays: number
  /** 카드 아래 한 줄. */
  caption: string | null
  /** 11/8 홈 섹션 계산용(베이비챗식) — 만든 시각·대상·공식 여부·성인 전용·최근 7일 대화 인원. */
  createdAt?: string
  audience?: Audience
  isOfficial?: boolean
  /** 11/21 홈 추천 배너는 모두에게 보이는 작품(공개·공식)만 — 내 비공개 작품을 거르려고. */
  isPublic?: boolean
  adultOnly?: boolean
  /** 12/4 표지 그림 자체가 언베일 수위인지(DB cover_unveil) — coverUnveil 은 성인 전용까지 합친 '가릴지'라 따로 둔다. */
  coverExplicit?: boolean
  recentPlays?: number
  /** 11/12 크리에이터 이름 — 회원 닉네임, 운영 작품은 그림체별 필명(lib/creator-name). 카드 해시태그 아래. */
  creator?: string
  /** 11/12 이 작품에서 오간 대화 턴의 합 — 카드 표지에 띄운다. */
  chats?: number
}

export type HomeRow = { key: string; title: string; items: HomeCard[]; /** 제목 아래 짧은 글(10/20). */ subtitle?: string }
export type CardPage = { items: HomeCard[]; nextCursor: string | null }

const PAGE_SIZE = 12
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

// 11/10 언베일을 안 켠 사람에겐 언베일 사진(첫 장 표지 제외 — 화면에서 흐림) URL 자체를 HTML·응답에 싣지 않는다.
// 11/12 사용자: 성인 전용 작품도 목록에 보인다 — 언베일을 안 켠 사람에겐 표지를 언베일 표지처럼 흐린다(coverUnveil 로 같이 취급).
// 12/4: 성인 전용(언세이프)은 언베일을 안 켠 사람에게 사진을 넘기지 않는다 — 넘어간 사진엔 흐림이 안 씌워져(11/10 규칙) 몇 초 뒤 그대로 보였다.
// 12/4 사용자: 언세이프도 통째로 가리지 않는다 — 대표사진 한 장만 보이고 넘기지 않음. 가림(coverUnveil)은 표지 그림 자체가 노출인 작품만(11/12 의 '성인 전용도 가림'을 뒤집음).
// 12/23 사용자: 작품은 다 보이고 19 로 분류된 사진만 뺀다 — 성인 전용도 일반 사진은 모두 넘기고, 표지가 19 면 다음 일반 사진이 표지. 가림은 일반 사진이 하나도 없는 작품만.
/** 12/30 사용자: 고정 작품(PINNED_TOP)은 19 토글을 꺼도 원래 표지(제목 그림)가 맨 앞 — 19 인증을 한 사람(또는 만든 사람)에게만 부를 것. 나머지 19 사진은 그대로 뺀다. */
export const verifiedPhotos = (c: { slug?: string | null; images: string[]; coverUnveil?: boolean | null }) =>
  [...(PINNED_TOP.includes(c.slug ?? '') ? c.images.slice(0, 1) : []), ...safePhotos(c.images, c.coverUnveil)]
const card = (c: OfficialCard, over: Partial<HomeCard> = {}, verified = false): HomeCard => {
  const images = !over.veiled ? c.images : verified ? verifiedPhotos(c) : safePhotos(c.images, c.coverUnveil)
  return { ...c, creator: creatorName(c, (c as { ownerName?: string | null }).ownerName), images, coverExplicit: !!c.coverUnveil, coverUnveil: !!c.coverUnveil && (!over.veiled || images[0] === VEILED_SRC), startingContext: officialStartingContext(c), caption: c.role, plays: 0, ...over }
}

const selectedWorldGenre = sql<string | null>`(select w.genre from worlds w where w.character_id = ${characters.id} order by w.id limit 1)`

/**
 * 첫 베타는 미로 캐릭터만 보여준다(2026-09-30, E-57). 캐릭터챗은 목록에 나오지 않고 이미 연 대화만 이어진다.
 */
export async function homeRows(): Promise<HomeRow[]> {
  const { items } = await homeCatalog(null)

  const rows: HomeRow[] = [
    { key: 'shared', title: msg('전체 이야기'), items },
  ]
  return rows.filter((r) => r.items.length > 0)
}

const pageColumns = {
  id: characters.id, slug: characters.slug, name: characters.name, role: characters.role,
  occupation: characters.occupation, relationshipKeywords: characters.relationshipKeywords,
  accentA: characters.accentA, accentB: characters.accentB, genre: selectedWorldGenre,
  tagline: characters.tagline, startingContext: characters.startingContext,
  // 11/7: 카드 소개 2줄 = 상세 화면의 소개 글 앞부분(전체를 보내면 목록 응답이 커진다).
  blurb: sql<string | null>`left(${characters.personality}, 200)`,
  images: cardImages,
  contactEnabled: contactProfiles.enabled,
  coverUnveil: characters.coverUnveil,
  audience: characters.audience, isOfficial: characters.isOfficial, isPublic: characters.isPublic, adultOnly: characters.adultOnly,
  // 11/12 카드 해시태그 아래의 크리에이터 이름용(lib/creator-name).
  ownerName: sql<string | null>`(select u.display_name from users u where u.id = ${characters.ownerId})`,
  createdAtKey: sql<string>`to_char(${characters.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
}

function decodeCursor(value: string | null, sort: HomeSort) {
  if (!value) return null
  if (value.length > 160) throw new Error('INVALID_CURSOR')
  try {
    const parsed: unknown = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'))
    if (!Array.isArray(parsed) || parsed.length !== (sort === 'latest' ? 2 : 4) || typeof parsed[0] !== 'string' || typeof parsed[1] !== 'string' || !UUID.test(parsed[1])) throw new Error('INVALID_CURSOR')
    if (sort !== 'latest' && (parsed[2] !== sort || !Number.isSafeInteger(parsed[3]) || parsed[3] < 0)) throw new Error('INVALID_CURSOR')
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(parsed[0]) || Number.isNaN(Date.parse(parsed[0]))) throw new Error('INVALID_CURSOR')
    return { createdAt: parsed[0], id: parsed[1], score: sort === 'latest' ? 0 : parsed[3] as number }
  } catch { throw new Error('INVALID_CURSOR') }
}

/** 홈 칩(장르·관계)으로 거르기. 한 종류 안에서는 하나라도, 두 종류를 같이 고르면 둘 다 맞아야 한다. */
export type HomeSort = 'latest' | 'ranking' | 'reviews'
export type CardFilter = { genres?: string[]; relations?: string[]; tags?: string[]; query?: string; sort?: HomeSort; audience?: Audience; /** 12/30 탐색의 기간(실시간~월간) — homeCatalog 만 쓴다 */ period?: Period }
/** 홈 위 고르기(10/20). 없으면 전체. */
export type Audience = 'female' | 'male'

/** 칩 값을 비교할 글자로 — 틀린 값이면 INVALID_GENRE. */
function chipNeedles(values: string[] = []) {
  const normalized = searchGenres(values)
  if (!normalized) throw new Error('INVALID_GENRE')
  return normalized.map(searchNeedle)
}

/** `text` 가 칩 글자 중 하나라도 품는다 — 띄어쓰기·대소문자는 무시한다. */
const containsAny = (text: SQL, needles: string[]) =>
  sql.join(needles.map(needle => sql`position(${needle} in lower(regexp_replace(${text}, '[[:space:]]+', '', 'g'))) > 0`), sql` or `)

/**
 * 홈 장르 칩(2026-09-30, 예전 검색 페이지의 장르 버튼) — 세계 중 하나라도 고른 장르 중 하나를 품으면 맞는다.
 * worlds.genre 는 '현대 로맨스 · 일상' 처럼 붙어 오므로 '로맨스' 칩이 이것도 잡는다(2026-09-30 요청).
 */
function genreMatch(characterId: SQLWrapper, genres?: string[]): SQL | undefined {
  const needles = chipNeedles(genres)
  if (needles.length === 0) return undefined
  return sql`exists (select 1 from worlds w where w.character_id = ${characterId} and (${containsAny(sql.raw('w.genre'), needles)}))`
}

/** 홈 관계 칩(2026-09-30) — 만들기에서 고른 관계(relationship_keywords) 중 하나가 칩 글자를 품으면 맞는다. '상사' 는 '직장 상사' 도 잡는다. */
function relationMatch(relations?: string[]): SQL | undefined {
  const needles = chipNeedles(relations)
  if (needles.length === 0) return undefined
  return sql`exists (select 1 from jsonb_array_elements_text(${characters.relationshipKeywords}) as keyword(value) where ${containsAny(sql.raw('keyword.value'), needles)})`
}

function discoveryMatch(tags: string[] = []): SQL | undefined {
  const groups = discoveryTagGroups(tags)
  const catalogText = sql`concat_ws(' ', ${characters.name}, ${characters.role}, ${characters.occupation}, ${characters.tagline}, ${characters.relationshipKeywords}::text, ${selectedWorldGenre})`
  return and(...groups.map(group => sql`(${containsAny(catalogText, [...new Set(group.flatMap(tag => discoveryTagNeedle(tag).split('/').map(searchNeedle)))])})`))
}

const RANK_PINNED = ['official-m-oracle-mail', 'official-m-idol-girlfriend', 'official-m-friend-unsubscribe', 'official-m-ski-resort', 'official-m-boarding-wife']

// 12/29 목록 전용 — 나이 칸이 비면 남는 거름이 언베일 관문의 낱말(mentionsMinor)뿐인데, 여고생·고등학교 2학년·高校生·한 줄 소개의 '17살'은 거기 없어 19 토글을 켠 사람의 목록에 나왔다(나이가 비어 전부 숨겨지던 작품들).
// 관문은 그대로 두고 목록에서만 넓게 본다: 학생 낱말(대학생·유학생·복학생, 동창·교사는 뺀다)과 글 어디든 만 19세 미만으로 적힌 나이(나이 차이·재벌 3세·세대는 뺀다).
// ponytail: 낱말 맞추기라 과하게 걸린다(명문대 2학년, '17살 때' 회상) — 걸려도 예전처럼 목록에서 빠질 뿐이다. 잘못 빠지는 작품이 보이면 예외 낱말을 더한다.
const LIST_STUDENT = /[여남][고중]생|중고생|초등|(?:고등학교|중학교|고교)(?!\s?(?:동창|때|시절|교사|선생))|(?<![가-힣])(?:[고중][1-3]|초[1-6])(?!\d)|(?<![대유복휴환])학생|(?<!대학[^,.\n]{0,12})학년|高校|高中|初中|中学|小学|女子高|男子高|(?<![大留])[学學]生|生徒|未成年|\bj[kc]\b|(?:high|middle|elementary|primary|grade) ?school|junior high/i
const LIST_AGE = /(?<!(?:재벌가?|교포|이민)\s?)(?:(\d{1,3})\s*(?:살|세(?![대기계])|歳|才|岁|歲|-?\s*years?[- ]old\b|yo\b)|열(?:한|두|세|네|다섯|여섯|일곱|여덟)?\s?살)(?!\s*(?:차|연상|연하|터울|많|어린|위|아래|年上|年下|差))/gi
function listMinor(fields: Array<string | null>): boolean {
  const text = fields.join(' ').normalize('NFKC') // 전각 숫자·영문(１７살, ＪＫ)도 같이 본다.
  return mentionsMinor(text) || LIST_STUDENT.test(text) || [...text.matchAll(LIST_AGE)].some(m => !m[1] || Number(m[1]) < 19)
}

/** 12/31 사용자: 공식 여성향(남자 캐릭터)은 여성향을 고른 사람에게만 — 홈·탐색·검색·추천의 기본 목록에서는 뺀다. 유저가 올린 여성향과 성향 '전체' 작품은 그대로 보인다(11/20). */
export const notOfficialFemale = sql`not (${characters.audience} = 'female' and not coalesce(${characters.audienceAll}, false) and coalesce(${characters.slug}, '') like 'official-%')`

async function cardPage(type: ExperienceType | null, userId: string | null, cursorValue: string | null, includeOwned = false, filter: CardFilter = {}, contactOnly = false, all = false): Promise<CardPage> {
  const unveil = await homeUnveilEnabled(userId)
  const verified = !unveil && await viewerVerified(userId)
  const sort = filter.sort ?? 'latest'
  const cursor = decodeCursor(cursorValue, sort)
  // 랭킹은 중복 없는 대화 인원, 후기는 공개된 원글 수(답글·숨김 제외)로 집계한다.
  // 11/23 사용자: 채팅순 맨 위에 고정할 작품(순서대로) — 점수에 큰 수를 더해 커서 넘김도 같은 기준으로 맞춘다.
  const rankBoost = sql.join(RANK_PINNED.map((slug, i) => sql`when ${slug} then ${(RANK_PINNED.length - i) * 1_000_000}`), sql` `)
  const score = sort === 'ranking'
    ? sql<number>`((select count(distinct s.user_id)::int from roleplay_sessions s where s.character_id = ${characters.id} and s.deleted_at is null and not s.draft) + (case ${characters.slug} ${rankBoost} else 0 end))::int`
    : sort === 'reviews'
      ? sql<number>`(select count(*)::int from character_comments cc where cc.character_id = ${characters.id} and cc.parent_id is null and cc.hidden_at is null)`
      : sql<number>`0`
  const afterDate = cursor ? or(
    lt(characters.createdAt, sql`${cursor.createdAt}::timestamptz`),
    and(eq(characters.createdAt, sql`${cursor.createdAt}::timestamptz`), lt(characters.id, cursor.id)),
  ) : undefined
  const query = db.select({ ...pageColumns, sortScore: score })
    .from(characters)
    .leftJoin(contactProfiles, eq(contactProfiles.characterId, characters.id))
    .where(and(
      isNull(characters.deletedAt),
      eq(characters.isDraft, false),
      ...(type ? [eq(characters.experienceType, type)] : []),
      ...(includeOwned ? [or(
        eq(characters.isOfficial, true),
        eq(characters.isPublic, true),
        // 11/12: 내 비공개 캐릭터는 사진이 있을 때만 — 사진 없는 준비 중 캐릭터가 홈에 빈 카드로 섞였다.
        ...(userId ? [and(eq(characters.ownerId, userId), sql`jsonb_array_length(coalesce(${characters.images}, '[]'::jsonb)) > 0`)] : []),
      )] : [or(eq(characters.isOfficial, true), eq(characters.isPublic, true))]),
      genreMatch(characters.id, filter.genres),
      relationMatch(filter.relations),
      discoveryMatch(filter.tags),
      // 12/8 성향 '전체' 작품은 남성향·여성향 둘 다에.
      ...(filter.audience ? [or(eq(characters.audience, filter.audience), eq(characters.audienceAll, true))] : [notOfficialFemale]),
      // 이용 대상(10/28): 성인(언베일)만 캐릭터는 언베일을 켠 사람에게만.
      // 12/29 소개 글(작품 화면에 보이는 글)도 찾는다 — 제목이 작품 이름이라 그 안의 인물 이름으로는 하나도 안 나왔다. 제목·태그에 맞은 것이 앞에 온다(homeCatalog).
      ...(searchNeedles(filter.query ?? '').length ? [sql`(${containsAny(sql`concat_ws(' ', ${characters.name}, ${characters.role}, ${characters.tagline}, ${characters.relationshipKeywords}::text, ${selectedWorldGenre}, ${characters.personality})`, searchNeedles(filter.query ?? ''))})`] : []),
      ...(contactOnly ? [eq(contactProfiles.enabled, true)] : []),
      ...(cursor ? [sort === 'latest' ? afterDate : or(lt(score, cursor.score), and(eq(score, cursor.score), afterDate))] : []),
    ))
    .orderBy(...(sort === 'latest' ? [] : [desc(score)]), desc(characters.createdAt), desc(characters.id))
    .$dynamic()
  const rows = await (all ? query : query.limit(PAGE_SIZE + 1))
  let pageRows = all ? rows : rows.slice(0, PAGE_SIZE)
  // 언베일 관문(adultCharacter)을 지나는 작품 — 19 토글을 켠 사람에게도 이 작품들만 19 카드(19 사진 포함)로 보낸다.
  const adult = new Set<string>()
  if (unveil && pageRows.length) {
    const eligible = await db.select({ id: characters.id, age: characters.age, role: characters.role, occupation: characters.occupation, socialPosition: characters.socialPosition, tagline: characters.tagline }).from(characters)
      .where(and(inArray(characters.id, pageRows.map(c => c.id)), sql`not coalesce((select vi.has_real_person_reference from character_visual_identities vi where vi.character_id = ${characters.id} and vi.is_active = true order by vi.version desc limit 1), false)`))
    for (const c of eligible) if (adultCharacter(c)) adult.add(c.id)
    // 12/29 나이가 적히지 않아 판정할 수 없는 작품은 숨기지 않는다 — 만들기에 나이 칸이 없어 '전체 이용자'로 만든 유저 작품이 19 토글을 켠 사람의 홈·탐색·검색에서 통째로 빠졌다(만든 본인에게도).
    // 숫자로 만 19세 미만이거나 미성년·학생 낱말이 있는 작품, 실존 인물 참조는 그대로 숨긴다(나이 칸에 숫자가 하나라도 있으면 — 전각 숫자 포함 — 예전 기준 그대로).
    // 목록에 보일지만 바꾼다 — 나이를 모르는 작품은 언베일 관문을 못 지나 일반 방으로 열리고(simulation/start), 카드도 일반 모드 그대로 보낸다(아래 veiled).
    const allowed = new Set(eligible.filter(c => adult.has(c.id) || (!/\p{Nd}/u.test(c.age ?? '') && !listMinor([c.age, c.occupation, c.socialPosition, c.role, c.tagline]))).map(c => c.id))
    pageRows = pageRows.filter(c => allowed.has(c.id))
  }
  const plays = await playCounts(pageRows.map(row => row.id))
  const last = rows.slice(0, PAGE_SIZE).at(-1)
  return {
    // 11/6: veiled = 언베일을 안 켠 사람 — 표지 흐림(coverUnveil 카드만 그림)과 카드 사진 자동 넘김의 언베일 사진 제외에 같이 쓴다.
    // 12/29: 19 토글을 켠 사람이라도 나이를 판정할 수 없는 작품의 카드는 일반 모드 그대로(adult 는 토글을 안 켠 사람에겐 비어 있다).
    items: await withChats(pageRows.map(({ createdAtKey, sortScore: _sortScore, ...row }) => card({ ...row, slug: row.slug ?? row.id }, { plays: plays.get(row.id) ?? 0, veiled: !adult.has(row.id), createdAt: createdAtKey }, verified))),
    nextCursor: !all && rows.length > PAGE_SIZE && last ? Buffer.from(JSON.stringify(sort === 'latest' ? [last.createdAtKey, last.id] : [last.createdAtKey, last.id, sort, last.sortScore])).toString('base64url') : null,
  }
}

/** 홈 = 미로 캐릭터(첫 베타는 캐릭터챗을 싣지 않는다, E-57). 로그인한 사람은 자기가 만든 비공개 캐릭터도 본다(2026-09-29). 장르·관계 칩으로 거른다(2026-09-30). */
export const homePage = (userId: string | null, cursor: string | null = null, filter: CardFilter = {}) => cardPage('reality', userId, cursor, true, filter)
/**
 * 성인 전용 작품을 목록에 보일지. 12/23 사용자: 19 토글을 꺼도(로그인 전 포함) 남성향은 전부 보인다 — 12/10~11 의 '켠 사람에게만'을 뒤집음.
 * 대화·언베일 사진은 그대로 성인 인증 + 토글 뒤에만. 미성년으로 확인된 회원에게는 계속 숨긴다(12/19 배너와 같은 기준).
 */
export async function adultListed(userId: string | null): Promise<(c: { adultOnly?: boolean; audience?: Audience | null; slug?: string }) => boolean> {
  if (await homeUnveilEnabled(userId)) return () => true
  // 12/28 사용자: 19 인증을 하지 않은 사람(로그인 전 포함)에게는 고정 작품(PINNED_TOP)을 목록 어디에도 보이지 않는다 — 홈·탐색·검색·팔로우·제작자 화면(creatorCards). 주소로 직접 여는 작품 화면은 그대로.
  const [minor, verified] = userId ? await Promise.all([knownMinor(userId), viewerVerified(userId)]) : [false, false]
  return c => (verified || !PINNED_TOP.includes(c.slug ?? '')) && (!c.adultOnly || (!minor && c.audience === 'male'))
}
/** 12/28 사용자: 19 인증 전에는 고정 작품의 작품 화면(상세·댓글·기록관)도 막는다 — 만든 사람 본인은 빼고. */
export const pinnedBlocked = async (c: { slug?: string | null; ownerId?: string | null }, userId: string | null): Promise<boolean> =>
  PINNED_TOP.includes(c.slug ?? '') && !(userId && c.ownerId === userId) && !(await viewerVerified(userId))
/** 보는 사람이 19 인증을 했는지(1년 유효) — 로그인 전이면 false. */
async function viewerVerified(userId: string | null): Promise<boolean> {
  if (!userId) return false
  const [u] = await db.select({ at: users.adultVerifiedAt }).from(users).where(eq(users.id, userId)).limit(1)
  return adultVerified(u?.at)
}
const searchText = (fields: Array<string | null | undefined>) => fields.filter(Boolean).join(' ').replace(/\s+/g, '').toLowerCase()
/** 홈·검색은 더 보기 없이, 접근 가능한 캐릭터 전체를 현재 정렬 기준으로 보여준다. */
export const homeCatalog = async (userId: string | null, filter: CardFilter = {}) => {
  const [raw, listed] = await Promise.all([cardPage('reality', userId, null, true, filter, false, true), adultListed(userId)])
  const page = { ...raw, items: raw.items.filter(listed) }
  // 12/17 사용자: 홈 배너만은 19 토글과 상관없이 성인 작품도 — 목록에서 뺀 것을 따로 넘긴다(배너가 고른다).
  const hiddenAdult = raw.items.filter(c => !listed(c))
  // 12/30 사용자: 탐색에서 기간을 고르면 그 기간에 대화한 사람 순. 랭킹은 홈 순위와 같은 고정 작품을 맨 앞에 둔다(누적 랭킹의 고정 5개는 기간 순위엔 쓰지 않는다).
  let items = filter.audience ? page.items : mixAudience(page.items)
  if (filter.period) { const { counts, pins } = await periodData(userId, page.items); items = periodList(page.items, counts, filter.period, { latest: filter.sort === 'latest', pins: filter.sort === 'ranking' ? pins : [] }) }
  const needles = searchNeedles(filter.query ?? '')
  if (!needles.length) return { ...page, items, hiddenAdult }
  const direct = (c: HomeCard) => { const text = searchText([c.name, c.role, c.tagline, c.genre, ...c.relationshipKeywords]); return needles.some(n => text.includes(n)) }
  return { ...page, items: [...items.filter(direct), ...items.filter(c => !direct(c))], hiddenAdult }
}
/** 탐색 화면이 기간을 스스로 줄 세우는 데 쓰는 것 — 기간별 대화 인원과 랭킹 맨 앞 고정 작품(19 인증 여부에 따라). 화면이 이미 목록 전체를 갖고 있어 누를 때마다 서버에 다녀오지 않게 한다. */
export async function periodData(userId: string | null, items: HomeCard[]): Promise<{ counts: PeriodCounts; pins: string[] }> {
  const [hot, unveil, verified] = await Promise.all([hotCounts(items.map(c => c.id)), homeUnveilEnabled(userId), viewerVerified(userId)])
  return { counts: Object.fromEntries([...hot].map(([id, { live, day, week, month }]) => [id, { live, day, week, month }])), pins: unveil || verified ? PINNED_TOP : PINNED_TOP_UNVERIFIED }
}
/** 12/11 사용자: 전체 홈은 여성향을 맨 뒤가 아니라 섞어서 — 단 너무 번갈지 않게 세 칸에 하나만 여성향(각 쪽 안의 순서는 그대로), 한쪽이 떨어지면 나머지를 잇는다.
 *  femaleFirst: 첫 칸을 여성향(남자 캐릭터)으로 — 12/11 사용자: 인기 랭킹 1위는 남자 한 명. */
export function interleaveAudience<T extends { audience?: Audience | null }>(items: T[], femaleFirst = false, every = 3): T[] {
  const m = items.filter(c => c.audience !== 'female'), f = items.filter(c => c.audience === 'female')
  const out: T[] = []
  while (m.length || f.length) out.push((out.length % every === (femaleFirst ? 0 : every - 1) ? f.shift() ?? m.shift() : m.shift() ?? f.shift())!)
  return out
}
/** 탐색·검색 결과의 첫 목록 — 서버에서 한 번 섞어 넘긴다(10/27). 화면에서 섞으면 서버 HTML 과 순서가 달라 그릴 때 어긋난다. */
/** 12/4 사용자: 검색 결과도 섞는다. 12/29 여성향도 맨 뒤가 아니라 고르게(mixAudience). */
export function shuffledCards<T extends { audience?: Audience | null }>(items: readonly T[]): T[] {
  const out = [...items]
  for (let index = out.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1))
    ;[out[index], out[other]] = [out[other]!, out[index]!]
  }
  return mixAudience(out)
}
/** 미로 = 앱 밖 연락(문자·전화)이 실제로 켜진 미로 캐릭터만(2026-09-30 요청, 예전 홈 R 스위치와 같은 기준). */
export const miroPage = (userId: string | null, cursor: string | null = null) => cardPage('reality', userId, cursor, true, {}, true)
export const miroCatalog = (userId: string | null) => cardPage('reality', userId, null, true, {}, true, true)

/**
 * 홈 섹션(11/8, 베이비챗 홈 분석 반영). 목록은 homeCatalog 한 번만 읽고 나눈다. 한 캐릭터는 한 섹션에만(10/19 사용자 요청).
 * 순서: 지금 뜨는 신작 → 남성향/여성향 인기 TOP 10 → 미로 오리지널 신작 → 나에게 맞춘 → 따끈따끈한 유저 신작 → 태그 → 세이프티 인기 → 전체.
 * - 지금 뜨는 신작: 만든 지 21일 안, 최근 7일 대화 인원순(같으면 최신).
 * - 인기 TOP 10·세이프티·맞춤: 최근 7일 대화 인원순(같으면 누적, 같으면 최신) — 대화가 쌓이기 전엔 최신순과 같다.
 * - 오리지널·유저 신작: 최신순. 세이프티는 언베일을 켠 사람에게만, 성인 전용이 아닌 캐릭터.
 */
const MIRO_OFFICIAL = ['official-m-miro', 'official-m-veil', 'official-m-fairies', 'official-m-librarian', 'official-m-painter', 'official-m-exchange', 'official-m-artisan', 'official-m-tailor']
const PINNED_TOP = ['official-m-boarding-wife']
const pinRank = (c: { slug: string }) => { const i = PINNED_TOP.indexOf(c.slug); return i < 0 ? PINNED_TOP.length : i }
/** 12/26 사용자: '지금 뜨는 이야기' 1위도 고정 작품(PINNED_TOP)으로 — 목록에 있을 때만 맨 앞으로 옮기고 나머지 순서는 그대로. 언베일 전용 작품이라 그 작품이 보이는 사람에게만 해당한다. */
/** 12/28 사용자: 19 인증을 하지 않은 사람(로그인 전 포함)의 순위에는 고정 작품을 아예 넣지 않는다 — verified=false 면 뺀다.
 *  같은 날: 그 사람들의 1위는 '신탁이 잘못 배달됐습니다'로 고정(1위에 있던 남자 캐릭터 작품과 3위를 맞바꿈). */
const PINNED_TOP_UNVERIFIED = ['official-m-oracle-mail']
export const pinnedFirst = <T extends { slug: string }>(items: T[], verified = true): T[] => {
  const pins = verified ? PINNED_TOP : PINNED_TOP_UNVERIFIED
  const rank = (c: T) => { const i = pins.indexOf(c.slug); return i < 0 ? pins.length : i }
  return items.filter(c => verified || !PINNED_TOP.includes(c.slug)).sort((a, b) => rank(a) - rank(b))
}
export type HomeSections = { rising: HomeCard[]; popularMale: HomeCard[]; popularFemale: HomeCard[]; originals: HomeCard[]; forYou: HomeCard[]; fresh: HomeCard[]; safety: HomeCard[]; tags: string[]; others: HomeCard[]; /** 11/20 사용자: 홈 '전체 캐릭터'는 위 줄에 나온 것까지 전부(탐색과 같은 수) — others 는 줄에 안 뽑힌 나머지라 수가 달랐다. */ all: HomeCard[]; filters: DiscoveryGroup[]; /** 12/17 19 토글이 꺼져 목록에서 뺀 성인 작품(홈 배너용). */ hiddenAdult: HomeCard[] }
export async function homeSections(userId: string | null, audience?: Audience): Promise<HomeSections> {
  const [{ items: raw, hiddenAdult }, chattedRows, unveil] = await Promise.all([
    homeCatalog(userId, { sort: 'latest', audience }),
    userId ? db.selectDistinct({ id: roleplaySessions.characterId }).from(roleplaySessions)
      .where(and(eq(roleplaySessions.userId, userId), isNull(roleplaySessions.deletedAt))) : Promise.resolve([]),
    homeUnveilEnabled(userId),
  ])
  const recent = await playCounts(raw.map(c => c.id), 7)
  const items = raw.map(c => ({ ...c, recentPlays: recent.get(c.id) ?? 0 }))
  const newest = (a: HomeCard, b: HomeCard) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '')
  // 11/8 베이비챗 확인: 누적 순이 아니라 최근 기간 지표로 줄 세운다 → 최근 7일 대화 인원, 같으면 누적, 같으면 최신.
  const byPlays = (a: HomeCard, b: HomeCard) => (b.recentPlays ?? 0) - (a.recentPlays ?? 0) || b.plays - a.plays || newest(a, b)
  let pool = items
  // ranked = 순위가 의미 있는 줄은 섞지 않는다. 나머지 줄은 들어올 때마다 섞는다(10/20 사용자 요청).
  const take = (pick: (c: HomeCard) => boolean, order: (a: HomeCard, b: HomeCard) => number, ranked = true) => {
    const got = pool.filter(pick).sort(order).slice(0, 10)
    const ids = new Set(got.map(c => c.id))
    pool = pool.filter(c => !ids.has(c.id))
    return ranked ? got : shuffle(got)
  }
  // 11/9 사용자: '미로 오리지널' 줄엔 미로 공식 캐릭터(앱 의인화)만, 다른 줄엔 안 나오게 맨 먼저 뽑는다. 순서 고정.
  const originals = take(c => MIRO_OFFICIAL.includes(c.slug), (a, b) => MIRO_OFFICIAL.indexOf(a.slug) - MIRO_OFFICIAL.indexOf(b.slug))
  const cutoff = new Date(Date.now() - 21 * 864e5).toISOString()
  // 11/23 사용자: '니 엄마 잘먹겠습니다'를 홈 맨 위(첫 줄 첫 칸)로 — PINNED_TOP 은 날짜와 상관없이 지금 뜨는 신작 맨 앞.
  const rising = take(c => PINNED_TOP.includes(c.slug) || (c.createdAt ?? '') >= cutoff, (a, b) => pinRank(a) - pinRank(b) || (b.recentPlays ?? 0) - (a.recentPlays ?? 0) || newest(a, b))   // 신작은 누적보다 최신이 먼저
  const popularMale = audience === 'female' ? [] : take(c => c.audience === 'male', byPlays)
  const popularFemale = audience === 'male' ? [] : take(c => c.audience === 'female', byPlays)
  // 나에게 맞춘: 대화해 본 캐릭터들과 장르가 겹치는, 아직 대화하지 않은 캐릭터. 대화가 없으면 아무 캐릭터.
  const chatted = new Set(chattedRows.map(r => r.id))
  const liked = new Set(items.filter(c => chatted.has(c.id)).flatMap(c => genreValues(c.genre)))
  let forYou = take(c => !chatted.has(c.id) && genreValues(c.genre).some(g => liked.has(g)), byPlays, false)
  if (forYou.length < 3) forYou = [...forYou, ...take(c => !chatted.has(c.id), byPlays, false)].slice(0, 10)
  const fresh = take(c => !c.isOfficial && !c.slug.startsWith('official-'), newest)
  const safety = unveil ? take(c => !c.adultOnly && !c.coverUnveil, byPlays) : []
  const filters = availableDiscoveryGroups(items)
  // 태그 줄: 대화가 많은 캐릭터에 붙은 태그부터(각 묶음의 인기 태그), 없으면 묶음 앞 태그.
  const tags = [...new Set(filters.flatMap(g => g.popularTags ?? g.tags.slice(0, 2)))].slice(0, 16)
  // 11/9 사용자: 한 캐릭터는 홈에서 한 섹션에만 — 아래 격자도 위 줄에 안 나온 캐릭터만(10/28 '전부 보여 주기'를 뒤집음).
  return { rising, popularMale, popularFemale, originals, forYou, fresh, safety, tags, others: pool, all: items, filters, hiddenAdult }
}

function shuffle<T>(xs: T[]): T[] {
  const a = [...xs]
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!] }
  return a
}

/** 인기 = 대화한 사람 수 순서로 6명. 장르를 고르면 그 장르 안에서 줄 세운다(2026-09-30). */
/** veiled = 언베일을 안 켠 사람(11/6) — 언베일 표지 카드를 흐리고 언베일 사진은 넘기지 않는다. */
export async function popularHomeCards(genres: string[] = [], veiled = true): Promise<HomeCard[]> {
  if (indexedDiscoveryEnabled()) {
    const ranked = await rankedPopularIds(genreMatch(sql.raw('c.id'), genres))
    if (ranked.length === 0) return []
    const rows = await db.select(pageColumns)
      .from(characters)
      .leftJoin(contactProfiles, eq(contactProfiles.characterId, characters.id))
      .where(and(
        inArray(characters.id, ranked.map(row => row.character_id)),
        or(eq(characters.isOfficial, true), eq(characters.isPublic, true)),
        eq(characters.isDraft, false), isNull(characters.deletedAt), notOfficialFemale,
      ))
    const byId = new Map(rows.map(row => [row.id, row]))
    return withChats(ranked.flatMap(({ character_id, plays }) => {
      const row = byId.get(character_id)
      if (!row) return []
      const { createdAtKey: _createdAtKey, ...details } = row
      return [card({ ...details, slug: details.slug ?? details.id }, { plays, veiled })]
    }))
  }
  const counts = db.select({ characterId: roleplaySessions.characterId, plays: sql<number>`count(distinct ${roleplaySessions.userId})::int`.as('plays') })
    .from(roleplaySessions).where(and(isNull(roleplaySessions.deletedAt), eq(roleplaySessions.draft, false))).groupBy(roleplaySessions.characterId).as('play_counts')
  const rows = await db.select({ ...pageColumns, plays: counts.plays })
    .from(characters)
    .innerJoin(counts, eq(counts.characterId, characters.id))
    .leftJoin(contactProfiles, eq(contactProfiles.characterId, characters.id))
    .where(and(or(eq(characters.isOfficial, true), eq(characters.isPublic, true)), eq(characters.isDraft, false), isNull(characters.deletedAt), gt(counts.plays, 0), notOfficialFemale, genreMatch(characters.id, genres)))
    .orderBy(desc(counts.plays), desc(characters.createdAt), desc(characters.id))
    .limit(6)
  return withChats(rows.map(({ createdAtKey: _createdAtKey, plays, ...row }) => card({ ...row, slug: row.slug ?? row.id }, { plays, veiled })))
}


/** 공개된 캐릭터 (초안·삭제 제외). 검색에서는 내 것을 별도 목록에 담으므로 중복을 피한다. */
async function publicCharacters(viewerId: string | null, limit: number, type: ExperienceType | null, includeOfficial = false): Promise<(OfficialCard & { isOfficial: boolean })[]> {
  const rows = await db.select({
    id: characters.id, slug: characters.slug, name: characters.name, role: characters.role, isOfficial: characters.isOfficial,
    occupation: characters.occupation, relationshipKeywords: characters.relationshipKeywords,
    accentA: characters.accentA, accentB: characters.accentB, genre: selectedWorldGenre,
    tagline: characters.tagline, startingContext: characters.startingContext, images: cardImages,
    contactEnabled: contactProfiles.enabled,
  })
    .from(characters)
    .leftJoin(contactProfiles, eq(contactProfiles.characterId, characters.id))
    .where(and(
      eq(characters.isPublic, true), eq(characters.isDraft, false),
      isNull(characters.deletedAt),
      ...(!includeOfficial ? [eq(characters.isOfficial, false)] : []),
      ...(type ? [eq(characters.experienceType, type)] : []),
      ...(viewerId ? [ne(characters.ownerId, viewerId)] : []),
    ))
    .orderBy(desc(characters.createdAt))
    .limit(limit)
  return rows as (OfficialCard & { isOfficial: boolean })[]
}

/** 11/12 카드 표지의 '대화 수' — 그 작품에서 오간 턴의 합(지운 대화방 제외). 한 번의 질의로 붙인다. */
async function withChats(cards: HomeCard[]): Promise<HomeCard[]> {
  if (cards.length === 0) return cards
  const rows = await db.select({ id: roleplaySessions.characterId, n: sql<number>`coalesce(sum(${roleplaySessions.turnCount}), 0)::int` })
    .from(roleplaySessions)
    .where(and(inArray(roleplaySessions.characterId, cards.map(c => c.id)), isNull(roleplaySessions.deletedAt), eq(roleplaySessions.draft, false)))
    .groupBy(roleplaySessions.characterId)
  const chats = new Map(rows.map(r => [r.id, r.n]))
  return cards.map(c => ({ ...c, chats: chats.get(c.id) ?? 0 }))
}

/** 캐릭터별 대화 인원. 한 번의 질의로 모아 카드에 붙인다. */
/** 11/25 홈 '지금 가장 핫한' — 기간별 대화한 사람 수(실시간 6시간·일간 1일·주간 7일·월간 30일·전체). */
export async function hotCounts(ids: string[]): Promise<Map<string, { live: number; day: number; week: number; month: number; all: number }>> {
  if (ids.length === 0) return new Map()
  const n = (w: string) => sql<number>`(count(distinct ${roleplaySessions.userId}) filter (where ${roleplaySessions.lastInteractionAt} > now() - ${w}::interval))::int`
  const rows = await db.select({ id: roleplaySessions.characterId, live: n('6 hours'), day: n('1 day'), week: n('7 days'), month: n('30 days'), all: sql<number>`count(distinct ${roleplaySessions.userId})::int` })
    .from(roleplaySessions).where(and(inArray(roleplaySessions.characterId, ids), isNull(roleplaySessions.deletedAt), eq(roleplaySessions.draft, false))).groupBy(roleplaySessions.characterId)
  return new Map(rows.map(({ id, ...r }) => [id, r]))
}

export async function playCounts(ids: string[], days?: number): Promise<Map<string, number>> {
  if (ids.length === 0) return new Map()
  const rows = await db.select({ id: roleplaySessions.characterId, n: sql<number>`count(distinct ${roleplaySessions.userId})::int` })
    .from(roleplaySessions)
    .where(and(inArray(roleplaySessions.characterId, ids), isNull(roleplaySessions.deletedAt), eq(roleplaySessions.draft, false),
      ...(days ? [gt(roleplaySessions.lastInteractionAt, sql`now() - make_interval(days => ${days})`)] : [])))
    .groupBy(roleplaySessions.characterId)
  return new Map(rows.map((r) => [r.id, r.n]))
}


/**
 * 한 유형의 전체 그리드. 주제로 나누지 않고 한 번에 보여준다.
 */
export async function discoverGrid(userId: string | null, type: ExperienceType): Promise<HomeCard[]> {
  // Fetch independent card collections together; aggregate counts once after IDs are known.
  const [officials, shared, mine] = await Promise.all([
    listOfficials(type),
    publicCharacters(userId, 60, type),
    userId ? db.select({
    id: characters.id, slug: characters.slug, name: characters.name, role: characters.role,
    occupation: characters.occupation, relationshipKeywords: characters.relationshipKeywords,
    accentA: characters.accentA, accentB: characters.accentB, genre: selectedWorldGenre,
    tagline: characters.tagline, startingContext: characters.startingContext, images: cardImages,
    contactEnabled: contactProfiles.enabled,
  })
    .from(characters)
    .leftJoin(contactProfiles, eq(contactProfiles.characterId, characters.id))
    .where(and(eq(characters.ownerId, userId), eq(characters.experienceType, type), isNull(characters.deletedAt)))
    .orderBy(desc(characters.createdAt))
    .limit(30) : Promise.resolve([]),
  ])
  const plays = await playCounts([...officials, ...shared].map(c => c.id))
  const all = officials.map(c => card(c, { plays: plays.get(c.id) ?? 0 }))
  const sharedCards = shared.map(c => card({ ...c, slug: c.slug ?? c.id }, { plays: plays.get(c.id) ?? 0 }))
  return withChats([...all, ...sharedCards, ...(mine as OfficialCard[]).map((c) => card({ ...c, slug: c.slug ?? c.id }))])
}

/** 11/12 크리에이터 페이지 — 그 크리에이터의 공개 작품, 최신순. 키가 필명('pen:이름')이면 운영 작품 중 그 필명으로 보이는 것만. 홈 카드와 같은 모양·같은 흐림 규칙. */
export async function creatorCards(key: string, viewerId: string | null): Promise<HomeCard[]> {
  const pen = key.startsWith('pen:') ? key.slice(4) : null
  const [rows, unveil] = await Promise.all([
    db.select(pageColumns).from(characters)
      .leftJoin(contactProfiles, eq(contactProfiles.characterId, characters.id))
      .where(and(pen ? and(eq(characters.ownerId, OFFICIAL_OWNER_ID), sql`${characters.slug} like 'official-%'`) : eq(characters.ownerId, key),
        or(eq(characters.isOfficial, true), eq(characters.isPublic, true)), eq(characters.isDraft, false), isNull(characters.deletedAt)))
      .orderBy(desc(characters.createdAt)).limit(200),
    homeUnveilEnabled(viewerId),
  ])
  // 12/28 사용자: 제작자 화면에서도 19 인증 전에는 고정 작품을 뺀다(adultListed 와 같은 기준).
  const verified = unveil || await viewerVerified(viewerId)
  const mine = (pen ? rows.filter(r => creatorName({ slug: r.slug, audience: r.audience }) === pen) : rows).filter(r => verified || !PINNED_TOP.includes(r.slug ?? ''))
  const plays = await playCounts(mine.map(r => r.id))
  return withChats(mine.map(({ createdAtKey, ...row }) => card({ ...row, slug: row.slug ?? row.id }, { plays: plays.get(row.id) ?? 0, veiled: !unveil, createdAt: createdAtKey }, verified)))
}
