/**
 * 예전 홈 주소 — 12/24 사용자: 홈은 miroapp.app 으로 끝난다(화면은 (main)/page.tsx). 이미 퍼진 /home 링크·광고·알림은 뒤에 붙은 값(utm·gclid·login…) 그대로 / 로 보낸다.
 * 영구 이동(308)이라 검색엔진이 대표 주소를 / 로 옮긴다. 다만 브라우저가 기억하면 되돌릴 때 / ↔ /home 이 돌므로 no-store
 * (next.config 의 redirects 에는 응답 헤더가 붙지 않아 여기서 한다). POST 는 옮기기 전에 열어 둔 홈에서 누른 서버 액션 — 308 은 본문까지 다시 보낸다.
 */
export function GET(req: Request) {
  return new Response(null, { status: 308, headers: { location: `/${new URL(req.url).search}`, 'cache-control': 'no-store' } })
}
export { GET as POST }
