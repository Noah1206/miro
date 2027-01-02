import type { RoomPart, RoomStyle } from '@miro/domain'

/**
 * 1/2 사용자: 방을 코드로 고치고, 요소마다 부르는 이름이 있어야 하고, 그걸 복사해 AI 에게 주면 바로 알아듣게.
 * 여기 적힌 이름이 제작자 코드에서 쓰는 클래스 이름이다. 저장된 코드가 이 이름을 쓰므로 한 번 공개한 이름은 바꾸지 않는다(새 이름만 더한다).
 * 실제 선택자는 대화방의 room-css 가 안다.
 */
export const PART_CLASS = {
  header: 'header', title: 'room-title', back: 'back-button', bgm: 'bgm-button', voice: 'voice-switch', menu: 'menu-button', unveil: 'adult-switch', wallet: 'wallet', side: 'side-menu', notice: 'notice',
  card: 'reply', narration: 'narration', dialogue: 'dialogue', name: 'speaker-name', thought: 'thought', action: 'action', user: 'user-message', userAct: 'user-action', status: 'status', statusTitle: 'status-title', statusBar: 'stat-bar', photo: 'photo', turnBtn: 'reply-button',
  guide: 'play-guide', marker: 'scene-divider', contact: 'incoming-message', typing: 'typing', skip: 'skip-intro', down: 'scroll-down', float: 'float-window', effect: 'weather',
  composer: 'input-box', hint: 'input-hint', tools: 'tool-button', narr: 'action-button', model: 'model-button', slash: 'command-button', chip: 'command-chip', screens: 'screens-button', suggestBtn: 'suggest-button', suggest: 'suggestion', send: 'send-button',
  toast: 'toast', sheet: 'sheet', coach: 'coach',
} as const satisfies Record<RoomPart, string>
/** 표에는 없고 코드로만 고치는 것 — 뒤에 깔리는 장면과 위쪽에 뜨는 화면. */
export const EXTRA_CLASS = ['room', 'scene', 'place', 'person', 'shade', 'top-bar'] as const
export type RoomName = RoomPart | (typeof EXTRA_CLASS)[number]
export const nameOfClass = new Map<string, RoomName>([...Object.entries(PART_CLASS).map(([part, c]) => [c, part as RoomPart] as const), ...EXTRA_CLASS.map(c => [c, c] as const)])

/** 검사기(lib/room-code)를 지난 코드. css 안의 {{이름}} 을 대화방이 실제 선택자로 바꾼다. style 은 잠긴 요소의 색 — 읽히는지 대화방이 한 번 더 본다. */
export type RoomCode = { css: string; style: RoomStyle }
export type CodeError = { line: number; text: string; vars?: Record<string, string> }
