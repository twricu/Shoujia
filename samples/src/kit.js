// 资产读取与组装（D63 §4 的参考做法）：把身体、甲胄、武器合并成一个蒙皮网格，每名士兵 1 次绘制。
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import manifest from '../../assets/manifest.json';
import palette from '../../assets/palette.json';
export { manifest, palette };

const urls = import.meta.glob('../../assets/models/**/*.glb', { query: '?url', import: 'default', eager: true });
const loader = new GLTFLoader();
const cache = new Map();
export function load(file) {
  if (!cache.has(file)) cache.set(file, loader.loadAsync(urls[`../../assets/${file}`]));
  return cache.get(file);
}
export const loadAll = () => Promise.all(Object.keys(urls).map((k) => load(k.replace('../../assets/', ''))));

const flat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.04 });

// 收集一个 glb 里的三角形，按材质换色；place(node) 返回 { matrix, bone } 或 null（不显示）
function collect(scene, tint, place, out) {
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const at = place(o); if (!at) return;
    const g = o.geometry, pos = g.attributes.position, nor = g.attributes.normal, nm = new THREE.Matrix3().getNormalMatrix(at.matrix);
    const col = tint[o.material.name] ? new THREE.Color(tint[o.material.name]) : o.material.color, v = new THREE.Vector3();
    const idx = g.index ? Array.from(g.index.array) : Array.from({ length: pos.count }, (_, i) => i);
    for (const i of idx) {
      v.fromBufferAttribute(pos, i).applyMatrix4(at.matrix); out.p.push(v.x, v.y, v.z);
      v.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize(); out.n.push(v.x, v.y, v.z);
      out.c.push(col.r, col.g, col.b); out.s.push(at.bone ?? 0, 0, 0, 0); out.w.push(1, 0, 0, 0);
    }
  });
}
function toGeometry(o, skinned) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(o.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(o.c, 3));
  if (skinned) { g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(o.s, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(o.w, 4)); }
  return g;
}
const empty = () => ({ p: [], n: [], c: [], s: [], w: [] });
const topName = (o, root) => { while (o.parent && o.parent !== root) o = o.parent; return o.name; };

function rig(gltf, spec, extras, tint) {
  const root = gltf.scene.clone(true); root.updateMatrixWorld(true);
  const node = {}; root.traverse((o) => { if (o.name && !node[o.name]) node[o.name] = o; });
  const bones = spec.bones.map((b) => node[b]), out = empty();
  const boneOf = (o) => { while (o && !spec.bones.includes(o.name)) o = o.parent; return spec.bones.indexOf(o.name); };
  const covered = new Set(extras.flatMap(({ scene, tier }) => scene.children.flatMap((c) => (tier >= Number(c.name.match(/__t(\d)$/)?.[1] ?? 1) ? [c.name.slice(3).replace(/__t\d$/, '')] : []))));
  const bare = (o) => { for (; o; o = o.parent) if (o.name.startsWith('bare_') && covered.has(o.name.slice(5))) return true; return false; };
  collect(root, tint, (o) => (bare(o) ? null : { matrix: o.matrixWorld.clone(), bone: boneOf(o) }), out);
  for (const { scene, tint: t, tier } of extras) collect(scene, t, (o) => {
    const name = topName(o, scene), need = Number(name.match(/__t(\d)$/)?.[1] ?? 1); if (tier < need) return null;
    const target = node[name.slice(3).replace(/__t\d$/, '')];
    return { matrix: target.matrixWorld.clone().multiply(o.matrixWorld), bone: boneOf(target) };
  }, out);
  const meshes = []; root.traverse((o) => o.isMesh && meshes.push(o)); meshes.forEach((m) => { m.geometry = new THREE.BufferGeometry(); m.visible = false; });
  const mesh = new THREE.SkinnedMesh(toGeometry(out, true), flat);
  mesh.bind(new THREE.Skeleton(bones), new THREE.Matrix4()); mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
  const group = new THREE.Group(); group.add(root, mesh);
  return { group, node, mesh, mixer: new THREE.AnimationMixer(root), clips: Object.fromEntries(gltf.animations.map((a) => [a.name, a])) };
}

const geoTris = (m) => m.geometry.attributes.position.count / 3;
// 组装一名士兵：{ weapon, tier, armor, armorTier, faction }
export async function buildUnit({ weapon = 'fist', tier = 1, armor = 'none', armorTier = 0, faction = 'player' }) {
  const w = manifest.weapons[weapon], a = manifest.armors[armor], team = palette.factions[faction];
  const [body, wg, ag, hg] = await Promise.all([load(manifest.unit.body.file), load(w.file), a && load(a.file), w.mount && load(manifest.unit[w.mount].file)]);
  const wt = Math.max(1, tier), extras = [{ scene: wg.scene, tier: wt, tint: { team, metal: palette.weaponMetal[wt], trim: palette.tierTrim[wt] } }];
  if (ag) extras.push({ scene: ag.scene, tier: armorTier, tint: { team, plate: palette.armorPlate[armor][armorTier], trim: palette.tierTrim[armorTier] } });
  const man = rig(body, manifest.unit.body, extras, { team });
  const object = new THREE.Group(); let horse = null;
  if (hg) { horse = rig(hg, manifest.unit.horse, [], { team }); object.add(horse.group); horse.node.rider.add(man.group.children[0]); object.add(man.mesh); } else object.add(man.group);
  const cur = {};
  const play = (r, layer, name, { once = false, fade = 0.12 } = {}) => {
    const next = r.mixer.clipAction(r.clips[name]);
    if (cur[layer] === next && !once) return next;
    if (once) { next.reset(); next.setLoop(THREE.LoopOnce); next.clampWhenFinished = true; }
    if (cur[layer] && cur[layer] !== next) cur[layer].fadeOut(fade);
    next.reset().fadeIn(fade).play(); cur[layer] = next; return next;
  };
  const L = manifest.unit.body.lower;
  const unit = {
    object, triangles: geoTris(man.mesh) + (horse ? geoTris(horse.mesh) : 0),
    set(state) {
      unit.state = state;
      if (state === 'down') { cur.lower?.fadeOut(0.1); cur.upper?.fadeOut(0.1); play(man, 'full', manifest.unit.body.down, { once: true }); if (horse) play(horse, 'horse', manifest.unit.horse.down, { once: true }); return; }
      if (cur.full) { cur.full.stop(); cur.full = null; cur.lower = cur.upper = null; }
      const moving = state === 'move' || state === 'rout';
      play(man, 'lower', w.mount ? L.mounted : moving ? L.move : L.idle);
      play(man, 'upper', state === 'rout' ? manifest.unit.body.upperRout : w.upperIdle);
      if (horse) play(horse, 'horse', moving ? manifest.unit.horse.move : manifest.unit.horse.idle);
    },
    attack() { if (unit.state === 'down') return; const a = play(man, 'upper', w.upperAttack, { once: true, fade: 0.05 }); const done = (e) => { if (e.action !== a) return; man.mixer.removeEventListener('finished', done); if (cur.upper === a) play(man, 'upper', w.upperIdle); }; man.mixer.addEventListener('finished', done); },
    tick(dt) { man.mixer.update(dt); horse?.mixer.update(dt); },
    dispose() { man.mesh.geometry.dispose(); horse?.mesh.geometry.dispose(); },
  };
  unit.set('idle'); return unit;
}

// 静态模型（地图、建筑）：合并为一个带顶点色的几何体，可用于实例化
const geoCache = new Map();
export async function staticGeometry(id, tint = {}) {
  const k = id + JSON.stringify(tint);
  if (!geoCache.has(k)) { const g = await load(manifest.map[id].file), out = empty(); collect(g.scene, tint, (o) => ({ matrix: o.matrixWorld }), out); geoCache.set(k, toGeometry(out)); }
  return geoCache.get(k);
}
export const staticMaterial = flat;
export async function staticMesh(id, tint) { const m = new THREE.Mesh(await staticGeometry(id, tint), flat); m.castShadow = m.receiveShadow = true; return m; }
