'use client'
import { useEffect, useRef, useState } from 'react'
import { frameDoc } from '@/lib/worldchat/frame-doc'
import { ParticipantsPanel } from './participants-panel'

type Msg = { miro: 1; id: number; type: 'send' | 'act' | 'history'; payload: Record<string, unknown> }
type Turn = { id: string; effects?: { url?: string | null }[] }

/** 제작자 화면을 띄우고 SDK 를 서버에 잇는다. 자리: 플레이어(lifeId) 또는 참여자(participantId). */
export function WorldFrame(p: { title: string; lifeId?: string; participantId?: string; initialState: unknown; ended: boolean; endReason: string | null; bundle: string; assets: Record<string, string>; hasJoinKinds?: boolean; restartHref?: string }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [ended, setEnded] = useState(p.ended ? p.endReason ?? '' : null)
  // 문서는 마운트 뒤에 만든다 — 그림 주소 CSP 에 이 사이트 출처(window.location)가 필요하다.
  const [doc, setDoc] = useState('')
  useEffect(() => setDoc(frameDoc(p.bundle, p.initialState, p.assets)), [p.bundle, p.initialState, p.assets])
  const seat = p.participantId ? { participantId: p.participantId } : { lifeId: p.lifeId }

  useEffect(() => {
    const post = (m: object) => frame.current?.contentWindow?.postMessage({ miro: 1, ...m }, '*')
    const api = async (body: object) => {
      const r = await fetch('/api/worldchat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...seat, ...body }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j.error ?? `http_${r.status}`)
      return j
    }
    let busy = false
    let lastTurn: string | undefined
    const seen = (t: Turn | null) => { if (t?.id) lastTurn = t.id; return t }
    // 그림 주소를 절대 주소로 — iframe 은 불투명 출처라 CSP 가 출처를 적어야 통과시킨다.
    const abs = (t: Turn | null) => t && ({ ...t, effects: (t.effects ?? []).map(e => (e.url && e.url.startsWith('/') ? { ...e, url: window.location.origin + e.url } : e)) })
    const onMessage = async (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return
      const m = e.data as Msg
      if (!m || m.miro !== 1 || typeof m.id !== 'number') return
      try {
        if (m.type === 'history') { const turns = (await api({ op: 'history', n: Number(m.payload?.n) || 30 })).turns as Turn[]; seen(turns.at(-1) ?? null); return post({ reply: m.id, value: turns.map(abs) }) }
        // send·act 는 사용자 클릭·키 입력 직후에만(iframe 안 입력도 부모의 userActivation 을 켠다). 페이지가 몰래 턴을 돌려 워든을 쓰지 못하게.
        const activation = (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation
        if (activation && !activation.isActive) return post({ reply: m.id, error: 'no_user_gesture' })
        if (busy) return post({ reply: m.id, error: 'busy' })
        busy = true
        const clientTurnId = crypto.randomUUID()
        if (m.type === 'send') post({ event: 'busy', value: true })
        try {
          const out = m.type === 'send'
            ? await api({ op: 'send', clientTurnId, text: String(m.payload?.text ?? '') })
            : await api({ op: 'act', clientTurnId, id: String(m.payload?.id ?? ''), args: m.payload?.args ?? {} })
          post({ event: 'state', value: out.state })
          if (out.turn) post({ event: 'turn', value: abs(seen(out.turn)) })
          if (out.life === 'ended') setEnded('')
          post({ reply: m.id, value: { turn: abs(out.turn), rejected: out.rejected } })
        } finally {
          busy = false
          if (m.type === 'send') post({ event: 'busy', value: false })
        }
      } catch (err) {
        post({ reply: m.id, error: (err as Error).message })
      }
    }
    // 다른 사람(참여자·플레이어·대역 AI·크론)이 바꾼 것 — 화면이 보일 때 20초마다.
    const timer = window.setInterval(async () => {
      if (document.hidden || busy || !lastTurn) return
      try {
        const out = await api({ op: 'sync', after: lastTurn })
        for (const t of out.turns as Turn[]) post({ event: 'turn', value: abs(seen(t)) })
        if (out.turns.length) post({ event: 'state', value: out.state })
        if (out.life === 'ended') setEnded('')
      } catch { /* 다음 번에 */ }
    }, 20_000)
    window.addEventListener('message', onMessage)
    return () => { window.removeEventListener('message', onMessage); window.clearInterval(timer) }
  }, [p.lifeId, p.participantId]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div style={{ position: 'fixed', inset: 0, background: '#000' }}>
      {doc && <iframe ref={frame} title={p.title} sandbox="allow-scripts" srcDoc={doc} style={{ border: 0, width: '100%', height: '100%' }} />}
      {(p.hasJoinKinds || p.participantId) && <ParticipantsPanel lifeId={p.lifeId} participantId={p.participantId} />}
      {ended !== null && (
        <div style={{ position: 'fixed', left: 0, right: 0, bottom: 0, padding: 16, background: 'rgba(0,0,0,.85)', color: '#fff', textAlign: 'center' }}>
          이 삶은 끝났습니다{ended ? ` — ${ended}` : ''}. {!p.participantId ? <a href="" style={{ color: '#c9b8ff' }}>새 삶 시작</a> : p.restartHref ? <a href={p.restartHref} style={{ color: '#c9b8ff' }}>새 캐릭터로 다시</a> : null}
        </div>
      )}
    </div>
  )
}
