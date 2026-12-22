import type { DefaultOverviewRange } from './types'

export const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/

export const MONTH_KEY_RE = /^\d{4}-\d{2}$/

export function dayKeyOf(time: number): string | null {
  if (!Number.isFinite(time)) return null
  const d = new Date(time)
  const y = d.getFullYear()
  if (!Number.isFinite(y) || y < 1970 || y > 9999) return null
  return `${String(y).padStart(4, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function dateOfDayKey(key: string): Date | null {
  if (!DAY_KEY_RE.test(key)) return null
  const y = Number(key.slice(0, 4))
  const m = Number(key.slice(5, 7))
  const d = Number(key.slice(8, 10))
  const date = new Date(y, m - 1, d)
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null
  return date
}

export function shiftDayKey(key: string, delta: number): string | null {
  const date = dateOfDayKey(key)
  if (date === null) return null
  date.setDate(date.getDate() + delta)
  return dayKeyOf(date.getTime())
}

export function weekdayOf(key: string): number | null {
  const date = dateOfDayKey(key)
  return date === null ? null : date.getDay()
}

export function sundayOfWeek(key: string): string | null {
  const weekday = weekdayOf(key)
  return weekday === null ? null : shiftDayKey(key, -weekday)
}

export function startOfDayKey(key: string): number | null {
  const date = dateOfDayKey(key)
  if (date === null) return null
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}

export function endOfDayKey(key: string): number | null {
  const date = dateOfDayKey(key)
  if (date === null) return null
  date.setHours(23, 59, 59, 999)
  return date.getTime()
}

export function daysBackOf(range: DefaultOverviewRange): number {
  return range === 'today' ? 0 : range === '7d' ? 6 : 29
}

export function startOfRecentRange(range: DefaultOverviewRange, now: number): number {
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  start.setDate(start.getDate() - daysBackOf(range))
  return start.getTime()
}

export function shiftMonthKey(month: string, delta: number): string | null {
  if (!MONTH_KEY_RE.test(month) || !Number.isSafeInteger(delta)) return null
  const year = Number(month.slice(0, 4))
  const index = Number(month.slice(5, 7))
  if (index < 1 || index > 12) return null
  const total = year * 12 + (index - 1) + delta
  const y = Math.floor(total / 12)
  if (y < 1970 || y > 9999) return null
  return `${String(y).padStart(4, '0')}-${String(total - y * 12 + 1).padStart(2, '0')}`
}

export function monthGridOf(month: string): (string | null)[][] | null {
  const date = dateOfDayKey(`${month}-01`)
  if (date === null) return null
  if (date.getFullYear() < 1970) return [Array<string | null>(7).fill(null)]
  const firstColumn = date.getDay()
  const index = date.getMonth()
  const weeks: (string | null)[][] = []
  while (date.getMonth() === index) {
    const day = date.getDate()
    const cell = firstColumn + day - 1
    const week = (weeks[Math.floor(cell / 7)] ??= Array<string | null>(7).fill(null))
    week[cell % 7] = `${month}-${String(day).padStart(2, '0')}`
    date.setDate(day + 1)
  }
  if (weeks[weeks.length - 1][6] !== null) weeks.push(Array<string | null>(7).fill(null))
  return weeks
}
