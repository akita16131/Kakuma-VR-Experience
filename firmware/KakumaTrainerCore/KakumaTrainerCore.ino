/*
  Kakuma Practical Skills Trainer - Master Sensory Core firmware  v1.0 + Wi-Fi addition (v1.1)
  Board:  ESP32 Dev Module (ESP-WROOM-32, 30-pin DevKit V1)
  Arduino-ESP32 core 2.0.x or 3.x  (Tools > Board > esp32 > "ESP32 Dev Module")
  Libraries (Library Manager):
     VL53L1X            by Pololu
     Bitcraze_PMW3901   by Bitcraze
     HX711              by Bogdan Necula (bogde)
     Adafruit SSD1306   by Adafruit   (installs Adafruit GFX too)
  The MPU-6050 is driven with raw registers below (no library), so cheap clones
  that report a different WHO_AM_I still work.

  What it does
   - Reads which housing is attached (ID resistor on GX16 pin 3) and switches mode.
   - Fuses gyro + accelerometer (Madgwick IMU filter) at 200 Hz.
   - Reads laser range (VL53L1X, 50 Hz) and optical flow (PMW3901, 100 Hz).
   - Torque housing: reads the load cell (HX711), computes torque and turn angle,
     buzzes like a click-type torque wrench at the target torque.
   - Torque/tester housings: identifies which bolt/terminal is touched (resistor ladder).
   - Streams two 20-byte packets at 50 Hz each over Bluetooth LE, prints CSV on
     USB serial (115200) and shows live values on the OLED, so every sensor can be
     tested without the phone app.

  [Wi-Fi addition, v1.1] Everything above is unchanged. Added (see WifiTransport.h):
   - Wi-Fi access point KAKUMA-xxxx (password in NVS key "wifipw", default "kakuma-trainer",
     change it with the serial command "W newpassword"), serving the gzipped web app from the
     LittleFS partition at http://192.168.4.1/ and the same packets/commands over ws://192.168.4.1/ws.
   - BLE and Wi-Fi run together by default. If memory proves tight on a real core, the transport
     can be chosen: hold the core button ~8 s (the gyro calibrates at 3 s as before; keep holding
     and the OLED counts down) to cycle BOTH -> BLE only -> Wi-Fi only (NVS key "xport", reboots).
   - Free heap after setup is printed on USB serial and shown on the start-up screen.
   - Partition scheme: Tools > Partition Scheme > "Huge APP (3MB No OTA/1MB SPIFFS)".
   New NVS keys only ("xport", "wifipw"); the build pack's pins, keys and commands are unchanged.
*/
#include <Arduino.h>
#include <Wire.h>
#include <SPI.h>
#include <Preferences.h>
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>
#include <VL53L1X.h>
#include <Bitcraze_PMW3901.h>
#include <HX711.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include "WifiTransport.h"   // [Wi-Fi addition]

// ------------------------------------------------------------------ PINS ---
const int PIN_SDA = 21, PIN_SCL = 22;
const int PIN_FLOW_CS = 5;              // SPI: SCK 18, MISO 19, MOSI 23
const int PIN_HAPTIC = 25;
const int PIN_BTN = 27;                 // core button to GND
const int PIN_VBAT = 35;                // battery through 100k/100k divider
const int PIN_ID = 34;                  // GX16 pin 3, 10k pull-up on the core
const int PIN_D1 = 26;                  // GX16 pin 4
const int PIN_D2 = 33;                  // GX16 pin 5
const int PIN_BUS = 32;                 // GX16 pin 6, 10k pull-up on the core
const int PIN_D4 = 14;                  // GX16 pin 7, housing button to GND

// --------------------------------------------------------------- MODES -----
enum Housing : uint8_t { H_NONE = 0, H_WELD = 1, H_TORQUE = 2, H_TESTER = 3 };
const char *HNAME[] = {"NO TOOL", "WELDING", "TORQUE", "TESTER"};
// ID resistor -> expected mV with a 10k pull-up to 3.3 V
const int ID_MV_WELD = 595, ID_MV_TORQUE = 1650, ID_MV_TESTER = 2269, ID_TOL = 200;
// Station ladder: index 1..8 -> 1k, 2.2k, 3.3k, 4.7k, 6.8k, 10k, 15k, 22k
const int LADDER_MV[9] = {0, 300, 595, 819, 1055, 1336, 1650, 1980, 2269};
const int LADDER_TOL = 110;

// --------------------------------------------------------------- BLE -------
#define SVC_UUID  "6e4a0001-7d3c-4b2a-9f00-4b414b554d41"
#define DATA_UUID "6e4a0002-7d3c-4b2a-9f00-4b414b554d41"   // notify, packets A and B
#define CMD_UUID  "6e4a0003-7d3c-4b2a-9f00-4b414b554d41"   // write, commands
BLECharacteristic *chData = nullptr;
volatile bool bleConnected = false;

// [Wi-Fi addition]
const char *KAKUMA_FW_VERSION = "1.1-wifi";
uint8_t transportMode = XPORT_BOTH;
bool wifiUp = false;
char apName[24] = "";
String wifiPassword;
uint32_t heapAfterSetup = 0;

// ------------------------------------------------------------- OBJECTS -----
VL53L1X tof;
Bitcraze_PMW3901 flow(PIN_FLOW_CS);
HX711 scale;
Adafruit_SSD1306 oled(128, 64, &Wire, -1);
Preferences prefs;
bool haveTof = false, haveFlow = false, haveOled = false, haveImu = false, haveScale = false;

// ------------------------------------------------------------- STATE -------
Housing housing = H_NONE;
float q0 = 1, q1 = 0, q2 = 0, q3 = 0;          // orientation quaternion
float gBias[3] = {0, 0, 0};                     // gyro bias, deg/s
float gyr[3], acc[3];                           // latest, deg/s and g
float upB[3] = {0, 0, 1};                       // world "up" in the core frame
float wVert = 0;                                // rotation rate about vertical, deg/s
uint16_t distMm = 0; bool distValid = false; uint32_t distT = 0;
int32_t flowAccX = 0, flowAccY = 0; bool flowValid = false;
float travelSpeed = 0;                          // mm/s, filtered
float kFlow = 0.0209f;                          // rad per flow count (calibrate!)
int flowSignX = 1, flowSignY = 1;
bool flowCal = false; double flowCalSum = 0;    // flow calibration accumulator
long hxOffset = 0; float hxCountsPerN = 0;      // load-cell calibration
float torqueArmM = 0.195f;                      // bolt centre to grip mark, metres
float torqueNm = 0, turnDeg = 0, targetNm = 0;
bool clicked = false;
uint8_t contactA = 0, contactB = 0; int busMv = 3300;
int vbatMv = 0;
uint32_t hapticUntil = 0;
uint8_t seq = 0;

// ============================================================== MPU-6050 ===
const uint8_t MPU = 0x68;
void mpuWrite(uint8_t r, uint8_t v) { Wire.beginTransmission(MPU); Wire.write(r); Wire.write(v); Wire.endTransmission(); }
bool mpuInit() {
  Wire.beginTransmission(MPU);
  if (Wire.endTransmission() != 0) return false;
  mpuWrite(0x6B, 0x01);  // wake, clock = gyro X PLL
  delay(50);
  mpuWrite(0x1A, 0x03);  // DLPF 44 Hz
  mpuWrite(0x19, 0x04);  // sample rate 200 Hz
  mpuWrite(0x1B, 0x08);  // gyro +-500 dps  (65.5 LSB per dps)
  mpuWrite(0x1C, 0x08);  // accel +-4 g     (8192 LSB per g)
  return true;
}
bool mpuRead() {
  Wire.beginTransmission(MPU); Wire.write(0x3B);
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom(MPU, (uint8_t)14) != 14) return false;
  int16_t v[7];
  for (int i = 0; i < 7; i++) { uint8_t hi = Wire.read(); uint8_t lo = Wire.read(); v[i] = (int16_t)((hi << 8) | lo); }
  // Board mounted with its printed X arrow to the core's nose and Y arrow to the left side.
  acc[0] = v[0] / 8192.0f; acc[1] = v[1] / 8192.0f; acc[2] = v[2] / 8192.0f;
  gyr[0] = v[4] / 65.5f - gBias[0]; gyr[1] = v[5] / 65.5f - gBias[1]; gyr[2] = v[6] / 65.5f - gBias[2];
  return true;
}

// Madgwick IMU update (gyro in rad/s, accel any units)
void madgwick(float gx, float gy, float gz, float ax, float ay, float az, float dt) {
  const float beta = 0.08f;
  float qDot1 = 0.5f * (-q1 * gx - q2 * gy - q3 * gz);
  float qDot2 = 0.5f * (q0 * gx + q2 * gz - q3 * gy);
  float qDot3 = 0.5f * (q0 * gy - q1 * gz + q3 * gx);
  float qDot4 = 0.5f * (q0 * gz + q1 * gy - q2 * gx);
  float n = sqrtf(ax * ax + ay * ay + az * az);
  if (n > 0.5f && n < 1.5f) {        // ignore the accelerometer during sharp knocks
    ax /= n; ay /= n; az /= n;
    float _2q0 = 2 * q0, _2q1 = 2 * q1, _2q2 = 2 * q2, _2q3 = 2 * q3;
    float _4q0 = 4 * q0, _4q1 = 4 * q1, _4q2 = 4 * q2, _8q1 = 8 * q1, _8q2 = 8 * q2;
    float q0q0 = q0 * q0, q1q1 = q1 * q1, q2q2 = q2 * q2, q3q3 = q3 * q3;
    float s0 = _4q0 * q2q2 + _2q2 * ax + _4q0 * q1q1 - _2q1 * ay;
    float s1 = _4q1 * q3q3 - _2q3 * ax + 4 * q0q0 * q1 - _2q0 * ay - _4q1 + _8q1 * q1q1 + _8q1 * q2q2 + _4q1 * az;
    float s2 = 4 * q0q0 * q2 + _2q0 * ax + _4q2 * q3q3 - _2q3 * ay - _4q2 + _8q2 * q1q1 + _8q2 * q2q2 + _4q2 * az;
    float s3 = 4 * q1q1 * q3 - _2q1 * ax + 4 * q2q2 * q3 - _2q2 * ay;
    float sn = sqrtf(s0 * s0 + s1 * s1 + s2 * s2 + s3 * s3);
    if (sn > 0) { s0 /= sn; s1 /= sn; s2 /= sn; s3 /= sn;
      qDot1 -= beta * s0; qDot2 -= beta * s1; qDot3 -= beta * s2; qDot4 -= beta * s3; }
  }
  q0 += qDot1 * dt; q1 += qDot2 * dt; q2 += qDot3 * dt; q3 += qDot4 * dt;
  float qn = sqrtf(q0 * q0 + q1 * q1 + q2 * q2 + q3 * q3);
  q0 /= qn; q1 /= qn; q2 /= qn; q3 /= qn;
  // world up (0,0,1) expressed in the body frame = third row of the rotation matrix
  upB[0] = 2 * (q1 * q3 - q0 * q2);
  upB[1] = 2 * (q0 * q1 + q2 * q3);
  upB[2] = q0 * q0 - q1 * q1 - q2 * q2 + q3 * q3;
}

void calibrateGyro() {               // hold still ~2 s
  float s[3] = {0, 0, 0}; int n = 0;
  float saved[3] = {gBias[0], gBias[1], gBias[2]};
  gBias[0] = gBias[1] = gBias[2] = 0;
  uint32_t t0 = millis();
  while (millis() - t0 < 2000) { if (mpuRead()) { s[0] += gyr[0]; s[1] += gyr[1]; s[2] += gyr[2]; n++; } delay(5); }
  if (n > 50) { for (int i = 0; i < 3; i++) gBias[i] = s[i] / n; }
  else { for (int i = 0; i < 3; i++) gBias[i] = saved[i]; }
  prefs.putBytes("gbias", gBias, sizeof(gBias));
  q0 = 1; q1 = q2 = q3 = 0;           // re-level quickly
  for (int i = 0; i < 300; i++) { if (mpuRead()) madgwick(0, 0, 0, acc[0], acc[1], acc[2], 0.05f); }
}

// ================================================================ HELPERS ===
int readMv(int pin) { long s = 0; for (int i = 0; i < 8; i++) s += analogReadMilliVolts(pin); return s / 8; }
uint8_t ladderIndex(int mv) {
  for (int i = 1; i <= 8; i++) if (abs(mv - LADDER_MV[i]) <= LADDER_TOL) return i;
  return 0;
}
Housing detectHousing() {
  int mv = readMv(PIN_ID);
  if (abs(mv - ID_MV_WELD) < ID_TOL) return H_WELD;
  if (abs(mv - ID_MV_TORQUE) < ID_TOL) return H_TORQUE;
  if (abs(mv - ID_MV_TESTER) < ID_TOL) return H_TESTER;
  return H_NONE;
}
void buzz(uint16_t ms) { digitalWrite(PIN_HAPTIC, HIGH); hapticUntil = millis() + ms; }

void enterHousing(Housing h) {
  housing = h;
  pinMode(PIN_D1, INPUT); pinMode(PIN_D2, INPUT);
  haveScale = false;
  if (h == H_TORQUE) {
    scale.begin(PIN_D1, PIN_D2);          // DOUT, SCK
    uint32_t t0 = millis();
    while (!scale.is_ready() && millis() - t0 < 1500) delay(10);
    haveScale = scale.is_ready();
    turnDeg = 0; clicked = false;
  }
  buzz(h == H_NONE ? 60 : 180);
}

// ================================================================ BLE =======
class SrvCb : public BLEServerCallbacks {
  void onConnect(BLEServer *s) override { bleConnected = true; }
  void onDisconnect(BLEServer *s) override { bleConnected = false; BLEDevice::startAdvertising(); }
};
float f32(const uint8_t *p) { float f; memcpy(&f, p, 4); return f; }
volatile char pendingCmd = 0; uint8_t pendingArg[4];
class CmdCb : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic *c) override {
    auto v = c->getValue();
    if (v.length() < 1) return;
    for (int i = 0; i < 4; i++) pendingArg[i] = (v.length() > (size_t)(i + 1)) ? (uint8_t)v[i + 1] : 0;
    pendingCmd = (char)v[0];
  }
};
// [Wi-Fi addition] a WebSocket message is treated exactly like a BLE write (CmdCb::onWrite)
void wsCommand(const uint8_t *v, size_t len) {
  if (len < 1) return;
  for (int i = 0; i < 4; i++) pendingArg[i] = (len > (size_t)(i + 1)) ? v[i + 1] : 0;
  pendingCmd = (char)v[0];
}

void setupBle() {
  char name[24];
  uint64_t mac = ESP.getEfuseMac();
  snprintf(name, sizeof(name), "KAKUMA-CORE-%04X", (unsigned)(mac >> 32) & 0xFFFF);
  BLEDevice::init(name);
  BLEDevice::setMTU(64);
  BLEServer *srv = BLEDevice::createServer();
  srv->setCallbacks(new SrvCb());
  BLEService *svc = srv->createService(SVC_UUID);
  chData = svc->createCharacteristic(DATA_UUID, BLECharacteristic::PROPERTY_NOTIFY | BLECharacteristic::PROPERTY_READ);
  chData->addDescriptor(new BLE2902());
  BLECharacteristic *chCmd = svc->createCharacteristic(CMD_UUID, BLECharacteristic::PROPERTY_WRITE | BLECharacteristic::PROPERTY_WRITE_NR);
  chCmd->setCallbacks(new CmdCb());
  svc->start();
  BLEAdvertising *adv = BLEDevice::getAdvertising();
  adv->addServiceUUID(SVC_UUID);
  adv->setScanResponse(true);
  BLEDevice::startAdvertising();
}
void put16(uint8_t *b, int i, int16_t v) { b[i] = v & 0xFF; b[i + 1] = (v >> 8) & 0xFF; }
int16_t clamp16(float v) { return (int16_t)constrain(v, -32767.0f, 32767.0f); }

void sendPackets() {
  uint8_t a[20] = {0}, b[20] = {0};
  a[0] = 0xA1; a[1] = seq;
  put16(a, 2, clamp16(q0 * 10000)); put16(a, 4, clamp16(q1 * 10000));
  put16(a, 6, clamp16(q2 * 10000)); put16(a, 8, clamp16(q3 * 10000));
  put16(a, 10, (int16_t)(distValid ? distMm : 0));
  put16(a, 12, clamp16(flowAccX)); put16(a, 14, clamp16(flowAccY));
  flowAccX = flowAccY = 0;
  put16(a, 16, clamp16(wVert * 10));
  a[18] = (distValid ? 1 : 0) | (flowValid ? 2 : 0) | (digitalRead(PIN_BTN) == LOW ? 4 : 0) |
          (digitalRead(PIN_D4) == LOW ? 8 : 0) | (bleConnected ? 16 : 0) | (clicked ? 32 : 0);
  a[19] = housing;
  float travel = atan2f(upB[0], upB[2]) * 57.2958f;     // + = top of tool leans back toward the tail (drag)
  float side = atan2f(upB[1], upB[2]) * 57.2958f;       // + = top of tool leans to the left
  b[0] = 0xB2; b[1] = seq;
  int32_t cNm = (int32_t)(torqueNm * 100);
  memcpy(&b[2], &cNm, 4);
  put16(b, 6, clamp16(turnDeg * 10));
  b[8] = contactA; b[9] = contactB;
  put16(b, 10, (int16_t)vbatMv); put16(b, 12, (int16_t)busMv);
  put16(b, 14, clamp16(travelSpeed)); put16(b, 16, clamp16(travel * 10)); put16(b, 18, clamp16(side * 10));
  if (bleConnected && chData) {
    chData->setValue(a, 20); chData->notify();
    chData->setValue(b, 20); chData->notify();
  }
  if (wifiUp) wifiBroadcast(a, b);   // [Wi-Fi addition] same bytes over the WebSocket
  seq++;
}

// ================================================================ COMMANDS ==
void handleCommand(char c, const uint8_t *arg) {
  switch (c) {
    case 'Z': calibrateGyro(); buzz(300); break;                           // hold still
    case 'T': if (haveScale) { hxOffset = scale.read_average(10); prefs.putLong("hxoff", hxOffset); buzz(150); } break;
    case 'C': {                                                            // known mass in kg hung at the grip
      float kg = f32(arg);
      if (haveScale && kg > 0.1f) { long r = scale.read_average(20); hxCountsPerN = (r - hxOffset) / (kg * 9.81f);
        prefs.putFloat("hxcpn", hxCountsPerN); buzz(300); }
    } break;
    case 'A': { float m = f32(arg); if (m > 0.05f && m < 1.0f) { torqueArmM = m; prefs.putFloat("arm", m); } } break;
    case 'Q': targetNm = f32(arg); clicked = false; break;                 // target torque, 0 = off
    case 'M': turnDeg = 0; clicked = false; buzz(60); break;               // zero the turn angle
    case 'K': flowCal = true; flowCalSum = 0; buzz(60); break;             // start travel calibration
    case 'k': {                                                            // stop: true distance in mm
      float mm = f32(arg);
      if (flowCal && flowCalSum > 1 && mm > 10) { kFlow = mm / flowCalSum; prefs.putFloat("kflow", kFlow); buzz(300); }
      flowCal = false;
    } break;
    case 'S': flowSignX = (arg[0] & 1) ? -1 : 1; flowSignY = (arg[0] & 2) ? -1 : 1;
              prefs.putInt("fsx", flowSignX); prefs.putInt("fsy", flowSignY); break;
    case 'H': { uint16_t ms = arg[0] | (arg[1] << 8); buzz(constrain(ms, 10, 2000)); } break;
  }
}

// ================================================================ OLED ======
void drawOled() {
  if (!haveOled) return;
  oled.clearDisplay(); oled.setTextSize(1); oled.setTextColor(SSD1306_WHITE);
  oled.setCursor(0, 0);
  oled.printf("%s  %s", HNAME[housing], bleConnected ? "BT:ON" : (wifiUp && wifiClients()) ? "WF:ON" : "BT:--");  // [Wi-Fi addition] WF:ON
  int pct = constrain(map(vbatMv, 3300, 4150, 0, 100), 0, 100);
  oled.setCursor(98, 0); oled.printf("%3d%%", pct);
  oled.setCursor(0, 14);
  float travel = atan2f(upB[0], upB[2]) * 57.2958f, side = atan2f(upB[1], upB[2]) * 57.2958f;
  if (housing == H_TORQUE) {
    oled.setTextSize(2); oled.printf("%5.1f Nm", torqueNm); oled.setTextSize(1);
    oled.setCursor(0, 34); oled.printf("turn %6.1f deg", turnDeg);
    oled.setCursor(0, 46); oled.printf("bolt %s%d  target %.0f", contactA ? "B" : "-", contactA, targetNm);
    if (!haveScale) { oled.setCursor(0, 56); oled.print("HX711 NOT FOUND"); }
  } else if (housing == H_TESTER) {
    oled.printf("probe A: %s%d", contactA ? "T" : "-", contactA);
    oled.setCursor(0, 26); oled.printf("probe B: %s%d", contactB ? "T" : "-", contactB);
    oled.setCursor(0, 38); oled.printf("bus %4d mV", busMv);
    oled.setCursor(0, 50); oled.printf("TEST btn: %s", digitalRead(PIN_D4) == LOW ? "PRESSED" : "-");
  } else {
    oled.printf("travel %+5.1f side %+5.1f", travel, side);
    oled.setCursor(0, 26); oled.printf("dist %s%4u mm", distValid ? "" : "?", distMm);
    oled.setCursor(0, 38); oled.printf("speed %5.1f mm/s", travelSpeed);
    oled.setCursor(0, 50); oled.printf("tof:%c flow:%c imu:%c", haveTof ? 'Y' : 'N', haveFlow ? 'Y' : 'N', haveImu ? 'Y' : 'N');
  }
  oled.display();
}

// ================================================================ SETUP =====
void setup() {
  Serial.begin(115200);
  pinMode(PIN_HAPTIC, OUTPUT); digitalWrite(PIN_HAPTIC, LOW);
  pinMode(PIN_BTN, INPUT_PULLUP); pinMode(PIN_D4, INPUT_PULLUP);
  pinMode(PIN_ID, INPUT); pinMode(PIN_BUS, INPUT); pinMode(PIN_VBAT, INPUT);
  analogReadResolution(12);

  prefs.begin("kakuma", false);
  if (prefs.getBytesLength("gbias") == sizeof(gBias)) prefs.getBytes("gbias", gBias, sizeof(gBias));
  hxOffset = prefs.getLong("hxoff", 0); hxCountsPerN = prefs.getFloat("hxcpn", 0);
  torqueArmM = prefs.getFloat("arm", 0.195f); kFlow = prefs.getFloat("kflow", 0.0209f);
  flowSignX = prefs.getInt("fsx", 1); flowSignY = prefs.getInt("fsy", 1);

  Wire.begin(PIN_SDA, PIN_SCL); Wire.setClock(400000);
  haveOled = oled.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  if (haveOled) { oled.clearDisplay(); oled.setTextColor(SSD1306_WHITE); oled.setCursor(0, 0); oled.print("Kakuma Trainer\nstarting..."); oled.display(); }
  haveImu = mpuInit();
  tof.setTimeout(100);
  haveTof = tof.init();
  if (haveTof) { tof.setDistanceMode(VL53L1X::Short); tof.setMeasurementTimingBudget(20000); tof.startContinuous(20); }
  haveFlow = flow.begin();

  Serial.printf("IMU %d  TOF %d  FLOW %d  OLED %d\n", haveImu, haveTof, haveFlow, haveOled);
  // [Wi-Fi addition] transport choice, access point, web app
  transportMode = prefs.getUChar("xport", XPORT_BOTH);
  if (transportMode > XPORT_WIFI) transportMode = XPORT_BOTH;
  wifiPassword = prefs.getString("wifipw", "kakuma-trainer");
  snprintf(apName, sizeof(apName), "KAKUMA-%04X", (unsigned)(ESP.getEfuseMac() >> 32) & 0xFFFF);
  if (transportMode != XPORT_WIFI) setupBle();
  if (transportMode != XPORT_BLE) wifiUp = wifiBegin(apName, wifiPassword.c_str(), wsCommand);
  if (haveImu && digitalRead(PIN_BTN) == LOW) calibrateGyro();          // hold button at power-on = calibrate
  else if (haveImu) { for (int i = 0; i < 400; i++) { if (mpuRead()) madgwick(0, 0, 0, acc[0], acc[1], acc[2], 0.05f); } }
  enterHousing(detectHousing());
  // [Wi-Fi addition] memory headroom report and start-up screen
  heapAfterSetup = ESP.getFreeHeap();
  Serial.printf("HEAP free=%u min=%u largest=%u  transport=%u  wifi=%d fs=%d  ap=%s\n", heapAfterSetup, (unsigned)ESP.getMinFreeHeap(),
                (unsigned)ESP.getMaxAllocHeap(), transportMode, wifiUp, wifiFsOk(), apName);
  if (haveOled) {
    static const char *XN[] = {"BT + WIFI", "BT ONLY", "WIFI ONLY"};
    oled.clearDisplay(); oled.setTextSize(1); oled.setCursor(0, 0);
    oled.printf("Kakuma Trainer %s\n%s\n", KAKUMA_FW_VERSION, XN[transportMode]);
    if (wifiUp) oled.printf("%s\npw %s\n192.168.4.1\n", apName, wifiPassword.c_str());
    oled.printf("heap %uk %s\nhold btn 8s: mode", heapAfterSetup / 1024, wifiUp && !wifiFsOk() ? "NO APP" : "");
    oled.display();
    delay(2500);
  }
}

// ================================================================ LOOP ======
void loop() {
  static uint32_t tImu = 0, tFlow = 0, tSend = 0, tSlow = 0, tOled = 0, tPrint = 0, btnDown = 0;
  static bool drivingA = true;
  uint32_t now = micros();

  if (pendingCmd) { char c = pendingCmd; pendingCmd = 0; handleCommand(c, pendingArg); }
  // Same commands from the USB Serial Monitor (115200, newline): e.g. "C 5.0", "T", "Q 25", "k 150"
  if (Serial.available()) {
    static char line[24]; static uint8_t n = 0;
    char ch = Serial.read();
    if (ch == '\n' || ch == '\r') {
      if (n > 0) {
        line[n] = 0; uint8_t arg[4] = {0, 0, 0, 0};
        float f = (n > 1) ? atof(line + 1) : 0.0f;
        if (line[0] == 'W') {   // [Wi-Fi addition] serial only: set the access-point password
          String pw = String(line + 1); pw.trim();   // the 24-char line buffer allows up to 22
          if (pw.length() >= 8) { prefs.putString("wifipw", pw); Serial.println("OK W (restart to apply)"); }
          else Serial.println("ERR W needs at least 8 characters");
        } else {
        if (line[0] == 'H') { uint16_t ms = (uint16_t)f; arg[0] = ms & 0xFF; arg[1] = ms >> 8; }
        else if (line[0] == 'S') { arg[0] = (uint8_t)f; }
        else memcpy(arg, &f, 4);
        handleCommand(line[0], arg);
        Serial.printf("OK %c %.3f\n", line[0], f);
        }
      }
      n = 0;
    } else if (n < sizeof(line) - 1) line[n++] = ch;
  }
  if (hapticUntil && millis() > hapticUntil) { digitalWrite(PIN_HAPTIC, LOW); hapticUntil = 0; }

  // ---- 200 Hz motion fusion
  if (now - tImu >= 5000) {
    float dt = (now - tImu) / 1e6f; tImu = now;
    if (dt > 0.05f) dt = 0.005f;
    if (haveImu && mpuRead()) {
      const float d2r = 0.0174533f;
      madgwick(gyr[0] * d2r, gyr[1] * d2r, gyr[2] * d2r, acc[0], acc[1], acc[2], dt);
      wVert = gyr[0] * upB[0] + gyr[1] * upB[1] + gyr[2] * upB[2];        // deg/s about world vertical
      if (housing == H_TORQUE) turnDeg += -wVert * dt;                     // clockwise seen from above = +
    }
  }

  // ---- laser range (data ready ~50 Hz)
  if (haveTof && tof.dataReady()) {
    uint16_t d = tof.read(false);
    distValid = (tof.ranging_data.range_status == VL53L1X::RangeValid) && d >= 30 && d <= 1300;
    if (distValid) { distMm = d; distT = millis(); }
  }
  if (millis() - distT > 200) distValid = false;

  // ---- optical flow 100 Hz (valid only between 80 mm and 1300 mm)
  if (haveFlow && now - tFlow >= 10000) {
    float dt = (now - tFlow) / 1e6f; tFlow = now;
    int16_t dx = 0, dy = 0;
    flow.readMotionCount(&dx, &dy);
    flowValid = distValid && distMm >= 80;
    if (flowValid) {
      flowAccX += flowSignX * dx; flowAccY += flowSignY * dy;
      // remove the part of the image motion caused by tilting the tool (gyro, rad)
      const float d2r = 0.0174533f;
      float cx = flowSignX * dx - (gyr[1] * d2r * dt) / kFlow;
      float cy = flowSignY * dy + (gyr[0] * d2r * dt) / kFlow;
      float h = distMm * upB[2];                                          // height above the plate
      float v = sqrtf(cx * cx + cy * cy) * kFlow * h / dt;                // mm/s
      travelSpeed += 0.15f * (v - travelSpeed);
      if (flowCal) flowCalSum += sqrtf(cx * cx + cy * cy) * h;
    } else {
      travelSpeed *= 0.9f;
    }
  }

  // ---- 50 Hz: load cell, contacts, packets
  if (now - tSend >= 20000) {
    tSend = now;
    if (housing == H_TORQUE && haveScale && scale.is_ready()) {
      long r = scale.read();
      if (hxCountsPerN != 0) torqueNm = ((r - hxOffset) / hxCountsPerN) * torqueArmM;
      if (targetNm > 0 && !clicked && fabsf(torqueNm) >= targetNm) { clicked = true; buzz(250); }
      if (fabsf(torqueNm) < 0.3f * targetNm) clicked = false;
    }
    if (housing == H_TORQUE) {
      busMv = readMv(PIN_BUS); contactA = ladderIndex(busMv); contactB = 0;
    } else if (housing == H_TESTER) {
      // drive one probe low at a time; the other floats
      if (drivingA) { pinMode(PIN_D2, INPUT); pinMode(PIN_D1, OUTPUT); digitalWrite(PIN_D1, LOW); }
      else          { pinMode(PIN_D1, INPUT); pinMode(PIN_D2, OUTPUT); digitalWrite(PIN_D2, LOW); }
      delayMicroseconds(200);
      busMv = readMv(PIN_BUS);
      if (drivingA) contactA = ladderIndex(busMv); else contactB = ladderIndex(busMv);
      drivingA = !drivingA;
    } else { contactA = contactB = 0; }
    sendPackets();
  }

  // ---- 2 Hz: housing hot-swap, battery, core button
  if (millis() - tSlow > 500) {
    tSlow = millis();
    Housing h = detectHousing();
    if (h != housing) enterHousing(h);
    vbatMv = readMv(PIN_VBAT) * 2;
  }
  if (digitalRead(PIN_BTN) == LOW) {
    if (!btnDown) btnDown = millis();
    if (millis() - btnDown > 3000) {
      calibrateGyro(); buzz(400); btnDown = 0;
      // [Wi-Fi addition] keep holding ~5 s more after the gyro buzz to change the transport
      uint32_t t0 = millis(); bool changed = false;
      while (digitalRead(PIN_BTN) == LOW) {
        uint32_t held = millis() - t0;
        if (haveOled && held % 250 < 12) {
          static const char *XN[] = {"BT + WIFI", "BT ONLY", "WIFI ONLY"};
          oled.clearDisplay(); oled.setTextSize(1); oled.setCursor(0, 0);
          oled.printf("GYRO CALIBRATED\n\nkeep holding to\nchange link:\n%s -> %s\n%u s", XN[transportMode], XN[(transportMode + 1) % 3], held < 5000 ? (unsigned)((5000 - held) / 1000 + 1) : 0);
          oled.display();
        }
        if (!changed && held > 5000) {
          changed = true;
          transportMode = (transportMode + 1) % 3;
          prefs.putUChar("xport", transportMode);
          buzz(800);
        }
        delay(10);
        if (hapticUntil && millis() > hapticUntil) { digitalWrite(PIN_HAPTIC, LOW); hapticUntil = 0; }
      }
      if (changed) { delay(300); ESP.restart(); }
    }
  } else if (btnDown) {                                                   // short press
    if (millis() - btnDown > 40) { if (housing == H_TORQUE && haveScale) handleCommand('T', pendingArg); else handleCommand('M', pendingArg); }
    btnDown = 0;
  }

  if (millis() - tOled > 150) { tOled = millis(); drawOled(); }
  if (millis() - tPrint > 100) {
    tPrint = millis();
    float travel = atan2f(upB[0], upB[2]) * 57.2958f, side = atan2f(upB[1], upB[2]) * 57.2958f;
    Serial.printf("%s,trav=%.1f,side=%.1f,dist=%u%s,spd=%.1f,Nm=%.2f,turn=%.1f,A=%u,B=%u,bus=%d,bat=%d\n",
                  HNAME[housing], travel, side, distMm, distValid ? "" : "?", travelSpeed, torqueNm, turnDeg,
                  contactA, contactB, busMv, vbatMv);
  }
}
