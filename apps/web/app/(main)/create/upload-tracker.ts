/**
 * 12/19 올리는 중인 사진·음악·zip 수 — 올리는 도중 저장하면 아직 안 끝난 파일이 빠진 채 화면이 넘어갔다.
 * 편집기는 올리기를 tracked() 로 감싸고, 저장은 uploadsDone() 을 기다린 뒤 폼 값을 모은다.
 */
let active = 0
const waiters: Array<() => void> = []
export async function tracked<T>(upload: Promise<T>): Promise<T> {
  active++
  try { return await upload } finally { if (--active === 0) waiters.splice(0).forEach(done => done()) }
}
export const uploadsPending = () => active > 0
export const uploadsDone = () => (active === 0 ? Promise.resolve() : new Promise<void>(resolve => { waiters.push(resolve) }))
