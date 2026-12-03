#!/usr/bin/env bash
# Compiles the firmware for the ESP32 Dev Module with the Huge APP partition scheme (3 MB app,
# 896 KB LittleFS) and prints the real sizes. Run firmware/tools/setup-toolchain.sh first.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
AD="${ARDUINO_HOME:-$ROOT/.arduino}"
CLI="$AD/bin/arduino-cli --config-file $AD/arduino-cli.yaml"
OUT="$ROOT/firmware/build"
mkdir -p "$OUT"
$CLI compile --fqbn esp32:esp32:esp32:PartitionScheme=huge_app --warnings default --output-dir "$OUT" "$ROOT/firmware/KakumaTrainerCore" 2>&1 | grep -v "^\s*$" | tee "$OUT/compile.log" | tail -4
