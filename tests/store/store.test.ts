import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { hashPin, hmacSha256, pbkdf2Sha256, sha256, toHex, verifyPin } from '../../src/store/crypto';
import { BackupError, migrateBackup, normalise } from '../../src/store/migrations';
import { db, exportBackup, importBackup, resetDbCache } from '../../src/store/db';
import { attemptsCsv, csvCell } from '../../src/store/export';
import { evaluateCompetencies } from '../../src/exercises/competencies';
import type { AttemptRecord, Learner } from '../../src/store/types';

const enc = (s: string) => new TextEncoder().encode(s);

describe('SHA-256 / HMAC / PBKDF2 (published test vectors)', () => {
  it('SHA-256 (FIPS 180-2)', () => {
    expect(toHex(sha256(enc('abc')))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(toHex(sha256(enc('')))).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(toHex(sha256(enc('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')))).toBe('248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1');
  });
  it('HMAC-SHA-256 (RFC 4231 test case 2)', () => {
    expect(toHex(hmacSha256(enc('Jefe'), enc('what do ya want for nothing?')))).toBe('5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843');
  });
  it('PBKDF2-HMAC-SHA-256 (RFC 7914 §11 vector 1)', () => {
    expect(toHex(pbkdf2Sha256(enc('passwd'), enc('salt'), 1, 64))).toBe(
      '55ac046e56e3089fec1691c22544b605f94185216dde0465e68b9d57c20dacbc49ca9cccf179b645991664b39d77ef317c71b845b1e30bd509112041d3a19783',
    );
  });
  it('PIN hash verifies the right PIN only, with a random salt', () => {
    const h = hashPin('2468', 200);
    expect(verifyPin('2468', h)).toBe(true);
    expect(verifyPin('2469', h)).toBe(false);
    expect(hashPin('2468', 200).salt).not.toBe(h.salt);
    expect(JSON.stringify(h)).not.toContain('2468');
  });
});

const learner = (id: string, sim = false): Learner => ({ id, name: 'L ' + id, createdAt: 1, simulated: sim });
const attempt = (id: string, learnerId: string, over: Partial<AttemptRecord> = {}): AttemptRecord => ({
  id,
  learnerId,
  exerciseId: 'weld-tee',
  trade: 'welding',
  config: {},
  inputKind: 'ble',
  inputClass: 'hardware',
  simulated: false,
  deviceName: 'KAKUMA-CORE-1A2B',
  startedAt: 1_700_000_000_000,
  endedAt: 1_700_000_060_000,
  measures: [{ t: 0 }],
  result: { trade: 'welding', overall: 80, verdicts: ['good'], topFix: { key: 'fix.none' } },
  appVersion: '0.1.0',
  schema: 1,
  ...over,
});

describe('migrations', () => {
  const file = { format: 'kakuma-trainer-backup', schema: 1, learners: [learner('a')], attempts: [attempt('x', 'a')], assignments: [], standards: [], devices: [], settings: [] };
  it('current schema passes through unchanged', () => {
    const b = migrateBackup(file);
    expect(b.learners).toEqual([{ ...learner('a'), archived: false }]);
    expect(b.attempts[0].id).toBe('x');
  });
  it('refuses other files and newer schemas', () => {
    expect(() => migrateBackup({ format: 'zip' })).toThrow(BackupError);
    expect(() => migrateBackup({ ...file, schema: 99 })).toThrowError('backup.tooNew');
    expect(() => migrateBackup(null)).toThrow(BackupError);
  });
  it('walks a chain of migrations one version at a time', () => {
    const chain = {
      1: (d: Record<string, unknown>) => ({ ...d, learners: (d.learners as Learner[]).map((l) => ({ ...l, name: l.name.toUpperCase() })) }),
      2: (d: Record<string, unknown>) => ({ ...d, note: 'v3' }),
    };
    const b = migrateBackup(file, chain, 3);
    expect(b.learners[0].name).toBe('L A');
    expect(() => migrateBackup(file, { 1: chain[1] }, 3)).toThrowError('backup.noMigration.2');
  });
  it('normalise repairs partial records and treats unmarked attempts as simulated (honest default)', () => {
    const b = normalise({ learners: [{ id: 'a' }, { name: 'no id' }], attempts: [{ id: 'q', learnerId: 'a' }, { id: 'orphan', learnerId: 'zz' }] });
    expect(b.learners).toHaveLength(1);
    expect(b.learners[0].name).toBe('a');
    expect(b.attempts).toHaveLength(1);
    expect(b.attempts[0].simulated).toBe(true);
    expect(b.containsSimulated).toBe(true);
  });
});

describe('IndexedDB store, backup and restore', () => {
  const wipe = async () => {
    await resetDbCache();
    await new Promise((r) => {
      const q = indexedDB.deleteDatabase('kakuma-trainer');
      q.onsuccess = q.onerror = q.onblocked = r;
    });
  };
  beforeEach(wipe);
  it('saves, exports, wipes and restores everything as one file', async () => {
    await db.saveLearner(learner('a'));
    await db.saveLearner(learner('s', true));
    await db.saveAttempt(attempt('x', 'a'));
    await db.saveAttempt(attempt('y', 's', { simulated: true, inputKind: 'emulator' }));
    await db.saveSetting('pinHash', hashPin('1234', 100));
    await db.saveActive({ exerciseId: 'weld-tee', learnerId: 'a', config: {}, meta: { inputKind: 'ble', inputClass: 'hardware', simulated: false, deviceName: '' }, startedAt: 1, measures: [{ t: 1 }, { t: 2 }] });
    expect((await db.active())!.measures).toHaveLength(2);
    const b = await exportBackup('0.1.0');
    expect(b.containsSimulated).toBe(true);
    const text = JSON.stringify(b);
    // wipe and restore on a "new device"
    await wipe();
    expect(await db.learners()).toHaveLength(0);
    const r = await importBackup(JSON.parse(text), 'replace');
    expect(r).toEqual({ learners: 2, attempts: 2 });
    expect((await db.attempt('y'))!.simulated).toBe(true);
    expect(verifyPin('1234', await db.setting('pinHash', null as never))).toBe(true);
    await db.deleteLearner('a');
    expect(await db.attempt('x')).toBeUndefined();
  });
});

describe('CSV export', () => {
  it('labels simulated and cursor rows and escapes cells (including formula injection)', () => {
    const csv = attemptsCsv([attempt('x', 'a'), attempt('y', 'a', { simulated: true, inputClass: 'cursor' })], [learner('a')], { exerciseTitle: () => 'T, joint', summary: () => '=SUM(1)' });
    const lines = csv.trim().split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[0].startsWith('learner,learner_simulated,exercise')).toBe(true);
    expect(lines[1]).toContain('"T, joint"');
    expect(lines[1]).toContain(',real,');
    expect(lines[2]).toContain('SIMULATED');
    expect(lines[2]).toContain(',cursor,');
    expect(lines[2]).toContain('software emulator (no hardware)'); // simulated wins over cursor: the more conservative label
    expect(lines[2]).toContain(`"'=SUM(1)"`);
    expect(csvCell('a"b')).toBe('"a""b"');
  });
});

describe('competency checklist', () => {
  const skills = () => ['weld.arcLength', 'weld.travel', 'weld.setup'];
  it('needs a good-enough hardware attempt; cursor counts only for procedure skills; simulated is flagged', () => {
    const atts = [
      attempt('c', 'a', { inputClass: 'cursor', result: { trade: 'welding', overall: 95, verdicts: ['good'], topFix: { key: '' } } }),
      attempt('s', 'a', { simulated: true, result: { trade: 'welding', overall: 90, verdicts: ['tooFast'], topFix: { key: '' } } }),
    ];
    const r = evaluateCompetencies(atts, skills);
    const by = Object.fromEntries(r.map((x) => [x.comp.id, x]));
    expect(by['weld.setup'].met).toBe(true); // cursor OK for setup
    expect(by['weld.arcLength'].met).toBe(true); // simulated hardware attempt, no blocker
    expect(by['weld.arcLength'].simulatedOnly).toBe(true);
    expect(by['weld.travel'].met).toBe(false); // blocked by tooFast; cursor does not count
  });
});
