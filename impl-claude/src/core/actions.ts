// 玩家阶段的操作（D20 §3、D21 §8、D25 §6~§7）。
// 每个操作先有 checkXxx 返回"不能做的原因"（能做为 null），界面用它置灰按钮；执行时再检查一次。
import {
  AFFIX_LIST, ARMORS, BUILD_TURNS, BUILDINGS, ENUMS, FORGE_ARMORS, FORGE_WEAPONS, K, RECRUIT, SITE, STAGE_CAPS, UPGRADE_COST,
} from '../data/tables';
import { findRoute, isOwn, ownCities } from './map';
import type { Rng } from './rng';
import type {
  AffixId, ArmorType, BuildingId, Cost, ForgeArmor, ForgeWeapon, GameState, Item, ItemId, March, ResourceId, SiteId, SlotId, Soldier, SoldierId, WeaponType,
} from './types';

export type Result = { ok: true } | { ok: false; reason: string };
const fail = (reason: string): Result => ({ ok: false, reason });
const OK: Result = { ok: true };

// ---------- 资源 ----------

export function checkCost(state: GameState, cost: Cost): string | null {
  const short = Object.entries(cost).filter(([k, v]) => state.resources[k as ResourceId] < v).map(([k]) => ENUMS.resources[k as ResourceId]);
  return short.length ? `${short.join('、')}不足` : null;
}
function pay(state: GameState, cost: Cost, sign = -1): void {
  for (const [k, v] of Object.entries(cost)) state.resources[k as ResourceId] += sign * v;
}

// ---------- 建造与施工（D21 §8.4） ----------

const buildingLevel = (state: GameState, siteId: SiteId, b: BuildingId): number =>
  state.sites[siteId].slots.find((s) => s?.building === b)?.level ?? 0;
/** 资质等级 = 本城军营等级（D42 §13） */
export const recruitQuality = (state: GameState, siteId: SiteId): number => buildingLevel(state, siteId, 'barracks');
/** 能锻造的最高阶位 = 己方锻坊的最高等级（D25 §6） */
export const maxForgeTier = (state: GameState): number => Math.max(0, ...ownCities(state).map((c) => buildingLevel(state, c.id, 'forge')));

const busyReason = (siteId: SiteId): string => (SITE[siteId].kind === 'city' ? '每座城邑同时只能有 1 项施工' : '这块地已经在施工');

export function checkBuild(state: GameState, siteId: SiteId, slotIndex: number, building: BuildingId): string | null {
  const site = state.sites[siteId];
  const def = SITE[siteId];
  const b = BUILDINGS[building];
  if (!isOwn(state, siteId)) return '这里不归我方';
  if (def.kind !== b.on) return b.on === 'city' ? '只能建在城内' : '只能建在乡野地块';
  if (b.on === 'rural' && !(def.terrain && b.byTerrain?.[def.terrain])) return `${ENUMS.terrains[def.terrain!]}不能建${b.name}`;
  if (slotIndex < 0 || slotIndex >= site.slots.length || site.slots[slotIndex]) return '没有空槽';
  if (site.slots.some((s) => s?.building === building)) return `本城已有${b.name}`;
  if (site.construction) return busyReason(siteId);
  return checkCost(state, b.cost);
}
export function build(state: GameState, siteId: SiteId, slotIndex: number, building: BuildingId): Result {
  const reason = checkBuild(state, siteId, slotIndex, building);
  if (reason) return fail(reason);
  const { cost, on } = BUILDINGS[building];
  const site = state.sites[siteId];
  pay(state, cost);
  site.slots[slotIndex] = { building, level: 0, spentWood: cost.wood ?? 0, spentStone: cost.stone ?? 0 };
  site.construction = { kind: 'build', slotIndex, turnsLeft: BUILD_TURNS[on].build, cost: { ...cost } };
  return OK;
}

export function checkUpgrade(state: GameState, siteId: SiteId, slotIndex: number): string | null {
  const site = state.sites[siteId];
  const slot = site.slots[slotIndex];
  if (!isOwn(state, siteId)) return '这里不归我方';
  if (!slot) return '这里没有建筑';
  if (site.construction) return busyReason(siteId);
  const b = BUILDINGS[slot.building];
  if (slot.level >= b.maxLevel) return '已是最高等级';
  if (site.level !== null && slot.level >= site.level) return '建筑等级不能超过城邑等级';
  return checkCost(state, UPGRADE_COST[slot.level + 1]);
}
export function upgradeInfo(state: GameState, siteId: SiteId, slotIndex: number): { cost: Cost; turns: number } | null {
  const slot = state.sites[siteId].slots[slotIndex];
  if (!slot || slot.level < 1 || slot.level >= BUILDINGS[slot.building].maxLevel) return null;
  const next = (slot.level + 1) as 2 | 3;
  return { cost: UPGRADE_COST[next], turns: BUILD_TURNS[BUILDINGS[slot.building].on][next] };
}
export function upgradeBuilding(state: GameState, siteId: SiteId, slotIndex: number): Result {
  const reason = checkUpgrade(state, siteId, slotIndex);
  if (reason) return fail(reason);
  const info = upgradeInfo(state, siteId, slotIndex)!;
  pay(state, info.cost);
  state.sites[siteId].construction = { kind: 'upgrade_building', slotIndex, turnsLeft: info.turns, cost: { ...info.cost } };
  return OK;
}

export function cancelConstruction(state: GameState, siteId: SiteId): Result {
  const site = state.sites[siteId];
  const c = site.construction;
  if (!isOwn(state, siteId) || !c) return fail('没有正在进行的施工');
  pay(state, c.cost, 1);
  if (c.kind === 'build') site.slots[c.slotIndex!] = null;
  site.construction = null;
  return OK;
}

export function checkDemolish(state: GameState, siteId: SiteId, slotIndex: number): string | null {
  const site = state.sites[siteId];
  if (!isOwn(state, siteId)) return '这里不归我方';
  if (!site.slots[slotIndex]) return '这里没有建筑';
  return site.construction?.slotIndex === slotIndex ? '正在施工，要先取消施工' : null;
}
export function demolishRefund(state: GameState, siteId: SiteId, slotIndex: number): Cost {
  const s = state.sites[siteId].slots[slotIndex]!;
  const div = K['build.demolish_refund_div'];
  return { wood: Math.floor(s.spentWood / div), stone: Math.floor(s.spentStone / div) };
}
export function demolish(state: GameState, siteId: SiteId, slotIndex: number): Result {
  const reason = checkDemolish(state, siteId, slotIndex);
  if (reason) return fail(reason);
  pay(state, demolishRefund(state, siteId, slotIndex), 1);
  state.sites[siteId].slots[slotIndex] = null;
  return OK;
}

// ---------- 招募（D23 §2） ----------

export const recruitCost = (state: GameState, siteId: SiteId): Cost => RECRUIT[recruitQuality(state, siteId)].cost;

export function checkRecruit(state: GameState, siteId: SiteId, index: number): string | null {
  if (!isOwn(state, siteId) || !state.sites[siteId].recruitPool[index]) return '本回合的名额已用完';
  if (state.roster.length >= STAGE_CAPS[state.stage].roster) return '花名册已满';
  return checkCost(state, recruitCost(state, siteId));
}
export function recruit(state: GameState, siteId: SiteId, index: number): Result {
  const reason = checkRecruit(state, siteId, index);
  if (reason) return fail(reason);
  pay(state, recruitCost(state, siteId));
  const [c] = state.sites[siteId].recruitPool.splice(index, 1);
  enlist(state, c, siteId);
  return OK;
}
export function enlist(state: GameState, c: import('./types').Candidate, siteId: SiteId): Soldier {
  const s: Soldier = {
    ...c, id: state.counters.nextSoldierId++, enlistOrder: state.counters.nextEnlistOrder++, siteId,
    fatigue: 0, fatigueSteps: 0, stats: { battles: 0, kills: 0, namedKills: 0 },
  };
  state.roster.push(s);
  return s;
}

// ---------- 物品、锻造、熔毁（D25 §3、§6） ----------

export function addItem(state: GameState, item: Omit<Item, 'id'>): Item {
  const it: Item = { ...item, id: state.counters.nextItemId++ };
  state.items[it.id] = it;
  state.armoryItemIds.push(it.id);
  return it;
}
/** 3 阶武器的随机词条：只从该子类可出现的词条中等概率抽 1 条 */
export const rollAffixes = (type: ForgeWeapon, tier: number, rng: Rng): AffixId[] =>
  (tier === 3 ? [rng.pick(AFFIX_LIST.filter((a) => a.weaponTypes.includes(type))).id] : []);

export type ForgeType = ForgeWeapon | ForgeArmor;
const isArmorType = (t: ForgeType): t is ForgeArmor => t in FORGE_ARMORS;
export const forgeCost = (type: ForgeType, tier: number): Cost | undefined => (isArmorType(type) ? FORGE_ARMORS[type] : FORGE_WEAPONS[type])[tier];

export function checkForge(state: GameState, type: ForgeType, tier: number): string | null {
  const cost = forgeCost(type, tier);
  if (!cost) return '这个阶位不能锻造';
  const max = maxForgeTier(state);
  if (max === 0) return '还没有锻坊';
  if (tier > max) return '锻坊等级不够';
  return checkCost(state, cost);
}
export function forge(state: GameState, type: ForgeType, tier: number, rng: Rng): Result & { item?: Item } {
  const reason = checkForge(state, type, tier);
  if (reason) return fail(reason);
  pay(state, forgeCost(type, tier)!);
  const item = isArmorType(type)
    ? addItem(state, { kind: 'armor', armorType: type, tier, affixes: [] })
    : addItem(state, { kind: 'weapon', weaponType: type, tier, affixes: rollAffixes(type, tier, rng) });
  return { ok: true, item };
}

export const smeltReturn = (item: Item): number =>
  Math.floor((forgeCost((item.weaponType ?? item.armorType)!, item.tier)?.iron ?? 0) * K['smelt.iron_return']);
export function checkSmelt(state: GameState, itemId: ItemId): string | null {
  const item = state.items[itemId];
  if (!item || !state.armoryItemIds.includes(itemId)) return '不在军备库里';
  return item.uniqueId || item.tier > 3 ? '唯一武器不能熔毁' : null;
}
export function smelt(state: GameState, itemId: ItemId): Result {
  const reason = checkSmelt(state, itemId);
  if (reason) return fail(reason);
  state.resources.iron += smeltReturn(state.items[itemId]);
  removeFromArmory(state, itemId);
  delete state.items[itemId];
  return OK;
}
const removeFromArmory = (state: GameState, id: ItemId): void => { state.armoryItemIds = state.armoryItemIds.filter((x) => x !== id); };

// ---------- 授甲（D25 §7） ----------

const slotKey = (k: SlotId): 'weaponId' | 'armorId' => (k === 'weapon' ? 'weaponId' : 'armorId');
export const holderOf = (state: GameState, itemId: ItemId): Soldier | undefined => state.roster.find((s) => s.weaponId === itemId || s.armorId === itemId);

export function equip(state: GameState, soldierId: SoldierId, itemId: ItemId): Result {
  const s = state.roster.find((x) => x.id === soldierId);
  const item = state.items[itemId];
  if (!s || !item) return fail('找不到士兵或物品');
  const key = slotKey(item.kind);
  if (s[key] === itemId) return OK;
  const holder = holderOf(state, itemId);
  if (!holder && !state.armoryItemIds.includes(itemId)) return fail('这件物品不在我方手里');
  if (holder) holder[key] = null;
  else removeFromArmory(state, itemId);
  const old = s[key];
  if (old !== null) state.armoryItemIds.push(old);
  s[key] = itemId;
  return OK;
}
export function unequip(state: GameState, soldierId: SoldierId, slot: SlotId): Result {
  const s = state.roster.find((x) => x.id === soldierId);
  const key = slotKey(slot);
  if (!s || s[key] === null) return fail('这个位置没有装备');
  state.armoryItemIds.push(s[key]);
  s[key] = null;
  return OK;
}

// ---------- 派兵与改道（D21 §2） ----------

export const stationed = (state: GameState, siteId: SiteId): Soldier[] => state.roster.filter((s) => s.siteId === siteId);

export function dispatch(state: GameState, from: SiteId, soldierIds: SoldierId[], to: SiteId): Result & { march?: March } {
  const soldiers = stationed(state, from).filter((s) => soldierIds.includes(s.id));
  if (!isOwn(state, from) || !soldiers.length || soldiers.length !== new Set(soldierIds).size) return fail('没有选中驻在这里的士兵');
  if (from === to) return fail('已经在这里了');
  if (!findRoute(state, from, to)) return fail('没有可走的路线');
  const march: March = { id: state.counters.nextMarchId++, soldierIds: soldiers.map((s) => s.id), originSiteId: from, targetSiteId: to, at: from, prevAt: null };
  for (const s of soldiers) s.siteId = null;
  state.marches.push(march);
  return { ok: true, march };
}
export function redirect(state: GameState, marchId: number, to: SiteId): Result {
  const m = state.marches.find((x) => x.id === marchId);
  if (!m) return fail('找不到这支队伍');
  if (!findRoute(state, m.at, to)) return fail('没有可走的路线');
  m.targetSiteId = to;
  return OK;
}

export const weaponTypeOf = (state: GameState, s: Soldier): WeaponType => (s.weaponId === null ? 'fist' : state.items[s.weaponId].weaponType!);
export const armorTypeOf = (state: GameState, s: Soldier): ArmorType => (s.armorId === null ? 'none' : state.items[s.armorId].armorType!);
export const armorName = (type: ArmorType, tier: number): string => ARMORS[type].tiers[tier].name;
