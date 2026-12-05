// 돌아왔을 때: 날짜를 넘기고, 오래 못 만났으면 유나가 먼저 문자를 보낸다.
export default (state, { hours }) => {
  const days = Math.floor((state.world.hour + hours) / 24)
  const fx = [
    { var: 'world.day', op: '+', value: days },
    { var: 'world.hour', op: 'set', value: (state.world.hour + hours) % 24 },
  ]
  const yuna = state.character['han-yuna']
  if (days >= 2 && yuna.affection >= 30) {
    fx.push({ builtin: 'notify', to: 'player', channel: 'message', from: 'han-yuna', text: '요즘 옥상 안 오더라. 바빠?' })
  }
  return fx
}
