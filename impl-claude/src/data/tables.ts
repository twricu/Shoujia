// 读取 docs/tables/ 的配置表（D60 §8）。数值和名字只有这一个入口，代码里不另抄。
import constants from '../../../docs/tables/constants.json';
import enums from '../../../docs/tables/enums.json';
import weaponsJson from '../../../docs/tables/weapons.json';
import armorsJson from '../../../docs/tables/armors.json';
import realmsJson from '../../../docs/tables/realms.json';
import ranksJson from '../../../docs/tables/ranks.json';
import economyJson from '../../../docs/tables/economy.json';
import buildingsJson from '../../../docs/tables/buildings.json';
import recruitJson from '../../../docs/tables/recruit.json';
import mapJson from '../../../docs/tables/map.json';
import tilesJson from '../../../docs/tables/map_tiles.json';
import templatesJson from '../../../docs/tables/enemy_templates.json';
import uniquesJson from '../../../docs/tables/uniques.json';
import affixesJson from '../../../docs/tables/affixes.json';
import traitsJson from '../../../docs/tables/traits.json';
import originsJson from '../../../docs/tables/origins.json';
import namesJson from '../../../docs/tables/names.json';
import textsJson from '../../../docs/tables/texts.json';
import type {
  AffixId, ArmorType, AttrId, BuildingId, Cost, FactionId, ForgeArmor, ForgeWeapon, MapPointId,
  ResourceId, SiteId, SiteKind, TerrainId, UnitClass, WeaponType,
} from '../core/types';

type ByLevel<T> = Record<string, T>;

export const K = constants;
export const ENUMS = enums;
export const TEXTS = textsJson;
export const NAMES = namesJson;

export interface WeaponDef { name: string; class: UnitClass; atk: number; interval: number; range: number; pen: number; ranged: boolean; isItem: boolean }
export interface TierDef { name: string; color: string; atkMult: number; forgeable: boolean; unique: boolean }
export const WEAPONS = weaponsJson.types as Record<WeaponType, WeaponDef>;
export const TIERS = weaponsJson.tiers as ByLevel<TierDef>;
export const ARMORS = armorsJson.types as unknown as Record<ArmorType, { name: string; isItem: boolean; tiers: ByLevel<{ name: string; armor: number }> }>;

export interface RealmDef { realm: number; name: string; mult: number; cultThreshold: number }
export const REALMS = realmsJson.realms as RealmDef[];
export const realmDef = (r: number): RealmDef => REALMS[r - 1];
export interface RankDef { rank: number; name: string; meritReq: number; prestigeCost: number; cap: number | null; salary: number }
export const RANKS = ranksJson.ranks as RankDef[];
export const rankDef = (r: number): RankDef => RANKS[r - 1];

export interface CityLevelDef { slots: number; recruitCards: number; production: Cost; upgradeCost: Cost | null; upgradeTurns: number | null }
export const CITIES = economyJson.cities as unknown as ByLevel<CityLevelDef>;
export const WONDER_PRODUCTION = economyJson.wonderProduction as Record<SiteId, Cost>;
export const STAGE_CAPS = economyJson.stageCaps as ByLevel<{ roster: number; battle: number }>;
export const FORGE_WEAPONS = economyJson.forge.weapons as Record<ForgeWeapon, ByLevel<Cost>>;
export const FORGE_ARMORS = economyJson.forge.armors as Record<ForgeArmor, ByLevel<Cost>>;
export const START = economyJson.start as unknown as {
  turn: number; stage: 1 | 2; resources: Record<ResourceId, number>;
  roster: { count: number; quality: number; siteId: SiteId };
  armory: { kind: 'weapon' | 'armor'; weaponType?: ForgeWeapon; armorType?: ForgeArmor; tier: number; count: number }[];
};

export interface BuildingDef {
  name: string; on: 'city' | 'rural'; maxLevel: number; cost: Cost;
  byTerrain?: Partial<Record<TerrainId, ByLevel<Cost>>>;
  production?: ByLevel<Cost>;
  effect?: 'recruitQuality' | 'forgeTier' | 'heal' | 'militia';
}
export const BUILDINGS = buildingsJson.buildings as unknown as Record<BuildingId, BuildingDef>;
export const UPGRADE_COST = buildingsJson.upgradeCost as ByLevel<Cost>;
export const BUILD_TURNS = buildingsJson.buildTurns as Record<'city' | 'rural', { build: number; '2': number; '3': number }>;

export interface RecruitDef { attrMin: number; attrMax: number; potential: number[]; traitChance: number; cost: Cost }
export const RECRUIT = recruitJson.byQuality as ByLevel<RecruitDef>;

interface PointBase { id: MapPointId; name: string; region: 1 | 2; adjacent: MapPointId[]; hex: { col: number; row: number } }
export interface SiteDef extends PointBase {
  kind: SiteKind; terrain: TerrainId | null; level: 1 | 2 | 3 | null; owner: FactionId;
  garrison: string | null; buildings: { building: BuildingId; level: 1 | 2 | 3 }[];
}
export interface WaypointDef extends PointBase { raidSpawn: boolean }
export const SITES = mapJson.sites as unknown as SiteDef[];
export const WAYPOINTS = mapJson.waypoints as unknown as WaypointDef[];
export const POINTS: Record<MapPointId, SiteDef | WaypointDef> = Object.fromEntries([...SITES, ...WAYPOINTS].map((p) => [p.id, p]));
export const SITE: Record<SiteId, SiteDef> = Object.fromEntries(SITES.map((s) => [s.id, s]));
export interface FirstCapture { randomWeapons?: { tier: number; count: number }[]; uniques?: string[]; enterStage?: number; victory?: boolean }
export const FIRST_CAPTURE = mapJson.firstCapture as Record<SiteId, FirstCapture>;

export interface TileDef { col: number; row: number; kind: 'plain' | 'forest' | 'hill' | 'water' | 'pass' | 'city'; site: SiteId | null; region: 1 | 2 }
export const MAP_TILES = tilesJson as unknown as { cols: number; rows: number; tiles: TileDef[]; roads: { from: MapPointId; to: MapPointId; tiles: [number, number][] }[] };

export interface TemplateRow { weapon: WeaponType; tier: number | null; armor: ArmorType; armorTier: number; realm: number; count: number }
export interface TemplateDef { total: number; rows: TemplateRow[]; named: (Omit<TemplateRow, 'count'> & { name: string }) | null }
export const TEMPLATES = templatesJson.templates as unknown as Record<string, TemplateDef>;

export interface UniqueDef { id: string; name: string; tier: number; weaponType: ForgeWeapon; affixes: AffixId[]; mechanic: { id: string; name: string } | null; sourceSite: SiteId }
export const UNIQUES: Record<string, UniqueDef> = Object.fromEntries((uniquesJson.uniques as UniqueDef[]).map((u) => [u.id, u]));

export interface AffixEffect { atkPct?: number; intervalPct?: number; penAdd?: number; maxHpPct?: number; speedPct?: number; rangePct?: number; moraleAdd?: number }
export const AFFIX_LIST = affixesJson.affixes as { id: AffixId; name: string; effect: AffixEffect; weaponTypes: ForgeWeapon[] }[];
export const AFFIXES = Object.fromEntries(AFFIX_LIST.map((a) => [a.id, a])) as Record<AffixId, (typeof AFFIX_LIST)[number]>;

export interface ModDef { id: string; name: string; mods: Partial<Record<AttrId, number>>; desc: string; positive?: boolean }
export const TRAIT_LIST = traitsJson.traits as ModDef[];
export const TRAITS: Record<string, ModDef> = Object.fromEntries(TRAIT_LIST.map((t) => [t.id, t]));
export const ORIGIN_LIST = originsJson.origins as ModDef[];
export const ORIGINS: Record<string, ModDef> = Object.fromEntries(ORIGIN_LIST.map((o) => [o.id, o]));
