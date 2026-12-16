import { describe, expect, test } from 'vitest'
import { newDecision } from './decisions'
import { buildTables, csvCell, hideNames, lockExport, openLocked, toCsv, toJson, toMarkdown, zip, crc32, type ExportOptions } from './export'
import { newHealthLog } from './health'
import { newContact, newPerson } from './people'
import { newEntry } from './records'

const T = new Date('2026-12-17T10:00:00')
const ravi = newPerson({ name: 'Ravi', relation: 'Cousin', notes: 'Ravi owes ₹5,000' }, T, 'p1')
const asha = newPerson({ name: 'Asha Rao', relation: 'Client', notes: '' }, new Date('2026-12-17T11:00:00'), 'p2')
const records = [
  ravi,
  asha,
  newEntry({ area: 'personal', kind: 'note', text: 'Called Ravi about the loan', day: '2026-12-16' }, T, 'e1'),
  newEntry({ area: 'professional', kind: 'note', text: 'Pitch to Asha Rao went well', day: '2026-12-16' }, T, 'e2'),
  newEntry({ area: 'personal', kind: 'note', text: 'Old note', day: '2026-11-01' }, T, 'e3'),
  newEntry({ area: 'both', kind: 'spend', text: 'Dinner with Ravindra', amount: 125050, category: 'food', necessary: false, day: '2026-12-16' }, T, 'e4'),
  newContact({ personId: 'p1', day: '2026-12-16', how: 'call', note: 'Ravi asked again' }, T, 'c1'),
  newDecision({ area: 'personal', title: 'Do not lend Ravi money', reason: '', coolingHours: 24, personId: 'p1' }, T, 'd1'),
  newHealthLog({ kind: 'walk', day: '2026-12-16', value: 6000, note: '' }, T, 'h1'),
]
const opts = (o: Partial<ExportOptions> = {}): ExportOptions => ({ from: '2026-12-01', to: '2026-12-31', sections: ['diary', 'money', 'people', 'decisions', 'health'], columns: ['professional', 'both', 'personal'], hideNames: false, ...o })
const table = (name: string, o?: Partial<ExportOptions>) => buildTables(records, opts(o), T).find((t) => t.name === name)

describe('what goes in', () => {
  test('only the date range and chosen sections', () => {
    expect(table('diary')!.rows.map((r) => r[3]).sort()).toEqual(['Called Ravi about the loan', 'Pitch to Asha Rao went well'])
    expect(table('diary')!.rows).toHaveLength(2)
    expect(table('health', { sections: ['diary'] })).toBeUndefined()
  })

  test('only the chosen columns', () => {
    const rows = table('diary', { columns: ['professional'] })!.rows
    expect(rows).toHaveLength(1)
    expect(rows[0]).toContain('Pitch to Asha Rao went well')
  })

  test('money is in rupees with its answers', () => {
    const m = table('money')!
    expect(m.columns).toEqual(['Day', 'Column', 'What', 'Category', 'Necessary', 'Important', 'Amount (₹)', 'Over-limit reason'])
    expect(m.rows[0]).toEqual(['2026-12-16', 'both', 'Dinner with Ravindra', 'Food', 'No', '', '1250.50', ''])
  })
})

describe('hiding names', () => {
  test('each person gets the same alias everywhere, inside free text too', () => {
    const t = buildTables(records, opts({ hideNames: true }), T)
    const all = JSON.stringify(t)
    expect(all).not.toMatch(/\bRavi\b/)
    expect(all).not.toContain('Asha Rao')
    expect(all).toContain('Called Person A about the loan')
    expect(all).toContain('Pitch to Person B went well')
    expect(all).toContain('Do not lend Person A money')
  })

  test('only whole names: Ravindra is not Ravi', () => {
    expect(hideNames('Dinner with Ravindra and ravi', new Map([['Ravi', 'Person A']]))).toBe('Dinner with Ravindra and Person A')
  })
})

describe('formats', () => {
  test('CSV quotes what needs quoting and defuses formulas', () => {
    expect(csvCell('plain')).toBe('plain')
    expect(csvCell('a,b')).toBe('"a,b"')
    expect(csvCell('say "hi"')).toBe('"say ""hi"""')
    expect(csvCell('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"')
    expect(csvCell('+91 98')).toBe("'+91 98")
    expect(toCsv({ name: 't', title: 'T', columns: ['A', 'B'], rows: [['1', 'x\ny']] })).toBe('A,B\r\n1,"x\ny"\r\n')
  })

  test('Markdown escapes pipes; JSON keeps rows as objects', () => {
    const t = { name: 't', title: 'Things', columns: ['A', 'B'], rows: [['a|b', 'c']] }
    expect(toMarkdown([t], 'Title')).toContain('| a\\|b | c |')
    expect(JSON.parse(toJson([t], { from: '2026-12-01', to: '2026-12-31' }, T)).tables.t).toEqual([{ A: 'a|b', B: 'c' }])
  })

  test('zip stores files a zip reader can list and read back', () => {
    expect(crc32(new TextEncoder().encode('hello'))).toBe(0x3610a686)
    const z = zip([{ name: 'a.csv', data: new TextEncoder().encode('A\r\n1\r\n') }, { name: 'b.csv', data: new TextEncoder().encode('B') }], T)
    const view = new DataView(z.buffer, z.byteOffset, z.byteLength)
    expect(view.getUint32(0, true)).toBe(0x04034b50)
    const end = z.byteLength - 22
    expect(view.getUint32(end, true)).toBe(0x06054b50)
    expect(view.getUint16(end + 10, true)).toBe(2)
  })
})

describe('password lock', () => {
  test('the locked file opens with the right password only', async () => {
    const html = await lockExport(new TextEncoder().encode('secret report'), 'report.md', 'correct horse battery', 1000)
    expect(html).not.toContain('secret report')
    expect(html).toContain('<!doctype html>')
    const back = await openLocked(html, 'correct horse battery')
    expect(new TextDecoder().decode(back.data)).toBe('secret report')
    expect(back.name).toBe('report.md')
    await expect(openLocked(html, 'wrong password')).rejects.toThrow()
  })

  test('a short password is refused', async () => {
    await expect(lockExport(new Uint8Array([1]), 'x', 'short', 1000)).rejects.toThrow(/10/)
  })

  test('the locked file has the eye button, hidden at first, with no spelling help', async () => {
    const html = await lockExport(new Uint8Array([1]), 'x', 'correct horse battery', 1000)
    expect(html).toMatch(/<input id="pw" type="password"[^>]* spellcheck="false"/)
    expect(html).toMatch(/<button id="eye" type="button" aria-label="Show password" aria-pressed="false">/)
  })
})
