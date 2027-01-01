'use client'
import { LORE_LIMITS } from '@miro/domain'
import { INTRO_LIMITS } from '@/lib/intro-dialogue'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, Reorder, motion, useDragControls, useReducedMotion } from 'motion/react'
import { LogoMark, Rows, Switch, useToast } from '@/components/ui'
export { Rows, Switch }
import { duration, ease } from '@/lib/motion/tokens'
import { Line } from '../character/[slug]/sections'
import { msg } from '@/lib/i18n'
import { useT } from '@/lib/i18n/client'
import { shrinkImage } from '@/lib/shrink-image'
import { uploadSituationImage } from './actions'
import { tracked } from './upload-tracker'

/**
 * 만들기 폼의 조각들 (레퍼런스 UI).
 * 공통 규칙: 라벨 왼쪽 위, 필수는 별표, 글자 수는 입력칸 오른쪽 아래 — 눈이 한 줄에서 다음 줄로만 움직인다.
 */

/** 필수 표시용 별표. 색으로만 구분하지 않는다 — aria-hidden 이고 실제 required 는 input 에 있다. */
/** 11/21 사용자: 별표를 키우고 빨간색으로(그 전 회색·0.85em 위첨자). '*' 글자는 원래 위쪽에 앉아 위첨자 없이 둔다. */
export function Star() {
  return <span aria-hidden style={{ color: 'var(--color-danger)', marginLeft: 2, fontSize: '1.15em', lineHeight: 1 }}>*</span>
}

/**
 * 한 칸.
 *
 * 칸은 얇은 테두리의 둥근 상자 (레퍼런스). 라벨은 값 위에 작게 얹는다. 초점이 들어오면 테두리만 희어진다
 * (초점은 흰색이다 — 주황은 상태를 뜻하므로 '선택됨' 과 '초점' 이 같은 색이면 구분이 안 된다).
 * 글자 수는 한도 근처(80%)에서만 나타난다 — 늘 떠 있으면 세라는 뜻이 되어 버린다.
 */
export function LabeledField({ label, required, hint, error, children }: {
  label: string; required?: boolean; hint?: string; error?: string | null; children: ReactNode
}) {
  return (
    <div className="stack" style={{ gap: 4 }}>
      {label && <span className="t-body" style={{ color: error ? 'var(--color-danger)' : 'var(--color-text-primary)', fontWeight: 'var(--label-weight, var(--weight-semibold))', letterSpacing: 'var(--label-tracking, 0)', marginBottom: 4 }}>
        {label}{required && <Star />}
      </span>}
      {children}
      {/* 힌트는 카드(surface-1) 위에 놓인다 — quaternary 는 3.6:1 이라 tertiary 로 (axe). */}
      {hint && !error && <span className="t-micro field-hint" style={{ textTransform: 'none', letterSpacing: 0, color: 'var(--color-text-tertiary)' }}>{hint}</span>}
      {error && (
        <span role="alert" className="t-micro" style={{ textTransform: 'none', letterSpacing: 0, color: 'var(--color-danger)' }}>
          {error}
        </span>
      )}
    </div>
  )
}

/** 입력 상자 (레퍼런스): 얇은 테두리의 둥근 네모. 초점은 한 단 밝은 회색, 오류는 빨강. 채움은 카드보다 한 단 진하게. */
export function box(focused: boolean, invalid?: boolean): React.CSSProperties {
  return {
    background: 'var(--color-surface-2)', borderRadius: 'var(--field-radius, var(--radius-md))',
    border: `var(--field-border-w, 0.5px) solid ${invalid ? 'var(--color-danger)' : focused ? 'var(--color-border-hover)' : 'var(--color-border-strong)'}`,
    transition: 'border-color var(--motion-fast) var(--ease-standard)',
  }
}
/** 칸 안쪽 여백·글자 크기 — 만들기 화면(.create-page)이 토큰으로 키운다(10/19 베이비챗 기준 12px·16px). 다른 화면은 예전 값. */
export const fieldPad = 'var(--field-pad-y, 6px) var(--field-pad-x, 10px)'
export const fieldFont = 'var(--field-font, 14px)'
/** 칩(고르기) 색 — 만들기 화면은 회색 → 고르면 더 흰 회색(10/19). 다른 화면은 예전 주황 선택색. */
const chipOn = 'var(--chip-on-bg, var(--color-accent))', chipOnFg = 'var(--chip-on-fg, var(--color-accent-on))'
const chipOff = 'var(--chip-bg, var(--color-surface-2))', chipOffFg = 'var(--chip-fg, var(--color-text-secondary))'
const chipFont = 'var(--chip-font, var(--font-caption))', chipWeightOff = 'var(--chip-weight, var(--weight-regular))'

/** 11/20 창작자(종량제): 몇 자까지 쓸 수 있는지 처음부터 보여야 한다 — 늘 보이고, 한도에 닿으면 빨강. */
export function Counter({ length, max }: { length: number; max: number }) {
  return (
    <span className="t-micro" style={{
      textTransform: 'none', letterSpacing: 0, flexShrink: 0,
      color: length >= max ? 'var(--color-danger)' : 'var(--color-text-tertiary)',
    }}>
      {length.toLocaleString('en-US')}/{max.toLocaleString('en-US')}
    </span>
  )
}

/** 한 줄 입력. */
export function CountedInput({ name, placeholder, max, defaultValue = '', required, invalid, ariaLabel }: {
  name: string; placeholder?: string; max: number; defaultValue?: string; required?: boolean; invalid?: boolean; ariaLabel?: string
}) {
  const [value, setValue] = useState(defaultValue)
  const [focused, setFocused] = useState(false)
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: fieldPad, ...box(focused, invalid) }}>
      <input name={name} aria-label={ariaLabel ?? placeholder} value={value} onChange={(e) => setValue(e.target.value)} maxLength={max}
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        placeholder={placeholder} required={required} autoComplete="off"
        style={{ flex: 1, minWidth: 0, background: 'none', border: 0, outline: 'none', color: 'var(--color-text-primary)', fontSize: fieldFont }} />
      <Counter length={value.length} max={max} />
    </div>
  )
}

/** 여러 줄 입력. 같은 상자 규칙. */
export function CountedTextArea({ name, placeholder, max, rows = 3, defaultValue = '', ariaLabel }: {
  name: string; placeholder: string; max: number; rows?: number; defaultValue?: string; ariaLabel?: string
}) {
  const [value, setValue] = useState(defaultValue)
  const [focused, setFocused] = useState(false)
  return (
    <div style={{ padding: fieldPad, paddingBottom: 'var(--field-pad-b, 3px)', ...box(focused) }}>
      <textarea name={name} aria-label={ariaLabel ?? placeholder} value={value} onChange={(e) => setValue(e.target.value)} maxLength={max} rows={rows} placeholder={placeholder}
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        style={{
          width: '100%', background: 'none', border: 0, outline: 'none', resize: 'none',
          color: 'var(--color-text-primary)', fontSize: fieldFont, lineHeight: 1.5, fontFamily: 'inherit',
        }} />
      <div style={{ display: 'flex', justifyContent: 'flex-end', minHeight: 14 }}>
        <Counter length={value.length} max={max} />
      </div>
    </div>
  )
}

/**
 * 캐릭터 이미지 — 첫 장은 큰 칸(대표), 그 아래 작은 줄에 나머지와 '+' 칸. 최대 maxCount 장.
 * 12/29 사용자: 원하는 만큼 — 고르는 즉시 한 장씩 올리고 폼에는 주소(keptImages, 대표부터 순서대로)만 싣는다. 저장 한 번에 파일을 몰아 보내면 요청 한도(32MB)에 걸린다.
 */
type Picked = { id: number; url: string; /** 서버에 올라간 주소. 올리는 중이면 null. */ saved: string | null }

export function ImagePicker({ label, maxCount = 5, required, existing = [] }: {
  label: string; maxCount?: number; required?: boolean
  /** 편집 화면에서 이미 저장된 사진 URL — 새로 고르지 않으면 그대로 유지된다. */
  existing?: string[]
}) {
  // 11/21 사용자(단계 줄이기): '+'·대표 사진을 누르면 시트('기기에서 가져오기' 하나뿐) 없이 바로 사진 고르기를 연다. 시트의 저작권 경고는 옆 안내 4줄에 이미 있다.
  const pick = () => pickerRef.current?.click()
  const [items, setItems] = useState<Picked[]>(() => existing.map((url, id) => ({ id, url, saved: url })))
  const [failed, setFailed] = useState<{ n: number; reason: string } | null>(null)
  const nextId = useRef(existing.length)
  const gone = useRef(new Set<number>())   // 올라가기 전에 지운 사진
  const left = useRef(false)
  const toast = useToast()
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [overIndex, setOverIndex] = useState<number | null>(null)
  const markRef = useRef<HTMLInputElement>(null)
  const pickerRef = useRef<HTMLInputElement>(null)
  const mounted = useRef(false)
  const inputId = useId()
  const reduce = useReducedMotion()
  const t = useT()
  const main = items[0]?.url ?? null
  // 11/21 사용자: 빈 사진 칸을 더 크게(180px·32.3cqw → 220px·44cqw).
  const side = main ? 'min(280px, 50cqw)' : 'min(220px, 44cqw)'
  const full = items.length >= maxCount

  // 올라간 사진이 바뀌면 폼에 알린다 — 글자 입력이 아니라서 오른쪽 미리보기와 초안 보관이 모른다.
  const savedKey = items.flatMap(it => it.saved ?? []).join('\n')
  useEffect(() => {
    if (mounted.current) markRef.current?.dispatchEvent(new Event('change', { bubbles: true }))
    mounted.current = true
  }, [savedKey])
  useEffect(() => { left.current = false; return () => { left.current = true } }, [])   // 화면을 떠나면 남은 사진은 올리지 않는다

  const add = async (files: File[]) => {
    const take = files.slice(0, Math.max(0, maxCount - items.length))
    setFailed(files.length > take.length ? { n: files.length - take.length, reason: t('사진은 {max}장까지 넣을 수 있어요.', { max: maxCount }) } : null)
    const added = take.map(file => ({ id: nextId.current++, url: URL.createObjectURL(file), saved: null, file }))
    if (!added.length) return
    setItems(xs => [...xs, ...added.map(({ file: _, ...item }) => item)])
    let next = 0, lost = 0
    const worker = async () => {
      while (next < added.length) {
        const { id, url, file } = added[next++]!
        if (left.current || gone.current.has(id)) continue
        const fd = new FormData()
        fd.set('file', await shrinkImage(file))
        // 여러 장을 올리다 한 번 끊긴 것은 한 번 더 해 본다.
        const r = await uploadSituationImage(fd).catch(() => uploadSituationImage(fd)).catch(() => ({ error: msg('사진을 올리지 못했어요.') }))
        if ('url' in r) setItems(xs => xs.map(it => (it.id === id ? { ...it, saved: r.url } : it)))
        else {
          URL.revokeObjectURL(url)
          setItems(xs => xs.filter(it => it.id !== id))
          lost++
          setFailed(f => ({ n: (f?.n ?? 0) + 1, reason: t(r.error) }))
        }
      }
    }
    await tracked(Promise.all([worker(), worker(), worker()]))
    // 올리는 동안 저장을 눌러 화면이 넘어가도 보이게 토스트로도 알린다.
    if (lost) toast(t('{n}장을 올리지 못했어요.', { n: lost }))
  }

  const removeAt = (i: number) => {
    const item = items[i]
    if (!item) return
    if (item.url.startsWith('blob:')) URL.revokeObjectURL(item.url)
    gone.current.add(item.id)
    setItems(xs => xs.filter(it => it.id !== item.id))
  }

  const reorder = (from: number, to: number) => {
    if (from === to) return
    setItems(xs => { const next = [...xs]; const [moved] = next.splice(from, 1); if (moved) next.splice(to, 0, moved); return next })
  }
  const dragHandlers = (i: number) => ({
    draggable: true,
    onDragStart: (e: React.DragEvent) => { setDragIndex(i); e.dataTransfer.effectAllowed = 'move' },
    onDragOver: (e: React.DragEvent) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (overIndex !== i) setOverIndex(i) },
    onDragLeave: () => setOverIndex((v) => (v === i ? null : v)),
    onDrop: (e: React.DragEvent) => { e.preventDefault(); if (dragIndex !== null) reorder(dragIndex, i); setDragIndex(null); setOverIndex(null) },
    onDragEnd: () => { setDragIndex(null); setOverIndex(null) },
  })

  return (
    <>
      {/* 대표부터 순서대로 — 저장(resolveCharacterImages)이 이 주소 목록을 그대로 쓴다. */}
      <input ref={markRef} type="hidden" />
      {items.map(it => it.saved && <input key={it.id} type="hidden" name="keptImages" value={it.saved} />)}
      {/* 대표 사진 — 가운데 정사각형 한 칸. 눌러서 시트를 연다. 고른 사진은 살짝 커진 채로 나타나 제자리에 앉는다.
          다른 사진을 이 위로 드래그해 놓으면 그 사진이 대표가 된다. 드래그(div)와 클릭(button)을 분리한다 — framer motion 의 pan 이벤트가 네이티브 onDragStart 와 충돌한다. */}
      {/* 10/28: 대표 사진 옆에 추가 사진·'+' 를 둔다. 빈 칸은 작게. */}
      {/* 폰에서도 같은 모양 — 칸·'+'·글씨를 줄 폭(cqw)에 비례해 줄인다(넓으면 180px·56px·16px 에서 멈춤). */}
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, containerType: 'inline-size' }}>
      <div {...(main ? dragHandlers(0) : {})} style={{ position: 'relative', width: side, flex: 'none', cursor: main ? 'grab' : undefined }}>
        <motion.button type="button" onClick={pick} aria-label={main ? t('{label} 대표 사진 바꾸기 (드래그로 순서 변경 가능)', { label }) : label}
          whileTap={reduce ? undefined : { scale: 0.98 }}
          style={{
            position: 'relative', overflow: 'hidden', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6,
            width: side, aspectRatio: '1 / 1', cursor: main ? 'grab' : 'default', background: 'var(--color-surface-2)',
            borderWidth: 1.5,
            borderColor: overIndex === 0 && dragIndex !== null && dragIndex !== 0 ? 'var(--color-border-hover)' : main ? 'transparent' : 'var(--color-border-strong)',
            borderStyle: main ? 'solid' : 'dashed',
            opacity: dragIndex === 0 ? 0.5 : 1,
            transition: 'border-color var(--motion-fast) var(--ease-standard)',
            borderRadius: 'var(--radius-lg)', color: 'var(--color-text-tertiary)',
          }}>
          <AnimatePresence initial={false}>
            {main && (
              // eslint-disable-next-line @next/next/no-img-element
              <motion.img key={main} src={main} alt="" draggable={false}
                initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 1.08 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, transition: { duration: duration.fast } }}
                transition={{ duration: duration.normal, ease: ease.enter }}
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
            )}
          </AnimatePresence>
          <AnimatePresence initial={false}>
            {!main && (
              <motion.span key="empty" exit={{ opacity: 0, transition: { duration: duration.fast } }}
                style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                {/* 10/28: 빈 칸엔 미로 로고만 — 사진은 아래 '+' 로 넣는다(사용자 요청). */}
                <span style={{ opacity: 0.35 }}><LogoMark size={72} /></span>
              </motion.span>
            )}
          </AnimatePresence>
        </motion.button>
        {main && <RemovePhoto label={t('대표 사진 지우기')} onClick={() => removeAt(0)} />}
      </div>

      {/* 11/21 사용자: 사진 칸을 키우면서 옆을 다시 짰다 — 맨 위 흰 '업로드' 버튼(칸 폭 전체), 그 아래 안내(줄바꿈 허용·글씨 키움), 추가 사진. */}
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
      {!full && <button type="button" onClick={pick} aria-label={t('사진 추가')}
        style={{ alignSelf: 'flex-start', width: '70%', minWidth: 120, minHeight: 48, borderRadius: 10, border: 0, background: 'var(--color-text-primary)', color: 'var(--color-bg)', cursor: 'pointer', font: 'inherit', fontSize: 16, fontWeight: 700 }}>{/* 11/21 사용자: 칸 폭 전체 → 오른쪽을 줄여 70%·왼쪽 정렬 */}
        {t('업로드')}
      </button>}
      {/* 10/28: 넣기 전에 어떤 사진이 되는지 알린다. */}
      <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 4, color: 'var(--color-text-tertiary)', fontSize: 'clamp(13px, 3.6cqw, 16px)', lineHeight: 1.45, wordBreak: 'keep-all' }}>
        {/* 11/21 사용자: 같은 뜻을 다른 말로(조금 더 짧게). */}
        <li>{t('PNG·JPG·WebP·HEIC 형식만 올릴 수 있어요')}</li>
        <li>{t('한 번에 여러 장, 원하는 만큼 넣을 수 있어요')}</li>
        <li>{t('정사각형(1:1)이 가장 좋고, 장당 20MB까지예요')}</li>
        <li>{t('규정에 맞지 않는 사진은 내려갈 수 있어요')}</li>
        <li>{t('남의 그림·사진은 허락을 받은 뒤 올려 주세요')}</li>
      </ul>
      </div>
      </div>
      {/* 12/29 사용자: 여러 장을 넣고 지울 수 있게 — 전에도 다섯 장까지 됐지만 한 장을 올리면 더 넣는 칸이 안 보였고, 대표 사진은 지울 수 없었다.
          대표 아래 한 줄: 나머지 사진(× 로 지우기, 드래그로 순서) + 빈 '+' 칸. */}
      {items.length > 0 && (
        <ul aria-label={t('추가 사진')} style={{ listStyle: 'none', margin: '12px 0 0', padding: 0, display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 88px))', gap: 8 }}>
          <AnimatePresence initial={false}>
            {items.slice(1).map((it, i) => (
              // 드래그(li, 네이티브)와 애니메이션(motion.div)을 분리한다 — 대표 사진 칸과 같은 이유.
              <li key={it.id} {...dragHandlers(i + 1)} style={{ opacity: dragIndex === i + 1 ? 0.5 : 1, cursor: 'grab' }}>
                <motion.div initial={reduce ? false : { opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} transition={{ duration: duration.fast }}
                  style={{ position: 'relative', aspectRatio: '1 / 1', borderRadius: 10, overflow: 'hidden', background: 'var(--color-surface-2)',
                    border: `1.5px solid ${overIndex === i + 1 && dragIndex !== null && dragIndex !== i + 1 ? 'var(--color-border-hover)' : 'transparent'}` }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={it.url} alt="" loading="lazy" decoding="async" draggable={false} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', opacity: it.saved ? 1 : 0.45 }} />
                  <RemovePhoto label={t('{n}번째 사진 지우기', { n: i + 2 })} onClick={() => removeAt(i + 1)} />
                </motion.div>
              </li>
            ))}
          </AnimatePresence>
          {!full && <li>
            <button type="button" onClick={pick} aria-label={t('사진 추가')}
              style={{ display: 'grid', placeItems: 'center', alignContent: 'center', gap: 2, width: '100%', aspectRatio: '1 / 1', padding: 0, borderRadius: 10, border: '1.5px dashed var(--color-border-strong)', background: 'var(--color-surface-2)', color: 'var(--color-text-secondary)', font: 'inherit', fontSize: 13, cursor: 'pointer' }}>
              <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
              {t('추가')}
            </button>
          </li>}
        </ul>
      )}

      {items.some(it => !it.saved) && <p role="status" className="t-caption" style={{ margin: '8px 0 0', color: 'var(--color-text-secondary)' }}>{t('사진 올리는 중 {done}/{total}', { done: items.filter(it => it.saved).length, total: items.length })}</p>}
      {failed && <p role="alert" className="t-caption" style={{ margin: '8px 0 0', color: 'var(--color-danger)' }}>{t('{n}장을 올리지 못했어요.', { n: failed.n })} {failed.reason}</p>}

      {/* 고르기 input 은 시트 밖에 둔다 — 대표 사진 칸을 누르면 시트 없이 바로 연다(10/28). */}
      <input ref={pickerRef} id={inputId} type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif" hidden
        onChange={e => { const files = Array.from(e.target.files ?? []); e.target.value = ''; void add(files) }} />
    </>
  )
}

/** 사진 오른쪽 위의 × — 보이는 크기 26px, 누르는 자리 40px. */
function RemovePhoto({ label, onClick }: { label: string; onClick: () => void }) {
  return <button type="button" aria-label={label} onClick={onClick}
    style={{ position: 'absolute', top: 0, right: 0, zIndex: 1, display: 'grid', placeItems: 'center', width: 40, height: 40, padding: 0, border: 0, background: 'none', cursor: 'pointer' }}>
    <span aria-hidden style={{ display: 'grid', placeItems: 'center', width: 26, height: 26, borderRadius: 13, background: 'rgb(0 0 0 / .65)', color: '#fff' }}>
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
    </span>
  </button>
}

/**
 * 태그 입력 — 분위기·스타일 같은 복수 선택값. 칩으로 쌓이고, 값은 쉼표로 이어 hidden 에 싣는다.
 * Enter 나 쉼표로 추가. 한도에 닿으면 입력이 닫힌다.
 */
export function TagInput({ name, placeholder, max, maxLength = 20, defaultValue = [] }: {
  name: string; placeholder: string; max: number; maxLength?: number; defaultValue?: string[]
}) {
  const [tags, setTags] = useState<string[]>(defaultValue)
  const [draft, setDraft] = useState('')
  const full = tags.length >= max
  const t = useT()
  function commit() {
    const tag = draft.trim().replace(/^#/, '').slice(0, maxLength)
    if (!tag || tags.includes(tag) || full) { setDraft(''); return }
    setTags([...tags, tag]); setDraft('')
  }
  return (
    <div className="stack" style={{ gap: 8 }}>
      <input type="hidden" name={name} value={tags.join(',')} />
      {tags.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {tags.map((tag) => (
            <button key={tag} type="button" onClick={() => setTags(tags.filter((x) => x !== tag))} aria-label={t('{tag} 지우기', { tag })} className="hit"
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 4, padding: '5px 10px', borderRadius: 'var(--radius-sm)', border: 0,
                background: 'var(--color-surface-3)', color: 'var(--color-text-primary)', fontSize: 'var(--font-caption)', cursor: 'pointer',
              }}>
              #{tag}
              <svg aria-hidden width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          ))}
        </div>
      )}
      {!full && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: fieldPad, ...box(false) }}>
          <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={placeholder} maxLength={maxLength} autoComplete="off"
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); commit() } }}
            style={{ flex: 1, minWidth: 0, background: 'none', border: 0, outline: 'none', color: 'var(--color-text-primary)', fontSize: fieldFont }} />
          <button type="button" onClick={commit} className="t-caption hit"
            style={{ background: 'none', border: 0, padding: '2px 4px', color: 'var(--color-text-secondary)', cursor: 'pointer' }}>
            {t('+ 추가 {count}/{max}', { count: tags.length, max })}
          </button>
        </div>
      )}
      {full && <span className="t-micro" style={{ textTransform: 'none', letterSpacing: 0, color: 'var(--color-text-tertiary)' }}>{tags.length}/{max}</span>}
    </div>
  )
}

/** 여러 개 중 하나. 고른 칩만 주황. 줄바꿈해서 늘어놓는다 (관계 단계처럼 많을 때). */
export function ChoiceChips({ name, options, value, onChange, columns, pill = false }: {
  name?: string; options: Array<{ value: string; label: string }>; value: string; onChange: (v: string) => void; columns?: number; pill?: boolean
}) {
  const reduce = useReducedMotion()
  return (
    <div style={columns
      ? { display: 'grid', gridTemplateColumns: `repeat(${columns}, 1fr)`, gap: 6 }
      : { display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      {name && <input type="hidden" name={name} value={value} />}
      {options.map((o) => {
        const on = o.value === value
        return (
          <motion.button key={o.value} type="button" onClick={() => onChange(o.value)} aria-pressed={on}
            whileTap={reduce ? undefined : { scale: 0.97 }}
            style={{
              minHeight: pill ? 32 : 44, padding: pill ? '4px 12px' : '6px 12px', cursor: 'pointer', borderRadius: pill ? 999 : 'var(--chip-radius, var(--radius-button))',
              fontSize: chipFont, fontWeight: on ? 'var(--weight-semibold)' : chipWeightOff,
              background: on ? chipOn : chipOff,
              border: 0,
              color: on ? chipOnFg : chipOffFg,
            }}>
            {o.label}
          </motion.button>
        )
      })}
    </div>
  )
}

/**
 * 상황 예시 — 채팅처럼 쌓는다. 아래에서 화자(내레이터·유저·캐릭터)를 고르고 한 마디씩 올린다.
 * 올린 말은 말풍선으로 보이고, 연필로 고치고 휴지통으로 지운다. 상세 페이지가 같은 모양으로 보여준다.
 */
export function DialogueEditor({ name, characterName, defaultValue = [], fill = false, header, onCharacterCountChange, intro = false, emptyHint }: {
  name: string; characterName: string; defaultValue?: Turn[]
  /** 12/19 한 줄도 없을 때 보일 안내(추가 시작 설정: 인트로가 없으면 그 설정이 저장되지 않는다). */
  emptyHint?: string
  /** 전체 화면: 목록이 남는 높이를 채우며 스크롤되고, 입력은 바닥에 붙는다. */
  fill?: boolean
  /** 목록 위에 얹을 것 (첫 장면). */
  header?: React.ReactNode
  intro?: boolean
  onCharacterCountChange?: (count: number) => void
}) {
  const [turns, setTurns] = useState<Turn[]>(defaultValue)
  useEffect(() => { onCharacterCountChange?.(turns.reduce((sum, turn) => sum + turn.text.length, 0)) }, [turns, onCharacterCountChange])
  const [role, setRole] = useState<Turn['role']>('character')
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<number | null>(null)
  const [editText, setEditText] = useState('')
  const draftRef = useRef<HTMLTextAreaElement>(null)
  const t = useT()
  const who = characterName || t('캐릭터')
  // 고른 글자를 *별표* 로 감싼다 — 채팅과 같은 규칙: 별표 안은 옅은 서술이 된다. 고른 게 없으면 별표 한 쌍을 넣고 그 사이에 커서를 둔다.
  // 포커스는 옮기지 않는다 — 버튼이 mousedown 에서 포커스를 뺏지 않으므로 커서는 입력창에 그대로 있다.
  // 프로그램으로 focus() 를 부르면 macOS 크로미움에서 한글 입력기가 붙지 않아 영문만 찍히는 일이 있었다.
  const wrapNarration = () => {
    const el = draftRef.current
    if (!el) return
    if (document.activeElement !== el) el.focus()
    commit(el)
    const a = el.selectionStart ?? el.value.length, b = el.selectionEnd ?? el.value.length
    // 값을 직접 갈아끼우지 않고 브라우저 편집 명령으로 넣는다 — input 이벤트로 상태에 반영된다.
    const ok = document.execCommand('insertText', false, `*${el.value.slice(a, b)}*`)
    if (!ok) setDraft(`${el.value.slice(0, a)}*${el.value.slice(a, b)}*${el.value.slice(b)}`)
    // 고른 글자가 없었으면 커서를 별표 사이에 둔다. 넣은 직후의 실제 커서에서 계산해야 조합 확정으로 밀린 만큼이 반영된다.
    const end = el.selectionEnd ?? el.value.length
    const caret = a === b ? end - 1 : end
    requestAnimationFrame(() => el.setSelectionRange(caret, caret))
  }
  // 한글 조합 중인 마지막 글자를 확정한다 — 값을 바꾸기 전에 안 하면 IME 가 그 글자를 새 값 위에 다시 얹는다.
  const commit = (el: HTMLTextAreaElement) => { if (document.activeElement === el) { el.blur(); el.focus() } }
  // 입력창 옆 버튼들은 눌러도 포커스를 가져가지 않는다 — 한글 조합과 커서가 입력창에 남는다.
  const keepFocus = (e: React.MouseEvent) => e.preventDefault()
  const label = (r: Turn['role']) => (r === 'narrator' ? t('내레이터') : r === 'user' ? t('유저') : who)
  const totalCharacters = turns.reduce((sum, turn) => sum + turn.text.length, 0)
  const remaining = intro ? Math.max(0, INTRO_LIMITS.total - totalCharacters) : 500
  const maxTurns = intro ? INTRO_LIMITS.lines : MAX_TURNS, lineMax = intro ? INTRO_LIMITS.total : 500
  const full = turns.length >= maxTurns || remaining === 0

  const add = () => {
    const el = draftRef.current
    if (el) commit(el)
    const text = (el?.value ?? draft).trim()
    if (!text || full || (intro && text.length > remaining)) return
    setTurns([...turns, { role, text: text.slice(0, lineMax) }]); setDraft('')
  }
  const remove = (i: number) => { setTurns(turns.filter((_, j) => j !== i)); if (editing === i) setEditing(null) }
  const startEdit = (i: number) => { setEditing(i); setEditText(turns[i]!.text) }
  const commitEdit = () => {
    if (editing === null) return
    const text = editText.trim()
    if (intro && totalCharacters - turns[editing]!.text.length + text.length > INTRO_LIMITS.total) return
    setTurns(text ? turns.map((turn, j) => (j === editing ? { ...turn, text } : turn)) : turns.filter((_, j) => j !== editing))
    setEditing(null)
  }
  // 한글 조합 중 Enter 는 글자 확정이지 전송이 아니다.
  const onEnter = (e: React.KeyboardEvent<HTMLTextAreaElement>, fn: () => void) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.nativeEvent.isComposing) { e.preventDefault(); fn() }
  }

  return (
    <div className="stack" style={{ gap: 12, ...(fill ? { height: '100%' } : {}) }}>
      {/* 12/19 입력창에 적고 올리기(↑)를 안 누른 글도 저장값에 싣는다 — 전에는 말없이 빠졌고, 그 줄뿐인 추가 시작 설정은 통째로 사라졌다. */}
      <input type="hidden" name={name} value={JSON.stringify(draft.trim() && !full && !(intro && draft.trim().length > remaining) ? [...turns, { role, text: draft.trim().slice(0, lineMax) }] : turns)} />
      <div style={fill ? { flex: 1, minHeight: 0, overflowY: 'auto', overscrollBehaviorY: 'contain', paddingBottom: 8 } : undefined}>
      {header}
      {emptyHint && turns.length === 0 && !draft.trim() && <p role="note" className="t-caption" style={{ margin: '0 0 8px', color: 'var(--color-danger)' }}>{emptyHint}</p>}

      <ul className="stack" style={{ listStyle: 'none', padding: 0, margin: 0, gap: 12 }}>
        {turns.map((turn, i) => {
          const isEditing = editing === i
          const tools = (
            <span style={{ display: 'inline-flex', gap: 4, flexShrink: 0 }}>
              <button type="button" onClick={() => (isEditing ? commitEdit() : startEdit(i))} aria-label={isEditing ? t('고친 말 확인') : t('이 말 고치기')} className="hit" style={roundBtn}>
                {isEditing
                  ? <svg aria-hidden width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                  : <svg aria-hidden width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17z" /><path d="M13.5 6.5l3 3" /></svg>}
              </button>
              <button type="button" onClick={() => remove(i)} aria-label={t('이 말 지우기')} className="hit" style={roundBtn}>
                <svg aria-hidden width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>
              </button>
            </span>
          )
          const body = isEditing
            ? <textarea enterKeyHint="enter" autoFocus value={editText} onChange={(e) => setEditText(e.target.value)} onKeyDown={(e) => onEnter(e, commitEdit)} rows={intro && turn.text.length > 200 ? 12 : 2} maxLength={intro ? INTRO_LIMITS.total - totalCharacters + turn.text.length : 500}
                style={{ width: '100%', background: 'none', border: 0, outline: 'none', resize: 'none', color: 'var(--color-text-primary)', fontSize: 14, lineHeight: 1.5, fontFamily: 'inherit' }} />
            // 12/29 사진만 있는 인트로 줄(이미지 코드에서 온 줄)은 빈 말풍선 대신 그 사진을 보여 준다 — 휴지통으로 뺄 수 있게 줄은 그대로 둔다.
            // eslint-disable-next-line @next/next/no-img-element
            : !turn.text.trim() && turn.image ? <img src={turn.image} alt="" style={{ width: 120, maxWidth: '100%', borderRadius: 'var(--radius-sm)', verticalAlign: 'top' }} />
            : <span style={{ display: 'block', fontSize: 14 }}><Line text={turn.text} /></span>

          if (turn.role === 'narrator') {
            return (
              <li key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, padding: '0 6%' }}>
                <div style={{ width: '100%', textAlign: 'center', fontStyle: isEditing ? 'normal' : 'italic', color: 'var(--color-text-secondary)', ...(isEditing ? { padding: '6px 10px', ...box(true) } : {}) }}>{body}</div>
                {tools}
              </li>
            )
          }
          if (turn.role === 'user') {
            return (
              <li key={i} style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 6 }}>
                {tools}
                <div style={{ maxWidth: '72%', flex: isEditing ? 1 : undefined, background: 'var(--color-surface-3)', borderRadius: 'var(--radius-md)', padding: '8px 12px', ...(isEditing ? box(true) : {}) }}>{body}</div>
              </li>
            )
          }
          return (
            <li key={i} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
              <span aria-hidden style={{ width: 28, height: 28, borderRadius: 10, background: 'var(--color-surface-3)', flexShrink: 0, marginTop: 16 }} />
              <div style={{ minWidth: 0, flex: 1 }}>
                <p className="t-micro" style={{ textTransform: 'none', letterSpacing: 0, color: 'var(--color-text-secondary)', marginBottom: 4 }}>{who}</p>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <div style={{ maxWidth: '80%', flex: isEditing ? 1 : undefined, background: 'var(--color-surface-2)', borderRadius: 'var(--radius-md)', padding: '8px 12px', ...(isEditing ? box(true) : {}) }}>{body}</div>
                  {tools}
                </div>
              </div>
            </li>
          )
        })}
      </ul>

      </div>
      {/* 입력 — 화자 고르기 → 한 마디 → 올리기 */}
      <div style={{ borderTop: '1px solid var(--color-border)', paddingTop: 8, ...(fill ? { flexShrink: 0, paddingBottom: 'max(12px, env(safe-area-inset-bottom))' } : {}) }}>
        <div role="radiogroup" aria-label={t('말하는 사람')} style={{ display: 'flex', gap: 2 }}>
          {(intro ? (['narrator', 'character'] as const) : (['narrator', 'user', 'character'] as const)).map((r) => {
            const on = r === role
            return (
              <button key={r} type="button" role="radio" aria-checked={on} onClick={() => setRole(r)} onMouseDown={keepFocus}
                style={{
                  padding: '8px 10px', background: 'transparent', border: 0, cursor: 'pointer',
                  borderBottom: `2px solid ${on ? 'var(--color-white)' : 'transparent'}`,
                  fontSize: 'var(--font-caption)', fontWeight: on ? 'var(--weight-semibold)' : 'var(--weight-regular)',
                  color: on ? 'var(--color-text-primary)' : 'var(--color-text-secondary)',
                }}>
                {label(r)}
              </button>
            )
          })}
          <span className="t-micro" style={{ marginLeft: 'auto', alignSelf: 'center', textTransform: 'none', letterSpacing: 0, color: full ? 'var(--color-danger)' : 'var(--color-text-secondary)' }}>{intro ? `${totalCharacters.toLocaleString()}/${INTRO_LIMITS.total.toLocaleString()} · ` : ''}{turns.length}/{maxTurns}</span>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', marginTop: 8 }}>
          <textarea enterKeyHint="enter" ref={draftRef} value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => onEnter(e, add)} rows={intro && draft.length > 200 ? 8 : 2} maxLength={Math.min(lineMax, remaining)}
            placeholder={full ? t('입력 한도에 도달했어요.') : role === 'narrator' ? t('장면을 서술해요.') : t('{name}의 메시지 입력', { name: label(role) })} disabled={full} aria-label={t('{name}의 메시지', { name: label(role) })}
            style={{ flex: 1, minWidth: 0, padding: '8px 10px', outline: 'none', resize: 'none', color: 'var(--color-text-primary)', fontSize: 14, lineHeight: 1.5, fontFamily: 'inherit', ...box(false) }} />
          <button type="button" onClick={add} disabled={!draft.trim() || full} aria-label={t('올리기')} onMouseDown={keepFocus}
            style={{
              width: 44, height: 44, borderRadius: 14, border: 0, flexShrink: 0, display: 'grid', placeItems: 'center',
              cursor: draft.trim() && !full ? 'pointer' : 'default',
              background: draft.trim() && !full ? 'var(--color-accent)' : 'var(--color-surface-2)',
              color: draft.trim() && !full ? 'var(--color-accent-on)' : 'var(--color-text-disabled)',
            }}>
            <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19V5M6 11l6-6 6 6" /></svg>
          </button>
        </div>
        {role !== 'narrator' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 }}>
            <button type="button" onClick={wrapNarration} disabled={full} aria-label={t('서술 별표 넣기')} onMouseDown={keepFocus} className="hit"
              style={{ padding: '3px 9px', borderRadius: 'var(--radius-sm)', border: 0, cursor: full ? 'default' : 'pointer', background: 'var(--color-surface-2)', color: 'var(--color-text-primary)', fontSize: 'var(--font-caption)', fontWeight: 'var(--weight-semibold)' }}>
              {t('*서술*')}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
type Turn = { role: 'character' | 'user' | 'narrator'; text: string; image?: string }
const MAX_TURNS = 20

type IntroTurn = { role: 'character' | 'narrator'; text: string; purpose?: 'intro'; image?: string }
/** 들어오는 줄 — 저장 형식(DialogueEntry)은 role 에 user 도 있다. 인트로에선 캐릭터 말로 본다. */
type IntroInput = { role: 'character' | 'narrator' | 'user'; text: string; image?: string }
/** 인트로 글 ↔ 줄 목록. 빈 줄이 말풍선 경계, `*…*` 로 감싼 문단은 서술(내레이터). 시드가 붙인 장면 사진은 같은 자리의 줄에 남긴다. */
export function introToText(turns: readonly IntroInput[]): string {
  return turns.map(t => t.role === 'narrator' ? `*${t.text}*` : t.text).join('\n\n')
}
export function textToIntro(text: string, previous: readonly IntroInput[] = []): IntroTurn[] {
  return text.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean).slice(0, INTRO_LIMITS.lines).map((p, i) => {
    const narration = /^\*[^*]+\*$/.test(p)
    const image = previous[i]?.image
    return { role: narration ? 'narrator' as const : 'character' as const, text: narration ? p.slice(1, -1).trim() : p, purpose: 'intro' as const, ...(image ? { image } : {}) }
  })
}

/** 인트로 — 글 한 칸(10/19). 전에는 화자를 고르고 한 마디씩 올리는 편집기였다. 저장 모양(줄 목록 JSON)은 그대로다. */
export function IntroText({ name, characterName, defaultValue = [] }: { name: string; characterName: string; defaultValue?: IntroInput[] }) {
  const [text, setText] = useState(() => introToText(defaultValue))
  const [focused, setFocused] = useState(false)
  const t = useT()
  const turns = textToIntro(text, defaultValue)
  const length = turns.reduce((sum, turn) => sum + turn.text.length, 0)
  return (
    <div className="stack" style={{ gap: 6 }}>
      <input type="hidden" name={name} value={JSON.stringify(turns)} />
      <div style={{ padding: fieldPad, paddingBottom: 'var(--field-pad-b, 3px)', ...box(focused) }}>
        <textarea aria-label={t('인트로 대화')} value={text} onChange={e => setText(e.target.value)} rows={5} maxLength={INTRO_LIMITS.total}
          onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
          placeholder={t('{name}이(가) 먼저 건네는 말을 적어 주세요. 빈 줄로 나누면 말풍선이 나뉘어요.', { name: characterName || t('캐릭터') })}
          style={{ width: '100%', background: 'none', border: 0, outline: 'none', resize: 'none', color: 'var(--color-text-primary)', fontSize: fieldFont, lineHeight: 1.5, fontFamily: 'inherit' }} />
        <div style={{ display: 'flex', justifyContent: 'flex-end', minHeight: 14 }}><Counter length={length} max={INTRO_LIMITS.total} /></div>
      </div>
      <span className="t-micro" style={{ textTransform: 'none', letterSpacing: 0, color: 'var(--color-text-tertiary)' }}>{t('*별표*로 감싼 문단은 옅은 서술로 보여요. 예) *비가 내리는 저녁, 문이 열린다.*')}</span>
    </div>
  )
}
const roundBtn: React.CSSProperties = {
  width: 28, height: 28, borderRadius: 10, border: 0, display: 'grid', placeItems: 'center', cursor: 'pointer',
  background: 'var(--color-surface-2)', color: 'var(--color-text-secondary)',
}

/**
 * 미리 적어 둔 태그를 눌러서 고르고, 없는 건 + 로 직접 적는다 (분위기).
 * 저장은 CSV 한 칸 — TagInput 과 같은 모양이라 읽는 쪽이 같다.
 */
export function PresetTags({ name, label = msg('태그'), options: flat = [], groups, max, maxLength = 20, defaultValue = [], onChange }: {
  name: string; label?: string; options?: readonly string[]; max: number; maxLength?: number; defaultValue?: string[]
  /** 묶음별로 칩을 나눠 보여 준다(10/28 해시태그: 장르·관계). 주면 options 대신 쓴다. */
  groups?: Array<{ label: string; options: readonly string[] }>
  onChange?: (picked: string[]) => void
}) {
  const options = groups ? groups.flatMap(g => g.options) : flat
  const [picked, setPickedState] = useState<string[]>(defaultValue)
  const setPicked = (next: string[]) => { setPickedState(next); onChange?.(next) }
  const [text, setText] = useState('')
  const reduce = useReducedMotion()
  const t = useT()
  const full = picked.length >= max
  const toggle = (o: string) => setPicked(picked.includes(o) ? picked.filter((v) => v !== o) : full ? picked : [...picked, o])
  const custom = picked.filter((v) => !options.includes(v))
  const addCustom = () => {
    const next = [...picked]
    for (const value of text.split(/[,·]/).map(value => value.trim().replace(/\s+/g, ' ').slice(0, maxLength)).filter(Boolean)) {
      if (next.length >= max) break
      if (!next.some(pickedValue => pickedValue.replace(/\s+/g, '').toLowerCase() === value.replace(/\s+/g, '').toLowerCase())) next.push(value)
    }
    setPicked(next); setText('')
  }
  // 10/28: 태그는 가볍게 — 작은 글씨·보통 굵기·얇은 테두리, 고른 것만 라벤더.
  const chip = (on: boolean, off: boolean): React.CSSProperties => ({
    minHeight: 30, padding: '3px 10px', cursor: off ? 'default' : 'pointer', borderRadius: 999,
    fontSize: 13, fontWeight: on ? 'var(--weight-medium)' : 400,
    background: on ? 'color-mix(in srgb, var(--color-lavender-300) 16%, transparent)' : 'transparent',
    border: `1px solid ${on ? 'var(--color-lavender-300)' : 'var(--color-border)'}`,
    color: on ? 'var(--color-accent-bright)' : off ? 'var(--color-text-disabled)' : 'var(--color-text-secondary)',
  })
  const presetChip = (o: string) => {
    const on = picked.includes(o), off = !on && full
    return (
      <motion.button key={o} type="button" onClick={() => toggle(o)} aria-pressed={on} disabled={off}
        whileTap={reduce || off ? undefined : { scale: 0.97 }} style={chip(on, off)}>
        {o}
      </motion.button>
    )
  }
  return (
    <div role="group" aria-label={t(label)}>
      <input type="hidden" name={name} value={picked.join(',')} />
      {/* 10/28: 묶음마다 접는 카드였다. 11/21 사용자(단계 줄이기): 모든 묶음을 늘 펼쳐 둔다 — 제목은 이름표일 뿐, 옆엔 고른 개수. */}
      {groups && <div style={{ borderRadius: 10, border: '1px solid var(--color-border)', overflow: 'hidden' }}>
        {groups.map(g => {
          const count = g.options.filter(o => picked.includes(o)).length
          return (
            <div key={g.label} style={{ borderTop: g === groups[0] ? 0 : '1px solid var(--color-border)' }}>
              <p style={{ display: 'flex', alignItems: 'center', gap: 6, margin: 0, padding: '12px 14px 8px', color: 'var(--color-text-primary)' }}>
                <span style={{ fontSize: 14, fontWeight: 'var(--weight-medium)' }}>{t(g.label)}</span>
                {count > 0 && <span className="t-caption" style={{ color: 'var(--color-accent-bright)' }}>· {count}</span>}
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, padding: '0 14px 14px' }}>{g.options.map(o => presetChip(o))}</div>
            </div>
          )
        })}
      </div>}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {!groups && options.map(o => presetChip(o))}
        {/* 직접 적은 태그 — 누르면 빠진다 */}
        {custom.map((o) => (
          <motion.button key={o} type="button" onClick={() => toggle(o)} aria-pressed aria-label={t('{tag} 빼기', { tag: o })}
            whileTap={reduce ? undefined : { scale: 0.97 }} style={{ ...chip(true, false), display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            {o}
            <svg aria-hidden width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </motion.button>
        ))}
      </div>
      {/* 10/28: 직접 입력은 늘 보이는 칸 — 단어를 적고 엔터. */}
      <p className="t-caption" style={{ color: 'var(--color-text-tertiary)', margin: '20px 0 8px' }}>{t('직접 입력')}</p>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', ...box(true) }}>
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={maxLength * max} placeholder={t('단어를 입력 후 엔터')} disabled={full}
            aria-label={t('{label} 직접 입력', { label: t(label) })}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); addCustom() } }}
            style={{ flex: 1, minWidth: 0, background: 'none', border: 0, outline: 'none', color: 'var(--color-text-primary)', fontSize: 14 }} />
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={addCustom} disabled={!text.trim() || full} className="hit"
            style={{ padding: '4px 10px', borderRadius: 'var(--radius-sm)', border: 0, cursor: 'pointer', background: text.trim() && !full ? 'var(--color-accent)' : 'var(--color-surface-3)', color: text.trim() && !full ? 'var(--color-accent-on)' : 'var(--color-text-disabled)', fontSize: 'var(--font-caption)', fontWeight: 'var(--weight-semibold)' }}>
            {t('추가')}
          </button>
        </div>
      <p className="t-micro" style={{ textAlign: 'right', marginTop: 8, textTransform: 'none', letterSpacing: 0, color: full ? 'var(--color-danger)' : 'var(--color-text-secondary)' }}>{picked.length}/{max}</p>
    </div>
  )
}

export type Step = { value: number; label: string; hint: string }

/**
 * 단계 선택 (레퍼런스 '난이도 · 전개 속도' 꼴). 슬라이더 대신 3–4단계 버튼 — 숫자는 감이 안 오고
 * '보통/예민함' 은 바로 읽힌다. 저장 값은 여전히 0–100 이다 (엔진·스키마 불변).
 * 고른 단계의 한 줄 설명이 밑에 붙는다. 기본값은 가장 가까운 단계로 맞춘다.
 */
export function Stepped({ name, label, options, defaultValue, value: controlled, onChange, pill = false }: {
  name: string; label: string; options: readonly Step[]; defaultValue: number; value?: number; onChange?: (value: number) => void; pill?: boolean
}) {
  const [localValue, setValue] = useState(defaultValue)
  const value = controlled ?? localValue
  const current = options.reduce((a, b) => Math.abs(b.value - value) < Math.abs(a.value - value) ? b : a)
  const reduce = useReducedMotion()
  const t = useT()
  return (
    <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
      <legend className="t-body" style={{ color: 'var(--color-text-primary)', fontWeight: 'var(--weight-medium)', marginBottom: 10 }}>{t(label)}</legend>
      <input type="hidden" name={name} value={value} />
      <div style={pill ? { display: 'flex', flexWrap: 'wrap', gap: 6 } : { display: 'grid', gridTemplateColumns: `repeat(${options.length}, 1fr)`, gap: 6 }}>
        {options.map((o) => {
          const on = o.value === current.value
          return (
            <motion.button key={o.value} type="button" onClick={() => { setValue(o.value); onChange?.(o.value) }} aria-pressed={on}
              whileTap={reduce ? undefined : { scale: 0.97 }}
              style={{
                minHeight: pill ? 32 : 40, padding: pill ? '4px 12px' : '8px 6px', cursor: 'pointer', borderRadius: pill ? 999 : 'var(--chip-radius, var(--radius-button))',
                fontSize: chipFont, fontWeight: on ? 'var(--weight-semibold)' : chipWeightOff,
                background: on ? `var(--chip-on-bg, color-mix(in srgb, var(--color-accent) 16%, var(--color-surface-2)))` : chipOff,
                border: `1px solid ${on ? 'var(--chip-on-border, var(--color-accent))' : 'transparent'}`,
                color: on ? chipOnFg : chipOffFg,
              }}>
              {t(o.label)}
            </motion.button>
          )
        })}
      </div>
      <p className="t-caption" style={{ color: 'var(--color-text-secondary)', marginTop: 8 }}>{t(current.hint)}</p>
    </fieldset>
  )
}

/**
 * 로어북 — 캐릭터가 아는 배경 지식. 키워드가 대화에 나온 턴에만 프롬프트에 실린다.
 *
 * 성격은 매 턴 들어가고(정체성) 로어는 불렸을 때만 들어간다(지식). 그래서 항목을 많이 적어도
 * 매 턴 값이 오르지 않는다 — 키워드를 비워 두면 "항상 실림" 이 되므로 그것만 주의한다.
 */
export function LoreEditor({ name, defaultValue = [], defaultLimit = 6, scenes = [] }: { name: string; defaultValue?: LoreItem[]; defaultLimit?: number; /** 저장된 추가 시작 설정 이름 — 항목을 그 장면 전용으로 묶을 때 고른다. */ scenes?: string[] }) {
  const t = useT()
  // 11/12 항목을 그 자리에서 고친다(전엔 지우고 다시 적어야 했다). 순서가 우선순위 — 11/21부터 손잡이(=)로 끌어서 바꾼다.
  // 11/21 사용자: 등록한 항목은 카드(손잡이·이름·수정·삭제) 아래 내용·키워드 칩 — 같은 날 '단계 줄이기'로 접기는 뺐다.
  const [rows, setRows] = useState<LoreRowState[]>(() =>
    defaultValue.map((d, id) => ({ id, name: d.name ?? '', keywords: d.keywords, content: d.content, scene: d.scene ?? '', exclude: d.exclude ?? [], depth: d.depth === undefined ? '' : String(d.depth), parent: d.parent ?? '', effect: d.effect ?? '', folder: d.folder ?? '' })))
  const [nextId, setNextId] = useState(defaultValue.length)
  const [limit, setLimit] = useState(defaultLimit)
  const [folder, setFolder] = useState('')
  // 1/1 항목 500개까지 — 한꺼번에 그리면 글자 하나에 0.2초 넘게 걸려 50개씩 보여 준다(저장값은 늘 전부).
  const [page, setPage] = useState(0)
  const patch = (id: number, p: Partial<(typeof rows)[number]>) => setRows(rs => rs.map(r => (r.id === id ? { ...r, ...p } : r)))
  const move = (i: number, d: -1 | 1) => setRows(rs => { const j = i + d; if (j < 0 || j >= rs.length) return rs; const out = [...rs]; [out[i], out[j]] = [out[j]!, out[i]!]; return out })
  const value: LoreItem[] = rows.filter(r => r.content.trim()).map(r => ({
    keywords: [...new Set(r.keywords.map(k => k.trim()).filter(Boolean))].slice(0, MAX_LORE_KEYWORDS), content: r.content.trim().slice(0, MAX_LORE_CONTENT),
    ...(r.name.trim() ? { name: r.name.trim() } : {}), ...(r.scene ? { scene: r.scene } : {}),
    ...(r.exclude.length ? { exclude: r.exclude.slice(0, MAX_LORE_KEYWORDS) } : {}),
    ...(r.depth.trim() !== '' && Number.isFinite(Number(r.depth)) ? { depth: Math.max(0, Math.min(10, Math.round(Number(r.depth)))) } : {}),
    ...(r.parent && r.parent !== r.name.trim() ? { parent: r.parent } : {}),
    ...(['rain', 'snow', 'leaves', 'sakura'].includes(r.effect) ? { effect: r.effect as LoreItem['effect'] } : {}),
    ...(r.folder.trim() ? { folder: r.folder.trim().slice(0, 20) } : {}),
  }))
  const inFolder = rows.flatMap((r, i) => (folder && r.folder.trim() !== folder ? [] : [{ r, i }]))
  const pages = Math.ceil(inFolder.length / LORE_PAGE), at = Math.min(page, Math.max(0, pages - 1))
  const shownRows = inFolder.slice(at * LORE_PAGE, (at + 1) * LORE_PAGE)
  const fmt = (n: number) => n.toLocaleString('en-US')
  const always = value.filter(e => !e.keywords.length).reduce((n, e) => n + e.content.length, 0)
  // 12/26 항상 실리는 항목이 한 턴 개수를 먼저 차지한다(lore.ts selectLore) — 키워드 항목이 들어갈 자리가 얼마나 남는지 알린다. 시작 설정 전용은 가장 많은 쪽으로 센다.
  const fixed = value.filter(e => !e.keywords.length), ownScenes = [...new Set(fixed.flatMap(e => e.scene ? [e.scene] : []))]
  const taken = fixed.filter(e => !e.scene).length + Math.max(0, ...ownScenes.map(s => fixed.filter(e => e.scene === s).length))
  const roomNote = taken > limit ? t("항상 실리는 항목이 {n}개인데 한 턴에 {limit}개까지만 실려요. '한 턴에' 수를 늘려 주세요.", { n: taken, limit })
    : !taken || fixed.length === value.length ? null
    : taken === limit ? t("항상 실리는 항목이 {n}개라 키워드 항목이 들어갈 자리가 없어요. '한 턴에' 수를 늘려 주세요.", { n: taken })
    : t('항상 실리는 항목이 {n}개라 키워드 항목은 한 턴에 {room}개쯤 들어가요.', { n: taken, room: limit - taken })
  return (
    <div className="stack" style={{ gap: 12 }}>
      <input type="hidden" name={name} value={JSON.stringify(value)} />
      {/* 12/8 사용자('UI 왜 이래'): 빈 설정집엔 숫자·설정 줄 없이 추가 버튼만. 항목이 생기면 한 줄 요약 + '한 턴에 N개'. */}
      {rows.length === 0 ? <input type="hidden" name="loreLimit" value={limit} /> : <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', fontSize: 13, color: 'var(--color-text-secondary)' }}>
        <span>{t('{n}개 · {total}자', { n: rows.length, total: fmt(value.reduce((n, e) => n + e.content.length, 0)) })}{always > 0 && <> · {t('매 턴 실리는 글 {n}자', { n: fmt(always) })}</>}</span>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          {t('한 턴에')}
          <select name="loreLimit" value={limit} onChange={e => setLimit(Number(e.target.value))} aria-label={t('한 턴에 전달할 항목 수')}
            style={{ ...box(false), minHeight: 32, padding: '0 8px', borderRadius: 8, fontSize: 13, outline: 'none', color: 'var(--color-text-primary)' }}>
            {Array.from({ length: 20 }, (_, k) => k + 1).map(n => <option key={n} value={n}>{n}</option>)}
          </select>
          {t('개씩')}
        </label>
      </div>}
      {roomNote && <p role="status" className="t-caption" style={{ margin: 0, color: taken >= limit ? 'var(--color-danger)' : 'var(--color-text-tertiary)' }}>{roomNote}</p>}
      {value.reduce((n, e) => n + e.content.length, 0) > LORE_LIMITS.total && <p role="alert" className="t-caption" style={{ margin: 0, color: 'var(--color-danger)' }}>{t('설정집이 모두 합쳐 {max}자를 넘었어요. 넘은 항목은 저장되지 않아요.', { max: fmt(LORE_LIMITS.total) })}</p>}
      {/* 12/8 사용자: '다른 작품에서 불러오기'는 지웠다. */}
      {/* 12/8 에덴 로어북 폴더 — 폴더별로 골라 본다. */}
      {[...new Set(rows.map(r => r.folder.trim()).filter(Boolean))].length > 0 && <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {['', ...new Set(rows.map(r => r.folder.trim()).filter(Boolean))].map(f => <button key={f || 'all'} type="button" onClick={() => setFolder(f)} aria-pressed={folder === f}
          style={{ padding: '5px 10px', borderRadius: 999, border: 0, fontSize: 13, cursor: 'pointer', background: folder === f ? 'var(--color-accent)' : 'var(--color-surface-3)', color: folder === f ? 'var(--color-accent-on)' : 'var(--color-text-primary)' }}>{f || t('전체')}</button>)}
      </div>}
      <Reorder.Group as="div" axis="y" values={rows} onReorder={setRows} className="stack" style={{ gap: 10 }}>
        {shownRows.map(({ r, i }) => <LoreRow key={r.id} r={r} index={i} scenes={scenes} names={rows.filter(x => x.id !== r.id && x.name.trim()).map(x => x.name.trim())} patch={p => patch(r.id, p)} move={d => move(i, d)}
          remove={() => setRows(rs => rs.filter(x => x.id !== r.id))} />)}
      </Reorder.Group>
      {pages > 1 && <div role="group" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {Array.from({ length: pages }, (_, k) => <button key={k} type="button" aria-pressed={k === at} onClick={() => setPage(k)}
          style={{ minHeight: 32, padding: '5px 10px', borderRadius: 999, border: 0, fontSize: 13, cursor: 'pointer', background: k === at ? 'var(--color-accent)' : 'var(--color-surface-3)', color: k === at ? 'var(--color-accent-on)' : 'var(--color-text-primary)' }}>
          {k * LORE_PAGE + 1}–{Math.min((k + 1) * LORE_PAGE, inFolder.length)}</button>)}
      </div>}
      {/* 12/8 사용자: 다른 칸(문서 추가)처럼 폭 전체 점선 버튼 하나. */}
      {rows.length < MAX_LORE && <button type="button" onClick={() => { setFolder(''); setPage(Math.floor(rows.length / LORE_PAGE)); setRows(rs => [...rs, { id: nextId, name: '', keywords: [], content: '', scene: '', exclude: [], depth: '', parent: '', effect: '', folder: '' }]); setNextId(n => n + 1) }}
        style={{ minHeight: 44, borderRadius: 10, border: '1.5px dashed var(--color-border-strong)', background: 'transparent', color: 'var(--color-text-secondary)', cursor: 'pointer', font: 'inherit', fontSize: fieldFont }}>
        {t('+ 설정 추가')} ({rows.length}/{MAX_LORE})
      </button>}
    </div>
  )
}

type LoreRowState = { id: number; name: string; keywords: string[]; content: string; scene: string; exclude: string[]; depth: string; parent: string; effect: string; folder: string }

/** 설정집 항목 카드 하나(11/21) — 머리: 손잡이(끌어서·위아래 화살표로 순서) · 이름 · 수정 · 삭제 · 펼치기. 몸: 내용 칸, 키워드 칩 + 입력·추가. */
function LoreRow({ r, index, scenes, names = [], patch, move, remove }: {
  r: LoreRowState; index: number; scenes: string[]; names?: string[]; patch: (p: Partial<LoreRowState>) => void; move: (d: -1 | 1) => void; remove: () => void
}) {
  const t = useT()
  const drag = useDragControls()
  const [editing, setEditing] = useState<string | null>(null)
  const [kw, setKw] = useState('')
  const title = r.name.trim() || t('설정 {n}', { n: index + 1 })
  const addKw = () => {
    const k = kw.trim().replace(/^#/, '')
    if (k && !r.keywords.includes(k) && r.keywords.length < MAX_LORE_KEYWORDS) patch({ keywords: [...r.keywords, k] })
    setKw('')
  }
  const textBtn = { minHeight: 36, padding: '0 6px', background: 'none', border: 0, cursor: 'pointer', font: 'inherit', fontSize: 14, color: 'var(--color-text-secondary)' } as const
  const label = (text: string, required?: boolean, extra?: string) => (
    <p style={{ margin: 0, fontSize: 15, fontWeight: 600, color: 'var(--color-text-primary)' }}>{text}{extra && <span style={{ fontWeight: 400, fontSize: 13, color: 'var(--color-text-tertiary)' }}> {extra}</span>}{required && <span style={{ color: 'var(--color-danger)' }}> *</span>}</p>
  )
  return (
    <Reorder.Item as="div" value={r} dragListener={false} dragControls={drag}
      style={{ borderRadius: 10, background: 'var(--color-surface-2)', overflow: 'hidden', position: 'relative' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, minHeight: 56, padding: '0 8px 0 4px' }}>
        <button type="button" onPointerDown={e => drag.start(e)} aria-label={t('{name} 순서 바꾸기 (위아래 화살표)', { name: title })}
          onKeyDown={e => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); move(e.key === 'ArrowUp' ? -1 : 1) } }}
          style={{ display: 'grid', placeItems: 'center', width: 40, height: 44, background: 'none', border: 0, color: 'var(--color-text-secondary)', cursor: 'grab', touchAction: 'none' }}>
          <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M5 9h14M5 15h14" /></svg>
        </button>
        {editing !== null
          ? <>
              <input autoFocus value={editing} maxLength={20} aria-label={t('항목 이름')} placeholder={t('항목 이름 (선택) — 예) 민준')} onChange={e => setEditing(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); patch({ name: editing }); setEditing(null) } if (e.key === 'Escape') setEditing(null) }}
                style={{ ...box(true), flex: 1, minWidth: 0, minHeight: 38, padding: '0 10px', borderRadius: 8, fontSize: 15, outline: 'none' }} />
              <button type="button" onClick={() => { patch({ name: editing }); setEditing(null) }} style={{ ...textBtn, color: 'var(--color-danger)' }}>{t('확인')}</button>
              <button type="button" onClick={() => setEditing(null)} style={textBtn}>{t('취소')}</button>
            </>
          : <>
              <span style={{ flex: 1, minWidth: 0, fontSize: 16, fontWeight: 600, color: 'var(--color-text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</span>
              <button type="button" onClick={() => setEditing(r.name)} style={textBtn}>{t('수정')}</button>
              <button type="button" onClick={remove} style={textBtn}>{t('삭제')}</button>
            </>}
      </div>
      {/* 11/21 사용자(단계 줄이기): 접기 없이 늘 펼쳐 둔다. */}
      <div style={{ borderTop: '1px solid var(--color-border)', padding: '16px 16px 18px' }}>
        <div className="stack" style={{ gap: 6 }}>
          {label(t('내용'), true)}
          <p className="t-caption" style={{ margin: 0, color: 'var(--color-text-tertiary)' }}>{t('이 키워드가 나오면 캐릭터가 떠올릴 정보를 적어 주세요')}</p>
          <textarea value={r.content} rows={4} maxLength={MAX_LORE_CONTENT} aria-label={t('설정 내용')} onChange={e => patch({ content: e.target.value })}
            placeholder={t('이 키워드가 나오면 캐릭터가 떠올릴 것 — 예) 민준은 세 살 위 사촌 형. 어릴 때 같이 살았고 지금은 연락이 뜸하다.')}
            style={{ ...box(false), width: '100%', padding: '12px 14px', borderRadius: 10, resize: 'vertical', lineHeight: 1.5, fontSize: 14, fontFamily: 'inherit', outline: 'none' }} />
          <span className="t-micro" style={{ alignSelf: 'flex-end', textTransform: 'none', letterSpacing: 0, color: 'var(--color-text-tertiary)' }}>{r.content.length}/{MAX_LORE_CONTENT}</span>
        </div>
        <div className="stack" style={{ gap: 6, marginTop: 14 }}>
          {label(t('키워드'), false, t('(최대 {n}개)', { n: MAX_LORE_KEYWORDS }))}
          <p className="t-caption" style={{ margin: 0, color: 'var(--color-text-tertiary)' }}>{r.keywords.length ? t('대화에 이 말이 나오면 내용을 불러와요') : t('항상 실림 (키워드 없음)')}</p>
          {r.keywords.length > 0 && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {r.keywords.map(k => (
              <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '5px 6px 5px 10px', borderRadius: 8, background: 'var(--color-bg)', color: '#ff7eb6', fontSize: 13, fontWeight: 600 }}>
                # {k}
                <button type="button" onClick={() => patch({ keywords: r.keywords.filter(x => x !== k) })} aria-label={t('{kw} 지우기', { kw: k })}
                  style={{ display: 'grid', placeItems: 'center', width: 20, height: 20, padding: 0, background: 'none', border: 0, color: '#ff7eb6', cursor: 'pointer', fontSize: 15, lineHeight: 1 }}>×</button>
              </span>
            ))}
          </div>}
          {r.keywords.length < MAX_LORE_KEYWORDS && <div style={{ display: 'flex', gap: 8 }}>
            <input value={kw} maxLength={20} autoComplete="off" aria-label={t('키워드')} placeholder={t('키워드를 입력해 주세요')} onChange={e => setKw(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addKw() } }}
              style={{ ...box(false), flex: 1, minWidth: 0, minHeight: 44, padding: '0 12px', borderRadius: 10, fontSize: 14, outline: 'none' }} />
            <button type="button" onClick={addKw} disabled={!kw.trim()}
              style={{ flex: 'none', minHeight: 44, padding: '0 16px', borderRadius: 10, border: 0, background: kw.trim() ? 'var(--color-accent)' : 'var(--color-surface-3)', color: kw.trim() ? 'var(--color-accent-on)' : 'var(--color-text-disabled)', cursor: kw.trim() ? 'pointer' : 'default', font: 'inherit', fontSize: 14, fontWeight: 600 }}>{t('추가')}</button>
          </div>}
          {r.keywords.length < MAX_LORE_KEYWORDS && <span className="t-micro" style={{ textTransform: 'none', letterSpacing: 0, color: 'var(--color-text-tertiary)' }}>{kw.length}/20</span>}
        </div>
        {scenes.length > 0 && <select value={r.scene} onChange={e => patch({ scene: e.target.value })} aria-label={t('적용할 시작 설정')}
          style={{ ...box(false), marginTop: 14, width: '100%', minHeight: 40, padding: '0 10px', borderRadius: 10, fontSize: 14, outline: 'none' }}>
          <option value="">{t('모든 시작 설정')}</option>
          {[...new Set([...scenes, ...(r.scene ? [r.scene] : [])])].map(sc => <option key={sc} value={sc}>{sc}</option>)}
        </select>}
        {/* 12/8 다른 플랫폼 이식 — 끄는 키워드·검색 범위·함께 부를 항목(에덴·루나톡·우마이 고급 로어북). */}
        <details style={{ marginTop: 14 }} open={!!(r.exclude.length || r.depth || r.parent || r.effect || r.folder)}>
          <summary style={{ cursor: 'pointer', fontSize: 14, color: 'var(--color-text-secondary)' }}>{t('고급')}</summary>
          <div className="stack" style={{ gap: 10, marginTop: 10 }}>
            <label className="stack" style={{ gap: 4, fontSize: 13, color: 'var(--color-text-secondary)' }}>
              {t('끄는 키워드 — 이 말이 나오면 안 불러요 (쉼표로 구분)')}
              <input defaultValue={r.exclude.join(', ')} onBlur={e => patch({ exclude: [...new Set(e.target.value.split(',').map(k => k.trim().replace(/^#/, '')).filter(Boolean))].slice(0, MAX_LORE_KEYWORDS) })}
                style={{ ...box(false), minHeight: 40, padding: '0 10px', borderRadius: 8, fontSize: 14, outline: 'none' }} />
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--color-text-secondary)' }}>
              {t('검색 범위: 최근')}
              <input type="number" min={0} max={10} value={r.depth} placeholder="3" onChange={e => patch({ depth: e.target.value })}
                style={{ ...box(false), width: 64, minHeight: 36, padding: '0 8px', borderRadius: 8, fontSize: 14, outline: 'none' }} />
              {t('턴 (0 = 이번 입력만)')}
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--color-text-secondary)' }}>
              {t('폴더')}
              <input value={r.folder} maxLength={20} placeholder={t('예) 인물, 지역')} onChange={e => patch({ folder: e.target.value })} style={{ ...box(false), flex: 1, minHeight: 36, padding: '0 8px', borderRadius: 8, fontSize: 14, outline: 'none' }} />
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--color-text-secondary)' }}>
              {t('화면 효과')}
              <select value={r.effect} onChange={e => patch({ effect: e.target.value })} style={{ ...box(false), minHeight: 36, padding: '0 8px', borderRadius: 8, fontSize: 14, outline: 'none' }}>
                <option value="">{t('없음')}</option><option value="rain">{t('비')}</option><option value="snow">{t('눈')}</option><option value="leaves">{t('낙엽')}</option><option value="sakura">{t('벚꽃')}</option>
              </select>
              {t('— 이 항목이 불리면 대화방에')}
            </label>
            {names.length > 0 && <label className="stack" style={{ gap: 4, fontSize: 13, color: 'var(--color-text-secondary)' }}>
              {t('함께 부를 항목 — 이 항목이 불리면 같이 불러요')}
              <select value={r.parent} onChange={e => patch({ parent: e.target.value })} style={{ ...box(false), minHeight: 40, padding: '0 10px', borderRadius: 8, fontSize: 14, outline: 'none' }}>
                <option value="">{t('없음')}</option>
                {[...new Set([...names, ...(r.parent ? [r.parent] : [])])].map(n => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>}
          </div>
        </details>
      </div>
    </Reorder.Item>
  )
}

export type LoreItem = { keywords: string[]; content: string; name?: string; scene?: string; exclude?: string[]; depth?: number; parent?: string; effect?: 'rain' | 'snow' | 'leaves' | 'sakura'; folder?: string }
const MAX_LORE = LORE_LIMITS.entries
const LORE_PAGE = 50
const MAX_LORE_KEYWORDS = LORE_LIMITS.keywords
const MAX_LORE_CONTENT = LORE_LIMITS.content
