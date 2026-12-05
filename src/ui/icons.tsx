/** Inline SVG icons (stroke style, 24×24). Icon-led UI works before translations are verified. */
const P: Record<string, string> = {
  home: 'M3 11 12 3l9 8M5 9.5V21h5v-6h4v6h5V9.5',
  shield: 'M12 2 4 5v6c0 5 3.5 9 8 11 4.5-2 8-6 8-11V5zM8.5 12l2.5 2.5 4.5-5',
  station: 'M4 21V9h16v12M4 13h16M8 9V5h8v4M9 17h2M13 17h2',
  path: 'M5 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM19 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM7 17h6a3 3 0 0 0 0-6h-2a3 3 0 0 1 0-6h6',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  spark: 'M12 2v4M12 18v4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8M2 12h4M18 12h4M4.9 19.1l2.8-2.8M16.3 7.7l2.8-2.8',
  weld: 'M13 2 4 14h7l-1 8 9-12h-7z',
  torque: 'M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z',
  tester: 'M9 2v6l-4 8a3 3 0 0 0 2.7 4h8.6a3 3 0 0 0 2.7-4l-4-8V2M8 2h8M10 14h4',
  tjoint: 'M3 20h18M12 20V6M8 20c0-2 2-4 4-4M16 20c0-2-2-4-4-4',
  plate: 'M3 14h18v4H3zM6 14c2-2 10-2 12 0',
  hub: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 6a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 5v1M18.5 9.5l-.9.4M16.5 17.5l-.6-.8M7.5 17.5l.6-.8M5.5 9.5l.9.4',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M16 3.5a4 4 0 0 1 0 7.5M18 14a7 7 0 0 1 4 7',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  lock: 'M6 11V8a6 6 0 1 1 12 0v3M5 11h14v10H5z',
  bluetooth: 'M7 7l10 10-5 4V3l5 4L7 17',
  wifi: 'M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M12 20h.01',
  chip: 'M7 7h10v10H7zM9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3',
  cursor: 'M4 3l7 17 2.5-7.5L21 10z',
  battery: 'M3 8h15v8H3zM20 11v2',
  play: 'M7 4l13 8-13 8z',
  stop: 'M6 6h12v12H6z',
  replay: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5',
  download: 'M12 3v12M7 10l5 5 5-5M4 21h16',
  upload: 'M12 21V9M7 14l5-5 5 5M4 3h16',
  globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  check: 'M4 12l5 5L20 6',
  x: 'M5 5l14 14M19 5L5 19',
  up: 'M12 5l8 12H4z',
  down: 'M12 19L4 7h16z',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v6M12 7h.01',
  warn: 'M12 3l10 18H2zM12 10v5M12 18h.01',
  headset: 'M2 9h20v8H15l-3-3-3 3H2zM6 12a1.5 1.5 0 1 0 0 .01M18 12a1.5 1.5 0 1 0 0 .01',
  screen: 'M3 4h18v12H3zM8 20h8M12 16v4',
  back: 'M15 5l-7 7 7 7',
  plus: 'M12 5v14M5 12h14',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14',
  gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19 12l2-1-1-3-2 .3-1.4-1.4L17 4l-3-1-1 2h-2l-1-2-3 1 .4 2.6L6 8.3 4 8l-1 3 2 1v2l-2 1 1 3 2-.3 1.4 1.4L7 21l3 1 1-2h2l1 2 3-1-.4-2.6 1.4-1.4 2 .3 1-3-2-1z',
  flag: 'M5 21V4h11l-2 4 2 4H5',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  sun: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM12 1v3M12 20v3M1 12h3M20 12h3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1',
  moon: 'M20 14A8 8 0 1 1 10 4a6 6 0 0 0 10 10z',
  sound: 'M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12',
  mute: 'M4 9h4l5-4v14l-5-4H4zM16 9l6 6M22 9l-6 6',
  print: 'M6 9V3h12v6M6 18H3V9h18v9h-3M6 14h12v7H6z',
  book: 'M4 4h7a3 3 0 0 1 3 3v14a2 2 0 0 0-2-2H4zM20 4h-6M20 4v15h-6',
  camera: 'M3 7h4l2-3h6l2 3h4v13H3zM12 10a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  clipboard: 'M9 3h6v3H9zM7 4H5v17h14V4h-2M8 11h8M8 15h5',
  grad: 'M2 9l10-5 10 5-10 5zM6 11v5c3 3 9 3 12 0v-5M22 9v6',
  rod: 'M12 2v14M9 16h6l-3 6z',
  probe: 'M7 21l4-4M10 18l8-8 2 2-8 8zM18 10l2-6-6 2',
};

export function Icon({ name, size = 24, title, class: cls }: { name: string; size?: number; title?: string; class?: string }) {
  const d = P[name] ?? P.info;
  return (
    <svg class={'icon ' + (cls ?? '')} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden={title ? undefined : 'true'} role={title ? 'img' : undefined}>
      {title && <title>{title}</title>}
      <path d={d} />
    </svg>
  );
}
