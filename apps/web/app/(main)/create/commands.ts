'use server'
import { and, desc, eq, ilike, isNull, or, sql } from 'drizzle-orm'
import { db, commandBook, users, type CharacterCommand } from '@miro/db'
import { requireUser } from '@/lib/auth'
import { takeUserQuota } from '@/lib/usage/user-quota'
import { isMinor } from '@/lib/payments/minor'
import { isUnveilCommand, parseCommands } from './parse'
import { isUuid } from '@/lib/uuid'

export type LibraryCommand = CharacterCommand & { id: string; uses: number; mine: boolean; owner: string | null }

/** 명령어 라이브러리(10/19) — 공개된 것 전부와 내 것. 이름·설명으로 거르고 많이 쓰인 순. */
export async function searchCommands(query: string): Promise<LibraryCommand[]> {
  const user = await requireUser()
  const q = (typeof query === 'string' ? query : '').trim().slice(0, 40).replace(/[%_\\]/g, ch => `\\${ch}`)
  const rows = await db.select({ id: commandBook.id, name: commandBook.name, hint: commandBook.hint, prompt: commandBook.prompt, uses: commandBook.uses, ownerId: commandBook.ownerId, owner: users.displayName })
    .from(commandBook).leftJoin(users, eq(users.id, commandBook.ownerId))
    .where(and(isNull(commandBook.deletedAt), or(eq(commandBook.isPublic, true), eq(commandBook.ownerId, user.id)),
      ...(q ? [or(ilike(commandBook.name, `%${q}%`), ilike(commandBook.hint, `%${q}%`))] : [])))
    .orderBy(desc(commandBook.uses), desc(commandBook.createdAt)).limit(60)
  // 11/20 성인 인증 전에는 언베일 전용 명령어를 라이브러리에 보이지 않는다(붙여도 저장 때 빠진다).
  const minor = await isMinor(user.id)
  return rows.filter(r => !minor || !isUnveilCommand(r)).map(r => ({ id: r.id, sourceId: r.id, name: r.name, hint: r.hint, prompt: r.prompt, uses: r.uses, mine: r.ownerId === user.id, owner: r.owner }))
}

/** 새 명령어를 라이브러리에 넣는다. 공개면 누구나 자기 캐릭터에 붙일 수 있다. 돌려준 복사본을 캐릭터에 붙인다. */
export async function saveCommand(input: { name: string; hint: string; prompt: string; isPublic: boolean }): Promise<CharacterCommand> {
  const user = await requireUser()
  const [cmd] = parseCommands(JSON.stringify([input]))
  if (!cmd) throw new Error('COMMAND_INVALID')
  if (isUnveilCommand(cmd) && await isMinor(user.id)) cmd.hint = cmd.hint.replace(/^\[언베일\]\s*/, '')
  const [row] = await db.insert(commandBook).values({ ownerId: user.id, name: cmd.name, hint: cmd.hint, prompt: cmd.prompt, isPublic: input.isPublic === true }).returning({ id: commandBook.id })
  return { ...cmd, sourceId: row!.id }
}

/** 라이브러리에서 가져다 붙였다 — 정렬용 횟수만 올린다. */
export async function markCommandUsed(id: string): Promise<void> {
  const user = await requireUser()
  if (!isUuid(id)) return
  if (!(await takeUserQuota(user.id, 'command_used', [{ ms: 86_400_000, max: 100 }]))) return   // 12/4 보안: 반복 호출로 라이브러리 순위를 올리지 못하게
  await db.update(commandBook).set({ uses: sql`${commandBook.uses} + 1` }).where(eq(commandBook.id, id))
}

/** 내가 올린 명령어를 라이브러리에서 내린다. 이미 붙인 캐릭터의 복사본은 그대로다. */
export async function removeCommand(id: string): Promise<void> {
  const user = await requireUser()
  if (!isUuid(id)) return
  await db.update(commandBook).set({ deletedAt: new Date() }).where(and(eq(commandBook.id, id), eq(commandBook.ownerId, user.id)))
}
