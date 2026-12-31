import { NextResponse, type NextRequest } from 'next/server'
import { isRemote, openRemotely } from './lib/remote'

/** 외부(admin.miroapp.app)에서는 통계 화면과 로그인만 — 나머지 주소는 리텐션으로 보낸다(화면이 아니면 404). */
export function middleware(req: NextRequest) {
  if (!isRemote(req.headers) || openRemotely(req.nextUrl.pathname)) return NextResponse.next()
  if (req.method !== 'GET' || req.nextUrl.pathname.startsWith('/api')) return new NextResponse(null, { status: 404 })
  return new NextResponse(null, { status: 307, headers: { location: '/retention' } })   // 상대 주소 — 터널 뒤에서 127.0.0.1 로 보내지 않게
}
export const config = { matcher: ['/((?!_next/static|favicon.ico).*)'] }
