import { describe, expect, it, onTestFinished } from 'vitest';
import { build, cancelConstruction, checkBuild, demolish, dispatch, forge, recruit, redirect, smelt, stationed, upgradeBuilding, addItem, equip } from '../src/core/actions';
import { battleSetup, finishTurn, marchStep, settleBattle, startTurn } from '../src/core/game';
import { RULES } from '../src/core/scope';
import { findRoute, growth, garrisonCount } from '../src/core/map';
import { soldierUnit } from '../src/core/setup';
import { seededRng } from '../src/core/rng';
import type { BattleResult, GameState } from '../src/core/types';
import { delta, game, give, ids, near, nextTurn, own } from './helpers';

const rich = { grain: 500, coin: 500, iron: 500, wood: 500, stone: 500 };
const rng = seededRng(1);
/** 走一步回合结束，不打仗，再进入下一回合 */
const endTurn = (s: GameState) => { const r = marchStep(s); finishTurn(s); return r; };
const fakeResult = (s: GameState, soldierIds: number[], outcome: BattleResult['outcome'], downed: number[] = []): BattleResult => ({
  outcome, durationSec: 60, initialCounts: { player: soldierIds.length, enemy: garrisonCount(s, 'S06') }, enemyDowned: [],
  playerUnits: soldierIds.map((soldierId) => ({ soldierId, final: downed.includes(soldierId) ? 'downed' : 'alive', kills: 0, namedKills: 0 })),
});

describe('E 组：产出、维持与招募', () => {
  it('E01 开局状态的回合开始结算', () => {
    const s = game();
    expect(delta(s, () => startTurn(s))).toEqual({ grain: 4, coin: 2, iron: 1, wood: 1 });
  });
  it('E02 缺粮', () => {
    const s = give(game(), { grain: 3 });
    s.sites.S02.slots = [null];
    const loyalty = s.roster.map((x) => x.base.loyalty);
    startTurn(s);
    expect(s.resources.grain).toBe(0);
    expect(s.turnFlags.hungry).toBe(true);
    expect(s.roster.map((x) => x.base.loyalty)).toEqual(loyalty.map((l) => l - 5));
    const u = s.roster[0];
    near(soldierUnit(u, s.items, false).morale - soldierUnit(u, s.items, s.turnFlags.hungry).morale, 15);
    expect(battleSetup(s, { siteId: 'S06', marchIds: [], soldierIds: [] }, []).hungry).toBe(true);
  });
  it('E03 招募费用：没有军营 / T2 军营', () => {
    const s = game();
    expect(delta(s, () => expect(recruit(s, 'S01', 0).ok).toBe(true))).toEqual({ coin: -2 });
    const t = game();
    t.sites.S01.slots[1] = { building: 'barracks', level: 2, spentWood: 0, spentStone: 0 };
    expect(delta(t, () => recruit(t, 'S01', 0))).toEqual({ coin: -6 });
  });
  it('M1 暂停德不配位的惩罚（DEC-059）', () => {
    const s = game();
    const x = s.roster[0];
    Object.assign(x, { realm: 3, rank: 1 });
    const before = x.base.loyalty;
    startTurn(s);
    expect(x.base.loyalty).toBe(before);
  });
  it('E07（M2 验收，打开开关测）缺粮且德不配位，忠义过低离队，装备回到军备库', () => {
    RULES.mismatchPenalty = true;
    onTestFinished(() => { RULES.mismatchPenalty = false; });
    const s = give(game(), { grain: 0 });
    s.sites.S02.slots = [null];
    const x = s.roster[0];
    x.base.loyalty = 25; x.realm = 3; x.rank = 1;
    const weapon = s.armoryItemIds[0];
    equip(s, x.id, weapon);
    const r = startTurn(s);
    expect(x.base.loyalty).toBe(17);
    expect(r.left).toEqual([x.name]);
    expect(s.roster).not.toContain(x);
    expect(s.armoryItemIds).toContain(weapon);
  });
  it('E16 T2 城邑每回合 2 个名额，不累积', () => {
    const s = give(own(game(), 'S10'), rich);
    startTurn(s);
    expect(s.sites.S10.recruitPool).toHaveLength(2);
    expect([0, 0, 0].map((i) => recruit(s, 'S10', i).ok)).toEqual([true, true, false]);
    startTurn(s);
    expect(s.sites.S10.recruitPool).toHaveLength(2);
  });
  it('E17 没招的候选人作废，换新', () => {
    const s = game();
    const old = s.sites.S01.recruitPool[0];
    nextTurn(s);
    expect(s.sites.S01.recruitPool).toHaveLength(1);
    expect(s.sites.S01.recruitPool[0]).not.toEqual(old);
  });
  it('E18 伐木场与采石场的产出', () => {
    const s = own(game(), 'S04', 'S03');
    s.sites.S04.slots = [{ building: 'lumber', level: 1, spentWood: 3, spentStone: 0 }];
    s.sites.S03.slots = [{ building: 'quarry', level: 1, spentWood: 6, spentStone: 0 }];
    expect(delta(s, () => startTurn(s))).toMatchObject({ wood: 7, stone: 6 });
  });
  it('E22 新兵驻在招募他的城邑，疲劳 0', () => {
    const s = game();
    recruit(s, 'S01', 0);
    expect(s.roster.at(-1)).toMatchObject({ siteId: 'S01', fatigue: 0, realm: 1, rank: 1, injury: 0, weaponId: null, armorId: null, enlistOrder: 6 });
  });
});

describe('E 组：锻造', () => {
  it('E05 锻造 1 阶骑槊', () => {
    const s = give(game(), rich);
    expect(delta(s, () => forge(s, 'lance', 1, rng))).toEqual({ iron: -8, coin: -6, wood: -1 });
  });
  it('E04 锻坊等级限制 2 阶战戟', () => {
    const s = give(game(), rich);
    expect(forge(s, 'ji', 2, rng)).toMatchObject({ ok: false, reason: '锻坊等级不够' });
    s.sites.S01.slots[0]!.level = 2;
    expect(delta(s, () => forge(s, 'ji', 2, rng))).toEqual({ iron: -10 });
  });
  it('E06 熔毁 2 阶环首刀 / 4 阶物品', () => {
    const s = game();
    const a = addItem(s, { kind: 'weapon', weaponType: 'ring_sword', tier: 2, affixes: [] });
    expect(delta(s, () => smelt(s, a.id))).toEqual({ iron: 4 });
    expect(s.items[a.id]).toBeUndefined();
    const b = addItem(s, { kind: 'weapon', weaponType: 'ji', tier: 4, affixes: [], uniqueId: 'juepin_a' });
    expect(smelt(s, b.id).ok).toBe(false);
    expect(s.items[b.id]).toBeDefined();
  });
  it('E15 锻造 3 阶重甲', () => {
    const s = give(game(), rich);
    s.sites.S01.slots[0]!.level = 2;
    expect(forge(s, 'heavy', 3, rng).ok).toBe(false);
    s.sites.S01.slots[0]!.level = 3;
    expect(delta(s, () => forge(s, 'heavy', 3, rng))).toEqual({ iron: -30, coin: -40 });
  });
});

describe('E 组：建造与施工', () => {
  it('E19 屯田升到 T2', () => {
    const s = give(game(), { wood: 10, stone: 10, coin: 0, grain: 0 });
    expect(delta(s, () => expect(upgradeBuilding(s, 'S02', 0).ok).toBe(true))).toEqual({ wood: -10, stone: -10 });
    expect(delta(s, () => startTurn(s)).grain).toBe(15 - 5);
    expect(s.sites.S02.slots[0]!.level).toBe(2);
    const t = give(game(), { wood: 9, stone: 10 });
    expect(upgradeBuilding(t, 'S02', 0)).toMatchObject({ ok: false, reason: '木材不足' });
  });
  it('E23 新建军营，下回合完工并立即影响候选人', () => {
    const s = game();
    expect(delta(s, () => build(s, 'S01', 1, 'barracks'))).toEqual({ wood: -8, stone: -4 });
    expect(s.sites.S01.slots[1]).toMatchObject({ building: 'barracks', level: 0 });
    startTurn(s);
    expect(s.sites.S01.slots[1]!.level).toBe(1);
    expect(s.sites.S01.construction).toBeNull();
    const c = s.sites.S01.recruitPool[0];
    for (const a of ['vitality', 'agility', 'courage', 'intellect'] as const) { expect(c.base[a]).toBeGreaterThanOrEqual(35); expect(c.base[a]).toBeLessThanOrEqual(65); }
    expect([3, 4]).toContain(c.potential);
  });
  it('E24 每座城邑同时只有 1 项施工，乡野各自施工', () => {
    const s = give(own(game(), 'S10'), rich);
    expect(build(s, 'S10', 2, 'granary').ok).toBe(true);
    s.sites.S10.slots[1] = null;
    expect(build(s, 'S10', 1, 'office')).toMatchObject({ ok: false, reason: '每座城邑同时只能有 1 项施工' });
    build(s, 'S01', 1, 'barracks');
    expect(build(s, 'S01', 1, 'office').ok).toBe(false);
    expect(upgradeBuilding(s, 'S02', 0).ok).toBe(true);
  });
  it('E25 取消新建军营 / 拆除 T2 市署', () => {
    const s = game();
    build(s, 'S01', 1, 'barracks');
    expect(delta(s, () => cancelConstruction(s, 'S01'))).toEqual({ wood: 8, stone: 4 });
    expect(s.sites.S01.slots[1]).toBeNull();
    s.sites.S01.slots[1] = { building: 'office', level: 2, spentWood: 18, spentStone: 14 };
    expect(delta(s, () => demolish(s, 'S01', 1))).toEqual({ wood: 6, stone: 4 });
    expect(s.sites.S01.slots[1]).toBeNull();
  });
  it('E26（前半）T1 城邑不能把军营升到 T2', () => {
    const s = give(game(), rich);
    s.sites.S01.slots[1] = { building: 'barracks', level: 1, spentWood: 8, spentStone: 4 };
    expect(upgradeBuilding(s, 'S01', 1)).toMatchObject({ ok: false, reason: '建筑等级不能超过城邑等级' });
  });
  it('E28 荒隘不能建屯田，山岭能建铁坑', () => {
    const s = give(own(game(), 'S11', 'S03'), rich);
    expect(checkBuild(s, 'S11', 0, 'farm')).not.toBeNull();
    expect(build(s, 'S03', 0, 'mine').ok).toBe(true);
  });
  it('E29 升级中的锻坊按原等级产出', () => {
    const s = give(game(), rich);
    s.sites.S01.level = 2;
    upgradeBuilding(s, 'S01', 0);
    expect(delta(s, () => startTurn(s)).iron).toBe(1);
    expect(forge(s, 'ji', 2, rng).ok).toBe(false);
  });
});

describe('E 组：调动与进攻', () => {
  it('E30 开局没有通往 S10 的路线', () => {
    const s = game();
    expect(dispatch(s, 'S01', ids(s.roster), 'S10')).toMatchObject({ ok: false, reason: '没有可走的路线' });
  });
  it('E31 路线按编号取 S06，4 步后开战', () => {
    const s = own(game(), 'S06', 'S09');
    expect(findRoute(s, 'S01', 'S10')).toEqual(['S01', 'W02', 'S06', 'W05', 'S10']);
    dispatch(s, 'S01', ids(s.roster), 'S10');
    const battles = [1, 2, 3, 4].map(() => endTurn(s).battles.length);
    expect(battles).toEqual([0, 0, 0, 1]);
  });
  it('E32 同回合到达合并，先后到达分开', () => {
    const s = game();
    const [a, b, ...rest] = ids(s.roster);
    for (const x of s.roster) if (rest.includes(x.id)) x.siteId = 'S02';
    dispatch(s, 'S01', [a, b], 'S06');
    dispatch(s, 'S02', rest, 'S06');
    expect(marchStep(s).battles).toEqual([]);
    const r = marchStep(s);
    expect(r.battles).toHaveLength(1);
    expect(r.battles[0].soldierIds).toHaveLength(5);

    const t = game();
    dispatch(t, 'S01', [a], 'S06');
    marchStep(t);
    dispatch(t, 'S01', [b], 'S06');
    const first = marchStep(t).battles;
    expect(first.map((x) => x.soldierIds)).toEqual([[a]]);
    settleBattle(t, first[0], null);
    expect(marchStep(t).battles.map((x) => x.soldierIds)).toEqual([[b]]);
  });
  it('E33 战败退回到达前的位置，再走回出发据点', () => {
    const s = game();
    const all = ids(s.roster);
    dispatch(s, 'S01', all, 'S06');
    marchStep(s);
    const [p] = marchStep(s).battles;
    settleBattle(s, p, fakeResult(s, all, 'defender_win', [all[0]]));
    expect(s.roster).toHaveLength(4);
    expect(s.marches[0]).toMatchObject({ at: 'W02', targetSiteId: 'S01' });
    expect(s.sites.S06).toMatchObject({ owner: 'neutral', garrisonTemplateId: 'G_S1_B' });
    marchStep(s);
    expect(stationed(s, 'S01')).toHaveLength(4);
    expect(s.marches).toHaveLength(0);
  });
  it('E34 进攻获胜，据点归玩家，预备也驻进去', () => {
    const s = game();
    const all = ids(s.roster);
    dispatch(s, 'S01', all, 'S06');
    marchStep(s);
    const [p] = marchStep(s).battles;
    settleBattle(s, p, fakeResult(s, all.slice(0, 3), 'attacker_win'));
    expect(s.sites.S06).toMatchObject({ owner: 'player', garrisonTemplateId: null, slots: [null] });
    expect(ids(stationed(s, 'S06'))).toEqual(all);
  });
  it('E35 改道回 S01', () => {
    const s = game();
    const { march } = dispatch(s, 'S01', ids(s.roster), 'S06') as { march: { id: number } };
    marchStep(s);
    expect(redirect(s, march.id, 'S01').ok).toBe(true);
    const r = marchStep(s);
    expect(r.battles).toEqual([]);
    expect(stationed(s, 'S01')).toHaveLength(5);
  });
  it('E36 去没有守军的中立据点，直接占领', () => {
    const s = game();
    dispatch(s, 'S01', [s.roster[0].id], 'S03');
    const r = marchStep(s);
    expect(r.battles).toEqual([]);
    expect(s.sites.S03.owner).toBe('player');
    expect(s.roster[0].siteId).toBe('S03');
  });
  it('E11 守军增长', () => expect([1, 4, 5, 9, 25].map(growth)).toEqual([0, 0, 1, 2, 4]));
});
