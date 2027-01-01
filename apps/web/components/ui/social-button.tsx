'use client'
import { useState, type MouseEvent } from 'react'
import { useT } from '@/lib/i18n/client'
import { externalBrowserUrl, oauthWebview, standaloneDisplay } from '@/lib/pwa'
import { Button } from './button'
import styles from './social-button.module.css'

export type SocialProviderId = 'google' | 'kakao' | 'twitter'
export type LoginProvider = { id: SocialProviderId; label: string }

/** Shared social entry for both the login page and login sheet. */
export function SocialButton({ id, label, next, surface }: LoginProvider & { next?: string | null; surface?: 'sheet' | 'side' }) {
  const t = useT()
  const [notice, setNotice] = useState('')
  /**
   * 12/29 구글은 앱 안 브라우저(웹뷰)의 로그인을 막아, 누르면 돌아올 길이 없는 오류 화면에서 끝났다. 웹뷰가 확실하면 구글로 보내지 않고
   * 지금 화면을 외부 브라우저로 연다. 여는 방법이 없는 앱과 열리지 않은 때를 위해 안내와 주소 복사를 함께 보인다.
   * 판정은 누를 때 한다 — 서버 렌더와 브라우저의 첫 그림이 같다. 여는 주소는 지금 위치로만 만든다.
   */
  function leaveWebview(event: MouseEvent) {
    if (id !== 'google' || !oauthWebview(navigator.userAgent, navigator.maxTouchPoints, standaloneDisplay())) return
    event.preventDefault()
    setNotice(t('Google 로그인은 앱 안의 브라우저에서 열 수 없어요. 메뉴에서 Safari 또는 Chrome으로 열기를 선택해 주세요.'))
    const out = externalBrowserUrl(navigator.userAgent, location.href)
    if (out) location.href = out
  }
  async function copyLink() {
    try { await navigator.clipboard.writeText(location.href); setNotice(t('주소를 복사했어요. 브라우저에서 열어 주세요.')) }
    catch { setNotice(t('주소창의 주소를 복사해 브라우저에서 열어 주세요.')) }
  }
  return <>
    <a href={`/api/auth/${id}/start${next ? `?next=${encodeURIComponent(next)}` : ''}`}
      onClick={(event) => { try { navigator.sendBeacon?.(`/api/funnel?e=login_provider_tapped&p=${id}&path=${encodeURIComponent(location.pathname)}`) } catch {}; leaveWebview(event) }}
      data-login-provider={id} className={`${styles.button} ${styles[id]} ${surface ? styles.sheet : ''} ${surface === 'side' ? styles.side : ''}`}>
      <span className={styles.icon}><Icon id={id} /></span>
      <span>{id === 'kakao' && surface !== 'side' ? t('카카오 계정으로 계속하기') : t('{label}로 계속하기', { label: t(label) })}</span>
    </a>
    {notice && <>
      <p role="status" className="t-caption" style={{ margin: 0, textAlign: 'center' }}>{notice}</p>
      <Button type="button" variant="primary" size="sm" full onClick={() => void copyLink()}>{t('현재 주소 복사')}</Button>
    </>}
  </>
}

function Icon({ id }: { id: SocialProviderId }) {
  if (id === 'twitter') return <svg aria-hidden width="18" height="18" viewBox="0 0 24 24"><path fill="currentColor" d="M18.9 2H22l-6.8 7.8L23.2 22h-6.3L12 14.6 5.5 22H2.3l7.9-9L.8 2h6.5l4.5 6.6L18.9 2zm-1.1 18h1.7L6.4 3.9H4.6L17.8 20z"/></svg>
  if (id === 'google') return (
    <svg aria-hidden width="18" height="18" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.6 2.4 30.2 0 24 0 14.6 0 6.5 5.4 2.6 13.3l7.9 6.1C12.4 13.7 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.2 5.5-4.7 7.2l7.6 5.9c4.4-4.1 6.9-10.1 6.9-17.6z"/><path fill="#FBBC05" d="M10.5 28.6A14.5 14.5 0 0 1 9.5 24c0-1.6.3-3.2.8-4.6l-7.9-6.1A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.7l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.3 0-11.6-4.2-13.5-9.9l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg>
  )
  return <svg aria-hidden width="24" height="24" viewBox="0 0 24 24"><circle cx="12" cy="12" r="12" fill="#FEE500"/><path fill="#391B1B" transform="translate(4 4) scale(.667)" d="M12 3C6.5 3 2 6.6 2 11c0 2.8 1.8 5.2 4.6 6.6L5.5 21l4.5-3c.7.1 1.3.1 2 .1 5.5 0 10-3.6 10-8.1S17.5 3 12 3z"/></svg>
}
