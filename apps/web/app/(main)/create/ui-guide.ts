export const UI_SAMPLE = `function StatusCard({ name = '아리아', hp = 80, maxHp = 100, items = ['물약'] }) {
  const [open, setOpen] = useState(false)
  const ratio = Math.max(0, Math.min(1, hp / maxHp))
  return (
    <div className="rounded-2xl bg-zinc-900 p-4 text-zinc-100">
      <div className="flex items-center justify-between">
        <p className="font-bold">{name}</p>
        <button type="button" className="text-sm text-zinc-400" onClick={() => setOpen(!open)}>
          소지품 {items.length}
        </button>
      </div>
      <div className="mt-3 h-2 rounded-full bg-zinc-700">
        <div className="h-2 rounded-full bg-rose-500" style={{ width: \`\${ratio * 100}%\` }} />
      </div>
      <p className="mt-1 text-sm text-zinc-400">체력 {hp} / {maxHp}</p>
      {open && (
        <div className="mt-3 flex flex-wrap gap-2">
          {items.map((item) => (
            <button key={item} type="button" className="rounded-lg bg-zinc-700 px-3 py-2 text-sm"
              onClick={() => sendMessage(\`\${item}을(를) 사용한다\`)}>
              {item}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
`

/** 배경 예시 — 꽉 채운 바탕 위에 빗줄기. */
export const UI_BACKGROUND_SAMPLE = `function RainScene({ level = 2, sky = '#1e293b' }) {
  const photoBehind = usePhotoBehind()
  return (
    <div className="fixed inset-0 overflow-hidden" style={{ background: photoBehind ? 'rgb(2 6 23 / 0.35)' : \`linear-gradient(\${sky}, #020617)\` }}>
      <style>{'@keyframes fall { to { transform: translateY(115vh) } }'}</style>
      {Array.from({ length: level * 40 }).map((_, i) => (
        <i key={i} className="absolute -top-16 h-14 w-px bg-white/40"
          style={{ left: \`\${(i * 37) % 100}%\`, animation: \`fall \${0.7 + (i % 5) * 0.12}s linear \${(i * 0.17) % 1}s infinite\` }} />
      ))}
    </div>
  )
}
`

/** 떠 있는 창 예시 — 누르면 그 말을 바로 보낸다. */
export const UI_FLOAT_SAMPLE = `function ChoiceBox({ title = '어떻게 할까?', choices = ['문을 연다', '뒤로 물러선다'] }) {
  return (
    <div className="rounded-2xl bg-zinc-900 p-4 text-zinc-100">
      <p className="pr-10 font-bold">{title}</p>
      <div className="mt-3 grid gap-2">
        {choices.map((choice) => (
          <button key={choice} type="button" className="rounded-xl bg-zinc-700 px-4 py-3 text-left"
            onClick={() => sendMessage(choice)}>
            {choice}
          </button>
        ))}
      </div>
    </div>
  )
}
`

/** 사진 배경 예시 — 지금 장면의 상황 사진을 화면 가득 천천히 움직인다. */
export const UI_PHOTO_SAMPLE = `function PhotoScene({ shade = 0.35 }) {
  const photo = usePhoto()
  return (
    <div className="fixed inset-0 overflow-hidden bg-zinc-950">
      <style>{'@keyframes drift { from { transform: scale(1) } to { transform: scale(1.08) } } @keyframes show { from { opacity: 0 } }'}</style>
      {photo && (
        <div key={photo} className="absolute inset-0" style={{ animation: 'show 0.8s ease-out' }}>
          <img src={photo} alt="" className="h-full w-full object-cover object-top landscape:object-contain" style={{ animation: 'drift 16s ease-in-out infinite alternate' }} />
        </div>
      )}
      <div className="absolute inset-0 bg-black" style={{ opacity: shade }} />
    </div>
  )
}
`
