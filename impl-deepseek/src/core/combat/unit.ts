// 战斗单位构造：统一初始化面板、初始士气与冷却（D62 §4、D26 §2）。
import type {
  Affinity,
  AffixId,
  ArmorType,
  AttrSet,
  BattleCommand,
  BattleSide,
  BattleUnit,
  UnitClass,
  UnitState,
  WeaponType,
} from '../types';
import { computeInitialMorale, computeMaxHp, unitClassFromWeapon } from './formulas';

export interface BattleUnitInput {
  unitId?: number;
  side?: BattleSide;
  isPlayer?: boolean;
  soldierId?: string | null;
  isNamed?: boolean;
  isMilitia?: boolean;
  fatigued?: boolean;
  name?: string;
  unitClass?: UnitClass;
  weapon?: { type: WeaponType; tier?: number; affixes?: AffixId[]; uniqueId?: string };
  armor?: { type: ArmorType; tier?: number };
  attrs?: Partial<AttrSet>;
  realm?: number;
  injury?: number;
  rank?: number;
  affinity?: Affinity | null;
  hungry?: boolean;
  pos?: { x: number; y: number };
  facing?: number;
  hp?: number;
  maxHp?: number;
  morale?: number;
  state?: UnitState;
  routed?: boolean;
  command?: BattleCommand | null;
  attackCooldown?: number;
  braceCooldown?: number;
  chargeTimer?: number;
  charging?: boolean;
  hp50Fired?: boolean;
  hp25Fired?: boolean;
  rearHitCooldown?: number;
  kills?: number;
  namedKills?: number;
}

const STANDARD_ATTRS: AttrSet = { vitality: 50, agility: 50, courage: 50, intellect: 50 };

export function makeBattleUnit(input: BattleUnitInput = {}): BattleUnit {
  const attrs: AttrSet = { ...STANDARD_ATTRS, ...(input.attrs ?? {}) };
  const weaponType: WeaponType = input.weapon?.type ?? 'ring_sword';
  const weapon = {
    type: weaponType,
    tier: weaponType === 'fist' ? 0 : (input.weapon?.tier ?? 1),
    affixes: [...(input.weapon?.affixes ?? [])],
    ...(input.weapon?.uniqueId ? { uniqueId: input.weapon.uniqueId } : {}),
  };
  const armorType: ArmorType = input.armor?.type ?? 'none';
  const armor = {
    type: armorType,
    tier: armorType === 'none' ? 0 : (input.armor?.tier ?? 1),
  };
  const realm = input.realm ?? 1;
  const injury = input.injury ?? 0;
  const rank = input.rank ?? 1;
  const fatigued = input.fatigued ?? false;
  const unitClass = input.unitClass ?? unitClassFromWeapon(weaponType);
  const defaultAffinity: Affinity | null =
    unitClass === 'archer' ? 'blade' : unitClass === 'unarmed' ? null : 'archer';
  const affinity = input.affinity !== undefined ? input.affinity : defaultAffinity;
  const state = input.state ?? 'active';
  const maxHp = input.maxHp ?? computeMaxHp({ weapon, attrs, realm, injury });
  const hp = input.hp ?? (state === 'downed' ? 0 : maxHp);
  const morale =
    input.morale ??
    computeInitialMorale({
      attrs,
      rank,
      weapon,
      fatigued,
      hungry: input.hungry ?? false,
    });

  return {
    unitId: input.unitId ?? 0,
    side: input.side ?? 'attacker',
    isPlayer: input.isPlayer ?? false,
    soldierId: input.soldierId ?? null,
    isNamed: input.isNamed ?? false,
    isMilitia: input.isMilitia ?? false,
    fatigued,
    unitClass,
    weapon,
    armor,
    attrs,
    realm,
    injury,
    pos: input.pos ? { x: input.pos.x, y: input.pos.y } : { x: 0, y: 0 },
    facing: input.facing ?? 0,
    hp,
    maxHp,
    morale,
    state,
    routed: input.routed ?? false,
    command: input.command !== undefined ? input.command : null,
    attackCooldown: input.attackCooldown ?? 0,
    braceCooldown: input.braceCooldown ?? 0,
    chargeTimer: input.chargeTimer ?? 0,
    charging: input.charging ?? false,
    hp50Fired: input.hp50Fired ?? false,
    hp25Fired: input.hp25Fired ?? false,
    rearHitCooldown: input.rearHitCooldown ?? 0,
    kills: input.kills ?? 0,
    namedKills: input.namedKills ?? 0,
    ...(input.name !== undefined ? { name: input.name } : {}),
    rank,
    affinity,
  };
}
