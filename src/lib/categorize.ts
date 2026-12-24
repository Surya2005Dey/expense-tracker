// A guess at the category from a shop name or bank narration. The person can
// always change it; this only saves taps.

import type { Category } from '../types'

// Checked in order, so "Uber Eats" is food before "Uber" is transport.
const RULES: [string, RegExp][] = [
  ['Food', /swiggy|zomato|uber ?eats|restaurant|caf[eé]|coffee|starbucks|\bchai\b|pizza|burger|domino|kfc|mcdonald|biryani|dhaba|bakery|sweets|hotel\b|food|dining/],
  ['Groceries', /grocer|supermarket|big ?basket|blinkit|zepto|instamart|jio ?mart|d-?mart|kirana|provision|\bmilk\b|dairy|vegetable|\bfruits?\b|more retail|spencer/],
  ['Entertainment', /netflix|spotify|prime video|amazon prime|hotstar|youtube|book ?my ?show|movie|cinema|\bpvr\b|\binox\b|\bgames?\b|steam|playstation/],
  ['Transport', /\buber\b|\bola\b|rapido|metro\b|irctc|railway|petrol|diesel|\bfuel\b|\bhpcl\b|\biocl\b|\bbpcl\b|parking|\btoll\b|fastag|\bauto\b(?![\s_/-]*(debit|pay|renew|credit|sweep|mandate))|\bcab\b|\btaxi\b|\bbus\b|redbus|flight|indigo|air ?india/],
  ['Health', /pharmacy|chemist|medic|hospital|clinic|doctor|diagnostic|\blab\b|apollo|netmeds|\b1mg\b|dental|optical/],
  ['Bills', /electric|water bill|gas bill|\blpg\b|broadband|internet|recharge|airtel|\bjio\b|vodafone|\bvi\b|\bbsnl\b|\bdth\b|insurance|\bemi\b|postpaid/],
  ['Education', /school|college|university|tuition|course|udemy|coursera|\bbooks?\b|stationery|exam fee/],
  ['Rent', /\brent\b|\blandlord\b/],
  ['Shopping', /amazon|flipkart|myntra|ajio|meesho|\bstore\b|\bmall\b|fashion|apparel|clothing|footwear|electronics|croma|reliance digital|decathlon/],
]

/** Whether the text has this word or phrase on its own, not inside another word ("rent" in "current"). */
function mentions(text: string, name: string): boolean {
  const literal = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?<![\\p{L}\\p{N}])${literal}(es|s)?(?![\\p{L}\\p{N}])`, 'u').test(text)
}

/** The id of a matching category, or undefined when nothing fits. */
export function guessCategory(text: string, categories: Category[]): string | undefined {
  // "Thank you for shopping" at the foot of a receipt says nothing about what was bought.
  const needle = text.toLowerCase().replace(/.*(thank you|thanks for|visit again).*/g, ' ')
  if (!needle.trim()) return undefined
  // A category's own name in the text is the strongest hint (this covers ones the person added).
  const named = categories.find(
    (c) => c.name.length > 3 && c.name !== 'Other' && mentions(needle, c.name.toLowerCase()),
  )
  if (named) return named.id

  for (const [name, pattern] of RULES) {
    if (!pattern.test(needle)) continue
    const match = categories.find((c) => c.name.toLowerCase() === name.toLowerCase())
    if (match) return match.id
  }
  return undefined
}
