// Where encrypted records live in the browser. Only ciphertext is stored here;
// the server copy (sync) comes from the same rows.

export interface StoredRecord {
  id: string;
  version: number;
  envelope: Uint8Array;
}

/** Append-only: adding a version that exists fails; nothing is ever replaced or deleted. */
export interface RecordStore {
  add(r: StoredRecord): Promise<void>;
  all(): Promise<StoredRecord[]>;
}

export class MemoryStore implements RecordStore {
  #rows = new Map<string, StoredRecord>();

  async add(r: StoredRecord): Promise<void> {
    const key = `${r.id}\u0000${r.version}`;
    if (this.#rows.has(key)) throw new Error('this version is already saved');
    this.#rows.set(key, { ...r, envelope: r.envelope.slice() });
  }

  async all(): Promise<StoredRecord[]> {
    return [...this.#rows.values()];
  }
}

const DB_NAME = 'prfc';
const RECORDS = 'records';

export function openIdbStore(name = DB_NAME): Promise<RecordStore> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(RECORDS, { keyPath: ['id', 'version'] });
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      resolve({
        // add(), not put(): an existing version is never overwritten.
        add: (r) => run(db, 'readwrite', (s) => s.add(r)).then(() => undefined),
        all: () => run(db, 'readonly', (s) => s.getAll() as IDBRequest<StoredRecord[]>),
      });
    };
  });
}

function run<T>(db: IDBDatabase, mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(RECORDS, mode);
    const req = op(tx.objectStore(RECORDS));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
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
