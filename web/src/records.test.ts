import { describe, expect, test } from 'vitest';
import {
  columns,
  decodeEntry,
  encodeEntry,
  formatRupees,
  localDay,
  moneyLeft,
  newEntry,
  parseRupees,
  scheduleFor,
  type Entry,
} from './records';

const at = (iso: string) => new Date(iso);
let n = 0;
const make = (f: Parameters<typeof newEntry>[0], when = '2026-12-15T10:00:00') =>
  newEntry(f, at(when), `id-${++n}`);

describe('money', () => {
  test('parses rupee amounts into whole paise', () => {
    expect(parseRupees('250')).toBe(25000);
    expect(parseRupees('₹1,200.5')).toBe(120050);
    expect(parseRupees(' 0.75 ')).toBe(75);
  });

  test('refuses amounts that are not plain money', () => {
    for (const bad of ['', 'abc', '-5', '1.234', '1e5', '12.', '9999999999']) {
      expect(parseRupees(bad), bad).toBeNull();
    }
  });

  test('formats paise the Indian way', () => {
    expect(formatRupees(12345600)).toBe('₹1,23,456');
    expect(formatRupees(120050)).toBe('₹1,200.50');
    expect(formatRupees(-2500)).toBe('−₹25');
  });

  test('money left is the latest budget minus this month’s spending only', () => {
    const entries = [
      make({ area: 'personal', kind: 'budget', text: 'Budget', amount: 1000000 }, '2026-12-01T09:00:00'),
      make({ area: 'personal', kind: 'budget', text: 'Budget', amount: 2000000 }, '2026-12-02T09:00:00'),
      make({ area: 'personal', kind: 'spend', text: 'Lunch', amount: 25000 }),
      make({ area: 'professional', kind: 'spend', text: 'Cab', amount: 30000 }),
      make({ area: 'personal', kind: 'spend', text: 'Old', amount: 99900 }, '2026-11-30T21:00:00'),
    ];
    expect(moneyLeft(entries, '2026-12')).toEqual({ budget: 2000000, spent: 55000, left: 1945000 });
  });

  test('with no budget set, nothing is left to show', () => {
    expect(moneyLeft([], '2026-12')).toEqual({ budget: null, spent: 0, left: null });
  });
});

describe('today', () => {
  test('local day uses the device clock, not UTC', () => {
    expect(localDay(new Date(2026, 11, 15, 0, 30))).toBe('2026-12-15');
  });

  test('schedule is today’s timed items in time order', () => {
    const entries = [
      make({ area: 'personal', kind: 'schedule', text: 'Gym', time: '18:00' }),
      make({ area: 'professional', kind: 'schedule', text: 'Standup', time: '09:30' }),
      make({ area: 'both', kind: 'note', text: 'Not a meeting' }),
      make({ area: 'both', kind: 'schedule', text: 'Tomorrow', time: '08:00' }, '2026-12-16T08:00:00'),
    ];
    expect(scheduleFor(entries, '2026-12-15').map((e) => e.text)).toEqual(['Standup', 'Gym']);
  });

  test('columns split today by area, newest first, and leave budgets out', () => {
    const entries = [
      make({ area: 'personal', kind: 'note', text: 'first' }, '2026-12-15T08:00:00'),
      make({ area: 'personal', kind: 'task', text: 'second' }, '2026-12-15T09:00:00'),
      make({ area: 'professional', kind: 'note', text: 'work' }),
      make({ area: 'personal', kind: 'budget', text: 'Budget', amount: 1 }),
    ];
    const c = columns(entries, '2026-12-15');
    expect(c.personal.map((e) => e.text)).toEqual(['second', 'first']);
    expect(c.professional.map((e) => e.text)).toEqual(['work']);
    expect(c.both).toEqual([]);
  });

  test('only the newest version of an entry counts', () => {
    const v1 = make({ area: 'both', kind: 'task', text: 'draft' });
    const v2: Entry = { ...v1, version: 2, text: 'final' };
    expect(columns([v2, v1], v1.day).both.map((e) => e.text)).toEqual(['final']);
  });
});

describe('stored form', () => {
  test('round-trips through bytes', () => {
    const e = make({ area: 'both', kind: 'spend', text: 'Fuel', amount: 50000 });
    expect(decodeEntry(encodeEntry(e), e.id, e.version)).toEqual(e);
  });

  test('refuses an entry whose id or version does not match its record', () => {
    const e = make({ area: 'both', kind: 'note', text: 'x' });
    expect(decodeEntry(encodeEntry(e), 'other', e.version)).toBeNull();
    expect(decodeEntry(encodeEntry(e), e.id, 2)).toBeNull();
  });

  test('refuses malformed or unknown content', () => {
    const e = make({ area: 'both', kind: 'note', text: 'x' });
    const bad = (patch: object) =>
      decodeEntry(new TextEncoder().encode(JSON.stringify({ ...e, ...patch })), e.id, e.version);
    expect(bad({ area: 'family' })).toBeNull();
    expect(bad({ kind: 'delete' })).toBeNull();
    expect(bad({ amount: 1.5 })).toBeNull();
    expect(bad({ time: '25:00' })).toBeNull();
    expect(decodeEntry(new TextEncoder().encode('not json'), e.id, e.version)).toBeNull();
  });
});

describe('planning ahead', () => {
  test('an entry may be written for another day (tomorrow\'s plan); the default is today', () => {
    const now = new Date('2026-12-17T21:10:00');
    expect(newEntry({ area: 'personal', kind: 'schedule', text: 'Gym', time: '06:30', day: '2026-12-18' }, now, 'p1').day).toBe('2026-12-18');
    expect(newEntry({ area: 'personal', kind: 'note', text: 'x' }, now, 'p2').day).toBe('2026-12-17');
    expect(() => newEntry({ area: 'personal', kind: 'note', text: 'x', day: 'tomorrow' }, now, 'p3')).toThrow();
  });
});
