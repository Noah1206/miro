import Link from 'next/link'
import { redirect } from 'next/navigation'
import { currentAdmin } from '@/lib/auth'
import { fetchPresence, opsIds, pageName } from '@/lib/live'
import { buckets, kstDate, periodOf, previous, stats, type Period, type Stats } from '@/lib/visitors'

export const dynamic = 'force-dynamic'

const TABS = [['overview', '방문자 분석'], ['sources', '유입 경로 분석'], ['pages', '페이지 분석'], ['env', '방문자 환경 분석']] as const
const PERIODS = [['today', '오늘'], ['yesterday', '어제'], ['7', '최근 7일'], ['30', '최근 30일'], ['90', '최근 90일']] as const
const C = { a: '#D85C79', b: '#6E9BF5', up: '#3fae6a', down: '#e0655a' }
const n = (v: number) => Math.round(v).toLocaleString('ko-KR')
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0)
const time = (sec: number) => (sec >= 60 ? `${Math.floor(sec / 60)}분 ${Math.round(sec % 60)}초` : `${Math.round(sec)}초`)

/** 이전 같은 길이 기간 대비 증감. good = 오르는 게 좋은 지표인지(이탈률은 반대). */
function Delta({ now, prev, good = true }: { now: number; prev: number; good?: boolean }) {
  if (!prev) return <span style={{ color: 'var(--muted)', fontSize: 12 }}>이전 기간 기록 없음</span>
  const d = Math.round(((now - prev) / prev) * 1000) / 10
  return <span style={{ color: d === 0 ? 'var(--muted)' : (d > 0) === good ? C.up : C.down, fontSize: 12 }}>{d > 0 ? '▲' : d < 0 ? '▼' : '—'} {Math.abs(d)}% <span style={{ color: 'var(--muted)' }}>이전 기간 대비</span></span>
}

function Kpi({ label, value, children }: { label: string; value: string; children?: React.ReactNode }) {
  return <div style={{ padding: '14px 16px', borderRight: '1px solid var(--border)', borderBottom: '1px solid var(--border)' }}>
    <div style={{ color: 'var(--muted)', fontSize: 12 }}>{label}</div>
    <div style={{ fontSize: 26, fontWeight: 600, lineHeight: 1.3, fontVariantNumeric: 'tabular-nums' }}>{value}</div>
    {children}
  </div>
}

/** 선 그래프(서버에서 그리는 SVG) — 점에 마우스를 올리면 값이 보인다. */
function Lines({ labels, series }: { labels: string[]; series: { name: string; color: string; values: number[] }[] }) {
  const W = 800, H = 220, L = 44, B = 24, T = 10, max = Math.max(4, ...series.flatMap(s => s.values))
  const top = Math.ceil(max / 4) * 4, x = (i: number) => L + (labels.length > 1 ? (i / (labels.length - 1)) * (W - L - 10) : (W - L) / 2), y = (v: number) => T + (1 - v / top) * (H - T - B)
  const every = Math.ceil(labels.length / 8)
  return <div>
    <div style={{ display: 'flex', gap: 16, fontSize: 12, color: 'var(--muted)', marginBottom: 6 }}>
      {series.map(s => <span key={s.name}><i style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 2, background: s.color, marginRight: 6 }} />{s.name}</span>)}
    </div>
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label={series.map(s => s.name).join(' · ')}>
      {[0, 1, 2, 3, 4].map(i => <g key={i}>
        <line x1={L} x2={W - 10} y1={y((top / 4) * i)} y2={y((top / 4) * i)} stroke="var(--border)" strokeWidth="1" />
        <text x={L - 8} y={y((top / 4) * i) + 4} textAnchor="end" fontSize="11" fill="var(--muted)">{n((top / 4) * i)}</text>
      </g>)}
      {labels.map((l, i) => i % every === 0 && <text key={l} x={x(i)} y={H - 6} textAnchor="middle" fontSize="11" fill="var(--muted)">{l}</text>)}
      {series.map(s => <g key={s.name}>
        <polyline fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" points={s.values.map((v, i) => `${x(i)},${y(v)}`).join(' ')} />
        {s.values.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r={labels.length > 40 ? 1.5 : 3} fill={s.color}><title>{`${labels[i]} · ${s.name} ${n(v)}`}</title></circle>)}
      </g>)}
    </svg>
  </div>
}

/** 비율 막대 목록 — 이름 · 막대 · 수 · 비율. */
function Bars({ rows, unit = '회', color = C.a }: { rows: { k: string; n: number }[]; unit?: string; color?: string }) {
  const total = rows.reduce((a, r) => a + r.n, 0)
  if (!total) return <p style={{ color: 'var(--muted)' }}>이 기간에 기록이 없어요.</p>
  return <div style={{ display: 'grid', gap: 8 }}>{rows.map(r => <div key={r.k} style={{ display: 'grid', gridTemplateColumns: 'minmax(90px, 150px) 1fr 110px', gap: 10, alignItems: 'center', fontSize: 13 }}>
    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.k}</span>
    <div style={{ height: 10, background: 'var(--elevated)', borderRadius: 5 }}><div style={{ height: 10, width: `${pct(r.n, total)}%`, background: color, borderRadius: 5 }} /></div>
    <span style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{n(r.n)}{unit} <span style={{ color: 'var(--muted)' }}>{pct(r.n, total)}%</span></span>
  </div>)}</div>
}

const Panel = ({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) =>
  <section className="card" style={{ minWidth: 0 }}>
    <h2 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 600 }}>{title} {note && <small style={{ color: 'var(--muted)', fontWeight: 400, marginLeft: 6 }}>{note}</small>}</h2>
    {children}
  </section>
const two = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16, marginTop: 16 } as const
const Path = ({ path }: { path: string }) => <><code>{path}</code> <span style={{ color: 'var(--muted)' }}>{pageName(path)}</span></>

/** 12/12 방문자 분석 — 실제 접속 기록(analytics_events)만으로 그린다. 표본·가짜 숫자 없음. 운영자만(서버에서 확인). */
export default async function VisitorsPage({ searchParams }: { searchParams: Promise<{ tab?: string; p?: string; from?: string; to?: string }> }) {
  if (!await currentAdmin()) redirect('/login')
  const q = await searchParams
  const tab = TABS.find(([k]) => k === q.tab)?.[0] ?? 'overview'
  const period: Period = periodOf(q)
  const [cur, prev, presence, ops] = await Promise.all([stats(period), stats(previous(period)), tab === 'overview' ? fetchPresence() : null, opsIds()])
  const keep = period.key === 'custom' ? `from=${q.from}&to=${q.to}` : `p=${period.key}`
  const live = presence ? presence.people.filter(x => !x.leftAt && presence.now - x.lastSeen < 5 * 60_000 && !(x.userId && ops.includes(x.userId))).length : null
  const keys = buckets(period), at = new Map(cur.series.map(s => [s.k, s]))
  const labels = keys.map(k => (period.hourly ? `${k.slice(8, 10)}일 ${k.slice(11)}시` : `${+k.slice(5, 7)}/${+k.slice(8, 10)}`))
  const bounce = (s: Stats) => pct(s.bounces, s.sessions)
  const hours = Array.from({ length: 24 }, (_, h) => cur.hours.find(x => x.h === h)?.visitors ?? 0), hourMax = Math.max(1, ...hours)

  return <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'flex-start' }}>
    <nav style={{ display: 'flex', flexWrap: 'wrap', gap: 4, flex: '1 0 150px', maxWidth: '100%' }}>
      {TABS.map(([k, label]) => <Link key={k} href={`/visitors?tab=${k}&${keep}`} aria-current={k === tab ? 'page' : undefined}
        style={{ padding: '8px 12px', borderRadius: 8, flex: '1 0 130px', background: k === tab ? 'var(--elevated)' : undefined, color: k === tab ? 'var(--text)' : 'var(--muted)' }}>{label}</Link>)}
    </nav>
    <div style={{ flex: '1000 1 560px', minWidth: 0 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 16 }}>
        <h1 style={{ margin: 0, fontSize: 20, marginRight: 'auto' }}>{TABS.find(([k]) => k === tab)![1]}</h1>
        {PERIODS.map(([k, label]) => <Link key={k} href={`/visitors?tab=${tab}&p=${k}`} className="btn" style={period.key === k ? { borderColor: 'var(--accent)' } : undefined}>{label}</Link>)}
        <form method="get" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <input type="hidden" name="tab" value={tab} />
          <input type="date" name="from" defaultValue={kstDate(period.from)} max={kstDate(Date.now())} required aria-label="시작일" style={{ width: 150, padding: 7 }} />
          <input type="date" name="to" defaultValue={kstDate(+period.to - 1)} max={kstDate(Date.now())} required aria-label="종료일" style={{ width: 150, padding: 7 }} />
          <button className="btn" type="submit">조회</button>
        </form>
      </div>
      <p style={{ color: 'var(--muted)', margin: '0 0 12px', fontSize: 12 }}>
        {kstDate(period.from)} ~ {kstDate(+period.to - 1)} ({period.label}, 한국 시간) · 운영자 계정 제외 · 증감은 바로 앞 같은 길이 기간과 비교 · 기록 시작 2026-11-18
      </p>

      <div className="card" style={{ padding: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', overflow: 'hidden' }}>
        <Kpi label="방문자 수" value={n(cur.visitors)}><Delta now={cur.visitors} prev={prev.visitors} /></Kpi>
        <Kpi label="방문 횟수" value={n(cur.sessions)}><Delta now={cur.sessions} prev={prev.sessions} /></Kpi>
        <Kpi label="페이지 조회수" value={n(cur.views)}><Delta now={cur.views} prev={prev.views} /></Kpi>
        <Kpi label="신규 방문자" value={n(cur.newVisitors)}><Delta now={cur.newVisitors} prev={prev.newVisitors} /></Kpi>
        <Kpi label="평균 체류 시간(추정)" value={time(cur.duration)}><Delta now={cur.duration} prev={prev.duration} /></Kpi>
        <Kpi label="이탈률" value={`${bounce(cur)}%`}><Delta now={bounce(cur)} prev={bounce(prev)} good={false} /></Kpi>
      </div>

      {tab === 'overview' && <>
        <div style={two}>
          <Panel title="지금 접속 중" note="최근 5분 안에 신호가 온 사람 · 실측">
            {live === null ? <p style={{ color: 'var(--muted)' }}>운영 웹 서버에 연결되지 않았어요.</p>
              : <p style={{ fontSize: 32, fontWeight: 600, margin: 0 }}>{n(live)}<span style={{ fontSize: 14, color: 'var(--muted)', fontWeight: 400 }}> 명</span></p>}
            <p style={{ margin: '8px 0 0' }}><Link href="/live" style={{ color: 'var(--accent)' }}>실시간 현황 열기 →</Link></p>
          </Panel>
          <Panel title="최근 페이지 조회" note="이 기간의 마지막 8건">
            {cur.recent.length ? <table><tbody>{cur.recent.map((r, i) => <tr key={i}><td style={{ whiteSpace: 'nowrap', color: 'var(--muted)' }}>
              {new Date(r.at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</td>
              <td><Path path={r.path} /></td><td>{r.device ?? '—'}</td></tr>)}</tbody></table> : <p style={{ color: 'var(--muted)' }}>이 기간에 기록이 없어요.</p>}
          </Panel>
        </div>
        <div style={{ marginTop: 16 }}><Panel title={period.hourly ? '시간별 방문 추이' : '일별 방문 추이'} note="방문자 수와 페이지 조회수">
          <Lines labels={labels} series={[{ name: '방문자 수', color: C.a, values: keys.map(k => at.get(k)?.visitors ?? 0) }, { name: '페이지 조회수', color: C.b, values: keys.map(k => at.get(k)?.views ?? 0) }]} />
        </Panel></div>
        <div style={two}>
          <Panel title="신규 · 재방문" note="이 기간에 처음 온 사람인지">
            <Bars unit="명" rows={[{ k: '신규 방문자', n: cur.newVisitors }, { k: '재방문자', n: Math.max(0, cur.visitors - cur.newVisitors) }]} />
          </Panel>
          <Panel title="회원 · 비회원 방문" note="방문 중 로그인 상태였는지">
            <Bars rows={[{ k: '회원', n: cur.members }, { k: '비회원', n: cur.sessions - cur.members }]} color={C.b} />
          </Panel>
        </div>
        <div style={{ marginTop: 16 }}><Panel title="시간대별 방문자 분포" note="0~23시(한국 시간), 기간 전체 합">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(24, 1fr)', gap: 3, alignItems: 'end', height: 120 }}>
            {hours.map((v, h) => <div key={h} title={`${h}시 · ${n(v)}명`} style={{ height: `${Math.max(2, (v / hourMax) * 100)}%`, background: C.a, borderRadius: 3, opacity: v ? 1 : 0.25 }} />)}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(24, 1fr)', gap: 3, fontSize: 10, color: 'var(--muted)', textAlign: 'center', marginTop: 4 }}>
            {hours.map((_, h) => <span key={h}>{h % 3 === 0 ? h : ''}</span>)}
          </div>
        </Panel></div>
      </>}

      {tab === 'sources' && <>
        <div style={two}>
          <Panel title="유입 경로별 방문" note="방문 횟수 기준"><Bars rows={cur.channels} /></Panel>
          <Panel title="들어온 곳 상세" note="utm_source 또는 앞 사이트 주소">
            {cur.sources.length ? <table><thead><tr><th>출처</th><th>방문</th><th>방문자</th></tr></thead>
              <tbody>{cur.sources.map(s => <tr key={s.k}><td>{s.k}</td><td>{n(s.n)}</td><td>{n(s.visitors ?? 0)}</td></tr>)}</tbody></table>
              : <p style={{ color: 'var(--muted)' }}>이 기간에 밖에서 들어온 기록이 없어요.</p>}
          </Panel>
        </div>
        <p style={{ color: 'var(--muted)', fontSize: 12 }}>유입 경로는 2026-12-12 배포 뒤 방문부터 남아요. 그 전 방문은 &lsquo;기록 전&rsquo;으로 묶여요. 홍보 링크 끝에 <code>?utm_source=이름</code> 을 붙이면 &lsquo;캠페인(UTM)&rsquo;으로 잡혀요.</p>
      </>}

      {tab === 'pages' && <>
        <div style={{ marginTop: 16 }}><Panel title="많이 본 페이지 TOP 10" note="체류 시간은 다음 화면으로 넘어가거나 나간 시각까지(추정)">
          <table><thead><tr><th>페이지</th><th>조회수</th><th>방문자</th><th>평균 체류</th></tr></thead>
            <tbody>{cur.pages.map(p => <tr key={p.path}><td><Path path={p.path} /></td><td>{n(p.views)}</td><td>{n(p.visitors)}</td><td>{p.dwell == null ? '—' : time(p.dwell)}</td></tr>)}</tbody></table>
        </Panel></div>
        <div style={two}>
          <Panel title="많이 나간 페이지 TOP 10" note="방문의 마지막 화면">
            <table><thead><tr><th>페이지</th><th>나감</th><th>나간 비율</th></tr></thead>
              <tbody>{cur.exits.map(p => <tr key={p.path}><td><Path path={p.path} /></td><td>{n(p.exits)}</td><td>{pct(p.exits, p.views)}%</td></tr>)}</tbody></table>
          </Panel>
          <Panel title="처음 들어온 페이지 TOP 10" note="이탈 = 한 화면만 보고 끝난 방문">
            <table><thead><tr><th>페이지</th><th>방문</th><th>이탈률</th></tr></thead>
              <tbody>{cur.landings.map(p => <tr key={p.path}><td><Path path={p.path} /></td><td>{n(p.sessions)}</td><td>{pct(p.bounces, p.sessions)}%</td></tr>)}</tbody></table>
          </Panel>
        </div>
        <p style={{ color: 'var(--muted)', fontSize: 12 }}>방문 한 번에 평균 {cur.sessions ? (cur.views / cur.sessions).toFixed(1) : '0'}개 화면을 봤어요. 대화방처럼 주소에 고유 번호가 든 화면은 <code>:id</code> 로 묶어요.</p>
      </>}

      {tab === 'env' && <>
        <div style={two}>
          <Panel title="기기" note="방문 횟수 기준"><Bars rows={cur.devices.map(d => ({ ...d, k: d.k === 'mobile' ? '모바일' : d.k === 'tablet' ? '태블릿' : d.k === 'pc' ? 'PC' : d.k }))} /></Panel>
          <Panel title="브라우저"><Bars rows={cur.browsers} color={C.b} /></Panel>
          <Panel title="운영체제"><Bars rows={cur.systems} /></Panel>
          <Panel title="화면 폭"><Bars rows={cur.widths} color={C.b} /></Panel>
        </div>
        <p style={{ color: 'var(--muted)', fontSize: 12 }}>브라우저·운영체제·화면 폭은 2026-12-12 배포 뒤 방문부터 남아요(그 전은 &lsquo;알 수 없음&rsquo;). IP 주소와 브라우저 식별 문자열 원문은 저장하지 않아요.</p>
      </>}
    </div>
  </div>
}
