import { describe, expect, it } from 'vitest'
import { AI_SETTING, settingPick, staticLore, staticSetting, turnLoreTexts, turnSetting } from './long-settings'
import { LORE_LIMITS, normalizeLore } from './lore'

const filler = (n: number) => Array.from({ length: n }, (_, i) => `평범한 하루 ${i}. 창밖에는 바람이 불고 거리는 조용했다. 특별한 일은 없었다.`).join('\n\n')
const long = `서연은 차갑다.\n\n${filler(800)}\n\n## 은빛 회중시계\n\n할아버지가 남긴 회중시계는 자정마다 멈춘다.\n\n${filler(800)}\n\n[민준과의 과거]\n민준은 서연의 옛 약혼자다. 부산에서 헤어졌다.`

describe('1/1 아주 긴 설정', () => {
  it('기준 이하면 글 그대로', () => {
    for (const kind of ['secret', 'world', 'lore'] as const) {
      const text = '가'.repeat(AI_SETTING[kind].whole)
      expect(turnSetting(text, kind, '아무 말')).toEqual({ head: text, pick: '' })
    }
  })
  it('지금 대화에 나온 것이 적힌 문단을 제목과 함께 골라 오고, 양을 지킨다', () => {
    expect(long.length).toBeGreaterThan(50_000)
    const { head, pick } = turnSetting(long, 'secret', '그 회중시계는 뭐야?')
    expect(head.startsWith('서연은 차갑다.')).toBe(true)
    expect(head.length).toBeLessThanOrEqual(AI_SETTING.secret.head)
    expect(pick).toContain('## 은빛 회중시계\n할아버지가 남긴 회중시계는 자정마다 멈춘다.')
    expect(pick).not.toContain('민준')
    expect(pick.length).toBeLessThanOrEqual(AI_SETTING.secret.pick)
    expect(turnSetting(long, 'secret', '민준이랑 부산에 갔어').pick).toContain('옛 약혼자')
    expect(settingPick(long, head, '엘리베이터', 5000)).toBe('')
  })
  it('12만 자에서도 빠르다', () => {
    const text = filler(3200).slice(0, 120_000), query = filler(40).slice(0, 4000), t0 = performance.now()
    turnSetting(text, 'secret', query)
    expect(performance.now() - t0).toBeLessThan(300)
  })
  it('설정집: 긴 항목은 가까운 문단만, 합은 한도 안', () => {
    const e = (content: string) => ({ keywords: [], content })
    const out = turnLoreTexts([e(long.slice(-40_000)), ...Array.from({ length: 19 }, () => e('나'.repeat(3000)))], '민준은 누구야')
    expect(out[0]!.content).toContain('옛 약혼자')
    expect(out.reduce((n, x) => n + x.content.length, 0)).toBeLessThanOrEqual(AI_SETTING.loreTurn)
  })
  it('대화가 아닌 곳에는 앞부분만, 짧은 설정은 같은 객체', () => {
    const short = { keywords: ['a'], content: '짧다' }
    expect(staticLore([short])[0]).toBe(short)
    expect(staticSetting(long, 'secret')!.length).toBeLessThanOrEqual(12_000)
    expect(staticSetting(null, 'world')).toBeNull()
    expect(staticLore(Array.from({ length: 500 }, () => ({ keywords: [], content: '가'.repeat(40_000) }))).reduce((n, x) => n + x.content.length, 0)).toBeLessThanOrEqual(AI_SETTING.loreStatic)
  })
  it('저장 한도', () => {
    const many = normalizeLore(Array.from({ length: 501 }, () => ({ keywords: [], content: '가'.repeat(1000) })))
    expect(many).toHaveLength(LORE_LIMITS.entries)
    expect(normalizeLore(Array.from({ length: 30 }, () => ({ keywords: [], content: '가'.repeat(40_001) })))).toHaveLength(25)
  })
})
