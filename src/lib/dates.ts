// Dates are kept as local 'YYYY-MM-DD' strings and months as 'YYYY-MM', so an
// expense never moves to another day because of a time zone.

export function toISODate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

function parts(iso: string): [number, number, number] {
  const [year, month, day = 1] = iso.split('-').map(Number)
  return [year, month, day]
}

export const monthKey = (iso: string) => iso.slice(0, 7)

export const dayOfMonth = (iso: string) => Number(iso.slice(8, 10))

export function daysInMonth(month: string): number {
  const [year, m] = parts(month)
  return new Date(year, m, 0).getDate()
}

export function addMonths(month: string, count: number): string {
  const [year, m] = parts(month)
  return monthKey(toISODate(new Date(year, m - 1 + count, 1)))
}

export function addDays(iso: string, count: number): string {
  const [year, month, day] = parts(iso)
  return toISODate(new Date(year, month - 1, day + count))
}

/** Whole days from `from` to `to`. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000)
}

function format(iso: string, options: Intl.DateTimeFormatOptions): string {
  const [year, month, day] = parts(iso)
  return new Date(year, month - 1, day).toLocaleDateString(undefined, options)
}

/** "20 Dec", with the year when it is not this one. */
export const shortDate = (iso: string, now = new Date()) =>
  format(iso, {
    day: 'numeric',
    month: 'short',
    ...(Number(iso.slice(0, 4)) !== now.getFullYear() && { year: 'numeric' }),
  })

export const longDate = (iso: string) => format(iso, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })

export const monthName = (month: string) => format(month, { month: 'long' })

export const monthAndYear = (month: string) => format(month, { month: 'long', year: 'numeric' })

export function ordinal(n: number): string {
  const teens = n % 100 >= 11 && n % 100 <= 13
  const suffix = teens ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')
  return `${n}${suffix}`
}
