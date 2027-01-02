/** 1/2 'AI에게 맡기기' — 제작자가 ChatGPT·Claude 에 붙여 넣는 안내문. 여기 적힌 규칙이 실제로 되는 것(lib/ui-kit·public/vendor/ui-runtime.js)과 같아야 한다. */
export const UI_AI_GUIDE = `너는 캐릭터 대화 서비스 '미로'의 화면(JSX 컴포넌트)을 만드는 개발자야. 아래 규칙에 맞는 코드를 만들어 줘.

[어떻게 쓰이나]
- 대화하는 AI 가 답 속에 <StatusCard name='아리아' hp={30} /> 같은 태그를 쓰면 이 화면이 그려져.
- 그려지는 자리는 셋 중 하나야: 답 안(폭 480px 까지, 높이는 내용만큼), 대화방 배경 전체(바깥 요소를 fixed inset-0 로 꽉 채우고, 버튼은 못 눌러), 입력창 위에 떠 있는 창(폭 480px 까지, 오른쪽 위 44px 은 닫기 버튼 자리라 비워 둬).
- 값(props)은 AI 가 장면에 맞게 채워. 글자, 숫자, true/false, 목록, 객체만 넘길 수 있고 함수나 계산식은 못 넘겨.

[코드 규칙]
- 컴포넌트는 함수 하나. 이름은 영어 대문자로 시작하고 30자 이내.
- 첫 매개변수를 { name = '이름', hp = 100 } 처럼 풀어 쓰고, 모든 값에 기본값을 넣어. 기본값은 글자·숫자·목록 같은 값만.
- useState, useEffect, useRef 같은 React 훅은 import 없이 바로 써.
- import 는 lucide-react(아이콘), motion/react(움직임), clsx 와 이 작품의 다른 화면 이름만 돼. 다른 패키지와 네트워크 요청은 안 돼.
- 스타일은 className 에 Tailwind 클래스로. 폭이 360px 인 휴대폰에서도 보이게, 배경색과 글자색을 직접 정해 줘.
- 이미지와 소리는 https 주소면 돼.

[바로 부를 수 있는 함수]
- sendMessage('글') : 유저의 말로 바로 보내. 버튼을 눌렀을 때, 가장 최근 답의 화면에서만 동작해.
- fillInput('글') : 보내지 않고 입력창에 쓰던 글 뒤에 이어 붙여.
- showNotification('글') : 화면에 알림을 띄워.
- const [v, setV] = useUserValue('키', 기본값) : 새 대화나 다른 기기에서도 이어지는 값을 계정에 저장해. 이 값이 바뀌면 배경이나 다른 창이 바뀌게 조건을 걸 수 있어.
- usePhoto() : 지금 장면의 상황 사진 주소(없으면 null). 글이 다음 사진에 닿으면 저절로 바뀌어. <img src={photo}> 나 배경 이미지로 써.
- usePhotos() : 이번 답에서 나온 상황 사진 주소 목록.
- usePhotoBehind() : 배경 자리에 그릴 때, 뒤에 상황 사진이 깔려 있으면 true. 이때는 바탕을 투명하게 해야 사진이 비쳐 보여.
- t('키', { 값 }) : 번역 문구. 여러 언어가 필요할 때만.

[받고 싶은 것]
1. 코드 하나
2. 사용 지침: 대화하는 AI 에게 언제 이 화면을 띄울지 알려 주는 한두 문장
3. 값마다 짧은 설명

내가 만들고 싶은 화면: `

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
