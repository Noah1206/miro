/** 작품 대표 이미지 장수(12/29 사용자: 5 → 10). 만들기 화면과 저장(resolveCharacterImages)이 같이 쓴다. */
export const CHARACTER_IMAGE_LIMIT = 10
/** 한 번 저장할 때 보내는 새 사진의 합 — 서버가 요청 본문을 32MB 까지 받는다(next.config bodySizeLimit). 글 몫을 남긴다. */
export const UPLOAD_TOTAL_BYTES = 30 * 1024 * 1024
