// 관찰자 화면: 플레이어 요약 + 개입 버튼. 대화 원문은 보지 않는다(role.json sees 에 없음).
import { useEffect, useState } from 'react'

const SKILLS = ['불씨', '어둠 속 눈', '질긴 몸', '거짓말 감지']
const STAT = { str: '힘', agi: '민첩', wit: '기지' }

export default function Watcher() {
  const [s, setS] = useState(miro.state)
  const [omen, setOmen] = useState('')
  useEffect(() => miro.on('state', setS), [])

  const { world: w, player: p, participant: me } = s
  const act = (id, args) => miro.act(id, args).catch((e) => alert(e.reason))

  return (
    <div style={{ padding: 16, background: '#0b0b14', color: '#e8e8ff', minHeight: '100vh', fontFamily: 'system-ui' }}>
      <h2 style={{ margin: 0 }}>하늘 너머에서</h2>
      <p style={{ opacity: 0.7 }}>당신이 지켜보는 생존자 · 지금까지 개입 {me.given}번</p>

      <section style={{ border: '1px solid #2a2a44', padding: 12, borderRadius: 8 }}>
        <div>{w.floor}층 · HP {p.hp} · {w.trial === 'none' ? '시험 없음' : `시험 중: ${w.trial}`}</div>
        <div>{Object.entries(p.stats).map(([k, v]) => `${STAT[k]} ${v}`).join(' · ')}</div>
        <div>균형 {w.balance} / 100</div>
        <ul style={{ fontSize: 13, opacity: 0.8 }}>{w.events.slice(-5).map((e, i) => <li key={i}>{e}</li>)}</ul>
      </section>

      <h3>능력 내리기 (300 워든, 균형 -20)</h3>
      {SKILLS.filter((k) => !p.skills.includes(k)).map((k) => (
        <button key={k} disabled={w.balance < 20} onClick={() => act('grant_skill', { skill: k })}>{k}</button>
      ))}

      <h3>능력치 올리기 (100 워든, 균형 -5)</h3>
      {Object.keys(STAT).map((k) => (
        <button key={k} disabled={w.balance < 5} onClick={() => act('boost_stat', { stat: k })}>{STAT[k]} +1</button>
      ))}

      <h3>하늘에 글 띄우기</h3>
      <input value={omen} maxLength={60} onChange={(e) => setOmen(e.target.value)} />
      <button onClick={() => { act('send_omen', { text: omen }); setOmen('') }}>띄우기</button>
    </div>
  )
}
