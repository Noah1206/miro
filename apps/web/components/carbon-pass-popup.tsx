'use client'
import { useEffect, useState } from 'react'
import { Button, ButtonLink } from '@/components/ui'
import { useT } from '@/lib/i18n/client'
import { PopupFrame, POPUP_ARROW, WIDE } from '@/app/(main)/home/event-popup'

/** 작품을 공개로 마친 폼이 무료권을 받았을 때 보내는 신호(create/character-form). */
export const CARBON_PASS_EVENT = 'miro:carbon-pass'
/** 제목 '작품 공개 완료! Carbon 7일 무료'가 그려진 그림(원본 output/event-banner-light/pass-title-*.png). */
const ART = '/events/creator-carbon-pass.webp'
const ART_WIDE = '/events/creator-carbon-pass-wide.webp'

/**
 * 12/28 사용자: 작품을 공개해 Carbon 7일 무료권을 받으면 토스트 대신 팝업으로 알린다 — 홈 이벤트 팝업과 같은 틀(그림 + 버튼 두 줄).
 * 공개를 마치면 폼이 다른 화면으로 넘어가므로 화면 묶음의 틀((main)/layout)에 걸어 두고 신호를 기다린다. 그림을 다 받은 뒤에 띄운다.
 */
export function CarbonPassPopup() {
  const t = useT()
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const show = () => {
      const art = new Image()
      art.onload = art.onerror = () => setOpen(true)
      art.src = matchMedia(WIDE).matches ? ART_WIDE : ART
    }
    window.addEventListener(CARBON_PASS_EVENT, show)
    return () => window.removeEventListener(CARBON_PASS_EVENT, show)
  }, [])
  const close = () => setOpen(false)
  return (
    <PopupFrame open={open} onClose={close} label={t('작품 공개 완료! Carbon 7일 무료')} art={ART} artWide={ART_WIDE}>
      <ButtonLink href="/" variant="primary" full onClick={close}>{t('대화하러 가기')}{POPUP_ARROW}</ButtonLink>
      <Button full onClick={close}>{t('닫기')}</Button>
    </PopupFrame>
  )
}
