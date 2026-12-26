'use client'
import { useEffect, useState } from 'react'
import { Sheet } from '@/components/ui/sheet'
import { TransitionLink } from '@/components/ui'
import { useT } from '@/lib/i18n/client'
import type { LoreReport } from '@/lib/simulation/turn'
import styles from './chat.module.css'

const bar = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '8px var(--gutter)', borderBottom: '1px solid var(--color-border)', background: 'var(--color-surface-2)', color: 'var(--color-text-secondary)', fontSize: 13, lineHeight: 1.5 } as const
const act = { flex: 'none', display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 4px', border: 0, background: 'none', color: 'var(--color-text-primary)', font: 'inherit', fontWeight: 600, textDecoration: 'none', cursor: 'pointer' } as const

/** 12/26 초안 방 — 나만 보인다는 것, 남은 무료 턴, 설정을 고치러 가는 길(저장하면 이 방으로 돌아온다). */
export function DraftBar({ characterId, sessionId, left }: { characterId: string; sessionId: string; left: number }) {
  const t = useT()
  return <div role="note" style={bar}>
    <span><b style={{ color: 'var(--color-text-primary)' }}>{t('초안 · 나만 보여요')}</b> · {left > 0 ? t('카본으로 {n}턴 무료', { n: left }) : t('무료 대화를 다 써서 지금부터는 보통 요금이에요')}</span>
    <TransitionLink href={`/my/characters/${characterId}/edit?room=${sessionId}`} style={act}>{t('설정 고치기')}</TransitionLink>
  </div>
}

/** 12/26 만든 사람이 작품을 내렸거나(늘 보임) 달라진 점을 적었을 때(이 기기에서 한 번). */
export function WorkNote({ sessionId, down, change }: { sessionId: string; down: string | null; change: { text: string; at: string } | null }) {
  const t = useT()
  const [show, setShow] = useState(false)
  const key = `miro:work-note:${sessionId}`
  useEffect(() => { try { setShow(!!change && localStorage.getItem(key) !== change.at) } catch { setShow(!!change) } }, [change, key])
  const close = () => { setShow(false); try { if (change) localStorage.setItem(key, change.at) } catch { /* 저장소를 못 쓰면 이번만 닫는다 */ } }
  return <>
    {down !== null && <div role="note" style={bar}><span>{t('만든 사람이 이 작품을 내렸어요. 하던 대화는 계속할 수 있어요.')}{down && <> “{down}”</>}</span></div>}
    {show && change && <div role="status" style={bar}><span><b style={{ color: 'var(--color-text-primary)' }}>{t('달라진 점')}</b> · {change.text}</span><button type="button" onClick={close} style={act}>{t('확인')}</button></div>}
  </>
}

/** 12/26 만든 사람만 보는 '쓰인 설정' — 이 답에 실린 설정집 항목과 걸린 말, 자리가 없어 빠진 항목. AI 를 부르지 않고 답을 만들 때 고른 결과를 그대로 보여 준다. */
export function LoreUsed({ report }: { report: LoreReport }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const why = (x: { words: string[]; joined?: true }) => x.words.length ? x.words.join(', ') : x.joined ? t('함께 부름') : t('항상 실림')
  const list = (rows: Array<{ name: string; words: string[]; joined?: true }>) => <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
    {rows.map((x, i) => <li key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '8px 0', borderBottom: '1px solid var(--color-border)', fontSize: 14 }}>
      <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{x.name}</span><span style={{ flex: 'none', maxWidth: '50%', color: 'var(--color-text-secondary)', textAlign: 'right' }}>{why(x)}</span>
    </li>)}
  </ul>
  return <>
    <button type="button" className={styles.turnPhoto} aria-label={t('쓰인 설정')} title={t('쓰인 설정')} onClick={() => setOpen(true)}>
      <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 7v14" /><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z" /></svg>
      <span>{t('쓰인 설정')}</span>
    </button>
    <Sheet open={open} onClose={() => setOpen(false)} title={t('이 답에 쓰인 설정')}>
      <div style={{ display: 'grid', gap: 20, paddingBottom: 'var(--space-4)' }}>
        {report.on.length ? list(report.on) : <p style={{ margin: 0, fontSize: 14, color: 'var(--color-text-secondary)' }}>{t('이번에는 켜진 설정집 항목이 없어요.')}</p>}
        {report.cut.length > 0 && <div><strong style={{ fontSize: 14 }}>{t('자리가 없어 빠진 항목')}</strong>{list(report.cut)}</div>}
        <p className="t-caption" style={{ margin: 0, color: 'var(--color-text-tertiary)' }}>{t('만든 사람에게만 보여요.')}</p>
      </div>
    </Sheet>
  </>
}
