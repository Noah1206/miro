import { dropUiTags } from '@miro/domain'
import type { CharacterEnding } from '@miro/domain'
import type { CSSProperties, ReactNode } from 'react'
import { LogoMark } from '@/components/ui'
import { RichText, type RichNames } from '@/components/scene/rich-text'
import { hotFirst } from '@/lib/character-card-copy'
import type { CharacterEntry } from '@/lib/character-entry'
import type { T } from '@/lib/i18n'
import { dropImageCodes } from '@/lib/image-codes'
import { introDialogue, introScenes, sceneOpening, type DialogueEntry } from '@/lib/intro-dialogue'
import type { IntroScene } from './intro-preview'
import { Rule } from './sections'

/**
 * 12/29 작품 상세의 모양 — 실제 페이지(page.tsx, 서버)와 만들기 미리보기(create/preview.tsx, 클라이언트)가 같이 쓴다.
 * 전에는 미리보기가 옛 상세를 손으로 베낀 것이라 상세를 고칠 때마다 어긋났다. 상세의 글·칸을 고치려면 여기를 고친다.
 * DB·node 모듈을 들여오지 말 것(미리보기가 브라우저에서 읽는다).
 */

/* ── 값 다듬기 ── */

/** 아직 사진을 안 올린 이미지 코드는 지우고, 그래서 글이 빈 예시 줄은 뺀다(인트로 줄은 장면 정보가 붙어 있을 수 있어 detailScenes 에서 건너뛴다). */
export const shownDialogue = <D extends DialogueEntry>(entries: D[]) =>
  entries.map(d => ({ ...d, text: dropImageCodes(d.text) })).filter(d => d.text || d.purpose === 'intro')

/** 소개 글 뒤의 '상세정보' 단락(키·몸무게·쓰리사이즈)은 접힌 칸으로. */
export function splitDescription(text: string) {
  const cut = text.indexOf('\n\n상세정보')
  return cut >= 0 ? { lead: text.slice(0, cut), details: text.slice(cut + 2) } : { lead: text, details: '' }
}

/** 장르와 관계 키워드가 겹치면 한 번만(11/4 #동창회 #첫사랑 두 번). */
export const detailTags = (genre: string | null | undefined, keywords: string[]) =>
  hotFirst([...new Set([...(genre ?? '').split('·').map(g => g.trim().replace(/\s+/g, '')), ...keywords].filter(Boolean))])

/** '32세 · 영국 · 고서 복원가. … MBTI는 INTJ.' — 앞줄을 마침표로 닫는다(없으면 다음 문장과 붙어 읽힌다). 값이 없으면 그 문장이 통째로 빠진다. */
export const profileLine = (t: T, c: { age: string | null; nationality: string | null; job: string | null; social?: string; mbti: string | null }) => [
  [[c.age && (/^\d+$/.test(c.age) ? t('{age}세', { age: c.age }) : c.age), c.nationality, c.job].filter(Boolean).join(' · '), '.'].join(''),
  c.social ?? '',
  c.mbti ? t('MBTI는 {mbti}.', { mbti: c.mbti }) : '',
].filter(x => x && x !== '.').join(' ')

/** 시작 설정(도입부) — 인트로가 없으면 첫 장면 글만으로 하나. */
export function detailScenes(t: T, c: { sampleDialogue: DialogueEntry[]; startingTime: string | null; worldLocation: string | null; startingContext: string | null }, opts: {
  me: (text: string | null) => string
  /** 언베일을 안 켠 사람에게 가릴 글인지. */
  hidden?: (text: string | null | undefined) => boolean
  veiledLine?: string
  /** 공식 교정본이 있으면 첫 장면 글은 briefing 이 대신한다. */
  noContext?: boolean
  briefing?: (scene: string) => CharacterEntry | null
}): IntroScene[] {
  const { me, hidden = () => false, veiledLine = '' } = opts
  const scenes = introScenes(c.sampleDialogue)
  return (scenes.length ? scenes : ['']).map(scene => {
    const opening = sceneOpening(c.sampleDialogue, scene)
    const context = opening?.context ?? c.startingContext
    // 1/2 인트로에 적어 둔 화면 태그(<StatusCard …/>)는 대화방에서만 그린다 — 여기서는 글에서 뺀다.
    const lines = introDialogue(c.sampleDialogue, scene).map(d => ({ ...d, text: dropUiTags(d.text) }))
    return {
      value: scene,
      briefing: opts.briefing?.(scene) ?? null,
      label: scene || t('처음부터'),
      meta: [opening?.time ?? c.startingTime, opening?.location ?? c.worldLocation].filter(Boolean).join(' | '),
      context: opts.noContext ? '' : hidden(context) ? veiledLine : dropUiTags(me(context)),
      lines: lines.filter(d => d.text || d.image).map(d => ({
        role: d.role === 'character' ? 'character' as const : 'narrator' as const,
        text: hidden(d.text) ? veiledLine : d.role === 'narrator' ? me(d.text) : d.text,
        ...(d.image ? { image: d.image } : {}),
      })),
      // 11/21 사용자: 상세 인트로 미리보기에도 그 장면의 인트로 상태창(대화방과 같은 값).
      status: lines.find(d => d.status)?.status,
    }
  })
}

/* ── 모양 ── */

export const headIcon: CSSProperties = { minWidth: 44, minHeight: 44, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-text-primary)' }
export const startStyle: CSSProperties = { background: 'var(--color-lavender-600)', border: '1px solid var(--color-lavender-600)', color: 'var(--color-white)', fontWeight: 'var(--weight-regular)', borderRadius: 'var(--radius-lg)' }
export const startNowStyle: CSSProperties = { ...startStyle, width: '100%', minHeight: 52, fontSize: 16, fontFamily: 'inherit', cursor: 'pointer' }
export const ctaFade = 'linear-gradient(to bottom, rgba(var(--color-bg-rgb), 0), rgba(var(--color-bg-rgb), 0.8) 40%, var(--color-bg) 75%)'
export const creatorBox: CSSProperties = { paddingBottom: 16, marginBottom: 20, borderBottom: '1px solid var(--color-border)' }
export const archiveCard: CSSProperties = { display: 'flex', alignItems: 'center', gap: 10, minHeight: 52, padding: '0 14px', marginBottom: 16, borderRadius: 'var(--radius-lg)', border: '1px solid var(--color-border-strong)', color: 'var(--color-text-primary)', textDecoration: 'none' }

/** 11/20 사용자: 머리 줄 — 왼쪽 뒤로, 가운데 미로 마크와 '미로', 오른쪽 편집(주인) 또는 신고. */
export function DetailHead({ t, back, children }: { t: T; back: ReactNode; children?: ReactNode }) {
  return (
    <div className="detail-head" style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, minHeight: 60, padding: '4px var(--gutter)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>{back}</div>
      <span aria-hidden style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', display: 'inline-flex', alignItems: 'center', gap: 7, pointerEvents: 'none', color: 'var(--color-text-primary)', fontSize: 19, fontWeight: 700, letterSpacing: '-.02em' }}>
        <LogoMark size={24} label="" />{t('미로')}
      </span>
      {children}
    </div>
  )
}

/** 신고 — 11/21 사용자: 점 세 개로(누르면 신고 화면). */
export const ReportDots = () => <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="12" cy="19" r="2" /></svg>

/** 통계 줄 — 대화한 사람 수·좋아요(children)와 남성향/여성향 표시(11/6 사용자: 같은 줄에). */
export function DetailStats({ t, audience, children }: { t: T; audience: 'male' | 'female' | null; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 }}>
      {children}
      <span className="t-caption" style={{ padding: '6px 10px', borderRadius: 10, background: 'var(--color-surface-2)', color: 'var(--color-text-primary)', fontWeight: 'var(--weight-semibold)' }}>{audience === 'male' ? t('남성향') : t('여성향')}</span>
    </div>
  )
}

export function DetailLead({ text, names }: { text: string; names: RichNames }) {
  return <div className="detail-prose" style={{ marginBottom: 16 }}><RichText editorial text={text} names={names} /></div>
}

export function DetailTags({ tags }: { tags: string[] }) {
  if (!tags.length) return null
  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 16 }}>
      {tags.map(tag => <span key={tag} style={{ padding: '3px 8px', borderRadius: 8, fontSize: 12, lineHeight: 1.5, background: 'var(--color-surface-2)', color: 'var(--color-accent-text)' }}>#{tag}</span>)}
    </div>
  )
}

/** 12/8 크리에이터 코멘트 — 제작자 한마디. */
export function CreatorComment({ t, text }: { t: T; text: string }) {
  return (
    <div style={{ marginBottom: 16, padding: '12px 14px', borderRadius: 'var(--radius-lg)', background: 'var(--color-surface-2)' }}>
      <strong style={{ display: 'block', fontSize: 13, marginBottom: 4, color: 'var(--color-text-secondary)' }}>{t('크리에이터 코멘트')}</strong>
      <p style={{ margin: 0, whiteSpace: 'pre-wrap', lineHeight: 1.6, fontSize: 14 }}>{text}</p>
    </div>
  )
}

/** 12/8 작품 기록관 — 세계관·인물·문서·음악·에셋을 턴 없이 미리 본다. archiveCard 모양의 링크 안에 둔다. */
export function ArchiveCardBody({ t }: { t: T }) {
  return <>
    <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z" /><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" /></svg>
    <span style={{ flex: 1, display: 'flex', flexDirection: 'column' }}><strong style={{ fontSize: 15 }}>{t('작품 기록관')}</strong><span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>{t('세계관 · 인물 · 에셋을 대화 전에 무료로')}</span></span>
    <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 6 6 6-6 6" /></svg>
  </>
}

/** 12/8 제작자가 연결한 공식 사이트. */
export function OfficialSite({ t, href }: { t: T; href: string }) {
  return <a href={href} target="_blank" rel="noopener noreferrer nofollow" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 44, marginBottom: 16, borderRadius: 'var(--radius-lg)', border: '1px solid var(--color-border)', color: 'var(--color-text-primary)', textDecoration: 'none', fontSize: 14 }}>{t('공식 사이트')} ↗</a>
}

/** 11/4 사용자: 수치·나이·말투 줄과 세계관은 '상세 정보 더 보기'를 눌러야 펼쳐진다. */
export function DetailMore({ t, lines, world, names, children }: { t: T; lines: string[]; world: string; names: RichNames; children?: ReactNode }) {
  return (
    <details className="detail-more" style={{ marginTop: 'var(--space-5)', paddingTop: 'var(--space-5)', borderTop: '1px solid var(--color-border)' }}>
      <summary style={{ cursor: 'pointer', listStyle: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 48, borderRadius: 'var(--radius-lg)', border: '1px solid var(--color-border-strong)', color: 'var(--color-text-secondary)', fontSize: 15 }}>
        {t('상세 정보 더 보기')} <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
      </summary>
      {lines.length > 0 && <div className="t-caption" style={{ display: 'grid', gap: 8, marginTop: 8, whiteSpace: 'pre-line', lineHeight: 1.6, color: 'var(--color-text-tertiary)' }}>
        {lines.map(line => <p key={line}>{line}</p>)}
      </div>}
      {world && <Rule label={t('세계관')}><div className="detail-prose"><RichText editorial text={world} names={names} /></div></Rule>}
      {children}
    </details>
  )
}

/** 엔딩 도감(11/10) — 닿은 엔딩은 이름·그림, 아직인 엔딩은 등급과 힌트만. */
export function EndingBook({ t, endings, reached }: { t: T; endings: CharacterEnding[]; reached: ReadonlySet<string> }) {
  if (!endings.length) return null
  return (
    <section aria-labelledby="endings" style={{ marginTop: 'var(--space-7)', padding: '0 var(--gutter)' }}>
      <h2 id="endings" className="t-title-3" style={{ marginBottom: 12, fontWeight: 'var(--weight-semibold)' }}>
        {t('엔딩 도감')} <span style={{ fontSize: 14, color: 'var(--color-text-secondary)', fontWeight: 400 }}>{endings.filter(e => reached.has(e.name)).length}/{endings.length}</span>
      </h2>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 10 }}>
        {endings.map(e => { const got = reached.has(e.name)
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
  )
}
