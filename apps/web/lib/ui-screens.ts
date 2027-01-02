import type { UiComponent } from '@miro/db'

/** 대화방 '화면' 버튼으로 여는 것 — HTML·사이트와, '버튼으로 열기'로 둔 JSX. JSX 코드는 싣지 않는다(변환해 둔 UiKit 에서 이름으로 찾는다). */
export type ScreenButton = { name: string; kind: 'html' | 'site'; code: string } | { name: string; kind: 'jsx'; tag: string }
export function screenButtons(list: readonly UiComponent[] | null | undefined): ScreenButton[] {
  return (list ?? []).flatMap((u): ScreenButton[] => u.kind === 'html' || u.kind === 'site' ? [{ name: u.name, kind: u.kind, code: u.code }] : u.kind === 'jsx' && u.tag && (u.when ?? 'button') === 'button' ? [{ name: u.name, kind: 'jsx', tag: u.tag }] : [])
}
