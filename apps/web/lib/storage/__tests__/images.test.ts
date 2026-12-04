import { beforeEach, describe, expect, it, vi } from 'vitest'
// 11/16 사진은 서버 디스크(lib/storage/media)에 쓴다 — 디스크 쓰기와 회원별 업로드 한도(DB)만 가짜로 바꾼다.
const disk = vi.hoisted(() => ({ write: vi.fn(), quota: vi.fn() }))
vi.mock('../media', async (original) => ({ ...(await original<typeof import('../media')>()), writeMedia: disk.write }))
vi.mock('@/lib/usage/user-quota', () => ({ takeUserQuota: disk.quota }))
import { resolveCharacterImages } from '../images'
import { isOwnImageUrl } from '../own-url'

const OLD = '/media/character-images/owner/old.png'

describe('character photo persistence', () => {
  beforeEach(() => {
    disk.write.mockReset().mockResolvedValue(undefined)
    disk.quota.mockReset().mockResolvedValue(true)
  })
  it('puts a newly selected cover before retained photos', async () => {
    const form = new FormData()
    form.append('images', new File(['photo'], 'cover.png', { type: 'image/png' }))
    form.append('keptImages', OLD)
    form.append('imageOrder', 'new')
    form.append('imageOrder', 'existing')
    const urls = await resolveCharacterImages(form, 'owner')
    expect(urls).toHaveLength(2)
    expect(urls[0]).toMatch(/^\/media\/character-images\/owner\/.+\.png$/)
    expect(urls[1]).toBe(OLD)
  })
  it('preserves existing photos when no new files are selected', async () => {
    const form = new FormData()
    form.append('keptImages', OLD)
    form.append('imageOrder', 'existing')
    expect(await resolveCharacterImages(form, 'owner')).toEqual([OLD])
    expect(disk.write).not.toHaveBeenCalled()
  })
  it('fails saving if upload fails instead of returning an empty photo list', async () => {
    disk.write.mockRejectedValue(new Error('disk full'))
    const form = new FormData()
    form.append('images', new File(['photo'], 'cover.png', { type: 'image/png' }))
    await expect(resolveCharacterImages(form, 'owner')).rejects.toThrow('IMAGE_UPLOAD_FAILED')
  })
  // 12/4 보안 점검
  it('refuses an upload once the member is over the daily upload quota, without touching the disk', async () => {
    disk.quota.mockResolvedValue(false)
    const form = new FormData()
    form.append('images', new File(['photo'], 'cover.png', { type: 'image/png' }))
    await expect(resolveCharacterImages(form, 'owner')).rejects.toThrow('IMAGE_UPLOAD_FAILED')
    expect(disk.write).not.toHaveBeenCalled()
  })
  it('drops retained photo addresses that are not files in our media folder', async () => {
    const form = new FormData()
    for (const kept of ['/r/INVITECODE', '/\\evil.example/p.gif', '//evil.example/p.gif', 'https://evil.example/p.jpg', '/media/character-images/../../etc/passwd.jpg', '/api/auth/google/start', OLD]) form.append('keptImages', kept)
    expect(await resolveCharacterImages(form, 'owner')).toEqual([OLD])
  })
})

describe('own image address', () => {
  it('accepts only image files under the public media folder', () => {
    expect(isOwnImageUrl('/media/character-images/f5a0/official/official-m-only-me/unveil-u140.jpg?v=1794166112691')).toBe(true)
    expect(isOwnImageUrl('/media/character-images/owner/a.webp')).toBe(true)
    expect(isOwnImageUrl('/media/character-images/owner/a.jpg?v=1&x=2')).toBe(false)
    expect(isOwnImageUrl('/media/character-images/owner/a.html')).toBe(false)
    expect(isOwnImageUrl(`/media/character-images/owner/${'a'.repeat(400)}.jpg`)).toBe(false)
    expect(isOwnImageUrl('/home')).toBe(false)
  })
})
