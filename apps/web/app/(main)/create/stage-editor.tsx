'use client'
import { useId, useState, type ReactNode } from 'react'
import { STAGE_LIMITS, type StageSet } from '@miro/domain'
import { useT } from '@/lib/i18n/client'
import { shrinkImage } from '@/lib/shrink-image'
import { uploadSituationImage } from './actions'
import { fieldFont } from './form-parts'
import { addRow, field, note, Trash } from './room-look-editor'
import { tracked } from './upload-tracker'

/** 1/2 사용자가 보낸 화면처럼 — 장소 그림 위에 인물이 서 있는 배경. 고치는 동안에는 이름이 비어 있어도 그대로 둔다(이름을 적어야 저장된다). */
export type Person = { id: number; who: string; arts: Array<{ mood: string; image: string }> }
export type Scenery = { places: Array<{ name: string; image: string }>; people: Person[] }
let made = 0
export function readScenery(set: StageSet | null): Scenery {
  return { places: set?.places ?? [], people: [...new Set(set?.cast.map(c => c.who))].map(who => ({ id: made++, who, arts: set!.cast.filter(c => c.who === who).map(({ mood, image }) => ({ mood, image })) })) }
}
export const toStage = (s: Scenery): StageSet => ({ places: s.places, cast: s.people.flatMap(p => p.arts.map(a => ({ who: p.who, ...a }))) })

/** `유나_웃음.png` → 유나, 웃음 */
const words = (f: File) => f.name.replace(/\.\w+$/, '').normalize('NFC').split(/[_]+/).map(x => x.trim().slice(0, STAGE_LIMITS.name)).filter(Boolean)
const fresh = (want: string, used: readonly string[]) => { let name = want, n = 2; while (used.includes(name)) name = `${want} ${n++}`; return name }
/** 네 귀퉁이가 비쳐 보이는가 — 배경이 남은 인물 그림은 네모난 판으로 보인다. */
async function cutOut(file: File): Promise<boolean> {
  try {
    const bitmap = await createImageBitmap(file), c = document.createElement('canvas'), x = c.getContext('2d')!
    c.width = c.height = 32; x.drawImage(bitmap, 0, 0, 32, 32); bitmap.close()
    const d = x.getImageData(0, 0, 32, 32).data
    return [0, 31].some(i => d[i * 4 + 3]! < 200)
  } catch { return true }
}

export function StageEditor({ value, onChange }: { value: Scenery; onChange: (f: (s: Scenery) => Scenery) => void }) {
  const t = useT(), { places, people } = value, arts = people.reduce((n, p) => n + p.arts.length, 0)
  const [busy, setBusy] = useState(0), [error, setError] = useState<string | null>(null), [solid, setSolid] = useState(false)
  /** 여러 장을 차례로 올린다 — 하나가 실패해도 나머지는 들어간다. */
  const send = async (files: FileList | null, person: boolean, put: (url: string, file: File) => void) => {
    const list = Array.from(files ?? [])
    setBusy(list.length); setError(null); setSolid(false)
    for (const file of list) {
      try {
        if (person && !(await cutOut(file))) setSolid(true)
        const fd = new FormData(); fd.set('file', await shrinkImage(file, person))
        const r = await tracked(uploadSituationImage(fd))
        if ('url' in r) put(r.url, file); else setError(r.error)
      } catch { setError(t('사진을 올리지 못했어요.')) }
      setBusy(n => n - 1)
    }
  }
  const addPlaces = (files: FileList | null) => send(files, false, (image, f) => onChange(s => s.places.length >= STAGE_LIMITS.places ? s : { ...s, places: [...s.places, { name: fresh(words(f).join(' ').slice(0, STAGE_LIMITS.name) || t('장소'), s.places.map(p => p.name)), image }] }))
  const addArts = (files: FileList | null, id?: number) => send(files, true, (image, f) => onChange(s => {
    if (s.people.reduce((n, p) => n + p.arts.length, 0) >= STAGE_LIMITS.cast) return s
    const [a, ...rest] = words(f), who = id === undefined ? a ?? t('인물') : undefined, at = s.people.find(p => (id === undefined ? p.who === who : p.id === id))
    const mood = (id !== undefined && rest.length === 0 ? (a && !/^(img|image|dsc|\d)/i.test(a) && a !== at?.who ? a : '') : rest.join(' ')).slice(0, STAGE_LIMITS.name) || t('기본')
    return at ? { ...s, people: s.people.map(p => (p === at ? { ...p, arts: [...p.arts, { mood: fresh(mood, p.arts.map(x => x.mood)), image }] } : p)) } : { ...s, people: [...s.people, { id: made++, who: who!, arts: [{ mood, image }] }] }
  }))
  const setPerson = (id: number, f: (p: Person) => Person) => onChange(s => ({ ...s, people: s.people.map(p => (p.id === id ? f(p) : p)).filter(p => p.arts.length) }))
  const twice = (name: string, all: readonly string[]) => !name.trim() || all.filter(x => x.trim() === name.trim()).length > 1

  return <div className="stack" style={{ gap: 28 }}>
    {!places.length && !people.length && <img src="/stage-demo.webp" alt={t('장소 그림 위에 인물이 서 있는 대화방')} width={700} height={660} style={{ display: 'block', width: '100%', maxWidth: 300, height: 'auto', borderRadius: 12 }} />}
    <div className="stack" style={{ gap: 12 }}>
      <h3 style={head}>{t('장소')}</h3>
      <div style={{ ...shelf, gridTemplateColumns: 'repeat(auto-fill, minmax(136px, 1fr))' }}>
        {places.map((p, i) => <Art key={p.image} image={p.image} ratio="16 / 10" name={p.name} label={t('장소 이름')} hint={t('예) 병실')} wrong={twice(p.name, places.map(x => x.name))}
          onName={name => onChange(s => ({ ...s, places: s.places.map((x, k) => (k === i ? { ...x, name } : x)) }))} onRemove={() => onChange(s => ({ ...s, places: s.places.filter((_, k) => k !== i) }))} />)}
        {places.length < STAGE_LIMITS.places && <Add ratio="16 / 10" disabled={busy > 0} onFiles={f => void addPlaces(f)}>{t('+ 장소')}</Add>}
      </div>
    </div>
    <div className="stack" style={{ gap: 12 }}>
      <h3 style={head}>{t('인물')}</h3>
      {people.map(p => <div key={p.id} className="stack" style={{ gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <input value={p.who} maxLength={STAGE_LIMITS.name} aria-label={t('인물 이름')} placeholder={t('대화에 나오는 이름 그대로')} aria-invalid={twice(p.who, people.map(x => x.who)) || undefined} onChange={e => setPerson(p.id, x => ({ ...x, who: e.target.value }))} style={{ ...field, flex: 1, ...(twice(p.who, people.map(x => x.who)) ? bad : {}) }} />
          <Trash label={t('{name} 지우기', { name: p.who || t('인물') })} onClick={() => onChange(s => ({ ...s, people: s.people.filter(x => x.id !== p.id) }))} />
        </div>
        <div style={{ ...shelf, gridTemplateColumns: 'repeat(auto-fill, minmax(104px, 1fr))' }}>
          {p.arts.map((a, i) => <Art key={a.image} image={a.image} ratio="3 / 4" person name={a.mood} label={t('표정 이름')} hint={t('예) 웃음')} wrong={twice(a.mood, p.arts.map(x => x.mood))}
            onName={mood => setPerson(p.id, x => ({ ...x, arts: x.arts.map((y, k) => (k === i ? { ...y, mood } : y)) }))} onRemove={() => setPerson(p.id, x => ({ ...x, arts: x.arts.filter((_, k) => k !== i) }))} />)}
          {arts < STAGE_LIMITS.cast && <Add ratio="3 / 4" disabled={busy > 0} onFiles={f => void addArts(f, p.id)}>{t('+ 표정')}</Add>}
        </div>
      </div>)}
      {arts < STAGE_LIMITS.cast && <Add disabled={busy > 0} onFiles={f => void addArts(f)}>{t('+ 인물 추가')}</Add>}
    </div>
    {busy > 0 && <p role="status" style={note}>{t('올리는 중…')} {busy}</p>}
    {solid && <p role="status" style={{ ...note, color: 'var(--color-danger)' }}>{t('배경이 남아 있는 인물 그림이 있어요. 배경을 지운 PNG를 올려 주세요.')}</p>}
    {error && <p role="alert" style={{ ...note, color: 'var(--color-danger)' }}>{t(error)}</p>}
  </div>
}
const head = { margin: 0, fontSize: 15, fontWeight: 500 } as const, shelf = { display: 'grid', gap: 12 } as const, bad = { borderColor: 'var(--color-danger)' } as const

function Art({ image, ratio, person, name, label, hint, wrong, onName, onRemove }: { image: string; ratio: string; person?: boolean; name: string; label: string; hint: string; /** 이름이 비었거나 겹친다 */ wrong: boolean; onName: (v: string) => void; onRemove: () => void }) {
  const t = useT()
  return <div style={{ display: 'grid', gap: 6, minWidth: 0 }}>
    <div style={{ position: 'relative', aspectRatio: ratio, borderRadius: 10, overflow: 'hidden', background: 'var(--color-surface-2)' }}>
      <img src={image} alt={name} loading="lazy" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: person ? 'top' : 'center' }} />
      <button type="button" aria-label={t('{name} 지우기', { name: name || label })} onClick={onRemove} style={{ position: 'absolute', top: 0, right: 0, display: 'grid', placeItems: 'center', width: 44, height: 44, padding: 0, border: 0, background: 'none', color: '#fff', cursor: 'pointer' }}>
        <svg aria-hidden width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" style={{ boxSizing: 'content-box', padding: 6, borderRadius: '50%', background: 'rgb(0 0 0 / .6)' }}><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
    </div>
    <input value={name} maxLength={STAGE_LIMITS.name} aria-label={label} placeholder={hint} aria-invalid={wrong || undefined} onChange={e => onName(e.target.value)} style={{ ...field, minHeight: 44, padding: '0 10px', textAlign: 'center', ...(wrong ? bad : {}) }} />
  </div>
}
/** 그림 추가 — ratio 가 있으면 같은 크기의 빈 칸, 없으면 폭 전체 한 줄. */
function Add({ ratio, disabled, onFiles, children }: { ratio?: string; disabled: boolean; onFiles: (f: FileList | null) => void; children: ReactNode }) {
  const id = useId()
  return <label htmlFor={id} style={{ ...addRow, display: 'grid', placeItems: 'center', fontSize: fieldFont, cursor: disabled ? 'wait' : 'pointer', ...(ratio ? { aspectRatio: ratio, minHeight: 0, alignSelf: 'start', color: 'var(--color-text-secondary)' } : {}) }}>{children}
    <input id={id} type="file" hidden multiple accept="image/png,image/webp,image/jpeg,image/*" disabled={disabled} onChange={e => { onFiles(e.target.files); e.target.value = '' }} /></label>
}
