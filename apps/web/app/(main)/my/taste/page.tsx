import { redirect } from 'next/navigation'
import { currentUser, requireUser } from '@/lib/auth'
import { SettingsPage } from '@/components/ui/settings-page'
import { getT } from '@/lib/i18n/server'
import { setTaste, tasteLive, tasteSetting } from '@/lib/taste'
import { TasteSwitch } from './taste-switch'

async function save(on: boolean) {
  'use server'
  const user = await requireUser()
  await setTaste(user.id, on === true)
}
/** 1/1 취향 맞춤은 저절로 된다 — 이 화면은 끄고 싶은 사람을 위한 것(처리방침 8항). */
export default async function TastePage() {
  const user = await currentUser()
  if (!user) redirect('/login?next=/my/taste')
  const [t, { on, child }] = await Promise.all([getT(), tasteSetting(user.id)])
  if (!tasteLive() || child) redirect('/my/settings')
  return <SettingsPage title={t('취향 맞춤')} back="/my/settings"><TasteSwitch initial={on} save={save} /></SettingsPage>
}
