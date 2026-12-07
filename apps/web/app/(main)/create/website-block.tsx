'use client'
import { useId, useState } from 'react'
import { useT } from '@/lib/i18n/client'
import { uploadArchiveSite } from './actions'
import { buildArchiveSite } from './site-builder'
import { box, fieldFont } from './form-parts'

/**
 * 12/8 사용자: 만들기에서 웹사이트를 바로 — ① 있는 사이트 주소 연결 ② 만든 사이트 zip 올리기 ③ 작품 내용으로 자동으로 만들기.
 * 올리거나 만든 사이트는 작품 기록관에 그대로 뜨고, 링크는 작품 페이지에 '공식 사이트' 버튼으로.
 */
export function WebsiteBlock({ defaultLink, defaultSite }: { defaultLink: string; defaultSite: { id: string; url: string } | null }) {
  const t = useT()
  const uid = useId()
  const [site, setSite] = useState(defaultSite)
  const [busy, setBusy] = useState<'' | 'zip' | 'build'>('')
  const [error, setError] = useState<string | null>(null)
  const upload = async (file: File | undefined) => {
    if (!file) return
    setBusy('zip'); setError(null)
    const fd = new FormData(); fd.set('file', file)
    try { const r = await uploadArchiveSite(fd); if ('id' in r) setSite(r); else setError(r.error) } catch { setError(t('올리지 못했어요. 30MB 이하 zip인지 확인해 주세요.')) } finally { setBusy('') }
  }
  const build = async () => {
    const form = document.querySelector<HTMLFormElement>('.create-page form')
    const entries: Array<[string, string]> = []
    if (form) new FormData(form).forEach((v, k) => { if (typeof v === 'string') entries.push([k, v]) })
    setBusy('build'); setError(null)
    try { const r = await buildArchiveSite(entries); if ('id' in r) setSite(r); else setError(r.error) } catch { setError(t('만들지 못했어요.')) } finally { setBusy('') }
  }
  const btn = { minHeight: 40, padding: '0 14px', borderRadius: 10, border: '1px solid var(--color-border-strong)', background: 'transparent', color: 'var(--color-text-primary)', cursor: 'pointer', fontSize: 14 } as const
  return (
    <div className="stack" style={{ gap: 10 }}>
      <input type="hidden" name="archiveSite" value={site?.id ?? ''} />
      <input name="archiveLink" defaultValue={defaultLink} type="url" placeholder={t('사이트 주소 연결 (https://…)')} aria-label={t('사이트 주소')}
        style={{ ...box(false), minHeight: 44, padding: '0 12px', borderRadius: 10, fontSize: fieldFont, outline: 'none' }} />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button type="button" onClick={build} disabled={!!busy} style={btn}>{busy === 'build' ? t('만드는 중…') : t('자동으로 만들기')}</button>
        <label htmlFor={`${uid}-zip`} style={{ ...btn, display: 'inline-flex', alignItems: 'center', cursor: busy ? 'wait' : 'pointer' }}>{busy === 'zip' ? t('올리는 중…') : t('zip 올리기')}</label>
        <input id={`${uid}-zip`} type="file" hidden accept=".zip,application/zip" disabled={!!busy} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; void upload(f) }} />
        {site && <a href={site.url} target="_blank" rel="noopener noreferrer" style={{ ...btn, display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>{t('미리 보기')} ↗</a>}
        {site && <button type="button" onClick={() => setSite(null)} style={{ ...btn, border: 0 }}>{t('빼기')}</button>}
      </div>
      {error && <p role="alert" className="t-caption" style={{ color: 'var(--color-danger)' }}>{error}</p>}
    </div>
  )
}
