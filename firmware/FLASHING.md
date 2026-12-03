# Flashing the Kakuma trainer core

The firmware in `firmware/KakumaTrainerCore/` is the build pack's v1.0 with one addition (Wi-Fi,
marked `[Wi-Fi addition]` in the source). Pins, commands and calibration storage are unchanged, so a
core already calibrated with v1.0 keeps its calibration (the NVS partition is at the same address in
both partition tables).

> Status: compiled in CI and in development; **not yet run on a real core** (the hardware has not
> been built). Check the first boot with the serial monitor as described in step 5.

You need: an ESP32 DevKit V1 (30-pin) with the build-pack wiring, a USB-C data cable, and a
computer. Two parts are flashed: the **firmware** (program) and the **web app** (LittleFS image).

## Option A — Arduino IDE 2 (Windows, macOS, Linux)

1. **Board support.** File › Preferences › Additional boards manager URLs:
   `https://espressif.github.io/arduino-esp32/package_esp32_index.json`. Tools › Board › Boards
   Manager: install **esp32 by Espressif, version 2.0.17** (3.x may also work but is untested).
2. **Libraries** (Tools › Manage Libraries): VL53L1X by Pololu 1.3.1, Bitcraze_PMW3901 1.2,
   HX711 by Bogdan Necula 0.7.5, Adafruit SSD1306 2.5.13 (installs Adafruit GFX and BusIO).
3. **Settings.** Tools › Board: *ESP32 Dev Module*. Tools › Partition Scheme:
   **Huge APP (3MB No OTA/1MB SPIFFS)** — required: the firmware with Bluetooth and Wi-Fi is about
   1.64 MB and does not fit the default 1.25 MB app partition. The "SPIFFS" part holds LittleFS.
4. **Upload the firmware.** Open `KakumaTrainerCore.ino`, press Upload.
5. **Check it.** Tools › Serial Monitor at 115200 baud, press the board's EN button. You should see
   `IMU 1 TOF 1 FLOW 1 OLED 1` and a line like
   `HEAP free=… min=… largest=… transport=0 wifi=1 fs=1 ap=KAKUMA-1A2B`. **Write the `free` number
   down** — it is the memory left with Bluetooth and Wi-Fi both running, which could not be
   measured without hardware (see `docs/limitations.md`). If it is below about 40 000, switch to one
   transport (below).
6. **Upload the web app.** Install the *arduino-littlefs-upload* plugin
   (github.com/earlephilhower/arduino-littlefs-upload: copy the .vsix into `~/.arduinoIDE/plugins/`,
   restart the IDE). The sketch's `data/` folder must contain the gzipped app (`index.html.gz`,
   `a/…`): it is produced by `npm run build:esp` (or download it from a CI run's
   `littlefs-image` artifact). Close the Serial Monitor, then Ctrl+Shift+P ›
   **Upload LittleFS to Pico/ESP8266/ESP32**.

## Option B — command line (Linux / macOS)

```bash
firmware/tools/setup-toolchain.sh
```

```bash
firmware/tools/compile.sh
```

```bash
firmware/tools/build-fs.sh
```

Then, with the core on `/dev/ttyUSB0` (esptool is installed by the toolchain script, or
`pip install esptool`):

```bash
esptool.py --chip esp32 --port /dev/ttyUSB0 --baud 921600 write_flash 0x1000 firmware/build/KakumaTrainerCore.ino.bootloader.bin 0x8000 firmware/build/KakumaTrainerCore.ino.partitions.bin 0x10000 firmware/build/KakumaTrainerCore.ino.bin 0x310000 firmware/build/littlefs.bin
```

(`0xe000` holds `boot_app0.bin` from the esp32 core's `tools/partitions/`; the Arduino IDE writes it
automatically. If you flash from scratch with esptool, add
`0xe000 .arduino/data/packages/esp32/hardware/esp32/2.0.17/tools/partitions/boot_app0.bin`.)

## Using it

- Bluetooth: Chrome or Edge on Android or a computer, at the GitHub Pages address, choose
  *Core by Bluetooth* and pick `KAKUMA-CORE-xxxx`.
- Wi-Fi (any phone, including iPhone): join the Wi-Fi network **KAKUMA-xxxx**, password
  **kakuma-trainer** (default), open **http://192.168.4.1**. Some phones warn "no internet": choose
  to stay connected. The OLED shows the network name and password for 2.5 s at power-on.
- Change the Wi-Fi password: Serial Monitor, send `W yournewpassword` (8–22 characters through the
  serial line buffer), then restart.
- **Choose the transport** (only if memory is tight): put the core flat, hold the core button. At
  3 s it buzzes and calibrates the gyro (as in v1.0). Keep holding: the OLED counts down 5 s, then
  the core switches BT + WIFI → BT ONLY → WIFI ONLY → … and restarts.

## What changed from v1.0

| Area | Change |
|---|---|
| Transport | Wi-Fi access point + WebSocket `/ws` carrying the same 40 bytes (A then B) per tick; commands accepted with the same bytes as a BLE write |
| Web | `esp_http_server` serves `/` and `/a/*` from LittleFS (`.gz` + `Content-Encoding: gzip`), `/api/info` JSON |
| NVS | new keys `xport` (transport), `wifipw` (password); existing keys untouched |
| Serial | new `W <password>` (serial only) |
| Button | after the existing 3 s gyro calibration, keep holding ~5 s more to change transport |
| OLED | start-up screen (network, password, free heap); header shows `WF:ON` when a Wi-Fi client is connected and Bluetooth is not |
| Partition | Huge APP (3 MB app / 896 KB LittleFS) |
