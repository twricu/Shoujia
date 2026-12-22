import * as THREE from 'three';
import tiles from '../../docs/tables/map_tiles.json';
import map from '../../docs/tables/map.json';
import enums from '../../docs/tables/enums.json';
import buildings from '../../docs/tables/buildings.json';
import economy from '../../docs/tables/economy.json';
import templates from '../../docs/tables/enemy_templates.json';
import weapons from '../../docs/tables/weapons.json';
import armors from '../../docs/tables/armors.json';
import recruit from '../../docs/tables/recruit.json';
import texts from '../../docs/tables/texts.json';
import { palette, staticGeometry, staticMaterial, staticMesh, buildUnit } from './kit.js';
import { makeScene, Rig, label, placeLabel } from './stage.js';

const SQ = Math.sqrt(3), at = (c, r) => new THREE.Vector3(SQ * (c + (r & 1) / 2), 0, 1.5 * r);
const byId = Object.fromEntries([...map.sites, ...map.waypoints].map((p) => [p.id, p])), posOf = (id) => at(byId[id].hex.col, byId[id].hex.row);
const tileAt = (c, r) => (c < 0 || r < 0 || c >= tiles.cols || r >= tiles.rows ? null : tiles.tiles[r * tiles.cols + c]);
const RES = enums.resources, cost = (o) => Object.entries(o ?? {}).map(([k, n]) => `${RES[k]} ${n}`).join('、');
const height = (t) => (t.kind === 'water' ? -0.16 : 0);
const rnd = (() => { let s = 7; return () => ((s = Math.imul(s, 48271) & 0x7fffffff) / 0x7fffffff); })();

// 样张的演示状态：开局 + 已经多占几块地、几名士兵
export const demo = {
  sites: Object.fromEntries(map.sites.map((s) => [s.id, { owner: s.owner, level: s.level, slots: s.kind === 'city' ? s.buildings.map((b) => ({ ...b })) : s.buildings.slice(0, 1).map((b) => ({ ...b })) }])),
  troops: [
    { name: '赵平', weapon: 'ring_sword', tier: 2, armor: 'light', armorTier: 1, realm: '淬体', rank: '伍长' }, { name: '周二', weapon: 'fist', tier: 0, armor: 'none', armorTier: 0, realm: '凡胎', rank: '士卒' },
    { name: '韩去疾', weapon: 'ji', tier: 2, armor: 'heavy', armorTier: 2, realm: '锻骨', rank: '屯长' }, { name: '陆朔', weapon: 'bow', tier: 1, armor: 'light', armorTier: 2, realm: '淬体', rank: '士卒' }, { name: '蒙骁', weapon: 'lance', tier: 3, armor: 'heavy', armorTier: 3, realm: '锻骨', rank: '军侯' },
  ],
};
for (const id of ['S03', 'S07']) demo.sites[id].owner = 'player';
demo.sites.S03.slots = [{ building: 'quarry', level: 1 }];

export async function createMap(ui) {
  const W = SQ * tiles.cols, H = 1.5 * tiles.rows, stage = makeScene('#b9cbd3', 34, [55, 120]), { scene } = stage;
  const rig = new Rig({ near: [9, 34], far: [52, 56], fov: 34, bounds: [2, 2, W - 2, H - 2], target: posOf('S01').add(new THREE.Vector3(5, 0, 0)).toArray(), zoom: 0.5 });
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), ONE = (s) => new THREE.Vector3(s, s, s);
  const instanced = async (id, tint, list, colors) => { const m = new THREE.InstancedMesh(await staticGeometry(id, tint), staticMaterial, list.length); list.forEach(([p, s, a], i) => { m.setMatrixAt(i, M.compose(p, Q.setFromAxisAngle(UP, a), ONE(s))); if (colors) m.setColorAt(i, colors[i]); }); m.castShadow = id !== 'tile'; m.receiveShadow = true; m.frustumCulled = false; scene.add(m); return m; };

  // 地块：区域 2 在第一阶段压暗；同类地块略有深浅变化
  const cols = tiles.tiles.map((t) => { const c = new THREE.Color(palette.tiles[t.kind]).multiplyScalar(0.94 + rnd() * 0.1); return t.region === 2 ? c.lerp(new THREE.Color('#8d959b'), 0.5) : c; });
  await instanced('tile', { ground: '#ffffff' }, tiles.tiles.map((t) => [at(t.col, t.row).setY(height(t)), 1, 0]), cols);
  const roadTiles = new Set(tiles.roads.flatMap((r) => r.tiles.map(String))), centers = new Set(Object.values(byId).map((p) => `${p.hex.col},${p.hex.row}`));
  const trees = [], rocks = [], hills = [], hillsFar = [];
  for (const t of tiles.tiles) {
    const k = `${t.col},${t.row}`, busy = centers.has(k), road = roadTiles.has(k), p = at(t.col, t.row), jitter = (r) => { const a = rnd() * 7, d = r * Math.sqrt(rnd()); return p.clone().add(new THREE.Vector3(Math.cos(a) * d, 0, Math.sin(a) * d)); };
    if (t.kind === 'forest') for (let i = 0; i < (busy ? 0 : road ? 3 : 8); i++) { const q = jitter(0.8); if (road && q.distanceTo(p) < 0.5) q.add(q.clone().sub(p).setLength(0.4)); trees.push([q, 0.85 + rnd() * 0.6, rnd() * 6]); }
    if (t.kind === 'plain' && !busy && !road && rnd() < 0.25) trees.push([jitter(0.7), 0.8 + rnd() * 0.4, rnd() * 6]);
    if (t.kind === 'hill' && !busy && !road) (t.region === 2 ? hillsFar : hills).push([p, 0.95 + rnd() * 0.3, Math.floor(rnd() * 6) * 1.047]);
    if (t.kind === 'pass' && !busy) for (let i = 0; i < 4; i++) { const q = jitter(0.75); if (!road || q.distanceTo(p) > 0.45) rocks.push([q, 0.9 + rnd() * 0.9, rnd() * 6]); }
  }
  await instanced('tree', {}, trees); await instanced('rock', {}, rocks); await instanced('hill', { ground: palette.tiles.hill }, hills); await instanced('hill', { ground: '#97958a' }, hillsFar);

  // 道路：沿格子中心的带子；过河的格子放桥
  const strip = (pts, w, y, color, opacity = 1) => { const v = []; for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], d = b.clone().sub(a).setY(0).normalize(), n = new THREE.Vector3(-d.z, 0, d.x).multiplyScalar(w / 2); const [p, q, r, s] = [a.clone().add(n), a.clone().sub(n), b.clone().sub(n), b.clone().add(n)]; for (const u of [p, r, q, p, s, r]) v.push(u.x, y, u.z); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 1, side: THREE.DoubleSide, transparent: opacity < 1, opacity, polygonOffset: true, polygonOffsetFactor: -1 })); m.receiveShadow = true; return m; };
  const smooth = (pts) => (pts.length < 3 ? pts : new THREE.CatmullRomCurve3(pts, false, 'centripetal').getPoints(pts.length * 6));
  const seen = new Set();
  for (const r of tiles.roads) {
    const pts = smooth(r.tiles.map(([c, w]) => at(c, w))); scene.add(strip(pts, 0.2, 0.012, byId[r.from].region === 2 || byId[r.to].region === 2 ? '#a79f90' : '#c9b78e'));
    r.tiles.forEach(([c, w], i) => { if (tileAt(c, w).kind !== 'water' || seen.has(`${c},${w}`)) return; seen.add(`${c},${w}`); staticMesh('bridge').then((b) => { b.position.copy(at(c, w)); const d = at(...r.tiles[Math.min(i + 1, r.tiles.length - 1)]).sub(at(...r.tiles[Math.max(i - 1, 0)])); b.rotation.y = Math.atan2(d.x, d.z); scene.add(b); }); });
  }

  // 辖地边界、城池和建筑
  const dyn = new THREE.Group(), select = new THREE.Group(); scene.add(dyn, select);
  const NB = (c, r) => (r & 1 ? [[c + 1, r], [c + 1, r + 1], [c, r + 1], [c - 1, r], [c, r - 1], [c + 1, r - 1]] : [[c + 1, r], [c, r + 1], [c - 1, r + 1], [c - 1, r], [c - 1, r - 1], [c, r - 1]]);
  const corner = (p, i, k) => p.clone().add(new THREE.Vector3(Math.cos(-Math.PI / 6 + (i * Math.PI) / 3) * k, 0, Math.sin(-Math.PI / 6 + (i * Math.PI) / 3) * k));
  const border = (id, w, y, color, op) => { const g = new THREE.Group(); for (const t of tiles.tiles) if (t.site === id) NB(t.col, t.row).forEach(([c, r], i) => { if (tileAt(c, r)?.site === id) return; const p = at(t.col, t.row); g.add(strip([corner(p, i, 0.94), corner(p, i + 1, 0.94)], w, y, color, op)); }); return g; };
  const yard = (id) => { const s = byId[id]; return NB(s.hex.col, s.hex.row).filter(([c, r]) => { const t = tileAt(c, r); return t && t.site === id && t.kind !== 'water'; }).sort((a, b) => roadTiles.has(String(a)) - roadTiles.has(String(b))); };
  async function refresh() {
    const add = []; 
    for (const s of map.sites) {
      const st = demo.sites[s.id], team = palette.factions[st.owner], p = posOf(s.id);
      add.push(border(s.id, 0.11, 0.03, team, s.region === 2 ? 0.55 : 1));
      if (s.kind === 'city') {
        const m = await staticMesh(`city_${st.level}`, { team }); m.scale.setScalar(1.2); m.position.copy(p); add.push(m);
        const y = yard(s.id); for (const [i, b] of st.slots.entries()) { const [c, r] = y[i % y.length], q = at(c, r), road = roadTiles.has(`${c},${r}`); const bm = await staticMesh(`b_${b.building}`, { team }); bm.scale.setScalar(1.25 + b.level * 0.18); bm.position.copy(q).add(road ? q.clone().sub(p).applyAxisAngle(UP, 1.57).setLength(0.5) : new THREE.Vector3()); add.push(bm); }
      } else if (s.kind === 'wonder') { const m = await staticMesh(`wonder_${s.id}`); m.position.copy(p); add.push(m); }
      else if (st.slots[0]) { const m = await staticMesh(`b_${st.slots[0].building}`, { team }); m.scale.setScalar(1 + st.slots[0].level * 0.12); m.position.copy(p); add.push(m); }
      else { const m = await staticMesh('camp', { team }); m.position.copy(p); m.scale.setScalar(s.garrison ? 1.1 : 0); add.push(m); }
    }
    dyn.clear(); dyn.add(...add);
  }
  await refresh();

  // 行军队伍、游寇：直接复用战斗人物，沿道路走
  const walkers = [];
  const walker = async (spec, stops, text, cls) => { const u = await buildUnit(spec), flag = await staticMesh('banner', { team: palette.factions[spec.faction], trim: '#d8c48a' }); flag.scale.setScalar(0.62); flag.position.set(-0.55, 0, -0.25); u.object.add(flag); u.object.scale.setScalar(0.62); u.set('move'); scene.add(u.object); const hexes = []; for (let i = 0; i < stops.length - 1; i++) { const r = tiles.roads.find((x) => (x.from === stops[i] && x.to === stops[i + 1]) || (x.to === stops[i] && x.from === stops[i + 1])); const l = r.from === stops[i] ? r.tiles : r.tiles.slice().reverse(); hexes.push(...(i ? l.slice(1) : l)); } const curve = new THREE.CatmullRomCurve3(hexes.map(([c, r]) => at(c, r)), false, 'centripetal'); scene.add(strip(curve.getPoints(80), 0.08, 0.035, palette.factions[spec.faction], 0.9)); walkers.push({ u, curve, len: curve.getLength(), d: 1.6, tag: label(text, cls) }); };
  await walker({ weapon: 'ring_sword', tier: 2, armor: 'light', armorTier: 2, faction: 'player' }, ['S01', 'W02', 'S06'], '行军 6 人<small>2 步后到【东岩岭】</small>', 'army');
  await walker({ weapon: 'spear', tier: 1, armor: 'none', faction: 'warlord_b' }, ['R1', 'W01', 'S05', 'S02', 'S01'], '游寇 5 人<small>4 回合后到【临山寨】</small>', 'raid');

  const tags = map.sites.map((s) => ({ s, e: label('', '') }));
  const retag = () => tags.forEach(({ s, e }) => { const st = demo.sites[s.id], n = s.garrison && st.owner !== 'player' ? templates.templates[s.garrison].total : s.id === 'S01' ? demo.troops.length : 0; e.className = `label site ${st.owner === 'player' ? 'own' : ''} ${s.region === 2 ? 'far' : ''}`; e.style.setProperty('--team', palette.factions[st.owner]); e.innerHTML = `${st.level ? `<i>T${st.level}</i>` : ''}${s.name}${n ? `<b>${n}</b>` : ''}`; }); retag();

  // ---------- 面板 ----------
  let cur = null, tab = '城建';
  const garrison = (s) => { const g = templates.templates[s.garrison]; if (!g) return '<p class="muted">没有守军，派兵到达即可占领</p>'; const row = (r, n) => `<li>${weapons.types[r.weapon].name}${r.tier ? `·${r.tier} 阶` : ''}·${armors.types[r.armor].tiers[r.armorTier].name} <b>×${n}</b></li>`; return `<h4>守军 ${g.total} 人</h4><ul>${g.rows.map((r) => row(r, r.count)).join('')}${g.named ? `<li class="named">首领 ${g.named.name}（${weapons.types[g.named.weapon].name}·${g.named.tier} 阶）</li>` : ''}</ul>`; };
  const slotHtml = (s, st, i, kind) => { const b = st.slots[i], pool = Object.entries(buildings.buildings).filter(([id, d]) => d.on === kind && !st.slots.some((x) => x?.building === id) && (kind === 'city' || d.byTerrain[s.terrain])); if (b) { const d = buildings.buildings[b.building], max = Math.min(d.maxLevel, kind === 'city' ? st.level : 3), prod = (kind === 'city' ? d.production : d.byTerrain[s.terrain])?.[b.level]; return `<div class="slot"><div><b>${d.name}</b> T${b.level}<small>${prod ? `每回合 ${cost(prod)}` : texts.buildings[b.building]}</small></div><button data-up="${s.id}:${i}" ${b.level >= max ? 'disabled title="已到上限，先升级城邑"' : `title="${cost(buildings.upgradeCost[b.level + 1])}"`}>升级</button></div>`; } return `<div class="slot empty"><small>${kind === 'city' ? '空槽' : enums.terrains[s.terrain]}，可建：</small><div class="opts">${pool.map(([id, d]) => `<button data-build="${s.id}:${id}" title="${texts.buildings[id]}">${d.name}<small>${cost(d.cost)}</small></button>`).join('')}</div></div>`; };
  const pages = {
    城建: (s, st) => Array.from({ length: economy.cities[st.level].slots }, (_, i) => slotHtml(s, st, i, 'city')).join('') + (st.level < 3 ? `<button class="wide" data-city="${s.id}">升级城邑为${enums.siteKinds.city.levelNames[st.level + 1]}<small>${cost(economy.cities[st.level + 1].upgradeCost)}，施工 ${economy.cities[st.level + 1].upgradeTurns} 回合</small></button>` : ''),
    城外: () => map.sites.filter((x) => x.kind === 'rural' && demo.sites[x.id].owner === 'player').map((x) => `<h4 data-go="${x.id}">${x.name} · ${enums.terrains[x.terrain]}</h4>${slotHtml(x, demo.sites[x.id], 0, 'rural')}`).join(''),
    招募: (s, st) => Array.from({ length: economy.cities[st.level].recruitCards }, (_, i) => { const c = [['石 坚', '铁匠', '刀卒', 49, 38, 45, 36, '健壮'], ['灌 婴齐', '猎户', '弓手', 37, 50, 41, 44, '敏捷'], ['樊 伯山', '戍卒', '戟士', 50, 36, 48, 35, '无']][i]; return `<div class="card"><b>${c[0].replace(' ', '')}</b> ${c[1]} · 擅长${c[2]}<small>气血 ${c[3]}　身法 ${c[4]}　胆魄 ${c[5]}　韬略 ${c[6]}　特质 ${c[7]}</small><button disabled>招募（${cost(recruit.byQuality[st.slots.find((x) => x.building === 'barracks')?.level ?? 0].cost)}）</button></div>`; }).join('') + '<p class="muted">每回合换新，不招就作废。样张里不能真的招募。</p>',
    驻军: (s) => (s.id !== 'S01' ? '<p class="muted">没有驻军</p>' : demo.troops.map((t, i) => `<div class="slot"><div><b>${t.name}</b> ${enums.unitClasses[weapons.types[t.weapon].class].name}<small>${weapons.types[t.weapon].name}${t.tier ? `（${weapons.tiers[t.tier].name}）` : ''} · ${armors.types[t.armor].tiers[t.armorTier].name} · ${t.realm} · ${t.rank}</small></div><button data-troop="${i}">看换装</button></div>`).join('')),
    锻造: () => `<table>${Object.entries(economy.forge.weapons).map(([id, f]) => `<tr><td>${weapons.types[id].name}</td>${[1, 2, 3].map((k) => `<td class="t${k}">${weapons.tiers[k].name}<small>${cost(f[k])}</small></td>`).join('')}</tr>`).join('')}</table>`,
  };
  function show(id) {
    cur = id; const s = byId[id], st = demo.sites[id], own = st.owner === 'player', team = palette.factions[st.owner];
    select.clear(); select.add(border(id, 0.2, 0.05, '#ffffff', 0.95));
    const head = `<header style="--team:${team}"><h2>${s.name}</h2><p>${s.kind === 'city' ? `城邑 · T${st.level} ${enums.siteKinds.city.levelNames[st.level]}` : s.kind === 'wonder' ? '奇观' : `乡野 · ${enums.terrains[s.terrain]}`} · ${enums.factions[st.owner].name}</p></header>`;
    let body; if (own && s.kind === 'city') body = `<div class="pages">${Object.keys(pages).map((k) => `<button data-page="${k}" class="${k === tab ? 'on' : ''}">${k}</button>`).join('')}</div>${pages[tab](s, st)}`; else if (own) body = slotHtml(s, st, 0, 'rural'); else body = garrison(s) + (s.kind === 'rural' ? `<p class="muted">${texts.terrains[s.terrain]}</p>` : '');
    ui.panel.innerHTML = head + `<div class="body">${body}</div>`; ui.panel.hidden = false;
  }
  ui.panel.addEventListener('click', async (e) => { const b = e.target.closest('[data-page],[data-build],[data-up],[data-city],[data-go],[data-troop]'); if (!b || !cur || ui.current !== 'map') return; const d = b.dataset; if (d.page) tab = d.page; if (d.go) return focus(d.go); if (d.troop) return ui.openUnit(demo.troops[d.troop]); if (d.build) { const [id, k] = d.build.split(':'); demo.sites[id].slots.push({ building: k, level: 1 }); } if (d.up) { const [id, i] = d.up.split(':'); demo.sites[id].slots[i].level++; } if (d.city) demo.sites[d.city].level++; show(cur); retag(); if (d.build || d.up || d.city) await refresh(); });
  const focus = (id) => { rig.goal.copy(posOf(id)).add(new THREE.Vector3(1.6 * (rig.dist ?? 20) / 20, 0, 0)); show(id); };
  const ray = new THREE.Raycaster(), plane = new THREE.Plane(UP, 0), hit = new THREE.Vector3();
  let drawn = 0;
  return {
    scene, rig, hint: '点城池或地块打开面板　WASD 或拖动平移　Q / E 旋转　滚轮缩放',
    enter() { show(cur ?? 'S01'); if (!drawn++) focus('S01'); },
    click(ndc) { ray.setFromCamera(ndc, rig.camera); if (!ray.ray.intersectPlane(plane, hit)) return; let best = null, bd = 1.1; const r0 = Math.round(hit.z / 1.5); for (let r = r0 - 1; r <= r0 + 1; r++) for (let c = Math.floor(hit.x / SQ) - 1; c <= hit.x / SQ + 1; c++) { const t = tileAt(c, r); if (!t) continue; const d = at(c, r).distanceTo(hit); if (d < bd) { bd = d; best = t; } } if (best?.site) show(best.site); },
    tick(dt) { stage.aim(rig.target); for (const w of walkers) { w.d = (w.d + dt * 0.45) % w.len; const t = w.d / w.len; w.u.object.position.copy(w.curve.getPointAt(t)); const dir = w.curve.getTangentAt(t); w.u.object.rotation.y = Math.atan2(dir.x, dir.z); w.u.tick(dt); placeLabel(w.tag, w.u.object.position.clone().setY(2.1), rig.camera); } for (const { s, e } of tags) placeLabel(e, posOf(s.id).setY(s.kind === 'city' ? 1.35 : 0.85), rig.camera, s.kind !== 'rural' || rig.dist < 44); },
  };
}
