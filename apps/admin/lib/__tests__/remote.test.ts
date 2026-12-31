import { expect, it, vi } from 'vitest'
import { isRemote, loginBlocked, loginFailed, loginPassed, openRemotely } from '../remote'
import { middleware } from '../../middleware'
vi.mock('next/server', () => ({ NextResponse: Object.assign(class extends Response {}, { next: () => new Response('next'), redirect: (u: string) => Response.redirect(new URL(u), 307) }) }))
const head = (h: Record<string, string>) => new Headers(h)
const go = (path: string, h: Record<string, string>, method = 'GET') => middleware({ headers: head(h), method, nextUrl: { pathname: path } } as never) as Response
it('trusts only this Mac: any other host, or anything through the tunnel, is remote', () => {
  expect(isRemote(head({ host: '127.0.0.1:3200' }))).toBe(false)
  for (const h of [{ host: 'admin.miroapp.app' }, { host: 'evil.test:3200' }, {}, { host: '127.0.0.1:3200', 'cf-connecting-ip': '1.2.3.4' }, { host: 'localhost', 'cf-ray': 'x' }]) expect(isRemote(head(h as never))).toBe(true)
})
it('opens only the statistics pages from outside', async () => {
  const out = { host: 'admin.miroapp.app' }
  for (const p of ['/retention', '/visitors', '/funnel', '/login']) expect(await go(p, out).text()).toBe('next')
  for (const p of ['/', '/payments', '/payouts', '/live/u/1', '/retention/../payments', '/retention/x']) { expect(openRemotely(p)).toBe(false); expect(go(p, out).status).toBe(307) }
  expect(go('/payments', { ...out, 'cf-ray': 'x' }).headers.get('location')).toBe('https://admin.miroapp.app/retention')
  expect([go('/payments', out, 'POST').status, go('/api/live/stream', out).status]).toEqual([404, 404])
  expect(await go('/payments', { host: '127.0.0.1:3200' }).text()).toBe('next')
})
it('stops password guessing after five misses from one address, for fifteen minutes', () => {
  for (let i = 0; i < 4; i++) loginFailed('a', 1000)
  expect(loginBlocked('a', 1000)).toBe(false); loginFailed('a', 1000)
  expect([loginBlocked('a', 2000), loginBlocked('b', 2000), loginBlocked('a', 1000 + 15 * 60_000)]).toEqual([true, false, false])
  loginPassed('a'); expect(loginBlocked('a', 2000)).toBe(false)
  for (let i = 0; i < 50; i++) loginFailed(`x${i}`, 5000)
  expect(loginBlocked('new', 5000)).toBe(true)
})
