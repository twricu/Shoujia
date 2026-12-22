import { expect } from 'vitest';
import { Battle, type BattleInitData } from '../src/core/combat/battle';
import { makeBattleUnit, type BattleUnitInput } from '../src/core/combat/unit';
import type { AttrSet, BattleSide, BattleUnit, ControlMode } from '../src/core/types';

export const STANDARD_ATTRS: AttrSet = { vitality: 50, agility: 50, courage: 50, intellect: 50 };

/** D44 标准单位：五维 50、境界 1、伤势 0、士气 60、没有词条、相性与武器不一致。 */
export function std(overrides: BattleUnitInput = {}): BattleUnit {
  return makeBattleUnit({
    attrs: { ...STANDARD_ATTRS, ...(overrides.attrs ?? {}) },
    realm: 1,
    injury: 0,
    morale: 60,
    ...overrides,
  });
}

export function expectClose(actual: number, expected: number, tolerance = 0.001): void {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tolerance);
}

export interface TestBattleOptions {
  playerSide?: BattleSide;
  controlMode?: ControlMode;
  possessedUnitId?: number | null;
  player: BattleUnit[];
  enemy: BattleUnit[];
  recordEvents?: boolean;
}

/** 测试用战斗构造：按数组顺序分配单位 ID（我方先，敌方后）。 */
export function testBattle(opts: TestBattleOptions): Battle {
  const playerSide: BattleSide = opts.playerSide ?? 'attacker';
  const enemySide: BattleSide = playerSide === 'attacker' ? 'defender' : 'attacker';
  const controlMode: ControlMode = opts.controlMode ?? 'command';

  let nextId = 1;
  opts.player.forEach((u, i) => {
    u.side = playerSide;
    u.isPlayer = true;
    u.unitId = nextId++;
    if (u.soldierId === null && !u.isMilitia) u.soldierId = `P${i + 1}`;
  });
  opts.enemy.forEach((u) => {
    u.side = enemySide;
    u.isPlayer = false;
    u.unitId = nextId++;
  });

  let possessedUnitId: number | null = opts.possessedUnitId ?? null;
  if (controlMode === 'possess' && opts.possessedUnitId === undefined) {
    possessedUnitId = opts.player[0]?.unitId ?? null;
  }

  const init: BattleInitData = {
    playerSide,
    controlMode,
    possessedUnitId,
    units: [...opts.player, ...opts.enemy],
    recordEvents: opts.recordEvents ?? false,
  };
  return new Battle(init);
}
