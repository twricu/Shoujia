// D44 S 组：无画面设计验证。npm run sim
// 主进程把任务分给多个子进程并行跑，再汇总成表。
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { battleSeconds, createBattle, runBattle, stepBattle } from '../src/core/battle';
import type { BattleUnit, WeaponType } from '../src/core/types';
import { attrRoll, finalBattle, force, ready } from './scenarios';

interface Case { id: string; title: string; goal: string; games: number; ok: (rate: number) => boolean; make: (seed: number) => BattleUnit[]; won: (outcome: string) => boolean }

const duel = (a: WeaponType, d: WeaponType, o: { defenderHolds?: boolean; idsSwapped?: boolean } = {}) => (seed: number): BattleUnit[] => {
  const roll = attrRoll(seed);
  // 守方"坚守在布阵位置"时把守方当成玩家：玩家不下令就一直坚守，不会触发守军 AI
  const attackerIsPlayer = !o.defenderHolds;
  const attackers = force([{ weapon: a, count: 10 }], 'attacker', attackerIsPlayer, o.idsSwapped ? 11 : 1, roll);
  const defenders = force([{ weapon: d, count: 10 }], 'defender', !attackerIsPlayer, o.idsSwapped ? 1 : 11, roll);
  return ready([...attackers, ...defenders], (u) => u.side === 'attacker' || !o.defenderHolds);
};
const attacker = (o: string): boolean => o === 'attacker_win';
const defender = (o: string): boolean => o === 'defender_win';
const fair = (r: number): boolean => r >= 0.45 && r <= 0.55;

const CASES: Case[] = [
  { id: 'S01', title: '10 刀卒进攻 10 弓手（战弓）', goal: '刀卒 ≥ 70%', games: 100, ok: (r) => r >= 0.7, make: duel('ring_sword', 'bow'), won: attacker },
  { id: 'S02', title: '10 游骑进攻 10 弓手', goal: '游骑 ≥ 70%', games: 100, ok: (r) => r >= 0.7, make: duel('lance', 'bow'), won: attacker },
  { id: 'S03', title: '10 游骑进攻 10 戟士（战戟，坚守）', goal: '戟士 ≥ 70%', games: 100, ok: (r) => r >= 0.7, make: duel('lance', 'ji', { defenderHolds: true }), won: defender },
  { id: 'S04', title: '10 戟士（长矛）进攻 10 弓手', goal: '弓手 ≥ 55%', games: 100, ok: (r) => r >= 0.55, make: duel('spear', 'bow'), won: defender },
  { id: 'S05a', title: '10 刀卒对 10 刀卒，我方单位 ID 小', goal: '45%~55%', games: 2000, ok: fair, make: duel('ring_sword', 'ring_sword'), won: attacker },
  { id: 'S05b', title: '10 刀卒对 10 刀卒，我方单位 ID 大', goal: '45%~55%', games: 2000, ok: fair, make: duel('ring_sword', 'ring_sword', { idsSwapped: true }), won: attacker },
];

interface Part { id: string; games: number; wins: number; seconds: number }
function runPart(id: string, from: number, to: number): Part {
  const c = CASES.find((x) => x.id === id)!;
  const out: Part = { id, games: 0, wins: 0, seconds: 0 };
  for (let seed = from; seed <= to; seed++) {
    const units = c.make(seed);
    const b = runBattle(units, units.find((u) => u.isPlayer)!.side);
    out.games++;
    if (c.won(b.outcome!)) out.wins++;
    out.seconds += battleSeconds(b);
  }
  return out;
}

function perf(): void {
  let steps = 0;
  let ms = 0;
  let worst = 0;
  for (let seed = 1; seed <= 11; seed++) {
    const b = createBattle(finalBattle(attrRoll(seed)), 'attacker');
    while (!b.outcome) {
      const t = performance.now();
      stepBattle(b);
      const d = performance.now() - t;
      if (seed === 1) continue; // 第一场只用来预热
      ms += d; steps++; worst = Math.max(worst, d);
    }
  }
  const avg = ms / steps;
  console.log(`| S06 | 25 人对 32 人，10 场 | 平均每步 < 2 毫秒 | 平均 ${avg.toFixed(3)} 毫秒，最慢 ${worst.toFixed(2)} 毫秒（${steps} 步） | — | ${avg < 2 ? '符合' : '不符合'} |`);
}

const child = (args: string[]): Promise<Part> => new Promise((resolve, reject) => {
  const p = spawn(process.execPath, [...process.execArgv, fileURLToPath(import.meta.url), ...args], { stdio: ['ignore', 'pipe', 'inherit'] });
  let text = '';
  p.stdout.on('data', (d) => { text += d; });
  p.on('close', (code) => (code === 0 ? resolve(JSON.parse(text) as Part) : reject(new Error(`子进程退出码 ${code}`))));
});

const [mode, id, from, to] = process.argv.slice(2);
if (mode === '--part') {
  console.log(JSON.stringify(runPart(id, Number(from), Number(to))));
} else {
  const started = performance.now();
  const jobs = CASES.flatMap((c) => {
    const size = Math.max(50, Math.ceil(c.games / 8));
    return Array.from({ length: Math.ceil(c.games / size) }, (_, i) => ['--part', c.id, String(i * size + 1), String(Math.min(c.games, (i + 1) * size))]);
  });
  const parts: Part[] = [];
  const worker = async (): Promise<void> => { for (let j = jobs.shift(); j; j = jobs.shift()) parts.push(await child(j)); };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(6, availableParallelism() - 2)) }, worker));
  console.log('| 编号 | 对阵 | 期望 | 胜率 | 平均时长 | 结论 |\n|---|---|---|---|---|---|');
  let s05 = true;
  for (const c of CASES) {
    const mine = parts.filter((p) => p.id === c.id);
    const sum = (k: 'games' | 'wins' | 'seconds'): number => mine.reduce((n, p) => n + p[k], 0);
    const rate = sum('wins') / sum('games');
    if (c.id.startsWith('S05') && !c.ok(rate)) s05 = false;
    console.log(`| ${c.id} | ${c.title} | ${c.goal} | ${(rate * 100).toFixed(1)}%（${sum('games')} 场） | ${(sum('seconds') / sum('games')).toFixed(1)} 秒 | ${c.ok(rate) ? '符合' : '不符合'} |`);
  }
  perf(); // 单独跑，不和别的进程抢 CPU
  console.log(`\n用时 ${((performance.now() - started) / 1000).toFixed(0)} 秒`);
  if (!s05) { console.error('S05 不在 45%~55% 之间'); process.exitCode = 1; }
}
