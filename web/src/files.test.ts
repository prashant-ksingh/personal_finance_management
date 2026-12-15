import { describe, expect, test } from 'vitest'
import { decodeAny } from './decisions'
import { assemble, checkLines, CHUNK_BYTES, filesOf, markHandled, MAX_FILE_BYTES, newFile, parseStatement, updateFile, type FileChunk } from './files'

const T = new Date('2026-12-15T10:00:00')
const enc = (v: unknown) => new TextEncoder().encode(JSON.stringify(v))
let n = 0
const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`

describe('files are split into locked pieces small enough to sync', () => {
  test('a file is one record that describes it plus its pieces, and comes back byte for byte', async () => {
    const bytes = new Uint8Array(CHUNK_BYTES * 2 + 10).map((_, i) => i % 251)
    const { meta, chunks } = await newFile({ kind: 'bill', name: 'dmart.jpg', mime: 'image/jpeg', bytes, day: '2026-12-15' }, T, id)
    expect(chunks).toHaveLength(3)
    expect(meta).toMatchObject({ type: 'file', version: 1, kind: 'bill', name: 'dmart.jpg', size: bytes.length, chunks: 3 })
    expect(meta.sha256).toMatch(/^[0-9a-f]{64}$/)
    expect(chunks.map((c) => c.index)).toEqual([0, 1, 2])
    const back = await assemble(meta, [...chunks].reverse())
    expect(back).toEqual(bytes)
  })

  test('a missing or altered piece is refused, never shown half', async () => {
    const bytes = new Uint8Array(CHUNK_BYTES + 5).fill(7)
    const { meta, chunks } = await newFile({ kind: 'bill', name: 'a.png', mime: 'image/png', bytes, day: '2026-12-15' }, T, id)
    await expect(assemble(meta, chunks.slice(0, 1))).rejects.toThrow('Part of this file has not arrived yet.')
    const bad: FileChunk = { ...chunks[1], data: btoa('xxxxx') }
    await expect(assemble(meta, [chunks[0], bad])).rejects.toThrow('This file did not check out.')
  })

  test('size and name limits', async () => {
    await expect(newFile({ kind: 'bill', name: 'big.jpg', mime: 'image/jpeg', bytes: new Uint8Array(MAX_FILE_BYTES + 1), day: '2026-12-15' }, T, id)).rejects.toThrow('Files can be up to 15 MB.')
    await expect(newFile({ kind: 'bill', name: '', mime: 'image/jpeg', bytes: new Uint8Array(1), day: '2026-12-15' }, T, id)).rejects.toThrow()
    const { meta } = await newFile({ kind: 'bill', name: 'x'.repeat(300) + '.jpg', mime: 'image/jpeg', bytes: new Uint8Array(1), day: '2026-12-15' }, T, id)
    expect(meta.name.length).toBeLessThanOrEqual(120)
  })

  test('linking a bill to a spend is a new version; the newest wins in the list', async () => {
    const { meta } = await newFile({ kind: 'bill', name: 'a.png', mime: 'image/png', bytes: new Uint8Array(3), day: '2026-12-15' }, T, id)
    const linked = updateFile(meta, { spendId: 'spend-1' }, T)
    expect(linked).toMatchObject({ version: 2, spendId: 'spend-1' })
    expect(filesOf([meta, linked], 'bill')).toEqual([linked])
    expect(filesOf([meta, linked], 'statement')).toEqual([])
  })

  test('stored form: round trip, and anything odd is refused', async () => {
    const { meta, chunks } = await newFile({ kind: 'statement', name: 's.csv', mime: 'text/csv', bytes: new Uint8Array(4), day: '2026-12-15', account: 'HDFC ··4521' }, T, id)
    expect(decodeAny(enc(meta), meta.id, 1)).toEqual(meta)
    expect(decodeAny(enc(chunks[0]), chunks[0].id, 1)).toEqual(chunks[0])
    expect(decodeAny(enc({ ...meta, kind: 'photo' }), meta.id, 1)).toBeNull()
    expect(decodeAny(enc({ ...meta, size: -1 }), meta.id, 1)).toBeNull()
    expect(decodeAny(enc({ ...meta, sha256: 'zz' }), meta.id, 1)).toBeNull()
    expect(decodeAny(enc({ ...chunks[0], index: -1 }), chunks[0].id, 1)).toBeNull()
    expect(decodeAny(enc({ ...chunks[0], data: 5 }), chunks[0].id, 1)).toBeNull()
    expect(decodeAny(enc({ ...chunks[0], version: 2 }), chunks[0].id, 2)).toBeNull()
  })
})

describe('bank statements are read on the device', () => {
  const csv = [
    'Date,Narration,Withdrawal Amt.,Deposit Amt.,Closing Balance',
    '01/12/26,UPI-DMART-GROCERIES,"1,200.00",,48800.00',
    '02/12/26,SALARY DEC,,"85,000.00",133800.00',
    '03/12/26,TATA POWER BILL,4200.00,,129600.00',
    '05/12/26,"AMAZON, ORDER 123",799.50,,128800.50',
  ].join('\n')

  test('debits become lines to check; credits are counted, not spends', () => {
    const r = parseStatement(csv)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.lines.map((l) => [l.day, l.text, l.amount])).toEqual([
      ['2026-12-01', 'UPI-DMART-GROCERIES', 120000],
      ['2026-12-03', 'TATA POWER BILL', 420000],
      ['2026-12-05', 'AMAZON, ORDER 123', 79950],
    ])
    expect(r.credits).toBe(1)
  })

  test('a single signed amount column also works (negative = money out)', () => {
    const r = parseStatement('Txn Date,Description,Amount\n2026-12-04,Swiggy,-350\n2026-12-04,Refund,120')
    expect(r.ok && r.lines.map((l) => [l.day, l.text, l.amount])).toEqual([['2026-12-04', 'Swiggy', 35000]])
  })

  test('something that is not a statement is refused with a reason', () => {
    expect(parseStatement('hello,world\n1,2')).toEqual({ ok: false, why: 'No date and amount columns were found. Export the statement from the bank as CSV.' })
    expect(parseStatement('')).toMatchObject({ ok: false })
  })
})

describe('statement lines are checked against the spends already written', () => {
  const spend = (id: string, day: string, amount: number) => ({ id, version: 1, created: `${day}T10:00:00.000Z`, day, area: 'personal' as const, kind: 'spend' as const, text: 'x', amount })
  const line = (key: string, day: string, amount: number) => ({ key, day, text: key, amount })

  test('same amount within a day counts as already written; each spend matches once', () => {
    const lines = [line('a', '2026-12-01', 120000), line('b', '2026-12-03', 420000), line('c', '2026-12-03', 420000), line('d', '2026-12-09', 5000)]
    const spends = [spend('s1', '2026-12-02', 120000), spend('s2', '2026-12-03', 420000), spend('s3', '2026-12-20', 5000)]
    const r = checkLines(lines, spends, [])
    expect(r.matched).toBe(2)
    expect(r.toCheck.map((l) => l.key)).toEqual(['c', 'd'])
  })

  test('lines already dealt with are not asked again', () => {
    const r = checkLines([line('a', '2026-12-01', 100), line('b', '2026-12-01', 200)], [], ['a'])
    expect(r.toCheck.map((l) => l.key)).toEqual(['b'])
    expect(r.handled).toBe(1)
  })

  test('dealing with a line is a new version of the statement', async () => {
    const { meta } = await newFile({ kind: 'statement', name: 's.csv', mime: 'text/csv', bytes: new Uint8Array(2), day: '2026-12-15', statement: { lines: 2, credits: 0, handled: [] } }, T, id)
    const next = markHandled(meta, 'a', T)
    expect(next.version).toBe(2)
    expect(next.statement?.handled).toEqual(['a'])
    expect(markHandled(next, 'a', T)).toBe(next)
  })
})
