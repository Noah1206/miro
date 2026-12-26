import { confirmConversationPersona, realityCharacter, signUp, daytime } from './helpers'
import { db, eq, callSessions, realityContacts } from '../packages/db/src'
import { expect, test } from '@playwright/test'

const BASE = process.env.E2E_BASE ?? 'http://localhost:3000'
const CRON_SECRET = process.env.CRON_SECRET ?? 'e2e-cron-secret'

for (const channel of ['voice_call', 'video_call'] as const) {
  test(`a waiting ${channel} never rings, and the room offers no call button`, async ({ page, request }) => {
    await signUp(page, BASE)
    await page.goto(`${BASE}/character/${await realityCharacter(page, 'taeyun')}`)
    await page.getByRole('button', { name: '대화 시작하기' }).click()
    await expect(page).toHaveURL(/\/chat\//)
    await confirmConversationPersona(page)
    const chat = page.url(), sessionId = chat.split('/chat/')[1]!
    expect(await page.evaluate(async ([id, wanted]) => (await fetch(`/api/dev/session/${id}/state`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idleMinutes: 60 * 24, relationship: { trust: 50, attachment: 50, emotionalDistance: 40 },
        pendingIntent: { channel: wanted, reason: '목소리 듣고 싶어서', urgency: 0.95 } }),
    })).ok, [sessionId, channel])).toBe(true)
    const cron = await request.get(`${BASE}/api/cron/reality?now=${encodeURIComponent(daytime())}`, { headers: { Authorization: `Bearer ${CRON_SECRET}` } })
    expect(cron.status()).toBe(200)

    await page.goto(chat)
    await expect(page.getByRole('textbox', { name: '역할극 입력' })).toBeVisible()
    await expect(page.locator('[data-incoming-call]')).toHaveCount(0)
    await expect(page.getByRole('button', { name: '통화', exact: true })).toHaveCount(0)
    expect(await db.select().from(callSessions).where(eq(callSessions.sessionId, sessionId))).toHaveLength(0)
    expect(await db.select().from(realityContacts).where(eq(realityContacts.sessionId, sessionId))).toHaveLength(0)
  })
}
