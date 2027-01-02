import { terms } from '../memory/layers'
import type { LoreEntry } from './lore'

/**
 * 1/1 아주 긴 설정 — 만든 사람은 12만 자까지 적고, AI 에는 앞부분(핵심)과 지금 대화에 가까운 문단만 싣는다.
 * 한 턴 맥락 예산(46,000자)과 입력 비용 때문에 전부 매 턴 실을 수 없다. whole 이하인 설정은 예전처럼 글 그대로 간다.
 */
export const SETTING_LIMITS = { secret: 120_000, world: 120_000 } as const
export const AI_SETTING = {
  secret: { whole: 12_000, head: 6_000, pick: 5_000, lean: 1_500 },
  /** 1/2 긴 비밀설정의 '핵심 요약'(저장 뒤 AI 가 한 번 만든다, engine setting-digest) 글자 상한 — 앞부분 자리(head) 안에 든다. */
  secretDigest: 4_000,
  world: { whole: 5_000, head: 1_500, pick: 3_500, lean: 1_000 },
  lore: { whole: 3_000, head: 600, pick: 2_400, lean: 1_400 },
  /** 한 턴에 싣는 설정집 글자 합. lean = 예산이 모자랄 때. */
  loreTurn: 18_000, loreTurnLean: 4_000,
  /** 대화가 아닌 곳(성격 규칙 정리·문자·하루 일과)에 넘기는 설정집 글자 합. */
  loreStatic: 100_000,
} as const

const PART = 800
const HEADING = /^(#{1,6}\s.{1,60}|\[[^\]\n]{1,40}\]|【[^】\n]{1,40}】)\s*$/
type Part = { text: string; title: string }

/** 빈 줄로 나눈 문단. 아주 긴 문단은 줄·글자 수로 더 자르고, 제목 줄은 다음 문단에 붙인다(title = 그 문단이 속한 제목). */
function split(text: string): Part[] {
  const out: Part[] = []
  let title = ''
  for (const block of text.split(/\n\s*\n/)) {
    let buf = ''
    const flush = () => { if (buf.trim()) out.push({ text: buf.trim(), title }); buf = '' }
    for (const line of block.split('\n')) {
      if (HEADING.test(line.trim())) { flush(); title = line.trim(); continue }
      for (let i = 0; i < line.length || i === 0; i += PART) {
        const piece = line.slice(i, i + PART)
        if (buf.length + piece.length > PART) flush()
        buf += `${buf ? '\n' : ''}${piece}`
      }
    }
    flush()
  }
  return out
}

/** max 안에서 문단·문장 끝에 맞춘 앞부분. */
export function settingHead(text: string, max: number): string {
  if (text.length <= max) return text
  const cut = text.slice(0, max)
  const at = Math.max(cut.lastIndexOf('\n'), cut.lastIndexOf('. ') + 1, cut.lastIndexOf('다.') + 2)
  return cut.slice(0, at > max / 2 ? at : max).trimEnd()
}

/**
 * 1/2 엔진이 비밀설정에서 직접 찾는 구획(engine context: 사건 재료·결말 표식·여러 인물 진행). 보통 글 뒤쪽에 있어
 * 글자 수로만 자르면 지시문은 '[결말 갈래] 중 하나'를 말하는데 정작 그 글이 빠진다 — 잘라 실을 때도 늘 싣는다.
 */
const PINNED = /^[ \t]*\[(이야기 흐름|결말 갈래|여러 인물)/
/** 구획이 끝나는 곳 = 다음 제목 줄(ensembleNames 와 같은 기준: '[' 로 시작하는 줄, 그리고 #·【 제목). */
const SECTION = /^[ \t]*(\[|#{1,6}\s|【)/
const PIN_SHARE = 2 / 3

function pinnedSpans(text: string): Array<[number, number]> {
  const spans: Array<[number, number]> = []
  let at = 0, open = -1
  for (const line of text.split('\n')) {
    if (SECTION.test(line)) {
      if (open >= 0) spans.push([open, at])
      open = PINNED.test(line) ? at : -1
    }
    at += line.length + 1
  }
  if (open >= 0) spans.push([open, text.length])
  return spans
}

/**
 * 긴 설정을 늘 싣는 글(head)과 대화에 맞춰 고를 글(rest)로 나눈다. head 는 대화와 무관하게 늘 같다(지시문 캐시).
 * pins: 엔진 구획을 먼저 싣고(앞부분 자리의 2/3 까지 — 짧은 구획은 통째로, 남는 자리를 긴 구획이 나눠 쓴다) 남는 자리에 글 앞쪽을 싣는다. 합은 max 그대로.
 * digest: 글 앞쪽 대신 핵심 요약을 싣는다 — 이때는 글 전체(엔진 구획 빼고)가 골라 실을 후보다.
 */
function longHead(text: string, max: number, pins: boolean, digest?: string | null): { head: string; rest: string } {
  // 제목만 남고 본문이 잘린 줄은 떼어 rest 로 — 고른 문단이 그 제목을 달고 나온다.
  const front = (body: string, room: number) => settingHead(body, room).replace(/\n[ \t]*(\[[^\]\n]*\]|#{1,6}\s[^\n]*|【[^】\n]*】)[ \t]*$/, '').trimEnd()
  const spans = pins ? pinnedSpans(text) : []
  if (!spans.length) { const head = digest ? settingHead(digest, max) : front(text, max); return { head, rest: digest ? text : text.slice(head.length) } }
  const sections = spans.map(([from, to]) => text.slice(from, to).trimEnd())
  let room = Math.floor(max * PIN_SHARE)
  const kept = sections.map(() => '')
  sections.map((_, i) => i).sort((a, b) => sections[a]!.length - sections[b]!.length).forEach((i, n, order) => {
    kept[i] = settingHead(sections[i]!, Math.floor(room / (order.length - n)))
    room -= kept[i]!.length
  })
  const body = spans.reduceRight((t, [from, to]) => t.slice(0, from) + t.slice(to), text)
  const used = kept.reduce((n, k) => n + k.length + 2, 0)
  const head = digest ? settingHead(digest, max - used) : front(body, max - used)
  return {
    head: [head, ...kept].filter(Boolean).join('\n\n'),
    rest: [digest ? body : body.slice(head.length), ...sections.map((s, i) => s.slice(kept[i]!.length))].filter(s => s.trim()).join('\n\n'),
  }
}

/** 늘 싣는 글을 뺀 나머지(rest)에서 지금 대화(query)와 낱말이 겹치는 문단만, 원래 순서로. 겹치는 게 없으면 빈 글. 드문 낱말일수록 무겁게 본다. */
export function settingPick(rest: string, query: string, max: number): string {
  const parts = split(rest), words = terms(query)
  if (!parts.length || !words.length) return ''
  const hay = parts.map(p => `${p.title} ${p.text}`.toLowerCase()), score = parts.map(() => 0)
  for (const w of words) {
    const at = hay.flatMap((h, i) => (h.includes(w) ? [i] : []))
    const weight = Math.log(1 + parts.length / (at.length || 1)) - Math.log(2) * (at.length === parts.length ? 1 : 0)
    for (const i of at) score[i]! += weight
  }
  const order = parts.map((_, i) => i).filter(i => score[i]! > 0).sort((a, b) => score[b]! - score[a]! || a - b)
  const chosen: number[] = []
  let used = 0
  for (const i of order) {
    const size = parts[i]!.text.length + parts[i]!.title.length + 2
    if (used + size > max) continue
    chosen.push(i); used += size
  }
  chosen.sort((a, b) => a - b)
  return chosen.map((i, n) => {
    const { text: body, title } = parts[i]!
    return title && (n === 0 || parts[chosen[n - 1]!]!.title !== title) ? `${title}\n${body}` : body
  }).join('\n\n')
}

/** 한 칸을 이번 턴에 실을 글로 — whole 이하면 글 그대로(pick 은 빈 글). digest: 지금 글로 만든 핵심 요약이 있으면 앞부분 대신 싣는다(비밀설정). */
export function turnSetting(text: string, kind: 'secret' | 'world' | 'lore', query: string, lean = false, digest?: string | null): { head: string; pick: string } {
  const a = AI_SETTING[kind]
  if (text.length <= a.whole) return { head: text, pick: '' }
  const { head, rest } = longHead(text, a.head, kind === 'secret', kind === 'secret' ? digest : null)
  return { head, pick: settingPick(rest, query, lean ? a.lean : a.pick) }
}

/** 이번 턴에 부른 설정집 항목들 — 긴 항목은 가까운 문단만, 합이 한도를 넘으면 뒤 항목부터 뺀다(만든 사람의 순서가 중요도다). */
export function turnLoreTexts(entries: readonly LoreEntry[], query: string, lean = false): Array<{ name?: string; content: string }> {
  const max = lean ? AI_SETTING.loreTurnLean : AI_SETTING.loreTurn
  let used = 0
  return entries.flatMap(e => {
    const { head, pick } = turnSetting(e.content, 'lore', query, lean)
    const content = pick ? `${head}\n${pick}` : head
    if (used > 0 && used + content.length > max) return []
    used += content.length
    return [{ ...(e.name ? { name: e.name } : {}), content }]
  })
}

/** 대화가 아닌 곳에 넘기는 설정 — 고를 대화가 없으니 앞부분만. */
export const staticSetting = <T extends string | null | undefined>(text: T, kind: 'secret' | 'world'): T =>
  (text ? settingHead(text, AI_SETTING[kind].whole) : text) as T
export function staticLore<T extends LoreEntry>(entries: T[]): T[] {
  let used = 0
  return entries.flatMap(e => {
    const content = settingHead(e.content, AI_SETTING.lore.whole)
    if (used + content.length > AI_SETTING.loreStatic) return []
    used += content.length
    return [content === e.content ? e : { ...e, content }]
  })
}
