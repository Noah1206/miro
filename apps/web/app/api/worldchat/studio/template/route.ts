import { templateZip } from '@/lib/worldchat/studio'

/** 월드 템플릿(공식 예제 월드 폴더 전체 + AI_PROMPT.md) zip. 로그인 없이 받을 수 있다. */
export async function GET() {
  const z = await templateZip()
  if (!z) return new Response('not found', { status: 404 })
  return new Response(new Uint8Array(z), { headers: { 'content-type': 'application/zip', 'content-disposition': 'attachment; filename="miro-world-template.zip"', 'cache-control': 'public, max-age=300' } })
}
