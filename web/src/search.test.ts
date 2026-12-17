import { describe, expect, test } from 'vitest'
import { buildIndex, marks, search, words, type Doc } from './search'
import shared from './search-cases.json'

interface Case { q: string; mode: string; hits: string[]; used?: string; tab?: string; exact?: boolean; options?: string[] }

describe('search, the cases shared with the phone', () => {
  const ix = buildIndex(shared.docs as Doc[])
  test.each((shared.cases as Case[]).map((c) => [`"${c.q}"${c.tab ? ` in ${c.tab}` : ''}${c.exact ? ', as typed' : ''}`, c] as const))('%s', (_, c) => {
    const a = search(ix, c.q, { tab: c.tab, exact: c.exact })
    expect({ mode: a.mode, hits: a.hits.map((d) => d.id), options: a.options }).toEqual({ mode: c.mode, hits: c.hits, options: c.options ?? [] })
    if (c.used) expect(a.used).toBe(c.used)
  })
})

test('words: case, accents, punctuation and amounts', () => {
  expect(words("Ravi's CAFÉ — ₹1,50,000 or 1.5k, 2.50!")).toEqual(['ravi', 'cafe', '150000', 'or', '1500', '2.5'])
  expect(words('यह नोट 12 4th')).toEqual(['यह', 'नोट', '12', '4th'])
})

test('marks: the part that fits, nothing else, and the text is never changed', () => {
  const on = (t: string, q: string) => marks(t, q).filter((m) => m.on).map((m) => m.text)
  expect(on('Salary for Ravi', 'sal ravi')).toEqual(['Sal', 'Ravi'])
  expect(on('Café ₹15,000', 'cafe 15000')).toEqual(['Café', '15,000'])
  expect(on('Nothing here', 'zzz')).toEqual([])
  for (const t of ['Salary — ₹15,000.', '<b>Ravi</b>', '', '  a  ']) expect(marks(t, 'ravi sal 15000').map((m) => m.text).join('')).toBe(t)
})

test('at most five options', () => {
  const docs = ['bat', 'cat', 'hat', 'mat', 'rat', 'sat', 'fat'].map((t, i) => ({ id: `${i}`, tab: 'x', title: t, text: '', at: '' }))
  expect(search(buildIndex(docs), 'zat')).toMatchObject({ mode: 'suggest', options: ['bat', 'cat', 'fat', 'hat', 'mat'] })
})

test('10,000 records answer within 50 ms, also when the word must be guessed', () => {
  const part = (n: number) => ['ka', 'mo', 'ri', 'ta', 'shu', 'ven', 'lo', 'pra'][n % 8]
  const name = (n: number) => part(n) + part(n >> 3) + part(n >> 6) + part(n >> 9)
  const docs = Array.from({ length: 10_000 }, (_, i) => ({ id: `${i}`, tab: 'money', title: `${name(i)} ${name(i * 7)}`, text: `Spend Food note ${name(i * 13)}`, at: `${i}`, amount: i * 100 }))
  docs[5000].title = 'Salary'
  const ix = buildIndex(docs)
  for (const q of ['salary', 'slry', 'food', 'sala', 'zzzzzz']) {
    const times = Array.from({ length: 5 }, () => { const t = performance.now(); search(ix, q); return performance.now() - t }).sort((a, b) => a - b)
    expect(times[2], q).toBeLessThan(50)
  }
  // The longest thing the box takes, every word misspelt: still no wait worth noticing.
  const t = performance.now()
  search(ix, 'salayr gardne '.repeat(14))
  expect(performance.now() - t).toBeLessThan(1000)
  expect(search(ix, 'slry')).toMatchObject({ mode: 'fixed', used: 'salary' })
})
