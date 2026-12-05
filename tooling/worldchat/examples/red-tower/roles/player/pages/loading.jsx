// AI 답을 기다리는 동안 미로가 띄우는 화면(답이 오면 미로가 내린다).
export default function Loading() {
  return (
    <div style={{ display: 'grid', placeItems: 'center', height: '100%', color: '#ff8a8a', fontFamily: 'system-ui' }}>
      <div style={{ animation: 'pulse 1.2s infinite' }}>탑이 지켜보고 있다…</div>
      <style>{'@keyframes pulse{50%{opacity:.3}}'}</style>
    </div>
  )
}
