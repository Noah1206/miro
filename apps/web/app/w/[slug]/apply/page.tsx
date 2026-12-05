import { notFound, redirect } from 'next/navigation'
import { currentUser } from '@/lib/auth'
import { applyKinds } from '@/lib/worldchat/server'
import { JoinForm } from '../seat-forms'

export const dynamic = 'force-dynamic'

/** 참여자로 들어가기 — 참여자를 허용한 다른 플레이어의 삶에 지원하거나 자동 매칭된다. */
export default async function ApplyPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const user = await currentUser()
  if (!user) redirect(`/login?next=${encodeURIComponent(`/w/${slug}/apply`)}`)
  const data = await applyKinds(slug, user.id)
  if (!data) notFound()
  return <JoinForm mode="apply" slug={data.world.slug} title={data.world.title} subtitle={data.world.subtitle} ownerName={null} kinds={data.kinds} />
}
