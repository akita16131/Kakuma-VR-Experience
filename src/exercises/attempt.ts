/**
 * Runs one attempt of any exercise from any input: core-backed sources go through the trade's
 * interpreter, the cursor produces measures directly. Every measure is kept (the timeline is the
 * attempt: engines are pure folds, so reports, replay and reload-recovery re-run it).
 */
import type { TrainerInput } from '../input/types';
import type { AppCalibration, BaseResult, ExerciseDefinition, ExerciseEngine } from './types';

/** A source that produces trade measures directly (cursor / touch). */
export interface MeasureSource<M> {
  readonly kind: 'pointer';
  readonly inputClass: 'cursor';
  readonly simulated: false;
  onMeasure(cb: (m: M) => void): () => void;
  start(): void;
  stop(): void;
  /** on-screen procedure actions (tester) */
  act?(action: string): void;
  /** commands the engine sends (the cursor emulates the core's response, e.g. the torque click) */
  send?(cmd: import('../protocol/packets').Command): void;
}

/** An interpreter function that can also take on-screen actions into the measure stream. */
export type Interp<M> = ((f: import('../protocol/assembler').CoreFrame) => M | null) & { act?: (a: string) => void };

export type AttemptInput<M> = { core: TrainerInput } | { pointer: MeasureSource<M> };

export interface AttemptMeta {
  inputKind: TrainerInput['kind'] | 'pointer';
  inputClass: 'hardware' | 'cursor';
  simulated: boolean;
  deviceName: string;
}

export class AttemptRunner<C, M, L, R extends BaseResult> {
  engine: ExerciseEngine<M, L, R>;
  measures: M[] = [];
  result: R | null = null;
  state: 'idle' | 'live' | 'done' = 'idle';
  meta: AttemptMeta;
  startedAt = 0;
  private unsub: (() => void) | null = null;
  private listeners = new Set<() => void>();
  private interp: Interp<M> | null = null;

  constructor(
    public def: ExerciseDefinition<C, M, L, R>,
    public cfg: C,
    public input: AttemptInput<M>,
    cal: AppCalibration = {},
    /** measures recovered after a reload: replayed into the engine before going live */
    recovered: M[] = [],
  ) {
    this.engine = def.createEngine(cfg);
    if ('core' in input) {
      this.interp = def.createInterpreter(cfg, cal);
      this.meta = { inputKind: input.core.kind, inputClass: 'hardware', simulated: input.core.simulated, deviceName: input.core.deviceName };
    } else {
      this.meta = { inputKind: 'pointer', inputClass: 'cursor', simulated: false, deviceName: '' };
    }
    for (const m of recovered) this.ingest(m);
  }

  private ingest(m: M) {
    this.measures.push(m);
    this.engine.push(m);
    const cmds = this.engine.commands?.() ?? [];
    if (cmds.length && 'core' in this.input) for (const c of cmds) void this.input.core.send(c);
    else if (cmds.length && 'pointer' in this.input) for (const c of cmds) this.input.pointer.send?.(c);
  }

  /** an on-screen action (e.g. "isolated and locked off"), recorded in the timeline */
  action(a: string) {
    if ('core' in this.input) this.interp?.act?.(a);
    else this.input.pointer.act?.(a);
  }

  async start() {
    this.state = 'live';
    this.startedAt = Date.now();
    if ('core' in this.input) {
      const core = this.input.core;
      for (const c of this.def.startCommands?.(this.cfg) ?? []) await core.send(c);
      this.unsub = core.onFrame((f) => {
        if (this.state !== 'live') return;
        const m = this.interp!(f);
        if (m) {
          this.ingest(m);
          this.emit();
        }
      });
    } else {
      const p = this.input.pointer;
      for (const c of this.def.startCommands?.(this.cfg) ?? []) p.send?.(c);
      this.unsub = p.onMeasure((m) => {
        if (this.state !== 'live') return;
        this.ingest(m);
        this.emit();
      });
      p.start();
    }
  }

  onUpdate(cb: () => void) {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }
  private emit() {
    this.listeners.forEach((cb) => cb());
  }

  live(): L | null {
    return this.measures.length ? this.engine.live() : null;
  }

  stop(): R {
    if (this.state === 'done' && this.result) return this.result;
    this.unsub?.();
    this.unsub = null;
    if ('pointer' in this.input) this.input.pointer.stop();
    this.state = 'done';
    this.result = this.engine.finish();
    this.emit();
    return this.result;
  }
}

/** Re-run a recorded timeline up to time t (ms) and return the engine (for scrubbing and replay). */
export function replayTo<C, M extends { t: number }, L, R extends BaseResult>(def: ExerciseDefinition<C, M, L, R>, cfg: C, measures: M[], t = Infinity) {
  const eng = def.createEngine(cfg);
  for (const m of measures) {
    if (m.t > t) break;
    eng.push(m);
  }
  return eng;
}
