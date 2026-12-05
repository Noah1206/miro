import { getT } from '@/lib/i18n/server'
import { Page, PageHeader } from '@/components/ui'
import { currentUser } from '@/lib/auth'
import { listWorlds } from '@/lib/worldchat/server'

export const dynamic = 'force-dynamic'

/** 12/5 월드챗 목록 — 제작자가 만든 세계에 들어가 대화와 버튼으로 플레이한다. 캐릭터챗과 별개 제품. */
export default async function WorldChat() {
  const [t, user] = await Promise.all([getT(), currentUser()])
  const list = await listWorlds(user?.id ?? null)
  return (
    <Page wide light style={{ paddingBottom: 'calc(var(--nav-h) + var(--space-5))' }}>
      <PageHeader title={t('월드챗')} lead={t('말하면 세계가 변하고, 돌아오면 세계가 진행돼 있어요.')} />
      {user && <a href="/worldchat/studio" style={{ display: 'inline-block', marginBottom: 'var(--space-4)', padding: '8px 14px', borderRadius: 10, background: 'var(--color-accent)', color: 'var(--color-accent-on)', fontSize: 14, fontWeight: 700, textDecoration: 'none' }}>{t('월드 만들기')}</a>}
      {list.length === 0
        ? <p className="t-caption" style={{ color: 'var(--color-text-secondary)' }}>{t('아직 공개된 월드가 없어요.')}</p>
        : <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 'var(--space-4)' }}>
            {list.map(w => (
              <a key={w.slug} href={`/w/${w.slug}`} style={{ display: 'block', padding: 'var(--space-4)', borderRadius: 14, background: 'var(--color-surface-2)', color: 'var(--color-text-primary)', textDecoration: 'none' }}>
                <div style={{ fontSize: 12, color: 'var(--color-text-tertiary)' }}>{w.genre}{w.draft ? ` · ${t('비공개')}` : ''}</div>
                <div style={{ fontSize: 18, fontWeight: 800, margin: '4px 0 6px' }}>{w.title}</div>
                <div style={{ fontSize: 14, color: 'var(--color-text-secondary)', lineHeight: 1.5 }}>{w.subtitle}</div>
              </a>
            ))}
          </div>}
    </Page>
  )
}
