'use client'
import { useId, useState } from 'react'
import type { CharacterEnding } from '@miro/domain'
import { useT } from '@/lib/i18n/client'
import { shrinkImage } from '@/lib/shrink-image'
import { box, fieldFont } from './form-parts'
import { REQUIRED_MARK } from './command-editor'
import { uploadSituationImage } from './actions'
import { tracked } from './upload-tracker'

export const ENDING_LIMIT = 10
type Rule = { stat: string; op: '>=' | '<=' | '='; value: string }
type Row = { id: number; name: string; grade: CharacterEnding['grade']; minTurns: string; condition: string; epilogue: string; hint: string; image: string; rules: Rule[]; logic: 'and' | 'or'; uploading?: boolean; error?: string }

/**
 * 엔딩(11/10, 크랙 엔딩 설정) — 최대 10개. 최소 턴이 지나고 조건이 장면에서 충족되면 AI 가 결말 표식을 남기고,
 * 대화 화면엔 등급이 붙은 엔딩 카드가 뜬다. 힌트는 사용자에게 보여서 다른 엔딩을 찾고 싶게 한다.
 */
export function EndingsEditor({ defaultValue }: { defaultValue: CharacterEnding[] }) {
  const t = useT()
  const [rows, setRows] = useState<Row[]>(() => defaultValue.map((e, id) => ({ id, name: e.name, grade: e.grade, minTurns: String(e.minTurns), condition: e.condition, epilogue: e.epilogue ?? '', hint: e.hint ?? '', image: e.image ?? '', rules: (e.statRules ?? []).map(r => ({ stat: r.stat, op: r.op, value: String(r.value) })), logic: e.statLogic ?? 'and' })))
  const [nextId, setNextId] = useState(defaultValue.length)
  // 11/12 엔딩은 만드는 사람이 고른다 — '없음'이면 칸을 접고 빈 값으로 저장한다(적어 둔 내용은 화면에 남아 다시 켜면 돌아온다).
  const [on, setOn] = useState(defaultValue.length > 0)
  const uid = useId()
  const patch = (id: number, p: Partial<Row>) => setRows(rs => rs.map(r => (r.id === id ? { ...r, ...p } : r)))
  // 엔딩 카드 그림 — 상황 사진과 같은 업로드(고르자마자 올리고 URL 만 싣는다).
  const pick = async (id: number, file: File | undefined) => {
    if (!file) return
    patch(id, { uploading: true, error: undefined })
    const fd = new FormData()
    fd.set('file', await shrinkImage(file))
    try {
      const r = await tracked(uploadSituationImage(fd))
      patch(id, 'url' in r ? { image: r.url, uploading: false } : { error: r.error, uploading: false })
    } catch { patch(id, { error: t('사진을 올리지 못했어요.'), uploading: false }) }
  }
  const value = rows.filter(r => r.name.trim() && r.condition.trim()).map(r => ({
    name: r.name.trim(), grade: r.grade, minTurns: Math.max(10, Number(r.minTurns) || 10), condition: r.condition.trim(),
    ...(r.epilogue.trim() ? { epilogue: r.epilogue.trim() } : {}), ...(r.hint.trim() ? { hint: r.hint.trim() } : {}), ...(r.image ? { image: r.image } : {}),
    ...(() => { const rules = r.rules.filter(x => x.stat.trim() && x.value.trim() !== '' && Number.isFinite(Number(x.value))).map(x => ({ stat: x.stat.trim(), op: x.op, value: Number(x.value) })); return rules.length ? { statRules: rules, statLogic: r.logic } : {} })(),
  }))
  const input = { ...box(false), minHeight: 40, padding: '0 10px', borderRadius: 8, fontSize: fieldFont, outline: 'none', minWidth: 0 } as const
  const area = { ...box(false), width: '100%', padding: 12, borderRadius: 8, fontSize: fieldFont, resize: 'vertical', outline: 'none', fontFamily: 'inherit' } as const
  const chip = (on: boolean) => ({ minHeight: 32, padding: '0 12px', borderRadius: 999, border: `1px solid ${on ? 'var(--color-accent)' : 'var(--color-border)'}`,
    background: on ? 'color-mix(in srgb, var(--color-accent) 14%, transparent)' : 'transparent', color: on ? 'var(--color-text-primary)' : 'var(--color-text-secondary)', cursor: 'pointer', font: 'inherit', fontSize: 13, fontWeight: 600 } as const)
  return (
    <div className="stack" style={{ gap: 12 }}>
      <input type="hidden" name="endings" value={JSON.stringify(on ? value : [])} />
      <div style={{ display: 'flex', gap: 6 }}>
        <button type="button" aria-pressed={!on} onClick={() => setOn(false)} style={chip(!on)}>{t('엔딩 없음')}</button>
        <button type="button" aria-pressed={on} onClick={() => setOn(true)} style={chip(on)}>{t('엔딩 있음')}</button>
      </div>
      {on && rows.map(r => (
        <div key={r.id} className="stack" style={{ gap: 8, padding: 12, borderRadius: 10, border: '1px solid var(--color-border)' }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <div style={{ position: 'relative', flex: 1, display: 'flex' }}>
              {/* 11/22 사용자: 필수 칸에 빨간 * — 이름·조건이 비면 그 엔딩은 저장 때 빠진다. */}
              <input value={r.name} maxLength={20} placeholder={t('엔딩 이름 (예: 내일이 온다)')} aria-label={t('엔딩 이름')} aria-required onChange={e => patch(r.id, { name: e.target.value })} style={{ ...input, flex: 1, paddingRight: 26 }} />
              <span aria-hidden style={{ ...REQUIRED_MARK, position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)' }}>*</span>
            </div>
            <button type="button" aria-label={t('엔딩 빼기')} onClick={() => setRows(rs => rs.filter(x => x.id !== r.id))}
              style={{ width: 36, height: 36, flex: 'none', borderRadius: 12, border: 0, background: 'var(--color-surface-3)', color: 'var(--color-text-secondary)', cursor: 'pointer' }}>×</button>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            {/* 11/22 사용자: 등급(N·R·SR·SSR) 칸 삭제 — 값은 그대로 저장된다(기존 엔딩은 원래 등급, 새 엔딩은 N). */}
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: 'var(--color-text-secondary)' }}>
              {t('최소 턴')}<input value={r.minTurns} inputMode="numeric" aria-label={t('최소 턴')} onChange={e => patch(r.id, { minTurns: e.target.value })} style={{ ...input, width: 64 }} />
            </label>
          </div>
          <div style={{ position: 'relative' }}>
            <textarea value={r.condition} maxLength={500} rows={2} aria-label={t('엔딩 조건')} aria-required placeholder={t('어떤 일이 일어나면 이 엔딩인가요? 예) 피오와 카라가 모두 살아 있고 잿빛 뿔을 물리쳤다.')}
            onChange={e => patch(r.id, { condition: e.target.value })} style={{ ...area, paddingRight: 28 }} />
            <span aria-hidden style={{ ...REQUIRED_MARK, position: 'absolute', right: 12, top: 12 }}>*</span>
          </div>
          <textarea value={r.epilogue} maxLength={1000} rows={2} aria-label={t('에필로그')} placeholder={t('에필로그 분위기 (선택) — AI가 결말 장면을 이 느낌으로 맺어요.')}
            onChange={e => patch(r.id, { epilogue: e.target.value })} style={area} />
          {/* 12/8 크랙식 스탯 조건 — 스탯 값이 맞아야 이 엔딩으로 끝난다(모두 / 하나라도). */}
          {/* 12/19 스탯을 정하는 칸이 화면에서 빠져 있어(12/8) 새 조건은 값이 늘 0 — 그 엔딩이 영영 안 나왔다. 이미 넣어 둔 조건만 보이고 뺄 수 있게 한다. ponytail: 스탯 칸을 되살리면 이 조건을 푼다. */}
          {r.rules.length > 0 && <div className="stack" style={{ gap: 6 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--color-text-secondary)' }}>
              {t('스탯 조건 (선택)')}
              {r.rules.length > 1 && <select value={r.logic} onChange={e => patch(r.id, { logic: e.target.value === 'or' ? 'or' : 'and' })} aria-label={t('조건 묶기')} style={{ ...input, minHeight: 32 }}>
                <option value="and">{t('모두 만족')}</option><option value="or">{t('하나라도')}</option>
              </select>}
            </div>
            {r.rules.map((x, k) => <div key={k} style={{ display: 'flex', gap: 6 }}>
              <input value={x.stat} maxLength={20} placeholder={t('스탯 이름')} aria-label={t('스탯 이름')} onChange={e => patch(r.id, { rules: r.rules.map((y, j) => j === k ? { ...y, stat: e.target.value } : y) })} style={{ ...input, flex: 1 }} />
              <select value={x.op} onChange={e => patch(r.id, { rules: r.rules.map((y, j) => j === k ? { ...y, op: e.target.value as Rule['op'] } : y) })} aria-label={t('비교')} style={{ ...input, flex: 'none' }}>
                <option value=">=">≥</option><option value="<=">≤</option><option value="=">=</option>
              </select>
              <input value={x.value} inputMode="numeric" placeholder={t('값')} aria-label={t('값')} onChange={e => patch(r.id, { rules: r.rules.map((y, j) => j === k ? { ...y, value: e.target.value } : y) })} style={{ ...input, width: 72, flex: 'none' }} />
              <button type="button" aria-label={t('조건 빼기')} onClick={() => patch(r.id, { rules: r.rules.filter((_, j) => j !== k) })} style={{ width: 32, flex: 'none', border: 0, background: 'var(--color-surface-3)', borderRadius: 12, color: 'var(--color-text-secondary)', cursor: 'pointer' }}>×</button>
            </div>)}
            {r.rules.length < 7 && <button type="button" onClick={() => patch(r.id, { rules: [...r.rules, { stat: '', op: '>=', value: '' }] })} style={{ alignSelf: 'flex-start', border: 0, background: 'none', color: 'var(--color-text-secondary)', cursor: 'pointer', fontSize: 13 }}>{t('+ 스탯 조건')}</button>}
          </div>}
          <input value={r.hint} maxLength={20} placeholder={t('엔딩 힌트 (선택, 사용자에게 보여요)')} aria-label={t('엔딩 힌트')} onChange={e => patch(r.id, { hint: e.target.value })} style={input} />
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <label htmlFor={`${uid}-${r.id}`} style={{ position: 'relative', display: 'grid', placeItems: 'center', width: 72, height: 96, flex: 'none', borderRadius: 8, overflow: 'hidden', cursor: 'pointer',
              background: 'var(--color-surface-2)', border: r.image ? 0 : '1.5px dashed var(--color-border-strong)', color: 'var(--color-text-tertiary)', fontSize: 12 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {r.image ? <img src={r.image} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} /> : (r.uploading ? t('올리는 중…') : '+')}
            </label>
            <input id={`${uid}-${r.id}`} type="file" hidden accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif"
              onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; void pick(r.id, f) }} />
            <span style={{ flex: 1, fontSize: 13, color: r.error ? 'var(--color-danger, #d33)' : 'var(--color-text-secondary)' }}>{r.error ?? t('엔딩 카드 그림 (선택) — 엔딩에 닿으면 카드와 도감에 보여요.')}</span>
            {r.image && <button type="button" onClick={() => patch(r.id, { image: '' })} style={{ border: 0, background: 'transparent', color: 'var(--color-text-secondary)', cursor: 'pointer', font: 'inherit', fontSize: 13 }}>{t('빼기')}</button>}
          </div>
        </div>
      ))}
      {on && rows.length < ENDING_LIMIT && <button type="button" onClick={() => { setRows(rs => [...rs, { id: nextId, name: '', grade: 'N', minTurns: '10', condition: '', epilogue: '', hint: '', image: '', rules: [], logic: 'and' }]); setNextId(n => n + 1) }}
        style={{ minHeight: 44, borderRadius: 10, border: '1.5px dashed var(--color-border-strong)', background: 'transparent', color: 'var(--color-text-secondary)', cursor: 'pointer', font: 'inherit', fontSize: fieldFont }}>{t('+ 엔딩 추가')} ({rows.length}/{ENDING_LIMIT})</button>}
    </div>
  )
}
