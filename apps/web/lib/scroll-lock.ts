/**
 * 12/4 사용자: 홈 스크롤이 안 된다 — 시트·서랍·팝업이 각자 "열 때 overflow 값을 기억했다가 닫을 때 되돌리기"를 해서,
 * 두 개가 겹쳐 열리고 순서가 엇갈려 닫히면(또는 onClose 가 바뀌어 효과가 다시 돌면) 'hidden' 이 되돌려져 페이지가 잠긴 채 남았다.
 * 잠금을 개수로 센다: 마지막 하나가 풀릴 때만 스크롤을 돌려준다. 반환값을 두 번 불러도 한 번만 센다.
 */
let locks = 0
export function lockScroll(): () => void {
  if (locks++ === 0) document.body.style.overflow = 'hidden'
  let released = false
  return () => {
    if (released) return
    released = true
    if (--locks === 0) document.body.style.overflow = ''
  }
}
