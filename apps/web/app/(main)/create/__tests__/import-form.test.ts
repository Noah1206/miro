import { describe, expect, it } from 'vitest'
import { importForm } from '../import-form'
import { parseCharacterForm } from '../parse'

const work = { name: '서린', tagline: '비밀을 숨긴 서점 주인', description: '말이 짧다.', worldSetting: '서울', rules: '', startingContext: '밤', intro: [{ role: 'character' as const, text: '왔어?' }],
  scenes: [], lore: [], examples: [], statusFormat: '', playGuide: '', firstReplies: [], hashtags: [], creatorComment: '', audience: 'male' as const }

describe('import form', () => {
  it('keeps the original manuscript private and lists the work like a new one', () => {
    const { form, cuts } = importForm(work, 'id')
    const p = parseCharacterForm(form)
    expect(p).toMatchObject({ experienceType: 'reality', publish: false })
    expect(p.character).toMatchObject({ secret: '말이 짧다.', tagline: '비밀을 숨긴 서점 주인' })
    expect(p.character.personality).not.toContain('말이 짧다')
    expect(cuts).toEqual([])
  })

  it('reports what did not fit instead of dropping it silently', () => {
    const { cuts } = importForm({ ...work, description: '가'.repeat(12000), scenes: [{ name: '빈 장면', context: 'x', intro: [] }] }, 'id')
    expect(cuts).toEqual([{ label: 'AI만 보는 설정', from: 12000, to: 10000, unit: 'chars' }, { label: '시작 상황', from: 1, to: 0, unit: 'items' }])
  })
})
