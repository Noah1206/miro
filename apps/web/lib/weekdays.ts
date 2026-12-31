/** 월~일 요일 이름(월·Mon·月·周一) — 2024-01-01 이 월요일이다. */
export const weekdayLabels = (locale: string) => Array.from({ length: 7 }, (_, i) =>
  new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(Date.UTC(2024, 0, 1 + i)))
