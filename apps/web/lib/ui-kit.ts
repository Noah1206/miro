import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Script } from 'node:vm'
import { transform } from 'sucrase'
import { compile } from 'tailwindcss'
import type { UiComponent } from '@miro/db'
import { componentShape } from '@miro/domain'
import { msg } from '@/lib/i18n'

/**
 * 1/2 제작자 JSX 화면을 미리 변환해 둔다 — 화면마다 브라우저에서 변환기(3MB)를 돌리던 것을 서버에서 한 번만.
 * TypeScript·JSX 를 풀고, 코드에 쓴 Tailwind 클래스의 CSS 와 아이콘만 골라 담는다. 코드는 여기서 실행하지 않는다(문법만 확인) — 실행은 샌드박스 iframe(components/ui-inline) 안에서.
 */
export type UiKit = {
  comps: Record<string, { js: string; deps: string[]; icons: Record<string, unknown>; motion: boolean }>
  /** 모든 화면이 같이 쓰는 코드. */
  shared: { js: string; icons: Record<string, unknown>; motion: boolean } | null
  css: string
  /** 언어 → 점으로 이은 키 → 문구. */
  strings: Record<string, Record<string, string>>
  /** 그리지 못하는 화면: 이름(또는 shared·strings) → 까닭. 만들기 화면에 보여 준다. */
  errors: Record<string, UiProblem>
}
/** 화면에는 t(text, vars) 로 보인다. */
export type UiProblem = { text: string; vars?: Record<string, string> }

const LIBS = new Set(['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', 'clsx', 'lucide-react', 'motion', 'motion/react', 'framer-motion'])
/** './StatusCard.jsx'·'@/components/StatusCard' 처럼 경로로 불러도 이 작품의 화면 이름이면 받는다. */
const baseName = (path: string) => path.split('/').pop()!.replace(/\.(jsx|tsx|js|ts)$/, '')
// 빌드 폴더가 아니라 저장소의 파일을 읽는다(운영은 apps/web 에서, 검사는 저장소 뿌리에서 돈다).
const asset = (path: string) => readFile(join(process.cwd(), path), 'utf8').catch(() => readFile(join(process.cwd(), 'apps/web', path), 'utf8'))
let lucide: Promise<{ names: Record<string, string>; nodes: Record<string, unknown> }> | null = null
const icons = () => (lucide ??= asset('lib/ui/lucide.json').then(s => JSON.parse(s)))
let tailwind: Promise<string> | null = null
const tailwindCss = () => (tailwind ??= asset('node_modules/tailwindcss/index.css'))

class UiError extends Error { constructor(readonly problem: UiProblem) { super(problem.text) } }

async function build(code: string, tag: string | null, tags: ReadonlySet<string>) {
  let js: string
  try { js = transform(code, { transforms: ['typescript', 'jsx', 'imports'], jsxRuntime: 'classic', production: true }).code } catch (e) {
    const at = /\((\d+):\d+\)/.exec((e as Error).message)
    const why = (e as Error).message.replace(/^Error transforming[^:]*:\s*/, '').replace(/\s*\(\d+:\d+\)/, '').slice(0, 160)
    throw new UiError(at ? { text: msg('{line}번째 줄을 읽지 못했어요: {why}'), vars: { line: at[1]!, why } } : { text: msg('코드를 읽지 못했어요: {why}'), vars: { why } })
  }
  if (tag) js += `\n;exports.${tag} = ${tag}; exports.default = exports.default || ${tag};`
  // 변환기가 놓치는 문법 오류까지 — 실행하지 않고 읽기만 한다.
  try { new Script(`(function (exports, require, module) {${js}\n})`) } catch (e) { throw new UiError({ text: msg('코드를 읽지 못했어요: {why}'), vars: { why: (e as Error).message.slice(0, 160) } }) }
  const deps: string[] = []
  let motion = false, useIcons = false
  for (const [, name] of js.matchAll(/\brequire\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    if (LIBS.has(name!)) { motion ||= /motion/.test(name!); useIcons ||= name === 'lucide-react'; continue }
    const other = baseName(name!)
    if (tag && tags.has(other) && other !== tag) deps.push(other)
    else throw new UiError({ text: msg('{name} 라이브러리는 쓸 수 없어요. react, lucide-react, motion, clsx와 이 작품의 다른 화면만 불러올 수 있어요.'), vars: { name: name! } })
  }
  const used: Record<string, unknown> = {}
  if (useIcons) {
    const { names, nodes } = await icons()
    const find = (w: string) => names[w] ?? names[w.replace(/Icon$/, '')] ?? names[w.replace(/^Lucide/, '')]
    for (const w of new Set(code.match(/\b[A-Z][A-Za-z0-9]*/g))) { const id = find(w); if (id) used[w] = nodes[id] }
    for (const m of code.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"]lucide-react['"]/g)) for (const part of m[1]!.split(',')) {
      const name = part.trim().replace(/^type\s+.*/, '').split(/\s+as\s+/)[0]!.trim()
      if (name && !used[name] && !/^(LucideIcon|LucideProps|Icon|createLucideIcon)$/.test(name)) throw new UiError({ text: msg('{name} 아이콘이 없어요. 이름은 lucide.dev 에서 확인해 주세요.'), vars: { name } })
    }
  }
  return { js, deps: [...new Set(deps)], icons: used, motion }
}

/** 코드에 나온 낱말을 모두 후보로 준다 — Tailwind 가 아는 클래스만 CSS 로 나온다. */
function classWords(code: string): string[] {
  return [...new Set([...code.split(/[\s"'`]+/), ...code.split(/[\s"'`{}<>=;,]+/)])].filter(w => w.length > 1 && w.length < 200 && /^[!-]?[a-z@*[]/.test(w))
}
// 예전 판(v3) 이름 몇 개와, 테두리 기본색(v3 은 옅은 회색)을 맞춘다 — AI 가 만든 코드는 아직 예전 이름이 많다.
const COMPAT = `
@custom-variant dark (&:where(.dark, .dark *));
@layer base { *, ::after, ::before, ::backdrop, ::file-selector-button { border-color: var(--color-gray-200, currentcolor) } button:not(:disabled), [role="button"]:not(:disabled) { cursor: pointer } }
@utility flex-shrink-0 { flex-shrink: 0 }
@utility flex-shrink { flex-shrink: 1 }
@utility flex-grow { flex-grow: 1 }
@utility flex-grow-0 { flex-grow: 0 }
@utility overflow-ellipsis { text-overflow: ellipsis }
`

function flatten(value: unknown, path = '', out: Record<string, string> = {}): Record<string, string> {
  if (typeof value === 'string') out[path] = value
  else if (value && typeof value === 'object' && !Array.isArray(value)) for (const [k, v] of Object.entries(value)) flatten(v, path ? `${path}.${k}` : k, out)
  return out
}

async function compileKit(list: readonly UiComponent[]): Promise<UiKit> {
  const kit: UiKit = { comps: {}, shared: null, css: '', strings: {}, errors: {} }
  const jsx = list.filter(u => u.kind === 'jsx').map(u => ({ ...u, tag: componentShape(u.code)?.tag ?? null }))
  const tags = new Set(jsx.flatMap(u => (u.tag ? [u.tag] : [])))
  const shared = list.find(u => u.kind === 'shared'), strings = list.find(u => u.kind === 'strings')
  const why = (e: unknown): UiProblem => e instanceof UiError ? e.problem : { text: msg('화면을 그리지 못했어요.') }
  if (shared?.code.trim()) try { const { js, icons: i, motion } = await build(shared.code, null, tags); kit.shared = { js, icons: i, motion } } catch (e) { kit.errors.shared = why(e) }
  for (const u of jsx) {
    if (!u.tag) { kit.errors[u.name] = { text: msg('영어 대문자로 시작하는 함수가 필요해요. 예) function StatusCard()') }; continue }
    if (kit.comps[u.tag]) { kit.errors[u.tag] = { text: msg('같은 이름의 화면이 이미 있어요. 함수 이름을 바꿔 주세요.') }; continue }
    try { kit.comps[u.tag] = await build(u.code, u.tag, tags) } catch (e) { kit.errors[u.tag] = why(e) }
  }
  // 불러오는 화면이 깨졌거나 서로를 부르면 그릴 수 없다.
  const broken = (tag: string, path: string[] = []): UiProblem | null => path.includes(tag) ? { text: msg('서로를 불러서 그릴 수 없어요: {path}'), vars: { path: [...path, tag].join(' → ') } } : !kit.comps[tag] ? { text: msg('불러온 {name} 화면에 문제가 있어요.'), vars: { name: tag } } : kit.comps[tag]!.deps.map(d => broken(d, [...path, tag])).find(Boolean) ?? null
  for (const tag of Object.keys(kit.comps)) { const e = broken(tag); if (e) kit.errors[tag] ??= e }
  for (const tag of Object.keys(kit.errors)) delete kit.comps[tag]
  if (strings?.code.trim()) try {
    const all = JSON.parse(strings.code) as Record<string, unknown>
    for (const [lang, v] of Object.entries(all)) { const map = typeof v === 'string' ? (v.trim() ? flatten(JSON.parse(v)) : {}) : flatten(v); if (Object.keys(map).length) kit.strings[lang] = map }
  } catch { kit.errors.strings = { text: msg('번역 문구가 JSON 모양이 아니에요. 따옴표와 쉼표를 확인해 주세요.') } }
  if (Object.keys(kit.comps).length) kit.css = (await compile(`${await tailwindCss()}\n${COMPAT}`)).build(classWords([shared?.code ?? '', ...jsx.map(u => u.code)].join('\n')))
  return kit
}

const cache = new Map<string, Promise<UiKit>>()
const usedIn = (list: readonly UiComponent[]) => list.filter(u => u.kind === 'jsx' || u.kind === 'shared' || u.kind === 'strings')
/** 화면 코드의 지문 — 코드가 같으면 같다. */
export const kitKey = (list: readonly UiComponent[]) => createHash('sha256').update(JSON.stringify(usedIn(list).map(u => [u.kind, u.name, u.code]))).digest('hex').slice(0, 32)
/** 같은 코드면 다시 변환하지 않는다. ponytail: 프로세스 메모리 40개 — 서버를 켠 뒤 첫 사람만 0.1초쯤 기다린다. */
export function uiKit(list: readonly UiComponent[]): Promise<UiKit> {
  const used = usedIn(list), key = kitKey(list)
  let hit = cache.get(key)
  if (!hit) { hit = compileKit(used); hit.catch(() => cache.delete(key)) }
  cache.delete(key); cache.set(key, hit)
  if (cache.size > 40) cache.delete(cache.keys().next().value!)
  return hit
}
/** 대화방에서 그릴 것이 있을 때만 — 없으면 null. 변환이 통째로 실패해도 대화방은 열린다. */
export const roomKit = (list: readonly UiComponent[] | undefined): Promise<UiKit | null> =>
  list?.some(u => u.kind === 'jsx') ? uiKit(list).catch(() => null) : Promise.resolve(null)
