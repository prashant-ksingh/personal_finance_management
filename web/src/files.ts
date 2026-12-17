import type { Entry } from './records'

// Bills and bank statements. A file is one record that describes it plus locked pieces small enough to
// sync (the server takes at most 2 MB a request). Everything is read and checked on the device.

/** "photo" is a picture of food; it belongs to its meal. */
export const FILE_KINDS = ['bill', 'statement', 'photo'] as const
export type FileKind = (typeof FILE_KINDS)[number]
/** Raw bytes per piece. Sealed and base64-encoded twice it stays well under half a megabyte. */
export const CHUNK_BYTES = 192 * 1024
export const MAX_FILE_BYTES = 15 * 1024 * 1024
const MAX_NAME = 120
const MAX_CHUNKS = Math.ceil(MAX_FILE_BYTES / CHUNK_BYTES)
const B64_MAX = Math.ceil(CHUNK_BYTES / 3) * 4
const DAY = /^\d{4}-\d{2}-\d{2}$/

export interface StatementSummary {
  /** Money-out lines found. */
  lines: number
  credits: number
  /** Keys of lines already dealt with (added as a spend, or marked not a spend). */
  handled: string[]
}

export interface FileMeta {
  type: 'file'
  id: string
  version: number
  created: string
  kind: FileKind
  name: string
  mime: string
  size: number
  chunks: number
  sha256: string
  /** The day it belongs to. */
  day: string
  /** Bills: the spend it is for. */
  spendId?: string
  /** Proof for something pending (money owed, a promise). */
  pendingId?: string
  /** Papers of a task, a project or a decision (D29). */
  recordId?: string
  /** Statements: which account. */
  account?: string
  /** Statements read from CSV. PDF and spreadsheet statements are kept but not read yet. */
  statement?: StatementSummary
  /** A small preview (data URL) for images, so lists do not open every piece. */
  thumb?: string
}

export interface FileChunk {
  type: 'fileChunk'
  id: string
  version: 1
  created: string
  fileId: string
  index: number
  /** Base64 of the raw bytes. */
  data: string
}

function toB64(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

function fromB64(s: string): Uint8Array {
  const bin = atob(s)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

async function sha256(bytes: Uint8Array): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource))
  return [...d].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function cleanName(name: string): string {
  const n = [...name].map((c) => (c === '/' || c === '\\' || c.charCodeAt(0) < 32 ? '_' : c)).join('').trim()
  if (!n) throw new Error('The file needs a name.')
  if (n.length <= MAX_NAME) return n
  const dot = n.lastIndexOf('.')
  const ext = dot > 0 && n.length - dot <= 8 ? n.slice(dot) : ''
  return n.slice(0, MAX_NAME - ext.length) + ext
}

export async function newFile(
  f: { kind: FileKind; name: string; mime: string; bytes: Uint8Array; day: string; spendId?: string; pendingId?: string; recordId?: string; account?: string; statement?: StatementSummary; thumb?: string },
  now: Date,
  makeId: () => string,
): Promise<{ meta: FileMeta; chunks: FileChunk[] }> {
  if (f.bytes.length > MAX_FILE_BYTES) throw new Error('Files can be up to 15 MB.')
  if (!DAY.test(f.day)) throw new Error('Pick the day.')
  const created = now.toISOString()
  const fileId = makeId()
  const count = Math.max(1, Math.ceil(f.bytes.length / CHUNK_BYTES))
  const chunks: FileChunk[] = Array.from({ length: count }, (_, index) => ({
    type: 'fileChunk',
    id: makeId(),
    version: 1,
    created,
    fileId,
    index,
    data: toB64(f.bytes.subarray(index * CHUNK_BYTES, (index + 1) * CHUNK_BYTES)),
  }))
  const meta: FileMeta = {
    type: 'file',
    id: fileId,
    version: 1,
    created,
    kind: f.kind,
    name: cleanName(f.name),
    mime: (f.mime || 'application/octet-stream').slice(0, 100),
    size: f.bytes.length,
    chunks: count,
    sha256: await sha256(f.bytes),
    day: f.day,
  }
  if (f.spendId) meta.spendId = f.spendId
  if (f.pendingId) meta.pendingId = f.pendingId
  if (f.recordId) meta.recordId = f.recordId
  if (f.account) meta.account = f.account.slice(0, 80)
  if (f.statement) meta.statement = f.statement
  if (f.thumb && f.thumb.length <= 60_000) meta.thumb = f.thumb
  return { meta, chunks }
}

export function updateFile(m: FileMeta, patch: Partial<Pick<FileMeta, 'spendId' | 'account' | 'statement'>>, now: Date): FileMeta {
  return { ...m, ...patch, version: m.version + 1, created: now.toISOString() }
}

/** The newest version of each file of one kind, newest first. */
export function filesOf(all: FileMeta[], kind: FileKind): FileMeta[] {
  const best = new Map<string, FileMeta>()
  for (const m of all) if (m.kind === kind && (best.get(m.id)?.version ?? 0) < m.version) best.set(m.id, m)
  return [...best.values()].sort((a, b) => b.created.localeCompare(a.created) || b.id.localeCompare(a.id))
}

/** Puts the pieces back together and checks them against the fingerprint taken when it was saved. */
export async function assemble(meta: FileMeta, chunks: FileChunk[]): Promise<Uint8Array> {
  const mine = new Map<number, FileChunk>()
  for (const c of chunks) if (c.fileId === meta.id) mine.set(c.index, c)
  const parts: Uint8Array[] = []
  for (let i = 0; i < meta.chunks; i++) {
    const c = mine.get(i)
    if (!c) throw new Error('Part of this file has not arrived yet.')
    parts.push(fromB64(c.data))
  }
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  if (out.length !== meta.size || (await sha256(out)) !== meta.sha256) throw new Error('This file did not check out.')
  return out
}

// ------------------------------------------------------------------ stored form

const isStr = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max
const isCount = (v: unknown, max: number) => Number.isSafeInteger(v) && (v as number) >= 0 && (v as number) <= max

export function decodeFile(v: Record<string, unknown>): FileMeta | null {
  const s = v.statement as StatementSummary | undefined
  const ok =
    FILE_KINDS.includes(v.kind as FileKind) &&
    isStr(v.name, MAX_NAME) && (v.name as string).trim() !== '' &&
    isStr(v.mime, 100) &&
    isCount(v.size, MAX_FILE_BYTES) &&
    isCount(v.chunks, MAX_CHUNKS) && (v.chunks as number) >= 1 &&
    typeof v.sha256 === 'string' && /^[0-9a-f]{64}$/.test(v.sha256) &&
    typeof v.day === 'string' && DAY.test(v.day) &&
    (v.spendId === undefined || isStr(v.spendId, 100)) &&
    (v.pendingId === undefined || isStr(v.pendingId, 100)) &&
    (v.recordId === undefined || isStr(v.recordId, 100)) &&
    (v.account === undefined || isStr(v.account, 80)) &&
    (v.thumb === undefined || (isStr(v.thumb, 60_000) && (v.thumb as string).startsWith('data:image/'))) &&
    (s === undefined ||
      (typeof s === 'object' && s !== null && isCount(s.lines, 100_000) && isCount(s.credits, 100_000) &&
        Array.isArray(s.handled) && s.handled.length <= 100_000 && s.handled.every((k) => isStr(k, 200))))
  return ok ? (v as unknown as FileMeta) : null
}

export function decodeFileChunk(v: Record<string, unknown>): FileChunk | null {
  const ok =
    v.version === 1 &&
    isStr(v.fileId, 100) &&
    isCount(v.index, MAX_CHUNKS - 1) &&
    isStr(v.data, B64_MAX) && /^[A-Za-z0-9+/]*={0,2}$/.test(v.data as string)
  return ok ? (v as unknown as FileChunk) : null
}

// ------------------------------------------------------------------ bank statements (CSV)

export interface StatementLine {
  /** Stable within the statement: day, amount and position. */
  key: string
  day: string
  text: string
  /** Paise, money out. */
  amount: number
}

export type ParsedStatement = { ok: true; lines: StatementLine[]; credits: number } | { ok: false; why: string }

function csvRows(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === ',') {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += ch
  }
  if (cell || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c))
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

function parseDay(s: string): string | null {
  const t = s.trim()
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t)
  let y: number, mo: number, d: number
  if (m) [y, mo, d] = [+m[1], +m[2], +m[3]]
  else if ((m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(t))) [d, mo, y] = [+m[1], +m[2], +m[3] < 100 ? 2000 + +m[3] : +m[3]]
  else if ((m = /^(\d{1,2})[ -]([A-Za-z]{3})[a-z]*[ -](\d{2}|\d{4})$/.exec(t))) {
    const i = MONTHS.indexOf(m[2].toLowerCase())
    if (i < 0) return null
    ;[d, mo, y] = [+m[1], i + 1, +m[3] < 100 ? 2000 + +m[3] : +m[3]]
  } else return null
  const dt = new Date(y, mo - 1, d)
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

/** Rupees as written in a statement ("1,200.00", "350 Dr", "-350") to paise; sign kept. */
function parseMoney(s: string): number | null {
  let t = s.replace(/[₹,\s]/g, '')
  let sign = 1
  if (/dr$/i.test(t)) {
    sign = -1
    t = t.slice(0, -2)
  } else if (/cr$/i.test(t)) t = t.slice(0, -2)
  if (t.startsWith('(') && t.endsWith(')')) {
    sign = -1
    t = t.slice(1, -1)
  }
  if (!/^-?\d+(\.\d{1,2})?$/.test(t)) return null
  return sign * Math.round(parseFloat(t) * 100)
}

const find = (header: string[], words: RegExp) => header.findIndex((h) => words.test(h.toLowerCase()))

/** Reads a bank's CSV export: money-out lines become lines to check. Nothing leaves the device. */
export function parseStatement(text: string): ParsedStatement {
  const rows = csvRows(text.replace(/^\uFEFF/, ''))
  for (let h = 0; h < Math.min(rows.length, 30); h++) {
    const header = rows[h]
    const date = find(header, /date/)
    const debit = find(header, /withdraw|debit|\bdr\b|paid out|money out/)
    const credit = find(header, /deposit|credit|\bcr\b|paid in|money in/)
    const amount = find(header, /amount|amt/)
    const desc = find(header, /narration|description|particular|details|remark|transaction/)
    if (date < 0 || (debit < 0 && amount < 0)) continue
    const lines: StatementLine[] = []
    let credits = 0
    rows.slice(h + 1).forEach((r, i) => {
      const day = parseDay(r[date] ?? '')
      if (!day) return
      let out: number | null = null
      if (debit >= 0) {
        const dv = parseMoney(r[debit] ?? '')
        const cv = credit >= 0 ? parseMoney(r[credit] ?? '') : null
        if (dv && dv !== 0) out = Math.abs(dv)
        else if (cv) credits++
      } else {
        const v = parseMoney(r[amount] ?? '')
        if (v !== null && v < 0) out = -v
        else if (v) credits++
      }
      if (out) lines.push({ key: `${day}|${out}|${i}`, day, text: (desc >= 0 ? r[desc] : '').slice(0, 200) || 'Bank line', amount: out })
    })
    if (lines.length || credits) return { ok: true, lines, credits }
  }
  return { ok: false, why: 'No date and amount columns were found. Export the statement from the bank as CSV.' }
}

// ------------------------------------------------------------------ checking a statement against the spends

const DAY_MS = 86_400_000
const dayNum = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / DAY_MS

/**
 * A bank line counts as already written when a spend has the same amount within a day of it
 * (each spend matches one line). Lines already dealt with are left out. What remains is asked.
 */
export function checkLines(lines: StatementLine[], spends: Pick<Entry, 'id' | 'day' | 'amount' | 'kind'>[], handled: string[]): { matched: number; handled: number; toCheck: StatementLine[] } {
  const done = new Set(handled)
  const free = spends.filter((s) => s.kind === 'spend' && s.amount)
  const used = new Set<string>()
  let matched = 0
  let skipped = 0
  const toCheck: StatementLine[] = []
  for (const l of lines) {
    if (done.has(l.key)) {
      skipped++
      continue
    }
    const hit = free.find((s) => !used.has(s.id) && s.amount === l.amount && Math.abs(dayNum(s.day) - dayNum(l.day)) <= 1)
    if (hit) {
      used.add(hit.id)
      matched++
    } else toCheck.push(l)
  }
  return { matched, handled: skipped, toCheck }
}

/** Records that one line was dealt with (added as a spend, or not a spend). */
export function markHandled(m: FileMeta, key: string, now: Date): FileMeta {
  const s = m.statement ?? { lines: 0, credits: 0, handled: [] }
  if (s.handled.includes(key)) return m
  return updateFile(m, { statement: { ...s, handled: [...s.handled, key] } }, now)
}
