import { getT } from '@/lib/i18n/server'
import { Page, PageHeader } from '@/components/ui'
import { currentUser } from '@/lib/auth'
import { listWorlds } from '@/lib/worldchat/server'
import { isBlocked, myPools, mySeats } from '@/lib/worldchat/participants'
import { BlockToggle } from './block-toggle'
import { PoolEnter } from './pool-enter'

export const dynamic = 'force-dynamic'

/** 12/5 월드챗 목록 — 제작자가 만든 세계에 들어가 대화와 버튼으로 플레이한다. 캐릭터챗과 별개 제품. */
export default async function WorldChat() {
  const [t, user] = await Promise.all([getT(), currentUser()])
  const [list, seats, pools, blocked] = await Promise.all([listWorlds(user?.id ?? null), user ? mySeats(user.id) : Promise.resolve([]), user ? myPools(user.id) : Promise.resolve([]), user ? isBlocked(user.id) : Promise.resolve(false)])
  return (
    <Page wide light style={{ paddingBottom: 'calc(var(--nav-h) + var(--space-5))' }}>
      <PageHeader title={t('월드챗')} lead={t('말하면 세계가 변하고, 돌아오면 세계가 진행돼 있어요.')} />
      {user && <a href="/worldchat/studio" style={{ display: 'inline-block', marginBottom: 'var(--space-4)', padding: '8px 14px', borderRadius: 10, background: 'var(--color-accent)', color: 'var(--color-accent-on)', fontSize: 14, fontWeight: 700, textDecoration: 'none' }}>{t('월드 만들기')}</a>}
      {pools.length > 0 && (
        <section style={{ marginBottom: 'var(--space-5)' }}>
          <h2 style={{ fontSize: 16, margin: '0 0 8px' }}>{t('제작자 배치')}</h2>
          <div style={{ display: 'grid', gap: 8 }}>
            {pools.map(p => <div key={p.slug + p.kind} style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', fontSize: 14 }}><b>{p.title}</b><span>{p.nickname}</span><PoolEnter slug={p.slug} kind={p.kind} label={p.label} /></div>)}
          </div>
        </section>
      )}
      {seats.length > 0 && (
        <section style={{ marginBottom: 'var(--space-5)' }}>
          <h2 style={{ fontSize: 16, margin: '0 0 8px' }}>{t('내 참여')}</h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {seats.map(s => <a key={s.id} href={`/w/${s.slug}/p/${s.id}`} style={{ padding: '8px 12px', borderRadius: 10, background: 'var(--color-surface-2)', color: 'var(--color-text-primary)', textDecoration: 'none', fontSize: 14 }}>
              {s.title} · {s.nickname}{s.status === 'pending' ? ` · ${t('수락 대기')}` : ''}</a>)}
          </div>
        </section>
      )}
      {user && <BlockToggle initial={blocked} />}
      {list.length === 0
        ? <p className="t-caption" style={{ color: 'var(--color-text-secondary)' }}>{t('아직 공개된 월드가 없어요.')}</p>
        : <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 'var(--space-4)' }}>
            {list.map(w => (
              <div key={w.slug} style={{ display: 'grid', gap: 8 }}>
              <a href={`/w/${w.slug}`} style={{ display: 'block', padding: 'var(--space-4)', borderRadius: 14, background: 'var(--color-surface-2)', color: 'var(--color-text-primary)', textDecoration: 'none' }}>
                <div style={{ fontSize: 12, color: 'var(--color-text-tertiary)' }}>{w.adult ? '19 · ' : ''}{w.shared ? `${t('함께하는 세계')} · ` : ''}{w.genre}{w.draft ? ` · ${t('비공개')}` : ''}</div>
                <div style={{ fontSize: 18, fontWeight: 800, margin: '4px 0 6px' }}>{w.title}</div>
                <div style={{ fontSize: 14, color: 'var(--color-text-secondary)', lineHeight: 1.5 }}>{w.subtitle}</div>
              </a>
              {!w.draft && !w.shared && <a href={`/w/${w.slug}/apply`} style={{ fontSize: 13, color: 'var(--color-text-tertiary)', textDecoration: 'none', paddingLeft: 4 }}>{t('다른 플레이어의 세계에 참여자로 들어가기')} →</a>}
              </div>
            ))}
          </div>}
    </Page>
  )
}
