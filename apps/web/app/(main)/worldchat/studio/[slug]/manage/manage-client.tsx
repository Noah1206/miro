'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useT } from '@/lib/i18n/client'

type Version = { id: string; version: string; createdAt: string; current: boolean; lives: number; warnings: number }
type Member = { userId: string; kind: string; nickname: string; profile: string }
const box: React.CSSProperties = { padding: 'var(--space-4)', borderRadius: 14, background: 'var(--color-surface-2)', display: 'grid', gap: 10 }
const btn: React.CSSProperties = { padding: '6px 12px', borderRadius: 8, border: '1px solid var(--color-border)', background: 'var(--color-bg)', color: 'var(--color-text-primary)', font: 'inherit', fontSize: 13, fontWeight: 700, cursor: 'pointer' }

export function ManageClient({ slug, versions, pool, pickKinds }: { slug: string; versions: Version[]; pool: Member[]; pickKinds: { kind: string; label: string }[] }) {
  const t = useT()
  const router = useRouter()
  const [link, setLink] = useState('')
  const [msg, setMsg] = useState('')
  const api = (body: object) => fetch('/api/worldchat/studio', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slug, ...body }) }).then(r => r.json().catch(() => ({})))
  const label = (k: string) => pickKinds.find(x => x.kind === k)?.label ?? k

  return (
    <div style={{ display: 'grid', gap: 'var(--space-5)' }}>
      <section style={box}>
        <b>{t('버전 기록')}</b>
        <div style={{ fontSize: 12, color: 'var(--color-text-tertiary)' }}>{t('되돌리면 플레이어 세이브는 다음에 열 때 그 버전으로 옮겨져요(없어진 변수는 보관, 새 변수는 기본값).')}</div>
        {versions.map(v => (
          <div key={v.id} style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', fontSize: 14 }}>
            <b>v{v.version}</b>
            <span style={{ color: 'var(--color-text-tertiary)', fontSize: 12 }}>{new Date(v.createdAt).toLocaleString()} · {t('이 버전에서 진행 중 {n}', { n: v.lives })}{v.warnings ? ` · ${t('경고 {n}', { n: v.warnings })}` : ''}</span>
            {v.current ? <span style={{ fontSize: 12, fontWeight: 700 }}>{t('지금 버전')}</span>
              : <button type="button" style={btn} onClick={async () => { if (!window.confirm(t('v{v} 로 되돌릴까요?', { v: v.version }))) return; const j = await api({ op: 'rollback', versionId: v.id }); if (j.ok) router.refresh(); else setMsg(j.error ?? 'error') }}>{t('이 버전으로 되돌리기')}</button>}
          </div>
        ))}
      </section>

      <section style={box}>
        <b>{t('제작자 배치')}</b>
        <div style={{ fontSize: 12, color: 'var(--color-text-tertiary)' }}>{t('role.json 의 recruit 에 creator_pick 이 있는 역할만. 링크를 받은 사람이 수락하면 배치 인원이 되고, 참여를 허용한 플레이어의 삶에 바로 들어갈 수 있어요.')}</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {pickKinds.map(k => <button key={k.kind} type="button" style={btn} onClick={async () => {
            const j = await api({ op: 'poolLink', kind: k.kind })
            if (!j.url) { setMsg(j.error === 'kind' ? t('이 역할은 creator_pick 을 받지 않아요.') : j.error ?? 'error'); return }
            const full = window.location.origin + j.url; setLink(full); await navigator.clipboard?.writeText(full).catch(() => {})
          }}>{t('{kind} 배치 링크', { kind: k.label })}</button>)}
        </div>
        {link && <div style={{ fontSize: 12, wordBreak: 'break-all' }}>{t('복사했어요(30일 동안 유효)')}: {link}</div>}
        {pool.length === 0 ? <div style={{ fontSize: 13, color: 'var(--color-text-tertiary)' }}>{t('아직 배치 인원이 없어요.')}</div>
          : pool.map(m => (
            <div key={m.userId + m.kind} style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 14 }}>
              <b>{m.nickname}</b><span style={{ color: 'var(--color-text-tertiary)', fontSize: 12 }}>{label(m.kind)}{m.profile ? ` · ${m.profile}` : ''}</span>
              <button type="button" style={btn} onClick={async () => { await api({ op: 'poolRemove', userId: m.userId, kind: m.kind }); router.refresh() }}>{t('빼기')}</button>
            </div>
          ))}
        {msg && <div style={{ color: 'var(--color-danger, #d33)', fontSize: 13 }}>{msg}</div>}
      </section>
    </div>
  )
}
