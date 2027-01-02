'use client'
import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { motion } from 'motion/react'
import { Button, TransitionLink } from '@/components/ui'
import { Sheet } from '@/components/ui/sheet'
import { spring } from '@/lib/motion/tokens'
import { msg } from '@/lib/i18n'
import { useLanguage, useT } from '@/lib/i18n/client'
import { myDrafts } from './actions'
import { importWork } from './import'
import type { Cut } from './import-form'
import { creatorHelp } from './helper'
import { useRouter } from 'next/navigation'

/** 12/21 위쪽 글자 버튼(도우미·옮겨오기·임시저장) — 폰 폭(390px)에서 한 줄에 안 들어가 글자가 두 줄로 쪼개졌다. 줄바꿈을 막고, 좁은 화면에서만 글자와 간격을 줄인다(460px 부터는 예전 크기 그대로). */
const ACTION_TEXT = { fontSize: 'clamp(13px, 3.6vw, var(--font-body-size))', whiteSpace: 'nowrap' } as const

/** 11/21 사용자: 임시저장 왼쪽 아이콘 — 내 임시저장 중 하나를 골라 불러온다(그 작품의 편집 화면으로). 목록은 열 때마다 새로 읽는다. */
function DraftPicker() {
  const t = useT()
  const language = useLanguage()
  const [open, setOpen] = useState(false)
  const [drafts, setDrafts] = useState<Awaited<ReturnType<typeof myDrafts>> | null>(null)
  const show = () => { setOpen(true); setDrafts(null); myDrafts().then(setDrafts, () => setDrafts([])) }
  return <>
    <button type="button" onClick={show} aria-label={t('임시저장 불러오기')} className="hit"
      style={{ display: 'grid', placeItems: 'center', width: 36, height: 44, background: 'none', border: 0, color: 'var(--color-text-secondary)', cursor: 'pointer' }}>
      <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 7.5V18a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9.5a2 2 0 0 0-2-2h-7l-2-2.5H5a2 2 0 0 0-2 2z" /><path d="M12 11v5M9.5 13.5 12 16l2.5-2.5" />
      </svg>
    </button>
    <Sheet open={open} onClose={() => setOpen(false)} title={t('임시저장 불러오기')}>
      <div style={{ display: 'grid', gap: 4, paddingBottom: 'var(--space-4)' }}>
        {drafts === null && <p className="t-caption" style={{ color: 'var(--color-text-tertiary)', padding: '12px 0' }}>{t('불러오는 중')}</p>}
        {drafts?.length === 0 && <p className="t-caption" style={{ color: 'var(--color-text-tertiary)', padding: '12px 0' }}>{t('임시저장한 캐릭터가 없어요')}</p>}
        {drafts?.map(d => (
          <TransitionLink key={d.id} href={`/my/characters/${d.id}/edit`} onClick={() => setOpen(false)}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 52, padding: '8px 12px', borderRadius: 10, background: 'var(--color-surface-3)', color: 'var(--color-text-primary)' }}>
            <span style={{ fontWeight: 'var(--weight-semibold)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.name.trim() || t('이름 없음')}</span>
            <span className="t-caption" style={{ flex: 'none', color: 'var(--color-text-tertiary)' }}>{new Date(d.createdAt).toLocaleDateString(language, { month: 'short', day: 'numeric' })}</span>
          </TransitionLink>
        ))}
      </div>
    </Sheet>
  </>
}

/** 12/8 베이비챗 '에이전트' — 만들기 도우미(/가이드 /검수 /압축 /보완 · 자유 질문). 지금 폼 칸을 읽어 답만 준다(칸은 안 바꾼다). */
function HelperButton() {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState(false)
  const run = async (command: string) => {
    const form = document.querySelector<HTMLFormElement>('.create-page form')
    const entries: Array<[string, string]> = []
    if (form) new FormData(form).forEach((v, k) => { if (typeof v === 'string') entries.push([k, v]) })
    setBusy(true); setAnswer('')
    try { const r = await creatorHelp(command, entries, q); setAnswer('answer' in r ? r.answer : r.error) } catch { setAnswer(t('답을 만들지 못했어요.')) } finally { setBusy(false) }
  }
  const chip = { padding: '8px 12px', borderRadius: 999, border: '1px solid var(--color-border-strong)', background: 'transparent', color: 'var(--color-text-primary)', fontSize: 14, cursor: 'pointer' } as const
  return <>
    <button type="button" onClick={() => setOpen(true)} style={{ minHeight: 44, padding: '4px 6px', background: 'none', border: 0, color: 'var(--color-text-secondary)', cursor: 'pointer', ...ACTION_TEXT }}>{t('도우미')}</button>
    <Sheet open={open} onClose={() => !busy && setOpen(false)} title={t('만들기 도우미')}>
      <div className="stack" style={{ gap: 10, paddingBottom: 'var(--space-4)' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {[['guide', '/가이드'], ['review', '/검수'], ['compress', '/압축'], ['improve', '/보완']].map(([k, l]) => <button key={k} type="button" disabled={busy} onClick={() => run(k!)} style={chip}>{t(l!)}</button>)}
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <input value={q} onChange={e => setQ(e.target.value)} placeholder={t('궁금한 걸 물어보세요')} onKeyDown={e => { if (e.key === 'Enter' && q.trim()) { e.preventDefault(); void run('ask') } }}
            style={{ flex: 1, minHeight: 40, padding: '0 10px', borderRadius: 10, border: '1px solid var(--color-border)', background: 'var(--color-surface-1)', color: 'var(--color-text-primary)', fontSize: 14 }} />
          <button type="button" disabled={busy || !q.trim()} onClick={() => run('ask')} style={{ ...chip, borderRadius: 10 }}>{t('묻기')}</button>
        </div>
        {busy && <p className="t-caption" style={{ color: 'var(--color-text-secondary)' }}>{t('읽고 있어요…')}</p>}
        {answer && <>
          <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.6, fontSize: 14, padding: 12, borderRadius: 10, background: 'var(--color-surface-1)', maxHeight: '50dvh', overflowY: 'auto' }}>{answer}</div>
          <button type="button" onClick={() => navigator.clipboard?.writeText(answer)} style={{ ...chip, alignSelf: 'flex-start', borderRadius: 10 }}>{t('복사')}</button>
        </>}
      </div>
    </Sheet>
  </>
}

/** 12/8 다른 플랫폼에서 옮겨오기 — 작품 글을 붙여 넣거나 .txt·.md·.json 파일을 올리면 AI 가 칸을 나눠 임시저장으로 만들고 편집 화면을 연다. */
function ImportButton() {
  const t = useT()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // 12/26 옮긴 뒤 바로 넘어가지 않고 무엇이 어디로 갔고 무엇이 줄었는지 보여 준다 — 전에는 넘친 글이 말없이 잘렸다.
  const [done, setDone] = useState<{ href: string; cuts: Cut[] } | null>(null)
  const go = () => { if (done) { setOpen(false); router.push(done.href) } }
  const count = (n: number, unit: Cut['unit']) => unit === 'chars' ? t('{n}자', { n: n.toLocaleString('en-US') }) : t('{n}개', { n })
  const readFiles = async (files: FileList | null) => {
    if (!files?.length) return
    const parts = await Promise.all(Array.from(files).slice(0, 20).map(f => f.text().then((x: string) => `### ${f.name}\n${x}`)))
    setText(v => [v, ...parts].filter(Boolean).join('\n\n').slice(0, 60000))
  }
  const run = async () => {
    setBusy(true); setError(null)
    try { const r = await importWork(text); if ('href' in r) setDone(r); else setError(r.error) }
    // 12/29 응답이 끊기면(네트워크·화면 꺼짐) 서버는 끝까지 돌아 초안을 만들었을 수 있다 — '옮기지 못했어요. 다시 해 주세요.'만 보고 다시 누르면 초안이 겹치고 하루 횟수가 또 깎였다.
    catch { setError(t('연결이 끊겨 결과를 받지 못했어요. 임시저장에 생겼는지 확인한 뒤 다시 해 주세요.')) }
    finally { setBusy(false) }
  }
  return <>
    <button type="button" onClick={() => setOpen(true)} style={{ minHeight: 44, padding: '4px 6px', background: 'none', border: 0, color: 'var(--color-text-secondary)', cursor: 'pointer', ...ACTION_TEXT }}>{t('옮겨오기')}</button>
    <Sheet open={open} onClose={() => { if (done) go(); else if (!busy) setOpen(false) }} title={done ? t('임시저장으로 옮겼어요') : t('다른 플랫폼에서 옮겨오기')}>
      {done ? <div className="stack" style={{ gap: 12, paddingBottom: 'var(--space-4)', fontSize: 14, lineHeight: 1.6 }}>
        <ul style={{ margin: 0, paddingLeft: 20, color: 'var(--color-text-secondary)' }}>
          <li>{t("긴 캐릭터 설정은 '비밀설정'에 넣었어요. 작품 페이지에 보일 소개를 써 주세요.")}</li>
          <li>{t('세계관은 작품 페이지에 보여요. 숨길 내용이 있으면 게시하기 전에 옮겨 주세요.')}</li>
        </ul>
        {done.cuts.length > 0 && <div>
          <strong style={{ display: 'block', marginBottom: 6 }}>{t('칸보다 길어서 줄어든 글')}</strong>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, maxHeight: '32dvh', overflowY: 'auto' }}>
            {done.cuts.map((c, i) => <li key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '6px 0', borderBottom: '1px solid var(--color-border)' }}>
              <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{c.label.split(' · ').map((x, k) => (k === 0 ? t(x) : x)).join(' · ')}</span>
              <span style={{ flex: 'none', color: 'var(--color-text-secondary)', fontVariantNumeric: 'tabular-nums' }}>{count(c.from, c.unit)} → {count(c.to, c.unit)}</span>
            </li>)}
          </ul>
        </div>}
        <Button type="button" variant="primary" full onClick={go}>{t('편집 화면 열기')}</Button>
      </div> : <div className="stack" style={{ gap: 10, paddingBottom: 'var(--space-4)' }}>
        <p className="t-caption" style={{ margin: 0, color: 'var(--color-text-secondary)', lineHeight: 1.5 }}>{t('다른 곳 작품의 설정·인트로·로어북을 통째로 붙여 넣으세요. AI가 칸을 나눠 임시저장으로 만들어요. 사진·음악은 나중에 올려요.')}</p>
        <textarea value={text} onChange={e => setText(e.target.value.slice(0, 60000))} rows={10} placeholder={t('여기에 붙여 넣기')} aria-label={t('옮길 글')}
          style={{ width: '100%', padding: 12, borderRadius: 10, border: '1px solid var(--color-border)', background: 'var(--color-surface-1)', color: 'var(--color-text-primary)', fontSize: 14, fontFamily: 'inherit', resize: 'vertical' }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', minHeight: 40, padding: '0 12px', borderRadius: 10, border: '1px solid var(--color-border-strong)', cursor: 'pointer', fontSize: 14 }}>
            {t('파일 올리기')}<input type="file" hidden multiple accept=".txt,.md,.json,text/plain,text/markdown,application/json" onChange={e => { void readFiles(e.target.files); e.target.value = '' }} />
          </label>
          <span className="t-caption" style={{ color: 'var(--color-text-tertiary)' }}>{text.length.toLocaleString('en-US')}/60,000</span>
        </div>
        {error && <p role="alert" className="t-caption" style={{ color: 'var(--color-danger)' }}>{error}</p>}
        <button type="button" onClick={run} disabled={busy || text.trim().length < 30}
          style={{ minHeight: 48, borderRadius: 10, border: 0, background: busy || text.trim().length < 30 ? 'var(--color-surface-3)' : 'var(--color-accent)', color: busy || text.trim().length < 30 ? 'var(--color-text-disabled)' : 'var(--color-accent-on)', cursor: busy ? 'wait' : 'pointer', fontSize: 15, fontWeight: 600 }}>
          {busy ? t('나누는 중… (30초쯤)') : t('칸 나눠서 만들기')}
        </button>
      </div>}
    </Sheet>
  </>
}

/** 일상·연락 탭은 관계 탭에 합쳤고, 외형도 관계 탭으로 옮기고 그 자리에 명령어 탭을 뒀다(10/19). */
export type CreateTab = 'profile' | 'personality' | 'commands' | 'lore' | 'relationship' | 'intro' | 'status' | 'endings' | 'situations' | 'voice' | 'settings' | 'advanced' | 'preview' | 'archive' | 'screens'

/**
 * 11/21 사용자(베이비챗식 깊이): 탭 6개 — 필수 칸이 있는 프로필·시작이 앞. 상태창은 '설정'(lore) 탭에,
 * 명령어·먼저 연락하기·엔딩은 '고급' 탭에 함께 펼친다. 칸·저장값은 그대로, 묶음과 이름만 바꿨다.
 */
export const TABS: Array<{ key: CreateTab; label: string }> = [
  { key: 'profile', label: msg('프로필') },
  { key: 'intro', label: msg('시작') },
  { key: 'lore', label: msg('설정') },
  { key: 'situations', label: msg('사진·음악') },
  // 12/21 사용자: 목소리는 만들 때 캐릭터마다 바로 정한다(11/12 에 숨겼던 탭을 다시 보인다). 음성 기능이 꺼진 환경에선 숨긴다(character-form hiddenTabs).
  { key: 'voice', label: msg('목소리') },
  // 12/8 사용자: 기록관·대화방 화면은 고급에서 빼서 따로.
  { key: 'archive', label: msg('기록관') },
  { key: 'screens', label: msg('대화방 화면(JSX)') },
  { key: 'settings', label: msg('등록') },
  { key: 'advanced', label: msg('고급') },
  { key: 'preview', label: msg('미리보기') },
]

/**
 * 만들기 머리 (레퍼런스 구조): 닫기 · 제목 · 등록, 그 아래 가로 스크롤 탭.
 * 탭에는 표시를 달지 않는다 — 필수는 칸의 별표가 말하고, 다 차기 전엔 등록이 잠겨 있다.
 */
export function CreateHeader({ tab, onTab, experienceType, canSubmit, canDraft, pending, buttons, closeHref, missingHint, onBlocked, onLeave, hidden = [] }: {
  tab: CreateTab
  /** 11/20 화면에서 뺀 탭(세계관)과 고급 설정을 켜야 보이는 탭(엔딩). 패널은 DOM 에 남아 값을 보낸다. */
  hidden?: CreateTab[]
  onTab: (t: CreateTab) => void
  experienceType: 'chat' | 'reality'
  missingHint?: string
  canSubmit: boolean
  canDraft: boolean
  pending: boolean
  /** create: 등록. save: 이미 등록한 캐릭터를 고칠 때 — 저장 하나. */
  buttons: 'create' | 'save'
  closeHref: string
  /** 11/20 게시가 잠겼을 때 누르면 — 무엇이 빠졌는지 알린다(안내 글은 10/20 요청으로 화면에서 숨겨 둔 채). */
  onBlocked?: () => void
  /** 뒤로 가기 — 만들기 안에서 직전에 보던 탭이 있으면 그 탭으로(12/29), 없으면 나간다. 저장하지 않은 글이 있으면 이동을 막고(preventDefault) 묻는다. */
  onLeave?: (e: React.MouseEvent) => void
}) {
  const t = useT()
  // 4개 넘게 있는 탭은 밀어서 본다 — '다음'으로 넘어간 탭이 화면 밖이면 보이는 자리로 끌어온다.
  useEffect(() => { document.querySelector(`.create-tabs [aria-controls="panel-${tab}"]`)?.scrollIntoView({ inline: 'nearest', block: 'nearest' }) }, [tab])
  return (
    <header style={{
      // 12/19 20 → 30: PC 에서 끝까지 내리면 미리보기(z 21)가 이 줄 위로 올라와 임시저장·게시가 안 눌렸고, 이 줄 안에 그려지는 도우미·옮겨오기 시트도 '다음' 막대(z 20)에 가려졌다.
      position: 'sticky', top: 'var(--top-h, 0px)', zIndex: 30, margin: '0 calc(-1 * var(--gutter))',
      background: 'var(--color-bg)',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 'clamp(0px, calc((100vw - 360px) / 10), 10px)', minHeight: 56, padding: '0 var(--gutter)' }}>
        {/* 12/8 사용자: 닫기(X) 대신 뒤로(<). */}
        <TransitionLink href={closeHref} direction="back" onClick={onLeave} aria-label={t('뒤로')} className="create-back"
          style={{ display: 'grid', placeItems: 'center', width: 44, height: 44, marginLeft: -10, color: 'var(--color-text-primary)' }}>
          <svg aria-hidden width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg>
        </TransitionLink>
        {/* 10/20: 보이는 제목은 지운다(사용자 요청) — 읽어 주는 기기만 듣는다. */}
        <h1 className="sr-only">{experienceType === 'chat' ? t('캐릭터챗') : t('미로 캐릭터')}</h1>
        {/* 10/20: '아직 필요' 안내도 화면에서 지운다(사용자 요청) — 읽어 주는 기기에만 알리고, 자리는 버튼을 오른쪽으로 미는 빈칸. */}
        <span className="sr-only" aria-live="polite">{missingHint}</span>
        <span style={{ flex: 1 }} />
        <HelperButton />
        {buttons === 'create' && <ImportButton />}
        {buttons === 'create' && <DraftPicker />}
        {/* 11/21 사용자: 임시저장·게시 글자를 키웠다(caption → body). */}
        {buttons === 'create' && <button type="submit" name="intent" value="draft" disabled={!canDraft || pending}
          style={{ minHeight: 44, padding: '4px 6px', background: 'none', border: 0, color: canDraft && !pending ? 'var(--color-text-secondary)' : 'var(--color-text-disabled)', cursor: canDraft && !pending ? 'pointer' : 'default', ...ACTION_TEXT }}>{t('임시저장')}</button>}
        <button type={canSubmit ? 'submit' : 'button'} name="intent" value="publish" disabled={pending || (!canSubmit && !onBlocked)} aria-disabled={!canSubmit}
          onClick={canSubmit ? undefined : onBlocked} className="hit" style={chip(true, canSubmit && !pending)}>
          {buttons === 'save' ? (pending ? t('저장 중') : t('저장')) : (pending ? t('게시 중') : t('게시'))}
        </button>
      </div>

      {/* 탭 사이 간격을 고르게 벌려 양쪽 여백이 같다. 첫·끝 탭의 글자가 페이지 여백선에 맞도록 탭 안쪽 여백(6px)만큼 뺀다. */}
      {/* 입력 탭은 고르게 펼치고, 미리보기도 배경 없는 밑줄 탭으로 구분한다. */}
      <div role="tablist" className="create-tabs" aria-label={t('만들기 항목')} style={{ display: 'flex', alignItems: 'center', gap: 12, overflowX: 'auto', scrollbarWidth: 'none', padding: '0 var(--gutter) 0 calc(var(--gutter) - 6px)', containerType: 'inline-size' }}>
        {/* 11/21 사용자: 처음 보이는 건 탭 4개까지, 나머지는 가로로 밀어서 — 탭 하나 = 탭 줄 폭의 1/4. */}
        <div style={{ flex: '0 0 auto', display: 'flex', justifyContent: 'flex-start', gap: 0 }}>
          {/* 11/21 사용자: 미리보기도 같은 가로 스크롤 탭으로(그 전엔 줄 끝의 작은 눈 아이콘 버튼). 데스크톱은 오른쪽에 늘 보여 탭을 숨긴다(create-preview-tab). */}
          {TABS.filter((x) => !hidden.includes(x.key)).map((x) => {
            const active = x.key === tab
            return (
              <button key={x.key} type="button" role="tab" className={x.key === 'preview' ? 'create-preview-tab' : undefined} aria-selected={active} aria-controls={`panel-${x.key}`} onClick={() => onTab(x.key)}
                style={{
                  position: 'relative', flex: '0 0 25cqi', minWidth: 'max-content', padding: '12px 6px', background: 'transparent', border: 0, cursor: 'pointer',
                  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 4,
                  fontSize: 'var(--tab-font, var(--font-body-size))', fontWeight: active ? 'var(--tab-weight, var(--weight-medium))' : 'var(--tab-weight, var(--weight-regular))',
                  color: active ? 'var(--color-text-primary)' : 'var(--tab-inactive, var(--color-text-secondary))',
                }}>
                {t(x.label)}
                {active && <motion.span layoutId="create-tab-underline" transition={spring.default}
                  style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 2, background: 'var(--color-accent)' }} />}
              </button>
            )
          })}
        </div>
      </div>
    </header>
  )
}

function chip(primary: boolean, on: boolean): React.CSSProperties {
  return {
    minHeight: 36, padding: '4px 14px', borderRadius: 'var(--radius-button)', border: 0, cursor: on ? 'pointer' : 'default',
    fontSize: 'var(--font-body-size)', fontWeight: 'var(--weight-semibold)',
    background: primary && on ? 'var(--color-accent)' : 'var(--color-surface-2)',
    color: primary && on ? 'var(--color-accent-on)' : on ? 'var(--color-text-primary)' : 'var(--color-text-disabled)',
  }
}

/**
 * 11/10 단계 이동(크랙 만들기식) — 폼 맨 아래에 붙는 이전/다음. 다음 버튼엔 다음 탭 이름을 써서 어디로 가는지 보이게.
 * 마지막 입력 탭에선 다음 대신 게시(편집이면 저장). 탭을 바꾸면 폼 맨 위로 올린다.
 */
export function StepNav({ tab, onTab, hidden = [], tryChat, finish }: {
  /** 마지막 탭의 게시(편집이면 저장) — 위 머리의 버튼과 같은 일을 한다. */
  finish?: { ready: boolean; pending: boolean; label: string; onBlocked: () => void }
  tab: CreateTab; onTab: (t: CreateTab) => void; hidden?: CreateTab[]
  /** 12/26 초안으로 대화해 보기 — 임시저장하고 나만의 방을 연다. 게시한 작품에는 없다. */
  tryChat?: { ready: boolean; pending: boolean; onBlocked: () => void } | undefined }) {
  const t = useT()
  const keys = TABS.filter(x => x.key !== 'preview' && !hidden.includes(x.key))
  const at = keys.findIndex(x => x.key === tab)
  if (at < 0) return null
  // 12/29 부드럽게 올리는 도중에 탭 내용이 바뀌면 브라우저가 멈춰 새 탭이 중간부터 보였다 — 새 탭을 그린 다음 바로 맨 위로.
  const go = (k: CreateTab) => { flushSync(() => onTab(k)); window.scrollTo({ top: 0, behavior: 'instant' }) }
  const next = keys[at + 1]
  return (
    <nav aria-label={t('단계 이동')} className="create-stepnav">
      {/* 12/8 사용자: 아래 ← (이전) 버튼은 지웠다 — 사이드바로 옮겨 다닌다. */}
      {tryChat ? <button type={tryChat.ready ? 'submit' : 'button'} name="intent" value="try" className="create-step-try" disabled={tryChat.pending} aria-disabled={!tryChat.ready} onClick={tryChat.ready ? undefined : tryChat.onBlocked}>{tryChat.pending ? t('여는 중') : t('대화해 보기')}</button> : <span />}
      {/* 12/8 사용자: '5 / 8' 같은 단계 숫자는 지웠다. */}
      <span />
      {next ? <button type="button" className="create-step-next" onClick={() => go(next.key)} aria-label={`${t('다음')} · ${t(next.label)}`}>{t('다음')}</button>
        // 12/29 마지막 탭에는 끝내는 버튼이 없어 맨 위의 게시를 찾아가야 했다.
        : finish ? <button type={finish.ready ? 'submit' : 'button'} name="intent" value="publish" className="create-step-next" disabled={finish.pending} aria-disabled={!finish.ready} onClick={finish.ready ? undefined : finish.onBlocked}>{finish.label}</button> : <span />}
    </nav>
  )
}

/**
 * 12/8 사용자: 만들기는 따로 된 작업 화면 — 데스크톱은 왼쪽 사이드바(항목 목록) · 가운데 편집 · 오른쪽 미리보기.
 * 휴대폰은 위쪽 탭 그대로(이 사이드바는 CSS 로 768px 이상에서만 보인다).
 */
const SIDEBAR_HINT: Partial<Record<CreateTab, string>> = {
  profile: msg('이름·사진·캐릭터 설정'), intro: msg('인트로·시작 상황·페르소나'), lore: msg('세계관·설정집·상태창'),
  situations: msg('상황 사진·BGM'), voice: msg('캐릭터마다 목소리 고르기'), archive: msg('세계관 자료·웹사이트'), screens: msg('버튼으로 여는 선택지·지도'), settings: msg('태그·공개·기본값'), advanced: msg('명령어·엔딩'),
}
export function CreateSidebar({ tab, onTab, hidden = [] }: { tab: CreateTab; onTab: (t: CreateTab) => void; hidden?: CreateTab[] }) {
  const t = useT()
  return (
    <nav className="create-sidebar" aria-label={t('만들기 항목')}>
      {TABS.filter(x => x.key !== 'preview' && !hidden.includes(x.key)).map((x, i) => {
        const active = x.key === tab
        return (
          <button key={x.key} type="button" aria-current={active ? 'step' : undefined} aria-controls={`panel-${x.key}`} onClick={() => onTab(x.key)}
            style={{ display: 'flex', alignItems: 'flex-start', gap: 10, width: '100%', padding: '10px 12px', borderRadius: 10, border: 0, textAlign: 'left', cursor: 'pointer',
              background: active ? 'var(--color-surface-2)' : 'transparent', color: 'var(--color-text-primary)', font: 'inherit' }}>
            <span aria-hidden style={{ flex: 'none', display: 'grid', placeItems: 'center', width: 22, height: 22, borderRadius: 11, fontSize: 12, fontWeight: 700,
              background: active ? 'var(--color-accent)' : 'var(--color-surface-3)', color: active ? 'var(--color-accent-on)' : 'var(--color-text-primary)' }}>{i + 1}</span>
            <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
              <strong style={{ fontSize: 15, fontWeight: active ? 700 : 500 }}>{t(x.label)}</strong>
              {SIDEBAR_HINT[x.key] && <span style={{ fontSize: 12, color: 'var(--color-text-tertiary)', marginTop: 2 }}>{t(SIDEBAR_HINT[x.key]!)}</span>}
            </span>
          </button>
        )
      })}
    </nav>
  )
}
