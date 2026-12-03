import type { FunctionComponent } from 'preact';
import type { AttemptRunner, MeasureSource } from '../../exercises/attempt';
import type { BaseResult } from '../../exercises/types';
import type { AttemptRecord } from '../../store/types';

/** UI half of a trade plug-in (the domain half is an ExerciseDefinition). */
export interface TradeUi<C, M, L, R extends BaseResult> {
  Setup: FunctionComponent<{ cfg: C; setCfg: (c: C) => void }>;
  Live: FunctionComponent<{ runner: AttemptRunner<C, M, L, R>; cfg: C }>;
  Report: FunctionComponent<{ attempt: AttemptRecord; cfg: C; result: R }>;
  createPointer?: (cfg: C) => MeasureSource<M>;
  /** adjust the config for a cursor attempt (e.g. welding strikes with the button, not by touch) */
  forCursor?: (cfg: C) => C;
  /** config → JSON for storage, and back (re-attaching current standards) */
  serialise: (cfg: C) => unknown;
  revive: (raw: unknown) => C;
  /** one-line result summary for lists and CSV */
  summary: (r: R) => string;
  /** headset mode: the scene and a per-update hook returning the HUD line */
  immersive?: (cfg: C) => Immersive<C, M, L, R>;
}

export interface Immersive<C, M, L, R extends BaseResult> {
  content: import('../../scene/host').SceneContent;
  update(runner: AttemptRunner<C, M, L, R>): { hud: string; tone: 'ok' | 'act' | 'stop'; lit?: boolean };
}
