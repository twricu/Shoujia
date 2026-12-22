import { describe, expect, it } from 'vitest';
import {
  applyArcherMeleeMorale,
  applyKillRewards,
  applyRearHitMorale,
} from '../src/core/combat/resolve';
import {
  applyDamageToTarget,
  changeMorale,
  moraleState,
  tickCooldowns,
} from '../src/core/combat/morale';
import { isInMeleeBrawl } from '../src/core/combat/formulas';
import { expectClose, std } from './helpers';

describe('D44 B 组：士气', () => {
  it('B01 初始士气：胆魄 60，士卒，不缺粮 → 70', () => {
    const u = std({ attrs: { courage: 60 }, rank: 1, morale: undefined });
    expectClose(u.morale, 70);
  });

  it('B02 胆魄 60，屯长（军职 3）→ 76；再加缺粮 → 61', () => {
    const normal = std({ attrs: { courage: 60 }, rank: 3, morale: undefined });
    const hungry = std({ attrs: { courage: 60 }, rank: 3, hungry: true, morale: undefined });
    expectClose(normal.morale, 76);
    expectClose(hungry.morale, 61);
  });

  it('B03 胆魄 100，校尉（军职 5）→ 100（被限制）', () => {
    const u = std({ attrs: { courage: 100 }, rank: 5, morale: undefined });
    expectClose(u.morale, 100);
  });

  it('B04 士气状态：80 高昂 / 79 正常 / 35 正常 / 34 动摇 / 1 动摇 / 0 溃逃', () => {
    expect(moraleState({ morale: 80, routed: false })).toBe('high');
    expect(moraleState({ morale: 79, routed: false })).toBe('normal');
    expect(moraleState({ morale: 35, routed: false })).toBe('normal');
    expect(moraleState({ morale: 34, routed: false })).toBe('shaken');
    expect(moraleState({ morale: 1, routed: false })).toBe('shaken');
    expect(moraleState({ morale: 0, routed: false })).toBe('routed');
  });

  it('B05 生命 100、士气 70：先受 55 伤害 → 60；再受 30 伤害 → 45', () => {
    const target = std({ morale: 70, hp: 100, maxHp: 100 });
    applyDamageToTarget(target, 55);
    expectClose(target.hp, 45);
    expectClose(target.morale, 60);
    applyDamageToTarget(target, 30);
    expectClose(target.hp, 15);
    expectClose(target.morale, 45);
  });

  it('B06 生命 100、士气 70，一击受 80 伤害 → 士气 45（两个事件都触发）', () => {
    const target = std({ morale: 70, hp: 100, maxHp: 100 });
    const res = applyDamageToTarget(target, 80);
    expect(res.fired).toEqual(['hp50', 'hp25']);
    expectClose(target.hp, 20);
    expectClose(target.morale, 45);
  });

  it('B07 附身单位士气 10，触发合计 −30 的事件 → 士气 1，不溃逃', () => {
    const target = std({ morale: 10, hp: 100, maxHp: 100 });
    changeMorale(target, -30, { possessed: true });
    expectClose(target.morale, 1);
    expect(target.routed).toBe(false);
    expect(target.state).toBe('active');
  });

  it('B08 胆魄 70、生命 100、士气 20，一击受 80 伤害 → 士气 0，溃逃', () => {
    const target = std({ attrs: { courage: 70 }, morale: 20, hp: 100, maxHp: 100 });
    const res = applyDamageToTarget(target, 80);
    expect(res.fired).toEqual(['hp50', 'hp25']);
    expectClose(target.hp, 20);
    expect(target.morale).toBe(0);
    expect(target.routed).toBe(true);
  });

  it('B10 溃逃、营救、击杀具名首领都不会改变无关单位的士气', () => {
    const x = std({ side: 'attacker', pos: { x: 40, y: 25 }, morale: 1, hp: 100, maxHp: 100 });
    const ally = std({ side: 'attacker', pos: { x: 41, y: 25 }, morale: 60 });
    const enemy = std({ side: 'defender', pos: { x: 42, y: 25 }, morale: 60 });
    const downedAlly = std({ side: 'attacker', pos: { x: 41.5, y: 26 }, morale: 60, state: 'downed' });
    const named = std({ side: 'defender', isNamed: true, morale: 60 });
    const killer = std({ side: 'attacker', morale: 60 });

    // X 在 (40,25) 因生命跨过 50% 溃逃
    applyDamageToTarget(x, 55);
    expect(x.routed).toBe(true);
    expect(x.morale).toBe(0);

    // 我方击杀敌方具名首领：只有击杀者的士气变化
    applyDamageToTarget(named, 999);
    applyKillRewards(killer, named);
    expect(killer.morale).toBe(65);
    expect(killer.namedKills).toBe(1);

    // 其他单位士气不变
    expect(ally.morale).toBe(60);
    expect(enemy.morale).toBe(60);
    expect(downedAlly.morale).toBe(60);
  });

  it('B11 背后受到近战攻击：0 秒 −8；1 秒不变；3.1 秒再 −8', () => {
    const target = std({ pos: { x: 10, y: 10 }, facing: 0, morale: 60, hp: 100, maxHp: 100 });
    const attackerPos = { x: 9, y: 10 };

    expect(applyRearHitMorale(target, attackerPos)).toBe(true);
    expectClose(target.morale, 52);

    for (let i = 0; i < 20; i++) tickCooldowns(target, 0.05); // 1 秒
    expect(applyRearHitMorale(target, attackerPos)).toBe(false);
    expectClose(target.morale, 52);

    for (let i = 0; i < 42; i++) tickCooldowns(target, 0.05); // 累计 3.1 秒
    expect(applyRearHitMorale(target, attackerPos)).toBe(true);
    expectClose(target.morale, 44);
  });

  it('B12 弓手持续近身搏斗 2.0 秒 → 士气 −4', () => {
    const archer = std({
      side: 'attacker',
      weapon: { type: 'bow', tier: 1 },
      pos: { x: 10, y: 10 },
      morale: 60,
    });
    const enemy = std({ side: 'defender', pos: { x: 11.9, y: 10 }, morale: 60 });
    expect(isInMeleeBrawl(archer, [archer, enemy])).toBe(true);
    for (let i = 0; i < 40; i++) applyArcherMeleeMorale(archer, 0.05);
    expectClose(archer.morale, 56);
  });

  it('B14 同一场出战：屯长与士卒胆魄都是 60 → 76 / 70（军职只加自己）', () => {
    const corporal = std({ attrs: { courage: 60 }, rank: 1, morale: undefined });
    const platoonLeader = std({ attrs: { courage: 60 }, rank: 3, morale: undefined });
    expectClose(platoonLeader.morale, 76);
    expectClose(corporal.morale, 70);
  });

  it('B15 胆魄 60、士卒：疲劳 3 → 55；疲劳 2 → 70', () => {
    const tired = std({ attrs: { courage: 60 }, rank: 1, fatigued: true, morale: undefined });
    const rested = std({ attrs: { courage: 60 }, rank: 1, fatigued: false, morale: undefined });
    expectClose(tired.morale, 55);
    expectClose(rested.morale, 70);
  });
});
