/** Procedural textures and materials: generated at run time from tiny canvases, no image files. */
import { CanvasTexture, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, type Texture } from 'three';
import { Rng } from '../emulator/rng';

function canvas(n: number) {
  const c = document.createElement('canvas');
  c.width = c.height = n;
  return c;
}

const cache = new Map<string, Texture>();

/** Mill-scale steel: mottled grey with fine streaks. */
export function steelTexture(): Texture {
  const k = 'steel';
  if (cache.has(k)) return cache.get(k)!;
  const c = canvas(128);
  const g = c.getContext('2d')!;
  const r = new Rng(7);
  g.fillStyle = '#7d838a';
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) {
    const v = 100 + Math.floor(r.next() * 60);
    g.fillStyle = `rgba(${v},${v + 4},${v + 10},0.25)`;
    g.fillRect(r.next() * 128, r.next() * 128, 1 + r.next() * 10, 1);
  }
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = SRGBColorSpace;
  cache.set(k, t);
  return t;
}

/** Radial glow for the arc and hot metal. */
export function glowTexture(): Texture {
  const k = 'glow';
  if (cache.has(k)) return cache.get(k)!;
  const c = canvas(64);
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.2, 'rgba(210,230,255,0.9)');
  grd.addColorStop(0.5, 'rgba(120,160,255,0.35)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  cache.set(k, t);
  return t;
}

/** Ruler marks for the coupon (the speckle sheet's ruler, in the virtual scene). */
export function rulerTexture(): Texture {
  const k = 'ruler';
  if (cache.has(k)) return cache.get(k)!;
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 32;
  const g = c.getContext('2d')!;
  g.fillStyle = '#e8e4d8';
  g.fillRect(0, 0, 1024, 32);
  g.fillStyle = '#222';
  for (let mm = 0; mm <= 200; mm += 5) {
    const x = (mm / 200) * 1023;
    g.fillRect(x, 0, mm % 10 === 0 ? 2 : 1, mm % 10 === 0 ? 16 : 8);
    if (mm % 50 === 0) {
      g.font = '12px sans-serif';
      g.fillText(String(mm), x + 2, 28);
    }
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  cache.set(k, t);
  return t;
}

export const mat = {
  steel: () => new MeshStandardMaterial({ color: 0xa4a9af, map: steelTexture(), metalness: 0.55, roughness: 0.55 }),
  bench: () => new MeshStandardMaterial({ color: 0x3a3f45, metalness: 0.3, roughness: 0.8 }),
  handle: () => new MeshStandardMaterial({ color: 0x1f2a36, metalness: 0.1, roughness: 0.6 }),
  core: () => new MeshStandardMaterial({ color: 0x2a3038, metalness: 0.2, roughness: 0.45 }),
  housing: () => new MeshStandardMaterial({ color: 0x1d5ca8, metalness: 0.15, roughness: 0.5 }),
  flux: (electrode: string) => new MeshStandardMaterial({ color: electrode === 'E7018' ? 0x8f8a7c : 0xc9b98f, roughness: 0.9 }),
  brass: () => new MeshStandardMaterial({ color: 0xb58a3a, metalness: 0.8, roughness: 0.35 }),
};
