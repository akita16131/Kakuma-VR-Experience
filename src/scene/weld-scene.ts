/**
 * Welding scene: bench, coupon (T-fillet or plate), electrode holder with the core, the virtual
 * rod (length = live burn-off), arc light, molten pool, spatter, and the bead mesh generated from
 * the engine's bead bins (width, height, ripples, heat tint, defects drawn where they happened).
 * All geometry is procedural; units are millimetres; the joint runs along +X.
 */
import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  PointLight,
  Points,
  PointsMaterial,
  Quaternion,
  Scene,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  Vector3,
} from 'three';
import type { SceneContent } from './host';
import { glowTexture, mat, rulerTexture } from './materials';
import { quatFromTilt } from '../math/angles';
import type { BeadBin } from '../domain/welding/bead';
import { DEFECT_KINDS } from '../domain/welding/bead';
import type { Defect } from '../domain/welding/defects';

export interface WeldPose {
  /** mm along the joint from the start mark */
  pos: number;
  lat: number;
  work: number;
  travel: number;
  sideDeg: number;
  /** virtual tip gap to the work along the rod (mm) */
  gap: number;
  rod: number; // protrusion below the jaw
  lit: boolean;
  stuck: boolean;
  arcLength: number;
  /** 0..1 spatter intensity */
  spatter: number;
}

const REF_SHIFT = -120;
const toThree = (q: [number, number, number, number]) => new Quaternion(q[1], q[2], q[3], q[0]);
const FLAG = (k: string) => 1 << DEFECT_KINDS.indexOf(k as never);

export class WeldScene implements SceneContent {
  scene = new Scene();
  view: { target: Vector3; position: Vector3 };
  private tool = new Group();
  private rod: Mesh;
  private rodTip: Mesh;
  private arcSprite: Sprite;
  private poolSprite: Sprite;
  private arcLight: PointLight;
  private bead: Mesh | null = null;
  private refBead: Mesh | null = null;
  private refCoupon: Group | null = null;
  private beadMat = new MeshStandardMaterial({ vertexColors: true, metalness: 0.6, roughness: 0.45, side: DoubleSide });
  private sparks: Points;
  private sparkVel: Float32Array;
  private sparkLife: Float32Array;
  private marks: InstancedMesh; // porosity pits, slag, spatter balls, strike scars
  private pose: WeldPose | null = null;
  private flicker = 0;
  private dRod: number;

  constructor(
    public joint: 'fillet' | 'plate',
    public startMark: number,
    electrode: string,
    diameterMm: number,
  ) {
    this.dRod = diameterMm;
    const s = this.scene;
    s.background = new Color(0x22272d);
    // bench
    const bench = new Mesh(new BoxGeometry(520, 380, 20), mat.bench());
    bench.position.set(100, 0, -14 - (joint === 'fillet' ? 4 : 6));
    s.add(bench);
    if (joint === 'fillet') {
      const base = new Mesh(new BoxGeometry(200, 100, 4), mat.steel());
      base.position.set(100, -2, -2); // y ∈ [−52, 48]
      const web = new Mesh(new BoxGeometry(200, 4, 46), mat.steel());
      web.position.set(100, -2, 23); // y ∈ [−4, 0]
      s.add(base, web);
      const ruler = new Mesh(new PlaneGeometry(200, 7), new MeshBasicMaterial({ map: rulerTexture() }));
      ruler.position.set(100, 44, 0.05);
      s.add(ruler);
    } else {
      const plate = new Mesh(new BoxGeometry(200, 120, 6), mat.steel());
      plate.position.set(100, 0, -3);
      s.add(plate);
      const ruler = new Mesh(new PlaneGeometry(200, 7), new MeshBasicMaterial({ map: rulerTexture() }));
      ruler.position.set(100, 54, 0.05);
      s.add(ruler);
      // chalk line to weld along
      const line = new Mesh(new PlaneGeometry(200, 0.8), new MeshBasicMaterial({ color: 0xf2f2e8 }));
      line.position.set(100, 0, 0.04);
      s.add(line);
    }
    // start mark
    const mark = new Mesh(new PlaneGeometry(1.2, joint === 'fillet' ? 30 : 40), new MeshBasicMaterial({ color: 0xffd24a }));
    mark.position.set(startMark, joint === 'fillet' ? 20 : 0, 0.06);
    s.add(mark);

    // tool: core box + cradle + jaw + handle (body frame: origin on the electrode axis at the core floor)
    const core = new Mesh(new BoxGeometry(130, 69, 36.5), mat.core());
    core.position.set(-13, 0, 18.25);
    const cradle = new Mesh(new BoxGeometry(146, 77, 3), mat.housing());
    cradle.position.set(-13, 0, -1.5);
    const jaw = new Mesh(new BoxGeometry(24, 20, 12), mat.brass());
    jaw.position.set(0, 0, -9);
    const handle = new Mesh(new CylinderGeometry(17, 17, 150, 20), mat.handle());
    handle.rotation.z = Math.PI / 2;
    handle.rotation.y = (12 * Math.PI) / 180;
    handle.position.set(-175, 0, -14);
    const rodGeo = new CylinderGeometry(diameterMm / 2 + 0.8, diameterMm / 2 + 0.8, 1, 12);
    rodGeo.translate(0, -0.5, 0);
    rodGeo.rotateX(Math.PI / 2); // along −Z
    this.rod = new Mesh(rodGeo, mat.flux(electrode));
    this.rod.position.set(0, 0, -15);
    this.rodTip = new Mesh(new SphereGeometry(diameterMm / 2, 10, 8), new MeshBasicMaterial({ color: 0x3a3a3a }));
    this.tool.add(core, cradle, jaw, handle, this.rod, this.rodTip);
    s.add(this.tool);

    // arc, pool, light
    this.arcSprite = new Sprite(new SpriteMaterial({ map: glowTexture(), color: 0xdfe8ff, blending: AdditiveBlending, depthWrite: false, transparent: true }));
    this.poolSprite = new Sprite(new SpriteMaterial({ map: glowTexture(), color: 0xff9a3a, blending: AdditiveBlending, depthWrite: false, transparent: true }));
    this.arcLight = new PointLight(0xcfe0ff, 0, 600, 1.4);
    s.add(this.arcSprite, this.poolSprite, this.arcLight);

    // spatter sparks
    const N = 120;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(N * 3), 3).setUsage(DynamicDrawUsage));
    this.sparks = new Points(g, new PointsMaterial({ color: 0xffc070, size: 1.6, blending: AdditiveBlending, transparent: true, depthWrite: false }));
    this.sparkVel = new Float32Array(N * 3);
    this.sparkLife = new Float32Array(N);
    s.add(this.sparks);

    this.marks = new InstancedMesh(new CircleGeometry(1, 8), new MeshBasicMaterial({ color: 0xffffff }), 400);
    this.marks.count = 0;
    s.add(this.marks);

    // welder's three-quarter view: the joint and the holder (up to ~400 mm above it) both in frame
    this.view =
      joint === 'fillet'
        ? { target: new Vector3(startMark + 70, 10, 110), position: new Vector3(startMark + 330, 640, 420) }
        : { target: new Vector3(startMark + 70, 0, 110), position: new Vector3(startMark + 330, 620, 440) };
  }

  /** where on the work the tip is aiming (world) */
  private aim(pos: number, lat: number): Vector3 {
    const x = this.startMark + pos;
    // + lateral is toward the core's left = world −y (the core's nose points to −x)
    return this.joint === 'fillet' ? new Vector3(x, Math.max(0, -lat), 0) : new Vector3(x, -lat, 0);
  }

  setPose(p: WeldPose) {
    this.pose = p;
    const q = toThree(quatFromTilt(p.travel, p.sideDeg, 180));
    const dir = new Vector3(0, 0, -1).applyQuaternion(q); // toward the work
    const tip = this.aim(p.pos, p.lat).addScaledVector(dir, -Math.max(-2, Number.isFinite(p.gap) ? p.gap : 15));
    const up = new Vector3(0, 0, 1).applyQuaternion(q);
    const origin = tip.clone().addScaledVector(up, 15 + p.rod);
    this.tool.position.copy(origin);
    this.tool.quaternion.copy(q);
    this.rod.scale.set(1, 1, Math.max(0.1, p.rod));
    this.rodTip.position.set(0, 0, -15 - p.rod);
    (this.rodTip.material as MeshBasicMaterial).color.set(p.lit ? 0xfff2c0 : p.stuck ? 0xff6a20 : 0x3a3a3a);
    const show = p.lit;
    this.arcSprite.visible = show;
    this.poolSprite.visible = show;
    this.arcLight.intensity = show ? 9e3 : 0;
    if (show) {
      const al = Math.max(0.5, p.arcLength);
      this.arcSprite.position.copy(tip).addScaledVector(dir, al * 0.5);
      this.arcSprite.scale.setScalar(10 + al * 4);
      this.poolSprite.position.copy(this.aim(p.pos, p.lat)).add(new Vector3(0, 0, 0.6));
      this.poolSprite.scale.setScalar(8 + al);
      this.arcLight.position.copy(tip).add(new Vector3(0, 0, 4));
    }
  }

  /** Rebuild the bead mesh from bins. */
  setBead(bins: BeadBin[], defects: Defect[] = []) {
    if (this.bead) {
      this.scene.remove(this.bead);
      this.bead.geometry.dispose();
    }
    this.bead = bins.length > 1 ? new Mesh(this.beadGeometry(bins, 0), this.beadMat) : null;
    if (this.bead) this.scene.add(this.bead);
    this.setMarks(bins, defects);
  }

  /** Reference bead (middle of every band) shown beside the learner's, for the report. */
  setReference(bins: BeadBin[] | null) {
    if (this.refBead) {
      this.scene.remove(this.refBead);
      this.refBead.geometry.dispose();
      this.refBead = null;
    }
    if (!bins?.length) return;
    // the reference bead (middle of every band) is drawn on a second coupon beside the learner's
    const off = this.joint === 'fillet' ? REF_SHIFT : 32;
    this.refBead = new Mesh(this.beadGeometry(bins, off), new MeshStandardMaterial({ vertexColors: true, metalness: 0.6, roughness: 0.45, side: DoubleSide }));
    this.scene.add(this.refBead);
    if (this.joint === 'fillet' && !this.refCoupon) {
      const g = new Group();
      const base = new Mesh(new BoxGeometry(200, 100, 4), mat.steel());
      base.position.set(100, -2 + REF_SHIFT, -2);
      const web = new Mesh(new BoxGeometry(200, 4, 46), mat.steel());
      web.position.set(100, -2 + REF_SHIFT, 23);
      g.add(base, web);
      this.refCoupon = g;
      this.scene.add(g);
    }
  }

  /** report view: hide the tool and look at the beads */
  reportView() {
    this.view = { target: new Vector3(this.startMark + 70, this.joint === 'fillet' ? REF_SHIFT / 2 : 16, 0), position: new Vector3(this.startMark + 150, 230, 210) };
  }
  showTool(on: boolean) {
    this.tool.visible = on;
  }

  private beadGeometry(bins: BeadBin[], refOffset: number): BufferGeometry {
    const K = 11;
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const metal = new Color(0x9aa1a8);
    const straw = new Color(0xc8a24a);
    const blue = new Color(0x4d6bb3);
    const dark = new Color(0x2b2b2b);
    const sorted = [...bins].sort((a, b) => a.i - b.i);
    sorted.forEach((b, j) => {
      const x = this.startMark + b.i;
      const rip = 1 + 0.06 * Math.cos((2 * Math.PI * b.i) / Math.max(0.6, b.ripple));
      const heatT = Math.max(0, Math.min(1, (b.heat - 400) / 900));
      const undercut = (b.flags & FLAG('undercut')) !== 0;
      const lof = (b.flags & FLAG('lackOfFusion')) !== 0;
      const overlap = (b.flags & FLAG('overlap')) !== 0;
      for (let k = 0; k < K; k++) {
        const s = k / (K - 1);
        let y: number, z: number;
        if (this.joint === 'fillet') {
          // equal-leg fillet with a convex face, from the toe on the base to the toe on the web
          const L = Math.sqrt((2 * b.area) / 1.15) * (overlap && (k === 0 || k === K - 1) ? 1.15 : 1);
          const bulge = 0.18 * L * Math.sin(Math.PI * s) * rip;
          y = L * (1 - s) + bulge * 0.707;
          z = L * s + bulge * 0.707;
          y += Math.max(0, -b.lat) * 0.5 + refOffset;
        } else {
          const th = Math.PI * s;
          y = (b.width / 2) * Math.cos(th) - b.lat + refOffset;
          z = Math.max(0.05, b.height * Math.sin(th) * rip);
        }
        pos.push(x, y, z + 0.03);
        const edge = Math.abs(s - 0.5) * 2; // 0 at crown, 1 at toes
        const c = metal.clone().lerp(heatT > 0.5 ? blue : straw, heatT * edge * 0.8);
        if ((undercut || lof) && (k === 0 || k === K - 1)) c.copy(dark);
        col.push(c.r, c.g, c.b);
      }
      if (j > 0) {
        const a0 = (j - 1) * K;
        const b0 = j * K;
        for (let k = 0; k < K - 1; k++) idx.push(a0 + k, b0 + k, a0 + k + 1, a0 + k + 1, b0 + k, b0 + k + 1);
      }
    });
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  private setMarks(bins: BeadBin[], defects: Defect[]) {
    const m = this.marks;
    const o = new Object3D();
    let n = 0;
    const put = (x: number, y: number, z: number, r: number, color: number, nz = 1) => {
      if (n >= 400) return;
      o.position.set(x, y, z);
      o.scale.setScalar(r);
      o.lookAt(x, y + (nz === 1 ? 0 : 1), z + (nz === 1 ? 1 : 0));
      o.updateMatrix();
      m.setMatrixAt(n, o.matrix);
      m.setColorAt(n, new Color(color));
      n++;
    };
    let seed = 1;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (const b of bins) {
      const x = this.startMark + b.i;
      const crown = this.joint === 'fillet' ? Math.sqrt((2 * b.area) / 1.15) * 0.55 : 0;
      if (b.flags & FLAG('porosity') && rnd() < 0.35) put(x, (this.joint === 'fillet' ? crown : -b.lat) + (rnd() - 0.5) * 2, (this.joint === 'fillet' ? crown : b.height) + 0.12, 0.35 + rnd() * 0.3, 0x141414);
      if (b.flags & FLAG('slagInclusion') && rnd() < 0.25) put(x, (this.joint === 'fillet' ? crown : -b.lat) + (rnd() - 0.5) * 3, (this.joint === 'fillet' ? crown : b.height) + 0.1, 0.6 + rnd() * 0.5, 0x5a3b1e);
      if (b.flags & FLAG('spatter')) for (let i = 0; i < 2; i++) put(x + (rnd() - 0.5) * 6, (rnd() < 0.5 ? -1 : 1) * (b.width / 2 + 2 + rnd() * 12) + (this.joint === 'fillet' ? 12 : 0), 0.15, 0.3 + rnd() * 0.4, 0x666a70);
    }
    for (const d of defects)
      if (d.kind === 'strikeOutside') {
        const x = this.startMark + d.posStart;
        const y = this.joint === 'fillet' ? Math.max(4, Math.abs(d.cause.value)) : -d.cause.value;
        for (let i = 0; i < 5; i++) put(x + (rnd() - 0.5) * 3, y + (rnd() - 0.5) * 3, 0.12, 0.8 + rnd(), 0x1b1b1b);
      }
    m.count = n;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }

  update(dt: number): boolean {
    const p = this.pose;
    let anim = false;
    if (p?.lit) {
      this.flicker += dt;
      const f = 0.75 + 0.25 * Math.sin(this.flicker * 61) * Math.sin(this.flicker * 23.7) + (Math.random() - 0.5) * 0.25 * (1 + p.spatter);
      this.arcLight.intensity = 9e3 * f;
      (this.arcSprite.material as SpriteMaterial).opacity = 0.75 + 0.25 * f;
      anim = true;
    }
    // sparks
    const posA = this.sparks.geometry.getAttribute('position') as BufferAttribute;
    const arr = posA.array as Float32Array;
    const N = this.sparkLife.length;
    let alive = 0;
    const spawn = p?.lit ? Math.round((2 + 30 * p.spatter) * dt * 10) : 0;
    let spawned = 0;
    for (let i = 0; i < N; i++) {
      if (this.sparkLife[i] <= 0 && spawned < spawn && p) {
        const a = this.aim(p.pos, p.lat);
        arr[i * 3] = a.x;
        arr[i * 3 + 1] = a.y;
        arr[i * 3 + 2] = a.z + 1;
        const ang = Math.random() * Math.PI * 2;
        const sp = 80 + Math.random() * 220;
        this.sparkVel[i * 3] = Math.cos(ang) * sp;
        this.sparkVel[i * 3 + 1] = Math.sin(ang) * sp;
        this.sparkVel[i * 3 + 2] = 60 + Math.random() * 200;
        this.sparkLife[i] = 0.3 + Math.random() * 0.5;
        spawned++;
      }
      if (this.sparkLife[i] > 0) {
        this.sparkLife[i] -= dt;
        this.sparkVel[i * 3 + 2] -= 9810 * dt * 0.3;
        arr[i * 3] += this.sparkVel[i * 3] * dt;
        arr[i * 3 + 1] += this.sparkVel[i * 3 + 1] * dt;
        arr[i * 3 + 2] = Math.max(0.2, arr[i * 3 + 2] + this.sparkVel[i * 3 + 2] * dt);
        alive++;
      } else arr[i * 3 + 2] = -1000;
    }
    posA.needsUpdate = true;
    return anim || alive > 0;
  }

  dispose() {
    this.scene.traverse((o) => {
      const m = o as Mesh;
      m.geometry?.dispose?.();
    });
  }

  get rodDiameter() {
    return this.dRod;
  }
}
