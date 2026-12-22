// 核对 docs/tables：① 表内与表间一致性；② D42 键名与 constants.json 双向一致；
// ③ 用表中数据按 D42 公式重算 D44 中能静态计算的期望值。只由 Claude 使用。
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DOCS = join(dirname(fileURLToPath(import.meta.url)), '..', 'docs');
const T = (n) => JSON.parse(readFileSync(join(DOCS, 'tables', n), 'utf8'));
const K = T('constants.json'), WP = T('weapons.json'), AR = T('armors.json'), RL = T('realms.json');
const RK = T('ranks.json'), EC = T('economy.json'), RC = T('recruit.json'), MP = T('map.json'), BD = T('buildings.json');
const EN = T('enemy_templates.json'), UQ = T('uniques.json'), AF = T('affixes.json'), EM = T('enums.json');
const TR = T('traits.json'), OR = T('origins.json');
const d42 = readFileSync(join(DOCS, '42-数值表.md'), 'utf8');

let fail = 0, pass = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('FAIL', msg); } };
const eq = (id, got, want) => ok(Math.abs(got - want) <= 0.001, `${id}: got ${got}, want ${want}`);

// ---------- ① 一致性 ----------
const sites = Object.fromEntries(MP.sites.map((n) => [n.id, n]));
const pts = Object.fromEntries([...MP.sites, ...MP.waypoints].map((n) => [n.id, n]));
ok(MP.sites.length === 30 && MP.waypoints.length === 16, 'map = 30 sites + 16 waypoints');
ok(MP.waypoints.filter((w) => w.raidSpawn).map((w) => w.id).join() === 'R1,R2,R3,R4,R5', 'spawn points R1..R5');
for (const n of [...MP.sites, ...MP.waypoints]) {
  for (const a of n.adjacent) ok(pts[a]?.adjacent.includes(n.id), `edge ${n.id}-${a} symmetric`);
  ok(n.region === 1 || n.region === 2, `${n.id} region`);
}
for (const n of MP.sites) {
  ok(n.owner in EM.factions, `${n.id} owner`);
  ok(n.kind in EM.siteKinds, `${n.id} kind`);
  ok(n.garrison === null ? n.owner === 'player' || n.owner === 'neutral' : n.garrison in EN.templates, `${n.id} garrison`);
  ok(n.kind === 'city' ? [1, 2, 3].includes(n.level) && n.terrain === null : n.level === null, `${n.id} level`);
  ok(n.kind === 'rural' ? n.terrain in EM.terrains : n.terrain === null, `${n.id} terrain`);
  const cap = n.kind === 'city' ? EC.cities[n.level].slots : n.kind === 'rural' ? 1 : 0;
  ok(n.buildings.length <= cap, `${n.id} buildings fit slots`);
  ok(new Set(n.buildings.map((b) => b.building)).size === n.buildings.length, `${n.id} one of each building`);
  for (const b of n.buildings) {
    const def = BD.buildings[b.building];
    ok(def && def.on === n.kind, `${n.id} ${b.building} allowed on ${n.kind}`);
    ok(n.kind !== 'rural' || n.terrain in def.byTerrain, `${n.id} ${b.building} on ${n.terrain}`);
    ok(b.level <= def.maxLevel && (n.kind !== 'city' || b.level <= n.level), `${n.id} ${b.building} level`);
  }
}
const crossEdges = [...MP.sites, ...MP.waypoints].flatMap((n) => n.adjacent.filter((a) => pts[a].region !== n.region).map((a) => `${n.id}-${a}`));
ok(crossEdges.sort().join() === 'S10-W06,W06-S10', `only S10-W06 crosses regions (${crossEdges})`);
ok(MP.raidSpawnsByStage[1].every((r) => pts[r].region === 1), 'stage 1 spawns in region 1');
const uniqueIds = new Set(UQ.uniques.map((u) => u.id));
for (const [nid, r] of Object.entries(MP.firstCapture)) {
  ok(nid in sites, `firstCapture ${nid}`);
  for (const u of r.uniques ?? []) ok(uniqueIds.has(u), `unique ${u}`);
}
// 建筑表：可建地形与 D21 §8.2 一致；所有建筑和地形都有中文名
const terrainAllows = { plain: 'farm market', forest: 'farm lumber', hill: 'lumber mine quarry', river: 'farm market', pass: 'quarry' };
for (const [t, list] of Object.entries(terrainAllows)) {
  const got = Object.entries(BD.buildings).filter(([, b]) => b.on === 'rural' && t in b.byTerrain).map(([id]) => id).sort().join(' ');
  ok(got === list, `terrain ${t} allows ${got}`);
}
ok(Object.keys(BD.buildings).sort().join() === Object.keys(EM.buildings).sort().join(), 'buildings.json = enums.buildings');
ok(Object.keys(BD.buildings).length === 11, '11 buildings');
for (const t of Object.keys(EM.terrains)) ok(Object.values(BD.buildings).some((b) => b.byTerrain && t in b.byTerrain), `terrain ${t} has a building`);
// 六角格外观（D21 §1.3）
const MT = T('map_tiles.json');
const cubeOf = ([c, r]) => { const x = c - (r - (r & 1)) / 2; return [x, -x - r, r]; };
const hd = (a, b) => { const p = cubeOf(a), q = cubeOf(b); return Math.max(...p.map((v, i) => Math.abs(v - q[i]))); };
const allPts = [...MP.sites, ...MP.waypoints];
const hexs = Object.fromEntries(allPts.map((p) => [p.id, [p.hex.col, p.hex.row]]));
ok(MT.tiles.length === MT.cols * MT.rows && MT.tiles.every((t, i) => t.col === i % MT.cols && t.row === Math.floor(i / MT.cols)), 'tiles cover the grid in order');
ok(MT.tiles.every((t) => t.kind in EM.tileKinds && (t.site === null || t.site in sites)), 'tile kinds and sites valid');
const tileAt = ([c, r]) => MT.tiles[r * MT.cols + c];
for (let i = 0; i < allPts.length; i++) for (let j = i + 1; j < allPts.length; j++) ok(hd(hexs[allPts[i].id], hexs[allPts[j].id]) >= 2, `${allPts[i].id}-${allPts[j].id} at least 2 hexes apart`);
for (const n of MP.sites) {
  ok(tileAt(hexs[n.id]).site === n.id, `${n.id} owns its own tile`);
  ok((tileAt(hexs[n.id]).kind === 'city') === (n.kind === 'city'), `${n.id} tile kind`);
  ok(MT.tiles.filter((t) => t.site === n.id).length >= 3, `${n.id} has at least 3 tiles`);
  if (n.terrain === 'river') ok(MT.tiles.some((t) => t.kind === 'water' && hd([t.col, t.row], hexs[n.id]) === 1), `${n.id} river site touches water`);
}
const edgeSet = new Set(allPts.flatMap((p) => p.adjacent.map((a) => [p.id, a].sort().join('-'))));
ok(MT.roads.length === edgeSet.size && MT.roads.every((r) => edgeSet.has([r.from, r.to].sort().join('-'))), 'one road per adjacency');
const centerKeys = new Set(Object.values(hexs).map(String));
for (const r of MT.roads) {
  ok(String(r.tiles[0]) === String(hexs[r.from]) && String(r.tiles.at(-1)) === String(hexs[r.to]), `road ${r.from}-${r.to} endpoints`);
  ok(r.tiles.every((t, i) => i === 0 || hd(t, r.tiles[i - 1]) === 1), `road ${r.from}-${r.to} contiguous`);
  ok(r.tiles.slice(1, -1).every((t) => !centerKeys.has(String(t))), `road ${r.from}-${r.to} avoids other points`);
}
ok(Object.keys(EM.commands).join() === 'attack,hold' && !('controlModes' in EM), 'only attack and hold commands');
const affixIds = new Set(AF.affixes.map((a) => a.id));
for (const u of UQ.uniques) {
  ok(u.weaponType in WP.types && u.weaponType !== 'fist', `${u.id} weaponType`);
  ok(u.affixes.every((a) => affixIds.has(a)), `${u.id} affixes`);
  ok(MP.firstCapture[u.sourceSite]?.uniques?.includes(u.id), `${u.id} source`);
  ok(u.tier === 5 ? u.affixes.length === 0 : u.affixes.length === 2, `${u.id} affix count`);
}
for (const [id, t] of Object.entries(EN.templates)) {
  const sum = t.rows.reduce((s, r) => s + r.count, 0) + (t.named ? 1 : 0);
  ok(sum === t.total, `${id} total ${sum} vs ${t.total}`);
  for (const r of [...t.rows, ...(t.named ? [t.named] : [])]) {
    ok(r.weapon in WP.types, `${id} weapon ${r.weapon}`);
    ok(String(r.armorTier) in AR.types[r.armor].tiers, `${id} armor ${r.armor}${r.armorTier}`);
    ok(r.realm >= 1 && r.realm <= RL.realms.length, `${id} realm`);
  }
}
for (const w of Object.keys(WP.types)) ok(w === 'fist' ? !(w in EC.forge.weapons) : w in EC.forge.weapons, `forge ${w}`);
ok(RL.realms.length === 7 && RL.realms.every((r, i) => r.realm === i + 1), 'realms 1..7');
ok(RK.ranks.length === 7 && RK.ranks.every((r, i) => r.rank === i + 1), 'ranks 1..7');
const NM = T('names.json'), sn = new Set(NM.surnames), gn = new Set(NM.givenNames);
ok(NM.surnames.length >= 100 && sn.size === NM.surnames.length, 'surnames >= 100, unique');
ok(NM.givenNames.length === 100 && gn.size === 100, 'givenNames = 100, unique');
ok(NM.givenNames.every((g) => !sn.has(g)), 'no given name equals a surname');
for (const t of Object.values(RC.byQuality)) ok(t.potential.every((p) => p >= 1 && p <= RL.realms.length), 'potential in realm range');
// D42 §4 / §10 表格与 realms.json 一致；阈值符合 first_step × step_mult^(n−1)
const rowNums = (label) => d42.split('\n').find((l) => l.startsWith(label)).split('|').slice(2, -1).map((x) => Number(x.trim().replace('—', '0')));
ok(rowNums('| 倍率 | 1.00 | 1.15').join() === RL.realms.map((r) => r.mult).join(), 'D42 §4 realm mult = realms.json');
ok(rowNums('| 累计阈值').join() === RL.realms.map((r) => r.cultThreshold).join(), 'D42 §10 thresholds = realms.json');
ok(RL.realms.every((r, i) => i === 0 || r.cultThreshold - RL.realms[i - 1].cultThreshold === K['cult.first_step'] * K['cult.step_mult'] ** (i - 1)), 'thresholds follow step formula');
// D21 §11 模板里的境界与 enemy_templates.json 一致
const d21 = readFileSync(join(DOCS, '21-战略层与经济.md'), 'utf8');
// D21 §1 地图表与 map.json 一致
const cells = (re) => d21.split('\n').filter((l) => re.test(l)).map((l) => l.split('|').slice(1, -1).map((x) => x.trim()));
const siteRows = cells(/^\| S\d\d \|/);
ok(siteRows.length === MP.sites.length, `D21 site rows ${siteRows.length}`);
const bldText = (bs) => (bs.length ? bs.map((b) => `${b.building} T${b.level}`).join('、') : '—');
for (const [id, name, kind, ter, lv, owner, gar, bld, reg, adj, pos] of siteRows) {
  const n = sites[id];
  ok(n && n.name === name && n.kind === kind && n.owner === owner && (n.terrain ?? '—') === ter, `${id} D21 name/kind/owner/terrain`);
  ok(n && n.level === (lv === '—' ? null : Number(lv.slice(1))) && n.garrison === (gar === '—' ? null : gar), `${id} D21 level/garrison`);
  ok(n && bldText(n.buildings) === bld && String(n.region) === reg, `${id} D21 buildings/region`);
  ok(n && n.adjacent.join(' ') === adj && `(${n.pos.x}, ${n.pos.y})` === pos, `${id} D21 adjacency/pos`);
}
const wayRows = cells(/^\| [WR]\d+ \|/);
ok(wayRows.length === MP.waypoints.length, `D21 waypoint rows ${wayRows.length}`);
for (const [id, name, spawn, reg, adj, pos] of wayRows) {
  const w = pts[id];
  ok(w && w.name === name && (w.raidSpawn ? '是' : '—') === spawn && String(w.region) === reg, `${id} D21 name/spawn/region`);
  ok(w && w.adjacent.join(' ') === adj && `(${w.pos.x}, ${w.pos.y})` === pos, `${id} D21 adjacency/pos`);
}
for (const [id, t] of Object.entries(EN.templates)) {
  const line = d21.split('\n').find((l) => l.startsWith(`| ${id} |`));
  const docRealms = [...line.matchAll(/·(\d+) ×/g)].map((m) => Number(m[1])).join();
  ok(docRealms === [...t.rows, ...(t.named ? [t.named] : [])].map((r) => r.realm).join(), `${id} realms match D21`);
}
for (const x of [...TR.traits, ...OR.origins]) ok(Object.keys(x.mods).every((m) => ['vitality', 'agility', 'courage', 'intellect', 'loyalty'].includes(m)), `${x.id} mods`);
void sn;

// ---------- ② D42 键名 ↔ constants.json ----------
const tableKeys = new Set(['tier.atk_mult', 'realm.mult', 'cult.threshold']);
const keysInDoc = new Set([...d42.matchAll(/`([a-z]+\.[a-z_.]+)`/g)].map((m) => m[1]));
for (const k of keysInDoc) ok(k in K || tableKeys.has(k), `D42 key ${k} in constants.json`);
for (const k of Object.keys(K)) if (!k.startsWith('_')) ok(d42.includes('`' + k + '`'), `constants key ${k} in D42`);
for (const f of readdirSync(DOCS).filter((f) => /^(2\d|44|60)-.*\.md$/.test(f))) {
  const txt = readFileSync(join(DOCS, f), 'utf8');
  for (const m of txt.matchAll(/`([a-z]+\.[a-z_]+(?:\.[a-z_]+)?)`/g)) {
    const k = m[1].replace(/\.<.*$/, '');
    if (/\.(md|json)$/.test(k)) continue;
    ok(k in K || tableKeys.has(k) || Object.keys(K).some((x) => x.startsWith(k + '.')), `${f} key ${k} defined`);
  }
}

// ---------- ③ D42 公式 → D44 期望值 ----------
const W = WP.types, AFX = Object.fromEntries(AF.affixes.map((a) => [a.id, a.effect]));
const armorVal = (type = 'none', tier = 0) => AR.types[type].tiers[tier].armor;
const morale = (m) => (m >= K['morale.high_min'] ? 'high' : m >= K['morale.normal_min'] ? 'normal' : m >= 1 ? 'shaken' : 'routed');
const U = (o = {}) => ({ weapon: 'ring_sword', tier: 1, realm: 1, affinity: false, injury: 0, affixes: [], morale: 60,
  armor: 'none', armorTier: 0, agility: 50, vitality: 50, archerMelee: false, cavalry: false, ...o });
const fx = (u, key) => u.affixes.reduce((v, a) => v + (AFX[a][key] ?? 0), 0);   // 词条同类效果相加（DEC-020）
const RM = (r) => RL.realms.find((x) => x.realm === r).mult;
function atkValue(u) {
  const fist = u.weapon === 'fist' || u.archerMelee;
  const w = fist ? W.fist : W[u.weapon];
  return w.atk * (fist ? 1 : WP.tiers[u.tier].atkMult) * RM(u.realm)
    * (u.affinity && !fist ? K['affinity.match_mult'] : 1) * K['injury.mult'][u.injury] * (fist ? 1 : 1 + fx(u, 'atkPct'));
}
function damage(a, t, o = {}) {
  const fist = a.weapon === 'fist' || a.archerMelee;
  const w = fist ? W.fist : W[a.weapon];
  const ranged = w.ranged && !a.archerMelee;
  const pen = fist ? 0 : w.pen + fx(a, 'penAdd');
  const arm = armorVal(t.armor, t.armorTier) + (ranged && t.armor === 'heavy' ? K['armor.heavy_ranged_bonus'] : 0);
  const red = Math.min(Math.max((arm - pen) / 100, 0), K['armor.max_reduction']);
  let feature = 1;
  if (o.charge) feature = K['cav.charge_mult'];
  else if (o.brace) feature = K[`polearm.brace_mult.${a.weapon}`];
  else if (a.weapon === 'bow' && ranged && t.armor === 'none') feature = K['bow.unarmored_mult'];
  const ms = morale(a.morale), ts = morale(t.morale);
  return atkValue(a)
    * (ms === 'high' ? K['morale.high_atk_mult'] : ms === 'shaken' ? K['morale.shaken_atk_mult'] : 1)
    * feature
    * (ranged && t.weapon === 'ring_sword' && o.front ? K['blade.shield_ranged_mult'] : 1)
    * (ts === 'shaken' ? K['morale.shaken_taken_mult'] : 1)
    * (t.archerMelee ? K['archer.melee_taken_mult'] : 1) * (1 - red);
}
const maxHp = (u) => (K['hp.base'] + u.vitality * K['hp.per_vitality']) * RM(u.realm) * K['injury.mult'][u.injury] * (1 + fx(u, 'maxHpPct'));
const speed = (u) => (u.cavalry ? K['speed.cavalry'] : K['speed.infantry']) * (K['speed.agi_base'] + u.agility * K['speed.agi_per'])
  * (u.armor === 'heavy' ? K['armor.heavy_speed_mult'] : 1) * K['injury.mult'][u.injury] * (1 + fx(u, 'speedPct'));
const interval = (u) => W[u.weapon].interval * (K['interval.agi_base'] - u.agility * K['interval.agi_per'])
  * (u.armor === 'heavy' ? K['armor.heavy_interval_mult'] : 1) * (morale(u.morale) === 'high' ? K['morale.high_interval_mult'] : 1) * (1 + fx(u, 'intervalPct'));

eq('A01', damage(U(), U()), 10);
eq('A02', damage(U({ affinity: true }), U()), 11.5);
eq('A03', damage(U({ weapon: 'bow' }), U()), 9.1);
eq('A04', damage(U({ weapon: 'bow' }), U({ armor: 'light', armorTier: 1 })), 5.95);
eq('A05', damage(U({ weapon: 'bow' }), U({ armor: 'heavy', armorTier: 1 })), 3.5);
eq('A06', damage(U({ weapon: 'crossbow' }), U({ armor: 'heavy', armorTier: 1 })), 12.75);
eq('A07', damage(U({ weapon: 'bow' }), U(), { front: true }), 3.64);
eq('A08', damage(U({ weapon: 'bow' }), U()), 9.1);
eq('A09', damage(U({ weapon: 'ji' }), U({ armor: 'heavy', armorTier: 1 })), 11.4);
eq('A10', damage(U({ tier: 2, realm: 3, affinity: true }), U({ armor: 'light', armorTier: 2 })), 16.494);
eq('A11', damage(U({ weapon: 'lance' }), U(), { charge: true }), 19.8);
eq('A12', damage(U({ weapon: 'spear' }), U({ weapon: 'lance', armor: 'light', armorTier: 1 }), { brace: true }), 12.15);
eq('A13', damage(U({ weapon: 'ji' }), U({ weapon: 'lance', armor: 'heavy', armorTier: 1 }), { brace: true }), 22.8);
eq('A14', damage(U({ injury: 2 }), U()), 7.5);
eq('A15', damage(U({ morale: 85 }), U()), 11);
eq('A16', damage(U({ morale: 20 }), U({ morale: 20 })), 9.6);
eq('A17a', damage(U({ weapon: 'bow', archerMelee: true }), U()), 4);
eq('A17b', damage(U(), U({ weapon: 'bow', archerMelee: true })), 12);
eq('A18', damage(U({ tier: 3, affixes: ['sharp'] }), U()), 16.5);
eq('A19', damage(U({ weapon: 'crossbow', tier: 3, affixes: ['piercing'] }), U({ armor: 'heavy', armorTier: 2 })), 19.125);
eq('A20', damage(U({ weapon: 'fist' }), U({ armor: 'heavy', armorTier: 2 })), 2.4);
eq('B08', Math.max(0, 20 + K['morale.hp50'] + K['morale.hp25']), 0);
for (const k of ['laststand.courage_min', 'laststand.duration', 'laststand.damage_mult']) ok(!(k in K), `K2 removed key ${k}`);
eq('A25', damage(U(), U({ armor: 'heavy', armorTier: 3 })), 5.7);
eq('A26', damage(U({ affixes: ['sharp', 'sharp'] }), U()), 12);
eq('A22a', maxHp(U()), 100); eq('A22b', maxHp(U({ realm: 3 })), 135);
eq('A22c', maxHp(U({ injury: 3 })), 60); eq('A22d', maxHp(U({ affixes: ['tough'] })), 110);
eq('A23a', speed(U()), 3); eq('A23b', speed(U({ agility: 100 })), 3.6);
eq('A23c', speed(U({ cavalry: true, armor: 'heavy', armorTier: 1 })), 5.4);
eq('A24a', interval(U()), 1.2); eq('A24b', interval(U({ agility: 100 })), 0.96);
eq('A24c', interval(U({ armor: 'heavy', armorTier: 1, morale: 85 })), 1.188);

const initMorale = (courage, rank, hungry) => Math.min(Math.max(K['morale.init_base'] + courage * K['morale.init_per_courage']
  + (rank - 1) * K['morale.rank_bonus'] + (hungry ? K['morale.hungry_penalty'] : 0), 1), 100);
eq('B01', initMorale(60, 1, false), 70);
eq('B02a', initMorale(60, 3, false), 76); eq('B02b', initMorale(60, 3, true), 61);
eq('B03', initMorale(100, 5, false), 100);
ok(['high', 'normal', 'normal', 'shaken', 'shaken', 'routed'].join() === [80, 79, 35, 34, 1, 0].map(morale).join(), 'B04');
eq('B05', 70 + K['morale.hp50'] + K['morale.hp25'], 45);
eq('B12', 2.0 * K['morale.archer_melee_per_sec'], -4);
const d44 = readFileSync(join(DOCS, '44-规则验收用例.md'), 'utf8');
eq('C03', Number(d44.match(/\| C03 \| 到达 (\d+) 秒/)?.[1]), K['battle.time_limit']);
eq('B14a', initMorale(60, 3, false), 76); eq('B14b', initMorale(60, 1, false), 70);
for (const k of ['morale.on_named_kill', 'morale.enemy_routed_near', 'morale.ally_downed_near', 'morale.rout_spread', 'morale.radius_near', 'morale.radius_rout']) ok(!(k in K), `B10 removed key ${k}`);

const deployY = (i, n) => K['battle.height'] / 2 + (i - (n - 1) / 2) * K['deploy.spacing'];
eq('C11a', deployY(0, 8), 19.75); eq('C11b', deployY(7, 8), 30.25);
eq('C11c', deployY(0, 2), 24.25); eq('C11d', K['deploy.first_column_x'] - K['deploy.column_gap'], 12);
eq('C12', K['battle.width'] - K['deploy.first_column_x'] + K['deploy.column_gap'], 68);
ok(K['ai.defender_aggro_radius'] === 15, 'C10');
ok(Math.round(1.95 * K['battle.tick_hz']) < K['cav.charge_time'] * K['battle.tick_hz'], 'C09');

const surviveP = (vit, wasHeavy) => Math.min(K['post.survive_base'] + vit * K['post.survive_per_vitality'], K['post.survive_max']) * (wasHeavy ? K['post.survive_heavy_mult'] : 1);
eq('D01', surviveP(50), 0.65); eq('D02', surviveP(50, true), 0.325); eq('D03', surviveP(100), 0.95);
const cult = (kills, win, intel) => (K['cult.base'] + kills * K['cult.per_kill']) * (win ? K['cult.win_mult'] : 1) * (1 + intel / K['cult.intellect_div']);
eq('D05', cult(3, true, 50), 20.625); eq('D06', cult(0, false, 0), 5);
const realmOf = (c, pot) => Math.min(RL.realms.filter((r) => c >= r.cultThreshold).length, pot);
const destinies = (from, to) => to - from;   // 每次破境都触发
eq('D07', realmOf(14 + 2, 3), 2); eq('D07n', destinies(1, realmOf(16, 3)), 1);
eq('D08', realmOf(100, 7), 3); eq('D08n', destinies(1, realmOf(100, 7)), 2);
eq('D09', realmOf(200, 2), 2);
eq('D10', realmOf(465, 4), 4); eq('D10n', destinies(3, realmOf(465, 4)), 1); eq('D10b', realmOf(464, 4), 3);
eq('D11', 2 * K['merit.per_kill'] + K['merit.named_kill'] + K['merit.win'], 8);
const prestige = (mine, theirs, named) => K['prestige.win'] + (theirs >= mine * K['prestige.outnumber_ratio'] ? K['prestige.outnumber'] : 0) + named * K['prestige.named_kill'];
eq('D12a', prestige(10, 15, 1), 11); eq('D12b', prestige(10, 14, 0), 3);
const rk = (r) => RK.ranks.find((x) => x.rank === r);
eq('D13', rk(2).meritReq, 5); eq('D13b', 3 - rk(2).prestigeCost, 0);
eq('D14', rk(4).cap, 2);

// D42 §12 表格与 economy.json / buildings.json / recruit.json 一致
const RES = { 粮草: 'grain', 刀布: 'coin', 兵铁: 'iron', 木材: 'wood', 石材: 'stone' };
const parseCost = (txt) => Object.fromEntries(txt.split('、').map((p) => p.trim().split(' ')).filter((p) => p.length === 2).map(([r, n]) => [RES[r], Number(n)]));
const sameObj = (a, b) => JSON.stringify(Object.entries(a ?? {}).sort()) === JSON.stringify(Object.entries(b ?? {}).sort());
const d42rows = (re) => d42.split('\n').filter((l) => re.test(l)).map((l) => l.split('|').slice(1, -1).map((x) => x.trim()));
ok(d42rows(/^\| T[123] (聚落|县邑|重镇) \|/).length === 3, 'D42 §12.1 three city rows');
ok(d42rows(/^\| [0-3]（?[^|]*\| \[\d+, \d+\] \|/).length === 4, 'D42 §13 four quality rows');
for (const [lvName, slots, cards, prod, cost, turns] of d42rows(/^\| T[123] (聚落|县邑|重镇) \|/)) {
  const c = EC.cities[lvName[1]];
  ok(c.slots === Number(slots) && c.recruitCards === Number(cards) && sameObj(c.production, parseCost(prod)), `D42 §12.1 ${lvName}`);
  ok(cost === '—' ? c.upgradeCost === null : sameObj(c.upgradeCost, parseCost(cost)) && c.upgradeTurns === Number(turns), `D42 §12.1 ${lvName} upgrade`);
}
const terrOrder = ['plain', 'forest', 'hill', 'river', 'pass'];
const ruralRows = d42rows(/^\| .+ `(farm|lumber|mine|quarry|market)`（/);
ok(ruralRows.length === 5, 'D42 §12.2 five rural rows');
for (const row of ruralRows) {
  const id = row[0].match(/`(\w+)`/)[1], def = BD.buildings[id];
  terrOrder.forEach((t, k) => {
    const cell = row[k + 1];
    const want = cell === '—' ? undefined : cell.split(' / ').map(Number).join();
    const got = def.byTerrain[t] ? [1, 2, 3].map((l) => Object.values(def.byTerrain[t][l])[0]).join() : undefined;
    ok(want === got, `D42 §12.2 ${id} ${t}: ${got} vs ${want}`);
  });
}
const nameToId = Object.fromEntries(Object.entries(EM.buildings).map(([id, n]) => [n, id]));
const costRows = d42rows(/^\| (屯田|伐木场|铁坑|采石场|乡市|军营|锻坊|市署|官仓|医馆|坞壁) \| [^`]*$/);
ok(costRows.length === 11, `D42 §12.5 cost rows ${costRows.length}`);
for (const [n, cost] of costRows) ok(sameObj(BD.buildings[nameToId[n]].cost, parseCost(cost)), `D42 §12.5 ${n} cost`);
ok(sameObj(BD.upgradeCost[2], { wood: 10, stone: 10 }) && sameObj(BD.upgradeCost[3], { wood: 25, stone: 25 }), 'building upgrade cost');
const [, rb, r2, r3] = d42rows(/^\| 乡野建筑 \|/)[0], [, cb, c2, c3] = d42rows(/^\| 城邑建筑 \|/)[0];
ok([rb, r2, r3].join() === [BD.buildTurns.rural.build, BD.buildTurns.rural[2], BD.buildTurns.rural[3]].join(), 'rural build turns');
ok([cb, c2, c3].join() === [BD.buildTurns.city.build, BD.buildTurns.city[2], BD.buildTurns.city[3]].join(), 'city build turns');
const forgeName = { 环首刀: ['weapons', 'ring_sword'], 长矛: ['weapons', 'spear'], 战戟: ['weapons', 'ji'], 战弓: ['weapons', 'bow'], 劲弩: ['weapons', 'crossbow'], 骑槊: ['weapons', 'lance'], 轻甲: ['armors', 'light'], 重甲: ['armors', 'heavy'] };
const parseForge = (cell) => Object.fromEntries(cell.split(' + ').map((p) => (/c$/.test(p) ? ['coin', Number(p.slice(0, -1))] : /w$/.test(p) ? ['wood', Number(p.slice(0, -1))] : ['iron', Number(p)])));
const forgeRows = d42rows(/^\| (环首刀|长矛|战戟|战弓|劲弩|骑槊|轻甲|重甲) \| \d/);
ok(forgeRows.length === 8, 'D42 §12.7 forge rows');
for (const [n, ...cellsF] of forgeRows) cellsF.forEach((cell, k) => ok(sameObj(EC.forge[forgeName[n][0]][forgeName[n][1]][k + 1], parseForge(cell)), `D42 §12.7 ${n} ${k + 1}`));
for (const [q, range, pot, tc, cost] of d42rows(/^\| [0-3]（?[^|]*\| \[\d+, \d+\] \|/)) {
  const r = RC.byQuality[q[0]];
  ok(`[${r.attrMin}, ${r.attrMax}]` === range && `{${r.potential.join(', ')}}` === pot && String(r.traitChance) === tc.replace('1.0', '1') && sameObj(r.cost, parseCost(cost)), `D42 §13 quality ${q[0]}`);
}
ok(Object.keys(RC.byQuality).join() === '0,1,2,3', 'recruit quality 0..3');

// 产出、招募
const rural = (b, t, l) => BD.buildings[b].byTerrain[t][l];
eq('E01g', rural('farm', 'plain', 1).grain - 5 * K['upkeep.grain_per_soldier'], 4);
eq('E01c', EC.cities[1].production.coin - 5 * rk(1).salary, 2);
eq('E01w', EC.cities[1].production.wood, 1);
ok(sameObj(Object.keys(EM.attributes), ['vitality', 'agility', 'courage', 'loyalty', 'intellect']), 'attribute names');
eq('E01i', BD.buildings.forge.production[1].iron, 1);
ok(sameObj(MP.sites.find((x) => x.id === 'S01').buildings[0], { building: 'forge', level: 1 }) && sameObj(MP.sites.find((x) => x.id === 'S02').buildings[0], { building: 'farm', level: 1 }), 'E01 start buildings');
ok(EC.start.roster.siteId === 'S01' && sites.S01.owner === 'player' && sites.S02.owner === 'player', 'start sites');
ok(MP.sites.filter((x) => x.owner === 'player').map((x) => x.id).join() === 'S01,S02', 'only S01 S02 owned at start');
ok(!JSON.stringify([EM.resources, EC, RC]).includes('manpower'), 'no manpower anywhere');
eq('E03a', RC.byQuality[0].cost.coin, 2); eq('E03b', RC.byQuality[2].cost.coin, 6);
eq('E16', EC.cities[2].recruitCards, 2); eq('E17', EC.cities[1].recruitCards, 1);
eq('E18w', rural('lumber', 'forest', 1).wood, 6); eq('E18s', rural('quarry', 'hill', 1).stone, 6);
for (const r of Object.keys(EM.resources)) ok(r in EC.start.resources, `start resource ${r}`);
// 锻造
eq('E04', EC.forge.weapons.ji[2].iron, 10);
eq('E05i', EC.forge.weapons.lance[1].iron, 8); eq('E05c', EC.forge.weapons.lance[1].coin, 6); eq('E05w', EC.forge.weapons.lance[1].wood, 1);
eq('E06', Math.floor(EC.forge.weapons.ring_sword[2].iron * K['smelt.iron_return']), 4);
eq('E15i', EC.forge.armors.heavy[3].iron, 30); eq('E15c', EC.forge.armors.heavy[3].coin, 40);
ok(!('requiresMineLevel' in EC.forge), 'forge gate is forge building, not mine');
const e07 = 25 + K['loyalty.hungry'] + (3 - 1 >= K['loyalty.mismatch_gap'] ? K['loyalty.mismatch'] : 0);   // 境界 3、军职 1
eq('E07', e07, 17); ok(e07 < K['loyalty.leave_below'], 'E07 leaves');
// 建造与施工
eq('E19w', 10 - BD.upgradeCost[2].wood, 0); eq('E19s', 10 - BD.upgradeCost[2].stone, 0); ok(!('coin' in BD.upgradeCost[2]), 'E19 no coin');
ok(9 < BD.upgradeCost[2].wood, 'E19 reject'); eq('E19t', BD.buildTurns.rural[2], 1); eq('E19p', rural('farm', 'plain', 2).grain, 15);
eq('E23w', BD.buildings.barracks.cost.wood, 8); eq('E23s', BD.buildings.barracks.cost.stone, 4); eq('E23t', BD.buildTurns.city.build, 1);
eq('E25a', Math.floor((BD.buildings.office.cost.wood + BD.upgradeCost[2].wood) / K['build.demolish_refund_div']), 6);
eq('E25b', Math.floor((BD.buildings.office.cost.stone + BD.upgradeCost[2].stone) / K['build.demolish_refund_div']), 4);
eq('E26', BD.buildings.infirmary.maxLevel, 2);
ok(sameObj(EC.cities[2].upgradeCost, { wood: 20, stone: 20, grain: 20 }) && EC.cities[2].upgradeTurns === 2, 'E27 cost/turns');
ok(EC.cities[2].slots === 3 && EC.cities[2].recruitCards === 2 && EC.cities[2].production.coin === 3, 'E27 result');
ok(!('pass' in BD.buildings.farm.byTerrain) && 'hill' in BD.buildings.mine.byTerrain, 'E28');
// 调动与进攻：路线规则（D21 §2）
function route(from, to, passable) {
  const dist = { [to]: 0 }, q = [to];
  while (q.length) {
    const u = q.shift();
    for (const v of pts[u].adjacent) if (!(v in dist) && (v === from || passable(v))) { dist[v] = dist[u] + 1; if (v !== from) q.push(v); }
  }
  if (!(from in dist)) return null;
  const path = [from];
  for (let cur = from; cur !== to;) { cur = pts[cur].adjacent.filter((v) => dist[v] === dist[cur] - 1 && (v === to || passable(v))).sort()[0]; path.push(cur); }
  return path;
}
const playerPass = (own, stage = 1) => (id) => (stage === 2 || pts[id].region === 1) && (!sites[id] || own.includes(id) || !sites[id].garrison);
ok(route('S01', 'S10', playerPass(['S01', 'S02'])) === null, 'E30 no route at start');
ok(route('S01', 'S10', playerPass(['S01', 'S02', 'S06', 'S09']))?.join(' ') === 'S01 W02 S06 W05 S10', 'E31 route');
ok(route('S01', 'S06', playerPass(['S01', 'S02']))?.join(' ') === 'S01 W02 S06', 'E33 route via W02');
ok(route('S02', 'S06', playerPass(['S01', 'S02']))?.length === 3 && route('S01', 'S06', playerPass(['S01', 'S02']))?.length === 3, 'E32 both 2 steps');
ok(sites.S03.garrison === null && sites.S03.owner === 'neutral' && sites.S01.adjacent.includes('S03'), 'E36 S03 empty neutral next to S01');
ok(sites.S06.kind === 'rural' && sites.S06.terrain === 'hill' && sites.S06.buildings.length === 0, 'E34 S06 empty hill');
ok(MP.firstCapture.S10.enterStage === 2 && sites.S10.level === 2 && bldText(sites.S10.buildings) === 'forge T1、barracks T1', 'E12');
const growth = (turn) => Math.min(Math.floor((turn - 1) / K['enemy.growth_every']), K['enemy.growth_cap']);
eq('E11a', growth(9), 2); eq('E11b', growth(25), 4);
// 疲劳
const walk = (f, steps, n) => { for (let i = 0; i < n; i++) { steps++; if (steps >= K['fatigue.steps_per_level']) { f = Math.min(f + 1, K['fatigue.max']); steps = 0; } } return [f, steps]; };
const rest = ([f]) => [Math.max(f - 1, 0), 0];
eq('E37a', walk(0, 0, 10)[0], 2); eq('E37b', rest(walk(0, 0, 10))[0], 1);
const e38 = walk(...rest(walk(2, 0, 4)), 5);
eq('E38a', walk(2, 0, 4)[0], 2); eq('E38b', rest(walk(2, 0, 4))[0], 1); eq('E38c', e38[0], 2); eq('E38d', walk(3, 0, 5)[0], 3);
eq('A27', damage(U(), U()) * K['fatigue.atk_mult'], 8.5);
eq('B15a', initMorale(60, 1, false) + K['fatigue.morale_penalty'], 55); eq('B15b', initMorale(60, 1, false), 70);
// 游寇
const raidAt = (turn) => turn % K['enemy.raid_every'] === 0;
ok(!raidAt(4) && raidAt(6) && raidAt(12) && K['enemy.raid_count_stage1'] === 1, 'E14 raid turns');
const RD1 = EN.templates[EN.raidByStage[1]], RD2 = EN.templates[EN.raidByStage[2]];
ok(EN.raidByStage[1] === 'G_RAID_S1' && EN.raidByStage[2] === 'G_RAID_S2' && RD1 && RD2, 'raid templates exist');
ok(!RD1.named && !RD2.named, 'raiders have no named leader');
ok(MP.sites.every((n) => !Object.values(EN.raidByStage).includes(n.garrison)), 'raid templates not used as initial garrison');
eq('E20', RD1.total + growth(10), 7);
ok(RD1.rows[0].weapon === 'ring_sword' && RD1.rows[0].tier === 1 && RD1.rows[0].armor === 'none', 'E20 growth unit');
const any = () => true;
const spawnDist = (stage, target) => MP.raidSpawnsByStage[stage].map((r) => [r, route(r, target, any).length - 1]);
ok(spawnDist(1, 'S01').map(([r, d]) => `${r}:${d}`).join() === 'R1:4,R2:4', 'E39 both spawns 4 steps');
ok(route('R1', 'S01', any).join(' ') === 'R1 W01 S05 S02 S01' && route('R2', 'S01', any).join(' ') === 'R2 W04 S04 S03 S01', 'E39 routes');
ok(route('R2', 'S01', any).includes('S03'), 'E40 S03 on the R2 route');
// 每座城邑离最近出没点 2~4 步（第二阶段，玩家能占的城邑）
for (const c of MP.sites.filter((x) => x.kind === 'city' && x.id !== 'S30')) {
  const best = Math.min(...spawnDist(c.region === 1 ? 1 : 2, c.id).map(([, d]) => d));
  ok(best >= 3 && best <= 4, `${c.id} nearest spawn ${best} steps`);
}
eq('E43n', 2 * K['wall.militia_per_level'], 4);
eq('E45a', Math.max(3 - 1 - 2 * K['infirmary.heal_per_level'], 0), 0);
ok(sites.S12.adjacent.includes('S10'), 'E21 S12 next to S10');
ok(Object.values(EM.factions).every((f) => !('aggressive' in f)), 'E21 no faction attacks');
for (const k of ['enemy.attack_chance', 'enemy.attack_chance_overtime', 'enemy.overtime_turn_stage1', 'enemy.overtime_turn_stage2']) ok(!(k in K), `E21 removed key ${k}`);

// ---------- ④ 第二轮内容（D40 §13、D41、DEC-041~043）与 F 组 ----------
const weaponIds = Object.keys(W).filter((w) => w !== 'fist');
ok(AF.affixes.length <= 8, 'affixes <= 8');
for (const a of AF.affixes) ok(a.weaponTypes.length > 0 && a.weaponTypes.every((w) => weaponIds.includes(w)), `${a.id} weaponTypes`);
for (const u of UQ.uniques) for (const a of u.affixes) ok(AF.affixes.find((x) => x.id === a).weaponTypes.includes(u.weaponType), `${u.id} affix ${a} allowed on ${u.weaponType}`);
for (const u of UQ.uniques) ok(u.tier === 5 ? u.mechanic && u.mechanic.id && u.mechanic.name : u.mechanic === null, `${u.id} mechanic`);
const positives = TR.traits.filter((t) => t.positive);
ok(TR.traits.length >= 12 && TR.traits.length <= 16, `traits 12..16 (${TR.traits.length})`);
ok(positives.length >= 3 && TR.traits.every((t) => typeof t.positive === 'boolean' && t.desc), 'traits polarity and desc');
ok(TR.traits.every((t) => Object.values(t.mods).every((v) => (v > 0) === t.positive)), 'positive traits only add, negative only subtract');
ok(OR.origins.length >= 4 && OR.origins.length <= 6 && OR.origins.every((o) => Object.values(o.mods).reduce((x, y) => x + y, 0) <= 5), 'origins 4..6, total <= 5');
const allNames = [...TR.traits, ...OR.origins, ...AF.affixes].map((x) => x.name);
ok(new Set(allNames).size === allNames.length, 'trait/origin/affix names unique');
// D40 §13 表格与 json 一致
const ATTR = { 气血: 'vitality', 身法: 'agility', 胆魄: 'courage', 韬略: 'intellect', 忠义: 'loyalty' };
const parseMods = (txt) => (txt === '无' ? {} : Object.fromEntries(txt.split('、').map((p) => { const m = p.match(/^(\S+) ([+−-])(\d+)$/); return [ATTR[m[1]], (m[2] === '+' ? 1 : -1) * Number(m[3])]; })));
const d40 = readFileSync(join(DOCS, '40-数据字典.md'), 'utf8');
const d40rows = (ids) => d40.split('\n').filter((l) => ids.some((id) => l.startsWith(`| \`${id}\` |`))).map((l) => l.split('|').slice(1, -1).map((x) => x.trim()));
const orRows = d40rows(OR.origins.map((o) => o.id));
ok(orRows.length === OR.origins.length, 'D40 §13 origin rows');
for (const [id, name, eff] of orRows) { const o = OR.origins.find((x) => `\`${x.id}\`` === id); ok(o.name === name && sameObj(o.mods, parseMods(eff)), `D40 origin ${id}`); }
const trRows = d40rows(TR.traits.map((t) => t.id));
ok(trRows.length === TR.traits.length, 'D40 §13 trait rows');
for (const [id, name, pol, eff] of trRows) { const t = TR.traits.find((x) => `\`${x.id}\`` === id); ok(t.name === name && (pol === '正面') === t.positive && sameObj(t.mods, parseMods(eff)), `D40 trait ${id}`); }
const wName = Object.fromEntries(weaponIds.map((w) => [W[w].name, w]));
const afRows = d40rows(AF.affixes.map((a) => a.id));
ok(afRows.length === AF.affixes.length, 'D40 §13 affix rows');
for (const [id, name, , types] of afRows) {
  const a = AF.affixes.find((x) => `\`${x.id}\`` === id);
  const want = types === '全部 6 种' ? weaponIds : types.split('、').map((n) => wName[n]);
  ok(a.name === name && want.slice().sort().join() === a.weaponTypes.slice().sort().join(), `D40 affix ${id}`);
}
ok(AFX.gale.speedPct === 0.08 && AFX.reach.rangePct === 0.1 && AFX.valor.moraleAdd === 5, 'new affix values (D42 §2)');
// D41 与 texts.json、模板、D21 一致
const d41 = readFileSync(join(DOCS, '41-内容名录.md'), 'utf8');
const TX = T('texts.json');
for (const k of ['opening', 'stage2', 'victory']) ok(d41.includes(TX.cutscenes[k]) && TX.cutscenes[k].length <= 150, `cutscene ${k} in D41, <= 150 chars`);
ok(Object.keys(TX.buildings).sort().join() === Object.keys(BD.buildings).sort().join(), 'texts.buildings covers all');
ok(Object.keys(TX.terrains).sort().join() === Object.keys(EM.terrains).sort().join(), 'texts.terrains covers all');
ok(Object.keys(TX.uniques).sort().join() === UQ.uniques.map((u) => u.id).sort().join(), 'texts.uniques covers all');
for (const [k, v] of [...Object.entries(TX.buildings), ...Object.entries(TX.terrains), ...Object.entries(TX.realms)]) ok(d41.includes(v), `D41 has text ${k}`);
const namedTpl = Object.entries(EN.templates).filter(([, t]) => t.named);
ok(namedTpl.map(([id]) => id).sort().join() === Object.keys(TX.leaders).sort().join(), 'texts.leaders = named templates');
for (const [id, t] of namedTpl) {
  ok(d41.includes(`| ${t.named.name} |`) && d41.includes(`\`${id}\``) && d41.includes(TX.leaders[id]), `D41 leader ${t.named.name}`);
  ok(d21.includes(`| ${t.named.name}：`), `D21 §11 leader ${t.named.name}`);
}
for (const u of UQ.uniques) ok(d41.includes(`| ${u.name} |`) && d41.includes(TX.uniques[u.id].look), `D41 unique ${u.name}`);
ok(Object.entries(EM.factions).every(([id, f]) => d41.includes(`| ${f.name} | \`${id}\` |`)), 'D41 factions = enums');
ok(EM.unitClasses.unarmed.name === '乡丁' && W.fist.name === '农锄' && rk(1).name === '士卒', 'DEC-041 names');
// F 组
eq('F01', speed(U({ affixes: ['gale'] })), 3.24);
const rangeOf = (w, affixes = [], melee = false) => (melee ? W.fist.range : W[w].range * (1 + affixes.reduce((v, a) => v + (AFX[a].rangePct ?? 0), 0)));
eq('F02a', rangeOf('spear', ['reach']), 2.42); eq('F02b', rangeOf('bow', ['reach']), 19.8); eq('F02c', rangeOf('bow', ['reach'], true), 1);
eq('F03', Math.min(initMorale(60, 1, false) + AFX.valor.moraleAdd, 100), 75);
const heal = (hp, max) => Math.min(hp + max * K['unique.minghong_heal_pct'], max);
eq('F04a', heal(50, 100), 70); eq('F04b', heal(90, 100), 100);
eq('F06', 60 + K['unique.wuhao_morale'], 56);
eq('F07', Math.max(3 + K['unique.wuhao_morale'], 0), 0);
ok(positives.length >= 3, 'F08 enough positive traits'); eq('F09', positives.length - 7, 2);
ok(AF.affixes.filter((a) => a.weaponTypes.includes('bow')).map((a) => a.name).join('、') === '锋利、轻灵、疾风、修远、振威', 'F10 bow affixes');
const leaderNames = namedTpl.map(([, t]) => t.named.name);
ok(leaderNames.every((n) => !NM.surnames.some((sname) => n.startsWith(sname) && gn.has(n.slice(sname.length)))), 'F11 no recruit can share a leader name');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
