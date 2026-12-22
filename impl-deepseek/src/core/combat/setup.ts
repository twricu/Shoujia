// 从 BattleSetup + 士兵/物品数据构造战斗：展开敌军模板、分配单位 ID、自动布阵与默认指令（D26 §2）。
import { C, enemyTemplateDef, weaponTypeDef } from '../../data/tables';
import { actualAttrs } from '../soldier';
import type {
  Affinity,
  ArmorType,
  BattleSetup,
  BattleSide,
  BattleUnit,
  Item,
  Soldier,
  UnitClass,
  WeaponType,
} from '../types';
import { deployUnitsForBattle } from './deployment';
import { makeBattleUnit, type BattleUnitInput } from './unit';
import { Battle, type BattleInitData } from './battle';

export interface BattleBuildContext {
  setup: BattleSetup;
  roster: Soldier[];
  items: Record<string, Item>;
}

function opposite(side: BattleSide): BattleSide {
  return side === 'attacker' ? 'defender' : 'attacker';
}

function makeEnemyUnit(args: {
  side: BattleSide;
  weapon: WeaponType;
  tier: number | null;
  armor: ArmorType;
  armorTier: number;
  realm: number;
  attrValue: number;
  isNamed: boolean;
  name?: string;
}): BattleUnit {
  const weaponType = args.weapon;
  const weaponClass = weaponTypeDef(weaponType).class;
  const affinity: Affinity | null =
    weaponClass === 'blade' || weaponClass === 'polearm' || weaponClass === 'archer' || weaponClass === 'cavalry'
      ? weaponClass
      : null;
  const input: BattleUnitInput = {
    side: args.side,
    isPlayer: false,
    soldierId: null,
    isNamed: args.isNamed,
    isMilitia: false,
    fatigued: false,
    attrs: {
      vitality: args.attrValue,
      agility: args.attrValue,
      courage: args.attrValue,
      intellect: args.attrValue,
    },
    realm: args.realm,
    injury: 0,
    rank: 1,
    affinity,
    weapon: {
      type: weaponType,
      tier: weaponType === 'fist' ? 0 : (args.tier ?? 1),
      affixes: [],
    },
    armor: { type: args.armor, tier: args.armorTier },
    ...(args.name !== undefined ? { name: args.name } : {}),
  };
  return makeBattleUnit(input);
}

export function buildBattleInit(ctx: BattleBuildContext): BattleInitData {
  const { setup, roster, items } = ctx;
  const playerSide = setup.playerSide;
  const enemySide = opposite(playerSide);
  const rosterById = new Map(roster.map((s) => [s.id, s]));

  // 出战士兵按 D20 §4.1 默认排序：军职高→低、境界高→低、入伍早→晚
  const soldiers: Soldier[] = [];
  for (const id of setup.playerSoldierIds) {
    const s = rosterById.get(id);
    if (!s) throw new Error(`BattleSetup 引用了不存在的士兵: ${id}`);
    soldiers.push(s);
  }
  soldiers.sort((a, b) => {
    if (a.rank !== b.rank) return b.rank - a.rank;
    if (a.realm !== b.realm) return b.realm - a.realm;
    if (a.enlistOrder !== b.enlistOrder) return a.enlistOrder - b.enlistOrder;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });

  const playerUnits: BattleUnit[] = [];

  for (const s of soldiers) {
    let weapon: BattleUnitInput['weapon'] = { type: 'fist', tier: 0, affixes: [] };
    if (s.weaponId) {
      const item = items[s.weaponId];
      if (!item || item.kind !== 'weapon' || !item.weaponType) {
        throw new Error(`士兵 ${s.id} 的武器物品无效: ${s.weaponId}`);
      }
      weapon = {
        type: item.weaponType,
        tier: item.tier,
        affixes: [...item.affixes],
        ...(item.uniqueId ? { uniqueId: item.uniqueId } : {}),
      };
    }
    let armor: NonNullable<BattleUnitInput['armor']> = { type: 'none', tier: 0 };
    if (s.armorId) {
      const item = items[s.armorId];
      if (!item || item.kind !== 'armor' || !item.armorType) {
        throw new Error(`士兵 ${s.id} 的甲胄物品无效: ${s.armorId}`);
      }
      armor = { type: item.armorType, tier: item.tier };
    }
    const attrs = actualAttrs(s);
    const fatigued = s.fatigue >= C('fatigue.max');
    playerUnits.push(
      makeBattleUnit({
        side: playerSide,
        isPlayer: true,
        soldierId: s.id,
        name: s.name,
        isNamed: false,
        isMilitia: false,
        fatigued,
        attrs,
        realm: s.realm,
        injury: s.injury,
        rank: s.rank,
        affinity: s.affinity,
        hungry: setup.hungry,
        weapon,
        armor,
      }),
    );
  }

  // 乡勇（坞壁）：长矛·坞壁等级·无甲·境界 1，不占出战人数
  const militiaCount = Math.max(0, Math.floor(setup.militia));
  for (let i = 0; i < militiaCount; i++) {
    const tier = Math.max(1, Math.floor(setup.militiaTier));
    playerUnits.push(
      makeBattleUnit({
        side: playerSide,
        isPlayer: true,
        soldierId: null,
        name: `乡勇${i + 1}`,
        isNamed: false,
        isMilitia: true,
        fatigued: false,
        attrs: {
          vitality: C('enemy.attr_default'),
          agility: C('enemy.attr_default'),
          courage: C('enemy.attr_default'),
          intellect: C('enemy.attr_default'),
        },
        realm: 1,
        injury: 0,
        rank: 1,
        affinity: 'polearm',
        hungry: false,
        weapon: { type: 'spear', tier, affixes: [] },
        armor: { type: 'none', tier: 0 },
      }),
    );
  }

  // 敌方：模板构成从第一行到最后一行 → 增长单位 → 具名首领
  const template = enemyTemplateDef(setup.enemyTemplateId);
  const enemyUnits: BattleUnit[] = [];
  for (const row of template.rows) {
    for (let i = 0; i < row.count; i++) {
      enemyUnits.push(
        makeEnemyUnit({
          side: enemySide,
          weapon: row.weapon as WeaponType,
          tier: row.tier,
          armor: row.armor as ArmorType,
          armorTier: row.armorTier,
          realm: row.realm,
          attrValue: C('enemy.attr_default'),
          isNamed: false,
        }),
      );
    }
  }
  const extra = Math.max(0, Math.floor(setup.enemyExtra));
  if (extra > 0 && template.rows.length > 0) {
    const growth = template.rows[0];
    for (let i = 0; i < extra; i++) {
      enemyUnits.push(
        makeEnemyUnit({
          side: enemySide,
          weapon: growth.weapon as WeaponType,
          tier: growth.tier,
          armor: growth.armor as ArmorType,
          armorTier: growth.armorTier,
          realm: growth.realm,
          attrValue: C('enemy.attr_default'),
          isNamed: false,
        }),
      );
    }
  }
  if (template.named) {
    const n = template.named;
    enemyUnits.push(
      makeEnemyUnit({
        side: enemySide,
        weapon: n.weapon as WeaponType,
        tier: n.tier,
        armor: n.armor as ArmorType,
        armorTier: n.armorTier,
        realm: n.realm,
        attrValue: C('enemy.attr_named'),
        isNamed: true,
        name: n.name,
      }),
    );
  }

  // 单位 ID：我方（士兵→乡勇）→ 敌方
  const allUnits = [...playerUnits, ...enemyUnits];
  allUnits.forEach((u, i) => {
    u.unitId = i + 1;
  });

  // 自动布阵
  deployUnitsForBattle(allUnits);

  // 默认指令
  for (const u of enemyUnits) {
    if (enemySide === 'attacker') {
      u.command = { type: 'attack', targetUnitId: null };
    } else {
      u.command = { type: 'hold', slot: { x: u.pos.x, y: u.pos.y }, arrived: true };
    }
  }

  let possessedUnitId: number | null = null;
  const soldierUnits = playerUnits.filter((u) => !u.isMilitia);
  if (setup.controlMode === 'possess') {
    let chosen = setup.possessedSoldierId
      ? soldierUnits.find((u) => u.soldierId === setup.possessedSoldierId)
      : undefined;
    if (!chosen) chosen = soldierUnits[0];
    if (chosen) possessedUnitId = chosen.unitId;
  }

  for (const u of playerUnits) {
    if (setup.controlMode === 'possess') {
      if (possessedUnitId !== null && u.unitId === possessedUnitId) {
        u.command = null;
      } else {
        u.command = { type: 'follow' };
      }
    } else {
      u.command = { type: 'hold', slot: { x: u.pos.x, y: u.pos.y }, arrived: true };
    }
  }

  return {
    siteId: setup.siteId,
    playerSide,
    controlMode: setup.controlMode,
    possessedUnitId,
    units: allUnits,
  };
}

export function buildBattleFromSetup(ctx: BattleBuildContext): Battle {
  return new Battle(buildBattleInit(ctx));
}
