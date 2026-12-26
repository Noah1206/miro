import { expect, test, type Page } from '@playwright/test'
import { confirmConversationPersona, signUp } from './helpers'

const BASE = process.env.E2E_BASE ?? 'http://localhost:3000'

async function roomPersona(page: Page) {
  await page.getByRole('button', { name: '대화 메뉴', exact: true }).click()
  await page.getByRole('dialog', { name: '채팅방 설정' }).getByRole('button', { name: '페르소나', exact: true }).click()
  const room = page.getByRole('dialog', { name: '페르소나', exact: true })
  await expect(room.getByRole('textbox', { name: '이름', exact: true })).toBeVisible()
  return room
}

test('a room opens without a persona gate and keeps its own persona when the shared one changes', async ({ page }) => {
  await signUp(page, BASE, undefined, { persona: false })
  await page.goto(`${BASE}/character/thomas`)
  await page.getByRole('button', { name: '대화 시작하기' }).click()
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/)
  const chat = page.url()
  await expect(page.getByRole('textbox', { name: '역할극 입력' })).toBeVisible()
  await expect(page.getByRole('button', { name: '이 설정으로 시작하기', exact: true })).toHaveCount(0)
  await confirmConversationPersona(page)

  const room = await roomPersona(page)
  await room.getByRole('textbox', { name: '이름', exact: true }).fill('지우')
  await room.getByRole('button', { name: '여성', exact: true }).click()
  await room.getByRole('textbox', { name: '상세정보' }).fill('스물여섯, 출판사 편집자.')
  await room.getByRole('button', { name: '저장', exact: true }).click()
  await expect(room.getByText('저장했어요.')).toBeVisible()

  await page.goto(`${BASE}/persona?next=/my`)
  await expect(page.getByRole('textbox', { name: '이름', exact: true })).toHaveValue('')
  await page.getByRole('textbox', { name: '이름', exact: true }).fill('지우 선배')
  await page.getByRole('button', { name: '저장', exact: true }).click()
  await expect(page).toHaveURL(`${BASE}/my`)

  await page.goto(chat)
  const again = await roomPersona(page)
  await expect(again.getByRole('textbox', { name: '이름', exact: true })).toHaveValue('지우')
  await expect(again.getByRole('button', { name: '여성', exact: true })).toHaveAttribute('aria-pressed', 'true')
})
