import type { TradeUi } from './types';
import { WELDING_UI } from './welding';
import { TORQUE_UI } from './torque';
import { TESTER_UI } from './tester';
import type { TradeId } from '../../exercises/types';

/* eslint-disable @typescript-eslint/no-explicit-any */
const UIS: Partial<Record<TradeId, TradeUi<any, any, any, any>>> = { welding: WELDING_UI, torque: TORQUE_UI, tester: TESTER_UI };
/* eslint-enable @typescript-eslint/no-explicit-any */

export function registerTradeUi(trade: TradeId, ui: (typeof UIS)[TradeId]) {
  UIS[trade] = ui;
}
export function tradeUi(trade: TradeId) {
  const u = UIS[trade];
  if (!u) throw new Error('no UI for trade ' + trade);
  return u;
}
