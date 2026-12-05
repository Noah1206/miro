// 월드챗 엔진 코어 — 개념 없는 기본 단위(변수·행동·규칙·참여자·시간·워든·삶)만 안다.
// 장르 단어는 여기 한 글자도 없어야 한다. 의미는 전부 제작자 폴더 안에서 생긴다.
import { getQuickJS, shouldInterruptAfterDeadline, type QuickJSWASMModule } from 'quickjs-emscripten'

type Json = any
export type Cond = { var: string; op: string; value: Json }
export type Effect = { var?: string; op?: string; value?: Json; builtin?: string; [k: string]: Json }
/** id: 참여자의 고정 키(닉네임은 바뀌거나 겹칠 수 있다). 없으면 name 이 키. */
export type Actor = { kind: string; name: string; profile?: string; id?: string }
const pkey = (a: Actor) => a.id ?? a.name
/** player 범위의 칸: 개인 삶은 state.player, 공유 세계는 이번 묶음 멤버의 칸. */
function playerHolder(life: Life): Json {
  if (!life.shared) return life.state.player
  const m = life._member && life.players?.[life._member]
  if (!m) throw new Rejected('공유 세계: 이 묶음에 플레이어가 없음(player.* 를 쓸 수 없음)')
  return m
}
export type World = {
  dir: string
  files: WorldFiles
  world: Json
  state: Record<string, Record<string, Json>>
  actions: Record<string, Json>
  hooks: Record<string, Json[]>
  ais: Record<string, Json> // 주민 + 내레이터(id 'narrator' 아님, 파일의 id)
  characterIds: string[]
  roles: Record<string, Json>
  /** assets/tags.json 의 그림(assets/ 아래 경로 → 태그). 미로는 태그의 뜻을 모른다. */
  assets: Record<string, string[]>
  scripts: Record<string, RuleFn>
}
export type Life = {
  state: { world: Json; player: Json; character: Record<string, Json>; participant: Record<string, Json>; global?: Json }
  status: 'alive' | 'ended'
  endReason?: string
  warden: number
  notified: Json[]
  memories: Json[]
  rejected: string[] // 이번 묶음에서 거부된 것(사유)
  applied: Effect[] // 이번 묶음에서 실제로 바뀐 것(화면 turn 이벤트로 나간다)
  /** 공유 세계: 여러 플레이어가 함께 산다. player.* 는 멤버(자리 id)마다 state.players 에. */
  shared?: boolean
  players?: Record<string, Json>
  /** 공유 세계에서 캐릭터가 끝난 멤버(end_life) — 서버가 그 자리를 닫는다. 세계는 계속된다. */
  memberEnded?: { key: string; reason: string }[]
  /** 이번 묶음의 '그 플레이어'(공유 세계) — 저장하지 않는다(묶음 함수가 끝나면 지운다). */
  _member?: string
  seed: number
}

export class Rejected extends Error {}

/** 월드 폴더 = 경로 → 텍스트. 디스크·업로드 zip·DB(wc_versions.files) 어디서 왔든 같은 모양. */
export type WorldFiles = Record<string, string>

const clone = <T,>(v: T): T => structuredClone(v)
const same = (a: Json, b: Json) => JSON.stringify(a) === JSON.stringify(b)

export class WorldFileError extends Error {}
function parse(files: WorldFiles, path: string) {
  try { return JSON.parse(files[path]!) } catch (e) { throw new WorldFileError(`${path}: JSON 오류 ${(e as Error).message}`) }
}
const under = (files: WorldFiles, dir: string) => Object.keys(files).filter(p => p.startsWith(dir + '/') && p.endsWith('.json') && !p.slice(dir.length + 1).includes('/')).sort()

/** 제작자 JS 규칙: `export default (state, args, ctx) => effects[]` 한 개.
 *  QuickJS(wasm) 안에서만 돈다 — Node·네트워크·파일·시계 없음, 한 번 실행 1초·메모리 64MB 상한(설계 3.3).
 *  상태·인자는 JSON 으로 넣고 결과도 JSON 으로만 받는다. ctx.random 은 삶의 시드로 고정(재현 가능). */
export type RuleFn = (state: Json, args: Json, seed: number) => { fx: Effect[]; seed: number }
let QJS: QuickJSWASMModule | null = null
/** 규칙을 쓰기 전에 한 번. (wasm 로딩이 비동기라 엔진의 나머지는 동기로 둔다) */
export async function ready() { QJS ??= await getQuickJS() }

const RULE_MS = 1000, RULE_MEMORY = 64 * 1024 * 1024
function quick(code: string): Json {
  if (!QJS) throw new Error('worldchat engine: ready() 를 먼저 부른다')
  try {
    return QJS.evalCode(code, { shouldInterrupt: shouldInterruptAfterDeadline(Date.now() + RULE_MS), memoryLimitBytes: RULE_MEMORY })
  } catch (e) {
    const m = e instanceof Error ? e.message : JSON.stringify(e)
    throw new Rejected(`규칙 실행 실패: ${/interrupted/i.test(m) ? `${RULE_MS / 1000}초 초과` : m.slice(0, 200)}`)
  }
}

export function compileRule(path: string, src: string): RuleFn {
  const stripped = src.replace(/^\s*export\s+default\s+/m, 'const __rule = ')
  if (stripped === src) throw new WorldFileError(`${path}: export default 가 없음`)
  // 시계·전역 난수 없음 — 같은 상태·시드면 늘 같은 결과(테스트·재현). 난수는 ctx.random 만.
  const body = `delete globalThis.Date; Math.random = () => { throw new Error('Math.random 대신 ctx.random') };\n${stripped}`
  let ok: Json
  try { ok = quick(`${body}\n;typeof __rule`) } catch (e) { throw new WorldFileError(`${path}: ${(e as Error).message}`) }
  if (ok !== 'function') throw new WorldFileError(`${path}: export default 함수가 아님`)
  return (state, args, seed) => {
    const out = quick(`${body}
;(() => {
  let s = ${seed | 0}
  const random = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  const fx = __rule(Object.freeze(${JSON.stringify(state)}), ${JSON.stringify(args)}, Object.freeze({ random }))
  return JSON.stringify({ fx: fx || [], seed: s })
})()`)
    const parsed = JSON.parse(String(out))
    if (!Array.isArray(parsed.fx)) throw new Rejected(`${path}: 효과 목록(배열)을 돌려주지 않음`)
    return parsed
  }
}

// ── 불러오기 ─────────────────────────────────────────────
export function loadWorld(files: WorldFiles, dir = ''): World {
  const actions: Record<string, Json> = {}
  for (const f of under(files, 'actions')) { const a = parse(files, f); actions[a.id] = { ...a, _file: f } }
  const ais: Record<string, Json> = {}
  const characterIds: string[] = []
  for (const f of under(files, 'characters')) { const c = parse(files, f); ais[c.id] = { ...c, _file: f }; characterIds.push(c.id) }
  if (files['narrator.json']) { const n = parse(files, 'narrator.json'); ais[n.id] = { ...n, _file: 'narrator.json', _narrator: true } }
  const roles: Record<string, Json> = {}
  for (const p of Object.keys(files).filter(p => /^roles\/[^/]+\/role\.json$/.test(p)).sort()) { const r = parse(files, p); roles[r.kind] = { ...r, _file: p } }
  // 부재 참여자 대역 AI 는 그 참여자 자격으로 움직인다(평소 턴에는 안 나옴)
  for (const r of Object.values(roles)) {
    const ai = r.offline?.ai && Object.values(ais).find(a => a._file === r.offline.ai)
    if (ai) ai._proxyFor = r.kind
  }
  const w: World = {
    dir, files, world: parse(files, 'world.json'), state: parse(files, 'state.json'),
    actions, hooks: files['hooks.json'] ? parse(files, 'hooks.json') : {}, ais, characterIds, roles, scripts: {},
    assets: files['assets/tags.json'] ? Object.fromEntries(Object.entries<Json>(parse(files, 'assets/tags.json')).filter(([f]) => files[`assets/${f}`] !== undefined).map(([f, tags]) => [f, Array.isArray(tags) ? tags.map(String) : []])) : {},
  }
  for (const p of scriptPaths(w)) if (files[p] !== undefined) w.scripts[p] = compileRule(p, files[p]!)
  return w
}

export function scriptPaths(w: World): string[] {
  const out = new Set<string>()
  for (const a of Object.values(w.actions)) if (a.script) out.add(a.script)
  for (const list of Object.values(w.hooks)) for (const h of list as Json[]) if (h.script) out.add(h.script)
  return [...out]
}

// ── 삶 ─────────────────────────────────────────────────
function defaults(decl: Record<string, Json> = {}) {
  const o: Json = {}
  for (const [k, d] of Object.entries(decl)) o[k] = clone(d.default ?? null)
  return o
}

export function newLife(w: World, seed = 1, shared = false): Life {
  const character: Record<string, Json> = {}
  for (const id of w.characterIds) character[id] = defaults(w.state.character)
  return {
    state: { world: defaults(w.state.world), player: defaults(w.state.player), character, participant: {}, global: defaults(w.state.global) },
    status: 'alive', warden: 0, notified: [], memories: [], rejected: [], applied: [], seed, ...(shared ? { shared: true, players: {}, memberEnded: [] } : {}),
  }
}

// ── 값·경로 ─────────────────────────────────────────────
type Ctx = { w: World; life: Life; args: Json; actor: Actor }

const REF = /\$(args|world|player|participant|actor|character|global)((?:\.[A-Za-z0-9_-]+)+)/g

function refValue(c: Ctx, scope: string, rest: string[]): Json {
  let v: Json
  if (scope === 'args') v = c.args
  else if (scope === 'actor') v = c.actor
  else if (scope === 'participant') v = c.life.state.participant[pkey(c.actor)] ?? {}
  else if (scope === 'player') v = c.life.shared ? (c.life._member ? c.life.players?.[c.life._member] : undefined) : c.life.state.player
  else v = (c.life.state as Json)[scope]
  for (const k of rest) v = v?.[k]
  return v
}

/** "$args.x" 는 값 그대로, 문장 안의 "$world.x" 는 글자로 끼워 넣는다. */
export function resolveValue(c: Ctx, v: Json): Json {
  if (Array.isArray(v)) return v.map(x => resolveValue(c, x))
  if (typeof v !== 'string' || !v.includes('$')) return v
  const whole: Json = v.match(/^\$(args|world|player|participant|actor|character|global)((?:\.[A-Za-z0-9_-]+)+)$/)
  if (whole) return refValue(c, whole[1], whole[2].slice(1).split('.'))
  return v.replace(REF, (_, s, r) => String(refValue(c, s, r.slice(1).split('.')) ?? ''))
}

/** 'character.$args.who.trust' → ['character','seo-hayun','trust'] */
function pathParts(c: Ctx, path: string): string[] {
  const seg: Json[] = path.split('.')
  const out: string[] = []
  for (let i = 0; i < seg.length; i++) {
    if (seg[i].startsWith('$')) { out.push(String(refValue(c, seg[i].slice(1), [seg[i + 1]]))); i++ }
    else out.push(seg[i])
  }
  return out
}

/** 경로 → { 담는 객체, 마지막 키, 선언 } */
function locate(c: Ctx, path: string) {
  const p: Json[] = pathParts(c, path)
  const scope = p[0]
  const st = c.life.state as Json
  let holder: Json, declName: Json, rest: Json[]
  if (scope === 'character') {
    if (!(p[1] in st.character)) throw new Rejected(`없는 주민: ${p[1]}`)
    holder = st.character[p[1]]; declName = p[2]; rest = p.slice(3)
  } else if (scope === 'participant') {
    holder = st.participant[pkey(c.actor)]
    if (!holder) throw new Rejected(`참여자가 아님: ${c.actor.name}`)
    declName = p[1]; rest = p.slice(2)
  } else if (scope === 'player') {
    holder = playerHolder(c.life); declName = p[1]; rest = p.slice(2)
  } else if (scope === 'world' || scope === 'global') {
    holder = (st[scope] ??= {}); declName = p[1]; rest = p.slice(2)
  } else throw new Rejected(`없는 범위: ${scope}`)
  const decl = c.w.state[scope]?.[declName]
  if (!decl) throw new Rejected(`선언 안 된 변수: ${path}`)
  if (!rest.length) return { obj: holder, key: declName, decl }
  let obj = holder[declName]
  for (const k of rest.slice(0, -1)) obj = obj[k] ??= {}
  return { obj, key: rest[rest.length - 1] as string, decl: null }
}

function read(c: Ctx, path: string) { const { obj, key } = locate(c, path); return obj[key] }

export function test(c: Ctx, cond: Cond): boolean {
  const a = read(c, cond.var)
  const b = resolveValue(c, cond.value)
  switch (cond.op) {
    case '==': return same(a, b)
    case '!=': return !same(a, b)
    case '>': return a > b
    case '>=': return a >= b
    case '<': return a < b
    case '<=': return a <= b
    case 'in': return Array.isArray(b) && b.some(x => same(x, a))
    case 'has': return Array.isArray(a) && a.some(x => same(x, b))
    case '!has': return !(Array.isArray(a) && a.some(x => same(x, b)))
  }
  throw new Rejected(`없는 조건 연산: ${cond.op}`)
}

const condReason = (c: Ctx, cond: Cond) => `${cond.var} ${cond.op} ${JSON.stringify(resolveValue(c, cond.value)).replace(/^"|"$/g, '')}`

function clamp(decl: Json, v: Json) {
  if (typeof v !== 'number' || !decl) return v
  if (decl.min != null && v < decl.min) return decl.min
  if (decl.max != null && v > decl.max) return decl.max
  return v
}

// ── 효과 ───────────────────────────────────────────────
function applyEffect(c: Ctx, e: Effect) {
  if (e.builtin) return builtin(c, e)
  const { obj, key, decl } = locate(c, e.var!)
  const val = resolveValue(c, e.value)
  let next: Json
  switch (e.op) {
    case 'set': next = val; break
    case '+': next = (obj[key] ?? 0) + val; break
    case '-': next = (obj[key] ?? 0) - val; break
    case 'push': next = [...(obj[key] ?? []), val]; break
    case 'remove': { const i = (obj[key] ?? []).findIndex((x: Json) => same(x, val)); next = [...(obj[key] ?? [])]; if (i >= 0) next.splice(i, 1); break }
    default: throw new Rejected(`없는 효과 연산: ${e.op}`)
  }
  if (decl?.enum && !decl.enum.includes(next)) throw new Rejected(`${e.var} 허용값 아님: ${next}`)
  obj[key] = clamp(decl, next)
  c.life.applied.push({ var: pathParts(c, e.var!).join('.'), op: e.op, value: val })
}

function builtin(c: Ctx, e: Effect) {
  const v = (k: string) => resolveValue(c, e[k])
  switch (e.builtin) {
    case 'end_life':
      // 공유 세계: 그 플레이어의 캐릭터만 끝난다(세계는 계속). 개인 삶: 삶이 끝난다.
      if (c.life.shared) {
        if (c.life._member && c.life.players?.[c.life._member]) {
          (c.life.memberEnded ??= []).push({ key: c.life._member, reason: String(v('reason') ?? '') })
          delete c.life.players[c.life._member]
        }
        return
      }
      if (c.life.status === 'alive') { c.life.status = 'ended'; c.life.endReason = v('reason') }
      return
    case 'notify':
      c.life.notified.push({ to: v('to'), text: v('text'), channel: v('channel') ?? 'push', from: v('from') ?? null })
      return
    case 'share_memory':
      // 미로 기억 엔진에 "A 가 아는 about 을 B 도 알게" 를 넘긴다. 엔진 코어는 기록만.
      c.life.memories.push({ from: v('from'), to: v('to'), about: v('about') })
      return
    case 'show_asset': {
      const asset = String(v('asset') ?? '')
      if (!c.w.assets[asset]) throw new Rejected(`없는 그림: ${asset}`)
      c.life.applied.push({ builtin: 'show_asset', asset })
      return
    }
  }
  throw new Rejected(`없는 내장 효과: ${e.builtin}`)
}

function runScript(c: Ctx, path: string, args: Json) {
  const fn = c.w.scripts[path]
  if (!fn) throw new Rejected(`규칙 파일 없음: ${path}`)
  // 공유 세계: 규칙은 state.players(모두)와 state.player(이번 묶음의 그 플레이어, 없으면 null)를 본다.
  const st = c.life.shared ? { ...c.life.state, players: c.life.players ?? {}, player: c.life._member ? c.life.players?.[c.life._member] ?? null : null } : c.life.state
  const { fx, seed } = fn(st, args, c.life.seed)
  c.life.seed = seed
  for (const e of fx) applyEffect(c, e)
}

// ── 인자 검증(AI 가 넘긴 값은 리터럴만) ───────────────────
function checkArgs(action: Json, raw: Json = {}): Json {
  const out: Json = {}
  for (const [k, spec] of Object.entries<Json>(action.args ?? {})) {
    const v = raw[k]
    const bad = (why: string) => {
      if ('default' in spec) return clone(spec.default)
      throw new Rejected(`${action.id}.${k} ${why}`)
    }
    if (v === undefined) { out[k] = bad('없음'); continue }
    const t = Array.isArray(v) ? 'list' : v !== null && typeof v === 'object' ? 'map' : typeof v
    if (t !== spec.type) { out[k] = bad(`타입 ${t} ≠ ${spec.type}`); continue }
    if (spec.enum && !spec.enum.includes(v)) { out[k] = bad(`허용값 아님 ${v}`); continue }
    if (spec.min != null && v < spec.min) { out[k] = bad(`< min ${spec.min}`); continue }
    if (spec.max != null && v > spec.max) { out[k] = bad(`> max ${spec.max}`); continue }
    if (spec.maxLength != null && String(v).length > spec.maxLength) { out[k] = bad(`> maxLength ${spec.maxLength}`); continue }
    out[k] = v
  }
  return out
}

// ── 행동 ───────────────────────────────────────────────
const PLAYER: Actor = { kind: 'player', name: 'player' }
const RULE: Actor = { kind: 'rule', name: 'rule' }
const AI: Actor = { kind: 'ai', name: 'ai' }

/** 행동 하나를 원자적으로 반영한다. 거부되면 상태는 그대로. */
export function act(w: World, life: Life, id: string, rawArgs: Json, actor: Actor = PLAYER) {
  if (life.status !== 'alive') throw new Rejected('끝난 삶')
  const action = w.actions[id]
  if (!action) throw new Rejected(`없는 행동: ${id}`)
  if (!(action.by ?? []).includes(actor.kind)) throw new Rejected(`${id}: ${actor.kind} 는 할 수 없음`)
  const args = checkArgs(action, rawArgs)
  const backup = clone({ state: life.state, warden: life.warden, notified: life.notified, memories: life.memories, applied: life.applied, status: life.status, endReason: life.endReason })
  const c: Ctx = { w, life, args, actor }
  try {
    for (const cond of action.require ?? []) if (!test(c, cond)) throw new Rejected(condReason(c, cond))
    for (const e of action.effects ?? []) applyEffect(c, e)
    if (action.script) runScript(c, action.script, args)
    if (action.notify) builtin(c, { builtin: 'notify', ...action.notify })
    life.warden += action.cost?.warden ?? 0 // 실제 차감은 서버가 행위자 지갑에서. 엔진은 합계만.
  } catch (err) {
    Object.assign(life, backup)
    throw err
  }
}

// ── hook ───────────────────────────────────────────────
function runHooks(w: World, life: Life, name: string, args: Json = {}, actor: Actor = RULE) {
  for (const h of w.hooks[name] ?? []) {
    if (life.status !== 'alive') return
    const c: Ctx = { w, life, args, actor }
    // 조건을 볼 수 없으면(공유 세계에서 플레이어 없는 묶음의 player.* 등) 그 hook 은 건너뛴다.
    let pass = true
    try { pass = !h.if || h.if.every((cond: Cond) => test(c, cond)) } catch (err) { if (!(err instanceof Rejected)) throw err; pass = false }
    if (!pass) continue
    try {
      if (h.do) act(w, life, h.do, resolveValue(c, h.args ?? {}), RULE)
      else if (h.script) runScript(c, h.script, args)
      else if (h.builtin) builtin(c, h)
    } catch (err) {
      if (!(err instanceof Rejected)) throw err
      life.rejected.push(`hook ${name}: ${err.message}`)
    }
  }
}

/** 상태가 바뀐 묶음 하나가 끝날 때. hook 이 만든 변화로 다시 돌지 않는다(재진입 없음). */
const afterChange = (w: World, life: Life) => runHooks(w, life, 'after_change')

export function startLife(w: World, seed = 1, shared = false): Life {
  const life = newLife(w, seed, shared)
  life.applied = []
  runHooks(w, life, 'on_life_start')
  afterChange(w, life)
  return life
}

export function join_(w: World, life: Life, p: Actor) {
  // 공유 세계의 플레이어 = player 칸을 가진 멤버. 들어올 때 기본값부터(죽고 다시 오면 새 캐릭터).
  if (life.shared && p.kind === 'player') {
    if (life.players?.[pkey(p)]) return
    ;(life.players ??= {})[pkey(p)] = { ...defaults(w.state.player), _name: p.name }
    return asMember(life, pkey(p), () => runHooks(w, life, 'on_join', {}, p))
  }
  if (life.state.participant[pkey(p)]) return
  const role = w.roles[p.kind]
  if (!role || p.kind === 'player') throw new Rejected(`없는 참여자 종류: ${p.kind}`)
  life.state.participant[pkey(p)] = { ...defaults(w.state.participant), _kind: p.kind, _name: p.name }
  runHooks(w, life, 'on_join', {}, p)
}

/** 공유 세계에서 이 묶음의 '그 플레이어'를 정해 두고 돌린다(끝나면 지운다 — 저장되지 않게). */
export function asMember<T>(life: Life, member: string | undefined, fn: () => T): T {
  if (!life.shared) return fn()
  const prev = life._member
  life._member = member
  try { return fn() } finally { if (prev === undefined) delete life._member; else life._member = prev }
}

/** 플레이어·참여자의 화면 조작(miro.act). */
export function userAct(w: World, life: Life, id: string, args: Json, actor: Actor = PLAYER) {
  life.rejected = []; life.applied = []
  if (actor.kind !== 'player' || life.shared) join_(w, life, actor)
  const role = w.roles[actor.kind]
  if (role && !(role.can_do ?? []).includes(id)) throw new Rejected(`${id}: ${actor.kind} 화면에서 못 함`)
  asMember(life, actor.kind === 'player' ? pkey(actor) : undefined, () => { act(w, life, id, args, actor); afterChange(w, life) })
}

/** 이번 턴에 AI 가 부를 수 있는 행동 = 지금 등장한 AI 들의 can_call 합. */
export function callableNow(w: World, life: Life): Set<string> {
  const c: Ctx = { w, life, args: {}, actor: AI }
  const ids = new Set<string>()
  for (const ai of Object.values(w.ais)) {
    if (ai._proxyFor) continue
    if (ai.present_when && !ai.present_when.every((cond: Cond) => test(c, cond))) continue
    for (const id of ai.can_call ?? []) ids.add(id)
  }
  return ids
}

/** AI 턴 결과(본문 + 행동 호출 목록)를 반영한다. 거부된 호출은 사유만 남기고 나머지는 진행. */
/** member: 공유 세계에서 이 턴을 보낸 플레이어(자리 id) — AI 가 부른 행동의 player.* 는 그 사람의 칸. */
export function applyAiTurn(w: World, life: Life, out: { text: string; calls?: { id: string; args?: Json }[] }, member?: string) {
  return asMember(life, member, () => applyAiTurnInner(w, life, out))
}
function applyAiTurnInner(w: World, life: Life, out: { text: string; calls?: { id: string; args?: Json }[] }) {
  life.rejected = []; life.applied = []
  const allowed = callableNow(w, life)
  const applied: Json[] = []
  for (const call of out.calls ?? []) {
    try {
      // 그림 띄우기는 플랫폼 기본 도구 — 제작자가 같은 id 의 행동을 만들면 그쪽이 이긴다.
      if (call.id === 'show_asset' && !w.actions.show_asset && Object.keys(w.assets).length) builtin({ w, life, args: call.args ?? {}, actor: AI }, { builtin: 'show_asset', asset: call.args?.asset })
      else if (!allowed.has(call.id)) throw new Rejected(`${call.id}: 지금 부를 수 없음`)
      else act(w, life, call.id, call.args ?? {}, AI)
      applied.push(call)
    } catch (err) {
      if (!(err instanceof Rejected)) throw err
      life.rejected.push(err.message)
    }
  }
  afterChange(w, life)
  return { text: out.text, applied, rejected: [...life.rejected] }
}

/** 돌아왔을 때. hours 는 월드 시간. 요약 문장(AI)은 서버가 붙인다. */
export function elapse(w: World, life: Life, worldHours: number) {
  life.rejected = []; life.applied = []
  const cap = (w.world.time?.max_catchup_hours ?? Infinity) * (w.world.time?.ratio ?? 1)
  runHooks(w, life, 'on_elapsed', { hours: Math.min(worldHours, cap) })
  afterChange(w, life)
}

/** 테스트 도구의 '변수 고치기'. 검사 없이 넣되 범위는 맞춘다. */
export function forceSet(w: World, life: Life, path: string, value: Json, actor: Actor = PLAYER) {
  asMember(life, pkey(actor), () => { const { obj, key, decl } = locate({ w, life, args: {}, actor }, path); obj[key] = clamp(decl, value) })
}

export function readVar(w: World, life: Life, path: string, actor: Actor = PLAYER) {
  return asMember(life, pkey(actor), () => read({ w, life, args: {}, actor }, path))
}

/** 경로가 sees 목록(와일드카드 'world.*', 'character.x.*')에 걸리는가 */
export function sees(list: string[], path: string): boolean {
  return list.some(p => p === path || (p.endsWith('.*') && path.startsWith(p.slice(0, -1))) || path.startsWith(p + '.'))
}

/** 이 참여자 종류가 볼 수 있는 변수만 담은 상태(화면의 miro.state). participant 는 자기 것만. */
export function viewState(w: World, life: Life, kind: string, actorName = 'player') {
  const list: string[] = w.roles[kind]?.sees ?? []
  const st = life.state
  const pick = (scope: string, obj: Json, prefix: string) => {
    const out: Json = {}
    for (const [k, v] of Object.entries(obj ?? {})) if (!k.startsWith('_') && sees(list, `${prefix}.${k}`)) out[k] = v
    return out
  }
  const character: Json = {}
  for (const id of w.characterIds) { const c = pick('character', st.character[id], `character.${id}`); if (Object.keys(c).length) character[id] = c }
  const me = life.shared ? (life.players?.[actorName] ?? {}) : st.player
  return { world: pick('world', st.world, 'world'), player: pick('player', me, 'player'), character, participant: pick('participant', st.participant[actorName], 'participant'), global: pick('global', st.global, 'global') }
}

/** 효과 기록 중 이 종류가 볼 수 있는 것만 */
export const visibleEffects = (w: World, kind: string, fx: Effect[]) => fx.filter(e => e.builtin === 'show_asset' || (e.var && sees(w.roles[kind]?.sees ?? [], e.var)))

/** 새 버전 적용: 새 변수는 기본값, 사라진 변수는 보관만(무시), 새 주민은 기본값으로. */
export function migrateLife(w: World, life: Life): Life {
  const fill = (obj: Json, decl: Record<string, Json> = {}) => { for (const [k, d] of Object.entries(decl)) if (!(k in obj)) obj[k] = clone(d.default ?? null) }
  fill(life.state.world, w.state.world); fill(life.state.player, w.state.player); fill(life.state.global ??= {}, w.state.global)
  for (const id of w.characterIds) fill(life.state.character[id] ??= {}, w.state.character)
  for (const p of Object.values(life.state.participant)) fill(p, w.state.participant)
  life.applied ??= []
  return life
}

/** 참여자가 떠나면 그 칸을 지운다(다시 들어오면 기본값부터). */
export function leave(life: Life, p: Actor) { if (life.shared && p.kind === 'player') delete life.players?.[pkey(p)]; else delete life.state.participant[pkey(p)] }

/** 부재 대역 AI 의 행동: 그 참여자 자격으로, 워든이 드는 행동은 대신 하지 않는다. */
export function applyProxyCalls(w: World, life: Life, actor: Actor, calls: { id: string; args?: Json }[]) {
  life.rejected = []; life.applied = []
  const proxy = Object.values(w.ais).find(a => a._proxyFor === actor.kind)
  const allowed = new Set<string>(proxy?.can_call ?? [])
  for (const call of calls.slice(0, 3)) {
    try {
      if (!allowed.has(call.id)) throw new Rejected(`${call.id}: 대역이 부를 수 없음`)
      if (w.actions[call.id]?.cost?.warden) throw new Rejected(`${call.id}: 워든이 드는 행동은 대신 하지 않음`)
      act(w, life, call.id, call.args ?? {}, actor)
    } catch (err) {
      if (!(err instanceof Rejected)) throw err
      life.rejected.push(err.message)
    }
  }
  afterChange(w, life)
}

/** 전역 변수 기본값을 채운 저장본. */
export function globalDefaults(w: World, stored: Json): Json {
  const g = clone(stored ?? {})
  for (const [k, d] of Object.entries<Json>(w.state.global ?? {})) if (!(k in g)) g[k] = clone(d.default ?? null)
  return g
}

/** 한 묶음에서 바뀐 전역 효과(이미 값이 정해진 것)를 최신 전역 값에 다시 적용한다 — 서버가 행 잠금 안에서 부른다(동시 플레이어끼리 덮어쓰지 않게). */
export function replayGlobal(w: World, latest: Json, applied: Effect[]): Json {
  const life = { state: { world: {}, player: {}, character: {}, participant: {}, global: globalDefaults(w, latest) }, applied: [] as Effect[] } as unknown as Life
  const c: Ctx = { w, life, args: {}, actor: RULE }
  for (const e of applied) if (e.var?.startsWith('global.')) {
    try {
      const { obj, key, decl } = locate(c, e.var)
      const cur = obj[key]
      const next = e.op === 'set' ? e.value : e.op === '+' ? (cur ?? 0) + e.value : e.op === '-' ? (cur ?? 0) - e.value
        : e.op === 'push' ? [...(cur ?? []), e.value] : e.op === 'remove' ? ((arr: Json[]) => { const i = arr.findIndex(x => same(x, e.value)); return i < 0 ? arr : [...arr.slice(0, i), ...arr.slice(i + 1)] })(cur ?? []) : cur
      obj[key] = clamp(decl, next)
    } catch { /* 선언에서 빠진 전역 변수 — 버린다 */ }
  }
  return life.state.global
}
