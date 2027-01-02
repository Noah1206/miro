'use client'
import type { CSSProperties, ReactNode } from 'react'
import { msg } from '@/lib/i18n'
import { MOODS, RELATIONS } from '@/lib/genres'
import { useT } from '@/lib/i18n/client'
import profile from '@/app/(main)/my/my.module.css'

function Block({ width = '100%', height, style }: { width?: number | string; height?: number | string; style?: CSSProperties }) {
  return <div className="skeleton" style={{ width, height, ...style }} />
}

function Status({ label, children, className = 'page', style }: { label: string; children: ReactNode; className?: string; style?: CSSProperties }) {
  const t = useT()
  return <main id="main" className={className} role="status" aria-label={t(label)} aria-busy="true" style={style}>
    <div aria-hidden="true">{children}</div>
  </main>
}

export function CardGridSkeleton({ ratio = '10 / 16', count = 4 }: { ratio?: string; count?: number }) {
  return <div className="grid-2" aria-hidden="true" style={{ gap: 4, padding: '0 var(--gutter)' }}>
    {Array.from({ length: count }, (_, index) => <Block key={index} style={{ aspectRatio: ratio, borderRadius: 'var(--radius-lg)' }} />)}
  </div>
}

export function HomePageSkeleton() {
  return <Status label={msg('홈 불러오는 중')} className="page page--immersive page--wide" style={{ paddingBottom: 'calc(var(--nav-h) + var(--space-3))' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', minHeight: 40, padding: 'calc(var(--space-2) + env(safe-area-inset-top)) var(--gutter) var(--space-5)' }}>
      <Block width={30} height={30} style={{ borderRadius: 10 }} /><Block width={38} height={38} style={{ borderRadius: 19 }} />
    </div>
    <div style={{ padding: '0 var(--gutter)' }}>
      {/* 장르·관계 섹션: 제목 + 한 줄 칩 */}
      {[MOODS, RELATIONS].map((chips, index) => <div key={index} style={{ marginBottom: 20 }}>
        <Block width={36} height={24} style={{ marginBottom: 10 }} />
        <div style={{ display: 'flex', gap: 6, overflow: 'hidden', margin: '0 calc(-1 * var(--gutter))', padding: '0 var(--gutter)' }}>
          {chips.map(chip => <Block key={chip} width={chip.length * 13 + 20} height={36} style={{ flexShrink: 0, borderRadius: 16 }} />)}
        </div>
      </div>)}
    </div>
    <CardGridSkeleton ratio="3 / 4" />
  </Status>
}

export function MiroPageSkeleton() {
  return <Status label={msg('미로 불러오는 중')} className="page page--immersive page--wide" style={{ paddingBottom: 'calc(var(--nav-h) + var(--space-3))' }}>
    <div style={{ minHeight: 40, padding: 'calc(var(--space-2) + env(safe-area-inset-top)) var(--gutter) var(--space-4)' }}>
      <Block width={30} height={30} style={{ borderRadius: 10 }} />
    </div>
    <CardGridSkeleton />
  </Status>
}

export function ArchivePageSkeleton() {
  return <Status label={msg('대화 목록 불러오는 중')} className="page page--wide">
    <Block width={100} height={32} style={{ marginBottom: 24 }} />
    <Block height={52} style={{ marginBottom: 'var(--space-5)', borderRadius: 'var(--radius-lg)' }} />
    {Array.from({ length: 3 }, (_, index) => <div key={index} style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 88, padding: '10px 12px', marginBottom: 8, borderRadius: 'var(--radius-lg)', background: 'var(--color-surface-1)' }}>
      <Block width={56} height={56} style={{ flexShrink: 0, borderRadius: 18 }} />
      <div style={{ flex: 1 }}><Block width="45%" height={19} style={{ marginBottom: 8 }} /><Block width="75%" height={14} /></div>
    </div>)}
  </Status>
}

export function CreatePageSkeleton() {
  return <Status label={msg('만들기 불러오는 중')}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', minHeight: 56 }}>
      <Block width={36} height={36} style={{ borderRadius: 18 }} /><Block width={90} height={24} /><Block width={72} height={34} />
    </div>
    <div style={{ display: 'flex', gap: 12, overflow: 'hidden', padding: '12px 0 18px' }}>
      {Array.from({ length: 5 }, (_, index) => <Block key={index} width={64} height={24} style={{ flexShrink: 0 }} />)}
    </div>
    <Block width={72} height={22} style={{ marginBottom: 16 }} />
    <Block width={200} height={200} style={{ margin: '0 auto 24px', borderRadius: 'var(--radius-lg)' }} />
    {[0, 1, 2].map(index => <div key={index} style={{ marginBottom: 18 }}><Block width={64} height={16} style={{ marginBottom: 8 }} /><Block height={index === 2 ? 112 : 48} style={{ borderRadius: 'var(--radius-md)' }} /></div>)}
  </Status>
}

export function MyPageSkeleton() {
  return <Status label={msg('내 정보 불러오는 중')} className={`page page--wide ${profile.page}`}>
    <div className={profile.content}>
    <div className={profile.header}><Block width={88} height={34} /><Block width={24} height={24} /></div>
    <div className={profile.profile}>
      <Block width={64} height={64} style={{ flexShrink: 0, borderRadius: 32 }} />
      <div style={{ flex: 1 }}><Block width="60%" height={24} style={{ marginBottom: 8 }} /><Block width="85%" height={14} /></div>
      <Block width={62} height={44} style={{ flexShrink: 0, borderRadius: 8 }} />
    </div>
    <div className={profile.stats} style={{ marginBottom: 24 }}>{[0, 1, 2].map(index => <div key={index} style={{ alignItems: 'center' }}><Block width={48} height={14} /><Block width={24} height={25} /></div>)}</div>
    <Block height={178} style={{ borderRadius: 12 }} />
    <div className={profile.sections}>{[0, 1].map(index => <div key={index}><Block width={64} height={20} style={{ margin: '0 4px 10px' }} /><Block height={index ? 232 : 129} style={{ borderRadius: 12 }} /></div>)}</div>
    </div>
  </Status>
}

/* 10/27 — 탭 밖 화면도 누르자마자 뼈대가 뜬다(그전엔 서버 렌더가 끝날 때까지 이전 화면이 멈춰 있었다). 라벨은 있는 번역 '불러오는 중'. */

/** 대화방·문자방 — 머리, 서술·말풍선이 번갈아 쌓인 대화, 입력창. */
export function RoomPageSkeleton() {
  return <Status label={msg('불러오는 중')}>
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: 'calc(100dvh - 2 * var(--space-5))' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 48, marginBottom: 'var(--space-5)' }}>
        <Block width={32} height={32} style={{ borderRadius: 16 }} /><Block width={96} height={20} />
      </div>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', gap: 22 }}>
        {[64, 96, 64].map((height, index) => <div key={index} style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <Block width={32} height={32} style={{ flexShrink: 0, borderRadius: 16 }} />
            <Block width="62%" height={height} style={{ borderRadius: 'var(--radius-chat)' }} />
          </div>
          <Block width="44%" height={44} style={{ alignSelf: 'flex-end', borderRadius: 'var(--radius-chat)' }} />
        </div>)}
      </div>
      <Block height={52} style={{ marginTop: 'var(--space-5)', borderRadius: 'var(--radius-lg)' }} />
    </div>
  </Status>
}

/** 캐릭터 소개 — 큰 사진, 이름·한 줄 소개, 본문. */
export function CharacterPageSkeleton() {
  return <Status label={msg('불러오는 중')} className="page page--immersive character-detail-theme">
    {/* 실제 화면과 같은 틀(globals.css .detail-top) — 컴퓨터에서는 사진 | 글 두 칸이라, 다 불러왔을 때 옆으로 튀지 않는다. */}
    <div className="detail-top">
    <div className="detail-top-media"><Block style={{ aspectRatio: '4 / 5', maxHeight: '70dvh', borderRadius: 0 }} /></div>
    <div className="detail-top-info" style={{ padding: '18px var(--gutter) 0' }}>
      <Block width={140} height={34} style={{ marginBottom: 12 }} />
      <Block width="80%" height={18} style={{ marginBottom: 8 }} />
      <Block width="55%" height={14} style={{ marginBottom: 24 }} />
      {[100, 92, 96, 70].map((width, index) => <Block key={index} width={`${width}%`} height={14} style={{ marginBottom: 10 }} />)}
    </div>
    </div>
  </Status>
}

/** 탐색·검색 결과 — 검색창, 칩 한 줄, 카드 격자. */
export function ExplorePageSkeleton() {
  return <Status label={msg('불러오는 중')} className="page page--immersive page--wide" style={{ paddingBottom: 'calc(var(--nav-h) + var(--space-3))' }}>
    <div style={{ padding: 'calc(var(--space-2) + env(safe-area-inset-top)) var(--gutter) var(--space-4)' }}>
      <Block height={44} style={{ marginBottom: 14, borderRadius: 22 }} />
      <div style={{ display: 'flex', gap: 6, overflow: 'hidden' }}>
        {[72, 64, 80, 56, 68].map((width, index) => <Block key={index} width={width} height={34} style={{ flexShrink: 0, borderRadius: 16 }} />)}
      </div>
    </div>
    <CardGridSkeleton ratio="3 / 4" />
  </Status>
}
