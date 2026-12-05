'use client'
import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useT } from '@/lib/i18n/client'

type World = { slug: string; title: string; status: string; version: string | null; players: number; warnings: number; updatedAt: string }
type Report = { ok: boolean; errors: string[]; warnings: string[]; tests: { file: string; fails: string[] }[]; roles: string[] }
const TEXT = /\.(json|js|jsx|md|txt|css)$/i
const IMAGE = /(^|\/)assets\/.+\.(png|jpe?g|webp|gif)$/i  // assets/unveil/ 포함
const b64 = async (f: Blob) => { const bytes = new Uint8Array(await f.arrayBuffer()); let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s) }
const box: React.CSSProperties = { padding: 'var(--space-4)', borderRadius: 14, background: 'var(--color-surface-2)' }
const btn: React.CSSProperties = { padding: '8px 14px', borderRadius: 10, border: '1px solid var(--color-border)', background: 'var(--color-bg)', color: 'var(--color-text-primary)', font: 'inherit', fontSize: 14, fontWeight: 700, cursor: 'pointer', textDecoration: 'none', display: 'inline-block' }

export function StudioClient({ worlds }: { worlds: World[] }) {
  const t = useT()
  const router = useRouter()
  const input = useRef<HTMLInputElement>(null)
  const zipInput = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; slug?: string; version?: string; error?: string; report: Report | null } | null>(null)

  async function upload(list: FileList | null, asZip = false) {
    if (!list?.length) return
    setBusy(true); setResult(null)
    try {
      const body: { op: 'upload'; files?: Record<string, string>; assets?: Record<string, string>; zip?: string } = { op: 'upload' }
      if (asZip) body.zip = await b64(list[0]!)
      else {
        body.files = {}; body.assets = {}
        for (const f of Array.from(list)) {
          const path = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name
          if (path.split('/').some(s => s.startsWith('.'))) continue
          if (TEXT.test(path)) body.files[path] = await f.text()
          else if (IMAGE.test(path)) body.assets[path] = await b64(f)
        }
      }
      const r = await fetch('/api/worldchat/studio', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      const j = await r.json().catch(() => ({ ok: false, error: `http_${r.status}`, report: null }))
      setResult(j)
      if (j.ok) router.refresh()
    } finally { setBusy(false); if (input.current) input.current.value = ''; if (zipInput.current) zipInput.current.value = '' }
  }

  async function status(slug: string, next: 'public' | 'draft') {
    await fetch('/api/worldchat/studio', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ op: 'status', slug, status: next }) })
    router.refresh()
  }

  const errorText: Record<string, string> = {
    check_failed: t('자동 검사를 통과하지 못했어요. 아래 오류를 고쳐서 다시 올려 주세요.'), limits: t('파일 크기·개수 제한을 넘었어요.'),
    adult_verify: t('성인 월드는 본인인증한 제작자만 올릴 수 있어요.'), slug_taken: t('다른 제작자가 쓰는 id 예요.'), version_exists: t('이미 올린 버전이에요. world.json 의 version 을 올려 주세요.'),
    rate_limited: t('잠시 뒤에 다시 올려 주세요.'),
  }

  return (
    <div style={{ display: 'grid', gap: 'var(--space-5)' }}>
      <section style={{ ...box, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
        <a href="/api/worldchat/studio/template" style={btn}>{t('템플릿 받기 (zip)')}</a>
        <button type="button" style={{ ...btn, background: 'var(--color-accent)', color: 'var(--color-accent-on)', border: 0 }} disabled={busy} onClick={() => input.current?.click()}>
          {busy ? t('검사 중…') : t('월드 폴더 올리기')}
        </button>
        <button type="button" style={btn} disabled={busy} onClick={() => zipInput.current?.click()}>{t('zip 올리기')}</button>
        <input ref={input} type="file" hidden multiple {...{ webkitdirectory: '', directory: '' }} onChange={e => upload(e.target.files)} />
        <input ref={zipInput} type="file" hidden accept=".zip,application/zip" onChange={e => upload(e.target.files, true)} />
        <span style={{ fontSize: 13, color: 'var(--color-text-tertiary)' }}>{t('폴더나 zip 을 올려 주세요. 그림은 assets/ 에(png·jpg·webp·gif, 한 장 3MB), 성인 그림은 assets/unveil/ 에. 같은 id 로 다시 올리면 새 버전이 되고, 플레이어 세이브는 그대로 이어져요.')}</span>
      </section>

      {result && (
        <section style={{ ...box, border: `1px solid ${result.ok ? 'var(--color-success, #2e9e5b)' : 'var(--color-danger, #d33)'}` }}>
          <b>{result.ok ? t('올렸어요: {slug} (버전 {v})', { slug: result.slug ?? '', v: result.version ?? '' }) : (errorText[result.error ?? ''] ?? result.error)}</b>
          {result.report && (
            <ul style={{ margin: '10px 0 0', paddingLeft: 18, fontSize: 13, lineHeight: 1.7 }}>
              {result.report.errors.map((e, i) => <li key={`e${i}`} style={{ color: 'var(--color-danger, #d33)' }}>✗ {e}</li>)}
              {result.report.tests.map(x => <li key={x.file}>{x.fails.length ? '✗' : '✓'} {x.file}{x.fails.map((f, i) => <div key={i} style={{ color: 'var(--color-danger, #d33)' }}>{f}</div>)}</li>)}
              {result.report.warnings.map((w, i) => <li key={`w${i}`} style={{ color: 'var(--color-text-tertiary)' }}>! {w}</li>)}
            </ul>
          )}
        </section>
      )}

      <section style={{ display: 'grid', gap: 'var(--space-3)' }}>
        <h2 style={{ fontSize: 17, margin: 0 }}>{t('내 월드')}</h2>
        {worlds.length === 0 && <p style={{ color: 'var(--color-text-tertiary)', fontSize: 14 }}>{t('아직 올린 월드가 없어요.')}</p>}
        {worlds.map(w => (
          <div key={w.slug} style={{ ...box, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <div style={{ flex: 1, minWidth: 180 }}>
              <div style={{ fontWeight: 800 }}>{w.title}</div>
              <div style={{ fontSize: 12, color: 'var(--color-text-tertiary)' }}>
                {w.slug} · v{w.version ?? '-'} · {w.status === 'public' ? t('공개') : t('비공개')} · {t('플레이 {n}', { n: w.players })}{w.warnings ? ` · ${t('경고 {n}', { n: w.warnings })}` : ''}
              </div>
            </div>
            <a href={`/worldchat/studio/${w.slug}`} style={btn}>{t('테스트')}</a>
            <a href={`/worldchat/studio/${w.slug}/manage`} style={btn}>{t('관리')}</a>
            <a href={`/w/${w.slug}`} style={btn}>{t('플레이')}</a>
            <button type="button" style={btn} onClick={() => status(w.slug, w.status === 'public' ? 'draft' : 'public')}>{w.status === 'public' ? t('비공개로') : t('공개하기')}</button>
          </div>
        ))}
      </section>
    </div>
  )
}
