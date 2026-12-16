// Where encrypted records live in the browser. Only ciphertext is stored here;
// the server copy (sync) comes from the same rows.

export interface StoredRecord {
  id: string;
  version: number;
  envelope: Uint8Array;
}

/** Append-only: adding a version that exists fails; nothing is ever replaced or deleted. */
export interface RecordStore {
  /** A record written on this device: stored, and queued to send to the server. */
  add(r: StoredRecord): Promise<void>;
  /** A record from the server: stored if new (true), never queued to send back. */
  addPulled(r: StoredRecord): Promise<boolean>;
  all(): Promise<StoredRecord[]>;
  /** Every stored version of one record, newest first. */
  versions(id: string): Promise<StoredRecord[]>;
  /** Records still waiting to be sent, oldest first. */
  pending(limit: number): Promise<StoredRecord[]>;
  markPushed(rs: Pick<StoredRecord, 'id' | 'version'>[]): Promise<void>;
  /** How far this device has read the server (its sequence number). */
  getCursor(): Promise<number>;
  setCursor(n: number): Promise<void>;
}

const keyOf = (r: Pick<StoredRecord, 'id' | 'version'>) => `${r.id}\u0000${r.version}`;

export class MemoryStore implements RecordStore {
  #rows = new Map<string, StoredRecord>();
  #pending = new Set<string>();
  #cursor = 0;

  async add(r: StoredRecord): Promise<void> {
    if (!(await this.addPulled(r))) throw new Error('this version is already saved');
    this.#pending.add(keyOf(r));
  }

  async addPulled(r: StoredRecord): Promise<boolean> {
    const key = keyOf(r);
    if (this.#rows.has(key)) return false;
    this.#rows.set(key, { ...r, envelope: r.envelope.slice() });
    return true;
  }

  async all(): Promise<StoredRecord[]> {
    return [...this.#rows.values()];
  }

  async versions(id: string): Promise<StoredRecord[]> {
    return [...this.#rows.values()].filter((r) => r.id === id).sort((a, b) => b.version - a.version);
  }

  async pending(limit: number): Promise<StoredRecord[]> {
    return [...this.#pending].slice(0, limit).map((k) => this.#rows.get(k)!);
  }

  async markPushed(rs: Pick<StoredRecord, 'id' | 'version'>[]): Promise<void> {
    for (const r of rs) this.#pending.delete(keyOf(r));
  }

  async getCursor(): Promise<number> {
    return this.#cursor;
  }

  async setCursor(n: number): Promise<void> {
    this.#cursor = n;
  }
}

const DB_NAME = 'prfc';
const RECORDS = 'records';
const PENDING = 'pending';
const META = 'meta';

export function openIdbStore(name = DB_NAME): Promise<RecordStore> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 2);
    req.onupgradeneeded = (ev) => {
      const db = req.result;
      if (ev.oldVersion < 1) db.createObjectStore(RECORDS, { keyPath: ['id', 'version'] });
      if (ev.oldVersion < 2) {
        const pending = db.createObjectStore(PENDING, { keyPath: ['id', 'version'] });
        db.createObjectStore(META);
        // Records written before sync existed still need to be sent.
        req.transaction!.objectStore(RECORDS).openCursor().onsuccess = (e) => {
          const c = (e.target as IDBRequest<IDBCursorWithValue | null>).result;
          if (!c) return;
          pending.put({ id: c.value.id, version: c.value.version });
          c.continue();
        };
      }
    };
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      resolve({
        // add(), not put(): an existing version is never overwritten.
        add: (r) =>
          transact(db, [RECORDS, PENDING], 'readwrite', (t) => {
            t.objectStore(RECORDS).add(r);
            t.objectStore(PENDING).put({ id: r.id, version: r.version });
          }),
        addPulled: (r) =>
          new Promise((done, fail) => {
            const t = db.transaction(RECORDS, 'readwrite');
            let added = true;
            const q = t.objectStore(RECORDS).add(r);
            q.onerror = (e) => {
              if (q.error?.name === 'ConstraintError') {
                added = false; // already here: keep ours
                e.preventDefault(); // do not abort the transaction
                e.stopPropagation(); // and do not reach the transaction's error handler
              }
            };
            t.oncomplete = () => done(added);
            t.onerror = () => fail(t.error);
            t.onabort = () => fail(t.error);
          }),
        all: () => transact(db, RECORDS, 'readonly', (t) => t.objectStore(RECORDS).getAll() as IDBRequest<StoredRecord[]>),
        versions: (id) =>
          transact(db, RECORDS, 'readonly', (t) => t.objectStore(RECORDS).getAll(IDBKeyRange.bound([id, 0], [id, Infinity])) as IDBRequest<StoredRecord[]>).then((rs) => rs.reverse()),
        pending: (limit) =>
          new Promise((done, fail) => {
            const t = db.transaction([PENDING, RECORDS], 'readonly');
            const out: StoredRecord[] = [];
            const keys = t.objectStore(PENDING).getAll(null, limit);
            keys.onsuccess = () => {
              for (const k of keys.result) {
                const g = t.objectStore(RECORDS).get([k.id, k.version]);
                g.onsuccess = () => g.result && out.push(g.result);
              }
            };
            t.oncomplete = () => done(out);
            t.onerror = () => fail(t.error);
          }),
        markPushed: (rs) =>
          transact(db, PENDING, 'readwrite', (t) => {
            for (const r of rs) t.objectStore(PENDING).delete([r.id, r.version]);
          }),
        getCursor: () =>
          transact(db, META, 'readonly', (t) => t.objectStore(META).get('cursor') as IDBRequest<number | undefined>).then((n) => n ?? 0),
        setCursor: (n) =>
          transact(db, META, 'readwrite', (t) => {
            t.objectStore(META).put(n, 'cursor');
          }),
      });
    };
  });
}

function transact<T = void>(
  db: IDBDatabase,
  stores: string | string[],
  mode: IDBTransactionMode,
  body: (t: IDBTransaction) => IDBRequest<T> | void,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = db.transaction(stores, mode);
    const req = body(t);
    t.oncomplete = () => resolve((req ? req.result : undefined) as T);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

// The vault header (337 bytes of key slots, no secrets in the clear).
const HEADER_KEY = 'prfc.vault.header.v1';

export const headerStore = {
  get(storage: Storage = localStorage): Uint8Array | null {
    const s = storage.getItem(HEADER_KEY);
    return s ? Uint8Array.from(atob(s), (c) => c.charCodeAt(0)) : null;
  },
  set(header: Uint8Array, storage: Storage = localStorage): void {
    storage.setItem(HEADER_KEY, btoa(String.fromCharCode(...header)));
  },
};
