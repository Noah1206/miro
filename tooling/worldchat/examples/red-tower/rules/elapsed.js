// 돌아왔을 때: 지난 월드 시간만큼 굶주림·시험 마감을 계산한다. AI 호출 없음.
// (state, args, ctx) => effects[]   args.hours = 월드 시간으로 환산된 경과 시간
export default (state, { hours }, ctx) => {
  const fx = [{ var: 'world.clock', op: '+', value: hours }]

  const meals = Math.floor(hours / 8) // 8시간마다 한 끼
  const eaten = Math.min(meals, state.player.food)
  const missed = meals - eaten
  if (eaten) fx.push({ var: 'player.food', op: '-', value: eaten })
  if (missed) {
    fx.push({ var: 'player.hp', op: '-', value: missed * 10 })
    fx.push({ var: 'world.events', op: 'push', value: `${missed}끼를 굶었다` })
  }

  // 자리를 비운 사이 지하상가에 누군가 다녀간다(시드 고정 난수 → 재현 가능)
  if (hours >= 12 && ctx.random() < 0.5) {
    fx.push({ var: 'world.events', op: 'push', value: '지하상가에서 비명 소리가 들렸다는 말이 돈다' })
  }
  return fx
}
