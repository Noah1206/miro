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
export async function ChatSide({ userId, current, children, list = true }: { userId: string; current?: string; children?: ReactNode; /** 12/8 사용자: 대화방 사이드바엔 채팅 목록 없이 메뉴만. */ list?: boolean }) {
  const [{ items }, t] = await Promise.all([list ? listSessions(userId, { channel: 'chat' }) : { items: [] }, getT()])
  if (!items.length && !children) return null
  return (
    <aside className={`${styles.side} ${children ? '' : styles.narrow}`} aria-label={t('채팅 목록')}>
      {children && <ChatSideTop />}
      {children}
      {items.length > 0 && <>
        {/* 12/8 사용자: 제목은 위 메뉴(홈·탐색)와 같은 굵은 글씨로 더 크게, '전체' 글자는 삭제. */}
        <h2 className={styles.head}>{t('채팅 목록')}</h2>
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
