/** CSV export (pure, tested). Simulated and cursor attempts are labelled in their own columns. */
import type { AttemptRecord, Learner } from './types';

export function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n\r]/.test(s) || /^[=+\-@]/.test(s) ? '"' + (/^[=+\-@]/.test(s) ? "'" : '') + s.replace(/"/g, '""') + '"' : s;
}

export interface CsvOptions {
  exerciseTitle: (id: string) => string;
  summary: (a: AttemptRecord) => string;
}

export function attemptsCsv(attempts: AttemptRecord[], learners: Learner[], o: CsvOptions): string {
  const byId = new Map(learners.map((l) => [l.id, l]));
  const paramKeys = new Set<string>();
  for (const a of attempts) {
    const p = (a.result as { params?: Record<string, unknown> } | null)?.params;
    if (p) for (const k of Object.keys(p)) paramKeys.add(k);
  }
  const pk = [...paramKeys];
  const head = ['learner', 'learner_simulated', 'exercise', 'started', 'input', 'input_class', 'simulated', 'device', 'overall', ...pk.map((k) => `score_${k}`), ...pk.map((k) => `in_range_pct_${k}`), 'verdicts', 'top_fix', 'summary', 'attempt_id', 'tested_on'];
  const rows = [head.join(',')];
  for (const a of attempts.sort((x, y) => x.startedAt - y.startedAt)) {
    const l = byId.get(a.learnerId);
    const r = a.result as ({ overall: number; verdicts: string[]; topFix: { key: string }; params?: Record<string, { score: number; inRangePct: number }> } | null);
    rows.push(
      [
        l?.name ?? a.learnerId,
        l?.simulated ? 'yes' : 'no',
        o.exerciseTitle(a.exerciseId),
        new Date(a.startedAt).toISOString(),
        a.inputKind,
        a.inputClass,
        a.simulated ? 'SIMULATED' : 'real',
        a.deviceName,
        r ? Math.round(r.overall) : '',
        ...pk.map((k) => (r?.params?.[k] ? Math.round(r.params[k].score) : '')),
        ...pk.map((k) => (r?.params?.[k] ? Math.round(r.params[k].inRangePct) : '')),
        r?.verdicts.join(' ') ?? '',
        r?.topFix.key ?? '',
        o.summary(a),
        a.id,
        a.simulated ? 'software emulator (no hardware)' : a.inputClass === 'cursor' ? 'cursor mode (no hardware)' : 'trainer hardware',
      ]
        .map(csvCell)
        .join(','),
    );
  }
  return rows.join('\r\n') + '\r\n';
}

export function download(name: string, data: string | Blob, type = 'text/plain') {
  const blob = typeof data === 'string' ? new Blob([data], { type }) : data;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 1000);
}
