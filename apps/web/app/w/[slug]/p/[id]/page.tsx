import { notFound, redirect } from 'next/navigation'
import { currentUser } from '@/lib/auth'
import { getT } from '@/lib/i18n/server'
import { seatView } from '@/lib/worldchat/participants'
import { WorldFrame } from '../../world-frame'
import { SeatWaiting } from '../../seat-forms'

export const dynamic = 'force-dynamic'

/** 참여자 화면 — 그 종류의 제작자 화면. 수락 전이면 기다리는 안내. */
export default async function SeatPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params
  const user = await currentUser()
  if (!user) redirect(`/login?next=${encodeURIComponent(`/w/${slug}/p/${id}`)}`)
  const v = await seatView(user.id, id)
  if (!v) notFound()
  const t = await getT()
  if (v.status === 'ended') return <SeatWaiting participantId={id} title={v.world.title} text={t('내 캐릭터의 이야기가 끝났어요. 세계는 계속돼요.')} canLeave={false} rejoinHref={`/w/${slug}`} />
  if (v.status !== 'active' || v.lifeEnded) return <SeatWaiting participantId={id} title={v.world.title}
    text={v.lifeEnded ? t('이 플레이어의 삶이 끝났어요.') : v.status === 'pending' ? t('플레이어가 수락하면 {kind}(으)로 들어가요. 수락되면 알림을 보내 드려요.', { kind: v.label }) : t('이 자리는 끝났어요.')} canLeave={v.status === 'pending'} />
  if (!v.bundle) return <SeatWaiting participantId={id} title={v.world.title} text={t('이 역할에는 화면이 없어요')} canLeave />
  return <WorldFrame title={v.world.title} participantId={id} initialState={v.state} ended={false} endReason={null} bundle={v.bundle} assets={v.assets} restartHref={v.kind === 'player' ? `/w/${slug}` : undefined} />
}
