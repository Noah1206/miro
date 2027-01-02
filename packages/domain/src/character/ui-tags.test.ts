import { describe, expect, it } from 'vitest'
import { componentShape, dropUiTags, readLiteral, splitUiTags } from './ui-tags'

const names = new Set(['StatusCard', 'Phone'])
const split = (t: string) => splitUiTags(t, names).map(p => ('text' in p ? p.text : { [p.tag]: p.props }))

describe('답 안의 화면 태그', () => {
  it('글 사이의 태그를 떼어 내고 값을 읽는다', () => {
    expect(split("문이 열렸다.\n<StatusCard name='아리아' hp={30} dead={false} open />\n그녀가 웃었다.")).toEqual(['문이 열렸다.', { StatusCard: { name: '아리아', hp: 30, dead: false, open: true } }, '그녀가 웃었다.'])
    // JSON 이든 JavaScript 모양이든, 안에 > 나 } 가 있어도
    expect(split(`<Phone items={[{id:1, text:'a > b }', tags:["x",],},]} title="그는 \\"응\\" 했다" />`)).toEqual([{ Phone: { items: [{ id: 1, text: 'a > b }', tags: ['x'] }], title: '그는 "응" 했다' } }])
    expect(split('<Phone>안녕\n하세요</Phone> 끝')).toEqual([{ Phone: { children: '안녕\n하세요' } }, '끝'])
    expect(split('<StatusCard hp=30 name=아리아 /><StatusCard />')).toEqual([{ StatusCard: { hp: 30, name: '아리아' } }, { StatusCard: {} }])
  })
  it('함수·계산식·변수는 빼고(기본값으로), 모르는 태그와 부등호는 글 그대로', () => {
    expect(split('<StatusCard hp={10 + 5} on={() => alert(1)} name={user.name} lv={2} {...rest} />')).toEqual([{ StatusCard: { lv: 2 } }])
    expect(split('<Other a={1} /> 체력 < 30 <3')).toEqual(['<Other a={1} /> 체력 < 30 <3'])
    expect(splitUiTags('<StatusCard />', new Set())).toEqual([{ text: '<StatusCard />' }])
    const evil = splitUiTags('<StatusCard a={{"__proto__":{"x":1},"b":2}} __proto__={{x:1}} />', names)[0] as { props: Record<string, unknown> }
    expect(evil.props.a).toEqual({ b: 2 })
    expect(({} as { x?: number }).x).toBeUndefined()
  })
  it('쓰는 중인 태그는 어느 글자에서 끊겨도 보이지 않는다', () => {
    const full = `그녀가 폰을 들었다.\n<Phone title='읽지 않은 메시지' items={[{text:'어디야?'}]} />`
    for (let n = full.indexOf('<') + 1; n < full.length; n++) expect(split(full.slice(0, n)), full.slice(0, n)).toEqual(['그녀가 폰을 들었다.'])
    expect(split(full)).toHaveLength(2)
    expect(dropUiTags(`${full}\n끝.`, names)).toBe('그녀가 폰을 들었다.\n끝.')
  })
  it('값 읽기', () => {
    expect(readLiteral('{a:-1.5, "b":[true,null], 체력: 1_000,}', 0)?.value).toEqual({ a: -1.5, b: [true, null], 체력: 1000 })
    for (const bad of ['foo', 'foo()', '1+', '{a:b}', '[1 2]', "'안 닫힘", '`${x}`', '{...a}']) expect(readLiteral(bad, 0)?.end === bad.length && readLiteral(bad, 0), bad).toBeFalsy()
    expect(readLiteral('['.repeat(5000), 0)).toBeNull()
  })
})

describe('코드에서 이름과 값 찾기', () => {
  it('함수 하나로 쓴 컴포넌트', () => {
    expect(componentShape("import { Heart } from 'lucide-react'\n\nfunction StatusCard({ name = 'Aria', level = 1, items = ['Potion'], open = false, onClose = () => {}, max = Math.max(1, 2), plain, ...rest }) {\n  return <div/> }")).toEqual({ tag: 'StatusCard', props: [
      { name: 'name', type: 'string', def: "'Aria'" }, { name: 'level', type: 'number', def: '1' }, { name: 'items', type: 'list', def: "['Potion']" }, { name: 'open', type: 'boolean', def: 'false' },
      { name: 'onClose', type: '', def: '' }, { name: 'max', type: '', def: '' }, { name: 'plain', type: '', def: '' }] })
  })
  it('export default·화살표·타입·주석', () => {
    expect(componentShape('const Row = ({ a = 1 }) => null\nexport default function App({ hp = 3 /* 체력 */, // 줄\n mp: mana = 2 }: { hp?: number; mp?: number }) {}')).toEqual({ tag: 'App', props: [{ name: 'hp', type: 'number', def: '3' }, { name: 'mp', type: 'number', def: '2' }] })
    expect(componentShape('const Card: React.FC<P> = ({ t = "x" }) => <p>{t}</p>\nexport default Card;')).toEqual({ tag: 'Card', props: [{ name: 't', type: 'string', def: '"x"' }] })
    expect(componentShape('const MAX = (1)\nfunction Hud(props) { return null }')).toEqual({ tag: 'Hud', props: [] })
    expect(componentShape('const x = 1')).toBeNull()
  })
})
