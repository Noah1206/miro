import type { ReactNode } from 'react'
import { listSessions } from '@/lib/ops/archive'
import { LogoMark, TransitionLink } from '@/components/ui'
import { NAV_ITEMS } from '@/components/ui/nav-items'
import { msg } from '@/lib/i18n'
import { getT } from '@/lib/i18n/server'
import { ChatSideTop } from './chat-side-top'
import { SideResizer } from './side-resizer'

/** 12/16 사용자: 만들기는 사이드바 맨 아래 버튼으로 따로. */
const MAKE_HREF = '/my/characters'
const make = NAV_ITEMS.find(it => it.href === MAKE_HREF)
/** 12/23 사용자: 팔로우(크리에이터 작품 모음)는 사이드바에만 — NAV_ITEMS 에 넣으면 휴대폰 하단 탭에도 생긴다. 프로필 바로 위. */
const FOLLOW = { href: '/following', label: msg('팔로우'),
  icon: <path d="M10 3.5a4 4 0 1 1 0 8 4 4 0 0 1 0-8ZM2 20.5c0-3.9 3.6-6.8 8-6.8s8 2.9 8 6.8v.5H2v-.5ZM19 5.5h1.6V8H23v1.6h-2.4V12H19V9.6h-2.4V8H19Z" /> }
const SIDE_ITEMS = NAV_ITEMS.filter(it => it.href !== MAKE_HREF).flatMap(it => it.href === '/my' ? [FOLLOW, it] : [it])
import styles from './chat-side.module.css'

/**
 * 12/8 사용자: PC 왼쪽 사이드바 — 홈은 채팅 목록만(크랙식), 대화방은 위에 방 메뉴(children)를 두고 아래 채팅 목록(에덴식).
 * 휴대폰(768px 아래)에선 CSS 로 숨긴다.
 */
export async function ChatSide({ userId, current, children, list = true, active = '/home' }: { userId: string; current?: string; children?: ReactNode; /** 12/8 사용자: 대화방 사이드바엔 채팅 목록 없이 메뉴만. */ list?: boolean; /** 12/16 주요 메뉴에서 진하게 보일 칸(홈·탐색). */ active?: string }) {
  const [{ items }, t] = await Promise.all([list ? listSessions(userId, { channel: 'chat' }) : { items: [] }, getT()])
  return (
    <aside className={`${styles.side} ${children ? '' : styles.narrow}`} aria-label={t('채팅 목록')} data-chrome>
      {children && <ChatSideTop />}
      {children}
      {/* 12/16 사용자: 로고는 사이드바 맨 위로 — 위 헤더는 사이드바 오른쪽부터(chat-side.module.css). */}
      {!children && <SideResizer />}
      {!children && <div className={styles.top}><TransitionLink href="/home" className={styles.brand} aria-label={t('홈')}><LogoMark size={26} /><span>MIRO</span></TransitionLink></div>}
      {/* 12/16 사용자: 홈 사이드바엔 채팅 목록 위에 주요 메뉴(홈·탐색·대화·팔로우·프로필, 만들기 버튼)도 — 넉넉한 여백의 큰 줄로. 위 헤더 메뉴는 그대로 둔다. */}
      {!children && <nav aria-label={t('주요')} className={styles.mainNav} data-side-nav>
        {SIDE_ITEMS.map(it => <TransitionLink key={it.href} href={it.href} className={styles.navRow} aria-current={it.href === active ? 'page' : undefined}>
          <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd" clipRule="evenodd">{it.icon}</svg>
          <span>{t(it.label)}</span>
        </TransitionLink>)}
        {/* 12/16 사용자: 만들기는 메뉴 줄 바로 밑에 붙은 라벤더 그라데이션 버튼 — 안의 정렬은 메뉴 줄과 같게, 높이는 조금 낮게. */}
        {make && <TransitionLink href={make.href} className={styles.makeButton} aria-current={make.href === active ? 'page' : undefined}>
          {/* 12/16 사용자: 아이콘은 흰 네모 바탕 없이 + 만. */}
          <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
          <span>{t(make.label)}</span>
        </TransitionLink>}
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
    </aside>
  )
}
