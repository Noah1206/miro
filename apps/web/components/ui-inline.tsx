'use client'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { UI_KEY, type RoomCall } from '@miro/domain'
import { useToast } from '@/components/ui'
import { useLanguage, useT } from '@/lib/i18n/client'
import type { UiKit } from '@/lib/ui-kit'
import type { RoomSetup } from '@/lib/ui-screens'
import { characterImageSources } from '@/lib/character-image'
import { isUnveilPhoto } from '@/lib/unveil-photo'

/**
 * 1/2 제작자 JSX 화면 하나를 그린다 — 답 안(높이는 내용에 맞춤), 대화방 배경, 떠 있는 창, '화면' 버튼 시트가 같이 쓴다.
 * 샌드박스 iframe(allow-same-origin 없음)이라 미로의 쿠키·저장소·화면에 닿지 못하고, 바깥으로 요청도 못 보낸다(아래 CSP). 코드는 서버가 미리 변환해 둔 것(lib/ui-kit).
 * sendMessage 는 바로 보낸다(1/2 사용자 — 12/26 의 '입력창에 채우기만'을 뒤집음). 대신 유저가 방금 누른 것일 때, 가장 최근 답의 화면에서만. fillInput 은 입력창에 채우기만.
 */
type Values = Record<string, unknown>
type Room = {
  kit: UiKit | null; setup: RoomSetup | null; names: ReadonlySet<string>; status: string | null
  /** useUserValue 로 저장된 값 — 조건(ui-rules)도 이것을 본다. */
  values: Values; setValue: (key: string, value: unknown) => void
  /** 가장 최근 답의 메시지 id — 그 답의 화면만 말을 보내고 값을 저장한다. */
  liveId: string | null
  /** 지금 상황 사진과, 마지막 답에서 나온 사진들 — 화면 코드의 usePhoto·usePhotos. */
  photo: string | null; photos: readonly string[]
}
const NONE: ReadonlySet<string> = new Set(), NO_PHOTOS: readonly string[] = []
const Ctx = createContext<Room>({ kit: null, setup: null, names: NONE, status: null, values: {}, setValue: () => {}, liveId: null, photo: null, photos: NO_PHOTOS })
export const useUiRoom = () => useContext(Ctx)

const kits = new Map<string, UiKit>()
/** 화면 코드는 주소로 따로 받는다(주소가 코드의 지문이라 한 번만) — 못 받으면 2초 뒤 한 번 더. */
function useKit(src: string | undefined, given: UiKit | null): UiKit | null {
  const [kit, setKit] = useState<UiKit | null>(() => given ?? kits.get(src ?? '') ?? null)
  useEffect(() => {
    if (!src) { setKit(given); return }
    let alive = true
    const load = async () => {
      if (!kits.has(src)) { const r = await fetch(src); if (!r.ok) throw new Error(String(r.status)); kits.set(src, await r.json() as UiKit) }
      if (alive) setKit(kits.get(src)!)
    }
    void load().catch(() => setTimeout(() => void load().catch(() => {}), 2000))
    return () => { alive = false }
  }, [src, given])
  return kit
}

/** src 면 코드를 받아 오고, kit 이면 그대로 쓴다(비회원 방). workId 가 있으면 저장한 값을 계정에 남긴다 — 비회원은 이 화면에서만. */
export function UiRoom({ setup, kit: given = null, src, workId, saved, status = null, children }: {
  setup: RoomSetup | null; kit?: UiKit | null; src?: string; workId?: string; saved?: Values; status?: string | null; children: ReactNode
}) {
  const kit = useKit(src, given)
  useEffect(() => { if (src || given) RUNTIME.forEach(name => void vendor(name).catch(() => {})) }, [src, given])
  const [values, setValues] = useState<Values>(saved ?? {})
  const pending = useRef<Values>({}), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const t = useT(), toast = useToast()
  const flush = useCallback(() => {
    clearTimeout(timer.current)
    const set = pending.current
    if (!workId || !Object.keys(set).length) return
    pending.current = {}
    void fetch('/api/ui-values', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ workId, set }), keepalive: true })
      .then(r => { if (!r.ok) throw new Error(String(r.status)) })
      .catch(() => toast(t('화면에서 모은 값을 저장하지 못했어요. 새로고침하면 사라질 수 있어요.'), 'error'))
  }, [workId, toast, t])
  const flushRef = useRef(flush); flushRef.current = flush
  // 나가거나 다른 앱으로 넘어갈 때 아직 안 보낸 값을 보낸다.
  useEffect(() => {
    const on = () => { if (document.visibilityState === 'hidden') flushRef.current() }
    document.addEventListener('visibilitychange', on)
    return () => { document.removeEventListener('visibilitychange', on); flushRef.current() }
  }, [])
  const setValue = useCallback((key: string, value: unknown) => {
    if (!UI_KEY.test(key)) return
    setValues(cur => withValue(cur, key, value))
    pending.current[key] = value ?? null
    clearTimeout(timer.current); timer.current = setTimeout(() => flushRef.current(), 400)
  }, [])
  const names = useMemo(() => setup ? new Set(setup.names) : NONE, [setup])
  const value = useMemo((): Room => ({ kit, setup, names, status, values, setValue, liveId: null, photo: null, photos: NO_PHOTOS }), [kit, setup, names, status, values, setValue])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
export function withValue(cur: Values, key: string, value: unknown): Values {
  const next = { ...cur }
  if (value === null || value === undefined) delete next[key]; else next[key] = value
  return next
}
/** 만들기 미리보기 — 값은 부르는 쪽이 들고 있다(저장하지 않는다). */
export function UiRoomPreview({ kit, setup, values, setValue, photo, photos, children }: Pick<Room, 'kit' | 'setup' | 'values' | 'setValue' | 'photo' | 'photos'> & { children: ReactNode }) {
  const value = useMemo((): Room => ({ kit, setup, values, setValue, names: setup ? new Set(setup.names) : NONE, status: null, liveId: null, photo, photos }), [kit, setup, values, setValue, photo, photos])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
/** 대화 목록이 가장 최근 답과 지금 사진을 알려 준다. */
export function UiLive({ id, photo, photos, children }: { id: string | null; photo: string | null; photos: readonly string[]; children: ReactNode }) {
  const room = useUiRoom(), list = photos.join('\n')
  const value = useMemo(() => ({ ...room, liveId: id, photo, photos: list ? list.split('\n') : NO_PHOTOS }), [room, id, photo, list])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
/** 이 방의 화면 하나 — 값·저장·보내기를 방에 이어 준다. */
export function RoomScreen({ call, live, photos, photoBehind, height, onGrow, onError, onDone }: { call: RoomCall; live: boolean; /** 이 화면 뒤에 사진이 깔려 있다(배경 자리). */ photoBehind?: boolean; /** 지난 답의 화면 — 지금 사진 대신 그 답의 사진을 준다. */ photos?: readonly string[]; height?: number | string; onGrow?: () => void; onError?: (text: string | null) => void; /** 말을 보내거나 채운 뒤(시트 닫기). */ onDone?: () => void }) {
  const { kit, status, values, setValue, photo, photos: now } = useUiRoom()
  return kit?.comps[call.tag] ? <UiInline kit={kit} tag={call.tag} props={call.props} live={live} status={status} values={values} onValue={setValue} photo={photos ? photos.at(-1) ?? null : photo} photos={photos ?? now} photoBehind={photoBehind} height={height} onGrow={onGrow} onError={onError}
    onSend={text => { onDone?.(); composeFromUi(text, 'send') }} onFill={text => { onDone?.(); composeFromUi(text, 'append') }} /> : null
}

const MAX_HEIGHT = 4000
const js = (code: string) => code.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '\\x3c!--')
const data = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c')
// 답 안에서는 높이를 내용에 맞추므로 '화면 가득' 클래스가 서로 키우지 않게 푼다.
const FIT = '.min-h-screen,.min-h-dvh,.min-h-svh,.min-h-lvh{min-height:0!important}.h-screen,.h-dvh,.h-svh,.h-lvh{height:auto!important}'

/**
 * 실행 파일(react·실행기·motion)은 여기서 한 번만 받아 글로 넣어 준다 — 샌드박스 iframe 은 브라우저 캐시를 쓰지 못해,
 * 주소로 부르면 화면마다 새로 내려받느라 2~4초 비어 있었다(1/2 운영에서 확인).
 */
const files = new Map<string, Promise<string>>()
function vendor(name: string): Promise<string> {
  let hit = files.get(name)
  if (!hit) { hit = fetch(`/vendor/${name}`).then(r => { if (!r.ok) throw new Error(`${name} ${r.status}`); return r.text() }); files.set(name, hit); hit.catch(() => files.delete(name)) }
  return hit
}
const RUNTIME = ['react.production.min.js', 'react-dom.production.min.js', 'ui-runtime.js'], MOTION = 'motion-14.6.0.min.js'

async function buildDoc(kit: UiKit, tag: string, run: Record<string, unknown>, color: string): Promise<string> {
  const need: string[] = []
  const add = (name: string) => { if (need.includes(name) || !kit.comps[name]) return; kit.comps[name]!.deps.forEach(add); need.push(name) }
  add(tag)
  const parts = [...(kit.shared ? [['@shared', kit.shared] as const] : []), ...need.map(n => [n, kit.comps[n]!] as const)]
  const icons = Object.assign({}, ...parts.map(([, c]) => c.icons))
  const libs = await Promise.all([...RUNTIME.slice(0, 2), ...(parts.some(([, c]) => c.motion) ? [MOTION] : []), RUNTIME[2]!].map(vendor))
  return `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="connect-src 'none'; form-action 'none'; frame-src 'none'"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">`
    + `<style>${kit.css.replace(/<\/style/gi, '<\\/style')}\nhtml,body{margin:0;background:transparent;color:${color}}body{font-size:15px;line-height:1.5;overflow-wrap:anywhere}#root{display:flow-root}${run.fit ? FIT : 'html,body,#root{min-height:100%}'}</style>`
    + `${libs.map(code => `<script>${js(code)}</script>`).join('')}</head><body><div id="root"></div>`
    + parts.map(([name, c]) => `<script>__miroDef(${data(name)},function(exports,require,module){${js(c.js)}\n})</script>`).join('')
    + `<script>__miroRun(${data({ ...run, tag, icons, strings: kit.strings })})</script></body></html>`
}

/** 화면 안으로 보낼 사진 — 보통 사진은 주소로. 언베일 사진은 로그인한 사람에게만 열리는데 샌드박스 안에서는 로그인 정보가 없어, 여기서 받아 파일째 넘긴다. */
type SentPhoto = { url: string } | { id: string; blob: Blob }
const blobs = new Map<string, Promise<SentPhoto | null>>()
function sendable(src: string): SentPhoto | Promise<SentPhoto | null> {
  const sized = characterImageSources(src, 'detail'), url = sized.srcSet?.split(', ').at(-1)!.split(' ')[0] ?? sized.src
  if (!isUnveilPhoto(src)) return { url }
  if (!blobs.has(src)) blobs.set(src, fetch(url).then(async r => (r.ok ? { id: src, blob: await r.blob() } : null)).catch(() => { blobs.delete(src); return null }))
  return blobs.get(src)!
}

/** 한 번 그린 화면의 높이 — 다시 그릴 때 아래 글이 밀리지 않게 그만큼 비워 둔다. */
const heights = new Map<string, number>()

export function UiInline({ kit, tag, props, live, values, photo = null, photos = NO_PHOTOS, photoBehind = false, onValue, status = null, height, onSend, onFill, onError, onGrow }: {
  kit: UiKit; tag: string; props: Record<string, unknown>; status?: string | null
  /** 말을 보내고 값을 저장할 수 있는가(가장 최근 답·떠 있는 창·버튼 시트). */
  live: boolean
  values: Values; onValue?: (key: string, value: unknown) => void
  photo?: string | null; photos?: readonly string[]; photoBehind?: boolean
  /** 정하면 그 높이로 고정(시트·배경), 없으면 내용에 맞춘다. */
  height?: number | string
  onSend?: (text: string) => void; onFill?: (text: string) => void; onError?: (text: string | null) => void; onGrow?: () => void
}) {
  const box = useRef<HTMLDivElement>(null), frame = useRef<HTMLIFrameElement>(null)
  const language = useLanguage()
  const toast = useToast()
  const propText = JSON.stringify(props), id = `${tag}:${propText}`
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
  const first = useRef({ live, status, values, propText, photoBehind }); first.current = { live, status, values, propText, photoBehind }
  const [doc, setDoc] = useState<string | null>(null)
  useEffect(() => {
    if (!near || !box.current || !kit.comps[tag]) { setDoc(null); return }
    const color = getComputedStyle(box.current).color, rgb = color.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0]
    const dark = rgb[0]! * .3 + rgb[1]! * .59 + rgb[2]! * .11 > 140   // 글자가 밝으면 어두운 화면
    setFailed(false); onErrorRef.current?.(null)
    let alive = true
    const draw = () => buildDoc(kit, tag, { props: JSON.parse(first.current.propText), lang: language === 'zh' ? 'zh-CN' : language, dark, fit: height === undefined, live: first.current.live, status: first.current.status, values: first.current.values, photoBehind: first.current.photoBehind }, color).then(next => { if (alive) setDoc(next) })
    void draw().catch(() => setTimeout(() => { if (alive) void draw().catch(() => {}) }, 2000))   // 실행 파일을 못 받으면 2초 뒤 한 번 더
    return () => { alive = false }
  }, [near, kit, tag, language, height, theme])
  // 화면이 스스로 다른 주소로 넘어가면(가짜 로그인 창) 닫는다 — 같은 글을 그리는 동안 두 번째로 열린 것은 우리가 연 것이 아니다.
  const opened = useRef<string | null>(null)
  const [loaded, setLoaded] = useState(0)   // 실행기가 준비된 뒤에 사진을 보낸다 — 그 전에 보낸 말은 사라진다
  const onLoad = () => { setLoaded(n => n + 1); if (opened.current === doc) { setDoc(null); setFailed(true); onErrorRef.current?.('navigation') } else opened.current = doc }
  const act = useRef({ live, onSend, onFill, onGrow, onValue }); act.current = { live, onSend, onFill, onGrow, onValue }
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
      if (d.miro === 'value' && typeof d.key === 'string') act.current.onValue?.(d.key, d.value ?? null)
    }
    window.addEventListener('message', on)
    return () => window.removeEventListener('message', on)
  }, [id, height, toast])
  // 새 답이 오면 지난 화면은 읽기만, 저장된 값이 바뀌면 모든 화면에, 값(props)이 바뀌면 다시 시작하지 않고 그 자리에서.
  useEffect(() => { frame.current?.contentWindow?.postMessage({ miroSet: { live, values, photoBehind, props: JSON.parse(propText) } }, '*') }, [live, values, propText, photoBehind, doc, loaded])
  const photoKey = JSON.stringify([photo, ...photos])
  useEffect(() => {
    if (!doc) return
    let alive = true
    const [now, ...list] = JSON.parse(photoKey) as [string | null, ...string[]]
    void Promise.all([now && sendable(now), ...list.map(sendable)]).then(([p, ...all]) => { if (alive) frame.current?.contentWindow?.postMessage({ miroSet: { photo: p || null, photos: all.filter(x => !!x) } }, '*') })
    return () => { alive = false }
  }, [photoKey, doc, loaded])
  return <div ref={box} data-ui-screen={tag} hidden={failed && height === undefined} style={{ width: '100%', ...(height === undefined ? { minHeight: doc ? undefined : tall || 24 } : { height }) }}>
    {doc && <iframe ref={frame} title={tag} srcDoc={doc} sandbox="allow-scripts" onLoad={onLoad}
      style={{ display: 'block', width: '100%', height: height === undefined ? tall : '100%', border: 0, background: 'transparent', colorScheme: 'normal' }} />}
  </div>
}

/** 화면이 보낸 말을 입력창(composer)에 넘긴다 — send: 쓰던 글은 그대로 두고 바로 보낸다 · fill: 쓰던 글을 바꾼다 · append: 뒤에 이어 붙인다. */
export const composeFromUi = (text: string, how: 'send' | 'fill' | 'append') => { window.dispatchEvent(new CustomEvent('miro:compose', { detail: { text, how } })) }
