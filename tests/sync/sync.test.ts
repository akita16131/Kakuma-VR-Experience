import { describe, expect, it } from 'vitest';
import { Sync, emptyMarks, slimResult, type Account, type LocalStore } from '../../src/sync/sync';
import { SupabaseRest, type Backend, type Session } from '../../src/sync/client';
import type { AttemptRecord, Learner, LearningRecord, LogbookEntry } from '../../src/store/types';

/** An in-memory stand-in for the server: PostgREST-style filters, upserts and the two RPCs. Row-level
 * security itself is tested on real PostgreSQL by supabase/test/run.sh. */
class FakeServer {
  tables: Record<string, Record<string, unknown>[]> = { classes: [], class_members: [], learning_records: [], attempt_summaries: [], logbook: [], assignments: [], messages: [], profiles: [] };
  backendFor(uid: string): Backend {
    const srv = this;
    const session: Session = { access_token: 't', refresh_token: 'r', expires_at: Date.now() + 3600e3, user: { id: uid } };
    return {
      url: 'fake',
      session,
      async signInAnonymously() {
        return session;
      },
      async signUp() {
        return { session, needsConfirmation: false };
      },
      async signIn() {
        return session;
      },
      async signOut() {},
      async select<T>(table: string, q: Record<string, string> = {}) {
        let rows = [...srv.tables[table]];
        for (const [k, v] of Object.entries(q)) {
          if (['select', 'order', 'limit', 'offset'].includes(k)) continue;
          const [op, ...rest] = v.split('.');
          const val = rest.join('.');
          rows = rows.filter((r) => {
            const x = r[k];
            if (op === 'eq') return String(x) === val;
            if (op === 'gt') return typeof x === 'number' ? x > Number(val) : String(x) > val;
            if (op === 'in') return val.replace(/[()]/g, '').split(',').includes(String(x));
            return true;
          });
        }
        if (q.order) {
          const [col, dir] = q.order.split('.');
          rows.sort((a, b) => ((a[col] as number) > (b[col] as number) ? 1 : -1) * (dir === 'desc' ? -1 : 1));
        }
        const off = Number(q.offset ?? 0);
        return rows.slice(off, q.limit ? off + Number(q.limit) : undefined) as T[];
      },
      async upsert(table: string, rows: object[], onConflict?: string) {
        const keys = (onConflict ?? 'id').split(',');
        for (const row of rows as Record<string, unknown>[]) {
          const t = srv.tables[table];
          const i = t.findIndex((r) => keys.every((k) => r[k] === row[k]));
          if (i >= 0) t[i] = { ...t[i], ...row };
          else t.push({ ...row });
        }
      },
      async insert<T>(table: string, row: object) {
        const r = { id: Math.random().toString(36).slice(2), created_at: new Date().toISOString(), ...row } as Record<string, unknown>;
        srv.tables[table].push(r);
        return r as T;
      },
      async remove() {},
      async rpc<T>(fn: string, a: Record<string, unknown>) {
        if (fn === 'review_logbook') {
          const r = srv.tables.logbook.find((x) => x.user_id === a.p_user && x.id === a.p_id)!;
          Object.assign(r, { status: a.p_status, instructor_note: a.p_note, signed_by: a.p_status === 'signed' ? a.p_signed_by : null, signed_at: a.p_status === 'signed' ? Date.now() : null, updated_at: Date.now() + 1 });
        }
        return null as T;
      },
    };
  }
}

function memStore(): LocalStore & { data: { learners: Learner[]; learning: LearningRecord[]; attempts: AttemptRecord[]; logbook: LogbookEntry[]; kv: Record<string, unknown> } } {
  const data = { learners: [] as Learner[], learning: [] as LearningRecord[], attempts: [] as AttemptRecord[], logbook: [] as LogbookEntry[], kv: {} as Record<string, unknown> };
  const up = <T extends { id: string }>(arr: T[], x: T) => {
    const i = arr.findIndex((y) => y.id === x.id);
    if (i >= 0) arr[i] = x;
    else arr.push(x);
  };
  return {
    data,
    learners: async () => data.learners,
    saveLearner: async (l) => up(data.learners, l),
    learningOf: async (id) => data.learning.filter((r) => r.learnerId === id),
    saveLearning: async (r) => up(data.learning, r),
    attemptsOf: async (id) => data.attempts.filter((a) => a.learnerId === id),
    saveAttempt: async (a) => up(data.attempts, a),
    logbook: async () => data.logbook,
    saveLogbookRaw: async (e) => up(data.logbook, e),
    getJson: async (k, d) => (k in data.kv ? (data.kv[k] as never) : d),
    setJson: async (k, v) => (data.kv[k] = v),
  };
}

const account = (role: Account['role'], uid: string, classes: Account['classes']): Account => ({ role, session: { access_token: 't', refresh_token: 'r', expires_at: Date.now() + 3600e3, user: { id: uid } }, displayName: '', classes, marks: emptyMarks(), lastSync: null, lastError: null });

describe('offline-first sync', () => {
  it('learner pushes progress and evidence; instructor pulls, signs off; learner receives the sign-off', async () => {
    const srv = new FakeServer();
    srv.tables.classes.push({ id: 'C1', name: 'Welding A', programme_id: 'wel-4', join_code: 'KAK123', instructor_id: 'T', created_at: '2026-12-01' });
    srv.tables.class_members.push({ class_id: 'C1', user_id: 'L1', learner_name: 'Amani', joined_at: '2026-12-02T08:00:00Z' });
    srv.tables.messages.push({ id: 'm1', class_id: 'C1', author_id: 'T', to_user: null, body: 'Workshop on Saturday', created_at: '2026-12-02T09:00:00Z' });

    // learner's phone: a lesson, a unit test, a simulator attempt, and evidence with a photo
    const phone = memStore();
    phone.data.learners.push({ id: 'L1', name: 'Amani', createdAt: 1, simulated: false, remote: true });
    phone.data.learning.push({ id: 'L1|lesson|smaw-4/1-safety', learnerId: 'L1', kind: 'lesson', ref: 'smaw-4/1-safety', unitId: 'smaw-4', attempts: 1, at: 100, updatedAt: 100 });
    phone.data.learning.push({ id: 'L1|quiz|smaw-4', learnerId: 'L1', kind: 'quiz', ref: 'smaw-4', unitId: 'smaw-4', score: 20, max: 25, best: 80, attempts: 2, at: 200, updatedAt: 200 });
    phone.data.attempts.push({ id: 'A1', learnerId: 'L1', exerciseId: 'weld-tee', trade: 'welding', config: {}, inputKind: 'emulator', inputClass: 'hardware', simulated: true, deviceName: 'x', startedAt: 300, endedAt: 350, measures: new Array(2000).fill({}), result: { trade: 'welding', overall: 81, verdicts: ['good'], topFix: { key: 'fix.none' }, samples: new Array(500).fill(0) } as never, appVersion: 'x', schema: 2 });
    phone.data.logbook.push({ id: 'E1', learnerId: 'L1', unitId: 'smaw-4', practicalId: 'real-fillet', note: 'my fillet', photos: ['data:image/jpeg;base64,AA'], status: 'submitted', createdAt: 400, updatedAt: 400 });
    const learner = new Sync(srv.backendFor('L1'), phone, account('learner', 'L1', [{ id: 'C1', name: 'Welding A', programmeId: 'wel-4' }]));
    const r1 = await learner.run();
    expect(r1.pushed).toBe(4);
    expect(srv.tables.learning_records).toHaveLength(2);
    expect(srv.tables.attempt_summaries[0]).toMatchObject({ overall: 81, simulated: true });
    expect((srv.tables.attempt_summaries[0].result as Record<string, unknown>).samples).toBeUndefined(); // timelines stay on the phone
    expect(phone.data.kv.messages).toHaveLength(1);
    // nothing new: nothing pushed again
    expect((await learner.run()).pushed).toBe(0);

    // instructor's phone: pulls the class, learner, records, attempt and evidence
    const tablet = memStore();
    const teacher = new Sync(srv.backendFor('T'), tablet, account('instructor', 'T', []));
    await teacher.run();
    expect(teacher.account.classes).toEqual([{ id: 'C1', name: 'Welding A', programmeId: 'wel-4', joinCode: 'KAK123', instructorId: 'T' }]);
    expect(tablet.data.learners).toEqual([expect.objectContaining({ id: 'L1', name: 'Amani', remote: true, simulated: false })]);
    expect(tablet.data.learning.map((r) => r.id).sort()).toEqual(['L1|lesson|smaw-4/1-safety', 'L1|quiz|smaw-4']);
    expect(tablet.data.attempts[0]).toMatchObject({ id: 'A1', learnerId: 'L1', simulated: true, measures: [] });
    expect(tablet.data.logbook[0]).toMatchObject({ id: 'E1', status: 'submitted', photos: ['data:image/jpeg;base64,AA'] });

    // the instructor signs off on the tablet (as LogbookReview does), then syncs
    const e = tablet.data.logbook[0];
    Object.assign(e, { status: 'signed', instructorNote: 'Good leg length', signedBy: 'J. Teacher', signedAt: 5000, updatedAt: Date.now() });
    const r2 = await teacher.run();
    expect(r2.pushed).toBe(1);
    expect(srv.tables.logbook[0]).toMatchObject({ status: 'signed', signed_by: 'J. Teacher' });
    // the server's newer copy does not undo the local sign-off on the next pull
    await teacher.run();
    expect(tablet.data.logbook[0].status).toBe('signed');

    // back on the learner's phone: the sign-off arrives, the photo stays
    await learner.run();
    expect(phone.data.logbook[0]).toMatchObject({ status: 'signed', instructorNote: 'Good leg length', signedBy: 'J. Teacher', photos: ['data:image/jpeg;base64,AA'] });
    // a signed entry is never pushed back by the learner
    expect((await learner.run()).pushed).toBe(0);
  });

  it('pages through large tables', async () => {
    const srv = new FakeServer();
    srv.tables.classes.push({ id: 'C1', name: 'A', programme_id: 'p', join_code: 'X', instructor_id: 'T', created_at: '' });
    for (let i = 0; i < 1234; i++) srv.tables.learning_records.push({ user_id: 'L1', id: `L1|lesson|r${i}`, kind: 'lesson', ref: `r${i}`, attempts: 1, at: i, updated_at: i + 1 });
    const tablet = memStore();
    const s = new Sync(srv.backendFor('T'), tablet, account('instructor', 'T', []));
    await s.run();
    expect(tablet.data.learning).toHaveLength(1234);
    expect(s.account.marks.pull.learning).toBe(1234);
  });

  it('slimResult drops long arrays but keeps scores and nested summaries', () => {
    expect(slimResult({ overall: 70, verdicts: ['a'], params: { arc: { mean: 3, series: new Array(100).fill(1) } }, samples: new Array(61).fill(0) })).toEqual({ overall: 70, verdicts: ['a'], params: { arc: { mean: 3 } } });
  });
});

describe('REST client', () => {
  it('sends the publishable key, the session token, PostgREST filters and upsert headers; refreshes expired tokens', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fakeFetch = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      if (url.includes('grant_type=refresh_token')) return new Response(JSON.stringify({ access_token: 'new', refresh_token: 'r2', expires_in: 3600, user: { id: 'U' } }));
      return new Response('[]', { status: 200 });
    }) as typeof fetch;
    const c = new SupabaseRest('https://x.supabase.co/rest/v1/', 'sb_publishable_k', fakeFetch);
    expect(c.url).toBe('https://x.supabase.co');
    c.session = { access_token: 'old', refresh_token: 'r1', expires_at: Date.now() + 10_000, user: { id: 'U' } };
    await c.select('logbook', { user_id: 'eq.U', updated_at: 'gt.5' });
    expect(calls[0].url).toContain('/auth/v1/token?grant_type=refresh_token');
    expect(calls[1].url).toBe('https://x.supabase.co/rest/v1/logbook?select=*&user_id=eq.U&updated_at=gt.5');
    const h = calls[1].init.headers as Record<string, string>;
    expect(h.apikey).toBe('sb_publishable_k');
    expect(h.Authorization).toBe('Bearer new');
    await c.upsert('logbook', [{ id: 1 }], 'user_id,id');
    expect(calls[2].url).toBe('https://x.supabase.co/rest/v1/logbook?on_conflict=user_id%2Cid');
    expect((calls[2].init.headers as Record<string, string>).Prefer).toContain('merge-duplicates');
  });

  it('turns server errors into readable messages', async () => {
    const c = new SupabaseRest('https://x', 'k', (async () => new Response(JSON.stringify({ message: 'no class with this code', code: 'P0001' }), { status: 400 })) as typeof fetch);
    await expect(c.rpc('join_class', {})).rejects.toThrow('no class with this code');
  });
});
