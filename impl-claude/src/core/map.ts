// 地图规则：路线、守军增长、就近城邑（D21 §1、§2、§5）
import { BUILDINGS, CITIES, K, POINTS, SITE, SITES, TEMPLATES, WONDER_PRODUCTION } from '../data/tables';
import type { Cost, GameState, MapPointId, SiteId, SiteState } from './types';

export const isSite = (id: MapPointId): boolean => id in SITE;
export const isOwn = (state: GameState, id: MapPointId): boolean => state.sites[id]?.owner === 'player';
export const ownCities = (state: GameState): SiteState[] =>
  SITES.filter((s) => s.kind === 'city' && isOwn(state, s.id)).map((s) => state.sites[s.id]);

/** 全图步数（不看归属），用来判断一块地归哪座城就近管理 */
export function graphDistance(from: MapPointId): Record<MapPointId, number> {
  const d: Record<MapPointId, number> = { [from]: 0 };
  const queue = [from];
  for (let i = 0; i < queue.length; i++) {
    for (const n of POINTS[queue[i]].adjacent) if (!(n in d)) { d[n] = d[queue[i]] + 1; queue.push(n); }
  }
  return d;
}

/**
 * 我方行军路线（D21 §2）：步数最少，步数相同时途经 ID 的序列取最小。
 * 返回从 from（含）到 to（含）的点；没有可走的路线时返回 null。
 */
export function findRoute(state: GameState, from: MapPointId, to: SiteId): MapPointId[] | null {
  if (from === to) return [from];
  const regionOk = (id: MapPointId): boolean => state.stage === 2 || POINTS[id].region === 1;
  const passable = (id: MapPointId): boolean => regionOk(id) && (!isSite(id) || isOwn(state, id) || state.sites[id].garrisonTemplateId === null);
  if (!regionOk(to)) return null;
  // 从终点往回算步数，再从起点每步挑编号最小的
  const d: Record<MapPointId, number> = { [to]: 0 };
  const queue = [to];
  for (let i = 0; i < queue.length; i++) {
    for (const n of POINTS[queue[i]].adjacent) if (!(n in d) && (n === from || passable(n))) { d[n] = d[queue[i]] + 1; queue.push(n); }
  }
  if (!(from in d)) return null;
  const route = [from];
  while (route.at(-1) !== to) {
    const cur = route.at(-1)!;
    route.push(POINTS[cur].adjacent.filter((n) => d[n] === d[cur] - 1).sort()[0]);
  }
  return route;
}

/** 守军增长人数（D21 §5） */
export const growth = (turn: number): number => Math.min(Math.floor((turn - 1) / K['enemy.growth_every']), K['enemy.growth_cap']);

export function garrisonCount(state: GameState, id: SiteId): number {
  const t = state.sites[id].garrisonTemplateId;
  return t ? TEMPLATES[t].total + growth(state.turn) : 0;
}

export function addCost(into: Cost, add: Cost | undefined | null): Cost {
  for (const [k, v] of Object.entries(add ?? {})) into[k as keyof Cost] = (into[k as keyof Cost] ?? 0) + v;
  return into;
}

/** 一个槽位的产出；升级中的建筑按原等级产出，新建的（0 级）没有产出 */
export function slotProduction(id: SiteId, slot: SiteState['slots'][number]): Cost {
  if (!slot || slot.level === 0) return {};
  const def = BUILDINGS[slot.building];
  const terrain = SITE[id].terrain;
  return (def.on === 'rural' ? (terrain ? def.byTerrain?.[terrain] : undefined) : def.production)?.[slot.level] ?? {};
}

/** 据点每回合的产出合计（D42 §12） */
export function siteProduction(state: GameState, id: SiteId): Cost {
  const s = state.sites[id];
  const out: Cost = {};
  if (s.level) addCost(out, CITIES[s.level].production);
  addCost(out, WONDER_PRODUCTION[id]);
  for (const slot of s.slots) addCost(out, slotProduction(id, slot));
  return out;
}

/** 己方乡野地块按步数归最近的己方城邑，步数相同取编号小的（D31 §6） */
export function ruralsOf(state: GameState, cityId: SiteId): SiteId[] {
  const cities = ownCities(state).map((c) => ({ id: c.id, d: graphDistance(c.id) }));
  return SITES.filter((s) => s.kind === 'rural' && isOwn(state, s.id)).map((s) => s.id).filter((id) => {
    let best = cities[0];
    for (const c of cities) if (c.d[id] < best.d[id]) best = c;
    return best?.id === cityId;
  });
}
