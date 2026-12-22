// D44 S 组：设计验证无画面模拟（npm run sim）。结果写入 REPORT-M1.md。
import { performance } from 'node:perf_hooks';
import { C, weaponTypeDef } from '../data/tables';
import { Battle } from '../core/combat/battle';
import { deployUnitsForBattle } from '../core/combat/deployment';
import { buildBattleInit } from '../core/combat/setup';
import { makeBattleUnit } from '../core/combat/unit';
import { SeededRng } from '../core/rng';
import type { BattleInput, BattleInitData } from '../core/combat/battle';
import type {
  Affinity,
  BattleSetup,
  BattleUnit,
  Item,
  Soldier,
  WeaponType,
} from '../core/types';

const MAX_STEPS = Math.ceil(C('battle.time_limit') * C('battle.tick_hz')) + 5;

function randomAttrs(rng: SeededRng) {
  const roll = () => 40 + Math.floor(rng.next() * 21); // [40, 60] 整数
  return { vitality: roll(), agility: roll(), courage: roll(), intellect: roll() };
}

function affinityForWeapon(type: WeaponType): Affinity | null {
  const cls = weaponTypeDef(type).class;
  if (cls === 'blade' || cls === 'polearm' || cls === 'archer' || cls === 'cavalry') return cls;
  return null;
}

function makeGroupUnits(recipe: { weapon: WeaponType; count: number }[], side: 'attacker' | 'defender', isPlayer: boolean, rng: SeededRng): BattleUnit[] {
  const out: BattleUnit[] = [];
  for (const row of recipe) {
    for (let i = 0; i < row.count; i++) {
      out.push(
        makeBattleUnit({
          side,
          isPlayer,
          attrs: randomAttrs(rng),
          realm: 1,
          injury: 0,
          rank: 1,
          fatigued: false,
          hungry: false,
          affinity: affinityForWeapon(row.weapon),
          weapon: { type: row.weapon, tier: 1, affixes: [] },
          armor: { type: 'none', tier: 0 },
          ...(isPlayer ? { soldierId: `P${out.length + 1}` } : {}),
        }),
      );
    }
  }
  return out;
}

interface PreparedBattle {
  init: BattleInitData;
  inputs: BattleInput[];
}

function prepareCustomBattle(opts: {
  playerSide: 'attacker' | 'defender';
  playerRecipe: { weapon: WeaponType; count: number }[];
  enemyRecipe: { weapon: WeaponType; count: number }[];
  seed: number;
  playerAttacks: boolean;
}): PreparedBattle {
  const rng = new SeededRng(opts.seed);
  const enemySide = opts.playerSide === 'attacker' ? 'defender' : 'attacker';
  const player = makeGroupUnits(opts.playerRecipe, opts.playerSide, true, rng);
  const enemy = makeGroupUnits(opts.enemyRecipe, enemySide, false, rng);
  const units = [...player, ...enemy];
  units.forEach((u, i) => {
    u.unitId = i + 1;
  });
  deployUnitsForBattle(units);

  // 我方（只指挥）：需要进攻时每个单位分别按"进攻"找最近目标（与进攻 AI 相同，避免集火偏差）；
  // 否则坚守在布阵位置。敌方按 §5.4：进攻方全体进攻，防守方坚守。
  for (const u of player) {
    u.command = opts.playerAttacks
      ? { type: 'attack', targetUnitId: null }
      : { type: 'hold', slot: { x: u.pos.x, y: u.pos.y }, arrived: true };
  }
  for (const u of enemy) {
    u.command =
      enemySide === 'attacker'
        ? { type: 'attack', targetUnitId: null }
        : { type: 'hold', slot: { x: u.pos.x, y: u.pos.y }, arrived: true };
  }

  const init: BattleInitData = {
    siteId: 'S01',
    playerSide: opts.playerSide,
    controlMode: 'command',
    possessedUnitId: null,
    units,
    recordEvents: false,
  };
  const inputs: BattleInput[] = [];
  return { init, inputs };
}

function prepareFinalPerformanceBattle(seed: number): PreparedBattle {
  const rng = new SeededRng(seed);
  const roster: Soldier[] = [];
  const items: Record<string, Item> = {};
  // 未指定的终战我方 25 人构成：混合兵种，2 阶武器、1 阶轻甲、境界 2（见 QUESTIONS.md / REPORT-M1.md）
  const recipe: { weapon: WeaponType; count: number }[] = [
    { weapon: 'ring_sword', count: 8 },
    { weapon: 'ji', count: 4 },
    { weapon: 'spear', count: 3 },
    { weapon: 'bow', count: 4 },
    { weapon: 'crossbow', count: 3 },
    { weapon: 'lance', count: 3 },
  ];
  let n = 0;
  for (const row of recipe) {
    for (let i = 0; i < row.count; i++) {
      n += 1;
      const attrs = randomAttrs(rng);
      const sid = `S${n}`;
      const wid = `W${n}`;
      const aid = `A${n}`;
      items[wid] = { id: wid, kind: 'weapon', weaponType: row.weapon, tier: 2, affixes: [] };
      items[aid] = { id: aid, kind: 'armor', armorType: 'light', tier: 1, affixes: [] };
      roster.push({
        id: sid,
        name: `卒${n}`,
        origin: 'refugee',
        affinity: affinityForWeapon(row.weapon) as Affinity,
        base: { ...attrs, loyalty: 50 },
        potential: 4,
        traits: [],
        realm: 2,
        cultivation: 0,
        rank: 1,
        merit: 0,
        injury: 0,
        fatigue: 0,
        fatigueSteps: 0,
        siteId: 'S01',
        weaponId: wid,
        armorId: aid,
        enlistOrder: n,
        stats: { battles: 0, kills: 0, namedKills: 0 },
      });
    }
  }
  const setup: BattleSetup = {
    siteId: 'S01',
    playerSide: 'attacker',
    controlMode: 'command',
    possessedSoldierId: null,
    playerSoldierIds: roster.map((s) => s.id),
    enemyTemplateId: 'G_S2_FINAL',
    enemyExtra: 4,
    hungry: false,
    militia: 0,
    militiaTier: 0,
  };
  const init = buildBattleInit({ setup, roster, items });
  init.recordEvents = false;
  for (const u of init.units) {
    if (u.side === init.playerSide) u.command = { type: 'attack', targetUnitId: null };
  }
  return {
    init,
    inputs: [],
  };
}

interface RunOutcome {
  outcome: 'attacker_win' | 'defender_win' | 'player_retreat';
  durationSec: number;
  steps: number;
  ms: number;
  playerSide: 'attacker' | 'defender';
}

function runPrepared(prep: PreparedBattle): RunOutcome {
  const battle = new Battle({ ...prep.init, recordEvents: false });
  const t0 = performance.now();
  let steps = 0;
  while (!battle.finished && steps < MAX_STEPS) {
    battle.step(prep.inputs[steps] ?? {});
    steps += 1;
  }
  const ms = performance.now() - t0;
  if (!battle.result) throw new Error('模拟未能在时间上限内结束');
  return {
    outcome: battle.result.outcome,
    durationSec: battle.result.durationSec,
    steps,
    ms,
    playerSide: prep.init.playerSide,
  };
}

interface GroupStats {
  id: string;
  title: string;
  battles: number;
  targetName: string;
  targetWins: number;
  otherWins: number;
  avgDuration: number;
  avgSteps: number;
  totalMs: number;
  totalSteps: number;
}

const N_BATTLES = 100;
const groups: GroupStats[] = [];

function summarize(
  id: string,
  title: string,
  targetName: string,
  targetSide: (playerSide: 'attacker' | 'defender') => 'attacker' | 'defender',
  build: (seed: number) => PreparedBattle,
  reportTargetPrimary: boolean,
): void {
  let targetWins = 0;
  let otherWins = 0;
  let dur = 0;
  let steps = 0;
  let ms = 0;
  for (let seed = 1; seed <= N_BATTLES; seed++) {
    const prep = build(seed);
    const r = runPrepared(prep);
    const want = targetSide(prep.init.playerSide);
    const attackerWon = r.outcome === 'attacker_win';
    const targetWon = want === 'attacker' ? attackerWon : !attackerWon;
    if (targetWon) targetWins++;
    else otherWins++;
    dur += r.durationSec;
    steps += r.steps;
    ms += r.ms;
  }
  groups.push({
    id,
    title,
    battles: N_BATTLES,
    targetName,
    targetWins,
    otherWins,
    avgDuration: dur / N_BATTLES,
    avgSteps: steps / N_BATTLES,
    totalMs: ms,
    totalSteps: steps,
  });
  // reportTargetPrimary 参数保留：本脚本统一按 targetName 报告胜率
  void reportTargetPrimary;
}

// S01 10 刀卒（玩家进攻） vs 10 弓手
summarize('S01', '10 刀卒 进攻 10 弓手', '刀卒', () => 'attacker', (seed) =>
  prepareCustomBattle({
    playerSide: 'attacker',
    playerRecipe: [{ weapon: 'ring_sword', count: 10 }],
    enemyRecipe: [{ weapon: 'bow', count: 10 }],
    seed,
    playerAttacks: true,
  }),
  true,
);

// S02 10 游骑（玩家进攻） vs 10 弓手
summarize('S02', '10 游骑 进攻 10 弓手', '游骑', () => 'attacker', (seed) =>
  prepareCustomBattle({
    playerSide: 'attacker',
    playerRecipe: [{ weapon: 'lance', count: 10 }],
    enemyRecipe: [{ weapon: 'bow', count: 10 }],
    seed,
    playerAttacks: true,
  }),
  true,
);

// S03 10 游骑 进攻 10 戟士（戟士为玩家防守方，坚守在布阵位置；游骑为敌方进攻 AI）
summarize('S03', '10 游骑 进攻 10 戟士（戟士坚守布阵位置）', '戟士', () => 'defender', (seed) =>
  prepareCustomBattle({
    playerSide: 'defender',
    playerRecipe: [{ weapon: 'ji', count: 10 }],
    enemyRecipe: [{ weapon: 'lance', count: 10 }],
    seed,
    playerAttacks: false,
  }),
  true,
);

// S04 10 戟士（长矛，玩家进攻） vs 10 弓手（敌方防守）
summarize('S04', '10 戟士（长矛）进攻 10 弓手', '弓手', () => 'defender', (seed) =>
  prepareCustomBattle({
    playerSide: 'attacker',
    playerRecipe: [{ weapon: 'spear', count: 10 }],
    enemyRecipe: [{ weapon: 'bow', count: 10 }],
    seed,
    playerAttacks: true,
  }),
  false,
);

// S05 10 刀卒对 10 刀卒：玩家为防守方，开战即全军进攻；敌方进攻方 AI 也全体进攻
summarize('S05', '10 刀卒 对 10 刀卒', '我方刀卒（防守方）', () => 'defender', (seed) =>
  prepareCustomBattle({
    playerSide: 'defender',
    playerRecipe: [{ weapon: 'ring_sword', count: 10 }],
    enemyRecipe: [{ weapon: 'ring_sword', count: 10 }],
    seed,
    playerAttacks: true,
  }),
  true,
);

// S06 性能：25 人对 32 人（G_S2_FINAL + 4 增长），10 场
let perfTotalMs = 0;
let perfTotalSteps = 0;
let perfTotalDur = 0;
const perfBattles: { steps: number; ms: number; dur: number; outcome: string }[] = [];
for (let seed = 1; seed <= 10; seed++) {
  const prep = prepareFinalPerformanceBattle(seed);
  const r = runPrepared(prep);
  perfTotalMs += r.ms;
  perfTotalSteps += r.steps;
  perfTotalDur += r.durationSec;
  perfBattles.push({ steps: r.steps, ms: r.ms, dur: r.durationSec, outcome: r.outcome });
}

// 输出报告
console.log('# D44 S 组模拟结果\n');
console.log('| 编号 | 对阵 | 目标方 | 场次 | 目标方胜场 | 目标方胜率 | 平均时长(s) |');
console.log('|---|---|---|---|---|---|---|');
for (const g of groups) {
  const rate = ((g.targetWins / g.battles) * 100).toFixed(1) + '%';
  console.log(`| ${g.id} | ${g.title} | ${g.targetName} | ${g.battles} | ${g.targetWins} | ${rate} | ${g.avgDuration.toFixed(2)} |`);
  if (g.id === 'S05') {
    const enemyRate = ((g.otherWins / g.battles) * 100).toFixed(1) + '%';
    console.log(`| S05 | （对照）敌方刀卒（进攻方） | 敌方刀卒 | ${g.battles} | ${g.otherWins} | ${enemyRate} | ${g.avgDuration.toFixed(2)} |`);
  }
}
console.log('\n## S06 性能（25 对 32，10 场）\n');
console.log(`- 总模拟步数：${perfTotalSteps}`);
console.log(`- 总模拟耗时：${perfTotalMs.toFixed(1)} ms`);
console.log(`- 平均每步模拟耗时：${(perfTotalMs / perfTotalSteps).toFixed(4)} ms（目标 < 2 ms）`);
console.log(`- 平均战斗时长：${(perfTotalDur / 10).toFixed(2)} s`);
console.log('- 各场：');
for (let i = 0; i < perfBattles.length; i++) {
  const b = perfBattles[i];
  console.log(`  - 第 ${i + 1} 场：${b.outcome}，${b.dur.toFixed(2)} s，${b.steps} 步，${b.ms.toFixed(1)} ms，每步 ${(b.ms / b.steps).toFixed(4)} ms`);
}

// 额外输出（调试用）：S06 我方阵容说明
console.log('\n> 说明：S06 我方 25 人构成为 8 环首刀 / 4 战戟 / 3 长矛 / 4 战弓 / 3 劲弩 / 3 骑槊（2 阶武器、1 阶轻甲、境界 2）；敌方为 G_S2_FINAL + 4 增长（32 人）。该构成为文档未指定时的临时假设，见 QUESTIONS.md。');
console.log(`> 其他组：双方无甲、1 阶武器、境界 1，五维在 [40, 60] 取整数，双方相性与武器一致；每场种子 1~100。`);
// 防止未使用提示
void weaponTypeDef;
