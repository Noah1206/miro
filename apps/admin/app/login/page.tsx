import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { currentAdmin, login } from '@/lib/auth'
import { asForm } from '@/lib/input'
import { isRemote, loginBlocked, loginFailed, loginPassed } from '@/lib/remote'

async function submit(form: FormData) {
  'use server'
  form = asForm(form)
  const h = await headers(), ip = h.get('cf-connecting-ip') ?? 'local'
  if (loginBlocked(ip)) redirect('/login?error=2')
  loginFailed(ip)   // 맞는지 보기 전에 센다 — 한꺼번에 여러 개를 보내 횟수를 피하지 못하게. 맞으면 지운다
  const ok = await login(String(form.get('email') ?? '').slice(0, 200), String(form.get('password') ?? '').slice(0, 200))
  if (ok) loginPassed(ip)
  redirect(!ok ? '/login?error=1' : isRemote(h) ? '/retention' : '/reports')
}
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await currentAdmin()) redirect(isRemote(await headers()) ? '/retention' : '/reports')
  const { error } = await searchParams
  return (
    <form action={submit} className="card" style={{ maxWidth: 380, margin: '80px auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
      <h1 style={{ fontSize: 18, margin: '0 0 6px' }}>운영자 로그인</h1>
      <input name="email" type="email" placeholder="이메일" required /><input name="password" type="password" placeholder="비밀번호" required />
      {error && <p role="alert" style={{ color: '#E05A7A', fontSize: 12.5, margin: 0 }}>{error === '2' ? '여러 번 틀려 잠시 막았습니다. 15분 뒤에 다시 해 주세요.' : '로그인에 실패했습니다.'}</p>}
      <button className="btn" type="submit">로그인</button>
    </form>
  )
}
