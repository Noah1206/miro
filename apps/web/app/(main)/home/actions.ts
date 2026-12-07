'use server'
import { cookies } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { requireUser } from '@/lib/auth'
import { setHomeUnveilFor, setUnveilLevelFor, unveilLevelFor, type UnveilLevel } from '@/lib/home-mode'

export async function getUnveilLevel() {
  const user = await requireUser()
  return unveilLevelFor(user.id)
}

export async function setUnveilLevel(level: UnveilLevel) {
  const user = await requireUser()
  return setUnveilLevelFor(user.id, level)
}

export async function setHomeUnveil(enabled: boolean, agreed = false) {
  const user = await requireUser()
  const result = await setHomeUnveilFor(user.id, enabled === true, agreed === true)
  if (!result.ok && result.reason === 'verification') {
    const jar = await cookies()
    jar.set('miro_home_verify', user.id, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 600 })
  }
  if (result.ok) { (await cookies()).delete('miro_home_verify'); revalidatePath('/home'); revalidatePath('/archive') }
  return result
}
