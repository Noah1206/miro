import { expect, test } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { confirmConversationPersona, openViolations, signUp } from './helpers'
import { WELCOME_GRANT } from '../packages/config/src'

// These financial flows do not register a real browser push subscription.
// Exercise the app's supported no-Web-Push path independently of a locally configured VAPID key.
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { Reflect.deleteProperty(window, 'PushManager') }) })

test('model choices use token balances and reply length, and open a token-only recharge catalog', async ({ page }) => {
  await signUp(page, process.env.E2E_BASE!)
  await page.goto('/character/thomas')
  await page.getByRole('button', { name: '대화 시작하기', exact: true }).click()
  await expect(page).toHaveURL(/\/chat\//)
  await confirmConversationPersona(page)
  await page.getByRole('button', { name: /^AI 모델 선택/ }).click()
  const dialog = page.getByRole('dialog', { name: 'AI 모델' })
  await expect(dialog).toContainText('남은 알파')
  await expect(dialog).toContainText(WELCOME_GRANT.units.toLocaleString('ko-KR'))
  for (const length of ['짧게', '기본', '조금 길게', '길게', '아주 길게']) await expect(dialog.getByRole('button', { name: length, exact: true })).toBeVisible()
  await expect(dialog).not.toContainText('무료')
  const accessibility = await new AxeBuilder({ page }).include('[role="dialog"]').analyze()
  expect(openViolations(accessibility.violations).filter(v => ['serious', 'critical'].includes(v.impact ?? ''))).toEqual([])
  await page.screenshot({ path: test.info().outputPath('token-model-picker.png') })
  await dialog.getByRole('button', { name: /^충전/ }).click()
  await expect(dialog).toBeHidden()
  const recharge = page.getByRole('dialog', { name: '충전', exact: true })
  await expect(recharge).toContainText(WELCOME_GRANT.units.toLocaleString('ko-KR'))
  await expect(recharge).toContainText('3,000원')
  await expect(recharge.locator('label', { has: page.locator('input[value="recharge:e2e_small"]') })).toContainText('2,600원')
  await expect(recharge.locator('input[value="recharge:e2e_small"]')).toHaveCount(1)
  await expect(recharge.locator('input[value^="pass:"]')).toHaveCount(0)
  await page.screenshot({ path: test.info().outputPath('token-recharge.png') })
})
