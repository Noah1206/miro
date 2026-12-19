let line: Promise<unknown> = Promise.resolve()

/**
 * 저장 뒤 AI 작업(관계 성격표·목소리 배정)을 한 줄로 세운다 — 공급자 문이 뒤 작업을 한 번에 하나만 받아서, 저장 직후 둘이 같이 시작하면
 * 나머지가 부르기도 전에 'provider_overloaded' 로 튕겼다(12/18 하루 13건). 대화가 몰려 그래도 튕기면 5초·20초 뒤에 다시 본다.
 * ponytail: 프로세스 메모리(운영은 맥 한 대). 서버가 여러 대가 되면 작업 표로.
 */
export function inLine<T>(job: () => Promise<T>, waits: readonly number[] = [5_000, 20_000]): Promise<T> {
  const attempt = async (): Promise<T> => {
    for (let i = 0; ; i++) {
      try { return await job() } catch (e) {
        if (i >= waits.length || !/provider_overloaded/.test((e as Error).message)) throw e
        await new Promise(resolve => setTimeout(resolve, waits[i]))
      }
    }
  }
  const run = line.then(attempt, attempt)
  line = run.catch(() => undefined)
  return run
}
