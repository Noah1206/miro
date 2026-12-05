'use client'
import { useCallback, useEffect, useState } from 'react'
import { useT } from '@/lib/i18n/client'

type Kind = { kind: string; label: string; max: number; recruit: string[] }
type Person = { id: string; kind: string; nickname: string; profile: string; status: 'pending' | 'active'; via: string }
type Panel = { open: boolean; autoAccept: boolean; kinds: Kind[]; people: Person[] }

const fab: React.CSSProperties = { position: 'fixed', top: 'calc(env(safe-area-inset-top) + 10px)', right: 10, zIndex: 5, padding: '6px 12px', borderRadius: 999, border: '1px solid rgba(255,255,255,.25)', background: 'rgba(0,0,0,.6)', color: '#fff', font: 'inherit', fontSize: 13, fontWeight: 700, cursor: 'pointer', backdropFilter: 'blur(6px)' }
const sheet: React.CSSProperties = { position: 'fixed', top: 0, right: 0, bottom: 0, width: 'min(360px, 100%)', zIndex: 6, background: '#111', color: '#eee', padding: 16, overflowY: 'auto', boxShadow: '-8px 0 24px rgba(0,0,0,.5)', display: 'grid', alignContent: 'start', gap: 14 }
const btn: React.CSSProperties = { padding: '6px 10px', borderRadius: 8, border: '1px solid #444', background: '#1c1c1c', color: '#eee', font: 'inherit', fontSize: 13, cursor: 'pointer' }

/** 월드 화면 위의 작은 '참여자' 버튼(제작자 화면 밖, 미로가 그린다). 플레이어: 허용·자동 수락·초대 링크·수락/내보내기. 참여자: 나가기. */
export function ParticipantsPanel({ lifeId, participantId }: { lifeId?: string; participantId?: string }) {
  const t = useT()
  const [show, setShow] = useState(false)
  const [panel, setPanel] = useState<Panel | null>(null)
  const [link, setLink] = useState<string | null>(null)
  const [msg, setMsg] = useState('')
  const api = (body: object) => fetch('/api/worldchat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json().catch(() => ({})))
  const load = useCallback(async () => { if (lifeId) { const j = await api({ op: 'panel', lifeId }); if (j.kinds) setPanel(j) } }, [lifeId])
  useEffect(() => { void load() }, [load])
  useEffect(() => { if (!show || !lifeId) return; const id = window.setInterval(load, 20_000); return () => window.clearInterval(id) }, [show, lifeId, load])

  if (participantId) return (
    <button type="button" style={fab} onClick={async () => { if (!window.confirm(t('이 월드에서 나갈까요? 내 자리의 기록은 사라져요.'))) return; await api({ op: 'leave', participantId }); window.location.href = '/worldchat' }}>{t('나가기')}</button>
  )
  if (!panel || !panel.kinds.length) return null
  const pending = panel.people.filter(p => p.status === 'pending').length
  const set = async (o: { open?: boolean; autoAccept?: boolean }) => { await api({ op: 'options', lifeId, ...o }); await load() }
  const label = (k: string) => panel.kinds.find(x => x.kind === k)?.label ?? k

  return <>
    <button type="button" style={fab} onClick={() => setShow(s => !s)}>{t('참여자')} {panel.people.filter(p => p.status === 'active').length}{pending ? ` · ${t('대기 {n}', { n: pending })}` : ''}</button>
    {show && (
      <div style={sheet}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><b>{t('참여자')}</b><button type="button" style={btn} onClick={() => setShow(false)}>{t('닫기')}</button></div>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}><input type="checkbox" checked={panel.open} onChange={e => set({ open: e.target.checked })} />{t('다른 유저의 참여 허용(지원 받기)')}</label>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14, opacity: panel.open ? 1 : .5 }}><input type="checkbox" disabled={!panel.open} checked={panel.autoAccept} onChange={e => set({ autoAccept: e.target.checked })} />{t('자동 매칭은 묻지 않고 받기')}</label>
        <div style={{ fontSize: 12, color: '#999' }}>{t('참여자는 이 삶의 변수 일부를 보고 정해진 행동을 할 수 있어요. 언제든 내보낼 수 있어요.')}</div>

        <section style={{ display: 'grid', gap: 6 }}>
          <b style={{ fontSize: 14 }}>{t('친구 초대')}</b>
          {panel.kinds.map(k => (
            <button key={k.kind} type="button" style={btn} onClick={async () => {
              const j = await api({ op: 'invite', lifeId, kind: k.kind })
              if (!j.url) { setMsg(j.error ?? 'error'); return }
              const full = window.location.origin + j.url
              setLink(full); await navigator.clipboard?.writeText(full).catch(() => {})
            }}>{t('{kind} 초대 링크 만들기', { kind: k.label })} ({t('최대 {n}명', { n: k.max })})</button>
          ))}
          {link && <div style={{ fontSize: 12, wordBreak: 'break-all', background: '#1c1c1c', padding: 8, borderRadius: 8 }}>{t('복사했어요(7일 동안 유효)')}: {link}</div>}
        </section>

        <section style={{ display: 'grid', gap: 8 }}>
          {panel.people.length === 0 && <div style={{ fontSize: 13, color: '#999' }}>{t('아직 참여자가 없어요.')}</div>}
          {panel.people.map(p => (
            <div key={p.id} style={{ background: '#1a1a1a', padding: 10, borderRadius: 10, display: 'grid', gap: 6 }}>
              <div><b>{p.nickname}</b> · {label(p.kind)} {p.status === 'pending' && <span style={{ color: '#f5c46b' }}>· {t('수락 대기')}</span>}</div>
              {p.profile && <div style={{ fontSize: 12, color: '#aaa' }}>{p.profile}</div>}
              <div style={{ display: 'flex', gap: 6 }}>
                {p.status === 'pending'
                  ? <><button type="button" style={btn} onClick={async () => { await api({ op: 'decide', participantId: p.id, action: 'accept' }); await load() }}>{t('수락')}</button>
                    <button type="button" style={btn} onClick={async () => { await api({ op: 'decide', participantId: p.id, action: 'decline' }); await load() }}>{t('거절')}</button></>
                  : <button type="button" style={btn} onClick={async () => { await api({ op: 'decide', participantId: p.id, action: 'kick' }); await load() }}>{t('내보내기')}</button>}
              </div>
            </div>
          ))}
        </section>
        {msg && <div style={{ color: '#f66', fontSize: 13 }}>{msg}</div>}
      </div>
    )}
  </>
}
