# Status

_All testing is against the software emulator. Nothing has been tested on real hardware (it has not been built yet)._

| Stage | State |
|---|---|
| 1. Build pack read; architecture and protocol docs | done |
| 2. Protocol library, emulator (firmware port + physics), sources, tests | done |
| 3. Welding engine, scoring, defects, golden sessions | done |
| 4. Screen 3D scene, live dashboard, cursor mode | in progress |
| 5–10 | not started |

**Key findings so far** (details in DECISIONS.md D10–D18): the PMW3901 resolves only ~5–8 mm of
travel per count at welding height, so travel speed is a 3–6 s estimate (±10 % in emulation); the
firmware's `side` sign comment is inverted; the firmware scales flow by vertical height (−29 % at 45°).
None of these need firmware changes; the app compensates.

Blocked: nothing. Firmware toolchain works (DECISIONS D7).
