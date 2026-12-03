# Known limitations

The list a builder, an instructor and a funder should read before trusting a number from this
trainer. Ordered roughly by how much each one matters.

## 1. Nothing has been tested on hardware

The trainer's hardware has not been built. Every test in this repository runs against a software
emulator: a TypeScript port of the build-pack firmware running on a physical model of the sensors
(`src/emulator/`). The emulator is as faithful as I could make it from datasheets and the firmware
source, but it is a model. Everything below that says "measured" means measured **in the emulator**.

What a real build could overturn, in order of risk:

| Item | Why it is a risk | How to check on the first real core |
|---|---|---|
| Travel speed accuracy (optical flow) | The PMW3901 resolves 5 to 8 mm of travel per count at welding height; the app estimates speed over 3 to 6 s. Typically ±10 % in emulation, single runs up to +27 %; worse with more hand wander (DECISIONS D10) | Drag along the printed ruler at a known speed (stopwatch, 140 mm in 40 s); compare the app's speed |
| Flow sensor at 250–380 mm | The PMW3901 is specified from 80 mm; its behaviour over the speckle sheet at 300+ mm under workshop light is unknown | Device page: watch the flow counts while sliding the core slowly at welding height |
| Laser noise and shiny steel | VL53L1X noise assumed 0.8 mm + 0.3 % of range; the arc-length band is only ±0.8 mm | Device page: hold still over the coupon, watch the distance flicker |
| Attitude filter drift | Madgwick with no magnetometer: heading drifts; the app removes rotation about vertical | Hold a weld posture for 60 s; work and travel angles should stay put |
| Heap with BLE + Wi-Fi together | Cannot be measured without an ESP32 (D24) | Serial monitor at boot: the `HEAP free=` line. Below about 40 000 bytes, switch to one transport |
| Load cell scale | HX711 calibration with a 5 kg bag; arm length measured by hand | Hang a second known mass after calibrating |
| Wi-Fi throughput | 50 messages/s of 40 bytes to up to 4 phones | Watch the link-loss figure on the device page with 4 phones connected |

## 2. Travel speed is the weakest measurement

See D10 to D13 in [DECISIONS.md](../DECISIONS.md). The live gauge uses a 3 s window, so it lags a
sudden change of speed by about 1.5 s; scoring uses a 6 s window. A learner who welds very slowly
(below about 1.5 mm/s) may see the gauge sit at zero for a few seconds between flow counts. The
integer travel-speed field in packet B is not used for scoring (D3).

## 3. The weld is a teaching model, not a physics simulation

- Burn-off rates come from the ESAB OK 48.00 data sheet (verified) at 90 % of maximum current, scaled
  linearly with current; E6013 rates are not verified.
- The arc voltage model, the arc-break length and the bead width are simple formulas
  (`src/domain/welding/arc.ts`), good enough to make the right movements matter, not to predict a
  real bead.
- Defects are rule-based (`src/domain/welding/defects.ts`): each is triggered by a sustained,
  out-of-band measurement and named with its cause. The thresholds are teaching values marked
  `verified: false`. There is no puddle, slag or penetration simulation.
- Only stick welding (SMAW), only flat position, only the two coupons in the build pack.

## 4. What the core cannot see

- The core measures its own motion, not the joint. Position along the joint and sideways offset are
  measured from the first arc strike (D17); the joint direction is learned from the first 30 mm of
  each weld (D20). A learner who starts off the line and stays off it will be scored as straight.
- The laser and flow sensor look 34 mm ahead of the tip toward the core's nose, so welds must start
  at least 50 mm from the coupon's end (D14).
- Holding the electrode holder upside down, or welding toward the core's nose instead of its tail,
  is outside what the geometry assumes.

## 5. Cursor mode trains procedure, not hands

Cursor (mouse or touch) welding has an exact position and no hand tremor. It trains the sequence
(touch-off, strike, feed-down, travel), recognising what the gauges say, and judgement. Its scores
are stored and shown separately and never count towards hand-skill competencies.

## 6. Headset mode on phones

- Head tracking needs the phone's motion sensors, which browsers only give to secure (https) pages.
  The page the core serves over its own Wi-Fi is `http://192.168.4.1`, which is **not** a secure
  context, so on that page head tracking (and the screen wake lock) may be unavailable. The view is
  then steered by dragging. The tool itself is always tracked by the core, never by the phone.
- iPhone Safari cannot go full screen from a web page; adding the app to the home screen is the
  workaround (the app says so).
- Lens distortion and IPD are set by hand (60/64/68 mm plates); there is no per-viewer profile.
- The 60 fps target is not met on the software renderer used in testing (see
  [test-report.md](test-report.md)); it has not been measured on a real phone GPU.

## 7. Bluetooth support depends on the browser

Web Bluetooth works in Chrome and Edge on Android, Windows, macOS, Linux and ChromeOS, over https.
It does **not** work in Safari or any iPhone browser, nor in Firefox. iPhone users use the core's
Wi-Fi instead. Web Bluetooth could not be tested in this environment (no Bluetooth adapter); the
BLE source is tested with the emulator's byte stream, not a radio.

## 8. Translations

French, Kiswahili and Arabic are machine drafts of every string, marked `needs_review` and listed
on the Translation status page. Turkana is not translated: five strings use the one word I am
confident of (*ejok*, good) and everything else falls back to English, because an invented
translation of safety instructions would be worse than English. Each needs a native-speaking
trainer.

## 9. Standards and targets

Every numeric target carries a source or `verified: false`. Unverified ones include: the E6013
burn-off rates, the Land Cruiser 79 steel-wheel and Hilux nut torques, the ESF guide's pair order
(the GS38 and Martindale sources are verified), all defect thresholds, and all competency
thresholds. The competency checklist's unit codes are empty for the institute to fill.

## 10. Storage and devices

All data lives in the browser's IndexedDB on one device. Clearing the browser's site data deletes
it; the instructor's backup file is the only copy elsewhere. There is no sync between devices
(by design: no server, no accounts). The instructor PIN keeps learners out of the instructor area;
it is not encryption, and anyone with the device and developer tools can read the data.

## 11. Deployment from this session

The code could not be pushed from the build environment (GitHub refused the push: see
[STATUS.md](../STATUS.md)), so the GitHub Pages address has not been published yet. The Pages
workflow is in `.github/workflows/pages.yml` and runs on the first push.
