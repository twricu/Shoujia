// 数据表只读加载层：所有数值与名录均直接来自 docs/tables/，不在代码中抄写。
import constantsJson from '../../../docs/tables/constants.json';
import enumsJson from '../../../docs/tables/enums.json';
import weaponsJson from '../../../docs/tables/weapons.json';
import armorsJson from '../../../docs/tables/armors.json';
import realmsJson from '../../../docs/tables/realms.json';
import ranksJson from '../../../docs/tables/ranks.json';
import economyJson from '../../../docs/tables/economy.json';
import buildingsJson from '../../../docs/tables/buildings.json';
import recruitJson from '../../../docs/tables/recruit.json';
import enemyTemplatesJson from '../../../docs/tables/enemy_templates.json';
import uniquesJson from '../../../docs/tables/uniques.json';
import affixesJson from '../../../docs/tables/affixes.json';
import traitsJson from '../../../docs/tables/traits.json';
import originsJson from '../../../docs/tables/origins.json';
import namesJson from '../../../docs/tables/names.json';

export interface WeaponTypeDef {
  name: string;
  class: string;
  atk: number;
  interval: number;
  range: number;
  pen: number;
  ranged: boolean;
  isItem: boolean;
}

export interface WeaponTierDef {
  name: string;
  color: string;
  atkMult: number;
  forgeable: boolean;
  unique: boolean;
}

export interface ArmorTierDef {
  name: string;
  armor: number;
}

export interface ArmorTypeDef {
  name: string;
  isItem: boolean;
  tiers: Record<string, ArmorTierDef>;
}

export interface RealmDef {
  realm: number;
  name: string;
  mult: number;
  cultThreshold: number;
}

export interface AffixDef {
  id: string;
  name: string;
  effect: {
    atkPct?: number;
    intervalPct?: number;
    penAdd?: number;
    maxHpPct?: number;
    speedPct?: number;
    rangePct?: number;
    moraleAdd?: number;
  };
  weaponTypes: string[];
}

export interface TraitDef {
  id: string;
  name: string;
  positive: boolean;
  mods: Record<string, number>;
  desc: string;
}

export interface OriginDef {
  id: string;
  name: string;
  mods: Record<string, number>;
  desc: string;
}

export interface EnemyTemplateRow {
  weapon: string;
  tier: number | null;
  armor: string;
  armorTier: number;
  realm: number;
  count: number;
}

export interface EnemyNamedDef {
  name: string;
  weapon: string;
  tier: number;
  armor: string;
  armorTier: number;
  realm: number;
}

export interface EnemyTemplateDef {
  total: number;
  rows: EnemyTemplateRow[];
  named: EnemyNamedDef | null;
}

export interface UniqueDef {
  id: string;
  name: string;
  tier: number;
  weaponType: string;
  affixes: string[];
  mechanic: { id: string; name: string } | null;
  sourceSite: string;
}

export const constantsTable = constantsJson as Record<string, unknown>;
export const enums = enumsJson as {
  resources: Record<string, string>;
  siteKinds: Record<string, { name: string; levelNames: Record<string, string> | null }>;
  terrains: Record<string, string>;
  buildings: Record<string, string>;
  factions: Record<string, { name: string }>;
  unitClasses: Record<string, { name: string; selectKey: string | null; deployOrder: number }>;
  slots: Record<string, { name: string }>;
  moraleStates: Record<string, string>;
  injuries: Record<string, string>;
  controlModes: Record<string, string>;
  commands: Record<string, string>;
};

export const weaponsTable = weaponsJson as {
  types: Record<string, WeaponTypeDef>;
  tiers: Record<string, WeaponTierDef>;
};

export const armorsTable = armorsJson as { types: Record<string, ArmorTypeDef> };

export const realmsTable = realmsJson as { realms: RealmDef[] };

export const ranksTable = ranksJson as unknown as {
  ranks: { rank: number; name: string; merit: number | null; prestige: number | null; limit: number | null; salary: number }[];
};

export const economyTable = economyJson as Record<string, unknown> & {
  cities: Record<string, { slots: number; recruitCards: number; production: Record<string, number>; upgradeCost: Record<string, number> | null; upgradeTurns: number | null }>;
  wonderProduction: Record<string, Record<string, number>>;
  stageCaps: Record<string, { roster: number; battle: number }>;
  forge: { weapons: Record<string, Record<string, Record<string, number>>>; armors: Record<string, Record<string, Record<string, number>>> };
  start: {
    turn: number;
    stage: number;
    resources: Record<string, number>;
    roster: { count: number; quality: number; siteId: string };
    armory: { kind: string; weaponType?: string; tier?: number; count: number }[];
  };
};

export const buildingsTable = buildingsJson as Record<string, unknown>;
export const recruitTable = recruitJson as Record<string, unknown> & {
  byQuality: Record<string, { attrMin: number; attrMax: number; potential: number[]; traitChance: number; cost: Record<string, number> }>;
};

export const enemyTemplatesTable = enemyTemplatesJson as {
  raidByStage: Record<string, string>;
  templates: Record<string, EnemyTemplateDef>;
};

export const uniquesTable = uniquesJson as { uniques: UniqueDef[] };
export const affixesTable = affixesJson as { affixes: AffixDef[] };
export const traitsTable = traitsJson as unknown as { traits: TraitDef[] };
export const originsTable = originsJson as unknown as { origins: OriginDef[] };
export const namesTable = namesJson as { surnames: string[]; givenNames: string[] };

/** 以字符串键取 D42 单值常数（数值）。 */
export function C(key: string): number {
  const v = constantsTable[key];
  if (typeof v !== 'number') {
    throw new Error(`constants.json 缺少数值键: ${key}`);
  }
  return v;
}

/** 取数组型常数（如 injury.mult）。 */
export function CArr(key: string): number[] {
  const v = constantsTable[key];
  if (!Array.isArray(v)) {
    throw new Error(`constants.json 缺少数组键: ${key}`);
  }
  return v as number[];
}

export function weaponTypeDef(type: string): WeaponTypeDef {
  const def = weaponsTable.types[type];
  if (!def) throw new Error(`未知武器子类: ${type}`);
  return def;
}

export function weaponTierDef(tier: number): WeaponTierDef {
  const def = weaponsTable.tiers[String(tier)];
  if (!def) throw new Error(`未知武器阶位: ${tier}`);
  return def;
}

export function realmDef(realm: number): RealmDef {
  const def = realmsTable.realms.find((r) => r.realm === realm);
  if (!def) throw new Error(`未知境界: ${realm}`);
  return def;
}

export function armorTypeDef(type: string): ArmorTypeDef {
  const def = armorsTable.types[type];
  if (!def) throw new Error(`未知甲胄类型: ${type}`);
  return def;
}

export function armorValue(type: string, tier: number): number {
  const def = armorTypeDef(type);
  const t = def.tiers[String(tier)];
  if (!t) throw new Error(`未知甲胄阶位: ${type} ${tier}`);
  return t.armor;
}

export function enemyTemplateDef(id: string): EnemyTemplateDef {
  const def = enemyTemplatesTable.templates[id];
  if (!def) throw new Error(`未知敌军模板: ${id}`);
  return def;
}

export function affixDef(id: string): AffixDef {
  const def = affixesTable.affixes.find((a) => a.id === id);
  if (!def) throw new Error(`未知词条: ${id}`);
  return def;
}

export function traitDef(id: string): TraitDef {
  const def = traitsTable.traits.find((t) => t.id === id);
  if (!def) throw new Error(`未知特质: ${id}`);
  return def;
}

export function originDef(id: string): OriginDef {
  const def = originsTable.origins.find((o) => o.id === id);
  if (!def) throw new Error(`未知出身: ${id}`);
  return def;
}

export function uniqueDef(id: string): UniqueDef | undefined {
  return uniquesTable.uniques.find((u) => u.id === id);
}
