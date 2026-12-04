/**
 * Offline-first sync with the class server. The phone's IndexedDB stays the source of truth for
 * everything the learner does; when a connection exists, sync pushes what changed and pulls what
 * others changed:
 *
 *   learner     push: learning records, simulator result summaries, logbook evidence
 *               pull: sign-offs and feedback on their evidence, assignments, messages
 *   instructor  pull: class members (become local learners), their records, summaries, evidence
 *               push: sign-offs / returns (through review_logbook), assignments and messages are
 *                     sent directly while online
 *
 * Conflicts are rare by design (each row has one writer); where both sides can change a row (a
 * logbook entry), the newer updated_at wins. Every step is idempotent, so a sync interrupted by a
 * lost connection is simply run again.
 */
import type { Backend, Session } from './client';
import type { AttemptRecord, Learner, LearningRecord, LogbookEntry } from '../store/types';

export type Role = 'learner' | 'instructor_pending' | 'instructor' | 'refused' | 'owner';

/** roles that teach classes (the owner also approves instructors) */
export const teaches = (r: Role) => r === 'instructor' || r === 'owner';

export interface ClassInfo {
  id: string;
  name: string;
  programmeId: string;
  joinCode?: string;
  instructorName?: string;
  instructorId?: string;
}

export interface Assignment {
  id: string;
  class_id: string;
  kind: 'lesson' | 'unit' | 'test' | 'exercise' | 'exam';
  ref: string;
  note: string;
  due: string | null;
  created_at: string;
}

export interface Message {
  id: string;
  class_id: string;
  author_id: string;
  to_user: string | null;
  body: string;
  created_at: string;
}

export interface Account {
  role: Role;
  session: Session;
  displayName: string;
  /** learner: their class; instructor: the classes they own */
  classes: ClassInfo[];
  marks: { push: Record<string, number>; pull: Record<string, number | string> };
  lastSync: number | null;
  lastError: string | null;
}

/** what sync needs from the local store (IndexedDB in the app, memory in tests) */
export interface LocalStore {
  learners(): Promise<Learner[]>;
  saveLearner(l: Learner): Promise<unknown>;
  learningOf(id: string): Promise<LearningRecord[]>;
  saveLearning(r: LearningRecord): Promise<unknown>;
  attemptsOf(id: string): Promise<AttemptRecord[]>;
  saveAttempt(a: AttemptRecord): Promise<unknown>;
  logbook(): Promise<LogbookEntry[]>;
  saveLogbookRaw(e: LogbookEntry): Promise<unknown>;
  getJson<T>(key: string, def: T): Promise<T>;
  setJson(key: string, v: unknown): Promise<unknown>;
}

const PAGE = 500;

/** Simulator results without their 50 Hz timelines (the instructor sees scores, verdicts and fixes). */
export function slimResult(r: unknown): unknown {
  if (!r || typeof r !== 'object') return r;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(r as Record<string, unknown>)) {
    if (Array.isArray(v) && v.length > 60) continue;
    out[k] = v && typeof v === 'object' && !Array.isArray(v) ? slimResult(v) : v;
  }
  return out;
}

export class Sync {
  constructor(
    public backend: Backend,
    public local: LocalStore,
    public account: Account,
  ) {}

  get uid() {
    return this.account.session.user.id;
  }

  private mark(kind: 'push' | 'pull', key: string): number {
    return Number(this.account.marks[kind][key] ?? 0);
  }

  /** run one full sync; returns counts for the status line */
  async run(): Promise<{ pushed: number; pulled: number }> {
    let pushed = 0;
    let pulled = 0;
    if (this.account.role === 'learner') {
      pushed += await this.pushLearner();
      pulled += await this.pullLearner();
    } else if (teaches(this.account.role)) {
      pulled += await this.pullInstructor();
      pushed += await this.pushReviews();
    }
    pulled += await this.pullClassItems();
    this.account.lastSync = Date.now();
    this.account.lastError = null;
    return { pushed, pulled };
  }

  // ------------------------------------------------------------- learner ---
  async pushLearner(): Promise<number> {
    const me = this.uid;
    let n = 0;
    const lr = (await this.local.learningOf(me)).filter((r) => r.updatedAt > this.mark('push', 'learning'));
    if (lr.length) {
      await this.backend.upsert(
        'learning_records',
        lr.map((r) => ({ user_id: me, id: r.id, kind: r.kind, ref: r.ref, unit_id: r.unitId ?? null, score: r.score ?? null, max: r.max ?? null, best: r.best ?? null, attempts: r.attempts, at: r.at, updated_at: r.updatedAt })),
        'user_id,id',
      );
      this.account.marks.push.learning = Math.max(...lr.map((r) => r.updatedAt));
      n += lr.length;
    }
    const at = (await this.local.attemptsOf(me)).filter((a) => a.result && (a.endedAt ?? a.startedAt) > this.mark('push', 'attempts'));
    if (at.length) {
      await this.backend.upsert(
        'attempt_summaries',
        at.map((a) => ({ user_id: me, id: a.id, exercise_id: a.exerciseId, trade: a.trade, input_class: a.inputClass, simulated: a.simulated, started_at: a.startedAt, ended_at: a.endedAt, overall: a.result?.overall ?? null, result: slimResult(a.result), updated_at: a.endedAt ?? a.startedAt })),
        'user_id,id',
      );
      this.account.marks.push.attempts = Math.max(...at.map((a) => a.endedAt ?? a.startedAt));
      n += at.length;
    }
    // only evidence still waiting is sent; signed or returned entries belong to the instructor now
    const lb = (await this.local.logbook()).filter((e) => e.learnerId === me && e.status === 'submitted' && e.updatedAt > this.mark('push', 'logbook'));
    if (lb.length) {
      await this.backend.upsert(
        'logbook',
        lb.map((e) => ({ user_id: me, id: e.id, unit_id: e.unitId, practical_id: e.practicalId, note: e.note, photos: e.photos, status: 'submitted', created_at: e.createdAt, updated_at: e.updatedAt })),
        'user_id,id',
      );
      this.account.marks.push.logbook = Math.max(...lb.map((e) => e.updatedAt));
      n += lb.length;
    }
    return n;
  }

  async pullLearner(): Promise<number> {
    // the instructor's sign-offs and feedback on my evidence
    const rows = await this.pageAll<RemoteLogbook>('logbook', { user_id: `eq.${this.uid}` }, 'logbook');
    let n = 0;
    const local = new Map((await this.local.logbook()).map((e) => [e.id, e]));
    for (const r of rows) {
      const mine = local.get(r.id);
      if (mine && mine.updatedAt >= r.updated_at) continue;
      await this.local.saveLogbookRaw(fromRemoteLogbook(r, mine));
      n++;
    }
    return n;
  }

  // ---------------------------------------------------------- instructor ---
  async pullInstructor(): Promise<number> {
    let n = 0;
    const classes = await this.backend.select<{ id: string; name: string; programme_id: string; join_code: string }>('classes', { instructor_id: `eq.${this.uid}`, order: 'created_at' });
    this.account.classes = classes.map((c) => ({ id: c.id, name: c.name, programmeId: c.programme_id, joinCode: c.join_code, instructorId: this.uid }));
    if (!classes.length) return 0;
    const members = await this.backend.select<{ class_id: string; user_id: string; learner_name: string; joined_at: string }>('class_members', { class_id: `in.(${classes.map((c) => c.id).join(',')})` });
    const learners = new Map((await this.local.learners()).map((l) => [l.id, l]));
    for (const m of members) {
      const old = learners.get(m.user_id);
      if (!old || old.name !== m.learner_name) {
        await this.local.saveLearner({ id: m.user_id, name: m.learner_name, createdAt: old?.createdAt ?? Date.parse(m.joined_at), simulated: false, remote: true });
        n++;
      }
    }
    const lr = await this.pageAll<RemoteLearning>('learning_records', {}, 'learning');
    for (const r of lr) {
      await this.local.saveLearning({ id: r.id.includes('|') ? `${r.user_id}|${r.kind}|${r.ref}` : r.id, learnerId: r.user_id, kind: r.kind, ref: r.ref, unitId: r.unit_id ?? undefined, score: r.score ?? undefined, max: r.max ?? undefined, best: r.best ?? undefined, attempts: r.attempts, at: r.at, updatedAt: r.updated_at });
      n++;
    }
    const at = await this.pageAll<RemoteAttempt>('attempt_summaries', {}, 'attempts');
    for (const r of at) {
      await this.local.saveAttempt({
        id: r.id,
        learnerId: r.user_id,
        exerciseId: r.exercise_id,
        trade: r.trade as AttemptRecord['trade'],
        config: null,
        inputKind: r.input_class === 'cursor' ? 'pointer' : 'emulator',
        inputClass: r.input_class,
        simulated: r.simulated,
        deviceName: 'synced',
        startedAt: r.started_at,
        endedAt: r.ended_at,
        measures: [],
        result: r.result as AttemptRecord['result'],
        appVersion: 'synced',
        schema: 2,
      });
      n++;
    }
    const lb = await this.pageAll<RemoteLogbook>('logbook', {}, 'logbook');
    const local = new Map((await this.local.logbook()).map((e) => [e.id, e]));
    for (const r of lb) {
      const mine = local.get(r.id);
      // a sign-off made here and not yet pushed is newer than the learner's copy: keep it
      if (mine && mine.updatedAt >= r.updated_at) continue;
      await this.local.saveLogbookRaw(fromRemoteLogbook(r, mine));
      n++;
    }
    return n;
  }

  /** sign-offs and returns made on this device for learners who are on the server */
  async pushReviews(): Promise<number> {
    const remote = new Set((await this.local.learners()).filter((l) => l.remote).map((l) => l.id));
    const since = this.mark('push', 'reviews');
    const todo = (await this.local.logbook()).filter((e) => remote.has(e.learnerId) && (e.status === 'signed' || e.status === 'returned') && e.updatedAt > since);
    for (const e of todo) {
      await this.backend.rpc('review_logbook', { p_user: e.learnerId, p_id: e.id, p_status: e.status, p_note: e.instructorNote ?? '', p_signed_by: e.signedBy ?? '' });
    }
    if (todo.length) this.account.marks.push.reviews = Math.max(...todo.map((e) => e.updatedAt));
    return todo.length;
  }

  // ------------------------------------------------- assignments, messages ---
  async pullClassItems(): Promise<number> {
    const ids = this.account.classes.map((c) => c.id);
    if (!ids.length) return 0;
    const inClasses = { class_id: `in.(${ids.join(',')})` };
    const assignments = await this.backend.select<Assignment>('assignments', { ...inClasses, order: 'created_at.desc' });
    await this.local.setJson('remoteAssignments', assignments);
    const since = String(this.account.marks.pull.messages ?? '1970-01-01T00:00:00Z');
    const fresh = await this.backend.select<Message>('messages', { ...inClasses, created_at: `gt.${since}`, order: 'created_at' });
    if (fresh.length) {
      const old = await this.local.getJson<Message[]>('messages', []);
      const seen = new Set(old.map((m) => m.id));
      await this.local.setJson('messages', [...old, ...fresh.filter((m) => !seen.has(m.id))].slice(-500));
      this.account.marks.pull.messages = fresh[fresh.length - 1].created_at;
    }
    return assignments.length + fresh.length;
  }

  /** read a table in pages, only rows changed since the last pull, and move the mark */
  private async pageAll<T extends { updated_at: number }>(table: string, filter: Record<string, string>, markKey: string): Promise<T[]> {
    const since = this.mark('pull', markKey);
    const out: T[] = [];
    for (let offset = 0; ; offset += PAGE) {
      const page = await this.backend.select<T>(table, { ...filter, updated_at: `gt.${since}`, order: 'updated_at', limit: String(PAGE), offset: String(offset) });
      out.push(...page);
      if (page.length < PAGE) break;
    }
    if (out.length) this.account.marks.pull[markKey] = Math.max(since, ...out.map((r) => r.updated_at));
    return out;
  }
}

interface RemoteLearning {
  user_id: string;
  id: string;
  kind: LearningRecord['kind'];
  ref: string;
  unit_id: string | null;
  score: number | null;
  max: number | null;
  best: number | null;
  attempts: number;
  at: number;
  updated_at: number;
}
interface RemoteAttempt {
  user_id: string;
  id: string;
  exercise_id: string;
  trade: string;
  input_class: 'hardware' | 'cursor';
  simulated: boolean;
  started_at: number;
  ended_at: number | null;
  overall: number | null;
  result: unknown;
  updated_at: number;
}
interface RemoteLogbook {
  user_id: string;
  id: string;
  unit_id: string;
  practical_id: string;
  note: string;
  photos: string[];
  status: LogbookEntry['status'];
  instructor_note: string | null;
  signed_by: string | null;
  signed_at: number | null;
  created_at: number;
  updated_at: number;
}

function fromRemoteLogbook(r: RemoteLogbook, mine?: LogbookEntry): LogbookEntry {
  return {
    id: r.id,
    learnerId: r.user_id,
    unitId: r.unit_id,
    practicalId: r.practical_id,
    note: r.note,
    // photos only travel up; keep local copies when the server returns none
    photos: r.photos?.length ? r.photos : (mine?.photos ?? []),
    status: r.status,
    instructorNote: r.instructor_note ?? undefined,
    signedBy: r.signed_by ?? undefined,
    signedAt: r.signed_at ?? undefined,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function emptyMarks(): Account['marks'] {
  return { push: {}, pull: {} };
}
