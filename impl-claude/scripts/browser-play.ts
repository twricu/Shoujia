// 浏览器里的自动试玩，只在开发服务器下用。在控制台执行：
//   const p = await import('/scripts/browser-play.ts'); await p.play(10)
// 经营全部点页面上的按钮，战斗用真实的键盘和右键事件指挥；画面由脚本逐帧推进，所以面板在后台也能跑。
import * as THREE from 'three';
import { checkBuild, checkForge, checkRecruit, checkUpgrade, stationed, weaponTypeOf } from '../src/core/actions';
import { findRoute, garrisonCount, siteProduction } from '../src/core/map';
import { M1_GOAL_SITE } from '../src/core/scope';
import { SITES, WEAPONS } from '../src/data/tables';
import type { BuildingId, GameState, SiteId } from '../src/core/types';
import type { App } from '../src/ui/app';

const app = (): App => (window as unknown as { app: App }).app;
const S = (): GameState => app().state;
const inner = (): { frame(dt: number): void; busy: boolean; map: { click(x: number, y: number): void; rig: { camera: THREE.Camera } } } => app() as never;
const $ = (id: string): HTMLElement => document.getElementById(id)!;

export async function run(seconds: number): Promise<void> {
  for (let t = 0; t < seconds; t += 0.05) { inner().frame(0.05); for (let i = 0; i < 5; i++) await null; }
}
/** 点一个看得见、没有置灰的按钮；找不到就报错 */
export function press(name: string, ...args: (string | number)[]): void {
  const all = [...document.querySelectorAll<HTMLElement>(`[data-do="${name}"]`)].filter((e) => e.getClientRects().length && args.every((v, i) => (e.dataset['abc'[i]] ?? '') === String(v)));
  if (!all.length) throw new Error(`找不到按钮 ${name} ${args}`);
  if (all[0].getAttribute('aria-disabled')) throw new Error(`按钮是灰的 ${name} ${args}：${all[0].dataset.tip}`);
  all[0].click();
}
const open = (id: SiteId): void => (app() as unknown as { openPanel(p: unknown): void }).openPanel({ kind: 'site', id });
const tab = (t: string): void => { if (document.querySelector('[data-do="tab"]')) press('tab', t); };

export function equip(soldier: number, item: number): void {
  press('open', 'roster');
  press('soldier', soldier);
  const kind = S().items[item].kind;
  press('equipSlot', kind);
  // 列表把同样的物品并成一行，按钮上是其中一件的编号
  const same = [...document.querySelectorAll<HTMLElement>('.pick-item')].find((e) => {
    const a = S().items[Number(e.dataset.b)], b = S().items[item];
    return S().armoryItemIds.includes(a.id) && a.weaponType === b.weaponType && a.armorType === b.armorType && a.tier === b.tier && a.uniqueId === b.uniqueId;
  });
  if (!same) throw new Error('列表里没有这件物品');
  same.click();
  press('back');
  press('back');
}
export function send(from: SiteId, ids: number[], to: SiteId): void {
  open(from);
  tab('驻军');
  for (const i of ids) press('pick', i);
  press('dispatch', from);
  (app() as unknown as { choose(id: SiteId): void }).choose(to);
}

const PLAN: [SiteId, number, BuildingId][] = [
  ['S03', 0, 'lumber'], ['S07', 0, 'lumber'], ['S01', 1, 'barracks'], ['S05', 0, 'farm'], ['S06', 0, 'mine'], ['S12', 0, 'mine'], ['S09', 0, 'farm'], ['S04', 0, 'farm'], ['S11', 0, 'quarry'],
];
const TARGETS: SiteId[] = ['S03', 'S07', 'S04', 'S05', 'S12', 'S06', 'S09', 'S11', 'S08', M1_GOAL_SITE];

function manage(): void {
  const own = (id: SiteId): boolean => S().sites[id].owner === 'player';
  for (const [id, slot, b] of PLAN) {
    if (S().sites[id].slots[slot] || !own(id)) continue;
    if (checkBuild(S(), id, slot, b)) break;
    open('S01');
    if (id === 'S01') tab('城建'); else { tab('城外'); if (!document.querySelector(`[data-do="pickBuild"][data-a="${id}"]`)) open(id); }
    press('pickBuild', id, slot);
    press('build', id, slot, b);
  }
  if (S().sites.S07.slots[0] && S().resources.wood >= 20 && !checkUpgrade(S(), 'S02', 0)) { open('S02'); press('upgrade', 'S02', 0); }
  const income = SITES.filter((x) => own(x.id)).reduce((n, x) => n + (siteProduction(S(), x.id).grain ?? 0), 0);
  if ((income - S().roster.length >= -1 || S().resources.grain > 25) && !checkRecruit(S(), 'S01', 0)) { open('S01'); tab('招募'); press('recruit', 'S01', 0); }
  const make = (type: string): number | null => {
    if (checkForge(S(), type as 'bow', 1)) return null;
    open('S01');
    tab('锻造');
    press('forge', type, 1);
    return S().armoryItemIds.at(-1)!;
  };
  const woodSafe = (): boolean => S().resources.wood >= 4 || S().sites.S03.slots[0]?.level === 1;
  const forgeFor = { blade: 'ring_sword', polearm: 'spear', archer: 'bow', cavalry: 'lance' } as const;
  for (const { id, affinity } of [...S().roster]) {
    const x = S().roster.find((s) => s.id === id)!;
    if (weaponTypeOf(S(), x) !== 'fist') continue;
    const stock = S().armoryItemIds.map((i) => S().items[i]).filter((i) => i.kind === 'weapon')
      .sort((a, b) => b.tier - a.tier || Number(WEAPONS[b.weaponType!].class === affinity) - Number(WEAPONS[a.weaponType!].class === affinity))[0];
    const item = stock?.id ?? make(checkForge(S(), forgeFor[affinity], 1) || !woodSafe() ? 'ring_sword' : forgeFor[affinity]);
    if (item !== null) equip(id, item);
  }
  for (const { id } of [...S().roster]) {
    const x = S().roster.find((s) => s.id === id)!;
    if (x.armorId !== null) continue;
    const item = S().armoryItemIds.find((i) => S().items[i].kind === 'armor') ?? make(WEAPONS[weaponTypeOf(S(), x)].class === 'archer' ? 'light' : 'heavy');
    if (item !== null) equip(id, item);
  }
}
function moveOut(): void {
  if (S().marches.length) return;
  const target = TARGETS.find((id) => S().sites[id].owner !== 'player');
  if (!target) return;
  const healthy = S().roster.filter((x) => x.injury < 2 && weaponTypeOf(S(), x) !== 'fist');
  const need = target === M1_GOAL_SITE ? 12 : Math.min(12, Math.ceil((garrisonCount(S(), target) || 0.5) * 1.1));
  if (healthy.length < need) return;
  const team = healthy.slice(0, 12);
  const places = [...new Set(team.map((x) => x.siteId!))];
  if (places.length === 1) return send(places[0], team.map((x) => x.id), target);
  const hub = places.map((p) => ({ p, d: findRoute(S(), p, target)?.length ?? 99 })).sort((a, b) => a.d - b.d)[0].p;
  for (const p of places) if (p !== hub) send(p, stationed(S(), p).filter((x) => team.some((t) => t.id === x.id)).map((x) => x.id), hub);
}

// ---------- 战斗 ----------

const key = (code: string): void => { window.dispatchEvent(new KeyboardEvent('keydown', { code })); window.dispatchEvent(new KeyboardEvent('keyup', { code })); };
/** 在战场坐标 (x, y) 对应的屏幕位置点右键 */
export function rightClick(x: number, y: number): void {
  const cam = app().battle!.rig.camera;
  const r = $('view').getBoundingClientRect();
  const v = new THREE.Vector3(x, 0, 50 - y).project(cam);
  $('view').dispatchEvent(new PointerEvent('pointerdown', { button: 2, clientX: r.left + ((v.x + 1) / 2) * r.width, clientY: r.top + ((1 - v.y) / 2) * r.height, bubbles: true }));
}
export async function fight(): Promise<string> {
  await run(0.3);
  const b = app().battle!.battle;
  key('Digit0');
  rightClick(50, 25);
  if (b.units.some((u) => u.isPlayer && u.unitClass === 'archer')) { key('Digit3'); rightClick(48.6, 33.5); }
  let engaged = false;
  for (let i = 0; i < 1300 && !b.outcome; i++) {
    await run(0.25);
    if (engaged || b.outcome) continue;
    const foes = b.units.filter((u) => !u.isPlayer && u.state === 'active' && !u.routed);
    const mine = b.units.filter((u) => u.isPlayer && u.state === 'active' && !u.routed && u.unitClass !== 'archer');
    if (!b.enemyProvoked) {
      if (b.units.every((u) => !u.isPlayer || u.command?.type !== 'hold' || u.command.arrived)) { key('Digit0'); rightClick(52, 25); }
      continue;
    }
    const near = foes.map((f) => ({ f, d: Math.min(...mine.map((u) => Math.hypot(u.pos.x - f.pos.x, u.pos.y - f.pos.y))) })).sort((p, q) => p.d - q.d)[0];
    if (near && near.d < 2.5) { for (const k of ['Digit1', 'Digit2', 'Digit4']) { key(k); rightClick(near.f.pos.x, near.f.pos.y); } engaged = true; }
  }
  await run(1);
  const text = `${b.outcome} ${Math.round(b.tick / 20)} 秒`;
  press('battleDone');
  return text;
}

/** 玩若干旬，返回每旬一行的记录。占下临山城时停在通关画面；stopAt 是想自己打的据点，会停在它的战前准备 */
export async function play(turns: number, stopAt?: string): Promise<string> {
  const log: string[] = [];
  for (let n = 0; n < turns && $('screen').hidden; n++) {
    manage();
    moveOut();
    const t = S().turn;
    press('endTurn');
    for (let i = 0; i < 400 && (inner().busy || S().turn === t) && $('screen').hidden; i++) {
      await run(0.1);
      if (app().battle) log.push(`  ${await fight()}`);
      else if (document.querySelector('[data-do="prepFight"]')?.getClientRects().length) {
        if (stopAt && document.querySelector('#modal h2')!.textContent!.includes(stopAt)) return [...log, `停在${stopAt}的战前准备`].join('\n');
        log.push(`  ${document.querySelector('#modal h2')!.textContent} ${document.querySelector('#modal section:nth-child(2) h4')!.textContent}`); press('prepFight');
      }
      else if (document.querySelector('[data-do="settleNext"]')?.getClientRects().length) press('settleNext');
    }
    log.push(`第 ${S().turn} 旬 ${S().roster.length} 人，据点 ${SITES.filter((x) => S().sites[x.id].owner === 'player').length}，${Object.entries(S().resources).map(([k, v]) => k + v).join(' ')}`);
  }
  return log.join('\n');
}
