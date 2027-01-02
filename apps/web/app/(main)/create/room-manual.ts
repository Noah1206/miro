import type { UiComponent } from '@miro/db'
import { LOCKED_PARTS, PART_CAN, type RoomLook, type RoomPart, type StageSet } from '@miro/domain'
import { PART_CLASS } from '@/lib/room-names'

/**
 * 1/2 사용자: "내 방에서는 어떻게 코드를 짜야 하는지, 각 컴포넌트를 지칭하는 코드는 뭔지 유저가 복사해서 AI에게 줬을 때 더 잘 먹게".
 * 제작자가 ChatGPT·Claude 에 통째로 붙여 넣는 글 — 이름표와 규칙은 실제 표(PART_CAN·room-names)에서 만들고, 지금 이 작품에 있는 것까지 싣는다.
 * 규칙을 바꾸면 lib/room-code(CSS)·lib/ui-kit(JSX)와 같이 바꾼다. 화면 문구가 아니라 AI 가 읽는 글이라 번역하지 않는다.
 */
const WHAT: Record<RoomPart, string> = {
  header: '맨 위 제목줄(높이 64px)', title: '제목 글자', back: '나가기 버튼', bgm: '음악 버튼', voice: '음성 스위치', menu: '메뉴 버튼(신고·설정)', unveil: '19 스위치', wallet: 'PC 오른쪽 위 잔액과 프로필', side: 'PC 왼쪽 메뉴', notice: '제목줄 아래 안내 띠',
  card: '캐릭터 답 한 덩어리를 담은 카드. 기본 바탕 #1e1e1e, 둥글기 16px, 여백 14px 12px. 장면 배경이 있으면 바탕이 투명',
  narration: '서술 문단', dialogue: '대사 한 줄(<p>). 안에 .speaker-name 이 들어 있다', name: '대사 앞의 이름(<strong>)', thought: '속마음 문단', action: '행동 문단', user: '유저가 보낸 말풍선(오른쪽)', userAct: '유저 말풍선 안의 행동 글(<em>)',
  status: '답 아래 상태창 카드', statusTitle: '상태창 제목 줄(<summary>)', statusBar: '스탯 막대의 바탕', photo: '글 사이 사진(<img>)', turnBtn: '답 아래 작은 버튼들', guide: '첫 화면의 플레이 가이드', marker: '날짜·장소가 바뀔 때의 구분 줄', contact: '먼저 온 연락', typing: '답을 기다리는 점 세 개', skip: '인트로 건너뛰기 버튼', down: '맨 아래로 버튼', float: 'JSX 떠 있는 창의 상자', effect: '비·눈 입자를 담은 칸(입자는 안의 i)',
  composer: '맨 아래 입력창 상자', hint: '입력창의 흐린 안내 글', tools: '입력창 안의 도구 버튼 전부', narr: '행동 쓰기 버튼', model: 'AI 모델과 값을 보여 주는 버튼', slash: '명령어 버튼', chip: '고른 명령어 표시', screens: '화면 버튼', suggestBtn: '추천 답변 버튼', suggest: '추천 답변 카드', send: '보내기 버튼',
  toast: '알림', sheet: '설정 창', coach: '첫 안내',
}
/** 색·테두리처럼 정해진 것만 받는 요소 — 검사기(readGuard)가 읽는 속성 이름으로. */
const PROPS: Partial<Record<string, string>> = { bg: 'background', text: 'color', border: 'border', radius: 'border-radius', size: 'font-size', font: 'font-family', weight: 'font-weight', box: 'width' }
const FIXED: RoomPart[] = ['header', 'composer', 'tools', ...LOCKED_PARTS], SMALL: RoomPart[] = ['title', 'bgm', 'voice', 'hint', 'narr', 'slash', 'chip', 'screens', 'suggestBtn', 'send']
const line = (p: RoomPart) => `.${PART_CLASS[p]} — ${WHAT[p]}`

export const CSS_SAMPLE = `.room { --gold: #ffd9a0; }
.scene { filter: saturate(1.1); }
.person:not([data-on]) { filter: brightness(.35) blur(1px); }
.shade { background: linear-gradient(transparent, rgb(0 0 0 / .9) 60%); }
.reply { background: transparent; animation: rise .5s ease-out; }
.speaker-name { color: var(--gold); letter-spacing: .04em; }
.narration { color: #c9ccd3; }
.user-message { background: rgb(255 255 255 / .14); color: #fff; border-radius: 4px; }
.input-box { background: #0b0d12cc; color: #ffffff; border-radius: 14px; }
.send-button:hover { opacity: .8; }
.room[data-place='병실'] .scene { filter: hue-rotate(-8deg); }
@keyframes rise { from { transform: translateY(8px); } }
@media (max-width: 480px) { .reply { padding: 8px; } }`

export function roomManual({ name, looks, stage, screens, shared, css }: { name: string; looks: readonly RoomLook[]; stage: StageSet; screens: readonly UiComponent[]; shared: string; css: string }): string {
  const jsx = screens.filter(u => u.kind === 'jsx' && u.code.trim()), people = [...new Set(stage.cast.map(c => c.who))]
  const free = (Object.keys(PART_CAN) as RoomPart[]).filter(p => !FIXED.includes(p) && !SMALL.includes(p))
  const named = looks.filter(l => l.when !== 'base' && l.name.trim())
  return `# 미로 대화방 꾸미기 설명서${name ? ` — 작품 "${name}"` : ''}

너는 캐릭터 대화 서비스 '미로'의 대화방을 꾸미는 디자이너이자 개발자다. 이 설명서의 이름과 규칙만 써서 코드를 만들어라. 없는 이름을 지어내면 그 줄은 버려진다.

## 1. 답 형식
- 모양을 바꾸는 것은 CSS 하나로 모아 \`\`\`css 블록 한 개에 쓴다. 지금 코드(7번)가 있으면 고친 전체를 다시 준다.
- 새 화면(상태창, 시계, 선택 창…)이 필요하면 화면 하나마다 \`\`\`jsx 블록 한 개를 쓴다.
- 답을 통째로 복사해 만들기의 코드 칸에 붙여 넣으면 저절로 나뉘어 들어간다고 알려 준다.
- 대화방은 휴대폰(폭 360~430px)에서 가장 많이 본다. 휴대폰에서 먼저 예쁘게 만들고 PC를 맞춘다.

## 2. 방의 구조
\`\`\`
.room                       방 전체
├ .scene                    맨 뒤에 깔리는 배경 상자(화면 전체, 누를 수 없음)
│ ├ .place                  장소 그림(<img>)
│ ├ .person                 서 있는 인물 그림(<img>) 0~3장. 말하는 사람에게 data-on 이 붙는다
│ └ .shade                  글이 읽히게 아래쪽에 까는 어두운 그라데이션
├ .header                   제목줄 > .back-button .room-title .bgm-button .voice-switch .adult-switch .menu-button
├ .notice
├ (대화 칸 — 위아래로 움직인다)
│ ├ .top-bar                JSX '위쪽' 화면들이 모이는 줄. 글을 올려 읽어도 제목줄 아래에 떠 있다
│ ├ .play-guide  .scene-divider
│ ├ .reply                  답 카드 > .narration  .dialogue(안에 .speaker-name)  .thought  .action  .photo  .status(안에 .status-title .stat-bar)  .reply-button
│ ├ .user-message           안에 .user-action
│ ├ .typing  .suggestion  .skip-intro  .scroll-down
│ └ .float-window           JSX '떠 있는 창'
└ .input-box                입력창 > .input-hint  .action-button  .model-button  .command-button  .command-chip  .screens-button  .suggest-button  .send-button
\`\`\`
움직이는 입자는 .weather 안에 있다.

## 3. 이름표
### 마음대로 꾸밀 수 있는 것
.scene .place .person .shade .top-bar — 위 그림 참고
${free.map(line).join('\n')}
### 작은 버튼과 글 — 색·테두리·그림자·글꼴·투명도·크기(64px까지)·여백만. 자리 옮기기(position, margin, transform)와 animation 은 안 된다. 숨기기(display: none)는 된다
${SMALL.map(line).join('\n')}
### 잠긴 것 — 아래 적힌 속성만, 색은 #1a2b3c 나 #1a2b3c80 처럼 한 가지 색만. 숨기거나 옮기거나 :hover 를 붙일 수 없고, 글자가 안 읽히는 색은 저절로 고쳐진다
${FIXED.map(p => `${line(p)} [${PART_CAN[p].flatMap(k => PROPS[k] ?? []).join(', ')}]`).join('\n')}
.room — 방 전체 [--변수, background 한 가지 색]

## 4. CSS 규칙
- 선택자는 위의 이름으로 시작한다. 뒤에 태그나 :hover :active :first-child :nth-child() :not() :has() ::before ::after 를 붙일 수 있다. 예) .reply p:first-child, .photo:hover
- 아이디, 다른 클래스, :is() :where(), html·body 는 쓸 수 없다.
- @media, @supports, @keyframes 와 겹쳐 쓰기(&:hover)를 쓸 수 있다. @import 와 @font-face 는 안 된다.
- 변수는 .room 에 적고 var(--이름) 으로 쓴다.
- position 은 relative 와 absolute 만, z-index 는 -1부터 10까지.
- 글꼴은 sans-serif, serif, monospace 셋. 그림은 url("data:image/svg+xml,…")이나 미로에 올린 /media/… 주소만. 그라데이션은 자유.
- !important 는 적지 않아도 늘 이긴다.
- 유저는 밝은 화면과 어두운 화면 중 하나를 쓴다. 바탕색을 바꾸면 글자색도 같이 정한다.

## 5. 장면에 따라 바꾸기
- .room[data-look='모습 이름'] — 지금 모습이 그것일 때. 기본은 '기본'
- .room[data-place='장소 이름'] — 그 장소일 때
- .room[data-speaker='인물 이름'] — 그 인물이 말할 때
- .room[data-photo] — 장면 사진이 화면을 채우고 있을 때
- .person[data-who='인물 이름'], .person[data-mood='표정'], .person[data-on](말하는 사람), .person:not([data-on])
예시:
\`\`\`css
${CSS_SAMPLE}
\`\`\`

## 6. JSX 화면
- 대화하는 AI 가 답 속에 <StatusCard name='아리아' hp={30} /> 같은 태그를 쓰면 그 화면이 그려진다. 값(props)은 AI 가 장면에 맞게 채운다. 글자, 숫자, true/false, 목록, 객체만 넘어온다.
- 코드 맨 위에 이 설명 주석을 꼭 넣는다. 만들기 화면이 이것을 읽어 설정을 채운다.
\`\`\`jsx
/* @place top
   @when always
   @guide 장소나 시간이 바뀌면 새 값으로 넣는다 */
function SceneBar({ place = '병실', time = '밤 11시', love = 40 }) {
  return (
    <div className="flex items-start justify-between px-3">
      <span className="rounded-full bg-black/55 px-3 py-1.5 text-[13px] text-white">{place} · {time}</span>
      <span className="rounded-full bg-black/55 px-3 py-1.5 text-[13px] text-white">♥ {love}</span>
    </div>
  )
}
\`\`\`
- @place: reply(답 안, 폭 480px까지) · top(제목줄 아래에 늘 떠 있음, 낮게 만든다) · background(방 배경 전체, 바깥 요소를 fixed inset-0 으로, 누를 수 없음) · float(입력창 위 창, 오른쪽 위 44px 은 닫기 자리)
- @when: always(AI 가 알아서) · keyword(유저가 그 말을 했을 때, @keywords 상태창, !폰) · button('화면' 버튼으로)
- 함수 하나. 이름은 영어 대문자로 시작하고 30자 이내. 첫 매개변수를 풀어 쓰고 모든 값에 글자·숫자·목록 기본값을 넣는다.
- React 훅은 import 없이 쓴다. import 는 lucide-react, motion/react, clsx 와 이 작품의 다른 화면만. 네트워크 요청은 안 된다.
- 스타일은 className 에 Tailwind. 바탕색과 글자색을 직접 정한다. 3번의 이름은 JSX 안에서는 쓸 수 없다(서로 다른 문서다).
- 바로 쓰는 함수: sendMessage('글') 유저의 말로 보내기 · fillInput('글') 입력창에 채우기 · showNotification('글') · useUserValue('키', 기본값) 계정에 남는 값 · usePhoto() 지금 장면 사진 주소 · usePhotos() · usePhotoBehind() · t('키')

## 7. 이 작품에 지금 있는 것
- 장소: ${stage.places.map(p => p.name).filter(Boolean).join(', ') || '없음'}
- 인물: ${people.filter(Boolean).map(w => `${w}(${stage.cast.filter(c => c.who === w).map(c => c.mood).join('·')})`).join(', ') || '없음'}
- 모습: ${['기본', ...named.map(l => `${l.name}${l.guide?.trim() ? `(${l.guide.trim()})` : ''}`)].join(', ')}
- JSX 화면: ${jsx.map(u => u.tag ?? u.name).filter(Boolean).join(', ') || '없음'}
${css.trim() ? `\n지금 CSS:\n\`\`\`css\n${css.trim()}\n\`\`\`\n` : ''}${shared.trim() ? `\n공용 코드(모든 화면에서 쓴다):\n\`\`\`js\n${shared.trim()}\n\`\`\`\n` : ''}${jsx.map(u => `\n지금 화면 ${u.tag ?? u.name}:\n\`\`\`jsx\n${u.code.trim()}\n\`\`\`\n`).join('')}
## 8. 내가 바라는 것
`
}

// ── AI 답 나누기 ──
export type Answer = { css: string; screens: Array<Pick<UiComponent, 'code' | 'when' | 'place' | 'guide' | 'keywords'>> }
const LABEL = /^\s*(?:\/\*[\s\S]*?\*\/\s*)?/
/** ```css·```jsx 블록이 든 AI 의 답 → CSS 하나와 화면들. 블록이 없으면 null(그냥 코드를 붙여 넣은 것). */
export function splitAnswer(text: string): Answer | null {
  const blocks = [...text.matchAll(/^[ \t]*```[ \t]*([\w+-]*)[^\n]*\n([\s\S]*?)^[ \t]*```/gm)].map(m => ({ lang: m[1]!.toLowerCase(), code: m[2]!.trim() })).filter(b => b.code)
  const css = blocks.filter(b => b.lang === 'css'), code = blocks.filter(b => /^(jsx|tsx|js|javascript|react)$/.test(b.lang) && /\bfunction\s+[A-Z]|\bconst\s+[A-Z]\w*\s*=/.test(b.code))
  if (!css.length && !code.length) return null
  return {
    css: css.map(b => b.code).join('\n\n'),
    screens: code.map(b => {
      const head = LABEL.exec(b.code)?.[0] ?? '', read = (k: string) => new RegExp(`@${k}\\s+([^\\n@*]+)`).exec(head)?.[1]?.trim()
      const place = (['reply', 'top', 'background', 'float'] as const).find(p => p === read('place')), when = (['always', 'keyword', 'button'] as const).find(w => w === read('when')) ?? 'always', keywords = read('keywords')?.split(',').map(x => x.trim()).filter(Boolean)
      return { code: b.code, when, ...(place && place !== 'reply' ? { place } : {}), ...(read('guide') ? { guide: read('guide')! } : {}), ...(keywords?.length ? { keywords } : {}) }
    }),
  }
}
