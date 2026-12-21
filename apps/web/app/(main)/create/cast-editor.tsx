'use client'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { shrinkImage } from '@/lib/shrink-image'
import { uploadSituationImage } from './actions'
import { tracked } from './upload-tracker'
import { useT } from '@/lib/i18n/client'
import { DEFAULT_VOICE_IMAGE, DEFAULT_VOICE_NAME, VoiceLogo, avatar, voiceGender, type VoiceOption } from './voice-list'
import css from './voice-list.module.css'
import type { CastProfile } from '@miro/domain'
import { ChoiceChips, LabeledField, box, fieldFont, fieldPad } from './form-parts'

/**
 * 다인 작품(11/10 사용자) — 등장인물 이름과 인물마다 고정 목소리. 저장은 characters.ensemble_voices { 이름: 목소리 id, '' = 자동 }.
 * 대사 화자가 이 이름(또는 이름+호칭)이면 그 목소리로 읽는다(lib/voice-text matchSpeaker). 채팅방에서 사용자가 바꾸면 그 방만 바뀐다.
 */
export type CastMember = { name: string; voice: string; photo?: string } & Partial<Omit<CastProfile, 'name'>>
export const MBTI_TYPES = [
  'INTJ', 'INTP', 'ENTJ', 'ENTP', 'INFJ', 'INFP', 'ENFJ', 'ENFP',
  'ISTJ', 'ISFJ', 'ESTJ', 'ESFJ', 'ISTP', 'ISFP', 'ESTP', 'ESFP',
] as const
export const MAX_CAST = 20

/**
 * 목소리 탭(12/21 사용자) — 캐릭터마다 카드 한 장(얼굴·이름·역할, 오른쪽에 지금 고른 목소리), 누르면 그 카드만 펼쳐져 목소리 목록이 나온다.
 * 목소리 줄: 동그란 사진(누르면 미리 듣기만) + 이름·성별 글자 칩 + 설명 한 줄 + 오른쪽 '선택'. 듣기와 고르기를 나눴다 — 여러 개 들어 보고 고른다.
 * 캐릭터를 여기서 따로 적지 않는다 — 프로필 탭에서 이름을 적은 주인공(main)과 추가한 캐릭터(cast)만 카드가 되고, 이름을 바꾸거나 더하면 바로 따라온다. 이름이 없으면 카드도 없다.
 * 주인공 줄(i = -1)의 '' 는 기본 목소리, 추가한 캐릭터의 '' 는 자동 배정. 견본은 /api/voices/<id>/sample(서버 디스크에 둔 파일)에서 받는다.
 */
type VoiceRow = VoiceOption & { auto?: boolean }
const CHEVRON = <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9l6 6 6-6" /></svg>
export function CastVoices({ main, cast, voices, onChange, onProfile }: { main?: { name: string; voice: string; photo?: string | null; onChange: (v: string) => void }; cast: CastMember[]; voices: VoiceOption[]; onChange: (c: CastMember[]) => void; onProfile?: () => void }) {
  const t = useT()
  const [open, setOpen] = useState<number | null>(-1)
  const audio = useRef<HTMLAudioElement>(null)
  const urls = useRef(new Map<string, string>())   // 목소리 id → 받아 둔 견본
  const run = useRef(0)
  const [playing, setPlaying] = useState<string | null>(null)   // '줄:목소리 id'
  const [failed, setFailed] = useState<number | null>(null)
  useEffect(() => { const kept = urls.current; return () => { for (const u of kept.values()) URL.revokeObjectURL(u) } }, [])
  const stop = () => { run.current++; audio.current?.pause(); setPlaying(null) }
  async function play(key: string, row: number, id: string) {
    const el = audio.current
    if (!el) return
    const mine = ++run.current
    el.pause(); setPlaying(key); setFailed(null)
    let url = urls.current.get(id)
    // 견본을 만드는 중이면 202 — 1초마다 다시 묻는다(다른 사진을 누르면 그만둔다).
    for (let n = 0; !url && n < 180 && run.current === mine; n++) {
      const res = await fetch(`/api/voices/${id || 'default'}/sample`).catch(() => null)
      if (run.current !== mine) return
      if (res?.status === 202) { await new Promise(r => setTimeout(r, 1000)); continue }
      if (!res?.ok) break
      url = URL.createObjectURL(await res.blob()); urls.current.set(id, url)
    }
    if (run.current !== mine) return
    if (!url) { setPlaying(null); setFailed(row); return }
    el.src = url
    void el.play().catch(() => { if (run.current === mine) setPlaying(null) })
  }
  const named = [...(main?.name.trim() ? [{ i: -1, name: main.name.trim(), voice: main.voice, photo: main.photo }] : []), ...cast.map((c, i) => ({ i, name: c.name.trim(), voice: c.voice, photo: c.photo })).filter(c => c.name)]
  if (!named.length) return (
    <div className={css.empty}>
      <b>{t('아직 캐릭터가 없어요')}</b>
      {t('프로필 탭에서 캐릭터 이름을 적으면 여기에 나와요.')}
      {onProfile && <button type="button" onClick={onProfile}>{t('프로필 탭으로')}</button>}
    </div>
  )
  const pick = (row: number, id: string) => row === -1 ? main!.onChange(id) : onChange(cast.map((x, j) => j === row ? { ...x, voice: id } : x))
  const chip = (v: VoiceRow) => { const g = v.auto ? null : v.gender ?? voiceGender(v.label); return <>{g && <i className={css.g}>{g === 'female' ? t('여성') : t('남성')}</i>}{v.mine && <i className={css.g}>{t('내 음성')}</i>}</> }
  const photo = (v: VoiceRow, size: number) => v.image ? { style: { backgroundImage: `url(${v.image})` } } : { children: <VoiceLogo size={size} /> }
  return (
    <div className={css.cards}>
      {named.map(c => {
        const isMain = c.i === -1, isOpen = open === c.i
        // 맨 앞: 주인공은 기본 목소리(지환), 추가한 캐릭터는 자동 배정.
        const first: VoiceRow = isMain
          ? { id: '', label: DEFAULT_VOICE_NAME, image: DEFAULT_VOICE_IMAGE, gender: 'male', description: t('나직한 ASMR 오빠 톤') }
          : { id: '', label: t('자동'), description: t('작품에 어울리는 목소리로 정해져요'), auto: true }
        const rows: VoiceRow[] = [first, ...voices]
        const cur = rows.find(v => v.id === c.voice) ?? first
        return <div key={c.i} className={`${css.card} ${isOpen ? css.open : ''}`}>
          <button type="button" className={css.hd} aria-expanded={isOpen} onClick={() => { stop(); setOpen(isOpen ? null : c.i) }}>
            <span className={css.face} style={c.photo ? { backgroundImage: `url(${c.photo})` } : { background: avatar(c.name) }}>{c.photo ? null : c.name.slice(0, 1)}</span>
            <span className={css.who}><b>{c.name}</b><span>{isMain ? t('주인공 · 내레이션') : t('함께 나오는 캐릭터')}</span></span>
            <span className={css.cur}><span className={css.dot} {...photo(cur, 14)} /><span className={css.curName}>{cur.label.split(' · ')[0]}</span>{chip(cur)}{CHEVRON}</span>
          </button>
          {isOpen && <div className={css.bd} role="radiogroup" aria-label={c.name}>
            {rows.map(v => {
              const key = `${c.i}:${v.id}`, sel = c.voice === v.id, on = playing === key, title = v.label.split(' · ')[0]
              return <div key={v.id || 'first'} className={`${css.v} ${sel ? css.sel : ''} ${on ? css.on : ''}`} onClick={() => pick(c.i, v.id)}>
                {v.auto ? <span className={css.pv} {...photo(v, 24)} />
                  : <button type="button" className={css.pv} aria-label={`${title} ${on ? t('멈추기') : t('미리 듣기')}`} onClick={e => { e.stopPropagation(); if (on) stop(); else void play(key, c.i, v.id) }} {...(v.image ? photo(v, 24) : {})}>
                      {!v.image && <VoiceLogo size={24} />}
                      <i aria-hidden><svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor">{on ? <><rect x="5" y="4" width="5" height="16" rx="1.5" /><rect x="14" y="4" width="5" height="16" rx="1.5" /></> : <path d="M7 4.5v15l13-7.5z" />}</svg></i>
                    </button>}
                <span className={css.tx}><b>{title}{chip(v)}</b>{v.description && <span>{v.description}</span>}</span>
                <button type="button" role="radio" aria-checked={sel} className={css.btn}>
                  {sel && <svg aria-hidden width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5L20 7" /></svg>}
                  {sel ? t('선택됨') : t('선택')}
                </button>
              </div>
            })}
            {failed === c.i && <p className="t-caption" role="alert" style={{ margin: '4px 8px', color: 'var(--color-danger)' }}>{t('미리 듣기 실패. 다시 눌러 주세요.')}</p>}
          </div>}
        </div>
      })}
      <audio ref={audio} preload="none" onEnded={() => setPlaying(null)} />
    </div>
  )
}

/** 폼에 실을 값 — 이름 있는 인물만, 이름 중복은 처음 것. */
/** 인물 사진 { 이름: URL } — 사진이 있는 인물만. */
export function castPhotosJson(cast: CastMember[]): string {
  const out: Record<string, string> = {}
  for (const c of cast) { const n = c.name.trim(); if (n && c.photo && !(n in out)) out[n] = c.photo }
  return JSON.stringify(out)
}

export function castJson(cast: CastMember[]): string {
  const out: Record<string, string> = {}
  for (const c of cast) { const n = c.name.trim(); if (n && !(n in out)) out[n] = c.voice }
  return JSON.stringify(out)
}

/** 11/11 저장할 인물 설정 — 이름 있는 인물만, 이름 중복은 처음 것. 성향은 안 고르면 가운데(50). */
export function castProfilesJson(cast: CastMember[]): string {
  const seen = new Set<string>()
  return JSON.stringify(cast.flatMap(c => {
    const name = c.name.trim()
    if (!name || seen.has(name)) return []
    seen.add(name)
    return [{ name, intro: (c.intro ?? '').trim(), age: c.age ?? '', mbti: c.mbti ?? '', nationality: c.nationality ?? '', occupation: c.occupation ?? '',
      jealousy: c.jealousy ?? 50, initiative: c.initiative ?? 50, emotionalExpression: c.emotionalExpression ?? 50,
      ...((c.intimacy ?? '').trim() ? { intimacy: (c.intimacy ?? '').trim() } : {}) }]
  }))
}

const TRAITS = [
  { key: 'jealousy', label: '질투', choices: ['적음', '보통', '많음'] },
  { key: 'initiative', label: '다가가는 방식', choices: ['기다림', '상황에 따라', '먼저'] },
  { key: 'emotionalExpression', label: '감정 표현', choices: ['절제함', '적당히', '솔직함'] },
] as const
const level = (v = 50) => v < 34 ? 0 : v > 66 ? 2 : 1

function Field({ value, onChange, max, label, big }: { value: string; onChange: (v: string) => void; max: number; label: string; big?: boolean }) {
  const [focused, setFocused] = useState(false)
  return <div style={{ padding: fieldPad, ...box(focused) }}>
    <input aria-label={label} value={value} maxLength={max} autoComplete="off" onChange={e => onChange(e.target.value)} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      style={{ width: '100%', background: 'none', border: 0, outline: 'none', color: 'var(--color-text-primary)', fontSize: big ? 'var(--font-body-size)' : fieldFont }} />
  </div>
}

function Area({ value, onChange, max, label }: { value: string; onChange: (v: string) => void; max: number; label: string }) {
  const [focused, setFocused] = useState(false)
  return <div style={{ padding: fieldPad, ...box(focused) }}>
    <textarea aria-label={label} value={value} maxLength={max} rows={6} onChange={e => onChange(e.target.value)} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      style={{ width: '100%', background: 'none', border: 0, outline: 'none', resize: 'none', color: 'var(--color-text-primary)', fontSize: fieldFont, lineHeight: 1.5, fontFamily: 'inherit' }} />
    {value.length >= max * 0.8 && <div className="t-micro" style={{ textAlign: 'right', textTransform: 'none', letterSpacing: 0, color: 'var(--color-text-tertiary)' }}>{value.length}/{max}</div>}
  </div>
}

/**
 * 11/11 다인 작품 — 주인공(위 '캐릭터' 칸) 아래로 같은 모양의 캐릭터 칸을 하나씩 더한다: 사진·이름·소개·반응 성향·고급 설정.
 * 사진은 고르자마자 올리고(상황별 사진과 같은 업로드) URL 만 담는다. 저장은 ensemble_cast·ensemble_voices·ensemble_photos.
 */
export function CastProfiles({ cast, onChange, heading, adultAllowed = false }: { cast: CastMember[]; onChange: (c: CastMember[]) => void; heading: (index: number, body: ReactNode) => ReactNode; adultAllowed?: boolean }) {
  const t = useT()
  const uid = useId()
  const [busy, setBusy] = useState<number | null>(null)
  const set = (i: number, patch: Partial<CastMember>) => onChange(cast.map((c, j) => j === i ? { ...c, ...patch } : c))
  // 12/19 사진이 올라가는 동안 적은 이름·소개가 되돌아갔다 — 올리기 시작할 때의 목록으로 덮어썼기 때문. 끝났을 때의 목록에 사진만 얹는다.
  const latest = useRef(cast); latest.current = cast
  const [failed, setFailed] = useState<{ i: number; msg: string } | null>(null)
  const pick = async (i: number, file: File | undefined) => {
    if (!file) return
    setBusy(i); setFailed(null)
    try {
      const fd = new FormData(); fd.set('file', await shrinkImage(file))
      const r = await tracked(uploadSituationImage(fd))
      if ('url' in r) onChange(latest.current.map((c, j) => j === i ? { ...c, photo: r.url } : c))
      else setFailed({ i, msg: r.error })
    } catch { setFailed({ i, msg: t('사진을 올리지 못했어요.') }) } finally { setBusy(null) }
  }
  return <>
    {cast.map((c, i) => {
      return <div key={i}>{heading(i, <div className="stack" style={{ gap: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <label htmlFor={`${uid}-${i}`} aria-label={t('캐릭터 이미지')}
            style={{ width: 88, height: 88, flex: 'none', borderRadius: 'var(--radius-lg)', overflow: 'hidden', display: 'grid', placeItems: 'center', cursor: 'pointer', fontSize: 22,
              background: 'var(--color-surface-2)', border: c.photo ? 0 : '1.5px dashed var(--color-border-strong)', color: 'var(--color-text-tertiary)' }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {c.photo ? <img src={c.photo} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : busy === i ? '…' : '+'}
          </label>
          <input id={`${uid}-${i}`} type="file" hidden accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; void pick(i, f) }} />
          {failed?.i === i
            ? <p role="alert" className="t-caption" style={{ margin: 0, color: 'var(--color-danger)' }}>{failed.msg}</p>
            : <p className="t-caption" style={{ margin: 0, color: 'var(--color-text-tertiary)' }}>{t('PNG·JPG·WebP·HEIC 형식만 올릴 수 있어요')}<br />{t('정사각형(1:1)이 가장 좋고, 장당 5MB까지예요')}</p>}
        </div>
        <LabeledField label={t('이름')} required><Field label={t('이름')} value={c.name} max={20} big onChange={v => set(i, { name: v })} /></LabeledField>
        <LabeledField label={t('캐릭터 소개')} required hint={t('이 인물의 성격·가치관·말투, 주인공·사용자와의 관계를 적어 주세요.')}>
          <Area label={t('캐릭터 소개')} value={c.intro ?? ''} max={1000} onChange={v => set(i, { intro: v })} />
        </LabeledField>
        {/* 11/20 사용자: 인물마다 있던 반응 성향·고급 설정(나이·MBTI·국적·직업)은 주인공 칸처럼 화면에서 뺐다 — 저장된 값은 castProfilesJson 이 그대로 보낸다.
            인물별 성적 설정은 성인 인증한 사람에게만 바로 보인다(서버도 미성년이면 비운다). */}
        {adultAllowed && <div className="stack" style={{ gap: 18 }}>
          <LabeledField label={t('성적 설정 · 선택')} hint={t('언베일이 켜진 대화에서만 AI에게 전달되고 화면에는 보이지 않아요. 좋아하는 것·싫어하는 것·처음 허용하는 선·잘 넘어가는 계기·끝난 뒤 반응을 적어 주세요.')}>
            <Area label={t('성적 설정')} value={c.intimacy ?? ''} max={800} onChange={v => set(i, { intimacy: v })} />
          </LabeledField>
        </div>}
        <button type="button" onClick={() => onChange(cast.filter((_, j) => j !== i))}
          style={{ alignSelf: 'flex-end', padding: '6px 0', border: 0, background: 'none', color: 'var(--color-text-tertiary)', cursor: 'pointer', fontSize: 13, textDecoration: 'underline' }}>{t('이 캐릭터 삭제')}</button>
      </div>)}</div>
    })}
    {cast.length < MAX_CAST && <button type="button" onClick={() => onChange([...cast, { name: '', voice: '' }])}
      style={{ width: '100%', minHeight: 52, marginTop: 'var(--space-4)', borderRadius: 'var(--radius-lg)', border: '1px dashed var(--color-border-strong)', background: 'transparent', color: 'var(--color-text-primary)', cursor: 'pointer', fontSize: 'var(--font-body-size)', fontWeight: 600 }}>+ {t('캐릭터 추가')}</button>}
  </>
}
