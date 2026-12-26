import { confirmConversationPersona, realityCharacter, signUp, daytime } from './helpers'
import { db, eq, realityContacts } from '../packages/db/src'
import { expect, test, type Page } from '@playwright/test'

const BASE = process.env.E2E_BASE ?? 'http://localhost:3000'
const CRON_SECRET = process.env.CRON_SECRET ?? 'e2e-cron-secret'

const CRON = `/api/cron/reality?now=${encodeURIComponent(daytime())}`

/** 시드의 reality 복제본으로 들어간다. */
async function enterRoleplay(page: Page, slug = 'thomas') {
  await signUp(page, BASE)
  const id = await realityCharacter(page, slug)
  await page.goto(`${BASE}/character/${id}`)
  await page.getByRole('button', { name: '대화 시작하기' }).click()
  await expect(page).toHaveURL(/\/chat\//)
  await confirmConversationPersona(page)
  return page.url().split('/chat/')[1]!
}

test('the character does not reach out to a room the user left, however eventful it became', async ({ page, request }) => {
  const sessionId = await enterRoleplay(page, 'thomas')
  await page.getByPlaceholder('대사, 행동, 묘사를 자유롭게…').fill('의뢰 건으로 왔습니다.')
  await page.getByRole('button', { name: '전송' }).click()
  await expect(page.getByPlaceholder('대사, 행동, 묘사를 자유롭게…')).toHaveValue('')
  await expect(page.getByText('의뢰 건으로 왔습니다.')).toBeVisible()

  expect(await page.evaluate(async ([id]) => (await fetch(`/api/dev/session/${id}/state`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      idleMinutes: 60 * 24 * 2,
      relationship: { trust: 50, attachment: 50, emotionalDistance: 45 },
      activeEvent: { type: 'crisis', summary: '공방에 물이 샜다' },
    }),
  })).ok, [sessionId])).toBe(true)
  await page.goto(`${BASE}/`)

  const cron = await request.get(`${BASE}${CRON}`, { headers: { Authorization: `Bearer ${CRON_SECRET}` } })
  expect(cron.status()).toBe(200)
  expect(await cron.json()).toMatchObject({ claimed: 0, errors: 0 })
  expect(await db.select().from(realityContacts).where(eq(realityContacts.sessionId, sessionId))).toHaveLength(0)

  await page.goto(`${BASE}/chat/${sessionId}`)
  await expect(page.locator('[data-reality-message]')).toHaveCount(0)
  await expect(page.getByText('의뢰 건으로 왔습니다.')).toBeVisible()
})

test('the cron endpoint refuses calls without the secret', async ({ request }) => {
  expect((await request.get(`${BASE}/api/cron/reality`)).status()).toBe(401)
  expect((await request.get(`${BASE}/api/cron/reality`, { headers: { Authorization: 'Bearer wrong' } })).status()).toBe(401)
})
