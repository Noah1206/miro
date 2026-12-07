/** 12/8 사용자: 라이트 모드를 색 뒤집기 대신 진짜 라이트 색으로 — 뿌리에 data-light(globals.css 의 라이트 토큰이 켜진다). 배치엔 영향 없게 display: contents. */
export default function Layout({ children }: { children: React.ReactNode }) {
  return <div data-light style={{ display: 'contents' }}>{children}</div>
}
