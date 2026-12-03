/**
 * Golden sessions: scripted emulator sessions whose raw bytes are committed as fixtures
 * (tests/golden/fixtures/*.kkr.gz). The test replays the bytes through the real parser,
 * interpreter and engine and checks the verdicts, so a change anywhere downstream of the radio
 * that alters a verdict fails the build. Re-record with: RECORD_GOLDEN=1 npx vitest run tests/golden
 */
import { WeldPilot, weldProfile, type WeldProfile } from '../../src/emulator/pilots';
import type { Pilot } from '../../src/emulator/types';
import { WELDING_STANDARDS } from '../../src/domain/welding/standards';
import { defaultSetup, makeWeldConfig, type WeldConfig } from '../../src/domain/welding/config';
import type { MachineSetup } from '../../src/domain/welding/arc';

export interface GoldenScenario {
  name: string;
  trade: 'welding' | 'torque' | 'tester';
  seed: number;
  pilot: () => Pilot;
  /** verdicts that must be present */
  expect: string[];
  /** verdicts that must be absent */
  absent?: string[];
  weldCfg?: () => WeldConfig;
  extra?: Record<string, unknown>;
}

const weld = (name: string, over: Partial<WeldProfile>, expectV: string[], absent: string[] = [], setup: MachineSetup = defaultSetup()): GoldenScenario => ({
  name,
  trade: 'welding',
  seed: 31,
  pilot: () => new WeldPilot(weldProfile(WELDING_STANDARDS, setup, over)),
  expect: expectV,
  absent,
  weldCfg: () => makeWeldConfig({ setup, joint: over.joint ?? 'fillet' }),
});

export const WELD_SCENARIOS: GoldenScenario[] = [
  weld('weld-good', {}, ['good'], ['tooFast', 'arcTooLong', 'wrongAngle', 'arcBreaks']),
  weld('weld-too-fast', { speed: 6.8 }, ['tooFast'], ['good']),
  weld('weld-arc-too-long', { arcLen: 5.6 }, ['arcTooLong'], ['good'], { electrode: 'E6013', diameter: '3.2', currentA: 115, polarity: 'AC', dryStorage: true }),
  weld('weld-wrong-angle', { work: 31, travel: -8 }, ['wrongAngle'], ['good']),
  weld('weld-arc-breaks', { breaks: [{ atX: 90, durS: 1.2 }, { atX: 130, durS: 1.2 }] }, ['arcBreaks'], ['good']),
  weld('weld-strike-outside', { strikeLat: 30 }, ['strikeOutside']),
];
