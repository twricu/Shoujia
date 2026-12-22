// 导出 4 场标准战斗记录（D64 §5）到 golden/。npm run golden
// 规则改动后要重新导出，并请仓库管理者在 D03 记下原因。
import { writeFileSync } from 'node:fs';
import { recordBattle, type BattleInputs } from '../src/core/battle';
import { templateUnits } from '../src/core/setup';
import type { BattleRecord, BattleUnit } from '../src/core/types';
import { attrRoll, finalBattle, force, ready } from './scenarios';

const range = (a: number, b: number): number[] => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const LIGHT = { armor: 'light' as const, armorTier: 1 };

function blades(): BattleRecord {
  const roll = attrRoll(1);
  const units = ready([...force([{ weapon: 'ring_sword', count: 10 }], 'attacker', true, 1, roll), ...force([{ weapon: 'ring_sword', count: 10 }], 'defender', false, 11, roll)], () => true);
  return recordBattle('10 刀卒对 10 刀卒', units, 'attacker', []);
}

/** 我方 ID：1~4 刀卒，5~6 长矛，7~8 战戟，9~11 战弓，12 劲弩，13~14 游骑 */
const MIXED = [
  { weapon: 'ring_sword' as const, count: 4, ...LIGHT }, { weapon: 'spear' as const, count: 2 }, { weapon: 'ji' as const, count: 2, armor: 'heavy' as const, armorTier: 1 },
  { weapon: 'bow' as const, count: 3 }, { weapon: 'crossbow' as const, count: 1 }, { weapon: 'lance' as const, count: 2, ...LIGHT },
];

function mixedAttack(): BattleRecord {
  const mine = force(MIXED, 'attacker', true, 1, attrRoll(2));
  const units = ready([...mine, ...templateUnits('G_S1_BOSS', 2, 'defender', mine.length + 1)], () => false);
  const inputs: BattleInputs = [
    { tick: 0, command: { type: 'hold', unitIds: range(1, 8), x: 44, y: 25 } },
    { tick: 0, command: { type: 'hold', unitIds: range(9, 12), x: 38, y: 25 } },
    { tick: 200, command: { type: 'attack', unitIds: range(1, 12), targetUnitId: 15 } },
    { tick: 240, command: { type: 'attack', unitIds: [13, 14], targetUnitId: 23 } },
  ];
  return recordBattle('混合兵种进攻临山城守军', units, 'attacker', inputs);
}

function mixedHold(): BattleRecord {
  const mine = force(MIXED, 'defender', true, 1, attrRoll(3));
  const units: BattleUnit[] = ready([...mine, ...templateUnits('G_S2_A', 2, 'attacker', mine.length + 1)], (u) => !u.isPlayer);
  const inputs: BattleInputs = [
    { tick: 0, command: { type: 'hold', unitIds: range(1, 8), x: 60, y: 25 } },
    { tick: 0, command: { type: 'hold', unitIds: range(9, 12), x: 64, y: 25 } },
    { tick: 60, command: { type: 'hold', unitIds: [13, 14], x: 62, y: 38 } },
    { tick: 200, command: { type: 'attack', unitIds: [13, 14], targetUnitId: 20 } },
    { tick: 300, command: { type: 'attack', unitIds: range(1, 14), targetUnitId: 15 } },
  ];
  return recordBattle('混合兵种坚守，中途改命令', units, 'defender', inputs);
}

const large = (): BattleRecord => recordBattle('25 人对 32 人', finalBattle(attrRoll(4)), 'attacker', [
  { tick: 100, command: { type: 'hold', unitIds: range(16, 22), x: 36, y: 25 } },
]);

/** 快照保留 6 位小数（核对容差是 0.001）；开战状态保持原精度 */
const compact = (r: BattleRecord): string => {
  const round = (n: number): number => Math.round(n * 1e6) / 1e6;
  const snapshots = r.snapshots.map((s) => ({ tick: s.tick, units: s.units.map((u) => ({ ...u, x: round(u.x), y: round(u.y), hp: round(u.hp), morale: round(u.morale) })) }));
  const lines = (list: unknown[]): string => `[\n${list.map((x) => JSON.stringify(x)).join(',\n')}\n]`;
  return `{"version":1,"name":${JSON.stringify(r.name)},"playerSide":"${r.playerSide}",\n"units":${lines(r.units)},\n"inputs":${lines(r.inputs)},\n"snapshots":${lines(snapshots)},\n"result":${JSON.stringify(r.result)}}\n`;
};

for (const [file, make] of Object.entries({ '01-blades-10v10': blades, '02-mixed-attack': mixedAttack, '03-mixed-hold': mixedHold, '04-large-25v32': large })) {
  const r = make();
  const text = compact(r);
  writeFileSync(new URL(`../golden/${file}.json`, import.meta.url), text);
  const left = r.result.playerUnits.filter((u) => u.final === 'alive').length;
  console.log(`${file}：${r.name}，${r.units.length} 人，${r.result.outcome}，${r.result.durationSec} 秒，我方还站着 ${left} 人，${r.snapshots.length} 个快照，${(text.length / 1024).toFixed(0)} KB`);
}
