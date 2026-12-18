'use client'
import { useId, useState } from 'react'
import { useT } from '@/lib/i18n/client'
import { uploadArchiveSite } from './actions'
import { tracked } from './upload-tracker'
import { box, fieldFont } from './form-parts'

/**
 * 12/8 사용자: 만들기에서 웹사이트를 바로 — ① 있는 사이트 주소 연결 ② 만든 사이트 zip 올리기(올리면 오른쪽에 바로 뜬다, 휴대폰은 아래). '자동으로 만들기'는 뺐다(사용자).
 * 올리거나 만든 사이트는 작품 기록관에 그대로 뜨고, 링크는 작품 페이지에 '공식 사이트' 버튼으로.
 */
export function WebsiteBlock({ defaultLink, defaultSite, onSite }: { defaultLink: string; defaultSite: { id: string; url: string } | null; onSite?: (s: { id: string; url: string } | null) => void }) {
  const t = useT()
  const uid = useId()
  const [site, setSiteState] = useState(defaultSite)
  const setSite = (s: { id: string; url: string } | null) => { setSiteState(s); onSite?.(s) }
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const upload = async (file: File | undefined) => {
    if (!file) return
    setBusy(true); setError(null)
    const fd = new FormData(); fd.set('file', file)
    try { const r = await tracked(uploadArchiveSite(fd)); if ('id' in r) setSite(r); else setError(r.error) } catch { setError(t('올리지 못했어요. 30MB 이하 zip인지 확인해 주세요.')) } finally { setBusy(false) }
  }
  const btn = { minHeight: 40, padding: '0 14px', borderRadius: 10, border: '1px solid var(--color-border-strong)', background: 'transparent', color: 'var(--color-text-primary)', cursor: 'pointer', fontSize: 14 } as const
  return (
    <div className="stack" style={{ gap: 10 }}>
      <input type="hidden" name="archiveSite" value={site?.id ?? ''} />
      <input name="archiveLink" defaultValue={defaultLink} type="url" placeholder={t('사이트 주소 연결 (https://…)')} aria-label={t('사이트 주소')}
        style={{ ...box(false), minHeight: 44, padding: '0 12px', borderRadius: 10, fontSize: fieldFont, outline: 'none' }} />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <label htmlFor={`${uid}-zip`} style={{ ...btn, display: 'inline-flex', alignItems: 'center', cursor: busy ? 'wait' : 'pointer' }}>{busy ? t('올리는 중…') : site ? t('다른 zip 올리기') : t('zip 올리기')}</label>
        <input id={`${uid}-zip`} type="file" hidden accept=".zip,application/zip" disabled={busy} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; void upload(f) }} />
        {site && <a href={site.url} target="_blank" rel="noopener noreferrer" style={{ ...btn, display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>{t('새 탭')} ↗</a>}
        {site && <button type="button" onClick={() => setSite(null)} style={{ ...btn, border: 0 }}>{t('빼기')}</button>}
      </div>
      {/* 휴대폰은 오른쪽 칸이 없어 여기 아래에 바로 띄운다. */}
      {site && <iframe key={site.id} src={site.url} title={t('사이트 미리보기')} sandbox="allow-scripts allow-forms allow-popups" className="create-site-inline"
        style={{ display: 'block', width: '100%', height: 480, border: '1px solid var(--color-border)', borderRadius: 10, background: 'var(--color-surface-1)' }} />}
      {error && <p role="alert" className="t-caption" style={{ color: 'var(--color-danger)' }}>{error}</p>}
    </div>
  )
}
