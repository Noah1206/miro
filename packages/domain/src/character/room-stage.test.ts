import { describe, expect, it } from 'vitest'
import { normalizeStage, resolveStage, SCENE_TAG, type StageAct, type StageSet } from './room-stage'

const own = (u: string) => u.startsWith('/media/')
const set: StageSet = { places: [{ name: '병실', image: '/media/a' }, { name: '복도', image: '/media/b' }], cast: [{ who: '유나', mood: '기본', image: '/media/y1' }, { who: '유나', mood: '웃음', image: '/media/y2' }, { who: '세라', mood: '기본', image: '/media/s1' }] }
const say = (who: string): StageAct => ({ say: who }), tag = (props: Record<string, unknown>): StageAct => ({ call: { tag: SCENE_TAG, props } })
const view = (acts: StageAct[]) => { const s = resolveStage(set, acts); return [s.place?.name, ...s.cast.map(c => `${c.who}/${c.mood}${c.on ? '*' : ''}`)] }

describe('장면 배경', () => {
  it('처음에는 첫 장소만 보이고, 대사를 하면 태그가 없어도 나온다', () => {
    expect(view([])).toEqual(['병실'])
    expect(view([say('유나')])).toEqual(['병실', '유나/기본*'])
  })
  it('말하는 사람만 밝고, 서는 자리는 말할 때마다 바뀌지 않는다', () => {
    expect(view([say('유나'), say('세라')])).toEqual(['병실', '유나/기본', '세라/기본*'])
    expect(view([say('유나'), say('세라'), say('유나')])).toEqual(['병실', '유나/기본*', '세라/기본'])
  })
  it('표정은 바꿀 때까지 이어지고, 모르는 표정은 지금 그림을 둔다', () => {
    expect(view([tag({ who: '유나', mood: '웃음' }), say('유나')])).toEqual(['병실', '유나/웃음*'])
    expect(view([tag({ who: '유나', mood: '웃음' }), tag({ who: '유나', mood: '분노' })])).toEqual(['병실', '유나/웃음*'])
  })
  it('장소를 옮기면 인물이 비고, 떠난 인물은 사라진다', () => {
    expect(view([say('유나'), tag({ place: '복도' })])).toEqual(['복도'])
    expect(view([say('유나'), tag({ place: '복도' }), say('세라')])).toEqual(['복도', '세라/기본*'])
    expect(view([say('유나'), say('세라'), tag({ out: '유나' })])).toEqual(['병실', '세라/기본*'])
    expect(view([tag({ place: '옥상' })])).toEqual(['병실'])   // 없는 장소는 무시
  })
  it('성을 뺀 이름도 알아듣고, 작품 이름으로 온 대사는 첫 인물이다', () => {
    expect(view([say('김유나')])).toEqual(['병실', '유나/기본*'])
    const one: StageSet = { places: [], cast: [{ who: '유나', mood: '기본', image: '/media/y1' }] }
    expect(resolveStage(one, [{ say: '작품 제목', self: true }]).cast.map(c => c.who)).toEqual(['유나'])
    expect(resolveStage(one, [say('행인')]).cast).toEqual([])
    expect(view([{ say: '병동의 밤', self: true }])).toEqual(['병실', '유나/기본*'])
  })
  it('저장할 때 바깥 주소와 이름 없는 그림을 버린다', () => {
    expect(normalizeStage({ places: [{ name: ' 병실 ', image: '/media/a' }, { name: '병실', image: '/media/b' }, { name: '밖', image: 'https://evil.test/a.png' }, { image: '/media/c' }], cast: [{ who: '유나', image: '/media/y' }, { who: '', image: '/media/z' }] }, own))
      .toEqual({ places: [{ name: '병실', image: '/media/a' }], cast: [{ who: '유나', mood: '기본', image: '/media/y' }] })
    expect(normalizeStage({}, own)).toBeNull(); expect(normalizeStage('x', own)).toBeNull()
  })
})
