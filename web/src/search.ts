// Search on this device only, forgiving of spelling (owner, 2026-12-17). The phone has the same
// rules (app/lib/src/search.dart); both answer the same cases (search-cases.json).

export interface Doc {
  id: string
  tab: string
  title: string
  /** More words that find this record: status, category, note, person. */
  text: string
  /** Newest first among equally good finds. */
  at: string
  /** Paise: "15000", "15,000" and "15k" find ₹15,000. */
  amount?: number
}

/**
 * found: the words are there. fixed: nothing for the words as typed, one word is clearly closest.
 * suggest: several are equally close, so ask. none: nothing near.
 */
export type Mode = 'empty' | 'found' | 'fixed' | 'suggest' | 'none'
export interface Answer<T extends Doc = Doc> {
  mode: Mode
  /** The words the hits are for: as typed, or put right. */
  used: string
  hits: T[]
  options: string[]
}

const MAX_OPTIONS = 5
const ACCENTS = 'àáâãäåāăąçćčďèéêëēėęěìíîïīįñńňòóôõöøōőŕřśšşťùúûüūůűųýÿžźż'
const PLAIN = 'aaaaaaaaacccdeeeeeeeeiiiiiinnnoooooooorrssstuuuuuuuuyyzzz'
const plain = new Map([...ACCENTS].map((c, i) => [c, PLAIN[i]]))
const fold = (s: string) => [...s.toLowerCase()].map((c) => plain.get(c) ?? c).join('')

const WORD = /\d+(?:\.\d+)?k(?![\p{L}\p{M}\p{N}])|\d+(?:\.\d+)?(?![\p{L}\p{M}\p{N}])|[\p{L}\p{M}\p{N}]+/gu
const number = (x: number) => String(Math.round(x * 100) / 100)

/** Lower case, no accents or punctuation; "Ravi's" is ravi, "15,000" and "15k" are 15000. */
export function words(s: string): string[] {
  const t = fold(s).replace(/['’]s(?![\p{L}\p{M}\p{N}])/gu, '').replace(/['’]/g, '').replace(/(\d),(?=\d{2,3}(?!\d))/g, '$1')
  return (t.match(WORD) ?? []).map((w) => (/^\d+(\.\d+)?k$/.test(w) ? number(parseFloat(w) * 1000) : w.includes('.') ? number(parseFloat(w)) : w))
}

export interface Index<T extends Doc = Doc> {
  docs: T[]
  titles: string[]
  /** For each word: where it is, as the record's place × 2, + 1 when it is not in the title. */
  vocab: Map<string, number[]>
}

export function buildIndex<T extends Doc>(docs: T[]): Index<T> {
  const vocab = new Map<string, number[]>()
  const titles: string[] = []
  const put = (w: string, at: number) => {
    const list = vocab.get(w)
    if (list) list.push(at)
    else vocab.set(w, [at])
  }
  docs.forEach((d, i) => {
    const title = new Set(words(d.title))
    titles.push([...title].join(' '))
    title.forEach((w) => put(w, i * 2))
    const rest = words(d.text)
    if (d.amount !== undefined) rest.push(number(d.amount / 100))
    new Set(rest).forEach((w) => !title.has(w) && put(w, i * 2 + 1))
  })
  return { docs, titles, vocab }
}

/** 0 the word, 1 its start, 2 inside it, null not at all. Numbers are found from their start only. */
function fit(q: string, w: string): number | null {
  if (w === q) return 0
  if (w.startsWith(q)) return 1
  return q.length > 1 && !/^\d/.test(q) && w.includes(q) ? 2 : null
}

/** "slry" is "salary" with vowels left out. */
function vowelsMissing(q: string, w: string): boolean {
  let i = 0
  for (const c of w) {
    if (c === q[i]) i++
    else if (!'aeiou'.includes(c)) return false
  }
  return i === q.length
}

/** Letters to change, add, drop or swap with their neighbour; more than [max] counts as max + 1. */
function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1
  let before: number[] = []
  let last = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) {
      let d = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, before[j - 2] + 1)
      row.push(d)
    }
    if (Math.min(...row) > max) return max + 1
    before = last
    last = row
  }
  return last[b.length]
}

/** How far a word is from what was typed; null when too far. Short words and numbers are never guessed. */
function guess(q: string, w: string): number | null {
  if (q.length < 3 || w.length < 3 || /\d/.test(q) || /\d/.test(w)) return null
  const max = q.length <= 5 ? 1 : 2
  const d = distance(q, w, max)
  const cost = vowelsMissing(q, w) ? 3 : d <= max ? d * 4 : null
  return cost === null ? null : cost + (q[0] === w[0] ? 0 : 2)
}

function find<T extends Doc>(ix: Index<T>, qs: string[], tab?: string): T[] {
  let total: Map<number, number> | null = null
  for (const q of qs) {
    const best = new Map<number, number>()
    for (const [w, places] of ix.vocab) {
      const f = fit(q, w)
      if (f === null) continue
      for (const p of places) {
        const i = p >> 1
        if ((total && !total.has(i)) || (tab && ix.docs[i].tab !== tab)) continue
        const score = f * 2 + (p & 1)
        if (score < (best.get(i) ?? 99)) best.set(i, score)
      }
    }
    for (const [i, s] of best) best.set(i, s + (total?.get(i) ?? 0))
    total = best
  }
  const whole = qs.join(' ')
  const rank = (i: number, s: number) => (ix.titles[i] === whole ? -1 : s)
  return [...(total ?? [])]
    .map(([i, s]) => ({ d: ix.docs[i], i, s: rank(i, s) }))
    .sort((a, b) => a.s - b.s || (a.d.at < b.d.at ? 1 : a.d.at > b.d.at ? -1 : a.i - b.i))
    .map((x) => x.d)
}

/** [exact]: only the words as typed ("Search for slry instead"). */
export function search<T extends Doc>(ix: Index<T>, query: string, { tab, exact = false }: { tab?: string; exact?: boolean } = {}): Answer<T> {
  const qs = words(query)
  const used = qs.join(' ')
  if (!qs.length) return { mode: 'empty', used, hits: [], options: [] }
  const hits = find(ix, qs, tab)
  if (hits.length) return { mode: 'found', used, hits, options: [] }
  const none: Answer<T> = { mode: 'none', used, hits: [], options: [] }
  if (exact) return none

  // For each word that is nowhere, the nearest words of the records.
  const choices = qs.map((q) => {
    const near: { w: string; cost: number; n: number }[] = []
    for (const [w, places] of ix.vocab) {
      const here = tab ? places.filter((p) => ix.docs[p >> 1].tab === tab) : places
      if (!here.length) continue
      if (fit(q, w) !== null) return [{ w: q, cost: 0, n: 0 }]
      const cost = guess(q, w)
      if (cost !== null) near.push({ w, cost, n: here.length })
    }
    return near.sort((a, b) => a.cost - b.cost || b.n - a.n || (a.w < b.w ? -1 : 1)).slice(0, MAX_OPTIONS)
  })
  if (choices.some((c) => !c.length)) return none
  // The nearest of each, then the others one word at a time.
  const best = choices.map((c) => c[0])
  const tries = [best, ...choices.flatMap((c, i) => c.slice(1).map((o) => best.map((b, j) => (i === j ? o : b))))]
    .map((ws) => ({ q: ws.map((x) => x.w), cost: ws.reduce((s, x) => s + x.cost, 0) }))
    .map((t) => ({ ...t, hits: find(ix, t.q, tab) }))
    .filter((t) => t.hits.length)
  tries.sort((a, b) => a.cost - b.cost)
  if (!tries.length) return none
  const names = tries.map((t) => t.q.join(' ')).slice(0, MAX_OPTIONS)
  if (tries.length > 1 && tries[1].cost === tries[0].cost) return { mode: 'suggest', used, hits: [], options: names }
  return { mode: 'fixed', used: names[0], hits: tries[0].hits, options: names.slice(1) }
}

/** The text cut into parts, with the parts that fit the words marked. */
export function marks(text: string, used: string): { text: string; on: boolean }[] {
  const qs = used.split(' ').filter(Boolean)
  const out: { text: string; on: boolean }[] = []
  const add = (t: string, on: boolean) => {
    if (!t) return
    const last = out.at(-1)
    if (last && last.on === on) last.text += t
    else out.push({ text: t, on })
  }
  let at = 0
  for (const m of text.matchAll(/\d[\d,]*(?:\.\d+)?|[\p{L}\p{M}\p{N}]+/gu)) {
    add(text.slice(at, m.index), false)
    at = m.index + m[0].length
    const w = words(m[0])[0] ?? ''
    const q = qs.filter((x) => fit(x, w) !== null).sort((a, b) => b.length - a.length)[0]
    // A number, or letters that do not fold one to one, are marked whole.
    if (q === undefined) add(m[0], false)
    else if (/^\d/.test(w) || w.length !== m[0].length) add(m[0], true)
    else {
      const i = w.indexOf(q)
      add(m[0].slice(0, i), false)
      add(m[0].slice(i, i + q.length), true)
      add(m[0].slice(i + q.length), false)
    }
  }
  add(text.slice(at), false)
  return out
}
