export type InstallPlatform = 'ios' | 'android' | 'desktop'

export function installPlatform(userAgent: string, maxTouchPoints = 0): InstallPlatform {
  if (/iPhone|iPad|iPod/i.test(userAgent) || /Macintosh/i.test(userAgent) && maxTouchPoints > 1) return 'ios'
  return /Android/i.test(userAgent) ? 'android' : 'desktop'
}

export function embeddedBrowser(userAgent: string): boolean {
  return /KAKAOTALK|Instagram|FBAN|FBAV|NAVER|Line\//i.test(userAgent)
}

/**
 * 12/29 구글은 앱 안 브라우저(웹뷰)의 로그인을 막는다(403 disallowed_useragent) — 메신저·SNS 안에서 연 화면에서 구글 로그인을
 * 누르면 돌아올 길이 없는 오류 화면에서 끝났다. 웹뷰가 확실할 때만 참이다: 위의 앱 표식, 안드로이드 WebView 의 '; wv)',
 * iOS 인데 Safari 표식이 없는 WebKit. 데스크톱, 홈 화면에 설치한 앱(iOS 는 UA 에 Safari 가 없다), UA 가 일반 브라우저와 같은
 * 앱 안 브라우저(구글 로그인이 된다)는 거짓. 포털 앱 표식이 있으면 어느 규칙으로도 보지 않는다 — 자체 브라우저라 구글 로그인이 된다고
 * 알려져 있고 막히는지 확인하지 못했다. 안드로이드에서는 그 UA 에도 '; wv)' 가 있어, 앱 표식에서만 빼면 되던 로그인을 밖으로 튕겨 냈다.
 */
export function oauthWebview(userAgent: string, maxTouchPoints = 0, standalone = false): boolean {
  const platform = installPlatform(userAgent, maxTouchPoints)
  if (standalone || platform === 'desktop' || /NAVER/i.test(userAgent)) return false
  return embeddedBrowser(userAgent)
    || (platform === 'android' ? /; wv\)/.test(userAgent) : !/Safari\//.test(userAgent))
}

/** 웹뷰에서 이 주소를 외부 브라우저로 여는 주소. 여는 방법이 확인된 것만 — 그 밖(iOS 의 다른 앱)은 null 이고, 화면은 안내와 주소 복사를 보인다. */
export function externalBrowserUrl(userAgent: string, href: string): string | null {
  if (/KAKAOTALK/i.test(userAgent)) return `kakaotalk://web/openExternal?url=${encodeURIComponent(href)}`
  const at = new URL(href)
  if (/Line\//i.test(userAgent)) { at.searchParams.set('openExternalBrowser', '1'); return at.href }
  if (!/Android/i.test(userAgent)) return null
  return `intent://${at.host}${at.pathname}${at.search}#Intent;scheme=${at.protocol.slice(0, -1)};package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(href)};end`
}

export function standaloneDisplay(target: Window = window): boolean {
  return target.matchMedia('(display-mode: standalone)').matches
    || target.matchMedia('(display-mode: fullscreen)').matches
    || (target.navigator as Navigator & { standalone?: boolean }).standalone === true
}
