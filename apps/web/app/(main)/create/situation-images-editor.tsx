'use client'
import { useId, useRef, useState } from 'react'
import { useT } from '@/lib/i18n/client'
import { shrinkImage } from '@/lib/shrink-image'
import { SITUATION_LIMITS, type SituationImage } from '@/lib/situation-images'
import { box, fieldFont } from './form-parts'
import { describeSituationImage, tagSituationImage, uploadSituationImage } from './actions'
import { tracked } from './upload-tracker'

const iconBtn: React.CSSProperties = { width: 36, height: 36, borderRadius: 12, border: 0, display: 'grid', placeItems: 'center', cursor: 'pointer', background: 'rgba(var(--color-bg-rgb),0.75)', color: 'var(--color-white)' }

type Row = { id: number; image: string; keywords: string; situation: string; adult?: true; code?: string; hidden?: true; background?: true; scene?: string; uploading?: boolean; error?: string
  /** 11/23 사진 태그(쉼표로 이어 쓴 글)·옷차림 단계 — 올리면 자동으로 붙는다(tagSituationImage). tagging = 붙이는 중. */
  tags: string; outfit?: 'dressed' | 'bare'; tagging?: boolean }

/**
 * 상황별 사진(10/28, 위프·베이비챗식) — 사진 한 장 + 상황 설명(+ 선택 키워드). 대화가 그 상황이 되면 AI 가 골라 채팅에 한 번 띄운다(10/31).
 * 사진은 고르자마자 올리고(uploadSituationImage) 폼에는 URL 만 JSON 으로 싣는다.
 */
export function SituationImagesEditor({ defaultValue, scenes = [] }: { defaultValue: SituationImage[]; scenes?: string[] }) {
  const t = useT()
  const uid = useId()
  const [rows, setRows] = useState<Row[]>(() => defaultValue.map((e, id) => ({ id, image: e.image, keywords: e.keywords.join(', '), situation: e.situation ?? '', adult: e.adult, code: e.code, hidden: e.hidden, background: e.background, scene: e.scene, tags: (e.tags ?? []).join(', '), outfit: e.outfit })))
  const [nextId, setNextId] = useState(defaultValue.length)
  const idRef = useRef(defaultValue.length)
  const patch = (id: number, p: Partial<Row>) => setRows(rs => rs.map(r => (r.id === id ? { ...r, ...p } : r)))
  // 앞 칸에 사진을 다 올려야 다음 칸을 연다(10/28) — 빈 칸만 쌓이지 않게.
  const canAdd = rows.every(r => r.image && !r.uploading)
  const value = rows.filter(r => r.image).map(r => ({ image: r.image, situation: r.situation.trim(), keywords: r.keywords.split(',').map(k => k.trim()).filter(Boolean), ...(r.adult ? { adult: true as const } : {}),
    tags: r.tags.split(',').map(k => k.trim()).filter(Boolean), ...(r.outfit ? { outfit: r.outfit } : {}), ...(r.code?.trim() ? { code: r.code.trim() } : {}), ...(r.hidden ? { hidden: true as const } : {}), ...(r.background ? { background: true as const } : {}), ...(r.scene ? { scene: r.scene } : {}) }))

  const pick = async (id: number, file: File | undefined, hint = '') => {
    if (!file) return
    patch(id, { uploading: true, error: undefined })
    const fd = new FormData()
    fd.set('file', await shrinkImage(file))
    try {
      const r = await tracked(uploadSituationImage(fd))
      patch(id, 'url' in r ? { image: r.url, uploading: false, tagging: true, tags: '', outfit: undefined } : { error: r.error, uploading: false })
      if (!('url' in r)) return
      // 11/23 사용자: 사진을 올리면 태그가 자동으로 — 비전 AI 가 사진을 보고 태그·옷차림을 붙이고, 상황 설명이 비어 있으면 한 줄을 채운다. 꺼져 있거나 실패하면 조용히 넘어간다.
      const tagged = await tagSituationImage(r.url, hint).catch(() => ({ off: true as const }))
      setRows(rs => rs.map(x => x.id !== id || x.image !== r.url ? x : 'off' in tagged ? { ...x, tagging: false }
        : { ...x, tagging: false, tags: tagged.tags.join(', '), outfit: tagged.outfit, situation: x.situation.trim() || tagged.situation, ...(tagged.adult ? { adult: true as const } : {}) }))
    } catch { patch(id, { error: '사진을 올리지 못했어요.', uploading: false, tagging: false }) }
  }

  // 11/18 여러 장 한 번에(바베챗처럼) — 고른 파일마다 칸을 바로 만들고 3장씩 올린다. 파일 이름을 상황 설명에 미리 넣는다(IMG_1234·해시 같은 이름은 빈칸).
  const [notice, setNotice] = useState('')
  const [sel, setSel] = useState<Set<number>>(new Set())
  const [describing, setDescribing] = useState(false)
  const bulk = async (files: File[]) => {
    const take = files.slice(0, Math.max(0, SITUATION_LIMITS.entries - rows.length))
    // 11/18 한도를 넘친 사진은 말없이 버리지 않고 알린다.
    setNotice(files.length > take.length ? t('사진은 {max}장까지 넣을 수 있어요. {n}장은 올리지 않았어요.', { max: SITUATION_LIMITS.entries, n: files.length - take.length }) : '')
    if (!take.length) return
    const start = Math.max(idRef.current, nextId)
    idRef.current = start + take.length
    setNextId(start + take.length)
    const label = (f: File) => {
      const base = f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim()
      return /^(img|dsc|image|photo|screenshot|스크린샷|kakaotalk)\b|^[0-9a-f\s]{12,}$|^\d[\d\s]*$/i.test(base) ? '' : base.slice(0, SITUATION_LIMITS.situationLength)
    }
    // 12/8 크랙식 파일 이름 '분류_상황'(예: 에리_기쁨.jpg) → 코드 에리_기쁨 · 키워드 [에리, 기쁨] · 상황 '에리 기쁨'.
    const classify = (f: File) => { const m = /^([^_]+)_(.+)$/.exec(f.name.replace(/\.[^.]+$/, '').trim()); return m ? { code: `${m[1]!.trim()}_${m[2]!.trim()}`.slice(0, 40), keywords: `${m[1]!.trim()}, ${m[2]!.trim()}` } : null }
    setRows(rs => [...rs, ...take.map((f, i) => { const c = classify(f); return { id: start + i, image: '', keywords: c?.keywords ?? '', situation: label(f), uploading: true, tags: '', ...(c ? { code: c.code } : {}) } })])
    let next = 0
    const worker = async () => { while (next < take.length) { const i = next++; await pick(start + i, take[i], label(take[i]!)) } }
    await Promise.all([worker(), worker(), worker()])
  }

  return (
    <div className="stack" style={{ gap: 12 }}>
      <input type="hidden" name="situationImages" value={JSON.stringify(value)} />
      {/* 12/8 에덴 일괄 편집 — 사진을 골라 한꺼번에 공개/비공개·배경·시작 설정·AI 설명·빼기. */}
      {rows.some(r => r.image) && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', fontSize: 13 }}>
        <button type="button" onClick={() => setSel(sel.size === rows.length ? new Set() : new Set(rows.map(r => r.id)))} style={bulkBtn}>{sel.size === rows.length ? t('선택 해제') : t('전체 선택')}</button>
        {sel.size > 0 && <>
          <span style={{ color: 'var(--color-text-secondary)' }}>{t('{n}장 선택', { n: sel.size })}</span>
          <button type="button" style={bulkBtn} onClick={() => setRows(rs => rs.map(r => sel.has(r.id) ? { ...r, hidden: true } : r))}>{t('비공개')}</button>
          <button type="button" style={bulkBtn} onClick={() => setRows(rs => rs.map(r => sel.has(r.id) ? { ...r, hidden: undefined } : r))}>{t('공개')}</button>
          <button type="button" style={bulkBtn} onClick={() => setRows(rs => rs.map(r => sel.has(r.id) ? { ...r, background: r.background ? undefined : true } : r))}>{t('배경 켜기/끄기')}</button>
          {scenes.length > 0 && <select defaultValue="" onChange={e => { const v = e.target.value; if (v === '#') return; setRows(rs => rs.map(r => sel.has(r.id) ? { ...r, scene: v || undefined } : r)); e.target.value = '#' }} style={{ ...bulkBtn, padding: '0 6px' }}>
            <option value="#">{t('시작 설정 지정')}</option><option value="">{t('모든 시작')}</option>{scenes.map(sc => <option key={sc} value={sc}>{sc}</option>)}
          </select>}
          <button type="button" style={bulkBtn} disabled={describing} onClick={async () => {
            setDescribing(true)
            for (const r of rows.filter(x => sel.has(x.id) && x.image)) {
              const d = await describeSituationImage(r.image).catch(() => null)
              if (d && !('error' in d)) setRows(rs => rs.map(x => x.id === r.id ? { ...x, situation: d.situation || x.situation, tags: d.tags.join(', '), outfit: d.outfit, ...(d.adult ? { adult: true as const } : {}) } : x))
            }
            setDescribing(false)
          }}>{describing ? t('설명 만드는 중…') : t('AI 설명 생성')}</button>
          <button type="button" style={bulkBtn} onClick={() => { setRows(rs => rs.filter(r => !sel.has(r.id))); setSel(new Set()) }}>{t('선택 빼기')}</button>
        </>}
      </div>}
      {/* 12/8 크랙 배치표 — 코드가 '분류_상황'인 사진을 분류(줄) × 상황(칸)으로 한눈에. */}
      <PlacementTable rows={rows} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 12 }}>
        {rows.map(r => (
          <div key={r.id} className="stack" style={{ gap: 8 }}>
            {/* 사진 칸(label)과 버튼을 형제로 둔다 — label 안의 버튼은 파일 고르기를 열지 못한다. */}
            <div style={{ position: 'relative' }}>
              <input type="checkbox" aria-label={t('사진 선택')} checked={sel.has(r.id)} onChange={e => setSel(s => { const n = new Set(s); if (e.target.checked) n.add(r.id); else n.delete(r.id); return n })}
                style={{ position: 'absolute', top: 10, left: 10, zIndex: 2, width: 20, height: 20 }} />
              <label htmlFor={`${uid}-${r.id}`} style={{ position: 'relative', display: 'grid', placeItems: 'center', aspectRatio: '1 / 1', borderRadius: 'var(--radius-md)', overflow: 'hidden', cursor: 'pointer',
                background: 'var(--color-surface-2)', border: r.image ? 0 : '1.5px dashed var(--color-border-strong)', color: 'var(--color-text-tertiary)' }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {r.image ? <img src={r.image} alt="" loading="lazy" decoding="async" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
                  : <span className="t-caption">{r.uploading ? t('올리는 중…') : t('사진 고르기')}</span>}
              </label>
              <input id={`${uid}-${r.id}`} type="file" hidden accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif"
                onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; void pick(r.id, f, r.situation) }} />
              <div style={{ position: 'absolute', top: 8, right: 8, display: 'flex', gap: 6 }}>
                <label htmlFor={`${uid}-${r.id}`} role="button" tabIndex={0} aria-label={t('상황 사진 바꾸기')} style={iconBtn}
                  onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.currentTarget.click() } }}>
                  <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" /></svg>
                </label>
                <button type="button" aria-label={t('상황 사진 빼기')} onClick={() => setRows(rs => rs.filter(x => x.id !== r.id))} style={iconBtn}>
                  <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 7h16M10 11v6M14 11v6M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></svg>
                </button>
              </div>
            </div>
            <textarea value={r.situation} onChange={e => patch(r.id, { situation: e.target.value })} aria-label={t('상황 설명')} maxLength={SITUATION_LIMITS.situationLength} rows={2} className="small-placeholder"
              placeholder={t('어떤 상황에 띄울까요? 예) 비 맞고 돌아와 젖은 셔츠 차림일 때')}
              style={{ ...box(false), padding: '10px 12px', fontSize: fieldFont, color: 'var(--color-text-primary)', outline: 'none', width: '100%', resize: 'vertical', fontFamily: 'inherit' }} />
            <input value={r.keywords} onChange={e => patch(r.id, { keywords: e.target.value })} aria-label={t('상황 키워드')} maxLength={110} className="small-placeholder"
              placeholder={t('키워드 (선택, 쉼표로) 예) 비, 우산')}
              style={{ ...box(false), padding: '10px 12px', fontSize: fieldFont, color: 'var(--color-text-primary)', outline: 'none', width: '100%' }} />
            <input value={r.tagging ? '' : r.tags} onChange={e => patch(r.id, { tags: e.target.value })} aria-label={t('사진 태그')} maxLength={60} disabled={r.tagging} className="small-placeholder"
              placeholder={r.tagging ? t('태그 붙이는 중…') : t('태그 (선택, 쉼표로)')}
              style={{ ...box(false), padding: '10px 12px', fontSize: fieldFont, color: 'var(--color-text-primary)', outline: 'none', width: '100%' }} />
            {/* 12/19 설명·키워드·태그·코드가 모두 비면 서버가 그 사진을 저장하지 않는다(대화에서 고를 근거가 없다) — 말없이 사라지지 않게 알린다. 자동 태그는 꺼져 있다(11/24). */}
            {r.image && !r.uploading && !r.tagging && !r.situation.trim() && !r.keywords.trim() && !r.tags.trim() && !r.code?.trim()
              && <p role="note" className="t-caption" style={{ margin: 0, color: 'var(--color-danger)' }}>{t('설명·키워드·태그 중 하나는 적어야 저장돼요.')}</p>}
            {/* 12/8 다른 플랫폼 이식 — 이미지 코드·비공개·배경·시작 설정은 '더보기' 안에(칸이 많으면 피로하다). */}
            <details><summary style={{ cursor: 'pointer', fontSize: 13, color: 'var(--color-text-secondary)' }}>{t('더보기')}{(r.code || r.hidden || r.background || r.scene) ? ' •' : ''}</summary>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 6 }}>
              <input value={r.code ?? ''} onChange={e => patch(r.id, { code: e.target.value })} aria-label={t('이미지 코드')} maxLength={40} className="small-placeholder"
                placeholder={t('이미지 코드 (선택) 예) smile — {{img::smile}} 로 불러요')}
                style={{ ...box(false), flex: 1, minWidth: 0, padding: '10px 12px', fontSize: fieldFont, color: 'var(--color-text-primary)', outline: 'none' }} />
              <label style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 4, fontSize: 13, color: 'var(--color-text-secondary)', cursor: 'pointer' }}>
                <input type="checkbox" checked={!!r.hidden} onChange={e => patch(r.id, { hidden: e.target.checked ? true : undefined })} />{t('비공개')}
              </label>
              {scenes.length > 0 && <select value={r.scene ?? ''} onChange={e => patch(r.id, { scene: e.target.value || undefined })} aria-label={t('적용할 시작 설정')} style={{ ...box(false), flex: 'none', maxWidth: 110, padding: '8px', fontSize: 12 }}>
                <option value="">{t('모든 시작')}</option>{[...new Set([...scenes, ...(r.scene ? [r.scene] : [])])].map(sc => <option key={sc} value={sc}>{sc}</option>)}
              </select>}
              <label style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 4, fontSize: 13, color: 'var(--color-text-secondary)', cursor: 'pointer' }}>
                <input type="checkbox" checked={!!r.background} onChange={e => patch(r.id, { background: e.target.checked ? true : undefined })} />{t('배경')}
              </label>
            </div></details>
            {/* 11/14 언베일 전용 체크 — 11/20 사용자: 화면에서 뺐다. 이미 표시된 사진은 값(adult)을 그대로 보낸다. */}
            {r.error && <p role="alert" className="t-caption" style={{ color: 'var(--color-danger)' }}>{t(r.error)}</p>}
          </div>
        ))}
      </div>
      {rows.length < SITUATION_LIMITS.entries && (
        <button type="button" disabled={!canAdd} onClick={() => { const id = Math.max(idRef.current, nextId); idRef.current = id + 1; setRows(rs => [...rs, { id, image: '', keywords: '', tags: '', situation: '' }]); setNextId(id + 1) }}
          style={{ opacity: canAdd ? 1 : 0.45, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, width: '100%', minHeight: 48, padding: '12px 16px', borderRadius: 'var(--radius-button)', border: 0, background: 'var(--color-white)', color: 'var(--color-lavender-700)', fontSize: 'var(--font-body-size)', cursor: canAdd ? 'pointer' : 'not-allowed' }}>
          <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
          {t('상황 사진 추가 ({n}/{max})', { n: rows.length, max: SITUATION_LIMITS.entries })}
        </button>
      )}
      {rows.length < SITUATION_LIMITS.entries && <>
        <input id={`${uid}-bulk`} type="file" hidden multiple accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif"
          onChange={e => { const fs = Array.from(e.target.files ?? []); e.target.value = ''; void bulk(fs) }} />
        <label htmlFor={`${uid}-bulk`} role="button" tabIndex={0} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.currentTarget.click() } }}
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, width: '100%', minHeight: 48, padding: '12px 16px', borderRadius: 'var(--radius-button)', border: '1px solid var(--color-border-strong)', color: 'var(--color-text-primary)', fontSize: 'var(--font-body-size)', cursor: 'pointer' }}>
          <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3M12 4v12M7 9l5-5 5 5" /></svg>
          {t('여러 장 한 번에 올리기')}
        </label>
      </>}
      {notice && <p role="status" className="t-caption" style={{ color: 'var(--color-danger)' }}>{notice}</p>}
    </div>
  )
}

const bulkBtn = { minHeight: 32, padding: '0 10px', borderRadius: 8, border: '1px solid var(--color-border-strong)', background: 'transparent', color: 'var(--color-text-primary)', cursor: 'pointer', fontSize: 13 } as const

/** 12/8 크랙 '이미지 배치표' — 코드 '분류_상황' 사진만 모아 분류 × 상황 표로. 2장 이상일 때만 펼칠 수 있다. */
function PlacementTable({ rows }: { rows: Array<{ id: number; image: string; code?: string }> }) {
  const t = useT()
  const cells = rows.flatMap(r => { const m = r.image && r.code ? /^([^_]+)_(.+)$/.exec(r.code) : null; return m ? [{ cat: m[1]!, sit: m[2]!, image: r.image, id: r.id }] : [] })
  if (cells.length < 2) return null
  const cats = [...new Set(cells.map(c => c.cat))], sits = [...new Set(cells.map(c => c.sit))]
  return (
    <details>
      <summary style={{ cursor: 'pointer', fontSize: 14, color: 'var(--color-text-secondary)' }}>{t('이미지 배치표 (분류 {c} × 상황 {s})', { c: cats.length, s: sits.length })}</summary>
      <div style={{ overflowX: 'auto', marginTop: 8 }}>
        <table style={{ borderCollapse: 'collapse', fontSize: 12 }}>
          <thead><tr><th />{sits.map(s => <th key={s} style={{ padding: 4, fontWeight: 600, whiteSpace: 'nowrap' }}>{s}</th>)}</tr></thead>
          <tbody>{cats.map(c => <tr key={c}><th style={{ padding: 4, textAlign: 'left', whiteSpace: 'nowrap' }}>{c}</th>
            {sits.map(s => { const hit = cells.find(x => x.cat === c && x.sit === s)
              // eslint-disable-next-line @next/next/no-img-element
              return <td key={s} style={{ padding: 2 }}>{hit ? <img src={hit.image} alt="" style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 6, display: 'block' }} /> : <span style={{ display: 'block', width: 56, height: 56, borderRadius: 6, background: 'var(--color-surface-2)' }} />}</td> })}
          </tr>)}</tbody>
        </table>
      </div>
    </details>
  )
}
