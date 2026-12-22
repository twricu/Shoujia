import { describe, expect, it } from 'vitest';
import { applyHit, attackInterval, stepBattle } from '../src/core/battle';
import { computePanel } from '../src/core/panel';
import { battle, dmg, enemy, near, std, unit } from './helpers';

const heavy = (tier: number) => ({ armor: 'heavy' as const, armorTier: tier });
const light = (tier: number) => ({ armor: 'light' as const, armorTier: tier });

describe('A 组：单次伤害与面板', () => {
  it('A01 环首刀1 攻击无甲目标', () => near(dmg(std(), enemy()), 10));
  it('A02 攻击者相性一致', () => near(dmg(std({ affinity: 'blade' }), enemy()), 11.5));
  it('A03 战弓1 射击无甲目标', () => near(dmg(std({ weapon: 'bow' }), enemy({ pos: { x: 50, y: 25 }, weapon: 'spear' })), 9.1));
  it('A04 战弓1 射击轻1 目标', () => near(dmg(std({ weapon: 'bow' }), enemy(light(1))), 5.95));
  it('A05 战弓1 射击重1 目标', () => near(dmg(std({ weapon: 'bow' }), enemy(heavy(1))), 3.5));
  it('A06 劲弩1 射击重1 目标', () => near(dmg(std({ weapon: 'crossbow' }), enemy(heavy(1))), 12.75));
  it('A07 战弓1 射击手持环首刀的无甲目标，攻击者在正面', () => near(dmg(std({ weapon: 'bow' }), enemy({ facing: { x: -1, y: 0 } })), 3.64));
  it('A08 同 A07，攻击者不在正面', () => {
    near(dmg(std({ weapon: 'bow' }), enemy()), 9.1);
    near(dmg(std({ weapon: 'bow' }), enemy({ facing: { x: 1, y: 0 } })), 9.1);
  });
  it('A09 战戟1 近战攻击重1 目标', () => near(dmg(std({ weapon: 'ji' }), enemy(heavy(1))), 11.4));
  it('A10 百炼环首刀、锻骨、相性一致，攻击轻2 目标', () => near(dmg(std({ tier: 2, realm: 3, affinity: 'blade' }), enemy(light(2))), 16.494));
  it('A11 冲锋状态的骑槊1 攻击无甲目标', () => {
    near(dmg(std({ weapon: 'lance' }), enemy(), { special: 'charge' }), 19.8);
    const b = battle([std({ weapon: 'lance', charging: true, chargeTimer: 2, command: { type: 'attack', targetUnitId: 2 } }), enemy({ pos: { x: 41.5, y: 25 } })]);
    stepBattle(b);
    near(100 - unit(b, 2).hp, 19.8);
    expect(unit(b, 1).charging).toBe(false);
  });
  const braceCase = (weapon: 'spear' | 'ji', armor: object) => {
    const b = battle([
      std({ weapon, facing: { x: 1, y: 0 } }),
      enemy({ weapon: 'lance', ...armor, pos: { x: 42.8, y: 25 }, facing: { x: 0, y: 1 }, charging: true, chargeTimer: 3, command: { type: 'attack', targetUnitId: 1 } }),
    ]);
    unit(b, 1).attackCooldown = 9; // 只看迎击这一下
    const hp = unit(b, 2).hp;
    stepBattle(b);
    return { dealt: hp - unit(b, 2).hp, target: unit(b, 2) };
  };
  it('A12 长矛1 迎击穿轻1 的冲锋骑兵', () => {
    const r = braceCase('spear', light(1));
    near(r.dealt, 12.15);
    expect(r.target.charging).toBe(false);
    near(r.target.morale, 45);
  });
  it('A13 战戟1 迎击穿重1 的冲锋骑兵', () => near(braceCase('ji', heavy(1)).dealt, 22.8));
  it('A14 攻击者轻伤', () => near(dmg(std({ injury: 2 }), enemy()), 7.5));
  it('A15 攻击者高昂', () => near(dmg(std({ morale: 85 }), enemy()), 11));
  it('A16 双方都动摇', () => near(dmg(std({ morale: 20 }), enemy({ morale: 20 })), 9.6));
  it('A17 近身搏斗的弓手攻击无甲目标，并被环首刀1 攻击', () => {
    const b = battle([
      std({ weapon: 'bow', side: 'defender', isPlayer: false, unitId: 2, pos: { x: 41, y: 25 }, command: { type: 'attack', targetUnitId: 1 } }),
      std({ unitId: 1, command: { type: 'attack', targetUnitId: 2 } }),
    ]);
    stepBattle(b);
    near(100 - unit(b, 1).hp, 4);
    near(100 - unit(b, 2).hp, 12);
  });
  it('A18 3 阶环首刀带锋利', () => near(dmg(std({ tier: 3, affixes: ['sharp'] }), enemy()), 16.5));
  it('A19 3 阶劲弩带破甲，射击重2 目标', () => near(dmg(std({ weapon: 'crossbow', tier: 3, affixes: ['piercing'] }), enemy(heavy(2))), 19.125));
  it('A20 乡丁攻击重2 目标', () => near(dmg(std({ weapon: 'fist' }), enemy(heavy(2))), 2.4));
  it('A22 最大生命', () => {
    near(computePanel(std()).maxHp, 100);
    near(computePanel(std({ realm: 3 })).maxHp, 135);
    near(computePanel(std({ injury: 3 })).maxHp, 60);
    near(computePanel(std({ affixes: ['tough'] })).maxHp, 110);
  });
  it('A23 移动速度', () => {
    near(computePanel(std()).speed, 3);
    near(computePanel(std({ attrs: { agility: 100 } })).speed, 3.6);
    near(computePanel(std({ weapon: 'lance', ...heavy(1) })).speed, 5.4);
  });
  it('A24 攻击间隔', () => {
    const interval = (u: ReturnType<typeof std>) => attackInterval(u, computePanel(u), false);
    near(interval(std()), 1.2);
    near(interval(std({ attrs: { agility: 100 } })), 0.96);
    near(interval(std({ ...heavy(1), morale: 85 })), 1.188);
  });
  it('A25 环首刀1 攻击重3 目标', () => near(dmg(std(), enemy(heavy(3))), 5.7));
  it('A26 两条锋利相加为 +20%', () => near(dmg(std({ affixes: ['sharp', 'sharp'] }), enemy()), 12));
  it('A27 疲劳到上限的攻击者', () => near(dmg(std({ fatigued: true }), enemy()), 8.5));
});

describe('F 组中战斗核心已经实现的部分（M3 才验收）', () => {
  it('F01 疾风', () => near(computePanel(std({ affixes: ['gale'] })).speed, 3.24));
  it('F02 修远', () => {
    near(computePanel(std({ weapon: 'spear', affixes: ['reach'] })).range, 2.42);
    const bow = computePanel(std({ weapon: 'bow', affixes: ['reach'] }));
    near(bow.range, 19.8);
    near(bow.fist.range, 1);
  });
  it('F04 鸣鸿击杀回血，不超过上限', () => {
    for (const [hp, after] of [[50, 70], [90, 100]]) {
      const b = battle([std({ uniqueId: 'minghong', tier: 5, hp }), enemy({ hp: 5 })]);
      applyHit(b, unit(b, 1), unit(b, 2), 10, { melee: true, rear: false });
      near(unit(b, 1).hp, after);
    }
  });
  it('F05 回血不会重置"首次低于 50%"', () => {
    const b = battle([std({ uniqueId: 'minghong', tier: 5 }), enemy({ hp: 5 })]);
    const [u, e] = [unit(b, 1), unit(b, 2)];
    applyHit(b, e, u, 60, { melee: true, rear: false });
    near(u.morale, 50);
    applyHit(b, u, e, 10, { melee: true, rear: false });
    near(u.hp, 60);
    applyHit(b, e, u, 15, { melee: true, rear: false });
    near(u.morale, 55); // 60 − 10 + 5（击杀），第二次不再扣
  });
  it('F06 F07 乌号远程命中扣士气', () => {
    const hit = (morale: number, hp: number, melee: boolean) => {
      const b = battle([std({ weapon: 'bow', uniqueId: 'wuhao', tier: 5 }), enemy({ morale, hp, maxHp: hp })]);
      applyHit(b, unit(b, 1), unit(b, 2), 10, { melee, rear: false });
      return unit(b, 2).morale;
    };
    near(hit(60, 100, false), 56);
    near(hit(60, 5, false), 60);
    near(hit(60, 100, true), 60);
    near(hit(3, 100, false), 0);
  });
});
