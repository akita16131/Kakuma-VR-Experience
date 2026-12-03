import type { CoreFrame } from '../../src/protocol/assembler';
import { WELD_SCENARIOS, type GoldenScenario } from './scenarios';

/** torque and tester scenarios are added with their engines (stage 6) */
export const ALL_SCENARIOS: GoldenScenario[] = [...WELD_SCENARIOS];

export function runTradeScenario(s: GoldenScenario, _frames: CoreFrame[]): string[] {
  throw new Error(`no runner for ${s.trade}`);
}
