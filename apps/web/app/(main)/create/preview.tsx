'use client'
import { RichText } from '@/components/scene/rich-text'
import { characterEditorial } from '@/components/scene/character-editorial'
import { CharacterSettingsView } from '../character/[slug]/settings-view'
import { parseCharacterForm } from './parse'
import { Accordion, Button } from '@/components/ui'
import { LikeButton, Rule, SampleDialogue, Stat } from '../character/[slug]/sections'
import { PhotoHero } from '../character/[slug]/hero'
import { subject } from '@/lib/format'
import type { ContactCapabilities } from '@/lib/reality/channels'
import { useLanguage, useT } from '@/lib/i18n/client'

/** 소개 페이지 미리보기에 필요한 값. 탭을 열 때 폼에서 한 번 읽는다. */
export type Snapshot = {
  settings: ReturnType<typeof parseCharacterForm>
  name: string; tagline: string; age: string; nationality: string; occupation: string; mbti: string
  personality: string; worldSetting: string; startingContext: string; startingTime: string
  keywords: string[]
  dialogue: Array<{ role: 'character' | 'user' | 'narrator'; text: string }>
  /** 고른 사진들의 URL. 첫 장이 대표, 나머지는 갤러리. 새로 고른 파일은 이 화면 동안만 유효한 object URL. */
  photo: string | null
  gallery: string[]
}

export function snapshot(form: HTMLFormElement): Snapshot {
  const fd = new FormData(form)
  const s = (k: string) => String(fd.get(k) ?? '').trim()
  const csv = (k: string) => s(k).split(',').map((t) => t.trim()).filter(Boolean)
  let dialogue: Snapshot['dialogue'] = []
  try { const raw = JSON.parse(s('sampleDialogue') || '[]'); if (Array.isArray(raw)) dialogue = raw } catch { /* 비어 있는 것으로 */ }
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
    name: s('name'), tagline: s('title'), age: s('age'), nationality: s('nationality'), occupation: s('occupation'), mbti: s('mbti'),
    personality: s('personality'), worldSetting: s('worldSetting'), startingContext: s('startingContext'), startingTime: s('startingTime'),
    keywords: [...csv('mood'), ...csv('relationshipKeywords')],
    dialogue, photo: photoUrls[0] ?? null, gallery: photoUrls.slice(1),
  }
}

/**
 * 상세 페이지(character/[slug]/page.tsx)와 같은 순서·같은 부품으로 그린다.
 * 실제 페이지의 구조가 바뀌면 여기도 같이 바꿔야 한다 — 둘이 어긋나면 미리보기가 거짓말을 한다.
 */
export function DetailPreview({ d, can, experienceType }: { d: Snapshot | null; can: ContactCapabilities; experienceType: 'chat' | 'reality' }) {
  const t = useT()
  const language = useLanguage()
  if (!d) return null
  const name = d.name || t('이름')
  const names = { character: name, user: ['당신'], ...characterEditorial({ name, genre: d.settings.world.genre, occupation: d.occupation }) }
  // 상세와 같은 문장 규칙: '32세 · 한국 · 검사.' / 'MBTI는 INTJ.'
  const profile: string[] = [
    [
      [[d.age && t('{age}세', { age: d.age }), d.nationality, d.occupation].filter(Boolean).join(' · '), '.'].join(''),
      d.mbti ? t('MBTI는 {mbti}.', { mbti: d.mbti }) : '',
    ].filter((x) => x && x !== '.').join(' '),
  ].filter((line) => line.trim())
  // 실제 페이지와 같은 규칙: 소개 글 뒤의 '상세정보' 단락은 접힌 칸으로.
  const cut = d.personality.indexOf('\n\n상세정보')
  const lead = cut >= 0 ? d.personality.slice(0, cut) : d.personality
  const details = cut >= 0 ? d.personality.slice(cut + 2) : ''
  const pill: React.CSSProperties = { position: 'absolute', top: 16, zIndex: 5, minHeight: 44, display: 'inline-flex', alignItems: 'center', padding: '0 14px', borderRadius: 'var(--radius-sm)', background: 'rgba(var(--color-bg-rgb),0.6)', color: 'var(--color-text-primary)' }

  return (
    <div style={{ marginTop: 'var(--space-4)' }}>
      <p className="t-caption" style={{ color: 'var(--color-text-tertiary)', marginBottom: 10 }}>{d.settings.isPublicOn ? t('공개 게시하면 다른 사람에게 이렇게 보여요.') : t('나만 볼 수 있는 캐릭터로 게시돼요.')}</p>
      <div className="character-detail-theme" aria-label={t('소개 페이지 미리보기')} style={{ position: 'relative', borderRadius: 'var(--radius-lg)', overflow: 'hidden', border: '1px solid var(--color-border)', background: 'var(--color-bg)' }}>
        {/* 상세와 같은 자리: 왼쪽 위 뒤로, 오른쪽 위 편집(주인에게만 보이는 것) */}
        <span aria-hidden style={{ ...pill, left: 16, padding: '0 10px', background: 'transparent', color: 'var(--color-text-secondary)' }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg>
        </span>
        <span aria-hidden className="t-caption" style={{ ...pill, right: 16, fontWeight: 'var(--weight-medium)' }}>{t('편집')}</span>

        <div style={{ position: 'relative' }}><PhotoHero name={name} accent={null} slug="preview" photos={[d.photo, ...d.gallery].filter((src): src is string => Boolean(src))} shared={false} /><div style={{ position: 'absolute', bottom: 16, right: 'var(--gutter)', zIndex: 4 }}><LikeButton overlay /></div></div>

        <div className="character-detail-copy" style={{ padding: '18px var(--gutter) 0', position: 'relative' }}>
          <p className="t-hero t-name" style={{ marginBottom: 4, color: d.name ? undefined : 'var(--color-text-tertiary)' }}>{name}</p>
          <p className="t-body-lg t-quote" style={{ color: d.tagline ? 'var(--color-text-secondary)' : 'var(--color-text-tertiary)', marginBottom: 6 }}>
            {d.tagline || t('소개 한 줄이 여기에 걸립니다.')}
          </p>
          {d.keywords.length > 0 && (
            <p className="t-caption" style={{ color: 'var(--color-text-secondary)', marginBottom: 10 }}>{d.keywords.map((k) => `#${k.replace(/\s+/g, '')}`).join(' ')}</p>
          )}
          {/* 통계 칩 — 대화한 사람 수는 0 이라 상세처럼 숨긴다. 보관하기는 모양만. */}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
            <Stat icon="comment" label="0" name={t('대화한 사람 {n}', { n: 0 })} />
            <LikeButton />

          </div>

          {/* 12/26 실제 페이지처럼 소개는 펼쳐 두고 세계관은 접는다 — 전에는 반대라 소개가 공개된다는 것을 알기 어려웠다. */}
          {experienceType === 'reality' && <div className="detail-prose" style={{ marginBottom: 16 }}>
            <RichText editorial text={lead || t('성격을 아직 적지 않았어요.')} names={names} />
          </div>}
          <Accordion title={t('상세 정보 더 보기')}>
            {details && <p className="t-caption" style={{ whiteSpace: 'pre-line', color: 'var(--color-text-tertiary)' }}>{details}</p>}
            {profile.map((line) => <p key={line} className="t-caption" style={{ color: 'var(--color-text-tertiary)' }}>{line}</p>)}
            {experienceType === 'reality' && d.worldSetting && (
              <Rule label={t('세계관')}>
                <div className="detail-prose"><RichText editorial text={d.worldSetting} names={names} /></div>
              </Rule>
            )}
            <CharacterSettingsView name={name} visual={d.settings.visual} contact={experienceType === 'reality' ? d.settings.contact : undefined} can={can} />
          </Accordion>

          <Rule label={t('첫 장면')}>
            <div className="detail-prose">
              <RichText editorial text={d.startingContext || t('첫 장면을 아직 적지 않았어요.')} names={names} />
              <p className="t-caption" style={{ color: 'var(--color-text-tertiary)', marginTop: 8 }}>{t('{time}부터 시작합니다.', { time: d.startingTime || t('저녁') })}</p>
            </div>
            {d.dialogue.length > 0 && (
              <div style={{ marginTop: 18 }}><SampleDialogue name={name} names={names} portrait={d.photo} turns={d.dialogue} /></div>
            )}
          </Rule>

          <Rule label={t('댓글 {n}', { n: 0 })} action={<span className="t-caption" style={{ color: 'var(--color-accent-text)', fontWeight: 'var(--weight-semibold)' }}>{t('전체보기')}</span>}>
            <p className="t-caption" style={{ color: 'var(--color-text-tertiary)' }}>{t('아직 댓글이 없어요.')}</p>
          </Rule>
        </div>

        {/* 비슷한 캐릭터 — 같은 분위기의 다른 캐릭터가 있을 때 여기에 실린다. */}
        <section aria-label={t('비슷한 캐릭터')} style={{ marginTop: 'var(--space-7)', padding: '0 var(--gutter)' }}>
          <h2 className="t-title-3" style={{ marginBottom: 8 }}>{t('{name} 마음에 들었다면', { name: language === 'ko' ? subject(name) : name })}</h2>
          <p className="t-caption" style={{ color: 'var(--color-text-tertiary)' }}>{t('같은 분위기의 다른 캐릭터가 등록되어 있으면 여기에 실립니다.')}</p>
        </section>

        {/* 상세의 고정 하단 문 — 미리보기 안에서는 맨 아래에 */}
        <div aria-hidden style={{ display: 'flex', alignItems: 'center', gap: 10, borderTop: '1px solid var(--color-border-strong)', padding: '10px var(--gutter)', marginTop: 'var(--space-6)', background: 'var(--color-bg)' }}>
          <div style={{ flex: 1 }}><Button type="button" variant="primary" full disabled>{t('대화 시작하기')}</Button></div>
        </div>
      </div>
    </div>
  )
}
