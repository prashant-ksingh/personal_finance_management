// With many boards, the address says which one this page is: <name>.<root> is that person's board,
// the root itself is for signing up. A build without a root domain is one board, as before.

/** The domain the boards live under, without a port (set at build time), e.g. prfc.in. */
export const ROOT: string = import.meta.env.VITE_PRFC_ROOT ?? ''

export type Place = { kind: 'single' } | { kind: 'root' } | { kind: 'board'; name: string }

export function placeOf(hostname: string, root: string): Place {
  if (!root) return { kind: 'single' }
  const host = hostname.toLowerCase()
  const name = host.endsWith(`.${root}`) ? host.slice(0, -root.length - 1) : ''
  return /^[a-z][a-z0-9-]*$/.test(name) && name !== 'www' ? { kind: 'board', name } : { kind: 'root' }
}

/** Where this page is (there is no address when tests run outside a browser). */
export const PLACE: Place = placeOf(globalThis.location?.hostname ?? '', ROOT)

type Here = Pick<URL, 'protocol' | 'port'>
const at = (here: Here, host: string) => `${here.protocol}//${host}${here.port ? `:${here.port}` : ''}`

/** A board's own address. Codes go after the #, which browsers never send to a server. */
export const boardUrl = (here: Here, root: string, name: string, start?: string) =>
  `${at(here, `${name}.${root}`)}/${start ? `#start=${start}` : ''}`

export const inviteUrl = (here: Here, root: string, code: string) => `${at(here, root)}/join#${code}`

export function startCodeIn(hash: string): string | null {
  return /^#start=([\w-]+)$/.exec(hash)?.[1] ?? null
}

// A new board's one-time start code, kept until the password is chosen, so that closing the page
// half way loses nothing.
const START_KEY = 'prfc.start.v1'

export const startStore = {
  /** Moves the code out of the address bar (and the history) into this browser's storage. */
  take() {
    const code = startCodeIn(location.hash)
    if (!code) return
    localStorage.setItem(START_KEY, code)
    history.replaceState(null, '', location.pathname)
  },
  get: () => localStorage.getItem(START_KEY),
  done: () => localStorage.removeItem(START_KEY),
}
