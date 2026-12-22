// S 组和标准战斗记录共用的对阵
import { deployAll, makeUnit, templateUnits } from '../src/core/setup';
import { seededRng } from '../src/core/rng';
import type { ArmorType, BattleSide, BattleUnit, WeaponType } from '../src/core/types';

export interface Group { weapon: WeaponType; count: number; tier?: number; armor?: ArmorType; armorTier?: number; realm?: number }

/** 一方的单位。seed 不为 null 时，四维各自在 [40, 60] 里随机（D44 S 组的设置） */
export function force(groups: Group[], side: BattleSide, isPlayer: boolean, firstId: number, roll: (() => number) | null): BattleUnit[] {
  return groups.flatMap((g) => Array.from({ length: g.count }, () => g)).map((g, i) => makeUnit({
    unitId: firstId + i, soldierId: isPlayer ? firstId + i : null, side, isPlayer, weapon: g.weapon, tier: g.tier ?? 1,
    armor: g.armor, armorTier: g.armorTier, realm: g.realm,
    attrs: roll ? { vitality: roll(), agility: roll(), courage: roll(), intellect: roll() } : undefined,
  }));
}
export const attrRoll = (seed: number): (() => number) => { const r = seededRng(seed); return () => r.int(40, 60); };

/** 布阵后让指定的单位开战即进攻最近的敌人 */
export function ready(units: BattleUnit[], attackers: (u: BattleUnit) => boolean): BattleUnit[] {
  deployAll(units);
  for (const u of units) if (attackers(u)) u.command = { type: 'attack', targetUnitId: null };
  return units;
}

/** S06 与第 4 场标准记录：25 人对 32 人（G_S2_FINAL 加 4 名增长） */
export function finalBattle(roll: (() => number) | null): BattleUnit[] {
  const t2 = { tier: 2, armor: 'light' as const, armorTier: 1, realm: 2 };
  const mine = force([
    { weapon: 'ring_sword', count: 8, ...t2 }, { weapon: 'ji', count: 4, ...t2 }, { weapon: 'spear', count: 3, ...t2 },
    { weapon: 'bow', count: 4, ...t2 }, { weapon: 'crossbow', count: 3, ...t2 }, { weapon: 'lance', count: 3, ...t2 },
  ], 'attacker', true, 1, roll);
  return ready([...mine, ...templateUnits('G_S2_FINAL', 4, 'defender', mine.length + 1)], (u) => u.isPlayer);
}
