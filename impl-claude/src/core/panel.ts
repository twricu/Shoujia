// 面板与衍生数值（D42 §1~§7）。只用加减乘除，不取整。
import { AFFIXES, ARMORS, K, ORIGINS, realmDef, TIERS, TRAITS, WEAPONS } from '../data/tables';
import type { AffixId, ArmorType, AttrId, Injury, Soldier, UnitClass, WeaponType } from './types';

/** 浮点误差的容许量：冷却、计时、士气归零的比较都用它 */
export const EPS = 1e-9;

export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

export interface AffixSum { atk: number; interval: number; pen: number; hp: number; speed: number; range: number; morale: number }

/** 一把武器上所有词条的同类效果相加（DEC-020） */
export function sumAffixes(ids: readonly AffixId[]): AffixSum {
  const s: AffixSum = { atk: 0, interval: 0, pen: 0, hp: 0, speed: 0, range: 0, morale: 0 };
  for (const id of ids) {
    const e = AFFIXES[id].effect;
    s.atk += e.atkPct ?? 0;
    s.interval += e.intervalPct ?? 0;
    s.pen += e.penAdd ?? 0;
    s.hp += e.maxHpPct ?? 0;
    s.speed += e.speedPct ?? 0;
    s.range += e.rangePct ?? 0;
    s.morale += e.moraleAdd ?? 0;
  }
  return s;
}

/** 实际属性 = 基础值 + 出身 + 特质，限制在 0~100（D23 §1） */
export function actualAttr(s: Pick<Soldier, 'base' | 'origin' | 'traits'>, a: AttrId): number {
  let v = s.base[a] + (ORIGINS[s.origin].mods[a] ?? 0);
  for (const t of s.traits) v += TRAITS[t].mods[a] ?? 0;
  return clamp(v, K['attr.min'], K['attr.max']);
}

export type MoraleState = 'high' | 'normal' | 'shaken' | 'routed';
export function moraleState(m: number): MoraleState {
  if (m >= K['morale.high_min']) return 'high';
  if (m >= K['morale.normal_min']) return 'normal';
  return m > 0 ? 'shaken' : 'routed';
}

export function initialMorale(p: { courage: number; rank: number; hungry: boolean; fatigued: boolean; affixes: readonly AffixId[] }): number {
  const v = K['morale.init_base'] + p.courage * K['morale.init_per_courage']
    + (p.rank - 1) * K['morale.rank_bonus']
    + (p.hungry ? K['morale.hungry_penalty'] : 0)
    + (p.fatigued ? K['fatigue.morale_penalty'] : 0)
    + sumAffixes(p.affixes).morale;
  return clamp(v, 1, 100);
}

/** 算面板需要的那部分数据；BattleUnit 本身就满足 */
export interface PanelInput {
  unitClass: UnitClass;
  weapon: { type: WeaponType; tier: number; affixes: readonly AffixId[] };
  armor: { type: ArmorType; tier: number };
  affinity: UnitClass | null;
  attrs: { vitality: number; agility: number };
  realm: number;
  injury: number;
  fatigued: boolean;
}

/** 一场战斗里不变的面板数值。受士气影响的倍率在使用时再乘 */
export interface Panel {
  maxHp: number;
  atk: number;
  interval: number;
  range: number;
  pen: number;
  ranged: boolean;
  armor: number;
  heavy: boolean;
  speed: number;
  radius: number;
  /** 改用农锄时（弓手近身搏斗）的数值 */
  fist: { atk: number; interval: number; range: number; pen: number };
}

export function computePanel(u: PanelInput): Panel {
  const w = WEAPONS[u.weapon.type];
  const fist = WEAPONS.fist;
  const isFist = u.weapon.type === 'fist';
  const heavy = u.armor.type === 'heavy';
  const cavalry = u.unitClass === 'cavalry';
  const realm = realmDef(u.realm).mult;
  const injury = K['injury.mult'][u.injury as Injury];
  const fatigue = u.fatigued ? K['fatigue.atk_mult'] : 1;
  const af = sumAffixes(u.weapon.affixes);
  const agiInterval = K['interval.agi_base'] - u.attrs.agility * K['interval.agi_per'];
  const heavyInterval = heavy ? K['armor.heavy_interval_mult'] : 1;
  const fistAtk = fist.atk * realm * injury * fatigue;
  const fistInterval = fist.interval * agiInterval * heavyInterval;
  const match = u.affinity === u.unitClass ? K['affinity.match_mult'] : 1;
  return {
    maxHp: (K['hp.base'] + u.attrs.vitality * K['hp.per_vitality']) * realm * injury * (1 + af.hp),
    atk: isFist ? fistAtk : w.atk * TIERS[u.weapon.tier].atkMult * realm * match * injury * (1 + af.atk) * fatigue,
    interval: isFist ? fistInterval : w.interval * agiInterval * heavyInterval * (1 + af.interval),
    range: w.range * (1 + af.range),
    pen: w.pen + af.pen,
    ranged: w.ranged,
    armor: ARMORS[u.armor.type].tiers[u.armor.tier].armor,
    heavy,
    speed: (cavalry ? K['speed.cavalry'] : K['speed.infantry'])
      * (K['speed.agi_base'] + u.attrs.agility * K['speed.agi_per'])
      * (heavy ? K['armor.heavy_speed_mult'] : 1) * injury * (1 + af.speed),
    radius: cavalry ? K['unit.radius.cavalry'] : K['unit.radius.infantry'],
    fist: { atk: fistAtk, interval: fistInterval, range: fist.range, pen: fist.pen },
  };
}
