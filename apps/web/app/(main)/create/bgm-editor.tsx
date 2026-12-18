'use client'
import { useId, useRef, useState } from 'react'
import { useT } from '@/lib/i18n/client'
import { BGM_LIMITS, type Bgm } from '@/lib/bgm'
import { box, fieldFont } from './form-parts'
import { uploadBgm } from './actions'
import { tracked } from './upload-tracker'

/** 12/8 분위기 칩 — 누르면 상황 칸이 그 분위기 설명으로 채워진다(고르는 AI 는 상황 글을 그대로 읽는다). 다시 누르면 비운다. */
const MOODS = [
  ['일상', '일상 — 평온하고 편안한 대화'], ['설렘', '설렘 — 두근거리고 달달한 순간'], ['로맨스', '로맨스 — 진지한 고백·스킨십·애틋한 분위기'],
  ['긴장', '긴장 — 불안하고 숨 막히는 순간'], ['전투', '전투 — 싸움·추격·급박한 액션'], ['슬픔', '슬픔 — 이별·눈물·상처받은 순간'],
  ['공포', '공포 — 무섭고 으스스한 장면'], ['코믹', '코믹 — 장난스럽고 웃긴 분위기'], ['감동', '감동 — 화해·위로·벅찬 순간'], ['신비', '신비 — 낯선 곳·마법·비밀이 드러나는 장면'],
] as const

type Row = { id: number; url: string; name: string; situation: string; uploading?: boolean; error?: string }

/** 11/19 상황별 BGM — 음악 파일 하나 + 상황 설명. 고르자마자 올리고 폼에는 주소만 JSON 으로 싣는다(상황별 사진과 같은 방식). */
export function BgmEditor({ defaultValue }: { defaultValue: Bgm[] }) {
  const t = useT(), uid = useId()
  const [rows, setRows] = useState<Row[]>(() => defaultValue.map((e, id) => ({ id, url: e.url, name: e.name ?? '', situation: e.situation })))
  const next = useRef(defaultValue.length)
  const patch = (id: number, p: Partial<Row>) => setRows(rs => rs.map(r => (r.id === id ? { ...r, ...p } : r)))
  const value = rows.filter(r => r.url).map(r => ({ url: r.url, situation: r.situation.trim(), ...(r.name ? { name: r.name } : {}) }))

  const add = async (files: File[]) => {
    for (const file of files.slice(0, BGM_LIMITS.entries - rows.length)) {
      const id = next.current++
      setRows(rs => [...rs, { id, url: '', name: file.name.replace(/\.[^.]+$/, '').slice(0, BGM_LIMITS.nameLength), situation: '', uploading: true }])
      const fd = new FormData(); fd.set('file', file)
      try { const r = await tracked(uploadBgm(fd)); patch(id, 'url' in r ? { url: r.url, uploading: false } : { error: r.error, uploading: false }) }
      catch { patch(id, { error: '음악을 올리지 못했어요.', uploading: false }) }
    }
  }

  return (
    <div className="stack" style={{ gap: 12 }}>
      <input type="hidden" name="bgm" value={JSON.stringify(value)} />
      {rows.map(r => (
        <div key={r.id} className="stack" style={{ gap: 8, padding: 12, borderRadius: 'var(--radius-md)', background: 'var(--color-surface-2)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <strong className="t-caption" style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name || t('음악')}</strong>
            <button type="button" className="t-caption" onClick={() => setRows(rs => rs.filter(x => x.id !== r.id))} style={{ border: 0, background: 'none', color: 'var(--color-text-secondary)', cursor: 'pointer' }}>{t('빼기')}</button>
          </div>
          {r.uploading ? <p className="t-caption" style={{ color: 'var(--color-text-tertiary)' }}>{t('올리는 중…')}</p>
            : r.url ? <audio controls preload="none" src={r.url} style={{ width: '100%' }} /> : null}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {MOODS.map(([label, text]) => {
              const on = r.situation === text
              return <button key={label} type="button" aria-pressed={on} onClick={() => patch(r.id, { situation: on ? '' : text })}
                style={{ minHeight: 30, padding: '0 12px', borderRadius: 999, border: `1px solid ${on ? 'var(--color-accent)' : 'var(--color-border-strong)'}`, background: on ? 'var(--color-accent)' : 'transparent', color: on ? '#fff' : 'var(--color-text-primary)', fontSize: 13, cursor: 'pointer' }}>{t(label)}</button>
            })}
          </div>
          <textarea value={r.situation} onChange={e => patch(r.id, { situation: e.target.value })} aria-label={t('상황 설명')} maxLength={BGM_LIMITS.situationLength} rows={2} className="small-placeholder"
            placeholder={t('분위기를 고르거나 직접 적어 주세요. 예) 쫓기거나 급박한 순간 · 비워 두면 기본 음악')}
            style={{ ...box(false), padding: '10px 12px', fontSize: fieldFont, color: 'var(--color-text-primary)', outline: 'none', width: '100%', resize: 'vertical', fontFamily: 'inherit' }} />
          {r.error && <p role="alert" className="t-caption" style={{ color: 'var(--color-danger)' }}>{t(r.error)}</p>}
        </div>
      ))}
      {rows.length < BGM_LIMITS.entries && <>
        <input id={`${uid}-bgm`} type="file" hidden multiple accept="audio/mpeg,audio/mp4,audio/x-m4a,audio/aac,audio/ogg,audio/wav,.mp3,.m4a,.ogg,.wav"
          onChange={e => { const fs = Array.from(e.target.files ?? []); e.target.value = ''; void add(fs) }} />
        <label htmlFor={`${uid}-bgm`} role="button" tabIndex={0} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.currentTarget.click() } }}
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, width: '100%', minHeight: 48, padding: '12px 16px', borderRadius: 'var(--radius-button)', border: '1px solid var(--color-border-strong)', color: 'var(--color-text-primary)', fontSize: 'var(--font-body-size)', cursor: 'pointer' }}>
          {t('BGM 추가 ({n}/{max})', { n: rows.length, max: BGM_LIMITS.entries })}
        </label>
      </>}
    </div>
  )
}
