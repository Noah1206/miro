'use client'
import { useId, useState } from 'react'
import type { ArchiveDoc } from '@miro/db'
import { useT } from '@/lib/i18n/client'
import { shrinkImage } from '@/lib/shrink-image'
import { box, fieldFont } from './form-parts'
import { uploadArchiveSite, uploadSituationImage } from './actions'

const LIMIT = 20
type Row = { id: number; title: string; body: string; image: string; spoiler: boolean; uploading?: boolean; error?: string }

/**
 * 12/8 작품 기록관 — 제작자가 작품 밖 사이트를 따로 만들던 자료(세계관·지도·인물 기록·가이드)를 작품 안에 올린다.
 * 문서 = 제목 + 본문 + 그림(선택) + 스포일러 가림(선택). 최대 20개. 저장 모양은 parse.ts normalizeArchive.
 */
export function ArchiveEditor({ defaultValue, defaultSite }: { defaultValue: ArchiveDoc[]; defaultSite?: { id: string; url: string } | null }) {
  const t = useT()
  const uid = useId()
  // 12/8 사이트 zip — 제작자가 만든 기록보관소 사이트를 그대로. 고르자마자 올리고 id 만 싣는다(저장 때 붙는다).
  const [site, setSite] = useState(defaultSite ?? null)
  const [siteBusy, setSiteBusy] = useState(false)
  const [siteError, setSiteError] = useState<string | null>(null)
  const pickSite = async (file: File | undefined) => {
    if (!file) return
    setSiteBusy(true); setSiteError(null)
    const fd = new FormData()
    fd.set('file', file)
    try { const r = await uploadArchiveSite(fd); if ('id' in r) setSite(r); else setSiteError(r.error) }
    catch { setSiteError(t('사이트를 올리지 못했어요. 30MB 이하 zip인지 확인해 주세요.')) }
    finally { setSiteBusy(false) }
  }
  const [rows, setRows] = useState<Row[]>(() => defaultValue.map((d, id) => ({ id, title: d.title, body: d.body, image: d.image ?? '', spoiler: !!d.spoiler })))
  const [nextId, setNextId] = useState(defaultValue.length)
  const patch = (id: number, p: Partial<Row>) => setRows(rs => rs.map(r => (r.id === id ? { ...r, ...p } : r)))
  // 그림은 상황 사진과 같은 업로드(고르자마자 올리고 주소만 싣는다).
  const pick = async (id: number, file: File | undefined) => {
    if (!file) return
    patch(id, { uploading: true, error: undefined })
    const fd = new FormData()
    fd.set('file', await shrinkImage(file))
    try {
      const r = await uploadSituationImage(fd)
      patch(id, 'url' in r ? { image: r.url, uploading: false } : { error: r.error, uploading: false })
    } catch { patch(id, { error: t('사진을 올리지 못했어요.'), uploading: false }) }
  }
  const value = rows.filter(r => r.title.trim() && r.body.trim()).map(r => ({
    title: r.title.trim(), body: r.body.trim(), ...(r.image ? { image: r.image } : {}), ...(r.spoiler ? { spoiler: true } : {}),
  }))
  const input = { ...box(false), minHeight: 40, padding: '0 10px', borderRadius: 8, fontSize: fieldFont, outline: 'none', minWidth: 0 } as const
  const area = { ...box(false), width: '100%', padding: 12, borderRadius: 8, fontSize: fieldFont, resize: 'vertical', outline: 'none', fontFamily: 'inherit' } as const
  return (
    <div className="stack" style={{ gap: 12 }}>
      <input type="hidden" name="archive" value={JSON.stringify(value)} />
      <input type="hidden" name="archiveSite" value={site?.id ?? ''} />
      <div className="stack" style={{ gap: 8, padding: 12, borderRadius: 12, border: '1px solid var(--color-border)' }}>
        <strong style={{ fontSize: 14 }}>{t('내가 만든 사이트 올리기 (zip)')}</strong>
        <span style={{ fontSize: 13, color: 'var(--color-text-secondary)', lineHeight: 1.5 }}>{t('세계관·인물·지도·OST를 담아 직접 만든 사이트가 있다면, index.html이 들어 있는 폴더를 zip으로 묶어 올려 주세요. 기록관에 그대로 보여요. (30MB까지, 화면 파일만 — 서버가 필요한 사이트는 안 돼요)')}</span>
        {site && <a href={site.url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 13, color: 'var(--color-accent-text)', wordBreak: 'break-all' }}>{t('올린 사이트 미리 보기')} ↗</a>}
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <label htmlFor={`${uid}-site`} style={{ display: 'inline-flex', alignItems: 'center', minHeight: 40, padding: '0 14px', borderRadius: 10, border: '1px solid var(--color-border-strong)', cursor: siteBusy ? 'wait' : 'pointer', fontSize: 14 }}>
            {siteBusy ? t('올리는 중…') : site ? t('다른 zip으로 바꾸기') : t('zip 고르기')}
          </label>
          <input id={`${uid}-site`} type="file" hidden accept=".zip,application/zip" disabled={siteBusy} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; void pickSite(f) }} />
          {site && <button type="button" onClick={() => setSite(null)} style={{ border: 0, background: 'transparent', color: 'var(--color-text-secondary)', cursor: 'pointer', font: 'inherit', fontSize: 13 }}>{t('사이트 빼기')}</button>}
        </div>
        {siteError && <span role="alert" style={{ fontSize: 13, color: 'var(--color-danger, #d33)' }}>{siteError}</span>}
      </div>
      {rows.map(r => (
        <div key={r.id} className="stack" style={{ gap: 8, padding: 12, borderRadius: 12, border: '1px solid var(--color-border)' }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input value={r.title} maxLength={40} placeholder={t('문서 제목 (예: 세계관, 지역 지도, 인물 기록)')} aria-label={t('문서 제목')}
              onChange={e => patch(r.id, { title: e.target.value })} style={{ ...input, flex: 1 }} />
            <button type="button" aria-label={t('문서 빼기')} onClick={() => setRows(rs => rs.filter(x => x.id !== r.id))}
              style={{ width: 36, height: 36, flex: 'none', borderRadius: 18, border: 0, background: 'var(--color-surface-3)', color: 'var(--color-text-secondary)', cursor: 'pointer' }}>×</button>
          </div>
          <textarea value={r.body} maxLength={4000} rows={5} aria-label={t('문서 본문')} placeholder={t('사용자가 읽을 내용을 적어 주세요. 대화하는 AI에는 전달되지 않아요.')}
            onChange={e => patch(r.id, { body: e.target.value })} style={area} />
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <label htmlFor={`${uid}-${r.id}`} style={{ position: 'relative', display: 'grid', placeItems: 'center', width: 96, height: 72, flex: 'none', borderRadius: 8, overflow: 'hidden', cursor: 'pointer',
              background: 'var(--color-surface-2)', border: r.image ? 0 : '1.5px dashed var(--color-border-strong)', color: 'var(--color-text-tertiary)', fontSize: 12 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {r.image ? <img src={r.image} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} /> : (r.uploading ? t('올리는 중…') : '+')}
            </label>
            <input id={`${uid}-${r.id}`} type="file" hidden accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif"
              onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; void pick(r.id, f) }} />
            <span style={{ flex: 1, fontSize: 13, color: r.error ? 'var(--color-danger, #d33)' : 'var(--color-text-secondary)' }}>{r.error ?? t('그림 (선택) — 지도·인물 사진·설정화 등')}</span>
            {r.image && <button type="button" onClick={() => patch(r.id, { image: '' })} style={{ border: 0, background: 'transparent', color: 'var(--color-text-secondary)', cursor: 'pointer', font: 'inherit', fontSize: 13 }}>{t('빼기')}</button>}
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--color-text-secondary)', cursor: 'pointer' }}>
            <input type="checkbox" checked={r.spoiler} onChange={e => patch(r.id, { spoiler: e.target.checked })} />
            {t('스포일러 — 눌러야 펼쳐져요')}
          </label>
        </div>
      ))}
      {rows.length < LIMIT && <button type="button" onClick={() => { setRows(rs => [...rs, { id: nextId, title: '', body: '', image: '', spoiler: false }]); setNextId(n => n + 1) }}
        style={{ minHeight: 44, borderRadius: 12, border: '1.5px dashed var(--color-border-strong)', background: 'transparent', color: 'var(--color-text-secondary)', cursor: 'pointer', font: 'inherit', fontSize: fieldFont }}>{t('+ 문서 추가')} ({rows.length}/{LIMIT})</button>}
    </div>
  )
}
