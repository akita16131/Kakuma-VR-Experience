import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { Icon } from './icons';
import { fmt, t } from '../i18n';
import type { Band } from '../domain/scoring';

export type Status = 'ok' | 'low' | 'high' | 'off';

/** Status is always shown as shape + word, never by colour alone. */
export function StatusMark({ s, size = 22 }: { s: Status; size?: number }) {
  if (s === 'off') return <span class="status off">–</span>;
  return (
    <span class={'status ' + s}>
      <Icon name={s === 'ok' ? 'check' : s === 'high' ? 'up' : 'down'} size={size} />
      <span class="status-word">{t(s === 'ok' ? 'status.ok' : s === 'high' ? 'status.high' : 'status.low')}</span>
    </span>
  );
}

export function statusOf(v: number, b: Band): Status {
  if (!Number.isFinite(v)) return 'off';
  return v < b.lo ? 'low' : v > b.hi ? 'high' : 'ok';
}

/**
 * Big horizontal gauge. The target band is a striped green zone (stripes so it reads in
 * greyscale and for colour-blind users), the value is a black/white triangle marker.
 */
export function Gauge(props: { label: string; icon: string; value: number; unit: string; band: Band; min: number; max: number; digits?: number; testid?: string }) {
  const { value, band, min, max } = props;
  const s = statusOf(value, band);
  const pct = (v: number) => `${Math.max(0, Math.min(100, ((v - min) / (max - min)) * 100))}%`;
  return (
    <div class={'gauge g-' + s} data-testid={props.testid}>
      <div class="g-head">
        <Icon name={props.icon} />
        <span class="g-label">{props.label}</span>
        <StatusMark s={s} />
      </div>
      <div class="g-value" dir="ltr">
        {Number.isFinite(value) ? fmt(value, props.digits ?? 1) : '–'}
        <span class="g-unit">{props.unit}</span>
      </div>
      <div class="g-track" dir="ltr" aria-hidden="true">
        <div class="g-band" style={{ left: pct(band.lo), width: `calc(${pct(band.hi)} - ${pct(band.lo)})` }} />
        {Number.isFinite(value) && <div class="g-marker" style={{ left: pct(Math.max(min, Math.min(max, value))) }} />}
      </div>
      <div class="g-scale" dir="ltr">
        <span>{fmt(band.lo, props.digits ?? 1)}</span>
        <span>{t('gauge.target')}</span>
        <span>{fmt(band.hi, props.digits ?? 1)}</span>
      </div>
    </div>
  );
}

export interface TrendRow {
  label: string;
  values: { t: number; v: number }[];
  band: Band;
  min: number;
  max: number;
}

/** Last N seconds of every parameter, one row each, target band shaded. */
export function TrendStrip({ rows, seconds = 10, now }: { rows: TrendRow[]; seconds?: number; now: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = c.clientWidth,
      H = c.clientHeight;
    if (c.width !== W * dpr) {
      c.width = W * dpr;
      c.height = H * dpr;
    }
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const css = getComputedStyle(c);
    const fg = css.getPropertyValue('--fg') || '#000';
    const okc = css.getPropertyValue('--ok') || '#00775a';
    g.clearRect(0, 0, W, H);
    const rh = H / rows.length;
    const labelW = 0;
    rows.forEach((r, i) => {
      const y0 = i * rh;
      const yv = (v: number) => y0 + rh - 3 - ((Math.max(r.min, Math.min(r.max, v)) - r.min) / (r.max - r.min)) * (rh - 6);
      g.fillStyle = okc;
      g.globalAlpha = 0.22;
      g.fillRect(labelW, yv(r.band.hi), W - labelW, yv(r.band.lo) - yv(r.band.hi));
      g.globalAlpha = 1;
      g.strokeStyle = fg;
      g.lineWidth = 2;
      g.beginPath();
      let started = false;
      for (const p of r.values) {
        const x = labelW + ((p.t - (now - seconds * 1000)) / (seconds * 1000)) * (W - labelW);
        if (x < labelW || !Number.isFinite(p.v)) {
          started = false;
          continue;
        }
        if (!started) g.moveTo(x, yv(p.v));
        else g.lineTo(x, yv(p.v));
        started = true;
      }
      g.stroke();
      g.fillStyle = fg;
      g.font = '12px system-ui, sans-serif';
      g.fillText(r.label, 4, y0 + 13);
      g.globalAlpha = 0.25;
      g.fillRect(0, y0 + rh - 1, W, 1);
      g.globalAlpha = 1;
    });
  });
  return <canvas class="trend" ref={ref} aria-label={t('live.trend')} role="img" />;
}

export function Prompt({ k, tone }: { k: string | null; tone: 'ok' | 'act' | 'stop' }) {
  if (!k) return null;
  return (
    <div class={'prompt p-' + tone} role="status" aria-live="polite" data-testid="prompt">
      <Icon name={tone === 'ok' ? 'check' : tone === 'stop' ? 'warn' : 'info'} size={34} />
      <span>{t('prompt.' + k)}</span>
    </div>
  );
}

export function ScoreRing({ score, label, size = 140 }: { score: number; label?: string; size?: number }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const s = Math.max(0, Math.min(100, score));
  const band = s >= 75 ? 'ok' : s >= 50 ? 'mid' : 'bad';
  return (
    <div class={'ring r-' + band} style={{ width: size, height: size }} data-testid="score">
      <svg viewBox="0 0 120 120" width={size} height={size}>
        <circle cx="60" cy="60" r={r} class="ring-bg" />
        <circle cx="60" cy="60" r={r} class="ring-fg" stroke-dasharray={`${(c * s) / 100} ${c}`} transform="rotate(-90 60 60)" />
      </svg>
      <div class="ring-text">
        <b dir="ltr">{Math.round(s)}</b>
        <small>{label ?? t('report.outOf100')}</small>
      </div>
    </div>
  );
}

export function Bar({ value, max = 100 }: { value: number; max?: number }) {
  return (
    <div class="bar" role="meter" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={max}>
      <div style={{ width: `${Math.max(0, Math.min(100, (value / max) * 100))}%` }} />
    </div>
  );
}

export function SimBadge({ show = true }: { show?: boolean }) {
  if (!show) return null;
  return (
    <span class="badge sim" title={t('sim.explain')} data-testid="sim-badge">
      <Icon name="chip" size={16} /> {t('sim.label')}
    </span>
  );
}

export function CursorBadge({ show = true }: { show?: boolean }) {
  if (!show) return null;
  return (
    <span class="badge cursor" title={t('cursor.explain')}>
      <Icon name="cursor" size={16} /> {t('cursor.label')}
    </span>
  );
}

export function Card({ children, class: cls }: { children: ComponentChildren; class?: string }) {
  return <section class={'card ' + (cls ?? '')}>{children}</section>;
}

export function BigButton(props: { icon: string; label: string; onClick: () => void; tone?: 'primary' | 'danger' | 'plain'; disabled?: boolean; testid?: string }) {
  return (
    <button class={'big ' + (props.tone ?? 'primary')} onClick={props.onClick} disabled={props.disabled} data-testid={props.testid}>
      <Icon name={props.icon} size={28} />
      <span>{props.label}</span>
    </button>
  );
}
