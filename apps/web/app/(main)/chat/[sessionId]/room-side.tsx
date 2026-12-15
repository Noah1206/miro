'use client'
import { useSearchParams } from 'next/navigation'
import { TransitionLink } from '@/components/ui'
import { MenuIcon, type IconName } from '@/components/room-menu'
import { useT } from '@/lib/i18n/client'
import styles from '@/components/chat-side.module.css'

/**
 * 12/8 사용자(에덴처럼): ☰ 안에 숨어 있던 방 메뉴를 PC 왼쪽에 늘 펼쳐 둔다.
 * 같은 화면을 연다 — 페이지는 링크, 방 안 설정(페르소나·모델…)은 ☰ 와 같은 ?menu= 주소(room-menu.tsx 가 그 화면을 그린다).
 */
export function RoomSide({ sessionId, characterHref, messengerHref, hasModels }: { sessionId: string; characterHref?: string; messengerHref?: string; hasModels: boolean }) {
  const t = useT()
  const menu = useSearchParams().get('menu')
  const open = (screen: string) => { const u = new URL(window.location.href); u.searchParams.set('menu', screen); window.history.pushState(null, '', u) }
  const link = (href: string, icon: IconName, label: string) => <TransitionLink href={href} className={styles.row}><MenuIcon name={icon} /><span>{label}</span></TransitionLink>
  const btn = (screen: string, icon: IconName, label: string) => <button type="button" className={styles.row} aria-current={menu === screen || undefined} onClick={() => open(screen)}><MenuIcon name={icon} /><span>{label}</span></button>
  return (
    <nav className={styles.menu} aria-label={t('채팅방 메뉴')} data-room-side>
      {characterHref && link(characterHref, 'character', t('작품 정보'))}
      <p className={styles.group}>{t('대화 설정')}</p>
      {btn('persona', 'persona', t('페르소나'))}
      {btn('voice', 'voice', t('보이스 캐스팅'))}
      <p className={styles.group}>{t('AI 응답')}</p>
      {btn('model', 'model', t('AI 모델'))}
      {hasModels && btn('length', 'length', t('출력량 설정'))}
      {btn('pace', 'pace', t('전개 설정'))}
      <p className={styles.group}>{t('기억')}</p>
      {link(`/chat/${sessionId}/memory`, 'memory', t('기억 노트'))}
      {link(`/chat/${sessionId}/note`, 'note', t('유저노트'))}
      <p className={styles.group}>{t('채팅')}</p>
      {btn('display', 'display', t('화면 설정'))}
      {link(`/chat/${sessionId}/novel`, 'download', t('웹소설로 만들기'))}
      {link(`/chat/${sessionId}/webtoon`, 'webtoon', t('웹툰으로 보기'))}
      {messengerHref && link(messengerHref, 'message', t('메시지 창으로 이동'))}
      {/* 12/8 사용자: 나가기는 올리면 은은한 빨강(나가는 느낌, 튀지 않게). */}
      <TransitionLink href="/archive" className={`${styles.row} ${styles.exit}`}><MenuIcon name="exit" /><span>{t('대화방 나가기')}</span></TransitionLink>
    </nav>
  )
}
