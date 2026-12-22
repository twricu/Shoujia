// 生成 assets/：全部 3D 零件（glb）、配色表和资产清单。规范见 D63。只由仓库管理者运行：
//   node tools/gen-assets.mjs && node tools/check-assets.mjs
// 换成精细模型时，保持文件名、节点名、挂点和动作名不变，直接替换 glb 即可。
import { writeFileSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Mesh, quat, writeGlb } from './glb.mjs';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets');
for (const d of ['unit', 'weapon', 'armor', 'map']) mkdirSync(join(OUT, 'models', d), { recursive: true });

// ---------- 配色（D63 §4）----------
// 可换色的材质：team 阵营、metal 武器金属、plate 甲片、trim 阶位点缀、ground 地面
const materials = {
  team: { color: '#3B6FC4' }, metal: { color: '#A9AFB5', metallic: 0.35, roughness: 0.45 }, plate: { color: '#8A6A48', roughness: 0.7 },
  trim: { color: '#E0E0E0', roughness: 0.6 }, ground: { color: '#8FA35B' },
  skin: { color: '#D9A67C' }, hair: { color: '#2B2320' }, cloth: { color: '#6B5F52' }, leather: { color: '#5A3E2B' }, wood: { color: '#7A5634' },
  horse: { color: '#7B4A2A' }, mane: { color: '#2E1F17' }, string: { color: '#E8E0CC' },
  wall: { color: '#B79E74' }, stone: { color: '#8C8C86' }, roof: { color: '#4A4E57' }, thatch: { color: '#B8954E' }, timber: { color: '#6E4B2F' },
  leaf: { color: '#3F6B3A' }, leafdark: { color: '#2F5532' }, crop: { color: '#D3B24C' }, ore: { color: '#6B4A3A' }, canvas: { color: '#D8CBB0' }, glow: { color: '#E8853A' },
};
const palette = {
  _source: 'D63 §4。键为材质名；换色只改这几种材质的基础颜色，不换贴图、不换模型',
  factions: { player: '#3B6FC4', neutral: '#8C8478', xianwei: '#B5522F', warlord_a: '#4E7F6A', warlord_b: '#A8322E', junshou: '#6A4A8C' },
  weaponMetal: { 1: '#9A9C9C', 2: '#B9C2C8', 3: '#A9C6E0', 4: '#7E7A94', 5: '#C9583A' },
  tierTrim: { 1: '#C9C5BC', 2: '#4CAF50', 3: '#2196F3', 4: '#9C27B0', 5: '#FFC107' },
  armorPlate: { light: { 1: '#8A6A48', 2: '#6B4A34', 3: '#7F8B84' }, heavy: { 1: '#7C7F82', 2: '#9BA4AB', 3: '#3E4450' } },
  tiles: { plain: '#9DB062', forest: '#7C9A55', hill: '#A3925F', water: '#4F8FB8', pass: '#A89B84', city: '#B5A67C' },
};

// ---------- 骨架（D63 §3）：静止姿势下所有骨骼旋转为 0，双臂下垂 ----------
const BONES = {
  root: [null, [0, 0, 0]], hips: ['root', [0, 0.92, 0]], spine: ['hips', [0, 1.02, 0]], chest: ['spine', [0, 1.18, 0]], head: ['chest', [0, 1.5, 0]],
  upperarm_l: ['chest', [0.25, 1.42, 0]], forearm_l: ['upperarm_l', [0.25, 1.17, 0]], hand_l: ['forearm_l', [0.25, 0.94, 0]],
  upperarm_r: ['chest', [-0.25, 1.42, 0]], forearm_r: ['upperarm_r', [-0.25, 1.17, 0]], hand_r: ['forearm_r', [-0.25, 0.94, 0]],
  thigh_l: ['hips', [0.11, 0.9, 0]], shin_l: ['thigh_l', [0.11, 0.5, 0]], foot_l: ['shin_l', [0.11, 0.1, 0]],
  thigh_r: ['hips', [-0.11, 0.9, 0]], shin_r: ['thigh_r', [-0.11, 0.5, 0]], foot_r: ['shin_r', [-0.11, 0.1, 0]],
};
const sub = (a, b) => a.map((v, i) => +(v - b[i]).toFixed(5));
const skeleton = (bones, meshes, sockets) => [
  ...Object.entries(bones).map(([name, [parent, p]]) => ({ name, parent, t: parent ? sub(p, bones[parent][1]) : p, mesh: meshes[name] })),
  ...Object.entries(sockets).map(([name, [parent, p, q]]) => ({ name, parent, t: sub(p, bones[parent][1]), q })),
];
const on = (bones, build) => { const m = {}; const g = (b) => (m[b] ??= new Mesh(bones[b][1])); build(g); return m; };

const bodyMeshes = on(BONES, (g) => {
  g('head').box('skin', [0, 1.65, 0.01], [0.22, 0.25, 0.23], { taper: [0.92, 0.92] }).box('hair', [0, 1.67, -0.11], [0.215, 0.18, 0.04])
    .box('hair', [0.05, 1.665, 0.125], [0.03, 0.025, 0.01]).box('hair', [-0.05, 1.665, 0.125], [0.03, 0.025, 0.01]).rod('skin', [0, 1.46, 0], [0, 1.54, 0], 0.06);
  g('chest').box('team', [0, 1.32, 0], [0.4, 0.3, 0.24], { taper: [1.02, 0.9] });
  g('spine').box('team', [0, 1.1, 0], [0.34, 0.18, 0.22], { taper: [1.12, 1.06] });
  g('hips').box('leather', [0, 1.0, 0], [0.36, 0.06, 0.24]).box('team', [0, 0.85, 0], [0.42, 0.26, 0.3], { taper: [0.82, 0.76] });
  for (const [s, x] of [['l', 1], ['r', -1]]) {
    g(`upperarm_${s}`).box('team', [0.25 * x, 1.31, 0], [0.13, 0.28, 0.15], { taper: [1, 1] });
    g(`forearm_${s}`).box('team', [0.25 * x, 1.1, 0], [0.15, 0.14, 0.16]).box('skin', [0.25 * x, 1.01, 0], [0.09, 0.12, 0.09]);
    g(`hand_${s}`).box('skin', [0.25 * x, 0.89, 0.01], [0.09, 0.1, 0.1]);
    g(`thigh_${s}`).box('cloth', [0.11 * x, 0.7, 0], [0.16, 0.42, 0.18], { taper: [1.05, 1.05] });
    g(`shin_${s}`).box('cloth', [0.11 * x, 0.32, 0], [0.12, 0.4, 0.13], { taper: [1.2, 1.2] });
    g(`foot_${s}`).box('leather', [0.11 * x, 0.05, 0.05], [0.12, 0.1, 0.27], { taper: [0.9, 0.8] });
  }
});
// 露出部位：甲胄盖住对应骨骼（有 on_head）时不显示，例如戴上头盔就藏起发髻
const bareHead = new Mesh(BONES.head[1]); bareHead.box('hair', [0, 1.765, -0.02], [0.235, 0.08, 0.25], { taper: [0.8, 0.8] }).box('hair', [0, 1.84, -0.03], [0.1, 0.09, 0.1], { taper: [0.7, 0.7] }).box('team', [0, 1.715, 0.005], [0.237, 0.04, 0.25]);
const BARE = [{ name: 'bare_head', parent: 'head', t: [0, 0, 0], mesh: bareHead }];
// 挂点：手臂向前平伸时，零件的局部坐标轴与世界一致（+Y 向上，+Z 向前）
const GRIP = quat(90, 0, 0);
const SOCKETS = { grip_r: ['hand_r', [-0.25, 0.89, 0.02], GRIP], grip_l: ['hand_l', [0.25, 0.89, 0.02], GRIP], strap_l: ['forearm_l', [0.33, 1.04, 0], undefined], back: ['chest', [0, 1.32, -0.16], undefined] };

// ---------- 动作（D63 §5）----------
const LOWER = ['hips', 'thigh_l', 'shin_l', 'foot_l', 'thigh_r', 'shin_r', 'foot_r'];
const UPPER = ['spine', 'chest', 'head', 'upperarm_l', 'forearm_l', 'hand_l', 'upperarm_r', 'forearm_r', 'hand_r'];
// 关键帧：[时间, { 骨骼: [x, y, z 度] }]；没写到的骨骼为静止姿势。hips 可另给位移 $y（米，相对静止位置）
const clipDefs = {};
const clip = (name, layer, loop, frames, extra = {}) => { clipDefs[name] = { layer, loop, frames, extra }; };
const mix = (...o) => Object.assign({}, ...o);
const STANCE = {
  blade: { chest: [0, 18, 0], head: [0, -18, 0], upperarm_r: [15, 0, -12], forearm_r: [-85, 0, 0], upperarm_l: [-38, -62, 0], forearm_l: [-68, 0, 0] },
  pole: { chest: [0, -30, 0], head: [0, 30, 0], upperarm_r: [32, 12, -8], forearm_r: [-62, 0, 0], upperarm_l: [-52, -22, 0], forearm_l: [-30, 0, 0] },
  bow: { chest: [0, -48, 0], head: [0, 46, 0], upperarm_l: [-62, 40, 0], forearm_l: [-14, 0, 0], upperarm_r: [-28, 0, -34], forearm_r: [-72, 0, 0] },
  crossbow: { chest: [0, -14, 0], head: [0, 12, 0], upperarm_r: [-12, 0, -10], forearm_r: [-78, 0, 0], upperarm_l: [-52, -26, 0], forearm_l: [-36, 0, 0] },
  ride: { chest: [0, -12, 0], head: [0, 12, 0], upperarm_r: [26, 6, -14], forearm_r: [-46, 0, 0], upperarm_l: [-30, -8, 0], forearm_l: [-52, 0, 0] },
};
const breathe = (s) => [[0, s], [0.9, mix(s, { spine: [2, 0, 0], head: [(s.head?.[0] ?? 0) - 2, s.head?.[1] ?? 0, 0] })], [1.8, s]];
for (const k of Object.keys(STANCE)) clip(`up_${k}_idle`, 'upper', true, breathe(STANCE[k]));
const { blade, pole, bow, crossbow, ride } = STANCE;
clip('up_blade_slash', 'upper', false, [[0, blade], [0.1, mix(blade, { chest: [-6, -26, 0], upperarm_r: [-150, 0, -20], forearm_r: [-60, 0, 0] })], [0.22, mix(blade, { spine: [14, 0, 0], chest: [6, 42, 0], upperarm_r: [-42, 20, 0], forearm_r: [-22, 0, 0] })], [0.6, blade]], { hitAt: 0.2 });
clip('up_pole_thrust', 'upper', false, [[0, pole], [0.1, mix(pole, { chest: [0, -48, 0], upperarm_r: [52, 12, -8], forearm_r: [-74, 0, 0] })], [0.22, mix(pole, { spine: [14, 0, 0], chest: [0, 26, 0], head: [0, -20, 0], upperarm_r: [-34, 0, 0], forearm_r: [8, 0, 0], upperarm_l: [-66, 10, 0], forearm_l: [-10, 0, 0] })], [0.65, pole]], { hitAt: 0.2 });
clip('up_pole_swing', 'upper', false, [[0, pole], [0.14, mix(pole, { spine: [-10, 0, 0], chest: [0, -14, 0], upperarm_r: [-152, 0, -8], forearm_r: [-40, 0, 0], upperarm_l: [-140, -16, 0], forearm_l: [-40, 0, 0] })], [0.28, mix(pole, { spine: [24, 0, 0], chest: [0, 6, 0], upperarm_r: [-40, 0, 0], forearm_r: [-6, 0, 0], upperarm_l: [-58, -20, 0], forearm_l: [-10, 0, 0] })], [0.75, pole]], { hitAt: 0.27 });
const bowAim = mix(bow, { chest: [0, -62, 0], head: [0, 60, 0], upperarm_l: [-90, 58, 0], forearm_l: [0, 0, 0], upperarm_r: [-70, 40, -30], forearm_r: [-112, 0, 0] });
clip('up_bow_shoot', 'upper', false, [[0, bow], [0.16, bowAim], [0.2, mix(bowAim, { upperarm_r: [-70, 14, -44], forearm_r: [-132, 0, 0] })], [0.34, mix(bowAim, { upperarm_r: [-60, 0, -60], forearm_r: [-100, 0, 0] })], [0.8, bow]], { hitAt: 0.22 });
const cbAim = mix(crossbow, { upperarm_r: [-50, 0, -18], forearm_r: [-40, 0, 0], upperarm_l: [-82, -14, 0], forearm_l: [-10, 0, 0], head: [6, 12, 0] });
clip('up_crossbow_shoot', 'upper', false, [[0, crossbow], [0.14, cbAim], [0.2, mix(cbAim, { spine: [-6, 0, 0], upperarm_r: [-56, 0, -18] })], [0.5, cbAim], [1.0, crossbow]], { hitAt: 0.16 });
clip('up_ride_thrust', 'upper', false, [[0, ride], [0.1, mix(ride, { chest: [0, -30, 0], upperarm_r: [48, 6, -14], forearm_r: [-64, 0, 0] })], [0.22, mix(ride, { spine: [16, 0, 0], chest: [0, 24, 0], upperarm_r: [-26, 0, -6], forearm_r: [2, 0, 0] })], [0.65, ride]], { hitAt: 0.2 });
clip('up_rout', 'upper', true, [[0, { spine: [16, 0, 0], head: [-10, 24, 0], upperarm_l: [-120, 0, 24], forearm_l: [-50, 0, 0], upperarm_r: [-60, 0, -30], forearm_r: [-80, 0, 0] }], [0.25, { spine: [16, 0, 0], head: [-10, -24, 0], upperarm_l: [-60, 0, 30], forearm_l: [-80, 0, 0], upperarm_r: [-120, 0, -24], forearm_r: [-50, 0, 0] }], [0.5, { spine: [16, 0, 0], head: [-10, 24, 0], upperarm_l: [-120, 0, 24], forearm_l: [-50, 0, 0], upperarm_r: [-60, 0, -30], forearm_r: [-80, 0, 0] }]]);
const stand = { thigh_l: [-14, 0, 4], shin_l: [16, 0, 0], thigh_r: [10, 0, -6], shin_r: [12, 0, 0], foot_r: [-12, 0, 0] };
clip('low_idle', 'lower', true, [[0, stand], [1.8, stand]]);
const stepA = { $y: -0.03, thigh_l: [-42, 0, 0], shin_l: [38, 0, 0], thigh_r: [30, 0, 0], shin_r: [28, 0, 0] }, stepB = { $y: -0.03, thigh_r: [-42, 0, 0], shin_r: [38, 0, 0], thigh_l: [30, 0, 0], shin_l: [28, 0, 0] };
clip('low_run', 'lower', true, [[0, stepA], [0.14, { $y: 0.03, thigh_l: [-12, 0, 0], shin_l: [14, 0, 0], thigh_r: [-10, 0, 0], shin_r: [84, 0, 0] }], [0.28, stepB], [0.42, { $y: 0.03, thigh_r: [-12, 0, 0], shin_r: [14, 0, 0], thigh_l: [-10, 0, 0], shin_l: [84, 0, 0] }], [0.56, stepA]]);
const seat = { thigh_l: [-58, 0, 28], shin_l: [64, 0, -8], thigh_r: [-58, 0, -28], shin_r: [64, 0, 8] };
clip('low_ride', 'lower', true, [[0, seat], [1.8, seat]]);
const fallen = { $y: -0.76, hips: [-84, 0, 0], thigh_l: [-8, 0, 14], shin_l: [22, 0, 0], thigh_r: [-20, 0, -8], shin_r: [40, 0, 0], head: [8, 30, 0], upperarm_l: [-20, 0, 62], forearm_l: [-24, 0, 0], upperarm_r: [-150, 0, -30], forearm_r: [-20, 0, 0] };
clip('full_down', 'full', false, [[0, {}], [0.25, { $y: -0.3, hips: [-34, 0, 0], thigh_l: [-40, 0, 6], shin_l: [70, 0, 0], thigh_r: [-20, 0, -6], shin_r: [60, 0, 0], upperarm_l: [-70, 0, 40], upperarm_r: [-80, 0, -40], head: [20, 0, 0] }], [0.55, fallen], [0.7, fallen]]);

const buildClips = (defs, bones, layers, prefix = '') => Object.entries(defs).map(([name, { layer, frames }]) => {
  const times = frames.map(([t]) => t), hip = prefix + 'hips' in bones ? 'hips' : Object.keys(bones)[1];
  const tracks = layers[layer].map((b) => ({ node: b, path: 'rotation', times, values: frames.map(([, f]) => quat(...(f[b] ?? [0, 0, 0]))) }));
  if (layer !== 'upper') { const [p, w] = bones[hip]; const base = sub(w, bones[p][1]); tracks.push({ node: hip, path: 'translation', times, values: frames.map(([, f]) => [base[0], base[1] + (f.$y ?? 0), base[2]]) }); }
  return { name, tracks };
});
const clips = buildClips(clipDefs, BONES, { lower: LOWER, upper: UPPER, full: [...LOWER, ...UPPER] });

// ---------- 战马 ----------
const HB = {
  h_root: [null, [0, 0, 0]], h_body: ['h_root', [0, 1.12, 0]], h_neck: ['h_body', [0, 1.3, 0.6]], h_head: ['h_neck', [0, 1.78, 0.86]], h_tail: ['h_body', [0, 1.3, -0.72]],
  ...Object.fromEntries([['fl', 0.17, 0.5], ['fr', -0.17, 0.5], ['bl', 0.17, -0.52], ['br', -0.17, -0.52]].flatMap(([k, x, z]) => [[`h_leg_${k}`, ['h_body', [x, 1.0, z]]], [`h_shin_${k}`, [`h_leg_${k}`, [x, 0.52, z]]]])),
};
const horseMeshes = on(HB, (g) => {
  g('h_body').box('horse', [0, 1.14, 0], [0.46, 0.5, 1.4], { taper: [0.86, 0.94] }).box('team', [0, 1.31, -0.04], [0.5, 0.2, 0.62], { taper: [0.8, 0.94] }).box('leather', [0, 1.43, -0.04], [0.34, 0.07, 0.46], { taper: [0.8, 0.9] });
  g('h_neck').box('horse', [0, 1.55, 0.74], [0.22, 0.64, 0.36], { taper: [0.8, 0.66], rot: [28, 0, 0] }).box('mane', [0, 1.62, 0.56], [0.07, 0.62, 0.12], { rot: [28, 0, 0] });
  g('h_head').box('horse', [0, 1.8, 1.02], [0.18, 0.22, 0.5], { rot: [24, 0, 0], taper: [0.86, 0.8] }).box('mane', [0.06, 1.97, 0.88], [0.04, 0.1, 0.05]).box('mane', [-0.06, 1.97, 0.88], [0.04, 0.1, 0.05]).box('leather', [0, 1.77, 1.12], [0.2, 0.2, 0.04], { rot: [24, 0, 0] });
  g('h_tail').box('mane', [0, 1.05, -0.8], [0.1, 0.56, 0.1], { taper: [0.8, 0.8], rot: [10, 0, 0] });
  for (const [k, x, z] of [['fl', 0.17, 0.5], ['fr', -0.17, 0.5], ['bl', 0.17, -0.52], ['br', -0.17, -0.52]]) {
    g(`h_leg_${k}`).box('horse', [x, 0.76, z], [0.13, 0.52, 0.18], { taper: [1.25, 1.35] });
    g(`h_shin_${k}`).box('horse', [x, 0.32, z], [0.1, 0.42, 0.11], { taper: [1.15, 1.2] }).box('mane', [x, 0.06, z + 0.01], [0.13, 0.12, 0.15], { taper: [0.85, 0.85] });
  }
});
const horseDefs = {
  horse_idle: { layer: 'full', loop: true, frames: [[0, {}], [1.2, { h_neck: [6, 0, 0], h_tail: [0, 0, 10] }], [2.4, {}]] },
  horse_run: { layer: 'full', loop: true, frames: [[0, { $y: 0.05, h_body: [-4, 0, 0], h_neck: [8, 0, 0], h_tail: [50, 0, 0], h_leg_fl: [-52, 0, 0], h_shin_fl: [16, 0, 0], h_leg_fr: [-34, 0, 0], h_shin_fr: [30, 0, 0], h_leg_bl: [38, 0, 0], h_shin_bl: [18, 0, 0], h_leg_br: [24, 0, 0], h_shin_br: [30, 0, 0] }],
    [0.22, { $y: -0.05, h_body: [5, 0, 0], h_neck: [16, 0, 0], h_tail: [40, 0, 0], h_leg_fl: [34, 0, 0], h_shin_fl: [50, 0, 0], h_leg_fr: [22, 0, 0], h_shin_fr: [70, 0, 0], h_leg_bl: [-40, 0, 0], h_shin_bl: [36, 0, 0], h_leg_br: [-28, 0, 0], h_shin_br: [48, 0, 0] }],
    [0.44, { $y: 0.05, h_body: [-4, 0, 0], h_neck: [8, 0, 0], h_tail: [50, 0, 0], h_leg_fl: [-52, 0, 0], h_shin_fl: [16, 0, 0], h_leg_fr: [-34, 0, 0], h_shin_fr: [30, 0, 0], h_leg_bl: [38, 0, 0], h_shin_bl: [18, 0, 0], h_leg_br: [24, 0, 0], h_shin_br: [30, 0, 0] }]] },
  horse_down: { layer: 'full', loop: false, frames: [[0, {}], [0.5, { $y: -0.86, h_body: [0, 0, 82], h_neck: [40, 0, 0], h_leg_fl: [-30, 0, 0], h_leg_bl: [24, 0, 0] }], [0.7, { $y: -0.86, h_body: [0, 0, 86], h_neck: [48, 0, 0], h_leg_fl: [-34, 0, 0], h_leg_bl: [28, 0, 0] }]] },
};
const horseClips = buildClips(horseDefs, HB, { full: Object.keys(HB).filter((b) => b !== 'h_root') });

// ---------- 武器：原点在握把，+Y 为长轴，+Z 为刃口 / 前方 ----------
const parts = (o) => Object.entries(o).map(([name, build]) => { const mesh = new Mesh(); build(mesh); return { name, parent: null, mesh }; });
const blade3 = (m, mat, pts, t) => { // 平面多边形（z, y）挤出厚度 t
  const L = pts.map(([z, y]) => [t / 2, y, z]), R = pts.map(([z, y]) => [-t / 2, y, z]); const n = pts.length;
  return m.solid(mat, (s) => { s.poly(mat, L); s.poly(mat, R.slice().reverse()); for (let i = 0; i < n; i++) { const j = (i + 1) % n; s.poly(mat, [L[j], L[i], R[i], R[j]]); } });
};
const shaft = (m, len, back, r = 0.022) => m.rod('wood', [0, -back, 0], [0, len - back, 0], r);
const weapons = {
  fist: parts({ on_grip_r: (m) => { shaft(m, 1.5, 0.55); m.box('metal', [0, 0.92, 0.12], [0.16, 0.035, 0.3], { rot: [24, 0, 0] }).rod('wood', [0, 0.88, -0.02], [0, 0.98, 0.02], 0.035); } }),
  ring_sword: parts({
    on_grip_r: (m) => { m.box('leather', [0, 0, 0], [0.035, 0.2, 0.05]).box('trim', [0, 0.115, 0.005], [0.05, 0.03, 0.11]); blade3(m, 'metal', [[-0.03, 0.13], [0.045, 0.13], [0.045, 0.86], [-0.03, 0.98]], 0.022);
      for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, b = ((i + 1) * Math.PI) / 4; m.rod('trim', [0, -0.16 + 0.055 * Math.sin(a), 0.055 * Math.cos(a)], [0, -0.16 + 0.055 * Math.sin(b), 0.055 * Math.cos(b)], 0.013, 0.013, 4); } },
    on_strap_l: (m) => { m.box('wood', [0.03, 0, 0.02], [0.04, 0.46, 0.76]).box('team', [0.055, 0, 0.02], [0.02, 0.38, 0.68]).box('metal', [0.075, 0, 0.02], [0.03, 0.15, 0.15]).box('trim', [0.062, 0, 0.39], [0.024, 0.47, 0.04]).box('trim', [0.062, 0, -0.35], [0.024, 0.47, 0.04]); },
  }),
  spear: parts({ on_grip_r: (m) => { shaft(m, 2.35, 0.75); blade3(m, 'metal', [[0, 1.94], [0.05, 1.7], [0.02, 1.58], [-0.02, 1.58], [-0.05, 1.7]], 0.03); m.rod('trim', [0, 1.53, 0], [0, 1.6, 0], 0.034).ball('team', [0, 1.5, 0], [0.06, 0.05, 0.06], { n: 6, m: 3 }); } }),
  ji: parts({ on_grip_r: (m) => { shaft(m, 2.4, 0.8, 0.026); blade3(m, 'metal', [[0, 2.02], [0.045, 1.78], [0.02, 1.6], [-0.02, 1.6], [-0.045, 1.78]], 0.032); blade3(m, 'metal', [[0.02, 1.52], [0.36, 1.46], [0.38, 1.4], [0.12, 1.4], [0.06, 1.18], [0.02, 1.18]], 0.028); m.rod('trim', [0, 1.52, 0], [0, 1.62, 0], 0.038).box('metal', [0, 1.47, -0.09], [0.025, 0.06, 0.14]); } }),
  bow: parts({ on_grip_l: (m) => { const p = [[-0.14, 0.72], [-0.02, 0.62], [0.05, 0.36], [0, 0.1], [0, -0.1], [0.05, -0.36], [-0.02, -0.62], [-0.14, -0.72]]; for (let i = 0; i < p.length - 1; i++) m.rod(i === 3 ? 'leather' : 'wood', [0, p[i][1], p[i][0]], [0, p[i + 1][1], p[i + 1][0]], i === 3 ? 0.028 : 0.02, undefined, 5); m.rod('string', [0, 0.72, -0.14], [0, -0.72, -0.14], 0.005, 0.005, 3).box('trim', [0, 0.64, -0.03], [0.05, 0.05, 0.05]).box('trim', [0, -0.64, -0.03], [0.05, 0.05, 0.05]); },
    on_back: (m) => { m.rod('leather', [-0.1, -0.24, 0], [0.12, 0.2, -0.02], 0.055, 0.065); for (const d of [-0.03, 0, 0.03]) m.rod('string', [0.12 + d, 0.2, -0.02 + d], [0.17 + d, 0.31, -0.03 + d], 0.012, 0.02, 4); } }),
  crossbow: parts({ on_grip_r: (m) => { m.box('wood', [0, 0.05, 0.2], [0.055, 0.07, 0.78]).box('metal', [0, 0.1, 0.02], [0.05, 0.05, 0.12]).box('trim', [0, 0.095, 0.3], [0.03, 0.02, 0.4]).box('leather', [0, -0.02, 0], [0.035, 0.12, 0.05]); const p = [[-0.44, 0.38], [-0.24, 0.52], [0, 0.57], [0.24, 0.52], [0.44, 0.38]]; for (let i = 0; i < 4; i++) m.rod('metal', [p[i][0], 0.08, p[i][1]], [p[i + 1][0], 0.08, p[i + 1][1]], 0.02, undefined, 5); m.rod('string', [-0.44, 0.09, 0.38], [0, 0.11, 0.06], 0.006, 0.006, 3).rod('string', [0.44, 0.09, 0.38], [0, 0.11, 0.06], 0.006, 0.006, 3); } }),
  lance: parts({ on_grip_r: (m) => { shaft(m, 3.1, 0.9, 0.026); blade3(m, 'metal', [[0, 2.72], [0.045, 2.5], [0.045, 2.22], [-0.045, 2.22], [-0.045, 2.5]], 0.03); m.rod('trim', [0, 2.14, 0], [0, 2.24, 0], 0.045).box('team', [0, 2.0, -0.11], [0.012, 0.18, 0.2], { taper: [1, 0.7] }); } }),
};

// ---------- 甲胄：一件物品是一整套，含帽盔。节点名 on_<骨骼>；后缀 __t2 表示 2 阶及以上才显示 ----------
const armorParts = (o) => Object.entries(o).map(([name, build]) => { const bone = name.slice(3).replace(/__t\d$/, ''); const mesh = new Mesh(BONES[bone][1]); build(mesh); return { name, parent: null, mesh }; });
const rows = (m, mat, y0, y1, n, w, d, k = 1) => { const h = (y1 - y0) / n; for (let i = 0; i < n; i++) m.box(mat, [0, y0 + h * (i + 0.5), 0], [w * (1 + (k - 1) * (i / n)), h * 1.12, d], { taper: [0.94, 0.94] }); };
const LR = [['l', 1], ['r', -1]];
const armors = {
  light: armorParts({
    on_chest: (m) => { m.box('plate', [0, 1.31, 0], [0.43, 0.3, 0.275], { taper: [0.98, 0.9] }).box('leather', [0.12, 1.4, 0.01], [0.06, 0.16, 0.29]).box('leather', [-0.12, 1.4, 0.01], [0.06, 0.16, 0.29]).box('trim', [0, 1.33, 0.14], [0.09, 0.09, 0.02]); },
    on_spine: (m) => m.box('plate', [0, 1.1, 0], [0.38, 0.17, 0.255], { taper: [1.08, 1.04] }),
    on_hips: (m) => m.box('leather', [0, 1.0, 0], [0.39, 0.07, 0.27]).box('plate', [0, 0.88, 0.145], [0.24, 0.2, 0.03], { rot: [-10, 0, 0] }).box('plate', [0, 0.88, -0.145], [0.24, 0.2, 0.03], { rot: [10, 0, 0] }),
    on_head: (m) => m.box('plate', [0, 1.775, -0.01], [0.26, 0.11, 0.28], { taper: [0.72, 0.72] }).box('leather', [0, 1.72, -0.005], [0.265, 0.035, 0.285]),
    ...Object.fromEntries(LR.flatMap(([s, x]) => [
      [`on_upperarm_${s}__t2`, (m) => m.box('plate', [0.265 * x, 1.38, 0], [0.17, 0.16, 0.2], { taper: [0.75, 0.8] }).box('trim', [0.265 * x, 1.3, 0], [0.175, 0.025, 0.205])],
      [`on_forearm_${s}__t2`, (m) => m.box('leather', [0.25 * x, 1.03, 0], [0.12, 0.16, 0.12])],
    ])),
    on_chest__t3: (m) => { for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) m.box('trim', [-0.15 + j * 0.075 + (i % 2) * 0.018, 1.2 + i * 0.06, 0.143 - i * 0.003], [0.06, 0.055, 0.014], { taper: [0.8, 1] }); },
    on_head__t3: (m) => m.box('team', [0, 1.88, -0.04], [0.04, 0.13, 0.2], { taper: [1, 0.6] }),
  }),
  heavy: armorParts({
    on_chest: (m) => { rows(m, 'plate', 1.17, 1.46, 4, 0.47, 0.32, 1.02); m.box('trim', [0, 1.46, 0], [0.34, 0.03, 0.28]); },
    on_spine: (m) => { rows(m, 'plate', 1.02, 1.18, 2, 0.43, 0.3, 1.06); m.box('team', [0, 1.02, 0], [0.42, 0.055, 0.31]); },
    on_hips: (m) => { for (const z of [1, -1]) for (let i = 0; i < 3; i++) m.box('plate', [0, 0.95 - i * 0.085, z * (0.155 + i * 0.018)], [0.28, 0.095, 0.03], { rot: [-10 * z, 0, 0] }); },
    on_head: (m) => { m.ball('plate', [0, 1.7, -0.005], [0.155, 0.17, 0.165], { n: 8, m: 3, from: 0, to: 0.52 }).box('trim', [0, 1.7, -0.005], [0.3, 0.035, 0.32]).box('plate', [0, 1.6, -0.145], [0.28, 0.17, 0.035], { rot: [12, 0, 0] }).box('plate', [0.135, 1.62, -0.02], [0.03, 0.14, 0.18]).box('plate', [-0.135, 1.62, -0.02], [0.03, 0.14, 0.18]).rod('trim', [0, 1.85, -0.005], [0, 1.94, -0.005], 0.022, 0.012); },
    ...Object.fromEntries(LR.flatMap(([s, x]) => [
      [`on_upperarm_${s}`, (m) => { for (let i = 0; i < 3; i++) m.box('plate', [0.275 * x, 1.42 - i * 0.07, 0], [0.2 - i * 0.012, 0.08, 0.23 - i * 0.01], { taper: [0.86, 0.88] }); }],
      [`on_thigh_${s}`, (m) => { for (let i = 0; i < 3; i++) m.box('plate', [0.135 * x, 0.83 - i * 0.085, 0.01], [0.2, 0.095, 0.235], { taper: [0.92, 0.92] }); }],
      [`on_forearm_${s}__t2`, (m) => m.box('plate', [0.25 * x, 1.03, 0], [0.135, 0.18, 0.135], { taper: [1.08, 1.08] }).box('trim', [0.25 * x, 0.95, 0], [0.14, 0.025, 0.14])],
      [`on_shin_${s}__t2`, (m) => m.box('plate', [0.11 * x, 0.32, 0.02], [0.15, 0.32, 0.15], { taper: [1.12, 1.12] })],
    ])),
    on_head__t3: (m) => m.box('team', [0, 1.97, -0.06], [0.05, 0.2, 0.28], { taper: [1, 0.55], rot: [-14, 0, 0] }),
    on_chest__t3: (m) => m.box('trim', [0.1, 1.34, 0.165], [0.11, 0.11, 0.02], { rot: [0, 0, 45] }).box('trim', [-0.1, 1.34, 0.165], [0.11, 0.11, 0.02], { rot: [0, 0, 45] }).box('team', [0, 1.1, -0.2], [0.42, 0.72, 0.025], { taper: [0.9, 1], rot: [6, 0, 0] }),
  }),
};

// ---------- 地图：1 单位 = 六角格外接圆半径，尖角朝 ±Z；原点在格子表面中心 ----------
const mesh = (name, build) => { const m = new Mesh(); build(m); return [{ name, parent: null, mesh: m }]; };
const hexRing = (r, y) => Array.from({ length: 6 }, (_, i) => { const a = -Math.PI / 6 - (i * Math.PI) / 3; return [r * Math.cos(a), y, -r * Math.sin(a)]; }).reverse();
const house = (m, [x, z], [w, h, d], roof = 'roof', wall = 'wall', rot = 0) => { const q = [0, rot, 0]; m.box(wall, [x, h / 2, z], [w, h, d], { rot: q }); return m.box(roof, [x, h + h * 0.32, z], [w * 1.25, h * 0.64, d * 1.3], { taper: [0.75, 0.12], rot: q }); };
const ringWall = (m, r, h, mat, towers) => { const p = hexRing(r, 0); p.forEach((a, i) => { const b = p[(i + 1) % 6]; m.box(mat, [(a[0] + b[0]) / 2, h / 2, (a[2] + b[2]) / 2], [r * 0.98, h, 0.07], { rot: [0, (-Math.atan2(b[2] - a[2], b[0] - a[0]) * 180) / Math.PI, 0] }); if (towers) m.box(mat, [a[0], h * 0.75, a[2]], [0.15, h * 1.5, 0.15], { taper: [0.85, 0.85] }).box('roof', [a[0], h * 1.62, a[2]], [0.2, h * 0.35, 0.2], { taper: [0.3, 0.3] }); }); };
const flag = (m, x, z, h) => m.rod('timber', [x, 0, z], [x, h, z], 0.014).box('team', [x + 0.11, h - 0.09, z], [0.2, 0.14, 0.012]);
const mapModels = {
  tile: mesh('tile', (m) => { m.loft('ground', hexRing(0.985, -0.3), hexRing(0.985, 0)); }),
  tree: mesh('tree', (m) => { m.rod('timber', [0, 0, 0], [0, 0.12, 0], 0.03).rod('leaf', [0, 0.08, 0], [0, 0.32, 0], 0.14, 0.05).rod('leafdark', [0, 0.24, 0], [0, 0.5, 0], 0.1, 0); }),
  rock: mesh('rock', (m) => { m.box('stone', [0, 0.07, 0], [0.24, 0.16, 0.2], { taper: [0.55, 0.5], rot: [0, 20, 0] }).box('stone', [0.14, 0.04, 0.06], [0.12, 0.09, 0.12], { taper: [0.6, 0.6], rot: [0, 50, 0] }); }),
  hill: mesh('hill', (m) => { m.rod('ground', [-0.2, 0, 0.1], [-0.2, 0.34, 0.1], 0.46, 0.1, 7).rod('ground', [0.28, 0, -0.16], [0.28, 0.5, -0.16], 0.42, 0.06, 6).rod('stone', [0.28, 0.32, -0.16], [0.28, 0.54, -0.16], 0.225, 0.05, 6); }),
  bridge: mesh('bridge', (m) => { m.box('timber', [0, 0.05, 0], [0.34, 0.05, 1.5]); for (const x of [-0.16, 0.16]) for (const z of [-0.6, 0, 0.6]) m.box('wood', [x, 0.12, z], [0.03, 0.16, 0.03]); }),
  city_1: mesh('city_1', (m) => { ringWall(m, 0.56, 0.12, 'timber', false); house(m, [0, -0.08], [0.34, 0.2, 0.24], 'thatch'); house(m, [-0.26, 0.22], [0.18, 0.12, 0.14], 'thatch', 'wall', 30); house(m, [0.25, 0.2], [0.18, 0.12, 0.14], 'thatch', 'wall', -30); flag(m, 0.24, -0.24, 0.62); }),
  city_2: mesh('city_2', (m) => { ringWall(m, 0.68, 0.2, 'wall', true); m.box('stone', [0, 0.05, -0.1], [0.52, 0.1, 0.4], { taper: [0.94, 0.94] }); m.box('wall', [0, 0.2, -0.1], [0.4, 0.22, 0.28]).box('roof', [0, 0.38, -0.1], [0.56, 0.16, 0.42], { taper: [0.7, 0.12] }); for (const [x, z, a] of [[-0.34, 0.22, 20], [0.34, 0.22, -20], [0, 0.36, 0], [-0.38, -0.18, 80], [0.4, -0.18, 100]]) house(m, [x, z], [0.19, 0.13, 0.14], 'roof', 'wall', a); flag(m, 0.2, 0.12, 0.8); }),
  city_3: mesh('city_3', (m) => { ringWall(m, 0.8, 0.27, 'stone', true); m.box('stone', [0, 0.09, -0.1], [0.68, 0.18, 0.54], { taper: [0.92, 0.92] }).box('wall', [0, 0.3, -0.1], [0.5, 0.26, 0.36]).box('roof', [0, 0.47, -0.1], [0.68, 0.14, 0.52], { taper: [0.8, 0.6] }).box('wall', [0, 0.6, -0.1], [0.32, 0.16, 0.22]).box('roof', [0, 0.76, -0.1], [0.48, 0.18, 0.36], { taper: [0.7, 0.12] }); for (const [x, z, a] of [[-0.42, 0.26, 20], [0.42, 0.26, -20], [-0.16, 0.44, 0], [0.16, 0.44, 0], [-0.5, -0.08, 90], [0.5, -0.08, 90], [-0.36, -0.42, 40], [0.36, -0.42, -40]]) house(m, [x, z], [0.19, 0.14, 0.15], 'roof', 'wall', a); flag(m, 0.3, 0.18, 1.0); flag(m, -0.42, 0.18, 1.0); }),
  b_farm: mesh('b_farm', (m) => { for (let i = 0; i < 5; i++) m.box('crop', [-0.36 + i * 0.18, 0.04, 0.06], [0.11, 0.09, 0.78]); house(m, [0.36, -0.46], [0.2, 0.14, 0.16], 'thatch'); }),
  b_lumber: mesh('b_lumber', (m) => { house(m, [-0.18, -0.1], [0.26, 0.16, 0.2], 'thatch', 'timber'); for (const [y, z] of [[0.05, 0.2], [0.05, 0.31], [0.14, 0.255]]) m.rod('wood', [0, y, z], [0.46, y, z], 0.05); m.box('timber', [0.3, 0.04, -0.12], [0.1, 0.08, 0.1]); }),
  b_mine: mesh('b_mine', (m) => { m.rod('ore', [0, 0, -0.1], [0, 0.42, -0.1], 0.42, 0.12, 7).box('hair', [0, 0.1, 0.26], [0.18, 0.2, 0.12]).box('timber', [-0.11, 0.12, 0.33], [0.04, 0.24, 0.04]).box('timber', [0.11, 0.12, 0.33], [0.04, 0.24, 0.04]).box('timber', [0, 0.25, 0.33], [0.3, 0.04, 0.05]).box('ore', [0.34, 0.05, 0.36], [0.16, 0.1, 0.14], { taper: [0.6, 0.6] }); }),
  b_quarry: mesh('b_quarry', (m) => { m.box('stone', [-0.1, 0.16, -0.18], [0.62, 0.32, 0.3]).box('stone', [0.02, 0.08, 0.06], [0.5, 0.16, 0.22]); for (const [x, z] of [[-0.26, 0.32], [0, 0.36], [0.26, 0.3]]) m.box('stone', [x, 0.06, z], [0.16, 0.12, 0.13], { rot: [0, x * 60, 0] }); }),
  b_market: mesh('b_market', (m) => { for (const [x, z, c] of [[-0.24, -0.12, 'canvas'], [0.2, -0.16, 'team'], [0, 0.22, 'canvas']]) { for (const dx of [-0.12, 0.12]) m.box('timber', [x + dx, 0.1, z], [0.025, 0.2, 0.025]); m.box(c, [x, 0.23, z], [0.34, 0.06, 0.26], { taper: [0.9, 0.3] }).box('wood', [x, 0.06, z], [0.24, 0.08, 0.12]); } }),
  b_barracks: mesh('b_barracks', (m) => { house(m, [0, -0.1], [0.42, 0.16, 0.18]); flag(m, -0.24, 0.12, 0.46); for (const x of [0, 0.12, 0.24]) m.box('timber', [x, 0.09, 0.18], [0.025, 0.18, 0.025]).box('timber', [x, 0.13, 0.18], [0.09, 0.025, 0.025]); }),
  b_forge: mesh('b_forge', (m) => { house(m, [-0.04, -0.06], [0.3, 0.17, 0.22], 'roof', 'stone'); m.box('stone', [0.19, 0.2, -0.08], [0.1, 0.4, 0.1], { taper: [0.75, 0.75] }).box('glow', [0.19, 0.41, -0.08], [0.06, 0.04, 0.06]).box('glow', [-0.04, 0.07, 0.056], [0.1, 0.1, 0.02]).box('metal', [0.1, 0.06, 0.2], [0.13, 0.06, 0.06], { taper: [1.2, 1.1] }); }),
  b_office: mesh('b_office', (m) => { m.box('stone', [0, 0.03, 0], [0.42, 0.06, 0.32]); m.box('wall', [0, 0.14, 0], [0.32, 0.17, 0.22]).box('roof', [0, 0.28, 0], [0.46, 0.12, 0.34], { taper: [0.72, 0.15] }).box('team', [0, 0.17, 0.118], [0.14, 0.05, 0.012]); }),
  b_granary: mesh('b_granary', (m) => { for (const x of [-0.14, 0.14]) m.rod('wall', [x, 0.04, 0], [x, 0.24, 0], 0.115, 0.125, 8).rod('thatch', [x, 0.23, 0], [x, 0.38, 0], 0.17, 0.01, 8); m.box('timber', [0, 0.03, 0], [0.56, 0.05, 0.3]); }),
  b_infirmary: mesh('b_infirmary', (m) => { house(m, [0, -0.04], [0.32, 0.15, 0.2], 'thatch', 'canvas'); for (const x of [-0.14, 0, 0.14]) m.rod('ore', [x, 0, 0.17], [x, 0.07, 0.17], 0.035, 0.045, 6); }),
  b_wall: mesh('b_wall', (m) => { m.box('stone', [0, 0.17, 0], [0.24, 0.34, 0.24], { taper: [0.82, 0.82] }).box('timber', [0, 0.37, 0], [0.27, 0.07, 0.27]).box('roof', [0, 0.48, 0], [0.32, 0.12, 0.32], { taper: [0.15, 0.15] }).box('stone', [-0.24, 0.09, 0], [0.26, 0.18, 0.1]).box('stone', [0.24, 0.09, 0], [0.26, 0.18, 0.1]); }),
  b_site: mesh('b_site', (m) => { for (const x of [-0.16, 0.16]) for (const z of [-0.12, 0.12]) m.rod('wood', [x, 0, z], [x, 0.3, z], 0.014); m.box('wood', [0, 0.3, 0.12], [0.38, 0.025, 0.025]).box('wood', [0, 0.3, -0.12], [0.38, 0.025, 0.025]).box('wood', [0, 0.17, 0], [0.38, 0.02, 0.26]).box('stone', [0.02, 0.05, 0], [0.2, 0.1, 0.12]); }),
  wonder_S08: mesh('wonder_S08', (m) => { m.box('stone', [0, 0.08, 0], [0.96, 0.16, 0.8], { taper: [0.9, 0.9] }).box('stone', [0, 0.23, -0.04], [0.72, 0.16, 0.56], { taper: [0.92, 0.92] }).box('wall', [0, 0.42, -0.06], [0.48, 0.24, 0.32]).box('roof', [0, 0.62, -0.06], [0.68, 0.18, 0.5], { taper: [0.7, 0.12] }); for (const x of [-0.34, 0.34]) m.rod('metal', [x, 0.16, 0.34], [x, 0.66, 0.34], 0.03, 0.01).box('metal', [x, 0.5, 0.34], [0.12, 0.03, 0.03]); }),
  wonder_S27: mesh('wonder_S27', (m) => { for (let i = 0; i < 9; i++) { const a = (i * 2 * Math.PI) / 9; if (i !== 2) m.rod('timber', [0.66 * Math.cos(a), 0, 0.66 * Math.sin(a)], [0.66 * Math.cos(a), 0.36, 0.66 * Math.sin(a)], 0.045, 0.02); } m.box('stone', [0, 0.05, 0], [0.4, 0.1, 0.4], { taper: [0.85, 0.85] }); const p = [[0.1, 0.12], [-0.06, 0.32], [-0.06, 0.56], [0.1, 0.78]]; for (let i = 0; i < 3; i++) m.rod('trim', [0, p[i][1], p[i][0]], [0, p[i + 1][1], p[i + 1][0]], 0.03, undefined, 5); m.rod('string', [0, 0.12, 0.1], [0, 0.78, 0.1], 0.006, 0.006, 3); }),
  camp: mesh('camp', (m) => { m.rod('canvas', [0, 0, 0], [0, 0.34, 0], 0.26, 0.02, 6).box('hair', [0, 0.08, 0.19], [0.1, 0.16, 0.06], { taper: [0.3, 1] }).box('glow', [0.3, 0.03, 0.2], [0.08, 0.06, 0.08], { taper: [0.3, 0.3] }); flag(m, -0.26, 0.1, 0.55); }),
  banner: mesh('banner', (m) => { m.rod('timber', [0, 0, 0], [0, 3, 0], 0.035).box('timber', [0, 2.86, 0], [0.7, 0.045, 0.045]).box('team', [0, 2.3, 0], [0.62, 1.05, 0.02], { taper: [1, 1] }).box('trim', [0, 1.75, 0], [0.62, 0.06, 0.026]); }),
};

// ---------- 写文件和清单 ----------
const files = {};
const save = (path, data) => { writeFileSync(join(OUT, 'models', path + '.glb'), writeGlb({ ...data, materials })); files[path] = { triangles: data.nodes.reduce((n, x) => n + (x.mesh?.count() ?? 0), 0), bytes: statSync(join(OUT, 'models', path + '.glb')).size }; return `models/${path}.glb`; };
const clipInfo = (defs) => Object.fromEntries(Object.entries(defs).map(([n, d]) => [n, { layer: d.layer, loop: d.loop, duration: d.frames.at(-1)[0], ...(d.extra ?? {}) }]));
const W = (id, idle, attack, more = {}) => ({ file: save(`weapon/${id}`, { nodes: weapons[id] }), upperIdle: idle, upperAttack: attack, ...more });
const manifest = {
  _source: 'D63。由 tools/gen-assets.mjs 生成；键与 D40 的 ID 一致；file 相对 assets/ 目录',
  version: 1,
  unit: {
    body: { file: save('unit/body', { nodes: [...skeleton(BONES, bodyMeshes, SOCKETS), ...BARE], clips }), bones: Object.keys(BONES), sockets: Object.keys(SOCKETS), lower: { idle: 'low_idle', move: 'low_run', mounted: 'low_ride' }, upperRout: 'up_rout', down: 'full_down', clips: clipInfo(clipDefs) },
    horse: { file: save('unit/horse', { nodes: skeleton(HB, horseMeshes, { rider: ['h_body', [0, 0.6, -0.06], undefined] }), clips: horseClips }), bones: Object.keys(HB), sockets: ['rider'], idle: 'horse_idle', move: 'horse_run', down: 'horse_down', clips: clipInfo(horseDefs) },
  },
  weapons: {
    fist: W('fist', 'up_pole_idle', 'up_pole_swing'), ring_sword: W('ring_sword', 'up_blade_idle', 'up_blade_slash'), spear: W('spear', 'up_pole_idle', 'up_pole_thrust'), ji: W('ji', 'up_pole_idle', 'up_pole_swing'),
    bow: W('bow', 'up_bow_idle', 'up_bow_shoot'), crossbow: W('crossbow', 'up_crossbow_idle', 'up_crossbow_shoot'), lance: W('lance', 'up_ride_idle', 'up_ride_thrust', { mount: 'horse' }),
  },
  armors: { none: null, light: { file: save('armor/light', { nodes: armors.light }) }, heavy: { file: save('armor/heavy', { nodes: armors.heavy }) } },
  map: Object.fromEntries(Object.entries(mapModels).map(([k, nodes]) => [k, { file: save(`map/${k}`, { nodes }) }])),
  files,
};
const json = (n, o) => writeFileSync(join(OUT, n), JSON.stringify(o, null, 2) + '\n');
json('manifest.json', manifest); json('palette.json', palette);
console.log(`${Object.keys(files).length} glb, ${Object.values(files).reduce((n, f) => n + f.triangles, 0)} triangles, ${(Object.values(files).reduce((n, f) => n + f.bytes, 0) / 1024).toFixed(0)} KB, ${Object.keys(clipDefs).length} human clips`);
