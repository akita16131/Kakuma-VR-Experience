# Architecture

One codebase (TypeScript, Vite, three.js, Preact for the UI shell), no backend, no accounts, no
runtime network calls except to the trainer core itself. The same `vite build` output is shipped
three ways:

1. **PWA over HTTPS** (GitHub Pages): installable, cached by a small service worker, connects to
   the core over Web Bluetooth (Chrome/Edge on Android, desktop Chrome/Edge).
2. **Served by the core** over its own Wi-Fi access point at `http://192.168.4.1/`: the build is
   gzipped into the core's LittleFS partition and talks to the core over a WebSocket. Works on any
   phone browser including iPhone Safari (with the secure-context limits listed in the user guide).
3. **Standalone**: any laptop or tablet, no hardware. The emulator or cursor mode stands in for the core.

Every path from bytes to scores is exercised by tests through the emulator, so the real hardware is
the only untested link (see `docs/test-report.md`).

```
                    ┌──────────── one protocol: 20-byte packets 0xA1 / 0xB2, 1-letter commands ───────────┐
 Real core ──BLE──▶ BleSource ─┐                                                                         │
 Real core ──WS───▶ WebSocketSource ─┤                                                                    │
 EmulatorSource (firmware model + physics + sensor noise) ─┤ bytes ─▶ PacketAssembler ─▶ CoreFrame ─┐    │
 ReplaySource (recorded bytes) ─┘                                                                  │     │
                                                                                                   ▼     │
                                              Trade interpreter (welding / torque / tester): CoreFrame ─▶ Measure
 PointerSource (mouse, touch) ─────────────────────────────────────────────────────────────────────▶ Measure
                                                                                                   │
                                                          ExerciseEngine (pure, deterministic) ◀───┘
                                                               │ live snapshot (gauges, prompts, bead)
                                                               │ result (scores, defects with causes, verdicts)
                                                               ▼
                                     UI (dashboard, 3D scene, report, replay)  ─▶  IndexedDB (attempts, learners)
```

## 1. One protocol, two transports

`src/protocol/packets.ts` is the only place that knows the byte layout (documented in
`docs/protocol.md`, transcribed from the firmware). It decodes and encodes both packets and all
commands. `src/protocol/assembler.ts` takes arbitrary byte chunks (20-byte BLE notifications or
40-byte WebSocket messages), pairs A and B by sequence number into a `CoreFrame`, and counts lost
packets from sequence gaps.

The firmware keeps Bluetooth exactly as in the build pack and adds, in `firmware/`, a Wi-Fi access
point, a small HTTP server for the gzipped app in LittleFS and a WebSocket at `/ws` that carries the
same packets (A and B back to back, 40 bytes per message) and accepts the same command bytes.

## 2. The `TrainerInput` interface

```ts
interface TrainerInput {
  readonly kind: 'ble' | 'websocket' | 'emulator' | 'pointer' | 'replay';
  readonly inputClass: 'hardware' | 'cursor';   // cursor scores are kept separate
  readonly simulated: boolean;                   // emulator and demo data are labelled "simulated"
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  send(cmd: Command): Promise<void>;             // same command set on every transport
  onFrame(cb): Unsubscribe;                      // CoreFrame stream (core-backed sources)
  onMeasure(cb): Unsubscribe;                    // Measure stream (pointer source)
  onStatus(cb): Unsubscribe;                     // connecting / connected / lost / reconnecting
}
```

Core-backed sources (BLE, WebSocket, emulator, byte replay) emit `CoreFrame`s. A per-trade
**interpreter** turns frames into a trade `Measure` (welding: work and travel angle, stand-off,
travel speed and position from raw optical-flow counts; torque: N·m, turn angle, bolt, click;
tester: probe contacts and TEST button). `PointerSource` produces `Measure`s directly, which is why
cursor mode can share the scoring engine without pretending to produce sensor data.

## 3. The emulator

`src/emulator/` is a port of the firmware's `loop()` and `handleCommand()` (same Madgwick filter,
same 200/100/50/2 Hz schedule driven by a simulated `micros()`, same flow compensation and EMA,
same HX711 maths, same ladder thresholds, same `clamp16` truncation), fed by a physical model of
the station (T-coupon, plate, wheel hub, terminal desk, from the build-pack CAD) and of the sensors
(gyro noise and bias random walk, accelerometer noise, VL53L1X noise and dropouts, PMW3901
quantisation and loss over shiny areas, HX711 10 Hz output and noise, ADC noise on the ladders,
battery discharge). A **pilot** moves the virtual tool: scripted skill profiles for demos and golden
tests, or the learner's own pointer input. The link layer adds 50 Hz jitter, packet loss,
disconnection and reconnection. Output is the real 20-byte packets.

## 4. Exercise framework

```ts
interface ExerciseDefinition<Config, M, Live, Result> {
  id; trade; housing; station; titleKey; icon;
  defaultConfig(standards): Config;
  interpreter(config, calibration): (frame: CoreFrame) => M | null;
  createEngine(config, opts): ExerciseEngine<M, Live, Result>;
}
interface ExerciseEngine<M, Live, Result> {
  push(m: M): void;      // pure, deterministic: state = fold(push, measures)
  live(): Live;          // gauges, target bands, prompt, bead so far
  finish(): Result;      // scores, defects with cause and moment, verdicts, top fix
}
```

Trades are plug-ins registered in `src/exercises/registry.ts`: welding (T-fillet, bead on plate),
torque (two-pass star pattern, torque plus angle), tester (safe isolation, lighting circuit
variant). A fourth trade adds a definition, an interpreter, an engine and its UI panels; the
attempt runner, persistence, replay, reports and progress are generic.

Because engines are pure folds over measures, three things come for free: **replay** (re-run the
recorded measures to any time `t` to scrub the report), **reload survival** (the in-progress
attempt's measures are written to IndexedDB every second and replayed on reload), and **golden
tests** (recorded emulator byte sessions are replayed through parser, interpreter and engine).

## 5. Data model (IndexedDB, `src/store/`)

| Store | Key | Contents |
|---|---|---|
| `learners` | id | display name or ID only, `simulated` flag for demo learners, created date |
| `attempts` | id | learner, exercise id, config snapshot, input kind and class, `simulated`, start/end, columnar measure timeline, result |
| `assignments` | id | exercise id, learner ids or "all", tolerance overrides |
| `standards` | trade | instructor-edited copies of the cited target ranges |
| `devices` | device name | app-side calibration (flow axis, flow scale, touch-off distance) |
| `settings` | key | language, display mode, quality, theme, instructor PIN hash (PBKDF2-HMAC-SHA-256, pure JS so it also works on `http://192.168.4.1`) |
| `active` | 'current' | the attempt in progress (survives reloads) |

Schema changes go through `src/store/migrations.ts` (pure functions, unit-tested), also used when
a backup file from an older version is restored.

## 6. Display

`src/scene/` builds three small procedural scenes (no texture files): welding booth with coupon,
electrode holder, virtual rod, bead mesh, arc light and spatter; wheel hub with five bolts and a
wrench; terminal desk with probes. Screen mode uses an orbit camera. Headset mode renders
side-by-side with a fixed-IPD stereo camera and a barrel-distortion pass, with optional head
tracking from the phone's motion sensors (never tool tracking: the tool always comes from the core).

## 7. Languages

Every visible string is a key in `src/i18n/locales/en.json`; `t(key, vars)` falls back to English,
then to the key. The other languages are separate chunks loaded when chosen, so a learner who
never switches language never downloads them. Each locale file carries `_meta` (direction,
`needs_review`, who translated it, `reviewed_keys`) which the Translation status page shows.
Arabic sets `dir="rtl"` on the document; layout uses logical CSS properties, while gauges, scales
and number tables are pinned left-to-right (DECISIONS D28). `npm run i18n:check` fails CI if code
uses a key that English does not have.

## 8. Tests

| Layer | Where | What it proves |
|---|---|---|
| Unit and property tests | `tests/` (Vitest, fast-check) | packet layout against firmware-derived fixtures, maths, burn-off, travel, scoring, defects, torque, isolation state machine, migrations, crypto test vectors, IndexedDB backup |
| Golden sessions | `tests/golden/` | recorded emulator byte streams for good weld, too fast, arc too long, wrong angle, arc breaks, strike outside, over-torque, wrong isolation order and others give the expected verdicts |
| End to end | `e2e/` (Playwright) | the built app in a browser at phone and laptop size: every mode, each trade, report and replay, cursor, headset, languages, instructor, backup, device calibration, frame time; and the ESP build served by `e2e/core-sim.ts` over a real WebSocket |
| Firmware | CI | the build-pack firmware and the Wi-Fi version both compile; the LittleFS image builds and fits |

Results, coverage and screenshots: [test-report.md](test-report.md).
