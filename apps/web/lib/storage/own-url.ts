/**
 * 11/10 저장할 사진 주소는 우리 저장소(character-images 공개 버킷)에 올린 것만 — 남의 서버 주소를 끼워 넣지 못하게.
 * 같은 사이트의 상대 경로(/로 시작, //는 아님)는 공식 작품 사진이라 그대로 둔다.
 * 브라우저(임시 저장·미리보기)엔 SUPABASE_URL 이 없어 https 만 본다 — 저장은 서버에서 다시 거른다.
 */
export function isOwnImageUrl(url: string): boolean {
  // 12/4 보안: '/' 로 시작하면 다 받던 것을 우리 미디어 폴더의 사진 파일로 좁힌다 — `/r/<추천코드>`(카드를 본 사람에게 추천이 자동 적용)·
  // `/\\evil.com/…`(브라우저가 바깥 주소로 읽는다)·수십 MB 문자열이 사진 주소로 저장됐다. 운영의 사진 708장은 전부 이 모양이다.
  return url.length <= 300 && !url.includes('..') && /^\/media\/character-images\/[^?#\\\s]+\.(jpe?g|png|webp|gif|avif|heic|heif)(\?v=\d{1,20})?$/i.test(url)
}
