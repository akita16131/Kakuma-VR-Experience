/**
 * Synthesised stick-welding arc sound (WebAudio only, no recorded audio).
 * A short arc gives the steady "frying" crackle welders listen for; a long arc turns into a
 * louder, hissing, irregular sputter with fewer sharp pops; a stuck rod hums. Must be started from
 * a user gesture (browser autoplay rules).
 */
export class ArcAudio {
  private ctx: AudioContext | null = null;
  private noise: AudioBufferSourceNode | null = null;
  private bp: BiquadFilterNode | null = null;
  private hiss: BiquadFilterNode | null = null;
  private gain: GainNode | null = null;
  private hissGain: GainNode | null = null;
  private hum: OscillatorNode | null = null;
  private humGain: GainNode | null = null;
  private popTimer: ReturnType<typeof setInterval> | null = null;
  private state = { lit: false, stuck: false, ratio: 1 };
  enabled = true;
  volume = 0.6;

  start() {
    if (this.ctx || typeof AudioContext === 'undefined') return;
    const ctx = new AudioContext();
    this.ctx = ctx;
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    this.bp = ctx.createBiquadFilter();
    this.bp.type = 'bandpass';
    this.bp.frequency.value = 2400;
    this.bp.Q.value = 0.8;
    this.hiss = ctx.createBiquadFilter();
    this.hiss.type = 'highpass';
    this.hiss.frequency.value = 5000;
    this.gain = ctx.createGain();
    this.gain.gain.value = 0;
    this.hissGain = ctx.createGain();
    this.hissGain.gain.value = 0;
    src.connect(this.bp).connect(this.gain).connect(ctx.destination);
    src.connect(this.hiss).connect(this.hissGain).connect(ctx.destination);
    src.start();
    this.noise = src;
    this.hum = ctx.createOscillator();
    this.hum.type = 'sawtooth';
    this.hum.frequency.value = 100;
    this.humGain = ctx.createGain();
    this.humGain.gain.value = 0;
    this.hum.connect(this.humGain).connect(ctx.destination);
    this.hum.start();
    // crackle: short random pops, denser for a short arc
    this.popTimer = setInterval(() => this.pops(), 30);
  }

  private pops() {
    const ctx = this.ctx;
    if (!ctx || !this.state.lit || !this.enabled) return;
    const short = Math.max(0, Math.min(1, 1.6 - this.state.ratio)); // 1 at a short arc
    const n = Math.random() < 0.35 + 0.5 * short ? 1 + Math.floor(Math.random() * 3 * (0.4 + short)) : 0;
    for (let i = 0; i < n; i++) {
      const t = ctx.currentTime + Math.random() * 0.03;
      const g = ctx.createGain();
      const o = ctx.createBufferSource();
      o.buffer = this.noise!.buffer;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 1500 + Math.random() * 3000;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(this.volume * (0.25 + 0.35 * short), t + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.012 + Math.random() * 0.02);
      o.connect(f).connect(g).connect(ctx.destination);
      o.start(t, Math.random());
      o.stop(t + 0.05);
    }
  }

  /** arcRatio = arc length / electrode diameter (1 = textbook) */
  set(lit: boolean, stuck: boolean, arcRatio: number) {
    if (!Number.isFinite(arcRatio)) arcRatio = 1;
    this.state = { lit, stuck, ratio: arcRatio };
    const ctx = this.ctx;
    if (!ctx || !this.gain || !this.hissGain || !this.humGain || !this.bp) return;
    const t = ctx.currentTime;
    const on = this.enabled && lit;
    const long = Math.max(0, Math.min(2, arcRatio - 1));
    this.gain.gain.setTargetAtTime(on ? this.volume * (0.12 + 0.05 * long) : 0, t, 0.03);
    this.hissGain.gain.setTargetAtTime(on ? this.volume * 0.05 * long : 0, t, 0.05);
    this.bp.frequency.setTargetAtTime(2400 - 600 * long, t, 0.05);
    this.humGain.gain.setTargetAtTime(this.enabled && stuck ? this.volume * 0.05 : 0, t, 0.05);
  }

  stop() {
    if (this.popTimer) clearInterval(this.popTimer);
    this.popTimer = null;
    void this.ctx?.close();
    this.ctx = null;
  }
}
