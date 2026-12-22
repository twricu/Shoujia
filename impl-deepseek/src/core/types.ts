// 枚举与数据结构，对照 D40、D62。

export type ResourceId = 'grain' | 'coin' | 'iron' | 'wood' | 'stone' | 'prestige';
export type SiteKind = 'city' | 'rural' | 'wonder';
export type TerrainId = 'plain' | 'forest' | 'hill' | 'river' | 'pass';
export type BuildingId =
  | 'farm'
  | 'lumber'
  | 'mine'
  | 'quarry'
  | 'market'
  | 'barracks'
  | 'forge'
  | 'office'
  | 'granary'
  | 'infirmary'
  | 'wall';
export type FactionId = 'player' | 'neutral' | 'xianwei' | 'warlord_a' | 'warlord_b' | 'junshou';

export type UnitClass = 'unarmed' | 'blade' | 'polearm' | 'archer' | 'cavalry';
export type WeaponType = 'fist' | 'ring_sword' | 'spear' | 'ji' | 'bow' | 'crossbow' | 'lance';
export type ArmorType = 'none' | 'light' | 'heavy';
export type Affinity = 'blade' | 'polearm' | 'archer' | 'cavalry';
export type AffixId = 'sharp' | 'swift' | 'piercing' | 'tough' | 'gale' | 'reach' | 'valor';
export type SoldierId = string;
export type ItemId = string;
export type SiteId = string;
export type TraitId = string;
export type OriginId = string;

export type ControlMode = 'possess' | 'command';
export type CommandType = 'attack' | 'follow' | 'hold';
export type MoraleState = 'high' | 'normal' | 'shaken' | 'routed';
export type UnitState = 'active' | 'downed' | 'fled';
export type BattleSide = 'attacker' | 'defender';
export type BattleOutcome = 'attacker_win' | 'defender_win' | 'player_retreat';

export interface AttrSet {
  vitality: number;
  agility: number;
  courage: number;
  intellect: number;
}

export interface Soldier {
  id: SoldierId;
  name: string;
  origin: OriginId;
  affinity: Affinity;
  base: {
    vitality: number;
    agility: number;
    courage: number;
    loyalty: number;
    intellect: number;
  };
  potential: number;
  traits: TraitId[];
  realm: number;
  cultivation: number;
  rank: number;
  merit: number;
  injury: 0 | 1 | 2 | 3;
  fatigue: 0 | 1 | 2 | 3;
  fatigueSteps: number;
  siteId: SiteId | null;
  weaponId: ItemId | null;
  armorId: ItemId | null;
  enlistOrder: number;
  stats: { battles: number; kills: number; namedKills: number };
}

export interface Item {
  id: ItemId;
  kind: 'weapon' | 'armor';
  weaponType?: WeaponType;
  armorType?: 'light' | 'heavy';
  tier: 1 | 2 | 3 | 4 | 5;
  affixes: AffixId[];
  uniqueId?: string;
}

export interface BattleSetup {
  siteId: SiteId;
  playerSide: BattleSide;
  controlMode: ControlMode;
  possessedSoldierId: SoldierId | null;
  playerSoldierIds: SoldierId[];
  enemyTemplateId: string;
  enemyExtra: number;
  hungry: boolean;
  militia: number;
  militiaTier: number;
}

export interface WeaponRef {
  type: WeaponType;
  tier: number;
  affixes: AffixId[];
  uniqueId?: string;
}

export interface ArmorRef {
  type: ArmorType;
  tier: number;
}

export type BattleCommand =
  | { type: 'attack'; targetUnitId: number | null }
  | { type: 'follow' }
  | { type: 'hold'; slot: { x: number; y: number }; arrived: boolean };

export interface BattleUnit {
  unitId: number;
  side: BattleSide;
  isPlayer: boolean;
  soldierId: SoldierId | null;
  isNamed: boolean;
  isMilitia: boolean;
  fatigued: boolean;
  unitClass: UnitClass;
  weapon: WeaponRef;
  armor: ArmorRef;
  attrs: AttrSet;
  realm: number;
  injury: number;
  pos: { x: number; y: number };
  facing: number;
  hp: number;
  maxHp: number;
  morale: number;
  state: UnitState;
  routed: boolean;
  command: BattleCommand | null;
  attackCooldown: number;
  braceCooldown: number;
  chargeTimer: number;
  charging: boolean;
  hp50Fired: boolean;
  hp25Fired: boolean;
  rearHitCooldown: number;
  kills: number;
  namedKills: number;
  // 以下为展示/士气计算所需的补充字段（D62 允许实现方调整）
  name?: string;
  rank: number;
  affinity: Affinity | null;
}

export interface PlayerUnitResult {
  soldierId: SoldierId;
  final: 'alive' | 'downed' | 'fled';
  kills: number;
  namedKills: number;
}

export interface EnemyDownedInfo {
  weaponType: WeaponType;
  weaponTier: number;
  armorType: ArmorType;
  armorTier: number;
  isNamed: boolean;
}

export interface BattleResult {
  outcome: BattleOutcome;
  durationSec: number;
  initialCounts: { player: number; enemy: number };
  playerUnits: PlayerUnitResult[];
  enemyDowned: EnemyDownedInfo[];
}
