import Link from 'next/link'
import { redirect } from 'next/navigation'
import { can } from '@miro/domain'
import { currentAdmin } from '@/lib/auth'
import { listSupportThreads, supportThread } from '@/lib/support'
import { reply } from './actions'
import { isUuid } from '@/lib/input'

export const dynamic = 'force-dynamic'
const SITE = process.env.MIRO_SITE_URL ?? 'https://miroapp.app'
const kst = (d: Date | string) => new Date(d).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'short', timeStyle: 'short' })

/** 12/12 문의 채팅 — 왼쪽은 회원별 대화(답 기다리는 대화가 위), 오른쪽은 고른 대화와 답장 칸. 새 문의는 운영자 알림 채널로도 온다. */
export default async function Support({ searchParams }: { searchParams: Promise<{ user?: string }> }) {
  const admin = await currentAdmin()
  if (!admin || !can(admin.role, 'reports.view')) redirect('/login')
  const { user } = await searchParams
  const [threads, thread] = await Promise.all([listSupportThreads(), isUuid(user) ? supportThread(user) : null])
  const canReply = can(admin.role, 'reports.act')
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '320px 1fr', gap: 20, alignItems: 'start' }}>
      <section className="card" style={{ padding: 0, maxHeight: '80vh', overflowY: 'auto' }}>
        {threads.length === 0 && <p style={{ padding: 16, color: 'var(--muted)' }}>아직 문의가 없습니다.</p>}
        {threads.map(t => (
          <Link key={t.user_id} href={`/support?user=${t.user_id}`} style={{ display: 'block', padding: '12px 14px', borderBottom: '1px solid var(--line, #2a2a2a)', background: t.user_id === user ? 'rgba(255,255,255,.06)' : undefined, textDecoration: 'none', color: 'inherit' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <b style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.name || t.email || t.user_id.slice(0, 8)}</b>
              {t.waiting > 0 && <span className="tag" style={{ borderColor: 'var(--accent)', flex: 'none' }}>답 필요 {t.waiting}</span>}
            </div>
            <div style={{ color: 'var(--muted)', fontSize: 12.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.last_sender === 'operator' ? '나: ' : t.last_sender === 'bot' ? '자동: ' : ''}{t.last_body || '(사진)'}</div>
            <div style={{ color: 'var(--muted)', fontSize: 11.5 }}>{kst(t.last_at)}</div>
          </Link>
        ))}
      </section>
      <section className="card">
        {!thread ? <p style={{ color: 'var(--muted)' }}>왼쪽에서 대화를 고르세요.</p> : <>
          <p style={{ margin: '0 0 12px', color: 'var(--muted)', fontSize: 12.5 }}><b style={{ color: 'inherit' }}>{thread.user.name || '이름 없음'}</b> · {thread.user.email ?? '이메일 없음'} · 가입 {kst(thread.user.createdAt)} · <code>{thread.user.id}</code></p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: '58vh', overflowY: 'auto', marginBottom: 14 }}>
            {thread.messages.map(m => (
              <div key={m.id} style={{ alignSelf: m.sender === 'user' ? 'flex-start' : 'flex-end', maxWidth: '75%' }}>
                <div style={{ padding: '8px 12px', borderRadius: 12, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', background: m.sender === 'operator' ? 'var(--accent, #6b46e5)' : m.sender === 'bot' ? 'rgba(107,70,229,.25)' : 'rgba(255,255,255,.08)', color: m.sender === 'operator' ? '#fff' : 'inherit' }}>
                  {/* 첨부 사진은 운영 사이트 주소로 연다(관리자 콘솔은 다른 주소라 상대 경로가 안 통한다). */}
                  {/* eslint-disable-next-line @next/next/no-img-element -- 회원이 올린 첨부 사진 */}
                  {m.image && <a href={SITE + m.image} target="_blank" rel="noopener"><img src={SITE + m.image} alt="첨부 사진" style={{ display: 'block', maxWidth: 260, maxHeight: 260, borderRadius: 8, marginBottom: 6 }} /></a>}
                  {m.body}
                </div>
                <div style={{ color: 'var(--muted)', fontSize: 11, textAlign: m.sender === 'user' ? 'left' : 'right' }}>{m.sender === 'bot' ? '자동 답변 · ' : ''}{kst(m.createdAt)}{m.sender !== 'user' ? (m.readAt ? ' · 읽음' : ' · 안 읽음') : ''}</div>
              </div>
            ))}
          </div>
          {canReply && <form action={reply} style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
            <input type="hidden" name="userId" value={thread.user.id} />
            <textarea name="body" required rows={3} maxLength={2000} placeholder="답장을 적으세요 — 회원의 문의 창에 바로 보입니다" style={{ flex: 1 }} />
            <button className="btn" type="submit">보내기</button>
          </form>}
        </>}
      </section>
    </div>
  )
}
