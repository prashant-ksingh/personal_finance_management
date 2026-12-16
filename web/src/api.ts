// The PRFC server, as the website sees it. Only ciphertext crosses this line.

import type { StoredRecord } from './store'

export type PulledRecord = StoredRecord & { seq: number }

export interface Api {
  push(records: StoredRecord[]): Promise<{ accepted: number; duplicates: { id: string; version: number }[] }>
  pull(after: number, limit: number): Promise<{ records: PulledRecord[]; next: number; more?: boolean }>
}

export class ApiError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/** No answer at all: offline, or the server is down. */
export const NO_ANSWER = 0
/** Something answered, but not our server: a Wi-Fi sign-in page, a wrong address. */
export const NOT_OUR_SERVER = 1

type Fetch = (url: string, init: RequestInit) => Promise<Response>

const toBase64 = (b: Uint8Array) => {
  let s = ''
  for (const byte of b) s += String.fromCharCode(byte)
  return btoa(s)
}
const fromBase64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

async function call<T>(fetchFn: Fetch, url: string, init: RequestInit): Promise<T> {
  // No cookies are ever sent or accepted: the device token is the only login.
  const res = await fetchFn(url, { ...init, credentials: 'omit', cache: 'no-store' }).catch(() => {
    throw new ApiError(NO_ANSWER, 'The server could not be reached.')
  })
  const body = await res.json().catch(() => {
    if (res.ok) throw new ApiError(NOT_OUR_SERVER, 'Something other than the PRFC server answered.')
    return {}
  })
  if (!res.ok) throw new ApiError(res.status, typeof body.error === 'string' ? body.error : `server said ${res.status}`)
  return body as T
}

const trim = (base: string) => base.replace(/\/+$/, '')

export function httpApi(base: string, token: string, fetchFn: Fetch = fetch): Api {
  const root = trim(base)
  const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' }
  return {
    push: (records) =>
      call(fetchFn, `${root}/records`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ records: records.map((r) => ({ id: r.id, version: r.version, envelope: toBase64(r.envelope) })) }),
      }),
    pull: async (after, limit) => {
      const res = await call<{ records: { seq: number; id: string; version: number; envelope: string }[]; next: number; more?: boolean }>(
        fetchFn,
        `${root}/records?after=${after}&limit=${limit}`,
        { method: 'GET', headers },
      )
      return { next: res.next, ...(res.more === true ? { more: true } : {}), records: res.records.map((r) => ({ ...r, envelope: fromBase64(r.envelope) })) }
    },
  }
}

/** Links the first device to a new server, with the one-time setup token from the server's settings. */
export async function setupFirstDevice(base: string, setupToken: string, name: string, fetchFn: Fetch = fetch) {
  const res = await call<{ device_id: string; token: string }>(fetchFn, `${trim(base)}/setup`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-prfc-setup-token': setupToken },
    body: JSON.stringify({ name }),
  })
  return { deviceId: res.device_id, token: res.token }
}

// Where this browser keeps its server link. Plain (not sealed) on purpose: the
// real vault and the decoy must behave the same, so neither can own it.
const LINK_KEY = 'prfc.server.v1'

export interface ServerLink {
  base: string
  token: string
  deviceId: string
}

export const linkStore = {
  get(storage: Storage = localStorage): ServerLink | null {
    try {
      const v = JSON.parse(storage.getItem(LINK_KEY) ?? 'null')
      return v && typeof v.base === 'string' && typeof v.token === 'string' ? v : null
    } catch {
      return null
    }
  },
  set(link: ServerLink, storage: Storage = localStorage) {
    storage.setItem(LINK_KEY, JSON.stringify(link))
  },
}

/** The server this build talks to (set at build time; the page's security policy allows only it). */
export const SERVER: string = import.meta.env.VITE_PRFC_API ?? ''

/** On a linked device: a one-time code (5 minutes) for a new device to join this server. */
export async function startPairing(link: ServerLink, fetchFn: Fetch = fetch) {
  const res = await call<{ code: string; expires_in: number }>(fetchFn, `${trim(link.base)}/pair/start`, {
    method: 'POST',
    headers: { authorization: `Bearer ${link.token}`, 'content-type': 'application/json' },
  })
  return { code: res.code, seconds: res.expires_in }
}

/** On the new device: the code from the other device gives this browser its own login. */
export async function completePairing(base: string, code: string, name: string, fetchFn: Fetch = fetch) {
  const res = await call<{ device_id: string; token: string }>(fetchFn, `${trim(base)}/pair/complete`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code, name }),
  })
  return { deviceId: res.device_id, token: res.token }
}

/** What the phone scans to join: the server, the one-time pairing code, and the board header
 *  (still locked by the password). Matches PairingCode.parse in the phone app. */
export function pairingQrText(base: string, code: string, header: Uint8Array): string {
  const server = base.replace(/\/+$/, '')
  if (!/^https?:\/\//i.test(server)) throw new Error('The server address must start with http:// or https://.')
  return JSON.stringify({ prfc: 1, server, code, header: toBase64(header) })
}
