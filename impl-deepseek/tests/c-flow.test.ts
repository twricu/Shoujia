import { describe, expect, it } from 'vitest';
import { buildBattleInit } from '../src/core/combat/setup';
import type { BattleSetup, Item, Soldier } from '../src/core/types';
import { expectClose, std, testBattle } from './helpers';

function tenBladeInit(playerSide: 'attacker' | 'defender') {
  const roster: Soldier[] = [];
  const items: Record<string, Item> = {};
  for (let i = 1; i <= 10; i++) {
    const itemId = `w${i}`;
    items[itemId] = { id: itemId, kind: 'weapon', weaponType: 'ring_sword', tier: 1, affixes: [] };
    roster.push({
      id: `S${i}`,
      name: `兵${i}`,
      origin: 'refugee',
      affinity: 'blade',
      base: { vitality: 50, agility: 50, courage: 50, loyalty: 50, intellect: 50 },
      potential: 4,
      traits: [],
      realm: 1,
      cultivation: 0,
      rank: 1,
      merit: 0,
      injury: 0,
      fatigue: 0,
      fatigueSteps: 0,
      siteId: 'S01',
      weaponId: itemId,
      armorId: null,
      enlistOrder: i,
      stats: { battles: 0, kills: 0, namedKills: 0 },
    });
  }
  const setup: BattleSetup = {
    siteId: 'S01',
    playerSide,
    controlMode: 'command',
    possessedSoldierId: null,
    playerSoldierIds: roster.map((s) => s.id),
    enemyTemplateId: 'G_S1_A',
    enemyExtra: 0,
    hungry: false,
    militia: 0,
    militiaTier: 0,
  };
  return buildBattleInit({ setup, roster, items });
}

describe('D44 C 组：战斗流程', () => {
  it('C01 敌方全部倒地 → 我方（进攻方）胜', () => {
    const p = std({ pos: { x: 10, y: 25 }, command: null });
    const e = std({ pos: { x: 70, y: 25 }, state: 'downed', hp: 0, command: null });
    const b = testBattle({ playerSide: 'attacker', player: [p], enemy: [e] });
    b.step();
    expect(b.finished).toBe(true);
    expect(b.outcome).toBe('attacker_win');
    expect(b.result?.outcome).toBe('attacker_win');
  });

  it('C02 敌方全部溃逃但还在场上 → 立即结束，我方胜，溃逃者按已脱离处理', () => {
    const p = std({ pos: { x: 10, y: 25 }, command: null });
    const e1 = std({ pos: { x: 70, y: 25 }, morale: 0, routed: true, command: null });
    const e2 = std({ pos: { x: 72, y: 25 }, morale: 0, routed: true, command: null });
    const b = testBattle({ playerSide: 'attacker', player: [p], enemy: [e1, e2] });
    b.step();
    expect(b.finished).toBe(true);
    expect(b.outcome).toBe('attacker_win');
    expect(e1.state).toBe('fled');
    expect(e2.state).toBe('fled');
    expect(b.result?.enemyDowned).toEqual([]);
  });

  it('C03 到达 300 秒，双方都还有人 → 防守方胜', () => {
    const p = std({ pos: { x: 5, y: 25 }, command: null });
    const e = std({
      pos: { x: 75, y: 25 },
      command: { type: 'hold', slot: { x: 75, y: 25 }, arrived: true },
    });
    const b = testBattle({ playerSide: 'attacker', player: [p], enemy: [e], recordEvents: false });
    for (let i = 0; i < 6000 && !b.finished; i++) b.step();
    expect(b.finished).toBe(true);
    expect(b.outcome).toBe('defender_win');
    expectClose(b.result!.durationSec, 300, 0.001);
  });

  it('C04 双方在同一个模拟步都被击溃 → 防守方胜', () => {
    const p = std({ pos: { x: 40, y: 25 }, morale: 0, routed: true, command: null });
    const e = std({ pos: { x: 45, y: 25 }, morale: 0, routed: true, command: null });
    const b = testBattle({ playerSide: 'attacker', player: [p], enemy: [e] });
    b.step();
    expect(b.finished).toBe(true);
    expect(b.outcome).toBe('defender_win');
  });

  it('C05 玩家撤退 → player_retreat', () => {
    const p = std({ pos: { x: 10, y: 25 }, command: null });
    const e = std({ pos: { x: 70, y: 25 }, command: null });
    const b = testBattle({ playerSide: 'attacker', player: [p], enemy: [e] });
    b.step({ retreat: true });
    expect(b.finished).toBe(true);
    expect(b.outcome).toBe('player_retreat');
    expect(b.result?.outcome).toBe('player_retreat');
  });

  it('C06 亲自操控模式下附身单位倒地 → 模式变为只指挥，跟随单位改为进攻', () => {
    const possessed = std({ pos: { x: 40, y: 25 }, hp: 10, maxHp: 100, command: null });
    const follower = std({ pos: { x: 30, y: 25 }, command: { type: 'follow' } });
    const enemy = std({
      pos: { x: 41.5, y: 25 },
      command: { type: 'attack', targetUnitId: null },
    });
    const b = testBattle({
      playerSide: 'attacker',
      controlMode: 'possess',
      possessedUnitId: 1,
      player: [possessed, follower],
      enemy: [enemy],
    });
    b.step();
    expect(possessed.state).toBe('downed');
    expect(b.controlMode).toBe('command');
    expect(b.possessedUnitId).toBeNull();
    expect(follower.command?.type).toBe('attack');
  });

  it('C08 冲锋骑兵从戟士背后命中 → 不触发迎击，伤害按冲锋倍率计算', () => {
    const polearm = std({
      weapon: { type: 'ji', tier: 1 },
      pos: { x: 20, y: 25 },
      facing: 0,
      command: { type: 'hold', slot: { x: 20, y: 25 }, arrived: true },
    });
    const cavalry = std({
      weapon: { type: 'lance', tier: 1 },
      pos: { x: 18.5, y: 25 },
      facing: 0,
      charging: true,
      chargeTimer: 2,
      command: { type: 'attack', targetUnitId: null },
    });
    const b = testBattle({ playerSide: 'attacker', controlMode: 'command', player: [polearm], enemy: [cavalry] });
    b.step();
    // 戟士没有造成迎击伤害；受到骑槊 9 × 2.2 = 19.8
    expectClose(100 - polearm.hp, 19.8);
    expect(polearm.braceCooldown).toBe(0);
  });

  it('C09 骑槊连续移动 1.95 秒后攻击 → 没有冲锋倍率', () => {
    const lancer = std({
      weapon: { type: 'lance', tier: 1 },
      pos: { x: 20, y: 25 },
      facing: 0,
      command: { type: 'attack', targetUnitId: null },
    });
    const dummy = std({ pos: { x: 33.6, y: 25 }, facing: Math.PI, command: null });
    const b = testBattle({ playerSide: 'defender', controlMode: 'command', player: [lancer], enemy: [dummy] });
    for (let i = 0; i < 40 && !b.finished; i++) b.step();
    expectClose(lancer.chargeTimer, 0, 0.001);
    expect(lancer.charging).toBe(false);
    // 普通骑槊伤害 9（无冲锋 2.2 倍）
    expectClose(100 - dummy.hp, 9.0);
  });

  it('C10 防守 AI：距离最近的守军 15.1 米继续坚守 / 15.0 米全体改为进攻', () => {
    const atFar = (distance: number) => {
      const player = std({ pos: { x: 20, y: 25 }, command: null });
      const d1 = std({
        pos: { x: 20 + distance, y: 25 },
        facing: Math.PI,
        command: { type: 'hold', slot: { x: 20 + distance, y: 25 }, arrived: true },
      });
      const d2 = std({
        pos: { x: 20 + distance, y: 27 },
        facing: Math.PI,
        command: { type: 'hold', slot: { x: 20 + distance, y: 27 }, arrived: true },
      });
      const b = testBattle({ playerSide: 'attacker', player: [player], enemy: [d1, d2] });
      b.step();
      return { d1, d2 };
    };

    const far = atFar(15.1);
    expect(far.d1.command?.type).toBe('hold');
    expect(far.d2.command?.type).toBe('hold');

    const near = atFar(15.0);
    expect(near.d1.command?.type).toBe('attack');
    expect(near.d2.command?.type).toBe('attack');
  });

  it('C11 进攻方 10 名刀卒按 ID 布阵：前 8 人 x=14，后 2 人 x=12', () => {
    const init = tenBladeInit('attacker');
    const players = init.units.filter((u) => u.side === 'attacker' && u.isPlayer).sort((a, b) => a.unitId - b.unitId);
    expect(players).toHaveLength(10);
    for (let i = 0; i < 8; i++) {
      expectClose(players[i].pos.x, 14);
      expectClose(players[i].pos.y, 19.75 + i * 1.5);
    }
    expectClose(players[8].pos.x, 12);
    expectClose(players[8].pos.y, 24.25);
    expectClose(players[9].pos.x, 12);
    expectClose(players[9].pos.y, 25.75);
  });

  it('C12 防守方 10 名刀卒按 ID 布阵：前 8 人 x=66，后 2 人 x=68', () => {
    const init = tenBladeInit('defender');
    const players = init.units.filter((u) => u.side === 'defender' && u.isPlayer).sort((a, b) => a.unitId - b.unitId);
    expect(players).toHaveLength(10);
    for (let i = 0; i < 8; i++) {
      expectClose(players[i].pos.x, 66);
      expectClose(players[i].pos.y, 19.75 + i * 1.5);
    }
    expectClose(players[8].pos.x, 68);
    expectClose(players[8].pos.y, 24.25);
    expectClose(players[9].pos.x, 68);
    expectClose(players[9].pos.y, 25.75);
  });
});
