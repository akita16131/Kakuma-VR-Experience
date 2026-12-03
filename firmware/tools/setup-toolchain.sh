#!/usr/bin/env bash
# Installs arduino-cli, the esp32 Arduino core 2.0.17 (only the parts needed to build for the
# classic ESP32) and the build-pack libraries, at pinned versions, with SHA-256 checks.
#
# It deliberately uses only GitHub release assets and public git clones, so it works both in
# GitHub Actions and behind proxies that block downloads.arduino.cc (where `arduino-cli core
# install` cannot fetch its own index). Idempotent.
#
#   firmware/tools/setup-toolchain.sh      # installs into ./.arduino at the repo root
#
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
AD="${ARDUINO_HOME:-$ROOT/.arduino}"
CLI_VER=1.1.1
CORE_VER=2.0.17
PKG="$AD/data/packages/esp32"
mkdir -p "$AD/bin" "$AD/downloads" "$AD/user/libraries" "$PKG/hardware/esp32" "$PKG/tools"

fetch() { # url file sha256
  local f="$AD/downloads/$2"
  if [ ! -f "$f" ] || ! echo "$3  $f" | sha256sum -c --quiet - 2>/dev/null; then
    curl -fsSL --retry 4 -o "$f" "$1"
    echo "$3  $f" | sha256sum -c --quiet -
  fi
  echo "$f"
}

if [ ! -x "$AD/bin/arduino-cli" ]; then
  curl -fsSL --retry 4 -o "$AD/downloads/arduino-cli.tgz" "https://github.com/arduino/arduino-cli/releases/download/v${CLI_VER}/arduino-cli_${CLI_VER}_Linux_64bit.tar.gz"
  tar -xzf "$AD/downloads/arduino-cli.tgz" -C "$AD/bin" arduino-cli
fi

# Platform
if [ ! -f "$PKG/hardware/esp32/$CORE_VER/platform.txt" ]; then
  f=$(fetch "https://github.com/espressif/arduino-esp32/releases/download/$CORE_VER/esp32-$CORE_VER.zip" esp32-$CORE_VER.zip \
      1f8658d4b18a8001ce782142ad08164af2991d70b83a147c3437a6ee30a9b225)
  rm -rf "$AD/tmp" && mkdir -p "$AD/tmp" && (cd "$AD/tmp" && unzip -q "$f")
  mv "$AD/tmp/esp32-$CORE_VER" "$PKG/hardware/esp32/$CORE_VER"
fi

tool() { # name version url file sha
  local dest="$PKG/tools/$1/$2"
  [ -d "$dest" ] && return 0
  local f; f=$(fetch "$3" "$4" "$5")
  rm -rf "$AD/tmp" && mkdir -p "$AD/tmp" && tar -xzf "$f" -C "$AD/tmp"
  mkdir -p "$(dirname "$dest")"
  local inner; inner=$(find "$AD/tmp" -mindepth 1 -maxdepth 1 -type d | head -1)
  mv "$inner" "$dest"
}
tool xtensa-esp32-elf-gcc esp-2021r2-patch5-8.4.0 \
  https://github.com/espressif/crosstool-NG/releases/download/esp-2021r2-patch5/xtensa-esp32-elf-gcc8_4_0-esp-2021r2-patch5-linux-amd64.tar.gz \
  xtensa-esp32-elf-gcc.tgz 8ef14e0409c2011b41e504a30f70d3e35287313a795d1f2462ad2cd0e2052d37
tool esptool_py 4.5.1 \
  https://github.com/espressif/arduino-esp32/releases/download/2.0.7/esptool-v4.5.1-src.tar.gz \
  esptool.tgz aa06831a7d88d8ccde4ea21241e983a08dbdae967290e181658b0d18bffc8f86
tool mklittlefs 3.0.0-gnu12-dc7f933 \
  https://github.com/earlephilhower/esp-quick-toolchain/releases/download/3.0.0-gnu12/x86_64-linux-gnu.mklittlefs-c41e51a.200706.tar.gz \
  mklittlefs.tgz 66e84dda0aad747517da3785125e05738a540948aab2b7eaa02855167a1eea53
rm -rf "$AD/tmp"

# arduino-cli's own builtin tools (normally fetched from downloads.arduino.cc)
BI="$AD/data/packages/builtin/tools"
builtin() { # name version url file sha flatdir
  local dest="$BI/$1/$2"; [ -d "$dest" ] && return 0
  local f; f=$(fetch "$3" "$4" "$5"); mkdir -p "$dest"
  case "$4" in *.bz2) tar -xjf "$f" -C "$dest" ;; *) tar -xzf "$f" -C "$dest" ;; esac
  if [ -n "${6:-}" ] && [ -d "$dest/$6" ]; then mv "$dest/$6"/* "$dest/" && rmdir "$dest/$6"; fi
}
builtin ctags 5.8-arduino11 \
  https://github.com/arduino/ctags/releases/download/5.8-arduino11/ctags-5.8-arduino11-x86_64-pc-linux-gnu.tar.bz2 \
  ctags.tar.bz2 34f3e5fa9c131eabe407d2a86fb5600c3c3fd0aea007c16ae1dbb7e365e52a23
builtin serial-discovery 1.4.1 \
  https://github.com/arduino/serial-discovery/releases/download/v1.4.1/serial-discovery_v1.4.1_Linux_64bit.tar.gz \
  serial-discovery.tgz 519a87afd092307b9618048dbc3d5c888dd93a1ec635148a5d563623ab64abf1 serial-discovery_linux_amd64
builtin mdns-discovery 1.0.9 \
  https://github.com/arduino/mdns-discovery/releases/download/v1.0.9/mdns-discovery_v1.0.9_Linux_64bit.tar.gz \
  mdns-discovery.tgz a4bf9e46a15487ec729f98c23f05b2d772feaa82789c1d12a485be9acb77b48a mdns-discovery_linux_amd64
builtin serial-monitor 0.14.1 \
  https://github.com/arduino/serial-monitor/releases/download/v0.14.1/serial-monitor_v0.14.1_Linux_64bit.tar.gz \
  serial-monitor.tgz a646500ca2e719cd41eadd9ce3987d94a9bf232beb5b345e767fc2f48ccfbb5b serial-monitor_linux_amd64

# esptool from source needs pyserial importable (only elf2image is used when compiling)
python3 -c "import serial" 2>/dev/null || python3 -m pip install --quiet pyserial

cat > "$AD/arduino-cli.yaml" <<YAML
directories:
  data: $AD/data
  downloads: $AD/downloads
  user: $AD/user
updater:
  enable_notification: false
YAML

# Build-pack libraries (named in the firmware header), pinned to release tags.
clone() { # dir url tag
  [ -d "$AD/user/libraries/$1" ] || git -c advice.detachedHead=false clone -q --depth 1 --branch "$3" "$2" "$AD/user/libraries/$1"
}
clone VL53L1X            https://github.com/pololu/vl53l1x-arduino.git            1.3.1
clone Bitcraze_PMW3901   https://github.com/bitcraze/Bitcraze_PMW3901.git         1.2
clone HX711              https://github.com/bogde/HX711.git                       0.7.5
clone Adafruit_SSD1306   https://github.com/adafruit/Adafruit_SSD1306.git         2.5.13
clone Adafruit_GFX       https://github.com/adafruit/Adafruit-GFX-Library.git     1.11.11
clone Adafruit_BusIO     https://github.com/adafruit/Adafruit_BusIO.git           1.16.2
echo "toolchain ready: $AD/bin/arduino-cli --config-file $AD/arduino-cli.yaml"
