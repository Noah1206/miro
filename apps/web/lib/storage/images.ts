import { randomUUID } from 'crypto'
import { msg } from '@/lib/i18n'
import { observe } from '@/lib/observe'
import { isOwnImageUrl } from './own-url'
import { PUBLIC_BUCKET, mediaDiskLow, publicMediaUrl, writeMedia } from './media'
import { takeUserQuota } from '@/lib/usage/user-quota'
import { CHARACTER_IMAGE_LIMIT, IMAGE_MAX_MB } from './image-limit'

/**
 * 캐릭터 사진 업로드 — 서버 디스크의 `character-images` 폴더(공개 읽기, 11/16 Supabase Storage 에서 옮김 — lib/storage/media).
 * 클라이언트가 직접 올리지 않는다 — 크기·형식 검증을 여기서 한다.
 */
const ALLOWED = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif']) // 11/27 사용자: 움직이는 GIF 도 올릴 수 있다(브라우저 축소는 GIF 를 건드리지 않는다)
const MAX_BYTES = IMAGE_MAX_MB * 1024 * 1024 // 12/29 사용자: 용량을 더 높여서(사진 5MB·GIF 10MB → 모두 20MB)

export type UploadResult = { ok: true; url: string } | { ok: false; error: string }

/** 파일 하나를 올리고 공개 URL을 돌려준다. 저장소가 설정되지 않았으면 명확히 실패한다 — 조용히 무시하지 않는다. */
export async function uploadCharacterImage(file: File, ownerId: string): Promise<UploadResult> {
  if (!ALLOWED.has(file.type)) return { ok: false, error: msg('지원하지 않는 이미지 형식이에요.') }
  if (file.size > MAX_BYTES) return { ok: false, error: msg('20MB 이하 사진만 올릴 수 있어요.') }

  // 12/4 보안: 회원당 하루 1,000장 — 횟수 제한이 없어 반복 호출로 서버 디스크(운영 DB 와 같은 디스크)를 채울 수 있었다. 작품 하나에 수백 장을 올리는 제작자는 닿지 않는 수.
  if (!(await takeUserQuota(ownerId, 'upload_image', [{ ms: 86_400_000, max: 1000 }]))) return { ok: false, error: msg('오늘 올릴 수 있는 파일 수를 넘었어요. 내일 다시 시도해 주세요.') }

  // 12/29 한도를 키운 대신 — 사진과 운영 DB 가 같은 디스크라, 빈 곳이 얼마 안 남으면 사진부터 받지 않는다.
  if (await mediaDiskLow()) { observe('media.disk_low', { ownerId }); return { ok: false, error: msg('사진을 올리지 못했어요.') } }

  const ext = (file.type.split('/')[1] ?? 'jpg').replace('jpeg', 'jpg')
  const path = `${ownerId}/${randomUUID()}.${ext}`
  const bytes = new Uint8Array(await file.arrayBuffer())

  try { await writeMedia(PUBLIC_BUCKET, path, bytes) } catch { return { ok: false, error: msg('사진을 올리지 못했어요.') } }
  return { ok: true, url: publicMediaUrl(path) }
}

/** 여러 장을 순서대로 올린다. 실패한 파일은 건너뛰고 이유를 함께 돌려준다 — 하나가 실패해도 나머지는 저장된다. */
export async function uploadCharacterImages(files: File[], ownerId: string): Promise<{ urls: string[]; errors: string[] }> {
  const urls: string[] = []
  const errors: string[] = []
  for (const file of files) {
    const r = await uploadCharacterImage(file, ownerId)
    if (r.ok) urls.push(r.url)
    else errors.push(r.error)
  }
  return { urls, errors }
}

/**
 * 만들기·편집 폼(FormInitial 의 ImagePicker)에서 온 사진 필드를 최종 URL 배열로 합친다.
 * 새 파일(images)은 업로드하고, 유지한 기존 URL(keptImages)은 그대로 두되, imageOrder(대표부터의
 * 'existing'|'new' 토큰 순서)로 둘을 합친다 — 화면에서 기존·새 사진을 드래그로 섞을 수 있어서 필요하다.
 */
export async function resolveCharacterImages(form: FormData, ownerId: string): Promise<string[]> {
  const keptImages = form.getAll('keptImages').filter((v): v is string => typeof v === 'string' && isOwnImageUrl(v))
  // 12/29 이미 저장된 사진은 몇 장이든 그대로 둔다 — 전에는 합친 뒤 다섯 장에서 잘라, 스무 장 넘는 작품을 저장만 해도 나머지가 사라졌다. 한도는 새로 넣는 사진에만.
  const newFiles = form.getAll('images').filter((f): f is File => f instanceof File && f.size > 0).slice(0, Math.max(0, CHARACTER_IMAGE_LIMIT - keptImages.length))
  const order = form.getAll('imageOrder').filter((v): v is string => typeof v === 'string')
  const { urls: uploadedUrls, errors } = newFiles.length > 0
    ? await uploadCharacterImages(newFiles, ownerId)
    : { urls: [], errors: [] }
  if (errors.length > 0) throw new Error(`IMAGE_UPLOAD_FAILED: ${errors.join(', ')}`)

  let keptIdx = 0
  let newIdx = 0
  return (order.length > 0
    ? order.map((kind) => (kind === 'existing' ? keptImages[keptIdx++] : uploadedUrls[newIdx++]))
    : [...keptImages, ...uploadedUrls]
  ).filter((u): u is string => Boolean(u))
}
