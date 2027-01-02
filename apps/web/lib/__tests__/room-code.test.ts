import { describe, expect, it } from 'vitest'
import { LOCKED_PARTS, ROOM_PARTS } from '@miro/domain'
import { compileRoomCode, hexOf } from '../room-code'
import { PART_CLASS } from '../room-names'

const run = (code: string) => compileRoomCode(code)
const css = (code: string) => run(code).css
/** 규칙이 나가지 않고 까닭이 적힌다. */
const refused = (code: string) => { const r = run(code); expect(r.css, code).toBe(''); expect(r.errors.length, code).toBeGreaterThan(0) }

describe('제작자 코드', () => {
  it('요소 이름을 자리표로 바꾸고 모두 이기게 한다', () => {
    expect(css('.reply { background: rgba(0,0,0,.4); border-radius: 0 }')).toBe('@layer room{{{card}}{background:rgba(0,0,0,.4)!important;border-radius:0!important}}')
    expect(css('.reply p:first-child, .user-message:hover { color: red }')).toContain('{{card}} p:first-child:not([data-lock],[data-lock] *),{{user}}:hover{color:red!important}')
    expect(css('.person:not([data-on]) { filter: brightness(.3) }')).toContain('{{person}}:not([data-on]){')
    expect(css(".room[data-look='밤'] .dialogue { color: #fff }")).toContain('{{room}}:has([data-room-state][data-look="밤"]) {{dialogue}}{')
    expect(css('.input-box::placeholder { color: #999 }')).toContain('{{hint}}{color:#999!important}')
  })
  it('겹쳐 쓴 규칙과 화면 폭 조건을 풀어 준다', () => {
    expect(css('.reply { color: red; &:hover { color: blue } .photo { opacity: .5 } @media (max-width: 600px) { padding: 4px } }'))
      .toBe('@layer room{{{card}}{color:red!important}\n{{card}}:hover{color:blue!important}\n{{card}} {{photo}}{opacity:.5!important}\n@media (max-width: 600px){{{card}}{padding:4px!important}}}')
  })
  it('움직임은 이름을 바꿔 싣고, 움직이는 속성에는 !important 를 붙이지 않는다', () => {
    const out = css('@keyframes rise { from { opacity: 0 } to { opacity: 1 } } .reply { opacity: 0; color: red; animation: rise .4s forwards }')
    expect(out).toContain('@keyframes rc-rise{from{opacity:0}to{opacity:1}}'); expect(out).toContain('animation:rc-rise .4s forwards!important'); expect(out).toContain('{{!card}}{opacity:0}')
  })
  it('변수는 이름을 바꿔 앱의 색 이름을 덮지 못하게 한다', () => {
    const r = run(':root { --color-text-primary: transparent; --main: #112233 } .reply { color: var(--main) } .menu-button { color: var(--main) }')
    expect(r.css).toContain('--rc-color-text-primary:transparent'); expect(r.css).not.toMatch(/[^-]--color/); expect(r.css).toContain('color:var(--rc-main)!important'); expect(r.style.parts).toEqual({ menu: { text: '#112233' } })
  })

  it('잠긴 요소는 어떤 이름으로도 CSS 로 나가지 않는다', () => {
    for (const p of LOCKED_PARTS) for (const body of ['display:none', 'opacity:0', 'visibility:hidden', 'transform:scale(0)', 'position:absolute', 'font-size:0', 'pointer-events:none', 'clip-path:inset(50%)', 'color:transparent;display:none', 'width:0', 'margin-left:-9999px', 'filter:opacity(0)'])
      expect(css(`.${PART_CLASS[p]} { ${body} }`), `${p} ${body}`).toBe('')
    for (const s of ['.header', '.input-box', '.tool-button']) { expect(css(`${s} { display: none }`)).toBe(''); expect(css(`${s} { opacity: 0; height: 0; overflow: hidden }`)).toBe('') }
  })
  it('잠긴 것을 담은 상자의 안쪽이나 옆으로 돌아 들어가지 못한다', () => {
    for (const s of ['.header *', '.header button', '.input-box button', '.input-box > div', '.room *', '.room button', '.reply + div', '.reply ~ *', '.send-button ~ button', ':is(.header, .reply)', ':where(.menu-button)', '.menu-button:hover', '.menu-button::after', 'button', '*', 'body', 'html .header *', '.reply:has(~ .input-box) + *', '#x', '[data-part=menu]', '.reply [data-part]', '.reply.header', ':root *', '.header\\ *'])
      refused(`${s} { display: none }`)
  })
  it('답 카드 안의 신고 창은 태그로도 닿지 않는다', () => {
    for (const s of ['.reply button', '.reply *', '.reply > div > div', '.reply div:first-child', '.reply *::before', '.photo + .reply a']) expect(css(`${s} { display: none }`), s).toContain(':not([data-lock],[data-lock] *)')
  })
  it('잠긴 요소의 색과 크기는 꾸미기 값으로만 바꾼다', () => {
    const r = run('.header { background: #11223380; border-bottom: 1px solid #abc } .menu-button { background: rgba(255,0,0,.5); color: white; border-radius: 12px; width: 44px } .room { background: #000 }')
    expect(r).toEqual({ css: '', errors: [], style: { bg: { color: '#000000' }, parts: { header: { bg: '#11223380', border: '#aabbcc' }, menu: { bg: '#ff000080', text: '#ffffff', radius: 12, box: 44 } } } })
    refused('.header { background: linear-gradient(#fff, #000) }'); refused('@media (min-width: 1px) { .header { background: #fff } }')
  })
  it('작은 버튼은 옆의 잠긴 것을 덮을 수 없다', () => {
    for (const body of ['transform: scale(30)', 'position: absolute', 'margin-left: -400px', 'width: 2000px', 'width: 100vw', 'width: calc(100% + 900px)', 'box-shadow: 0 0 0 9999px #fff', 'outline: 900px solid #fff', 'padding: 80rem', 'z-index: 9', 'animation: x 1s', 'zoom: 20', 'inset: 0', 'scale: 30', 'width: var(--w)', 'border: 999px solid #fff', 'filter: drop-shadow(400px 0 #fff)', 'font-size: 200px'])
      refused(`.send-button { ${body} }`)
    expect(css('.send-button { background: linear-gradient(#f0f, #00f); box-shadow: 0 4px 12px #0008; width: 48px } .send-button:hover { opacity: .8 } .send-button svg { stroke: #fff }')).toContain('{{send}} svg:not([data-lock],[data-lock] *){stroke:#fff!important}')
  })
  it('화면을 덮는 자리와 높은 순서를 막는다', () => {
    for (const body of ['position: fixed', 'position: sticky', 'position: var(--p)', 'z-index: 999', 'z-index: var(--z)', 'z-index: calc(9*9)', 'behavior: url(x)']) refused(`.reply { ${body} }`)
    refused('.reply::before { position: fixed }')
  })
  it('바깥 주소와 글꼴을 막고, 미로에 올린 그림과 글 안의 그림은 받는다', () => {
    for (const v of ['url(https://evil.test/a.png)', 'url("//evil.test/a")', "url('/api/logout')", 'image-set("https://evil.test/a.png" 1x)', 'u\\72l(https://evil.test/a)', 'URL( https://evil.test/a )', 'url(/media/character-images/../../api/x.png)', 'linear-gradient(#fff,#000), url(https://evil.test/b.png)', 'url(data:text/html,x)', '-webkit-image-set(url(https://evil.test/a) 1x)'])
      refused(`.reply { background: ${v} }`)
    refused('@import url(https://fonts.test/a.css);'); refused('@font-face { font-family: x; src: url(https://evil.test/f.woff2) }'); refused('.reply { --x: url(https://evil.test/a.png) }')
    expect(css('.scene { background: url(/media/character-images/a/b.webp) center / cover }')).toContain('url(/media/character-images/a/b.webp)')
    expect(css('.reply { background: url("data:image/svg+xml,%3Csvg%3E") }')).toContain('data:image/svg+xml')
  })
  it('<style> 을 닫고 나올 수 없다', () => {
    for (const code of ['.reply::before { content: "</style><script>alert(1)</script>" }', ".room[data-look='</style><script>'] .reply { color: red }", '@media (x</style><script>) { .reply { color: red } }', '.reply { --a: "</style>" }', '@keyframes </style><b> { from { opacity: 0 } }', '@media (width < 600px) { .reply { color: red } }', '.reply { background: url("data:image/svg+xml,<svg></svg>") }'])
      expect(css(code), code).not.toMatch(/<[/!a-z]/i)
  })
  it('틀린 줄만 빼고 나머지는 살리며, 몇 번째 줄인지 알려 준다', () => {
    const r = run('.reply { color: red }\n.nope { color: red }\n.photo {\n  position: fixed;\n  opacity: .5;\n}')
    expect(r.errors.map(e => e.line)).toEqual([2, 4]); expect(r.css).toContain('{{photo}}{opacity:.5!important}')
    expect(run('.reply { color: red').errors).toHaveLength(1); expect(run('')).toEqual({ css: '', style: {}, errors: [] })
  })
  it('모든 요소에 겹치지 않는 이름이 있다', () => {
    expect(new Set(Object.values(PART_CLASS)).size).toBe(ROOM_PARTS.length)
    for (const p of ROOM_PARTS) expect(run(`.${PART_CLASS[p]} { color: #ffffff }`).errors.filter(e => /없는 이름/.test(e.text)), p).toEqual([])
  })
  it('색을 한 가지 모양으로 읽는다', () => {
    expect(['#abc', '#abcd', 'rgb(1, 2, 3)', 'rgb(1 2 3 / 50%)', 'transparent', 'red', 'linear-gradient(#fff,#000)'].map(hexOf)).toEqual(['#aabbcc', '#aabbccdd', '#010203', '#01020380', '#00000000', null, null])
  })
})
