import { terms } from '../memory/layers'
import type { LoreEntry } from './lore'

/**
 * 1/1 아주 긴 설정 — 만든 사람은 12만 자까지 적고, AI 에는 앞부분(핵심)과 지금 대화에 가까운 문단만 싣는다.
 * 한 턴 맥락 예산(46,000자)과 입력 비용 때문에 전부 매 턴 실을 수 없다. whole 이하인 설정은 예전처럼 글 그대로 간다.
 */
export const SETTING_LIMITS = { secret: 120_000, world: 120_000 } as const
export const AI_SETTING = {
  secret: { whole: 12_000, head: 6_000, pick: 5_000, lean: 1_500 },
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

/** 앞부분(head) 뒤에서 지금 대화(query)와 낱말이 겹치는 문단만, 원래 순서로. 겹치는 게 없으면 빈 글. 드문 낱말일수록 무겁게 본다. */
export function settingPick(text: string, head: string, query: string, max: number): string {
  const parts = split(text.slice(head.length)), words = terms(query)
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

/** 한 칸을 이번 턴에 실을 글로 — whole 이하면 글 그대로(pick 은 빈 글). */
export function turnSetting(text: string, kind: 'secret' | 'world' | 'lore', query: string, lean = false): { head: string; pick: string } {
  const a = AI_SETTING[kind]
  if (text.length <= a.whole) return { head: text, pick: '' }
  const head = settingHead(text, a.head)
  return { head, pick: settingPick(text, head, query, lean ? a.lean : a.pick) }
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
