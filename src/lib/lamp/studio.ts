// LampStudio: places a real-scale 3D floor lamp in a room photo and lights the room.
//
// How it works:
// - The lamp is anchored by the pixel where its base touches the floor (u, v as fractions
//   of the photo). A virtual camera at eye height (1.3 m) looks at the photo; the "horizon"
//   setting tells it where eye level is in the photo. The anchor pixel is cast onto the
//   floor plane, so the lamp shrinks in perspective as you drag it further back.
// - The room photo is darkened and relit on a 2D canvas (multiply with a light map built
//   from the lamp's projected position), then the 3D lamp is rendered by three.js and
//   composited on top. The photo itself is used as the environment map, so the lamp's
//   materials pick up the colours of the room.
// - Without WebGL a flat 2D lamp is drawn instead.

import * as THREE from "three";
import { finishById, LAMP, type FinishId } from "./product";

export interface StudioView {
  u: number;
  v: number;
  horizon: number;
  scale: number;
}

export interface StudioLook {
  on: boolean;
  night: boolean;
  dim: number;
  kelvin: number;
  finish: FinishId;
}

export const SAMPLE_VIEW: StudioView = { u: 0.335, v: 0.87, horizon: 0.45, scale: 1 };
export const PHOTO_VIEW: StudioView = { u: 0.5, v: 0.88, horizon: 0.45, scale: 1 };

const CAM_H = 1.3; // eye height of a typical handheld photo, metres
const BULB_Y = 1.31;
const SHADE_BOTTOM = 1.24;

type RGB = [number, number, number];
type Ctx = CanvasRenderingContext2D;

interface Geom {
  P: THREE.Vector3 | null;
  bx: number;
  by: number;
  topX: number;
  H: number;
  bulbX: number;
  bulbY: number;
  shadeTop: number;
  shadeBot: number;
  rTop: number;
  rBot: number;
  ery: number;
  baseR: number;
  ratio: number;
  poolR: number;
}

interface Scene3D {
  renderer: THREE.WebGLRenderer;
  glCanvas: HTMLCanvasElement;
  scene: THREE.Scene;
  cam: THREE.PerspectiveCamera;
  pmrem: THREE.PMREMGenerator;
  hemi: THREE.HemisphereLight;
  sun: THREE.DirectionalLight;
  catcher: THREE.Mesh<THREE.PlaneGeometry, THREE.ShadowMaterial>;
  lamp: THREE.Group;
  metal: THREE.MeshPhysicalMaterial;
  shadeMat: THREE.MeshStandardMaterial;
  cordMat: THREE.MeshStandardMaterial;
  bulbMat: THREE.MeshBasicMaterial;
  bulbLight: THREE.PointLight;
  envRT: THREE.WebGLRenderTarget | null;
  ray: THREE.Raycaster;
  plane: THREE.Plane;
  v3: THREE.Vector3;
}

/* ---------- small helpers ---------- */
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const rgba = (c: RGB, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${clamp(a, 0, 1)})`;
const scaleRGB = (c: RGB, f: number): RGB => [c[0] * f, c[1] * f, c[2] * f];
const WHITE: RGB = [255, 255, 255];

export function kelvinToRgb(k: number): RGB {
  const t = k / 100;
  let r: number;
  let g: number;
  let b: number;
  if (t <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(t) - 161.1195681661;
  } else {
    r = 329.698727446 * Math.pow(t - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(t - 60, -0.0755148492);
  }
  if (t >= 66) b = 255;
  else if (t <= 19) b = 0;
  else b = 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  return [clamp(r, 0, 255), clamp(g, 0, 255), clamp(b, 0, 255)];
}

function radial(c: Ctx, x: number, y: number, r: number, sy: number, stops: [number, string][]) {
  if (!(r > 0) || !Number.isFinite(sy) || sy <= 0) return;
  c.save();
  c.translate(x, y);
  c.scale(1, sy);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, r);
  for (const [o, col] of stops) g.addColorStop(o, col);
  c.fillStyle = g;
  c.fillRect(-r, -r, r * 2, r * 2);
  c.restore();
}

/* ---------- textures for the linen shade ---------- */
function linenTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const x = c.getContext("2d")!;
  x.fillStyle = "#efefef";
  x.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 512; i += 2) {
    x.fillStyle = `rgba(0,0,0,${Math.random() * 0.07})`;
    x.fillRect(0, i, 512, 1);
    x.fillStyle = `rgba(0,0,0,${Math.random() * 0.07})`;
    x.fillRect(i, 0, 1, 512);
  }
  for (let k = 0; k < 220; k++) {
    x.fillStyle = `rgba(255,255,255,${0.1 + Math.random() * 0.12})`;
    x.fillRect(Math.random() * 512, Math.random() * 512, 10 + Math.random() * 40, 1.2);
    x.fillStyle = `rgba(0,0,0,${0.04 + Math.random() * 0.05})`;
    x.fillRect(Math.random() * 512, Math.random() * 512, 1.2, 8 + Math.random() * 24);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(5, 1.6);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function glowTexture(): THREE.CanvasTexture {
  // The bulb sits low in the shade, so the linen glows brightest in its lower half.
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 256;
  const x = c.getContext("2d")!;
  const g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, "#6b6b6b");
  g.addColorStop(0.55, "#f2f2f2");
  g.addColorStop(0.8, "#ffffff");
  g.addColorStop(1, "#d8d8d8");
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ---------- the 3D lamp ---------- */
function buildScene(): Scene3D {
  const glCanvas = document.createElement("canvas");
  const renderer = new THREE.WebGLRenderer({
    canvas: glCanvas,
    alpha: true,
    antialias: true,
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(1);
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(50, 1.5, 0.05, 100);
  const pmrem = new THREE.PMREMGenerator(renderer);

  const hemi = new THREE.HemisphereLight(0xf3f5ff, 0x5c4b3b, 0.35);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff4e6, 1.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 6;
  Object.assign(sun.shadow.camera, { left: -2.6, right: 2.6, top: 2.6, bottom: -2.6, near: 0.5, far: 14 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);

  // invisible floor that only shows the lamp's shadow
  const catcher = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.ShadowMaterial({ opacity: 0.3 }));
  catcher.rotation.x = -Math.PI / 2;
  catcher.position.y = 0.0005;
  catcher.receiveShadow = true;
  scene.add(catcher);

  const lamp = new THREE.Group();
  scene.add(lamp);

  const metal = new THREE.MeshPhysicalMaterial({ color: 0x1c1c1f, metalness: 0.35, roughness: 0.36, clearcoat: 0.5, clearcoatRoughness: 0.3 });
  const shadeMat = new THREE.MeshStandardMaterial({
    color: 0xd8ccb8,
    map: linenTexture(),
    roughness: 0.96,
    metalness: 0,
    side: THREE.DoubleSide,
    emissive: 0x000000,
    emissiveMap: glowTexture(),
    emissiveIntensity: 0,
  });
  const cordMat = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.85 });
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });

  const add = <T extends THREE.Mesh>(mesh: T, y = 0): T => {
    mesh.position.y += y;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    lamp.add(mesh);
    return mesh;
  };

  // weighted base disc with a soft bevel (Ø30 cm)
  const profile = [
    [0, 0], [0.148, 0], [0.15, 0.003], [0.15, 0.014], [0.146, 0.018], [0.03, 0.021], [0.014, 0.03], [0, 0.032],
  ].map(([a, b]) => new THREE.Vector2(a, b));
  add(new THREE.Mesh(new THREE.LatheGeometry(profile, 96), metal));
  const poleLen = 1.27 - 0.03;
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, poleLen, 24), metal), 0.03 + poleLen / 2);
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.022, 0.05, 24), metal), 1.27);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.032, 24, 16), bulbMat);
  bulb.position.y = BULB_Y;
  lamp.add(bulb);

  // drum shade (Ø45 × 28 cm), open top and bottom, with wire rims and a three-arm spider
  const shade = add(new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.225, 0.28, 128, 1, true), shadeMat), 1.38);
  shade.receiveShadow = false;
  const rimB = add(new THREE.Mesh(new THREE.TorusGeometry(0.225, 0.0025, 8, 128), metal), 1.241);
  rimB.rotation.x = Math.PI / 2;
  const rimT = add(new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.0025, 8, 128), metal), 1.519);
  rimT.rotation.x = Math.PI / 2;
  for (let i = 0; i < 3; i++) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 0.205, 8), metal);
    arm.rotation.z = Math.PI / 2;
    arm.position.x = 0.02 + 0.1025;
    const holder = new THREE.Group();
    holder.rotation.y = (i / 3) * Math.PI * 2;
    holder.position.y = 1.25;
    holder.add(arm);
    lamp.add(holder);
  }

  // textile cord with a foot dimmer, lying on the floor
  const V = (a: number, b: number, c: number) => new THREE.Vector3(a, b, c);
  const curve = new THREE.CatmullRomCurve3([
    V(0.148, 0.008, 0.02), V(0.24, 0.004, 0.1), V(0.42, 0.004, 0.2), V(0.7, 0.004, 0.2), V(1.0, 0.004, 0.1), V(1.6, 0.004, 0.28),
  ]);
  add(new THREE.Mesh(new THREE.TubeGeometry(curve, 160, 0.0035, 8), cordMat));
  const footSwitch = add(new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.022, 0.042), cordMat));
  const sp = curve.getPoint(0.52);
  const st = curve.getTangent(0.52);
  footSwitch.position.set(sp.x, 0.011, sp.z);
  footSwitch.rotation.y = -Math.atan2(st.z, st.x);

  const bulbLight = new THREE.PointLight(0xffb070, 0, 0, 2);
  bulbLight.position.y = BULB_Y;
  lamp.add(bulbLight);

  return {
    renderer, glCanvas, scene, cam, pmrem, hemi, sun, catcher, lamp, metal, shadeMat, cordMat, bulbMat, bulbLight,
    envRT: null,
    ray: new THREE.Raycaster(),
    plane: new THREE.Plane(new THREE.Vector3(0, 1, 0), 0),
    v3: new THREE.Vector3(),
  };
}

function disposeScene(s: Scene3D) {
  s.scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
  });
  for (const m of [s.metal, s.shadeMat, s.cordMat, s.bulbMat, s.catcher.material]) {
    const std = m as THREE.MeshStandardMaterial;
    std.map?.dispose();
    std.emissiveMap?.dispose();
    m.dispose();
  }
  s.envRT?.dispose();
  s.pmrem.dispose();
  s.renderer.dispose();
}

/* ---------- the studio ---------- */
export interface StudioOptions {
  /** Called the first time the user moves the lamp. */
  onInteract?: () => void;
}

export class LampStudio {
  readonly is3D: boolean;
  view: StudioView = { ...SAMPLE_VIEW };
  look: StudioLook = { on: true, night: true, dim: 0.7, kelvin: 2700, finish: "zwart" };

  private ctx: Ctx;
  private lightCv = document.createElement("canvas");
  private lctx: Ctx;
  private photoCv = document.createElement("canvas");
  private pctx: Ctx;
  private src: HTMLCanvasElement | null = null;
  private three: Scene3D | null = null;
  private cw = 0;
  private ch = 0;
  private lastStageW = 0;
  private nightT = 1;
  private onT = 1;
  private horizonUntil = 0;
  private horizonTimer = 0;
  private raf = 0;
  private animating = false;
  private lastTick = 0;
  private drag: { dx: number; dy: number } | null = null;
  private ro: ResizeObserver;
  private reduceMotion: boolean;
  private cleanup: (() => void)[] = [];

  constructor(
    private canvas: HTMLCanvasElement,
    private stage: HTMLElement,
    private opts: StudioOptions = {},
  ) {
    this.ctx = canvas.getContext("2d")!;
    this.lctx = this.lightCv.getContext("2d")!;
    this.pctx = this.photoCv.getContext("2d")!;
    this.reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    try {
      this.three = buildScene();
    } catch (err) {
      console.warn("[lamp] WebGL niet beschikbaar, vereenvoudigde lamp", err);
      this.three = null;
    }
    this.is3D = !!this.three;
    this.applyFinish();

    this.ro = new ResizeObserver(() => {
      if (Math.abs(this.stage.clientWidth - this.lastStageW) > 1) this.layout();
    });
    this.ro.observe(stage);
    const onResize = () => this.layout();
    window.addEventListener("resize", onResize);
    this.cleanup.push(() => window.removeEventListener("resize", onResize));
    this.bindPointer();
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    clearTimeout(this.horizonTimer);
    this.ro.disconnect();
    this.cleanup.forEach((f) => f());
    if (this.three) disposeScene(this.three);
    this.three = null;
  }

  /* ----- public API ----- */
  setPhoto(src: HTMLCanvasElement, view: StudioView) {
    this.src = src;
    this.view = { ...view };
    this.setEnvironment();
    this.layout();
  }

  setLook(patch: Partial<StudioLook>) {
    const prev = this.look;
    this.look = { ...prev, ...patch };
    if (patch.finish && patch.finish !== prev.finish) this.applyFinish();
    if (this.look.on !== prev.on || this.look.night !== prev.night) this.animate();
    else this.request();
  }

  setView(patch: Partial<StudioView>) {
    const horizonChanged = patch.horizon !== undefined && patch.horizon !== this.view.horizon;
    this.view = { ...this.view, ...patch };
    this.clampAnchor();
    if (horizonChanged) {
      // show the eye-level line for a moment while it is being adjusted
      this.horizonUntil = performance.now() + 1600;
      clearTimeout(this.horizonTimer);
      this.horizonTimer = window.setTimeout(() => this.request(), 1650);
    }
    this.request();
  }

  /** The current composite (room + light + lamp) as a JPEG data URL. */
  snapshot(): HTMLCanvasElement {
    this.horizonUntil = 0;
    this.draw();
    return this.canvas;
  }

  /** The uploaded photo without the lamp. */
  get sourcePhoto(): HTMLCanvasElement | null {
    return this.src;
  }

  /* ----- layout ----- */
  private layout() {
    if (!this.src) return;
    const sw = this.stage.clientWidth;
    this.lastStageW = sw;
    if (!sw) return;
    const aspect = this.src.width / this.src.height;
    const maxH = Math.max(260, window.innerHeight * 0.72);
    let w = sw;
    let h = w / aspect;
    if (h > maxH) {
      h = maxH;
      w = h * aspect;
    }
    this.canvas.style.width = `${Math.round(w)}px`;
    this.canvas.style.height = `${Math.round(h)}px`;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.cw = Math.round(w * dpr);
    this.ch = Math.round(h * dpr);
    for (const c of [this.canvas, this.lightCv, this.photoCv]) {
      c.width = this.cw;
      c.height = this.ch;
    }
    this.three?.renderer.setSize(this.cw, this.ch, false);
    this.pctx.imageSmoothingQuality = "high";
    this.pctx.drawImage(this.src, 0, 0, this.cw, this.ch);
    this.draw();
  }

  /* ----- 3D helpers ----- */
  private setEnvironment() {
    // The photo doubles as the reflection/ambient map, so the lamp picks up the room's colours.
    const t = this.three;
    if (!t || !this.src) return;
    const c = document.createElement("canvas");
    c.width = 1024;
    c.height = 512;
    c.getContext("2d")!.drawImage(this.src, 0, 0, 1024, 512);
    const tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    const rt = t.pmrem.fromEquirectangular(tex);
    tex.dispose();
    t.envRT?.dispose();
    t.envRT = rt;
    t.scene.environment = rt.texture;
  }

  private applyFinish() {
    const t = this.three;
    if (!t) return this.request();
    const f = finishById(this.look.finish);
    t.metal.color.set(f.pbr.color);
    t.metal.metalness = f.pbr.metalness;
    t.metal.roughness = f.pbr.roughness;
    t.metal.clearcoat = f.pbr.clearcoat;
    t.shadeMat.color.setRGB(f.shade[0] / 255, f.shade[1] / 255, f.shade[2] / 255, THREE.SRGBColorSpace);
    this.request();
  }

  private updateCamera(t: Scene3D) {
    const aspect = this.cw / this.ch;
    const longFov = (68 * Math.PI) / 180; // typical phone main camera
    const vfov = aspect >= 1 ? 2 * Math.atan(Math.tan(longFov / 2) / aspect) : longFov;
    const pitch = Math.atan((1 - 2 * this.view.horizon) * Math.tan(vfov / 2));
    t.cam.fov = (vfov * 180) / Math.PI;
    t.cam.aspect = aspect;
    t.cam.position.set(0, CAM_H, 0);
    t.cam.rotation.set(-pitch, 0, 0);
    t.cam.updateProjectionMatrix();
    t.cam.updateMatrixWorld();
  }

  private floorPoint(t: Scene3D, u: number, v: number): THREE.Vector3 | null {
    t.ray.setFromCamera(new THREE.Vector2(u * 2 - 1, 1 - v * 2), t.cam);
    return t.ray.ray.intersectPlane(t.plane, new THREE.Vector3());
  }

  private project(t: Scene3D, x: number, y: number, z: number) {
    const p = t.v3.set(x, y, z).project(t.cam);
    return { x: ((p.x + 1) / 2) * this.cw, y: ((1 - p.y) / 2) * this.ch };
  }

  /* ----- where the lamp is on screen ----- */
  private geom(): Geom {
    const s = this.view.scale;
    const t = this.three;
    if (t) {
      this.updateCamera(t);
      const P = this.floorPoint(t, this.view.u, this.view.v) ?? new THREE.Vector3(0, 0, -3);
      const base = this.project(t, P.x, 0, P.z);
      const top = this.project(t, P.x, LAMP.height * s, P.z);
      const bulb = this.project(t, P.x, BULB_Y * s, P.z);
      const sb = this.project(t, P.x, SHADE_BOTTOM * s, P.z);
      const sbR = this.project(t, P.x + 0.225 * s, SHADE_BOTTOM * s, P.z);
      const l = this.project(t, P.x - 0.3, 0, P.z);
      const r = this.project(t, P.x + 0.3, 0, P.z);
      const f = this.project(t, P.x, 0, P.z + 0.3);
      const bk = this.project(t, P.x, 0, P.z - 0.3);
      const ppm = (r.x - l.x) / 0.6;
      const rBot = Math.abs(sbR.x - sb.x);
      return {
        P,
        bx: base.x, by: base.y, topX: top.x, H: base.y - top.y,
        bulbX: bulb.x, bulbY: bulb.y, shadeTop: top.y, shadeBot: sb.y,
        rTop: rBot * 0.91, rBot, ery: rBot * 0.15,
        baseR: 0.15 * s * ppm,
        ratio: clamp((f.y - bk.y) / (r.x - l.x), 0.05, 1),
        poolR: 1.3 * s * ppm,
      };
    }
    // 2D fallback with the same perspective rule: height grows with distance below the horizon
    const bx = this.view.u * this.cw;
    const by = this.view.v * this.ch;
    const H = Math.max(10, (this.view.v - this.view.horizon) * this.ch * (LAMP.height / CAM_H) * s);
    const shadeTop = by - H;
    const shadeBot = shadeTop + H * 0.185;
    return {
      P: null, bx, by, topX: bx, H, bulbX: bx, bulbY: shadeBot - H * 0.075, shadeTop, shadeBot,
      rTop: H * 0.135, rBot: H * 0.15, ery: H * 0.022, baseR: H * 0.1, ratio: 0.28, poolR: (H * 1.3) / LAMP.height,
    };
  }

  /* ----- drawing ----- */
  private buildLight(g: Geom, n: number, I: number, c: RGB) {
    const { lctx } = this;
    const amb: RGB = [lerp(255, 27, n), lerp(255, 33, n), lerp(255, 54, n)];
    lctx.globalCompositeOperation = "source-over";
    lctx.fillStyle = rgba(amb);
    lctx.fillRect(0, 0, this.cw, this.ch);
    if (I <= 0.001 || n <= 0.001) return;
    lctx.globalCompositeOperation = "lighter";
    const lc = mix(c, WHITE, 0.3);
    const col = (a: number) => rgba(lc, a * n);
    const H = g.H;
    // diffuse light through the linen
    radial(lctx, g.bulbX, g.bulbY, H * 2.8, 0.9, [[0, col(0.7 * I)], [0.25, col(0.42 * I)], [0.6, col(0.15 * I)], [1, col(0)]]);
    radial(lctx, g.bulbX, g.bulbY, H * 0.75, 1, [[0, col(0.95 * I)], [0.45, col(0.35 * I)], [1, col(0)]]);
    // up-light on the wall through the open top
    radial(lctx, g.topX, g.shadeTop - H * 0.3, H * 0.62, 1.35, [[0, col(0.5 * I)], [0.5, col(0.2 * I)], [1, col(0)]]);
    // down-light through the open bottom
    radial(lctx, g.bulbX, g.shadeBot + H * 0.35, H * 0.55, 1.05, [[0, col(0.4 * I)], [1, col(0)]]);
    // pool of light on the floor, in perspective
    radial(lctx, g.bx, g.by, g.poolR, g.ratio, [[0, col(0.85 * I)], [0.45, col(0.38 * I)], [1, col(0)]]);
  }

  private render3D(t: Scene3D, g: Geom, n: number, I: number, c: RGB) {
    const P = g.P!;
    t.lamp.position.set(P.x, 0, P.z);
    t.lamp.scale.setScalar(this.view.scale);
    t.sun.position.set(P.x - 2.2, 3.8, P.z + 1.6);
    t.sun.target.position.set(P.x, 0, P.z);
    t.sun.target.updateMatrixWorld();
    t.sun.intensity = 1.6 * (1 - n);
    t.catcher.position.set(P.x, 0.0005, P.z);
    t.catcher.material.opacity = 0.32 * (1 - n);
    t.hemi.intensity = lerp(0.35, 0.025, n);
    const envI = lerp(1, 0.04, n);
    t.metal.envMapIntensity = envI;
    t.shadeMat.envMapIntensity = envI;
    t.cordMat.envMapIntensity = envI;
    const col = new THREE.Color().setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace);
    t.bulbLight.color.copy(col);
    t.bulbLight.intensity = I * lerp(1.2, 4.5, n);
    t.shadeMat.emissive.copy(col);
    t.shadeMat.emissiveIntensity = I * lerp(0.55, 1.3, n);
    t.bulbMat.color.setRGB(lerp(0.45, 1, I), lerp(0.45, 0.96, I), lerp(0.45, 0.88, I));
    t.renderer.render(t.scene, t.cam);
    this.ctx.drawImage(t.glCanvas, 0, 0);
  }

  private shadePath(g: Geom) {
    const c = this.ctx;
    c.beginPath();
    c.moveTo(g.bx - g.rTop, g.shadeTop);
    c.lineTo(g.bx - g.rBot, g.shadeBot);
    c.ellipse(g.bx, g.shadeBot, g.rBot, g.ery, 0, Math.PI, 0, true);
    c.lineTo(g.bx + g.rTop, g.shadeTop);
    c.ellipse(g.bx, g.shadeTop, g.rTop, g.ery * 0.8, 0, 0, Math.PI, true);
    c.closePath();
  }

  private drawLamp2D(g: Geom) {
    const c = this.ctx;
    const f = finishById(this.look.finish);
    const metal = (x0: number, x1: number) => {
      const gr = c.createLinearGradient(x0, 0, x1, 0);
      gr.addColorStop(0, f.flat[2]);
      gr.addColorStop(0.32, f.flat[0]);
      gr.addColorStop(1, f.flat[1]);
      return gr;
    };
    const baseRy = g.baseR * 0.24;
    const bt = g.H * 0.016;
    c.fillStyle = metal(g.bx - g.baseR, g.bx + g.baseR);
    c.beginPath();
    c.ellipse(g.bx, g.by, g.baseR, baseRy, 0, 0, Math.PI * 2);
    c.fill();
    c.fillRect(g.bx - g.baseR, g.by - bt, g.baseR * 2, bt);
    c.beginPath();
    c.ellipse(g.bx, g.by - bt, g.baseR, baseRy, 0, 0, Math.PI * 2);
    c.fill();
    const pw = Math.max(2, g.H * 0.012);
    const poleTop = g.shadeBot - g.H * 0.05;
    c.fillStyle = metal(g.bx - pw / 2, g.bx + pw / 2);
    c.fillRect(g.bx - pw / 2, poleTop, pw, g.by - bt - poleTop);
    const sc = f.shade;
    const sg = c.createLinearGradient(g.bx - g.rBot, 0, g.bx + g.rBot, 0);
    sg.addColorStop(0, rgba(scaleRGB(sc, 0.78)));
    sg.addColorStop(0.3, rgba(sc));
    sg.addColorStop(1, rgba(scaleRGB(sc, 0.62)));
    c.fillStyle = sg;
    this.shadePath(g);
    c.fill();
  }

  private drawGlow2D(g: Geom, I: number, n: number, col: RGB) {
    const c = this.ctx;
    const warm = mix(col, WHITE, 0.35);
    c.save();
    c.globalAlpha = Math.min(1, Math.pow(I, 0.55)) * (0.5 + 0.5 * n);
    const grd = c.createRadialGradient(g.bx, g.bulbY, 0, g.bx, g.bulbY, g.rBot * 1.55);
    grd.addColorStop(0, rgba([255, 250, 238]));
    grd.addColorStop(0.5, rgba(mix(warm, WHITE, 0.35)));
    grd.addColorStop(1, rgba(scaleRGB(warm, 0.82)));
    c.fillStyle = grd;
    this.shadePath(g);
    c.fill();
    c.restore();
  }

  private draw() {
    if (!this.cw || !this.src) return;
    const { ctx } = this;
    const g = this.geom();
    const n = this.nightT;
    const I = this.onT * Math.pow(this.look.dim, 1.2);
    const c = kelvinToRgb(this.look.kelvin);

    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.drawImage(this.photoCv, 0, 0);
    // contact shadow where the base meets the floor
    radial(ctx, g.bx, g.by, g.baseR * 1.8, g.ratio, [[0, "rgba(0,0,0,.5)"], [0.55, "rgba(0,0,0,.18)"], [1, "rgba(0,0,0,0)"]]);
    if (!this.three) this.drawLamp2D(g);

    this.buildLight(g, n, I, c);
    ctx.globalCompositeOperation = "multiply";
    ctx.drawImage(this.lightCv, 0, 0);
    ctx.globalCompositeOperation = "source-over";

    if (this.three) this.render3D(this.three, g, n, I, c);
    else if (I > 0.001) this.drawGlow2D(g, I, n, c);

    if (I > 0.001) {
      const bc = mix(c, WHITE, 0.25);
      const k = 0.4 + 0.6 * n;
      ctx.globalCompositeOperation = "screen";
      radial(ctx, g.bulbX, g.bulbY, g.H * 0.42, 1, [[0, rgba(bc, 0.45 * I * k)], [0.4, rgba(bc, 0.14 * I * k)], [1, rgba(bc, 0)]]);
      radial(ctx, g.bulbX, g.shadeBot, g.rBot * 1.4, 0.25, [[0, rgba(bc, 0.4 * I * n)], [1, rgba(bc, 0)]]);
      if (n < 1) radial(ctx, g.bulbX, g.bulbY, g.H * 1.1, 1, [[0, rgba(bc, 0.14 * I * (1 - n))], [1, rgba(bc, 0)]]);
      ctx.globalCompositeOperation = "source-over";
    }

    if (performance.now() < this.horizonUntil) {
      const y = this.view.horizon * this.ch;
      const dpr = this.cw / (this.canvas.clientWidth || this.cw);
      ctx.save();
      ctx.setLineDash([10 * dpr, 8 * dpr]);
      ctx.lineWidth = 2 * dpr;
      ctx.strokeStyle = "rgba(255,207,134,.95)";
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(this.cw, y);
      ctx.stroke();
      ctx.font = `${12 * dpr}px system-ui, sans-serif`;
      ctx.fillStyle = "rgba(255,207,134,.95)";
      ctx.fillText("Ooghoogte (horizon)", 12 * dpr, y - 8 * dpr);
      ctx.restore();
    }
  }

  private request() {
    if (!this.raf) {
      this.raf = requestAnimationFrame(() => {
        this.raf = 0;
        this.draw();
      });
    }
  }

  /* ----- day/night and on/off transitions ----- */
  private animate() {
    if (this.animating) return;
    this.animating = true;
    const approach = (v: number, target: number, step: number) =>
      v < target ? Math.min(target, v + step) : Math.max(target, v - step);
    const tick = (time: number) => {
      const dt = this.lastTick ? Math.min(50, time - this.lastTick) : 16;
      this.lastTick = time;
      const nightTarget = this.look.night ? 1 : 0;
      const onTarget = this.look.on ? 1 : 0;
      this.nightT = this.reduceMotion ? nightTarget : approach(this.nightT, nightTarget, dt / 650);
      this.onT = this.reduceMotion ? onTarget : approach(this.onT, onTarget, dt / 220);
      this.draw();
      if (this.nightT !== nightTarget || this.onT !== onTarget) requestAnimationFrame(tick);
      else {
        this.animating = false;
        this.lastTick = 0;
      }
    };
    requestAnimationFrame(tick);
  }

  /* ----- dragging ----- */
  private clampAnchor() {
    this.view.u = clamp(this.view.u, 0.02, 0.98);
    this.view.v = clamp(this.view.v, this.view.horizon + 0.03, 1);
  }

  private toCanvas(e: PointerEvent) {
    const r = this.canvas.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * this.cw, y: ((e.clientY - r.top) / r.height) * this.ch };
  }

  private hit(p: { x: number; y: number }, g: Geom) {
    const half = Math.max(g.rBot, g.baseR) * 1.3;
    const x0 = Math.min(g.bx, g.topX) - half;
    const x1 = Math.max(g.bx, g.topX) + half;
    return p.x > x0 && p.x < x1 && p.y > g.shadeTop - half * 0.3 && p.y < g.by + g.baseR * g.ratio * 2;
  }

  private bindPointer() {
    const cv = this.canvas;
    const down = (e: PointerEvent) => {
      if (e.button > 0 || !this.cw) return;
      const p = this.toCanvas(e);
      const g = this.geom();
      if (this.hit(p, g)) this.drag = { dx: g.bx - p.x, dy: g.by - p.y };
      else {
        this.drag = { dx: 0, dy: 0 };
        this.view.u = p.x / this.cw;
        this.view.v = p.y / this.ch;
        this.clampAnchor();
      }
      cv.setPointerCapture(e.pointerId);
      cv.dataset.dragging = "true";
      this.opts.onInteract?.();
      this.request();
      e.preventDefault();
    };
    const move = (e: PointerEvent) => {
      if (!this.cw) return;
      const p = this.toCanvas(e);
      if (this.drag) {
        this.view.u = (p.x + this.drag.dx) / this.cw;
        this.view.v = (p.y + this.drag.dy) / this.ch;
        this.clampAnchor();
        this.request();
      } else {
        cv.dataset.onLamp = String(this.hit(p, this.geom()));
      }
    };
    const up = () => {
      this.drag = null;
      delete cv.dataset.dragging;
    };
    const key = (e: KeyboardEvent) => {
      const step = e.shiftKey ? 0.05 : 0.01;
      const moves: Record<string, [number, number]> = {
        ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step],
      };
      if (!moves[e.key]) return;
      this.view.u += moves[e.key][0];
      this.view.v += moves[e.key][1];
      this.clampAnchor();
      this.opts.onInteract?.();
      e.preventDefault();
      this.request();
    };
    cv.addEventListener("pointerdown", down);
    cv.addEventListener("pointermove", move);
    cv.addEventListener("pointerup", up);
    cv.addEventListener("pointercancel", up);
    cv.addEventListener("keydown", key);
    this.cleanup.push(() => {
      cv.removeEventListener("pointerdown", down);
      cv.removeEventListener("pointermove", move);
      cv.removeEventListener("pointerup", up);
      cv.removeEventListener("pointercancel", up);
      cv.removeEventListener("keydown", key);
    });
  }
}
