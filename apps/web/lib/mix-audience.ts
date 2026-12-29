/**
 * 남성향·여성향을 목록 전체에 고르게 섞는다 — 각 쪽 안의 순서(랭킹·최신)는 그대로, 적은 쪽이 처음부터 끝까지 같은 간격으로 놓인다.
 * 12/29 사용자: 탐색에서 남자·여자 캐릭터 순서를 섞어 달라 — 12/4 '여성향은 맨 뒤로'를 뒤집음. 서버(lib/home)와 화면(search/screen)이 같이 쓴다.
 */
export function mixAudience<T extends { audience?: 'male' | 'female' | null }>(items: T[]): T[] {
  const spread = (list: T[]) => list.map((c, i) => ({ c, at: (i + 0.5) / list.length }))
  return [...spread(items.filter(c => c.audience !== 'female')), ...spread(items.filter(c => c.audience === 'female'))].sort((a, b) => a.at - b.at).map(x => x.c)
}
