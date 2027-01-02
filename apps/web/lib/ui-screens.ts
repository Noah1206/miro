import type { UiComponent } from '@miro/db'
import { LOOK_TAG, normalizeLook, type RoomLook, type RoomScreen } from '@miro/domain'
import { isOwnImageUrl } from '@/lib/storage/own-url'

/** 대화방 '화면' 버튼으로 여는 것 — HTML·사이트와, '버튼으로 열기'로 둔 JSX. JSX 코드는 싣지 않는다(변환해 둔 UiKit 에서 이름으로 찾는다). */
export type ScreenButton = { name: string; kind: 'html' | 'site'; code: string } | { name: string; kind: 'jsx'; tag: string }
export function screenButtons(list: readonly UiComponent[] | null | undefined): ScreenButton[] {
  return (list ?? []).flatMap((u): ScreenButton[] => u.kind === 'html' || u.kind === 'site' ? [{ name: u.name, kind: u.kind, code: u.code }] : u.kind === 'jsx' && u.tag && (u.when ?? 'button') === 'button' ? [{ name: u.name, kind: 'jsx', tag: u.tag }] : [])
}

/** 저장된 대화방 모습들 — 저장할 때와 읽을 때 모두 여기서 거른다(색은 #rrggbb, 사진은 우리 저장소만). 기본 모습은 맨 앞 하나, 같은 이름은 먼저 것만. */
export function parseLooks(code: string | null | undefined): RoomLook[] {
  let raw: unknown
  try { raw = JSON.parse(code || '[]') } catch { return [] }
  const seen = new Set<string>()
  return (Array.isArray(raw) ? raw : []).slice(0, 12).flatMap(r => {
    const look = normalizeLook(r, isOwnImageUrl), key = look?.when === 'base' ? ' base' : look?.name ?? ''
    if (!look || seen.has(key)) return []
    seen.add(key)
    return [look]
  })
}

/** 대화방이 그릴 것을 정하는 데 필요한 것 — 코드는 빼고. 화면도 모습도 없는 작품은 null. */
export type RoomSetup = { names: string[]; screens: RoomScreen[]; looks: RoomLook[]; /** 상황 사진을 쓰는 화면이 있다 — 없는데 '화면에 맡기기'면 사진이 사라지므로 글 사이에 그대로 보인다. */ usesPhoto: boolean }
export function roomSetup(list: readonly UiComponent[] | null | undefined): RoomSetup | null {
  const jsx = (list ?? []).filter(u => u.kind === 'jsx' && u.tag), looks = parseLooks(list?.find(u => u.kind === 'looks')?.code)
  if (!jsx.length && !looks.length) return null
  return { names: [...new Set([...jsx.map(u => u.tag!), LOOK_TAG])], looks, screens: jsx.map(u => ({ tag: u.tag!, place: u.place ?? 'reply', ...(u.when === 'cond' && u.conds?.length ? { conds: u.conds } : {}), ...(u.pin ? { pin: true } : {}) })), usesPhoto: (list ?? []).some(u => (u.kind === 'jsx' || u.kind === 'shared') && /\busePhotos?\b|\bstate\.photos?\b/.test(u.code)) }
}
