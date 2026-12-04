# Kakuma Practical Skills Trainer

Software for a low-cost practical skills trainer designed for Don Bosco Kakuma Technical Institute:
stick welding, wheel-nut torque and electrical safe isolation, with one sensor core that slides into
tool housings and a phone as the screen (or a phone viewer as a headset).

Around the trainer, **courses** for Kenya's TVET CDACC qualifications in welding, automotive
technology and electrical installation (Levels 4 and 5: all 79 official units mapped, lessons
written so far for every Level 4 unit): lessons, unit tests,
Red Seal-style practice exams, a practical logbook signed off by instructors, and a printable
Portfolio of Evidence for assessment and Recognition of Prior Learning. Everything works offline;
an optional **online class** (Supabase) syncs progress, assignments, messages and sign-offs.

> **Status:** the trainer hardware has not been built. Everything here is tested against a faithful
> software emulator of the build pack's firmware and sensors, never on real hardware. Data the
> emulator produces is labelled SIMULATED in the app and in every export. See
> [STATUS.md](STATUS.md) and [docs/limitations.md](docs/limitations.md).

![Weld report on a phone](docs/screenshots/phone-weld-report.png)

## Three ways to run it, one codebase

| Form | Where | Talks to the core by |
|---|---|---|
| Offline PWA | GitHub Pages: `https://akita16131.github.io/Kakuma-VR-Experience/` once the Pages workflow has run (see STATUS.md) | Web Bluetooth (Chrome / Edge, https) |
| Served by the core | `http://192.168.4.1` on the core's own Wi-Fi, KAKUMA-xxxx | WebSocket |
| Standalone | either of the above | built-in emulator, or cursor / touch mode |

## Run it locally

Needs Node.js 22.

```bash
npm ci
```

```bash
npm run dev
```

Then open the address Vite prints (usually http://localhost:5173). Choose **Emulator** or
**Cursor / touch** on the home page.

Production build and a local preview of it:

```bash
npm run build
```

```bash
npx vite preview
```

The build for the core (gzipped into `firmware/KakumaTrainerCore/data/`, checked against the
LittleFS partition size):

```bash
npm run build:esp
```

## Checks

```bash
npm run lint && npm run typecheck && npm run i18n:check && npm test
```

```bash
npm run build && npm run build:esp && npm run test:e2e
```

The end-to-end tests use Playwright's Chromium and write the screenshots in `docs/screenshots/`.
Firmware compile (Linux or macOS; installs a pinned toolchain into `.arduino/`):

```bash
firmware/tools/setup-toolchain.sh && firmware/tools/compile.sh
```

CI (`.github/workflows/ci.yml`) runs all of the above.

## Documents

| | |
|---|---|
| [docs/user-guide.md](docs/user-guide.md) | learners and instructors |
| [docs/calibration.md](docs/calibration.md) | the guided calibrations and what each command does |
| [firmware/FLASHING.md](firmware/FLASHING.md) | flashing the firmware and the web app (LittleFS) |
| [docs/architecture.md](docs/architecture.md) | how the code is organised |
| [docs/protocol.md](docs/protocol.md) | the packets and commands, byte by byte |
| [docs/test-report.md](docs/test-report.md) | what is tested, coverage, screenshots, performance |
| [docs/limitations.md](docs/limitations.md) | what is not known or not done |
| [docs/market-comparison.md](docs/market-comparison.md) | commercial welding trainers, with sources |
| [docs/curriculum/sources.md](docs/curriculum/sources.md) | CDACC, Red Seal, CWB, NITA and RPL sources, and the route to a qualification |
| [docs/curriculum/authoring.md](docs/curriculum/authoring.md) | how instructors write and correct lessons |
| [supabase/schema.sql](supabase/schema.sql) | the online-class database and its access rules (tested by `supabase/test/run.sh`) |
| [DECISIONS.md](DECISIONS.md) | every judgement call and why |
| [STATUS.md](STATUS.md) | where things stand |

## Licence

Code: MIT ([LICENSE](LICENSE)). The build pack in `reference/build-pack/` keeps its author's terms.
