// 随机数（D64 §4）：mulberry32。规则代码只通过 Rng 接口取随机数，测试可以注入固定的 roll。

export interface Rng {
  float(): number; // [0, 1)
  int(a: number, b: number): number; // 含两端
  pick<T>(list: readonly T[]): T;
}

/** 推进一次状态，返回 [新状态, 32 位随机数] */
export function mulberry32(state: number): [number, number] {
  const s = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return [s, (t ^ (t >>> 14)) >>> 0];
}

/** 由任意 [0,1) 数据源得到 Rng */
export function rngFrom(float: () => number): Rng {
  const int = (a: number, b: number): number => a + Math.floor(float() * (b - a + 1));
  return { float, int, pick: (list) => list[int(0, list.length - 1)] };
}

/** 状态存在传入对象的 rngState 里，跟着存档走 */
export function rngOf(holder: { rngState: number }): Rng {
  return rngFrom(() => {
    const [next, value] = mulberry32(holder.rngState);
    holder.rngState = next;
    return value / 4294967296;
  });
}

export const seededRng = (seed: number): Rng => rngOf({ rngState: seed >>> 0 });

/** 测试用：依次返回给定的 roll */
export function rollsRng(rolls: number[]): Rng {
  let i = 0;
  return rngFrom(() => {
    if (i >= rolls.length) throw new Error('注入的 roll 用完了');
    return rolls[i++];
  });
}
