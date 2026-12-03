/**
 * IndexedDB persistence. Everything stays on the device; nothing is sent anywhere. The only way
 * data leaves is the user's own export (CSV, report, backup file).
 */
import { SCHEMA, type ActiveAttempt, type Assignment, type AttemptRecord, type BackupFile, type DeviceRecord, type Learner } from './types';
import { migrateBackup } from './migrations';

const DB_NAME = 'kakuma-trainer';
const DB_VERSION = 1;
type StoreName = 'learners' | 'attempts' | 'assignments' | 'standards' | 'devices' | 'settings' | 'active';
const STORES: Record<StoreName, string> = {
  learners: 'id',
  attempts: 'id',
  assignments: 'id',
  standards: 'trade',
  devices: 'name',
  settings: 'key',
  active: 'key',
};

let dbp: Promise<IDBDatabase> | null = null;

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((res, rej) => {
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

export function openDb(idb: IDBFactory = indexedDB): Promise<IDBDatabase> {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const r = idb.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = () => {
      const db = r.result;
      for (const [name, key] of Object.entries(STORES)) {
        if (!db.objectStoreNames.contains(name)) {
          const os = db.createObjectStore(name, { keyPath: key });
          if (name === 'attempts') {
            os.createIndex('learnerId', 'learnerId');
            os.createIndex('exerciseId', 'exerciseId');
          }
        }
      }
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}

/** close and forget the cached connection (tests; also before deleting the database) */
export async function resetDbCache() {
  const p = dbp;
  dbp = null;
  if (p) (await p).close();
}

async function tx<T>(store: StoreName, mode: IDBTransactionMode, fn: (os: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  const t = db.transaction(store, mode);
  return req(fn(t.objectStore(store)));
}

const all = <T>(s: StoreName) => tx<T[]>(s, 'readonly', (os) => os.getAll() as IDBRequest<T[]>);
const put = <T>(s: StoreName, v: T) => tx(s, 'readwrite', (os) => os.put(v));
const del = (s: StoreName, k: IDBValidKey) => tx(s, 'readwrite', (os) => os.delete(k));
const get = <T>(s: StoreName, k: IDBValidKey) => tx<T | undefined>(s, 'readonly', (os) => os.get(k) as IDBRequest<T | undefined>);

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// ---------------------------------------------------------------- learners --
export const db = {
  learners: () => all<Learner>('learners'),
  saveLearner: (l: Learner) => put('learners', l),
  deleteLearner: async (id: string) => {
    await del('learners', id);
    for (const a of await db.attempts()) if (a.learnerId === id) await del('attempts', a.id);
  },
  attempts: () => all<AttemptRecord>('attempts'),
  attempt: (id: string) => get<AttemptRecord>('attempts', id),
  attemptsOf: async (learnerId: string) => (await all<AttemptRecord>('attempts')).filter((a) => a.learnerId === learnerId),
  saveAttempt: (a: AttemptRecord) => put('attempts', a),
  deleteAttempt: (id: string) => del('attempts', id),
  assignments: () => all<Assignment>('assignments'),
  saveAssignment: (a: Assignment) => put('assignments', a),
  deleteAssignment: (id: string) => del('assignments', id),
  standards: async (trade: string) => (await get<{ trade: string; data: unknown; editedAt: number }>('standards', trade))?.data,
  saveStandards: (trade: string, data: unknown) => put('standards', { trade, data, editedAt: Date.now() }),
  resetStandards: (trade: string) => del('standards', trade),
  device: (name: string) => get<DeviceRecord>('devices', name),
  saveDevice: (d: DeviceRecord) => put('devices', d),
  setting: async <T>(key: string, def: T): Promise<T> => ((await get<{ key: string; value: T }>('settings', key))?.value ?? def) as T,
  saveSetting: (key: string, value: unknown) => put('settings', { key, value }),
  active: () => get<ActiveAttempt>('active', 'current'),
  saveActive: (a: Omit<ActiveAttempt, 'key' | 'savedAt'>) => put('active', { ...a, key: 'current', savedAt: Date.now() }),
  clearActive: () => del('active', 'current'),
};

// ----------------------------------------------------------------- backup ---
export async function exportBackup(appVersion: string): Promise<BackupFile> {
  const [learners, attempts, assignments, devices] = await Promise.all([db.learners(), db.attempts(), db.assignments(), all<DeviceRecord>('devices')]);
  const standards = await all<{ trade: string; data: unknown; editedAt: number }>('standards');
  // the PIN hash travels with the backup so the instructor PIN works on the new device
  const settings = await all<{ key: string; value: unknown }>('settings');
  return {
    format: 'kakuma-trainer-backup',
    schema: SCHEMA,
    appVersion,
    exportedAt: new Date().toISOString(),
    containsSimulated: learners.some((l) => l.simulated) || attempts.some((a) => a.simulated),
    learners,
    attempts,
    assignments,
    standards,
    devices,
    settings,
  };
}

/** Restore a backup (any older schema is migrated first). mode 'replace' wipes the device first. */
export async function importBackup(raw: unknown, mode: 'merge' | 'replace' = 'merge') {
  const b = migrateBackup(raw);
  const dbi = await openDb();
  const names: StoreName[] = ['learners', 'attempts', 'assignments', 'standards', 'devices', 'settings'];
  await new Promise<void>((res, rej) => {
    const t = dbi.transaction(names, 'readwrite');
    if (mode === 'replace') for (const n of names) t.objectStore(n).clear();
    for (const l of b.learners) t.objectStore('learners').put(l);
    for (const a of b.attempts) t.objectStore('attempts').put(a);
    for (const a of b.assignments) t.objectStore('assignments').put(a);
    for (const s of b.standards) t.objectStore('standards').put(s);
    for (const d of b.devices) t.objectStore('devices').put(d);
    for (const s of b.settings) t.objectStore('settings').put(s);
    t.oncomplete = () => res();
    t.onerror = () => rej(t.error);
  });
  return { learners: b.learners.length, attempts: b.attempts.length };
}
