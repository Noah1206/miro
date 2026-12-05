import { notFound, redirect } from 'next/navigation'
import { eq } from 'drizzle-orm'
import { db, wcLives, wcVersions } from '@miro/db'
import { currentUser } from '@/lib/auth'
import { lifeView } from '@/lib/worldchat/server'
import { WorldFrame } from './world-frame'

export const dynamic = 'force-dynamic'

/** 월드챗 한 월드 — 화면 전체를 제작자 페이지(iframe)가 쓴다. */
export default async function WorldPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const user = await currentUser()
  if (!user) redirect(`/login?next=${encodeURIComponent(`/w/${slug}`)}`)
  const view = await lifeView(user.id, slug)
  if (!view) notFound()
  const [life] = await db.select({ versionId: wcLives.versionId }).from(wcLives).where(eq(wcLives.id, view.lifeId))
  const [ver] = await db.select({ bundles: wcVersions.bundles }).from(wcVersions).where(eq(wcVersions.id, life!.versionId))
  const bundle = ver?.bundles.player
  if (!bundle) notFound()
  return <WorldFrame title={view.world.title} lifeId={view.lifeId} initialState={view.state} ended={view.status === 'ended'} endReason={view.endReason} bundle={bundle} assets={view.assets} hasJoinKinds={view.hasJoinKinds} />
}
