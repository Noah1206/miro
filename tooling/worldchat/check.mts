// 월드 폴더 자동 검사(AI 호출 없음) — 제작소 업로드 검사와 같은 일을 로컬에서.
//   node tooling/worldchat/check.mts <월드 폴더>...
// 1) 참조 검사(없는 변수·행동·파일·참여자 종류)  2) tests/*.json 실행. 하나라도 실패하면 종료 코드 1.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import {
  loadWorld, startLife, userAct, applyAiTurn, elapse, forceSet, readVar, scriptPaths, Rejected,
  type World, type Actor, type WorldFiles,
} from '../../apps/web/lib/worldchat/engine.ts'

const TEXT = /\.(json|js|jsx|md|txt|css)$/
/** 폴더 → 파일 지도. 그림 같은 바이너리는 경로만(내용 ''). */
export function diskFiles(dir: string): WorldFiles {
  const out: WorldFiles = {}
  const walk = (d: string) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f)
      if (f.startsWith('.')) continue
      if (statSync(p).isDirectory()) walk(p)
      else out[relative(dir, p)] = TEXT.test(f) ? readFileSync(p, 'utf8') : ''
    }
  }
  walk(dir)
  return out
}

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
    const p = path.split('.')
    const scope = p[0]
    if (!['world', 'player', 'participant', 'character'].includes(scope)) return false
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
    if (r.pages) fileRef(where, join(r.pages, 'layout.jsx'))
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
  const t = JSON.parse(w.files[file]!)
  const life = startLife(w)
  const fails: string[] = []
  t.steps.forEach((s: Json, i: number) => {
    const at = `${i + 1}단계`
    const actor: Actor = s.as ? { kind: s.as.kind, name: s.as.name, profile: s.as.profile } : { kind: 'player', name: 'player' }
    let rejected: string | null = null
    let rejectedCalls: string[] = []
    try {
      for (const [k, v] of Object.entries(s.set ?? {})) forceSet(w, life, k, v)
      if (s.act) userAct(w, life, s.act.id, s.act.args ?? {}, actor)
      if (s.input !== undefined) rejectedCalls = applyAiTurn(w, life, s.fake_ai ?? { text: '' }).rejected
      if (s.elapse_hours) elapse(w, life, s.elapse_hours)
    } catch (err) {
      if (!(err instanceof Rejected)) throw err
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
  })
  return fails
}

if (import.meta.url === `file://${process.argv[1]}`) {
  let bad = 0
  for (const dir of process.argv.slice(2)) {
    const w = loadWorld(diskFiles(dir), dir)
    console.log(`\n■ ${w.world.title ?? w.world.id}  (${dir})`)
    const { errors, warnings } = lint(w)
    for (const e of errors) console.log(`  ✗ ${e}`)
    for (const m of warnings) console.log(`  ! ${m}`)
    bad += errors.length
    for (const f of Object.keys(w.files).filter(p => /^tests\/[^/]+\.json$/.test(p)).sort()) {
      const fails = runTest(w, f)
      console.log(`  ${fails.length ? '✗' : '✓'} ${f}`)
      for (const m of fails) console.log(`      ${m}`)
      bad += fails.length
    }
  }
  process.exit(bad ? 1 : 0)
}
