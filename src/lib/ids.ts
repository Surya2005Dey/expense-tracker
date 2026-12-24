/** A random id. crypto.randomUUID only exists on https and localhost, so fall back where it is missing. */
export function newId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** The time of a change. Always later than the version being replaced, even if another device's clock ran fast. */
export function stamp(previous = 0): number {
  return Math.max(Date.now(), previous + 1)
}
