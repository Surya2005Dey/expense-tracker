export const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD', 'CAD', 'JPY']

const REGION_CURRENCY: Record<string, string> = {
  IN: 'INR', US: 'USD', GB: 'GBP', AE: 'AED', SG: 'SGD', AU: 'AUD', CA: 'CAD', JP: 'JPY',
  DE: 'EUR', FR: 'EUR', ES: 'EUR', IT: 'EUR', NL: 'EUR', IE: 'EUR',
}

/** A first guess from the computer's time zone and language; the user can change it in Settings. */
export function guessCurrency(): string {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  if (zone === 'Asia/Kolkata' || zone === 'Asia/Calcutta') return 'INR'
  const region = globalThis.navigator?.language.split('-')[1]?.toUpperCase() ?? ''
  return REGION_CURRENCY[region] ?? 'USD'
}

/** Commas group thousands, except a last one with one or two digits after it ("12,50"), which is a decimal comma. */
export function toDecimalPoint(text: string): string {
  return /^(\d{1,3}(\.\d{3})+|\d+),\d{1,2}$/.test(text)
    ? text.replace(/\./g, '').replace(',', '.')
    : text.replace(/,/g, '')
}

/** 10 billion, in hundredths. Anything larger is a typing mistake, and would not fit on screen. */
export const MAX_AMOUNT = 1_000_000_000_000

/** Reads what a person types, such as "1,250.5" or "12,50", as hundredths. Returns null if it is not an amount. */
export function parseAmount(input: string): number | null {
  const cleaned = toDecimalPoint(input.replace(/\s/g, ''))
  if (!/^(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(cleaned)) return null
  const minor = Math.round(Number(cleaned) * 100)
  return minor > 0 && minor <= MAX_AMOUNT ? minor : null
}

// Indian currency is grouped as 1,00,000.
const localeFor = (currency: string) => (currency === 'INR' ? 'en-IN' : undefined)

export function formatMoney(minor: number, currency: string): string {
  const digits = minor % 100 === 0 ? 0 : 2
  return new Intl.NumberFormat(localeFor(currency), {
    style: 'currency',
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(minor / 100)
}

export function currencySymbol(currency: string): string {
  const parts = new Intl.NumberFormat(localeFor(currency), { style: 'currency', currency }).formatToParts(0)
  return parts.find((part) => part.type === 'currency')?.value ?? currency
}

/** Round axis values from 0 that cover `max`, such as 0, 10000, 20000, 30000, 40000. */
export function niceTicks(max: number): number[] {
  if (max <= 0) return [0, 1]
  const rough = max / 4
  const power = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough) ?? 10 * power
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step)
}

/** One style per axis: in full below 10,000, short (10K) once the axis reaches it. */
export function formatAxis(value: number, top: number): string {
  return new Intl.NumberFormat('en-US', top >= 10_000 ? { notation: 'compact' } : {}).format(value)
}
