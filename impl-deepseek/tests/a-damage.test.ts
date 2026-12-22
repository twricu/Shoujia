import { describe, expect, it } from 'vitest';
import {
  computeAttackInterval,
  computeDamage,
  computeMaxHp,
  computeMoveSpeed,
  isInMeleeBrawl,
} from '../src/core/combat/formulas';
import type { ArmorType, WeaponType } from '../src/core/types';
import { expectClose, std, testBattle } from './helpers';

function braceScenario(polearmWeapon: 'spear' | 'ji', armor: ArmorType, armorTier = 1) {
  const polearm = std({
    weapon: { type: polearmWeapon, tier: 1 },
    pos: { x: 22, y: 25 },
    facing: Math.PI,
    attackCooldown: 999, // 排除普通攻击，只观察迎击
    command: { type: 'hold', slot: { x: 22, y: 25 }, arrived: true },
  });
  const cavalry = std({
    weapon: { type: 'lance', tier: 1 },
    armor: { type: armor, tier: armorTier },
    pos: { x: 20, y: 25 },
    facing: 0,
    charging: true,
    chargeTimer: 2,
    command: { type: 'attack', targetUnitId: null },
  });
  const battle = testBattle({ playerSide: 'defender', controlMode: 'command', player: [polearm], enemy: [cavalry] });
  battle.step();
  return { battle, polearm, cavalry };
}

describe('D44 A 组：单次伤害与面板', () => {
  it('A01 环首刀1 攻击无甲目标 → 10.000', () => {
    expectClose(computeDamage(std(), std()), 10);
  });

  it('A02 同 A01，攻击者相性一致 → 11.500', () => {
    expectClose(computeDamage(std({ affinity: 'blade' }), std()), 11.5);
  });

  it('A03 战弓1 射击无甲目标 → 9.100', () => {
    expectClose(computeDamage(std({ weapon: { type: 'bow', tier: 1 } }), std()), 9.1);
  });

  it('A04 战弓1 射击轻1 目标 → 5.950', () => {
    const target = std({ armor: { type: 'light', tier: 1 } });
    expectClose(computeDamage(std({ weapon: { type: 'bow', tier: 1 } }), target), 5.95);
  });

  it('A05 战弓1 射击重1 目标 → 3.500', () => {
    const target = std({ armor: { type: 'heavy', tier: 1 } });
    expectClose(computeDamage(std({ weapon: { type: 'bow', tier: 1 } }), target), 3.5);
  });

  it('A06 劲弩1 射击重1 目标 → 12.750', () => {
    const target = std({ armor: { type: 'heavy', tier: 1 } });
    expectClose(computeDamage(std({ weapon: { type: 'crossbow', tier: 1 } }), target), 12.75);
  });

  it('A07 战弓1 射击持环首刀无甲目标，攻击者在正面 → 3.640', () => {
    const target = std({ weapon: { type: 'ring_sword', tier: 1 }, pos: { x: 10, y: 10 }, facing: 0 });
    const attacker = std({ weapon: { type: 'bow', tier: 1 }, pos: { x: 11, y: 10 } });
    expectClose(computeDamage(attacker, target), 3.64);
  });

  it('A08 同 A07，攻击者不在目标正面 → 9.100', () => {
    const target = std({ weapon: { type: 'ring_sword', tier: 1 }, pos: { x: 10, y: 10 }, facing: 0 });
    const attacker = std({ weapon: { type: 'bow', tier: 1 }, pos: { x: 9, y: 10 } });
    expectClose(computeDamage(attacker, target), 9.1);
  });

  it('A09 战戟1 近战攻击重1 目标 → 11.400', () => {
    const target = std({ armor: { type: 'heavy', tier: 1 } });
    expectClose(computeDamage(std({ weapon: { type: 'ji', tier: 1 } }), target), 11.4);
  });

  it('A10 环首刀2、境界3、相性一致，攻击轻2 目标 → 16.494', () => {
    const attacker = std({
      weapon: { type: 'ring_sword', tier: 2 },
      realm: 3,
      affinity: 'blade',
    });
    const target = std({ armor: { type: 'light', tier: 2 } });
    expectClose(computeDamage(attacker, target), 16.494);
  });

  it('A11 处于冲锋状态的骑槊1 攻击无甲目标 → 19.800', () => {
    const attacker = std({ weapon: { type: 'lance', tier: 1 }, charging: true });
    expectClose(computeDamage(attacker, std()), 19.8);
  });

  it('A12 长矛1 迎击穿轻1 的冲锋骑兵 → 12.150；结束冲锋；士气 −15', () => {
    const { cavalry } = braceScenario('spear', 'light', 1);
    expectClose(100 - cavalry.hp, 12.15);
    expect(cavalry.charging).toBe(false);
    expectClose(cavalry.morale, 45, 0.001);
  });

  it('A13 战戟1 迎击穿重1 的冲锋骑兵 → 22.800', () => {
    const { cavalry } = braceScenario('ji', 'heavy', 1);
    expectClose(100 - cavalry.hp, 22.8);
    expect(cavalry.charging).toBe(false);
    expectClose(cavalry.morale, 45, 0.001);
  });

  it('A14 攻击者轻伤（伤势 2），环首刀1 攻击无甲目标 → 7.500', () => {
    expectClose(computeDamage(std({ injury: 2 }), std()), 7.5);
  });

  it('A15 攻击者士气 85（高昂）→ 11.000', () => {
    expectClose(computeDamage(std({ morale: 85 }), std()), 11);
  });

  it('A16 攻击者与目标士气 20（都动摇）→ 9.600', () => {
    expectClose(computeDamage(std({ morale: 20 }), std({ morale: 20 })), 9.6);
  });

  it('A17 近身搏斗的弓手攻击无甲目标 → 4.000；另一环首刀攻击该弓手 → 12.000', () => {
    const archer = std({ weapon: { type: 'bow', tier: 1 }, side: 'attacker', pos: { x: 10, y: 10 }, facing: 0 });
    const sword = std({ weapon: { type: 'ring_sword', tier: 1 }, side: 'defender', pos: { x: 11, y: 10 } });
    const dummy = std({ armor: { type: 'none', tier: 0 }, side: 'defender', pos: { x: 30, y: 30 } });
    const brawl = isInMeleeBrawl(archer, [archer, sword, dummy]);
    expect(brawl).toBe(true);
    expectClose(computeDamage(archer, dummy, { attackerMeleeBrawl: brawl }), 4.0);
    expectClose(computeDamage(sword, archer, { targetInMeleeBrawl: brawl }), 12.0);
  });

  it('A18 3 阶环首刀带锋利，攻击无甲目标 → 16.500', () => {
    expectClose(computeDamage(std({ weapon: { type: 'ring_sword', tier: 3, affixes: ['sharp'] } }), std()), 16.5);
  });

  it('A19 3 阶劲弩带破甲，射击重2 目标 → 19.125', () => {
    const attacker = std({ weapon: { type: 'crossbow', tier: 3, affixes: ['piercing'] } });
    const target = std({ armor: { type: 'heavy', tier: 2 } });
    expectClose(computeDamage(attacker, target), 19.125);
  });

  it('A20 乡丁（农锄）攻击重2 目标 → 2.400', () => {
    const attacker = std({ weapon: { type: 'fist' } });
    const target = std({ armor: { type: 'heavy', tier: 2 } });
    expectClose(computeDamage(attacker, target), 2.4);
  });

  it('A25 环首刀1 攻击重3 目标 → 5.700', () => {
    const target = std({ armor: { type: 'heavy', tier: 3 } });
    expectClose(computeDamage(std(), target), 5.7);
  });

  it('A26 环首刀1 带 2 条锋利 → 12.000（相加而非相乘）', () => {
    const attacker = std({ weapon: { type: 'ring_sword', tier: 1, affixes: ['sharp', 'sharp'] } });
    expectClose(computeDamage(attacker, std()), 12);
  });

  it('A27 疲劳 3 的标准单位攻击标准单位 → 8.500', () => {
    expectClose(computeDamage(std({ fatigued: true }), std()), 8.5);
  });

  it('A22 最大生命：100 / 135 / 60 / 110', () => {
    expectClose(computeMaxHp(std()), 100);
    expectClose(computeMaxHp(std({ realm: 3 })), 135);
    expectClose(computeMaxHp(std({ injury: 3 })), 60);
    expectClose(computeMaxHp(std({ weapon: { type: 'ring_sword', tier: 1, affixes: ['tough'] } })), 110);
  });

  it('A23 移动速度：3.000 / 3.600 / 5.400', () => {
    expectClose(computeMoveSpeed(std({ attrs: { agility: 50 } })), 3.0);
    expectClose(computeMoveSpeed(std({ attrs: { agility: 100 } })), 3.6);
    expectClose(
      computeMoveSpeed(
        std({
          weapon: { type: 'lance' as WeaponType, tier: 1 },
          attrs: { agility: 50 },
          armor: { type: 'heavy', tier: 1 },
        }),
      ),
      5.4,
    );
  });

  it('A24 攻击间隔（环首刀）：1.200 / 0.960 / 1.188', () => {
    expectClose(computeAttackInterval(std({ attrs: { agility: 50 } })), 1.2);
    expectClose(computeAttackInterval(std({ attrs: { agility: 100 } })), 0.96);
    expectClose(
      computeAttackInterval(
        std({
          attrs: { agility: 50 },
          armor: { type: 'heavy', tier: 1 },
          morale: 85,
        }),
      ),
      1.188,
    );
  });
});
