// 数据模型（D62）。枚举取值见 D40。全部是纯数据，可以直接转成 JSON。

export type ResourceId = 'grain' | 'coin' | 'iron' | 'wood' | 'stone' | 'prestige';
export type Cost = Partial<Record<ResourceId, number>>;
export type SiteId = string;
export type MapPointId = string;
export type SoldierId = number;
export type ItemId = number;
export type FactionId = 'player' | 'neutral' | 'xianwei' | 'warlord_a' | 'warlord_b' | 'junshou';
export type SiteKind = 'city' | 'rural' | 'wonder';
export type TerrainId = 'plain' | 'forest' | 'hill' | 'river' | 'pass';
export type BuildingId =
  | 'farm' | 'lumber' | 'mine' | 'quarry' | 'market'
  | 'barracks' | 'forge' | 'office' | 'granary' | 'infirmary' | 'wall';
export type UnitClass = 'unarmed' | 'blade' | 'polearm' | 'archer' | 'cavalry';
export type Affinity = Exclude<UnitClass, 'unarmed'>;
export type WeaponType = 'fist' | 'ring_sword' | 'spear' | 'ji' | 'bow' | 'crossbow' | 'lance';
export type ForgeWeapon = Exclude<WeaponType, 'fist'>;
export type ArmorType = 'none' | 'light' | 'heavy';
export type ForgeArmor = Exclude<ArmorType, 'none'>;
export type SlotId = 'weapon' | 'armor';
export type AffixId = 'sharp' | 'swift' | 'piercing' | 'tough' | 'gale' | 'reach' | 'valor';
export type AttrId = 'vitality' | 'agility' | 'courage' | 'loyalty' | 'intellect';
export type TraitId = string;
export type OriginId = string;
export type Injury = 0 | 1 | 2 | 3;

// ---------- 战略 ----------

export interface GameState {
  saveVersion: 1;
  turn: number;
  stage: 1 | 2;
  outcome: 'ongoing' | 'victory' | 'defeat';
  resources: Record<ResourceId, number>;
  turnFlags: { hungry: boolean; unpaid: boolean };
  sites: Record<SiteId, SiteState>;
  roster: Soldier[];
  marches: March[];
  raids: never[]; // M1 不含游寇；字段保留是为了和 D62 的存档结构一致
  items: Record<ItemId, Item>;
  armoryItemIds: ItemId[];
  counters: { nextSoldierId: number; nextItemId: number; nextEnlistOrder: number; nextMarchId: number; nextRaidId: number };
  rngState: number;
}

export interface SiteState {
  id: SiteId;
  level: 1 | 2 | 3 | null;
  owner: FactionId;
  garrisonTemplateId: string | null;
  slots: (BuildingSlot | null)[];
  construction: Construction | null;
  recruitPool: Candidate[];
  firstCaptureDone: boolean;
  lostItemIds: ItemId[];
}

export interface BuildingSlot {
  building: BuildingId;
  level: 0 | 1 | 2 | 3; // 0 = 新建施工中
  spentWood: number;
  spentStone: number;
}

export interface Construction {
  kind: 'build' | 'upgrade_building' | 'upgrade_city';
  slotIndex: number | null;
  turnsLeft: number;
  cost: Cost;
}

export interface March {
  id: number;
  soldierIds: SoldierId[];
  originSiteId: SiteId;
  targetSiteId: SiteId;
  at: MapPointId;
  prevAt: MapPointId | null;
}

export interface Soldier {
  id: SoldierId;
  name: string;
  origin: OriginId;
  affinity: Affinity;
  base: Record<AttrId, number>;
  potential: number;
  traits: TraitId[];
  realm: number;
  cultivation: number;
  rank: number;
  merit: number;
  injury: Injury;
  fatigue: 0 | 1 | 2 | 3;
  fatigueSteps: number;
  siteId: SiteId | null;
  weaponId: ItemId | null;
  armorId: ItemId | null;
  enlistOrder: number;
  stats: { battles: number; kills: number; namedKills: number };
}

export type Candidate = Omit<Soldier, 'id' | 'enlistOrder' | 'stats' | 'siteId' | 'fatigue' | 'fatigueSteps'>;

export interface Item {
  id: ItemId;
  kind: SlotId;
  weaponType?: ForgeWeapon;
  armorType?: ForgeArmor;
  tier: number;
  affixes: AffixId[];
  uniqueId?: string;
}

// ---------- 战斗 ----------

export type BattleSide = 'attacker' | 'defender';
export interface Vec { x: number; y: number }

export interface BattleSetup {
  siteId: SiteId;
  playerSide: BattleSide;
  playerSoldierIds: SoldierId[];
  enemyTemplateId: string;
  enemyExtra: number;
  hungry: boolean;
  militia: number;
  militiaTier: number;
}

export type UnitCommand =
  | { type: 'attack'; targetUnitId: number | null }
  | { type: 'hold'; slot: Vec; arrived: boolean };

export interface BattleUnit {
  unitId: number;
  side: BattleSide;
  isPlayer: boolean;
  soldierId: SoldierId | null;
  isNamed: boolean;
  isMilitia: boolean;
  fatigued: boolean;
  unitClass: UnitClass;
  name: string | null;
  weapon: { type: WeaponType; tier: number; affixes: AffixId[]; uniqueId: string | null };
  armor: { type: ArmorType; tier: number };
  affinity: Affinity | null;
  attrs: { vitality: number; agility: number; courage: number; intellect: number };
  rank: number;
  realm: number;
  injury: number;
  pos: Vec;
  facing: Vec;
  hp: number;
  maxHp: number;
  morale: number;
  state: 'active' | 'downed' | 'fled';
  routed: boolean;
  command: UnitCommand | null;
  attackCooldown: number;
  braceCooldown: number;
  chargeTimer: number;
  charging: boolean;
  hp50Fired: boolean;
  hp25Fired: boolean;
  rearHitCooldown: number;
  kills: number;
  namedKills: number;
}

export type BattleOutcome = 'attacker_win' | 'defender_win' | 'player_retreat';

export interface BattleResult {
  outcome: BattleOutcome;
  durationSec: number;
  initialCounts: { player: number; enemy: number };
  playerUnits: { soldierId: SoldierId; final: 'alive' | 'downed' | 'fled'; kills: number; namedKills: number }[];
  enemyDowned: { weaponType: WeaponType; weaponTier: number; armorType: ArmorType; armorTier: number; isNamed: boolean }[];
}

export type PlayerCommand =
  | { type: 'attack'; unitIds: number[]; targetUnitId: number }
  | { type: 'hold'; unitIds: number[]; x: number; y: number }
  | { type: 'retreat' };

export interface BattleSnapshot {
  tick: number;
  units: { id: number; x: number; y: number; hp: number; morale: number; state: string }[];
}

export interface BattleRecord {
  version: 1;
  name: string;
  units: BattleUnit[];
  playerSide: BattleSide;
  inputs: { tick: number; command: PlayerCommand }[];
  snapshots: BattleSnapshot[];
  result: BattleResult;
}
