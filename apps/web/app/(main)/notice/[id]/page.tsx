import { notFound } from 'next/navigation'
import { Back, Page, TransitionLink } from '@/components/ui'
import { getT } from '@/lib/i18n/server'
import { NOTICES } from '@/lib/notices'
import styles from '../notice.module.css'

const find = (id: string) => NOTICES.find(n => n.id === id && n.body)

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const [t, { id }] = await Promise.all([getT(), params])
  const n = find(id)
  return { title: n ? t(n.title) : t('공지사항') }
}

/** 12/28 사용자: 공지 한 건 — 위에는 < 와 제목, 아래로 본문(한국어 원문). */
export default async function NoticePage({ params }: { params: Promise<{ id: string }> }) {
  const [t, { id }] = await Promise.all([getT(), params])
  const n = find(id)
  if (!n) notFound()
  return (
    <Page wide light className={styles.page}><div className={styles.col}>
      <header className={styles.header}><Back href="/notice" /><h1>{t(n.title)}</h1></header>
      <p className={styles.date}><time dateTime={n.date}>{n.date.replaceAll('-', '.')}</time></p>
      <article lang="ko" className={styles.body}>
        {n.body!.map((b, i) => typeof b === 'string' ? <p key={i}>{b}</p>
          : 'h' in b ? <h2 key={i}>{b.h}</h2>
          : 'ul' in b ? <ul key={i}>{b.ul.map(x => <li key={x}>{x}</li>)}</ul>
          : 'table' in b ? <div key={i} className={styles.tableWrap}><table><thead><tr>{b.table[0]!.map(c => <th key={c} scope="col">{c}</th>)}</tr></thead><tbody>{b.table.slice(1).map(r => <tr key={r[0]}>{r.map(c => <td key={c}>{c}</td>)}</tr>)}</tbody></table></div>
          : <TransitionLink key={i} href={b.link[1]} className={styles.go}>{b.link[0]}<svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg></TransitionLink>)}
      </article>
      <TransitionLink href="/notice" className={styles.more}>{t('공지사항 전체 보기')}</TransitionLink>
    </div></Page>
  )
}
