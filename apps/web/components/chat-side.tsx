import type { ReactNode } from 'react'
import { listSessions } from '@/lib/ops/archive'
import { LogoMark, TransitionLink } from '@/components/ui'
import { LoginGate } from '@/components/ui/login-sheet'
import { NAV_ITEMS } from '@/components/ui/nav-items'
import { getT } from '@/lib/i18n/server'
import { ChatSideTop } from './chat-side-top'
import { SideRecharge } from './side-recharge'
import { SideResizer } from './side-resizer'

/** 만들기는 메뉴 줄이 아니라 따로 버튼으로(12/23 사용자: 메뉴 맨 위, 홈 위). */
const MAKE_HREF = '/my/characters'
const make = NAV_ITEMS.find(it => it.href === MAKE_HREF)
/** 12/31 사용자: 메뉴에는 홈·탐색만(대화·팔로우 줄 삭제), 내 프로필과 토큰 충전하기는 사이드바 맨 밑에(휴대폰 하단 탭은 그대로). */
const profile = NAV_ITEMS.find(it => it.href === '/my')!
const SIDE_ITEMS = NAV_ITEMS.filter(it => it.href === '/' || it.href === '/explore')
import styles from './chat-side.module.css'

/**
 * 12/8 사용자: PC 왼쪽 사이드바 — 홈은 채팅 목록만(크랙식), 대화방은 위에 방 메뉴(children)를 두고 아래 채팅 목록(에덴식).
 * 휴대폰(768px 아래)에선 CSS 로 숨긴다.
 * 12/28 사용자: 로그인 전에도 나온다(userId 없이) — 최근 대화는 없고, 로그인이 필요한 칸(충전·만들기)은 누르면 로그인 시트.
 */
export async function ChatSide({ userId, current, children, list: wantList = true, active = '/' }: { userId?: string; current?: string; children?: ReactNode; /** 12/8 사용자: 대화방 사이드바엔 채팅 목록 없이 메뉴만. */ list?: boolean; /** 12/16 주요 메뉴에서 진하게 보일 칸(홈·탐색). */ active?: string }) {
  const list = wantList && !!userId
  const [{ items }, t] = await Promise.all([userId && list ? listSessions(userId, { channel: 'chat' }) : { items: [] }, getT()])
  /** 로그인 전에 로그인이 필요한 칸은 링크 대신 시트를 여는 버튼. */
  const gated = (it: { auth?: boolean }) => !userId && !!it.auth
  return (
    <aside className={`${styles.side} ${children ? '' : styles.narrow}`} aria-label={t('채팅 목록')} data-chrome>
      {children && <ChatSideTop />}
      {children}
      {/* 12/16 사용자: 로고는 사이드바 맨 위로 — 위 헤더는 사이드바 오른쪽부터(chat-side.module.css). */}
      {!children && <SideResizer />}
      {!children && <div className={styles.top}><TransitionLink href="/" className={styles.brand} aria-label={t('홈')}><LogoMark size={22} /><span>MIRO</span></TransitionLink></div>}
      {/* 12/16 사용자: 홈 사이드바엔 채팅 목록 위에 주요 메뉴(만들기 버튼, 홈·탐색)도 — 넉넉한 여백의 큰 줄로. 위 헤더 메뉴는 그대로 둔다. */}
      {!children && <nav aria-label={t('주요')} className={styles.mainNav} data-side-nav>
        {/* 12/23 사용자: 만들기는 홈 위, 메뉴 맨 위로 — 진한 보라 바탕, 로고를 닮은 흰 네 잎 안의 보라 +(옅은 바탕은 사용자가 바꾸라고 함). */}
        {make && (() => {
          const inner = <><svg aria-hidden width="28" height="28" viewBox="0 0 24 24" fill="currentColor"><path d="M12 3.6a5.6 5.6 0 0 1 8.4 8.4 5.6 5.6 0 0 1-8.4 8.4A5.6 5.6 0 0 1 3.6 12 5.6 5.6 0 0 1 12 3.6Z" /><path d="M12 8.4v7.2M8.4 12h7.2" stroke="var(--color-lavender-600)" strokeWidth="2" strokeLinecap="round" /></svg><span>{t(make.label)}</span></>
          return gated(make) ? <LoginGate next={make.href} className={styles.makeButton}>{inner}</LoginGate>
            : <TransitionLink href={make.href} className={styles.makeButton} aria-current={make.href === active ? 'page' : undefined}>{inner}</TransitionLink>
        })()}
        {SIDE_ITEMS.map(it => <TransitionLink key={it.href} href={it.href} className={styles.navRow} aria-current={it.href === active ? 'page' : undefined}>
          <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd" clipRule="evenodd">{it.icon}</svg>
          <span>{t(it.label)}</span>
        </TransitionLink>)}
      </nav>}
      {/* 12/16 사용자: 채팅 내역은 선 아래 따로 '최근 대화' 섹션 — 접기(⌄), 없으면 빈 안내(12/17 오른쪽 '전체' 링크는 지움). */}
      {list && <details className={styles.recent} open>
        <summary className={styles.recentHead}>
          <span className={styles.recentTitle}>{t('최근 대화')}<svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg></span>
        </summary>
        {items.length === 0 ? <p className={styles.empty}>{t('표시할 최근 대화가 없어요')}</p> : <ul className={styles.list}>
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
        </ul>}
      </details>}
      {/* 12/31 사용자: 맨 밑에 내 프로필, 그 아래 토큰 충전하기 — 채팅 목록이 길어도 늘 보이게 바닥에 붙인다. */}
      {!children && <div className={styles.foot}>
        <TransitionLink href={profile.href} className={styles.navRow} aria-current={profile.href === active ? 'page' : undefined}>
          <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd" clipRule="evenodd">{profile.icon}</svg>
          <span>{t('내 프로필')}</span>
        </TransitionLink>
        <SideRecharge signedIn={!!userId} className={styles.navRow} />
      </div>}
    </aside>
  )
}
