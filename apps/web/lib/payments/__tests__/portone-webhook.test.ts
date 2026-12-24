import { createHmac } from 'node:crypto'
import { afterEach, expect, test, vi } from 'vitest'
import { POST } from '@/app/api/payments/portone/route'
import { GET as cardReturn } from '@/app/(main)/recharge/card/return/route'
import { verifyPortOneWebhook } from '../portone-card'

const { settle } = vi.hoisted(() => ({ settle: vi.fn() }))
vi.mock('../portone-card', async original => ({ ...await original<typeof import('../portone-card')>(), cardPaymentConfig: () => ({ storeId: 's', channelKey: 'c' }), settleCardPayment: settle }))
vi.mock('@/lib/auth', () => ({ currentUser: async () => null }))
afterEach(() => vi.unstubAllEnvs())

const secret = 'whsec_' + Buffer.from('test-secret-key-0123456789').toString('base64')
const sign = (id: string, ts: string, body: string) =>
  'v1,' + createHmac('sha256', Buffer.from(secret.slice(6), 'base64')).update(`${id}.${ts}.${body}`).digest('base64')

test('accepts a correctly signed, fresh webhook and rejects tampering or replays', () => {
  const now = 1_800_000_000_000, ts = String(now / 1000), id = 'msg_1'
  const body = JSON.stringify({ type: 'Transaction.Paid', data: { paymentId: 'rc-1' } })
  expect(verifyPortOneWebhook(body, { id, timestamp: ts, signature: `v1,AAAA ${sign(id, ts, body)}` }, secret, now)?.type).toBe('Transaction.Paid')
  expect(verifyPortOneWebhook(body.replace('rc-1', 'rc-2'), { id, timestamp: ts, signature: sign(id, ts, body) }, secret, now)).toBeNull()
  expect(verifyPortOneWebhook(body, { id, timestamp: ts, signature: sign(id, ts, body) }, secret, now + 10 * 60_000)).toBeNull()
  expect(verifyPortOneWebhook(body, { id, timestamp: ts, signature: null }, secret, now)).toBeNull()
})

test('asks PortOne to resend only when the payment could not be looked up', async () => {
  vi.stubEnv('PORTONE_WEBHOOK_SECRET', secret)
  const body = JSON.stringify({ type: 'Transaction.Paid', data: { paymentId: 'rc-1' } }), ts = String(Math.floor(Date.now() / 1000))
  const send = () => POST(new Request('https://localhost:3100/api/payments/portone', { method: 'POST', body,
    headers: { 'webhook-id': 'msg_1', 'webhook-timestamp': ts, 'webhook-signature': sign('msg_1', ts, body) } }))
  settle.mockResolvedValueOnce('lookup_failed')
  expect((await send()).status).toBe(503)
  settle.mockResolvedValueOnce('paid')
  expect((await send()).status).toBe(200)
})

test('returns from the mobile card window to the public address, not the tunnel origin', async () => {
  vi.stubEnv('AUTH_BASE_URL', 'https://miro.example')
  const res = await cardReturn(new Request('https://localhost:3100/recharge/card/return'))
  expect(res.headers.get('location')).toBe('https://miro.example/recharge?card=failed')
})
