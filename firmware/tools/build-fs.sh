#!/usr/bin/env bash
# Builds the LittleFS image of the gzipped web app for the core (huge_app partition table:
# "spiffs" data partition at 0x310000, 0xE0000 bytes). Needs Node 20+ and the toolchain from
# setup-toolchain.sh (for mklittlefs). Output: firmware/build/littlefs.bin
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
AD="${ARDUINO_HOME:-$ROOT/.arduino}"
cd "$ROOT"
npm run build:esp
MK=$(find "$AD/data/packages/esp32/tools/mklittlefs" -name mklittlefs -type f | head -1)
mkdir -p firmware/build
"$MK" -c firmware/KakumaTrainerCore/data -b 4096 -p 256 -s 0xE0000 firmware/build/littlefs.bin
ls -l firmware/build/littlefs.bin
echo "Flash with: esptool.py --chip esp32 --baud 921600 write_flash 0x310000 firmware/build/littlefs.bin"
