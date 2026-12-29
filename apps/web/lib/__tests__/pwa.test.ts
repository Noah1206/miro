import { describe, expect, it } from 'vitest'
import { embeddedBrowser, externalBrowserUrl, installPlatform, oauthWebview, standaloneDisplay } from '../pwa'

const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)'
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)'
const ANDROID = 'AppleWebKit/537.36 (KHTML, like Gecko)'
const HERE = 'https://example.com/character/a?ref=x#top'
const INTENT = 'intent://example.com/character/a?ref=x#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=https%3A%2F%2Fexample.com%2Fcharacter%2Fa%3Fref%3Dx%23top;end'

describe('PWA device guidance', () => {
  it('recognizes iPad desktop user agents as iOS when touch is available', () => {
    expect(installPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X)', 5)).toBe('ios')
    expect(installPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X)', 0)).toBe('desktop')
    expect(installPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS)')).toBe('ios')
    expect(installPlatform('Mozilla/5.0 (Linux; Android 15)')).toBe('android')
  })
  it('distinguishes embedded browsers that need an external browser first', () => {
    expect(embeddedBrowser('iPhone KAKAOTALK 26')).toBe(true)
    expect(embeddedBrowser('Android Instagram 300')).toBe(true)
    expect(embeddedBrowser('iPhone Version/26 Mobile Safari/605')).toBe(false)
  })
  // 12/29 구글 로그인이 막히는 웹뷰: [이름, UA, 외부 브라우저로 여는 주소(null = 안내와 주소 복사), 터치 수]
  it.each<[string, string, string | null, number?]>([
    ['메신저 웹뷰(안드로이드)', `Mozilla/5.0 (Linux; Android 14; SM-S921N Build/UP1A.231005.007; wv) ${ANDROID} Version/4.0 Chrome/131.0.6778.135 Mobile Safari/537.36 KAKAOTALK/11.3.0 (INAPP)`, `kakaotalk://web/openExternal?url=${encodeURIComponent(HERE)}`],
    ['메신저 웹뷰(iOS)', `${IOS} Mobile/15E148 KAKAOTALK/11.3.0 (INAPP)`, `kakaotalk://web/openExternal?url=${encodeURIComponent(HERE)}`],
    ['다른 메신저 웹뷰(iOS)',`${IOS} Mobile/15E148 Safari Line/15.12.1`, 'https://example.com/character/a?ref=x&openExternalBrowser=1#top'],
    ['안드로이드 WebView', `Mozilla/5.0 (Linux; Android 10; K; wv) ${ANDROID} Version/4.0 Chrome/125.0.0.0 Mobile Safari/537.36`, INTENT],
    ['SNS 웹뷰(안드로이드)', `Mozilla/5.0 (Linux; Android 15; Pixel 9 Build/BP2A.250605.015; wv) ${ANDROID} Version/4.0 Chrome/138.0.0.0 Mobile Safari/537.36 Instagram 444.0.0.46.85 Android (35/15)`, INTENT],
    ['wv 표식을 뺀 SNS 웹뷰(안드로이드)', `Mozilla/5.0 (Linux; Android 15; Pixel 9 Build/BP2A.250605.015) ${ANDROID} Version/4.0 Chrome/138.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/575.1.0.55.73;IABMV/1;]`, INTENT],
    ['Safari 표식을 단 SNS 웹뷰(iOS)', `${IOS} Mobile/23F84 Instagram 444.0.0.31.65 (iPhone18,3; iOS 26_5_2; en_US; en; scale=3.00; 1206x2622; IABMV/1; 1047335181) NW/7 Safari/604.1`, null],
    ['iOS 의 그 밖 웹뷰', `${IOS} Mobile/15E148`, null],
    ['iPad 웹뷰(데스크톱 UA)', MAC, null, 5],
  ])('sends Google sign-in out of a webview: %s', (_name, userAgent, exit, touch = 0) => {
    expect(oauthWebview(userAgent, touch)).toBe(true)
    expect(externalBrowserUrl(userAgent, HERE)).toBe(exit)
  })
  it.each<[string, string, number?, boolean?]>([
    ['iOS Safari', `${IOS} Version/18.1 Mobile/15E148 Safari/604.1`],
    ['iOS Chrome', `${IOS} CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1`],
    ['iOS Firefox', `${IOS} FxiOS/133.0 Mobile/15E148 Safari/605.1.15`],
    ['iOS Edge', `${IOS} Version/18.0 EdgiOS/131.0.2903.68 Mobile/15E148 Safari/604.1`],
    ['iPad Safari', `${MAC} Version/18.1 Safari/605.1.15`, 5],
    ['홈 화면에 설치한 앱(iOS — UA 에 Safari 가 없다)', `${IOS} Mobile/15E148`, 0, true],
    ['자체 브라우저를 쓰는 앱(iOS)', `${IOS} Version/18.1 Mobile/15E148 Safari/604.1 NAVER(inapp; search; 2000; 12.10.2; 16PRO)`],
    ['자체 브라우저를 쓰는 앱(안드로이드 — UA 에 wv 표식이 있다)', `Mozilla/5.0 (Linux; Android 15; SM-S918N Build/AP3A.240905.015.A2; wv) ${ANDROID} Version/4.0 Chrome/128.0.0.0 Whale/1.0.0.0 Crosswalk/29.128.0.17 Mobile Safari/537.36 NAVER(inapp; search; 2000; 12.15.1)`],
    ['안드로이드 Chrome',`Mozilla/5.0 (Linux; Android 10; K) ${ANDROID} Chrome/131.0.0.0 Mobile Safari/537.36`],
    ['삼성 인터넷', `Mozilla/5.0 (Linux; Android 10; K) ${ANDROID} SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36`],
    ['안드로이드 Firefox', 'Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0'],
    ['안드로이드 Edge', `Mozilla/5.0 (Linux; Android 10; K) ${ANDROID} Chrome/131.0.0.0 Mobile Safari/537.36 EdgA/131.0.0.0`],
    ['데스크톱 Chrome', `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${ANDROID} Chrome/131.0.0.0 Safari/537.36`],
    ['데스크톱 Safari', `${MAC} Version/18.1 Safari/605.1.15`],
    ['데스크톱 Firefox', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0'],
    ['데스크톱 앱의 웹뷰(Safari 표식 없음)', MAC],
  ])('leaves Google sign-in alone in a regular browser: %s', (_name, userAgent, touch = 0, standalone = false) => {
    expect(oauthWebview(userAgent, touch, standalone)).toBe(false)
  })
  it('recognizes installed display modes and the iOS standalone flag', () => {
    const target = (mode: string, ios = false) => ({ matchMedia: (query: string) => ({ matches: query === `(display-mode: ${mode})` }), navigator: { standalone: ios } }) as unknown as Window
    expect(standaloneDisplay(target('standalone'))).toBe(true)
    expect(standaloneDisplay(target('fullscreen'))).toBe(true)
    expect(standaloneDisplay(target('browser', true))).toBe(true)
    expect(standaloneDisplay(target('browser'))).toBe(false)
  })
})
