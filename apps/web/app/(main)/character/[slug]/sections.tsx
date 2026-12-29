'use client'
import { useState, useEffect } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { TransitionLink, useLoginSheet, useToast } from '@/components/ui'
import { CharacterCard, type CardCharacter } from '@/components/character-card'
import { CharacterPhoto } from '@/components/character-visual'
import { parseEmphasis } from '@/components/scene/emphasis'
import { RichText, type RichNames } from '@/components/scene/rich-text'
import { duration, ease, press, spring } from '@/lib/motion/tokens'
import type { CommentItem } from '@/lib/social'
import type { ContactCapabilities } from '@/lib/reality/channels'
import { useLanguage, useT } from '@/lib/i18n/client'
import { INTL_LOCALE, msg } from '@/lib/i18n'
import { likeCharacter, bookmark, deleteComment, likeComment } from './social-actions'
import { MIN_SHOWN_LIKES } from '@/lib/count-display'

/**
 * 한 덩이.
 *
 * 카드로 감싸지 않는다 — 카드를 쌓으면 어느 것이 중요한지 사라진다. 대신 왼쪽에 짧은
 * 규칙선을 세우고 라벨을 작게 얹는다. 선은 무채색이다 — 구역을 나누는 일은 상태가 아니라
 * 구조이고, 라벤더는 상태에만 쓴다.
 */
export function Rule({ label, action, children, accent }: { label: string; action?: React.ReactNode; children: React.ReactNode; accent?: string }) {
  const reduce = useReducedMotion()
  return (
    <motion.section
      initial={reduce ? false : { opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-10% 0px' }} transition={{ duration: duration.slow, ease: ease.enter }}
      className="character-detail-section">
      <div className="character-detail-section-heading">
        <h2 className="t-title-3" style={{ flex: 1, fontWeight: 'var(--weight-semibold)' }}>{label}</h2>
        {action}
      </div>
      {children}
    </motion.section>
  )
}

/**
 * 상황 예시 — 이 캐릭터와의 대화가 어떤 느낌인지 보여준다.
 * 채팅 화면과 같은 문장 규칙을 쓴다: *별표* 안은 서술(기울임·2차 톤), 나머지는 대사.
 * 사용자 말은 오른쪽 버블 — 실제 대화에서 보게 될 모양 그대로여야 한다.
 */
export function SampleDialogue({ name, portrait, turns, names }: {
  name: string; portrait: string | null
  names?: RichNames
  turns: Array<{ role: 'character' | 'user' | 'narrator'; text: string }>
}) {
  const reduce = useReducedMotion()
  return (
    <ul className="stack detail-sample-dialogue" style={{ listStyle: 'none', padding: 0, margin: 0, gap: 12 }}>
      {turns.map((t, i) => (
        <motion.li key={i}
          initial={reduce ? false : { opacity: 0, y: 10 }} whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-5% 0px' }}
          transition={{ duration: duration.normal, ease: ease.enter, delay: i * 0.08 }}
          style={t.role === 'user'
            ? { display: 'flex', justifyContent: 'flex-end' }
            : t.role === 'narrator'
              ? { display: 'block', padding: '4px 0' }
              : { display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          {t.role === 'narrator' && (
            <div className="sample-narration"><RichText editorial text={t.text} names={names ?? { character: name, user: ['당신'] }} /></div>
          )}
          {t.role === 'character' && (
            <>
              {portrait
                ? <CharacterPhoto src={portrait} alt="" size="avatar" sizes="34px" width={34} height={34}
                    style={{ width: 34, height: 34, borderRadius: 17, objectFit: 'cover', objectPosition: 'center 20%', flexShrink: 0 }} />
                : <span aria-hidden style={{ width: 34, height: 34, borderRadius: 17, background: 'var(--color-surface-2)', flexShrink: 0 }} />}
              <div style={{ minWidth: 0 }}>
                <p className="t-caption" style={{ color: 'var(--color-text-tertiary)', marginBottom: 4 }}>{name}</p>
                <div style={{ background: 'var(--color-surface-2)', borderRadius: 12, padding: '8px 11px', maxWidth: '85%', display: 'inline-block' }}>
                  <Line text={t.text} />
                </div>
              </div>
            </>
          )}
          {t.role === 'user' && (
            <div style={{ background: 'var(--color-surface-3)', borderRadius: 12, padding: '8px 11px', maxWidth: '78%' }}>
              <Line text={t.text} />
            </div>
          )}
        </motion.li>
      ))}
    </ul>
  )
}

/** *별표* 로 감싼 부분은 서술 — 무엇이 강조인지는 채팅 말풍선과 같은 파서(parseEmphasis)가 정하고, 여기서는 서술을 2차 톤으로만 칠한다. */
export function Line({ text }: { text: string }) {
  return (
    <p className="t-body" style={{ fontSize: 'inherit', lineHeight: 1.55, color: 'var(--color-text-primary)', margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
      {parseEmphasis(text).map((s, i) =>
        s.style === 'italic' ? <em key={i} style={{ color: 'var(--color-text-secondary)' }}>{s.text}</em>
          : s.style === 'bold' ? <strong key={i}>{s.text}</strong> : s.text)}
    </p>
  )
}

/**
 * 캐릭터 사진 갤러리. 가로 스크롤 — 스냅과 관성은 브라우저에 맡긴다.
 * 장식이 아니라 '이 사람이 어떤 순간들을 갖는가' 를 보여주는 자리다.
 */
export function Gallery({ name, images }: { name: string; images: string[] }) {
  const t = useT()
  const reduce = useReducedMotion()
  return (
    // 안에 초점 가능한 요소가 없는 스크롤 영역이라 스스로 초점을 받아야 한다 —
    // 그러지 않으면 키보드만 쓰는 사람은 두 번째 사진부터 볼 수 없다 (WCAG 2.1.1).
    <div className="gallery-scroll" tabIndex={0} role="group" aria-label={t('{name} 사진 {n}장', { name, n: images.length })}>
      {images.map((src, i) => (
        <motion.div key={src}
          initial={reduce ? false : { opacity: 0, x: 14 }} whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: true, margin: '-5% 0px' }}
          transition={{ duration: duration.normal, ease: ease.enter, delay: i * 0.06 }}>
          <CharacterPhoto src={src} alt={t('{name} {n}번째 사진', { name, n: i + 1 })} size="detail" sizes="(max-width: 768px) 42vw, 320px" width={640} height={853}
            style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 'var(--radius-md)', display: 'block' }} />
        </motion.div>
      ))}
    </div>
  )
}

/** 통계 칩 — 숫자가 있는 것만 띄운다. */
export function Stat({ icon, label, name }: { icon: 'chat' | 'book' | 'comment'; label: string; name?: string }) {
  // chat = 대화 인원 수 → 사람 아이콘. comment = 말풍선 아이콘.
  const path = icon === 'book'
    ? <path d="M4 4h9a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H4z" />
    : icon === 'chat'
      ? <path d="M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM4 21c0-4.4 3.6-8 8-8s8 3.6 8 8" />
      : <path d="M12 3C6.9 3 2.8 6.6 2.8 11c0 2.5 1.3 4.7 3.4 6.2L5 21.4l4.6-2.2c.8.2 1.6.3 2.4.3 5.1 0 9.2-3.6 9.2-8s-4.1-8.5-9.2-8.5z" />
  // 12/4 사용자: 칩(배경 있는 버튼 모양)이 아니라 아이콘 + 숫자만 있는 글자 모양으로.
  return (
    <span aria-label={name} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, lineHeight: 1.5, fontSize: 'var(--font-caption)', color: 'var(--color-text-secondary)' }}>
      <svg aria-hidden width="16" height="16" viewBox="0 0 24 24"
        fill={icon === 'book' ? 'none' : 'currentColor'}
        stroke={icon === 'book' ? 'currentColor' : 'none'} strokeWidth="2" strokeLinejoin="round">
        {path}
      </svg>
      {label}
    </span>
  )
}


/** 같은 장르의 다른 캐릭터. 홈의 행과 똑같은 카드를 쓴다. */
export function SimilarRow({ items }: { items: CardCharacter[] }) {
  return (
    <div className="row-scroll">
      {items.map((c) => <CharacterCard key={c.id} c={c} />)}
    </div>
  )
}

/** 북마크. 눌린 즉시 상태가 바뀌고, 서버가 확정한다. */
export function BookmarkButton({ slug, saved, iconOnly = false }: { slug?: string; saved: boolean; iconOnly?: boolean }) {
  const t = useT()
  const [on, setOn] = useState(saved)
  const toast = useToast()
  const reduce = useReducedMotion()
  return (
    <form action={async () => { if (!slug) return; setOn((v) => !v); await bookmark(slug); toast(on ? t('보관함에서 뺐어요.') : t('보관함에 담았어요.')) }}>
      <motion.button type="submit" disabled={!slug} aria-pressed={on} aria-label={on ? t('보관함에서 빼기') : t('보관함에 담기')}
        whileTap={reduce ? undefined : { scale: press.scale }} transition={spring.quick}
        className="hit"
        style={{
          display: 'inline-flex', alignItems: 'center', gap: 4, padding: '2px 5px', minHeight: 22, height: 22, lineHeight: '18px',
          borderRadius: 7, border: 0, cursor: 'pointer', fontSize: 12,
          background: on ? 'var(--color-text-primary)' : 'var(--color-surface-2)',
          color: on ? 'var(--color-bg)' : 'var(--color-icon)',
          ...(iconOnly ? { width: 44, height: 44, padding: 0, justifyContent: 'center', borderRadius: 10, background: 'var(--color-accent)', color: 'var(--color-accent-on)' } : {}),
        }}>
        <svg aria-hidden width={iconOnly ? 24 : 14} height={iconOnly ? 24 : 14} viewBox="0 0 24 24" fill={on ? 'currentColor' : 'none'}
          stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z" />
        </svg>
        {!iconOnly && (on ? t('보관함에 있음') : t('보관하기'))}
      </motion.button>
    </form>
  )
}

/** 댓글. 비로그인도 읽을 수 있고, 쓰려 할 때 로그인으로 보낸다. */
/**
 * 상세 페이지의 댓글 미리보기. 카드 슬라이드 몇 개만 보여주고 '전체보기' 로 스레드 페이지를 연다
 * (레퍼런스 UI). 입력·답글·삭제는 전체보기 페이지에서만 — 여기는 훑어보는 자리다.
 */
export function CommentsPreview({ slug, items }: { slug: string; items: CommentItem[] }) {
  const t = useT()
  if (items.length === 0) {
    return <p className="t-caption" style={{ color: 'var(--color-text-tertiary)' }}>{t('아직 댓글이 없어요.')}</p>
  }
  return (
    <div className="comment-scroll">
      {items.map((c) => <CommentCard key={c.id} slug={slug} c={c} preview />)}
    </div>
  )
}

/**
 * 댓글 카드 — 미리보기(고정 높이, clamp)와 전체 페이지(풀 텍스트) 둘 다에서 쓴다.
 * '더보기' 는 clamp 를 풀 뿐 실제 텍스트는 그대로다.
 */
export function CommentCard({ slug, c, preview }: { slug: string; c: CommentItem; preview?: boolean }) {
  const t = useT()
  const language = useLanguage()
  const [liked, setLiked] = useState(c.liked)
  const [likeCount, setLikeCount] = useState(c.likeCount)
  const [sure, setSure] = useState(false)   // 12/29 한 번에 지워지지 않게 두 번 누른다(작품 삭제와 같은 방식)
  const [expanded, setExpanded] = useState(false)
  const toast = useToast()
  const clamp = preview && !expanded
  return (
    <div style={{ background: 'var(--color-surface-1)', borderRadius: 'var(--radius-lg)', padding: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
        <span aria-hidden style={{ width: 26, height: 26, borderRadius: 13, background: 'var(--color-surface-2)', flexShrink: 0 }} />
        <span className="t-caption" style={{ color: 'var(--color-text-primary)', fontWeight: 'var(--weight-semibold)' }}>@{c.authorName}</span>
      </div>
      <p className="t-body" style={{
        lineHeight: 1.5, color: 'var(--color-text-secondary)', whiteSpace: 'pre-wrap', margin: 0,
        ...(clamp ? { display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical', overflow: 'hidden' } : {}),
      }}>{c.body}</p>
      {clamp && c.body.length > 60 && (
        <button type="button" onClick={() => setExpanded(true)} className="t-caption hit"
          style={{ background: 'none', border: 0, padding: 0, marginTop: 6, color: 'var(--color-text-tertiary)', cursor: 'pointer' }}>
          {t('더보기')}
        </button>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 10 }}>
        <span className="t-micro" style={{ textTransform: 'none', letterSpacing: 0, color: 'var(--color-text-tertiary)' }}>{day(c.createdAt, INTL_LOCALE[language])}</span>
        <button type="button" aria-pressed={liked} aria-label={liked ? t('좋아요 취소') : t('좋아요')} className="hit"
          onClick={async () => { setLiked((v) => !v); setLikeCount((n) => n + (liked ? -1 : 1)); await likeComment(slug, c.id) }}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 3, background: 'none', border: 0, padding: 0, cursor: 'pointer', color: liked ? 'var(--color-danger)' : 'var(--color-text-tertiary)' }}>
          <svg aria-hidden width="15" height="15" viewBox="0 0 24 24" fill={liked ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
            <path d="M12 21s-7.5-4.6-10-9.1C.5 8.4 2.3 5 5.8 5c2 0 3.4 1 4.2 2.3C10.8 6 12.2 5 14.2 5c3.5 0 5.3 3.4 3.8 6.9-2.5 4.5-10 9.1-10 9.1z" />
          </svg>
          <span className="t-micro" style={{ textTransform: 'none', letterSpacing: 0 }}>{likeCount}</span>
        </button>
        {c.mine && (
          <form action={async () => { if (!sure) { setSure(true); return } await deleteComment(slug, c.id); toast(t('댓글을 지웠어요.')) }} onBlur={() => setSure(false)} style={{ marginLeft: 'auto' }}>
            <button type="submit" className="t-micro hit" style={{ background: 'none', border: 0, padding: 0, textTransform: 'none', letterSpacing: 0, color: sure ? 'var(--color-danger)' : 'var(--color-text-tertiary)', cursor: 'pointer' }}>{sure ? t('한 번 더 누르면 지워요') : t('삭제')}</button>
          </form>
        )}
      </div>
    </div>
  )
}

const day = (d: Date, locale: string) => new Date(d).toLocaleDateString(locale, { year: 'numeric', month: '2-digit', day: '2-digit' })

/** 11/20 사용자: 대화 시작하기 옆 버튼은 엄지 모양 좋아요(cta) — 48px 네모, 누르면 엄지가 채워진다. */
const THUMB = <><rect x="3" y="11" width="4" height="10" rx="1.6" /><path d="M10.5 12.2 13 5.1c.5-1.5 2.7-1.4 2.9.3.2 1.2 0 2.5-.5 4.1h3.1c1.5 0 2.5 1.4 2.1 2.8l-1.7 6.2c-.4 1.5-1.7 2.5-3.2 2.5h-2.4c-1 0-2-.3-2.8-.9Z" /></>

export function LikeButton({ overlay = false, cta = false, slug, signedIn = true, initial = { count: 0, liked: false } }: { overlay?: boolean; cta?: boolean; slug?: string; signedIn?: boolean; initial?: { count: number; liked: boolean } }) {
  const t = useT()
  const [state, setState] = useState(initial)
  const [pending, setPending] = useState(false)
  const toast = useToast()
  const askLogin = useLoginSheet()
  useEffect(() => setState(initial), [initial.count, initial.liked])
  const onClick = async () => {
    if (!slug || pending) return
    // 11/20 사용자: 좋아요는 로그인해야 — 로그인 전이면 바로 로그인 시트(로그인 뒤 이 소개 페이지로).
    if (!signedIn) { askLogin(`/character/${slug}`); return }
    setPending(true)
    try { setState(await likeCharacter(slug, !state.liked)) }
    catch { toast(t('좋아요를 저장하지 못했어요. 다시 시도해 주세요.')) }
    finally { setPending(false) }
  }
  if (cta) return <button type="button" aria-label={state.liked ? t('좋아요 취소') : t('좋아요')} aria-pressed={state.liked} disabled={pending || !slug} onClick={onClick}
    style={{ flex: 'none', width: 48, height: 48, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', borderRadius: 'var(--radius-lg)', border: '1px solid var(--color-border-strong)', background: 'var(--color-bg)', color: 'var(--color-text-primary)', cursor: pending ? 'wait' : 'pointer' }}>
    <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill={state.liked ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{THUMB}</svg>
  </button>
  // 12/4 사용자: 하트 → 엄지(아래 시작 버튼 옆과 같은 아이콘). 제목 밑 줄은 칩이 아니라 아이콘 + 숫자 글자 모양, 누르면 숫자가 바로 바뀐다.
  return <button type="button" className="hit" aria-label={state.liked ? t('좋아요 취소') : t('좋아요')} aria-pressed={state.liked} disabled={pending || !slug}
    onClick={onClick}
    style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: 0, border: 0, fontSize: 'var(--font-caption)', lineHeight: 1.5, background: 'none', color: state.liked && !overlay ? 'var(--color-text-primary)' : overlay ? 'var(--color-white)' : 'var(--color-text-secondary)', cursor: pending ? 'wait' : 'pointer', ...(overlay ? { height: 36, padding: '0 12px', borderRadius: 999, background: 'rgba(0,0,0,.65)', fontSize: 14 } : {}) }}>
    <svg aria-hidden width={overlay ? 14 : 16} height={overlay ? 14 : 16} viewBox="0 0 24 24" fill={state.liked ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{THUMB}</svg>
    {state.count >= MIN_SHOWN_LIKES && state.count.toLocaleString('ko-KR')}
  </button>
}
