import { expect } from 'vitest';
import { createBattle, strikeDamage, type Battle, type StrikeOptions } from '../src/core/battle';
import { computePanel } from '../src/core/panel';
import { newGame, startTurn } from '../src/core/game';
import { makeUnit, type UnitSpec } from '../src/core/setup';
import type { BattleSide, BattleUnit, Cost, GameState, ResourceId, Soldier } from '../src/core/types';

export const near = (actual: number, expected: number): void => {
  expect(Math.abs(actual - expected), `实际 ${actual}，期望 ${expected}`).toBeLessThanOrEqual(0.001);
};

type Std = Partial<UnitSpec> & Partial<Pick<BattleUnit, 'pos' | 'facing' | 'hp' | 'maxHp' | 'morale' | 'command' | 'charging' | 'chargeTimer'>>;

/** D44 的标准单位：五维 50、士气 60、相性不一致；默认朝向 +y，攻击者从 −x 一侧来，正好在侧面 */
export function std(o: Std = {}): BattleUnit {
  const u = makeUnit({
    unitId: 1, side: 'attacker', isPlayer: true, weapon: 'ring_sword', affinity: null,
    ...o, attrs: { vitality: 50, agility: 50, courage: 50, intellect: 50, ...o.attrs },
  });
  u.morale = o.morale ?? 60;
  u.facing = o.facing ?? { x: 0, y: 1 };
  u.pos = o.pos ?? { x: 40, y: 25 };
  if (o.maxHp !== undefined) u.maxHp = o.maxHp;
  u.hp = o.hp ?? o.maxHp ?? u.maxHp;
  u.command = o.command ?? { type: 'hold', slot: { ...u.pos }, arrived: true };
  u.charging = o.charging ?? false;
  u.chargeTimer = o.chargeTimer ?? 0;
  return u;
}
export const enemy = (o: Std = {}): BattleUnit => std({ unitId: 2, side: 'defender', isPlayer: false, pos: { x: 41, y: 25 }, ...o });

export const dmg = (a: BattleUnit, t: BattleUnit, o: StrikeOptions = {}): number => strikeDamage(a, computePanel(a), t, computePanel(t), o);
export const battle = (units: BattleUnit[], playerSide: BattleSide = 'attacker'): Battle => createBattle(units, playerSide);
export const unit = (b: Battle, id: number): BattleUnit => b.units.find((u) => u.unitId === id)!;

export const game = (seed = 1): GameState => newGame(seed);
export const give = (s: GameState, r: Cost): GameState => { Object.assign(s.resources, r); return s; };
export const own = (s: GameState, ...ids: string[]): GameState => {
  for (const id of ids) Object.assign(s.sites[id], { owner: 'player', garrisonTemplateId: null, firstCaptureDone: true });
  return s;
};
/** 执行 fn，返回各资源的变化量 */
export function delta(s: GameState, fn: () => unknown): Partial<Record<ResourceId, number>> {
  const before = { ...s.resources };
  fn();
  return Object.fromEntries(Object.entries(s.resources).map(([k, v]) => [k, v - before[k as ResourceId]]).filter(([, d]) => d !== 0));
}
export const nextTurn = (s: GameState): void => { s.turn++; startTurn(s); };
export const ids = (list: Soldier[]): number[] => list.map((s) => s.id);
