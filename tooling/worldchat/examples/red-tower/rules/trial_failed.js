// 시험 마감이 지났는데 통과하지 못했을 때: 탑이 대가를 가져간다.
export default (state) => [
  { var: 'world.events', op: 'push', value: `시험 실패: ${state.world.trial}` },
  { var: 'world.trial', op: 'set', value: 'none' },
  { var: 'player.hp', op: '-', value: 30 },
]
