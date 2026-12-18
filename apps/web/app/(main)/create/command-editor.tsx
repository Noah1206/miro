'use client'
import { useEffect, useState } from 'react'
import type { CharacterCommand } from '@miro/db'
import { Sheet, Switch } from '@/components/ui'
import { useT } from '@/lib/i18n/client'
import { saveCommand } from './commands'
import { box, fieldFont } from './form-parts'
import { COMMAND_LIMITS } from './parse'

/**
 * 명령어(10/19) — 채팅에서 `/이름` 으로 부르는 한 턴 지시. 라이브러리(누구나 공개)에서 골라 붙이거나 직접 만든다.
 * 캐릭터에는 복사본이 붙어 hidden JSON 으로 제출된다 — 원본이 바뀌어도 캐릭터는 그대로다.
 */
export function CommandEditor({ name, defaultValue = [], adultAllowed = false }: { name: string; defaultValue?: CharacterCommand[]; adultAllowed?: boolean }) {
  const t = useT()
  const [items, setItems] = useState<CharacterCommand[]>(defaultValue)
  const [making, setMaking] = useState(false)
  const full = items.length >= COMMAND_LIMITS.count
  const add = (cmd: CharacterCommand) => {
    if (full || items.some(i => i.name === cmd.name)) return false
    setItems(prev => [...prev, { name: cmd.name, hint: cmd.hint, prompt: cmd.prompt, ...(cmd.sourceId ? { sourceId: cmd.sourceId } : {}) }])
    return true
  }
  const remove = (n: number) => setItems(prev => prev.filter((_, i) => i !== n))
  const btn: React.CSSProperties = { flex: 1, minHeight: 44, padding: '10px 12px', borderRadius: 'var(--radius-button)', border: 0, cursor: 'pointer', background: 'var(--color-surface-3)', color: 'var(--color-text-primary)', fontSize: 'var(--font-caption)', fontWeight: 'var(--weight-semibold)' }

  return (
    <div className="stack" style={{ gap: 12 }}>
      <input type="hidden" name={name} value={JSON.stringify(items)} />
      {items.length > 0 && <ul className="stack" style={{ listStyle: 'none', padding: 0, margin: 0, gap: 8 }}>
        {items.map((cmd, n) => <li key={cmd.name} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: '10px 12px', ...box(false) }}>
          <div className="stack" style={{ gap: 2, flex: 1, minWidth: 0 }}>
            <span className="t-body" style={{ fontWeight: 'var(--weight-semibold)' }}>/{cmd.name}</span>
            {cmd.hint && <span className="t-caption" style={{ color: 'var(--color-text-secondary)' }}>{cmd.hint}</span>}
            <span className="t-micro" style={{ textTransform: 'none', letterSpacing: 0, color: 'var(--color-text-tertiary)', whiteSpace: 'pre-wrap' }}>{cmd.prompt}</span>
          </div>
          <button type="button" onClick={() => remove(n)} aria-label={t('{name} 명령어 빼기', { name: cmd.name })} className="hit"
            style={{ width: 28, height: 28, borderRadius: 10, border: 0, display: 'grid', placeItems: 'center', cursor: 'pointer', background: 'var(--color-surface-2)', color: 'var(--color-text-secondary)' }}>
            <svg aria-hidden width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </li>)}
      </ul>}
      <div style={{ display: 'flex', gap: 8 }}>
        {/* 12/8 사용자: '라이브러리에서 고르기'(다른 제작자 명령어 붙이기)는 지웠다. */}
        <button type="button" style={btn} disabled={full} onClick={() => setMaking(v => !v)} aria-expanded={making}>{t('직접 만들기')}</button>
      </div>
      <p className="t-micro" style={{ textAlign: 'right', textTransform: 'none', letterSpacing: 0, color: full ? 'var(--color-danger)' : 'var(--color-text-tertiary)' }}>{items.length}/{COMMAND_LIMITS.count}</p>
      {making && <NewCommand adultAllowed={adultAllowed} taken={n => items.some(i => i.name === n)} onDone={cmd => { add(cmd); setMaking(false) }} />}
    </div>
  )
}

/** 11/22 사용자: 필수 칸에 빨간 * — 칸 안 오른쪽 끝. */
export const REQUIRED_MARK: React.CSSProperties = { flex: 'none', color: 'var(--color-danger)', fontSize: 15, fontWeight: 700, lineHeight: 1 }
const field: React.CSSProperties = { width: '100%', background: 'none', border: 0, outline: 'none', color: 'var(--color-text-primary)', fontSize: fieldFont, lineHeight: 1.5, fontFamily: 'inherit' }
/** 이 편집기는 캐릭터 폼 안에 있다 — 한 줄 입력에서 Enter 가 캐릭터를 게시해 버리지 않게. */
const noSubmit = (e: React.KeyboardEvent) => { if (e.key === 'Enter') e.preventDefault() }

export function NewCommand({ onDone, adultAllowed, initialName = '', taken }: { onDone: (cmd: CharacterCommand) => void; adultAllowed: boolean; initialName?: string
  /** 12/19 이미 붙어 있는 이름인지 — 같은 이름을 또 만들면 목록엔 안 붙고 라이브러리에만 쌓였다(안내도 없이). */
  taken?: (name: string) => boolean }) {
  const t = useT()
  // 11/22 채팅방 `/일기` 처럼 친 이름을 이어받는다(다시 치지 않게).
  const [name, setName] = useState(initialName.replace(/^\//, '').replace(/\s+/g, '').slice(0, COMMAND_LIMITS.name))
  const [hint, setHint] = useState('')
  const [prompt, setPrompt] = useState('')
  const [isPublic, setIsPublic] = useState(true)
  // 11/5: 언베일 전용 — 설명 앞에 [언베일] 이 붙고, 채팅에서는 언베일이 켜진 방에서만 실행된다(turn.ts).
  const [adultOnly, setAdultOnly] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const ok = name.trim() && prompt.trim()
  const submit = async () => {
    if (!ok || pending) return
    if (taken?.(name.trim())) { setError(t('같은 이름의 명령어가 이미 있어요.')); return }
    setPending(true); setError('')
    const plain = hint.replace(/^\[언베일\]\s*/, '')
    try { onDone(await saveCommand({ name, hint: adultOnly ? `[언베일] ${plain}`.slice(0, COMMAND_LIMITS.hint) : plain, prompt, isPublic })) }
    catch { setError(t('지금은 저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.')) }
    setPending(false)
  }
  return <div className="stack" style={{ gap: 10, padding: '12px', ...box(false) }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 10px', ...box(false) }}>
      <span className="t-body" style={{ color: 'var(--color-text-tertiary)' }}>/</span>
      <input value={name} onKeyDown={noSubmit} onChange={e => setName(e.target.value.replace(/\s+/g, ''))} maxLength={COMMAND_LIMITS.name} placeholder={t('이름')} aria-label={t('명령어 이름')} aria-required style={field} />
      <span aria-hidden style={REQUIRED_MARK}>*</span>
    </div>
    <div style={{ padding: '6px 10px', ...box(false) }}>
      <input value={hint} onKeyDown={noSubmit} onChange={e => setHint(e.target.value)} maxLength={COMMAND_LIMITS.hint} placeholder={t('한 줄 설명')} aria-label={t('명령어 설명')} style={field} />
    </div>
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 6, padding: '6px 10px 3px', ...box(false) }}>
      <textarea value={prompt} onChange={e => setPrompt(e.target.value)} rows={3} maxLength={COMMAND_LIMITS.prompt} aria-label={t('명령어 지시')}
        placeholder={t('AI에게 줄 프롬프트')} aria-required style={{ ...field, resize: 'none' }} />
      <span aria-hidden style={{ ...REQUIRED_MARK, paddingTop: 4 }}>*</span>
    </div>
    <Switch name="commandPublic" checked={isPublic} onChange={setIsPublic} label={t('라이브러리에 공개')} hint={t('켜면 다른 제작자도 이 명령어를 자기 캐릭터에 붙일 수 있어요.')} />
    {adultAllowed && <Switch name="commandAdultOnly" checked={adultOnly} onChange={setAdultOnly} label={t('언베일 전용')} hint={t('켜면 언베일을 켠 대화방에서만 실행돼요.')} />}
    {error && <p role="alert" className="t-caption" style={{ color: 'var(--color-danger)' }}>{error}</p>}
    <button type="button" onClick={() => void submit()} disabled={!ok || pending}
      style={{ minHeight: 44, borderRadius: 'var(--radius-button)', border: 0, cursor: ok ? 'pointer' : 'default', background: ok ? 'var(--color-accent)' : 'var(--color-surface-3)', color: ok ? 'var(--color-accent-on)' : 'var(--color-text-disabled)', fontSize: 'var(--font-caption)', fontWeight: 'var(--weight-semibold)' }}>
      {pending ? t('저장 중') : t('추가')}
    </button>
  </div>
}
