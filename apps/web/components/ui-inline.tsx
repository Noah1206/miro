'use client'
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useToast } from '@/components/ui'
import { useLanguage } from '@/lib/i18n/client'
import type { UiKit } from '@/lib/ui-kit'

/**
 * 1/2 제작자 JSX 화면 하나를 그린다 — 답 안(높이는 내용에 맞춤)과 '화면' 버튼 시트(높이 고정)가 같이 쓴다.
 * 샌드박스 iframe(allow-same-origin 없음)이라 미로의 쿠키·저장소·화면에 닿지 못하고, 바깥으로 요청도 못 보낸다(아래 CSP). 코드는 서버가 미리 변환해 둔 것(lib/ui-kit).
 * sendMessage·fillInput 은 입력창에 채우기만 한다 — 누르는 순간 턴을 쓰지 않게(12/26 결정). 유저가 방금 누른 것일 때, 가장 최근 답의 화면에서만.
 */
type Room = { kit: UiKit | null; workId: string; names: ReadonlySet<string>; status: string | null; /** 가장 최근 답의 메시지 id — 그 답의 화면만 말을 보내고 값을 저장한다. */ liveId: string | null }
const Ctx = createContext<Room>({ kit: null, workId: '', names: new Set(), status: null, liveId: null })
export const useUiRoom = () => useContext(Ctx)
export function UiRoom({ kit, workId, status = null, children }: { kit: UiKit | null; workId: string; status?: string | null; children: ReactNode }) {
  const value = useMemo(() => ({ kit, workId, status, liveId: null, names: new Set([...Object.keys(kit?.comps ?? {}), ...Object.keys(kit?.errors ?? {})]) }), [kit, workId, status])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
/** 대화 목록이 가장 최근 답을 알려 준다. */
export function UiLive({ id, children }: { id: string | null; children: ReactNode }) {
  const room = useUiRoom()
  const value = useMemo(() => ({ ...room, liveId: id }), [room, id])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

const MAX_HEIGHT = 4000
const js = (code: string) => code.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '\\x3c!--')
const data = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c')
// 답 안에서는 높이를 내용에 맞추므로 '화면 가득' 클래스가 서로 키우지 않게 푼다.
const FIT = '.min-h-screen,.min-h-dvh,.min-h-svh,.min-h-lvh{min-height:0!important}.h-screen,.h-dvh,.h-svh,.h-lvh{height:auto!important}'

function buildDoc(kit: UiKit, tag: string, run: Record<string, unknown>, color: string): string {
  const need: string[] = []
  const add = (name: string) => { if (need.includes(name) || !kit.comps[name]) return; kit.comps[name]!.deps.forEach(add); need.push(name) }
  add(tag)
  const parts = [...(kit.shared ? [['@shared', kit.shared] as const] : []), ...need.map(n => [n, kit.comps[n]!] as const)]
  const icons = Object.assign({}, ...parts.map(([, c]) => c.icons))
  return `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="connect-src 'none'; form-action 'none'; frame-src 'none'"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">`
    + `<style>${kit.css.replace(/<\/style/gi, '<\\/style')}\nhtml,body{margin:0;background:transparent;color:${color}}body{font-size:15px;line-height:1.5;overflow-wrap:anywhere}#root{display:flow-root}${run.fit ? FIT : 'html,body,#root{min-height:100%}'}</style>`
    + `<script src="/vendor/react.production.min.js"></script><script src="/vendor/react-dom.production.min.js"></script>${parts.some(([, c]) => c.motion) ? '<script src="/vendor/motion-14.6.0.min.js"></script>' : ''}<script src="/vendor/ui-runtime.js"></script></head><body><div id="root"></div>`
    + parts.map(([name, c]) => `<script>__miroDef(${data(name)},function(exports,require,module){${js(c.js)}\n})</script>`).join('')
    + `<script>__miroRun(${data({ ...run, tag, icons, strings: kit.strings })})</script></body></html>`
}

// ── 계정별로 이어지는 값(useUserValue) — 이 기기의 저장소에 작품마다 따로. ponytail: 기기를 바꾸면 이어지지 않는다, 필요해지면 DB 칸으로.
const VALUE_KEYS = 50, VALUE_BYTES = 64_000, VALUE_EVENT = 'miro:ui-values'
const valueKey = (workId: string) => `miro:ui-values:${workId}`
function readValues(workId: string): Record<string, unknown> {
  try { const v = JSON.parse(localStorage.getItem(valueKey(workId)) ?? '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {} } catch { return {} }
}
function writeValue(workId: string, key: string, value: unknown): boolean {
  if (!/^[A-Za-z0-9][\w.-]{0,63}$/.test(key)) return false
  const next = { ...readValues(workId) }
  if (value === null) delete next[key]; else next[key] = value
  const text = JSON.stringify(next)
  if (Object.keys(next).length > VALUE_KEYS || text.length > VALUE_BYTES) return false
  try { localStorage.setItem(valueKey(workId), text) } catch { return false }
  window.dispatchEvent(new CustomEvent(VALUE_EVENT, { detail: workId }))
  return true
}

/** 한 번 그린 화면의 높이 — 다시 그릴 때 아래 글이 밀리지 않게 그만큼 비워 둔다. */
const heights = new Map<string, number>()

export function UiInline({ kit, tag, props, live, workId, status = null, height, onSend, onFill, onError, onGrow }: {
  kit: UiKit; tag: string; props: Record<string, unknown>; workId: string; status?: string | null
  /** 말을 보내고 값을 저장할 수 있는가(가장 최근 답·버튼 시트). 만들기 미리보기는 onSend 로 알림만. */
  live: boolean
  /** 정하면 그 높이로 고정(시트), 없으면 내용에 맞춘다. */
  height?: number | string
  onSend?: (text: string) => void; onFill?: (text: string) => void; onError?: (text: string | null) => void; onGrow?: () => void
}) {
  const box = useRef<HTMLDivElement>(null), frame = useRef<HTMLIFrameElement>(null)
  const language = useLanguage()
  const toast = useToast()
  const propText = JSON.stringify(props), id = `${workId}:${tag}:${propText}`
  const [near, setNear] = useState(height !== undefined)
  const [tall, setTall] = useState(() => heights.get(id) ?? 0)
  const [failed, setFailed] = useState(false)
  // 긴 대화에서 화면이 수십 개여도 보이는 근처만 돌린다.
  useEffect(() => {
    if (near || !box.current) return
    const io = new IntersectionObserver(e => { if (e.some(x => x.isIntersecting)) setNear(true) }, { rootMargin: '600px 0px' })
    io.observe(box.current)
    return () => io.disconnect()
  }, [near])
  // 대화 중에 밝은·어두운 화면을 바꾸면 글자색을 다시 맞춘다(iframe 안은 바깥 색을 물려받지 않는다).
  const [theme, setTheme] = useState('')
  useEffect(() => {
    const read = () => setTheme(document.documentElement.dataset.theme ?? '')
    read()
    const mo = new MutationObserver(read)
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => mo.disconnect()
  }, [])
  const onErrorRef = useRef(onError); onErrorRef.current = onError
  const first = useRef({ live, status }); first.current = { live, status }
  const [doc, setDoc] = useState<string | null>(null)
  useEffect(() => {
    if (!near || !box.current || !kit.comps[tag]) { setDoc(null); return }
    const color = getComputedStyle(box.current).color, rgb = color.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0]
    const dark = rgb[0]! * .3 + rgb[1]! * .59 + rgb[2]! * .11 > 140   // 글자가 밝으면 어두운 화면
    setFailed(false); onErrorRef.current?.(null)
    setDoc(buildDoc(kit, tag, { props: JSON.parse(propText), lang: language === 'zh' ? 'zh-CN' : language, dark, fit: height === undefined, live: first.current.live, status: first.current.status, values: readValues(workId) }, color))
  }, [near, kit, tag, propText, language, height, workId, theme])
  // 화면이 스스로 다른 주소로 넘어가면(가짜 로그인 창) 닫는다 — 같은 글을 그리는 동안 두 번째로 열린 것은 우리가 연 것이 아니다.
  const opened = useRef<string | null>(null)
  const onLoad = () => { if (opened.current === doc) { setDoc(null); setFailed(true); onErrorRef.current?.('navigation') } else opened.current = doc }
  const act = useRef({ live, onSend, onFill, onGrow }); act.current = { live, onSend, onFill, onGrow }
  useEffect(() => {
    let filled = 0
    const on = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || !e.data || typeof e.data !== 'object') return
      const d = e.data as { miro?: string; text?: unknown; h?: unknown; key?: unknown; value?: unknown }
      const text = typeof d.text === 'string' ? d.text.slice(0, 2000) : ''
      if (d.miro === 'height' && typeof d.h === 'number' && height === undefined) { const h = Math.min(MAX_HEIGHT, Math.max(0, d.h)); heights.set(id, h); setTall(h); act.current.onGrow?.() }
      if (d.miro === 'error') { setFailed(true); onErrorRef.current?.(text) }
      if (!act.current.live) return
      if ((d.miro === 'send' || d.miro === 'fill') && text.trim()) {
        // 그려질 때·타이머에서 부른 것은 무시한다 — 유저가 방금 누른 것만, 0.3초에 한 번.
        if (navigator.userActivation && !navigator.userActivation.isActive || Date.now() - filled < 300) return
        filled = Date.now()
        if (d.miro === 'send') act.current.onSend?.(text); else act.current.onFill?.(text)
      }
      if (d.miro === 'toast' && text.trim()) toast(text.slice(0, 200))
      if (d.miro === 'value' && typeof d.key === 'string') writeValue(workId, d.key, d.value ?? null)
    }
    window.addEventListener('message', on)
    return () => window.removeEventListener('message', on)
  }, [id, height, toast, workId])
  // 새 답이 오면 지난 화면은 읽기만, 다른 화면이 바꾼 값은 모두에게.
  useEffect(() => {
    const send = () => frame.current?.contentWindow?.postMessage({ miroSet: { live: act.current.live, values: readValues(workId) } }, '*')
    send()
    const on = (e: Event) => { if ((e as CustomEvent<string>).detail === workId) send() }
    window.addEventListener(VALUE_EVENT, on)
    return () => window.removeEventListener(VALUE_EVENT, on)
  }, [live, doc, workId])
  return <div ref={box} data-ui-screen={tag} hidden={failed && height === undefined} style={{ width: '100%', ...(height === undefined ? { minHeight: doc ? undefined : tall || 24 } : { height }) }}>
    {doc && <iframe ref={frame} title={tag} srcDoc={doc} sandbox="allow-scripts" onLoad={onLoad}
      style={{ display: 'block', width: '100%', height: height === undefined ? tall : '100%', border: 0, background: 'transparent', colorScheme: 'normal' }} />}
  </div>
}

/** 입력창에 채우기 — send 는 쓰던 글을 바꾸고, fill 은 뒤에 이어 붙인다(composer 가 받는다). */
export const composeFromUi = (text: string, append = false) => { window.dispatchEvent(new CustomEvent('miro:compose', { detail: { text, append } })) }
