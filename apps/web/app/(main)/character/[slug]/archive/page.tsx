import { notFound, redirect } from 'next/navigation'
import { pinnedBlocked } from '@/lib/home'
import { eq } from 'drizzle-orm'
import { characters, db } from '@miro/db'
import { fillCharacterMacros } from '@miro/domain'
import { currentUser } from '@/lib/auth'
import { getCharacterByKey } from '@/lib/characters'
import { homeUnveilEnabled } from '@/lib/home-mode'
import { explicitText, VEILED_LINE } from '@/lib/explicit-text'
import { safePhotos, veilSrc } from '@/lib/unveil-photo'
import { coverTitle } from '@/lib/editorial/cover-title'
import { workAssets } from '@/lib/play/assets'
import { getT } from '@/lib/i18n/server'
import { Back, Page, TransitionLink } from '@/components/ui'
import { CharacterPhoto } from '@/components/character-visual'
import { AssetGallery } from '../assets'
import { siteUrl } from '@/lib/work-site'

/**
 * 12/8 작품 기록관 — 제작자들이 작품마다 바깥 사이트(세계관·지도·인물 기록·OST)를 따로 만들어 홍보하던 것을 작품 안으로.
 * 보는 건 무료(턴을 쓰지 않는다). 세계관·플레이 가이드·인물·제작자 문서·음악·에셋을 한 페이지에.
 * 언베일을 안 켠 사람에겐 노골적인 글은 가림 문구, 언베일 그림은 자리표시(작품 상세와 같은 규칙).
 */
export default async function WorkArchive({ params }: { params: Promise<{ slug: string }> }) {
  const t = await getT()
  const user = await currentUser()
  const { slug } = await params
  const c = await getCharacterByKey(slug, user?.id ?? null)
  if (!c) notFound()
  if (await pinnedBlocked(c, user?.id ?? null)) redirect(`/character/${slug}`)   // 12/28 19 인증 전에는 작품 화면의 인증 안내로
  const [unveil, [extra]] = await Promise.all([
    homeUnveilEnabled(user?.id ?? null),
    db.select({ archive: characters.archive, site: characters.archiveSite, cast: characters.ensembleCast, castPhotos: characters.ensemblePhotos, bgm: characters.bgm, situation: characters.situationImages, playGuide: characters.playGuide })
      .from(characters).where(eq(characters.id, c.id)).limit(1),
  ])
  if (!extra) notFound()
  const text = (s: string | null | undefined) => { const v = fillCharacterMacros(s ?? '', c.name, '당신').trim(); return !unveil && explicitText(v) ? t(VEILED_LINE) : v }
  const img = (src: string | null | undefined) => (src ? (veilSrc(src, unveil) as string) : null)
  const cover = (unveil ? c.images : safePhotos(c.images, c.coverUnveil))[0] ?? null
  const assets = workAssets(extra.situation, unveil)
  const people = [
    { name: c.name, photo: cover, meta: [c.age && (/^\d+$/.test(c.age) ? t('{age}세', { age: c.age }) : c.age), c.occupation].filter(Boolean).join(' · ') },
    ...extra.cast.map(p => ({ name: p.name, photo: img(extra.castPhotos[p.name]), meta: [p.age, p.occupation].filter(Boolean).join(' · ') })),
  ]
  const sections = [
    extra.site && { id: 'site', label: t('제작자 기록관') },
    c.worldSetting?.trim() && { id: 'world', label: t('세계관') },
    extra.playGuide.trim() && { id: 'guide', label: t('플레이 가이드') },
    { id: 'people', label: t('인물 기록') },
    extra.archive.length > 0 && { id: 'docs', label: t('기록 문서') },
    extra.bgm.length > 0 && { id: 'music', label: t('음악') },
    assets.length > 0 && { id: 'assets', label: t('에셋') },
  ].filter(Boolean) as Array<{ id: string; label: string }>
  const h2 = { fontSize: 18, fontWeight: 700, margin: '0 0 12px' } as const
  const prose = { whiteSpace: 'pre-wrap', lineHeight: 1.7, color: 'var(--color-text-secondary)', margin: 0, fontSize: 15 } as const
  const block = { padding: '28px var(--gutter) 0', scrollMarginTop: 72 } as const

  return (
    <Page immersive light className="character-detail-theme" style={{ paddingBottom: 'calc(96px + env(safe-area-inset-bottom))', background: 'var(--color-bg)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 60, padding: '4px var(--gutter)' }}>
        <Back href={`/character/${slug}`} bold size={30} />
        <strong style={{ fontSize: 17 }}>{t('작품 기록관')}</strong>
      </div>

      <header style={{ position: 'relative', margin: '0 var(--gutter)', borderRadius: 'var(--radius-lg)', overflow: 'hidden', background: 'var(--color-surface-2)', aspectRatio: '16 / 9' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {cover && <img src={cover} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center 25%' }} />}
        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(0,0,0,.78), rgba(0,0,0,0) 60%)' }} />
        <div style={{ position: 'absolute', left: 16, right: 16, bottom: 14, color: '#fff' }}>
          <p style={{ margin: 0, fontSize: 12, letterSpacing: '.12em', opacity: .8 }}>ARCHIVE</p>
          <h1 style={{ margin: '2px 0 0', fontSize: 24, fontWeight: 800 }}>{coverTitle(c)}</h1>
          {c.tagline && <p style={{ margin: '4px 0 0', fontSize: 14, opacity: .9 }}>{text(c.tagline)}</p>}
        </div>
      </header>

      <nav aria-label={t('목차')} style={{ position: 'sticky', top: 0, zIndex: 5, display: 'flex', gap: 6, overflowX: 'auto', padding: '12px var(--gutter)', background: 'var(--color-bg)' }}>
        {sections.map(s => <a key={s.id} href={`#${s.id}`} style={{ flex: 'none', padding: '7px 12px', borderRadius: 999, background: 'var(--color-surface-2)', color: 'var(--color-text-primary)', fontSize: 13, fontWeight: 600, textDecoration: 'none' }}>{s.label}</a>)}
      </nav>

      {/* 12/8 제작자가 zip 으로 올린 사이트 — 샌드박스(이름 없는 출처)로 그대로 띄운다. 전체 화면은 새 창에서. */}
      {extra.site && (
        <section id="site" style={{ ...block, paddingTop: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', marginBottom: 10 }}>
            <h2 style={{ ...h2, margin: 0, flex: 1 }}>{t('제작자 기록관')}</h2>
            <a href={siteUrl(extra.site)} target="_blank" rel="noopener noreferrer" style={{ fontSize: 13, color: 'var(--color-accent-text)', fontWeight: 600 }}>{t('전체 화면')} ↗</a>
          </div>
          <iframe src={siteUrl(extra.site)} title={t('제작자 기록관')} loading="lazy" referrerPolicy="no-referrer"
            sandbox="allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads allow-pointer-lock allow-presentation"
            allow="autoplay; fullscreen" allowFullScreen
            style={{ display: 'block', width: '100%', height: '78vh', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-lg)', background: '#000' }} />
        </section>
      )}

      {c.worldSetting?.trim() && <section id="world" style={block}><h2 style={h2}>{t('세계관')}</h2><p style={prose}>{text(c.worldSetting)}</p></section>}
      {extra.playGuide.trim() && <section id="guide" style={block}><h2 style={h2}>{t('플레이 가이드')}</h2><p style={prose}>{text(extra.playGuide)}</p></section>}

      <section id="people" style={block}>
        <h2 style={h2}>{t('인물 기록')} <small style={{ fontSize: 14, fontWeight: 400, color: 'var(--color-text-secondary)' }}>{people.length}</small></h2>
        <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: 10 }}>
          {people.map(p => (
            <li key={p.name} style={{ borderRadius: 'var(--radius-md)', overflow: 'hidden', background: 'var(--color-surface-1)', border: '1px solid var(--color-border)' }}>
              <div style={{ aspectRatio: '3 / 4', background: 'var(--color-surface-2)' }}>
                {p.photo && <CharacterPhoto src={p.photo} alt="" size="detail" sizes="160px" width={320} height={427} style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center 20%' }} />}
              </div>
              <div style={{ padding: '8px 10px' }}>
                <strong style={{ display: 'block', fontSize: 14 }}>{p.name}</strong>
                {p.meta && <span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>{p.meta}</span>}
              </div>
            </li>
          ))}
        </ul>
      </section>

      {extra.archive.length > 0 && (
        <section id="docs" style={block}>
          <h2 style={h2}>{t('기록 문서')}</h2>
          <div style={{ display: 'grid', gap: 12 }}>
            {extra.archive.map((d, i) => {
              const inner = <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {d.image && <img src={img(d.image)!} alt="" loading="lazy" style={{ width: '100%', borderRadius: 'var(--radius-md)', display: 'block', margin: '10px 0' }} />}
                <p style={prose}>{text(d.body)}</p>
              </>
              return (
                <article key={i} style={{ padding: 14, borderRadius: 'var(--radius-lg)', background: 'var(--color-surface-1)', border: '1px solid var(--color-border)' }}>
                  {d.spoiler
                    ? <details><summary style={{ cursor: 'pointer', fontWeight: 700, fontSize: 16 }}>{d.title} <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-danger, #d33)' }}>{t('스포일러')}</span></summary>{inner}</details>
                    : <><h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{d.title}</h3>{inner}</>}
                </article>
              )
            })}
          </div>
        </section>
      )}

      {extra.bgm.length > 0 && (
        <section id="music" style={block}>
          <h2 style={h2}>{t('음악')}</h2>
          <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 10 }}>
            {extra.bgm.map((b, i) => (
              <li key={b.url} style={{ padding: 12, borderRadius: 'var(--radius-md)', background: 'var(--color-surface-1)', border: '1px solid var(--color-border)' }}>
                <strong style={{ display: 'block', fontSize: 14, marginBottom: 6 }}>{b.name || t('테마 {n}', { n: i + 1 })}{b.situation && <span style={{ fontWeight: 400, color: 'var(--color-text-secondary)' }}> · {b.situation}</span>}</strong>
                <audio controls preload="none" src={b.url} style={{ width: '100%' }} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {assets.length > 0 && <div id="assets" style={{ scrollMarginTop: 72 }}>
        <AssetGallery assets={assets} cover={assets.find(a => a.img)?.img ?? null} unlockHref={user ? `/character/${slug}?unveil=enable` : `/login?next=${encodeURIComponent(`/character/${slug}?unveil=enable`)}`} />
      </div>}

      <div style={{ position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 20, padding: '24px var(--gutter) calc(12px + env(safe-area-inset-bottom))', background: 'linear-gradient(to bottom, rgba(var(--color-bg-rgb), 0), var(--color-bg) 55%)' }}>
        <TransitionLink href={`/character/${slug}`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 52, maxWidth: 560, margin: '0 auto', borderRadius: 'var(--radius-lg)', background: 'var(--color-lavender-600)', color: 'var(--color-white)', fontSize: 16, textDecoration: 'none' }}>{t('이 작품으로 대화하러 가기')}</TransitionLink>
      </div>
    </Page>
  )
}
