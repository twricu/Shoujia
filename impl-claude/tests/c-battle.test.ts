import { describe, expect, it } from 'vitest';
import { applyCommand, battleResult, commandAt, runBattle, selectUnits, stepBattle } from '../src/core/battle';
import { deployAll, makeUnit } from '../src/core/setup';
import type { BattleSide } from '../src/core/types';
import { battle, enemy, near, std, unit } from './helpers';

const blades = (n: number, side: BattleSide, isPlayer: boolean, from = 1) =>
  Array.from({ length: n }, (_, i) => makeUnit({ unitId: from + i, side, isPlayer, weapon: 'ring_sword' }));

describe('C 组：战斗流程', () => {
  it('C01 敌方全部倒地', () => {
    const b = battle([std({ command: { type: 'attack', targetUnitId: 2 } }), enemy({ hp: 5 })]);
    stepBattle(b);
    expect(b.outcome).toBe('attacker_win');
    expect(battleResult(b).enemyDowned).toHaveLength(1);
  });
  it('C02 敌方全部溃逃但还在场上', () => {
    const b = battle([std(), enemy({ morale: 0, pos: { x: 60, y: 25 } })]);
    stepBattle(b);
    expect(b.outcome).toBe('attacker_win');
    expect(unit(b, 2).state).toBe('fled');
  });
  it('C03 300 秒日暮鸣金，防守方胜', () => {
    const b = runBattle([std({ pos: { x: 5, y: 25 } }), enemy({ pos: { x: 75, y: 25 } })], 'attacker');
    expect(b.outcome).toBe('defender_win');
    near(battleResult(b).durationSec, 300);
  });
  it('C04 双方同一步被击溃，防守方胜', () => {
    const b = battle([std({ morale: 0 }), enemy({ morale: 0, pos: { x: 60, y: 25 } })]);
    stepBattle(b);
    expect(b.outcome).toBe('defender_win');
  });
  it('C05 玩家撤退', () => {
    const b = battle([std(), enemy({ pos: { x: 70, y: 25 } })]);
    applyCommand(b, { type: 'retreat' });
    expect(b.outcome).toBe('player_retreat');
  });
  it('C08 冲锋骑兵从背后命中戟士，不触发迎击', () => {
    const b = battle([
      std({ weapon: 'lance', charging: true, chargeTimer: 3, pos: { x: 40, y: 25 }, command: { type: 'attack', targetUnitId: 2 } }),
      enemy({ weapon: 'spear', facing: { x: 1, y: 0 }, pos: { x: 41.8, y: 25 }, command: { type: 'attack', targetUnitId: 1 } }),
    ]);
    unit(b, 2).attackCooldown = 9;
    const hp = unit(b, 1).hp;
    stepBattle(b);
    near(unit(b, 1).hp, hp);
    near(100 - unit(b, 2).hp, 19.8);
    near(unit(b, 2).braceCooldown, 0);
    near(unit(b, 2).pos.x, 43.8); // 被击退 2 米
    near(unit(b, 2).morale, 60 - 10 - 8); // 遭冲锋、背后受击
  });
  it('C09 移动 1.95 秒后攻击没有冲锋倍率，移动满 2 秒才有', () => {
    const run = (steps: number) => {
      const b = battle([std({ weapon: 'lance', pos: { x: 10, y: 25 } }), enemy({ weapon: 'fist', pos: { x: 78, y: 45 } })], 'attacker');
      unit(b, 1).command = { type: 'hold', slot: { x: 60, y: 25 }, arrived: false };
      for (let i = 0; i < steps; i++) stepBattle(b);
      const at = unit(b, 1).pos;
      unit(b, 2).pos = { x: at.x + 1.5, y: at.y };
      unit(b, 2).facing = { x: 0, y: 1 };
      unit(b, 1).command = { type: 'attack', targetUnitId: 2 };
      stepBattle(b);
      return 100 - unit(b, 2).hp;
    };
    near(run(39), 9);
    near(run(40), 19.8);
  });
  it('C10 守军在 15 米以内才改为进攻', () => {
    const run = (gap: number) => {
      const b = battle([std({ pos: { x: 40, y: 25 } }), enemy({ pos: { x: 40 + gap, y: 25 } }), enemy({ unitId: 3, pos: { x: 75, y: 25 } })]);
      stepBattle(b);
      return b.units.filter((u) => !u.isPlayer).map((u) => u.command?.type);
    };
    expect(run(15.1)).toEqual(['hold', 'hold']);
    expect(run(15)).toEqual(['attack', 'attack']);
  });
  const layout = (side: BattleSide) => deployAll(blades(10, side, side === 'attacker')).map((u) => [u.pos.x, u.pos.y]);
  it('C11 进攻方布阵', () => {
    const p = layout('attacker');
    expect(p.slice(0, 8)).toEqual(Array.from({ length: 8 }, (_, i) => [14, 19.75 + i * 1.5]));
    expect(p.slice(8)).toEqual([[12, 24.25], [12, 25.75]]);
  });
  it('C12 防守方布阵', () => {
    const p = layout('defender');
    expect(p.slice(0, 8).every(([x]) => x === 66)).toBe(true);
    expect(p.slice(8)).toEqual([[68, 24.25], [68, 25.75]]);
  });
  it('C13 同一步互相击倒，各记 1 次击杀', () => {
    const b = battle([std({ hp: 10, command: { type: 'attack', targetUnitId: 2 } }), enemy({ hp: 10, command: { type: 'attack', targetUnitId: 1 } })]);
    stepBattle(b);
    expect(b.units.map((u) => [u.state, u.kills])).toEqual([['downed', 1], ['downed', 1]]);
    expect(b.outcome).toBe('defender_win');
  });
  it('C14 同一步两人打中同一目标，击杀归 ID 小的', () => {
    const cmd = { type: 'attack' as const, targetUnitId: 6 };
    const b = battle([std({ unitId: 3, command: { ...cmd } }), std({ unitId: 5, pos: { x: 42, y: 25 }, command: { ...cmd } }), enemy({ unitId: 6, hp: 10 }), enemy({ unitId: 7, pos: { x: 70, y: 40 } })]);
    stepBattle(b);
    expect([unit(b, 3).kills, unit(b, 5).kills]).toEqual([1, 0]);
    near(unit(b, 3).attackCooldown, 1.2);
    near(unit(b, 5).attackCooldown, 1.2);
  });
  it('C15 开战时不下命令，我方全体坚守原地', () => {
    const units = deployAll([...blades(5, 'attacker', true), ...blades(5, 'defender', false, 6)]);
    const b = battle(units);
    for (let i = 0; i < 200; i++) stepBattle(b);
    expect(b.units.map((u) => u.command?.type)).toEqual(Array(10).fill('hold'));
    expect(b.units.map((u) => u.pos)).toEqual(units.map((u) => u.pos));
  });
  it('C16 坚守的站位', () => {
    const b = battle(deployAll([...blades(7, 'attacker', true), ...blades(1, 'defender', false, 8)]));
    applyCommand(b, { type: 'hold', unitIds: [7, 6, 5, 4, 3, 2, 1], x: 40, y: 25 });
    const slots = b.units.slice(0, 7).map((u) => (u.command?.type === 'hold' ? [u.command.slot.x, u.command.slot.y] : null));
    expect(slots).toEqual([[40, 22], [40, 23.5], [40, 25], [40, 26.5], [40, 28], [38.5, 24.25], [38.5, 25.75]]);
  });
});

describe('输入（D26 §4）', () => {
  it('右键附近有敌人时进攻，否则坚守；点在场外先移回场内', () => {
    const b = battle([std(), std({ unitId: 3, weapon: 'fist', pos: { x: 30, y: 25 } }), enemy({ pos: { x: 60, y: 25 } })]);
    expect(selectUnits(b, null)).toEqual([1, 3]);
    expect(selectUnits(b, 'blade')).toEqual([1]);
    expect(commandAt(b, [1], 60.9, 25)).toMatchObject({ type: 'attack', targetUnitId: 2 });
    expect(commandAt(b, [1], 61.1, 25)).toMatchObject({ type: 'hold' });
    expect(commandAt(b, [1], -5, 60)).toMatchObject({ type: 'hold', x: 0, y: 50 });
    expect(commandAt(b, [], 60, 25)).toBeNull();
  });
});
