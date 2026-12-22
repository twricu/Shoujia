// 重放 docs/golden/ 里的标准战斗记录，按 D64 §5 的标准核对
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { recordBattle } from '../src/core/battle';
import type { BattleRecord } from '../src/core/types';

const dir = new URL('../../docs/golden/', import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith('.json'));

describe('标准战斗记录', () => {
  it('至少有 4 场', () => expect(files.length).toBeGreaterThanOrEqual(4));
  it.each(files)('重放 %s', (file) => {
    const saved = JSON.parse(readFileSync(new URL(file, dir), 'utf8')) as BattleRecord;
    const again = recordBattle(saved.name, saved.units, saved.playerSide, saved.inputs);
    expect(again.result).toEqual(saved.result);
    expect(again.snapshots.map((s) => s.tick)).toEqual(saved.snapshots.map((s) => s.tick));
    let worst = 0;
    saved.snapshots.forEach((s, i) => s.units.forEach((u, k) => {
      const v = again.snapshots[i].units[k];
      expect([v.id, v.state]).toEqual([u.id, u.state]);
      worst = Math.max(worst, Math.abs(v.x - u.x), Math.abs(v.y - u.y), Math.abs(v.hp - u.hp), Math.abs(v.morale - u.morale));
    }));
    expect(worst).toBeLessThanOrEqual(0.001);
  });
});
