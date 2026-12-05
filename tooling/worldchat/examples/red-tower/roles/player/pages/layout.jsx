// 플레이어 화면: 위 상태줄 + 가운데 이야기 + 아래 입력.
// miro 는 미로가 iframe 에 넣어 주는 SDK(전역). import 하지 않는다.
import { useEffect, useRef, useState } from 'react'

const STAT = { str: '힘', agi: '민첩', wit: '기지' }
const PLACES = ['광장', '약국', '지하상가', '탑 입구']

export default function Layout() {
  const [s, setS] = useState(miro.state)
  const [log, setLog] = useState([])
  const [text, setText] = useState('')
  const end = useRef(null)

  useEffect(() => {
    miro.history(30).then(setLog)
    const off1 = miro.on('state', setS)
    const off2 = miro.on('turn', (t) => setLog((l) => [...l, t]))
    return () => { off1(); off2() }
  }, [])
  useEffect(() => end.current?.scrollIntoView({ behavior: 'smooth' }), [log])

  const { world: w, player: p } = s
  const left = Math.max(0, w.trial_deadline - w.clock)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', background: '#120808', color: '#f3e9e9', fontFamily: 'system-ui' }}>
      <header style={{ padding: 12, borderBottom: '1px solid #3a1414', fontSize: 13 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <b>{w.floor}층 · {w.location}</b>
          <span>HP {p.hp} · 식량 {p.food} · 조각 {p.shards}</span>
        </div>
        <div style={{ height: 4, background: '#3a1414', marginTop: 6 }}>
          <div style={{ width: `${p.hp}%`, height: '100%', background: '#d33' }} />
        </div>
        {w.trial !== 'none' && <div style={{ marginTop: 6, color: '#ff8a8a' }}>[탑] 시험 진행 중 · 남은 시간 {left}시간</div>}
        <div style={{ marginTop: 6, opacity: 0.8 }}>
          {Object.entries(p.stats).map(([k, v]) => `${STAT[k]} ${v}`).join(' · ')}
          {p.skills.length > 0 && ` · 능력: ${p.skills.join(', ')}`}
        </div>
      </header>

      <main style={{ flex: 1, overflowY: 'auto', padding: 12, lineHeight: 1.7 }}>
        {log.map((t) => (
          <div key={t.id} style={{ marginBottom: 16 }}>
            {t.input && <div style={{ opacity: 0.6 }}>▶ {t.input}</div>}
            <div style={{ whiteSpace: 'pre-wrap' }}>{t.text}</div>
            {t.effects?.filter((e) => e.var === 'world.events').map((e, i) => (
              <div key={i} style={{ fontSize: 12, color: '#ff8a8a' }}>· {e.value}</div>
            ))}
          </div>
        ))}
        <div ref={end} />
      </main>

      <footer style={{ padding: 12, borderTop: '1px solid #3a1414' }}>
        <div style={{ display: 'flex', gap: 6, overflowX: 'auto', marginBottom: 8 }}>
          {PLACES.filter((x) => x !== w.location).map((x) => (
            <button key={x} onClick={() => miro.act('move', { to: x })}>→ {x}</button>
          ))}
          {p.food > 0 && <button onClick={() => miro.act('eat', {})}>먹기</button>}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) { miro.send(text); setText('') } }} style={{ display: 'flex', gap: 6 }}>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="무엇을 할까?" style={{ flex: 1, padding: 10 }} />
          <button>보내기</button>
        </form>
      </footer>
    </div>
  )
}
