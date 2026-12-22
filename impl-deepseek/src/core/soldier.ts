// 士兵面板属性：基础值 + 出身 + 特质，限制在 attr.min ~ attr.max（D23 §1、D42 §1）。
import { C, originDef, traitDef } from '../data/tables';
import { clamp } from './combat/geometry';
import type { AttrSet, Soldier } from './types';

const ATTR_KEYS = ['vitality', 'agility', 'courage', 'intellect'] as const;

export function actualAttrs(soldier: Soldier): AttrSet {
  const result: AttrSet = {
    vitality: soldier.base.vitality,
    agility: soldier.base.agility,
    courage: soldier.base.courage,
    intellect: soldier.base.intellect,
  };
  const addMods = (mods: Record<string, number>) => {
    for (const key of ATTR_KEYS) {
      const delta = mods[key];
      if (typeof delta === 'number') result[key] += delta;
    }
  };
  addMods(originDef(soldier.origin).mods);
  for (const traitId of soldier.traits) addMods(traitDef(traitId).mods);
  const min = C('attr.min');
  const max = C('attr.max');
  for (const key of ATTR_KEYS) result[key] = clamp(result[key], min, max);
  return result;
}
