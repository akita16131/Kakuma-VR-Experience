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
| C1. Curriculum research (CDACC, Red Seal, CWB, NITA, Kenya RPL) with sources | done: `docs/curriculum/sources.md` |
| C2–C3. Courses: programmes → units → lessons, unit tests, Red Seal-style practice exams, practical logbook with sign-off, Portfolio of Evidence | done |
| C4. Online classes (Supabase): class codes, instructor accounts, sync, assignments, messages | code done and tested (RLS on local PostgreSQL, sync against a fake server, UI with a stubbed server); **waiting for the Supabase project to be set up** (below) |
| C5. Lesson content | **done in English for all 79 units** of the six programmes (101 lessons, 294 questions); the three safety-critical lessons (arc-welding safety, workplace safety, safe isolation) are also in Kiswahili, French and Arabic, and the three lessons that open trainer exercises (striking the arc, welding technique, wheels and torque) in Kiswahili, all as machine drafts; other lessons show in English with a note |

## Deliverables

- **App, locally:** `npm ci && npm run dev` (see [README.md](README.md)).
- **PWA URL:** `https://akita16131.github.io/Kakuma-VR-Experience/` **is not live yet.** The
  branch `claude/sweet-wright-dymn5n` is pushed and CI passes on GitHub, but the Pages deploy
  fails because Pages is not enabled for the repository (see "Needs a person").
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

## Curriculum coverage

| Programme (CDACC) | Units | With lessons |
|---|---|---|
| Welding (MMA and GMA) Level 4 | 10 | 10 |
| Automotive Technology Level 4 | 14 | 14 |
| Electrical Installation Level 4 | 9 | 9 |
| Welding and Fabrication Level 5 | 15 | 15 |
| Automotive Technology Level 5 | 18 | 18 |
| Electrical Installation Level 5 | 13 | 13 |

Shared units (digital literacy, workplace skills, mathematics, drawing, science, workshop,
attachment) are written once and count for every programme that lists them. All lessons and
outcomes are drafts for an instructor to check against the institute's licensed CDACC curricula.
Red Seal-tagged questions so far: Welder 97, Automotive Service Technician 68, Construction
Electrician 47; each practice exam shows what share of the real blueprint they cover.

## Needs a person

1. GitHub Pages: in the repository settings, Pages › Source: **GitHub Actions** (the workflow's
   token is not allowed to switch Pages on), and allow the branch under Environments ›
   github-pages, or merge to `main`. The branch is pushed and CI passes.
2. Supabase: run `supabase/schema.sql` in the SQL Editor, turn on anonymous sign-ins, create an
   instructor account in the app and approve it with the SQL at the end of the schema file.
3. Build a core, flash it, record the `HEAP free=` line and run the checks in
   [calibration.md](docs/calibration.md) and [limitations.md](docs/limitations.md) section 1.
4. Native-speaker review of the Kiswahili, French and Arabic drafts; a Turkana translation.
5. An instructor's review of the targets marked `verified: false` and the competency thresholds;
   the institute's unit codes.
