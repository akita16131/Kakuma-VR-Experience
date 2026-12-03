# Core protocol (byte level)

Source of truth: `reference/build-pack/firmware/KakumaTrainerCore/KakumaTrainerCore.ino`
(function `sendPackets()` for the stream, `handleCommand()` and `CmdCb::onWrite()` for commands).
Everything below was transcribed from that file; the TypeScript implementation is
`src/protocol/packets.ts`, and `tests/protocol/packets.test.ts` checks it against byte fixtures
built by hand from the firmware's `put16`/`memcpy` layout.

All multi-byte fields are **little-endian** (the ESP32 is little-endian and the firmware writes
`v & 0xFF` first in `put16`, and `memcpy`s the `int32_t`). Signed fields are two's complement.
`clamp16(v)` is `(int16_t)constrain(v, -32767, 32767)`: a C float-to-int conversion, so values are
**truncated toward zero**, not rounded.

## Transports

| | Bluetooth LE (build pack) | Wi-Fi (added, see `firmware/`) |
|---|---|---|
| Name | `KAKUMA-CORE-xxxx` | access point `KAKUMA-xxxx` (same `xxxx`) |
| Service | `6e4a0001-7d3c-4b2a-9f00-4b414b554d41` | `http://192.168.4.1/` serves the app |
| Data | characteristic `6e4a0002-…` NOTIFY/READ: packet A then packet B, one notification each | WebSocket `ws://192.168.4.1/ws`: one **binary** message of 40 bytes per tick = packet A followed by packet B |
| Commands | characteristic `6e4a0003-…` WRITE / WRITE_NR | binary WebSocket message from the client, same bytes as the BLE write |
| Rate | one A+B pair per 20 ms tick (nominal 50 Hz; `tSend = now` after `>= 20000 µs`, so slightly under 50 Hz in practice) | same tick |

The xxxx is `(efuseMac >> 32) & 0xFFFF` printed as 4 upper-case hex digits. The parser accepts
any byte chunk whose length is a multiple of 20 and dispatches each 20-byte packet by its first byte,
so the same code reads BLE notifications (20 bytes) and WebSocket messages (40 bytes).

## Packet A (`0xA1`): motion

| Offset | Type | Field | Scale / meaning |
|---|---|---|---|
| 0 | u8 | type | `0xA1` |
| 1 | u8 | seq | increments once per tick (wraps at 256); A and B of one tick share it |
| 2 | i16 | q0 | quaternion w × 10000 (`clamp16`) |
| 4 | i16 | q1 | quaternion x × 10000 |
| 6 | i16 | q2 | quaternion y × 10000 |
| 8 | i16 | q3 | quaternion z × 10000 |
| 10 | i16 | dist | VL53L1X range in mm; **0 when invalid** |
| 12 | i16 | flowX | PMW3901 counts accumulated since the last tick, sign `S`-corrected, **not** gyro-compensated (`clamp16`) |
| 14 | i16 | flowY | as flowX |
| 16 | i16 | wVert | rotation rate about world vertical × 10 (deg/s) |
| 18 | u8 | flags | bit0 distance valid, bit1 flow valid, bit2 core button pressed, bit3 housing button (D4) pressed, bit4 BLE connected, bit5 torque click latched |
| 19 | u8 | housing | 0 none, 1 welding, 2 torque, 3 tester |

The quaternion rotates core (body) coordinates into world coordinates. Body frame: X to the
core's nose (sensor end), Y to the core's left, Z out of the lid. World Z is up; world yaw is
arbitrary (no magnetometer; it is whatever the heading was at power-on, and it drifts).

## Packet B (`0xB2`): tools and housekeeping

| Offset | Type | Field | Scale / meaning |
|---|---|---|---|
| 0 | u8 | type | `0xB2` |
| 1 | u8 | seq | same value as the A packet of the same tick |
| 2 | i32 | torque | N·m × 100 (centi-newton-metres), `(int32_t)(torqueNm * 100)` |
| 6 | i16 | turn | turn angle × 10 (deg), clockwise seen from above is positive |
| 8 | u8 | contactA | station ladder index 1–8 touched (torque: spanner on bolt; tester: probe A), 0 = none |
| 9 | u8 | contactB | tester probe B, 0 = none (always 0 for torque) |
| 10 | i16 | vbat | battery mV (divider reading × 2) |
| 12 | i16 | bus | station BUS mV (≈3300 when nothing is touched) |
| 14 | i16 | speed | travel speed, **integer** mm/s (`clamp16` truncates) |
| 16 | i16 | travel | travel angle × 10 (deg): `atan2(upB.x, upB.z)`; + = top of the tool leans back toward the tail (drag) |
| 18 | i16 | side | side angle × 10 (deg): `atan2(upB.y, upB.z)`. The firmware comment says "+ = top of tool leans to the left", but by the arithmetic + means world-up has a +Y body component: the core's left side is raised and the top leans **right** (DECISIONS D11) |

`upB` is world-up expressed in the body frame: the third row of the rotation matrix of the
quaternion, `[2(q1q3 − q0q2), 2(q0q1 + q2q3), q0² − q1² − q2² + q3²]`.

In tester mode the firmware drives probe A and probe B on **alternate ticks**, so `contactA` is
refreshed on one tick and `contactB` on the next; each holds its last value in between.

## Commands

A command is one ASCII letter, optionally followed by an argument. The BLE callback copies
`value[1..4]` into a 4-byte argument buffer (missing bytes are 0). Floats are IEEE-754 single,
little-endian.

| Letter | Argument | Effect (firmware) |
|---|---|---|
| `Z` | none | gyro calibration: hold still ~2 s (blocks the loop), re-level, buzz 300 ms; saves `gbias` |
| `T` | none | tare the load cell (`read_average(10)`); saves `hxoff`; only with the torque housing |
| `C` | f32 kg | span calibration with a known mass hung at the grip (`read_average(20)`, needs kg > 0.1); saves `hxcpn` |
| `A` | f32 m | torque arm length, accepted if 0.05 < m < 1.0; saves `arm` |
| `Q` | f32 N·m | click target torque, 0 = off; clears the click latch |
| `M` | none | zero the turn angle, clear the click latch, buzz 60 ms |
| `K` | none | start travel-speed calibration (accumulate flow), buzz 60 ms |
| `k` | f32 mm | stop travel calibration with the true distance; needs > 10 mm; saves `kflow` |
| `S` | u8 mask | flow sign: bit0 inverts X, bit1 inverts Y; saves `fsx`, `fsy` |
| `H` | u16 ms | buzz the vibration motor, 10–2000 ms |

**One command at a time.** The firmware stores a single pending command (`pendingCmd`), consumed
once per `loop()` iteration (about every 1 ms, but up to ~2 s while a blocking command such as `Z`,
`T` or `C` runs). A second write that arrives first overwrites the first. The app therefore queues
commands and sends them at least 60 ms apart (DECISIONS D22).

The same letters are accepted on USB serial as text lines (`"C 5.0"`, `"Q 25"`, `"k 150"`, `"H 200"`, `"S 1"`).

The Wi-Fi addition adds **serial-only** `W <password>` (set the access-point password, 8–63
characters) and leaves every build-pack command unchanged.

## Calibration storage (ESP32 NVS, namespace `kakuma`, unchanged)

`gbias` (3 floats), `hxoff` (long), `hxcpn` (float), `arm` (float, default 0.195), `kflow`
(float, default 0.0209), `fsx`, `fsy` (int, default 1). The Wi-Fi addition adds `xport`
(transport mode) and `wifipw` (AP password); it does not touch the existing keys.

## Station resistor ladder (schematic 3)

10 k pull-up to 3.3 V on BUS; touching a point connects its resistor to ground.

| Index | Resistor | Expected mV | Bolt | Terminal |
|---|---|---|---|---|
| 1 | 1 k | 300 | B1 | T1 L-IN |
| 2 | 2.2 k | 595 | B2 | T2 N-IN |
| 3 | 3.3 k | 819 | B3 | T3 E-IN |
| 4 | 4.7 k | 1055 | B4 | T4 L-OUT |
| 5 | 6.8 k | 1336 | B5 | T5 N-OUT |
| 6 | 10 k | 1650 | – | T6 E-OUT |
| 7 | 15 k | 1980 | – | T7 SW-COM |
| 8 | 22 k | 2269 | – | T8 SW-L |

Tolerance ±110 mV. Housing ID (GX16 pin 3, 10 k pull-up): welding 2.2 k → 595 mV, torque
10 k → 1650 mV, tester 22 k → 2269 mV, tolerance ±200 mV.
