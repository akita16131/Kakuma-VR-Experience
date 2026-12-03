/** Small seeded PRNG (mulberry32) so emulator sessions are reproducible. */
export class Rng {
  private s: number;
  private spare: number | null = null;
  constructor(seed = 1) {
    this.s = seed >>> 0 || 1;
  }
  next(): number {
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number) {
    return a + (b - a) * this.next();
  }
  chance(p: number) {
    return this.next() < p;
  }
  gauss(sigma = 1): number {
    if (this.spare !== null) {
      const v = this.spare;
      this.spare = null;
      return v * sigma;
    }
    let u = 0,
      v = 0,
      s = 0;
    do {
      u = this.next() * 2 - 1;
      v = this.next() * 2 - 1;
      s = u * u + v * v;
    } while (s >= 1 || s === 0);
    const m = Math.sqrt((-2 * Math.log(s)) / s);
    this.spare = v * m;
    return u * m * sigma;
  }
}

/**
 * Smooth band-limited noise (sum of sines with random phases), deterministic in t.
 * Used for hand tremor and slow wander so a pose can be sampled at any time.
 */
export class SmoothNoise {
  private comps: { f: number; ph: number; a: number }[] = [];
  constructor(rng: Rng, freqs: number[]) {
    // pink-ish spectrum: amplitude ∝ 1/f, so slow wander dominates and fast jitter is small,
    // as in real hand motion; normalised to unit RMS
    const amps = freqs.map((f) => 1 / Math.max(0.05, f));
    const norm = Math.sqrt(amps.reduce((s, a) => s + (a * a) / 2, 0));
    freqs.forEach((f, i) => this.comps.push({ f, ph: rng.range(0, Math.PI * 2), a: amps[i] / norm }));
  }
  /** unit-RMS value at time t (seconds) */
  at(t: number): number {
    let v = 0;
    for (const c of this.comps) v += c.a * Math.sin(2 * Math.PI * c.f * t + c.ph);
    return v;
  }
}
