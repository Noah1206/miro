'use client'
import { useEffect, useRef, useState } from 'react'
import { useT } from '@/lib/i18n/client'
import { LogoMark } from '@/components/ui'

export type VoiceOption = { id: string; label: string; mine?: boolean; image?: string | null; gender?: 'female' | 'male' | null; description?: string | null }
export const DEFAULT_VOICE_NAME = '지환'
/** 12/21 기본 목소리(지환)의 사진 — 만들기 목소리 탭의 동그란 사진 줄에서 쓴다. */
export const DEFAULT_VOICE_IMAGE = '/voice-default.jpg'
/** 공식 목소리 이름('성우 여', '여성 …')으로 성별을 나눈다. */
export const voiceGender = (label: string): 'female' | 'male' | null => /여성|성우 여/.test(label) ? 'female' : /남성|성우 남/.test(label) ? 'male' : null

/** 12/22 사용자: 성별은 '여성/남성' 글자 대신 작은 그림 — 앱의 유리 질감(워든 아이콘)에 맞춰 만든 머리 모양 한 쌍(public/voice-female.png·voice-male.png). */
export function GenderMark({ gender }: { gender: 'female' | 'male' }) {
  const t = useT()
  // ?v= — public 파일은 브라우저가 4시간 붙잡는다. 그림을 바꾸면 숫자를 올린다.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/voice-${gender}.png?v=2`} alt={gender === 'female' ? t('여성') : t('남성')} width={22} height={22} style={{ flexShrink: 0 }} />
}

/**
 * 목소리 견본 듣기 — 만들기 목소리 탭과 채팅방 보이스 캐스팅이 같이 쓴다. 화면에 <audio ref={audio} preload="none" onEnded={stop} /> 하나를 둔다.
 * key 는 화면의 줄('줄:목소리 id'), id 는 목소리('' = 기본 목소리). 견본을 만드는 중이면 202 — 1초마다 다시 묻는다(다른 사진을 누르면 그만둔다).
 */
export function useVoiceSample() {
  const audio = useRef<HTMLAudioElement>(null)
  const urls = useRef(new Map<string, string>())   // 목소리 id → 받아 둔 견본
  const run = useRef(0)
  const [playing, setPlaying] = useState<string | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  useEffect(() => { const kept = urls.current; return () => { for (const u of kept.values()) URL.revokeObjectURL(u) } }, [])
  const stop = () => { run.current++; audio.current?.pause(); setPlaying(null) }
  async function play(key: string, id: string) {
    const el = audio.current
    if (!el) return
    const mine = ++run.current
    el.pause(); setPlaying(key); setFailed(null)
    let url = urls.current.get(id)
    for (let n = 0; !url && n < 180 && run.current === mine; n++) {
      const res = await fetch(`/api/voices/${id || 'default'}/sample`).catch(() => null)
      if (run.current !== mine) return
      if (res?.status === 202) { await new Promise(r => setTimeout(r, 1000)); continue }
      if (!res?.ok) break
      url = URL.createObjectURL(await res.blob()); urls.current.set(id, url)
    }
    if (run.current !== mine) return
    if (!url) { setPlaying(null); setFailed(key); return }
    el.src = url
    void el.play().catch(() => { if (run.current === mine) setPlaying(null) })
  }
  return { audio, playing, failed, play, stop }
}

/** 사진이 없는 목소리(회원 목소리·기본 목소리 지환)의 기본 프로필 — 회색 동그라미에 회색 미로 로고(10/31 사용자). */
export const DEFAULT_VOICE_BG = 'var(--color-surface-3)'
export function VoiceLogo({ size }: { size: number }) {
  return <span style={{ filter: 'grayscale(1)', opacity: 0.45, display: 'grid' }}><LogoMark size={size} label="" /></span>
}

/** 목소리마다 고정된 색 동그라미 — 사진이 없는 목소리를 한눈에 구분하게. 내 음성 화면도 같은 색을 쓴다. */
export function avatar(id: string) {
  let h = 0
  for (const c of id || 'default') h = (h * 31 + c.charCodeAt(0)) % 360
  return id ? `linear-gradient(135deg, hsl(${h} 45% 42%), hsl(${(h + 40) % 360} 50% 28%))` : 'var(--color-surface-3)'
}
