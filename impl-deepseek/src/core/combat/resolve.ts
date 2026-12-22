// 命中后的附加事件（D26 §6~§7、D25 §8.1）。只影响事件相关单位自己。
import { C } from '../../data/tables';
import type { BattleUnit } from '../types';
import { isInRear, type Point } from './geometry';
import { changeMorale, isReady, type MoraleChangeOptions } from './morale';

/** 背后受到近战攻击：每单位每 rear_hit_cooldown 秒最多触发一次。 */
export function applyRearHitMorale(
  target: BattleUnit,
  attackerPos: Point,
  opts: MoraleChangeOptions = {},
): boolean {
  if (target.state !== 'active') return false;
  if (!isReady(target.rearHitCooldown)) return false;
  if (!isInRear(target, attackerPos)) return false;
  changeMorale(target, C('morale.rear_hit'), opts);
  target.rearHitCooldown = C('morale.rear_hit_cooldown');
  return true;
}

/** 击杀结算：击杀数、具名击杀数、击杀者士气、【饮血鸣锋】回复生命。 */
export function applyKillRewards(killer: BattleUnit, victim: BattleUnit): void {
  killer.kills += 1;
  if (victim.isNamed) killer.namedKills += 1;
  if (killer.state === 'active') {
    changeMorale(killer, C('morale.on_kill'));
    if (killer.weapon.uniqueId === 'minghong') {
      const heal = killer.maxHp * C('unique.minghong_heal_pct');
      killer.hp = Math.min(killer.maxHp, killer.hp + heal);
    }
  }
}

/** 【惊弦落胆】：用【乌号】远程命中且目标未倒地时，目标士气降低。 */
export function applyWuhaoMorale(
  attacker: BattleUnit,
  target: BattleUnit,
  isRangedAttack: boolean,
  opts: MoraleChangeOptions = {},
): void {
  if (!isRangedAttack) return;
  if (attacker.weapon.uniqueId !== 'wuhao') return;
  if (target.state !== 'active') return;
  changeMorale(target, C('unique.wuhao_morale'), opts);
}

/** 近身搏斗中的弓手每秒士气变化（用该步时长结算）。 */
export function applyArcherMeleeMorale(
  archer: BattleUnit,
  dt: number,
  opts: MoraleChangeOptions = {},
): void {
  if (archer.state !== 'active') return;
  changeMorale(archer, C('morale.archer_melee_per_sec') * dt, opts);
}
