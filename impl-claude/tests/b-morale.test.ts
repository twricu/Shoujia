import { describe, expect, it } from 'vitest';
import { applyHit, stepBattle } from '../src/core/battle';
import { initialMorale, moraleState } from '../src/core/panel';
import { battle, enemy, near, std, unit } from './helpers';

const init = (courage: number, rank: number, o: { hungry?: boolean; fatigued?: boolean } = {}) =>
  initialMorale({ courage, rank, hungry: o.hungry ?? false, fatigued: o.fatigued ?? false, affixes: [] });
const front = { melee: true, rear: false };

describe('B 组：士气', () => {
  it('B01 士卒，胆魄 60', () => near(init(60, 1), 70));
  it('B02 屯长；再加缺粮', () => { near(init(60, 3), 76); near(init(60, 3, { hungry: true }), 61); });
  it('B03 上限 100', () => near(init(100, 5), 100));
  it('B04 士气对应的状态', () => expect([80, 79, 35, 34, 1, 0].map(moraleState)).toEqual(['high', 'normal', 'normal', 'shaken', 'shaken', 'routed']));
  it('B05 先受 55 点，再受 30 点', () => {
    const b = battle([std(), enemy({ hp: 100, maxHp: 100, morale: 70 })]);
    applyHit(b, unit(b, 1), unit(b, 2), 55, front);
    near(unit(b, 2).morale, 60);
    applyHit(b, unit(b, 1), unit(b, 2), 30, front);
    near(unit(b, 2).morale, 45);
  });
  it('B06 一击 80 点，两个事件都触发', () => {
    const b = battle([std(), enemy({ hp: 100, maxHp: 100, morale: 70 })]);
    applyHit(b, unit(b, 1), unit(b, 2), 80, front);
    near(unit(b, 2).morale, 45);
  });
  it('B08 士气降到 0 就溃逃', () => {
    const b = battle([std({ pos: { x: 10, y: 25 } }), enemy({ hp: 100, maxHp: 100, morale: 20, attrs: { courage: 70 } }), enemy({ unitId: 3, pos: { x: 60, y: 25 } })]);
    applyHit(b, unit(b, 1), unit(b, 2), 80, front);
    near(unit(b, 2).morale, 0);
    stepBattle(b);
    expect(unit(b, 2).routed).toBe(true);
    expect(unit(b, 2).command).toBeNull();
  });
  it('B10 溃逃、倒地、击杀首领都不影响旁人的士气', () => {
    const b = battle([
      std({ unitId: 1, pos: { x: 40, y: 25 }, morale: 0 }),
      std({ unitId: 2, pos: { x: 41, y: 25 } }),
      std({ unitId: 3, pos: { x: 40, y: 26 }, hp: 5 }),
      std({ unitId: 4, pos: { x: 44, y: 25 } }),
      enemy({ unitId: 5, pos: { x: 42, y: 25 }, hp: 5, isNamed: true }),
      enemy({ unitId: 6, pos: { x: 60, y: 45 } }),
    ]);
    applyHit(b, unit(b, 6), unit(b, 3), 10, { melee: false, rear: false });
    applyHit(b, unit(b, 4), unit(b, 5), 10, front);
    stepBattle(b);
    expect(unit(b, 1).routed).toBe(true);
    near(unit(b, 2).morale, 60);
    near(unit(b, 4).morale, 65); // 击杀者 +5
    near(unit(b, 6).morale, 65); // 击倒 ID 3 的敌人 +5
  });
  it('B11 背后受到近战攻击，3 秒内只触发一次', () => {
    const b = battle([std({ pos: { x: 10, y: 5 } }), enemy({ hp: 1000, maxHp: 1000, pos: { x: 70, y: 45 } })]);
    const hit = () => applyHit(b, unit(b, 1), unit(b, 2), 1, { melee: true, rear: true });
    const wait = (sec: number) => { for (let i = 0; i < Math.round(sec * 20); i++) stepBattle(b); };
    unit(b, 2).morale = 70;
    hit(); near(unit(b, 2).morale, 62);
    wait(1); hit(); near(unit(b, 2).morale, 62);
    wait(2.1); hit(); near(unit(b, 2).morale, 54);
  });
  it('B12 弓手持续近身搏斗 2 秒', () => {
    // 敌人在 1.9 米外：在近身范围内，但双方都够不着
    const b = battle([std({ weapon: 'bow' }), enemy({ pos: { x: 41.9, y: 25 } })], 'defender');
    for (const u of b.units) u.command = { type: 'hold', slot: { ...u.pos }, arrived: true };
    for (let i = 0; i < 40; i++) stepBattle(b);
    near(unit(b, 1).morale, 56);
    near(unit(b, 1).hp, 100);
  });
  it('B14 军职只加自己', () => { near(init(60, 3), 76); near(init(60, 1), 70); });
  it('B15 疲劳到上限才扣', () => { near(init(60, 1, { fatigued: true }), 55); near(init(60, 1), 70); });
});
