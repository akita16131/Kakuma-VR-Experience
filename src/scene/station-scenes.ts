/**
 * Wheel-hub and terminal-desk scenes (procedural, millimetres, Z up), from the build-pack CAD:
 * hub R 90 mm with five M12 studs on a 114.3 mm PCD; an 8-way terminal strip on a 30° desk.
 */
import {
  BoxGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  RingGeometry,
  Scene,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
  Vector3,
} from 'three';
import type { SceneContent } from './host';
import { mat } from './materials';
import { boltPosition } from '../emulator/station';
import { TERMINALS } from '../protocol/packets';

function label(text: string, bg = '#ffffff', fg = '#000000', w = 128, h = 64): Sprite {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = fg;
  g.lineWidth = 6;
  g.strokeRect(3, 3, w - 6, h - 6);
  g.fillStyle = fg;
  g.font = `bold ${Math.floor(h * 0.55)}px system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, w / 2, h / 2 + 2);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  const s = new Sprite(new SpriteMaterial({ map: t, depthTest: false }));
  s.scale.set(w / 6, h / 6, 1);
  return s;
}

// ================================================================== wheel hub
export class HubScene implements SceneContent {
  scene = new Scene();
  view = { target: new Vector3(0, 0, 20), position: new Vector3(-40, -330, 330) };
  private wrench = new Group();
  private rings: Mesh[] = [];
  private ringMat = { next: new MeshBasicMaterial({ color: 0xffd24a }), done: new MeshBasicMaterial({ color: 0x2fbf91 }), idle: new MeshBasicMaterial({ color: 0x555a60 }) };
  private nuts: Group[] = [];

  constructor() {
    const s = this.scene;
    s.background = new Color(0x22272d);
    const bench = new Mesh(new BoxGeometry(600, 400, 20), mat.bench());
    bench.position.set(0, 0, -10);
    s.add(bench);
    const disc = new Mesh(new CylinderGeometry(90, 90, 20, 64), mat.steel());
    disc.rotation.x = Math.PI / 2;
    disc.position.z = 10;
    const boss = new Mesh(new CylinderGeometry(32, 32, 10, 48), mat.steel());
    boss.rotation.x = Math.PI / 2;
    boss.position.z = 25;
    s.add(disc, boss);
    for (let i = 1; i <= 5; i++) {
      const p = boltPosition(i);
      const g = new Group();
      const nut = new Mesh(new CylinderGeometry(9.5, 9.5, 12, 6), mat.steel());
      nut.rotation.x = Math.PI / 2;
      nut.position.z = 6;
      const stud = new Mesh(new CylinderGeometry(6, 6, 14, 16), new MeshStandardMaterial({ color: 0x9ea4aa, metalness: 0.8, roughness: 0.3 }));
      stud.rotation.x = Math.PI / 2;
      stud.position.z = 14;
      g.add(nut, stud);
      g.position.set(p[0], p[1], 20);
      s.add(g);
      this.nuts.push(g);
      const ring = new Mesh(new RingGeometry(13, 17, 32), this.ringMat.idle);
      ring.position.set(p[0], p[1], 20.3);
      s.add(ring);
      this.rings.push(ring);
      const l = label('B' + i);
      l.position.set(p[0] * 1.42, p[1] * 1.42, 32);
      s.add(l);
    }
    // wrench: spanner bar + torque head + core, ring end at the origin of the group
    const bar = new Mesh(new BoxGeometry(240, 12, 5.5), mat.steel());
    bar.position.set(120, 0, 8);
    const head = new Mesh(new BoxGeometry(60, 40, 32), mat.housing());
    head.position.set(50, 0, 26);
    const core = new Mesh(new BoxGeometry(130, 69, 36.5), mat.core());
    core.position.set(90, 0, 60);
    const grip = new Mesh(new BoxGeometry(80, 34, 28), mat.handle());
    grip.position.set(215, 0, 8);
    this.wrench.add(bar, head, core, grip);
    this.wrench.visible = false;
    s.add(this.wrench);
  }

  /** bolt the spanner is on (0 = lifted), wrench angle (deg, clockwise +), next and done bolts */
  set(bolt: number, turnDeg: number, next: number, done: number[]) {
    this.rings.forEach((r, i) => (r.material = done.includes(i + 1) ? this.ringMat.done : next === i + 1 ? this.ringMat.next : this.ringMat.idle));
    if (!bolt) {
      this.wrench.visible = false;
      return;
    }
    const p = boltPosition(bolt);
    this.wrench.visible = true;
    this.wrench.position.set(p[0], p[1], 20);
    const base = Math.atan2(p[1], p[0]) + Math.PI * 0.55; // handle roughly tangential
    this.wrench.rotation.z = base - (turnDeg * Math.PI) / 180;
    this.nuts[bolt - 1].rotation.z = -(turnDeg * Math.PI) / 180;
  }
}

// =============================================================== terminal desk
export class DeskScene implements SceneContent {
  scene = new Scene();
  view = { target: new Vector3(0, 0, 40), position: new Vector3(0, -260, 260) };
  private probeA: Group;
  private probeB: Group;
  private display: Sprite;
  private displayCanvas: HTMLCanvasElement;
  private terms: Vector3[] = [];
  private lastText = '';

  constructor() {
    const s = this.scene;
    s.background = new Color(0x22272d);
    const bench = new Mesh(new BoxGeometry(600, 400, 20), mat.bench());
    bench.position.set(0, 0, -10);
    s.add(bench);
    const desk = new Mesh(new BoxGeometry(170, 70, 40), new MeshStandardMaterial({ color: 0xd9d4c4, roughness: 0.8 }));
    desk.position.set(0, 0, 20);
    s.add(desk);
    const strip = new Mesh(new BoxGeometry(130, 22, 14), new MeshStandardMaterial({ color: 0x3f6fb5, roughness: 0.6 }));
    strip.position.set(0, 0, 47);
    s.add(strip);
    for (let i = 1; i <= 8; i++) {
      const x = -52.5 + 15 * (i - 1);
      const screw = new Mesh(new CylinderGeometry(3.5, 3.5, 2, 16), mat.brass());
      screw.rotation.x = Math.PI / 2;
      screw.position.set(x, 0, 55);
      s.add(screw);
      this.terms.push(new Vector3(x, 0, 56));
      const name = TERMINALS[i];
      const bg = name.startsWith('L') || name.startsWith('SW') ? '#8a4b16' : name.startsWith('N') ? '#1f4fa0' : '#2e7d32';
      const l = label(name, bg, '#ffffff', 160, 64);
      l.scale.set(13, 5.2, 1);
      l.position.set(x, -18, 50);
      s.add(l);
    }
    const sign = label('IN  |  OUT  |  SWITCH', '#ffd24a', '#000', 512, 64);
    sign.scale.set(110, 14, 1);
    sign.position.set(0, 24, 62);
    s.add(sign);
    const mk = (color: number) => {
      const g = new Group();
      const body = new Mesh(new CylinderGeometry(4.7, 4.7, 70, 16), new MeshStandardMaterial({ color, roughness: 0.5 }));
      body.position.z = 40;
      body.rotation.x = Math.PI / 2;
      const tip = new Mesh(new CylinderGeometry(1, 1, 8, 8), mat.steel());
      tip.rotation.x = Math.PI / 2;
      tip.position.z = 2;
      g.add(body, tip);
      return g;
    };
    this.probeA = mk(0xc1121f);
    this.probeB = mk(0x111111);
    s.add(this.probeA, this.probeB);
    this.displayCanvas = document.createElement('canvas');
    this.displayCanvas.width = 256;
    this.displayCanvas.height = 96;
    const t = new CanvasTexture(this.displayCanvas);
    t.colorSpace = SRGBColorSpace;
    this.display = new Sprite(new SpriteMaterial({ map: t, depthTest: false }));
    this.display.scale.set(64, 24, 1);
    this.display.position.set(0, 40, 120);
    s.add(this.display);
    this.set(0, 0, null);
  }

  set(a: number, b: number, reading: number | null) {
    const park = (p: Group, x: number) => p.position.set(x, -60, 30);
    if (a) this.probeA.position.copy(this.terms[a - 1]);
    else park(this.probeA, -95);
    if (b) this.probeB.position.copy(this.terms[b - 1]);
    else park(this.probeB, 95);
    const text = reading === null ? '— — —' : `${Math.round(reading)} V`;
    if (text === this.lastText) return;
    this.lastText = text;
    const g = this.displayCanvas.getContext('2d')!;
    g.fillStyle = '#0d120f';
    g.fillRect(0, 0, 256, 96);
    g.fillStyle = reading !== null && reading >= 50 ? '#ff6a3d' : '#7dffb0';
    g.font = 'bold 64px ui-monospace, monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 128, 50);
    (this.display.material.map as CanvasTexture).needsUpdate = true;
  }
}
