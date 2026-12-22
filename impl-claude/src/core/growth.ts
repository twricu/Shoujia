// 招募候选人的生成、修为与破境、生还率（D23）
import { ENUMS, K, NAMES, ORIGIN_LIST, realmDef, REALMS, RECRUIT, TRAIT_LIST } from '../data/tables';
import type { Rng } from './rng';
import type { Affinity, Candidate, Soldier } from './types';

const AFFINITIES = (Object.keys(ENUMS.unitClasses) as (Affinity | 'unarmed')[]).filter((c): c is Affinity => c !== 'unarmed');

/** 按资质等级生成一名候选人。抽取顺序：四维、忠义、悟性、相性、出身、特质、姓名 */
export function generateCandidate(quality: number, usedNames: ReadonlySet<string>, rng: Rng): Candidate {
  const q = RECRUIT[quality];
  const roll = (): number => rng.int(q.attrMin, q.attrMax);
  const vitality = roll();
  const agility = roll();
  const courage = roll();
  const intellect = roll();
  const loyalty = K['loyalty.init_base'] + rng.int(0, K['loyalty.init_rand']);
  const potential = rng.pick(q.potential);
  const affinity = rng.pick(AFFINITIES);
  const origin = rng.pick(ORIGIN_LIST).id;
  const traits = rng.float() < q.traitChance ? [rng.pick(TRAIT_LIST).id] : [];
  let name: string;
  do name = rng.pick(NAMES.surnames) + rng.pick(NAMES.givenNames); while (usedNames.has(name));
  return {
    name, origin, affinity, base: { vitality, agility, courage, loyalty, intellect }, potential, traits,
    realm: 1, cultivation: 0, rank: 1, merit: 0, injury: 0, weaponId: null, armorId: null,
  };
}

/** 一场战斗获得的修为（D42 §10） */
export const cultivationGain = (kills: number, win: boolean, intellect: number): number =>
  (K['cult.base'] + kills * K['cult.per_kill']) * (win ? K['cult.win_mult'] : 1) * (1 + intellect / K['cult.intellect_div']);

/** 加修为并连续破境，不超过悟性。返回破入的各个境界 */
export function gainCultivation(s: Soldier, amount: number): number[] {
  s.cultivation += amount;
  const reached: number[] = [];
  while (s.realm < s.potential && s.realm < REALMS.length && s.cultivation >= realmDef(s.realm + 1).cultThreshold) reached.push(++s.realm);
  return reached;
}

/** 胜利后倒地士兵的生还率（D42 §9） */
export const surviveChance = (vitality: number, injuryBefore: number): number =>
  Math.min(K['post.survive_base'] + vitality * K['post.survive_per_vitality'], K['post.survive_max']) * (injuryBefore === 3 ? K['post.survive_heavy_mult'] : 1);

/** 一场战斗里一名士兵的战功 */
export const meritGain = (kills: number, namedKills: number, win: boolean): number =>
  kills * K['merit.per_kill'] + namedKills * K['merit.named_kill'] + (win ? K['merit.win'] : 0);

export interface PrestigeGain { win: number; outnumber: number; named: number }
export const prestigeGain = (win: boolean, mine: number, enemy: number, namedKills: number): PrestigeGain => ({
  win: win ? K['prestige.win'] : 0,
  outnumber: win && enemy >= mine * K['prestige.outnumber_ratio'] ? K['prestige.outnumber'] : 0,
  named: namedKills * K['prestige.named_kill'],
});
