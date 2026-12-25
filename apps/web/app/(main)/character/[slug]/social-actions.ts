'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { eq } from 'drizzle-orm'
import { characters, db } from '@miro/db'
import { currentUser } from '@/lib/auth'
import { msg } from '@/lib/i18n'
import { addComment, removeComment, toggleBookmark, toggleCommentLike } from '@/lib/social'
import { asForm } from '@/lib/form-input'

async function characterIdOf(slug: string): Promise<string | null> {
  if (typeof slug !== 'string') return null
  const [c] = await db.select({ id: characters.id }).from(characters).where(eq(characters.slug, slug)).limit(1)
  return c?.id ?? null
}

/** 비로그인 사용자는 로그인으로 보내되, 보던 캐릭터로 돌아오게 한다 (E-48). */
function loginThenBack(slug: string): never {
  redirect(`/login?next=${encodeURIComponent(`/character/${slug}`)}`)
}

export async function postComment(slug: string, form: FormData): Promise<void> {
  form = asForm(form)
  const user = await currentUser()
  if (!user) loginThenBack(slug)
  // 12/25 볼 수 있는 작품에만 — 주소 이름만 맞으면 삭제했거나 비공개인 작품에도 댓글이 저장됐다. 작품 id 로 연 화면에서도 찾는다.
  const { getCharacterByKey } = await import('@/lib/characters')
  const c = await getCharacterByKey(slug, user.id)
  if (!c) return
  const parentId = String(form.get('parentId') ?? '') || null
  await addComment(c.id, user.id, String(form.get('body') ?? ''), parentId)
  revalidatePath(`/character/${slug}`)
  revalidatePath(`/character/${slug}/comments`)
}

export async function likeComment(slug: string, commentId: string): Promise<void> {
  const user = await currentUser()
  if (!user) loginThenBack(slug)
  await toggleCommentLike(commentId, user.id)
  revalidatePath(`/character/${slug}`)
  revalidatePath(`/character/${slug}/comments`)
}

export async function deleteComment(slug: string, commentId: string): Promise<void> {
  const user = await currentUser()
  if (!user) loginThenBack(slug)
  await removeComment(commentId, user.id)
  revalidatePath(`/character/${slug}`)
  revalidatePath(`/character/${slug}/comments`)
}

export async function bookmark(slug: string): Promise<void> {
  const user = await currentUser()
  if (!user) loginThenBack(slug)
  const id = await characterIdOf(slug)
  if (!id) return
  await toggleBookmark(id, user.id)
  revalidatePath(`/character/${slug}`)
}

export async function likeCharacter(key: string, liked: boolean) {
  const user = await currentUser()
  if (!user) loginThenBack(key)
  const { getCharacterByKey } = await import('@/lib/characters')
  const character = await getCharacterByKey(key, user.id)
  if (!character) throw new Error(msg('캐릭터를 찾을 수 없습니다.'))
  const { setCharacterLiked } = await import('@/lib/social')
  const state = await setCharacterLiked(character.id, user.id, liked)
  revalidatePath(`/character/${key}`)
  return state
}
