import { officialDescription, officialEntry, officialIntro, officialSamples } from '@/lib/editorial/official-copy'
import { features } from '@miro/config'
import { introDialogue, introScenes, sampleDialogue, sceneOpening } from '@/lib/intro-dialogue'
import { dropImageCodes } from '@/lib/image-codes'
import { explicitText, VEILED_LINE } from '@/lib/explicit-text'
import { isUnveilPhoto, safePhotos, veilSrc, VEILED_SRC } from '@/lib/unveil-photo'
import { creatorName } from '@/lib/creator-name'
import { RichText } from '@/components/scene/rich-text'
import { characterEditorial } from '@/components/scene/character-editorial'
import { sampleWithAtmosphere } from '@/lib/sample-atmosphere'
import { IntroPreview, type IntroScene } from './intro-preview'
import { CharacterSettings } from './settings'
import { after } from 'next/server'
import { notFound } from 'next/navigation'
import { currentUser } from '@/lib/auth'
import { getCharacterByKey } from '@/lib/characters'
import { characterLikeState, countChats, countComments, listComments, similarCharacters, markCommentsSeen } from '@/lib/social'
import { Back, LogoMark, Page, TransitionLink } from '@/components/ui'
import { SubmitButton } from '@/components/ui/submit-button'
import { COPY } from '@/lib/copy'
import { DetailHero } from './hero'
import { LikeButton, Rule, Stat, SimilarRow, CommentsPreview } from './sections'
import { subject, withParticle } from '@/lib/format'
import { hotFirst } from '@/lib/character-card-copy'
import { startRoleplay } from './actions'
import { getLanguage, getT } from '@/lib/i18n/server'
import { ResumeOrNew, StartWithLogin, StartWithUnveil, SubmitNavigates } from './start-button'
import { CreatorRow } from '@/components/creator-row'
import { creatorKeyOf, creatorOf } from '@/lib/creators'
import { UnveilCover } from '@/components/unveil-badge'
import { homeUnveilEnabled } from '@/lib/home-mode'
import { pinnedBlocked } from '@/lib/home'
import { AdultGate } from './adult-gate'
import { coverTitle } from '@/lib/editorial/cover-title'
import { hasActiveRun, reachedEndings } from '@/lib/ending-collection'
import { MIN_SHOWN_CHATS } from '@/lib/count-display'
import { characters, db, users } from '@miro/db'
import { workAssets } from '@/lib/play/assets'
import { AssetGallery } from './assets'
import { eq } from 'drizzle-orm'
import { fillCharacterMacros } from '@miro/domain'

export default async function CharacterDetail({ params }: { params: Promise<{ slug: string }> }) {
  // 로그인 전에도 캐릭터를 살펴볼 수 있다 — 문 앞에서 묻는다 (E-48).
  const t = await getT()
  const user = await currentUser()
  // 11/12 사용자: 로그인 전에도 상세를 본다 — '대화하기'를 누르면 로그인 시트(StartWithLogin).
  const { slug } = await params
  const stored = await getCharacterByKey(slug, user?.id ?? null)
  // 12/8 자동 번역 — 보는 사람 언어(영·일·중)의 번역이 있으면 제목·한 줄 소개·소개를 그걸로.
  const lang = await getLanguage()
  const tr = stored && lang !== 'ko' ? stored.translations?.[lang as 'en' | 'ja' | 'zh'] : undefined
  // 12/29 사진을 아직 안 올린 이미지 코드는 저장 글에 남아 있다(만들기 저장) — 작품 화면에서는 지우고, 그래서 글이 빈 예시 줄은 뺀다(인트로 줄은 장면 정보가 붙어 있을 수 있어 아래 lines 에서 건너뛴다).
  const c = stored ? { ...stored, ...(tr ? { name: tr.title || stored.name, tagline: tr.tagline || stored.tagline, personality: tr.description || stored.personality } : {}), sampleDialogue: [...officialIntro(stored, stored.sampleDialogue).filter(d => d.purpose === 'intro'), ...officialSamples(stored, stored.sampleDialogue)].map(d => ({ ...d, text: dropImageCodes(d.text) })).filter(d => d.text || d.purpose === 'intro') } : null
  if (!c) notFound()
  // 12/28 사용자: 19 인증 전에는 고정 작품의 화면을 막는다 — 안내와 인증 버튼만.
  if (await pinnedBlocked(c, user?.id ?? null)) return <AdultGate slug={slug} signedIn={!!user} />
  if (user && c.ownerId === user.id) after(() => markCommentsSeen(c.id))   // 12/26 내 캐릭터 목록의 '새 댓글' 수
  const unveil = await homeUnveilEnabled(user?.id ?? null)
  // 11/25: 언베일을 안 켠 사람에겐 표지·인트로의 언베일 사진 주소를 자리표시로 바꿔 보낸다(전엔 주소를 보내고 화면에서만 흐렸다).
  if (!unveil) {
    // 12/23 사용자: 19 로 분류된 사진만 빼고 나머지는 다 보인다(12/4 의 '성인 전용은 대표사진 한 장만'을 뒤집음).
    c.images = safePhotos(c.images, c.coverUnveil)
    c.sampleDialogue = c.sampleDialogue.map(d => d.image ? { ...d, image: veilSrc(d.image, false) } : d)
  }
  // 11/12 사용자: 성인 전용 작품도 상세는 보인다(표지·인트로는 흐림). 언베일을 안 켰으면 '대화하기'가 본인인증·언베일 켜기로 바뀐다.
  const coverVeiled = c.images[0] === VEILED_SRC
  const locked = !!user && c.adultOnly && !unveil && c.ownerId !== user.id
  const can = features()
  const editedDescription = officialDescription(c)

  // 11/12 크리에이터 이름 — 해시태그 아래와 응원 버튼에 같이 쓴다(운영 작품은 그림체별 필명, lib/creator-name).
  const creator = creatorName(c, c.ownerId ? (await db.select({ name: users.displayName }).from(users).where(eq(users.id, c.ownerId)).limit(1))[0]?.name : null)
  const creatorKey = creatorKeyOf(c)
  const [comments, commentCount, similar, likes, reached, running, creatorInfo, situation, chatters] = await Promise.all([
    listComments(c.id, user?.id ?? null, 8, 'popular'),
    countComments(c.id),
    similarCharacters(c.id, c.worldGenre, c.experienceType, unveil),
    characterLikeState(c.id, user?.id ?? null),
    c.endings.length && user ? reachedEndings(c.id, user.id) : Promise.resolve(new Set<string>()),
    // 11/20 사용자: 이미 대화한 방이 있으면 '이어서 대화 · 새로 대화' 두 버튼(엔딩 작품만이 아니라 전부).
    user ? hasActiveRun(c.id, user.id) : Promise.resolve(false),
    creatorKey ? creatorOf(creatorKey, user?.id ?? null) : Promise.resolve(null),
    // 11/25 '에셋' 칸 — 상황 사진은 커서 기본 조회(getOne)에 안 싣고 상세에서만 따로 읽는다.
    db.select({ images: characters.situationImages }).from(characters).where(eq(characters.id, c.id)).then(r => r[0]?.images ?? []),
    countChats(c.id),
  ])
  const assets = workAssets(situation, unveil)
  // 장면 안의 독자에게 직접 말하는 2인칭을 유지한다.
  // 11/18 붙여 넣은 바베챗식 설정의 {{char}}·{{user}} — 소개 화면에선 캐릭터 이름·'당신'.
  const me = (text: string | null) => fillCharacterMacros(text ?? '', c.name, '당신')
  // 시작 상황(도입부)이 둘 이상이면 고른다 — 고른 값은 아래 '대화 시작하기' 폼으로 간다(form 속성).
  const scenes = introScenes(c.sampleDialogue)
  // 각 캐릭터의 분위기에 맞는 이름·당신·핵심어 색.
  const names = { character: c.name, user: ['당신'],
    ...characterEditorial({ slug: c.slug, name: c.name, genre: c.worldGenre, occupation: c.occupation }) }
  const introScenesData: IntroScene[] = (scenes.length ? scenes : ['']).map((scene) => {
    const opening = sceneOpening(c.sampleDialogue, scene)
    return {
      value: scene,
      briefing: officialEntry(stored!, stored!.sampleDialogue, scene),
      label: scene || t('처음부터'),
      meta: [opening?.time ?? c.startingTime, opening?.location ?? c.worldLocation].filter(Boolean).join(' | '),
      context: editedDescription ? '' : !unveil && explicitText(opening?.context ?? c.startingContext) ? t(VEILED_LINE) : me(opening?.context ?? c.startingContext),
      lines: introDialogue(c.sampleDialogue, scene).filter(d => d.text || d.image).map((d) => ({
        role: d.role === 'character' ? 'character' as const : 'narrator' as const,
        text: !unveil && explicitText(d.text) ? t(VEILED_LINE) : d.role === 'narrator' ? me(d.text) : d.text,
        ...(d.image ? { image: d.image } : {}),
      })),
      // 11/21 사용자: 상세 인트로 미리보기에도 그 장면의 인트로 상태창(대화방과 같은 값).
      status: introDialogue(c.sampleDialogue, scene).find((d) => d.status)?.status,
    }
  })

  const enter = startRoleplay.bind(null, slug)
  // 11/4: 언베일 수위 사진(대표·갤러리·인트로 장면)은 언베일을 안 켠 사람에게 흐리게 — 누르면 성인 본인인증 후 언베일이 켜진다.
  const unlockAt = { signedIn: !!user, returnTo: `/character/${slug}?unveil=enable` }
  // 11/12: 표지가 언베일이 아니어도 인트로에 노골적인 글이 있는 작품이면 인트로 사진을 같이 가린다. 글은 위 lines 에서 가림 문구로 바꾼다.
  const veilIntro = (c.coverUnveil || c.adultOnly || c.sampleDialogue.some(d => d.purpose === 'intro' && (explicitText(d.text) || isUnveilPhoto(d.image)))) && !unveil ? unlockAt : null
  // 공식 캐릭터의 추가 사진과 사용자가 올린 사진은 히어로 위 썸네일에서 바로 고른다.
  const heroImages = c.images
  // 장르와 관계 키워드가 겹치면 한 번만(11/4 #동창회 #첫사랑 두 번).
  const tags = hotFirst([...new Set([...(c.worldGenre ?? '').split('·').map((g) => g.trim().replace(/\s+/g, '')), ...c.relationshipKeywords].filter(Boolean))])
  // 라벨을 붙인 표 대신 읽히는 문장으로. 값이 없으면 그 문장이 통째로 빠진다.
  // socialPosition 이 직업을 이미 품고 있으면 직업을 빼서 같은 말을 두 번 하지 않는다
  // (히사시: '조직의 중간 간부' + '오사카 조직의 중간 간부').
  const job = c.occupation && c.socialPosition?.includes(c.occupation) ? null : c.occupation
  const profile: string[] = [
    [
      // 앞줄은 '32세 · 영국 · 고서 복원가.' 처럼 마침표로 닫는다 — 없으면 다음 문장과 붙어 읽힌다.
      [[c.age && (/^\d+$/.test(c.age) ? t('{age}세', { age: c.age }) : c.age), c.nationality, job].filter(Boolean).join(' · '), '.'].join(''),
      c.socialPosition ? `${withParticle(c.socialPosition, '이다', '다')}.` : '',
      c.mbti ? t('MBTI는 {mbti}.', { mbti: c.mbti }) : '',
    ].filter((x) => x && x !== '.').join(' '),
    ...(c.experienceType === 'reality' ? [[c.speechStyle, c.values].filter(Boolean).join(' ')] : []),
  ].filter((line) => line.trim())

  // 소개 글 뒤의 '상세정보' 단락(키·몸무게·쓰리사이즈)은 세부정보로 접는다.
  const cut = c.personality?.indexOf('\n\n상세정보') ?? -1
  const lead = me(cut >= 0 ? c.personality!.slice(0, cut) : c.personality)
  const details = me(cut >= 0 ? c.personality!.slice(cut + 2) : '')

  return (
    <Page immersive light className="character-detail-theme" style={{ paddingBottom: 'calc(88px + env(safe-area-inset-bottom))', background: 'var(--color-bg)' }}>
      {/* 11/5 사용자: '< 프로필 상세'와 편집은 사진 안이 아니라 사진 위쪽 줄에. */}
      {/* 11/20 사용자: 머리 줄을 조금 높이고(52→60) 안의 아이콘도 조금 크게, 가운데에 미로 마크와 '미로', 신고는 아이콘 버튼으로. */}
      <div className="detail-head" style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, minHeight: 60, padding: '4px var(--gutter)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Back href="/" bold size={30} />
          {/* 11/20 사용자: '프로필 상세' 글자는 뺐다 — 뒤로 가기만. */}
        </div>
        <span aria-hidden style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', display: 'inline-flex', alignItems: 'center', gap: 7, pointerEvents: 'none', color: 'var(--color-text-primary)', fontSize: 19, fontWeight: 700, letterSpacing: '-.02em' }}>
          <LogoMark size={24} label="" />{t('미로')}
        </span>
        {/* 등록한 캐릭터를 고치는 길은 여기 하나다 — 주인에게만 보인다. */}
        {user && c.ownerId === user.id && (
          <TransitionLink href={`/my/characters/${c.id}/edit`} aria-label={t('편집')}
            style={{ minWidth: 44, minHeight: 44, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-text-primary)' }}>
            <svg aria-hidden width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
          </TransitionLink>
        )}
        {/* 11/10 작품 신고 — 남의 작품에만. 기존 신고 화면(/report)을 쓴다. */}
        {c.ownerId !== user?.id && (
          <TransitionLink href={`/report?type=character&id=${c.id}`} aria-label={t('신고')} className="back-press"
            style={{ minWidth: 44, minHeight: 44, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-text-primary)' }}>
            {/* 신고 — 11/21 사용자: 점 세 개로(누르면 신고 화면). */}
            <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="12" cy="19" r="2" /></svg>
          </TransitionLink>
        )}
      </div>

      {/* 11/3: 컴퓨터에서는 위쪽을 사진 | 이름·소개·시작 버튼 두 칸으로(globals.css .detail-top). 휴대폰은 위아래 그대로. */}
      {/* 11/12 사용자: 사진 밖 맨 위에 만든 사람(누르면 그 사람의 작품 모음)과 팔로우 */}
      {/* 11/20 사용자: 만든 사람·팔로우 줄은 사진 바로 밑(소개 칸 맨 위)으로 옮겼다. */}
      <div className="detail-top">
      <div className="detail-top-media" style={{ position: 'relative' }}>
        <DetailHero name={c.name} accent={c.accentA} slug={c.slug ?? c.id} images={heroImages} veil={unveil ? null : unlockAt} />
        {/* 11/6: 언베일을 켠 사람에겐 사진 모서리 '언베일' 표시를 띄우지 않는다. */}
        {/* 12/4 사용자: 가림은 표지 그림 자체가 노출인 작품만 — 언세이프는 모서리 19 표시만. */}
        {(c.coverUnveil || c.adultOnly) && <UnveilCover veiled={coverVeiled} label={t('언베일')} unlock={coverVeiled ? unlockAt : undefined} hideLabel={unveil} />}
        <div style={{ position: 'absolute', bottom: 16, right: 'var(--gutter)', zIndex: 4 }}><LikeButton slug={slug} signedIn={!!user} initial={likes} overlay /></div>
      </div>

      <div className="character-detail-copy detail-top-info" style={{ padding: '18px var(--gutter) 0', position: 'relative' }}>
        {/* 11/20 사용자: 만든 사람 줄과 제목 사이에 가는 선과 넉넉한 여백. */}
        {creatorInfo && <div style={{ paddingBottom: 16, marginBottom: 20, borderBottom: '1px solid var(--color-border)' }}><CreatorRow creator={creatorInfo} signedIn={!!user} /></div>}
        {/* 11/5 사용자 스크린샷 순서: 제목 → 통계 → 배지 → 소개 → 해시태그 칩. */}
        <h1 className="t-hero t-name" style={{ marginBottom: 8 }}>{coverTitle(c)}</h1>

        {/* 통계 — 대화한 사람 수·좋아요. 12/4 사용자: 댓글 수 대신 대화방을 연 사람 수, 칩이 아니라 아이콘 + 숫자 글자로. */}
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 }}>
          <Stat icon="comment" label={chatters >= MIN_SHOWN_CHATS ? new Intl.NumberFormat('ko-KR', { notation: 'compact', maximumFractionDigits: 1 }).format(chatters) : 'NEW'} name={chatters >= MIN_SHOWN_CHATS ? t('대화 {n}', { n: chatters }) : t('새 작품')} />
          <LikeButton slug={slug} signedIn={!!user} initial={likes} />
          {/* 11/20 사용자: 응원하기 버튼은 이 화면에서 뺐다. */}
          {/* 11/6 사용자: 남성향/여성향 표시는 좋아요와 같은 줄에. */}
          <span className="t-caption" style={{ padding: '6px 10px', borderRadius: 10, background: 'var(--color-surface-2)', color: 'var(--color-text-primary)', fontWeight: 'var(--weight-semibold)' }}>{c.audience === 'male' ? t('남성향') : t('여성향')}</span>
        </div>

        {/* 11/4: 인용구(한 줄 소개)는 상세에서 뺐다(사용자 요청). */}
        {c.experienceType === 'reality' && (editedDescription ?? lead) && <div className="detail-prose" style={{ marginBottom: 16 }}>
          <RichText editorial text={me(editedDescription ?? lead)} names={names} />
        </div>}

        {tags.length > 0 && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 16 }}>
            {tags.map((tag) => <span key={tag} style={{ padding: '3px 8px', borderRadius: 8, fontSize: 12, lineHeight: 1.5, background: 'var(--color-surface-2)', color: 'var(--color-accent-text)' }}>#{tag}</span>)}
          </div>
        )}
        {/* 12/8 크리에이터 코멘트(다른 플랫폼 이식 칸) — 제작자 한마디. */}
        {c.creatorComment?.trim() && <div style={{ marginBottom: 16, padding: '12px 14px', borderRadius: 'var(--radius-lg)', background: 'var(--color-surface-2)' }}>
          <strong style={{ display: 'block', fontSize: 13, marginBottom: 4, color: 'var(--color-text-secondary)' }}>{t('크리에이터 코멘트')}</strong>
          <p style={{ margin: 0, whiteSpace: 'pre-wrap', lineHeight: 1.6, fontSize: 14 }}>{!unveil && explicitText(c.creatorComment) ? t(VEILED_LINE) : me(c.creatorComment)}</p>
        </div>}
        {/* 12/8 작품 기록관 — 세계관·인물·문서·음악·에셋을 턴 없이 미리 본다(제작자들이 바깥 사이트로 하던 것). */}
        <TransitionLink href={`/character/${slug}/archive`} style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 52, padding: '0 14px', marginBottom: 16, borderRadius: 'var(--radius-lg)', border: '1px solid var(--color-border-strong)', color: 'var(--color-text-primary)', textDecoration: 'none' }}>
          <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z" /><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" /></svg>
          <span style={{ flex: 1, display: 'flex', flexDirection: 'column' }}><strong style={{ fontSize: 15 }}>{t('작품 기록관')}</strong><span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>{t('세계관 · 인물 · 에셋을 대화 전에 무료로')}</span></span>
          <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 6 6 6-6 6" /></svg>
        </TransitionLink>
        {/* 12/8 제작자가 연결한 공식 사이트. */}
        {c.archiveLink && <a href={c.archiveLink} target="_blank" rel="noopener noreferrer nofollow" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 44, marginBottom: 16, borderRadius: 'var(--radius-lg)', border: '1px solid var(--color-border)', color: 'var(--color-text-primary)', textDecoration: 'none', fontSize: 14 }}>{t('공식 사이트')} ↗</a>}
        {/* 11/12: 만든 사람은 사진 위 크리에이터 줄(CreatorRow)로 옮겼다 — 여기 @이름은 겹쳐서 뺐다. */}

        {/* n18 — 문. 휴대폰은 고정 하단(내비 위, 2.5.8 / 2.4.11), 컴퓨터는 이 자리에 그대로 선다. */}
        {/* 위치(left/right/width)는 .detail-cta 가 정한다 — 인라인으로 left:0 을 주면
            넓은 화면에서 앱 폭 밖으로 튀어나간다 (인라인이 CSS 를 이긴다). */}
        <div className="detail-cta" style={{ zIndex: 25, bottom: 0, padding: '32px var(--gutter) calc(10px + env(safe-area-inset-bottom))', background: 'linear-gradient(to bottom, rgba(var(--color-bg-rgb), 0), rgba(var(--color-bg-rgb), 0.8) 40%, var(--color-bg) 75%)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {/* 11/20 사용자: 시작 버튼 왼쪽 버튼을 엄지 좋아요로(전엔 댓글 화면 링크 — 댓글은 아래 댓글 칸에서 연다). */}
            <LikeButton slug={slug} signedIn={!!user} initial={likes} cta />
            <div style={{ flex: 1, minWidth: 0 }}>
              {locked
                ? <StartWithUnveil returnTo={unlockAt.returnTo} label={t(COPY.cta.startRoleplay)} />
                : user && running
                ? <form id="start-roleplay" action={enter}><ResumeOrNew resume={t('이어서 대화')} fresh={t('새로 대화')} /></form>
                : user
                ? <form id="start-roleplay" action={enter}><SubmitNavigates /><SubmitButton variant="primary" full className="btn-start" pressScale={0.94} style={{ background: 'var(--color-lavender-600)', border: '1px solid var(--color-lavender-600)', color: 'var(--color-white)', fontWeight: 'var(--weight-regular)', borderRadius: 'var(--radius-lg)' }}>{t(COPY.cta.startRoleplay)}</SubmitButton></form>
                : c.adultOnly
                ? <StartWithLogin slug={slug} label={t('로그인하고 시작하기')} />
                // 11/27 사용자: 로그인 전에도 대화방이 인트로까지 열린다(게스트 대화창) — 말을 보낼 때 로그인을 묻는다. 고른 시작 상황은 ?scene 으로 간다.
                : <form id="start-roleplay" action={`/chat/guest/${slug}`} method="get"><SubmitButton variant="primary" full className="btn-start" pressScale={0.94} style={{ background: 'var(--color-lavender-600)', border: '1px solid var(--color-lavender-600)', color: 'var(--color-white)', fontWeight: 'var(--weight-regular)', borderRadius: 'var(--radius-lg)' }}>{t(COPY.cta.startRoleplay)}</SubmitButton></form>}
            </div>
          </div>
        </div>
      </div>
      </div>

      <div className="character-detail-copy detail-rest" style={{ padding: '0 var(--gutter)', position: 'relative' }}>

        {/* 11/4 사용자: 수치·나이·말투 줄과 세계관·연락은 '세부정보 보기'를 눌러야 펼쳐진다. */}
        <details className="detail-more" style={{ marginTop: 'var(--space-5)', paddingTop: 'var(--space-5)', borderTop: '1px solid var(--color-border)' }}>
          <summary style={{ cursor: 'pointer', listStyle: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 48, borderRadius: 'var(--radius-lg)', border: '1px solid var(--color-border-strong)', color: 'var(--color-text-secondary)', fontSize: 15 }}>
            {t('상세 정보 더 보기')} <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
          </summary>
          {(details || c.profileDetails?.trim() || (!editedDescription && profile.length > 0)) && <div className="t-caption" style={{ display: 'grid', gap: 8, marginTop: 8, whiteSpace: 'pre-line', lineHeight: 1.6, color: 'var(--color-text-tertiary)' }}>
            {details && <p>{details}</p>}
            {/* 12/8 상세 정보(제작자가 적은 공개 프로필). */}
            {c.profileDetails?.trim() && <p>{!unveil && explicitText(c.profileDetails) ? t(VEILED_LINE) : me(c.profileDetails)}</p>}
            {!editedDescription && profile.map((line) => <p key={line}>{line}</p>)}
          </div>}
          {c.experienceType === 'reality' && c.worldSetting && (
            <Rule label={t('세계관')}>
              <div className="detail-prose"><RichText editorial text={me(c.worldSetting)} names={names} /></div>
            </Rule>
          )}
          <CharacterSettings characterId={c.id} name={c.name} experienceType={c.experienceType} />
        </details>

        <IntroPreview scenes={introScenesData} names={names} portrait={c.images[0] ?? null} veil={veilIntro}
          start={locked
            ? <StartWithUnveil returnTo={unlockAt.returnTo} label={t('대화 바로 시작하기')} />
            : user || !c.adultOnly
            ? <button type="submit" form="start-roleplay" className="btn-start" style={{ width: '100%', minHeight: 52, borderRadius: 'var(--radius-lg)', background: 'var(--color-lavender-600)', border: '1px solid var(--color-lavender-600)', color: 'var(--color-white)', fontSize: 16, fontWeight: 'var(--weight-regular)', fontFamily: 'inherit', cursor: 'pointer' }}>{t('대화 바로 시작하기')}</button>
            : <StartWithLogin slug={slug} label={t('대화 바로 시작하기')} />}
          turns={sampleWithAtmosphere(c.slug, sampleDialogue(c.sampleDialogue))} />
      </div>

      <AssetGallery assets={assets} cover={assets.find(a => a.img)?.img ?? null} unlockHref={unlockAt.signedIn ? unlockAt.returnTo : `/login?next=${encodeURIComponent(unlockAt.returnTo)}`} />

      {/* 엔딩 도감(11/10, 크랙) — 닿은 엔딩은 이름·그림, 아직인 엔딩은 등급과 힌트만. */}
      {c.endings.length > 0 && (
        <section aria-labelledby="endings" style={{ marginTop: 'var(--space-7)', padding: '0 var(--gutter)' }}>
          <h2 id="endings" className="t-title-3" style={{ marginBottom: 12, fontWeight: 'var(--weight-semibold)' }}>
            {t('엔딩 도감')} <span style={{ fontSize: 14, color: 'var(--color-text-secondary)', fontWeight: 400 }}>{c.endings.filter(e => reached.has(e.name)).length}/{c.endings.length}</span>
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 10 }}>
            {c.endings.map(e => { const got = reached.has(e.name)
              return <div key={e.name} style={{ borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', background: 'var(--color-surface-1)', overflow: 'hidden' }}>
                <div style={{ aspectRatio: '3 / 4', background: 'var(--color-surface-2)', display: 'grid', placeItems: 'center', color: 'var(--color-text-tertiary)', fontSize: 28 }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {got && e.image ? <img src={e.image} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : (got ? '✓' : '?')}
                </div>
                <div style={{ padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--color-text-secondary)' }}>{e.grade}</span>
                  <strong style={{ fontSize: 14, fontWeight: 600 }}>{got ? e.name : t('아직 닿지 않은 엔딩')}</strong>
                  {!got && e.hint && <span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>{e.hint}</span>}
                </div>
              </div> })}
          </div>
        </section>
      )}

      {similar.length > 0 && (
        <section aria-labelledby="similar" style={{ marginTop: 'var(--space-7)' }}>
          <h2 id="similar" className="t-title-3" style={{ padding: '0 var(--gutter)', marginBottom: 12, fontWeight: 'var(--weight-semibold)' }}>
            {t('{subject} 마음에 들었다면', { subject: subject(c.name), name: c.name })}
          </h2>
          {/* 11/6: 언베일을 안 켠 사람에겐 언베일 표지 카드를 흐린다(홈과 같은 규칙). */}
          <SimilarRow items={similar.map(s => { const images = unveil ? s.images : safePhotos(s.images, s.coverUnveil); return { ...s, veiled: !unveil, images, coverUnveil: s.coverUnveil && (unveil || images[0] === VEILED_SRC) } })} />
        </section>
      )}

      {/* 11/5 사용자: 댓글은 '마음에 들었다면' 추천 아래, 맨 밑 */}
      {c.commentsEnabled !== false && <div className="character-detail-copy" style={{ padding: '0 var(--gutter)' }}>
        <Rule label={t('댓글 {n}', { n: commentCount })}
          action={<TransitionLink href={`/character/${slug}/comments`} className="t-caption" style={{ color: 'var(--color-accent-text)', fontWeight: 'var(--weight-semibold)' }}>{t('전체보기')}</TransitionLink>}>
          <CommentsPreview slug={slug} items={comments} />
        </Rule>
      </div>}
    </Page>
  )
}
