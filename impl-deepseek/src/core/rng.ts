// 可注入、可复现的随机数（D60 §3.4）。核心规则不直接调用 Math.random。

export interface Rng {
  /** 返回 [0, 1) 的浮点数 */
  next(): number;
  /** 可序列化状态 */
  getState(): number;
}

/** Mulberry32：状态为单个 uint32，可带种子复现。 */
export class SeededRng implements Rng {
  private state: number;

  constructor(seed: number | string = 1) {
    this.state = typeof seed === 'number' ? seed >>> 0 : hashString(seed);
    if (this.state === 0) this.state = 0x9e3779b9;
  }

  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  getState(): number {
    return this.state;
  }
}

/** 固定序列随机源：测试里注入 roll 值。值用尽后重复最后一个。 */
export class FixedRng implements Rng {
  private index = 0;
  private readonly values: number[];

  constructor(values: number[]) {
    if (values.length === 0) throw new Error('FixedRng 需要至少一个值');
    this.values = values.slice();
  }

  next(): number {
    const v = this.values[Math.min(this.index, this.values.length - 1)];
    this.index++;
    return v;
  }

  getState(): number {
    return this.index;
  }
}

function hashString(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
