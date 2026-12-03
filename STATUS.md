# Status

_All testing is against the software emulator. Nothing has been tested on real hardware: it has
not been built yet._

| Stage | State |
|---|---|
| 1. Build pack read; architecture and protocol docs | done |
| 2. Protocol library, emulator (firmware port + sensor physics), input sources, tests | done |
| 3. Welding engine, scoring, cause-traced defects, golden sessions | done |
| 4. Screen 3D scene, live dashboard, cursor mode | done |
| 5. Reports, replay, persistence, instructor area, export, evidence report | done |
| 6. Torque and safe-isolation exercises | done |
| 7. Headset mode (side-by-side stereo, IPD, distortion, wake lock, head tracking optional) | done |
| 8. Firmware Wi-Fi + WebSocket + LittleFS, compiled; flashing guide | done (compiled, not flashed) |
| 9. Languages (en, sw, fr, ar RTL, Turkana draft), accessibility, PWA, Pages workflow | done; translations need native review |
| 10. End-to-end tests, screenshots, performance, docs | done |

## Deliverables

- **App, locally:** `npm ci && npm run dev` (see [README.md](README.md)).
- **PWA URL:** `https://akita16131.github.io/Kakuma-VR-Experience/` **is not live yet.** The code
  could not be pushed from the build session: GitHub answered 403 to every push, because the Claude
  GitHub App is not installed on the repository (or the account is not connected). The work is in
  local commits on branch `claude/sweet-wright-dymn5n`. Once pushed, `.github/workflows/pages.yml`
  builds and deploys on push to `main` or any `claude/**` branch. The first run may need Pages
  enabled (Settings › Pages › Source: GitHub Actions), and deploying from a non-default branch may
  need that branch allowed in Settings › Environments › github-pages.
- **Firmware:** `firmware/KakumaTrainerCore/` compiles with arduino-cli (esp32 core 2.0.17, Huge APP
  partition): 1,638,085 B flash, 58,780 B static RAM. Flashing guide with LittleFS:
  [firmware/FLASHING.md](firmware/FLASHING.md).
- **Docs:** [user guide](docs/user-guide.md), [calibration](docs/calibration.md),
  [architecture](docs/architecture.md), [protocol](docs/protocol.md),
  [test report](docs/test-report.md), [limitations](docs/limitations.md),
  [market comparison](docs/market-comparison.md), [DECISIONS.md](DECISIONS.md).

## Findings worth knowing (details in DECISIONS.md)

- Travel speed from the flow sensor is the weakest measurement: typically ±10 % in emulation,
  sometimes 25 % off (D10). The firmware's integer speed field is not usable at welding speeds (D3).
- The firmware's comment on the `side` angle sign is inverted relative to its arithmetic (D11).
- The firmware scales flow by vertical height; the app uses slant range (D12).
- The firmware has a one-command slot: back-to-back commands overwrite each other, so the app
  queues them (D22).
- Free heap with Bluetooth and Wi-Fi together cannot be measured without a core (D24); a
  transport switch on a long button press is implemented in case it is tight.

## Needs a person

1. Push the branch (connect GitHub / install the Claude GitHub App), then check the Pages run.
2. Build a core, flash it, record the `HEAP free=` line and run the checks in
   [calibration.md](docs/calibration.md) and [limitations.md](docs/limitations.md) section 1.
3. Native-speaker review of the Kiswahili, French and Arabic drafts; a Turkana translation.
4. An instructor's review of the targets marked `verified: false` and the competency thresholds;
   the institute's unit codes.
