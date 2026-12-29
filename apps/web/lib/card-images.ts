import { characters } from '@miro/db'
import { sql } from 'drizzle-orm'

/**
 * 카드에 보낼 사진 — 저절로 넘어가는 앞 몇 장만(전체를 보내면 목록 응답이 커진다). 12/29 대표 이미지 장수를 풀면서 모든 카드 목록이 같이 쓴다.
 * 11/7: 4 → 8장 — 하렘은 일반·언베일 짝이라 4장이면 언베일을 끈 사람에게 두 명만 돌았다.
 */
export const cardImages = sql<string[]>`coalesce(jsonb_path_query_array(${characters.images}, '$[0 to 7]'), '[]'::jsonb)`
