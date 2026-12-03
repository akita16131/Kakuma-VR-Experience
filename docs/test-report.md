# Test report

> **Read this first.** Every result here comes from software: the app, the emulated core (a port of
> the build-pack firmware running on a sensor model) and the simulated core used by the Wi-Fi tests.
> **Nothing has been tested on hardware**, because the trainer has not been built. The first real
> core should be checked against [limitations.md](limitations.md) section 1 before any number here
> is trusted.

Run on 3 December 2026 in the build environment (Linux, Node 22, headless Chromium from Playwright
1.63, no GPU). Commands are in the [README](../README.md); CI runs the same ones.

## Summary

| Check | Result |
|---|---|
| Lint (ESLint), type check (TypeScript strict) | clean |
| Translation keys (`npm run i18n:check`) | all 548 keys present in English; sw, fr, ar 548/548, tuv 5/548 (draft) |
| Unit, property and golden tests (Vitest) | 106 passed, 0 failed (9 files) |
| End-to-end tests (Playwright, phone 412×915 and laptop 1366×768) | 37 passed, 0 failed, 5 skipped by design (tests that run at one size only) |
| Firmware compile, build-pack v1.0 | 1,167,761 B flash, 39,980 B static RAM |
| Firmware compile, with Wi-Fi | 1,638,085 B flash (52 % of the 3 MB app partition), 58,780 B static RAM |
| Web app size | 270 kB gzipped in total; 225 kB main chunk |
| Fits the core's LittleFS partition | yes: 269,476 B of gzipped files, at most 364,544 of 917,504 B with block rounding (40 %) |

## Unit, property and golden tests

106 tests in 9 files, all passing. Line coverage of the pure modules is **74 %** (statements 73 %,
functions 63 %, branches 65 %). By area (lines): protocol 99 to 100 %, welding domain 96 %, torque
92 %, isolation 84 %, scoring and geometry 100 %, emulator core and hardware model 94 to 96 %,
firmware port 88 %, store 87 to 100 % (CSV export 58 %), maths 70 to 82 %. Low: the emulator's
scripted learners (44 %; the golden tests replay their recorded bytes rather than run them), and
the attempt runner, pointer sources and i18n loader (0 %), which only the end-to-end tests run.

What they cover:

- **Protocol** (`tests/protocol/`): packet A and B against byte fixtures laid out from the
  firmware's `put16`/`put32` calls, including negative torque and the `clamp16` truncation;
  property-based round trips of both packets; splitting a 40-byte WebSocket message; every command
  as `CmdCb::onWrite` sees it, including missing argument bytes; resistor ladders and housing
  detection; the packet assembler's sequence-gap counting.
- **Emulator** (`tests/emulator/`): 50 Hz timing with jitter, 20-byte BLE chunks, B angles agreeing
  with A's quaternion, Madgwick tracking, laser dropouts and range, gyro calibration through the real
  `Z` command, housing hot-swap, low battery, link outage and reconnection, random loss, load-cell
  `T`/`C`/`Q`, and travel speed from flow over 8 emulated learners and cores.
- **Maths** (`tests/domain/maths.test.ts`): tilt ↔ quaternion property tests, the side-sign finding
  (D11), work angle, scoring monotonicity properties, burn-off against the ESAB data sheet, stand-off,
  travel odometry and calibration.
- **Engines**: the arc state machine (strike, stick, break, burn-off, rod end), cursor strikes,
  cause-traced defects (overlap from slow travel, slag and porosity from a push angle with E7018,
  polarity), the torque engine (passes, star order, over/under, scaling) and the isolation state
  machine (every skipped or misplaced step fails with its own reason; live circuit; tester that dies).
- **Diagnosis across learners** (`tests/domain/diagnosis.test.ts`): six faults × four emulated
  learners and cores; each must get its own verdict and fix every time (D32 to D35).
- **Golden sessions** (`tests/golden/`): committed byte recordings replayed through parser,
  interpreter and engine (15): weld good, too fast, arc too long, wrong angle, arc breaks, strike
  outside; torque good, over-torque, wrong order, jerky, torque + angle; isolation good, wrong
  order, skipped step, live circuit found.
- **Store** (`tests/store/`): SHA-256, HMAC and PBKDF2 against published test vectors; PIN hashing;
  migrations; IndexedDB save, export, wipe and restore; CSV labelling and formula-injection escaping;
  the competency checklist.

Coverage is measured over the pure TypeScript modules (`src/**/*.ts`); the Preact UI, scene and
platform code is exercised by the end-to-end tests instead, which do not measure coverage.

## End-to-end tests

| Test | Phone | Laptop |
|---|---|---|
| Home: honesty note, the four sources, all seven exercises | ✓ | ✓ |
| Welding: simulated good weld, report with causes, scrubbable replay (score ≥ 50) | ✓ | ✓ |
| Welding: simulated "arc too long" is diagnosed | (laptop only) | ✓ |
| Torque: simulated over-torque, report names the bolt and value | ✓ | ✓ |
| Isolation: simulated wrong order fails and says why | ✓ | ✓ |
| Cursor mode: a weld with the mouse, labelled CURSOR and scored | ✓ | ✓ |
| Headset: tap to start, both eyes rendered | ✓ | ✓ |
| Languages en, sw, fr, ar, tuv: `lang`/`dir` set, text changes, survives reload, RTL mirrors | ✓ | ✓ |
| Translation status page lists all five and marks drafts | ✓ | ✓ |
| Instructor: PIN, learners, CSV marks simulated rows, backup export, wipe, restore | ✓ | ✓ |
| Instructor: demo class, printable evidence report flagged SIMULATED, progress page | (laptop only) | ✓ |
| Device: raw values, OLED mirror, guided gyro calibration sends `Z` and the firmware calibrates | ✓ | ✓ |
| Wi-Fi build served by the core: gzip, auto-selects Wi-Fi, live values, command reaches the core | ✓ | ✓ |
| Wi-Fi build: a full weld scored over the WebSocket | ✓ | ✓ |
| Performance: frame time under 4× CPU throttle | ✓ | (phone only) |
| Accessibility: every control named, buttons ≥ 40 px, gauges state status in words | ✓ | (phone only) |
| Offline PWA: opens with no network after one visit, language chunk from cache | (laptop only) | ✓ |

The Wi-Fi tests run the ESP build exactly as the core would serve it: `e2e/core-sim.ts` serves the
gzipped files from `firmware/KakumaTrainerCore/data/` with the same headers as
`WifiTransport.cpp`, and streams the emulated firmware's packets over a real WebSocket; commands the
app sends are fed back into the emulated firmware (D29).

## Performance

Frame time while the simulated learner welds (screen mode, phone profile), with Chromium's CPU
throttled 4×, on **SwiftShader**, a software WebGL renderer running on the CPU. A phone's GPU has not
been measured; these figures are a pessimistic bound, not a phone measurement (D30).

| Quality | Median frame | 95th percentile | Median fps |
|---|---|---|---|
| Low | 16.7 ms | 33.4 ms | 60 |
| Medium | 33.4 ms | 83.3 ms | 30 |

(`docs/data/perf-e2e.json`; 295 frames each, while the arc is lit and the bead is growing.)

The 60 fps target is met at *low* quality under this load and not at *medium*. Rendering is on
demand (a frame is drawn only when something changed), the bead mesh is updated incrementally, and
textures are generated at run time, so a real phone GPU should do better; this needs checking on the
first real phones used at Kakuma.

## Screenshots

All are produced by the end-to-end tests (`docs/screenshots/<phone|laptop>-<name>.png`) and were
inspected. Data in them is SIMULATED.

| | Phone | Laptop |
|---|---|---|
| Home, first run (honesty note) | ![](screenshots/phone-home-first-run.png) | ![](screenshots/laptop-home-first-run.png) |
| Weld setup | ![](screenshots/phone-weld-setup.png) | ![](screenshots/laptop-weld-setup.png) |
| Welding, live gauges | ![](screenshots/phone-weld-live.png) | ![](screenshots/laptop-weld-live.png) |
| Weld report | ![](screenshots/phone-weld-report.png) | ![](screenshots/laptop-weld-report.png) |
| Replay | ![](screenshots/phone-weld-report-replay.png) | ![](screenshots/laptop-weld-report-replay.png) |
| Torque, live | ![](screenshots/phone-torque-live.png) | ![](screenshots/laptop-torque-live.png) |
| Torque report | ![](screenshots/phone-torque-report.png) | ![](screenshots/laptop-torque-report.png) |
| Isolation, live | ![](screenshots/phone-isolation-live.png) | ![](screenshots/laptop-isolation-live.png) |
| Isolation report | ![](screenshots/phone-isolation-report.png) | ![](screenshots/laptop-isolation-report.png) |
| Cursor weld | ![](screenshots/phone-cursor-live.png) | ![](screenshots/laptop-cursor-live.png) |
| Cursor report | ![](screenshots/phone-cursor-report.png) | ![](screenshots/laptop-cursor-report.png) |
| Headset (landscape) | ![](screenshots/phone-headset-live.png) | ![](screenshots/laptop-headset-live.png) |
| Arabic (RTL) | ![](screenshots/phone-weld-setup-ar.png) | ![](screenshots/laptop-weld-setup-ar.png) |
| Kiswahili | ![](screenshots/phone-home-sw.png) | ![](screenshots/laptop-home-sw.png) |
| Instructor: learners | ![](screenshots/phone-instructor-learners.png) | ![](screenshots/laptop-instructor-learners.png) |
| Instructor: class | ![](screenshots/phone-instructor-class.png) | ![](screenshots/laptop-instructor-class.png) |
| Device and calibration | ![](screenshots/phone-device.png) | ![](screenshots/laptop-device.png) |
| Served by the core, over Wi-Fi | ![](screenshots/phone-wifi-weld-report.png) | ![](screenshots/laptop-wifi-weld-report.png) |
| Translation status | ![](screenshots/phone-translations.png) | ![](screenshots/laptop-translations.png) |

Laptop only: [demo class](screenshots/laptop-instructor-demo-class.png),
[class comparison](screenshots/laptop-instructor-class-compare.png),
[evidence report](screenshots/laptop-evidence-report.png), [progress](screenshots/laptop-progress.png).

## What the screenshots found

Inspecting them was worth it; each of these was fixed and is recorded in DECISIONS.md:

- Arabic number ranges displayed reversed ("5.0–2.5") by the bidi algorithm (D28).
- The report's measurement table was cut off on a phone; it now scrolls inside its card.
- "You drifted −5.5 mm to one side": a signed value where a distance belongs.
- The emulator's *good* welder sometimes scored "arc too short" (touch-off taken from one noisy
  sample; the emulated arc started on contact rather than lift: D32).
- The *arc too long* welder was told not to weave (flow-count dither read as weave: D33) and its arc
  was measured 2.6 mm short (a false break from filter overshoot: D34).

## Not tested

- Anything on real hardware: sensors, radio, battery, the housings, the phone viewer.
- Web Bluetooth with a radio (no adapter in the test environment; the BLE source is tested with the
  emulator's byte stream).
- Safari and iPhone (Playwright's WebKit was not used; the app's iPhone-specific behaviour, such as
  the full-screen note, is code-reviewed only).
- Motion-sensor head tracking (needs a device).
- Translation quality (needs native speakers).
