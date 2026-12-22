// 一局游戏的流程：开局、回合开始结算、行军、战后结算（D20、D21、D23）
import {
  BUILDINGS, CITIES, ENUMS, FIRST_CAPTURE, K, rankDef, SITE, SITES, STAGE_CAPS, START, UNIQUES, WEAPONS,
} from '../data/tables';
import { addItem, enlist, recruitQuality, rollAffixes } from './actions';
import { cultivationGain, gainCultivation, generateCandidate, meritGain, prestigeGain, surviveChance, type PrestigeGain } from './growth';
import { addCost, findRoute, growth, isOwn, ownCities, siteProduction } from './map';
import { actualAttr, clamp } from './panel';
import { rngOf, type Rng } from './rng';
import { M1_GOAL_SITE, RULES } from './scope';
import { sortForBattle } from './setup';
import type { BattleResult, BattleSetup, Cost, ForgeWeapon, GameState, Item, ItemId, MapPointId, March, SiteId, SiteState, Soldier, SoldierId } from './types';

// ---------- 开局（D42 §12.6） ----------

export function newGame(seed: number): GameState {
  const state: GameState = {
    saveVersion: 1, turn: START.turn, stage: START.stage, outcome: 'ongoing',
    resources: { ...START.resources }, turnFlags: { hungry: false, unpaid: false },
    sites: {}, roster: [], marches: [], raids: [], items: {}, armoryItemIds: [],
    counters: { nextSoldierId: 1, nextItemId: 1, nextEnlistOrder: 1, nextMarchId: 1, nextRaidId: 1 },
    rngState: seed >>> 0,
  };
  for (const d of SITES) {
    const n = d.kind === 'city' ? CITIES[d.level!].slots : d.kind === 'rural' ? 1 : 0;
    const site: SiteState = {
      id: d.id, level: d.level, owner: d.owner, garrisonTemplateId: d.garrison,
      slots: Array.from({ length: n }, (_, i) => {
        const b = d.buildings[i];
        const cost = b && BUILDINGS[b.building].cost;
        return b ? { building: b.building, level: b.level, spentWood: cost.wood ?? 0, spentStone: cost.stone ?? 0 } : null;
      }),
      construction: null, recruitPool: [], firstCaptureDone: d.owner === 'player', lostItemIds: [],
    };
    state.sites[d.id] = site;
  }
  for (const a of START.armory) {
    for (let i = 0; i < a.count; i++) addItem(state, { kind: a.kind, weaponType: a.weaponType, armorType: a.armorType, tier: a.tier, affixes: [] });
  }
  const rng = rngOf(state);
  for (let i = 0; i < START.roster.count; i++) enlist(state, generateCandidate(START.roster.quality, usedNames(state), rng), START.roster.siteId);
  refreshRecruits(state, rng);
  return state;
}

const usedNames = (state: GameState): Set<string> =>
  new Set([...state.roster.map((s) => s.name), ...Object.values(state.sites).flatMap((s) => s.recruitPool.map((c) => c.name))]);

function refreshRecruits(state: GameState, rng: Rng): void {
  for (const s of Object.values(state.sites)) s.recruitPool = [];
  for (const c of ownCities(state)) {
    for (let i = 0; i < CITIES[c.level!].recruitCards; i++) c.recruitPool.push(generateCandidate(recruitQuality(state, c.id), usedNames(state), rng));
  }
}

// ---------- 回合开始结算（D20 §3） ----------

export interface TurnReport { completed: { siteId: SiteId; text: string }[]; produced: Cost; grainUpkeep: number; salary: number; hungry: boolean; unpaid: boolean; left: string[] }

export function startTurn(state: GameState, rng: Rng = rngOf(state)): TurnReport {
  const report: TurnReport = { completed: [], produced: {}, grainUpkeep: 0, salary: 0, hungry: false, unpaid: false, left: [] };
  const own = SITES.filter((s) => isOwn(state, s.id)).map((s) => state.sites[s.id]);
  // 1 施工
  for (const site of own) {
    const c = site.construction;
    if (!c || --c.turnsLeft > 0) continue;
    const slot = c.slotIndex === null ? null : site.slots[c.slotIndex];
    if (slot) {
      if (c.kind === 'upgrade_building') { slot.spentWood += c.cost.wood ?? 0; slot.spentStone += c.cost.stone ?? 0; }
      slot.level = (slot.level + 1) as 1 | 2 | 3;
      report.completed.push({ siteId: site.id, text: `【${SITE[site.id].name}】的【${BUILDINGS[slot.building].name}（T${slot.level}）】已建成` });
    }
    site.construction = null;
  }
  // 2 产出
  for (const site of own) addCost(report.produced, siteProduction(state, site.id));
  for (const [k, v] of Object.entries(report.produced)) state.resources[k as keyof Cost] += v;
  // 3 维持
  report.grainUpkeep = state.roster.length * K['upkeep.grain_per_soldier'];
  report.salary = state.roster.reduce((n, s) => n + rankDef(s.rank).salary, 0);
  state.resources.grain -= report.grainUpkeep;
  state.resources.coin -= report.salary;
  // 4 匮乏
  report.hungry = state.resources.grain < 0;
  report.unpaid = state.resources.coin < 0;
  state.resources.grain = Math.max(0, state.resources.grain);
  state.resources.coin = Math.max(0, state.resources.coin);
  state.turnFlags = { hungry: report.hungry, unpaid: report.unpaid };
  // 5 伤势
  for (const s of state.roster) s.injury = Math.max(0, s.injury - 1) as Soldier['injury'];
  // 6 忠义
  for (const s of state.roster) {
    let d = 0;
    if (report.hungry) d += K['loyalty.hungry'];
    if (report.unpaid && s.rank >= 2) d += K['loyalty.unpaid'];
    if (RULES.mismatchPenalty && s.realm - s.rank >= K['loyalty.mismatch_gap']) d += K['loyalty.mismatch'];
    s.base.loyalty = clamp(s.base.loyalty + d, 0, 100);
  }
  // 7 离队
  for (const s of state.roster.filter((x) => x.base.loyalty < K['loyalty.leave_below'])) {
    removeSoldier(state, s, 'armory', null);
    report.left.push(s.name);
  }
  // 8 招募池
  refreshRecruits(state, rng);
  checkOutcome(state);
  return report;
}

/** 从花名册删除一名士兵，并按去向处理装备：回军备库，或丢失（唯一武器存进据点） */
function removeSoldier(state: GameState, s: Soldier, gear: 'armory' | 'lost', siteId: SiteId | null): Item[] {
  const lost: Item[] = [];
  for (const id of [s.weaponId, s.armorId]) {
    if (id === null) continue;
    if (gear === 'armory') state.armoryItemIds.push(id);
    else {
      lost.push(state.items[id]);
      if (state.items[id].uniqueId) state.sites[siteId!].lostItemIds.push(id);
      else delete state.items[id];
    }
  }
  state.roster = state.roster.filter((x) => x.id !== s.id);
  for (const m of state.marches) m.soldierIds = m.soldierIds.filter((x) => x !== s.id);
  state.marches = state.marches.filter((m) => m.soldierIds.length > 0);
  return lost;
}

export function checkOutcome(state: GameState): void {
  if (state.outcome === 'ongoing' && (state.roster.length === 0 || ownCities(state).length === 0)) state.outcome = 'defeat';
}

// ---------- 回合结束：行军（D20 §3、D21 §2） ----------

export interface PendingBattle { siteId: SiteId; marchIds: number[]; soldierIds: SoldierId[] }
export interface MarchReport {
  moves: { marchId: number; from: MapPointId; to: MapPointId }[];
  arrived: { siteId: SiteId; names: string[] }[];
  captures: CaptureReport[];
  battles: PendingBattle[];
}

/** 所有队伍各走一步。返回这一步的移动、直接占领的据点和要打的战斗（按据点编号排好） */
export function marchStep(state: GameState, rng: Rng = rngOf(state)): MarchReport {
  const report: MarchReport = { moves: [], arrived: [], captures: [], battles: [] };
  for (const m of [...state.marches]) {
    const route = findRoute(state, m.at, m.targetSiteId);
    if (!route) continue; // 没有可走的路线，原地不动
    if (route.length > 1) {
      m.prevAt = m.at;
      m.at = route[1];
      report.moves.push({ marchId: m.id, from: m.prevAt, to: m.at });
    }
    if (m.at !== m.targetSiteId) continue;
    const site = state.sites[m.at];
    if (site.owner !== 'player' && site.garrisonTemplateId) {
      const b = report.battles.find((x) => x.siteId === site.id);
      if (b) { b.marchIds.push(m.id); b.soldierIds.push(...m.soldierIds); }
      else report.battles.push({ siteId: site.id, marchIds: [m.id], soldierIds: [...m.soldierIds] });
      continue;
    }
    if (site.owner !== 'player') report.captures.push(captureSite(state, site.id, rng));
    const names = settleMarch(state, m, site.id);
    report.arrived.push({ siteId: site.id, names });
  }
  report.battles.sort((a, b) => (a.siteId < b.siteId ? -1 : 1));
  return report;
}

/** 队伍解散，士兵驻进据点 */
function settleMarch(state: GameState, m: March, siteId: SiteId): string[] {
  const names: string[] = [];
  for (const s of state.roster) if (m.soldierIds.includes(s.id)) { s.siteId = siteId; names.push(s.name); }
  state.marches = state.marches.filter((x) => x.id !== m.id);
  return names;
}

export interface CaptureReport { siteId: SiteId; rewards: Item[]; recovered: Item[]; goal: boolean }

/** 占领据点：归属变更、夺回唯一武器、首次占领奖励（D21 §4、§10） */
function captureSite(state: GameState, siteId: SiteId, rng: Rng): CaptureReport {
  const site = state.sites[siteId];
  const recovered = site.lostItemIds.map((id) => state.items[id]);
  state.armoryItemIds.push(...site.lostItemIds);
  Object.assign(site, { owner: 'player', garrisonTemplateId: null, lostItemIds: [] satisfies ItemId[] });
  const rewards: Item[] = [];
  const first = site.firstCaptureDone ? undefined : FIRST_CAPTURE[siteId];
  const goal = !site.firstCaptureDone && siteId === M1_GOAL_SITE;
  site.firstCaptureDone = true;
  const types = (Object.keys(WEAPONS) as (ForgeWeapon | 'fist')[]).filter((t): t is ForgeWeapon => t !== 'fist');
  for (const r of first?.randomWeapons ?? []) {
    for (let i = 0; i < r.count; i++) {
      const weaponType = rng.pick(types);
      rewards.push(addItem(state, { kind: 'weapon', weaponType, tier: r.tier, affixes: rollAffixes(weaponType, r.tier, rng) }));
    }
  }
  for (const id of first?.uniques ?? []) {
    const u = UNIQUES[id];
    rewards.push(addItem(state, { kind: 'weapon', weaponType: u.weaponType, tier: u.tier, affixes: [...u.affixes], uniqueId: u.id }));
  }
  // M1 到这里为止：不进入第二阶段（DEC-059）
  return { siteId, rewards, recovered, goal };
}

// ---------- 战前准备与战后结算（D20 §4） ----------

export const battleCap = (state: GameState): number => STAGE_CAPS[state.stage].battle;
export const defaultSelection = (state: GameState, p: PendingBattle): SoldierId[] =>
  sortForBattle(state.roster.filter((s) => p.soldierIds.includes(s.id))).slice(0, battleCap(state)).map((s) => s.id);

export function battleSetup(state: GameState, p: PendingBattle, soldierIds: SoldierId[]): BattleSetup {
  return {
    siteId: p.siteId, playerSide: 'attacker', playerSoldierIds: soldierIds, enemyTemplateId: state.sites[p.siteId].garrisonTemplateId!,
    enemyExtra: growth(state.turn), hungry: state.turnFlags.hungry, militia: 0, militiaTier: 0,
  };
}

export interface SoldierReport {
  soldierId: SoldierId; name: string;
  fate: 'alive' | 'fled' | 'survived' | 'dead';
  kills: number; merit: number; cultivation: number; newRealms: number[];
}
export interface SettlementReport {
  siteId: SiteId; result: 'win' | 'lose' | 'retreat' | 'declined';
  soldiers: SoldierReport[]; prestige: PrestigeGain; loot: Item[]; lost: Item[]; capture: CaptureReport | null;
}

/** 进攻战的战后结算，按 D20 §4.2 的顺序。result 为 null 表示"不打" */
export function settleBattle(state: GameState, p: PendingBattle, result: BattleResult | null, rng: Rng = rngOf(state)): SettlementReport {
  const win = result?.outcome === 'attacker_win';
  const report: SettlementReport = {
    siteId: p.siteId, result: !result ? 'declined' : win ? 'win' : result.outcome === 'player_retreat' ? 'retreat' : 'lose',
    soldiers: [], prestige: { win: 0, outnumber: 0, named: 0 }, loot: [], lost: [], capture: null,
  };
  if (result) {
    // 2、3 倒地者与装备
    for (const u of result.playerUnits) {
      const s = state.roster.find((x) => x.id === u.soldierId)!;
      let fate: SoldierReport['fate'] = u.final === 'downed' ? 'dead' : u.final;
      if (u.final === 'downed' && win && rng.float() < surviveChance(actualAttr(s, 'vitality'), s.injury)) { fate = 'survived'; s.injury = 3; }
      if (fate === 'dead') report.lost.push(...removeSoldier(state, s, win ? 'armory' : 'lost', p.siteId));
      report.soldiers.push({ soldierId: s.id, name: s.name, fate, kills: u.kills, merit: 0, cultivation: 0, newRealms: [] });
    }
    // 4 缴获
    if (win) {
      for (const e of result.enemyDowned) {
        if (e.weaponType !== 'fist' && rng.float() < K['post.loot_weapon_chance']) {
          report.loot.push(addItem(state, { kind: 'weapon', weaponType: e.weaponType, tier: e.weaponTier, affixes: rollAffixes(e.weaponType, e.weaponTier, rng) }));
        }
        if (e.armorType !== 'none' && rng.float() < K['post.loot_armor_chance']) {
          report.loot.push(addItem(state, { kind: 'armor', armorType: e.armorType, tier: e.armorTier, affixes: [] }));
        }
      }
    }
    // 5~7 战功、威望、修为、忠义
    const named = result.playerUnits.reduce((n, u) => n + u.namedKills, 0);
    report.prestige = prestigeGain(win, result.initialCounts.player, result.initialCounts.enemy, named);
    state.resources.prestige += report.prestige.win + report.prestige.outnumber + report.prestige.named;
    for (const u of result.playerUnits) {
      const s = state.roster.find((x) => x.id === u.soldierId);
      if (!s) continue;
      const r = report.soldiers.find((x) => x.soldierId === s.id)!;
      r.merit = meritGain(u.kills, u.namedKills, win);
      r.cultivation = cultivationGain(u.kills, win, actualAttr(s, 'intellect'));
      s.merit += r.merit;
      r.newRealms = gainCultivation(s, r.cultivation); // M1 照常破境，不弹天命三选一
      s.stats.battles++;
      s.stats.kills += u.kills;
      s.stats.namedKills += u.namedKills;
      if (win) s.base.loyalty = clamp(s.base.loyalty + K['loyalty.win'], 0, 100);
    }
  }
  // 8 归属与去向
  const marches = state.marches.filter((m) => p.marchIds.includes(m.id));
  if (win) {
    report.capture = captureSite(state, p.siteId, rng);
    for (const m of marches) settleMarch(state, m, p.siteId);
  } else {
    for (const m of marches) {
      m.at = m.prevAt ?? m.originSiteId;
      m.prevAt = null;
      m.targetSiteId = m.originSiteId;
      if (m.at === m.targetSiteId) settleMarch(state, m, m.at); // 已经退回出发的据点
    }
  }
  checkOutcome(state);
  return report;
}

/** 本回合战斗都打完之后：判定结果，回合数 +1 并做下一回合的开始结算 */
export function finishTurn(state: GameState, rng: Rng = rngOf(state)): TurnReport | null {
  checkOutcome(state);
  if (state.outcome !== 'ongoing') return null;
  state.turn++;
  return startTurn(state, rng);
}

export const resourceName = (k: string): string => ENUMS.resources[k as keyof typeof ENUMS.resources];
