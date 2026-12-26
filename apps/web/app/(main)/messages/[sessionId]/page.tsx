import { ChatTheme } from '@/components/chat-theme'
import { RoomMenu } from '@/components/room-menu'
import { notFound, redirect } from 'next/navigation'
import { and, eq } from 'drizzle-orm'
import { characters, db, realityContacts } from '@miro/db'
import { feature } from '@miro/config'
import { currentUser } from '@/lib/auth'
import { accountProfile } from '@/lib/account-profile'
import { loadSession } from '@/lib/simulation/snapshot'
import { Back, Notice } from '@/components/ui'
import { chatModelOptions, firstChoice } from '@/lib/ai/chat-models'
import { ChatModelProvider, CurrentChatModel } from '@/app/(main)/chat/[sessionId]/model-picker'
import { MessengerDelivery } from './delivery'
import { messengerItems } from '@/lib/messenger/inbox'
import styles from './messages.module.css'
import { MessengerThread } from './thread'
import { MessengerComposer } from './composer'
import { getT } from '@/lib/i18n/server'
import { coverTitle } from '@/lib/editorial/cover-title'
import { leadName } from '@/lib/editorial/heroine-name'
import { castNames } from '@miro/engine'
import { isUnveilPhoto } from '@/lib/unveil-photo'

/**
 * 문자(카톡형) 페이지 — 미로 캐릭터가 먼저 보낸 연락, 내가 보낸 문자, 통화 기록이 여기 모인다.
 * 캐릭터챗(/chat)은 만나서 나누는 장면이고, 여기는 각자 있는 곳에서 폰으로 주고받는 곳이다.
 */
/** 12/12 사용자: DM(문자) 화면을 닫았다 — 주소로 들어와도 같은 방의 캐릭터챗으로 보낸다. 화면 코드와 문자 기록은 그대로 둔다(되살리려면 이 값을 false 로). */
const DM_CLOSED: boolean = true

export default async function MessagesPage({ params, searchParams }: { params: Promise<{ sessionId: string }>; searchParams: Promise<{ call?: string }> }) {
  if (DM_CLOSED) redirect(`/chat/${(await params).sessionId}`)
  const t = await getT()
  const user = await currentUser()
  if (!user) redirect('/login')
  const { sessionId } = await params
  const { call } = await searchParams
  // 읽기는 한 바퀴에 — 화면용 로더(view, AI 턴 전용 조회 생략)와 문자 목록·프로필을 같이 읽는다. 문자 목록은 스스로 방 주인을 확인한다(10/27).
  // 지갑은 렌더에서 뺐다 — 레이아웃이 처음·포커스·실시간·턴 뒤에 읽는다.
  const [loaded, rows, profile] = await Promise.all([loadSession(sessionId, user.id, '', { view: true }), messengerItems(user.id, sessionId), accountProfile(user)])
  if (!loaded || loaded.experienceType !== 'reality') notFound()
  // 주인 확인이 먼저다 — 남의 세션 주소로 들어와도 그 사람의 연락을 '읽음' 으로 바꾸지 않는다.
  const [modelOptions, [rec]] = await Promise.all([
    chatModelOptions(user.id, loaded.adult.since !== null),
    db.select({ photos: characters.ensemblePhotos }).from(characters).where(eq(characters.id, loaded.characterId)).limit(1),
    // This is the user reading the character's incoming contacts, not the reverse.
    db.update(realityContacts).set({ status: 'opened', openedAt: new Date() })
      .where(and(eq(realityContacts.sessionId, sessionId), eq(realityContacts.status, 'sent'))),
  ])
  // 11/17 다인 작품: 문자마다 보낸 인물(블록 speaker)의 이름·사진 — 인물 사진 → 갤러리 순서(채팅방과 같은 규칙).
  const cast = castNames(loaded.snapshot.character)
  const castImages = (loaded.characterImages ?? []).filter(src => !isUnveilPhoto(src))
  const castPhotos = { ...Object.fromEntries(cast.flatMap((name, i) => castImages[i] ? [[name, castImages[i]!]] : [])), ...(rec?.photos ?? {}) }
  const items = (rows ?? []).filter(m => m.kind !== 'call_record' || feature('voiceCall') || feature('videoCall'))
  const lastChoice = [...items].reverse().find(item => item.role === 'user' && item.kind === 'messenger')?.chatModel
  const initialModel = modelOptions.choices.find(choice => choice.id === lastChoice)?.id ?? firstChoice(modelOptions.choices, loaded.adult.turn)

  return (
    <ChatModelProvider key={`${sessionId}:${loaded.adult.since !== null}`} initialModel={initialModel} storageKey={`miro:dm-model:character:${loaded.characterId}`} modelChoices={modelOptions.choices.map(choice => choice.id)} capTo={Object.fromEntries(modelOptions.choices.flatMap(choice => choice.capTo ? [[choice.id, choice.capTo]] : []))}><MessengerDelivery key={sessionId} sessionId={sessionId} initial={items}><ChatTheme key={sessionId} sessionId={sessionId}><main id="main" tabIndex={-1} className={`chat-layout`} style={{ outline: 'none', background: 'var(--color-bg)' }}>
      <section className={`chat-main ${styles.main}`}>
        <header className={styles.header}>
          <Back href="/archive" />
          {/* 이름만 — 지금 하는 일·상태 메시지는 문자방에 두지 않는다(10/9, 사람 사이 문자엔 없다). 상태 메시지는 채팅 목록에만. */}
          <div className={styles.headerIdentity}><h1 className={styles.title}>{coverTitle({ slug: loaded.characterSlug, name: loaded.characterName })}</h1><CurrentChatModel choices={modelOptions.choices} className={styles.currentModel}/></div>
          <RoomMenu messenger sessionId={sessionId} initialPersona={loaded.snapshot.userPersona ?? null} characterName={loaded.characterName} profile={profile} entry={loaded.entry} portrait={loaded.characterPhoto} characterHref={`/character/${loaded.characterId}`} turnCount={loaded.snapshot.turnCount} choices={modelOptions.choices} />
        </header>
        {call && (
          <Notice tone={call === 'usage' ? 'muted' : 'danger'} style={{ margin: '12px 16px 0' }}>
            {call === 'usage' ? t('이번 달 통화 제공량을 다 썼어요.') : call === 'off' ? t('지금은 통화를 쓸 수 없어요.') : t('통화를 시작하지 못했어요.')}
          </Notice>
        )}
        {/* 11/17 문자 말풍선의 보낸 사람은 작품명 대신 대표 인물(공식 히로인·다인 작품 첫 인물, 1:1 사용자 작품은 그 캐릭터) */}
        <MessengerThread characterName={leadName({ name: loaded.characterName, secret: loaded.snapshot.character.personality.secret, personality: loaded.snapshot.character.personality.personality, cast: loaded.snapshot.character.worldRole.cast })} portrait={loaded.characterPhoto} castPhotos={cast.length >= 2 ? castPhotos : undefined} />
        {/* 앱 밖 연락은 끌 수 없다 — 이 기기가 구독될 때까지 문자 페이지에서 알림 권한을 묻는다. */}
        <MessengerComposer modelOptions={modelOptions}/>
      </section>
    </main></ChatTheme></MessengerDelivery></ChatModelProvider>
  )
}
