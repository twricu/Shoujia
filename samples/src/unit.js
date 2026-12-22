import * as THREE from 'three';
import K from '../../docs/tables/constants.json';
import weapons from '../../docs/tables/weapons.json';
import armors from '../../docs/tables/armors.json';
import enums from '../../docs/tables/enums.json';
import templates from '../../docs/tables/enemy_templates.json';
import { buildUnit, palette, staticGeometry, staticMaterial } from './kit.js';
import { makeScene, Rig } from './stage.js';

const ground = (scene, w, h, x, z, color) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ color, roughness: 1 })); m.rotation.x = -Math.PI / 2; m.position.set(x, 0, z); m.receiveShadow = true; scene.add(m); };
const STATES = { idle: '待机', move: '移动', attack: '攻击', rout: '溃逃', down: '倒地' };

export async function createUnitView(ui) {
  const stage = makeScene('#c9c2b2', 5), { scene } = stage; ground(scene, 60, 60, 0, 0, '#b3a688');
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.8, 0.12, 40), new THREE.MeshStandardMaterial({ color: '#8f8468', roughness: 1 })); disc.position.y = -0.055; disc.receiveShadow = true; scene.add(disc);
  const rig = new Rig({ near: [3, 6], far: [11, 24], fov: 34, bounds: [-1, -1, 1, 1], target: [0, 1.05, 0], zoom: 0.45, yaw: 0.55 });
  const spec = { weapon: 'ring_sword', tier: 2, armor: 'heavy', armorTier: 2, faction: 'player' }; let unit = null, state = 'idle', loop = 0, token = 0, title = '';
  async function rebuild() { const my = ++token, u = await buildUnit(spec); if (my !== token) return u.dispose(); if (unit) { scene.remove(unit.object); unit.dispose(); } unit = u; scene.add(u.object); u.set(state === 'attack' ? 'idle' : state); loop = 0; if (ui.current === 'unit') draw(); }
  const seg = (key, items, cur) => `<div class="seg">${items.map(([v, t, c]) => `<button data-${key}="${v}" class="${String(v) === String(cur) ? 'on' : ''}" ${c ? `style="--c:${c}"` : ''}>${t}</button>`).join('')}</div>`;
  function draw() {
    const wt = weapons.types[spec.weapon], isFist = spec.weapon === 'fist';
    ui.panel.innerHTML = `<header style="--team:${palette.factions[spec.faction]}"><h2>${title || '士兵换装'}</h2><p>${enums.unitClasses[wt.class].name} · ${unit.triangles} 个三角形</p></header><div class="body">
      <h4>武器</h4>${seg('w', Object.entries(weapons.types).map(([k, v]) => [k, v.name]), spec.weapon)}
      ${isFist ? '' : `<h4>武器阶位</h4>${seg('wt', Object.entries(weapons.tiers).map(([k, v]) => [k, v.name, palette.tierTrim[k]]), spec.tier)}`}
      <h4>甲胄</h4>${seg('a', Object.entries(armors.types).map(([k, v]) => [k, v.name]), spec.armor)}
      ${spec.armor === 'none' ? '' : `<h4>甲胄阶位</h4>${seg('at', [1, 2, 3].map((k) => [k, armors.types[spec.armor].tiers[k].name, palette.tierTrim[k]]), spec.armorTier)}`}
      <h4>阵营</h4>${seg('f', Object.entries(enums.factions).map(([k, v]) => [k, v.name, palette.factions[k]]), spec.faction)}
      <h4>动作</h4>${seg('s', Object.entries(STATES), state)}
      <p class="muted">身体、骨架和动作全部共用；换装只是换零件，阶位只换颜色和少量附加件。</p></div>`; ui.panel.hidden = false;
  }
  ui.panel.addEventListener('click', (e) => { if (ui.current !== 'unit') return; const d = e.target.closest('button')?.dataset; if (!d || d.troop) return; if (d.s) { state = d.s; unit.set(state === 'attack' ? 'idle' : state); loop = 0; return draw(); } title = ''; if (d.w) { spec.weapon = d.w; if (d.w !== 'fist' && !spec.tier) spec.tier = 1; } if (d.wt) spec.tier = +d.wt; if (d.a) { spec.armor = d.a; spec.armorTier = d.a === 'none' ? 0 : spec.armorTier || 1; } if (d.at) spec.armorTier = +d.at; if (d.f) spec.faction = d.f; rebuild(); });
  await rebuild();
  return { scene, rig, hint: '拖动或 Q / E 旋转　滚轮拉近', orbit: true, enter: draw, setSpec(t) { Object.assign(spec, { weapon: t.weapon, tier: t.tier, armor: t.armor, armorTier: t.armorTier, faction: 'player' }); title = t.name; state = 'idle'; rebuild(); }, tick(dt) { stage.aim(rig.target); if (!unit) return; unit.tick(dt); if (state === 'attack' && (loop -= dt) <= 0) { unit.attack(); loop = 1.4; } } };
}

// 战场阵列：按 D26 §2 布阵，最终战规模 25 对 32，用来看辨识度和帧率
export async function createBattleView(ui) {
  const W = K['battle.width'], H = K['battle.height'], stage = makeScene('#c5cdc6', 32, [90, 180]), { scene } = stage;
  ground(scene, 400, 400, W / 2, H / 2, '#7f8c55'); ground(scene, W, H, W / 2, H / 2, '#8f9a60'); scene.children.at(-1).position.y = 0.01;
  const rig = new Rig({ near: [7, 20], far: [70, 55], fov: 38, bounds: [0, 0, W, H], target: [W / 2, 0.6, H / 2], zoom: 0.62 });
  for (const [id, n] of [['tree', 130], ['rock', 40]]) { const m = new THREE.InstancedMesh(await staticGeometry(id), staticMaterial, n), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0); for (let i = 0; i < n; i++) { const edge = Math.random() < 0.5, x = -30 + Math.random() * (W + 60), z = edge ? -3 - Math.random() * 28 : H + 3 + Math.random() * 28, k = 5 + Math.random() * 3; m.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), q.setFromAxisAngle(up, Math.random() * 6), new THREE.Vector3(k, k, k))); } m.castShadow = m.receiveShadow = true; m.frustumCulled = false; scene.add(m); }
  const order = Object.fromEntries(Object.entries(enums.unitClasses).map(([k, v]) => [k, v.deployOrder])), units = [];
  const mine = [['ring_sword', 8, 2, 'heavy', 1], ['ji', 4, 3, 'heavy', 2], ['spear', 3, 2, 'light', 2], ['bow', 4, 2, 'light', 1], ['crossbow', 3, 2, 'light', 3], ['lance', 3, 3, 'heavy', 3]].flatMap(([weapon, n, tier, armor, armorTier]) => Array.from({ length: n }, () => ({ weapon, tier, armor, armorTier, faction: 'player' })));
  const F = templates.templates.G_S2_FINAL, foe = [...F.rows.flatMap((r) => Array.from({ length: r.count }, () => r)), ...Array(4).fill(F.rows[0]), F.named].slice(0, 32).map((r) => ({ weapon: r.weapon, tier: r.tier ?? 0, armor: r.armor, armorTier: r.armorTier, faction: 'junshou' }));
  const place = async (list, side) => { list.sort((a, b) => order[weapons.types[a.weapon].class] - order[weapons.types[b.weapon].class]); const n = K['deploy.column_size']; await Promise.all(list.map(async (s, i) => { const col = Math.floor(i / n), inCol = Math.min(n, list.length - col * n), u = await buildUnit(s), x = W / 2 - 5.5 - col * K['deploy.column_gap'], z = H / 2 - ((i % n) - (inCol - 1) / 2) * K['deploy.spacing']; u.object.position.set(side ? W - x : x, 0, z); u.object.rotation.y = side ? -Math.PI / 2 : Math.PI / 2; u.wait = Math.random() * 2; u.tick(Math.random()); scene.add(u.object); units.push(u); })); };
  await Promise.all([place(mine, 0), place(foe, 1)]);
  let state = 'idle', frames = 0, time = 0, fps = 0;
  const draw = () => { ui.panel.innerHTML = `<header style="--team:${palette.factions.player}"><h2>战场阵列</h2><p>我方 25 人，敌方 32 人</p></header><div class="body"><h4>全体动作</h4><div class="seg">${Object.entries(STATES).map(([k, v]) => `<button data-all="${k}" class="${k === state ? 'on' : ''}">${v}</button>`).join('')}</div><p id="fps" class="muted"></p><p class="muted">这里只看画面：阵列按正式规则排开，为了同框把两军拉近了，不会真的交战。</p></div>`; ui.panel.hidden = false; };
  ui.panel.addEventListener('click', (e) => { const k = e.target.closest('[data-all]')?.dataset.all; if (!k || ui.current !== 'battle') return; state = k; units.forEach((u) => u.set(k === 'attack' ? 'idle' : k)); draw(); });
  return { scene, rig, hint: 'WASD 或拖动平移　Q / E 旋转　滚轮拉近看人物', enter: draw, tick(dt) { stage.aim(rig.target); for (const u of units) { u.tick(dt); if (state === 'attack' && (u.wait -= dt) <= 0) { u.attack(); u.wait = 1.2 + Math.random(); } } frames++; const now = performance.now(); if (now - time > 1000) { fps = (frames * 1000) / (now - time); frames = 0; time = now; const e = document.getElementById('fps'); if (e) e.textContent = `当前约 ${fps.toFixed(0)} 帧/秒`; } } };
}
