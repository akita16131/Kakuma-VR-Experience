/*
  Kakuma Practical Skills Trainer - Wi-Fi transport (addition to the build-pack firmware v1.0)

  One protocol, two transports: the core keeps its Bluetooth LE service exactly as in the build
  pack and also offers a Wi-Fi access point, KAKUMA-xxxx (same xxxx as KAKUMA-CORE-xxxx):
    - http://192.168.4.1/      the trainer web app, gzipped in the LittleFS partition
    - ws://192.168.4.1/ws      every 20 ms tick: one binary message = packet A (0xA1) followed by
                               packet B (0xB2), 40 bytes, byte-identical to the BLE notifications
                               client -> core: the same command bytes as a BLE write ("Q" + float...)
    - http://192.168.4.1/api/info   JSON: name, firmware, free heap, transport mode, clients
  Uses the ESP-IDF HTTP server built into the Arduino-ESP32 core (WebSocket support is compiled in),
  so no extra library is needed.
*/
#pragma once
#include <Arduino.h>

enum Transport : uint8_t { XPORT_BOTH = 0, XPORT_BLE = 1, XPORT_WIFI = 2 };

// called with the raw bytes of a command received over the WebSocket (same layout as a BLE write)
typedef void (*CommandSink)(const uint8_t *data, size_t len);

bool wifiBegin(const char *ssid, const char *password, CommandSink sink);
void wifiBroadcast(const uint8_t *a, const uint8_t *b);   // packets A and B of one tick
uint8_t wifiClients();                                     // open WebSocket clients
bool wifiFsOk();                                           // LittleFS mounted with the app
