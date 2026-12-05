'use client'
import { useState } from 'react'
import { useT } from '@/lib/i18n/client'

const page: React.CSSProperties = { minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 20, background: '#0d0d12', color: '#eee', fontFamily: 'system-ui' }
const card: React.CSSProperties = { width: 'min(420px, 100%)', display: 'grid', gap: 12, background: '#16161d', padding: 20, borderRadius: 16 }
const input: React.CSSProperties = { padding: 10, borderRadius: 10, border: '1px solid #333', background: '#0d0d12', color: '#eee', font: 'inherit' }
const primary: React.CSSProperties = { padding: 12, borderRadius: 10, border: 0, background: '#8b6cff', color: '#fff', font: 'inherit', fontWeight: 700, cursor: 'pointer' }

type Kind = { kind: string; label: string; profileField: string }

/** 초대 수락·지원 공용 폼. 들어가기 전에 무엇을 보게 되고 무엇을 할 수 있는지 알리고 동의를 받는다. */
export function JoinForm(p: { mode: 'invite' | 'apply' | 'pick'; token?: string; slug: string; title: string; subtitle: string; ownerName: string | null; kinds: Kind[] }) {
  const t = useT()
  const [kind, setKind] = useState(p.kinds[0]?.kind ?? '')
  const [nickname, setNickname] = useState('')
  const [profile, setProfile] = useState('')
  const [agree, setAgree] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const k = p.kinds.find(x => x.kind === kind)
  const errors: Record<string, string> = {
    invite: t('초대 링크가 만료됐거나 없어요.'), self: t('내 삶에는 참여자로 들어갈 수 없어요.'), nickname: t('닉네임은 공백 없이 20자까지예요.'),
    full: t('이 역할의 자리가 다 찼어요.'), already: t('이미 이 삶에 들어가 있거나 대기 중이에요.'), no_life: t('지금 참여자를 받는 플레이어가 없어요. 잠시 뒤에 다시 해 주세요.'),
    kind: t('이 역할은 지원을 받지 않아요.'), rate_limited: t('잠시 뒤에 다시 해 주세요.'), adult: t('성인 월드는 본인인증 후 언베일을 켠 회원만 들어갈 수 있어요.'),
  }
  if (!p.kinds.length) return <div style={page}><div style={card}><b>{p.title}</b><div>{t('이 월드는 지금 참여자를 받지 않아요.')}</div><a href="/worldchat" style={{ color: '#c9b8ff' }}>{t('월드챗으로')}</a></div></div>
  return (
    <div style={page}>
      <form style={card} onSubmit={async e => {
        e.preventDefault(); if (!agree || busy) return
        setBusy(true); setError('')
        const r = await fetch('/api/worldchat', { method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify(p.mode === 'invite' ? { op: 'join', token: p.token, nickname, profile } : p.mode === 'pick' ? { op: 'pickJoin', token: p.token, nickname, profile } : { op: 'apply', slug: p.slug, kind, nickname, profile }) })
        const j = await r.json().catch(() => ({}))
        setBusy(false)
        if (j.ok) window.location.href = p.mode === 'pick' ? '/worldchat' : `/w/${p.slug}/p/${j.participantId}`
        else setError(errors[j.error] ?? j.error ?? 'error')
      }}>
        <div style={{ fontSize: 12, color: '#999' }}>{p.mode === 'invite' ? t('{name} 님의 초대', { name: p.ownerName ?? t('플레이어') }) : p.mode === 'pick' ? t('제작자 배치 초대') : t('참여자로 들어가기')}</div>
        <b style={{ fontSize: 20 }}>{p.title}</b>
        {p.subtitle && <div style={{ fontSize: 14, color: '#bbb' }}>{p.subtitle}</div>}
        {p.kinds.length > 1
          ? <select value={kind} onChange={e => setKind(e.target.value)} style={input}>{p.kinds.map(x => <option key={x.kind} value={x.kind}>{x.label}</option>)}</select>
          : <div>{t('역할')}: <b>{k?.label}</b></div>}
        <input required maxLength={20} placeholder={t('닉네임(다른 사람에게 보여요)')} value={nickname} onChange={e => setNickname(e.target.value)} style={input} />
        {k?.profileField && <input maxLength={120} placeholder={k.profileField} value={profile} onChange={e => setProfile(e.target.value)} style={input} />}
        <label style={{ display: 'flex', gap: 8, fontSize: 13, color: '#bbb', alignItems: 'flex-start' }}>
          <input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} style={{ marginTop: 3 }} />
          <span>{t('다른 유저의 삶에 들어가요. 닉네임과 내 행동이 그 플레이어에게 보이고, 워든이 드는 행동은 내 워든에서 빠져요. 플레이어는 언제든 나를 내보낼 수 있고, 나도 언제든 나갈 수 있어요.')}</span>
        </label>
        <button type="submit" disabled={!agree || busy} style={{ ...primary, opacity: agree ? 1 : .5 }}>{busy ? '…' : p.mode === 'invite' ? t('수락하고 들어가기') : p.mode === 'pick' ? t('배치 인원으로 등록') : t('지원하기')}</button>
        {error && <div style={{ color: '#f66', fontSize: 13 }}>{error}</div>}
      </form>
    </div>
  )
}

export function SeatWaiting({ participantId, title, text, canLeave, rejoinHref }: { participantId: string; title: string; text: string; canLeave: boolean; rejoinHref?: string }) {
  const t = useT()
  return (
    <div style={page}><div style={card}>
      <b style={{ fontSize: 20 }}>{title}</b><div>{text}</div>
      {canLeave && <button type="button" style={{ ...primary, background: '#333' }} onClick={async () => {
        await fetch('/api/worldchat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ op: 'leave', participantId }) })
        window.location.href = '/worldchat'
      }}>{t('그만두기')}</button>}
      {rejoinHref && <a href={rejoinHref} style={{ ...primary, textAlign: 'center', textDecoration: 'none' }}>{t('새 캐릭터로 다시 들어가기')}</a>}
      <a href="/worldchat" style={{ color: '#c9b8ff' }}>{t('월드챗으로')}</a>
    </div></div>
  )
}

/** 공유 세계 입장 — 닉네임 하나. 같은 세계의 모두에게 보인다는 것을 알리고 동의를 받는다. */
export function SharedJoin({ slug, title, subtitle, players, max }: { slug: string; title: string; subtitle: string; players: number; max: number }) {
  const t = useT()
  const [nickname, setNickname] = useState('')
  const [agree, setAgree] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return (
    <div style={page}>
      <form style={card} onSubmit={async e => {
        e.preventDefault(); if (!agree || busy) return
        setBusy(true); setError('')
        const r = await fetch('/api/worldchat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ op: 'sharedJoin', slug, nickname }) })
        const j = await r.json().catch(() => ({}))
        setBusy(false)
        if (j.ok) window.location.href = `/w/${slug}/p/${j.participantId}`
        else setError(j.error === 'nickname' ? t('닉네임은 공백 없이 20자까지예요.') : j.error === 'busy' ? t('잠시 뒤에 다시 해 주세요.') : j.error ?? 'error')
      }}>
        <div style={{ fontSize: 12, color: '#999' }}>{t('함께하는 세계')} · {t('지금 {n}명', { n: players })} · {t('인스턴스당 최대 {n}명', { n: max })}</div>
        <b style={{ fontSize: 20 }}>{title}</b>
        {subtitle && <div style={{ fontSize: 14, color: '#bbb' }}>{subtitle}</div>}
        <input required maxLength={20} placeholder={t('닉네임(다른 사람에게 보여요)')} value={nickname} onChange={e => setNickname(e.target.value)} style={input} />
        <label style={{ display: 'flex', gap: 8, fontSize: 13, color: '#bbb', alignItems: 'flex-start' }}>
          <input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} style={{ marginTop: 3 }} />
          <span>{t('여러 사람이 함께 사는 세계예요. 내 닉네임과 내가 한 말·행동이 같은 세계의 모두에게 보이고, 다른 사람의 행동도 세계를 바꿔요. 내 캐릭터가 끝나면 새 캐릭터로 다시 들어올 수 있어요.')}</span>
        </label>
        <button type="submit" disabled={!agree || busy} style={{ ...primary, opacity: agree ? 1 : .5 }}>{busy ? '…' : t('들어가기')}</button>
        {error && <div style={{ color: '#f66', fontSize: 13 }}>{error}</div>}
      </form>
    </div>
  )
}
