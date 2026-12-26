import { expect, test } from '@playwright/test'

const BASE = process.env.E2E_BASE ?? 'http://localhost:3000'

test('알파 체험은 운영 모드에서 열리지 않고 게스트 계정도 만들지 않는다', async ({ page }) => {
  for (const path of ['/alpha', '/alpha/chat', '/alpha/waitlist']) {
    await page.goto(`${BASE}${path}`)
    await expect(page.getByRole('heading', { name: '페이지를 찾을 수 없어요' })).toBeVisible()
    await expect(page.getByRole('button', { name: '답장하기' })).toHaveCount(0)
  }
  expect((await page.context().cookies()).filter(c => c.name === 'miro_session')).toEqual([])
})
