// 模型清单与颜色（D63）。文件路径只从 manifest.json 取。
import manifestJson from '../../../assets/manifest.json';
import paletteJson from '../../../assets/palette.json';
import type { ArmorType, FactionId, WeaponType } from '../core/types';

export interface RigSpec { file: string; bones: string[]; sockets: string[] }
export interface ClipInfo { layer: string; loop: boolean; duration: number; hitAt?: number }
interface Manifest {
  unit: {
    body: RigSpec & { lower: { idle: string; move: string; mounted: string }; upperRout: string; down: string; clips: Record<string, ClipInfo> };
    horse: RigSpec & { idle: string; move: string; down: string };
  };
  weapons: Record<WeaponType, { file: string; upperIdle: string; upperAttack: string; mount?: 'horse' }>;
  armors: Record<ArmorType, { file: string } | null>;
  map: Record<string, { file: string }>;
}
export const manifest = manifestJson as unknown as Manifest;
export const palette = paletteJson as unknown as {
  factions: Record<FactionId, string>;
  weaponMetal: Record<string, string>;
  tierTrim: Record<string, string>;
  armorPlate: Record<Exclude<ArmorType, 'none'>, Record<string, string>>;
  tiles: Record<string, string>;
};
/** 攻击动作打中那一刻（秒） */
export const hitDelay = (w: WeaponType): number => manifest.unit.body.clips[manifest.weapons[w].upperAttack].hitAt ?? 0.2;
