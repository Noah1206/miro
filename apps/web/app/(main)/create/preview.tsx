'use client'
import { fillCharacterMacros } from '@miro/domain'
import { characterEditorial } from '@/components/scene/character-editorial'
import { CreatorRow } from '@/components/creator-row'
import { Back, Button } from '@/components/ui'
import { COPY } from '@/lib/copy'
import type { Creator } from '@/lib/creators'
import { coverTitle } from '@/lib/editorial/cover-title'
import { subject } from '@/lib/format'
import { useT } from '@/lib/i18n/client'
import { sampleDialogue } from '@/lib/intro-dialogue'
import type { ContactCapabilities } from '@/lib/reality/channels'
import { sampleWithAtmosphere } from '@/lib/sample-atmosphere'
import { AssetGallery } from '../character/[slug]/assets'
import { ArchiveCardBody, CreatorComment, DetailHead, DetailLead, DetailMore, DetailStats, DetailTags, EndingBook, OfficialSite, ReportDots, archiveCard, creatorBox, ctaFade, detailScenes, detailTags, headIcon, profileLine, shownDialogue, splitDescription, startNowStyle, startStyle } from '../character/[slug]/detail-view'
import { PhotoHero } from '../character/[slug]/hero'
import { IntroPreview } from '../character/[slug]/intro-preview'
import { CommentsPreview, LikeButton, Rule, Stat } from '../character/[slug]/sections'
import { CharacterSettingsView } from '../character/[slug]/settings-view'
import { parseCharacterForm } from './parse'

/** 소개 페이지 미리보기에 필요한 값. 탭을 열 때 폼에서 한 번 읽는다. */
export type Snapshot = {
  settings: ReturnType<typeof parseCharacterForm>
  name: string; personality: string; startingTime: string
  /** 고른 사진들의 URL. 첫 장이 대표, 나머지는 갤러리. 새로 고른 파일은 이 화면 동안만 유효한 object URL. */
  photo: string | null
  gallery: string[]
}

export function snapshot(form: HTMLFormElement): Snapshot {
  const fd = new FormData(form)
  const s = (k: string) => String(fd.get(k) ?? '').trim()
  // 이미 저장된 사진(keptImages) + 새로 고른 파일(images) 을 imageOrder 순서로 합친다 — ImagePicker 와 같은 규칙.
  const keptImages = fd.getAll('keptImages').map(String)
  const newFiles = fd.getAll('images').filter((f): f is File => f instanceof File && f.size > 0)
  const order = fd.getAll('imageOrder').map(String)
  let keptIdx = 0
  let newIdx = 0
  const photos = order.length > 0
    ? order.map((kind) => {
        if (kind === 'existing') return keptImages[keptIdx++]
        const f = newFiles[newIdx++]
        return f ? URL.createObjectURL(f) : undefined
      })
    : [...keptImages, ...newFiles.map((f) => URL.createObjectURL(f))]
  const photoUrls = photos.filter((u): u is string => Boolean(u))
  return {
    settings: parseCharacterForm((() => { const data = new FormData(); fd.forEach((value, key) => data.append(key, value)); data.set('intent', 'draft'); data.set('name', s('name').slice(0, 20) || '이름')
      // 미리보기는 보여 주기만 — 저장 길이 검사(CHARACTER_FIELD_TOO_LONG)로 화면이 깨지지 않게 잘라서 넘긴다(11/10, 긴 작품 이름 편집 화면 오류).
      for (const [k, n] of [['title', 40], ['personality', 1000], ['startingContext', 1000]] as const) data.set(k, s(k).slice(0, n)); return data })()),
    name: s('name'), personality: s('personality').replace(/\r\n?/g, '\n'), startingTime: s('startingTime'),
    photo: photoUrls[0] ?? null, gallery: photoUrls.slice(1),
  }
}

/**
 * 12/29 사용자: 미리보기를 지금 상세페이지와 똑같이 — 모양은 상세와 같은 파일(character/[slug]/detail-view.tsx)을 쓴다.
 * 순서는 상세(page.tsx)의 휴대폰 화면 그대로. 링크·팔로우처럼 다른 데로 가는 것은 눌리지 않게 막고, 사진 넘기기·시작 상황·상세 정보 펼치기는 된다.
 */
export function DetailPreview({ d, can, experienceType, creator, slug = null }: { d: Snapshot | null; can: ContactCapabilities; experienceType: 'chat' | 'reality'; creator?: Creator | null; slug?: string | null }) {
  const t = useT()
  if (!d) return null
  const { character: c, world } = d.settings
  const name = d.name || t('이름')
  const names = { character: name, user: ['당신'], ...characterEditorial({ slug, name, genre: world.genre, occupation: c.occupation }) }
  const me = (text: string | null) => fillCharacterMacros(text ?? '', name, '당신')
  const parts = splitDescription(d.personality)
  const dialogue = shownDialogue(c.sampleDialogue)
  const scenes = detailScenes(t, { sampleDialogue: dialogue, startingTime: d.startingTime || '저녁', worldLocation: world.location, startingContext: c.startingContext }, { me })
  // 아직 아무것도 안 적었으면 빈 칸 대신 무엇이 올 자리인지 알린다.
  if (scenes.length === 1 && !scenes[0]!.context && !scenes[0]!.lines.length) scenes[0]!.context = t('첫 장면을 아직 적지 않았어요.')
  const reality = experienceType === 'reality'
  const assets = c.situationImages.filter(p => p.image && !p.hidden).map(p => ({ id: p.image, img: p.image, rarity: 'N' as const }))
  const photos = [d.photo, ...d.gallery].filter((src): src is string => Boolean(src))
  const block = (e: React.SyntheticEvent) => { if ((e.target as HTMLElement).closest('a, [data-still]')) { e.preventDefault(); e.stopPropagation() } }

  return (
    <div style={{ marginTop: 'var(--space-4)' }}>
      <p className="t-caption" style={{ color: 'var(--color-text-tertiary)', marginBottom: 10 }}>{t('공개 게시하면 다른 사람에게 이렇게 보여요.')}</p>
      {/* overflow: clip — hidden 이면 아래 시작 버튼이 화면 아래에 붙지(sticky) 않는다. */}
      <div className="character-detail-theme detail-preview" role="region" aria-label={t('소개 페이지 미리보기')} onClickCapture={block}
        style={{ position: 'relative', borderRadius: 'var(--radius-lg)', overflow: 'clip', border: '1px solid var(--color-border)', background: 'var(--color-bg)' }}>
        <DetailHead t={t} back={<Back href="#" bold size={30} />}>
          <span aria-hidden style={headIcon}><ReportDots /></span>
        </DetailHead>

        <div style={{ position: 'relative', margin: '8px var(--gutter) 0', borderRadius: 16, overflow: 'hidden' }}>
          <PhotoHero name={name} accent={null} slug={slug ?? 'preview'} photos={photos} shared={false} />
          <div style={{ position: 'absolute', bottom: 16, right: 'var(--gutter)', zIndex: 4 }}><LikeButton overlay /></div>
        </div>

        <div className="character-detail-copy" style={{ padding: '18px var(--gutter) 0', position: 'relative' }}>
          {creator && <div data-still style={creatorBox}><CreatorRow creator={{ ...creator, self: false }} signedIn /></div>}
          <p className="t-hero t-name" style={{ marginBottom: 8, color: d.name ? undefined : 'var(--color-text-tertiary)' }}>{coverTitle({ slug, name })}</p>
          <DetailStats t={t} audience={c.audience}>
            <Stat icon="comment" label="NEW" name={t('새 작품')} />
            <LikeButton />
          </DetailStats>
          {reality && <DetailLead text={me(parts.lead) || t('성격을 아직 적지 않았어요.')} names={names} />}
          <DetailTags tags={detailTags(world.genre, c.relationshipKeywords)} />
          {c.creatorComment && <CreatorComment t={t} text={me(c.creatorComment)} />}
          <a href="#" style={archiveCard}><ArchiveCardBody t={t} /></a>
          {c.archiveLink && <OfficialSite t={t} href={c.archiveLink} />}
        </div>

        <div className="character-detail-copy" style={{ padding: '0 var(--gutter)', position: 'relative' }}>
          <DetailMore t={t} names={names} world={reality ? me(world.worldSetting) : ''}
            lines={[me(parts.details), me(c.profileDetails), profileLine(t, { age: c.age, nationality: c.nationality, job: c.occupation, mbti: c.mbti })].filter(x => x.trim())}>
            <CharacterSettingsView name={name} visual={d.settings.visual} contact={reality ? d.settings.contact : undefined} can={can} />
          </DetailMore>
          {/* key: 시작 설정을 지우면 고른 번호가 없어져 칸이 통째로 사라진다. */}
          <IntroPreview key={scenes.length} scenes={scenes} names={names} portrait={d.photo}
            start={<button type="button" data-still className="btn-start" style={startNowStyle}>{t('대화 바로 시작하기')}</button>}
            turns={sampleWithAtmosphere(slug, sampleDialogue(dialogue))} />
        </div>

        <AssetGallery assets={assets} cover={null} unlockHref="#" />
        <EndingBook t={t} endings={c.endings} reached={NONE} />

        {/* 비슷한 작품 — 게시한 뒤 같은 장르의 작품이 실린다. */}
        <section aria-label={t('비슷한 캐릭터')} style={{ marginTop: 'var(--space-7)', padding: '0 var(--gutter)' }}>
          <h2 className="t-title-3" style={{ marginBottom: 12, fontWeight: 'var(--weight-semibold)' }}>{t('{subject} 마음에 들었다면', { subject: subject(name), name })}</h2>
          <p className="t-caption" style={{ color: 'var(--color-text-tertiary)' }}>{t('같은 분위기의 다른 캐릭터가 등록되어 있으면 여기에 실립니다.')}</p>
        </section>

        {c.commentsEnabled && <div className="character-detail-copy" style={{ padding: '0 var(--gutter)' }}>
          <Rule label={t('댓글 {n}', { n: 0 })} action={<span className="t-caption" style={{ color: 'var(--color-accent-text)', fontWeight: 'var(--weight-semibold)' }}>{t('전체보기')}</span>}>
            <CommentsPreview slug="" items={[]} />
          </Rule>
        </div>}

        {/* 상세의 고정 하단 문 — 미리보기 안에서도 보이는 자리 맨 아래에 붙는다. */}
        <div data-still style={{ position: 'sticky', bottom: 0, zIndex: 25, display: 'flex', alignItems: 'center', gap: 10, padding: '32px var(--gutter) 10px', background: ctaFade }}>
          <LikeButton cta />
          <div style={{ flex: 1, minWidth: 0 }}><Button type="button" variant="primary" full className="btn-start" style={startStyle}>{t(COPY.cta.startRoleplay)}</Button></div>
        </div>
      </div>
    </div>
  )
}
const NONE: ReadonlySet<string> = new Set()
