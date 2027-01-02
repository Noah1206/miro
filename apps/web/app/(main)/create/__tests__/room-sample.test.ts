import { describe, expect, it } from 'vitest'
import { componentShape, resolveRoom, type RoomLook, type RoomMoment, type RoomScreen } from '@miro/domain'
import { sampleCalls, sceneAt, SAMPLE_SCENES, type SampleTag } from '../room-sample'
import { UI_BACKGROUND_SAMPLE, UI_FLOAT_SAMPLE, UI_SAMPLE } from '../ui-guide'

const tag = (code: string, when: SampleTag['when'] = 'always', keywords: string[] = []): SampleTag => ({ ...componentShape(code)!, when, keywords })
const tags = [tag(UI_SAMPLE), tag(UI_BACKGROUND_SAMPLE), tag(UI_FLOAT_SAMPLE)], screens: RoomScreen[] = [{ tag: 'StatusCard', place: 'reply' }, { tag: 'RainScene', place: 'background' }, { tag: 'ChoiceBox', place: 'float' }]
const looks: RoomLook[] = [{ name: '밤', when: 'ai', style: { bg: { color: '#000022' } } }, { name: '위험', when: 'cond', conds: [{ on: 'value', tag: 'StatusCard', prop: 'hp', op: '<=', to: '30' }], style: { bg: { color: '#330000' } } }]

describe('디자인 시험용 예시 대화', () => {
  it('장면을 넘기면 값·배경·모습·창이 모두 한 번씩 바뀐다', () => {
    const at = (n: number) => resolveRoom(screens, looks, Array.from({ length: n + 1 }, (_, i) => i).flatMap((i): RoomMoment[] => [...(i ? [{ user: true, text: '', calls: [] }] : []), { user: false, text: '', calls: sampleCalls(sceneAt(i), '', '하윤', tags, screens, ['밤']) }]), {})
    expect(at(0).values.StatusCard).toEqual({ name: '하윤', hp: 80 }); expect(at(0).background).toEqual({ tag: 'RainScene', props: { level: 2 } }); expect(at(0).floats).toEqual([])
    expect(at(1).values.StatusCard).toMatchObject({ hp: 16 }); expect(at(1).style.bg?.color).toBe('#330000'); expect(at(1).floats.map(f => f.tag)).toEqual(['ChoiceBox'])
    expect(at(2).style.bg?.color).toBe('#000022'); expect(at(2).background?.props).toEqual({ level: 0 })
    expect(at(3).style.bg).toBeUndefined(); expect(at(3).background?.props).toEqual({ level: 0 })
  })
  it('키워드 화면은 그 말을 했을 때만, 조건·버튼 화면은 부르지 않는다', () => {
    const phone = tag('function Phone({ n = 3 }) { return null }', 'keyword', ['!폰'])
    expect(sampleCalls(1, '나 !폰 볼래', 'a', [phone], [], [])).toEqual([{ tag: 'Phone', props: { n: 1 } }])
    expect(sampleCalls(1, '안녕', 'a', [phone, { ...phone, when: 'cond' }, { ...phone, when: 'button' }], [], [])).toEqual([])
  })
  it('끝까지 가면 인트로를 빼고 다시 돈다', () => { expect([0, 1, 2, 3, 4, 5, 6, 7].map(sceneAt)).toEqual([0, 1, 2, 3, 1, 2, 3, 1]); expect(SAMPLE_SCENES).toHaveLength(4) })
})
