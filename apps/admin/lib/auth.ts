import { randomBytes } from 'node:crypto'
import { cookies, headers } from 'next/headers'
import { and, eq, gt, isNull } from 'drizzle-orm'
import { db, adminSessions, adminUsers, verifyPassword } from '@miro/db'
import { can, type AdminPermission, type AdminRole } from '@miro/domain'
import { isRemote } from './remote'

/** 사용자 앱과 다른 쿠키·테이블. 두 인증은 어떤 경로로도 섞이지 않는다. */
const COOKIE = 'miro_admin'

export type Admin = { id: string; email: string; role: AdminRole }

/**
 * 운영자 콘솔 접근은 Vercel Authentication(배포 보호 'all', 10/20)이 막는다 — Vercel 팀 계정으로 로그인된 브라우저만 여기까지 온다.
 * 그래서 ADMIN_TRUST_VERCEL_AUTH=1 이면 콘솔 안에서 이메일·비밀번호를 다시 묻지 않고 운영자(superadmin) 로 본다.
 * 이 플래그는 배포 보호가 켜진 프로젝트에서만 켜야 한다. 꺼져 있으면 예전처럼 쿠키 세션이 필요하다.
 */
async function trustedOperator(): Promise<Admin | null> {
  if (process.env.ADMIN_TRUST_VERCEL_AUTH !== '1') return null
  // 12/4 보안: 콘솔이 이 맥(127.0.0.1:3200)으로 옮겨 온 뒤로는 Vercel 보호가 없다 — 로그인 생략은 주소가 127.0.0.1·localhost 인 요청에만.
  // 다른 Host 로 온 요청(악성 웹페이지가 자기 도메인을 127.0.0.1 로 돌려 부르는 DNS 리바인딩)은 쿠키 로그인이 필요하다. Vercel 배포(VERCEL=1)는 예전 그대로.
  if (isRemote(await headers())) return null
  const rows = await db.select({ id: adminUsers.id, email: adminUsers.email, role: adminUsers.role })
    .from(adminUsers).where(and(eq(adminUsers.role, 'superadmin'), isNull(adminUsers.disabledAt))).orderBy(adminUsers.createdAt).limit(1)
  return rows[0] ?? null
}

export async function currentAdmin(): Promise<Admin | null> {
  const token = (await cookies()).get(COOKIE)?.value
  if (!token) return trustedOperator()
  const rows = await db.select({ id: adminUsers.id, email: adminUsers.email, role: adminUsers.role })
    .from(adminSessions).innerJoin(adminUsers, eq(adminUsers.id, adminSessions.adminId))
    .where(and(eq(adminSessions.token, token), gt(adminSessions.expiresAt, new Date()), isNull(adminUsers.disabledAt)))
    .limit(1)
  return rows[0] ?? null
}

export async function requireAdmin(permission?: AdminPermission): Promise<Admin> {
  const admin = await currentAdmin()
  if (!admin) throw new Error('UNAUTHORIZED')
  // 12/31 휴대폰(외부 주소)에서는 보기만 — 로그인했어도 입금 승인·출금·신고 처리 같은 조치는 맥에서만.
  if (isRemote(await headers())) throw new Error('FORBIDDEN')
  if (permission && !can(admin.role, permission)) throw new Error('FORBIDDEN')
  return admin
}

export async function login(email: string, password: string): Promise<Admin | null> {
  const [a] = await db.select().from(adminUsers).where(and(eq(adminUsers.email, email), isNull(adminUsers.disabledAt))).limit(1)
  if (!a || !verifyPassword(password, a.passwordHash)) return null
  const token = randomBytes(32).toString('hex')
  const expiresAt = new Date(Date.now() + 12 * 3600_000)
  await db.insert(adminSessions).values({ adminId: a.id, token, expiresAt })
  ;(await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', path: '/', expires: expiresAt })
  return { id: a.id, email: a.email, role: a.role }
}

export async function logout() {
  const jar = await cookies(); const token = jar.get(COOKIE)?.value
  if (token) await db.delete(adminSessions).where(eq(adminSessions.token, token))
  jar.delete(COOKIE)
}
