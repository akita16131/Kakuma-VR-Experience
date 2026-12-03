// Everything the Wi-Fi tests need from the app's own code, bundled by e2e/global-setup.ts
// (the app imports JSON the Vite way, which Node's ESM loader does not accept directly).
export { CoreSim } from './core-sim';
export { WeldPilot, weldProfile } from '../src/emulator/pilots';
export { WELDING_STANDARDS } from '../src/domain/welding/standards';
export { defaultSetup, makeWeldConfig } from '../src/domain/welding/config';
