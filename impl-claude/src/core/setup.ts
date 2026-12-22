// 由战略状态或模板生成战斗单位（D26 §2、D21 §11、D62 §4）
import { ENUMS, K, TEMPLATES } from '../data/tables';
import { classOf, deploySide, initialCommand } from './battle';
import { actualAttr, computePanel, initialMorale } from './panel';
import type { AffixId, ArmorType, BattleSetup, BattleSide, BattleUnit, GameState, Item, Soldier, WeaponType } from './types';

export interface UnitSpec {
  unitId: number;
  side: BattleSide;
  isPlayer: boolean;
  weapon: WeaponType;
  tier?: number;
  affixes?: AffixId[];
  uniqueId?: string | null;
  armor?: ArmorType;
  armorTier?: number;
  affinity?: BattleUnit['affinity'];
  attrs?: Partial<BattleUnit['attrs']>;
  rank?: number;
  realm?: number;
  injury?: number;
  hungry?: boolean;
  fatigued?: boolean;
  soldierId?: number | null;
  name?: string | null;
  isNamed?: boolean;
  isMilitia?: boolean;
}

/** 生成一个满血、初始士气、还没布阵的单位 */
export function makeUnit(s: UnitSpec): BattleUnit {
  const d = K['enemy.attr_default'];
  const unitClass = classOf(s.weapon);
  const u: BattleUnit = {
    unitId: s.unitId, side: s.side, isPlayer: s.isPlayer, soldierId: s.soldierId ?? null,
    isNamed: s.isNamed ?? false, isMilitia: s.isMilitia ?? false, fatigued: s.fatigued ?? false,
    unitClass, name: s.name ?? null,
    weapon: { type: s.weapon, tier: s.weapon === 'fist' ? 0 : s.tier ?? 1, affixes: s.affixes ?? [], uniqueId: s.uniqueId ?? null },
    armor: { type: s.armor ?? 'none', tier: s.armorTier ?? 0 },
    affinity: s.affinity === undefined ? (unitClass === 'unarmed' ? null : unitClass) : s.affinity,
    attrs: { vitality: d, agility: d, courage: d, intellect: d, ...s.attrs },
    rank: s.rank ?? 1, realm: s.realm ?? 1, injury: s.injury ?? 0,
    pos: { x: 0, y: 0 }, facing: { x: s.side === 'attacker' ? 1 : -1, y: 0 },
    hp: 0, maxHp: 0, morale: 0, state: 'active', routed: false, command: null,
    attackCooldown: 0, braceCooldown: 0, chargeTimer: 0, charging: false,
    hp50Fired: false, hp25Fired: false, rearHitCooldown: 0, kills: 0, namedKills: 0,
  };
  u.maxHp = u.hp = computePanel(u).maxHp;
  u.morale = initialMorale({ courage: u.attrs.courage, rank: u.rank, hungry: s.hungry ?? false, fatigued: u.fatigued, affixes: u.weapon.affixes });
  return u;
}

/** 布阵并下达开战时的命令 */
export function deployAll(units: BattleUnit[]): BattleUnit[] {
  deploySide(units, 'attacker');
  deploySide(units, 'defender');
  for (const u of units) u.command = initialCommand(u);
  return units;
}

/** 守军或游寇：模板逐行展开，然后是增长单位，最后是具名首领 */
export function templateUnits(templateId: string, extra: number, side: BattleSide, firstId: number): BattleUnit[] {
  const t = TEMPLATES[templateId];
  const rows = [...t.rows.flatMap((r) => Array.from({ length: r.count }, () => r)), ...Array.from({ length: extra }, () => t.rows[0])];
  const units = rows.map((r, i) => makeUnit({ unitId: firstId + i, side, isPlayer: false, weapon: r.weapon, tier: r.tier ?? 0, armor: r.armor, armorTier: r.armorTier, realm: r.realm }));
  if (t.named) {
    const v = K['enemy.attr_named'];
    units.push(makeUnit({
      unitId: firstId + units.length, side, isPlayer: false, weapon: t.named.weapon, tier: t.named.tier ?? 0, armor: t.named.armor, armorTier: t.named.armorTier,
      realm: t.named.realm, isNamed: true, name: t.named.name, attrs: { vitality: v, agility: v, courage: v, intellect: v },
    }));
  }
  return units;
}

/** 默认出战顺序（D20 §4.1）：军职从高到低、境界从高到低、入伍从早到晚 */
export const sortForBattle = (list: Soldier[]): Soldier[] =>
  [...list].sort((a, b) => b.rank - a.rank || b.realm - a.realm || a.enlistOrder - b.enlistOrder);

/** 一名士兵的战斗单位；战前准备和士兵详情也用它算面板 */
export function soldierUnit(s: Soldier, items: Record<number, Item>, hungry: boolean, unitId = 0, side: BattleSide = 'attacker'): BattleUnit {
  const w = s.weaponId === null ? null : items[s.weaponId];
  const a = s.armorId === null ? null : items[s.armorId];
  return makeUnit({
    unitId, side, isPlayer: true, soldierId: s.id, name: s.name,
    weapon: w?.weaponType ?? 'fist', tier: w?.tier, affixes: w ? [...w.affixes] : [], uniqueId: w?.uniqueId ?? null,
    armor: a?.armorType ?? 'none', armorTier: a?.tier ?? 0, affinity: s.affinity,
    attrs: { vitality: actualAttr(s, 'vitality'), agility: actualAttr(s, 'agility'), courage: actualAttr(s, 'courage'), intellect: actualAttr(s, 'intellect') },
    rank: s.rank, realm: s.realm, injury: s.injury, fatigued: s.fatigue >= K['fatigue.max'], hungry,
  });
}

export function buildBattleUnits(state: GameState, setup: BattleSetup): BattleUnit[] {
  const enemySide: BattleSide = setup.playerSide === 'attacker' ? 'defender' : 'attacker';
  const chosen = sortForBattle(state.roster.filter((s) => setup.playerSoldierIds.includes(s.id)));
  const mine = chosen.map((s, i) => soldierUnit(s, state.items, setup.hungry, i + 1, setup.playerSide));
  for (let i = 0; i < setup.militia; i++) {
    mine.push(makeUnit({ unitId: mine.length + 1, side: setup.playerSide, isPlayer: true, isMilitia: true, name: '乡勇', weapon: 'spear', tier: setup.militiaTier }));
  }
  return deployAll([...mine, ...templateUnits(setup.enemyTemplateId, setup.enemyExtra, enemySide, mine.length + 1)]);
}

export const className = (c: keyof typeof ENUMS.unitClasses): string => ENUMS.unitClasses[c].name;
