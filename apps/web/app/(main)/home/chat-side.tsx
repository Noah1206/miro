import { listSessions } from '@/lib/ops/archive'
import { TransitionLink } from '@/components/ui'
import { getT } from '@/lib/i18n/server'
import styles from './chat-side.module.css'

/** 12/8 사용자(크랙처럼): PC 홈 왼쪽 사이드바에 채팅 목록 — 사진·작품 이름·마지막 말. 휴대폰에선 CSS 로 숨긴다. */
export async function HomeChatSide({ userId }: { userId: string }) {
  const [{ items }, t] = await Promise.all([listSessions(userId, { channel: 'chat' }), getT()])
  if (!items.length) return null
  return (
    <aside className={styles.side} aria-label={t('채팅 목록')}>
      <div className={styles.head}>
        <span>{t('채팅 목록')}</span>
        <TransitionLink href="/archive" className={styles.all}>{t('전체')}</TransitionLink>
      </div>
      <ul className={styles.list}>
        {items.map(c => (
          <li key={c.id}>
            <TransitionLink href={c.href ?? `/chat/${c.id}`} className={styles.item}>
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
    </aside>
  )
}
