import { describe, expect, test } from 'vitest'
import { decodeAny } from './decisions'
import { BEHIND_BY, expectedProgress, explainBehind, isBehind, needsReason, newProject, setProgress, setStatus, type Project } from './projects'

const T = new Date('2026-12-15T10:00:00')
const p0 = () => newProject({ name: 'PRFC v1.0', area: 'professional', start: '2026-12-13', due: '2026-12-23' }, T, 'p1')
const on = (day: string) => new Date(`${day}T12:00:00`)

describe('where a project should be', () => {
  test('progress is expected to rise evenly from start to due date', () => {
    const p = p0()
    expect(expectedProgress(p, on('2026-12-12'))).toBe(0)
    expect(expectedProgress(p, on('2026-12-18'))).toBe(50)
    expect(expectedProgress(p, on('2026-12-30'))).toBe(100)
  })

  test(`it is behind when more than ${BEHIND_BY} points below that, or past due and unfinished`, () => {
    const p = setProgress(p0(), 41, T)
    expect(isBehind(p, on('2026-12-18'))).toBe(false) // expected 50, at 41
    expect(isBehind(setProgress(p0(), 39, T), on('2026-12-18'))).toBe(true)
    expect(isBehind(setProgress(p0(), 99, T), on('2026-12-24'))).toBe(true)
    expect(explainBehind(setProgress(p0(), 99, T), on('2026-12-24'))).toBe('1 day past the due date.')
    expect(explainBehind(setProgress(p0(), 20, T), on('2026-12-18'))).toBe('At 20%; should be about 50%.')
  })

  test('done and paused projects are not judged', () => {
    expect(isBehind(setStatus(p0(), 'paused', T), on('2026-12-30'))).toBe(false)
    expect(isBehind(setProgress(p0(), 100, T), on('2026-12-30'))).toBe(false)
  })
})

describe('the board asks why', () => {
  test('a behind project needs a reason; giving one satisfies the board', () => {
    const p = setProgress(p0(), 10, T)
    expect(needsReason(p, on('2026-12-20'))).toBe(true)
    const explained = setProgress(p, 10, T, 'Client changes took two days')
    expect(needsReason(explained, on('2026-12-20'))).toBe(false)
    expect(explained.behindReason).toBe('Client changes took two days')
  })

  test('every progress update while behind needs a fresh reason', () => {
    const explained = setProgress(setProgress(p0(), 10, T), 10, T, 'Client changes')
    const updated = setProgress(explained, 15, T)
    expect(updated.behindReason).toBeUndefined()
    expect(needsReason(updated, on('2026-12-20'))).toBe(true)
  })

  test('progress updates are new versions, kept between 0 and 100; 100 means done', () => {
    const p = setProgress(p0(), 30, T)
    expect(p.version).toBe(2)
    expect(setProgress(p, 140, T).progress).toBe(100)
    expect(setProgress(p, 140, T).status).toBe('done')
    expect(() => setProgress(p, -5, T)).toThrow()
  })
})

describe('checks', () => {
  test('due date must not be before the start', () => {
    expect(() => newProject({ name: 'X', area: 'personal', start: '2026-12-20', due: '2026-12-19' }, T, 'p2')).toThrow()
  })

  test('stored projects read back; bad ones are refused', () => {
    const p = setProgress(p0(), 30, T, 'Holiday')
    const bytes = (v: object) => new TextEncoder().encode(JSON.stringify(v))
    expect(decodeAny(bytes(p), p.id, p.version)).toEqual(p)
    const bad = (patch: Partial<Project> | Record<string, unknown>) => decodeAny(bytes({ ...p, ...patch }), p.id, p.version)
    expect(bad({ progress: 101 })).toBeNull()
    expect(bad({ due: 'soon' })).toBeNull()
    expect(bad({ status: 'abandoned' })).toBeNull()
  })
})
