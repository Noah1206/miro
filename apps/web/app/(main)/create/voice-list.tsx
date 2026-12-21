'use client'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useT } from '@/lib/i18n/client'
import css from './voice-list.module.css'
import { LogoMark } from '@/components/ui'

export type VoiceOption = { id: string; label: string; mine?: boolean; image?: string | null; gender?: 'female' | 'male' | null; description?: string | null }
type Filter = 'all' | 'female' | 'male' | 'mine'
export const DEFAULT_VOICE_NAME = '지환'
/** 12/21 기본 목소리(지환)의 사진 — 만들기 목소리 탭의 동그란 사진 줄에서 쓴다. */
export const DEFAULT_VOICE_IMAGE = '/voice-default.jpg'
/** 공식 목소리 이름('성우 여', '여성 …')으로 성별을 나눈다. */
export const voiceGender = (label: string): 'female' | 'male' | null => /여성|성우 여/.test(label) ? 'female' : /남성|성우 남/.test(label) ? 'male' : null

/**
 * 목소리 고르기(10/31, 플링 순위 목록 모양을 사용자와 HTML 로 맞춤) — 위에 알약 거르기, 아래에 동그란 아이콘 + 성별(옅게)·이름 두 줄 목록.
 * 고른 줄만 밝은 카드가 되고, 오른쪽 끝에 흰 재생 버튼, 아래로 재생바가 미끄러져 나온다. 실제 값은 숨은 voiceId 칸으로 폼에 실린다.
 * ponytail: 여성·남성은 공식 목소리 이름('성우 여', '여성 …')으로 나눈다 — 목소리에 성별 칸이 생기면 그걸로.
 */
/** autoLabel(11/8, 채팅방 목소리 고르기): '' 줄을 기본 목소리 지환 대신 '자동 · …' 으로 — 성별 거르기와 무관하게 늘 맨 위, 미리 듣기 없음. */
/** compact(11/10, 채팅방 메뉴): 작은 아이콘·한 줄(이름 + 옅은 성별)·좁은 간격·고른 줄 체크 — 캐릭터 줄보다 한 단계 아래로 보이게. 만들기 화면은 그대로. */
export function VoiceList({ voices, value, onChange, autoLabel, compact = false, hiddenName = 'voiceId' }: { voices: VoiceOption[]; value: string; onChange: (id: string) => void; autoLabel?: string; compact?: boolean; hiddenName?: string }) {
  const t = useT()
  const [filter, setFilter] = useState<Filter>('all')
  const gender = voiceGender
  const shown = voices.filter((v) => filter === 'all' || (filter === 'mine' ? v.mine : gender(v.label) === filter))
  const pills: Array<[Filter, string]> = [['all', t('전체')], ['female', t('여성')], ['male', t('남성')], ...(voices.some((v) => v.mine) ? [['mine', t('내 음성')] as [Filter, string]] : [])]
  // 기본 목소리(음성 서버 DEFAULT_VOICE, 남성)는 사람 이름으로 보인다(10/31 사용자) — 이름이라 번역하지 않는다
  const rows: VoiceOption[] = [...(autoLabel ? [{ id: '', label: autoLabel }] : filter === 'all' || filter === 'male' ? [{ id: '', label: DEFAULT_VOICE_NAME }] : []), ...shown]
  return (
    <div className="stack" style={{ gap: compact ? 8 : 16 }}>
      <input type="hidden" name={hiddenName} value={value} />
      {voices.length > 0 && <div role="group" aria-label={t('목소리 거르기')} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {pills.map(([k, label]) => (
          <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}
            style={{ minHeight: compact ? 28 : 36, padding: compact ? '0 12px' : '0 16px', borderRadius: 999, border: 0, cursor: 'pointer', fontSize: compact ? 12 : 14, fontWeight: 600,
              background: filter === k ? 'var(--color-text-primary)' : 'var(--color-surface-2)', color: filter === k ? 'var(--color-bg)' : 'var(--color-text-secondary)' }}>
            {label}
          </button>
        ))}
      </div>}
      {/* 11/12 음성이 멈춘 동안(목록이 비어 온다): 고를 것 대신 안내만 — 이미 고른 목소리는 숨은 칸으로 그대로 저장된다. */}
      {voices.length === 0 && !autoLabel ? <p className="t-caption" style={{ margin: 0, color: 'var(--color-text-secondary)' }}>{t('음성은 곧 열려요. 이미 고른 목소리는 그대로 유지돼요.')}</p> :
      <div role="radiogroup" aria-label={t('목소리')} className="stack" style={{ gap: compact ? 0 : 4 }}>
        {rows.map((v) => {
          const [title, sub] = v.label.split(' · ')
          // 위 줄: 성별(+나이). 톤 설명은 뺀다. 기본 목소리는 음성 서버 기본값(asmr01, 남성)
          const g = v.id === '' ? (autoLabel ? null : 'male') : gender(v.label)
          const age = (sub ?? '').replace(/^(여성|남성)\s*/, '').replace(/\S*\s*톤$/, '').trim()
          const top = [g === 'female' ? t('여성') : g === 'male' ? t('남성') : null, age || null, v.mine ? t('내 음성') : null].filter(Boolean).join(' · ')
          const row = (playing: boolean) => (
            <button type="button" role="radio" aria-checked={value === v.id} onClick={() => onChange(v.id)}
              style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0, padding: compact ? '7px 10px' : '12px 16px', border: 0, cursor: 'pointer', textAlign: 'left',
                background: 'transparent', color: 'var(--color-text-primary)', font: 'inherit' }}>
              <span aria-hidden style={{ width: compact ? 28 : 40, height: compact ? 28 : 40, borderRadius: '50%', flexShrink: 0, display: 'grid', placeItems: 'center', fontSize: compact ? 12 : 15, fontWeight: 700,
                background: v.image ? `center / cover url(${v.image})` : v.mine || v.id === '' ? DEFAULT_VOICE_BG : avatar(v.id), color: 'var(--color-white)' }}>
                {v.image ? null : v.mine || v.id === '' ? <VoiceLogo size={compact ? 14 : 20} /> : (title ?? '').replace(/^(성우|템플릿)\s*/, '').trim().slice(0, 1) || '♪'}</span>
              {compact ? <span style={{ display: 'flex', alignItems: 'baseline', gap: 6, flex: 1, minWidth: 0 }}>
                <span className={playing ? css.flow : undefined} style={{ fontSize: 14, fontWeight: value === v.id ? 700 : 500, color: value === v.id ? 'var(--color-text-primary)' : 'var(--color-text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</span>
                {top && <span style={{ fontSize: 11, color: 'var(--color-text-tertiary)', whiteSpace: 'nowrap' }}>{top}</span>}
              </span> : <span className="stack" style={{ gap: 0, lineHeight: 1.3, flex: 1, minWidth: 0 }}>
                {top && <span style={{ fontSize: 12, color: 'var(--color-text-tertiary)' }}>{top}</span>}
                <span className={playing ? css.flow : undefined} style={{ fontSize: 16, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</span>
              </span>}
              {compact && value === v.id && <svg aria-hidden width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--color-lavender-500)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none' }}><path d="M5 12l5 5L20 7"/></svg>}
            </button>
          )
          return value === v.id && !(autoLabel && v.id === '')
            ? <Selected key={v.id || 'default'} id={v.id} row={row} compact={compact} />
            : <div key={v.id || 'default'} style={{ display: 'flex', borderRadius: compact ? 8 : 10, background: value === v.id ? 'var(--color-surface-2)' : undefined }}>{row(false)}</div>
        })}
        {rows.length === 0 && <p className="t-caption" style={{ margin: '8px 0', color: 'var(--color-text-tertiary)' }}>{t('해당하는 목소리가 없어요.')}</p>}
      </div>}
    </div>
  )
}

/**
 * 고른 목소리 — 밝은 카드, 이름 줄 오른쪽 끝 흰 재생 버튼. 재생하는 동안 이름이 라벤더색으로 음악처럼 흐른다(10/31, 재생바 대신).
 * 처음 누를 때 견본을 받는다(공식 목소리는 처음 한 번 GPU 가 만든다).
 */
function Selected({ id, row, compact = false }: { id: string; row: (playing: boolean) => ReactNode; compact?: boolean }) {
  const t = useT()
  const audio = useRef<HTMLAudioElement>(null)
  const [src, setSrc] = useState<string | null>(null)
  // 누르는 순간 바로 바뀐다 — 오디오 이벤트를 기다리지 않는다. 견본을 받는 중에 다시 누르면 받기를 그만둔다.
  const [playing, setPlaying] = useState(false)
  const [failed, setFailed] = useState(false)
  const run = useRef(0)
  useEffect(() => () => { if (src) URL.revokeObjectURL(src) }, [src])

  async function toggle() {
    const el = audio.current
    if (!el) return
    if (playing) { run.current++; el.pause(); setPlaying(false); return }
    setPlaying(true); setFailed(false)
    if (src) { el.currentTime = el.ended ? 0 : el.currentTime; void el.play(); return }
    const mine = ++run.current
    for (let i = 0; i < 180 && run.current === mine; i++) {
      const res = await fetch(`/api/voices/${id || 'default'}/sample`).catch(() => null)
      if (run.current !== mine) return
      if (res?.status === 202) { await new Promise((r) => setTimeout(r, 1000)); continue }
      if (!res?.ok) break
      const url = URL.createObjectURL(await res.blob())
      if (run.current !== mine) { URL.revokeObjectURL(url); return }
      setSrc(url); el.src = url; void el.play()
      return
    }
    if (run.current === mine) { setPlaying(false); setFailed(true) }
  }

  return (
    <div style={{ borderRadius: compact ? 8 : 10, overflow: 'hidden', background: 'var(--color-surface-2)' }}>
      <div style={{ display: 'flex', alignItems: 'center', paddingRight: compact ? 8 : 18 }}>
        {row(playing)}
        <button type="button" onClick={toggle} aria-label={playing ? t('멈추기') : t('미리 듣기')}
          style={{ width: compact ? 24 : 32, height: compact ? 24 : 32, borderRadius: '50%', border: 0, flexShrink: 0, padding: 0, cursor: 'pointer', display: 'grid', placeItems: 'center',
            background: 'var(--color-text-primary)', color: 'var(--color-bg)' }}>
          {playing
            ? <svg viewBox="0 0 24 24" width={compact ? 14 : 20} height={compact ? 14 : 20} fill="currentColor" aria-hidden><rect x="6.5" y="6" width="4" height="12" rx="2" /><rect x="13.5" y="6" width="4" height="12" rx="2" /></svg>
            // 둥글둥글한 ▶ — 같은 색 굵은 둥근 테두리로 모서리를 깎는다(살짝 오른쪽이 눈으로 보기에 가운데)
            : <svg viewBox="0 0 24 24" width={compact ? 14 : 20} height={compact ? 14 : 20} fill="currentColor" aria-hidden><path d="M9.5 7.5v9l7-4.5z" stroke="currentColor" strokeWidth="3.6" strokeLinejoin="round" /></svg>}
        </button>
      </div>
      {failed && <p className="t-caption" role="alert" style={{ margin: '0 16px 12px', color: 'var(--color-danger)' }}>{t('미리 듣기 실패. 다시 눌러 주세요.')}</p>}
      <audio ref={audio} preload="none" onEnded={() => setPlaying(false)} />
    </div>
  )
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
