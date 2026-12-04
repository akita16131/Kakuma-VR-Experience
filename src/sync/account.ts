/**
 * The app's link to its online class: who is signed in, which class, and when sync runs.
 * Everything works without it; the account only adds sync, assignments and messages.
 */
import { createStore } from '../ui/store';
import { db } from '../store/db';
import { refreshLearners } from '../ui/app-state';
import type { Learner } from '../store/types';
import { BackendError, DEFAULT_BACKEND, SupabaseRest, type Backend } from './client';
import { emptyMarks, Sync, teaches, type Account, type Assignment, type ClassInfo, type LocalStore, type Message, type Role } from './sync';

export interface OnlineState {
  account: Account | null;
  busy: boolean;
  status: 'idle' | 'syncing' | 'ok' | 'offline' | 'error';
  detail: string;
  assignments: Assignment[];
  messages: Message[];
}

export const online = createStore<OnlineState>({ account: null, busy: false, status: 'idle', detail: '', assignments: [], messages: [] });

export const localStore: LocalStore = {
  learners: () => db.learners(),
  saveLearner: (l) => db.saveLearner(l),
  learningOf: (id) => db.learningOf(id),
  saveLearning: (r) => db.saveLearning(r),
  attemptsOf: (id) => db.attemptsOf(id),
  saveAttempt: (a) => db.saveAttempt(a),
  logbook: () => db.logbook(),
  saveLogbookRaw: (e) => db.putLogbookRaw(e),
  getJson: (k, d) => db.setting(k, d),
  setJson: (k, v) => db.saveSetting(k, v),
};

let backend: Backend | null = null;

export async function backendConfig(): Promise<{ url: string; key: string }> {
  return db.setting('backend', DEFAULT_BACKEND);
}

async function getBackend(): Promise<Backend> {
  if (backend) return backend;
  const cfg = await backendConfig();
  const b = new SupabaseRest(cfg.url, cfg.key);
  b.onSession = (s) => {
    const a = online.get().account;
    if (a && s) void saveAccount({ ...a, session: s });
    if (!s) void saveAccount(null);
  };
  backend = b;
  return b;
}

async function saveAccount(a: Account | null) {
  online.set({ account: a });
  await db.saveSetting('account', a);
}

export async function loadAccount() {
  const a = await db.setting<Account | null>('account', null);
  const [assignments, messages] = await Promise.all([db.setting<Assignment[]>('remoteAssignments', []), db.setting<Message[]>('messages', [])]);
  online.set({ account: a, assignments, messages });
  if (a) (await getBackend()).session = a.session;
  startAutoSync();
}

const explain = (e: unknown) => (e instanceof BackendError ? e.message : e instanceof TypeError ? 'offline' : String(e));

async function readRole(b: Backend, uid: string): Promise<{ role: Role; name: string }> {
  const [p] = await b.select<{ role: Role; display_name: string }>('profiles', { id: `eq.${uid}` });
  return { role: p?.role ?? 'learner', name: p?.display_name ?? '' };
}

// ------------------------------------------------------------------ learner --
/**
 * Join a class with the instructor's code. The learner's existing work on this phone (lessons,
 * tests, simulator attempts, evidence) moves to the new account so nothing is lost.
 */
export async function joinClass(code: string, name: string, localLearnerId: string | null) {
  const b = await getBackend();
  if (!b.session) await b.signInAnonymously(name.trim());
  const rows = await b.rpc<{ class_id: string; class_name: string; programme_id: string; instructor_id: string; instructor_name: string }[]>('join_class', { p_code: code.trim(), p_name: name.trim() });
  const c = rows?.[0];
  if (!c) throw new Error('no class');
  const uid = b.session!.user.id;
  await adoptLocalLearner(localLearnerId, uid, name.trim());
  const cls: ClassInfo = { id: c.class_id, name: c.class_name, programmeId: c.programme_id, instructorId: c.instructor_id, instructorName: c.instructor_name };
  const a: Account = { role: 'learner', session: b.session!, displayName: name.trim(), classes: [cls], marks: emptyMarks(), lastSync: null, lastError: null };
  await saveAccount(a);
  await syncNow();
  return { uid, cls };
}

/** re-key a local learner's records to their server id */
async function adoptLocalLearner(oldId: string | null, uid: string, name: string) {
  const me: Learner = { id: uid, name, createdAt: Date.now(), simulated: false, remote: true };
  await db.saveLearner(me);
  if (!oldId || oldId === uid) return;
  for (const r of await db.learningOf(oldId)) await db.saveLearning({ ...r, id: `${uid}|${r.kind}|${r.ref}`, learnerId: uid, updatedAt: Date.now() });
  for (const a of await db.attemptsOf(oldId)) await db.saveAttempt({ ...a, learnerId: uid, endedAt: a.endedAt });
  for (const e of await db.logbookOf(oldId)) await db.saveLogbook({ ...e, learnerId: uid });
  await db.deleteLearner(oldId);
}

// --------------------------------------------------------------- instructor --
export async function instructorSignUp(email: string, password: string, name: string) {
  const b = await getBackend();
  const r = await b.signUp(email.trim(), password, name.trim());
  if (r.session) await afterSignIn(b, name.trim());
  return r;
}

export async function instructorSignIn(email: string, password: string) {
  const b = await getBackend();
  await b.signIn(email.trim(), password);
  await afterSignIn(b, '');
}

async function afterSignIn(b: Backend, name: string) {
  const { role, name: n } = await readRole(b, b.session!.user.id);
  await saveAccount({ role, session: b.session!, displayName: name || n, classes: [], marks: emptyMarks(), lastSync: null, lastError: null });
  if (teaches(role)) await syncNow();
}

/** re-read the role (a pending instructor is approved by the project owner) */
export async function refreshRole() {
  const a = online.get().account;
  if (!a) return;
  const b = await getBackend();
  const { role } = await readRole(b, a.session.user.id);
  await saveAccount({ ...a, role });
}

export interface InstructorAccount {
  id: string;
  display_name: string;
  email: string;
  role: 'instructor_pending' | 'instructor' | 'refused';
  created_at: string;
}

/** owner only (the database refuses anyone else): instructor accounts, pending first */
export async function instructorAccounts(): Promise<InstructorAccount[]> {
  const b = await getBackend();
  return (await b.rpc<InstructorAccount[]>('instructor_accounts', {})) ?? [];
}

/** owner only: approve (true) or refuse / withdraw (false) an instructor account */
export async function setInstructor(userId: string, approve: boolean) {
  const b = await getBackend();
  await b.rpc('set_instructor', { p_user: userId, p_approve: approve });
}

export async function createClass(name: string, programmeId: string) {
  const b = await getBackend();
  const c = await b.insert<{ id: string; name: string; programme_id: string; join_code: string }>('classes', { name: name.trim(), programme_id: programmeId });
  await syncNow();
  return c;
}

export async function postAssignment(classId: string, kind: Assignment['kind'], ref: string, note: string, due: string | null) {
  const b = await getBackend();
  await b.insert('assignments', { class_id: classId, kind, ref, note, due });
  await syncNow();
}

export async function sendMessage(classId: string, body: string, toUser: string | null) {
  const b = await getBackend();
  await b.insert('messages', { class_id: classId, body: body.trim(), to_user: toUser });
  await syncNow();
}

export async function signOut() {
  const b = await getBackend();
  await b.signOut();
  await saveAccount(null);
}

// --------------------------------------------------------------------- sync --
let running: Promise<void> | null = null;

export function syncNow(): Promise<void> {
  if (running) return running;
  running = doSync().finally(() => {
    // always cleared, whatever path doSync took (an early return once left it set for good)
    running = null;
  });
  return running;
}

async function doSync(): Promise<void> {
  const a = online.get().account;
  if (!a) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    online.set({ status: 'offline', detail: '' });
    return;
  }
  online.set({ busy: true, status: 'syncing' });
  try {
    const b = await getBackend();
    b.session = a.session;
    const s = new Sync(b, localStore, structuredClone(a));
    const r = await s.run();
    await saveAccount({ ...s.account, session: b.session ?? a.session });
    const [assignments, messages] = await Promise.all([db.setting<Assignment[]>('remoteAssignments', []), db.setting<Message[]>('messages', [])]);
    online.set({ status: 'ok', detail: `↑${r.pushed} ↓${r.pulled}`, assignments, messages });
    if (r.pulled) await refreshLearners();
  } catch (e) {
    const msg = explain(e);
    online.set({ status: msg === 'offline' ? 'offline' : 'error', detail: msg });
    const cur = online.get().account;
    if (cur) await saveAccount({ ...cur, lastError: msg });
  } finally {
    online.set({ busy: false });
  }
}

let timer: ReturnType<typeof setInterval> | null = null;
function startAutoSync() {
  if (timer || typeof window === 'undefined') return;
  window.addEventListener('online', () => void syncNow());
  // every 3 minutes while the app is open and visible: little data, fresh feedback
  timer = setInterval(() => {
    if (document.visibilityState === 'visible') void syncNow();
  }, 180_000);
  void syncNow();
}
