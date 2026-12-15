import { notFound, redirect } from 'next/navigation'
import type { CSSProperties } from 'react'
import { East_Sea_Dokdo, Gaegu, Nanum_Gothic } from 'next/font/google'
import type { SfxKind } from '@miro/engine'
import { pieces, type Tagged } from '@/lib/webtoon-sfx'
import { and, asc, eq, isNull } from 'drizzle-orm'
import { db, messages, characters, roleplaySessions } from '@miro/db'
import { fillCharacterMacros } from '@miro/domain'
import { ensembleNames, heroineName } from '@miro/engine'
import { currentUser } from '@/lib/auth'
import { sceneMessages } from '@/lib/messenger'
import { homeUnveilEnabled } from '@/lib/home-mode'
import { isUnveilPhoto } from '@/lib/unveil-photo'
import { explicitText } from '@/lib/explicit-text'
import { endingTitle } from '@/lib/novel-ending'
import { characterImageSources } from '@/components/character-visual'
import { Emphasis } from '@/components/scene/emphasis'
import { Page, PageHeader } from '@/components/ui'
import { getT } from '@/lib/i18n/server'
import { segmentReply, type Segment } from '../reply-segments'
import styles from './webtoon.module.css'

/**
 * 12/15 웹툰으로 보기 — 새로 그리지 않는다. 대화 원문과 그 대화 중에 실제로 나온 사진(제작자가 올린 그림)을
 * 순서대로 세로 컷으로 엮는다: 사진 = 컷, 대사 = 말풍선, 서술 = 내레이션 상자. 사진 자리는 채팅방과 같은 규칙(anchor.after).
 * 12/15 사용자: 웹툰 뷰어 기본 형식 — 흰 바탕, 컷은 붙여서, 검은 테두리 말풍선, 글씨는 나눔고딕(SIL OFL, 무료 글꼴).
 */
const lettering = Nanum_Gothic({ weight: ['400', '800'], subsets: ['latin'], preload: false, display: 'swap' })
/** 12/16 사용자 참고 자료(판타지 효과음): 붓으로 긁은 듯 가늘고 날카로운 획 — 거친 붓글씨 무료 글꼴(SIL OFL). */
const sfxFont = East_Sea_Dokdo({ weight: '400', subsets: ['latin'], preload: false, display: 'swap' })
/** 12/16 사용자 참고 자료: 몸 소리·신음·숨소리는 손글씨(SIL OFL 무료 글꼴). */
const handFont = Gaegu({ weight: '700', subsets: ['latin'], preload: false, display: 'swap' })
const HAND = new Set(['body', 'moan', 'breath'])

type Cut = { kind: 'photo'; src: string } | { kind: 'segment'; seg: Segment } | { kind: 'me'; who: string; text: string } | { kind: 'scene'; text: string }

export default async function WebtoonPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const user = await currentUser()
  if (!user) redirect('/login')
  const { sessionId } = await params
  if (!/^[0-9a-f-]{36}$/i.test(sessionId)) notFound()
  const t = await getT()
  const [[room], rows, unveilOn] = await Promise.all([
    db.select({ name: characters.name, persona: roleplaySessions.userPersona, coverUnveil: characters.coverUnveil, secret: characters.secret, personality: characters.personality, ensemble: characters.ensembleCast })
      .from(roleplaySessions).innerJoin(characters, eq(characters.id, roleplaySessions.characterId))
      .where(and(eq(roleplaySessions.id, sessionId), eq(roleplaySessions.userId, user.id), isNull(roleplaySessions.deletedAt))).limit(1),
    db.select().from(messages).where(and(eq(messages.sessionId, sessionId), isNull(messages.hiddenAt))).orderBy(asc(messages.turnIndex), asc(messages.createdAt)),
    homeUnveilEnabled(user.id),
  ])
  if (!room) notFound()
  const name = room.name
  const me = room.persona?.name?.trim() || t('나')
  const fill = (text: string) => fillCharacterMacros(text, name, room.persona?.name)
  // 말풍선 이름은 작품 이름이 아니라 실제 인물 — 채팅방(page.tsx)과 같은 인물 목록(castNames + 1:1 히로인).
  const cast = [...new Set([...ensembleNames(room.secret), ...(room.ensemble ?? []).map(p => p.name)])]
  const heroine = cast.length ? null : heroineName(room.secret, room.personality)
  if (heroine && heroine !== name) cast.push(heroine)
  const history = sceneMessages(rows)
  // 채팅방과 같은 가림 규칙(page.tsx): 언베일을 안 켠 사람에겐 언베일 사진·노골적인 인트로를 빼고, 표지가 언베일이거나 인트로가 노골적인 작품은 답 중간 사진도 뺀다.
  const introExplicit = history.some(m => m.turnIndex <= 0 && ((m.kind === 'text' && explicitText(m.content)) || (m.kind === 'photo' && isUnveilPhoto(m.content))))
  const veilAnchored = (!!room.coverUnveil || introExplicit) && !unveilOn
  const blocksOf = (m: (typeof history)[number]) => m.blocks as Array<Record<string, unknown>>

  // 답 중간 사진: 사진 행의 anchor.after = 바로 앞 답의 몇 번째 블록 뒤인지(messages.tsx 와 같은 계산).
  const inline = new Map<Record<string, unknown>, string[]>()
  const anchored = new Set<string>()
  history.forEach((m, i) => {
    const after = m.kind === 'photo' && blocksOf(m)[0]?.type === 'anchor' ? Number(blocksOf(m)[0]!.after) : 0
    if (!after) return
    let j = i - 1
    while (j >= 0 && anchored.has(history[j]!.id)) j--
    const reply = history[j]
    const block = reply?.role === 'character' && reply.kind === 'text' ? blocksOf(reply)[after - 1] : undefined
    if (!block) return
    anchored.add(m.id)
    if (!veilAnchored) inline.set(block, [...(inline.get(block) ?? []), m.content])
  })

  const cuts: Cut[] = []
  const photo = (src: string) => { if (unveilOn || !isUnveilPhoto(src)) cuts.push({ kind: 'photo', src }) }
  for (const m of history) {
    if (anchored.has(m.id)) continue
    if (m.kind === 'photo') { photo(m.content); continue }
    if (m.kind === 'live_scene') { cuts.push({ kind: 'scene', text: m.content }); continue }
    if (m.kind !== 'text' || !m.content.trim()) continue
    if (!unveilOn && m.turnIndex <= 0 && explicitText(m.content)) continue
    if (m.role === 'user') { cuts.push({ kind: 'me', who: me, text: m.content }); continue }
    const blocks = blocksOf(m).filter(b => b.type !== 'stage' && !(typeof b.text === 'string' && endingTitle([{ text: b.text }])))
    const used = new Set<Record<string, unknown>>()
    for (const seg of segmentReply(blocks, m.content, name, cast)) {
      // 사진이 붙는 블록이 끝나는 자리에서 덩어리를 끊고 사진 컷을 넣는다.
      let cur: typeof seg.paragraphs = []
      seg.paragraphs.forEach((p, k) => {
        cur.push(p)
        const photos = p.block && seg.paragraphs[k + 1]?.block !== p.block ? inline.get(p.block) : undefined
        if (!photos || used.has(p.block!)) return
        used.add(p.block!)
        cuts.push({ kind: 'segment', seg: { ...seg, paragraphs: cur } }); cur = []
        photos.forEach(photo)
      })
      if (cur.length) cuts.push({ kind: 'segment', seg: { ...seg, paragraphs: cur } })
    }
    // 자리를 못 찾은 사진은 답 끝에.
    for (const b of blocksOf(m)) if (inline.has(b) && !used.has(b)) inline.get(b)!.forEach(photo)
  }

  // 웹툰은 말풍선에 이름을 달지 않는다 — 말할 사람이 여럿인 작품이거나 조연(NPC)일 때만 말풍선 위에 작게.
  const named = (speaker: string) => cast.length > 1 || (speaker !== name && !cast.includes(speaker))

  // 12/15 사용자 참고 자료(references/) 형식: 대사는 짧게 끊어 여러 풍선(같은 사람이면 붙은 풍선), 외침은 각진 풍선, 속마음은 회색 생각 풍선,
  // 서술·행동은 검은 상자. 컷 바로 앞뒤 글은 컷 경계에 걸쳐 그림 위에 겹친다(CSS).
  const items: Item[] = []
  const clean = (raw: string) => {
    const s = fill(raw).replace(/^["“]+|["”]+$/g, '').trim()
    return (s.match(/\*/g)?.length ?? 0) % 2 ? s.replace(/\*/g, '') : s
  }
  let zig = 0
  const side = (key: string) => key === 'me' ? 'r' as const : zig++ % 2 ? 'c' as const : 'l' as const
  // 12/15 효과음·신음: 블록의 sfx 칸(AI 가 적은 것) → 없으면 글자 꼴로 추정(lib/webtoon-sfx). 효과음은 큰 글씨, 대사 속 신음은 신음 풍선.
  const tags = (block?: Record<string, unknown>): Tagged => Array.isArray(block?.sfx) ? (block.sfx as Tagged).filter(x => typeof x?.text === 'string') : []
  const speak = (raw: string, kind: 'say' | 'think', key: string, who?: string, block?: Record<string, unknown>) => {
    for (const p of pieces(clean(raw), kind === 'think' ? 48 : 40, 'speech', tags(block))) {
      if (p.sfx && p.sfx !== 'moan') { items.push({ t: 'sfx', text: p.text, kind: p.sfx, side: side(key) }); continue }
      // 12/16 참고 자료: 짧은 숨소리(하아·흐읏)는 풍선 없이 말풍선 옆 작은 손글씨, 긴 신음(하아앗... 흡...)은 들쭉날쭉한 풍선.
      if (p.sfx === 'moan' && p.text.replace(/[^가-힣]/g, '').length <= 2) { items.push({ t: 'sfx', text: p.text, kind: 'breath', side: side(key) }); continue }
      const t = p.sfx === 'moan' ? 'moan' : kind === 'say' && /!["”’]*$/.test(p.text) && p.text.length <= 24 ? 'shout' : kind
      items.push({ t, text: p.text, key, side: side(key), ...(who ? { who } : {}) })
    }
  }
  const narrate = (raw: string, block?: Record<string, unknown>) => {
    for (const p of pieces(clean(raw), 80, 'narr', tags(block))) items.push(p.sfx ? { t: 'sfx', text: p.text, kind: p.sfx, side: side('') } : { t: 'cap', text: p.text })
  }
  for (const c of cuts) {
    if (c.kind === 'photo') items.push({ t: 'panel', src: c.src })
    else if (c.kind === 'scene') items.push({ t: 'scene', text: fill(c.text) })
    else if (c.kind === 'me') speak(c.text, 'say', 'me')
    else if (c.seg.kind === 'narration') c.seg.paragraphs.forEach(p => narrate(p.text, p.block))
    else {
      const who = named(c.seg.speaker) ? fill(c.seg.speaker) : undefined
      for (const p of c.seg.paragraphs) {
        if (p.kind === 'action') narrate(p.text, p.block)
        else speak(p.text, p.kind === 'thought' ? 'think' : 'say', c.seg.speaker, who, p.block)
      }
    }
  }
  const bubble = (x?: Item): x is Bubble => !!x && 'key' in x
  // 같은 사람이 이어서 한 대사(또는 속마음)는 한 묶음 — 풍선끼리 겹치고, 묶음 전체에 테두리를 한 번만 둘러 겹친 곳의 선이 없어진다(CSS .run).
  const blocks: Array<Item | Bubble[]> = []
  for (const it of items) {
    const last = blocks[blocks.length - 1]
    if (bubble(it) && it.t !== 'shout' && Array.isArray(last) && last[0]!.key === it.key && last[0]!.t === it.t) last.push(it)
    else blocks.push(bubble(it) && it.t !== 'shout' ? [it] : it)
  }
  let panelNo = 0

  return (
    <Page style={{ maxWidth: 720 }}>
      <PageHeader back={`/chat/${sessionId}`} title={t('웹툰으로 보기')} lead={t('대화와 그때 나온 사진을 웹툰처럼 이어 봐요.')} />
      {!cuts.some(c => c.kind === 'photo') && <p className="t-caption" style={{ marginBottom: 16 }}>{t('아직 대화에 나온 사진이 없어요. 사진이 나오면 컷으로 들어가요.')}</p>}
      <article className={`${styles.strip} ${lettering.className}`}>
        {blocks.map((it, i) => {
          if (Array.isArray(it)) {
            const tail = (it[0]!.t === 'say' || it[0]!.t === 'moan') && !Array.isArray(blocks[i + 1]) && (blocks[i + 1] as Item | undefined)?.t === 'panel'
            return <div key={i} className={`${styles.item} ${styles.run} ${styles[`${it[0]!.t}Run`]}`}>
              {it.map((b, k) => <div key={k} className={[styles.bubble, styles[b.side], k > 0 && styles.join, tail && k === it.length - 1 && styles.tail].filter(Boolean).join(' ')}>
                {b.who && k === 0 && <b className={styles.who}>{b.who}</b>}
                <Emphasis text={b.text} />
              </div>)}
            </div>
          }
          if (it.t === 'panel') {
            // eslint-disable-next-line @next/next/no-img-element
            return <img key={i} {...characterImageSources(it.src, 'detail')} sizes="(max-width: 760px) 100vw, 720px" alt="" className={styles.panel} loading={++panelNo > 3 ? 'lazy' : undefined} decoding="async" />
          }
          if (it.t === 'sfx') {
            const hand = HAND.has(it.kind)
            // 손글씨 몸 소리·신음은 짧으면 세로쓰기(참고 자료 '츕.. 츄읍'·'하아..'). 효과음 글꼴엔 '…' 글자가 없어 점으로 바꾼다.
            const vert = (it.kind === 'body' || it.kind === 'moan') && it.text.replace(/[^가-힣]/g, '').length <= 4
            const text = it.text.replace(/…/g, hand ? '..' : '...')
            if (hand) return <p key={i} className={[styles.item, styles.sfx, styles[`sfx_${it.kind}`], styles[it.side], vert && styles.vert, handFont.className].filter(Boolean).join(' ')}>{text}</p>
            // 판타지 효과음은 글자마다 대각선 계단으로 흩고(참고 자료 '콰/쾅'·'파/지/직'), 글자 수가 많을수록 작게(--n).
            const chars = [...text.replace(/\s+/g, '')]
            return <p key={i} className={[styles.item, styles.fx, styles[`sfx_${it.kind}`], styles[it.side], sfxFont.className].join(' ')} style={{ '--n': chars.length } as CSSProperties} aria-label={it.text}>
              {chars.map((c, k) => <span key={k} aria-hidden style={{ '--i': k } as CSSProperties}>{c}</span>)}
            </p>
          }
          if (!bubble(it)) return <p key={i} className={`${styles.item} ${styles[it.t]}`}><Emphasis text={it.text} /></p>
          return <div key={i} className={`${styles.item} ${styles.shout} ${styles[it.side]}`}><Emphasis text={it.text} /></div>
        })}
      </article>
    </Page>
  )
}

type Bubble = { t: 'say' | 'shout' | 'think' | 'moan'; text: string; key: string; side: 'l' | 'c' | 'r'; who?: string }
type Item = { t: 'panel'; src: string } | { t: 'cap' | 'scene'; text: string } | { t: 'sfx'; text: string; kind: SfxKind | 'breath'; side: 'l' | 'c' | 'r' } | Bubble
