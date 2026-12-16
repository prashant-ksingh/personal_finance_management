import { describe, expect, test } from 'vitest'
import { boardInfo, checkName, createBoard, makeInvite, NameTaken, type ServerLink } from './api'

function fake(status: number, body: unknown) {
  const calls: { url: string; init: RequestInit }[] = []
  const fetchFn = async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    return new Response(JSON.stringify(body), { status })
  }
  return { calls, fetchFn }
}
const link: ServerLink = { base: 'https://anna.prfc.in', token: 'tok', deviceId: 'd' }

describe('names and boards on the server', () => {
  test('the name check sends the name safely and reads the suggestions', async () => {
    const f = fake(200, { name: 'a', free: false, suggestions: ['a-k', 'ak92'] })
    expect(await checkName('a&b c', f.fetchFn)).toEqual({ free: false, problem: '', suggestions: ['a-k', 'ak92'] })
    expect(f.calls[0].url).toBe('/names/check?name=a%26b%20c')
  })
  test('an invite goes in the body, a setup token in its header, never in the address', async () => {
    const f = fake(201, { name: 'anna', start: 's1' })
    expect(await createBoard('anna', { invite: 'inv' }, f.fetchFn)).toEqual({ name: 'anna', start: 's1' })
    expect(JSON.parse(f.calls[0].init.body as string)).toEqual({ name: 'anna', invite: 'inv' })
    await createBoard('anna', { setupToken: 'secret' }, f.fetchFn)
    expect(JSON.parse(f.calls[1].init.body as string)).toEqual({ name: 'anna' })
    expect(new Headers(f.calls[1].init.headers).get('x-prfc-setup-token')).toBe('secret')
    expect(f.calls.map((c) => c.url)).toEqual(['/boards', '/boards'])
  })
  test('a name taken in the meantime comes back with fresh suggestions', async () => {
    const f = fake(409, { error: 'that name is taken', suggestions: ['anna-k'] })
    const e = await createBoard('anna', { invite: 'i' }, f.fetchFn).catch((x: unknown) => x)
    expect(e).toBeInstanceOf(NameTaken)
    expect((e as NameTaken).suggestions).toEqual(['anna-k'])
  })
  test('other refusals keep their status', async () => {
    for (const status of [403, 409, 429, 500]) {
      const e = await createBoard('anna', { invite: 'i' }, fake(status, { error: 'x' }).fetchFn).catch((x: unknown) => x)
      expect(e).toMatchObject({ status })
      expect(e).not.toBeInstanceOf(NameTaken)
    }
  })
  test('a linked browser asks what its board may do, and makes an invite', async () => {
    const info = fake(200, { name: 'anna', can_invite: true })
    expect(await boardInfo(link, info.fetchFn)).toEqual({ name: 'anna', canInvite: true })
    const inv = fake(201, { code: 'c0de', expires_in_days: 7 })
    expect(await makeInvite(link, inv.fetchFn)).toEqual({ code: 'c0de', days: 7 })
    expect(inv.calls[0]).toMatchObject({ url: 'https://anna.prfc.in/invites', init: { method: 'POST' } })
    expect(new Headers(inv.calls[0].init.headers).get('authorization')).toBe('Bearer tok')
  })
})
