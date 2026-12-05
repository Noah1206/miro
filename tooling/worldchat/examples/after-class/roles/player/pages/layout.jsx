// 최소 화면: 하트 게이지 + 이야기 + 입력. 붉은 탑과 SDK 는 같고, 의미만 다르다.
import { useEffect, useState } from 'react'

export default function Layout() {
  const [s, setS] = useState(miro.state)
  const [log, setLog] = useState([])
  const [text, setText] = useState('')
  useEffect(() => {
    miro.history(30).then(setLog)
    const a = miro.on('state', setS)
    const b = miro.on('turn', (t) => setLog((l) => [...l, t]))
    return () => { a(); b() }
  }, [])

  const { world: w, player: p } = s
  const heart = s.character['han-yuna'].affection

  return (
    <div style={{ padding: 12, fontFamily: 'system-ui', background: '#fff7fa', minHeight: '100vh' }}>
      <div>{w.day}일째 {w.hour}시 · {w.place} · 용돈 {p.money}원 · ♥ {heart}</div>
      <div style={{ margin: '12px 0', lineHeight: 1.7 }}>
        {log.map((t) => <p key={t.id} style={{ whiteSpace: 'pre-wrap' }}>{t.text}</p>)}
      </div>
      {w.place === '매점' && ['딸기우유', '초코바', '머리끈'].map((g) => (
        <button key={g} onClick={() => miro.act('buy_gift', { item: g })}>{g} 사기</button>
      ))}
      <form onSubmit={(e) => { e.preventDefault(); miro.send(text); setText('') }}>
        <input value={text} onChange={(e) => setText(e.target.value)} />
        <button>보내기</button>
      </form>
    </div>
  )
}
