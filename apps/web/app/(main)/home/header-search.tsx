'use client'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { AnimatePresence, motion } from 'motion/react'
import { TransitionLink, useLoginSheet } from '@/components/ui'
import { useT } from '@/lib/i18n/client'
import { msg } from '@/lib/i18n'
import { coverTitle } from '@/lib/editorial/cover-title'
import type { CardPage } from '@/lib/home'

const HISTORY = 'miro:recent-searches:v1'   // 검색 화면(search/screen.tsx)과 같은 저장소
const SUGGESTED = [msg('현대물'), msg('하렘'), msg('순애'), msg('판타지'), msg('로맨스')]

/**
 * 11/20 홈 헤더 돋보기 — 검색 화면으로, 입력칸 포커스.
 * 아이폰 사파리는 누른 순간(사용자 동작 안)에 포커스한 입력칸에만 키보드를 올린다. 그래서 누를 때 화면 밖 임시 칸에 먼저 포커스해
 * 키보드를 올려 두고, 검색 화면의 입력칸이 그 포커스를 이어받는다(임시 칸은 곧 지운다).
 * 12/4 사용자: 컴퓨터(1024+)에서는 페이지 이동 없이 헤더 줄에서 입력칸이 펼쳐지고, 아래 패널에 최근·추천 검색어 → 입력하면 결과가 바로 바뀐다. 휴대폰은 예전처럼 검색 화면.
 */
export function HeaderSearch({ label, className, signedIn }: { label: string; className?: string; signedIn: boolean }) {
  const askLogin = useLoginSheet()
  const [open, setOpen] = useState(false)
  const icon = <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5" /></svg>
  // 11/20 로그인 전엔 검색 화면이 홈으로 돌려보낸다(11/8 성인 서비스 규칙, 검색 API 도 로그인 필요) — 누르면 로그인 시트, 로그인 뒤 검색 화면으로.
  if (!signedIn) return <button type="button" aria-label={label} className={className} onClick={() => askLogin('/search')}
    style={{ display: 'grid', placeItems: 'center', border: 0, padding: 0, background: 'transparent', color: 'var(--color-white)', cursor: 'pointer' }}>{icon}</button>
  return <>
    <TransitionLink href="/search" aria-label={label} aria-expanded={open} className={className} style={{ display: 'grid', placeItems: 'center', color: 'var(--color-white)' }}
      onClick={e => {
        if (matchMedia('(min-width: 1024px)').matches) { e.preventDefault(); setOpen(true); return }
        const bridge = document.createElement('input')
        bridge.setAttribute('aria-hidden', 'true')
        bridge.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px;pointer-events:none'
        document.body.appendChild(bridge)
        bridge.focus()
        // 검색 화면이 포커스를 가져가지 못했으면(이동 실패) 키보드를 내리고 지운다.
        setTimeout(() => { if (document.activeElement === bridge) bridge.blur(); bridge.remove() }, 2500)
      }}>
      {icon}
    </TransitionLink>
    {typeof document !== 'undefined' && createPortal(<AnimatePresence>{open && <SearchPopover onClose={() => setOpen(false)} />}</AnimatePresence>, document.body)}
  </>
}

function SearchPopover({ onClose }: { onClose: () => void }) {
  const t = useT()
  const router = useRouter()
  const box = useRef<HTMLDivElement>(null)
  const [draft, setDraft] = useState('')
  const [recent, setRecent] = useState<string[]>([])
  const [items, setItems] = useState<CardPage['items'] | null>(null)
  const [busy, setBusy] = useState(false)
  const q = draft.trim().slice(0, 40)

  useEffect(() => {
    try { const v: unknown = JSON.parse(localStorage.getItem(HISTORY) ?? '[]'); if (Array.isArray(v)) setRecent(v.filter((s): s is string => typeof s === 'string').slice(0, 5)) } catch {}
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    const down = (e: PointerEvent) => { if (box.current && !box.current.contains(e.target as Node)) onClose() }
    addEventListener('keydown', key); addEventListener('pointerdown', down)
    return () => { removeEventListener('keydown', key); removeEventListener('pointerdown', down) }
  }, [onClose])

  // 입력이 멈추고 0.25초 뒤에 결과를 받는다 — 앞 요청은 끊는다.
  useEffect(() => {
    if (!q) { setItems(null); setBusy(false); return }
    const ctrl = new AbortController()
    setBusy(true)
    const timer = setTimeout(() => {
      fetch(`/api/home/cards?q=${encodeURIComponent(q)}`, { signal: ctrl.signal, cache: 'no-store' })
        .then(r => r.ok ? r.json() as Promise<CardPage> : Promise.reject())
        .then(p => { setItems(p.items.slice(0, 6)); setBusy(false) })
        .catch(() => { if (!ctrl.signal.aborted) { setItems([]); setBusy(false) } })
    }, 250)
    return () => { clearTimeout(timer); ctrl.abort() }
  }, [q])

  const go = (word: string) => {
    const w = word.trim().slice(0, 40)
    if (!w) return
    try { localStorage.setItem(HISTORY, JSON.stringify([w, ...recent.filter(v => v.toLowerCase() !== w.toLowerCase())].slice(0, 5))) } catch {}
    onClose()
    router.push(`/search/results?q=${encodeURIComponent(w)}`)
  }
  const chips = (title: string, words: string[]) => words.length > 0 && <section style={{ display: 'grid', gap: 8 }}>
    <h3 style={{ margin: 0, fontSize: 13, fontWeight: 700, color: 'var(--color-text-tertiary)' }}>{title}</h3>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{words.map(w => <button key={w} type="button" onClick={() => go(w)}
      style={{ height: 32, padding: '0 12px', border: '1px solid var(--color-border)', borderRadius: 999, background: 'var(--color-surface-2)', color: 'var(--color-text-primary)', font: 'inherit', fontSize: 13, cursor: 'pointer' }}>{w}</button>)}</div>
  </section>

  return <motion.div ref={box} role="dialog" aria-label={t('검색')}
    initial={{ opacity: 0, width: 48 }} animate={{ opacity: 1, width: 440 }} exit={{ opacity: 0, width: 48 }} transition={{ duration: .2, ease: 'easeOut' }}
    style={{ position: 'fixed', top: 10, right: 'var(--edge, 32px)', zIndex: 60, maxWidth: 'calc(100vw - 64px)', display: 'grid', gap: 10 }}>
    <form role="search" onSubmit={e => { e.preventDefault(); go(draft) }}
      style={{ display: 'flex', alignItems: 'center', gap: 8, height: 44, padding: '0 8px 0 16px', borderRadius: 999, background: 'var(--color-surface-2)', border: '1px solid var(--color-border)' }}>
      <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" style={{ flex: 'none', color: 'var(--color-text-tertiary)' }}><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5" /></svg>
      <input autoFocus type="search" enterKeyHint="search" maxLength={40} aria-label={t('검색')} placeholder={t('이름이나 키워드로 검색')} value={draft} onChange={e => setDraft(e.target.value)}
        style={{ flex: 1, minWidth: 0, height: '100%', border: 0, outline: 0, background: 'none', color: 'var(--color-text-primary)', font: 'inherit', fontSize: 15 }} />
      <button type="button" aria-label={t('닫기')} onClick={onClose} style={{ width: 32, height: 32, border: 0, borderRadius: 999, background: 'none', color: 'var(--color-text-secondary)', fontSize: 18, cursor: 'pointer' }}>×</button>
    </form>
    <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .08, duration: .18 }}
      style={{ display: 'grid', gap: 16, padding: 16, borderRadius: 16, background: 'var(--color-bg)', border: '1px solid var(--color-border)', boxShadow: '0 16px 40px rgba(0,0,0,.35)', maxHeight: 'calc(100vh - 100px)', overflowY: 'auto' }}>
      {!q ? <>{chips(t('최근 검색어'), recent)}{chips(t('추천 검색어'), SUGGESTED.map(w => t(w)))}</>
        : busy && !items ? <p style={{ margin: 0, fontSize: 14, color: 'var(--color-text-tertiary)' }}>{t('찾는 중…')}</p>
        : items && items.length === 0 ? <p style={{ margin: 0, fontSize: 14, color: 'var(--color-text-tertiary)' }}>{t('검색 결과가 없어요')}</p>
        : <>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 4, opacity: busy ? .6 : 1, transition: 'opacity .15s' }}>{items?.map(c => <li key={c.id}>
            <TransitionLink href={`/character/${c.slug ?? c.id}`} onClick={onClose} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 6, borderRadius: 10, color: 'var(--color-text-primary)' }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={c.images[0]} alt="" width={40} height={60} style={{ flex: 'none', width: 40, height: 60, objectFit: 'cover', borderRadius: 8, background: 'var(--color-surface-2)', filter: c.coverUnveil && c.veiled ? 'blur(10px)' : undefined }} />
              <span style={{ display: 'grid', gap: 2, minWidth: 0 }}>
                <span style={{ fontSize: 14, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{coverTitle(c)}</span>
                {c.caption && <span style={{ fontSize: 12, color: 'var(--color-text-tertiary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.caption}</span>}
              </span>
            </TransitionLink>
          </li>)}</ul>
          <button type="button" onClick={() => go(draft)} style={{ height: 40, border: 0, borderRadius: 10, background: 'var(--color-surface-2)', color: 'var(--color-text-primary)', font: 'inherit', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>{t('‘{q}’ 결과 전체 보기', { q })}</button>
        </>}
    </motion.div>
  </motion.div>
}
