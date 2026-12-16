import { eq } from 'drizzle-orm'
import { db, users } from '@miro/db'
import { getPersona } from '@/lib/persona'

/** login: 12/17 사용자 — PC 헤더 프로필 상자에 보이는 아이디(가입 이메일 @ 앞, 이메일이 없으면 null). */
export type AccountProfile = { userId: string; name: string; login: string | null; avatarUrl: string | null }

/** The account page and both room menus use the same saved identity. */
export async function accountProfile(user: { id: string; displayName: string | null; email: string | null }): Promise<AccountProfile> {
  const [persona, [profile]] = await Promise.all([
    getPersona(user.id),
    db.select({ avatarUrl: users.avatarUrl }).from(users).where(eq(users.id, user.id)).limit(1),
  ])
  return { userId: user.id, name: persona?.name ?? user.displayName ?? user.email?.split('@')[0] ?? 'me', login: user.email?.split('@')[0] ?? null, avatarUrl: profile?.avatarUrl ?? null }
}
