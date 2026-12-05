import { notFound, redirect } from 'next/navigation'
import { currentUser } from '@/lib/auth'
import { poolLinkInfo } from '@/lib/worldchat/participants'
import { JoinForm } from '../../seat-forms'

export const dynamic = 'force-dynamic'

/** 제작자 배치 링크 — 수락하면 이 월드·역할의 배치 인원이 된다(참여를 허용한 플레이어의 삶에 바로 들어갈 수 있다). */
export default async function PickPage({ params }: { params: Promise<{ slug: string; token: string }> }) {
  const { slug, token } = await params
  const user = await currentUser()
  if (!user) redirect(`/login?next=${encodeURIComponent(`/w/${slug}/pick/${token}`)}`)
  const info = await poolLinkInfo(token)
  if (!info) notFound()
  return <JoinForm mode="pick" token={token} slug={info.world.slug} title={info.world.title} subtitle={info.world.subtitle} ownerName={null}
    kinds={[{ kind: info.kind.kind, label: info.kind.label, profileField: info.kind.profileField }]} />
}
