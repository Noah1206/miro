import { currentUser } from '@/lib/auth'
import { miroCatalog } from '@/lib/home'
import { LogoMark, Page } from '@/components/ui'
import { MiroGrid } from './grid'
import { PromoBanner } from '@/components/promo-banner'
import { measured } from '@/lib/observe'
import { getT } from '@/lib/i18n/server'

/**
 * 미로 — 앱 밖 연락(문자·전화)이 실제로 켜진 미로 캐릭터만(2026-09-30). 카드 → 상세 → 대화 진입은 홈과 같은 길을 쓴다.
 * 설명 문구로 차이를 말하지 않는다. 대화 뒤에 오는 연락이 차이를 보여준다.
 * 가짜 온라인 표시나 아직 없는 연락을 그리지 않는다.
 */
export default async function Miro() {
  const t = await getT()
  const user = await currentUser()
  const page = await measured('nav.miro_data', () => miroCatalog(user?.id ?? null))

  return (
    <Page immersive wide style={{ paddingBottom: 'calc(var(--nav-h) + var(--space-3))' }}>
      {/* 홈과 같은 높이에 마크가 놓인다 — 탭을 옮겨도 마크가 뛰지 않게. */}
      <header className="sticky-head" data-logo-only style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 40, boxSizing: 'content-box', padding: 'calc(var(--space-2) + env(safe-area-inset-top)) var(--gutter) var(--space-4)' }}>
        <LogoMark size={30} />
        {/* 보이는 제목은 없다 — 탭이 이미 '미로' 다. 제목은 읽어 주는 기기만 듣는다. */}
        <h1 className="sr-only">{t('미로')}</h1>
      </header>

      {/* 미로 캐릭터 배너(2026-09-30 요청) — 홈 배너와 같은 틀, 그림은 빗속 밤거리의 미로 캐릭터 세 명(힉스필드). */}
      {/* 세 사람이 왼쪽 가까이까지 서 있어 폰에서는 글 폭을 40% 로, 좁은 컴퓨터에서는 양옆을 고르게 잘라(70%) 오른쪽 사람이 잘리지 않게. */}
      <PromoBanner art="banner-miro" eyebrow={t('미로 캐릭터')} title={t('저마다의 하루를 사는 캐릭터들')} body={t('성격도 사연도 다른 캐릭터와 대화해 보세요.')}
        textWidth="40%" artX="70%" />
      <MiroGrid key={crypto.randomUUID()} initial={page} />
    </Page>
  )
}
