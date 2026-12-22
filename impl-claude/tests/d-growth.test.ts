import { describe, expect, it } from 'vitest';
import { cultivationGain, meritGain, prestigeGain, surviveChance } from '../src/core/growth';
import { settleBattle, type PendingBattle } from '../src/core/game';
import { rollsRng } from '../src/core/rng';
import type { BattleResult, GameState } from '../src/core/types';
import { game, near, nextTurn } from './helpers';

/** 让第一名士兵在 S06 打赢一场并倒地，用给定的 roll 做生还检定 */
function fightAndFall(s: GameState, rolls: number[]): GameState {
  const hero = s.roster[0];
  Object.assign(hero, { origin: 'refugee', traits: [], siteId: null });
  hero.base.vitality = 50;
  s.marches.push({ id: 1, soldierIds: [hero.id], originSiteId: 'S01', targetSiteId: 'S06', at: 'S06', prevAt: 'W02' });
  const p: PendingBattle = { siteId: 'S06', marchIds: [1], soldierIds: [hero.id] };
  const result: BattleResult = {
    outcome: 'attacker_win', durationSec: 60, initialCounts: { player: 1, enemy: 6 }, enemyDowned: [],
    playerUnits: [{ soldierId: hero.id, final: 'downed', kills: 0, namedKills: 0 }],
  };
  settleBattle(s, p, result, rollsRng(rolls));
  return s;
}

describe('D 组：战后与成长（M1 部分）', () => {
  it('D01 生还检定：roll 0.6499 生还且重伤，0.65 阵亡', () => {
    const s = game();
    const id = s.roster[0].id;
    fightAndFall(s, [0.6499]);
    expect(s.roster.find((x) => x.id === id)).toMatchObject({ injury: 3, siteId: 'S06' });
    const d = game();
    fightAndFall(d, [0.65]);
    expect(d.roster.find((x) => x.id === id)).toBeUndefined();
  });
  it('D02 出战前已是重伤', () => near(surviveChance(50, 3), 0.325));
  it('D03 气血 100', () => near(surviveChance(100, 0), 0.95));
  it('D04 伤势每回合 −1', () => {
    const s = game();
    s.roster[0].injury = 3;
    const seen = [0, 1, 2].map(() => { nextTurn(s); return s.roster[0].injury; });
    expect(seen).toEqual([2, 1, 0]);
  });
  it('D05 修为：3 次击杀、胜利、韬略 50', () => near(cultivationGain(3, true, 50), 20.625));
  it('D06 修为：0 次击杀、战败、韬略 0', () => near(cultivationGain(0, false, 0), 5));
  it('D11 战功：胜利，击杀 2 人含 1 名首领', () => expect(meritGain(2, 1, true)).toBe(8));
  it('D12 威望（M2 验收，规则已实现）', () => {
    const sum = (p: { win: number; outnumber: number; named: number }) => p.win + p.outnumber + p.named;
    expect(sum(prestigeGain(true, 10, 15, 1))).toBe(11);
    expect(sum(prestigeGain(true, 10, 14, 0))).toBe(3);
  });
});
