import type { ReactNode } from 'react'
import { listSessions } from '@/lib/ops/archive'
import { TransitionLink } from '@/components/ui'
import { getT } from '@/lib/i18n/server'
import { ChatSideTop } from './chat-side-top'
import styles from './chat-side.module.css'

/**
 * 12/8 사용자: PC 왼쪽 사이드바 — 홈은 채팅 목록만(크랙식), 대화방은 위에 방 메뉴(children)를 두고 아래 채팅 목록(에덴식).
 * 휴대폰(1024px 아래)에선 CSS 로 숨긴다.
 */
export async function ChatSide({ userId, current, children }: { userId: string; current?: string; children?: ReactNode }) {
  const [{ items }, t] = await Promise.all([listSessions(userId, { channel: 'chat' }), getT()])
  if (!items.length && !children) return null
  return (
    <aside className={`${styles.side} ${children ? '' : styles.narrow}`} aria-label={t('채팅 목록')}>
      {children && <ChatSideTop />}
      {children}
      {items.length > 0 && <>
        <div className={styles.head}>
          <span>{t('채팅 목록')}</span>
          <TransitionLink href="/archive" className={styles.all}>{t('전체')}</TransitionLink>
        </div>
        <ul className={styles.list}>
          {items.map(c => (
            <li key={c.id}>
              <TransitionLink href={c.href ?? `/chat/${c.id}`} className={styles.item} aria-current={c.id === current ? 'page' : undefined}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {c.characterImage ? <img src={c.characterImage} alt="" className={styles.avatar} /> : <span className={styles.avatar} aria-hidden>{(c.storyTitle ?? c.characterName).slice(0, 1)}</span>}
                <span className={styles.copy}>
                  <span className={styles.name}>{c.storyTitle ?? c.characterName}</span>
                  <span className={styles.last}>{(c.lastMessage ?? '').replace(/[*_~`#>]/g, '').replace(/\s+/g, ' ').trim() || t('대화를 이어가 보세요')}</span>
                </span>
                {c.unread > 0 && <span className={styles.dot} aria-label={t('안 읽음')} />}
              </TransitionLink>
            </li>
          ))}
        </ul>
      </>}
    </aside>
  )
}
