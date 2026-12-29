import { Back, Page, TransitionLink } from '@/components/ui'
import { getT } from '@/lib/i18n/server'
import { NOTICES, noticeHref } from '@/lib/notices'
import styles from './notice.module.css'

export async function generateMetadata() { const t = await getT(); return { title: t('공지사항') } }

/** 12/28 사용자: 공지사항 목록 — 새 공지가 위. 줄을 누르면 그 공지 화면으로. */
export default async function NoticeList() {
  const t = await getT()
  return (
    <Page wide light className={styles.page}><div className={styles.col}>
      <header className={styles.header}><Back href="/" /><h1>{t('공지사항')}</h1></header>
      <ul className={styles.list}>
        {[...NOTICES].sort((a, b) => b.date.localeCompare(a.date)).map(n => (
          <li key={n.id}>
            <TransitionLink href={noticeHref(n)} className={styles.row}>
              <span className={styles.rowCopy}><span className={styles.rowTitle}>{t(n.title)}</span><time className={styles.rowDate} dateTime={n.date}>{n.date.replaceAll('-', '.')}</time></span>
              <span className={styles.chevron}><svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 6 6 6-6 6" /></svg></span>
            </TransitionLink>
          </li>
        ))}
      </ul>
    </div></Page>
  )
}
