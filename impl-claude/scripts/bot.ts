// 自动玩家：只用玩家能做的操作，从开局打到占领临山城。
// 用来验证小循环不会卡死、打得赢，也用来估算节奏。战术固定：在警戒线外列阵，引守军过来再打。
import { build, checkForge, dispatch, equip, forge, recruit, stationed, upgradeBuilding, weaponTypeOf } from '../src/core/actions';
import { applyCommand, battleResult, battleSeconds, createBattle, selectUnits, stepBattle, type Battle } from '../src/core/battle';
import { battleSetup, defaultSelection, finishTurn, marchStep, newGame, settleBattle } from '../src/core/game';
import { findRoute, garrisonCount, siteProduction } from '../src/core/map';
import { rngOf } from '../src/core/rng';
import { M1_GOAL_SITE } from '../src/core/scope';
import { buildBattleUnits } from '../src/core/setup';
import { SITES, WEAPONS } from '../src/data/tables';
import type { BattleUnit, BuildingId, GameState, PlayerCommand, SiteId } from '../src/core/types';

export interface BotLog { turn: number; site: SiteId; mine: number; enemy: number; win: boolean; seconds: number; dead: number }
export interface BotRun { state: GameState; log: BotLog[]; won: boolean }

const TARGETS: SiteId[] = ['S03', 'S07', 'S04', 'S05', 'S12', 'S06', 'S09', 'S11', 'S08', 'S10'];
/** 建造顺序。木材只有伐木场能产，所以第一座必须是伐木场 */
const PLAN: [SiteId, number, BuildingId][] = [
  ['S03', 0, 'lumber'], ['S07', 0, 'lumber'], ['S01', 1, 'barracks'], ['S05', 0, 'farm'], ['S06', 0, 'mine'], ['S12', 0, 'mine'],
  ['S09', 0, 'farm'], ['S04', 0, 'farm'], ['S11', 0, 'quarry'],
];
/** 出兵所需的人数优势 */
const RATIO = 1.1;

/** 每步调用一次，返回要下的命令 */
export type Tactic = (b: Battle) => PlayerCommand[];

/** 开战就全体进攻正面的敌人 */
export const rush: Tactic = (b) => (b.tick === 0 ? [{ type: 'attack', unitIds: selectUnits(b, null), targetUnitId: b.units.find((u) => !u.isPlayer)!.unitId }] : []);

/** 在守军警戒线外列阵，用弓箭（或走近几步）引他们过来，接战后全体进攻 */
export const lure: Tactic = (b) => {
  const mine = b.units.filter((u) => u.isPlayer && u.state === 'active' && !u.routed);
  const archers = mine.filter((u) => u.unitClass === 'archer').map((u) => u.unitId);
  const melee = mine.filter((u) => u.unitClass !== 'archer').map((u) => u.unitId);
  if (b.tick === 0) {
    return [
      { type: 'hold', unitIds: melee, x: 50, y: 25 },
      { type: 'hold', unitIds: archers, x: 48.6, y: 33.5 },
    ];
  }
  const foes = b.units.filter((u) => !u.isPlayer && u.state === 'active' && !u.routed);
  const gap = (u: BattleUnit, v: BattleUnit): number => Math.hypot(u.pos.x - v.pos.x, u.pos.y - v.pos.y);
  if (!b.enemyProvoked) {
    // 都站好了还没动静（没有弓手）：再往前走两步
    const waiting = mine.every((u) => u.command?.type === 'hold' && u.command.arrived);
    return waiting && b.tick % 20 === 0 ? [{ type: 'hold', unitIds: melee, x: 52, y: 25 }] : [];
  }
  const holding = mine.filter((u) => u.command?.type === 'hold' && melee.includes(u.unitId));
  if (holding.length && holding.some((u) => foes.some((f) => gap(u, f) < 2.5))) {
    const target = foes.map((f) => ({ f, d: Math.min(...holding.map((u) => gap(u, f))) })).sort((x, y) => x.d - y.d)[0].f;
    return [{ type: 'attack', unitIds: melee, targetUnitId: target.unitId }];
  }
  return [];
};

export function fight(units: BattleUnit[], tactic: Tactic): Battle {
  const b = createBattle(units, 'attacker');
  while (!b.outcome) {
    for (const c of tactic(b)) applyCommand(b, c);
    stepBattle(b);
  }
  return b;
}

function manage(s: GameState): void {
  const rng = rngOf(s);
  for (const [id, slot, b] of PLAN) {
    if (s.sites[id].slots[slot]) continue;
    if (s.sites[id].owner !== 'player') { if (id === 'S03') break; continue; }
    if (!build(s, id, slot, b).ok) break; // 买不起就先攒着
  }
  if (s.sites.S07.slots[0] && s.resources.wood >= 20) upgradeBuilding(s, 'S02', 0);
  // 粮食养得起才招人
  const income = SITES.filter((x) => s.sites[x.id].owner === 'player').reduce((n, x) => n + (siteProduction(s, x.id).grain ?? 0), 0);
  if (income - s.roster.length >= -1 || s.resources.grain > 25) recruit(s, 'S01', 0);
  const woodSafe = (): boolean => s.resources.wood >= 4 || s.sites.S03.slots[0]?.level === 1;
  // 先人手一件兵器，再披甲。相性对得上的优先
  const forgeFor = { blade: 'ring_sword', polearm: 'spear', archer: 'bow', cavalry: 'lance' } as const;
  for (const x of s.roster) {
    if (weaponTypeOf(s, x) !== 'fist') continue;
    const inStock = s.armoryItemIds.map((i) => s.items[i]).filter((i) => i.kind === 'weapon')
      .sort((a, b) => Number(WEAPONS[b.weaponType!].class === x.affinity) - Number(WEAPONS[a.weaponType!].class === x.affinity) || b.tier - a.tier)[0];
    if (inStock) { equip(s, x.id, inStock.id); continue; }
    const type = checkForge(s, forgeFor[x.affinity], 1) || !woodSafe() ? 'ring_sword' : forgeFor[x.affinity];
    const made = forge(s, type, 1, rng);
    if (made.ok) equip(s, x.id, made.item!.id);
  }
  for (const x of s.roster) {
    if (x.armorId !== null) continue;
    const inStock = s.armoryItemIds.find((i) => s.items[i].kind === 'armor');
    if (inStock !== undefined) { equip(s, x.id, inStock); continue; }
    const type = WEAPONS[weaponTypeOf(s, x)].class === 'archer' ? 'light' : 'heavy';
    const made = forge(s, type, 1, rng);
    if (made.ok) equip(s, x.id, made.item!.id);
  }
}

function moveOut(s: GameState): void {
  if (s.marches.length) return;
  const target = TARGETS.find((id) => s.sites[id].owner !== 'player');
  if (!target) return;
  // 能打的人集中到离目标近的据点，再一起出发
  const healthy = s.roster.filter((x) => x.injury < 2 && weaponTypeOf(s, x) !== 'fist');
  const need = target === 'S10' ? 12 : Math.min(12, Math.ceil((garrisonCount(s, target) || 0.5) * RATIO));
  if (healthy.length < need) return;
  const team = healthy.slice(0, 12);
  const places = [...new Set(team.map((x) => x.siteId!))];
  if (places.length === 1) { dispatch(s, places[0], team.map((x) => x.id), target); return; }
  const hub = places.map((p) => ({ p, d: findRoute(s, p, target)?.length ?? 99 })).sort((a, b) => a.d - b.d)[0].p;
  for (const p of places) if (p !== hub) dispatch(s, p, stationed(s, p).filter((x) => team.includes(x)).map((x) => x.id), hub);
}

export function playGame(seed: number, maxTurns = 60, tactic: Tactic = lure, onTurn?: (s: GameState) => GameState): BotRun {
  let s = newGame(seed);
  const log: BotLog[] = [];
  while (s.outcome === 'ongoing' && !s.sites[M1_GOAL_SITE].firstCaptureDone && s.turn <= maxTurns) {
    manage(s);
    moveOut(s);
    for (const p of marchStep(s).battles) {
      const chosen = defaultSelection(s, p);
      const setup = battleSetup(s, p, chosen);
      const units = buildBattleUnits(s, setup);
      const b = fight(units, tactic);
      const r = settleBattle(s, p, battleResult(b));
      log.push({ turn: s.turn, site: p.siteId, mine: chosen.length, enemy: b.initialCounts.enemy, win: r.result === 'win', seconds: battleSeconds(b), dead: r.soldiers.filter((x) => x.fate === 'dead').length });
    }
    finishTurn(s);
    if (onTurn) s = onTurn(s);
  }
  return { state: s, log, won: s.sites[M1_GOAL_SITE].firstCaptureDone };
}

if (process.argv[1]?.endsWith('bot.ts')) {
  const n = Number(process.argv[2] ?? 20);
  const runs = Array.from({ length: n }, (_, i) => playGame(i + 1, 60, process.argv[3] === 'rush' ? rush : lure));
  runs.forEach((r, i) => {
    const wins = r.log.filter((l) => l.win).length;
    console.log(`种子 ${i + 1}：${r.won ? '打下临山城' : r.state.outcome}，第 ${r.state.turn} 旬，${wins} 胜 ${r.log.length - wins} 负，阵亡 ${r.log.reduce((a, l) => a + l.dead, 0)}，平均每场 ${(r.log.reduce((a, l) => a + l.seconds, 0) / Math.max(1, r.log.length)).toFixed(0)} 秒`);
  });
  console.log(`${n} 局里打下 ${runs.filter((r) => r.won).length} 局`);
  if (n <= 3) for (const r of runs) { console.table(r.log); console.log({ ...r.state.resources, 人数: r.state.roster.length }); }
}
