'use server'
import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth'
import { replySupport } from '@/lib/support'
import { asForm, isUuid } from '@/lib/input'

/** 문의 답장 — 회원의 문의 창에 바로 보이고, 알림을 켠 회원에게는 기기 알림이 간다. */
export async function reply(form: FormData) {
  form = asForm(form)
  await requireAdmin('reports.act')
  const userId = String(form.get('userId') ?? ''), body = String(form.get('body') ?? '').trim().slice(0, 2000)
  if (!isUuid(userId) || !body) return
  await replySupport(userId, body)
  revalidatePath('/support')
}
