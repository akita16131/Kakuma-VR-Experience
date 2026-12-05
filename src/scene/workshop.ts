/**
 * The setting every exercise sits in: a perforated steel welding table on a blue frame, in a
 * workshop whose wall fades into shadow. Procedural (canvas textures), so nothing to download and
 * nothing extra for the core's flash.
 */
import { BoxGeometry, CanvasTexture, Color, Fog, Mesh, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, type Scene, type Texture } from 'three';

const cache = new Map<string, Texture>();

/** one 100 mm cell of a fixture table: dark steel with a 28 mm bore and its chamfer */
function tableTexture(): Texture {
  if (cache.has('table')) return cache.get('table')!;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#3a4048';
  g.fillRect(0, 0, 128, 128);
  // faint grinding marks
  for (let i = 0; i < 70; i++) {
    g.fillStyle = `rgba(255,255,255,${0.015 + ((i * 37) % 10) / 400})`;
    g.fillRect(0, (i * 53) % 128, 128, 1);
  }
  const r = 18; // 28 mm in a 100 mm cell
  const grd = g.createRadialGradient(64, 64, r - 3, 64, 64, r + 3);
  grd.addColorStop(0, '#0b0d10');
  grd.addColorStop(0.55, '#14181d');
  grd.addColorStop(1, 'rgba(120,130,140,0.35)');
  g.fillStyle = grd;
  g.beginPath();
  g.arc(64, 64, r + 3, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#07090b';
  g.beginPath();
  g.arc(64, 64, r - 2, 0, Math.PI * 2);
  g.fill();
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  cache.set('table', t);
  return t;
}

/** the workshop wall behind: light from high windows, fading to shadow at the floor */
function backdropTexture(dark: boolean): Texture {
  const k = 'wall' + dark;
  if (cache.has(k)) return cache.get(k)!;
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 256;
  const g = c.getContext('2d')!;
  const grd = g.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, dark ? '#2b3440' : '#6f7c8a');
  grd.addColorStop(0.45, dark ? '#1b2129' : '#46505c');
  grd.addColorStop(1, dark ? '#0b0e12' : '#1d2228');
  g.fillStyle = grd;
  g.fillRect(0, 0, 16, 256);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  cache.set(k, t);
  return t;
}

export interface Bench {
  /** centre of the table top, mm */
  x: number;
  y: number;
  /** height of the table top surface (z), mm */
  top: number;
  w?: number;
  d?: number;
}

/** Add the table and the workshop around it; replaces a plain background colour. */
export function addWorkshop(scene: Scene, b: Bench, opts: { dark?: boolean } = {}) {
  const w = b.w ?? 1200;
  const d = b.d ?? 800;
  const tex = tableTexture().clone();
  tex.needsUpdate = true;
  tex.repeat.set(w / 100, d / 100);
  const top = new Mesh(new BoxGeometry(w, d, 25), [
    new MeshStandardMaterial({ color: 0x1d5ca8, metalness: 0.3, roughness: 0.5 }),
    new MeshStandardMaterial({ color: 0x1d5ca8, metalness: 0.3, roughness: 0.5 }),
    new MeshStandardMaterial({ color: 0x1d5ca8, metalness: 0.3, roughness: 0.5 }),
    new MeshStandardMaterial({ color: 0x1d5ca8, metalness: 0.3, roughness: 0.5 }),
    new MeshStandardMaterial({ map: tex, metalness: 0.55, roughness: 0.62 }),
    new MeshStandardMaterial({ color: 0x15181c }),
  ]);
  top.position.set(b.x, b.y, b.top - 12.5);
  top.name = 'table';
  scene.add(top);
  // blue frame rail under the top edge, as on a fixture table
  const rail = new Mesh(new BoxGeometry(w - 40, d - 40, 90), new MeshStandardMaterial({ color: 0x174c8c, metalness: 0.25, roughness: 0.55 }));
  rail.position.set(b.x, b.y, b.top - 25 - 45);
  scene.add(rail);
  scene.background = backdropTexture(!!opts.dark);
  const fogColor = new Color(opts.dark ? 0x0f1317 : 0x2a3039);
  scene.fog = new Fog(fogColor, 1400, 3600);
}
