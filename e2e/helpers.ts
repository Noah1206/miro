import { expect, type Page } from '@playwright/test'
import type AxeBuilder from '@axe-core/playwright'

/** 가입 화면을 열면 먼저 뜨는 약관 동의 시트(12/24 — 전에는 첫 방문 때 떴다). */
export const consentSheet = (page: Page) => page.getByRole('dialog', { name: 'MIRO를 시작하기 전에', exact: true })

/**
 * 소셜 로그인(개발 시뮬레이션)으로 새 계정을 만들고 온보딩(언어·닉네임·성별·생년월일·약관)까지 통과한다. 사용한 이메일을 돌려준다.
 * 온보딩이 닉네임으로 페르소나를 만들고, 끝나면 가입 선물 시트가 뜬다 — 닫고 돌려준다.
 * 페르소나 관문을 시험하는 테스트는 { persona: false } — 온보딩이 만든 페르소나를 개발 API 로 지운다.
 */
export async function signUp(page: Page, base: string, email = `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@miro.dev`, opts: { persona?: boolean } = {}): Promise<string> {
  // 이미 로그인 화면이면 그대로 진행한다 — 다시 이동하면 ?next= 가 날아간다.
  await ensureLoginEntry(page, base)
  await page.getByRole('link', { name: 'Google로 계속하기' }).click()
  await expect(page).toHaveURL(/\/auth\/mock\/google/)
  await page.getByPlaceholder('이메일').fill(email)
  await page.getByRole('button', { name: '계속' }).click()
  await expect(page).toHaveURL(/\/onboarding/)
  await passOnboardingProfile(page)
  // 약관은 '전체 동의' 로 한 번에 켜고 시작한다(테스트 환경은 알림 키가 없어 알림 허용 단계가 없다).
  await page.getByRole('checkbox', { name: '전체 동의' }).click()
  await page.getByRole('button', { name: '시작하기', exact: true }).click()
  // Wait for the signup action and redirect before a test starts another navigation.
  await expect(page).not.toHaveURL(/\/onboarding/)
  await closeWelcome(page)
  if (opts.persona === false) {
    const ok = await page.evaluate(async () => (await fetch('/api/dev/persona', { method: 'DELETE' })).ok)
    expect(ok).toBe(true)
  }
  return email
}

function isLoginEntry(value: string): boolean {
  const url = new URL(value)
  return url.pathname === '/login' || (url.pathname === '/' && url.searchParams.get('login') === '1')
}

async function ensureLoginEntry(page: Page, base: string) {
  const sheet = page.getByRole('dialog', { name: 'MIRO 로그인', exact: true })
  // The provider consumes ?login=1 with history.replaceState after opening the sheet.
  if (new URL(page.url()).pathname === '/') await sheet.waitFor({ state: 'visible', timeout: 1500 }).catch(() => undefined)
  if (!isLoginEntry(page.url()) && !(await sheet.isVisible())) await page.goto(`${base}/login`)
}

/** Confirm this room's persona through the real form; global defaults do not configure a new room. */
export async function confirmConversationPersona(page: Page) {
  const start = page.getByRole('button', { name: '이 설정으로 시작하기', exact: true })
  const composer = page.getByRole('textbox', { name: '역할극 입력' })
  await expect(start.or(composer)).toBeVisible()
  if (await start.isVisible()) {
    const name = page.getByRole('textbox', { name: '이름', exact: true })
    if (!(await name.inputValue())) await name.fill('테스터')
    await start.click()
    await expect(start).toBeHidden()
  }
  await expect(composer).toBeVisible()
  const tour = page.getByRole('dialog', { name: '안내', exact: true })
  await tour.waitFor({ state: 'visible', timeout: 2000 }).catch(() => undefined)
  if (await tour.isVisible()) {
    await page.keyboard.press('Escape')
    await expect(tour).toBeHidden()
  }
}

/** 현재 가입 흐름: 동의 시트를 닫고(마지막 단계에서 약관 전체를 받는다) 닉네임·성별을 채워 약관 단계 앞에서 멈춘다. */
export async function passOnboardingProfile(page: Page, nickname = '테스터') {
  await consentSheet(page).getByRole('button', { name: '닫기', exact: true }).click()
  await expect(consentSheet(page)).toBeHidden()
  await page.getByLabel('닉네임').fill(nickname)
  await page.getByRole('button', { name: '다음' }).click()
  await page.getByRole('radio', { name: '밝히지 않음' }).click()
  await page.getByRole('button', { name: '다음' }).click()
  await expect(page.getByRole('heading', { name: '시작하기 전에' })).toBeVisible()
}

/** 가입 선물 팝업을 닫는다 — 닫으면 주소의 ?welcome=1 도 지워진다. 알림 시트가 먼저 끝나야 뜬다(E2E 는 알림 미구성이라 바로). */
export async function closeWelcome(page: Page) {
  const sheet = page.locator('[data-welcome-popup]')
  await expect(sheet).toBeVisible()
  const tour = page.getByRole('dialog', { name: '안내', exact: true })
  await expect(async () => {
    if (await tour.isVisible()) await page.keyboard.press('Escape')
    if (await sheet.isVisible()) await sheet.getByRole('button', { name: '대화 시작하기' }).click({ timeout: 2000 })
    await expect(sheet).toBeHidden({ timeout: 1000 })
  }).toPass({ timeout: 20_000 })
}

/** 로그인한 사용자의 페르소나를 개발 API 로 만든다 — 화면을 옮기지 않는다. */
export async function createPersona(page: Page, name = '테스터') {
  const ok = await page.evaluate(async (n) => (await fetch('/api/dev/persona', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: n }) })).ok, name)
  expect(ok).toBe(true)
}

/**
 * 시드 캐릭터를 내 소유의 미로(reality) 캐릭터로 복제하고 그 id 를 돌려준다.
 * 시드는 chat 이라 사진·통화·Live·선연락이 열리지 않는다 — Reality 를 검증하는 테스트는 이걸로 들어간다.
 * 복제본은 비공개·비공식이라 다른 워커의 홈·미로·검색에 나타나지 않는다.
 */
export async function realityCharacter(page: Page, slug = 'thomas'): Promise<string> {
  const id = await page.evaluate(async (s) => {
    const r = await fetch('/api/dev/reality-character', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ slug: s }) })
    if (!r.ok) throw new Error(`reality clone failed: ${r.status}`)
    return ((await r.json()) as { id: string }).id
  }, slug)
  return id
}

/** 기존 계정으로 다시 로그인 시도. 결과 URL 을 돌려준다 (삭제된 계정이면 /login?error=deleted). */
export async function signInAgain(page: Page, base: string, email: string): Promise<string> {
  // 이미 로그인 화면이면 그대로 진행한다 — 다시 이동하면 ?next= 가 날아간다.
  await ensureLoginEntry(page, base)
  await page.getByRole('link', { name: 'Google로 계속하기' }).click()
  await page.getByPlaceholder('이메일').fill(email)
  await page.getByRole('button', { name: '계속' }).click()
  await page.waitForLoadState('networkidle')
  return page.url()
}

/** 가입 계정의 기본 시간대(Asia/Seoul) 오후 2시. 실행 머신의 TZ와 무관하다. */
export function daytime(): string {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date())
  const part = (name: string) => parts.find(p => p.type === name)!.value
  return `${part('year')}-${part('month')}-${part('day')}T14:00:00+09:00`
}

/**
 * 만들기 화면에서 필수 네 칸(이름·캐릭터 소개·첫 장면·해시태그)을 채워 게시한다. 끝나면 새 대화(/chat/…)에 있다.
 * 첫 장면은 '시작' 탭, 해시태그는 '등록' 탭에 있다. 공개 스위치는 11/20 에 화면에서 뺐다 — 새 작품은 늘 공개다.
 */
/** 만들기는 미로 캐릭터 편집기로 바로 연다(2026-09-29: 유형 선택 없음). */
export async function enterCharacterCreate(page: Page, base: string) {
  await page.goto(`${base}/create`)
  await expect(page).toHaveURL(/\/create\?type=reality&draft=/)
  await expect(page.getByRole('heading', { name: '미로 캐릭터', exact: true })).toBeVisible()
  const policy = page.getByRole('dialog', { name: '캐릭터 제작 시 반드시 유의해 주세요!' })
  await policy.waitFor({ state: 'visible', timeout: 2000 }).catch(() => undefined)
  if (await policy.isVisible()) {
    await policy.getByRole('button', { name: '동의하고 캐릭터 제작' }).click()
    await expect(policy).toBeHidden()
  }
}

export async function publishCharacter(page: Page, base: string, c: { name: string; personality: string; startingContext: string }) {
  await enterCharacterCreate(page, base)
  await page.locator('input[name="name"]').fill(c.name)
  await page.locator('textarea[name="characterIntro"]').fill(`한 줄 소개\n${c.personality}`)
  await page.getByRole('tab', { name: '시작', exact: true }).click()
  await page.locator('textarea[name="startingContext"]').fill(c.startingContext)
  await page.getByRole('tab', { name: '등록', exact: true }).click()
  await page.getByRole('button', { name: '일상', exact: true }).click()
  await page.getByRole('button', { name: '게시', exact: true }).click()
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}/)
  await confirmConversationPersona(page)
}

export async function openRecharge(page: Page) {
  const sheet = page.getByRole('dialog', { name: '충전', exact: true })
  await expect(sheet).toBeVisible()
  await sheet.getByRole('checkbox', { name: /만 19세 이상이거나/ }).check({ force: true })
  return sheet
}

type Violation = Awaited<ReturnType<AxeBuilder['analyze']>>['violations'][number]
const CHOSEN_COLORS = [['#ffffff', '#8460e8'], ['#ffffff', '#e5484d']]

function chosenDesign(rule: string, node: Violation['nodes'][number]): boolean {
  if (rule === 'scrollable-region-focusable') return node.html.startsWith('<div class="tag-scroll"')
  const data = (node.any[0] ?? node.all[0])?.data as { fgColor?: string; bgColor?: string } | undefined
  return rule === 'color-contrast' && CHOSEN_COLORS.some(([fg, bg]) => data?.fgColor === fg && data?.bgColor === bg)
}

export function openViolations(violations: Violation[]): Violation[] {
  return violations.map(v => ({ ...v, nodes: v.nodes.filter(node => !chosenDesign(v.id, node)) })).filter(v => v.nodes.length)
}
