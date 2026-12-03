/**
 * Owns the WebGL renderer and camera. Renders on demand (only when something changed or the
 * camera moves) to save battery on phones; headset mode renders every frame side by side.
 */
import { AmbientLight, Color, DirectionalLight, PerspectiveCamera, Scene, SRGBColorSpace, WebGLRenderer, Vector3 } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { StereoRig } from './stereo';

export type Quality = 'low' | 'medium' | 'high';
export const QUALITY_SCALE: Record<Quality, number> = { low: 0.6, medium: 1, high: 1.5 };

export interface SceneContent {
  /** add objects to the scene */
  readonly scene: Scene;
  /** called each rendered frame with seconds since the previous one; return true to keep animating */
  update?(dt: number): boolean;
  dispose?(): void;
  /** default camera target and position (mm) */
  view: { target: Vector3; position: Vector3 };
}

export class SceneHost {
  renderer: WebGLRenderer;
  camera: PerspectiveCamera;
  controls: OrbitControls;
  content: SceneContent | null = null;
  stereo: StereoRig | null = null;
  private raf = 0;
  private dirty = true;
  private lastTs = 0;
  private ro: ResizeObserver | null = null;
  quality: Quality = 'medium';
  /** frame time stats for the debug fps counter */
  fps = 0;
  frameMs = 0;
  private fpsAcc = 0;
  private fpsN = 0;
  onFrame: (() => void) | null = null;

  constructor(
    public canvas: HTMLCanvasElement,
    quality: Quality = 'medium',
  ) {
    this.renderer = new WebGLRenderer({ canvas, antialias: quality !== 'low', alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.camera = new PerspectiveCamera(45, 1, 2, 5000);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.15;
    this.controls.addEventListener('change', () => this.invalidate());
    this.setQuality(quality);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    this.resize();
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  setQuality(q: Quality) {
    this.quality = q;
    this.renderer.setPixelRatio(Math.min(2.5, (window.devicePixelRatio || 1) * QUALITY_SCALE[q] * (this.stereo ? 0.75 : 1)));
    this.resize();
  }

  setContent(c: SceneContent) {
    this.content?.dispose?.();
    this.content = c;
    if (!c.scene.background) c.scene.background = new Color(0x1d2126);
    if (!c.scene.children.some((o) => o instanceof AmbientLight)) {
      c.scene.add(new AmbientLight(0xffffff, 0.6));
      const d = new DirectionalLight(0xffffff, 1.8);
      d.position.set(-150, 450, 700);
      const fill = new DirectionalLight(0xcfd8ff, 0.5);
      fill.position.set(400, -300, 300);
      c.scene.add(d, fill);
    }
    this.resetView();
  }

  resetView() {
    if (!this.content) return;
    this.camera.position.copy(this.content.view.position);
    this.camera.up.set(0, 0, 1);
    this.controls.target.copy(this.content.view.target);
    this.controls.update();
    this.invalidate();
  }

  setStereo(on: boolean, ipdMm = 64, distortion = 0.22) {
    if (on && !this.stereo) this.stereo = new StereoRig(this.renderer);
    if (!on) {
      this.stereo?.dispose();
      this.stereo = null;
    }
    this.stereo?.configure(ipdMm, distortion);
    this.controls.enabled = !on;
    this.setQuality(this.quality);
  }

  invalidate() {
    this.dirty = true;
  }

  private resize() {
    const c = this.canvas;
    const w = c.clientWidth || 300;
    const h = c.clientHeight || 200;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = this.stereo ? w / 2 / h : w / h;
    this.camera.updateProjectionMatrix();
    this.stereo?.resize(w, h, this.renderer.getPixelRatio());
    this.invalidate();
  }

  private loop(ts: number) {
    this.raf = requestAnimationFrame(this.loop);
    const dt = this.lastTs ? Math.min(0.1, (ts - this.lastTs) / 1000) : 0.016;
    this.lastTs = ts;
    if (this.controls.enabled) this.controls.update();
    const animating = this.content?.update?.(dt) ?? false;
    if (!this.dirty && !animating && !this.stereo) return;
    this.dirty = false;
    if (!this.content) return;
    const t0 = performance.now();
    if (this.stereo) this.stereo.render(this.content.scene, this.camera);
    else this.renderer.render(this.content.scene, this.camera);
    const ms = performance.now() - t0;
    this.frameMs = this.frameMs * 0.9 + ms * 0.1;
    this.fpsAcc += dt;
    this.fpsN++;
    if (this.fpsAcc >= 0.5) {
      this.fps = this.fpsN / this.fpsAcc;
      this.fpsAcc = 0;
      this.fpsN = 0;
    }
    this.onFrame?.();
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.ro?.disconnect();
    this.controls.dispose();
    this.content?.dispose?.();
    this.stereo?.dispose();
    this.renderer.dispose();
  }
}
