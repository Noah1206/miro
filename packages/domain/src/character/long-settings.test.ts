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
    expect(settingPick(long.slice(head.length), '엘리베이터', 5000)).toBe('')
  })
  it('1/2 엔진이 쓰는 구획([이야기 흐름]·[결말 갈래]·[여러 인물])은 뒤에 있어도 늘 싣는다', () => {
    const flow = '[이야기 흐름 — 유저가 머뭇거릴 때 꺼내 쓰는 사건 목록이며 정해진 줄거리가 아니다]\n1) 전학 첫날 옥상에서 마주친다.\n2) 축제 전날 비밀을 들킨다.'
    const endings = '[결말 갈래]\n- 별을 뒤집는다: 함께 떠난다.\n- 남는다: 혼자 지킨다.'
    const text = `[상세 설정]\n서연은 차갑다.\n\n${filler(400)}\n\n${flow}\n\n[주변 인물]\n${filler(300)}\n\n${endings}\n\n[결말 이후 일상]\n${filler(50)}`
    const { head, pick } = turnSetting(text, 'secret', '옥상에서 뭐 했어? 별을 뒤집는다고?')
    expect(text.length).toBeGreaterThan(AI_SETTING.secret.whole)
    expect(head.startsWith('[상세 설정]\n서연은 차갑다.')).toBe(true)
    expect(head).toContain(`${flow}\n\n${endings}`)              // 구획은 제목부터 다음 제목 전까지 통째로, 그 사이 구획([주변 인물])은 빼고
    expect(head.endsWith(endings)).toBe(true)                    // 다음 구획([결말 이후 일상])은 딸려 오지 않는다
    expect(head.length).toBeLessThanOrEqual(AI_SETTING.secret.head)
    expect(pick).not.toContain('옥상')                            // 이미 실린 구획을 또 고르지 않는다
    expect(pick).not.toContain('별을 뒤집는다')
    expect(turnSetting(text, 'secret', '', true).head).toBe(head) // 대화·예산과 무관하게 같은 글(지시문 캐시)
    expect(turnSetting(text, 'world', '').head).not.toContain('결말 갈래') // 엔진은 비밀설정에서만 찾는다 — 다른 칸은 앞부분만
    // 구획이 아주 길면 앞부분 자리의 2/3 까지만 — 짧은 구획은 통째로, 글 앞쪽도 남는다. 잘린 나머지는 대화에 맞춰 고른다.
    const cast = `[여러 인물]\n${Array.from({ length: 80 }, (_, i) => `- 히로인${i}: ${'말투와 성격이 길게 이어진다. '.repeat(5)}`).join('\n')}`
    const big = turnSetting(`${filler(200)}\n\n${cast}\n\n${endings}`, 'secret', '히로인79 어디 있어?')
    expect(big.head.startsWith('평범한 하루 0.')).toBe(true)
    expect(big.head).toContain('[여러 인물]\n- 히로인0:')
    expect(big.head.endsWith(endings)).toBe(true)
    expect(big.head.length).toBeLessThanOrEqual(AI_SETTING.secret.head)
    expect(big.head.length).toBeGreaterThan(AI_SETTING.secret.head * 0.9)
    expect(big.head).not.toContain('히로인79')
    expect(big.pick).toContain('히로인79')
    // 엔진 구획이 없는 글은 예전과 같고, 본문이 잘린 제목 줄만 남기지 않는다
    const cutAtTitle = turnSetting(`${'가'.repeat(5990)}\n[뒤 구획]\n${'나. '.repeat(3000)}`, 'secret', '')
    expect(cutAtTitle.head).toBe('가'.repeat(5990))
  })
  it('1/2 핵심 요약이 있으면 글 앞부분 대신 요약을 늘 싣고, 글 전체에서 대화에 맞는 문단을 고른다', () => {
    const endings = '[결말 갈래]\n- 별을 뒤집는다: 함께 떠난다.'
    const text = `[상세 설정]\n서연은 차갑다. 은빛 회중시계를 늘 쥐고 있다.\n\n${filler(400)}\n\n${endings}\n\n[결말 이후 일상]\n${filler(50)}`
    const digest = '- 서연은 복숭아를 못 먹는다.\n- 열 살 때 화재로 부모를 잃었다.'
    const { head, pick } = turnSetting(text, 'secret', '그 회중시계는 뭐야?', false, digest)
    expect(head).toBe(`${digest}\n\n${endings}`)                 // 요약 + 엔진 구획, 글 앞쪽은 싣지 않는다
    expect(pick).toContain('은빛 회중시계를 늘 쥐고 있다.')           // 앞쪽 문단도 이제 고를 후보다
    expect(turnSetting(text, 'secret', '', true, digest).head).toBe(head)
    expect(turnSetting(text, 'secret', '', false, null).head.startsWith('[상세 설정]\n서연은 차갑다.')).toBe(true)   // 요약이 없으면 예전대로
    // 요약이 길어도 앞부분 자리를 넘지 않고, 엔진 구획이 먼저 자리를 잡는다
    const long = turnSetting(text, 'secret', '', false, Array.from({ length: 400 }, (_, i) => `- 사실 ${i}번은 이렇다.`).join('\n'))
    expect(long.head.length).toBeLessThanOrEqual(AI_SETTING.secret.head)
    expect(long.head.endsWith(endings)).toBe(true)
    expect(long.head.startsWith('- 사실 0번은 이렇다.')).toBe(true)
    // 짧은 글·다른 칸에는 요약을 쓰지 않는다
    expect(turnSetting('짧은 설정', 'secret', '', false, digest)).toEqual({ head: '짧은 설정', pick: '' })
    expect(turnSetting(text, 'world', '', false, digest).head).not.toContain('복숭아')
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
