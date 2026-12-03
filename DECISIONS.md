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
