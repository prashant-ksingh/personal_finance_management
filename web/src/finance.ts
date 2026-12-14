// Money: monthly limits per category, the board's pushback when a spend breaks
// one, and how much of the month was necessary. Pure functions.

import { CATEGORIES, CATEGORY_LABEL, formatRupees, latestVersions, moneyLeft, type Category, type Entry } from './records'

export interface Limit {
  type: 'limit'
  id: string
  version: number
  created: string
  category: Category
  /** Whole paise per month. */
  amount: number
}

export function newLimit(category: Category, amount: number, now: Date, id: string): Limit {
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error('A limit must be more than zero.')
  return { type: 'limit', id, version: 1, created: now.toISOString(), category, amount }
}

/** The newest limit for each category. */
export function currentLimits(limits: Limit[]): Partial<Record<Category, number>> {
  const out: Partial<Record<Category, number>> = {}
  const newest: Partial<Record<Category, string>> = {}
  for (const l of limits) {
    if (!newest[l.category] || l.created > newest[l.category]!) {
      newest[l.category] = l.created
      out[l.category] = l.amount
    }
  }
  return out
}

const spendsIn = (entries: Entry[], month: string) =>
  latestVersions(entries).filter((e) => e.kind === 'spend' && e.day.startsWith(`${month}-`))

export function byCategory(entries: Entry[], month: string): Partial<Record<Category, number>> {
  const out: Partial<Record<Category, number>> = {}
  for (const e of spendsIn(entries, month)) {
    const c = e.category ?? 'other'
    out[c] = (out[c] ?? 0) + (e.amount ?? 0)
  }
  return out
}

/** What a new spend would break, in plain words. Empty when it is within every limit. */
export function overLimits(entries: Entry[], limits: Limit[], month: string, spend: { category: Category; amount: number }): string[] {
  const out: string[] = []
  const limit = currentLimits(limits)[spend.category]
  if (limit !== undefined) {
    const after = (byCategory(entries, month)[spend.category] ?? 0) + spend.amount
    if (after > limit) out.push(`Over the ${CATEGORY_LABEL[spend.category]} limit by ${formatRupees(after - limit)}.`)
  }
  const { budget, spent } = moneyLeft(entries, month)
  if (budget !== null && spent + spend.amount > budget) out.push(`Over the monthly budget by ${formatRupees(spent + spend.amount - budget)}.`)
  return out
}

export function necessity(entries: Entry[], month: string): { necessary: number; notNecessary: number; unanswered: number } {
  const out = { necessary: 0, notNecessary: 0, unanswered: 0 }
  for (const e of spendsIn(entries, month)) {
    const key = e.necessary === true ? 'necessary' : e.necessary === false ? 'notNecessary' : 'unanswered'
    out[key] += e.amount ?? 0
  }
  return out
}

export function decodeLimit(v: Record<string, unknown>): Limit | null {
  const ok = CATEGORIES.includes(v.category as Category) && Number.isSafeInteger(v.amount) && (v.amount as number) > 0
  return ok ? (v as unknown as Limit) : null
}
