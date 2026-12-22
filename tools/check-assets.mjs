// 核对 assets/：① 每个武器、甲胄、建筑、城邑等级、奇观都有模型；② glb 结构、挂点、动作符合 D63；③ 面数预算。
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), A = join(ROOT, 'assets');
const J = (p) => JSON.parse(readFileSync(p, 'utf8')), T = (n) => J(join(ROOT, 'docs', 'tables', n));
const M = J(join(A, 'manifest.json')), P = J(join(A, 'palette.json'));
let pass = 0, fail = 0;
const ok = (c, msg) => { if (c) pass++; else { fail++; console.log('FAIL', msg); } };
const glb = (file) => {
  const b = readFileSync(join(A, file));
  ok(b.readUInt32LE(0) === 0x46546c67 && b.readUInt32LE(4) === 2 && b.readUInt32LE(8) === b.length, `${file} GLB header`);
  return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
};
const tris = (g) => (g.meshes ?? []).flatMap((m) => m.primitives).reduce((n, p) => n + g.accessors[p.attributes.POSITION].count / 3, 0);
const sameSet = (a, b) => [...a].sort().join() === [...b].sort().join();

// ① 覆盖
const weapons = T('weapons.json').types, armors = T('armors.json').types, buildings = T('buildings.json').buildings, map = T('map.json');
ok(sameSet(Object.keys(M.weapons), Object.keys(weapons)), 'every weapon type has a model');
ok(sameSet(Object.keys(M.armors), Object.keys(armors)), 'every armor type has an entry');
for (const id of Object.keys(buildings)) ok(M.map[`b_${id}`], `building ${id}`);
for (const l of [1, 2, 3]) ok(M.map[`city_${l}`], `city level ${l}`);
for (const s of map.sites.filter((x) => x.kind === 'wonder')) ok(M.map[`wonder_${s.id}`], `wonder ${s.id}`);
ok(sameSet(Object.keys(P.factions), Object.keys(T('enums.json').factions)), 'palette factions');
ok(sameSet(Object.keys(P.tiles), Object.keys(T('enums.json').tileKinds)), 'palette tiles');
ok(sameSet(Object.keys(P.weaponMetal), Object.keys(T('weapons.json').tiers)) && sameSet(Object.keys(P.tierTrim), Object.keys(T('weapons.json').tiers)), 'palette weapon tiers');
for (const a of ['light', 'heavy']) ok(sameSet(Object.keys(P.armorPlate[a]), Object.keys(armors[a].tiers)), `palette ${a} tiers`);
const listed = [M.unit.body, M.unit.horse, ...Object.values(M.weapons), ...Object.values(M.armors).filter(Boolean), ...Object.values(M.map)].map((x) => x.file);
const onDisk = readdirSync(join(A, 'models'), { recursive: true }).filter((f) => f.endsWith('.glb')).map((f) => `models/${f}`);
ok(sameSet(listed, onDisk), 'manifest lists exactly the files on disk');

// ② 骨架、挂点、动作
const body = glb(M.unit.body.file), horse = glb(M.unit.horse.file);
for (const [g, u, n] of [[body, M.unit.body, 'body'], [horse, M.unit.horse, 'horse']]) {
  const names = g.nodes.map((x) => x.name);
  for (const b of [...u.bones, ...u.sockets]) ok(names.includes(b), `${n} node ${b}`);
  ok(g.nodes.filter((x) => u.bones.includes(x.name)).every((x) => !x.rotation), `${n} bones have no rest rotation`);
  ok(sameSet(g.animations.map((a) => a.name), Object.keys(u.clips)), `${n} clips match manifest`);
  for (const a of g.animations) {
    const end = Math.max(...a.samplers.map((s) => g.accessors[s.input].max[0]));
    ok(Math.abs(end - u.clips[a.name].duration) < 1e-4, `${n} ${a.name} duration`);
    const { hitAt, duration } = u.clips[a.name]; if (hitAt !== undefined) ok(hitAt > 0 && hitAt < duration, `${a.name} hitAt`);
  }
}
for (const n of body.nodes) if (n.name.startsWith('bare_')) ok(M.unit.body.bones.includes(n.name.slice(5)), `body node ${n.name}`);
const nodesOf = (name) => { const a = body.animations.find((x) => x.name === name); return new Set(a.channels.map((c) => body.nodes[c.target.node].name)); };
const lower = Object.entries(M.unit.body.clips).filter(([, c]) => c.layer === 'lower').map(([n]) => n), upper = Object.entries(M.unit.body.clips).filter(([, c]) => c.layer === 'upper').map(([n]) => n);
for (const l of lower) for (const u of upper) ok([...nodesOf(l)].every((n) => !nodesOf(u).has(n)), `${l} and ${u} use different bones`);
for (const [id, w] of Object.entries(M.weapons)) {
  const g = glb(w.file);
  ok(g.nodes.every((n) => /^on_/.test(n.name) && M.unit.body.sockets.includes(n.name.slice(3))), `weapon ${id} nodes attach to sockets`);
  for (const c of [w.upperIdle, w.upperAttack]) ok(M.unit.body.clips[c]?.layer === 'upper', `weapon ${id} clip ${c}`);
  ok(M.unit.body.clips[w.upperAttack].hitAt !== undefined, `weapon ${id} attack has hitAt`);
  ok(M.unit.body.clips[w.upperAttack].duration < weapons[id].interval * 0.8, `weapon ${id} attack clip shorter than fastest interval`);
}
for (const [id, a] of Object.entries(M.armors)) if (a) for (const n of glb(a.file).nodes) ok(M.unit.body.bones.includes(n.name.slice(3).replace(/__t[23]$/, '')) && n.name.startsWith('on_'), `armor ${id} node ${n.name}`);

// ③ 预算（D63 §6）
const heaviest = tris(body) + tris(horse) + Math.max(...Object.values(M.weapons).map((w) => tris(glb(w.file)))) + Math.max(...['light', 'heavy'].map((a) => tris(glb(M.armors[a].file))));
ok(heaviest <= 6000, `heaviest assembled unit ${heaviest} triangles`);
for (const [id, m] of Object.entries(M.map)) ok(tris(glb(m.file)) <= 3000, `map ${id} triangles`);
console.log(`\n${pass} passed, ${fail} failed; heaviest assembled unit: ${heaviest} triangles`);
process.exit(fail ? 1 : 0);
