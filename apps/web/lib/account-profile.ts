import { eq } from 'drizzle-orm'
import { db, users } from '@miro/db'
import { getPersona } from '@/lib/persona'
import { carbonPassUntil } from '@/lib/usage/creator-reward'

/** login: 가입 이메일 @ 앞(이메일이 없으면 null). 12/17 엔 헤더에 이걸 보였는데, 12/29 부터 헤더·메뉴도 프로필과 같은 닉네임(name)을 쓴다. passUntil: 카본 7일 무료권이 끝나는 시각(헤더 티켓, 없으면 null). */
export type AccountProfile = { userId: string; name: string; login: string | null; avatarUrl: string | null; passUntil: string | null }

/** The account page and both room menus use the same saved identity. */
export async function accountProfile(user: { id: string; displayName: string | null; email: string | null }): Promise<AccountProfile> {
  const [persona, [profile], passUntil] = await Promise.all([
    getPersona(user.id),
    db.select({ avatarUrl: users.avatarUrl }).from(users).where(eq(users.id, user.id)).limit(1),
    carbonPassUntil(user.id).catch(e => { console.error('carbonPassUntil', e); return null }),   // 덤 — 조회가 실패해도 프로필은 떠야 한다
  ])
  return { userId: user.id, name: persona?.name ?? user.displayName ?? user.email?.split('@')[0] ?? 'me', login: user.email?.split('@')[0] ?? null, avatarUrl: profile?.avatarUrl ?? null, passUntil: passUntil?.toISOString() ?? null }
}
