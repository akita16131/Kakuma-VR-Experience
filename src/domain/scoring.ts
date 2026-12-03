/**
 * Generic scoring helpers shared by all trades. Pure and property-tested:
 * a sample's score never increases as its error grows, and stays in [0, 1].
 */

export interface Band {
  lo: number;
  hi: number;
}

/** Distance outside the band (0 inside). */
export function excess(v: number, b: Band): number {
  return v < b.lo ? b.lo - v : v > b.hi ? v - b.hi : 0;
}

/** Which side of the band the value is on. */
export function side(v: number, b: Band): 'low' | 'ok' | 'high' {
  return v < b.lo ? 'low' : v > b.hi ? 'high' : 'ok';
}

/**
 * Per-sample score: 1 inside the band, falling linearly to 0 when the error outside the band
 * reaches failFactor × the band's half-width.
 */
export function sampleScore(v: number, b: Band, failFactor = 2): number {
  const e = excess(v, b);
  if (e === 0) return 1;
  const half = Math.max(1e-9, (b.hi - b.lo) / 2);
  return Math.max(0, 1 - e / (failFactor * half));
}

export interface ParamScore {
  /** 0–100 */
  score: number;
  /** % of samples inside the band */
  inRangePct: number;
  /** 0–100, from the spread relative to the band half-width */
  consistency: number;
  mean: number;
  std: number;
  lo: number;
  hi: number;
  n: number;
  /** where the mean sits relative to the band */
  tendency: 'low' | 'ok' | 'high';
}

export function scoreSeries(values: number[], b: Band, failFactor = 2): ParamScore {
  const n = values.length;
  if (!n) return { score: 0, inRangePct: 0, consistency: 0, mean: NaN, std: NaN, lo: b.lo, hi: b.hi, n: 0, tendency: 'ok' };
  let s = 0,
    inside = 0,
    sum = 0;
  for (const v of values) {
    s += sampleScore(v, b, failFactor);
    if (excess(v, b) === 0) inside++;
    sum += v;
  }
  const mean = sum / n;
  let varSum = 0;
  for (const v of values) varSum += (v - mean) ** 2;
  const std = Math.sqrt(varSum / n);
  const half = Math.max(1e-9, (b.hi - b.lo) / 2);
  const consistency = 100 * Math.exp(-0.5 * (std / half) ** 2);
  return { score: (100 * s) / n, inRangePct: (100 * inside) / n, consistency, mean, std, lo: b.lo, hi: b.hi, n, tendency: side(mean, b) };
}

/** Weighted average of scores, weights renormalised over the keys present. */
export function weighted(scores: Record<string, number>, weights: Record<string, number>): number {
  let sw = 0,
    s = 0;
  for (const k of Object.keys(weights)) {
    if (scores[k] === undefined || Number.isNaN(scores[k])) continue;
    sw += weights[k];
    s += weights[k] * scores[k];
  }
  return sw > 0 ? s / sw : 0;
}

export const clamp100 = (v: number) => Math.max(0, Math.min(100, v));
