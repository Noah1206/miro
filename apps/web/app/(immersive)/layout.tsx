/** 12/8 라이트 모드: 색 뒤집기 대신 data-light, 그런데 몰입 화면은 사진 위 흰 글자라 늘 어둡게(.stay-dark, globals.css). */
export default function Layout({ children }: { children: React.ReactNode }) {
  return <div data-light className="stay-dark" style={{ display: 'contents' }}>{children}</div>
}
