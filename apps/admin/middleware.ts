import { NextResponse, type NextRequest } from 'next/server'
import { isRemote, openRemotely } from './lib/remote'

/** 외부(admin.miroapp.app)에서는 통계 화면과 로그인만 — 나머지 주소는 리텐션으로 보낸다(화면이 아니면 404). */
export function middleware(req: NextRequest) {
  if (!isRemote(req.headers) || openRemotely(req.nextUrl.pathname)) return NextResponse.next()
  if (req.method !== 'GET' || req.nextUrl.pathname.startsWith('/api')) return new NextResponse(null, { status: 404 })
  // 들어온 주소로 돌려보낸다 — nextUrl 은 터널 뒤에서 127.0.0.1 이고, 상대 주소는 Next 가 500 을 낸다.
  return NextResponse.redirect(`${req.headers.get('cf-ray') ? 'https' : 'http'}://${req.headers.get('host')}/retention`)
}
export const config = { matcher: ['/((?!_next/static|favicon.ico).*)'] }
