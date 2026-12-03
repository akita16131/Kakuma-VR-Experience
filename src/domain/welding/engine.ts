/**
 * Welding engine: a pure fold over WeldMeasures. Same code for the core, the emulator, replays and
 * the cursor. state = fold(push, measures), so a report can be regenerated and scrubbed to any time.
 */
import { DEFECT_KINDS, BeadBuilder, beadShape, referenceBead, type BeadBin, type DefectKind } from './bead';
import { breakLength, burnRateMmS, diaMm, effectiveCurrent, polarityOk, rodEndProtrusion, virtualGap } from './arc';
import { DefectTracker, RULES, type Cause, type CauseParam, type Defect, type LitSample } from './defects';
import { PARAM_KEYS, type ParamKey, type WeldConfig, type WeldMeasure } from './config';
import { clamp100, excess, scoreSeries, side, weighted, type ParamScore } from '../scoring';
import { slope } from './travel';

export type ArcState = 'notReady' | 'ready' | 'contact' | 'lit' | 'stuck' | 'finished';
export const ARC_CODE: Record<ArcState, number> = { notReady: 0, ready: 1, contact: 2, lit: 3, stuck: 4, finished: 5 };

export type PromptKey =
  | 'touchOff'
  | 'liftClear'
  | 'strike'
  | 'stuck'
  | 'arcLong'
  | 'arcShort'
  | 'fast'
  | 'slow'
  | 'workHigh'
  | 'workLow'
  | 'push'
  | 'dragHigh'
  | 'offLine'
  | 'keepGoing'
  | 'rodDone'
  | 'lengthDone'
  | 'laserLost';

/** compact per-tick record for charts and the 3D replay */
export interface WeldSample {
  t: number;
  state: number;
  arc: number; // NaN when not lit
  rod: number;
  work: number;
  travel: number;
  speed: number;
  pos: number;
  lat: number;
  current: number;
  gap: number; // virtual tip gap (NaN when laser invalid)
}

export interface WeldEvent {
  t: number;
  pos: number;
  kind: 'touchOff' | 'strike' | 'break' | 'stick' | 'short' | 'rodFinished' | 'lengthReached';
}

export interface WeldLive {
  state: ArcState;
  t: number;
  elapsedS: number;
  rod: number;
  rodFraction: number;
  arcLength: number;
  gap: number;
  current: number;
  voltage: number;
  work: number;
  travel: number;
  speed: number;
  pos: number;
  lat: number;
  weave: number;
  bands: WeldConfig['bands'];
  inRange: Record<ParamKey, 'low' | 'ok' | 'high'>;
  prompt: PromptKey | null;
  strikes: number;
  breaks: number;
  sticks: number;
  defects: number;
  lastDefect: Defect | null;
}

export interface TopFix {
  key: string; // i18n key under fix.*
  param: CauseParam | 'arcBreaks' | 'sticks' | 'completion' | 'none';
  dir: 'high' | 'low' | 'wrong' | 'ok';
  value?: number;
  band?: { lo: number; hi: number };
}

export interface WeldResult {
  trade: 'welding';
  overall: number;
  params: Record<ParamKey, ParamScore>;
  consistency: number;
  defects: Defect[];
  events: WeldEvent[];
  strikes: number;
  breaks: number;
  sticks: number;
  strikesOutside: number;
  weldedMm: number;
  requiredMm: number;
  litSeconds: number;
  bead: BeadBin[];
  reference: BeadBin[];
  topFix: TopFix;
  verdicts: string[];
  penalties: { arcBreaks: number; sticks: number; strikesOutside: number; defects: number; completion: number };
}

const SETTLE_MS = 400; // ignore the first 0.4 s after each strike when scoring
const BREAK_CONFIRM_MS = 150;
const RULE_SETTLE_MS = 1500;

export class WeldingEngine {
  readonly trade = 'welding' as const;
  state: ArcState;
  rod: number;
  private rodEnd: number;
  private brk: number;
  private polOk: boolean;
  private lastT: number | null = null;
  private tFirst: number | null = null;
  private contactSince = 0;
  private shortSince: number | null = null;
  private longSince: number | null = null;
  /** lateral reading where the arc last went out (the crater), and the latest reading */
  private breakLat: number | null = null;
  private lastLat = 0;
  private litSince = 0;
  private lastGap = NaN;
  private lastGapT = -1e9;
  private latHist: { t: number; lat: number }[] = [];
  /** position history for the slow (6 s) travel-speed estimate used for scoring and defect causes */
  private posHist: { t: number; pos: number }[] = [];
  private sm = { arc: NaN, cur: NaN, work: NaN, travel: NaN };
  private promptKey: PromptKey | null = null;
  private promptSince = 0;
  private lastLive: Partial<WeldLive> = {};
  private litMs = 0;
  private startPos = 0;
  private startLat = 0;
  private jointSlope: number | null = null;
  private axisPts: [number, number][] = [];
  private touchPos = 0;
  private touchLat = 0;
  private maxPos = 0;
  samples: WeldSample[] = [];
  events: WeldEvent[] = [];
  bead = new BeadBuilder();
  defects = new DefectTracker();
  /** parameter series used for scoring (lit, settled samples) */
  series: Record<ParamKey, number[]> = { workAngle: [], travelAngle: [], arcLength: [], travelSpeed: [], position: [] };
  strikes = 0;
  breaks = 0;
  sticks = 0;
  strikesOutside = 0;

  constructor(public cfg: WeldConfig) {
    this.rod = cfg.rodStartMm;
    this.rodEnd = rodEndProtrusion(cfg.std);
    this.brk = breakLength(cfg.std, cfg.setup);
    this.polOk = polarityOk(cfg.std, cfg.setup);
    this.state = cfg.strikeMode === 'button' ? 'ready' : 'notReady';
  }

  private event(kind: WeldEvent['kind'], t: number, pos: number) {
    this.events.push({ kind, t, pos });
  }

  push(m: WeldMeasure) {
    const c = this.cfg;
    if (this.tFirst === null) this.tFirst = m.t;
    const dt = this.lastT === null ? 0 : Math.max(0, Math.min(0.2, (m.t - this.lastT) / 1000));
    this.lastT = m.t;

    if (m.touchOff) {
      this.touchPos = m.pos;
      this.touchLat = m.lat;
      this.event('touchOff', m.t, 0);
      if (this.state === 'notReady' || this.state === 'ready') this.state = 'notReady';
    }

    // virtual tip gap; hold the last valid value for up to 200 ms of laser dropouts
    let gap = NaN;
    if (m.gapPhys !== null) {
      gap = virtualGap(m.gapPhys, this.rod);
      this.lastGap = gap;
      this.lastGapT = m.t;
    } else if (m.t - this.lastGapT <= 200) gap = this.lastGap;

    // the core cannot see the joint, only its own motion: position and lateral offset are measured
    // from the first strike (dead-reckoning through the lift from touch-off is unreliable while
    // the flow sensor is closer than 80 mm)
    const pos = m.pos - this.startPos;
    // lateral offset relative to the joint direction learned over the first 30 mm (D20):
    // least-squares slope, clamped to ±6° (more than that is real off-line welding, not axis error);
    // not used for the cursor, whose lateral position is exact
    if (this.strikes > 0 && this.jointSlope === null && this.cfg.strikeMode === 'contact') {
      if (this.state === 'lit' && pos >= 0) this.axisPts.push([pos, m.lat - this.startLat]);
      if (pos >= 30 && this.axisPts.length > 10) {
        let sxy = 0,
          sxx = 0;
        for (const [x, y] of this.axisPts) {
          sxy += x * y;
          sxx += x * x;
        }
        this.jointSlope = Math.max(-0.1, Math.min(0.1, sxx > 0 ? sxy / sxx : 0));
      }
    }
    const latRel = m.lat - this.startLat - (this.jointSlope ?? 0) * Math.max(0, pos);
    if (this.state === 'lit') this.posHist.push({ t: m.t, pos: m.pos });
    while (this.posHist.length > 3 && this.posHist[0].t < m.t - 6000) this.posHist.shift();
    const speedSlow = this.posHist.length > 3 && m.t - this.posHist[0].t > 2000 ? slope(this.posHist) : m.speed;

    // weave: lateral oscillation about its 1.5 s mean
    this.latHist.push({ t: m.t, lat: latRel });
    while (this.latHist.length > 2 && this.latHist[0].t < m.t - 1500) this.latHist.shift();
    const latMean = this.latHist.reduce((s, h) => s + h.lat, 0) / this.latHist.length;
    let varSum = 0;
    for (const h of this.latHist) varSum += (h.lat - latMean) ** 2;
    // weave amplitude from the RMS deviation (a sine of amplitude A has RMS A/√2): robust to spikes
    // At welding height one flow count is 5–8 mm, and a reading that dithers by one count has a
    // variance of res²/4, which alone would read as a weave of 0.7 count. That dither variance is
    // removed in quadrature, so a real weave still shows (DECISIONS D33). The cursor has no latRes.
    const res = m.latRes ?? 0;
    const weave = Math.SQRT2 * Math.sqrt(Math.max(0, varSum / this.latHist.length - (res * res) / 4));

    let arc = NaN;
    let current = 0;
    const st = this.state;
    if (st === 'finished') {
      // nothing
    } else if (c.strikeMode === 'button') {
      // cursor: hold the button to strike and keep the arc; the slider sets the gap
      const g = Number.isNaN(gap) ? this.brk + 1 : gap;
      if (st === 'stuck') {
        if (!m.button) this.state = 'ready';
      } else if (m.button && g <= 0) {
        if (st === 'lit') {
          this.shortSince ??= m.t;
          if (m.t - this.shortSince > c.std.model.stickContactS.value * 1000) {
            this.state = 'stuck';
            this.sticks++;
            this.event('stick', m.t, pos);
          }
        } else {
          this.state = 'stuck';
          this.sticks++;
          this.event('stick', m.t, pos);
        }
      } else if (m.button && g <= this.brk) {
        this.shortSince = null;
        if (st !== 'lit') this.strike(m, pos);
      } else if (st === 'lit') {
        // released the button: deliberate stop; still holding but the gap is too long: a break
        this.extinguish(m.t, pos, !m.button);
      }
    } else {
      // core: strike by touching the work with the virtual tip and lifting
      if (st === 'notReady') {
        if (!Number.isNaN(gap) && gap > 3) this.state = 'ready';
      } else if (st === 'ready') {
        if (!Number.isNaN(gap) && gap <= 0.3) {
          this.state = 'contact';
          this.contactSince = m.t;
        }
      } else if (st === 'contact') {
        if (!Number.isNaN(gap) && gap > 0.3) {
          if (gap <= this.brk) this.strike(m, pos);
          else this.state = 'ready';
        } else if (m.t - this.contactSince > c.std.model.stickContactS.value * 1000) {
          this.state = 'stuck';
          this.sticks++;
          this.event('stick', m.t, pos);
        }
      } else if (st === 'stuck') {
        if (!Number.isNaN(gap) && gap > 1.5) this.state = 'ready';
      } else if (st === 'lit') {
        if (!Number.isNaN(gap) && gap <= 0) {
          this.shortSince ??= m.t;
          if (m.t - this.shortSince > 500) {
            this.state = 'stuck';
            this.sticks++;
            this.event('stick', m.t, pos);
          }
        } else {
          if (this.shortSince !== null) this.event('short', m.t, pos);
          this.shortSince = null;
        }
        // a break must last 150 ms: a lift from the strike makes the laser filter overshoot for a
        // tick or two, and a false break desynchronises the rod (DECISIONS D34)
        if (!Number.isNaN(gap) && gap > this.brk) {
          this.longSince ??= m.t;
          if (m.t - this.longSince >= BREAK_CONFIRM_MS) this.extinguish(m.t, pos, false);
        } else this.longSince = null;
      }
    }

    if (this.state === 'lit') {
      if (!(gap > this.brk)) this.lastLat = m.lat; // last reading with a proper arc: the crater
      const la = Math.max(0, Number.isNaN(gap) ? this.lastGap : gap);
      arc = la;
      current = effectiveCurrent(c.setup, la);
      this.rod -= burnRateMmS(c.std, c.setup, current) * dt;
      this.litMs += dt * 1000;
      if (this.rod <= this.rodEnd) {
        this.rod = this.rodEnd;
        this.state = 'finished';
        this.event('rodFinished', m.t, pos);
      }
      const shape = beadShape(c.std, c.setup, la, m.speed, c.weaveAllowed ? weave : weave);
      this.bead.add(pos, dt, Math.max(0, m.speed), shape, latRel);
      this.maxPos = Math.max(this.maxPos, m.pos);
      if (pos >= c.requiredLengthMm && !this.events.some((e) => e.kind === 'lengthReached')) this.event('lengthReached', m.t, pos);
      // rule inputs are smoothed (τ ≈ 0.4 s): defects come from sustained conditions, not 20 ms noise
      const a = 1 - Math.exp(-dt / 0.4);
      const ema = (k: keyof typeof this.sm, v: number) => (this.sm[k] = Number.isNaN(this.sm[k]) || m.t - this.litSince < 100 ? v : this.sm[k] + a * (v - this.sm[k]));
      const arcS = ema('arc', la);
      const curS = ema('cur', current);
      const workS = ema('work', m.work);
      const travS = ema('travel', m.travelDeg);
      if (m.t - this.litSince >= SETTLE_MS) {
        const latF = latMean;
        this.series.arcLength.push(la);
        this.series.workAngle.push(m.work);
        this.series.travelAngle.push(m.travelDeg);
        // travel speed is scored on the 6 s estimate: one flow count is 5–8 mm (DECISIONS D10)
        this.series.travelSpeed.push(speedSlow);
        this.series.position.push(latF);
        const shapeS = beadShape(c.std, c.setup, arcS, speedSlow, weave);
        const s: LitSample = { t: m.t, pos, lat: latRel, arc: arcS, current: curS, speed: speedSlow, work: workS, travel: travS, width: shapeS.width, weave };
        const ctx = { polarityOk: this.polOk };
        // defect rules wait 1.5 s after each strike: the welder is establishing the pool
        if (m.t - this.litSince >= RULE_SETTLE_MS) for (const k of Object.keys(RULES) as (keyof typeof RULES)[]) this.defects.push(k, s, RULES[k](s, c, ctx));
        this.defects.tick(m.t);
      }
    } else {
      this.defects.closeAll();
    }

    this.samples.push({ t: m.t, state: ARC_CODE[this.state], arc, rod: this.rod, work: m.work, travel: m.travelDeg, speed: m.speed, pos, lat: latRel, current, gap });
    this.updateLive(m, gap, arc, current, weave, latMean);
    void this.touchPos;
  }

  private strike(m: WeldMeasure, pos: number) {
    this.longSince = null;
    this.posHist = [];
    this.state = 'lit';
    this.strikes++;
    this.litSince = m.t;
    this.shortSince = null;
    // arc strike outside the joint. First strike: lateral offset from the touch-off point (where
    // the stub sat on the joint), with a 12 mm tolerance for dead-reckoning through the lift.
    // Restrikes: offset from the weld line so far, or more than 10 mm behind the crater.
    let off = 0;
    let tol = 12;
    if (this.strikes === 1) {
      off = m.lat - this.touchLat;
      if (this.cfg.strikeMode === 'button') off = m.lat;
      this.startPos = m.pos;
      this.startLat = m.lat;
      pos = 0;
    } else {
      // a restrike belongs at the crater: measured from where the arc went out, so the
      // dead-reckoning drift of the whole weld so far does not count against it
      off = m.lat - (this.breakLat ?? this.startLat);
      tol = 8;
      if (pos < this.maxPos - this.startPos - 10) off = Math.max(Math.abs(off), tol + 1) * Math.sign(off || 1);
    }
    this.event('strike', m.t, pos);
    if (Math.abs(off) > tol) {
      this.strikesOutside++;
      const cause: Cause = { param: 'strikePosition', value: off, band: { lo: -tol, hi: tol }, dir: 'wrong', severity: 1 };
      this.defects.point('strikeOutside', m.t, pos, cause);
    }
  }

  private extinguish(t: number, pos: number, deliberate: boolean) {
    this.breakLat = this.lastLat;
    this.state = 'ready';
    this.defects.closeAll();
    this.event('break', t, pos);
    if (!deliberate) this.breaks++;
  }

  private updateLive(m: WeldMeasure, gap: number, arc: number, current: number, weave: number, latMean: number) {
    const pos = this.strikes ? m.pos - this.startPos : 0;
    const c = this.cfg;
    const B = c.bands;
    const vals: Record<ParamKey, number> = { arcLength: arc, travelSpeed: m.speed, workAngle: m.work, travelAngle: m.travelDeg, position: latMean };
    const inRange = {} as Record<ParamKey, 'low' | 'ok' | 'high'>;
    for (const k of PARAM_KEYS) inRange[k] = Number.isNaN(vals[k]) ? 'ok' : side(vals[k], B[k]);
    // one prompt at a time, most important first, held for at least 1.2 s to avoid flicker
    let want: PromptKey | null = null;
    const st = this.state;
    if (st === 'notReady') want = c.strikeMode === 'contact' && !this.events.some((e) => e.kind === 'touchOff') ? 'touchOff' : 'liftClear';
    else if (st === 'ready') want = 'strike';
    else if (st === 'stuck') want = 'stuck';
    else if (st === 'finished') want = 'rodDone';
    else if (st === 'lit') {
      if (m.pos - this.startPos >= c.requiredLengthMm) want = 'lengthDone';
      else if (m.gapPhys === null && Number.isNaN(gap)) want = 'laserLost';
      else if (inRange.arcLength === 'high') want = 'arcLong';
      else if (inRange.arcLength === 'low') want = 'arcShort';
      else if (inRange.travelSpeed === 'high' && m.t - this.litSince > 1500) want = 'fast';
      else if (inRange.travelSpeed === 'low' && m.t - this.litSince > 2500) want = 'slow';
      else if (inRange.workAngle === 'high') want = 'workHigh';
      else if (inRange.workAngle === 'low') want = 'workLow';
      else if (m.travelDeg < B.travelAngle.lo) want = 'push';
      else if (m.travelDeg > B.travelAngle.hi) want = 'dragHigh';
      else if (inRange.position !== 'ok') want = 'offLine';
      else want = 'keepGoing';
    }
    const urgent = want === 'stuck' || want === 'strike' || want === 'touchOff' || want === 'rodDone' || want === 'lengthDone';
    if (want !== this.promptKey && (urgent || m.t - this.promptSince > 1200)) {
      this.promptKey = want;
      this.promptSince = m.t;
    }
    const sh = st === 'lit' ? beadShape(c.std, c.setup, arc, m.speed, weave) : null;
    this.lastLive = {
      state: st,
      t: m.t,
      elapsedS: (m.t - (this.tFirst ?? m.t)) / 1000,
      rod: this.rod,
      rodFraction: (this.rod - this.rodEnd) / Math.max(1, c.rodStartMm - this.rodEnd),
      arcLength: arc,
      gap,
      current,
      voltage: sh ? sh.voltage : 0,
      work: m.work,
      travel: m.travelDeg,
      speed: m.speed,
      pos,
      lat: latMean,
      weave,
      bands: B,
      inRange,
      prompt: this.promptKey,
      strikes: this.strikes,
      breaks: this.breaks,
      sticks: this.sticks,
      defects: this.defects.defects.length,
      lastDefect: this.defects.defects[this.defects.defects.length - 1] ?? null,
    };
  }

  live(): WeldLive {
    return this.lastLive as WeldLive;
  }

  finish(): WeldResult {
    this.defects.closeAll();
    const c = this.cfg;
    const B = c.bands;
    const ff = c.std.scoring.failFactor.value;
    const params = {} as Record<ParamKey, ParamScore>;
    for (const k of PARAM_KEYS) params[k] = scoreSeries(this.series[k], B[k], ff);
    const scores: Record<string, number> = {};
    for (const k of PARAM_KEYS) if (params[k].n > 0) scores[k] = params[k].score;
    const base = weighted(scores, c.std.scoring.weights);
    const consistency = weighted(Object.fromEntries(PARAM_KEYS.filter((k) => params[k].n > 0).map((k) => [k, params[k].consistency])), c.std.scoring.weights);
    const defects = this.defects.defects;
    for (const d of defects) this.bead.flag(d.posStart, d.posEnd, d.kind);
    // the last extinction (end of the weld) is not a break: breaks were counted only when the arc
    // went out on its own (cursor: button released counts as deliberate)
    const weldedMm = this.strikes ? Math.max(0, this.maxPos - this.startPos) : 0;
    const completion = Math.min(1, weldedMm / Math.max(1, c.requiredLengthMm));
    const P = c.std.scoring.penalties;
    const lastBreakIsEnd = this.events.length > 0 && this.events.filter((e) => e.kind === 'break').length > 0 && completion >= 0.95;
    const breaks = Math.max(0, this.breaks - (lastBreakIsEnd && this.lastEventIs('break') ? 1 : 0));
    const defectMm = defects.reduce((s, d) => s + Math.max(1, d.posEnd - d.posStart) * Math.min(2, Math.max(0.3, d.severity)), 0);
    const pen = {
      arcBreaks: breaks * P.arcBreak,
      sticks: this.sticks * P.stick,
      strikesOutside: this.strikesOutside * P.strikeOutside,
      defects: Math.min(40, defectMm * P.defectPerMm),
      completion: 0,
    };
    const beforeCompletion = base - pen.arcBreaks - pen.sticks - pen.strikesOutside - pen.defects;
    pen.completion = beforeCompletion * (1 - (0.4 + 0.6 * completion));
    const overall = this.strikes === 0 ? 0 : clamp100(beforeCompletion - pen.completion);
    const d = diaMm(c.setup.diameter);
    const reference = referenceBead(c.std, c.setup, Math.max(c.requiredLengthMm, weldedMm), d, (B.travelSpeed.lo + B.travelSpeed.hi) / 2);
    const res: WeldResult = {
      trade: 'welding',
      overall,
      params,
      consistency,
      defects,
      events: this.events,
      strikes: this.strikes,
      breaks,
      sticks: this.sticks,
      strikesOutside: this.strikesOutside,
      weldedMm,
      requiredMm: c.requiredLengthMm,
      litSeconds: this.litMs / 1000,
      bead: this.bead.list(),
      reference,
      topFix: { key: 'fix.none', param: 'none', dir: 'ok' },
      verdicts: [],
      penalties: pen,
    };
    res.topFix = topFix(res, c);
    res.verdicts = verdicts(res, c);
    return res;
  }

  private lastEventIs(kind: WeldEvent['kind']) {
    const ev = this.events.filter((e) => e.kind !== 'lengthReached' && e.kind !== 'rodFinished');
    return ev.length > 0 && ev[ev.length - 1].kind === kind;
  }
}

/** The single most important thing to fix: largest weighted shortfall, defect causes included. */
export function topFix(r: WeldResult, c: WeldConfig): TopFix {
  const W = c.std.scoring.weights;
  const impact = new Map<string, { imp: number; fix: TopFix }>();
  const add = (k: string, imp: number, fix: TopFix) => {
    const e = impact.get(k);
    if (e) e.imp += imp;
    else impact.set(k, { imp, fix });
  };
  for (const k of PARAM_KEYS) {
    const p = r.params[k];
    if (!p.n || p.tendency === 'ok') {
      if (p.n && p.score < 85) add(k + 'spread', W[k] * (100 - p.score) * 0.7, { key: `fix.${k}.spread`, param: k, dir: 'ok', value: p.std, band: { lo: p.lo, hi: p.hi } });
      continue;
    }
    // a sideways drift is reported as a distance ("drifted 5 mm to one side"), not a signed offset
    add(k + p.tendency, W[k] * (100 - p.score), { key: `fix.${k}.${p.tendency}`, param: k, dir: p.tendency, value: k === 'position' ? Math.abs(p.mean) : p.mean, band: { lo: p.lo, hi: p.hi } });
  }
  for (const d of r.defects) {
    const cs = d.cause;
    const len = Math.max(2, d.posEnd - d.posStart);
    const key = cs.param === 'polarity' || cs.param === 'storage' || cs.param === 'strikePosition' ? `fix.${cs.param}` : `fix.${cs.param}.${cs.dir === 'wrong' ? 'high' : cs.dir}`;
    add(cs.param + cs.dir, len * 0.6 + (cs.param === 'polarity' || cs.param === 'storage' ? 30 : 0), { key, param: cs.param, dir: cs.dir, value: cs.param === 'position' && cs.value !== undefined ? Math.abs(cs.value) : cs.value, band: cs.band });
  }
  if (r.breaks) add('breaks', r.penalties.arcBreaks * 2.5, { key: 'fix.arcBreaks', param: 'arcBreaks', dir: 'high', value: r.breaks });
  if (r.sticks) add('sticks', r.penalties.sticks * 2.5, { key: 'fix.sticks', param: 'sticks', dir: 'high', value: r.sticks });
  if (r.weldedMm < 0.8 * r.requiredMm) add('completion', (1 - r.weldedMm / Math.max(1, r.requiredMm)) * 60, { key: 'fix.completion', param: 'completion', dir: 'low', value: r.weldedMm, band: { lo: r.requiredMm, hi: r.requiredMm } });
  let best: { imp: number; fix: TopFix } | null = null;
  for (const e of impact.values()) if (!best || e.imp > best.imp) best = e;
  return best && best.imp > 1.5 ? best.fix : { key: 'fix.none', param: 'none', dir: 'ok' };
}

/** Short machine-checkable verdicts (used by golden tests and the instructor's class view). */
export function verdicts(r: WeldResult, c: WeldConfig): string[] {
  const v: string[] = [];
  const P = r.params;
  if (P.travelSpeed.n && P.travelSpeed.mean > c.bands.travelSpeed.hi) v.push('tooFast');
  if (P.travelSpeed.n && P.travelSpeed.mean < c.bands.travelSpeed.lo) v.push('tooSlow');
  if (P.arcLength.n && P.arcLength.mean > c.bands.arcLength.hi) v.push('arcTooLong');
  if (P.arcLength.n && P.arcLength.mean < c.bands.arcLength.lo) v.push('arcTooShort');
  if ((P.workAngle.n && excess(P.workAngle.mean, c.bands.workAngle) > 0) || (P.travelAngle.n && excess(P.travelAngle.mean, c.bands.travelAngle) > 0)) v.push('wrongAngle');
  if (r.breaks >= 2) v.push('arcBreaks');
  if (r.strikesOutside > 0) v.push('strikeOutside');
  if (r.sticks > 0) v.push('stuck');
  if (r.weldedMm < 0.8 * r.requiredMm) v.push('incomplete');
  const major = r.defects.filter((d) => d.kind !== 'tooNarrow' && d.kind !== 'tooWide' && d.posEnd - d.posStart > 10);
  if (r.overall >= 70 && !major.length && !v.length) v.push('good');
  return v;
}

export function defectKindIndex(k: DefectKind) {
  return DEFECT_KINDS.indexOf(k);
}
