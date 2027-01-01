import type { UndoReason } from './undo-reasons'

/**
 * 1/1 사용자: 취향 맞춤은 켜는 버튼 없이 유튜브처럼 저절로, 남성향·여성향은 따로. 계산만 하는 파일(DB 는 lib/taste.ts).
 * ponytail: 태그 겹침 + '같이 오래 한 사람 수'를 손으로 정한 무게로 더한다. 회원이 수천이 되면 실제 재방문으로 무게를 맞출 것.
 */
type Audience = 'male' | 'female'
export type TasteCard = { id: string; genre: string | null; relationshipKeywords: string[]; audience?: Audience | null; plays: number }
export type Past = { characterId: string; turns: number; days: number; liked: boolean; saved: boolean; undone: number; /** 마지막 대화가 하루 넘게 지났는지 */ stale: boolean }

/** 그 작품을 얼마나 좋아했나. 5턴 안에 떠나 돌아오지 않았으면 싫은 쪽으로 친다. */
export function interest(p: Past): number {
  const talked = p.turns > 0 ? (p.turns < 5 && p.stale && p.days < 2 ? -1 : Math.log2(1 + Math.min(p.turns, 200)) / 2) : 0
  return talked + Math.min(p.days - 1, 5) * (p.days > 1 ? 1 : 0) + (p.liked ? 2 : 0) + (p.saved ? 1.5 : 0) - Math.min(p.undone, 4) * 0.4
}

const tagsOf = (c: TasteCard) => [...new Set([...(c.genre ?? '').split('·'), ...c.relationshipKeywords].map(v => v.replace(/^#/, '').trim()).filter(Boolean))]

/**
 * 고른 대상(남성향·여성향) 안에서만 취향을 세고 그 대상 작품만 추천한다 — 대상이 적히지 않은 작품은 양쪽에 다 든다.
 * 이미 대화한 작품은 뺀다. 좋아한 작품이 하나도 없으면 null(지금까지의 순서를 쓴다).
 */
export function recommend<T extends TasteCard>(all: T[], past: Past[], together: Map<string, number>, audience: Audience): T[] | null {
  const cards = all.filter(c => !c.audience || c.audience === audience)
  const byId = new Map(cards.map(c => [c.id, c]))
  const mine = past.filter(p => byId.has(p.characterId)).map(p => ({ p, like: interest(p) }))
  if (!mine.some(m => m.like > 0)) return null
  const taste = new Map<string, number>()
  for (const { p, like } of mine) {
    const tags = tagsOf(byId.get(p.characterId)!)
    for (const tag of tags) taste.set(tag, (taste.get(tag) ?? 0) + like / Math.sqrt(tags.length))
  }
  const top = Math.max(1, ...[...taste.values()].map(Math.abs))
  const talked = new Set(past.filter(p => p.turns > 0).map(p => p.characterId))
  const most = Math.log2(2 + Math.max(0, ...cards.map(c => c.plays)))
  const score = (c: T) => {
    const tags = tagsOf(c)
    return tags.reduce((n, tag) => n + (taste.get(tag) ?? 0) / top, 0) / Math.sqrt(tags.length || 1)
      + 2 * (together.get(c.id) ?? 0) / Math.sqrt(c.plays + 4)   // 인기작이 누구에게나 뜨지 않게 대화한 사람 수로 나눈다
      + 0.3 * Math.log2(1 + c.plays) / most
  }
  const ranked = cards.filter(c => !talked.has(c.id)).map(c => ({ c, s: score(c) })).sort((a, b) => b.s - a.s).map(x => x.c)
  // 다섯 번째마다 취향 밖 작품 하나 — 비슷한 것만 나오는 것을 막는다.
  const near = ranked.slice(0, Math.ceil(ranked.length / 2)), far = ranked.slice(near.length).sort((a, b) => b.plays - a.plays)
  const out: T[] = []
  while (near.length || far.length) out.push((out.length % 5 === 4 ? far.shift() ?? near.shift() : near.shift() ?? far.shift())!)
  return out
}

const WRITE: Record<UndoReason, string> = {
  short: '짧게 끊지 말고 정해진 분량 안에서 반응과 묘사를 충실히 채웁니다.',
  voice: '캐릭터의 말투·호칭이 설정과 앞선 대사에서 벗어나지 않게 특히 주의합니다.',
  forgot: '앞에서 정해진 사실·약속·장소와 어긋나지 않는지 확인하고 씁니다.',
  slow: '제자리에서 맴돌지 말고 장면을 한 걸음 진전시킵니다.',
  repeat: '직전 답들에 쓴 표현·행동·문장 구조를 되풀이하지 않습니다.',
}
/** 같은 이유로 세 번 넘게 되돌린 것만, 많은 순으로 둘까지 답변 지시로 바꾼다. 사용자가 직접 고른 '내가 이끌기'가 '전개가 답답해요'보다 앞선다. */
export function tasteDirective(counts: Partial<Record<UndoReason, number>>, pace?: string): string {
  const lines = (Object.entries(counts) as Array<[UndoReason, number]>).filter(([id, n]) => n >= 3 && id in WRITE && !(id === 'slow' && pace === 'follow'))
    .sort((a, b) => b[1] - a[1]).slice(0, 2).map(([id]) => `- ${WRITE[id]}`)
  return lines.length ? `이 사용자가 답을 되돌리며 자주 고른 아쉬움입니다. 성격·상황은 그대로 두고 다음을 지킵니다:\n${lines.join('\n')}` : ''
}
