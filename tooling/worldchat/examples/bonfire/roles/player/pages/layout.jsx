// 모닥불 광장: 불 세기·내 장작·체온 + 모두가 보는 기록 + 입력.
import { useEffect, useState } from 'react'

export default function Layout() {
  const [s, setS] = useState(miro.state)
  const [log, setLog] = useState([])
  const [text, setText] = useState('')
  useEffect(() => {
    miro.history(40).then(setLog)
    const a = miro.on('state', setS), b = miro.on('turn', t => setLog(l => [...l, t]))
    return () => { a(); b() }
  }, [])
  const { world: w, player: p, global: g } = s
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', background: '#0c0f14', color: '#f1e7d8', fontFamily: 'system-ui' }}>
      <header style={{ padding: 12, borderBottom: '1px solid #2a2218' }}>
        <b>모닥불 {w.fire}</b> · 장작 {p.wood} · 체온 {p.warmth}
        <div style={{ height: 6, background: '#2a2218', marginTop: 6 }}><div style={{ width: `${w.fire}%`, height: '100%', background: '#ff8a3d' }} /></div>
        <div style={{ fontSize: 12, opacity: .7, marginTop: 4 }}>모든 광장에서 넣은 장작 {g.total_fed}</div>
      </header>
      <main style={{ flex: 1, overflowY: 'auto', padding: 12, lineHeight: 1.7 }}>
        {log.map(t => <div key={t.id} style={{ marginBottom: 12 }}>{t.input && <div style={{ opacity: .6 }}>{t.input}</div>}<div style={{ whiteSpace: 'pre-wrap' }}>{t.text}</div></div>)}
      </main>
      <footer style={{ padding: 12, borderTop: '1px solid #2a2218', display: 'grid', gap: 8 }}>
        <div style={{ display: 'flex', gap: 6 }}>
          <button onClick={() => miro.act('gather', {})}>장작 줍기</button>
          <button disabled={p.wood < 1} onClick={() => miro.act('feed', {}).catch(e => alert(e.reason))}>불에 넣기</button>
        </div>
        <form onSubmit={e => { e.preventDefault(); if (text.trim()) { miro.send(text); setText('') } }} style={{ display: 'flex', gap: 6 }}>
          <input value={text} onChange={e => setText(e.target.value)} placeholder="광장의 사람들에게…" style={{ flex: 1, padding: 10 }} />
          <button>말하기</button>
        </form>
      </footer>
    </div>
  )
}
