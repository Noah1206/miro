'use client'
import { useEffect, useRef, useState } from 'react'
import type { PhotoPlace } from '@miro/domain'
import { msg } from '@/lib/i18n'
import { useT } from '@/lib/i18n/client'
import chat from '@/app/(main)/chat/[sessionId]/chat.module.css'
import glass from './chat-composer-glass.module.css'

/**
 * 상황 사진의 자리 고르기 — 1/2 사용자: '글 사이·배경' 같은 말만으로는 알 수 없으니, 실제 채팅과 똑같은 모양의 그림으로 보고 바로 알게.
 * 만들기(제작자가 정하는 기본)와 대화방 화면 설정(유저가 고르는 것)이 같이 쓴다. 그림은 대화방과 같은 스타일 파일로 그린 작은 대화방이고, 사진은 데모 사진이다.
 */
type Shown = Exclude<PhotoPlace, 'jsx'>
const PLACES: Record<Shown, [title: string, text: string]> = {
  inline: [msg('대화 중간에'), msg('답을 읽다 보면 사진이 나와요.')],
  back: [msg('대화 뒤에'), msg('사진이 배경으로 깔리고, 장면이 바뀌면 같이 바뀌어요.')],
  both: [msg('중간에도, 뒤에도'), msg('답 중간에 나오고 배경에도 깔려요.')],
  side: [msg('대화 옆에 크게'), msg('컴퓨터는 왼쪽이 사진, 오른쪽이 대화예요. 휴대폰은 위가 사진, 아래가 대화예요.')],
}
export const DEMO_PHOTO = '/quiz/q12.jpg'

export function PhotoPlaceCards({ value, places, recommended, phone = false, photo = DEMO_PHOTO, onChange }: { value: PhotoPlace; places: readonly Shown[]; /** 이 작품의 기본 — 유저 화면에서 표시한다. */ recommended?: PhotoPlace; /** 세로 화면 모양으로 */ phone?: boolean; photo?: string; onChange: (p: Shown) => void }) {
  const t = useT()
  return <div role="radiogroup" aria-label={t('상황 사진')} style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '20px 12px' }}>
    {places.map(p => { const on = value === p
      return <button key={p} type="button" role="radio" aria-checked={on} onClick={() => onChange(p)} style={{ display: 'block', alignSelf: 'start', minWidth: 0, padding: 0, border: 0, background: 'none', color: 'var(--color-text-primary)', font: 'inherit', textAlign: 'left', cursor: 'pointer' }}>
        <span style={{ display: 'block', position: 'relative', borderRadius: 10, overflow: 'hidden', outline: on ? '2px solid var(--color-accent)' : '1px solid var(--color-border)', outlineOffset: on ? 2 : 0 }}><MiniRoom place={p} phone={phone} photo={photo} /></span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 10, fontSize: 15, fontWeight: on ? 600 : 500 }}>{t(PLACES[p][0])}
          {on && <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--color-accent-text, currentColor)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m5 13 4 4L19 7" /></svg>}
          {recommended === p && <span style={{ fontSize: 12, fontWeight: 400, color: 'var(--color-text-secondary)' }}>{t('작품 기본')}</span>}</span>
        <span style={{ display: 'block', marginTop: 2, fontSize: 13, lineHeight: 1.5, color: 'var(--color-text-secondary)', wordBreak: 'keep-all' }}>{t(PLACES[p][1])}</span>
      </button> })}
  </div>
}

/** 작은 대화방 — 컴퓨터 640×480, 휴대폰 390×600 으로 그린 뒤 칸 폭에 맞춰 줄인다(글이 읽히는 크기로). */
function MiniRoom({ place, phone, photo }: { place: Shown; phone: boolean; photo: string }) {
  const t = useT(), box = useRef<HTMLSpanElement>(null), [width, height] = phone ? [390, 600] : [640, 480], [zoom, setZoom] = useState(.4)
  useEffect(() => {
    if (!box.current) return
    const o = new ResizeObserver(([e]) => { if (e?.contentRect.width) setZoom(e.contentRect.width / width) })
    o.observe(box.current)
    return () => o.disconnect()
  }, [width])
  const side = place === 'side' && !phone, back = place === 'back' || place === 'both' || place === 'side' && phone, inline = place === 'inline' || place === 'both'
  const column = side ? { left: '52%', right: 0 } : phone ? { left: 0, right: 0 } : { left: 84, right: 84 }, card = side ? 'transparent' : back ? 'rgb(24 24 24 / .78)' : '#262727'
  const say = { margin: 0, color: '#fff' } as const, tell = { margin: 0, color: '#c9c9c9' } as const, full = { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: '50% 20%' } as const
  return <span ref={box} aria-hidden style={{ display: 'block', position: 'relative', width: '100%', aspectRatio: `${width} / ${height}`, background: '#1e1e1e', overflow: 'hidden', pointerEvents: 'none' }}>
    <span data-chat-theme="miro" style={{ position: 'absolute', top: 0, left: 0, display: 'block', width, height, zoom, color: '#fff', fontSize: 17, lineHeight: 1.5 }}>
      {back && <><img src={photo} alt="" style={full} /><span style={{ position: 'absolute', inset: 0, background: 'rgb(0 0 0 / .22)' }} /></>}
      {side && <img src={photo} alt="" style={{ ...full, width: '52%' }} />}
      <span style={{ position: 'absolute', top: 0, left: side ? '52%' : 0, right: 0, height: 52, display: 'flex', alignItems: 'center', gap: 10, padding: side || phone ? '0 16px' : '0 100px', fontSize: 19, fontWeight: 600, background: '#1e1e1e' }}>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 5-7 7 7 7" /></svg>{t('유나')}</span>
      <span style={{ position: 'absolute', ...column, bottom: 86, display: 'grid', gap: 12, padding: '0 16px' }}>
        <span className={chat.turnCard} style={{ display: 'grid', gap: 10, background: card, padding: side ? 0 : 14 }}>
          {!back && <span style={tell}>{t('유나는 소파에 앉아 쿠션을 끌어안고 있었다.')}</span>}
          {inline && <img src={photo} alt="" style={{ display: 'block', width: place === 'both' ? '58%' : '100%', aspectRatio: phone ? '3 / 2' : '5 / 2', objectFit: 'cover', objectPosition: '50% 20%', borderRadius: 8 }} />}
          <span style={say}><b>{t('유나')}</b> | &quot;{t('늦었네. 기다리고 있었어.')}&quot;</span>
          {side && <span style={tell}>{t('왜 이제야 온 걸까.')}</span>}
        </span>
        <span className={chat.userBubble} style={{ justifySelf: 'end', margin: 0, fontSize: 17 }}>{t('미안, 길이 막혔어.')}</span>
      </span>
      <span style={{ position: 'absolute', ...column, bottom: 14, padding: '0 16px' }}><span className={`${chat.composerForm} ${glass.surface}`} style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 58, whiteSpace: 'nowrap', overflow: 'hidden', padding: '0 16px', color: '#9a9a9a', background: 'rgb(38 39 39 / .9)' }}>{t('대사, 행동, 묘사를 자유롭게…')}
        <span style={{ display: 'grid', placeItems: 'center', flex: 'none', width: 34, height: 34, borderRadius: '50%', background: '#fff', color: '#111' }}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19V5M6 11l6-6 6 6" /></svg></span></span></span>
    </span>
  </span>
}
