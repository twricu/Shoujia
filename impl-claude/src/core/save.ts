// 存档的读写格式（D60 §5）。放在哪里由外层决定，core 不碰 localStorage。
import type { GameState } from './types';

export const SAVE_KEY = 'shoujia-claude-save';
export const serialize = (state: GameState): string => JSON.stringify(state);
/** 读不出来或版本不对时返回 null */
export function deserialize(text: string | null): GameState | null {
  if (!text) return null;
  try {
    const s = JSON.parse(text) as GameState;
    return s?.saveVersion === 1 && Array.isArray(s.roster) && s.outcome === 'ongoing' ? s : null;
  } catch {
    return null;
  }
}
