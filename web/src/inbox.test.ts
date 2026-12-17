import { describe, expect, test } from 'vitest'
import { decodeAny } from './decisions'
import { changeInbox, inboxList, newInbox, readShared, readTags, sameLink, sourceOf, wordsOf, type InboxItem } from './inbox'
import cases from './share-cases.json'

const now = new Date('2026-12-17T10:00:00')
const later = (min: number) => new Date(now.getTime() + min * 60_000)
const make = (f: Partial<InboxItem> = {}, at = now, id = 'i1') => newInbox({ title: 'Garden', note: '', tags: [], area: 'personal', ...f }, at, id)
const enc = (v: unknown) => new TextEncoder().encode(JSON.stringify(v))

describe('what was shared', () => {
  test.each(cases.cases)('$name', (c) => {
    const got = readShared(c.text, c.subject)
    expect(got).toEqual({ title: c.title, ...(c.url ? { url: c.url } : {}), note: c.note })
    if (c.url) expect(sourceOf(c.url)).toBe(c.source)
  })

  test('a very long title is shortened and nothing is lost', () => {
    const long = 'word '.repeat(60).trim()
    const got = readShared(long)
    expect(got.title).toHaveLength(200)
    expect(got.note).toBe(long)
  })

  test('tags: any writing, each once', () => {
    expect(readTags('#Garden, home  home,#DIY')).toEqual(['garden', 'home', 'diy'])
    expect(readTags(' , ')).toEqual([])
    expect(readTags(Array.from({ length: 14 }, (_, i) => `t${i}`).join(' '))).toHaveLength(10)
  })
})

describe('kept items', () => {
  test('need something; only web links', () => {
    expect(() => make({ title: ' ' })).toThrow('Paste a link or write something first.')
    expect(() => make({ url: 'javascript:alert(1)' })).toThrow('A link starts with')
    expect(() => make({ note: 'x'.repeat(5001) })).toThrow('Keep the note under')
    expect(make({ url: '' })).not.toHaveProperty('url')
  })

  test('the stored form opens again; anything odd is refused', () => {
    const i = make({ url: 'https://a.example/x', idea: 'learn', tags: ['diy'], note: 'Look' })
    expect(decodeAny(enc(i), 'i1', 1)).toEqual(i)
    for (const bad of [{ url: 'javascript:alert(1)' }, { url: 'https://a b' }, { title: '' }, { idea: 'war' }, { status: 'gone' }, { tags: 'x' }, { tags: [''] }, { area: 'x' }])
      expect(decodeAny(enc({ ...i, ...bad }), 'i1', 1), JSON.stringify(bad)).toBeNull()
  })

  test('newest first by the day it was kept, also after a change; by status', () => {
    const a = make({ title: 'First' }, now, 'a')
    const b = make({ title: 'Second' }, later(1), 'b')
    const used = changeInbox(a, { status: 'used', madeId: 't1' }, later(5))
    expect(inboxList([a, b, used]).map((i) => i.title)).toEqual(['Second', 'First'])
    expect(inboxList([a, b, used], 'new').map((i) => i.id)).toEqual(['b'])
    expect(inboxList([a, b, used], 'used')[0]).toMatchObject({ version: 2, madeId: 't1', since: a.created })
  })

  test('the same link again is noticed; the words of what it becomes', () => {
    const i = make({ url: 'https://a.example/x' })
    expect(sameLink([i], 'https://a.example/x')?.id).toBe('i1')
    expect(sameLink([i], 'https://a.example/y')).toBeUndefined()
    expect(sameLink([make()], undefined)).toBeUndefined()
    expect(wordsOf(i)).toBe('Garden https://a.example/x')
  })
})
