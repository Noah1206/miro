/* MIRO: cache only a public offline screen. Never cache chats, authentication, APIs or audio. */
const OFFLINE_CACHE = 'miro-offline-v1'
const OFFLINE_PAGE = '/offline.html'
self.addEventListener('install', (event) => {
  // 12/29 화면을 떠날 때 보내는 신호(sendBeacon — 음성 듣기 끝, 접속 끝)가 이 워커의 fetch 를 거치면 페이지와 함께 사라졌다(5번 중 4번).
  // 보내기(POST)는 워커를 거치지 않고 바로 서버로. 지원하지 않는 브라우저는 예전 그대로다.
  try { event.addRoutes?.([{ condition: { requestMethod: 'POST' }, source: 'network' }])?.catch?.(() => {}) } catch {}
  self.skipWaiting()   // 고친 워커가 열린 탭을 다 닫을 때까지 기다리지 않게
  event.waitUntil(caches.open(OFFLINE_CACHE).then((cache) => cache.add(OFFLINE_PAGE)))
})
self.addEventListener('activate', (event) => {
  event.waitUntil(Promise.all([
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith('miro-offline-') && key !== OFFLINE_CACHE).map((key) => caches.delete(key)))),
    self.clients.claim(),
  ]))
})
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || event.request.mode !== 'navigate' || new URL(event.request.url).origin !== self.location.origin) return
  event.respondWith(fetch(event.request).catch(async () => {
    const cache = await caches.open(OFFLINE_CACHE)
    return await cache.match(OFFLINE_PAGE) ?? new Response('인터넷 연결을 확인한 뒤 다시 열어 주세요.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
  }))
})

/* 11/10 알림 아이콘 = 캐릭터 프로필 사진. 그 방 채팅 테마가 카톡이면 카톡 프로필처럼 둥근 사각형(페이지가 miro-prefs 캐시에 테마를 적어 둔다). */
async function iconFor(data) {
  if (!data.icon) return '/icon-192.png?v=4'
  if (data.icon.startsWith('/')) return data.icon   // 앱에 든 인물 사진(오리지널 스토리)은 그대로
  let shape = 'round'
  try {
    const prefs = await caches.open('miro-prefs')
    const hit = (data.session && await prefs.match(`/__prefs/theme/${data.session}`)) || await prefs.match('/__prefs/theme/default')
    if (hit && (await hit.text()) === 'talk') shape = 'talk'
  } catch {}
  return `/api/push-icon?src=${encodeURIComponent(data.icon)}&shape=${shape}`
}

/* Web Push 수신 및 탭 열기. */
self.addEventListener('push', (event) => {
  let data = { title: 'MIRO', body: '', url: '/', tag: 'miro' }
  try { data = { ...data, ...event.data.json() } } catch {}
  event.waitUntil(iconFor(data).then((icon) => self.registration.showNotification(data.title, {
    body: data.body,
    tag: data.tag,
    renotify: true,
    data: { url: data.url },
    icon,
  })))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = event.notification.data?.url ?? '/'
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    const existing = list.find((c) => 'focus' in c)
    if (existing) { existing.navigate(url); return existing.focus() }
    return self.clients.openWindow(url)
  }))
})
