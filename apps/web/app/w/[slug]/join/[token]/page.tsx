import { notFound, redirect } from 'next/navigation'
import { currentUser } from '@/lib/auth'
import { inviteInfo } from '@/lib/worldchat/participants'
import { JoinForm } from '../../seat-forms'

export const dynamic = 'force-dynamic'

/** 초대 링크 — 무엇으로 들어가는지 보여 주고, 닉네임·한 줄 설정을 받아 수락한다. */
export default async function JoinPage({ params }: { params: Promise<{ slug: string; token: string }> }) {
  const { slug, token } = await params
  const user = await currentUser()
  if (!user) redirect(`/login?next=${encodeURIComponent(`/w/${slug}/join/${token}`)}`)
  const info = await inviteInfo(token)
  if (!info) notFound()
  return <JoinForm mode="invite" token={token} slug={info.world.slug} title={info.world.title} subtitle={info.world.subtitle} ownerName={info.ownerName}
    kinds={[{ kind: info.kind.kind, label: info.kind.label, profileField: info.kind.profileField }]} />
}
