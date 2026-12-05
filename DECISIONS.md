# Decisions

Each entry: the choice, and why. Newest at the bottom of each section. Anything that a real
build of the hardware could overturn is also listed in `docs/limitations.md`.

## Sources and discrepancies

**D1. The "build brief" is not in the repository.** The task refers to a build brief (section 5,
calibration, safe isolation). `reference/build-pack/README.txt` points to it ("See brief section 5")
but it was not supplied. I treated the firmware source as the protocol authority (as instructed) and
derived everything else from the firmware, the three schematics, the CAD script and the speckle
sheet. Where the brief would have decided something (calibration steps, isolation sequence), the
choice is recorded below and is editable in the app.

**D2. Sensor window labels.** `wiring.py` says the laser is over the "LEFT" window and flow over the
"RIGHT"; the rendered `schematic_1_core.png` says "SMALL (12 mm)" and "LARGE (16 mm)". The CAD
places the 12 mm window at core y = 20 mm and the 16 mm one at y = 49 mm. In the right-handed body
frame the firmware uses (X to the nose, Y to the left, Z up) y = 20 is the *right* half, so "left"
in `wiring.py` must mean "seen from below". I followed the CAD numbers: laser at body
(+34, −14.5) mm and flow sensor at (+34, +14.5) mm from the electrode axis.

**D3. Packet B travel speed is an integer.** `put16(b, 14, clamp16(travelSpeed))` truncates mm/s to
an integer. Stick-welding travel speeds are 2–6 mm/s, so this field alone has up to 30 % quantisation
error and a systematic downward bias of about 0.5 mm/s. The firmware also sends the raw flow counts
(packet A, offsets 12 and 14) every tick, so the app recomputes travel speed and signed position
along the joint from those, the laser distance and the quaternion (for tilt compensation), using an
app-side copy of the flow scale captured during the same guided calibration that sends `K`/`k` to the
core. The integer field is still decoded and shown in the device panel. No firmware change needed.

**D4. Tester contacts alternate.** The firmware reads probe A and probe B on alternate 50 Hz ticks.
The tester interpreter holds each probe's last value for up to 3 ticks before treating it as lifted.

**D5. Travel angle sign.** The firmware comments "+ = top of tool leans back toward the tail (drag)".
That is only "drag" if the learner travels tail-first, which matches the electrode-holder housing
(the handle extends from the core's tail). The app follows the firmware: positive travel angle = drag.

## Licence

**D6. MIT for the code.** The repository's initial commit carried a GPL-3.0 `LICENSE`. The task says
"MIT licence for the code", so `LICENSE` is now MIT for everything outside `reference/`. The build
pack in `reference/build-pack/` is reproduced as supplied and keeps whatever terms its author set.

## Toolchain

**D7. Arduino core 2.0.17, installed from GitHub release assets.** `downloads.arduino.cc` and the
Espressif index host are blocked in the build environment, so `firmware/tools/setup-toolchain.sh`
installs arduino-cli 1.1.1, the esp32 core 2.0.17 and the build-pack libraries from GitHub release
assets and pinned git tags (with SHA-256 checks). The firmware header allows "2.0.x or 3.x"; 2.0.17
is the last 2.x release, all its tools are on GitHub, and its prebuilt IDF has
`CONFIG_HTTPD_WS_SUPPORT=y`, so the WebSocket server needs no third-party library. CI uses the same
script, so local and CI builds are identical.

**D8. Library versions pinned**: VL53L1X 1.3.1 (Pololu), Bitcraze_PMW3901 1.2, HX711 0.7.5 (bogde),
Adafruit SSD1306 2.5.13, Adafruit GFX 1.11.11, Adafruit BusIO 1.16.2. The unmodified build-pack
firmware compiles with these: 1,167,761 bytes flash, 39,980 bytes static RAM.

**D9. TypeScript 5.9, Vite 7, Vitest 5, Preact 10.** Newer majors exist (TS 7, Vite 8, Preact 11)
but typescript-eslint does not yet support TS 7, and the older majors are the well-trodden path.
Preact (≈4 kB gzipped) instead of React keeps the app small enough for the ESP32 partition.

## Travel speed from optical flow (findings from the emulator)

**D10. Travel speed is a windowed estimate: typically within ±10 % in emulation, sometimes 25 % off.**
The PMW3901 resolves about 0.0205 rad per count (Bitcraze's flow-deck model; the firmware's default
`kFlow` 0.0209 agrees). With a full-length virtual rod the core is 250–380 mm above the work, so one
count is 5–8 mm of travel and at 3.5 mm/s a count arrives only every 1.5–2 s. The firmware's
per-read EMA speed (`travelSpeed`) is therefore mostly gyro-compensation residue and spikes. The app
integrates position from the raw counts and takes speed as the least-squares slope of position over
a 3 s window (live gauge) or 6 s (scoring and defect causes). Measured over 8 emulated learners and
cores (true speed 3.5 mm/s, fillet, 45° work angle, ±1.2° hand wander): 3.56 ± 0.24 mm/s with the
firmware's default scale, and 3.69 ± 0.38 mm/s after one 150 mm calibration drag; single runs range
from −8 % to +27 %. One drag adds its own noise (a few dozen counts) rather than removing a bias, so
calibration matters for a core whose real scale differs from the default, not for precision. An
earlier single-seed figure (−10 % after calibration) was one realisation and is withdrawn. With the
true attitude instead of the firmware's Madgwick quaternion most of the error disappears, so the
residual is the filter's attitude estimate leaking into the tilt compensation, and it grows with
angle wander. Acceptable against a 2.5–5.0 mm/s band for a teaching gauge; must be re-measured on
hardware (docs/limitations.md). The test checks the 8-run statistics, not one run.

**D11. Firmware `side` sign comment is inverted.** `side = atan2(upB.y, upB.z)`; positive means
world-up has a +Y body component, i.e. the core's left side is raised and the top leans right. The
comment says "+ = top of tool leans to the left". The app follows the arithmetic (what the device will
actually send). For a T-fillet with the web on the core's left, the correct lean is therefore a
positive side angle and work angle = 90° − side.

**D12. Firmware scales flow by vertical height, the app by slant range.** The firmware uses
`h = distMm * upB[2]`. The image moves by (sensor motion across the ray) / (range along the ray), and
the laser measures exactly that range, so `dist × cos(tilt)` under-reads by cos(tilt): −29 % at a 45°
work angle. The app uses the slant range, adds the lever arm from the sensor to the tip (rocking the
angle swings the holder while the tip stays put) and removes rotation about world-vertical before
compensating (with no magnetometer that component is mostly yaw drift). Firmware unchanged.

**D13. Travel calibration uses |Σc|, not Σ|c|.** The firmware's `k` command computes
`kFlow = mm / Σ|c|·h`. When counts arrive every few ticks, each tick's vector is mostly zero-mean
jitter and the sum of magnitudes over-counts (the firmware's own kFlow comes out low). The drag is a
straight line along the ruler, so the app divides by the magnitude of the summed vector, which
cancels the jitter, and also learns the direction of travel from it. The app still sends `K`/`k` so
the core's stored `kflow` is updated exactly as the build pack intends.

**D14. Welds start ≥ 50 mm from the coupon end.** The laser and flow windows are 34 mm toward the
core's nose; with tail-first travel they look behind the tip, so near the start of the coupon they
look off the speckle sheet. The exercise asks the learner to start at the 50 mm mark of the ruler.

**D15. Laser distance is filtered (alpha-beta, α 0.3, β 0.03).** The emulator assumes a VL53L1X
1σ noise of 0.8 mm + 0.3 % of range (≈1.8 mm at 330 mm); the arc-length band is ±0.8 mm. Raw
readings would flicker through "touching" and "arc out". The tracker reduces noise to about 40 %
and follows feed-down without lag. Arc-length accuracy also depends on the IMU tilt: on a 45°
fillet the laser's 14.5 mm sideways offset turns 1° of side-angle error into 0.5 mm of arc length.

**D16. One stand-off formula for plate and fillet.** The weld root lies on the base plane and, with
the web on the correct side, the laser (offset away from the web) lands on the same plane, so the
exact flat-plane formula (tilt-compensated through the laser's 34 mm / −14.5 mm offset) gives the
axial gap to the root for both joints. The touch-off reading removes the build's offsets.

**D17. Position and lateral offset are measured from the first strike.** The core sees only its own
motion. Dead-reckoning through the 300 mm lift from touch-off is unreliable (the flow sensor is
blind below 80 mm), so "arc strike outside the joint" uses a 12 mm tolerance from the touch-off
point, and lateral position scoring is relative to the first strike. On a fillet, sideways motion
is split between the rod axis (seen only by the laser) and the core's floor plane, so the lateral
flow reading is divided by cos(side angle).

**D18. Defect rules use smoothed inputs.** Rules see 0.4 s averages of arc length, current and
angles, and the 6 s travel speed, and a defect needs ≥ 300 ms or ≥ 2 mm. Porosity or undercut come
from sustained conditions, not 20 ms of sensor noise. Thresholds are in `src/domain/welding/defects.ts`
and are teaching values (verified=false).

**D19. Golden sessions are committed byte recordings.** `tests/golden/fixtures/*.kkr.gz` hold the
raw chunks of scripted emulator sessions (≈50 kB each). Replaying committed bytes means a change in
the emulator does not silently move the goalposts; re-record deliberately with `RECORD_GOLDEN=1`.

**D20. The joint direction is learned from the first 30 mm of each weld.** Without travel
calibration the app assumes the core's −X is the welding direction; with a combined travel and side
tilt the true direction is a few degrees off, which showed as ~5 % lateral drift (7 mm over 146 mm)
in emulated runs. The joint is straight and the learner strikes on it, so the engine takes the
direction of the first 30 mm (least-squares line) as the joint line and measures lateral offset against it. Weave is
estimated as √2 × the RMS lateral deviation over 1.5 s (robust to single noisy ticks), and defect
rules wait 1.5 s after each strike while the pool is established.

**D21. The emulated learner picks the tool up.** Switching scripted pilots blends pose over 1.8 s.
An instantaneous 45° jump saturates the emulated ±500 dps gyro; the firmware's Madgwick filter then
recovers at its β-limited ~4.6°/s, which corrupted the first seconds of a weld (same behaviour the
real core would show if knocked hard, so it is a faithful effect, but not what a person does).

**D22. Commands are queued and spaced 60 ms apart.** The firmware keeps one pending-command slot
(`volatile char pendingCmd`): `CmdCb::onWrite` overwrites it and `loop()` consumes it once per
iteration. Found in the emulator when the torque exercise sent `Q` (click target) and `M` (zero the
angle) back to back: `M` replaced `Q`, the core never learned the target and never clicked. The
real core behaves the same way. Fixed spacing is not enough: `setup()` and the blocking commands
(`Z` ≈ 2 s, `T` ≈ 1 s, `C` ≈ 2 s at the HX711's 10 Hz) stall the loop, so two spaced writes can
still land in one stall. Every transport therefore sends through a queue that, after each command,
waits until two new packets have arrived (proof that `loop()` ran again; 3 s timeout) and ≥ 60 ms.

## Firmware Wi-Fi addition

**D23. ESP-IDF's own HTTP/WebSocket server, Huge APP partition.** The esp32 core 2.0.17 ships
`esp_http_server` with WebSocket support compiled in, so the Wi-Fi addition needs no third-party
library (ESPAsyncWebServer/AsyncTCP would add two unpinned dependencies). Frames are sent from the
server's own task via `httpd_queue_work`. Measured build sizes: build-pack v1.0 1,167,761 B flash /
39,980 B static RAM; with Wi-Fi 1,638,085 B / 58,780 B. 1.64 MB does not fit the default 1.25 MB app
partition, so the Huge APP scheme (3 MB app, 896 KB "spiffs" partition used by LittleFS) is used;
its NVS partition is at the same offset, so existing calibration survives the reflash.

**D24. Free heap with BLE + Wi-Fi is unmeasured; a transport switch is provided anyway.** No
emulator in reach models the ESP32's Bluetooth controller and Wi-Fi radio, so the heap after setup
cannot be measured before a core exists. The firmware prints it at boot (`HEAP free=…`) and shows it
on the OLED; FLASHING.md asks the builder to record it. Because the brief anticipated tight memory,
the fallback is implemented now rather than later: hold the core button past the existing 3 s gyro
calibration for ~5 s more to cycle BOTH → BLE only → Wi-Fi only (NVS `xport`). Extending the
existing gesture keeps v1.0's behaviour identical for anyone who releases at 3 s.

**D25. The app in LittleFS is 269 kB gzipped, at most 40 % of the partition.** Final build: 11
gzipped files, 269,476 bytes (the main chunk 225 kB, which is mostly three.js, tree-shaken; the
four non-English languages are separate chunks of 0.5 to 12 kB loaded on demand; all textures are
generated at run time). Rounded up to whole 4 KiB blocks plus a metadata block per file, the
conservative estimate is 364,544 of 917,504 bytes (`scripts/size-report.mjs`, run by every build),
and `firmware/tools/build-fs.sh` builds the actual image with mklittlefs, which fails if it does not
fit. An earlier figure (234 kB) predates the translations.

**D26. Wi-Fi password default "kakuma-trainer", changeable over serial only.** WPA2 needs 8+
characters; a fixed documented default lets an instructor set up a class without a computer. It is
changed with the serial command `W …` rather than a web form so that a learner on the network cannot
lock the instructor out. The build pack's 24-byte serial line buffer limits it to 22 characters.

## Languages

**D27. Turkana is not machine-translated.** French, Kiswahili and Arabic are full machine drafts
(548 strings each, `needs_review: true`). For Turkana I could not produce a translation I would
trust for safety instructions ("Stop: live", "do not touch"), and a confident-looking invented one
is worse than English, which most Kakuma learners read. So `tuv.json` holds five strings with the
one word I am sure of (*ejok*, good), says in its metadata why, and every other string falls back
to English. The file is ready for a Turkana-speaking trainer, with the learner-facing keys
(`prompt.*`, `fix.*`) named as the place to start.

**D28. Arabic: mirrored layout, left-to-right numbers.** The whole interface mirrors (`dir="rtl"`,
logical CSS properties), but gauges, scales, number tables and terminal names stay left-to-right:
they are measurements, read like an instrument. Ranges such as `{lo}–{hi}` inside Arabic sentences
are wrapped in Unicode left-to-right isolates (U+2066…U+2069); without them the bidi algorithm
displays "2.5–5.0" as "5.0–2.5" (found in the RTL screenshot check). Units are written in Arabic in
sentences, in Latin letters on the gauges.

## End-to-end tests

**D29. The Wi-Fi build is tested against a simulated core over a real socket.** `e2e/core-sim.ts`
serves `firmware/KakumaTrainerCore/data/` exactly as `WifiTransport.cpp` does (`.gz` with
`Content-Encoding: gzip`, immutable `/a/`) and speaks WebSocket on `/ws` with the emulated firmware
behind it, so the test covers the packed files, the ESP build's automatic choice of the Wi-Fi
source, packets in, commands out, and a full scored weld. The WebSocket is written directly on the
socket (about 40 lines) rather than adding a dependency. Playwright's ESM loader refuses the app's
Vite-style JSON imports, so a global setup bundles the simulator with esbuild (already installed by
Vite).

**D30. Frame time is measured on a software renderer.** Headless Chromium here has no GPU; WebGL
runs on SwiftShader on the CPU, and the measurement applies a further 4× CPU throttle. Those numbers
(docs/test-report.md) are therefore a pessimistic bound, not a phone measurement. A real phone GPU
has not been measured.

**D31. The device page shows the emulated core's serial log.** Added so the calibration test can
prove that the guided step really sent `Z` and the firmware really calibrated, rather than only that
the app said so. Useful to an instructor as well; with a real core over Bluetooth or Wi-Fi the log
is not available (it is on the USB serial line) and the panel is hidden.

**D32. Touch-off takes the mean of 300 ms, and the simulated arc starts on lift.** Found from the
browser screenshots: the emulator's "good" learner sometimes scored "arc too short". Over 8 seeds
its measured arc length ranged 1.8 to 3.9 mm while it held 3.2 mm. Two causes. (1) The touch-off
zero was one filtered laser sample, and an alpha-beta filter overshoots after the tool stops; the
stub is resting still on the mark at that moment, so the interpreter now averages the raw readings
and attitude of the last 300 ms (readings within 4 mm of their median). (2) The emulated learner's
rod began burning at the moment of contact, while the engine (like a real scratch start) lights the
arc as the rod lifts off; the emulator now matches. After both: 3.1 mm mean, 2.4 to 3.55 mm across
8 seeds, scores 70 to 83. The remaining spread is the laser noise (±1.8 mm raw at welding height)
and attitude error, which a real core may do better or worse on. The welding golden recordings
were re-recorded for (2) as D19 allows; torque and isolation recordings came out byte-identical.

**D33. Weave is measured above the flow sensor's resolution.** At welding height one flow count is
5 to 8 mm across the joint, and a reading that dithers by one count has a variance of res²/4, which
alone reads as a 4 to 6 mm "weave". The "arc too long" learner, who does not weave at all, was
told "do not weave" (browser test). The interpreter now reports the size of one count (scale ×
slant range) with each measurement, and the engine removes the dither variance in quadrature. A
wide weave (8 mm) is detected every time over 4 seeds; a 4 mm weave is not, because the sensor
cannot resolve it at that height. The cursor has exact positions and no such floor.

**D34. An arc break must last 150 ms.** Lifting from the strike at about 20 mm/s makes the laser's
alpha-beta filter overshoot past the break length for a tick or two. The engine counted a break the
learner never made, stopped burning its rod for 1.3 s while the real rod kept burning, and every
arc length afterwards read 2 to 4 mm short: the "arc too long" learner (5.6 mm) was measured at
3.0 mm and not diagnosed. A real core would show the same overshoot, so the engine now needs the
gap beyond the break length for 150 ms (a stick already needs 500 ms of contact). Measured over 4
seeds: 5.3 to 5.8 mm for a true 5.6 mm, and every scripted fault gets its own verdict and fix
(`tests/domain/diagnosis.test.ts`).

**D35. A restrike is checked against the crater, not the start.** "Strike outside the joint" for a
restrike measured the lateral offset from the weld's start, which includes the dead-reckoning drift
of everything welded since; learners who restruck correctly at the crater were flagged. It is now
measured from the last lateral reading with a proper arc before the break. The first strike is
still checked against the touch-off point (D17).

**D36. The service worker ignores `Vary` when reading its cache.** Found by the offline test: the
app opened offline but switching language did not. The dynamic import of a language chunk carries
an `Origin` header, the server answered `Vary: Origin`, and the precached copy (fetched without one)
did not match, so the worker fell back to the HTML page. GitHub Pages also sends `Vary`. The
precache is keyed by URL only, which is right for hashed, immutable build files.

## Curriculum and online classes

**D37. The course structure is CDACC's; the lesson text is ours.** Unit codes and titles (79 across
six programmes) are copied from CDACC's published assessment timetable and checked by a script.
CDACC sells its full curricula, so learning outcomes, lessons and questions are written for this
app, marked as drafts (`status`, `verified: false`) for instructors to check against the
institute's licensed copy. Units that CDACC repeats across trades (digital literacy, mathematics,
drawing, workshop) are written once and mapped to every code. Questions follow the Red Seal format
(four options, one right, an explanation) and are tagged with Red Seal tasks so practice exams can
be drawn in the official proportions (`redseal.json`, from the Red Seal exam pages); a practice exam
reports honestly how much of the real blueprint the written questions cover.

**D38. Qualification is through assessment, and the app builds the evidence.** The app cannot award
a CDACC certificate, a NITA grade, a Red Seal or a CWB ticket. It teaches every unit, gives
simulator and on-screen practice, and builds a Portfolio of Evidence (lessons, unit tests,
simulator results, photographed real tasks signed off by an instructor), the form of evidence
Kenya's RPL Policy Framework (2021) describes, including for refugees and through e-RPL.

**D39. Online classes: Supabase with row-level security, a small client, offline first.** The
user chose Supabase. The data rules live in the database (`supabase/schema.sql`) and are tested on
a local PostgreSQL with a stand-in auth schema (`supabase/test/run.sh`, 22 checks at first: learners
isolated from each other, no self-promotion, only the class instructor can sign off evidence,
learners can only message their instructor). Learners join with a class code and anonymous
sign-in (no email); instructors use email and are approved by the project owner. A ~250-line fetch
client replaces supabase-js (~45 kB). The phone remains the source of truth; sync pushes and pulls
changes by `updated_at`, in pages, idempotently. Simulator timelines stay on the phone (only
scores, verdicts and fixes are synced). Photos are shrunk to ≤ 960 px JPEG before storage.

**D40. Three bugs found by the end-to-end tests of the class page.** (1) `syncNow` returned early
when nobody was signed in without clearing its "running" promise, so every later sync was skipped
until the app restarted: it now always clears the lock. (2) Work done before choosing a learner is
stored as "guest" and was not carried over when joining a class: joining now adopts it. (3) The
instructor's saved signer name loaded asynchronously and could overwrite a name just typed, so a
sign-off went out unnamed: the saved name now only fills an empty field.

**D41. An owner role approves instructors in the app; email confirmation off.** Approving an
instructor by SQL needs the Supabase dashboard each time, so the project owner (made once by SQL)
now approves, refuses or withdraws instructor accounts on the Class page, through two functions
that check the caller is the owner (`instructor_accounts`, `set_instructor`; 9 more database
checks, 31 in all). The owner sees each applicant's sign-up email, because a display name alone
does not say who someone is; nobody else can read emails. The owner can also teach. Supabase's
built-in email only reaches members of the project's team, a couple of times an hour, so most
instructors could never confirm their address; with the owner's approval as the gate, the user
chose to turn email confirmation off. The web build's LittleFS estimate was made informational:
the web build splits lessons per unit for phones and is never flashed, and the core's own build is
checked by `pack-esp.mjs`.

**D42. The phone header: one row of icons, no sideways scrolling.** Adding the Class icon made the
top navigation 40 px wider than a 412 px phone, so every page scrolled sideways (in Arabic the
overflow fell on the visible side, which is how it was noticed). On screens up to 480 px the icons
stay on one row at 44 px (still a large target), the language box gives up width first, the theme
switch is left to Settings, and the header scrolls away with the page instead of staying fixed. An
end-to-end test now fails if any main page is wider than the screen, in any of the four drafted
languages, at 412 and 360 px; it fails on the old stylesheet.

**D43. A calmer look, and an Academy to start in.** The interface had a 2 px black border on every
box, boxes inside boxes, and grey on grey; the 3D scenes floated in a flat grey void, and blue and
orange tool parts turned purple and green under the cool arc light. Now: white cards with hairline
borders and soft shadows on a paper-coloured page (light theme), or charcoal panels with a cyan
accent (dark "workshop" theme, after the competitor screenshot the user supplied); small uppercase
section labels; one accent colour; controls keep a visible outline and status keeps its shape and
word; body text contrast stays at 7:1 or more for sunlit workshops. Navigation has words as well
as icons on wide screens and is a bottom tab bar on phones. The scenes sit on a perforated
fixture table on a blue frame in front of a lit workshop wall, all procedural (no image files, so
nothing extra on the core's flash). New learners start in the **Academy**: six short levels
(welcome, safety, the trainer, the welding station, a first weld in the simulator, choosing a
course) that open one after another, as in commercial simulators. A locked level's lesson is still
reachable by link: the lock guides, it does not hide content. The Academy lessons are in English,
Kiswahili, French and Arabic, using each interface's own button words.
