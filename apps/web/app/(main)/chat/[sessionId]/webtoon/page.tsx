import { notFound, redirect } from 'next/navigation'
import { Nanum_Gothic } from 'next/font/google'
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

  return (
    <Page style={{ maxWidth: 720 }}>
      <PageHeader back={`/chat/${sessionId}`} title={t('웹툰으로 보기')} lead={t('대화와 그때 나온 사진을 웹툰처럼 이어 봐요.')} />
      {!cuts.some(c => c.kind === 'photo') && <p className="t-caption" style={{ marginBottom: 16 }}>{t('아직 대화에 나온 사진이 없어요. 사진이 나오면 컷으로 들어가요.')}</p>}
      <article className={`${styles.strip} ${lettering.className}`}>
        {cuts.map((c, i) => {
          if (c.kind === 'photo') {
            // eslint-disable-next-line @next/next/no-img-element
            return <img key={i} {...characterImageSources(c.src, 'detail')} sizes="(max-width: 760px) 100vw, 720px" alt="" className={styles.panel} loading={i > 6 ? 'lazy' : undefined} decoding="async" />
          }
          if (c.kind === 'scene') return <p key={i} className={styles.scene}>{fill(c.text)}</p>
          if (c.kind === 'me') return <div key={i} className={`${styles.say} ${styles.right}`}><p><Emphasis text={fill(c.text)} /></p></div>
          const seg = c.seg
          if (seg.kind === 'narration') return <div key={i} className={styles.caption}>{seg.paragraphs.map((p, k) => <p key={k}><Emphasis text={fill(p.text)} /></p>)}</div>
          // 한 인물의 덩어리를 대사·속마음·행동 묶음으로 나눈다 — 대사는 말풍선, 속마음은 생각 풍선, 행동은 풍선 밖 작은 글.
          const runs: Array<typeof seg.paragraphs> = []
          for (const p of seg.paragraphs) {
            const last = runs[runs.length - 1]
            if (last && last[0]!.kind === p.kind) last.push(p); else runs.push([p])
          }
          return <div key={i} className={styles.group}>
            {named(seg.speaker) && <b className={styles.name}>{fill(seg.speaker)}</b>}
            {runs.map((run, k) => <div key={k} className={run[0]!.kind === 'dialogue' ? styles.say : run[0]!.kind === 'thought' ? styles.think : styles.action}>
              {run.map((p, n) => <p key={n}><Emphasis text={fill(p.text)} /></p>)}
            </div>)}
          </div>
        })}
      </article>
    </Page>
  )
}
