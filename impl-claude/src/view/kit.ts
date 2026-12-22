// 读取 .glb 并组装人物（D63 §4、§7）：身体 + 武器 + 甲胄合并成一个蒙皮网格，每名士兵画一次。
// 同样装备的士兵共用合并后的几何体。
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { manifest, palette, type RigSpec } from '../data/assets';
import type { ArmorType, FactionId, WeaponType } from '../core/types';

const urls = import.meta.glob('../../../assets/models/**/*.glb', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const loaded = new Map<string, GLTF>();

/** 开始时一次读完全部模型（共约 1 MB），之后组装都是同步的 */
export async function loadAssets(onProgress: (done: number, total: number) => void): Promise<void> {
  const loader = new GLTFLoader();
  const files = Object.keys(urls);
  let done = 0;
  await Promise.all(files.map(async (k) => {
    loaded.set(k.replace('../../../assets/', ''), await loader.loadAsync(urls[k]));
    onProgress(++done, files.length);
  }));
}
function model(file: string): GLTF {
  const g = loaded.get(file);
  if (!g) throw new Error(`缺少模型 ${file}`);
  return g;
}

type Tint = Partial<Record<string, string>>;
interface Buffers { p: number[]; n: number[]; c: number[]; s: number[]; w: number[] }
const buffers = (): Buffers => ({ p: [], n: [], c: [], s: [], w: [] });

/** 收集三角形并按材质换色；place 返回零件的位置和骨骼，返回 null 表示不显示 */
function collect(scene: THREE.Object3D, tint: Tint, place: (o: THREE.Mesh) => { matrix: THREE.Matrix4; bone?: number } | null, out: Buffers): void {
  scene.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const at = place(o);
    if (!at) return;
    const mat = o.material as THREE.MeshStandardMaterial;
    const color = tint[mat.name] ? new THREE.Color(tint[mat.name]) : mat.color;
    const nm = new THREE.Matrix3().getNormalMatrix(at.matrix);
    const { position, normal } = o.geometry.attributes as Record<string, THREE.BufferAttribute>;
    const idx: ArrayLike<number> = o.geometry.index ? o.geometry.index.array : Array.from({ length: position.count }, (_, i) => i);
    for (let k = 0; k < idx.length; k++) {
      v.fromBufferAttribute(position, idx[k]).applyMatrix4(at.matrix);
      out.p.push(v.x, v.y, v.z);
      v.fromBufferAttribute(normal, idx[k]).applyMatrix3(nm).normalize();
      out.n.push(v.x, v.y, v.z);
      out.c.push(color.r, color.g, color.b);
      out.s.push(at.bone ?? 0, 0, 0, 0);
      out.w.push(1, 0, 0, 0);
    }
  });
}
function toGeometry(o: Buffers, skinned: boolean): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(o.n, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(o.c, 3));
  if (skinned) {
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(o.s, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(o.w, 4));
  }
  return g;
}

export const flatMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.04 });

// ---------- 人物 ----------

interface Part { scene: THREE.Object3D; tier: number; tint: Tint }
interface Rig { root: THREE.Object3D; node: Record<string, THREE.Object3D>; mesh: THREE.SkinnedMesh; mixer: THREE.AnimationMixer; clips: Record<string, THREE.AnimationClip>; now: Record<string, THREE.AnimationAction | undefined> }

const needTier = (name: string): number => Number(name.match(/__t(\d)$/)?.[1] ?? 1);
const mountName = (name: string): string => name.replace(/^on_/, '').replace(/__t\d$/, '');
const geometryCache = new Map<string, THREE.BufferGeometry>();

function bodyGeometry(gltf: GLTF, spec: RigSpec, parts: Part[], tint: Tint): THREE.BufferGeometry {
  const root = gltf.scene;
  root.updateMatrixWorld(true);
  const node = nodeMap(root);
  const out = buffers();
  const boneOf = (o: THREE.Object3D | null): number => {
    while (o && !spec.bones.includes(o.name)) o = o.parent;
    return o ? spec.bones.indexOf(o.name) : 0;
  };
  const covered = new Set(parts.flatMap(({ scene, tier }) => scene.children.filter((c) => tier >= needTier(c.name)).map((c) => mountName(c.name))));
  const hidden = (o: THREE.Object3D | null): boolean => {
    for (; o; o = o.parent) if (o.name.startsWith('bare_') && covered.has(o.name.slice(5))) return true;
    return false;
  };
  collect(root, tint, (o) => (hidden(o) ? null : { matrix: o.matrixWorld.clone(), bone: boneOf(o) }), out);
  for (const { scene, tier, tint: t } of parts) {
    collect(scene, t, (o) => {
      let top: THREE.Object3D = o;
      while (top.parent && top.parent !== scene) top = top.parent;
      if (tier < needTier(top.name)) return null;
      const target = node[mountName(top.name)];
      return { matrix: target.matrixWorld.clone().multiply(o.matrixWorld), bone: boneOf(target) };
    }, out);
  }
  return toGeometry(out, true);
}
function nodeMap(root: THREE.Object3D): Record<string, THREE.Object3D> {
  const node: Record<string, THREE.Object3D> = {};
  root.traverse((o) => { if (o.name && !node[o.name]) node[o.name] = o; });
  return node;
}

function makeRig(gltf: GLTF, spec: RigSpec, parts: Part[], tint: Tint, key: string, material: THREE.Material): Rig {
  let geometry = geometryCache.get(key);
  if (!geometry) geometryCache.set(key, (geometry = bodyGeometry(gltf, spec, parts, tint)));
  const root = gltf.scene.clone(true);
  root.updateMatrixWorld(true);
  // 零件已经合并成一个网格；克隆出来的这份只当骨架用（有的骨头本身就是零件），整份不显示
  root.visible = false;
  const node = nodeMap(root);
  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.bind(new THREE.Skeleton(spec.bones.map((b) => node[b] as THREE.Bone)), new THREE.Matrix4());
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return { root, node, mesh, mixer: new THREE.AnimationMixer(root), clips: Object.fromEntries(gltf.animations.map((a) => [a.name, a])), now: {} };
}

function play(r: Rig, layer: string, name: string, once = false, fade = 0.12): THREE.AnimationAction {
  const next = r.mixer.clipAction(r.clips[name]);
  const cur = r.now[layer];
  if (cur === next && !once) return next;
  if (cur && cur !== next) cur.fadeOut(fade);
  next.reset();
  if (once) { next.setLoop(THREE.LoopOnce, 1); next.clampWhenFinished = true; }
  next.fadeIn(fade).play();
  r.now[layer] = next;
  return next;
}

export interface FigureSpec { weapon: WeaponType; tier: number; armor: ArmorType; armorTier: number; faction: FactionId }
export type FigureState = 'idle' | 'move' | 'rout' | 'down';

/** 一名士兵（骑槊连马） */
export class Figure {
  readonly object = new THREE.Group();
  readonly mounted: boolean;
  private readonly man: Rig;
  private readonly horse: Rig | null;
  private readonly material = flatMaterial.clone();
  private state: FigureState | null = null;
  private readonly spec: FigureSpec;

  constructor(spec: FigureSpec) {
    this.spec = spec;
    const w = manifest.weapons[spec.weapon];
    const a = manifest.armors[spec.armor];
    const team = palette.factions[spec.faction];
    const tier = Math.max(1, spec.tier);
    const parts: Part[] = [{ scene: model(w.file).scene, tier, tint: { team, metal: palette.weaponMetal[tier], trim: palette.tierTrim[tier] } }];
    if (a && spec.armor !== 'none') parts.push({ scene: model(a.file).scene, tier: spec.armorTier, tint: { team, plate: palette.armorPlate[spec.armor][spec.armorTier], trim: palette.tierTrim[spec.armorTier] } });
    const key = [spec.weapon, tier, spec.armor, spec.armorTier, spec.faction].join('|');
    this.man = makeRig(model(manifest.unit.body.file), manifest.unit.body, parts, { team }, key, this.material);
    this.mounted = Boolean(w.mount);
    if (w.mount) {
      this.horse = makeRig(model(manifest.unit[w.mount].file), manifest.unit[w.mount], [], { team }, `${w.mount}|${spec.faction}`, this.material);
      this.horse.node.rider.add(this.man.root);
      this.object.add(this.horse.root, this.horse.mesh, this.man.mesh);
    } else {
      this.horse = null;
      this.object.add(this.man.root, this.man.mesh);
    }
    this.man.mixer.addEventListener('finished', (e) => {
      if (this.state !== 'down' && this.state !== 'rout' && e.action === this.man.now.upper) play(this.man, 'upper', w.upperIdle);
    });
    this.set('idle');
    this.tick(Math.random()); // 错开待机动作的起点
  }

  set(state: FigureState): void {
    if (state === this.state) return;
    this.state = state;
    const body = manifest.unit.body;
    const horse = manifest.unit.horse;
    if (state === 'down') {
      this.man.now.lower?.fadeOut(0.1);
      this.man.now.upper?.fadeOut(0.1);
      play(this.man, 'full', body.down, true);
      if (this.horse) play(this.horse, 'horse', horse.down, true);
      return;
    }
    const moving = state !== 'idle';
    play(this.man, 'lower', this.mounted ? body.lower.mounted : moving ? body.lower.move : body.lower.idle);
    if (state === 'rout') play(this.man, 'upper', body.upperRout);
    else if (!this.man.now.upper || this.man.now.upper.getClip().name === body.upperRout) play(this.man, 'upper', manifest.weapons[this.spec.weapon].upperIdle);
    if (this.horse) play(this.horse, 'horse', moving ? horse.move : horse.idle);
  }
  attack(): void {
    if (this.state !== 'down' && this.state !== 'rout') play(this.man, 'upper', manifest.weapons[this.spec.weapon].upperAttack, true, 0.05);
  }
  /** 受击闪白，0~1 */
  flash(k: number): void { this.material.emissive.setScalar(k * 0.8); }
  tick(dt: number): void { this.man.mixer.update(dt); this.horse?.mixer.update(dt); }
  dispose(): void { // 几何体是共用的，不在这里释放
    this.object.removeFromParent();
    this.man.mixer.stopAllAction();
    this.horse?.mixer.stopAllAction();
    this.man.mesh.skeleton.dispose();
    this.horse?.mesh.skeleton.dispose();
    this.material.dispose();
  }
}

// ---------- 地图和建筑的静态模型 ----------

const staticCache = new Map<string, THREE.BufferGeometry>();
export function staticGeometry(id: string, tint: Tint = {}): THREE.BufferGeometry {
  const key = id + JSON.stringify(tint);
  let g = staticCache.get(key);
  if (!g) {
    const out = buffers();
    collect(model(manifest.map[id].file).scene, tint, (o) => ({ matrix: o.matrixWorld }), out);
    staticCache.set(key, (g = toGeometry(out, false)));
  }
  return g;
}
export function staticMesh(id: string, tint?: Tint): THREE.Mesh {
  const m = new THREE.Mesh(staticGeometry(id, tint), flatMaterial);
  m.castShadow = m.receiveShadow = true;
  return m;
}
/** 大量重复的模型用实例化一次画完 */
export function scatter(id: string, tint: Tint, list: { pos: THREE.Vector3; scale: number; angle: number }[], colors?: THREE.Color[]): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(staticGeometry(id, tint), flatMaterial, list.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  list.forEach((it, i) => {
    mesh.setMatrixAt(i, m.compose(it.pos, q.setFromAxisAngle(up, it.angle), new THREE.Vector3().setScalar(it.scale)));
    if (colors) mesh.setColorAt(i, colors[i]);
  });
  mesh.castShadow = id !== 'tile';
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}
