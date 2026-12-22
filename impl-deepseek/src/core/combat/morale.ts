// 士气：状态、变更、溃逃与伤害事件（D26 §7、D42 §7）。
import { C } from '../../data/tables';
import type { BattleUnit, MoraleState } from '../types';
import { clamp } from './geometry';

export interface MoraleActor {
  morale: number;
  routed?: boolean;
}

export interface MoraleChangeOptions {
  /** 附身单位不会溃逃，士气最低为 1。 */
  possessed?: boolean;
}

export function moraleState(actor: MoraleActor): MoraleState {
  if (actor.routed || actor.morale <= 0) return 'routed';
  if (actor.morale >= C('morale.high_min')) return 'high';
  if (actor.morale >= C('morale.normal_min')) return 'normal';
  return 'shaken';
}

/**
 * 修改士气，结果限制在 0~100；降到 0 时进入溃逃（附身单位除外，最低 1）。
 * 每个事件只影响这名士兵自己（DEC-027）。
 */
export function changeMorale(unit: BattleUnit, delta: number, opts: MoraleChangeOptions = {}): void {
  let next = clamp(unit.morale + delta, 0, 100);
  if (opts.possessed) {
    next = Math.max(1, next);
    unit.morale = next;
    return;
  }
  unit.morale = next;
  if (next <= 0 && unit.state === 'active' && !unit.routed) {
    markRouted(unit);
  }
}

export function markRouted(unit: BattleUnit): void {
  unit.morale = 0;
  unit.routed = true;
  unit.command = null;
  unit.charging = false;
  unit.chargeTimer = 0;
}

/** 回合/步内的"判定新的溃逃"：士气降到 0 的非附身存活单位进入溃逃。 */
export function ensureRouted(unit: BattleUnit, possessed: boolean): void {
  if (unit.state !== 'active' || possessed) return;
  if (!unit.routed && unit.morale <= 0) {
    markRouted(unit);
  }
}

export interface DamageEventOptions {
  possessed?: boolean;
}

export interface DamageApplicationResult {
  hpBefore: number;
  hpAfter: number;
  downed: boolean;
  fired: ('hp50' | 'hp25')[];
}

/**
 * 结算一次伤害对目标生命与"首次低于 50% / 25%"士气事件的影响。
 * 一次伤害同时跨过两条线时两个事件都触发（D26 §7、D44 B06）。
 * 生命降到 0 及以下即倒地（调用方负责击杀奖励与附身模式切换）。
 */
export function applyDamageToTarget(
  target: BattleUnit,
  damage: number,
  opts: DamageEventOptions = {},
): DamageApplicationResult {
  const hpBefore = target.hp;
  if (target.state !== 'active') {
    return { hpBefore, hpAfter: target.hp, downed: false, fired: [] };
  }
  target.hp = Math.max(0, target.hp - damage);
  const fired: ('hp50' | 'hp25')[] = [];

  if (!target.hp50Fired && target.hp < target.maxHp * 0.5) {
    target.hp50Fired = true;
    fired.push('hp50');
    changeMorale(target, C('morale.hp50'), { possessed: opts.possessed });
  }
  if (!target.hp25Fired && target.hp < target.maxHp * 0.25) {
    target.hp25Fired = true;
    fired.push('hp25');
    changeMorale(target, C('morale.hp25'), { possessed: opts.possessed });
  }

  let downed = false;
  if (target.hp <= 0) {
    downed = true;
    target.hp = 0;
    target.state = 'downed';
    target.routed = false;
    target.command = null;
    target.charging = false;
    target.chargeTimer = 0;
  }
  return { hpBefore, hpAfter: target.hp, downed, fired };
}

/** 每步递减攻击、迎击、背后受击冷却。 */
export function tickCooldowns(unit: BattleUnit, dt: number): void {
  unit.attackCooldown = Math.max(0, unit.attackCooldown - dt);
  unit.braceCooldown = Math.max(0, unit.braceCooldown - dt);
  unit.rearHitCooldown = Math.max(0, unit.rearHitCooldown - dt);
}

export const COOLDOWN_EPS = 1e-9;

export function isReady(cooldown: number): boolean {
  return cooldown <= COOLDOWN_EPS;
}
