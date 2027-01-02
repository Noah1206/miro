/**
 * 1/2 답 안에 그려지는 화면(JSX 컴포넌트) — AI 가 글 사이에 `<StatusCard name='아리아' hp={30} />` 를 쓰면 그 자리에 제작자의 화면을 그린다.
 * 여기는 글에서 태그를 떼어 내고, 태그의 값과 코드의 매개변수를 읽는 순수 함수만 둔다(엔진 검증·대화 화면·만들기가 같이 쓴다).
 * 값은 코드로 실행하지 않는다 — 글자·숫자·참거짓·목록·객체만 직접 읽고, 못 읽는 값은 뺀다(컴포넌트의 기본값으로 그려진다).
 */
export type UiProp = { name: string; type: string; /** 코드에 적힌 기본값(글 그대로, 짧게). */ def: string; desc?: string }
/** always: 매 턴 AI 에게 알려 준다 · keyword: 유저가 이번에 그 말을 했을 때만 · cond: AI 없이 조건이 맞을 때(ui-rules) · off: 알리지 않는다(이미 나온 화면은 보인다) · button: 대화방 '화면' 버튼으로만 연다. */
export const UI_WHEN = ['always', 'keyword', 'cond', 'off', 'button'] as const
export type UiWhen = (typeof UI_WHEN)[number]
/** AI 지시문에 실리는 화면 하나. */
export type UiTag = { tag: string; when: 'always' | 'keyword'; keywords: string[]; guide: string; props: UiProp[]; /** 답 안이 아니라 대화방 배경·떠 있는 창에 그린다(ui-rules UiPlace). */ place?: 'background' | 'float' | 'top' }
export const UI_TAG_NAME = /^[A-Z][A-Za-z0-9_]{0,29}$/

const SPACE = /\s/
const skip = (s: string, i: number) => {
  for (;;) {
    while (i < s.length && SPACE.test(s[i]!)) i++
    const line = s.startsWith('//', i)
    if (!line && !s.startsWith('/*', i)) return i
    const n = s.indexOf(line ? '\n' : '*/', i)
    i = n < 0 ? s.length : line ? n : n + 2
  }
}
type Read = { value: unknown; end: number } | null

function readString(s: string, i: number): { value: string; end: number } | null {
  const q = s[i]
  let out = ''
  for (let k = i + 1; k < s.length; k++) {
    const ch = s[k]!
    if (ch === '\\') { const n = s[++k]; out += n === 'n' ? '\n' : n === 't' ? '\t' : n ?? ''; continue }
    if (ch === q) return { value: out, end: k + 1 }
    if (q === '`' && ch === '$' && s[k + 1] === '{') return null
    out += ch
  }
  return null
}

/** JSON 이나 JavaScript 모양(따옴표 없는 키·작은따옴표·끝 쉼표)의 값 하나. 함수·변수·계산식은 null. */
export function readLiteral(s: string, from: number, depth = 0): Read {
  const i = skip(s, from), ch = s[i]
  if (ch === undefined || depth > 20) return null
  if (ch === '"' || ch === "'" || ch === '`') return readString(s, i)
  if (ch === '[') {
    const value: unknown[] = []
    for (let k = skip(s, i + 1); ;) {
      if (s[k] === ']') return { value, end: k + 1 }
      const r = readLiteral(s, k, depth + 1)
      if (!r) return null
      value.push(r.value); k = skip(s, r.end)
      if (s[k] === ',') k = skip(s, k + 1); else if (s[k] !== ']') return null
    }
  }
  if (ch === '{') {
    const value: Record<string, unknown> = {}
    for (let k = skip(s, i + 1); ;) {
      if (s[k] === '}') return { value, end: k + 1 }
      const quoted = s[k] === '"' || s[k] === "'" ? readString(s, k) : null
      const bare = quoted ? null : /^[\p{L}\p{N}_$]+/u.exec(s.slice(k, k + 80))?.[0]
      const key = quoted?.value ?? bare
      if (!key) return null
      k = skip(s, quoted ? quoted.end : k + bare!.length)
      if (s[k] !== ':') return null
      const r = readLiteral(s, k + 1, depth + 1)
      if (!r) return null
      if (key !== '__proto__') value[key] = r.value
      k = skip(s, r.end)
      if (s[k] === ',') k = skip(s, k + 1); else if (s[k] !== '}') return null
    }
  }
  const word = /^(?:true|false|null|undefined|[-+]?(?:\d[\d_]*(?:\.\d+)?|\.\d+)(?:e[-+]?\d+)?)(?![\p{L}\p{N}_$.(])/iu.exec(s.slice(i, i + 60))?.[0]
  if (!word) return null
  return { value: word === 'true' ? true : word === 'false' ? false : word === 'null' ? null : word === 'undefined' ? undefined : Number(word.replace(/_/g, '')), end: i + word.length }
}

/** 여는 괄호 자리에서 짝이 맞는 닫는 괄호 다음 자리(따옴표·주석 안의 괄호는 세지 않는다). 못 찾으면 -1. */
function skipBalanced(s: string, from: number): number {
  let depth = 0
  for (let i = from; i < s.length; i++) {
    const ch = s[i]!
    if (ch === '"' || ch === "'" || ch === '`') {
      const end = readString(s, i)?.end ?? (ch === '`' ? s.indexOf('`', i + 1) + 1 : 0)
      if (!end) return -1
      i = end - 1
    } else if (ch === '/' && (s[i + 1] === '/' || s[i + 1] === '*')) i = skip(s, i) - 1
    else if (ch === '{' || ch === '[' || ch === '(') depth++
    else if ((ch === '}' || ch === ']' || ch === ')') && --depth === 0) return i + 1
  }
  return -1
}

/** `<Tag` 다음 자리부터 속성을 읽는다. open: 아직 `>` 가 안 왔다(쓰는 중이거나 깨진 태그). */
function readAttrs(s: string, from: number): { props: Record<string, unknown>; end: number; closed: boolean } | 'open' {
  const props: Record<string, unknown> = {}
  for (let i = from; ;) {
    while (i < s.length && SPACE.test(s[i]!)) i++
    if (i >= s.length) return 'open'
    if (s[i] === '>') return { props, end: i + 1, closed: false }
    if (s[i] === '/') { if (i + 1 >= s.length) return 'open'; if (s[i + 1] === '>') return { props, end: i + 2, closed: true } }
    const name = /^[A-Za-z_$][\w$-]*/.exec(s.slice(i, i + 80))?.[0]
    if (!name) { const end = s[i] === '{' ? skipBalanced(s, i) : i + 1; if (end < 0) return 'open'; i = end; continue }
    i += name.length
    let k = i
    while (k < s.length && SPACE.test(s[k]!)) k++
    if (k >= s.length) return 'open'
    if (s[k] !== '=') { props[name] = true; continue }
    k++
    while (k < s.length && SPACE.test(s[k]!)) k++
    if (k >= s.length) return 'open'
    if (s[k] === '"' || s[k] === "'") { const r = readString(s, k); if (!r) return 'open'; props[name] = r.value; i = r.end; continue }
    if (s[k] === '{') {
      const end = skipBalanced(s, k)
      if (end < 0) return 'open'
      const r = readLiteral(s, k + 1)
      if (r && skip(s, r.end) === end - 1 && r.value !== undefined && name !== '__proto__') props[name] = r.value
      i = end; continue
    }
    // 따옴표를 빠뜨린 값(hp=30) — 빈칸이나 태그 끝까지.
    const bare = /^[^\s>]*?(?=\s|\/?>|$)/.exec(s.slice(k, k + 200))![0]
    if (k + bare.length >= s.length) return 'open'
    const r = readLiteral(bare, 0)
    props[name] = r && r.end === bare.length ? r.value : bare
    i = k + Math.max(1, bare.length)
  }
}

export type UiPart = { text: string } | { tag: string; raw: string; props: Record<string, unknown> }

/**
 * 글을 보통 글과 화면 태그로 나눈다. names 에 있는 태그만 — 모르는 태그는 글 그대로 둔다.
 * 다 안 온 태그(스트리밍 중)와 깨진 태그는 보여 주지 않고 버린다.
 */
export function splitUiTags(text: string, names: ReadonlySet<string>): UiPart[] {
  if (!names.size || !text.includes('<')) return [{ text }]
  const out: UiPart[] = []
  let plain = ''
  const flush = () => { if (plain.trim()) out.push({ text: plain.trim() }); plain = '' }
  for (let i = 0; i < text.length;) {
    const at = text.indexOf('<', i)
    if (at < 0) { plain += text.slice(i); break }
    plain += text.slice(i, at)
    const word = /^<([A-Za-z0-9_]*)/.exec(text.slice(at, at + 40))![1]!
    const ended = at + 1 + word.length < text.length
    if (!ended && [...names].some(n => n.startsWith(word))) break   // '<Sta' 까지만 온 태그
    if (!names.has(word)) { const close = /^<\/([A-Za-z0-9_]+)\s*>/.exec(text.slice(at, at + 40)); if (close && names.has(close[1]!)) { i = at + close[0].length; continue } plain += '<'; i = at + 1; continue }
    const attrs = readAttrs(text, at + 1 + word.length)
    if (attrs === 'open') break
    flush()
    let end = attrs.end
    if (!attrs.closed) {
      const close = text.indexOf(`</${word}>`, end)
      if (close >= 0) { const inner = text.slice(end, close).trim(); if (inner) attrs.props.children = inner; end = close + word.length + 3 }
    }
    out.push({ tag: word, raw: text.slice(at, end), props: attrs.props })
    i = end
  }
  flush()
  return out
}

/** 태그를 뺀 글 — 화면을 그리지 않는 곳(작품 페이지의 인트로 미리보기·대화 목록)에서 쓴다. 이름을 안 주면 글에 나온 대문자 태그 전부. */
export function dropUiTags(text: string, names: ReadonlySet<string> = new Set([...text.matchAll(/<([A-Z]\w{0,29})[\s/>]/g)].map(m => m[1]!))): string {
  return names.size && text.includes('<') ? splitUiTags(text, names).flatMap(p => ('text' in p ? [p.text] : [])).join('\n') : text
}

/**
 * 코드에서 태그 이름(컴포넌트 이름)과 값(props)을 찾는다 — 첫 매개변수를 `{ name = '이름', hp = 100 }` 로 풀어 쓴 모양.
 * export default 로 내보낸 것이 먼저, 없으면 맨 처음 나오는 대문자 이름의 함수.
 */
export function componentShape(code: string): { tag: string; props: UiProp[] } | null {
  const named = /export\s+default\s+(?:async\s+)?function\s+([A-Z]\w*)/.exec(code)?.[1] ?? /^\s*export\s+default\s+([A-Z]\w*)\s*;?\s*$/m.exec(code)?.[1]
  const tag = named ?? /^(?:export\s+)?(?:function\s+([A-Z]\w*)\s*[(<]|(?:const|let|var)\s+([A-Z][a-z]\w*|[A-Z])\s*(?::[^=\n]+)?=\s*(?:React\.)?(?:memo\s*\(\s*)?(?:function\b|\(|[a-z_]\w*\s*=>))/m.exec(code)?.slice(1).find(Boolean)
  if (!tag || !UI_TAG_NAME.test(tag)) return null
  const decl = new RegExp(`(?:function\\s+${tag}\\s*(?:<[^(]*>)?\\s*\\(|(?:const|let|var)\\s+${tag}\\s*(?::[^=\\n]+)?=\\s*(?:React\\.)?(?:memo\\s*\\(\\s*)?(?:function\\s*\\w*\\s*)?\\()`).exec(code)
  const props: UiProp[] = []
  if (!decl) return { tag, props }
  let i = skip(code, decl.index + decl[0].length)
  if (code[i] !== '{') return { tag, props }
  for (i = skip(code, i + 1); i < code.length && code[i] !== '}' && props.length < 30;) {
    const name = /^[A-Za-z_$][\w$]*/.exec(code.slice(i, i + 80))?.[0]
    if (!name) { i = code.startsWith('...', i) ? skip(code, i + 3 + (/^[\w$]+/.exec(code.slice(i + 3, i + 80))?.[0].length ?? 0)) : code.length; if (code[i] === ',') i = skip(code, i + 1); continue }
    i = skip(code, i + name.length)
    if (code[i] === ':') { i = skip(code, i + 1); i = code[i] === '{' || code[i] === '[' ? Math.max(skipBalanced(code, i), i + 1) : i + (/^[\w$]+/.exec(code.slice(i, i + 80))?.[0].length ?? 1); i = skip(code, i) }
    let type = '', def = ''
    if (code[i] === '=') {
      const r = readLiteral(code, i + 1)
      if (r) {
        type = Array.isArray(r.value) ? 'list' : r.value === null || r.value === undefined ? '' : typeof r.value
        def = code.slice(skip(code, i + 1), r.end).replace(/\s+/g, ' ')
        if (def.length > 160) def = `${def.slice(0, 159)}…`
        i = skip(code, r.end)
      } else {
        // 읽을 수 없는 기본값(함수 호출 등) — 다음 쉼표나 닫는 괄호까지 건너뛴다.
        for (i++; i < code.length && code[i] !== ',' && code[i] !== '}';) { const ch = code[i]!; const end = '{[('.includes(ch) ? skipBalanced(code, i) : '"\'`'.includes(ch) ? readString(code, i)?.end ?? -1 : i + 1; if (end < 0) return { tag, props }; i = end }
      }
    }
    if (name !== 'children') props.push({ name, type, def })
    if (code[i] === ',') i = skip(code, i + 1)
    else if (code[i] !== '}') break
  }
  return { tag, props }
}
