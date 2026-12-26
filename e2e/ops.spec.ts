import { confirmConversationPersona, signInAgain, signUp } from './helpers'
import { expect, test, type Page } from '@playwright/test'
const BASE = process.env.E2E_BASE ?? 'http://localhost:3000'

async function signup(page: Page) {
  return signUp(page, BASE, `op-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@miro.dev`)
}
async function roleplay(page: Page, slug = 'thomas') {
  await page.goto(`${BASE}/character/${slug}`)
  await page.getByRole('button', { name: '대화 시작하기' }).click()
  await expect(page).toHaveURL(/\/chat\//)
  await confirmConversationPersona(page)
  return page.url().split('/chat/')[1]!
}

test('chat list: delete with confirmation and empty state', async ({ page }) => {
  await signup(page)
  await page.goto(`${BASE}/archive`)
  await expect(page.getByText('아직 대화가 없어요')).toBeVisible()
  const id = await roleplay(page)
  await page.goto(`${BASE}/archive`)
  const row = page.locator('[data-session-row]')
  await expect(row).toHaveCount(1)
  await expect(row).toContainText('토마스')
  await expect(row.getByRole('link').first()).toHaveAttribute('href', `/chat/${id}`)
  await expect(page.locator('body')).not.toContainText(/신뢰|호감도/)

  // 이름 검색 입력칸은 없다(2026-09-30).
  await expect(page.getByPlaceholder('캐릭터 이름으로 검색')).toHaveCount(0)
  await page.getByRole('button', { name: '대화 관리' }).click()
  await page.getByRole('link', { name: '토마스와의 역할극 삭제' }).click()
  await expect(page).toHaveURL(new RegExp(`/archive/delete/${id}`))
  await expect(page.getByText(/복구를 요청할 수 있으며/)).toBeVisible()
  await page.getByRole('button', { name: '삭제 확정' }).click()
  await expect(page.getByText('역할극을 삭제했습니다.')).toBeVisible()
  await expect(page.locator('[data-session-row]')).toHaveCount(0)
  // 삭제된 대화는 열 수 없다
  await page.goto(`${BASE}/chat/${id}`)
  await expect(page.getByRole('heading', { name: '페이지를 찾을 수 없어요' })).toBeVisible()
  await expect(page.getByRole('textbox', { name: '역할극 입력' })).toHaveCount(0)
})

// 앱 밖 연락은 끌 수 없다 (2026-09-24) — 설정(2026-10-01 부터 '나' 화면 아래 메뉴)에는 연락 스위치가 없다.
test('settings: no switch turns off character contact', async ({ page }) => {
  await signup(page)
  await page.goto(`${BASE}/my`)
  await expect(page.getByRole('link', { name: '사용 내역' })).toBeVisible()
  await expect(page.getByLabel(/먼저 연락 알림|야간 연락 차단|통화 수신/)).toHaveCount(0)
})

test('report a character message and see it accepted; duplicates are refused', async ({ page }) => {
  await signup(page); await roleplay(page)
  await page.getByPlaceholder('대사, 행동, 묘사를 자유롭게…').fill('안녕하세요.')
  await page.getByRole('button', { name: '전송' }).click()
  await expect(page.getByText('안녕하세요.')).toBeVisible()
  // 신고 깃발은 캐릭터 프로필(신고 메뉴)을 눌러야 그 아래에 뜬다(10/5, 543df3d).
  await page.locator('[data-thought]').last().click({ delay: 650 })
  await page.getByRole('menuitem', { name: '이 내용 신고', exact: true }).click()
  await expect(page).toHaveURL(/\/report\?type=message/)
  const reportUrl = page.url()
  await page.getByLabel('괴롭힘·혐오').check()
  await page.getByRole('button', { name: '신고 제출' }).click()
  await expect(page.locator('[data-report-done]')).toBeVisible()
  await page.goto(reportUrl)
  await page.getByLabel('기타').check()
  await page.getByRole('button', { name: '신고 제출' }).click()
  await expect(page.getByRole('alert').filter({ hasText: '이미 접수된 신고' })).toBeVisible()
})

test('adult verification: failure locks for 24h; success marks the account verified', async ({ page }) => {
  await signup(page)
  await page.goto(`${BASE}/my/verify`)
  await expect(page.getByText(/성인 인증 Provider 미구성/)).toBeVisible()
  await page.getByLabel('생년월일').fill('2015-01-01')
  await page.getByLabel(/사용 정책에 동의/).check()
  await page.getByRole('button', { name: '인증하기', exact: true }).click()
  await expect(page.getByRole('alert').filter({ hasText: '인증에 실패' }).first()).toBeVisible()
  await page.reload()
  await expect(page.getByRole('dialog', { name: '성인 인증' }).getByRole('alert')).toContainText('이후에 다시 시도')   // 24시간 잠금

  // 다른 사용자로 성공 경로
  await page.context().clearCookies()
  await signup(page)
  await page.goto(`${BASE}/my/verify`)
  await page.getByLabel('생년월일').fill('1990-05-05')
  await page.getByLabel(/사용 정책에 동의/).check()
  await page.getByRole('button', { name: '인증하기', exact: true }).click()
  await expect(page.locator('[data-verified]')).toBeVisible()
  // 9/26 '성인' 토글은 채팅의 사진 요청 버튼과 함께 없어졌다 — 사진 요청 진입점이 새로 정해지면 토글 검증을 되살린다.
})

test('unverified users cannot switch unveil on', async ({ page }) => {
  await signup(page); await roleplay(page)
  const unveil = page.getByRole('switch', { name: '언베일 (성인 모드)' })
  await expect(unveil).not.toBeChecked()
  await unveil.click({ force: true })
  await expect(page.getByRole('dialog', { name: '성인 인증' })).toBeVisible()
  await page.reload()
  await expect(unveil).not.toBeChecked()
})

test('account delete: impact shown, then login is refused', async ({ page }) => {
  const email = await signup(page); await roleplay(page)
  await page.goto(`${BASE}/my/delete`)
  await expect(page.locator('[data-impact]')).toContainText('역할극 1개')
  await page.getByRole('button', { name: '계정 삭제 확정' }).click()
  await expect(page.locator('[data-account-deleted]')).toBeVisible()
  const back = await signInAgain(page, BASE, email)
  expect(new URL(back).pathname).toBe('/')
  await expect(page.getByRole('dialog', { name: 'MIRO 로그인', exact: true }).getByText(/삭제된 계정/)).toBeVisible()
})
