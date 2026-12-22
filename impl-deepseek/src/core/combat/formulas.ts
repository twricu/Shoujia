// 面板与伤害公式（D42 §1~§7）。全部为纯函数，战斗核心与测试共用同一份实现。
import {
  C,
  CArr,
  affixesTable,
  armorValue,
  realmDef,
  weaponTierDef,
  weaponTypeDef,
} from '../../data/tables';
import type { AffixId } from '../types';
import type { ArmorRef, AttrSet, BattleUnit, UnitClass, WeaponRef, WeaponType } from '../types';
import { dist, isInFront } from './geometry';
import { moraleState, type MoraleActor } from './morale';

export interface AffixSums {
  atkPct: number;
  intervalPct: number;
  penAdd: number;
  maxHpPct: number;
  speedPct: number;
  rangePct: number;
  moraleAdd: number;
}

export const ZERO_AFFIX_SUMS: AffixSums = {
  atkPct: 0,
  intervalPct: 0,
  penAdd: 0,
  maxHpPct: 0,
  speedPct: 0,
  rangePct: 0,
  moraleAdd: 0,
};

const AFFIX_EFFECT_CACHE = new Map<AffixId, AffixSums>();

export function affixEffect(id: AffixId): AffixSums {
  const cached = AFFIX_EFFECT_CACHE.get(id);
  if (cached) return cached;
  const def = affixesTable.affixes.find((a) => a.id === id);
  if (!def) throw new Error(`未知词条: ${id}`);
  const e = def.effect;
  const sums: AffixSums = {
    atkPct: e.atkPct ?? 0,
    intervalPct: e.intervalPct ?? 0,
    penAdd: e.penAdd ?? 0,
    maxHpPct: e.maxHpPct ?? 0,
    speedPct: e.speedPct ?? 0,
    rangePct: e.rangePct ?? 0,
    moraleAdd: e.moraleAdd ?? 0,
  };
  AFFIX_EFFECT_CACHE.set(id, sums);
  return sums;
}

/** 同类词条效果先相加（DEC-020）。 */
export function affixSums(affixes: readonly AffixId[]): AffixSums {
  if (affixes.length === 0) return ZERO_AFFIX_SUMS;
  const s: AffixSums = { ...ZERO_AFFIX_SUMS };
  for (const id of affixes) {
    const e = affixEffect(id);
    s.atkPct += e.atkPct;
    s.intervalPct += e.intervalPct;
    s.penAdd += e.penAdd;
    s.maxHpPct += e.maxHpPct;
    s.speedPct += e.speedPct;
    s.rangePct += e.rangePct;
    s.moraleAdd += e.moraleAdd;
  }
  return s;
}

export function realmMult(realm: number): number {
  return realmDef(realm).mult;
}

export function injuryMult(injury: number): number {
  const arr = CArr('injury.mult');
  return arr[injury] ?? 1;
}

export function unitClassFromWeapon(type: WeaponType): UnitClass {
  return weaponTypeDef(type).class as UnitClass;
}

export function isRangedWeapon(type: WeaponType): boolean {
  return weaponTypeDef(type).ranged;
}

export function unitRadius(unit: Pick<BattleUnit, 'unitClass'>): number {
  return unit.unitClass === 'cavalry' ? C('unit.radius.cavalry') : C('unit.radius.infantry');
}

export interface EffectiveWeapon {
  type: WeaponType;
  def: ReturnType<typeof weaponTypeDef>;
  tierMult: number;
  affinityApplies: boolean;
  sums: AffixSums;
  isFist: boolean;
  isRanged: boolean;
}

/**
 * 取实际使用的武器数值。fist（乡丁）以及近身搏斗中的弓手使用农锄数值：
 * atk 为 4，没有阶位倍率、相性加成和词条（D42 §6）。
 */
export function effectiveWeapon(unit: Pick<BattleUnit, 'weapon' | 'affinity'>, useFist: boolean): EffectiveWeapon {
  const baseType = unit.weapon.type;
  const fistMode = useFist || baseType === 'fist';
  const type: WeaponType = fistMode ? 'fist' : baseType;
  const def = weaponTypeDef(type);
  const sums = fistMode ? ZERO_AFFIX_SUMS : affixSums(unit.weapon.affixes);
  const tierMult = fistMode ? 1 : weaponTierDef(unit.weapon.tier).atkMult;
  return {
    type,
    def,
    tierMult,
    affinityApplies: !fistMode && unit.affinity === def.class,
    sums,
    isFist: fistMode,
    isRanged: def.ranged,
  };
}

export interface MaxHpInput {
  weapon: Pick<WeaponRef, 'affixes'>;
  attrs: AttrSet;
  realm: number;
  injury: number;
}

/** 最大生命（D42 §1）。 */
export function computeMaxHp(unit: MaxHpInput): number {
  const base = C('hp.base') + unit.attrs.vitality * C('hp.per_vitality');
  const hpPct = affixSums(unit.weapon.affixes).maxHpPct;
  return base * realmMult(unit.realm) * injuryMult(unit.injury) * (1 + hpPct);
}

export interface MoveSpeedInput extends MoraleActor {
  unitClass: UnitClass;
  weapon: Pick<WeaponRef, 'affixes'>;
  attrs: AttrSet;
  armor: ArmorRef;
  injury: number;
}

/** 移动速度（D42 §1）。溃逃时再 × rout.speed_mult。 */
export function computeMoveSpeed(unit: MoveSpeedInput): number {
  const base = unit.unitClass === 'cavalry' ? C('speed.cavalry') : C('speed.infantry');
  let v =
    base *
    (C('speed.agi_base') + unit.attrs.agility * C('speed.agi_per')) *
    injuryMult(unit.injury) *
    (1 + affixSums(unit.weapon.affixes).speedPct);

  if (unit.armor.type === 'heavy') v *= C('armor.heavy_speed_mult');
  const ms = moraleState(unit);
  if (ms === 'shaken') v *= C('morale.shaken_speed_mult');
  if (ms === 'routed') v *= C('rout.speed_mult');
  return v;
}

/** 实际攻击间隔（D42 §6）。重甲、高昂、词条均计入。 */
export function computeAttackInterval(unit: Pick<BattleUnit, 'weapon' | 'affinity' | 'attrs' | 'armor' | 'morale' | 'routed'>, useFist = false): number {
  const ew = effectiveWeapon(unit, useFist);
  let v =
    ew.def.interval *
    (C('interval.agi_base') - unit.attrs.agility * C('interval.agi_per')) *
    (1 + ew.sums.intervalPct);
  if (unit.armor.type === 'heavy') v *= C('armor.heavy_interval_mult');
  if (moraleState(unit) === 'high') v *= C('morale.high_interval_mult');
  return v;
}

export interface AttackValueInput extends Pick<BattleUnit, 'weapon' | 'affinity' | 'attrs' | 'realm' | 'injury' | 'fatigued'> {}

/** 攻击值（D42 §6）。 */
export function computeAttackValue(unit: AttackValueInput, useFist = false): number {
  const ew = effectiveWeapon(unit, useFist);
  let v =
    ew.def.atk *
    ew.tierMult *
    realmMult(unit.realm) *
    (ew.affinityApplies ? C('affinity.match_mult') : 1) *
    injuryMult(unit.injury) *
    (1 + ew.sums.atkPct);
  if (unit.fatigued) v *= C('fatigue.atk_mult');
  return v;
}

/** 实际攻击距离 / 射程（D42 §1）。近身搏斗的弓手改用 fist 的 range，不受词条影响。 */
export function computeAttackRange(unit: Pick<BattleUnit, 'weapon' | 'affinity'>, useFist = false): number {
  const ew = effectiveWeapon(unit, useFist);
  return ew.def.range * (1 + ew.sums.rangePct);
}

/** 破甲值（D42 §6）。fist 为 0。 */
export function computeAttackPen(unit: Pick<BattleUnit, 'weapon' | 'affinity'>, useFist = false): number {
  const ew = effectiveWeapon(unit, useFist);
  return ew.def.pen + ew.sums.penAdd;
}

export function computeArmorValue(armor: ArmorRef): number {
  if (armor.type === 'none') return 0;
  return armorValue(armor.type, armor.tier);
}

/** 战弓 / 劲弩的"近身搏斗"判定：自己 archer.melee_range 以内有可攻击目标。 */
export function isInMeleeBrawl(unit: BattleUnit, allUnits: readonly BattleUnit[]): boolean {
  if (unit.state !== 'active') return false;
  if (!isRangedWeapon(unit.weapon.type)) return false;
  const range = C('archer.melee_range');
  for (const other of allUnits) {
    if (other.side === unit.side) continue;
    if (other.state !== 'active' || other.routed) continue;
    if (dist(unit.pos, other.pos) <= range + 1e-9) return true;
  }
  return false;
}

export interface DamageOptions {
  /** 攻击者为弓手且处于近身搏斗（改用 fist 数值）。 */
  attackerMeleeBrawl?: boolean;
  /** 目标为处于近身搏斗的弓手（受到的伤害 × archer.melee_taken_mult）。 */
  targetInMeleeBrawl?: boolean;
  /** 攻击者是否在目标正面；不传时按位置与朝向计算（刀盾用）。 */
  attackerInTargetFront?: boolean;
  /** 本次命中是否为冲锋命中。不传时按攻击者 charging 状态。 */
  chargeHit?: boolean;
  /** 本次命中是否为拒马迎击（武器倍率用 polearm.brace_mult.<子类>）。 */
  brace?: boolean;
}

/** 伤害公式（D42 §6）。 */
export function computeDamage(attacker: BattleUnit, target: BattleUnit, opts: DamageOptions = {}): number {
  const useFist = !!opts.attackerMeleeBrawl;
  const ew = effectiveWeapon(attacker, useFist);
  const isRanged = ew.isRanged;

  let dmg = computeAttackValue(attacker, useFist);

  const aState = moraleState(attacker);
  if (aState === 'high') dmg *= C('morale.high_atk_mult');
  else if (aState === 'shaken') dmg *= C('morale.shaken_atk_mult');

  // 特性倍率：同一击最多一种
  const chargeHit = opts.chargeHit ?? (attacker.charging && !isRanged);
  if (chargeHit) {
    dmg *= C('cav.charge_mult');
  } else if (opts.brace) {
    const key = `polearm.brace_mult.${attacker.weapon.type}`;
    dmg *= C(key);
  } else if (ew.type === 'bow' && target.armor.type === 'none' && isRanged) {
    dmg *= C('bow.unarmored_mult');
  }

  // 刀盾：环首刀持有者受到正面远程攻击
  if (isRanged && target.weapon.type === 'ring_sword') {
    const inFront = opts.attackerInTargetFront ?? isInFront(target, attacker.pos);
    if (inFront) dmg *= C('blade.shield_ranged_mult');
  }

  // 目标动摇 / 目标处于近身搏斗
  if (moraleState(target) === 'shaken') dmg *= C('morale.shaken_taken_mult');
  if (opts.targetInMeleeBrawl) dmg *= C('archer.melee_taken_mult');

  // 减伤率
  let armorVal = computeArmorValue(target.armor);
  if (isRanged && target.armor.type === 'heavy') armorVal += C('armor.heavy_ranged_bonus');
  const pen = computeAttackPen(attacker, useFist);
  let reduction = (armorVal - pen) / 100;
  reduction = reduction < 0 ? 0 : reduction > C('armor.max_reduction') ? C('armor.max_reduction') : reduction;

  return dmg * (1 - reduction);
}

export interface InitialMoraleInput {
  attrs: Pick<AttrSet, 'courage'>;
  rank?: number;
  weapon: Pick<WeaponRef, 'affixes'>;
  fatigued?: boolean;
  hungry?: boolean;
}

/** 初始士气（D42 §7），限制在 1~100。敌方和乡勇没有军职、不会缺粮或疲劳。 */
export function computeInitialMorale(unit: InitialMoraleInput): number {
  let m =
    C('morale.init_base') +
    unit.attrs.courage * C('morale.init_per_courage') +
    ((unit.rank ?? 1) - 1) * C('morale.rank_bonus');
  if (unit.hungry) m += C('morale.hungry_penalty');
  if (unit.fatigued) m += C('fatigue.morale_penalty');
  m += affixSums(unit.weapon.affixes).moraleAdd;
  return Math.max(1, Math.min(100, m));
}
