// 画布、灯光、可平移 / 旋转 / 缩放的镜头，以及跟随 3D 位置的文字标签（D60 §7）
import * as THREE from 'three';

export function makeRenderer(host: HTMLElement): THREE.WebGLRenderer {
  const r = new THREE.WebGLRenderer({ antialias: true });
  r.setPixelRatio(Math.min(devicePixelRatio, 2));
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFShadowMap;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.12;
  host.appendChild(r.domElement);
  return r;
}

export interface LitScene { scene: THREE.Scene; aim(target: THREE.Vector3): void }
export function makeScene(background: string, sunRange: number, fog?: [number, number]): LitScene {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(background);
  if (fog) scene.fog = new THREE.Fog(background, ...fog);
  scene.add(new THREE.HemisphereLight(0xf4f7ff, 0xb5a684, 2.6));
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  const c = sun.shadow.camera;
  c.left = c.bottom = -sunRange;
  c.right = c.top = sunRange;
  c.near = 1;
  c.far = sunRange * 6;
  scene.add(sun, sun.target);
  return {
    scene,
    aim(t) {
      sun.target.position.copy(t);
      sun.position.set(t.x - sunRange * 0.9, t.y + sunRange * 1.6, t.z + sunRange * 0.7);
    },
  };
}

export interface RigOptions { near: [number, number]; far: [number, number]; fov: number; bounds: [number, number, number, number]; target: [number, number, number]; zoom: number; yaw?: number }
/** near / far 是 [距离, 俯角]；越近镜头越低 */
export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  readonly target: THREE.Vector3;
  readonly goal: THREE.Vector3;
  zoom: number;
  yaw: number;
  distance = 1;
  /** 玩家动过镜头之后，窗口变化时就不再自动取景 */
  touched = false;
  private z: number;
  private readonly o: RigOptions;
  constructor(o: RigOptions) {
    this.o = { ...o };
    this.camera = new THREE.PerspectiveCamera(o.fov, 1, 0.1, 500);
    this.target = new THREE.Vector3(...o.target);
    this.goal = this.target.clone();
    this.zoom = this.z = o.zoom;
    this.yaw = o.yaw ?? 0;
  }
  update(dt: number, move: { x: number; z: number; turn: number }): void {
    const k = Math.min(1, dt * 9);
    this.z += (this.zoom - this.z) * k;
    this.yaw += move.turn * dt * 1.6;
    if (move.turn) this.touched = true;
    if (move.x || move.z) this.pan(move.x * dt * this.distance * 0.8, move.z * dt * this.distance * 0.8);
    this.target.lerp(this.goal, k);
    this.pose();
  }
  private pose(): void {
    const { near, far } = this.o;
    this.distance = near[0] * (far[0] / near[0]) ** this.z;
    const pitch = THREE.MathUtils.degToRad(near[1] + (far[1] - near[1]) * this.z);
    const h = Math.cos(pitch) * this.distance;
    this.camera.position.set(this.target.x + Math.sin(this.yaw) * h, this.target.y + Math.sin(pitch) * this.distance, this.target.z + Math.cos(this.yaw) * h);
    this.camera.lookAt(this.target);
  }
  /**
   * 立刻把镜头拉到刚好装下所有点（D60 §7：开战时要看到双方全部的人）。
   * box 是画面里可用的范围 [左, 上, 右, 下]，按 0~1 计；窗口太窄、拉到最远也装不下时，放宽最远距离。
   */
  fit(points: THREE.Vector3[], box: [number, number, number, number]): void {
    const v = new THREE.Vector3();
    const inside = (z: number): boolean => {
      this.z = z;
      this.pose();
      this.camera.updateMatrixWorld();
      return points.every((p) => {
        v.copy(p).project(this.camera);
        const x = (v.x + 1) / 2;
        const y = (1 - v.y) / 2;
        return x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3];
      });
    };
    this.target.copy(this.goal);
    for (let i = 0; i < 40 && !inside(1); i++) this.o.far = [this.o.far[0] * 1.05, this.o.far[1]];
    let lo = 0;
    let hi = 1;
    while (hi - lo > 0.002) { const mid = (lo + hi) / 2; if (inside(mid)) hi = mid; else lo = mid; }
    inside(hi);
    this.zoom = hi;
  }
  pan(x: number, z: number): void {
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    const b = this.o.bounds;
    this.touched = true;
    this.goal.x = THREE.MathUtils.clamp(this.goal.x + x * c + z * s, b[0], b[2]);
    this.goal.z = THREE.MathUtils.clamp(this.goal.z - x * s + z * c, b[1], b[3]);
  }
  wheel(deltaY: number): void { this.touched = true; this.zoom = THREE.MathUtils.clamp(this.zoom + deltaY * 0.0008, 0, 1); }
  resize(w: number, h: number): void { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
}

/** 贴在 3D 位置上的 HTML 标签 */
export class Labels {
  private readonly v = new THREE.Vector3();
  private readonly host: HTMLElement;
  private w = 1;
  private h = 1;
  constructor(host: HTMLElement) { this.host = host; }
  resize(w: number, h: number): void { this.w = w; this.h = h; }
  show(on: boolean): void { this.host.hidden = !on; }
  clear(): void { this.host.replaceChildren(); }
  add(cls: string, html = ''): HTMLElement {
    const e = document.createElement('div');
    e.className = `label ${cls}`;
    e.innerHTML = html;
    this.host.appendChild(e);
    return e;
  }
  place(e: HTMLElement, pos: THREE.Vector3, camera: THREE.Camera, show = true): void {
    const v = this.v.copy(pos).project(camera);
    const ok = show && v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
    e.style.display = ok ? '' : 'none';
    if (ok) e.style.transform = `translate(${(((v.x + 1) / 2) * this.w).toFixed(1)}px, ${(((1 - v.y) / 2) * this.h).toFixed(1)}px) translate(-50%, -100%)`;
  }
}

const ray = new THREE.Raycaster();
const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
/** 屏幕坐标对应的地面位置 */
export function groundAt(camera: THREE.Camera, host: HTMLElement, clientX: number, clientY: number): THREE.Vector3 | null {
  const r = host.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, 1 - ((clientY - r.top) / r.height) * 2), camera);
  return ray.ray.intersectPlane(plane, new THREE.Vector3());
}

/** 主循环里可以切换的一个画面 */
export interface View {
  scene: THREE.Scene;
  rig: CameraRig;
  /** 每个画面有自己的一层标签，切走时整层隐藏 */
  labels: Labels;
  tick(dt: number): void;
  click?(x: number, y: number): void;
  rightClick?(x: number, y: number): void;
  hover?(x: number, y: number): void;
}
