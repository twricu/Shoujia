import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { equip, unequip } from '../src/core/actions';
import { newGame } from '../src/core/game';
import { mulberry32 } from '../src/core/rng';
import { deserialize, serialize } from '../src/core/save';
import { ruralsOf } from '../src/core/map';
import { game, nextTurn, own } from './helpers';

describe('随机数、存档与边界（D60、D64）', () => {
  it('mulberry32 与 D64 §4 的核对值一致', () => {
    const first4 = (seed: number) => { const out: number[] = []; let s = seed; for (let i = 0; i < 4; i++) { const [n, v] = mulberry32(s); s = n; out.push(v); } return out; };
    expect(first4(1)).toEqual([2693262067, 11749833, 2265367787, 4213581821]);
    expect(first4(20261222)).toEqual([2465602942, 3081242462, 3942356852, 4249080180]);
  });
  it('同一个种子开局相同；存档读回后继续玩，结果一致', () => {
    expect(newGame(7)).toEqual(newGame(7));
    const a = game(7);
    nextTurn(a);
    const b = deserialize(serialize(a))!;
    expect(b).toEqual(a);
    nextTurn(a); nextTurn(b);
    expect(b).toEqual(a);
  });
  it('坏存档读成 null', () => expect([deserialize(null), deserialize('{'), deserialize('{"saveVersion":9}')]).toEqual([null, null, null]));
  it('core 不引用 three.js、DOM 和 Math.random', () => {
    const dir = new URL('../src/core/', import.meta.url);
    for (const f of readdirSync(dir)) {
      const code = readFileSync(new URL(f, dir), 'utf8').replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '');
      expect(code, f).not.toMatch(/three|document\.|window\.|localStorage|Math\.random|Date\.now|atan2/);
    }
  });
  it('授甲：换下的回军备库，从别人身上拿走时原持有者变空', () => {
    const s = game();
    const [a, b] = s.roster;
    const [i, j] = s.armoryItemIds;
    equip(s, a.id, i); equip(s, b.id, j);
    equip(s, a.id, j);
    expect([a.weaponId, b.weaponId]).toEqual([j, null]);
    expect(s.armoryItemIds).toContain(i);
    unequip(s, a.id, 'weapon');
    expect(s.armoryItemIds).toEqual(expect.arrayContaining([i, j]));
  });
  it('城外的地块归步数最近的城邑，步数相同取编号小的', () => {
    const s = own(game(), 'S10', 'S12', 'S03', 'S09');
    expect(ruralsOf(s, 'S01')).toEqual(['S02', 'S03', 'S09']);
    expect(ruralsOf(s, 'S10')).toEqual(['S12']);
  });
});
