'use client'
import { useId, useState } from 'react'
import { UnveilSwitch } from '@/components/unveil-switch'
import { useUnveilEnable } from '@/components/unveil-unlock'
import { useT } from '@/lib/i18n/client'

export function HomeUnveilToggle({ enabled, signedIn }: { enabled: boolean; signedIn: boolean }) {
  const t = useT()
  const [on, setOn] = useState(enabled)
  const { apply, pending, sheets } = useUnveilEnable({ signedIn, returnTo: '/home?unveil=enable', onChange: setOn })
  const descriptionId = useId()
  return <>
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <span id={descriptionId} className="sr-only">{t('일반과 언베일의 대화·기억은 따로 보관돼요.')}</span>
      <UnveilSwitch label={t('언베일')} accessibleLabel={t('언베일 (성인 모드)')} describedBy={descriptionId}
        checked={on} disabled={pending} onChange={next => apply(next)} intense />
    </span>
    {/* 12/12 시트를 상자 없는 감싸개(display: contents)에 넣는다 — 휴대폰 헤더 규칙(.headerTools > * { height: 24px; scale: 1 })이 시트·어두운 배경에 그대로 걸려,
        성인 인증·정책 시트가 위쪽 24px 회색 띠로만 보였다(인증 안 한 사람이 19 토글을 누르면 아무것도 안 뜨던 버그). */}
    <span style={{ display: 'contents' }}>{sheets}</span>
  </>
}
