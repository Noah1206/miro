import Link from 'next/link'
import { redirect } from 'next/navigation'
import { currentAdmin } from '@/lib/auth'
import { pageName } from '@/lib/live'
import { people } from '@/lib/retention'
import { actives, cohorts, dayN, dropDepth, monthly, shift, stateOf, STATES, trend } from '@/lib/retention-math'
import { kstDate } from '@/lib/visitors'

export const dynamic = 'force-dynamic'

const C = { mau: '#D85C79', wau: '#6E9BF5', dau: '#3fae6a', warn: '#d9a441', down: '#e0655a' }
const STATE_COLOR = [C.dau, C.warn, '#a07cf0', C.down, '#55555c']
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0)
const rate = (a: number, b: number) => (b ? `${pct(a, b)}%` : '—')
const SMALL = 10   // 모수가 이보다 적으면 한두 명에 비율이 크게 흔들린다 — 흐리게
const muted = { color: 'var(--muted)' } as const, hint = { ...muted, fontSize: 12, margin: '4px 0 12px' } as const

function Kpi({ label, value, note }: { label: string; value: string; note: React.ReactNode }) {
  return <div style={{ padding: '14px 16px', borderRight: '1px solid var(--border)', borderBottom: '1px solid var(--border)' }}>
    <div style={{ ...muted, fontSize: 12 }}>{label}</div>
    <div style={{ fontSize: 28, fontWeight: 600, lineHeight: 1.3, fontVariantNumeric: 'tabular-nums' }}>{value}</div>
    <div style={{ ...muted, fontSize: 12 }}>{note}</div>
  </div>
}

function Trend({ rows }: { rows: { d: string; dau: number; wau: number; mau: number }[] }) {
  const W = 1000, H = 240, L = 36, B = 24, T = 10, top = Math.ceil(Math.max(4, ...rows.map(r => r.mau)) / 4) * 4
  const x = (i: number) => L + (i / (rows.length - 1)) * (W - L - 10), y = (v: number) => T + (1 - v / top) * (H - T - B)
  const lines = [['mau', 'MAU (30일)'], ['wau', 'WAU (7일)'], ['dau', 'DAU (하루)']] as const
  return <div>
    <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 12, ...muted, marginBottom: 6 }}>{lines.map(([k, name]) =>
      <span key={k}><i style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 2, background: C[k], marginRight: 6 }} />{name}</span>)}</div>
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label="최근 90일 DAU·WAU·MAU">
      {[0, 1, 2, 3, 4].map(i => <g key={i}><line x1={L} x2={W - 10} y1={y((top / 4) * i)} y2={y((top / 4) * i)} stroke="var(--border)" />
        <text x={L - 8} y={y((top / 4) * i) + 4} textAnchor="end" fontSize="11" fill="var(--muted)">{(top / 4) * i}</text></g>)}
      {rows.map((r, i) => i % 13 === 0 && <text key={r.d} x={x(i)} y={H - 6} textAnchor="middle" fontSize="11" fill="var(--muted)">{r.d.slice(5).replace('-', '/')}</text>)}
      {lines.map(([k]) => <polyline key={k} fill="none" stroke={C[k]} strokeWidth={k === 'mau' ? 2.5 : 1.5} strokeLinejoin="round" points={rows.map((r, i) => `${x(i)},${y(r[k])}`).join(' ')} />)}
      {rows.map((r, i) => <rect key={r.d} x={x(i) - 5} y={T} width="10" height={H - T - B} fill="transparent"><title>{`${r.d} · MAU ${r.mau} · WAU ${r.wau} · DAU ${r.dau}`}</title></rect>)}
    </svg>
  </div>
}

function Bars({ rows }: { rows: { k: string; n: number; color?: string }[] }) {
  const total = rows.reduce((a, r) => a + r.n, 0)
  if (!total) return <p style={muted}>아직 해당하는 회원이 없어요.</p>
  return <div style={{ display: 'grid', gap: 10 }}>{rows.map(r => <div key={r.k} style={{ display: 'grid', gridTemplateColumns: 'minmax(110px, 170px) 1fr 90px', gap: 10, alignItems: 'center', fontSize: 13 }}>
    <span>{r.k}</span>
    <div style={{ height: 12, background: 'var(--elevated)', borderRadius: 6 }}><div style={{ height: 12, width: `${pct(r.n, total)}%`, background: r.color ?? C.mau, borderRadius: 6 }} /></div>
    <span style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{r.n}명 <span style={muted}>{rate(r.n, total)}</span></span>
  </div>)}</div>
}

/** 12/31 사용자: MAU 와 유저 이탈·리텐션을 한 화면에서. 운영자·비회원·탈퇴 계정은 뺀다. 날짜는 한국 시간. */
export default async function RetentionPage({ searchParams }: { searchParams: Promise<{ b?: string }> }) {
  if (!await currentAdmin()) redirect('/login')
  const talk = (await searchParams).b === 'talk', did = talk ? '대화한' : '들어온'
  const { people: list, left, pages } = await people(talk ? 'talk' : 'visit')
  const today = kstDate(Date.now()), month = shift(today, -30)
  const mau = actives(list, today, 30), mauBefore = actives(list, month, 30), wau = actives(list, today, 7), dau = actives(list, today, 1)
  const rows = trend(list, today, 90), avgDau = rows.slice(-30).reduce((a, r) => a + r.dau, 0) / 30
  const joined = list.filter(p => p.joined > month).length, joinedBefore = list.filter(p => p.joined > shift(month, -30) && p.joined <= month).length
  const days = dayN(list, today), months = monthly(list, today), closed = months.find(m => !m.open && m.last)
  const states = STATES.map((k, i) => ({ k, n: list.filter(p => stateOf(p, today) === i).length, color: STATE_COLOR[i] }))
  // 다시 부를 만한 사람 — 8일 넘게 안 왔고 5턴 이상 대화한 회원, 많이 대화한 순.
  const lost = list.filter(p => [1, 2, 3].includes(stateOf(p, today)) && p.turns >= 5).sort((a, b) => b.turns - a.turns).slice(0, 15)
  const tab = (on: boolean) => ({ padding: '8px 14px', borderRadius: 8, border: '1px solid var(--border)', background: on ? 'var(--accent)' : 'var(--elevated)', color: '#fff', fontSize: 13 })
  return <>
    <h1 style={{ marginBottom: 4 }}>MAU · 리텐션 · 이탈</h1>
    <p style={hint}>회원 {list.length}명 기준 · 운영자, 비회원, 탈퇴 {left}명은 빼고 셉니다 · 한국 시간</p>
    <nav aria-label="활동 기준" style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
      <Link href="/retention" aria-current={!talk ? 'page' : undefined} style={tab(!talk)}>들어온 사람</Link><Link href="/retention?b=talk" aria-current={talk ? 'page' : undefined} style={tab(talk)}>대화한 사람</Link></nav>

    <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', borderTop: '1px solid var(--border)', borderLeft: '1px solid var(--border)' }}>
      <Kpi label="MAU · 최근 30일" value={`${mau}명`} note={mauBefore ? `그 전 30일 ${mauBefore}명 (${mau >= mauBefore ? '+' : ''}${pct(mau - mauBefore, mauBefore)}%)` : '그 전 기록 없음'} />
      <Kpi label="WAU · 최근 7일" value={`${wau}명`} note={`그 전 7일 ${actives(list, shift(today, -7), 7)}명`} />
      <Kpi label="DAU · 오늘" value={`${dau}명`} note={`어제 ${actives(list, shift(today, -1), 1)}명 · 30일 평균 ${avgDau.toFixed(1)}명`} />
      <Kpi label="끈끈함 · 평균 DAU ÷ MAU" value={mau ? `${pct(avgDau, mau)}%` : '—'} note={mau ? `한 사람이 한 달에 약 ${((avgDau / mau) * 30).toFixed(1)}일` : '활동 없음'} />
      <Kpi label="새 회원 · 최근 30일" value={`${joined}명`} note={`그 전 30일 ${joinedBefore}명`} />
      <Kpi label={closed ? `이탈률 · ${Number(closed.m.slice(5))}월` : '이탈률'} value={closed ? rate(closed.lost, closed.last) : '—'} note={closed ? `전달 ${closed.last}명 중 ${closed.lost}명이 안 옴` : '끝난 달이 두 달 쌓이면 나와요'} />
    </section>

    <h2>90일 흐름</h2>
    <Trend rows={rows} />

    <h2>가입하고 며칠 뒤에 다시 왔나</h2>
    <p style={hint}>그날이 다 지난 회원만 셉니다. &lsquo;그 뒤로 한 번이라도&rsquo;는 사람이 적을 때 덜 흔들려요. 회원이 {SMALL}명보다 적으면 흐리게 보여요.</p>
    <table><thead><tr><th>가입 후</th><th>센 회원</th><th>바로 그날 {did} 사람</th><th>그 뒤로 한 번이라도 {did} 사람</th><th style={{ width: '30%' }} /></tr></thead>
      <tbody>{days.map(d => <tr key={d.n} style={{ opacity: d.base < SMALL ? 0.5 : 1 }}><td>{d.n}일 뒤 (D{d.n})</td><td>{d.base}명</td><td>{rate(d.exact, d.base)} <span style={muted}>{d.exact}명</span></td><td><strong>{rate(d.after, d.base)}</strong> <span style={muted}>{d.after}명</span></td>
        <td><div style={{ height: 12, background: 'var(--elevated)', borderRadius: 6 }}><div style={{ height: 12, width: `${pct(d.after, d.base)}%`, background: C.mau, borderRadius: 6 }} /></div></td></tr>)}</tbody></table>

    <h2>가입한 주별 리텐션</h2>
    <p style={hint}>같은 주에 가입한 회원이 몇 주째까지 {talk ? '대화했는지' : '들어왔는지'} 봅니다. 1주차는 가입한 날부터 7일. 빈칸은 아직 끝나지 않은 주예요.</p>
    <div style={{ overflowX: 'auto' }}><table><thead><tr><th style={{ whiteSpace: 'nowrap' }}>가입한 주</th><th>회원</th>{Array.from({ length: 8 }, (_, i) => <th key={i} style={{ textAlign: 'center' }}>{i + 1}주차</th>)}</tr></thead>
      <tbody>{cohorts(list, today).slice(0, 16).map(c => <tr key={c.week}><td style={{ whiteSpace: 'nowrap' }}>{c.week.slice(5).replace('-', '/')} ~ {shift(c.week, 6).slice(5).replace('-', '/')}</td><td>{c.size}</td>
        {c.cells.map((v, i) => <td key={i} title={v === null ? '진행 중' : `${c.size}명 중 ${v}명`} style={{ textAlign: 'center', fontVariantNumeric: 'tabular-nums', background: v ? `rgba(216,92,121,${0.12 + (v / c.size) * 0.7})` : undefined, opacity: c.size < SMALL ? 0.6 : 1 }}>{v === null ? '' : rate(v, c.size)}</td>)}</tr>)}</tbody></table></div>

    <h2>달마다 들어오고 나간 사람</h2>
    <p style={hint}>이탈 = 전달에 {did} 사람 중 그 달에 한 번도 안 온 사람. 이번 달은 아직 끝나지 않아 줄어들 수 있어요.{!talk && ' 방문 기록은 11월 8일부터라 그 전 달은 대화한 사람만 잡혀요.'}</p>
    <table><thead><tr><th>달</th><th>MAU</th><th>처음 온 사람</th><th>이어서 온 사람</th><th>돌아온 사람</th><th>이탈</th><th>이탈률</th></tr></thead>
      <tbody>{months.map(m => <tr key={m.m}><td>{m.m.replace('-', '년 ')}월{m.open && <span style={muted}> (진행 중)</span>}</td><td><strong>{m.mau}</strong></td><td>{m.fresh}</td><td>{m.kept}</td><td>{m.back}</td><td>{m.last ? m.lost : '—'}</td><td style={{ color: m.last && !m.open ? C.down : undefined }}>{rate(m.lost, m.last)}</td></tr>)}</tbody></table>

    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))', gap: '0 40px' }}>
      <section><h2>지금 회원 상태</h2><p style={hint}>마지막으로 {did} 날부터 며칠이 지났나</p><Bars rows={states} /></section>
      <section><h2>몇 턴에서 멈췄나</h2><p style={hint}>14일 넘게 안 {talk ? '대화한' : '온'} 회원이 지금까지 나눈 대화 턴 수</p><Bars rows={dropDepth(list, today).map(d => ({ ...d, color: C.down }))} /></section>
    </div>

    <h2>떠난 회원이 마지막으로 본 화면</h2>
    <p style={hint}>14일 넘게 안 들어온 회원 기준</p>
    <Bars rows={pages.map(p => ({ k: pageName(p.path), n: p.n, color: C.wau }))} />

    <h2>다시 부를 만한 회원</h2>
    <p style={hint}>5턴 이상 대화했는데 8일 넘게 안 {talk ? '대화한' : '온'} 회원 — 많이 대화한 순</p>
    {lost.length ? <table><thead><tr><th>회원</th><th>대화</th><th>마지막</th><th>상태</th></tr></thead><tbody>{lost.map(p => <tr key={p.id}><td><Link href={`/live/u/${p.id}`} style={{ textDecoration: 'underline' }}>{p.name || '이름 없음'}</Link></td><td>{p.turns}턴</td><td>{p.days.at(-1)}</td><td style={{ color: STATE_COLOR[stateOf(p, today)] }}>{STATES[stateOf(p, today)]}</td></tr>)}</tbody></table> : <p style={muted}>아직 해당하는 회원이 없어요.</p>}
  </>
}
