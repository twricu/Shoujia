import { describe, expect, it } from 'vitest';
import { playGame } from '../scripts/bot';
import { deserialize, serialize } from '../src/core/save';
import type { GameState } from '../src/core/types';

/** 每名士兵、每件物品都必须且只能在一个地方（D62 §2、§3） */
function checkState(s: GameState): void {
  const marching = s.marches.flatMap((m) => m.soldierIds);
  for (const x of s.roster) expect(Number(x.siteId !== null) + marching.filter((id) => id === x.id).length, x.name).toBe(1);
  expect(marching.every((id) => s.roster.some((x) => x.id === id))).toBe(true);
  const places = [...s.armoryItemIds, ...s.roster.flatMap((x) => [x.weaponId, x.armorId]).filter((i) => i !== null), ...Object.values(s.sites).flatMap((x) => x.lostItemIds)];
  expect(places.toSorted((a, b) => a - b)).toEqual(Object.keys(s.items).map(Number).toSorted((a, b) => a - b));
  for (const v of Object.values(s.resources)) expect(v).toBeGreaterThanOrEqual(0);
}

describe('M1 小循环：从开局打到临山城', () => {
  it.each([1, 5, 40])('种子 %i：每回合存档再读回，最后占领临山城', (seed) => {
    const run = playGame(seed, 80, undefined, (s) => { checkState(s); return deserialize(serialize(s))!; });
    expect(run.won).toBe(true);
    expect(run.state.stage).toBe(1); // M1 不进入第二阶段
    expect(Object.values(run.state.items).some((i) => i.uniqueId === 'minghong')).toBe(true);
    expect(run.state.sites.S10).toMatchObject({ owner: 'player', level: 2 });
    expect(run.state.sites.S10.slots.map((b) => b?.building ?? null)).toEqual(['forge', 'barracks', null]);
  });
});
