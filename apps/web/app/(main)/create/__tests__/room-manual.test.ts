import { describe, expect, it } from 'vitest'
import { componentShape } from '@miro/domain'
import { compileRoomCode } from '@/lib/room-code'
import { EXTRA_CLASS, PART_CLASS } from '@/lib/room-names'
import { CSS_SAMPLE, roomManual, splitAnswer } from '../room-manual'

const manual = roomManual({ name: '병동의 밤', looks: [{ name: '기본', when: 'base', style: {} }, { name: '위험', when: 'ai', style: {}, guide: '싸움이 나면' }], stage: { places: [{ name: '병실', image: '/a' }], cast: [{ who: '유나', mood: '웃음', image: '/b' }] },
  screens: [{ name: '', kind: 'jsx', tag: 'HpBar', code: 'function HpBar() { return null }' }], shared: '', css: '.reply { color: red }' })

describe('AI에게 줄 설명서', () => {
  it('모든 요소의 이름과 이 작품에 있는 것을 싣는다', () => {
    for (const c of [...Object.values(PART_CLASS), ...EXTRA_CLASS]) expect(manual, c).toContain(`.${c}`)
    for (const x of ['병실', '유나(웃음)', '위험(싸움이 나면)', 'HpBar', '.reply { color: red }']) expect(manual).toContain(x)
  })
  it('설명서의 예시는 검사기를 그대로 지난다', () => {
    expect(compileRoomCode(CSS_SAMPLE).errors).toEqual([])
    const jsx = splitAnswer(manual.slice(manual.indexOf('## 6'), manual.indexOf('## 7')))!.screens
    expect(jsx).toMatchObject([{ place: 'top', when: 'always', guide: '장소나 시간이 바뀌면 새 값으로 넣는다' }]); expect(componentShape(jsx[0]!.code)).toMatchObject({ tag: 'SceneBar', props: [{ name: 'place' }, { name: 'time' }, { name: 'love' }] })
  })
  it('AI의 답을 CSS와 화면으로 나누고, 그냥 코드는 건드리지 않는다', () => {
    const got = splitAnswer('좋아요!\n```css\n.reply { color: red }\n```\n설명…\n```jsx\n/* @place float @when keyword\n @keywords 지도, !맵 */\nfunction Map() { return null }\n```\n```bash\nls\n```')!
    expect(got.css).toBe('.reply { color: red }'); expect(got.screens).toEqual([{ code: expect.stringContaining('function Map'), when: 'keyword', place: 'float', keywords: ['지도', '!맵'] }])
    expect(splitAnswer('.reply { color: red }')).toBeNull()
  })
})
