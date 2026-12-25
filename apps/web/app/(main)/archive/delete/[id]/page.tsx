import { notFound, redirect } from 'next/navigation'
import { and, eq } from 'drizzle-orm'
import { db, characters, roleplaySessions } from '@miro/db'
import { POLICY } from '@miro/config'
import { currentUser } from '@/lib/auth'
import { ButtonLink, Page } from '@/components/ui'
import { SubmitButton } from '@/components/ui/submit-button'
import { confirmDelete } from '../../actions'
import { withParticle } from '@/lib/format'
import { getLanguage, getT } from '@/lib/i18n/server'
import { isUuid } from '@/lib/uuid'

/** n49 — 삭제 확인. 무엇이 사라지고 언제까지 되돌릴 수 있는지, 확정과 취소. */
export default async function DeleteConfirm({ params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser()
  if (!user) redirect('/login')
  const { id } = await params
  if (!isUuid(id)) notFound()
  const [row] = await db.select({ name: characters.name, deletedAt: roleplaySessions.deletedAt }).from(roleplaySessions).innerJoin(characters, eq(characters.id, roleplaySessions.characterId))
    .where(and(eq(roleplaySessions.id, id), eq(roleplaySessions.userId, user.id))).limit(1)
  if (!row) notFound()
  if (row.deletedAt) redirect('/archive?deleted=1')
  const [t, language] = await Promise.all([getT(), getLanguage()])
  return (
    <Page wide style={{ paddingTop: 'var(--space-7)' }}>
      <div className="pc-cols">
      <h1 className="t-title-2 t-quote" style={{ marginBottom: 14 }}>{t('{name}의 시간을 지울까요?', { name: language === 'ko' ? withParticle(row.name, '과', '와', '와') : row.name })}</h1>
      <div>
      <ul className="t-body" style={{ color: 'var(--color-text-secondary)', lineHeight: 1.85, paddingLeft: 18, margin: '0 0 var(--space-6)' }}>
        <li>{t('대화, 세계·관계·사건 상태, 기억이 목록에서 사라집니다.')}</li>
        <li>{t('{n}일 동안은 복구를 요청할 수 있으며, 그 뒤 영구 삭제됩니다.', { n: POLICY.retention.deletedSessionDays })}</li>
        <li>{t('캐릭터 자체는 남습니다.')}</li>
      </ul>
      <form action={confirmDelete.bind(null, id)} style={{ display: 'flex', gap: 10 }}>
        <ButtonLink href="/archive" direction="back" variant="secondary" style={{ flex: 1 }}>{t('취소')}</ButtonLink>
        <SubmitButton variant="destructive" full style={{ flex: 1 }}>{t('삭제 확정')}</SubmitButton>
      </form>
      </div>
      </div>
    </Page>
  )
}
