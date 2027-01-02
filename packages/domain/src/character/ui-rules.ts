import type { StageAct, StageState } from './room-stage'
import { UI_TAG_NAME } from './ui-tags'

/**
 * 1/2 대화방 꾸미기 — 어디에 띄울지, 어떤 조건에서 바뀔지. AI 를 부르지 않고 지금까지의 대화와 저장된 값만으로 정한다(같은 대화면 늘 같은 모습).
 */
export const UI_PLACES = ['reply', 'top', 'background', 'float'] as const
/** reply: 답 안(조건으로 띄우면 마지막 답 아래) · background: 대화방 배경 전체 · float: 입력창 위에 떠 있는 창. */
export type UiPlace = (typeof UI_PLACES)[number]
export const UI_OPS = ['<=', '>=', '=', '!=', 'has'] as const
export type UiOp = (typeof UI_OPS)[number]
export type UiCond =
  /** 화면의 값 — AI 가 그 화면을 마지막으로 띄울 때 채운 값(StatusCard 의 hp). */
  | { on: 'value'; tag: string; prop: string; op: UiOp; to: string }
  /** 화면 속 버튼이 저장한 값(useUserValue). */
  | { on: 'saved'; key: string; op: UiOp; to: string }
  | { on: 'word'; words: string[] }
  | { on: 'turn'; from: number }

/** 대화방 모습 하나 — 색은 #rrggbb(aa) 만, 숫자는 범위 안에서만(아래 normalizeLook). */
type PartKey = keyof PartStyle
const TEXT = ['text', 'size', 'font', 'weight'] as const, BOX = ['bg', 'border', 'radius'] as const, BUTTON = ['bg', 'text', 'border', 'radius', 'box'] as const
/**
 * 대화방의 모든 요소와, 요소마다 바꿀 수 있는 것(1/2 사용자: 하나도 빠짐없이). 만들기 화면과 저장 검사가 같은 표를 쓴다. 그리는 곳은 web room-scene 의 PART.
 * 여러 요소에 걸리는 것(tools·header)이 앞 — 뒤의 것이 덮는다.
 */
export const PART_CAN = {
  // 위쪽
  header: ['bg', 'text', 'border', 'font'], title: [...TEXT, 'align', 'hide'], back: BUTTON, bgm: [...BUTTON, 'hide'], voice: ['bg', 'text', 'hide'], menu: BUTTON, unveil: BOX, wallet: ['bg', 'text', 'radius'], side: ['bg', 'text', 'border', 'size', 'font'], notice: ['bg', 'text', 'border'],
  // 대화
  card: [...BOX, 'pad', 'width', 'align'], narration: TEXT, dialogue: TEXT, name: [...TEXT, 'hide'], thought: [...TEXT, 'hide'], action: TEXT, user: [...BOX, ...TEXT, 'pad', 'width', 'align'], userAct: ['text', 'weight'],
  status: [...BOX, 'text', 'size', 'font', 'width', 'align', 'spot', 'hide'], statusTitle: ['bg', 'text', 'size', 'hide'], statusBar: ['bg', 'text', 'hide'], photo: ['border', 'radius', 'width', 'align'], turnBtn: [...BUTTON, 'align', 'hide'],
  guide: [...BOX, 'text', 'size', 'font', 'pad', 'hide'], marker: ['text', 'size', 'font', 'hide'], contact: [...BOX, 'text'], typing: ['bg', 'text', 'radius'], skip: ['bg', 'text', 'size', 'radius', 'align'], down: [...BUTTON, 'align', 'hide'], float: ['width', 'align'], effect: ['text', 'hide'],
  // 입력
  composer: [...BOX, 'text', 'font', 'size'], hint: ['text', 'weight', 'hide'], tools: BUTTON, narr: [...BUTTON, 'hide'], model: ['bg', 'text', 'border', 'radius'], slash: [...BUTTON, 'hide'], chip: ['bg', 'text', 'radius'], screens: ['bg', 'text', 'border', 'radius', 'hide'], suggestBtn: ['bg', 'text', 'border', 'radius', 'hide'], suggest: [...BOX, ...TEXT, 'pad', 'align'], send: BUTTON,
  // 창·안내
  toast: ['bg', 'text', 'border', 'radius'], sheet: ['bg', 'text'], coach: ['bg', 'text', 'border', 'radius'],
} as const satisfies Record<string, readonly PartKey[]>
export type RoomPart = keyof typeof PART_CAN
export const ROOM_PARTS = Object.keys(PART_CAN) as RoomPart[]
/**
 * 숨길 수 없고, 글자가 늘 읽혀야 하는 것(1/2 사용자 승인) — 나가기·메뉴(신고)·19 버튼·잔액·안내·모델(값)·알림·설정 창.
 * 제작자가 결제 안내를 안 보이게 하거나 나가는 길을 막지 못하게. 결제·신고·되돌리기 확인 창은 아예 꾸미지 않는다.
 */
export const LOCKED_PARTS: ReadonlySet<RoomPart> = new Set<RoomPart>(['back', 'menu', 'unveil', 'wallet', 'side', 'notice', 'model', 'toast', 'sheet', 'coach'])
/** pad 안쪽 여백(px) · width 너비(%) · box 버튼 크기(px) · spot 상태창 자리 */
export type PartStyle = { bg?: string; text?: string; border?: string; radius?: number; size?: number; font?: RoomFont; weight?: 'normal' | 'bold'; pad?: number; width?: number; align?: 'left' | 'center' | 'right'; box?: number; spot?: 'top' | 'bottom'; hide?: true }
export const ROOM_FONTS = ['sans', 'serif', 'mono'] as const
export type RoomFont = (typeof ROOM_FONTS)[number]
/** 상황 사진(AI 가 글 사이에 고른 사진)을 어디에 보일까 — inline 글 사이(없을 때도) · back 배경 · both 둘 다 · side 크게 따로(PC 는 왼쪽 사진·오른쪽 대화, 좁은 화면은 위 사진·아래 대화) · jsx 제작자 화면이 직접(usePhoto). */
export const PHOTO_PLACES = ['inline', 'back', 'both', 'side', 'jsx'] as const
export type PhotoPlace = (typeof PHOTO_PLACES)[number]
/** dim·blur·fit·focus 는 지금 배경에 깔린 사진(고정 사진이든 상황 사진이든)에 걸린다. fit auto: 세로 화면은 꽉 차게, 가로 화면은 전부 보이게. clear: 글이 시작하는 높이(화면의 %) — 위를 비워 사진이 보이게. */
export type RoomStyle = { bg?: { color?: string; image?: string; dim?: number; blur?: number; clear?: number; fit?: 'auto' | 'cover' | 'contain' | 'tile'; focus?: 'top' | 'center' | 'bottom'; photos?: PhotoPlace }; parts?: Partial<Record<RoomPart, PartStyle>> }
/**
 * base: 늘 깔리는 기본 모습(하나) · ai: AI 가 장면(guide)을 보고 <RoomLook name='…' /> 로 바꾼다 · cond: 조건으로만.
 * 1/2 사용자: 조건과 AI 판단을 나누지 않는다 — 장면을 적은 모습(ai)도 조건을 함께 가질 수 있고, 둘 중 하나만 맞아도 바뀐다.
 */
export type RoomLook = { name: string; when: 'base' | 'ai' | 'cond'; style: RoomStyle; guide?: string; conds?: UiCond[] }
/** 모습을 바꾸는 태그. 제작자의 화면 이름으로는 쓸 수 없다. name='기본' 이면 모습과 배경을 원래대로. */
export const LOOK_TAG = 'RoomLook', LOOK_RESET = '기본'

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const COLOR = /^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i
const color = (v: unknown) => (typeof v === 'string' && COLOR.test(v) ? v.toLowerCase() : undefined)
const number = (v: unknown, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : undefined)
const clean = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T

export function normalizeConds(raw: unknown): UiCond[] {
  return (Array.isArray(raw) ? raw : []).flatMap((r): UiCond[] => {
    const o = (r ?? {}) as Record<string, unknown>, op = UI_OPS.find(x => x === o.op) ?? '<=', to = text(String(o.to ?? ''), 60)
    if (o.on === 'value') { const tag = text(o.tag, 30), prop = text(o.prop, 40); return UI_TAG_NAME.test(tag) && /^[\w$]+$/.test(prop) && to ? [{ on: 'value', tag, prop, op, to }] : [] }
    if (o.on === 'saved') { const key = text(o.key, 64); return UI_KEY.test(key) && to ? [{ on: 'saved', key, op, to }] : [] }
    if (o.on === 'word') { const words = (Array.isArray(o.words) ? o.words : []).map(w => text(w, 30)).filter(Boolean).slice(0, 10); return words.length ? [{ on: 'word', words }] : [] }
    if (o.on === 'turn') { const from = number(o.from, 1, 9999); return from ? [{ on: 'turn', from }] : [] }
    return []
  }).slice(0, 5)
}
/** 저장된 값의 이름 — 영문·숫자로 시작, 64자. */
export const UI_KEY = /^[A-Za-z0-9][\w.-]{0,63}$/

/** image: 우리 저장소 주소인지는 부르는 쪽이 정한다(바깥 주소는 보는 사람의 접속 정보가 그 서버로 간다). */
export function normalizeLook(raw: unknown, ownImage: (url: string) => boolean): RoomLook | null {
  const o = (raw ?? {}) as Record<string, unknown>, s = (o.style ?? {}) as { bg?: Record<string, unknown>; parts?: Record<string, Record<string, unknown>> }
  const name = text(o.name, 20), when = (['base', 'ai', 'cond'] as const).find(w => w === o.when) ?? 'ai'
  if (!name || (when !== 'base' && name === LOOK_RESET)) return null
  const bg = clean({ color: color(s.bg?.color), image: typeof s.bg?.image === 'string' && ownImage(s.bg.image) ? s.bg.image : undefined, dim: number(s.bg?.dim, 0, 90), blur: number(s.bg?.blur, 0, 20), clear: number(s.bg?.clear, 0, 70), fit: (['auto', 'cover', 'contain', 'tile'] as const).find(f => f === s.bg?.fit), focus: (['top', 'center', 'bottom'] as const).find(f => f === s.bg?.focus), photos: PHOTO_PLACES.find(p => p === s.bg?.photos) })
  const parts = Object.fromEntries(ROOM_PARTS.flatMap(k => {
    const p = s.parts?.[k]
    if (!p || typeof p !== 'object') return []
    const all: PartStyle = { bg: color(p.bg), text: color(p.text), border: color(p.border), radius: number(p.radius, 0, 40), size: number(p.size, 11, 26), font: ROOM_FONTS.find(f => f === p.font), weight: (['normal', 'bold'] as const).find(f => f === p.weight),
      pad: number(p.pad, 0, 40), width: number(p.width, 20, 100), align: (['left', 'center', 'right'] as const).find(f => f === p.align), box: number(p.box, 28, 64), spot: (['top', 'bottom'] as const).find(f => f === p.spot), hide: p.hide === true ? true : undefined }
    const can = PART_CAN[k] as readonly string[], v = clean(Object.fromEntries(Object.entries(all).filter(([name]) => can.includes(name))) as PartStyle)
    return Object.keys(v).length ? [[k, v]] : []
  })) as RoomStyle['parts']
  const conds = normalizeConds(o.conds), guide = text(o.guide, 300)
  const by = when === 'cond' && guide ? 'ai' : when   // 장면을 적었으면 AI 도 부를 수 있다
  return { name, when: by, style: { ...(Object.keys(bg).length ? { bg } : {}), ...(Object.keys(parts!).length ? { parts } : {}) }, ...(by === 'ai' && guide ? { guide } : {}), ...(by === 'cond' || by === 'ai' && conds.length ? { conds } : {}) }
}

/** 뒤의 모습이 정한 칸만 덮는다. */
export function mergeStyles(list: readonly RoomStyle[]): RoomStyle {
  const out: RoomStyle = {}
  for (const s of list) {
    if (s.bg) out.bg = { ...out.bg, ...s.bg, ...(s.bg.color && !s.bg.image ? { image: undefined } : {}) }
    for (const k of ROOM_PARTS) if (s.parts?.[k]) (out.parts ??= {})[k] = { ...out.parts?.[k], ...s.parts[k] }
  }
  return out
}

function compare(value: unknown, op: UiOp, to: string): boolean {
  if (value === undefined || value === null) return op === '!='
  if (op === 'has') return Array.isArray(value) ? value.some(v => String(v) === to) : String(value).includes(to)
  const a = Array.isArray(value) ? value.length : typeof value === 'number' ? value : Number(String(value).replace(/[,%\s]/g, '')), b = Number(to.replace(/[,%\s]/g, ''))
  const both = to.trim() !== '' && String(value).trim() !== '' && Number.isFinite(a) && Number.isFinite(b)
  if (op === '<=') return both && a <= b
  if (op === '>=') return both && a >= b
  const same = both ? a === b : String(value).trim().toLowerCase() === to.trim().toLowerCase()
  return op === '=' ? same : !same
}

export type RoomCall = { tag: string; props: Record<string, unknown> }
/** 대화 한 줄 — text 는 태그를 뺀 글, calls 는 그 답에서 부른 화면들, photos 는 그 답에서 지금까지 나온 상황 사진. stage: 사진 배경이 새로 깔린 답. */
export type RoomMoment = { user: boolean; text: string; calls: RoomCall[]; stage?: boolean; photos?: string[]; /** 누가 말했고 장면을 어떻게 바꿨는지(room-stage). */ acts?: StageAct[] }
/** pin: 부르지 않아도 늘 띄워 둔다(값은 AI 가 마지막으로 채운 것). */
export type RoomScreen = { tag: string; place: UiPlace; conds?: UiCond[]; pin?: boolean }
export type RoomState = {
  style: RoomStyle
  /** 대화방 전체 배경으로 그리는 화면. */
  background: RoomCall | null
  /** 마지막 답 아래에 조건으로 붙는 화면. */
  tail: RoomCall[]
  /** 화면 위쪽에 떠 있는 것(시간·관계 같은 정보) — 한 번 나오면 값이 바뀔 때까지 이어진다. */
  tops: RoomCall[]
  floats: RoomCall[]
  /** 화면마다 AI 가 마지막으로 채운 값. */
  values: Record<string, Record<string, unknown>>
  /** 가장 최근에 나온 상황 사진과, 마지막 답에서 나온 사진들. */
  photo: string | null; photos: string[]
  /** 낱말이나 AI 로 바뀐 모습의 이름(기본이면 null). */
  look: string | null
  /** 장소와 서 있는 인물 — 제작자가 그림을 올린 작품만. */
  stage?: StageState
}

/**
 * 지금 대화방의 모습. 낱말로 바뀌는 배경·모습은 그 말이 나온 뒤로 이어지고(다음에 바뀔 때까지), 값·저장·턴 조건은 맞는 동안만.
 * 여러 조건은 모두 맞아야 한다.
 */
export function resolveRoom(screens: readonly RoomScreen[], looks: readonly RoomLook[], moments: readonly RoomMoment[], saved: Readonly<Record<string, unknown>>): RoomState {
  const place = new Map(screens.map(s => [s.tag, s.place])), values: RoomState['values'] = {}
  const turns = moments.filter(m => m.user).length
  const lastUser = moments.map(m => m.user).lastIndexOf(true), now = moments.slice(Math.max(0, lastUser)).map(m => m.text).join('\n')
  const said = (words: readonly string[], t: string) => words.some(w => t.toLowerCase().includes(w.toLowerCase()))
  const onlyWords = (conds?: readonly UiCond[]) => !!conds?.length && conds.every(c => c.on === 'word')
  let background: RoomCall | null = null, look: RoomLook | null = null, photo: string | null = null
  for (const m of moments) {
    if (m.stage) background = null
    photo = m.photos?.at(-1) ?? photo
    for (const call of m.calls) {
      if (call.tag === LOOK_TAG) {
        const name = String(call.props.name ?? '').trim()
        if (name === LOOK_RESET) { look = null; background = null } else look = looks.find(l => l.when === 'ai' && l.name === name) ?? look
        continue
      }
      values[call.tag] = call.props
      if (place.get(call.tag) === 'background') background = call
    }
    for (const s of screens) if (s.place === 'background' && onlyWords(s.conds) && s.conds!.every(c => c.on === 'word' && said(c.words, m.text))) background = { tag: s.tag, props: {} }
    for (const l of looks) if (l.when !== 'base' && onlyWords(l.conds) && l.conds!.every(c => c.on === 'word' && said(c.words, m.text))) look = l
  }
  const held = (l: RoomLook) => l !== look && l.when !== 'base' && !onlyWords(l.conds) && met(l.conds)
  const met = (conds?: readonly UiCond[]) => !!conds?.length && conds.every(c =>
    c.on === 'value' ? compare(values[c.tag]?.[c.prop], c.op, c.to) && (c.op !== '!=' || !!values[c.tag])
      : c.on === 'saved' ? compare(saved[c.key], c.op, c.to) : c.on === 'word' ? said(c.words, now) : turns >= c.from)
  const call = (tag: string): RoomCall => ({ tag, props: values[tag] ?? {} })
  const live = screens.filter(s => met(s.conds)), pinned = screens.filter(s => s.pin && !live.includes(s)), on = [...live, ...pinned]
  const last = moments.filter(m => !m.user).at(-1)
  const called = (last?.calls ?? []).filter(c => place.get(c.tag) === 'float')
  return {
    style: mergeStyles([...looks.filter(l => l.when === 'base').slice(0, 1), ...(look ? [look] : []), ...looks.filter(held)].map(l => l.style)),
    look: looks.filter(held).at(-1)?.name ?? look?.name ?? null,
    background: live.some(s => s.place === 'background' && !onlyWords(s.conds)) ? call(live.find(s => s.place === 'background' && !onlyWords(s.conds))!.tag) : background ?? (pinned.some(s => s.place === 'background') ? call(pinned.find(s => s.place === 'background')!.tag) : null),
    tail: on.filter(s => s.place === 'reply').map(s => call(s.tag)),
    tops: screens.filter(s => s.place === 'top' && (s.conds?.length ? met(s.conds) : s.pin || !!values[s.tag])).map(s => call(s.tag)),
    floats: [...called, ...on.filter(s => s.place === 'float' && !called.some(c => c.tag === s.tag)).map(s => call(s.tag))].slice(0, 3),
    values, photo, photos: last?.photos ?? [],
  }
}
