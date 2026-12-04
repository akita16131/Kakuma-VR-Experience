/**
 * Built-in lesson diagrams, drawn as SVG (no image files: works offline and from the core).
 * Text inside figures is kept to symbols and numbers; captions carry the words, so they translate.
 */
import type { JSX } from 'preact';

const stroke = { fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } as const;

function Arrow({ x1, y1, x2, y2 }: { x1: number; y1: number; x2: number; y2: number }) {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const h = 7;
  return (
    <g {...stroke}>
      <line x1={x1} y1={y1} x2={x2} y2={y2} />
      <path d={`M${x2},${y2} L${x2 - h * Math.cos(a - 0.4)},${y2 - h * Math.sin(a - 0.4)} M${x2},${y2} L${x2 - h * Math.cos(a + 0.4)},${y2 - h * Math.sin(a + 0.4)}`} />
    </g>
  );
}

const FIGS: Record<string, () => JSX.Element> = {
  /** electrode above the work: arc length ≈ core diameter */
  'arc-length': () => (
    <svg viewBox="0 0 320 200" role="img">
      <rect x="20" y="150" width="280" height="24" fill="currentColor" opacity="0.15" />
      <rect x="146" y="20" width="16" height="104" fill="currentColor" opacity="0.55" />
      <rect x="151" y="20" width="6" height="110" fill="currentColor" />
      <path d="M150 132 L148 150 L160 150 L158 132 Z" fill="#ffcc33" stroke="#e08a00" />
      <path d="M120 150 q34 -14 68 0" fill="#c9c9c9" stroke="currentColor" />
      <Arrow x1={190} y1={130} x2={190} y2={148} />
      <Arrow x1={190} y1={148} x2={190} y2={130} />
      <text x="198" y="144" font-size="13">≈ ⌀</text>
      <text x="20" y="196" font-size="12">0 mm</text>
    </svg>
  ),
  /** work angle across the joint and travel (drag) angle along it */
  angles: () => (
    <svg viewBox="0 0 340 180" role="img">
      <g>
        <line x1="20" y1="150" x2="150" y2="150" {...stroke} />
        <line x1="85" y1="150" x2="85" y2="40" {...stroke} />
        <line x1="85" y1="150" x2="135" y2="100" stroke="currentColor" stroke-width="6" />
        <path d="M110 150 A25 25 0 0 0 103 132" {...stroke} />
        <text x="113" y="140" font-size="13">45°</text>
      </g>
      <g>
        <line x1="190" y1="150" x2="330" y2="150" {...stroke} />
        <line x1="250" y1="150" x2="272" y2="48" stroke="currentColor" stroke-width="6" />
        <line x1="250" y1="150" x2="250" y2="60" stroke="currentColor" stroke-dasharray="4 4" />
        <path d="M250 95 A55 55 0 0 1 262 96" {...stroke} />
        <text x="258" y="88" font-size="13">5–15°</text>
        <Arrow x1={210} y1={168} x2={170} y2={168} />
      </g>
    </svg>
  ),
  /** fillet weld parts */
  'fillet-parts': () => (
    <svg viewBox="0 0 300 200" role="img">
      <rect x="20" y="150" width="260" height="20" fill="currentColor" opacity="0.15" />
      <rect x="140" y="20" width="20" height="130" fill="currentColor" opacity="0.15" />
      <path d="M160 150 L160 100 Q170 140 210 150 Z" fill="#9aa4ad" stroke="currentColor" />
      <Arrow x1={170} y1={185} x2={210} y2={185} />
      <Arrow x1={210} y1={185} x2={160} y2={185} />
      <Arrow x1={225} y1={150} x2={225} y2={100} />
      <Arrow x1={225} y1={100} x2={225} y2={150} />
      <line x1="160" y1="150" x2="185" y2="125" stroke="#c0392b" stroke-width="2" stroke-dasharray="3 3" />
      <circle cx="160" cy="150" r="4" fill="#c0392b" />
    </svg>
  ),
  /** five-stud wheel: tighten 1-3-5-2-4 */
  'star-pattern': () => {
    const pts = [0, 1, 2, 3, 4].map((i) => {
      const a = ((90 + 72 * i) * Math.PI) / 180;
      return [150 + 70 * Math.cos(a), 100 - 70 * Math.sin(a)] as const;
    });
    const order = [0, 2, 4, 1, 3];
    return (
      <svg viewBox="0 0 300 200" role="img">
        <circle cx="150" cy="100" r="95" {...stroke} opacity="0.4" />
        <circle cx="150" cy="100" r="28" {...stroke} />
        <path d={order.map((k, i) => `${i ? 'L' : 'M'}${pts[k][0]},${pts[k][1]}`).join(' ') + 'Z'} stroke="#2e86de" stroke-width="2" fill="none" stroke-dasharray="5 4" />
        {pts.map(([x, y], i) => (
          <g>
            <circle cx={x} cy={y} r="14" fill="currentColor" opacity="0.85" />
            <text x={x} y={y + 5} text-anchor="middle" font-size="14" fill="#fff">
              {order.indexOf(i) + 1}
            </text>
          </g>
        ))}
      </svg>
    );
  },
  /** safe isolation sequence: isolate → prove → test → prove */
  'safe-isolation': () => {
    const steps = ['🔒', '✓', 'L–N L–E N–E', '✓'];
    return (
      <svg viewBox="0 0 360 110" role="img">
        {steps.map((s, i) => (
          <g>
            <rect x={10 + i * 88} y="20" width="72" height="60" rx="10" {...stroke} />
            <text x={46 + i * 88} y="56" text-anchor="middle" font-size={i === 2 ? 11 : 22}>
              {s}
            </text>
            {i < 3 && <Arrow x1={84 + i * 88} y1={50} x2={96 + i * 88} y2={50} />}
            <text x={46 + i * 88} y="100" text-anchor="middle" font-size="13">
              {i + 1}
            </text>
          </g>
        ))}
      </svg>
    );
  },
  /** E7018 classification breakdown */
  'electrode-code': () => (
    <svg viewBox="0 0 340 150" role="img">
      <text x="40" y="60" font-size="44" font-weight="700">
        E 70 1 8
      </text>
      {[
        [52, 'E'],
        [120, '70'],
        [178, '1'],
        [222, '8'],
      ].map(([x], i) => (
        <g>
          <line x1={x as number} y1={70} x2={x as number} y2={100 + i * 10} {...stroke} />
          <text x={(x as number) + 4} y={112 + i * 10} font-size="12">
            {i + 1}
          </text>
        </g>
      ))}
    </svg>
  ),
  /** PPE for arc welding */
  ppe: () => (
    <svg viewBox="0 0 240 220" role="img">
      <circle cx="120" cy="40" r="24" {...stroke} />
      <rect x="92" y="18" width="56" height="48" rx="10" fill="currentColor" opacity="0.8" />
      <rect x="104" y="32" width="32" height="12" fill="#2e7d32" />
      <path d="M80 75 h80 l12 70 h-104 z" fill="#8d6e63" opacity="0.8" />
      <rect x="60" y="80" width="18" height="60" rx="6" fill="#8d6e63" />
      <rect x="162" y="80" width="18" height="60" rx="6" fill="#8d6e63" />
      <rect x="56" y="136" width="26" height="22" rx="6" fill="#5d4037" />
      <rect x="158" y="136" width="26" height="22" rx="6" fill="#5d4037" />
      <rect x="92" y="145" width="22" height="55" fill="#455a64" />
      <rect x="126" y="145" width="22" height="55" fill="#455a64" />
      <rect x="86" y="198" width="32" height="14" rx="4" fill="#212121" />
      <rect x="122" y="198" width="32" height="14" rx="4" fill="#212121" />
    </svg>
  ),
  /** third-angle orthographic views of an L-shaped block: top above front, right side to the right */
  orthographic: () => (
    <svg viewBox="0 0 320 240" role="img">
      <g {...stroke}>
        {/* front view: an L */}
        <path d="M40 200 L160 200 L160 170 L80 170 L80 120 L40 120 Z" />
        {/* top view above: full width rectangle with the step line */}
        <rect x="40" y="40" width="120" height="50" />
        <line x1="80" y1="40" x2="80" y2="90" />
        {/* right side view: rectangle with hidden step line */}
        <rect x="200" y="120" width="50" height="80" />
        <line x1="200" y1="170" x2="250" y2="170" stroke-dasharray="5 4" />
      </g>
      <g stroke="currentColor" stroke-width="1" stroke-dasharray="2 4" opacity="0.6">
        <line x1="40" y1="95" x2="40" y2="115" />
        <line x1="160" y1="95" x2="160" y2="165" />
        <line x1="165" y1="120" x2="195" y2="120" />
        <line x1="165" y1="200" x2="195" y2="200" />
      </g>
      <text x="70" y="225" font-size="12">1</text>
      <text x="90" y="32" font-size="12">2</text>
      <text x="220" y="225" font-size="12">3</text>
    </svg>
  ),
  /** welding symbol: arrow, reference line, fillet triangle with leg size on the arrow side */
  'weld-symbol': () => (
    <svg viewBox="0 0 340 170" role="img">
      <g {...stroke}>
        <line x1="120" y1="90" x2="300" y2="90" />
        <line x1="120" y1="90" x2="50" y2="150" />
        <path d="M50 150 l14 -4 M50 150 l4 -14" />
        <path d="M190 90 L190 112 L212 90" fill="currentColor" />
        <line x1="120" y1="80" x2="300" y2="80" stroke-dasharray="6 5" opacity="0.6" />
      </g>
      <text x="168" y="108" font-size="14">6</text>
      <text x="230" y="112" font-size="13">300</text>
      <text x="40" y="40" font-size="12">A: ISO 2553</text>
    </svg>
  ),
};

export function Figure({ id, caption }: { id: string; caption: string }) {
  const F = FIGS[id];
  return (
    <figure class="lesson-fig" data-testid={'fig-' + id}>
      {F ? <F /> : <div class="muted">[{id}]</div>}
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}

export const FIGURE_IDS = Object.keys(FIGS);
