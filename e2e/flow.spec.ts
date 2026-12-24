import { confirmConversationPersona, closeWelcome, consentSheet, passOnboardingProfile, signUp } from './helpers'
import { WELCOME_GRANT } from '../packages/config/src'
import { expect, test } from '@playwright/test'

const BASE = process.env.E2E_BASE ?? 'http://localhost:3000'

/**
 * Scenario 1 (부분) — Signup → 공식 캐릭터 → 역할극 시작.
 * Phase 4 에서 RP 턴까지 이어붙인다.
 */
test('onboarding cannot finish without the required terms, and ends with the welcome gift', async ({ page }) => {
  await page.goto(`${BASE}/login`)
  await page.getByRole('link', { name: 'Google로 계속하기' }).click()
  await page.getByPlaceholder('이메일').fill(`gate-${Date.now()}@miro.dev`)
  await page.getByRole('button', { name: '계속' }).click()
  await expect(page).toHaveURL(/\/onboarding/)
  // 11/20 언어 단계를 뺐다 — 첫 질문은 닉네임이고, 적기 전엔 '다음' 이 잠겨 있다.
  await expect(page.getByRole('heading', { name: '어떻게 불러 드릴까요?' })).toBeVisible()
  await expect(page.getByRole('button', { name: '다음' })).toBeDisabled()
  await passOnboardingProfile(page)

  const submit = page.getByRole('button', { name: '시작하기', exact: true })
  await expect(submit).toBeDisabled()
  // 나이는 앞 단계 생년월일로 확인한다. 언베일 인증과 별개인 일반 가입 약관 5개를 검증한다.
  const required = ['서비스 이용약관', '개인정보 처리방침', '개인정보 국외 이전 동의', 'AI 생성 콘텐츠 안내', '캐릭터 알림 받기'].map((t) => page.getByRole('checkbox', { name: new RegExp(t) }))
  await required[0]!.click()
  await expect(submit).toBeDisabled()            // 하나만으로는 열리지 않는다
  for (const box of required.slice(1, 4)) await box.click()
  await expect(submit).toBeDisabled()            // 캐릭터 알림도 필수다(2026-10-01) — 테스트 환경은 알림 키가 없어 권한은 묻지 않는다
  await required[4]!.click()
  await expect(submit).toBeEnabled()             // 필수를 모두 체크해야 열린다 (선택 항목은 없어도 된다)
  await required[3]!.click()
  await expect(submit).toBeDisabled()

  // 전체 동의 = 모두 켠다(따로 있던 '전체 동의하고 시작하기' 는 2026-10-01 뺐다). 그다음 시작하기.
  await page.getByRole('checkbox', { name: '전체 동의' }).click()
  await expect(submit).toBeEnabled()
  await submit.click()
  await expect(page).toHaveURL(/\/\?welcome=1/)
  await expect(page.locator('[data-welcome-popup]')).toContainText(WELCOME_GRANT.units.toLocaleString('ko-KR'))
  await closeWelcome(page)
  await expect(page).toHaveURL(`${BASE}/`)
})

test('the consent sheet opens at sign-up, and agreeing there leaves only the age line', async ({ page }) => {
  await page.goto(`${BASE}/login`)
  await expect(consentSheet(page)).toHaveCount(0)
  await page.getByRole('link', { name: 'Google로 계속하기' }).click()
  await page.getByPlaceholder('이메일').fill(`consent-${Date.now()}@miro.dev`)
  await page.getByRole('button', { name: '계속' }).click()
  await expect(page).toHaveURL(/\/onboarding/)
  await consentSheet(page).getByRole('button', { name: '동의합니다', exact: true }).click()
  await expect(consentSheet(page)).toBeHidden()

  await page.getByLabel('닉네임').fill('테스터')
  await page.getByRole('button', { name: '다음' }).click()
  await page.getByRole('radio', { name: '밝히지 않음' }).click()
  await page.getByRole('button', { name: '다음' }).click()
  await expect(page.getByRole('heading', { name: '캐릭터의 연락을 받아보세요' })).toBeVisible()
  await expect(page.getByRole('checkbox', { name: /서비스 이용약관/ })).toHaveCount(0)
  const submit = page.getByRole('button', { name: '시작하기', exact: true })
  await expect(submit).toBeDisabled()
  await page.getByRole('checkbox', { name: /^\[필수\] 만 / }).click()
  await submit.click()
  await expect(page).not.toHaveURL(/\/onboarding/)
  await closeWelcome(page)
})

test('a visitor can browse before signing in, and lands back where they were', async ({ page }) => {
  await page.goto(`${BASE}/`)
  // 로그인 전 헤더에는 로그인 버튼 대신 알림 종(가입 선물 안내)이 있다 — 헤더 로그인 버튼은 뺐다(ff0009a).
  await expect(page.getByRole('button', { name: '알림, 가입 선물이 기다리고 있어요' })).toBeVisible()

  // 상세까지는 로그인 없이 볼 수 있고, 입장할 때 묻는다.
  await page.locator('a[href="/character/thomas"]').first().click()
  await expect(page).toHaveURL(/\/character\/thomas/)
  // 로그인은 화면을 떠나지 않고 시트로 묻는다 — 보던 캐릭터가 뒤에 그대로 남는다.
  await page.getByRole('button', { name: '로그인하고 시작하기' }).click()
  await expect(page.locator('[data-login-sheet]:visible')).toBeVisible()
  await expect(page).toHaveURL(/\/character\/thomas/)
  // 시트의 제공자 버튼이 보던 곳으로 돌아올 next 를 들고 있다.
  await expect(page.locator('[data-login-sheet]:visible [data-login-provider="google"]'))
    .toHaveAttribute('href', /next=%2Fcharacter%2Fthomas/)

  // signUp 이 로그인 화면부터 진행하므로 시트를 닫고 평소 경로로 들어간다.
  await page.keyboard.press('Escape')
  await page.goto(`${BASE}/login?next=${encodeURIComponent('/character/thomas')}`)
  await signUp(page, BASE)
  // 로그인·동의를 마치면 보던 캐릭터로 돌아온다.
  await expect(page).toHaveURL(/\/character\/thomas/)
  await expect(page.getByRole('button', { name: '대화 시작하기' })).toBeVisible()
})

test('signup through entering a roleplay', async ({ page }) => {
  // 로그인 전에도 홈이 먼저다 — 무엇이 있는지 보여주고 나서 묻는다.
  await page.goto(`${BASE}/`)
  await expect(page).toHaveURL(/\/home/)
  await expect(page.getByText('토마스').first()).toBeVisible()
  // 헤더의 알림 종도 화면을 떠나지 않고 로그인 시트로 묻는다 — 홈이 뒤에 그대로 남고, 돌아올 곳은 홈이다.
  await page.getByRole('button', { name: '알림, 가입 선물이 기다리고 있어요' }).click()
  await expect(page.locator('[data-login-sheet]:visible')).toBeVisible()
  await expect(page).toHaveURL(/\/home/)
  await expect(page.locator('[data-login-sheet]:visible [data-login-provider="google"]')).toHaveAttribute('href', /next=%2Fhome/)

  // signUp 이 로그인 화면부터 진행하므로 시트를 닫고 평소 경로로 들어간다. 로그인 화면은 직접 열면 그대로 있다.
  await page.keyboard.press('Escape')
  await page.goto(`${BASE}/login`)
  // 가입/로그인이 나뉘지 않는다 — 소셜 버튼 하나로 즉시 진행한다.
  await signUp(page, BASE)

  // 온보딩을 마치면 곧장 홈이다.
  await expect(page).toHaveURL(/\/home/)
  // 같은 캐릭터가 여러 행에 등장하므로 첫 번째만 본다.
  await expect(page.getByText('토마스').first()).toBeVisible()
  await expect(page.getByText('강태윤').first()).toBeVisible()
  await expect(page.getByText('히사시').first()).toBeVisible()

  await page.getByText('토마스').first().click()
  await expect(page).toHaveURL(/\/character\/thomas/)
  await expect(page.getByText('고서 복원가')).toBeVisible()
  await expect(page.getByText(/비 내리는 저녁/)).toBeVisible()

  await page.getByRole('button', { name: '대화 시작하기' }).click()

  // 세션이 생성되고 저장된 세계 상태가 복구되어야 한다
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}/)
  await confirmConversationPersona(page)
  await expect(page.getByRole('heading', { name: '토마스', exact: true })).toBeVisible()
})

test('re-entering the same character continues the existing session', async ({ page }) => {
  const email = `e2e2-${Date.now()}@miro.dev`

  await signUp(page, BASE)

  await page.goto(`${BASE}/character/hisashi`)
  await page.getByRole('button', { name: '대화 시작하기' }).click()
  await expect(page).toHaveURL(/\/chat\//)
  await confirmConversationPersona(page)
  const first = page.url()

  // 다시 들어가도 새 세션을 만들지 않는다
  await page.goto(`${BASE}/character/hisashi`)
  await page.getByRole('button', { name: '대화 시작하기' }).click()
  await expect(page).toHaveURL(first)
})
