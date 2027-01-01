import { describe, expect, it } from 'vitest'
import { recommend, tasteDirective, type Past, type TasteCard } from './taste-score'

const card = (id: string, genre: string, audience: 'male' | 'female' | null = 'male', plays = 5): TasteCard => ({ id, genre, relationshipKeywords: [], audience, plays })
const past = (characterId: string, over: Partial<Past> = {}): Past => ({ characterId, turns: 60, days: 3, liked: false, saved: false, undone: 0, stale: true, ...over })

describe('취향 추천', () => {
  const cards = [card('m1', '로맨스'), card('m2', '로맨스'), card('m3', '스릴러', 'male', 9), card('f1', '로맨스', 'female'), card('f2', '스릴러', 'female'), card('any', '로맨스', null)]
  it('고른 대상의 작품만, 좋아한 장르부터, 이미 한 작품은 빼고', () => {
    const ids = recommend(cards, [past('m1')], new Map(), 'male')!.map(c => c.id)
    expect(ids).not.toContain('m1'); expect(ids).not.toContain('f1'); expect(ids).toContain('any')
    expect(ids.indexOf('m2')).toBeLessThan(ids.indexOf('m3'))
  })
  it('남성향 기록이 여성향 추천에 섞이지 않는다', () => expect(recommend(cards, [past('m1')], new Map(), 'female')).toBeNull())
  it('금방 떠난 작품만 있으면 추천하지 않는다', () => expect(recommend(cards, [past('m1', { turns: 2, days: 1 })], new Map(), 'male')).toBeNull())
  it('같이 오래 한 사람이 많은 작품이 올라온다', () => expect(recommend(cards, [past('m1')], new Map([['m3', 8]]), 'male')![0]!.id).toBe('m3'))
})
describe('답변 지시', () => {
  it('세 번부터, 둘까지, 내가 이끌기가 앞선다', () => {
    expect(tasteDirective({ short: 2 })).toBe('')
    expect(tasteDirective({ short: 3, repeat: 5, voice: 4 }).split('\n')).toHaveLength(3)
    expect(tasteDirective({ slow: 9 }, 'follow')).toBe('')
  })
})
