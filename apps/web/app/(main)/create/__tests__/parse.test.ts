import { describe, expect, it } from 'vitest'
import { parseCharacterForm } from '../parse'
import { genreValues } from '@/lib/genres'
import { heroineName } from '@miro/engine'
import { introDialogue } from '@/lib/intro-dialogue'

function realityForm() {
  const form = new FormData()
  form.set('experienceType', 'reality')
  form.set('intent', 'draft')
  return form
}

describe('character form parser', () => {
  it('tracks only the three deliberately touched numeric traits without making defaults explicit', () => {
    const form = realityForm()
    form.set('name', '성향'); form.set('personality', '조용하다.'); form.set('jealousy', '50')
    expect(parseCharacterForm(form).agencyExplicitFields).toEqual([])
    form.append('agencyExplicitField', 'personality.jealousy')
    form.append('agencyExplicitField', 'personality.jealousy')
    form.append('agencyExplicitField', 'personality.initiative')
    form.append('agencyExplicitField', 'invented.canon')
    expect(parseCharacterForm(form).agencyExplicitFields).toEqual(['personality.jealousy', 'personality.initiative'])
  })

  it('keeps the intro location on the world and leaves it empty when the field is blank', () => {
    const form = realityForm()
    form.set('name', '장소'); form.set('personality', '조용하다.')
    expect(parseCharacterForm(form).world.location).toBeNull()
    form.set('worldLocation', '  서울, 경호업체 사무실  ')
    expect(parseCharacterForm(form).world.location).toBe('서울, 경호업체 사무실')
    form.set('worldLocation', '가'.repeat(80))
    expect(parseCharacterForm(form).world.location).toHaveLength(60)
  })

  // 12/26 AI만 보는 설정
  it('keeps the stored secret when the form has no field, and stores typed text as plain notes', () => {
    const form = realityForm()
    form.set('name', '비밀'); form.set('personality', '조용하다.')
    expect('secret' in parseCharacterForm(form).character).toBe(false)   // 공식 작품·예전 화면: 저장된 값 유지
    form.set('secret', '  ')
    expect(parseCharacterForm(form).character.secret).toBeNull()
    form.set('secret', '[여러 인물]\n- 서연: 언니\n[히로인] 강세라(28)\n[속마음] 사실은 좋아한다')
    const secret = parseCharacterForm(form).character.secret!
    expect(secret).toBe('【여러 인물】\n- 서연: 언니\n【히로인】 강세라(28)\n[속마음] 사실은 좋아한다')
    expect(heroineName(secret, null)).toBeNull()   // 이름이 말풍선·알림에 나가지 않는다
    form.set('secret', secret)
    expect(parseCharacterForm(form).character.secret).toBe(secret)   // 다시 저장해도 그대로
    form.set('secret', '가'.repeat(10500))
    expect(parseCharacterForm(form).character.secret).toHaveLength(10000)
  })

  // 12/29 이미지 코드만 있는 인트로 줄 — 전엔 글 ' ' 로 저장돼 그 작품의 다음 저장(임시저장·게시)이 INTRO_INVALID 로 전부 막혔다.
  it('turns a code-only intro line into a photo-only line or drops it, and the result saves again', () => {
    const img = '/media/character-images/owner/a.jpg'
    const form = realityForm()
    form.set('name', '코드'); form.set('personality', '조용하다.'); form.set('introStatus', '[상태] 평온')
    form.set('situationImages', JSON.stringify([{ image: img, code: 'smile' }]))
    form.set('introDialogue', JSON.stringify([
      { role: 'narrator', text: '{{img::none}}' },           // 사진 없음 → 줄이 빠진다(상태창은 남은 첫 줄로)
      { role: 'character', text: '{{img::smile}}' },         // 사진 있음 → 사진만 있는 줄
      { role: 'character', text: '안녕 {{img::smile}}' },    // 글+코드 → 이전과 같다
      { role: 'narrator', text: '문이 열린다.' },
    ]))
    form.append('extraScene', '옥상'); form.append('extraSceneContext', '비 오는 밤')
    form.append('extraSceneDialogue', JSON.stringify([{ role: 'narrator', text: 'img:[none]' }, { role: 'character', text: '왔어?' }]))
    form.set('sampleDialogue', JSON.stringify([{ role: 'user', text: '{img:1}' }, { role: 'user', text: '뭐 해?' }]))
    const saved = parseCharacterForm(form).character.sampleDialogue
    expect(saved).toEqual([
      { role: 'user', text: '뭐 해?' },
      { role: 'character', text: '', purpose: 'intro', image: img, status: '[상태] 평온' },
      { role: 'character', text: '안녕', purpose: 'intro', image: img },
      { role: 'narrator', text: '문이 열린다.', purpose: 'intro' },
      { role: 'character', text: '왔어?', purpose: 'intro', scene: '옥상', context: '비 오는 밤' },
    ])
    // 편집기가 저장된 줄을 그대로 다시 싣는다 — 다시 저장해도 같은 결과.
    form.set('introDialogue', JSON.stringify(introDialogue(saved)))
    expect(parseCharacterForm(form).character.sampleDialogue).toEqual(saved)
    // 이미 저장돼 있던 ' ' 줄(사진 없음)은 던지지 않고 빠진다.
    form.set('introDialogue', JSON.stringify([{ role: 'character', text: ' ' }, ...introDialogue(saved)]))
    expect(parseCharacterForm(form).character.sampleDialogue).toEqual(saved)
  })

  it('requires an explicit type and rejects a change during edit', () => {
    const form = realityForm()
    form.set('name', '변조'); form.set('personality', '조용하다.')
    const p = parseCharacterForm(form)
    expect(p.experienceType).toBe('reality')
    expect(() => parseCharacterForm(form, 'chat')).toThrow('CHARACTER_TYPE_IMMUTABLE')
    form.set('experienceType', 'invented')
    expect(() => parseCharacterForm(form)).toThrow('INVALID_CHARACTER_TYPE')
    form.delete('experienceType')
    expect(() => parseCharacterForm(form)).toThrow('INVALID_CHARACTER_TYPE')
  })

  it('uses defaults for absent numbers and preserves explicit zero and precise values', () => {
    const form = realityForm()
    form.set('name', '기본값'); form.set('personality', '차분하다.')
    expect(parseCharacterForm(form).initialRelationship.trust).toBe(30)
    expect(parseCharacterForm(form).contact.contactFrequency).toBe(50)
    form.set('trust', '0'); form.set('contactFrequency', '63')
    expect(parseCharacterForm(form).initialRelationship.trust).toBe(0)
    expect(parseCharacterForm(form).contact.contactFrequency).toBe(63)
  })

  // 10/28: 장르는 해시태그 칸에서 온다(관계 태그가 아닌 것) — 예전 'mood' 칸은 더 읽지 않는다.
  it('stores non-relation hashtags as genres, deduplicated, and preserves custom values', () => {
    const form = realityForm()
    form.set('name', '장르 캐릭터')
    form.set('personality', '조용하다.')
    form.set('hashtags', '드라마,느와르,드라마,직접장르,로맨스,학원,연인')
    const parsed = parseCharacterForm(form)
    expect(parsed.world.genre).toBe('드라마 · 느와르 · 직접장르 · 로맨스 · 학원')
    expect(parsed.character.relationshipKeywords).toEqual(['연인'])
    form.set('hashtags', '')
    expect(parseCharacterForm(form).world.genre).toBeNull()
    form.set('hashtags', '직접장르,느와르')
    const saved = parseCharacterForm(form).world.genre
    expect(saved).toBe('직접장르 · 느와르')
    form.set('hashtags', genreValues(saved).join(','))
    expect(parseCharacterForm(form).world.genre).toBe(saved)
  })

  it('accepts a standard chat without Reality fields and rejects injected settings', () => {
    const form = new FormData()
    form.set('experienceType', 'chat')
    form.set('name', '대화 캐릭터')
    form.set('title', '첫 소개')
    form.set('personality', '차분하고 짧은 말투')
    form.set('startingContext', '서점에서 처음 만난다.')
    const parsed = parseCharacterForm(form)
    expect(parsed.experienceType).toBe('chat')
    expect(parsed.contact.enabled).toBe(false)
    expect(parsed.character.personality).toContain('짧은 말투')
    form.set('contactEnabled', 'on')
    expect(() => parseCharacterForm(form)).toThrow('CHARACTER_TYPE_SETTINGS_INVALID')
    form.delete('contactEnabled')
    form.append('agencyExplicitField', 'personality.initiative')
    expect(() => parseCharacterForm(form)).toThrow('CHARACTER_TYPE_SETTINGS_INVALID')
  })
})
