import { createStore } from './store';
import type { TrainerInput, ConnState } from '../input/types';
import { BleSource, EmulatorSource, WebSocketSource } from '../input/sources';
import { IdlePilot } from '../emulator/pilots';
import { Housing } from '../protocol/packets';
import type { CoreFrame, LinkStats } from '../protocol/assembler';
import type { LangCode } from '../i18n';
import type { Quality } from '../scene/host';
import { db } from '../store/db';
import type { AppCalibration } from '../exercises/types';
import type { Learner } from '../store/types';

export type SourceChoice = 'ble' | 'websocket' | 'emulator' | 'cursor';
export type Theme = 'sun' | 'workshop';
export type DisplayMode = 'screen' | 'headset';

export interface Settings {
  lang: LangCode;
  theme: Theme;
  quality: Quality;
  displayMode: DisplayMode;
  debug: boolean;
  ipd: 60 | 64 | 68;
  distortion: number;
  lens: 'passive' | 'auto';
  sound: boolean;
  headTracking: boolean;
  /** has the user dismissed the first-run honesty note */
  seenIntro: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  lang: 'en',
  theme: 'sun',
  quality: 'medium',
  displayMode: 'screen',
  debug: false,
  ipd: 64,
  distortion: 0.22,
  lens: 'auto',
  sound: true,
  headTracking: false,
  seenIntro: false,
};

export interface AppState {
  settings: Settings;
  sourceChoice: SourceChoice;
  source: TrainerInput | null;
  conn: ConnState;
  connDetail: string;
  frame: CoreFrame | null;
  stats: LinkStats | null;
  learnerId: string | null;
  learners: Learner[];
  cal: AppCalibration;
  hasActive: boolean;
}

export const app = createStore<AppState>({
  settings: DEFAULT_SETTINGS,
  sourceChoice: WebSocketSource.servedByCore() ? 'websocket' : 'emulator',
  source: null,
  conn: 'idle',
  connDetail: '',
  frame: null,
  stats: null,
  learnerId: null,
  learners: [],
  cal: {},
  hasActive: false,
});

let frameUnsub: (() => void) | null = null;
let statusUnsub: (() => void) | null = null;
let lastFramePush = 0;

export async function saveSettings(patch: Partial<Settings>) {
  const s = { ...app.get().settings, ...patch };
  app.set({ settings: s });
  await db.saveSetting('settings', s);
}

/** Connect to the chosen source. The emulator boots with an idle core in the welding housing. */
export async function connect(choice: SourceChoice) {
  await disconnect();
  app.set({ sourceChoice: choice });
  if (choice === 'cursor') {
    app.set({ conn: 'connected', connDetail: 'cursor' });
    return;
  }
  const src: TrainerInput =
    choice === 'ble' ? new BleSource() : choice === 'websocket' ? new WebSocketSource() : new EmulatorSource(new IdlePilot([{ atMs: 0, housing: Housing.Weld }], 'tcoupon', false));
  statusUnsub = src.onStatus((s) => app.set({ conn: s.state, connDetail: s.detail ?? '' }));
  frameUnsub = src.onFrame((f) => {
    const now = performance.now();
    if (now - lastFramePush > 100) {
      lastFramePush = now;
      app.set({ frame: f, stats: src.stats() });
    }
  });
  app.set({ source: src });
  await src.connect();
  if (src.status === 'connected') await loadCalibration(src.deviceName);
}

export async function disconnect() {
  frameUnsub?.();
  statusUnsub?.();
  frameUnsub = statusUnsub = null;
  const s = app.get().source;
  if (s) await s.disconnect();
  app.set({ source: null, conn: 'idle', frame: null, stats: null });
}

export async function loadCalibration(deviceName: string) {
  const d = await db.device(deviceName);
  app.set({ cal: d?.cal ?? {} });
}

export async function saveCalibration(cal: AppCalibration) {
  const name = app.get().source?.deviceName ?? 'unknown';
  app.set({ cal });
  await db.saveDevice({ name, cal, updatedAt: Date.now() });
}

export async function refreshLearners() {
  const learners = (await db.learners()).filter((l) => !l.archived).sort((a, b) => a.name.localeCompare(b.name));
  let learnerId = app.get().learnerId;
  if (!learnerId || !learners.some((l) => l.id === learnerId)) learnerId = learners[0]?.id ?? null;
  app.set({ learners, learnerId });
}

export function isEmulator(): EmulatorSource | null {
  const s = app.get().source;
  return s && s.kind === 'emulator' ? (s as EmulatorSource) : null;
}
