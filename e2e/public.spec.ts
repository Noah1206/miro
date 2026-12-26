import { confirmConversationPersona, publishCharacter, signUp } from './helpers'
import { db, eq, characters } from '../packages/db/src'
import { expect, test } from '@playwright/test'

const BASE = process.env.E2E_BASE ?? 'http://localhost:3000'

/** 명세서 2.2 확장 — 공개한 캐릭터는 다른 사람의 홈·발견·상세에 실리고, 누구나 대화를 시작할 수 있다. */
test('공개한 캐릭터는 다른 사람이 발견해서 대화를 시작할 수 있다', async ({ browser }) => {
  const name = `공개${Date.now() % 100000}`

  // A: 만들고 공개
  const a = await (await browser.newContext()).newPage()
  await signUp(a, BASE)
  await publishCharacter(a, BASE, { name, personality: '말이 짧고 군더더기가 없다.', startingContext: '비 내리는 저녁, 공방을 처음 찾았다.' })

  // 새 작품은 공개로 저장되고, 편집에서 저장해도 공개가 유지된다(공개 스위치는 11/20 에 화면에서 뺐다).
  const sessionId = a.url().split('/chat/')[1]!
  const { characterId } = await a.evaluate(async (id) => (await fetch(`/api/dev/session/${id}`)).json(), sessionId)
  await a.goto(`${BASE}/my/characters/${characterId}/edit`)
  await a.getByRole('button', { name: '저장' }).click()
  await expect(a).toHaveURL(/\/character\//)
  expect((await db.select().from(characters).where(eq(characters.id, characterId)))[0]!.isPublic).toBe(true)

  // B: 홈 전체 목록(최신순) 앞쪽에서 찾아 들어가 대화 시작 — 검색 페이지는 없어졌다(2026-09-30).
  const b = await (await browser.newContext()).newPage()
  await signUp(b, BASE)
  await b.goto(`${BASE}/search/results?q=${encodeURIComponent(name)}`)
  await b.getByRole('link', { name: new RegExp(name) }).first().click()
  await expect(b).toHaveURL(/\/character\//)
  await expect(b.getByRole('heading', { name })).toBeVisible()
  await b.getByRole('button', { name: '대화 시작하기' }).click()
  await expect(b).toHaveURL(/\/chat\//)
  await confirmConversationPersona(b)
})

test('공개하지 않은 캐릭터는 다른 사람에게 보이지 않는다', async ({ browser }) => {
  const name = `비공개${Date.now() % 100000}`
  const a = await (await browser.newContext()).newPage()
  await signUp(a, BASE)
  await publishCharacter(a, BASE, { name, personality: '조용하다.', startingContext: '첫 만남.' })
  const [hidden] = await db.update(characters).set({ isPublic: false }).where(eq(characters.name, name)).returning()

  const b = await (await browser.newContext()).newPage()
  await signUp(b, BASE)
  await b.goto(`${BASE}/`)
  await expect(b.getByRole('link', { name: '탐색', exact: true })).toBeVisible()
  await expect(b.getByRole('link', { name: new RegExp(name) })).toHaveCount(0)
  await b.goto(`${BASE}/search/results?q=${encodeURIComponent(name)}`)
  await expect(b.getByRole('link', { name: new RegExp(name) })).toHaveCount(0)
  await b.goto(`${BASE}/character/${hidden!.id}`)
  await expect(b.getByRole('heading', { name: '페이지를 찾을 수 없어요' })).toBeVisible()
})

test('예전 /discover·/home/search 링크는 홈으로 간다', async ({ page }) => {
  for (const path of ['/discover?q=%EB%B9%84%EA%B3%B5%EA%B0%9C', '/home/search?q=%EB%B9%84%EA%B3%B5%EA%B0%9C']) {
    await page.goto(`${BASE}${path}`)
    await expect(page).toHaveURL(new RegExp(`^${BASE}/(\\?|$)`))
  }
})

test('하단 첫 탭은 홈이고, 공식 캐릭터는 로그인 전에도 열린다', async ({ page }) => {
  await page.goto(`${BASE}/`)
  await expect(page.getByRole('navigation', { name: '주요' }).getByRole('link').first()).toHaveAttribute('href', '/')
  await expect(page.getByRole('navigation', { name: '주요' }).getByRole('link').first()).toHaveText('홈')
  await expect(page.locator('nav a[href="/miro"]')).toHaveCount(0)
  await expect(page.locator('nav a[href="/discover"]')).toHaveCount(0)
  for (const [slug, name] of [['thomas', '토마스'], ['taeyun', '강태윤']] as const) {
    await page.goto(`${BASE}/character/${slug}`)
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
  }
})
