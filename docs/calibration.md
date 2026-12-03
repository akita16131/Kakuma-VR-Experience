# Calibration guide

Four things are calibrated. Three are done once per core in the app's **Device** page, and each
step sends the real firmware command, so the core stores the result in its own memory (NVS) exactly
as the build pack intends. The fourth, the touch-off, happens at the start of every weld.

> The steps below were exercised against the emulated core only: the hardware has not been built.
> Check each result on a real core the first time (the checks are in each section).

| What | When | Command(s) | Stored on the core as |
|---|---|---|---|
| Gyro bias | once; again if angles drift | `Z` | `gbias` |
| Load cell (torque wrench) | once per torque housing | `T`, `C <kg>`, `A <m>` | `hxoff`, `hxcpn`, `arm` |
| Travel (optical flow) | once per core; again if speeds look wrong | `K`, `k <mm>` | `kflow` |
| Touch-off | every weld, automatic | (core button) | app only |

The app also keeps a copy of the calibration per core name on the phone (shown as "Calibration on
this device"), including two things the core does not compute: the direction of travel learned
during the flow drag, and a flow scale computed with the vector sum (DECISIONS D13).

## 1. Gyro (hold still)

1. Put the core flat on the bench (any housing, or none) and do not touch it.
2. Device page › Gyro › **Next**, then **Finish**. The app sends `Z`; the core averages the gyro for
   about 2 s, re-levels its attitude filter and buzzes once.

Same as holding the core button for 3 s (build-pack behaviour). Keep holding past 3 s only if you
mean to change the Wi-Fi/Bluetooth transport (see `firmware/FLASHING.md`).

**Check:** leave the core flat for a minute. On the Device page the tilt should stay within ±0.5°.

## 2. Load cell (torque wrench)

You need a known mass of 2 to 10 kg, weighed on a good scale (a 5 kg bag of maize flour weighed at
the market is fine if the scale is trusted), and a tape measure.

1. Fit the torque housing. Lay the wrench flat with nothing hanging from it.
2. **Tare** (`T`): the core averages 10 readings and stores the zero.
3. Hang the mass from the grip mark. Type its mass in kg.
4. **Calibrate** (`C <kg>`): the core averages 20 readings and stores counts per newton.
5. Measure from the centre of the bolt (the square drive) to the grip mark, in metres, and enter it
   (`A <m>`). The build pack's default is 0.195 m.

**Check:** hang a second, different known mass. Torque shown should be mass × 9.81 × arm, within
about 2 %.

Torque targets in the exercises are scaled to what this load cell can read (about 38 N·m). The real
vehicle figure is shown next to the scaled one, with its source.

## 3. Travel speed (speckled ruler)

This uses the ruler printed on the speckle sheet from the build pack. It teaches the optical-flow
sensor how many millimetres one count is at welding height.

1. Fit the welding housing with a full-length (virtual) electrode.
2. Put the tip on the ruler's **40 mm** mark, holding the holder at your normal welding height and
   angle.
3. **Start** (`K`), then slide steadily along the ruler in your welding direction (tail of the core
   first) to the **190 mm** mark. Take about 10 to 30 s; steady matters more than speed.
4. **Stop**: enter the distance you moved (150 mm unless you stopped elsewhere). The app sends
   `k <mm>`.

The core stores its own scale from the sum of count magnitudes; the app also computes one from the
vector sum, which is more accurate when counts are sparse (D13), and learns which way is "forward".

In the emulator one drag does not make the speed more precise (D10: a 150 mm drag is only a few
dozen flow counts, so it carries its own noise); its job is to correct a core whose real scale is
different from the default. If the check below is off by more than about 10 %, do the drag again.

**Check:** drag 140 mm in 40 s by stopwatch (3.5 mm/s). The live travel-speed gauge should settle
between about 3.2 and 3.8 mm/s after 3 s. See [limitations.md](limitations.md) for why this is the
weakest measurement.

If the speed reads **negative** or the bead grows backwards, the flow sensor is mounted rotated: send
`S` with the inversion mask from the serial monitor (`S 1` inverts X, `S 2` Y, `S 3` both), then
repeat this calibration.

## 4. Touch-off (every weld)

At the start of each weld the learner rests the electrode tip on the start mark and presses the
core button. The app records the laser distance and tilt at that moment, which absorbs:

- build tolerances (where exactly the laser sits relative to the tip),
- how far the coupon is from where the drawings put it,
- the electrode's current length.

Everything afterwards (arc length, position along the joint) is measured from that point. A
touch-off is only accepted with the laser reading under 120 mm; otherwise the prompt asks again.

## 5. Headset viewer

Not a sensor calibration, but it matters for comfort. In **Settings**:

- **Lens plate** 60 / 64 / 68 mm: use the plate fitted to the viewer (the build pack's plates match
  the common range of eye spacing; 64 mm suits most adults).
- **Lens correction**: raise it until straight lines on the coupon look straight at the edges of the
  view.
- **Quality**: low on older phones, which also saves battery.

## Values the emulator uses

For reference when comparing a real core with the tests: true gyro bias (1.4, −0.8, 0.6) °/s with
0.08 °/s left after calibration, HX711 offset 84 213 counts and 10 900 counts/N, true flow scale
0.0205 rad/count (firmware default 0.0209), torque arm 0.195 m. See `src/emulator/types.ts`.
