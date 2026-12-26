import { expect, test } from '@playwright/test'
import { confirmConversationPersona, realityCharacter, signUp } from './helpers'

const BASE = process.env.E2E_BASE ?? 'http://localhost:3200'

test('the closed messenger address leads to the same room in chat', async ({ page }) => {
  await signUp(page, BASE)
  await page.goto(`${BASE}/character/${await realityCharacter(page)}`)
  await page.getByRole('button', { name: '대화 시작하기' }).click()
  await expect(page).toHaveURL(/\/chat\//)
  await confirmConversationPersona(page)
  const chat = page.url()
  await page.goto(chat.replace('/chat/', '/messages/'))
  await expect(page).toHaveURL(chat)
  await expect(page.getByRole('textbox', { name: '역할극 입력' })).toBeVisible()
  await expect(page.getByRole('textbox', { name: '문자 입력' })).toHaveCount(0)
})
