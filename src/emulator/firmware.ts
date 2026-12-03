/**
 * Port of reference/build-pack/firmware/KakumaTrainerCore/KakumaTrainerCore.ino to TypeScript.
 *
 * The structure follows the C++ file function by function (mpuRead, madgwick, calibrateGyro,
 * ladderIndex, detectHousing, enterHousing, sendPackets, handleCommand, drawOled, setup, loop) so
 * that a reviewer can compare them side by side. Hardware access goes through the `Hal` interface,
 * implemented by the physical model in hardware.ts. Packets are produced with the same field
 * layout and the same clamp/truncation rules (see protocol/packets.ts).
 */
import { ID_MV, ID_TOL, LADDER_MV, LADDER_TOL, Housing, argF32, clamp16, encodeA, encodeB, toInt32, wrapInt16 } from '../protocol/packets';

export const PIN = { HAPTIC: 25, BTN: 27, VBAT: 35, ID: 34, D1: 26, D2: 33, BUS: 32, D4: 14 } as const;
export const HNAME = ['NO TOOL', 'WELDING', 'TORQUE', 'TESTER'];

export interface Hal {
  micros(): number;
  millis(): number;
  /** blocking delay: advances simulated time */
  delay(ms: number): void;
  delayMicroseconds(us: number): void;
  /** raw MPU-6050 registers: accel (LSB, 8192/g), gyro (LSB, 65.5 per deg/s); null on I2C failure */
  mpuRaw(): { acc: [number, number, number]; gyr: [number, number, number] } | null;
  tofDataReady(): boolean;
  tofRead(): { mm: number; valid: boolean };
  flowReadMotionCount(): { dx: number; dy: number };
  scaleBegin(): void;
  scaleIsReady(): boolean;
  scaleRead(): number;
  readMv(pin: number): number; // already the 8-sample average of analogReadMilliVolts
  digitalRead(pin: number): 0 | 1;
  /** tester: which probe is driven low (pinMode OUTPUT + LOW), the other floats */
  driveProbe(which: 'A' | 'B' | null): void;
  haptic(on: boolean): void;
  /** BLE notify of one 20-byte value (only called when bleConnected) */
  notify(bytes: Uint8Array): void;
  /** Wi-Fi addition: WebSocket broadcast of A+B (40 bytes) */
  wsBroadcast?(bytes: Uint8Array): void;
  present: { imu: boolean; tof: boolean; flow: boolean; oled: boolean };
}

/** NVS namespace "kakuma" (same keys as the firmware's Preferences calls). */
export interface Prefs {
  gbias?: [number, number, number];
  hxoff?: number;
  hxcpn?: number;
  arm?: number;
  kflow?: number;
  fsx?: number;
  fsy?: number;
}

const f = Math.fround;

export class CoreFirmware {
  // ---- objects / presence
  haveTof = false;
  haveFlow = false;
  haveOled = false;
  haveImu = false;
  haveScale = false;
  // ---- state (same names as the .ino)
  housing: Housing = Housing.None;
  q0 = 1;
  q1 = 0;
  q2 = 0;
  q3 = 0;
  gBias: [number, number, number] = [0, 0, 0];
  gyr: [number, number, number] = [0, 0, 0];
  acc: [number, number, number] = [0, 0, 1];
  upB: [number, number, number] = [0, 0, 1];
  wVert = 0;
  distMm = 0;
  distValid = false;
  distT = 0;
  flowAccX = 0;
  flowAccY = 0;
  flowValid = false;
  travelSpeed = 0;
  kFlow = 0.0209;
  flowSignX = 1;
  flowSignY = 1;
  flowCal = false;
  flowCalSum = 0;
  hxOffset = 0;
  hxCountsPerN = 0;
  torqueArmM = 0.195;
  torqueNm = 0;
  turnDeg = 0;
  targetNm = 0;
  clicked = false;
  contactA = 0;
  contactB = 0;
  busMv = 3300;
  vbatMv = 0;
  hapticUntil = 0;
  seq = 0;
  bleConnected = false;
  pendingCmd = '';
  pendingArg = new Uint8Array(4);
  // loop() statics
  private tImu = 0;
  private tFlow = 0;
  private tSend = 0;
  private tSlow = 0;
  private tOled = 0;
  private btnDown = 0;
  private drivingA = true;
  /** last OLED screen, as text lines (for the device panel's virtual OLED) */
  oledLines: string[] = [];
  /** events for the emulator UI and tests */
  log: { t: number; msg: string }[] = [];

  constructor(
    private hal: Hal,
    public prefs: Prefs,
  ) {}

  // ============================================================ MPU-6050 ===
  mpuRead(): boolean {
    const r = this.hal.mpuRaw();
    if (!r) return false;
    // Board mounted with its printed X arrow to the core's nose and Y arrow to the left side.
    for (let i = 0; i < 3; i++) this.acc[i] = f(r.acc[i] / 8192);
    for (let i = 0; i < 3; i++) this.gyr[i] = f(r.gyr[i] / 65.5 - this.gBias[i]);
    return true;
  }

  madgwick(gx: number, gy: number, gz: number, ax: number, ay: number, az: number, dt: number) {
    const beta = 0.08;
    let { q0, q1, q2, q3 } = this;
    let qDot1 = 0.5 * (-q1 * gx - q2 * gy - q3 * gz);
    let qDot2 = 0.5 * (q0 * gx + q2 * gz - q3 * gy);
    let qDot3 = 0.5 * (q0 * gy - q1 * gz + q3 * gx);
    let qDot4 = 0.5 * (q0 * gz + q1 * gy - q2 * gx);
    const n = Math.sqrt(ax * ax + ay * ay + az * az);
    if (n > 0.5 && n < 1.5) {
      ax /= n;
      ay /= n;
      az /= n;
      const _2q0 = 2 * q0, _2q1 = 2 * q1, _2q2 = 2 * q2, _2q3 = 2 * q3;
      const _4q0 = 4 * q0, _4q1 = 4 * q1, _4q2 = 4 * q2, _8q1 = 8 * q1, _8q2 = 8 * q2;
      const q0q0 = q0 * q0, q1q1 = q1 * q1, q2q2 = q2 * q2, q3q3 = q3 * q3;
      let s0 = _4q0 * q2q2 + _2q2 * ax + _4q0 * q1q1 - _2q1 * ay;
      let s1 = _4q1 * q3q3 - _2q3 * ax + 4 * q0q0 * q1 - _2q0 * ay - _4q1 + _8q1 * q1q1 + _8q1 * q2q2 + _4q1 * az;
      let s2 = 4 * q0q0 * q2 + _2q0 * ax + _4q2 * q3q3 - _2q3 * ay - _4q2 + _8q2 * q1q1 + _8q2 * q2q2 + _4q2 * az;
      let s3 = 4 * q1q1 * q3 - _2q1 * ax + 4 * q2q2 * q3 - _2q2 * ay;
      const sn = Math.sqrt(s0 * s0 + s1 * s1 + s2 * s2 + s3 * s3);
      if (sn > 0) {
        s0 /= sn; s1 /= sn; s2 /= sn; s3 /= sn;
        qDot1 -= beta * s0; qDot2 -= beta * s1; qDot3 -= beta * s2; qDot4 -= beta * s3;
      }
    }
    q0 += qDot1 * dt;
    q1 += qDot2 * dt;
    q2 += qDot3 * dt;
    q3 += qDot4 * dt;
    const qn = Math.sqrt(q0 * q0 + q1 * q1 + q2 * q2 + q3 * q3);
    this.q0 = f(q0 / qn);
    this.q1 = f(q1 / qn);
    this.q2 = f(q2 / qn);
    this.q3 = f(q3 / qn);
    ({ q0, q1, q2, q3 } = this);
    // world up (0,0,1) expressed in the body frame = third row of the rotation matrix
    this.upB = [f(2 * (q1 * q3 - q0 * q2)), f(2 * (q0 * q1 + q2 * q3)), f(q0 * q0 - q1 * q1 - q2 * q2 + q3 * q3)];
  }

  calibrateGyro() {
    // hold still ~2 s
    const s = [0, 0, 0];
    let n = 0;
    const saved: [number, number, number] = [...this.gBias];
    this.gBias = [0, 0, 0];
    const t0 = this.hal.millis();
    while (this.hal.millis() - t0 < 2000) {
      if (this.mpuRead()) {
        s[0] += this.gyr[0];
        s[1] += this.gyr[1];
        s[2] += this.gyr[2];
        n++;
      }
      this.hal.delay(5);
    }
    if (n > 50) this.gBias = [f(s[0] / n), f(s[1] / n), f(s[2] / n)];
    else this.gBias = saved;
    this.prefs.gbias = [...this.gBias];
    this.q0 = 1;
    this.q1 = this.q2 = this.q3 = 0; // re-level quickly
    for (let i = 0; i < 300; i++) if (this.mpuRead()) this.madgwick(0, 0, 0, this.acc[0], this.acc[1], this.acc[2], 0.05);
    this.log.push({ t: this.hal.millis(), msg: 'gyro calibrated' });
  }

  // ============================================================== HELPERS ===
  ladderIndex(mv: number): number {
    for (let i = 1; i <= 8; i++) if (Math.abs(mv - LADDER_MV[i]) <= LADDER_TOL) return i;
    return 0;
  }
  detectHousing(): Housing {
    const mv = this.hal.readMv(PIN.ID);
    if (Math.abs(mv - ID_MV.weld) < ID_TOL) return Housing.Weld;
    if (Math.abs(mv - ID_MV.torque) < ID_TOL) return Housing.Torque;
    if (Math.abs(mv - ID_MV.tester) < ID_TOL) return Housing.Tester;
    return Housing.None;
  }
  buzz(ms: number) {
    this.hal.haptic(true);
    this.hapticUntil = this.hal.millis() + ms;
  }
  enterHousing(h: Housing) {
    this.housing = h;
    this.hal.driveProbe(null);
    this.haveScale = false;
    if (h === Housing.Torque) {
      this.hal.scaleBegin();
      const t0 = this.hal.millis();
      while (!this.hal.scaleIsReady() && this.hal.millis() - t0 < 1500) this.hal.delay(10);
      this.haveScale = this.hal.scaleIsReady();
      this.turnDeg = 0;
      this.clicked = false;
    }
    this.buzz(h === Housing.None ? 60 : 180);
    this.log.push({ t: this.hal.millis(), msg: `housing ${HNAME[h]}` });
  }

  // ================================================================== BLE ===
  /** BLE characteristic write (CmdCb::onWrite) and, with the Wi-Fi addition, WebSocket binary message. */
  onCommandWrite(v: Uint8Array) {
    if (v.length < 1) return;
    for (let i = 0; i < 4; i++) this.pendingArg[i] = v.length > i + 1 ? v[i + 1] : 0;
    this.pendingCmd = String.fromCharCode(v[0]);
  }
  setBleConnected(c: boolean) {
    this.bleConnected = c; // onConnect / onDisconnect (+ startAdvertising)
  }

  readHalfMvForVbat() {
    return this.hal.readMv(PIN.VBAT);
  }

  sendPackets() {
    const a = encodeA({
      seq: this.seq,
      q0: clamp16(this.q0 * 10000),
      q1: clamp16(this.q1 * 10000),
      q2: clamp16(this.q2 * 10000),
      q3: clamp16(this.q3 * 10000),
      distMm: wrapInt16(this.distValid ? this.distMm : 0),
      flowX: clamp16(this.flowAccX),
      flowY: clamp16(this.flowAccY),
      wVert10: clamp16(this.wVert * 10),
      flags:
        (this.distValid ? 1 : 0) |
        (this.flowValid ? 2 : 0) |
        (this.hal.digitalRead(PIN.BTN) === 0 ? 4 : 0) |
        (this.hal.digitalRead(PIN.D4) === 0 ? 8 : 0) |
        (this.bleConnected ? 16 : 0) |
        (this.clicked ? 32 : 0),
      housing: this.housing,
    });
    this.flowAccX = this.flowAccY = 0;
    const travel = (Math.atan2(this.upB[0], this.upB[2]) * 57.2958); // + = top of tool leans back toward the tail (drag)
    const side = (Math.atan2(this.upB[1], this.upB[2]) * 57.2958); // + = top of tool leans to the left
    const b = encodeB({
      seq: this.seq,
      torqueCNm: toInt32(f(this.torqueNm * 100)),
      turn10: clamp16(this.turnDeg * 10),
      contactA: this.contactA,
      contactB: this.contactB,
      vbatMv: wrapInt16(this.vbatMv),
      busMv: wrapInt16(this.busMv),
      speedMmS: clamp16(this.travelSpeed),
      travel10: clamp16(travel * 10),
      side10: clamp16(side * 10),
    });
    if (this.bleConnected) {
      this.hal.notify(a);
      this.hal.notify(b);
    }
    if (this.hal.wsBroadcast) {
      const ab = new Uint8Array(40);
      ab.set(a, 0);
      ab.set(b, 20);
      this.hal.wsBroadcast(ab);
    }
    this.seq = (this.seq + 1) & 0xff;
  }

  // ============================================================ COMMANDS ===
  handleCommand(c: string, arg: Uint8Array) {
    switch (c) {
      case 'Z':
        this.calibrateGyro();
        this.buzz(300);
        break; // hold still
      case 'T':
        if (this.haveScale) {
          this.hxOffset = this.readAverage(10);
          this.prefs.hxoff = this.hxOffset;
          this.buzz(150);
        }
        break;
      case 'C': {
        // known mass in kg hung at the grip
        const kg = argF32(arg);
        if (this.haveScale && kg > 0.1) {
          const r = this.readAverage(20);
          this.hxCountsPerN = f((r - this.hxOffset) / (kg * 9.81));
          this.prefs.hxcpn = this.hxCountsPerN;
          this.buzz(300);
        }
        break;
      }
      case 'A': {
        const m = argF32(arg);
        if (m > 0.05 && m < 1.0) {
          this.torqueArmM = m;
          this.prefs.arm = m;
        }
        break;
      }
      case 'Q':
        this.targetNm = argF32(arg);
        this.clicked = false;
        break; // target torque, 0 = off
      case 'M':
        this.turnDeg = 0;
        this.clicked = false;
        this.buzz(60);
        break; // zero the turn angle
      case 'K':
        this.flowCal = true;
        this.flowCalSum = 0;
        this.buzz(60);
        break; // start travel calibration
      case 'k': {
        // stop: true distance in mm
        const mm = argF32(arg);
        if (this.flowCal && this.flowCalSum > 1 && mm > 10) {
          this.kFlow = f(mm / this.flowCalSum);
          this.prefs.kflow = this.kFlow;
          this.buzz(300);
        }
        this.flowCal = false;
        break;
      }
      case 'S':
        this.flowSignX = arg[0] & 1 ? -1 : 1;
        this.flowSignY = arg[0] & 2 ? -1 : 1;
        this.prefs.fsx = this.flowSignX;
        this.prefs.fsy = this.flowSignY;
        break;
      case 'H': {
        const ms = arg[0] | (arg[1] << 8);
        this.buzz(Math.min(2000, Math.max(10, ms)));
        break;
      }
    }
    this.log.push({ t: this.hal.millis(), msg: `cmd ${c}` });
  }

  /** HX711::read_average(n): blocks until n samples have been read. */
  private readAverage(n: number): number {
    let sum = 0;
    for (let i = 0; i < n; i++) {
      while (!this.hal.scaleIsReady()) this.hal.delay(1);
      sum += this.hal.scaleRead();
    }
    return Math.trunc(sum / n);
  }

  // ================================================================ OLED ===
  drawOled() {
    if (!this.haveOled) return;
    const L: string[] = [];
    const pct = Math.min(100, Math.max(0, Math.trunc(((this.vbatMv - 3300) * 100) / (4150 - 3300))));
    L.push(`${HNAME[this.housing]}  ${this.bleConnected ? 'BT:ON' : 'BT:--'}`.padEnd(16) + `${String(pct).padStart(3)}%`);
    const travel = Math.atan2(this.upB[0], this.upB[2]) * 57.2958;
    const side = Math.atan2(this.upB[1], this.upB[2]) * 57.2958;
    const sg = (v: number) => (v >= 0 ? '+' : '') + v.toFixed(1);
    if (this.housing === Housing.Torque) {
      L.push(`${this.torqueNm.toFixed(1).padStart(5)} Nm`);
      L.push(`turn ${this.turnDeg.toFixed(1).padStart(6)} deg`);
      L.push(`bolt ${this.contactA ? 'B' : '-'}${this.contactA}  target ${this.targetNm.toFixed(0)}`);
      if (!this.haveScale) L.push('HX711 NOT FOUND');
    } else if (this.housing === Housing.Tester) {
      L.push(`probe A: ${this.contactA ? 'T' : '-'}${this.contactA}`);
      L.push(`probe B: ${this.contactB ? 'T' : '-'}${this.contactB}`);
      L.push(`bus ${String(this.busMv).padStart(4)} mV`);
      L.push(`TEST btn: ${this.hal.digitalRead(PIN.D4) === 0 ? 'PRESSED' : '-'}`);
    } else {
      L.push(`travel ${sg(travel)} side ${sg(side)}`);
      L.push(`dist ${this.distValid ? '' : '?'}${String(this.distMm).padStart(4)} mm`);
      L.push(`speed ${this.travelSpeed.toFixed(1).padStart(5)} mm/s`);
      L.push(`tof:${this.haveTof ? 'Y' : 'N'} flow:${this.haveFlow ? 'Y' : 'N'} imu:${this.haveImu ? 'Y' : 'N'}`);
    }
    this.oledLines = L;
  }

  // =============================================================== SETUP ===
  setup() {
    const p = this.prefs;
    if (p.gbias && p.gbias.length === 3) this.gBias = [...p.gbias];
    this.hxOffset = p.hxoff ?? 0;
    this.hxCountsPerN = p.hxcpn ?? 0;
    this.torqueArmM = p.arm ?? 0.195;
    this.kFlow = p.kflow ?? 0.0209;
    this.flowSignX = p.fsx ?? 1;
    this.flowSignY = p.fsy ?? 1;
    this.haveOled = this.hal.present.oled;
    if (this.haveOled) this.oledLines = ['Kakuma Trainer', 'starting...'];
    this.haveImu = this.hal.present.imu;
    this.haveTof = this.hal.present.tof;
    this.haveFlow = this.hal.present.flow;
    this.log.push({ t: this.hal.millis(), msg: `IMU ${+this.haveImu}  TOF ${+this.haveTof}  FLOW ${+this.haveFlow}  OLED ${+this.haveOled}` });
    // setupBle(): advertising starts; connection state is driven by the link model
    if (this.haveImu && this.hal.digitalRead(PIN.BTN) === 0) this.calibrateGyro();
    else if (this.haveImu) for (let i = 0; i < 400; i++) if (this.mpuRead()) this.madgwick(0, 0, 0, this.acc[0], this.acc[1], this.acc[2], 0.05);
    this.enterHousing(this.detectHousing());
  }

  // ================================================================ LOOP ===
  loop() {
    const hal = this.hal;
    const now = hal.micros();

    if (this.pendingCmd) {
      const c = this.pendingCmd;
      this.pendingCmd = '';
      this.handleCommand(c, this.pendingArg);
    }
    if (this.hapticUntil && hal.millis() > this.hapticUntil) {
      hal.haptic(false);
      this.hapticUntil = 0;
    }

    // ---- 200 Hz motion fusion
    if (now - this.tImu >= 5000) {
      let dt = (now - this.tImu) / 1e6;
      this.tImu = now;
      if (dt > 0.05) dt = 0.005;
      if (this.haveImu && this.mpuRead()) {
        const d2r = 0.0174533;
        const g = this.gyr;
        this.madgwick(g[0] * d2r, g[1] * d2r, g[2] * d2r, this.acc[0], this.acc[1], this.acc[2], dt);
        this.wVert = f(g[0] * this.upB[0] + g[1] * this.upB[1] + g[2] * this.upB[2]); // deg/s about world vertical
        if (this.housing === Housing.Torque) this.turnDeg = f(this.turnDeg - this.wVert * dt); // clockwise seen from above = +
      }
    }

    // ---- laser range (data ready ~50 Hz)
    if (this.haveTof && hal.tofDataReady()) {
      const r = hal.tofRead();
      const d = r.mm & 0xffff;
      this.distValid = r.valid && d >= 30 && d <= 1300;
      if (this.distValid) {
        this.distMm = d;
        this.distT = hal.millis();
      }
    }
    if (hal.millis() - this.distT > 200) this.distValid = false;

    // ---- optical flow 100 Hz (valid only between 80 mm and 1300 mm)
    if (this.haveFlow && now - this.tFlow >= 10000) {
      const dt = (now - this.tFlow) / 1e6;
      this.tFlow = now;
      const { dx, dy } = hal.flowReadMotionCount();
      this.flowValid = this.distValid && this.distMm >= 80;
      if (this.flowValid) {
        this.flowAccX += this.flowSignX * dx;
        this.flowAccY += this.flowSignY * dy;
        // remove the part of the image motion caused by tilting the tool (gyro, rad)
        const d2r = 0.0174533;
        const cx = this.flowSignX * dx - (this.gyr[1] * d2r * dt) / this.kFlow;
        const cy = this.flowSignY * dy + (this.gyr[0] * d2r * dt) / this.kFlow;
        const h = this.distMm * this.upB[2]; // height above the plate
        const v = (Math.sqrt(cx * cx + cy * cy) * this.kFlow * h) / dt; // mm/s
        this.travelSpeed = f(this.travelSpeed + 0.15 * (v - this.travelSpeed));
        if (this.flowCal) this.flowCalSum += Math.sqrt(cx * cx + cy * cy) * h;
      } else {
        this.travelSpeed = f(this.travelSpeed * 0.9);
      }
    }

    // ---- 50 Hz: load cell, contacts, packets
    if (now - this.tSend >= 20000) {
      this.tSend = now;
      if (this.housing === Housing.Torque && this.haveScale && hal.scaleIsReady()) {
        const r = hal.scaleRead();
        if (this.hxCountsPerN !== 0) this.torqueNm = f(((r - this.hxOffset) / this.hxCountsPerN) * this.torqueArmM);
        if (this.targetNm > 0 && !this.clicked && Math.abs(this.torqueNm) >= this.targetNm) {
          this.clicked = true;
          this.buzz(250);
        }
        if (Math.abs(this.torqueNm) < 0.3 * this.targetNm) this.clicked = false;
      }
      if (this.housing === Housing.Torque) {
        this.busMv = hal.readMv(PIN.BUS);
        this.contactA = this.ladderIndex(this.busMv);
        this.contactB = 0;
      } else if (this.housing === Housing.Tester) {
        // drive one probe low at a time; the other floats
        hal.driveProbe(this.drivingA ? 'A' : 'B');
        hal.delayMicroseconds(200);
        this.busMv = hal.readMv(PIN.BUS);
        if (this.drivingA) this.contactA = this.ladderIndex(this.busMv);
        else this.contactB = this.ladderIndex(this.busMv);
        this.drivingA = !this.drivingA;
      } else {
        this.contactA = this.contactB = 0;
      }
      this.sendPackets();
    }

    // ---- 2 Hz: housing hot-swap, battery, core button
    if (hal.millis() - this.tSlow > 500) {
      this.tSlow = hal.millis();
      const h = this.detectHousing();
      if (h !== this.housing) this.enterHousing(h);
      this.vbatMv = this.readHalfMvForVbat() * 2;
    }
    if (hal.digitalRead(PIN.BTN) === 0) {
      if (!this.btnDown) this.btnDown = hal.millis();
      if (hal.millis() - this.btnDown > 3000) {
        this.calibrateGyro();
        this.buzz(400);
        this.btnDown = 0;
        while (hal.digitalRead(PIN.BTN) === 0) hal.delay(10);
      }
    } else if (this.btnDown) {
      // short press
      if (hal.millis() - this.btnDown > 40) {
        if (this.housing === Housing.Torque && this.haveScale) this.handleCommand('T', this.pendingArg);
        else this.handleCommand('M', this.pendingArg);
      }
      this.btnDown = 0;
    }

    if (hal.millis() - this.tOled > 150) {
      this.tOled = hal.millis();
      this.drawOled();
    }
  }
}
