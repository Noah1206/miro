'use client'

import { useState } from 'react'

import { characterImageSources, ownImagePath, type ImageSize } from '@/lib/character-image'
import styles from './character-visual.module.css'

// 12/22 주소 계산은 서버 화면도 쓰게 lib/character-image 로 — 기존 가져오기(이 파일에서)는 그대로 된다.
export { characterImageSources, ownImagePath }

export function CharacterPhoto({ src, alt, size, sizes, width, height, loading = 'lazy', style, onReady }: {
  src: string; alt: string; size: ImageSize; sizes: string; width: number; height: number
  loading?: 'eager' | 'lazy'; style?: React.CSSProperties
  /** 11/6: 다 받고 그릴 준비가 끝났을 때(이미 캐시에 있어도 한 번) — 카드 자동 넘김이 준비된 사진으로만 넘어가게. */
  onReady?: () => void
}) {
  const [failed, setFailed] = useState(false)
  const sources = failed ? { src: ownImagePath(src) ?? src } : characterImageSources(src, size)
  return (
    <img src={sources.src} srcSet={'srcSet' in sources ? sources.srcSet : undefined}
      sizes={'srcSet' in sources ? sizes : undefined} alt={alt} width={width} height={height}
      loading={loading} fetchPriority={loading === 'eager' ? 'high' : undefined} decoding="async" onError={() => setFailed(true)} style={style}
      ref={onReady ? el => { if (el?.complete && el.naturalWidth) el.decode().then(onReady, onReady) } : undefined}
      onLoad={onReady ? e => { e.currentTarget.decode().then(onReady, onReady) } : undefined} />
  )
}

/**
 * 캐릭터 비주얼.
 *
 * 대표 사진이 있으면 그 사진을, 없으면 이름의 글자로 존재감을 만든다 — 장식 Gradient 는 쓰지 않는다.
 * 호출부가 characters.images[0]에서 대표 사진을 정한다.
 * (Supabase Storage 의 공개 URL, 만들기에서 올린 사진).
 */
export function CharacterVisual({ name, accent, slug, photo, photos, active = 0, onPhotoReady, ratio = '4 / 5', size = 'thumbnail', loading = 'lazy', shared = true, scrim = true, whole = false, className, style }: {
  name: string; accent: string | null; slug: string
  /** 대표 사진 경로. 없으면 글자 자리표시. */
  photo?: string | null
  /** 11/6: 카드 자동 넘김 — 사진을 겹쳐 두고 active 장만 보인다(src 를 바꾸면 새로 받는 동안 깜빡였다). */
  photos?: string[]; active?: number; onPhotoReady?: (i: number) => void
  ratio?: string; size?: ImageSize; loading?: 'eager' | 'lazy'; shared?: boolean; scrim?: boolean; className?: string
  /** 12/29 PC 에서 그림을 자르지 않고 전부 보인다 — 표지 비율이 1:1·4:5·2:3 으로 달라 그림 속 제목이 잘렸다. 남는 가장자리는 같은 그림을 흐리게 채운다. 휴대폰은 그대로. */
  whole?: boolean; style?: React.CSSProperties
}) {
  const shown = photos?.[active] ?? photo
  // whole(작품 카드) — PC 고해상도 화면은 1080, 휴대폰(3배 화면 440px 까지)은 전처럼 640 을 고르는 폭.
  const fileSize = whole && size === 'thumbnail' ? 'card' : size
  const sizes = size === 'detail' ? '(max-width: 768px) 100vw, 720px' : whole ? '(max-width: 600px) 48vw, 400px' : '(max-width: 600px) 50vw, 320px'
  return (
    <div aria-hidden="true" className={`${whole ? styles.whole : ''} ${className ?? ''}`.trim() || undefined} style={{
      position: 'relative', aspectRatio: ratio, width: '100%', overflow: 'hidden', borderRadius: 'var(--radius-lg)',
      background: 'var(--color-surface-1)',
      viewTransitionName: shared ? `hero-${slug}` : undefined, ...style,
    }}>
      {whole && shown && <div className={styles.backdrop}>
        <CharacterPhoto key={shown} src={shown} alt="" size="thumbnail" loading={loading} sizes="100px" width={880} height={1168} />
      </div>}
      {photos && photos.length > 1 ? photos.map((src, i) => (
        <CharacterPhoto key={src} src={src} alt="" size={fileSize} loading={loading} sizes={sizes}
          width={880} height={1168}
          style={{ position: 'absolute', inset: -1, width: 'calc(100% + 2px)', height: 'calc(100% + 2px)', objectFit: 'cover', objectPosition: 'center 25%', opacity: i === active ? 1 : 0 }} onReady={() => onPhotoReady?.(i)} />
      )) : photo ? (
        <CharacterPhoto key={photo} src={photo} alt="" size={fileSize} loading={loading} sizes={sizes}
          width={880} height={1168}
          style={{ position: 'absolute', inset: -1, width: 'calc(100% + 2px)', height: 'calc(100% + 2px)', objectFit: 'cover', objectPosition: 'center 25%' }} />
      ) : (
        <span className="t-name" style={{ position: 'absolute', right: -6, bottom: -22, fontSize: 'clamp(120px, 42vw, 240px)', lineHeight: 1, color: accent ?? 'var(--color-surface-3)', opacity: 0.16, letterSpacing: '-0.06em', userSelect: 'none' }}>
          {name.slice(0, 1)}
        </span>
      )}
      {scrim && <div className="scrim" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '45%' }} />}
    </div>
  )
}
