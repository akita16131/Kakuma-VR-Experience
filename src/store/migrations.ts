/**
 * Backup / database migrations. Pure functions, unit-tested. A backup from any earlier schema is
 * walked forward one version at a time, then normalised (missing fields get safe defaults, so a
 * hand-edited or partly corrupted file still restores what it can). Files from a NEWER app are
 * refused rather than guessed at.
 */
import { SCHEMA, type AttemptRecord, type BackupFile, type Learner, type LearningRecord, type LogbookEntry } from './types';

export type Migration = (data: Record<string, unknown>) => Record<string, unknown>;

/** MIGRATIONS[n] upgrades schema n to n + 1. */
export const MIGRATIONS: Record<number, Migration> = {
  // 1 → 2: the curriculum adds learning records and the practical logbook (empty in a v1 file)
  1: (d) => ({ ...d, learning: [], logbook: [] }),
};

export class BackupError extends Error {}

export function migrateBackup(raw: unknown, migrations: Record<number, Migration> = MIGRATIONS, target = SCHEMA): BackupFile {
  if (!raw || typeof raw !== 'object') throw new BackupError('backup.notObject');
  let d = { ...(raw as Record<string, unknown>) };
  if (d.format !== 'kakuma-trainer-backup') throw new BackupError('backup.wrongFormat');
  let v = typeof d.schema === 'number' ? d.schema : 1;
  if (v > target) throw new BackupError('backup.tooNew');
  while (v < target) {
    const m = migrations[v];
    if (!m) throw new BackupError(`backup.noMigration.${v}`);
    d = m(d);
    v++;
    d.schema = v;
  }
  return normalise(d);
}

const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const str = (x: unknown, def = '') => (typeof x === 'string' ? x : def);
const num = (x: unknown, def = 0) => (typeof x === 'number' && Number.isFinite(x) ? x : def);

export function normalise(d: Record<string, unknown>): BackupFile {
  const learners: Learner[] = arr(d.learners)
    .filter((l): l is Record<string, unknown> => !!l && typeof l === 'object' && typeof (l as Record<string, unknown>).id === 'string')
    .map((l) => ({ id: str(l.id), name: str(l.name, str(l.id)), createdAt: num(l.createdAt, Date.now()), simulated: !!l.simulated, archived: !!l.archived, ...(l.remote ? { remote: true } : {}) }));
  const ids = new Set(learners.map((l) => l.id));
  const attempts: AttemptRecord[] = arr(d.attempts)
    .filter((a): a is Record<string, unknown> => !!a && typeof a === 'object' && typeof (a as Record<string, unknown>).id === 'string')
    .map((a) => ({
      id: str(a.id),
      learnerId: str(a.learnerId),
      exerciseId: str(a.exerciseId),
      trade: (str(a.trade, 'welding') as AttemptRecord['trade']),
      config: a.config ?? null,
      inputKind: (str(a.inputKind, 'emulator') as AttemptRecord['inputKind']),
      inputClass: (a.inputClass === 'cursor' ? 'cursor' : 'hardware') as AttemptRecord['inputClass'],
      // anything not explicitly marked real is treated as simulated (honesty by default)
      simulated: a.simulated !== false,
      deviceName: str(a.deviceName),
      startedAt: num(a.startedAt),
      endedAt: typeof a.endedAt === 'number' ? a.endedAt : null,
      measures: arr(a.measures),
      result: (a.result as AttemptRecord['result']) ?? null,
      appVersion: str(a.appVersion),
      schema: SCHEMA,
    }))
    .filter((a) => ids.has(a.learnerId));
  return {
    format: 'kakuma-trainer-backup',
    schema: SCHEMA,
    appVersion: str(d.appVersion),
    exportedAt: str(d.exportedAt),
    containsSimulated: learners.some((l) => l.simulated) || attempts.some((a) => a.simulated),
    learners,
    attempts,
    assignments: arr(d.assignments) as BackupFile['assignments'],
    standards: arr(d.standards) as BackupFile['standards'],
    devices: arr(d.devices) as BackupFile['devices'],
    settings: arr(d.settings) as BackupFile['settings'],
    learning: arr(d.learning)
      .filter((r): r is Record<string, unknown> => !!r && typeof r === 'object' && typeof (r as Record<string, unknown>).learnerId === 'string' && ids.has(str((r as Record<string, unknown>).learnerId)))
      .map((r) => ({
        id: str(r.id, `${str(r.learnerId)}|${str(r.kind)}|${str(r.ref)}`),
        learnerId: str(r.learnerId),
        kind: (['lesson', 'quiz', 'exam'].includes(str(r.kind)) ? r.kind : 'lesson') as LearningRecord['kind'],
        ref: str(r.ref),
        unitId: typeof r.unitId === 'string' ? r.unitId : undefined,
        score: typeof r.score === 'number' ? r.score : undefined,
        max: typeof r.max === 'number' ? r.max : undefined,
        best: typeof r.best === 'number' ? r.best : undefined,
        attempts: num(r.attempts, 1),
        at: num(r.at),
        updatedAt: num(r.updatedAt, num(r.at)),
      })),
    logbook: arr(d.logbook)
      .filter((r): r is Record<string, unknown> => !!r && typeof r === 'object' && typeof (r as Record<string, unknown>).id === 'string' && ids.has(str((r as Record<string, unknown>).learnerId)))
      .map((r) => ({
        id: str(r.id),
        learnerId: str(r.learnerId),
        unitId: str(r.unitId),
        practicalId: str(r.practicalId),
        note: str(r.note),
        photos: arr(r.photos).filter((x): x is string => typeof x === 'string' && x.startsWith('data:image/')),
        status: (['submitted', 'signed', 'returned'].includes(str(r.status)) ? r.status : 'submitted') as LogbookEntry['status'],
        instructorNote: typeof r.instructorNote === 'string' ? r.instructorNote : undefined,
        signedBy: typeof r.signedBy === 'string' ? r.signedBy : undefined,
        signedAt: typeof r.signedAt === 'number' ? r.signedAt : undefined,
        createdAt: num(r.createdAt),
        updatedAt: num(r.updatedAt, num(r.createdAt)),
      })),
  };
}
