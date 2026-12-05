'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useT } from '@/lib/i18n/client'
import { frameDoc } from '@/lib/worldchat/frame-doc'

type Json = any
type Role = { kind: string; label: string; canDo: string[] }
type Action = { id: string; description: string; args: Json; by: string[] }
type LogItem = { id: string; input: string | null; text: string; effects: Json[]; note?: string }
const box: React.CSSProperties = { padding: 'var(--space-3)', borderRadius: 12, background: 'var(--color-surface-2)', display: 'grid', gap: 8 }
const btn: React.CSSProperties = { padding: '6px 12px', borderRadius: 8, border: '1px solid var(--color-border)', background: 'var(--color-bg)', color: 'var(--color-text-primary)', font: 'inherit', fontSize: 13, fontWeight: 700, cursor: 'pointer' }
const area: React.CSSProperties = { width: '100%', boxSizing: 'border-box', font: '12px/1.5 ui-monospace, monospace', padding: 8, borderRadius: 8, border: '1px solid var(--color-border)', background: 'var(--color-bg)', color: 'var(--color-text-primary)' }

export function TestConsole({ slug, bundles, assets, roles, actions }: { slug: string; bundles: Record<string, string>; assets: Record<string, string>; roles: Role[]; actions: Action[] }) {
  const t = useT()
  const frame = useRef<HTMLIFrameElement>(null)
  const [kind, setKind] = useState(roles.find(r => r.kind === 'player') ? 'player' : roles[0]?.kind ?? 'player')
  const [life, setLife] = useState<Json>(null)
  const [view, setView] = useState<Json>(null)
  const [log, setLog] = useState<LogItem[]>([])
  const [msg, setMsg] = useState<string>('')
  const [pending, setPending] = useState<{ text: string; reply: number } | null>(null)
  const [aiText, setAiText] = useState('')
  const [aiCalls, setAiCalls] = useState('[]')
  const [setPath, setSetPath] = useState('')
  const [setValue, setSetValue] = useState('')
  const [hours, setHours] = useState('8')
  const [prompt, setPrompt] = useState<Json>(null)
  const lifeRef = useRef<Json>(null); lifeRef.current = life
  const logRef = useRef<LogItem[]>([]); logRef.current = log
  const pendingRef = useRef(pending); pendingRef.current = pending
  const [docState, setDocState] = useState<Json>(null)
  const doc = useMemo(() => (docState && bundles[kind] ? frameDoc(bundles[kind]!, docState, assets) : ''), [docState, kind, bundles, assets])
  const post = (m: object) => frame.current?.contentWindow?.postMessage({ miro: 1, ...m }, '*')

  const step = useCallback(async (s: Json, base = lifeRef.current) => {
    const r = await fetch('/api/worldchat/studio', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ op: 'test', slug, life: base, step: s, view: kind }) })
    const j = await r.json().catch(() => ({ ok: false, error: `http_${r.status}` }))
    if (j.ok && j.life) {
      setLife(j.life); setView(j.view); post({ event: 'state', value: j.view })
      const note = [j.rejected?.length ? `${t('거부')}: ${j.rejected.join(' / ')}` : '', j.notified?.length ? `${t('알림')}: ${j.notified.map((n: Json) => n.text ?? n.asset).join(' / ')}` : '', j.life.status === 'ended' ? `${t('삶 끝')}: ${j.life.endReason ?? ''}` : ''].filter(Boolean).join(' · ')
      const item: LogItem = { id: crypto.randomUUID(), input: s.op === 'ai' ? pendingRef.current?.text ?? null : null, text: j.text ?? '', effects: (j.applied ?? []).map((e: Json) => e.builtin === 'show_asset' ? { ...e, url: assets[e.asset] ? window.location.origin + assets[e.asset] : null } : e), note: `${s.op}${s.id ? ` ${s.id}` : ''}${note ? ` — ${note}` : ''}` }
      setLog(l => [...l, item])
      if (j.text || (j.applied?.length ?? 0) > 0) post({ event: 'turn', value: item })
      setMsg('')
    } else if (!j.ok) setMsg(j.reason ?? j.error ?? 'error')
    return j
  }, [slug, kind, t])

  // 시작·역할 바꾸기 = 새 테스트 삶
  const restart = useCallback(async () => {
    setLog([]); setPrompt(null)
    const j = await step({ op: 'start' }, null)
    if (j.ok) setDocState(j.view)
  }, [step])
  useEffect(() => { void restart() }, [restart])

  // iframe SDK 다리 — 실제 플레이 화면과 같은 메시지, 다만 send 는 AI 대역 칸으로 간다.
  useEffect(() => {
    const onMessage = async (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return
      const m = e.data as { miro?: 1; id?: number; type?: string; payload?: Json }
      if (!m || m.miro !== 1 || typeof m.id !== 'number') return
      if (m.type === 'history') return post({ reply: m.id, value: logRef.current.slice(-(Number(m.payload?.n) || 30)) })
      if (m.type === 'send') { setPending({ text: String(m.payload?.text ?? ''), reply: m.id }); post({ event: 'busy', value: true }); return }
      if (m.type === 'act') {
        const j = await step({ op: 'act', id: String(m.payload?.id ?? ''), args: m.payload?.args ?? {}, as: kind === 'player' ? undefined : { kind, name: '테스트 참여자' } })
        return post(j.ok ? { reply: m.id, value: { rejected: j.rejected } } : { reply: m.id, error: j.reason ?? j.error })
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [step, kind])

  async function sendAi() {
    let calls: Json
    try { calls = JSON.parse(aiCalls || '[]'); if (!Array.isArray(calls)) throw new Error() } catch { setMsg(t('행동 호출은 JSON 배열이어야 해요')); return }
    const j = await step({ op: 'ai', text: aiText, calls })
    if (pendingRef.current) { post(j.ok ? { reply: pendingRef.current.reply, value: { rejected: j.rejected } } : { reply: pendingRef.current.reply, error: j.reason ?? j.error }); post({ event: 'busy', value: false }) }
    if (j.ok) { setPending(null); setAiText(''); setAiCalls('[]') }
  }
  async function preview() {
    const recent = log.filter(l => l.text || l.input).slice(-12).map(l => ({ input: l.input, text: l.text }))
    const j = await step({ op: 'prompt', input: pending?.text || t('(플레이어 입력 예시)'), recent })
    if (j.ok && j.prompt) setPrompt(j.prompt)
  }
  const role = roles.find(r => r.kind === kind)

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 'var(--space-4)', alignItems: 'start' }}>
      <div style={{ display: 'grid', gap: 8 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <select value={kind} onChange={e => setKind(e.target.value)} style={btn}>{roles.map(r => <option key={r.kind} value={r.kind}>{r.label}</option>)}</select>
          <button type="button" style={btn} onClick={() => void restart()}>{t('새 테스트 삶')}</button>
          {life && <span style={{ fontSize: 12, color: 'var(--color-text-tertiary)' }}>{life.status === 'ended' ? t('삶 끝') : t('진행 중')} · {t('워든 합계 {n}', { n: life.warden ?? 0 })}</span>}
        </div>
        <div style={{ height: 640, borderRadius: 12, overflow: 'hidden', border: '1px solid var(--color-border)', background: '#000' }}>
          {doc ? <iframe key={kind + (docState ? '' : 'x')} ref={frame} title="world" sandbox="allow-scripts" srcDoc={doc} style={{ border: 0, width: '100%', height: '100%' }} />
            : <p style={{ color: '#aaa', padding: 16 }}>{bundles[kind] ? t('불러오는 중…') : t('이 역할에는 화면이 없어요')}</p>}
        </div>
        {msg && <div style={{ color: 'var(--color-danger, #d33)', fontSize: 13 }}>✗ {msg}</div>}
      </div>

      <div style={{ display: 'grid', gap: 'var(--space-3)' }}>
        <section style={box}>
          <b>{t('AI 대역')}</b>
          {pending ? <div style={{ fontSize: 13 }}>▶ {pending.text}</div> : <div style={{ fontSize: 12, color: 'var(--color-text-tertiary)' }}>{t('화면에서 채팅을 보내면 여기에 떠요. 보내지 않아도 바로 넣어 볼 수 있어요.')}</div>}
          <textarea rows={3} style={area} placeholder={t('AI 본문')} value={aiText} onChange={e => setAiText(e.target.value)} />
          <textarea rows={3} style={area} value={aiCalls} onChange={e => setAiCalls(e.target.value)} />
          <div style={{ fontSize: 11, color: 'var(--color-text-tertiary)' }}>{'[{ "id": "give_item", "args": { "item": "붕대" } }]'}</div>
          <div style={{ display: 'flex', gap: 8 }}><button type="button" style={btn} onClick={() => void sendAi()}>{t('AI 답 넣기')}</button><button type="button" style={btn} onClick={() => void preview()}>{t('프롬프트 미리보기')}</button></div>
        </section>

        {role && role.canDo.length > 0 && (
          <section style={box}>
            <b>{t('{role} 행동', { role: role.label })}</b>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {role.canDo.map(id => { const a = actions.find(x => x.id === id); return (
                <button key={id} type="button" style={btn} title={a?.description} onClick={() => {
                  const keys = Object.keys(a?.args ?? {})
                  let args: Json = {}
                  if (keys.length) { const raw = window.prompt(`${id} ${t('인자(JSON)')}`, JSON.stringify(Object.fromEntries(keys.map(k => [k, a?.args[k]?.default ?? a?.args[k]?.enum?.[0] ?? ''])))); if (raw === null) return; try { args = JSON.parse(raw) } catch { setMsg(t('인자는 JSON 이어야 해요')); return } }
                  void step({ op: 'act', id, args, as: kind === 'player' ? undefined : { kind, name: '테스트 참여자' } })
                }}>{id}</button>) })}
            </div>
          </section>
        )}

        <section style={box}>
          <b>{t('시간 빨리감기')}</b>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input type="number" min={0} value={hours} onChange={e => setHours(e.target.value)} style={{ ...area, width: 90 }} />
            <span style={{ fontSize: 12 }}>{t('월드 시간(시) 뒤 돌아옴')}</span>
            <button type="button" style={btn} onClick={() => void step({ op: 'elapse', hours: Number(hours) || 0 })}>{t('돌리기')}</button>
          </div>
        </section>

        <section style={box}>
          <b>{t('변수 보기·고치기')}</b>
          <div style={{ display: 'flex', gap: 6 }}>
            <input placeholder="player.hp" value={setPath} onChange={e => setSetPath(e.target.value)} style={{ ...area, flex: 1 }} />
            <input placeholder="30" value={setValue} onChange={e => setSetValue(e.target.value)} style={{ ...area, flex: 1 }} />
            <button type="button" style={btn} onClick={() => { let v: Json = setValue; try { v = JSON.parse(setValue) } catch {} ; void step({ op: 'set', path: setPath, value: v }) }}>{t('넣기')}</button>
          </div>
          <pre style={{ ...area, maxHeight: 260, overflow: 'auto', margin: 0 }}>{JSON.stringify(life?.state ?? null, null, 1)}</pre>
          {view && <details><summary style={{ fontSize: 12 }}>{t('이 역할이 보는 값(miro.state)')}</summary><pre style={{ ...area, margin: 0 }}>{JSON.stringify(view, null, 1)}</pre></details>}
        </section>

        {prompt && (
          <section style={box}>
            <b>{t('프롬프트 미리보기')} · {t('약 {n} 토큰', { n: prompt.approxTokens })}</b>
            <div style={{ fontSize: 12 }}>{t('이번 턴에 들어간 인물')}: {prompt.included.ais.join(', ') || '-'} · {t('행동')}: {prompt.included.actions.join(', ') || '-'}</div>
            <pre style={{ ...area, maxHeight: 320, overflow: 'auto', whiteSpace: 'pre-wrap', margin: 0 }}>{prompt.system}{'\n\n────────\n\n'}{prompt.prompt}</pre>
          </section>
        )}

        <section style={box}>
          <b>{t('기록')}</b>
          <div style={{ maxHeight: 260, overflow: 'auto', fontSize: 12, lineHeight: 1.6 }}>
            {log.slice().reverse().map(l => (
              <div key={l.id} style={{ borderBottom: '1px solid var(--color-border)', padding: '4px 0' }}>
                <div style={{ color: 'var(--color-text-tertiary)' }}>{l.note}</div>
                {l.input && <div>▶ {l.input}</div>}
                {l.text && <div>{l.text}</div>}
                {l.effects.map((e, i) => <div key={i} style={{ fontFamily: 'ui-monospace, monospace' }}>{e.var ?? e.builtin} {e.op ?? ''} {JSON.stringify(e.value ?? '')}</div>)}
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}
