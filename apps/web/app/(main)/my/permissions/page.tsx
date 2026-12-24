import { redirect } from 'next/navigation'
import { eq } from 'drizzle-orm'
import { and, isNull, sql } from 'drizzle-orm'
import { db, pushSubscriptions, userSettings } from '@miro/db'
import { feature } from '@miro/config'
import { currentUser, requireUser } from '@/lib/auth'
import { Stagger, StaggerItem } from '@/components/ui'
import { SettingsPage } from '@/components/ui/settings-page'
import { SubmitButton } from '@/components/ui/submit-button'
import { PushSubscribe } from '@/components/push-subscribe'
import { TestPushButton } from './test-push-button'
import { INTL_LOCALE } from '@/lib/i18n'
import { getLanguage, getT } from '@/lib/i18n/server'

async function consent(kind: 'camera' | 'mic' | 'image') {
  'use server'
  const user = await requireUser()
  const col = kind === 'camera' ? { cameraConsentAt: new Date() } : kind === 'mic' ? { micConsentAt: new Date() } : { imageUploadConsentAt: new Date() }
  await db.insert(userSettings).values({ userId: user.id, ...col }).onConflictDoUpdate({ target: userSettings.userId, set: col })
}
export default async function PermissionsPage() {
  const user = await currentUser()
  if (!user) redirect('/login')
  const [s] = await db.select().from(userSettings).where(eq(userSettings.userId, user.id)).limit(1)
  const [t, language] = await Promise.all([getT(), getLanguage()])
  const [devices] = await db.select({ n: sql<number>`count(*)::int` }).from(pushSubscriptions).where(and(eq(pushSubscriptions.userId, user.id), isNull(pushSubscriptions.failedAt)))
  // 마이크·카메라는 전화·영상통화에만 쓰인다 — 그 기능이 닫혀 있으면(운영 베타, 2026-10-01) 묻지도 보이지도 않는다.
  const items = [
    ...(feature('voiceCall') ? [{ kind: 'mic' as const, label: t('마이크'), why: t('음성통화에서 목소리를 전달할 때만 사용합니다.'), at: s?.micConsentAt }] : []),
    ...(feature('videoCall') ? [{ kind: 'camera' as const, label: t('카메라'), why: t('영상통화에서 사용자의 화면을 표시할 때만 사용합니다.'), at: s?.cameraConsentAt }] : []),
    { kind: 'image' as const, label: t('이미지 업로드'), why: t('Face Cast 참고 이미지로만 사용하며, 실존 인물 기반 성적 표현에는 사용하지 않습니다.'), at: s?.imageUploadConsentAt },
  ]
  return (
    <SettingsPage title={t('권한')} back="/my/settings">
      <Stagger className="stack pc-cols" style={{ gap: 10 }}>
        {/* 알림: 캐릭터가 앱 밖에서 먼저 연락하는 길. 이 기기에서 켜고, 켠 기기 전부에 확인용 알림을 보내 볼 수 있다 (2026-09-29). */}
        <StaggerItem>
          <section data-push-section style={{ padding: 18, background: 'var(--color-surface-1)', borderRadius: 'var(--radius-lg)' }}>
            <h2 style={{ fontSize: 16, fontWeight: 450 }}>{t('알림')}</h2>
            <p data-push-devices={devices?.n ?? 0} className="t-caption" style={{ margin: '8px 0 12px', color: 'var(--color-text-secondary)' }}>{t('알림을 켠 기기 · {n}대', { n: devices?.n ?? 0 })}</p>
            <PushSubscribe vapidPublicKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null} name={t('캐릭터')} />
            <TestPushButton />
          </section>
        </StaggerItem>
        {items.map((i) => (
          <StaggerItem key={i.kind}>
            <section style={{ padding: 18, background: 'var(--color-surface-1)', borderRadius: 'var(--radius-lg)' }}>
              <h2 style={{ fontSize: 16, fontWeight: 450 }}>{i.label}</h2>
              <details style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: '8px 0 12px' }}><summary style={{ cursor: 'pointer', padding: '4px 0' }}>{t('사용 목적')}</summary><p style={{ marginTop: 8 }}>{i.why}</p></details>
              {i.at ? <p data-consent={i.kind} className="t-caption" style={{ color: 'var(--color-success)' }}>{t('동의함 · {date}', { date: i.at.toLocaleDateString(INTL_LOCALE[language]) })}</p>
                : <form action={consent.bind(null, i.kind)}><SubmitButton size="sm" variant="secondary">{t('동의')}</SubmitButton></form>}
            </section>
          </StaggerItem>
        ))}
      </Stagger>
    </SettingsPage>
  )
}
