'use client'
import { useEffect, useMemo, useRef, useState } from 'react'

// iframe 안의 window.miro. 부모와 postMessage 로만 말한다(sandbox, same-origin 없음 → 미로 쿠키·세션에 못 닿는다).
const SDK = `(()=>{let seq=0;const wait=new Map();const subs={state:new Set(),turn:new Set(),busy:new Set()};
const call=(type,payload)=>new Promise((res,rej)=>{const id=++seq;wait.set(id,{res,rej});parent.postMessage({miro:1,id,type,payload},'*')});
addEventListener('message',e=>{if(e.source!==parent)return;const m=e.data;if(!m||!m.miro)return;
if(m.reply){const w=wait.get(m.reply);if(!w)return;wait.delete(m.reply);m.error?w.rej(Object.assign(new Error(m.error),{reason:m.error})):w.res(m.value);return}
if(m.event==='state')window.miro.state=m.value;(subs[m.event]||new Set()).forEach(f=>{try{f(m.value)}catch(err){console.error(err)}})});
window.miro={state:__INIT__,on(ev,fn){if(!subs[ev])subs[ev]=new Set();subs[ev].add(fn);return()=>subs[ev].delete(fn)},
history:n=>call('history',{n:n||30}),send:t=>call('send',{text:String(t)}),act:(id,args)=>call('act',{id,args:args||{}}),asset:()=>''};})();`

const safe = (s: string) => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--')

function srcdoc(bundle: string, state: unknown) {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'">
<style>html,body,#root{margin:0;height:100%}</style></head><body><div id="root"></div>
<script>${safe(SDK.replace('__INIT__', JSON.stringify(state).replace(/</g, '\\u003c')))}</script>
<script>${safe(bundle)}</script></body></html>`
}

type Msg = { miro: 1; id: number; type: 'send' | 'act' | 'history'; payload: Record<string, unknown> }

export function WorldFrame(p: { title: string; lifeId: string; initialState: unknown; ended: boolean; endReason: string | null; bundle: string }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [ended, setEnded] = useState(p.ended ? p.endReason ?? '' : null)
  const doc = useMemo(() => srcdoc(p.bundle, p.initialState), [p.bundle, p.initialState])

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
