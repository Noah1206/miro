// 월드 폴더 자동 검사(AI 호출 없음) — 제작소 업로드와 로컬 도구(tooling/worldchat)가 같이 쓴다.
// 1) 참조 검사(없는 변수·행동·파일·참여자 종류)  2) tests/*.json 실행  3) 역할별 화면 번들(esbuild).
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import {
  loadWorld, ready, startLife, userAct, join_, applyAiTurn, elapse, forceSet, readVar, scriptPaths, Rejected, WorldFileError,
  type World, type Actor, type WorldFiles,
} from './engine'

type Json = any
const BUILTINS = ['end_life', 'notify', 'share_memory', 'show_asset']
const OPS = ['set', '+', '-', 'push', 'remove']
const CONDS = ['==', '!=', '>', '>=', '<', '<=', 'in', 'has', '!has']

export function lint(w: World): { errors: string[]; warnings: string[] } {
  const errors: string[] = [], warnings: string[] = []
  const rel = (f: string) => f
  const has = (p: string) => w.files[p.replace(/^\.\//, '')] !== undefined
  const kinds = new Set(['player', 'ai', 'rule', ...Object.keys(w.roles)])

  // 변수 경로: $참조 조각은 건너뛰고 범위·선언 이름만 본다
  const varOk = (path: string) => {
    const p: Json[] = String(path ?? '').split('.')
    const scope = p[0]
    if (!['world', 'player', 'participant', 'character', 'global'].includes(scope)) return false
    let name = p[1]
    if (scope === 'character') {
      if (p[1].startsWith('$')) name = p[3]
      else { if (p[1] !== '*' && !w.characterIds.includes(p[1])) return false; name = p[2] }
    }
    if (name === undefined || name === '*' || name.startsWith('$')) return true
    return !!w.state[scope]?.[name]
  }
  const conds = (where: string, list: Json[] = []) => {
    for (const c of list) {
      if (!varOk(c.var)) errors.push(`${where}: 없는 변수 ${c.var}`)
      if (!CONDS.includes(c.op)) errors.push(`${where}: 없는 조건 연산 ${c.op}`)
    }
  }
  const effects = (where: string, list: Json[] = []) => {
    for (const e of list) {
      if (e.builtin) { if (!BUILTINS.includes(e.builtin)) errors.push(`${where}: 없는 내장 효과 ${e.builtin}`); continue }
      if (!varOk(e.var)) errors.push(`${where}: 없는 변수 ${e.var}`)
      if (!OPS.includes(e.op)) errors.push(`${where}: 없는 효과 연산 ${e.op}`)
    }
  }
  const actionRef = (where: string, id: string) => { if (!w.actions[id]) errors.push(`${where}: 없는 행동 ${id}`) }
  const fileRef = (where: string, p: string) => { if (!has(p)) errors.push(`${where}: 파일 없음 ${p}`) }

  if (w.world.system) fileRef('world.json system', w.world.system)
  if (w.world.cover && !has(w.world.cover)) warnings.push(`world.json: 표지 파일 없음 ${w.world.cover}`)

  const usedBy = new Set<string>()
  for (const a of Object.values(w.actions)) {
    const where = rel(a._file)
    if (!a.by?.length) errors.push(`${where}: by 가 비어 있음(아무도 못 하는 행동)`)
    for (const k of a.by ?? []) if (!kinds.has(k)) errors.push(`${where}: 없는 참여자 종류 ${k}`)
    conds(where, a.require); effects(where, a.effects)
    if (a.script) fileRef(where, a.script)
    for (const [k, s] of Object.entries<Json>(a.args ?? {}))
      if (!['string', 'number', 'boolean', 'list', 'map'].includes(s.type)) errors.push(`${where}: 인자 ${k} 타입 ${s.type}`)
    if (a.by?.includes('ai') && a.inject === 'off') warnings.push(`${where}: by 에 ai 가 있는데 inject off — AI 가 모름`)
  }

  for (const [hook, list] of Object.entries<Json[]>(w.hooks)) {
    if (!['on_life_start', 'after_change', 'on_elapsed', 'on_join', 'on_life_end'].includes(hook)) errors.push(`hooks.json: 없는 hook ${hook}`)
    for (const h of list) {
      conds(`hooks.json ${hook}`, h.if)
      if (h.do) {
        actionRef(`hooks.json ${hook}`, h.do)
        if (w.actions[h.do] && !w.actions[h.do].by?.includes('rule')) errors.push(`hooks.json ${hook}: ${h.do} 의 by 에 rule 없음`)
        usedBy.add(h.do)
      }
      if (h.script) fileRef(`hooks.json ${hook}`, h.script)
      if (h.builtin && !BUILTINS.includes(h.builtin)) errors.push(`hooks.json ${hook}: 없는 내장 효과 ${h.builtin}`)
    }
  }

  for (const ai of Object.values(w.ais)) {
    const where = rel(ai._file)
    if (!ai.system) errors.push(`${where}: system(프롬프트) 없음`)
    for (const s of ai.sees ?? []) if (!varOk(s)) errors.push(`${where}: sees 에 없는 변수 ${s}`)
    for (const id of ai.can_call ?? []) {
      actionRef(where, id)
      const as = ai._proxyFor ?? 'ai'
      if (w.actions[id] && !w.actions[id].by?.includes(as)) errors.push(`${where}: ${id} 의 by 에 ${as} 없음`)
      usedBy.add(id)
    }
    conds(where, ai.present_when)
  }

  for (const r of Object.values(w.roles)) {
    const where = rel(r._file)
    for (const id of r.can_do ?? []) {
      actionRef(where, id)
      if (w.actions[id] && !w.actions[id].by?.includes(r.kind)) errors.push(`${where}: ${id} 의 by 에 ${r.kind} 없음`)
      usedBy.add(id)
    }
    for (const s of r.sees ?? []) if (!varOk(s)) errors.push(`${where}: sees 에 없는 변수 ${s}`)
    if (r.pages) fileRef(where, `${String(r.pages).replace(/\/+$/, '')}/layout.jsx`)
    if (r.offline?.ai) fileRef(where, r.offline.ai)
  }
  if (!w.roles.player) errors.push('roles/player/role.json 없음')

  for (const id of Object.keys(w.actions)) if (!usedBy.has(id) && !w.actions[id].by?.includes('rule')) warnings.push(`${id}: 어떤 화면·AI·hook 에서도 안 쓰임`)
  for (const p of scriptPaths(w)) if (has(p) && typeof w.scripts[p] !== 'function') errors.push(`${p}: export default 함수가 아님`)

  if (has('assets/tags.json')) for (const f of Object.keys(JSON.parse(w.files['assets/tags.json']!)))
    if (!has(`assets/${f}`) && !has(`assets/unveil/${f}`)) warnings.push(`assets/tags.json: 파일 없음 ${f}`)
  return { errors, warnings }
}

// ── tests/*.json ────────────────────────────────────────
const same = (a: Json, b: Json) => JSON.stringify(a) === JSON.stringify(b)

export function runTest(w: World, file: string): string[] {
  let t: Json
  try { t = JSON.parse(w.files[file]!) } catch (e) { return [`JSON 오류 ${(e as Error).message}`] }
  if (!Array.isArray(t?.steps)) return ['steps 배열이 없음']
  const fails: string[] = []
  let life
  // 공유 세계면 기본 플레이어('player') 한 명이 들어온 인스턴스로 시험한다(as 로 다른 멤버를 쓸 수 있다).
  const shared = !!w.world.shared
  try { life = startLife(w, 1, shared); if (shared) join_(w, life, { kind: 'player', name: 'player', id: 'player' }) } catch (e) { return [`삶 시작 실패 ${(e as Error).message}`] }
  t.steps.forEach((s: Json, i: number) => {
    const at = `${i + 1}단계`
    const before = fails.length
    const actor: Actor = s.as ? { kind: s.as.kind, name: s.as.name, profile: s.as.profile } : { kind: 'player', name: 'player' }
    let rejected: string | null = null
    let rejectedCalls: string[] = []
    try {
      for (const [k, v] of Object.entries(s.set ?? {})) forceSet(w, life, k, v, actor)
      if (s.act) userAct(w, life, s.act.id, s.act.args ?? {}, actor)
      if (s.input !== undefined) rejectedCalls = applyAiTurn(w, life, s.fake_ai ?? { text: '' }, shared ? (actor.kind === 'player' ? actor.name : 'player') : undefined).rejected
      if (s.elapse_hours) elapse(w, life, s.elapse_hours)
    } catch (err) {
      if (!(err instanceof Rejected)) { fails.push(`${at}: 실행 오류 ${(err as Error).message}`); return }
      rejected = err.message
    }
    if (s.expect_rejected !== undefined) {
      if (rejected !== s.expect_rejected) fails.push(`${at}: 거부 사유 기대 "${s.expect_rejected}", 실제 ${rejected === null ? '거부 안 됨' : `"${rejected}"`}`)
    } else if (rejected) fails.push(`${at}: 예상 못 한 거부 "${rejected}"`)
    if (s.expect_rejected_call !== undefined && !rejectedCalls.includes(s.expect_rejected_call))
      fails.push(`${at}: 거부된 호출 기대 "${s.expect_rejected_call}", 실제 ${JSON.stringify(rejectedCalls)}`)
    for (const [k, want] of Object.entries<Json>(s.expect ?? {})) {
      let got: Json
      if (k === 'life') got = life.status
      else if (k === 'warden_spent') got = life.warden
      else if (k === 'notified') { if (!life.notified.some(n => n.text === want)) fails.push(`${at}: 알림 "${want}" 없음 (${life.notified.map(n => n.text).join(' / ')})`); continue }
      else { try { got = readVar(w, life, k, actor) } catch (err) { got = `오류: ${(err as Error).message}` } }
      if (!same(got, want)) fails.push(`${at}: ${k} 기대 ${JSON.stringify(want)}, 실제 ${JSON.stringify(got)}`)
    }
    // 규칙(hook)이 조용히 거부된 이유 — 기대값이 틀렸을 때 원인을 같이 보여준다(예: 규칙 1초 초과).
    if (fails.length > before && life!.rejected.length) fails.push(`${at}: 참고 — ${life!.rejected.join(' / ')}`)
  })
  return fails
}


// ── 화면 번들 ──────────────────────────────────────────
// react 는 앱의 것 한 사본으로 고정(두 사본이면 훅이 깨진다). 창작자 파일은 메모리 지도에서만 읽는다.
function reactAlias() {
  const req = createRequire(join(process.cwd(), 'package.json'))
  return { react: dirname(req.resolve('react/package.json')), 'react-dom': dirname(req.resolve('react-dom/package.json')) }
}

/** 역할 하나: layout.jsx(+loading.jsx) → IIFE 문자열. 허용 import 는 react·react-dom·같은 월드 폴더 파일. */
export async function bundleRole(files: WorldFiles, pagesDir: string): Promise<string> {
  const esbuild = await import('esbuild')
  const base = String(pagesDir).replace(/^\.\//, '').replace(/\/+$/, '')
  const hasLoading = files[`${base}/loading.jsx`] !== undefined
  const entry = `import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import Layout from './layout.jsx'
${hasLoading ? "import Loading from './loading.jsx'" : 'const Loading = null'}
function Root() {
  const [busy, setBusy] = useState(false)
  useEffect(() => miro.on('busy', setBusy), [])
  return React.createElement(React.Fragment, null, React.createElement(Layout),
    busy && Loading ? React.createElement('div', { style: { position: 'fixed', inset: 0 } }, React.createElement(Loading)) : null)
}
createRoot(document.getElementById('root')).render(React.createElement(Root))`
  const alias = reactAlias()
  const norm = (p: string) => { const out: string[] = []; for (const s of p.split('/')) { if (s === '..') out.pop(); else if (s && s !== '.') out.push(s) } return out.join('/') }
  const out = await esbuild.build({
    stdin: { contents: entry, resolveDir: '/', sourcefile: `${base}/__entry.jsx`, loader: 'jsx' }, bundle: true, write: false, format: 'iife', minify: true,
    jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'silent', alias,
    plugins: [{
      name: 'world-files',
      setup(b) {
        // 상대 경로 = 월드 폴더 안 파일
        b.onResolve({ filter: /^\.\.?\// }, a => {
          if (a.namespace === 'file' && a.importer.includes('node_modules')) return undefined
          const from = a.importer && a.namespace === 'world' ? dirname(a.importer) : base
          let p = norm(`${from}/${a.path}`)
          if (files[p] === undefined) for (const ext of ['.jsx', '.js', '/index.jsx', '/index.js']) if (files[p + ext] !== undefined) { p += ext; break }
          if (files[p] === undefined) return { errors: [{ text: `파일 없음: ${p}` }] }
          return { path: p, namespace: 'world' }
        })
        b.onResolve({ filter: /^[^./]/ }, a =>
          a.namespace === 'file' && a.importer.includes('node_modules') ? undefined
            : /^(react|react-dom)(\/|$)/.test(a.path) ? undefined
            : { errors: [{ text: `허용되지 않은 import: ${a.path} (react·react-dom·같은 폴더만)` }] })
        b.onLoad({ filter: /.*/, namespace: 'world' }, a => ({ contents: files[a.path]!, loader: a.path.endsWith('.css') ? 'css' : 'jsx' }))
      },
    }],
  })
  return out.outputFiles[0]!.text
}

export type CheckReport = { ok: boolean; errors: string[]; warnings: string[]; tests: { file: string; fails: string[] }[]; bundles: Record<string, string>; world: Json | null }

/** 업로드 자동 검사 한 번에. 하나라도 실패하면 ok=false(공개·적용 안 함). */
export async function checkWorld(files: WorldFiles): Promise<CheckReport> {
  const report: CheckReport = { ok: false, errors: [], warnings: [], tests: [], bundles: {}, world: null }
  for (const must of ['world.json', 'state.json']) if (files[must] === undefined) report.errors.push(`${must} 없음`)
  if (report.errors.length) return report
  await ready()
  let w: World
  try { w = loadWorld(files) } catch (e) {
    report.errors.push(e instanceof WorldFileError || e instanceof Rejected ? e.message : `불러오기 실패: ${(e as Error).message}`)
    return report
  }
  report.world = w.world
  const l = lint(w)
  report.errors.push(...l.errors); report.warnings.push(...l.warnings)
  for (const f of Object.keys(files).filter(p => /^tests\/[^/]+\.json$/.test(p)).sort()) report.tests.push({ file: f, fails: runTest(w, f) })
  if (!report.tests.length) report.warnings.push('tests/*.json 이 없음 — 핵심 흐름마다 하나씩 권장')
  for (const r of Object.values(w.roles)) if (r.pages) {
    try { report.bundles[r.kind] = await bundleRole(files, r.pages) } catch (e) {
      const errs = (e as { errors?: { text: string; location?: { file: string; line: number } | null }[] }).errors
      report.errors.push(...(errs?.length ? errs.map(x => `${x.location ? `${x.location.file}:${x.location.line}: ` : ''}화면 빌드 ${x.text}`) : [`화면 빌드 실패 ${(e as Error).message}`]))
    }
  }
  report.ok = !report.errors.length && report.tests.every(t => !t.fails.length)
  return report
}
