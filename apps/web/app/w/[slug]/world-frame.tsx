'use client'
import { useEffect, useMemo, useRef, useState } from 'react'

import { frameDoc } from '@/lib/worldchat/frame-doc'

type Msg = { miro: 1; id: number; type: 'send' | 'act' | 'history'; payload: Record<string, unknown> }

export function WorldFrame(p: { title: string; lifeId: string; initialState: unknown; ended: boolean; endReason: string | null; bundle: string }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [ended, setEnded] = useState(p.ended ? p.endReason ?? '' : null)
  const doc = useMemo(() => frameDoc(p.bundle, p.initialState), [p.bundle, p.initialState])

  useEffect(() => {
    const post = (m: object) => frame.current?.contentWindow?.postMessage({ miro: 1, ...m }, '*')
    const api = async (body: object) => {
      const r = await fetch('/api/worldchat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ lifeId: p.lifeId, ...body }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j.error ?? `http_${r.status}`)
      return j
    }
    let busy = false
    const onMessage = async (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return
      const m = e.data as Msg
      if (!m || m.miro !== 1 || typeof m.id !== 'number') return
      try {
        if (m.type === 'history') return post({ reply: m.id, value: (await api({ op: 'history', n: Number(m.payload?.n) || 30 })).turns })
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
          if (out.turn) post({ event: 'turn', value: out.turn })
          if (out.life === 'ended') setEnded('')
          post({ reply: m.id, value: { turn: out.turn, rejected: out.rejected } })
        } finally {
          busy = false
          if (m.type === 'send') post({ event: 'busy', value: false })
        }
      } catch (err) {
        post({ reply: m.id, error: (err as Error).message })
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [p.lifeId])

  return (
    <div style={{ position: 'fixed', inset: 0, background: '#000' }}>
      <iframe ref={frame} title={p.title} sandbox="allow-scripts" srcDoc={doc} style={{ border: 0, width: '100%', height: '100%' }} />
      {ended !== null && (
        <div style={{ position: 'fixed', left: 0, right: 0, bottom: 0, padding: 16, background: 'rgba(0,0,0,.85)', color: '#fff', textAlign: 'center' }}>
          이 삶은 끝났습니다{ended ? ` — ${ended}` : ''}. <a href="" style={{ color: '#c9b8ff' }}>새 삶 시작</a>
        </div>
      )}
    </div>
  )
}
