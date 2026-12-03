/**
 * Side-by-side stereo for the build-pack phone viewer (37 mm lenses, IPD plates 60/64/68 mm).
 * Each eye renders into its own target; a barrel-distortion pass then draws both halves, which
 * cancels the pincushion distortion of the simple lenses. Distortion strength is adjustable.
 * The scene is in millimetres, so the eye separation is the IPD in mm.
 */
import {
  Camera,
  LinearFilter,
  Mesh,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  StereoCamera,
  WebGLRenderTarget,
  WebGLRenderer,
} from 'three';

const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const FRAG = `
uniform sampler2D tEye; uniform float k1; uniform float k2; uniform float scale;
varying vec2 vUv;
void main(){
  vec2 c = vUv * 2.0 - 1.0;
  float r2 = dot(c, c);
  vec2 d = c * (1.0 + k1 * r2 + k2 * r2 * r2) / scale;
  vec2 uv = d * 0.5 + 0.5;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
  gl_FragColor = texture2D(tEye, uv);
}`;

export class StereoRig {
  stereo = new StereoCamera();
  private targets: [WebGLRenderTarget, WebGLRenderTarget];
  private quad: Mesh<PlaneGeometry, ShaderMaterial>;
  private quadScene = new Scene();
  private ortho = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private w = 2;
  private h = 1;
  distortion = 0.22;
  /** convergence distance: the welder's eye to the work, mm */
  focusMm = 450;

  constructor(private renderer: WebGLRenderer) {
    const mk = () => new WebGLRenderTarget(512, 512, { minFilter: LinearFilter, magFilter: LinearFilter });
    this.targets = [mk(), mk()];
    this.quad = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { tEye: { value: null }, k1: { value: 0.22 }, k2: { value: 0.05 }, scale: { value: 1.25 } } }));
    this.quadScene.add(this.quad);
  }

  configure(ipdMm: number, distortion: number) {
    this.stereo.eyeSep = ipdMm;
    this.distortion = distortion;
    const u = this.quad.material.uniforms;
    u.k1.value = distortion;
    u.k2.value = distortion * 0.25;
    u.scale.value = 1 + distortion + distortion * 0.25;
  }

  resize(w: number, h: number, pr: number) {
    this.w = w;
    this.h = h;
    for (const t of this.targets) t.setSize(Math.max(64, Math.floor((w / 2) * pr)), Math.max(64, Math.floor(h * pr)));
  }

  render(scene: Scene, camera: Camera) {
    const r = this.renderer;
    const cam = camera as PerspectiveCamera;
    // StereoCamera shifts each eye's frustum by eyeSep/2 · near/focus. focus defaults to 10
    // (metres in most three.js scenes); this scene is in millimetres, so converge on the work.
    cam.focus = this.focusMm;
    cam.updateMatrixWorld();
    this.stereo.update(cam);
    const eyes = [this.stereo.cameraL, this.stereo.cameraR];
    const useDistortion = this.distortion > 0.001;
    r.setScissorTest(true);
    for (let i = 0; i < 2; i++) {
      if (useDistortion) {
        r.setRenderTarget(this.targets[i]);
        r.setScissorTest(false);
        r.clear();
        r.render(scene, eyes[i]);
        r.setRenderTarget(null);
        r.setScissorTest(true);
        r.setViewport((i * this.w) / 2, 0, this.w / 2, this.h);
        r.setScissor((i * this.w) / 2, 0, this.w / 2, this.h);
        this.quad.material.uniforms.tEye.value = this.targets[i].texture;
        r.render(this.quadScene, this.ortho);
      } else {
        r.setViewport((i * this.w) / 2, 0, this.w / 2, this.h);
        r.setScissor((i * this.w) / 2, 0, this.w / 2, this.h);
        r.render(scene, eyes[i]);
      }
    }
    r.setScissorTest(false);
    r.setViewport(0, 0, this.w, this.h);
  }

  dispose() {
    for (const t of this.targets) t.dispose();
    this.quad.geometry.dispose();
    this.quad.material.dispose();
  }
}
