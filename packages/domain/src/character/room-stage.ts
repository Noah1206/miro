import type { RoomCall, RoomStyle } from './ui-rules'

/**
 * 1/2 장면 배경(사용자가 보낸 화면) — 장소 그림 위에 인물이 서 있고, 말하는 사람은 밝게 나머지는 어둡게.
 * 제작자가 장소(이름·그림)와 인물(이름·표정·그림)을 올려 두면, AI 가 글 사이에 <RoomScene place='병실' /> · <RoomScene who='유나' mood='웃음' /> 를 넣어 바꾼다.
 * 대사를 하는 인물은 태그가 없어도 나온다 — AI 가 태그를 빠뜨려도 화면이 비지 않게.
 */
export type StagePlace = { name: string; image: string }
export type StageCast = { who: string; mood: string; image: string }
export type StageSet = { places: StagePlace[]; cast: StageCast[] }
export const SCENE_TAG = 'RoomScene'
export const STAGE_LIMITS = { places: 40, cast: 200, name: 20, shown: 3 } as const
/** 답 안에서 일어난 순서 — 누가 말했는지와 태그. */
export type StageAct = { say: string; /** 작품 이름으로 온 대사 — 이름이 맞는 그림이 없으면 첫 인물(이야기를 이끄는 사람). */ self?: boolean } | { call: RoomCall }
export type StageState = { place: StagePlace | null; cast: Array<StageCast & { on: boolean }>; speaker: string | null }

const text = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, STAGE_LIMITS.name) : '')
/** ownImage: 우리 저장소 주소인지는 부르는 쪽이 정한다. 이름이 비면 버린다(AI 가 부를 수 없다). 같은 이름은 먼저 것만. */
export function normalizeStage(raw: unknown, ownImage: (url: string) => boolean): StageSet | null {
  const o = (raw ?? {}) as { places?: unknown; cast?: unknown }, seen = new Set<string>()
  const list = (v: unknown) => (Array.isArray(v) ? v : []) as Array<Record<string, unknown>>, image = (v: unknown) => (typeof v === 'string' && ownImage(v) ? v : '')
  const fresh = (key: string) => !seen.has(key) && !!seen.add(key)
  const places = list(o.places).flatMap(p => { const name = text(p?.name), url = image(p?.image); return name && url && fresh(`place:${name}`) ? [{ name, image: url }] : [] }).slice(0, STAGE_LIMITS.places)
  const cast = list(o.cast).flatMap(c => { const who = text(c?.who), mood = text(c?.mood) || '기본', url = image(c?.image); return who && url && fresh(`cast:${who}:${mood}`) ? [{ who, mood, image: url }] : [] }).slice(0, STAGE_LIMITS.cast)
  return places.length || cast.length ? { places, cast } : null
}

const same = (a: string, b: string) => a === b || a.length > 1 && b.length > 1 && (a.includes(b) || b.includes(a))
/** 이름으로 인물 찾기 — '김유나'와 '유나'처럼 한쪽이 다른 쪽을 품어도 같은 사람. */
function personOf(set: StageSet, name: string, self = false): string | null {
  const people = [...new Set(set.cast.map(c => c.who))]
  return people.find(w => w === name) ?? people.find(w => same(w, name)) ?? (self ? people[0] ?? null : null)
}
/** 장면이 깔린 방의 기본 모습 — 답 카드의 바탕을 비우고 글은 아래쪽에, 상황 사진은 나온 동안 화면 전체에(글 칸이 좁아 글 사이에 두면 사진이 글을 밀어낸다). 제작자가 정한 값이 먼저다.
 * 뒤가 늘 어두우므로 카드 밖의 작은 글자도 밝게 — 밝은 화면을 쓰는 유저에게는 어두운 글자라 묻혔다. */
export const STAGE_STYLE: RoomStyle = { bg: { clear: 50, photos: 'back' }, parts: { card: { bg: '#00000000' }, status: { bg: '#0b0d12b3' }, guide: { bg: '#0b0d12b3' }, turnBtn: { text: '#c9ccd3' }, marker: { text: '#c9ccd3' }, contact: { text: '#e5e7eb' } } }
/** acts 를 처음부터 따라가 지금 보일 장면을 정한다. */
export function resolveStage(set: StageSet, acts: readonly StageAct[]): StageState {
  let place = set.places[0] ?? null, speaker: string | null = null
  const on = new Map<string, StageCast>()   // 넣은 순서 = 나온 순서
  const enter = (who: string, mood?: string) => {
    const mine = set.cast.filter(c => c.who === who), now = on.get(who)
    const next = (mood && (mine.find(c => c.mood === mood) ?? mine.find(c => same(c.mood, mood)))) || now || mine[0]
    if (!next) return
    on.delete(who); on.set(who, next)
  }
  for (const a of acts) {
    if ('say' in a) { const who = personOf(set, a.say, a.self); speaker = who; if (who) enter(who); continue }
    if (a.call.tag !== SCENE_TAG) continue
    const { place: to, who, mood, out } = a.call.props, name = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
    const found = name(to) && (set.places.find(p => p.name === name(to)) ?? set.places.find(p => same(p.name, name(to))))
    if (found && found !== place) { place = found; on.clear(); speaker = null }   // 자리를 옮기면 그곳에서 다시 나온다
    const gone = name(out) && personOf(set, name(out))
    if (gone) { on.delete(gone); if (speaker === gone) speaker = null }
    const person = name(who) && personOf(set, name(who))
    if (person) enter(person, name(mood))
  }
  // 가장 최근에 나오거나 말한 셋까지. 서는 자리는 올린 순서로 — 말할 때마다 좌우가 바뀌지 않게.
  const order = [...new Set(set.cast.map(c => c.who))], shown = [...on.values()].slice(-STAGE_LIMITS.shown).sort((a, b) => order.indexOf(a.who) - order.indexOf(b.who))
  return { place, cast: shown.map(c => ({ ...c, on: shown.length === 1 || speaker === null || c.who === speaker })), speaker }
}
