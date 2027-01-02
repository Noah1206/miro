'use client'
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type { PhotoPlace } from '@miro/domain'
import { Button, Switch } from '@/components/ui'
import { msg } from '@/lib/i18n'
import { useT } from '@/lib/i18n/client'
import { StepSlider } from '@/app/(main)/create/settings-controls'
import { PhotoPlaceCards } from './photo-place'
import { useUiRoom } from './ui-inline'

/**
 * 11/24 사용자: 화면 설정 — 글자 크기·글씨체·사진 크기·대화창 넓이. 보기 설정일 뿐이라 이 기기에만 저장한다(출력량·전개 설정과 같은 방식).
 * 값은 채팅방 뿌리(ChatTheme)에 data-chat-* 로 실리고, 모양은 chat.module.css·globals.css 의 규칙이 정한다.
 */
const KEY = 'miro:chat-display', EVENT = 'miro:chat-display'
const FONTS = ['small', 'normal', 'large', 'xlarge'] as const
const PHOTOS = ['off', 'small', 'medium', 'full'] as const
/** 1/2 사용자(노트 그림): 상황 사진 자리를 유저가 고른다 — '' 작품이 정한 대로. 그리기는 room-scene. */
const PLACES = ['', 'inline', 'back', 'side'] as const
export type ChatDisplay = { font: typeof FONTS[number]; serif: boolean; photo: typeof PHOTOS[number]; wide: boolean; place: typeof PLACES[number] }
const DEFAULT: ChatDisplay = { font: 'normal', serif: false, photo: 'full', wide: false, place: '' }
const read = () => { try { return localStorage.getItem(KEY) ?? '' } catch { return '' } }
const parse = (raw: string): ChatDisplay => {
  try {
    const v = JSON.parse(raw || 'null')
    return { font: FONTS.includes(v?.font) ? v.font : 'normal', serif: v?.sv === 2 ? false : v?.serif === true /* 12/7 사용자: 채팅 글꼴 원래대로(기본 = 일반 글꼴). 명조가 기본이던 12/4~12/7 저장값(sv 2)은 끈 것으로, 그 전·이후 직접 켠 것만 명조 */, photo: PHOTOS.includes(v?.photo) ? v.photo : 'full', wide: v?.wide === true, place: PLACES.includes(v?.place) ? v.place : '' }
  } catch { return DEFAULT }
}
const subscribe = (on: () => void) => { window.addEventListener(EVENT, on); window.addEventListener('storage', on); return () => { window.removeEventListener(EVENT, on); window.removeEventListener('storage', on) } }

export function useChatDisplay(): [ChatDisplay, (v: ChatDisplay) => void] {
  const raw = useSyncExternalStore(subscribe, read, () => '')
  const value = useMemo(() => parse(raw), [raw])
  const set = (v: ChatDisplay) => { try { localStorage.setItem(KEY, JSON.stringify({ ...v, sv: 3 })) } catch { /* 이번 화면에서만 */ } window.dispatchEvent(new Event(EVENT)) }
  return [value, set]
}

/** 채팅방 뿌리에 싣는 속성 — 기본값은 싣지 않는다(규칙이 걸리지 않게). */
export function chatDisplayAttrs(d: ChatDisplay) {
  return {
    'data-chat-font': d.font !== 'normal' ? d.font : undefined, 'data-chat-serif': d.serif || undefined,
    'data-chat-photo': d.photo !== 'full' ? d.photo : undefined, 'data-chat-width': d.wide ? 'wide' : undefined,
  }
}

const FONT_STEPS = [{ value: 'small', label: msg('작게') }, { value: 'normal', label: msg('기본') }, { value: 'large', label: msg('크게') }, { value: 'xlarge', label: msg('아주 크게') }]
const PHOTO_STEPS = [{ value: 'off', label: msg('숨기기') }, { value: 'small', label: msg('작게') }, { value: 'medium', label: msg('중간') }, { value: 'full', label: msg('크게') }]
/** 대화 글 크기(px) — chat.module.css 의 data-chat-font 규칙과 같은 값. */
const SIZE = { small: 14, normal: 15.5, large: 17.5, xlarge: 20 } as const   // 12/7 채팅방 글자 1.1배(chat.module.css 와 같게)
const SERIF = "'MaruBuri', 'Noto Serif KR', 'Noto Serif CJK KR', AppleMyungjo, 'Nanum Myeongjo', Batang, serif"

/** 채팅방 설정의 '화면 설정' 화면. */
export function DisplayPanel({ onClose }: { onClose: () => void }) {
  const t = useT()
  const [saved, save] = useChatDisplay()
  const [pick, setPick] = useState(saved)
  useEffect(() => { setPick(saved) }, [saved])
  const { setup } = useUiRoom(), work = setup?.looks.find(l => l.when === 'base')?.style.bg?.photos ?? 'inline'
  const [phone, setPhone] = useState(true)
  useEffect(() => { const wide = window.matchMedia('(min-width: 1100px)'), on = () => setPhone(!wide.matches); on(); wide.addEventListener('change', on); return () => wide.removeEventListener('change', on) }, [])
  const shownPlace = (p: PhotoPlace): PhotoPlace => (phone && p !== 'inline' && p !== 'jsx' ? 'back' : p)
  return (
    <div className="stack" style={{ gap: 12, padding: '4px 0 var(--space-5)' }}>
      <p className="t-caption" style={{ color: 'var(--color-text-secondary)', margin: 0 }}>{t('대화 화면을 보기 편하게 맞춰요. 이 기기에만 저장돼요.')}</p>
      <strong style={{ fontSize: 15, fontWeight: 700 }}>{t('글자 크기')}</strong>
      <StepSlider label={t('글자 크기')} value={pick.font} onChange={v => setPick({ ...pick, font: v as ChatDisplay['font'] })} steps={FONT_STEPS.map(o => ({ value: o.value, label: t(o.label) }))} />
      {/* 고른 글자 크기·글씨체로 한 줄 미리 보기 */}
      <p style={{ margin: 0, padding: '12px 14px', borderRadius: 'var(--radius-lg)', background: 'var(--color-surface-2)', lineHeight: 1.5,
        fontSize: SIZE[pick.font], fontFamily: pick.serif ? SERIF : undefined }}>{t('“오늘은 조금 늦었네.” 그녀가 창가에서 돌아보며 웃었다.')}</p>
      <Switch name="serif" label={t('명조체로 보기')} hint={t('책처럼 읽고 싶을 때 좋아요.')} checked={pick.serif} onChange={v => setPick({ ...pick, serif: v })} />
      <strong style={{ fontSize: 15, fontWeight: 700, marginTop: 8 }}>{t('사진 크기')}</strong>
      <StepSlider label={t('사진 크기')} value={pick.photo} onChange={v => setPick({ ...pick, photo: v as ChatDisplay['photo'] })} steps={PHOTO_STEPS.map(o => ({ value: o.value, label: t(o.label) }))} />
      <strong style={{ fontSize: 15, fontWeight: 700, marginTop: 8 }}>{t('사진 자리')}</strong>
      {/* 1/2 사용자: 말만으로는 알 수 없다 — 실제 채팅 모양의 그림으로 고른다. 작품이 정한 자리는 '작품 기본'으로 표시하고, 그것을 고르면 작품을 따른다. 휴대폰에서는 배경과 크게 따로가 같은 모양이라 하나만 보인다. */}
      <PhotoPlaceCards value={shownPlace(pick.place || work)} recommended={shownPlace(work)} phone={phone} places={phone ? ['inline', 'back'] : work === 'both' ? ['inline', 'back', 'both', 'side'] : ['inline', 'back', 'side']} onChange={p => setPick({ ...pick, place: p === shownPlace(work) || p === 'both' ? '' : p })} />
      <Switch name="wide" label={t('대화창 넓게')} hint={t('컴퓨터 화면에서만 달라져요.')} checked={pick.wide} onChange={v => setPick({ ...pick, wide: v })} />
      <Button variant="primary" full onClick={() => { save(pick); onClose() }}>{t('적용')}</Button>
    </div>
  )
}
