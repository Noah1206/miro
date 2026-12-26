'use client'
import { useEffect, useMemo, useRef } from 'react'

/**
 * 12/8 제작자 커스텀 화면(JSX·HTML) — 샌드박스 iframe(allow-same-origin 없음: 미로 쿠키·화면에 닿지 못함)에서 돌린다.
 * 화면 → 미로: sendMessage(text) / miro.send(text) 는 채팅 입력창에 채운다(보내는 것은 유저), showNotification(msg) 은 알림.
 * 미로 → 화면: miro.state = { status }(지금 상태창 글). zip 사이트 화면은 iframe 이름(window.name)으로 넘긴다(lib/work-site UI_BRIDGE 가 읽는다). JSX 는 우리 도메인에 둔 React 18·Babel 로 그 자리에서 변환한다.
 */
export type UiCode = { name: string; kind: 'html' | 'jsx' | 'site'; code: string }

const esc = (s: string) => s.replace(/<\/script/gi, '<\\/script')
function jsxSource(code: string): string {
  let main = 'App'
  const body = code
    .replace(/^\s*import\s[^\n]*$/gm, '')
    .replace(/export\s+default\s+function\s+(\w+)/, (_m, n: string) => { main = n; return `function ${n}` })
    .replace(/export\s+default\s+(\w+)\s*;?/, (_m, n: string) => { main = n; return '' })
    .replace(/export\s+(?=(function|const|let|class)\s)/g, '')
  return `const { useState, useEffect, useMemo, useRef, useCallback, useReducer, Fragment } = React;\n${body}\n;ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(typeof ${main} !== 'undefined' ? ${main} : (() => null)));`
}

export function buildUiDoc(ui: UiCode, state: { status: string | null }): string {
  if (ui.kind === 'site') return ''
  const bridge = `<script>window.miro={state:${esc(JSON.stringify(state))},send:function(t){parent.postMessage({miro:'send',text:String(t)},'*')},notify:function(m){parent.postMessage({miro:'toast',text:String(m)},'*')}};window.sendMessage=window.miro.send;window.showNotification=window.miro.notify;</script>`
  // 12/26 가짜 로그인 창 막기 — 화면이 바깥으로 요청을 보내거나 양식을 제출하지 못하게. 사진·글꼴·스크립트 주소는 열어 둔다(그 길로 새는 것까지는 못 막는다 — 화면 아래 안내 문구가 함께 있다).
  const base = '<meta http-equiv="Content-Security-Policy" content="connect-src \'none\'; form-action \'none\'; frame-src \'none\'"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>:root{color-scheme:dark}html,body{margin:0;background:#18181b;color:#eee;font-family:system-ui,sans-serif}</style>'
  return ui.kind === 'jsx'
    ? `<!doctype html><html><head>${base}${bridge}<script src="/vendor/react.production.min.js"></script><script src="/vendor/react-dom.production.min.js"></script><script src="/vendor/babel.min.js"></script></head><body><div id="root"></div><script type="text/babel" data-presets="react">${esc(jsxSource(ui.code))}</script></body></html>`
    : `<!doctype html><html><head>${base}${bridge}</head><body>${ui.code}</body></html>`
}

export function UiFrame({ ui, status, onSend, onToast, height = 480 }: { ui: UiCode; status: string | null; onSend?: (text: string) => void; onToast?: (text: string) => void; height?: number | string }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const doc = useMemo(() => buildUiDoc(ui, { status }), [ui, status])
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || !e.data || typeof e.data !== 'object') return
      const d = e.data as { miro?: string; text?: unknown }
      const text = typeof d.text === 'string' ? d.text.slice(0, 2000) : ''
      if (d.miro === 'send' && text.trim()) onSend?.(text)
      if (d.miro === 'toast' && text.trim()) onToast?.(text)
    }
    window.addEventListener('message', on)
    return () => window.removeEventListener('message', on)
  }, [onSend, onToast])
  // 12/8 zip 으로 올린 화면 사이트는 그 하위 주소를 그대로 연다(서버가 샌드박스 CSP 를 붙인다).
  const src = ui.kind === 'site' ? (process.env.NODE_ENV === 'production' ? `https://w-${ui.code}.miroapp.app/` : `/work-site/${ui.code}/`) : undefined
  return <iframe ref={frame} title={ui.name} {...(src ? { src, name: JSON.stringify({ status }) } : { srcDoc: doc })} sandbox="allow-scripts allow-forms allow-modals"
    style={{ display: 'block', width: '100%', height, border: 0, borderRadius: 12, background: 'var(--color-surface-1)' }} />
}
