import { describe, expect, it } from 'vitest'
import { amongProse, spacePhotos, spreadPhotos, validateProposal } from '../validator'
import { snapshot } from './fixtures'

const place = (lens: number[], after: Array<number | null>) => { const texts = lens.map(n => '가'.repeat(n)), out = spacePhotos(spreadPhotos(after.map((_, i) => i + 1), texts.length, after), texts); return out.images.map((i, k) => `${i}@${out.imagesAfter[k]}`) }

describe('상황 사진 자리', () => {
  it('뒤 장면의 사진이 앞으로 튀어 앞 장면의 사진을 밀어내지 않는다', () => {
    expect(place([300, 300, 300, 300], [2, 3, 4])).toEqual(['1@2'])
    expect(place([500, 500, 500, 500], [1, 2, 4])).toEqual(['1@1', '2@2', '3@3'])
    expect(place([300, 300, 300, 300], [1, 2])).toEqual(['2@2'])                  // 밀린 자리가 다음 장면이면 다음 장면의 사진을
    expect(place([300, 300, 300, 300], [1, 3])).toEqual(['1@2'])
    expect(place([500, 500, 500, 500], [2, 2])).toEqual(['1@2', '2@3'])          // 같은 자리는 뒤로 민다
    expect(place([100, 100, 100], [3, 1])).toEqual(['2@1'])                       // 짧은 답 — 가장 앞 장면 한 장
    expect(place([900], [1])).toEqual(['1@null']); expect(place([], [])).toEqual([])
  })
  it('화면 태그는 글로 세지 않는다 — 태그가 있어도 없을 때와 같은 글 뒤에 같은 사진', () => {
    const s0 = snapshot(), s = snapshot({ character: { ...s0.character, worldRole: { ...s0.character.worldRole, ui: { names: ['StatusCard', 'Rain'], tags: [] }, situationImages: ['비', '미소', '눈물'].map((situation, i) => ({ code: `p${i + 1}`, situation })) } } as never })
    const p = (t: string) => `${t} ` + '그녀는 천천히 숨을 고르며 창밖의 비를 오래도록 바라보았다. '.repeat(15), n = (text: string, photo?: string) => ({ type: 'narrative', speaker: null, text, ...(photo ? { photo } : {}) })
    const run = (blocks: object[]) => { const v = validateProposal({ images: [], rp: { blocks }, worldDelta: null, relationshipDelta: null, sceneDelta: null, memoryCandidates: [], eventCandidates: [], eventUpdates: [], npcIntroductions: [], npcActions: [], realityIntent: null } as never, s)
      return (v.images ?? []).map((i, k) => `p${i + 1} ← ${v.blocks[(v.imagesAfter?.[k] ?? 0) - 1]?.text.slice(0, 3)}`) }
    const long = `<StatusCard note='${'아주 긴 값 '.repeat(90)}' />`, want = ['p1 ← 첫째 ', 'p2 ← 둘째 ']
    expect(run([n(p('첫째'), 'p1'), n(p('둘째'), 'p2'), n(p('셋째'))])).toEqual(want)
    expect(run([n(p('첫째'), 'p1'), n(long), n(p('둘째'), 'p2'), n(p('셋째'))])).toEqual(want)
    expect(run([n(p('첫째')), n(long, 'p1'), n(p('둘째'), 'p2'), n(p('셋째'))])).toEqual(want)   // 태그에 붙인 사진은 바로 앞 글 뒤에
    expect(run([n(`<Rain level={2} /> ${p('첫째')}`, 'p1'), n(p('둘째'), 'p2'), n(p('셋째'))])).toEqual(want)
  })
  it('태그뿐인 앞부분에 붙은 사진도 자리를 잃지 않는다', () => {
    const out = amongProse([{ type: 'component', text: '<A />' }, { type: 'narrative', text: 'ㄱ' }, { type: 'narrative', text: 'ㄴ' }], { images: [0], imagesAfter: [1] }, x => x)
    expect(out.imagesAfter).toEqual([2])
  })
})
