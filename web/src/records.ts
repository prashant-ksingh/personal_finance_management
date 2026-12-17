// What the board records, and the sums the home screen shows. Pure functions:
// no storage and no crypto here.

export const AREAS = ['professional', 'both', 'personal'] as const;
export type Area = (typeof AREAS)[number];
export const AREA_LABEL: Record<Area, string> = {
  professional: 'Professional',
  both: 'Both',
  personal: 'Personal',
};

/** Kinds the owner picks in the input box. `budget` is set from the money card. */
export const KINDS = ['note', 'task', 'schedule', 'spend'] as const;
export type Kind = (typeof KINDS)[number] | 'budget' | 'received';
export const KIND_LABEL: Record<Kind, string> = {
  note: 'Note',
  task: 'Task',
  schedule: 'Schedule',
  spend: 'Spend',
  budget: 'Budget',
  received: 'Got money',
};

/** What income mostly is; a tap writes it (owner 2026-12-17, D36). Anything else can be typed. */
export const INCOMES = ['Salary', 'Interest', 'Rent', 'Gift', 'Refund'] as const;

/** Where a task stands, like a work board: Backlog → Todo → In progress → Done (or Cancelled).
 *  Blocked always says what is blocking it (owner 2026-12-17, D21). */
export const TASK_STATUSES = ['backlog', 'todo', 'progress', 'blocked', 'done', 'cancelled'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const PRIORITIES = ['urgent', 'high', 'medium', 'low', 'none'] as const;
export type Priority = (typeof PRIORITIES)[number];
export const MAX_LABEL = 40;
/** Labels on one task. */
export const MAX_TASK_LABELS = 10;
const okLabels = (v: unknown, first: unknown) =>
  Array.isArray(v) && v.length >= 2 && v.length <= MAX_TASK_LABELS && v[0] === first && new Set(v).size === v.length && v.every((l) => typeof l === 'string' && l.length >= 1 && l.length <= MAX_LABEL);
export const MAX_BLOCKED = 200;

/** Spending categories. Fixed, so reports and limits line up month to month. */
export const CATEGORIES = ['food', 'transport', 'bills', 'family', 'health', 'work', 'shopping', 'other'] as const;
export type Category = (typeof CATEGORIES)[number];
export const CATEGORY_LABEL: Record<Category, string> = {
  food: 'Food',
  transport: 'Transport',
  bills: 'Bills',
  family: 'Family',
  health: 'Health',
  work: 'Work',
  shopping: 'Shopping',
  other: 'Other',
};

/** How money was paid or came in. */
export const METHODS = ['upi', 'cash', 'card', 'bank', 'other'] as const;
export type Method = (typeof METHODS)[number];
export const METHOD_LABEL: Record<Method, string> = { upi: 'UPI', cash: 'Cash', card: 'Card', bank: 'Bank transfer', other: 'Other' };
export const MAX_WHY = 500;

export interface Entry {
  id: string;
  /** Records are never changed: an edit is a new version. */
  version: number;
  /** When it was written (ISO, UTC). */
  created: string;
  /** The day it belongs to, on the device's clock (YYYY-MM-DD). */
  day: string;
  area: Area;
  kind: Kind;
  text: string;
  /** HH:MM, for schedule items. */
  time?: string;
  /** Whole paise, for spends and budgets. */
  amount?: number;
  /** Spends: what it was for. */
  category?: Category;
  /** Spends: the board asks whether it was necessary. */
  necessary?: boolean;
  /** Spends: flagged as important. */
  important?: boolean;
  /** Spends that broke a limit: the reason given at the time. */
  overReason?: string;
  /** Tasks: where it stands (missing = todo), how urgent, when due (YYYY-MM-DD), a short label. */
  status?: TaskStatus;
  priority?: Priority;
  due?: string;
  label?: string;
  /** Every label, when there is more than one; the first is also `label` (D20). */
  labels?: string[];
  /** Tasks: what is blocking it (with status 'blocked'), and the project it belongs to. */
  blockedReason?: string;
  projectId?: string;
  /** Tasks: anything worth keeping with it (D29). */
  notes?: string;
  /** Spends and money received: the person it was given to or got from. */
  personId?: string;
  /** Spends and money received: why it was paid, and how. */
  why?: string;
  method?: Method;
}

export type NewEntry = Pick<Entry, 'area' | 'kind' | 'text'> &
  Partial<Pick<Entry, 'day' | 'time' | 'amount' | 'category' | 'necessary' | 'important' | 'overReason' | 'status' | 'priority' | 'due' | 'label' | 'personId' | 'blockedReason' | 'projectId' | 'notes'>>;

export const MAX_TEXT = 2000;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export function localDay(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function newEntry(fields: NewEntry, now: Date, id: string): Entry {
  if (fields.day !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(fields.day)) throw new Error('A day is YYYY-MM-DD.');
  const e: Entry = { id, version: 1, created: now.toISOString(), day: fields.day ?? localDay(now), area: fields.area, kind: fields.kind, text: fields.text };
  if (fields.time !== undefined) e.time = fields.time;
  if (fields.amount !== undefined) e.amount = fields.amount;
  if (fields.category !== undefined) e.category = fields.category;
  if (fields.necessary !== undefined) e.necessary = fields.necessary;
  if (fields.important !== undefined) e.important = fields.important;
  if (fields.overReason !== undefined) e.overReason = fields.overReason;
  const isTask = fields.kind === 'task';
  if ((fields.status !== undefined || fields.priority !== undefined || fields.due !== undefined || fields.label !== undefined || fields.blockedReason !== undefined || fields.projectId !== undefined) && !isTask)
    throw new Error('Status, priority, due day, label and project are for tasks.');
  if (fields.status !== undefined) { if (!TASK_STATUSES.includes(fields.status)) throw new Error('Pick a status.'); e.status = fields.status; }
  if (fields.priority !== undefined) { if (!PRIORITIES.includes(fields.priority)) throw new Error('Pick a priority.'); e.priority = fields.priority; }
  if (fields.due !== undefined) { if (!DAY.test(fields.due)) throw new Error('A due day is YYYY-MM-DD.'); e.due = fields.due; }
  if (fields.label !== undefined) { const l = fields.label.trim(); if (!l || l.length > MAX_LABEL) throw new Error('A label is 1 to 40 letters.'); e.label = l; }
  if (fields.status === 'blocked') {
    const r = fields.blockedReason?.trim();
    if (!r || r.length > MAX_BLOCKED) throw new Error('Say what is blocking it.');
    e.blockedReason = r;
  }
  if (fields.projectId !== undefined) { if (!fields.projectId || fields.projectId.length > 100) throw new Error('Pick a project.'); e.projectId = fields.projectId; }
  if (fields.personId !== undefined) {
    if (fields.kind !== 'spend' && fields.kind !== 'received') throw new Error('A person is named only on money.');
    if (!fields.personId || fields.personId.length > 100) throw new Error('Pick a person.');
    e.personId = fields.personId;
  }
  if (fields.notes?.trim()) {
    const n = fields.notes.trim();
    if (n.length > MAX_TEXT) throw new Error(`Keep the comment under ${MAX_TEXT} characters.`);
    e.notes = n;
  }
  if (fields.kind === 'received' && !(e.amount && e.amount > 0)) throw new Error('Money received needs an amount.');
  return e;
}

/** What can be put right on a spend or money received; '' clears the person, the reason, the comment or how it was paid. */
export interface MoneyPatch {
  text?: string;
  amount?: number;
  day?: string;
  area?: Area;
  category?: Category;
  necessary?: boolean;
  method?: Method | '';
  personId?: string;
  why?: string;
  notes?: string;
}

/** The next version of a spend or money received. The old version stays in the history. */
export function editMoney(e: Entry, patch: MoneyPatch, now: Date): Entry {
  if (e.kind !== 'spend' && e.kind !== 'received') throw new Error('Only a spend or money received can be changed here.');
  const next: Entry = { ...e, version: e.version + 1, created: now.toISOString() };
  if (patch.text !== undefined) {
    const t = patch.text.trim();
    if (t.length > MAX_TEXT) throw new Error(`Keep it under ${MAX_TEXT} characters.`);
    next.text = t;
  }
  if (patch.amount !== undefined) {
    if (!Number.isSafeInteger(patch.amount) || patch.amount <= 0) throw new Error('The amount must be more than zero.');
    next.amount = patch.amount;
  }
  if (patch.day !== undefined) {
    if (!DAY.test(patch.day)) throw new Error('Pick the day.');
    next.day = patch.day;
  }
  if (patch.area !== undefined) next.area = patch.area;
  if (e.kind === 'spend') {
    if (patch.category !== undefined) next.category = patch.category;
    if (patch.necessary !== undefined) next.necessary = patch.necessary;
  }
  if (patch.method !== undefined) { if (patch.method) next.method = patch.method; else delete next.method; }
  if (patch.personId !== undefined) { if (patch.personId) next.personId = patch.personId; else delete next.personId; }
  if (patch.why !== undefined) {
    const w = patch.why.trim();
    if (w.length > MAX_WHY) throw new Error(`Keep the reason under ${MAX_WHY} characters.`);
    if (w) next.why = w; else delete next.why;
  }
  if (patch.notes !== undefined) {
    const n = patch.notes.trim();
    if (n.length > MAX_TEXT) throw new Error(`Keep the comment under ${MAX_TEXT} characters.`);
    if (n) next.notes = n; else delete next.notes;
  }
  return next;
}

// ------------------------------------------------------------------ money

/** "₹1,200.50" → 120050 paise. Anything else (negative, 3 decimals, words) → null. */
export function parseRupees(input: string): number | null {
  const s = input.replace(/[₹,\s]/g, '');
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(s)) return null;
  const [rupees, paise = ''] = s.split('.');
  return Number(rupees) * 100 + Number(paise.padEnd(2, '0'));
}

export function formatRupees(paise: number): string {
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100).toLocaleString('en-IN');
  const rest = abs % 100 ? `.${String(abs % 100).padStart(2, '0')}` : '';
  return `${paise < 0 ? '−' : ''}₹${rupees}${rest}`;
}

export interface MoneyLeft {
  budget: number | null;
  spent: number;
  left: number | null;
}

/** The latest monthly budget minus what was spent in `month` (YYYY-MM). */
export function moneyLeft(entries: Entry[], month: string): MoneyLeft {
  const current = latestVersions(entries);
  const budget = current
    .filter((e) => e.kind === 'budget' && e.amount !== undefined)
    .sort((a, b) => a.created.localeCompare(b.created))
    .at(-1)?.amount ?? null;
  const spent = current
    .filter((e) => e.kind === 'spend' && e.day.startsWith(`${month}-`))
    .reduce((sum, e) => sum + (e.amount ?? 0), 0);
  return { budget, spent, left: budget === null ? null : budget - spent };
}

// ------------------------------------------------------------------ today

/** Keeps only the newest version of each entry. */
export function latestVersions(entries: Entry[]): Entry[] {
  const newest = new Map<string, Entry>();
  for (const e of entries) {
    const seen = newest.get(e.id);
    if (!seen || e.version > seen.version) newest.set(e.id, e);
  }
  return [...newest.values()];
}

export function scheduleFor(entries: Entry[], day: string): Entry[] {
  return latestVersions(entries)
    .filter((e) => e.kind === 'schedule' && e.day === day)
    .sort((a, b) => (a.time ?? '99:99').localeCompare(b.time ?? '99:99'));
}

export function columns(entries: Entry[], day: string): Record<Area, Entry[]> {
  const out: Record<Area, Entry[]> = { professional: [], both: [], personal: [] };
  for (const e of latestVersions(entries)) {
    if (e.day === day && e.kind !== 'budget') out[e.area].push(e);
  }
  for (const a of AREAS) out[a].sort((x, y) => y.created.localeCompare(x.created));
  return out;
}

// ------------------------------------------------------------------ stored form

export function encodeEntry(e: Entry): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(e));
}

/** Reads an opened record. Anything unexpected is refused (null), never guessed. */
export function decodeEntry(bytes: Uint8Array, id: string, version: number): Entry | null {
  let v: unknown;
  try {
    v = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    return null;
  }
  if (typeof v !== 'object' || v === null) return null;
  const e = v as Record<string, unknown>;
  const ok =
    e.id === id &&
    e.version === version &&
    typeof e.created === 'string' &&
    typeof e.day === 'string' && DAY.test(e.day) &&
    AREAS.includes(e.area as Area) &&
    (KINDS.includes(e.kind as (typeof KINDS)[number]) || e.kind === 'budget' || e.kind === 'received') &&
    (e.status === undefined || TASK_STATUSES.includes(e.status as TaskStatus)) &&
    (e.priority === undefined || PRIORITIES.includes(e.priority as Priority)) &&
    (e.due === undefined || (typeof e.due === 'string' && DAY.test(e.due))) &&
    (e.label === undefined || (typeof e.label === 'string' && e.label.length >= 1 && e.label.length <= MAX_LABEL)) &&
    (e.labels === undefined || okLabels(e.labels, e.label)) &&
    (e.status === 'blocked' ? typeof e.blockedReason === 'string' && e.blockedReason.length >= 1 && e.blockedReason.length <= MAX_BLOCKED : e.blockedReason === undefined) &&
    (e.projectId === undefined || (typeof e.projectId === 'string' && e.projectId.length >= 1 && e.projectId.length <= 100)) &&
    (e.personId === undefined || (typeof e.personId === 'string' && e.personId.length >= 1 && e.personId.length <= 100)) &&
    typeof e.text === 'string' && e.text.length <= MAX_TEXT &&
    (e.time === undefined || (typeof e.time === 'string' && TIME.test(e.time))) &&
    (e.amount === undefined || (Number.isSafeInteger(e.amount) && (e.amount as number) >= 0)) &&
    (e.category === undefined || CATEGORIES.includes(e.category as Category)) &&
    (e.necessary === undefined || typeof e.necessary === 'boolean') &&
    (e.important === undefined || typeof e.important === 'boolean') &&
    (e.overReason === undefined || (typeof e.overReason === 'string' && e.overReason.length <= MAX_TEXT)) &&
    (e.notes === undefined || (typeof e.notes === 'string' && e.notes.length >= 1 && e.notes.length <= MAX_TEXT)) &&
    (e.why === undefined || (typeof e.why === 'string' && e.why.length >= 1 && e.why.length <= MAX_WHY)) &&
    (e.method === undefined || METHODS.includes(e.method as Method));
  return ok ? (e as unknown as Entry) : null;
}
