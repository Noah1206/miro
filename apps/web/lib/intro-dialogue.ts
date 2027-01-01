import { isStoredImageUrl } from './situation-images'
import { dropImageCodes } from './image-codes'

/** Intro entries share the existing JSON storage, with an explicit discriminator.
 * Unmarked legacy samples stay samples; they never become chat history implicitly.
 */
/**
 * image: 인트로 장면 사진(공개 URL) — 있으면 그 줄 다음에 사진 메시지로 깔린다(공식 캐릭터 시드, 10/5 · 11/8 글 → 사진 순서).
 * scene: 시작 상황 이름(10/5, 위프처럼 여러 도입부 중 고른다). 같은 scene 의 인트로 줄이 한 도입부다.
 * 처음 나오는 scene 이 기본 도입부 — scene 이 없는 줄('')도 하나의 도입부로 친다(사용자가 만든 캐릭터).
 * context·time·location: 기본이 아닌 도입부의 첫 줄에 붙는 그 장면의 첫 장면 설명·시작 시각·장소(10/6).
 * 기본 도입부는 캐릭터의 startingContext·startingTime·세계 장소를 그대로 쓴다.
 * status: 인트로 상태창(11/12) — 만든 사람이 채워 쓴 첫 장면의 상태창. 기본 도입부 첫 줄에 붙고, 인트로 마지막 글에 상태창 카드로 깔린다.
 */
export type DialogueEntry = {
  role: 'character' | 'user' | 'narrator'; text: string; purpose?: 'intro'; image?: string; scene?: string
  context?: string; time?: string; location?: string; status?: string
}
/** 1/1 사용자: 인트로는 시작 상황마다 50,000자까지, 통째로 붙여 넣을 수 있게 한 줄 한도도 없앴다(전에는 20줄·줄당 500자·합 2,000자). */
export const INTRO_LIMITS = { lines: 100, total: 50_000 } as const
/**
 * 1/1 AI 가 읽는 인트로 — 화면·저장은 전부 그대로, AI 로 가는 기록에서만 긴 인트로의 앞 1,500자와 끝 4,500자를 남긴다.
 * 한 턴 맥락 예산이 46,000자(POLICY.context.maxTokens)라 전부 실으면 그 방의 모든 턴이 거절된다. 6,000자 이하는 글 그대로.
 */
const AI_HEAD = 1500, AI_TAIL = 4500
export function clipIntro<T extends { content: string }>(rows: readonly T[], isIntroText: (row: T) => boolean): T[] {
  const total = rows.reduce((n, r) => n + (isIntroText(r) ? r.content.length : 0), 0)
  if (total <= AI_HEAD + AI_TAIL) return [...rows]
  let at = 0
  return rows.flatMap(r => {
    if (!isIntroText(r)) return [r]
    const start = at, end = at += r.content.length
    const head = r.content.slice(0, Math.max(0, AI_HEAD - start)), tail = end > total - AI_TAIL ? r.content.slice(Math.max(0, total - AI_TAIL - start)) : ''
    if (head.length === r.content.length || tail.length === r.content.length) return [r]
    const content = [head, tail].filter(Boolean).join('\n(중략)\n')
    return content ? [{ ...r, content }] : []
  })
}
const isIntro = (t: DialogueEntry) => t.purpose === 'intro' && (t.role === 'character' || t.role === 'narrator')
/** 도입부 이름들 — 인트로 줄에 나온 순서대로. 첫 번째가 기본. */
export function introScenes(entries: readonly DialogueEntry[]): string[] {
  return [...new Set(entries.filter(isIntro).map((t) => t.scene ?? ''))]
}
/** 고른 도입부(없거나 모르는 이름이면 기본)의 인트로 줄. */
export function introDialogue(entries: readonly DialogueEntry[], scene?: string) {
  const scenes = introScenes(entries)
  const pick = scene !== undefined && scenes.includes(scene) ? scene : scenes[0]
  return entries.filter((t) => isIntro(t) && (t.scene ?? '') === pick)
}
/** 고른 도입부의 장면 정보. 기본 도입부·모르는 이름·적힌 게 없으면 null — 캐릭터 기본값을 쓴다. */
export function sceneOpening(entries: readonly DialogueEntry[], scene?: string | null) {
  const scenes = introScenes(entries)
  if (!scene || scene === scenes[0] || !scenes.includes(scene)) return null
  const first = entries.find((t) => isIntro(t) && t.scene === scene && (t.context || t.time || t.location))
  return first ? { context: first.context, time: first.time, location: first.location } : null
}
export function sampleDialogue(entries: readonly DialogueEntry[]) {
  return entries.filter((t) => t.purpose !== 'intro')
}
export function parseIntroDialogue(raw: string): DialogueEntry[] {
  let entries: unknown
  try { entries = JSON.parse(raw) } catch { throw new Error('INTRO_INVALID') }
  if (!Array.isArray(entries) || entries.length > INTRO_LIMITS.lines) throw new Error('INTRO_INVALID')
  let total = 0
  return entries.flatMap((entry: unknown): DialogueEntry[] => {
    if (!entry || typeof entry !== 'object') throw new Error('INTRO_INVALID')
    const { role, text, image } = entry as Record<string, unknown>
    if ((role !== 'character' && role !== 'narrator') || typeof text !== 'string') throw new Error('INTRO_INVALID')
    // 12/29 글이 빈 줄: 사진이 있으면 '사진만 있는 줄'로 받고, 없으면 던지지 않고 뺀다 — 이미지 코드만 있던 줄이 글 ' ' 로 저장돼 그 작품의 다음 저장이 전부 막혔다.
    if (!text.trim() && !isStoredImageUrl(image)) return []
    total += text.trim().length
    if (total > INTRO_LIMITS.total) throw new Error('INTRO_TOO_LONG')
    // 편집기를 거쳐도 시드가 붙인 장면 사진이 사라지지 않게 — https 또는 우리 공개 사진 주소(11/20: /media/… 도)만 받는다.
    return [{ role, text: text.trim(), purpose: 'intro', ...(isStoredImageUrl(image) ? { image } : {}) }]
  })
}
/** Keep authored second-person narration. Persona names are character forms of address, not a spectator viewpoint. */
export function introMessages(sessionId: string, entries: readonly DialogueEntry[], opening?: string, opts: { scene?: string; userName?: string | null } = {}) {
  if (opening) return [{ sessionId, role: 'character' as const, kind: 'text' as const, content: opening, blocks: [], turnIndex: 0 }]
  // 11/8 사용자: 상황 설명 글 다음에 그 장면 사진
  const turns = introDialogue(entries, opts.scene).flatMap((t) => {
    // 12/29 사진을 아직 안 올린 이미지 코드는 저장 글에 남아 있다(만들기 저장) — 대화방·AI 로 가는 글에서는 지운다. 코드뿐이던 줄은 아래에서 빈 줄로 건너뛴다.
    const text = dropImageCodes(t.text)
    return [
      // 12/29 사진만 있는 줄(글이 빈 줄)은 글 메시지를 만들지 않는다 — 대화방에 빈 말풍선이 생긴다.
      ...(text.trim() ? [{ role: t.role, kind: 'text' as const, content: text }] : []),
      ...(t.image ? [{ role: t.role, kind: 'photo' as const, content: t.image }] : []),
    ]
  })
  const status = introDialogue(entries, opts.scene).find((t) => t.status)?.status
  const last = turns.map((t) => t.kind).lastIndexOf('text')
  return turns.map((t, index) => ({ sessionId, ...t, blocks: status && index === last ? [{ type: 'status', text: status }] : [], turnIndex: index - turns.length }))
}
