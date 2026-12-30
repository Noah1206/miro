import { marginAnalytics } from '@/lib/live'
import { AutoRefresh } from '../live-client'
import s from '../live.module.css'

export const dynamic = 'force-dynamic'

const n = (v: unknown) => Number(v ?? 0)
const won = (v: unknown) => `${Math.round(n(v)).toLocaleString()}원`
const pct = (alpha: unknown, cost: unknown) => n(alpha) > 0 ? `${Math.round((1 - n(cost) / n(alpha)) * 100)}%` : '–'
const bad = (alpha: unknown, cost: unknown) => n(alpha) > 0 && n(cost) > n(alpha) * 0.7 ? { color: '#f7768e' } : undefined
const LENGTH: Record<string, string> = { 'scene-short': '짧게', 'scene-beats': '기본', 'scene-plus': '조금 길게', 'scene-long': '길게', 'scene-saga': '아주 길게' }

/** 12/30 사용자: 마진을 정확하게·실시간으로 — 알파를 받은 턴마다 받은 알파와 실제 AI 원가를 견준다(5초마다 새로 읽음). */
export default async function Margin() {
  const m = await marginAnalytics()
  const t = m.today
  return <>
    <AutoRefresh seconds={5} />
    <h1 className={s.h1}>Margin</h1>
    <p className={s.sub}>알파를 받은 대화 턴마다 받은 알파와 그 턴의 AI 원가를 견줘요 — 5초마다 자동 갱신, 운영자 계정 제외. 알파 1개 = 1원, 1달러 = 1,500원으로 셈하고, 제작자 보상·결제 수수료·세금은 들어 있지 않아요. 목표는 턴마다 30% 이상(빨간 글씨 = 30% 미만).</p>
    <div className={s.kpis}>
      <div className={s.kpi}><span>오늘 받은 턴</span><strong>{n(t.turns).toLocaleString()}</strong></div>
      <div className={s.kpi}><span>오늘 받은 알파</span><strong>{n(t.alpha).toLocaleString()}</strong></div>
      <div className={s.kpi}><span>그중 충전한 알파</span><strong>{n(t.paid).toLocaleString()}</strong></div>
      <div className={s.kpi}><span>오늘 AI 원가</span><strong>{won(t.cost)}</strong></div>
      <div className={s.kpi}><span>오늘 마진</span><strong style={bad(t.alpha, t.cost)}>{pct(t.alpha, t.cost)}</strong></div>
      <div className={s.kpi}><span>30% 못 미친 턴</span><strong style={n(t.low) ? { color: '#f7768e' } : undefined}>{n(t.low).toLocaleString()}</strong></div>
      <div className={s.kpi}><span>알파 없이 쓴 AI 비용(오늘)</span><strong>{won(m.untied.today)}</strong></div>
    </div>
    <section className={s.panel}><h2 className={s.h2}>모델별 <small>최근 7일 · 30일</small></h2>
      {m.models.length ? <div className={s.tableWrap}><table className={s.table}><thead><tr><th>모델</th><th>7일 턴</th><th>7일 알파</th><th>7일 원가</th><th>7일 마진</th><th>30일 턴</th><th>30일 알파</th><th>충전 알파</th><th>30일 원가</th><th>30일 마진</th><th>30% 미만</th><th>가장 낮은 턴</th></tr></thead>
        <tbody>{m.models.map(r => <tr key={String(r.model)}><td className={s.mono}>{String(r.model)}</td>
          <td>{n(r.turns7).toLocaleString()}</td><td>{n(r.alpha7).toLocaleString()}</td><td>{won(r.cost7)}</td><td style={bad(r.alpha7, r.cost7)}>{pct(r.alpha7, r.cost7)}</td>
          <td>{n(r.turns).toLocaleString()}</td><td>{n(r.alpha).toLocaleString()}</td><td>{n(r.paid).toLocaleString()}</td><td>{won(r.cost)}</td><td style={bad(r.alpha, r.cost)}>{pct(r.alpha, r.cost)}</td>
          <td>{n(r.low).toLocaleString()}</td><td style={n(r.worst) < 0.3 ? { color: '#f7768e' } : undefined}>{Math.round(n(r.worst) * 100)}%</td></tr>)}</tbody></table></div>
        : <div className={s.empty}>최근 30일 동안 알파를 받은 턴이 없어요.</div>}
      <p className={s.sub} style={{ margin: '12px 0 0' }}>알파 없이 쓴 AI 비용(무료 이용권·이벤트 턴, 실패한 턴, 턴과 따로 도는 작업)은 최근 30일 {won(m.untied.month)}이에요. 위 마진에는 들어 있지 않아요.</p>
    </section>
    <section className={s.panel} style={{ marginTop: 16 }}><h2 className={s.h2}>방금 받은 턴 <small>최근 40개</small></h2>
      {m.recent.length ? <div className={s.tableWrap}><table className={s.table}><thead><tr><th>시각</th><th>모델</th><th>길이</th><th>보낸 토큰</th><th>답 토큰</th><th>받은 알파</th><th>충전 알파</th><th>원가</th><th>마진</th></tr></thead>
        <tbody>{m.recent.map((r, i) => <tr key={i}><td className={s.mono}>{String(r.at)}</td><td className={s.mono}>{String(r.model)}</td><td>{LENGTH[String(r.len)] ?? '–'}</td>
          <td>{n(r.input).toLocaleString()}</td><td>{n(r.output).toLocaleString()}</td><td>{n(r.amount).toLocaleString()}</td><td>{n(r.paid).toLocaleString()}</td><td>{won(r.cost)}</td>
          <td style={bad(r.amount, r.cost)}>{pct(r.amount, r.cost)}</td></tr>)}</tbody></table></div>
        : <div className={s.empty}>아직 없어요.</div>}
    </section>
    <section className={s.panel} style={{ marginTop: 16 }}><h2 className={s.h2}>구글·Anthropic 콘솔과 맞춰 보기 <small>최근 28일 · 우리 기록</small></h2>
      <p className={s.sub} style={{ margin: '0 0 12px' }}>콘솔의 최근 28일 요청 수·토큰·금액과 견줘 보세요. 금액이 크게 다르면 모델 단가 설정이 틀린 거예요(12월에 Carbon 단가가 절반으로 적혀 있었어요). 청구서를 자동으로 읽지는 못해요.</p>
      {m.google.length ? <div className={s.tableWrap}><table className={s.table}><thead><tr><th>모델</th><th>요청</th><th>입력 토큰</th><th>출력 토큰</th><th>기록된 금액</th><th>금액을 모르는 성공 호출</th></tr></thead>
        <tbody>{m.google.map(r => <tr key={String(r.model)}><td className={s.mono}>{String(r.model)}</td><td>{n(r.calls).toLocaleString()}</td><td>{n(r.input).toLocaleString()}</td><td>{n(r.output).toLocaleString()}</td>
          <td>${n(r.usd).toFixed(2)} ({won(n(r.usd) * 1500)})</td><td style={n(r.unknown) ? { color: '#f7768e' } : undefined}>{n(r.unknown).toLocaleString()}</td></tr>)}</tbody></table></div>
        : <div className={s.empty}>최근 28일 AI 호출이 없어요.</div>}
    </section>
  </>
}
