import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { currentMode } from '@miro/config'
import { getT } from '@/lib/i18n/server'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT()
  return { title: 'MIRO Alpha', description: t('유진에게서 메시지가 왔어요.') }
}

/** 알파는 내비게이션 없이 화면 하나씩. 앱 폭 안에서만 그린다. */
export default function AlphaLayout({ children }: { children: React.ReactNode }) {
  // 12/4 보안: 알파 체험은 MIRO_MODE=alpha 에서만 — 운영에 열려 있어 로그인 없이 게스트 계정(가입 선물·출석·추천 보상)을 끝없이 만들 수 있었다.
  if (currentMode() !== 'alpha') notFound()
  return <div style={{ maxWidth: 'var(--app-w)', margin: '0 auto', minHeight: '100dvh' }}>{children}</div>
}
