// 自动布阵（D26 §2）：按兵种布阵顺序排序，分列，整列以 y = 高度/2 居中。
import { C, enums } from '../../data/tables';
import type { BattleSide, BattleUnit, UnitClass } from '../types';

const DEPLOY_ORDER_FALLBACK = 99;

function deployOrder(unitClass: UnitClass): number {
  const cls = enums.unitClasses[unitClass];
  return cls ? cls.deployOrder : DEPLOY_ORDER_FALLBACK;
}

export function deploySide(units: BattleUnit[], side: BattleSide): void {
  const sorted = [...units].sort((a, b) => {
    const oa = deployOrder(a.unitClass);
    const ob = deployOrder(b.unitClass);
    if (oa !== ob) return oa - ob;
    return a.unitId - b.unitId;
  });
  const columnSize = Math.max(1, Math.floor(C('deploy.column_size')));
  const spacing = C('deploy.spacing');
  const firstX = C('deploy.first_column_x');
  const gap = C('deploy.column_gap');
  const width = C('battle.width');
  const height = C('battle.height');
  for (let col = 0; col * columnSize < sorted.length; col++) {
    const chunk = sorted.slice(col * columnSize, col * columnSize + columnSize);
    const n = chunk.length;
    const x = side === 'attacker' ? firstX - gap * col : width - firstX + gap * col;
    chunk.forEach((u, i) => {
      const y = height / 2 + (i - (n - 1) / 2) * spacing;
      u.pos = { x, y };
      u.facing = side === 'attacker' ? 0 : Math.PI;
    });
  }
}

/** 双方按 D26 §2 自动布阵（单位 ID 已分配）。 */
export function deployUnitsForBattle(units: BattleUnit[]): void {
  deploySide(
    units.filter((u) => u.side === 'attacker'),
    'attacker',
  );
  deploySide(
    units.filter((u) => u.side === 'defender'),
    'defender',
  );
}
