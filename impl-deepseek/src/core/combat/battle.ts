// 战斗核心：固定步长模拟（D26 §9）、输入与指令（D26 §3~§5）、结果数据（D62 §4）。
// 纯逻辑，不依赖 three.js、DOM 或浏览器 API，可在 Node 中直接运行。
import { C } from '../../data/tables';
import type {
  ArmorType,
  BattleCommand,
  BattleOutcome,
  BattleResult,
  BattleSetup,
  BattleSide,
  BattleUnit,
  ControlMode,
  EnemyDownedInfo,
  PlayerUnitResult,
  SoldierId,
  UnitClass,
  UnitState,
  WeaponType,
} from '../types';
import {
  applyKillRewards,
  applyRearHitMorale,
  applyWuhaoMorale,
  applyArcherMeleeMorale,
} from './resolve';
import {
  applyDamageToTarget,
  changeMorale,
  ensureRouted,
  isReady,
  markRouted,
  moraleState,
  tickCooldowns,
} from './morale';
import {
  computeAttackInterval,
  computeAttackRange,
  computeDamage,
  computeMoveSpeed,
  isInMeleeBrawl,
  isRangedWeapon,
  unitRadius,
} from './formulas';
import {
  angleDiff,
  clamp,
  dist,
  isInFront,
  isWithinSector,
} from './geometry';

const TICK_EPS = 1e-9;
const DIST_EPS = 1e-9;

export interface BattleInitData {
  siteId?: string;
  playerSide: BattleSide;
  controlMode: ControlMode;
  possessedUnitId: number | null;
  /** 已按单位 ID 排好序的完整战斗单位（含位置、朝向、初始指令）。 */
  units: BattleUnit[];
  /** 是否记录命中事件（无画面模拟可关闭以节省内存）。 */
  recordEvents?: boolean;
}

export interface BattleInput {
  /** '0'~'4' 选兵种（0 为全军） */
  selectKey?: string | number;
  /** 空格：暂停/继续 */
  pauseToggle?: boolean;
  /** 鼠标右键点击的地面点 */
  rightClick?: { x: number; y: number };
  /** 附身单位 WASD 方向（各分量 -1~1，斜向归一化） */
  move?: { x: number; y: number };
  /** 鼠标所指的地面点（附身单位朝向 / 左键攻击） */
  aim?: { x: number; y: number };
  /** 鼠标左键（按住可连续） */
  attack?: boolean;
  /** 撤退 */
  retreat?: boolean;
}

export interface BattleEvent {
  type: 'hit' | 'downed' | 'order' | 'aggro' | 'mode';
  tick: number;
  x?: number;
  y?: number;
  unitId?: number;
  targetUnitId?: number;
  amount?: number;
  ranged?: boolean;
  text?: string;
}

interface Decision {
  moveKind: 'point' | 'dir' | null;
  moveTo: { x: number; y: number } | null;
  moveDir: { x: number; y: number } | null;
  stopDist: number;
  face: number | null;
  attackTargetId: number | null;
  useFist: boolean;
  ranged: boolean;
  attacksThisStep: boolean;
}

function emptyDecision(): Decision {
  return {
    moveKind: null,
    moveTo: null,
    moveDir: null,
    stopDist: 0,
    face: null,
    attackTargetId: null,
    useFist: false,
    ranged: false,
    attacksThisStep: false,
  };
}

function oppositeSide(side: BattleSide): BattleSide {
  return side === 'attacker' ? 'defender' : 'attacker';
}

export class Battle {
  readonly siteId: string;
  readonly playerSide: BattleSide;
  readonly enemySide: BattleSide;
  readonly units: BattleUnit[];
  private readonly unitMap: Map<number, BattleUnit>;
  private readonly recordEvents: boolean;

  controlMode: ControlMode;
  possessedUnitId: number | null;
  selectedKey: '0' | '1' | '2' | '3' | '4';
  paused: boolean;
  finished: boolean;
  outcome: BattleOutcome | null;
  result: BattleResult | null;
  elapsedSec: number;
  tickCount: number;
  aggroTriggered: boolean;
  events: BattleEvent[];

  private readonly initialCounts: { player: number; enemy: number };
  private readonly dt: number;
  private tickAim: { x: number; y: number } | null = null;
  private tickAttack = false;
  private tickMove: { x: number; y: number } | null = null;

  constructor(init: BattleInitData) {
    this.siteId = init.siteId ?? 'S01';
    this.playerSide = init.playerSide;
    this.enemySide = oppositeSide(init.playerSide);
    this.units = [...init.units].sort((a, b) => a.unitId - b.unitId);
    this.unitMap = new Map(this.units.map((u) => [u.unitId, u]));
    this.controlMode = init.controlMode;
    this.possessedUnitId = init.controlMode === 'possess' ? init.possessedUnitId : null;
    this.selectedKey = '0';
    this.paused = false;
    this.finished = false;
    this.outcome = null;
    this.result = null;
    this.elapsedSec = 0;
    this.tickCount = 0;
    this.aggroTriggered = false;
    this.events = [];
    this.recordEvents = init.recordEvents ?? true;
    this.dt = 1 / C('battle.tick_hz');
    this.initialCounts = {
      player: this.units.filter((u) => u.side === this.playerSide && !u.isMilitia).length,
      enemy: this.units.filter((u) => u.side === this.enemySide).length,
    };
  }

  /** 清空并返回本步累积的表现事件。 */
  drainEvents(): BattleEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  getPossessedUnit(): BattleUnit | null {
    if (this.controlMode !== 'possess' || this.possessedUnitId === null) return null;
    const u = this.unitMap.get(this.possessedUnitId) ?? null;
    return u && u.side === this.playerSide ? u : null;
  }

  isPossessed(unit: BattleUnit): boolean {
    return (
      this.controlMode === 'possess' &&
      this.possessedUnitId !== null &&
      unit.unitId === this.possessedUnitId &&
      unit.side === this.playerSide
    );
  }

  /** 当前选中的可下令单位：我方存活、没有溃逃、不是附身单位，按 ID 升序。 */
  getSelectedUnits(): BattleUnit[] {
    const key = this.selectedKey;
    const classFilter: UnitClass | null =
      key === '1' ? 'blade' : key === '2' ? 'polearm' : key === '3' ? 'archer' : key === '4' ? 'cavalry' : null;
    return this.units
      .filter(
        (u) =>
          u.side === this.playerSide &&
          u.state === 'active' &&
          !u.routed &&
          !this.isPossessed(u) &&
          (classFilter === null || u.unitClass === classFilter),
      )
      .sort((a, b) => a.unitId - b.unitId);
  }

  /** 每个模拟步（未暂停时）推进一 tick。 */
  step(input: BattleInput = {}): void {
    if (this.finished) return;

    if (input.pauseToggle) this.paused = !this.paused;
    if (input.selectKey !== undefined) {
      const k = String(input.selectKey);
      if (k === '0' || k === '1' || k === '2' || k === '3' || k === '4') {
        this.selectedKey = k;
      }
    }
    if (input.retreat) {
      this.finish('player_retreat');
      return;
    }
    if (input.rightClick) {
      this.applyOrder(input.rightClick);
    }
    if (this.paused) return;

    this.simulateTick(input ?? {});
  }

  private emit(ev: BattleEvent): void {
    if (this.recordEvents) this.events.push(ev);
  }

  private simulateTick(input: BattleInput): void {
    const dt = this.dt;
    this.tickAim = input.aim ? { x: input.aim.x, y: input.aim.y } : null;
    this.tickMove = input.move ? { x: input.move.x, y: input.move.y } : null;
    this.tickAttack = !!input.attack;

    // 冷却递减
    for (const u of this.units) {
      if (u.state === 'active') tickCooldowns(u, dt);
    }

    // 附身单位朝向鼠标所指的地面点
    const possessed = this.getPossessedUnit();
    if (possessed && possessed.state === 'active' && this.tickAim) {
      const dx = this.tickAim.x - possessed.pos.x;
      const dy = this.tickAim.y - possessed.pos.y;
      if (dx * dx + dy * dy > 1e-18) possessed.facing = Math.atan2(dy, dx);
    }

    // 2. AI 和指令决策
    if (this.enemySide === 'defender' && !this.aggroTriggered) {
      this.checkDefenderAggroByDistance();
    }
    const decisions = this.decideAll();

    // 3. 移动、冲锋计时、碰撞分离、边界限制
    this.executeMovement(decisions, dt);

    // 4. 拒马迎击
    this.executeBrace();

    // 5. 普通攻击，按单位 ID 从小到大
    this.executeAttacks(decisions);

    // 6. 每秒类效果 + 判定新的溃逃
    this.executePerSecond(dt);

    // 7. 已脱离判定
    this.checkFled();

    this.tickCount += 1;
    this.elapsedSec = this.tickCount * dt;

    // 8. 胜负判定
    this.checkVictory();
    this.tickAim = null;
    this.tickMove = null;
    this.tickAttack = false;
  }

  // ---------------------------------------------------------------- 输入与指令

  private applyOrder(click: { x: number; y: number }): void {
    const selected = this.getSelectedUnits();
    if (selected.length === 0) return;

    const wantTarget = this.findEnemyNearPoint(click, C('input.snap_radius'), false);
    if (wantTarget) {
      for (const u of selected) u.command = { type: 'attack', targetUnitId: wantTarget.unitId };
      this.emit({ type: 'order', tick: this.tickCount, unitId: selected[0].unitId, targetUnitId: wantTarget.unitId, text: 'attack' });
      return;
    }

    if (this.controlMode === 'possess') {
      const anchor = this.getPossessedUnit();
      if (anchor && anchor.state === 'active' && dist(click, anchor.pos) <= C('input.snap_radius') + DIST_EPS) {
        for (const u of selected) u.command = { type: 'follow' };
        this.emit({ type: 'order', tick: this.tickCount, unitId: selected[0].unitId, targetUnitId: anchor.unitId, text: 'follow' });
        return;
      }
    }

    // 坚守：按 ID 排序分到网格站位
    const cols = Math.max(1, Math.floor(C('hold.columns')));
    const spacing = C('hold.spacing');
    const width = C('battle.width');
    const height = C('battle.height');
    const rearDir = this.playerSide === 'attacker' ? -1 : 1;
    const sorted = [...selected].sort((a, b) => a.unitId - b.unitId);
    sorted.forEach((u, i) => {
      const row = Math.floor(i / cols);
      const col = i % cols;
      const countInRow = Math.min(cols, sorted.length - row * cols);
      const y = click.y + (col - (countInRow - 1) / 2) * spacing;
      const x = click.x + rearDir * row * spacing;
      u.command = {
        type: 'hold',
        slot: { x: clamp(x, 0, width), y: clamp(y, 0, height) },
        arrived: false,
      };
    });
    this.emit({ type: 'order', tick: this.tickCount, unitId: sorted[0].unitId, text: 'hold' });
  }

  private findEnemyNearPoint(point: { x: number; y: number }, radius: number, includeRouted: boolean): BattleUnit | null {
    let best: BattleUnit | null = null;
    let bestD = Infinity;
    for (const u of this.units) {
      if (u.side === this.playerSide) continue;
      if (u.state !== 'active') continue;
      if (!includeRouted && u.routed) continue;
      const d = dist(point, u.pos);
      if (d > radius + DIST_EPS) continue;
      if (d < bestD - 1e-12 || (Math.abs(d - bestD) <= 1e-12 && (!best || u.unitId < best.unitId))) {
        best = u;
        bestD = d;
      }
    }
    return best;
  }

  // ---------------------------------------------------------------- 目标选择

  private findTarget(unit: BattleUnit): BattleUnit | null {
    return this.findNearestEnemy(unit, (e) => !e.routed) ?? this.findNearestEnemy(unit, (e) => e.routed);
  }

  private findNearestEnemy(unit: BattleUnit, predicate: (e: BattleUnit) => boolean): BattleUnit | null {
    let best: BattleUnit | null = null;
    let bestD = Infinity;
    for (const e of this.units) {
      if (e.side === unit.side) continue;
      if (e.state !== 'active') continue;
      if (!predicate(e)) continue;
      const d = dist(unit.pos, e.pos);
      if (d < bestD - 1e-12 || (Math.abs(d - bestD) <= 1e-12 && (!best || e.unitId < best.unitId))) {
        best = e;
        bestD = d;
      }
    }
    return best;
  }

  private nearestMeleeBrawlTarget(unit: BattleUnit): BattleUnit | null {
    const range = C('archer.melee_range');
    let best: BattleUnit | null = null;
    let bestD = Infinity;
    for (const e of this.units) {
      if (e.side === unit.side) continue;
      if (e.state !== 'active' || e.routed) continue;
      const d = dist(unit.pos, e.pos);
      if (d > range + DIST_EPS) continue;
      if (d < bestD - 1e-12 || (Math.abs(d - bestD) <= 1e-12 && (!best || e.unitId < best.unitId))) {
        best = e;
        bestD = d;
      }
    }
    return best;
  }

  /** 进攻指令的目标：目标倒地/脱离/溃逃时重新找最近目标。 */
  private resolveAttackTarget(unit: BattleUnit): BattleUnit | null {
    if (!unit.command || unit.command.type !== 'attack') return null;
    const cmd = unit.command;
    let target = cmd.targetUnitId !== null ? this.unitMap.get(cmd.targetUnitId) ?? null : null;
    if (!target || target.side === unit.side || target.state !== 'active' || target.routed) {
      target = this.findTarget(unit);
      cmd.targetUnitId = target ? target.unitId : null;
    }
    return target;
  }

  private findPossessedAttackTarget(unit: BattleUnit): BattleUnit | null {
    const pos = unit.pos;
    const aim = this.tickAim ?? { x: pos.x + Math.cos(unit.facing) * 10, y: pos.y + Math.sin(unit.facing) * 10 };
    const aimAngle = this.tickAim
      ? Math.atan2(aim.y - pos.y, aim.x - pos.x)
      : unit.facing;
    const archerRanged = isRangedWeapon(unit.weapon.type);
    const brawling = archerRanged && isInMeleeBrawl(unit, this.units);
    const useFist = brawling;

    if (archerRanged && !brawling) {
      const range = computeAttackRange(unit, false);
      const snap = C('input.ranged_snap');
      let best: BattleUnit | null = null;
      let bestClickD = Infinity;
      for (const e of this.units) {
        if (e.side === unit.side || e.state !== 'active') continue;
        if (dist(pos, e.pos) > range + DIST_EPS) continue;
        const clickD = dist(aim, e.pos);
        if (clickD > snap + DIST_EPS) continue;
        if (clickD < bestClickD - 1e-12 || (Math.abs(clickD - bestClickD) <= 1e-12 && (!best || e.unitId < best.unitId))) {
          best = e;
          bestClickD = clickD;
        }
      }
      return best;
    }

    // 近战（含弓手近身搏斗）：朝向鼠标方向 ± front_half_angle 扇形内、触及范围内最近的敌人
    const halfAngle = (C('battle.front_half_angle') * Math.PI) / 180;
    const reach = computeAttackRange(unit, useFist);
    let best: BattleUnit | null = null;
    let bestD = Infinity;
    for (const e of this.units) {
      if (e.side === unit.side || e.state !== 'active') continue;
      const d = dist(pos, e.pos);
      if (d > reach + unitRadius(e) + DIST_EPS) continue;
      if (!isWithinSector(pos, aimAngle, e.pos, halfAngle)) continue;
      if (d < bestD - 1e-12 || (Math.abs(d - bestD) <= 1e-12 && (!best || e.unitId < best.unitId))) {
        best = e;
        bestD = d;
      }
    }
    return best;
  }

  // ---------------------------------------------------------------- 决策

  private decideAll(): Map<number, Decision> {
    const decisions = new Map<number, Decision>();
    for (const unit of this.units) {
      if (unit.state !== 'active') {
        decisions.set(unit.unitId, emptyDecision());
        continue;
      }
      const dec = emptyDecision();
      this.decideUnit(unit, dec);
      decisions.set(unit.unitId, dec);
    }
    return decisions;
  }

  private decideUnit(unit: BattleUnit, dec: Decision): void {
    if (unit.routed) {
      dec.moveKind = 'dir';
      dec.moveDir = this.routedDirection(unit);
      return;
    }

    const possessed = this.getPossessedUnit();
    if (possessed && unit.unitId === possessed.unitId) {
      if (this.tickMove) {
        const len = Math.hypot(this.tickMove.x, this.tickMove.y);
        if (len > 1e-9) {
          dec.moveKind = 'dir';
          dec.moveDir = { x: this.tickMove.x / len, y: this.tickMove.y / len };
        }
      }
      if (this.tickAttack && isReady(unit.attackCooldown)) {
        const target = this.findPossessedAttackTarget(unit);
        if (target) {
          const archerRanged = isRangedWeapon(unit.weapon.type);
          const brawling = archerRanged && isInMeleeBrawl(unit, this.units);
          dec.attackTargetId = target.unitId;
          dec.useFist = brawling;
          dec.ranged = archerRanged && !brawling;
          dec.attacksThisStep = true;
        }
      }
      return;
    }

    const cmd = unit.command;
    if (!cmd) return;

    const archerRanged = isRangedWeapon(unit.weapon.type);
    const brawling = archerRanged && isInMeleeBrawl(unit, this.units);

    if (cmd.type === 'attack') {
      if (brawling) {
        const target = this.nearestMeleeBrawlTarget(unit);
        if (target) this.planMeleeAttack(unit, target, true, dec);
        return;
      }
      const target = this.resolveAttackTarget(unit);
      if (!target) return;
      if (archerRanged) this.planRangedAttack(unit, target, dec);
      else this.planMeleeAttack(unit, target, false, dec);
      return;
    }

    if (cmd.type === 'hold') {
      if (!cmd.arrived) {
        if (dist(unit.pos, cmd.slot) < C('hold.arrive_eps')) {
          cmd.arrived = true;
        } else {
          dec.moveKind = 'point';
          dec.moveTo = { x: cmd.slot.x, y: cmd.slot.y };
          dec.stopDist = 0;
          return;
        }
      }
      // 到达后：原地不动，面向敌方一侧；只攻击触及/射程内目标
      dec.face = this.holdFacing(unit.side);
      if (brawling) {
        const target = this.nearestMeleeBrawlTarget(unit);
        if (target) {
          const reach = computeAttackRange(unit, true) + unitRadius(target);
          if (dist(unit.pos, target.pos) <= reach + DIST_EPS && isReady(unit.attackCooldown)) {
            this.setAttackDecision(dec, target, true, false);
          }
        }
      } else if (archerRanged) {
        const target = this.findTarget(unit);
        if (target) {
          const range = computeAttackRange(unit, false);
          if (dist(unit.pos, target.pos) <= range + DIST_EPS && isReady(unit.attackCooldown)) {
            this.setAttackDecision(dec, target, false, true);
          }
        }
      } else {
        const target = this.findTarget(unit);
        if (target) {
          const reach = computeAttackRange(unit, false) + unitRadius(target);
          if (dist(unit.pos, target.pos) <= reach + DIST_EPS && isReady(unit.attackCooldown)) {
            this.setAttackDecision(dec, target, false, false);
          }
        }
      }
      return;
    }

    // follow
    const anchor = this.getPossessedUnit();
    if (!anchor || anchor.state !== 'active') {
      // 兜底：模式切换时 follow 应已转为 attack；这里按寻找最近目标处理
      const target = this.findTarget(unit);
      if (!target) return;
      if (archerRanged && !brawling) this.planRangedAttack(unit, target, dec);
      else this.planMeleeAttack(unit, target, brawling, dec);
      return;
    }

    if (brawling) {
      const target = this.nearestMeleeBrawlTarget(unit);
      if (target) this.planMeleeAttack(unit, target, true, dec);
      return;
    }

    if (archerRanged) {
      const range = computeAttackRange(unit, false);
      let best: BattleUnit | null = null;
      let bestAnchorD = Infinity;
      for (const e of this.units) {
        if (e.side === unit.side || e.state !== 'active' || e.routed) continue;
        if (dist(unit.pos, e.pos) > range + DIST_EPS) continue;
        const ad = dist(anchor.pos, e.pos);
        if (ad < bestAnchorD - 1e-12 || (Math.abs(ad - bestAnchorD) <= 1e-12 && (!best || e.unitId < best.unitId))) {
          best = e;
          bestAnchorD = ad;
        }
      }
      if (best) {
        if (isReady(unit.attackCooldown)) this.setAttackDecision(dec, best, false, true);
        return;
      }
      if (dist(unit.pos, anchor.pos) > C('follow.archer_keep_radius') + DIST_EPS) {
        dec.moveKind = 'point';
        dec.moveTo = { x: anchor.pos.x, y: anchor.pos.y };
        dec.stopDist = 0;
      } else {
        dec.face = anchor.facing;
      }
      return;
    }

    // follow 近战
    const engageRadius = C('follow.engage_radius');
    let target: BattleUnit | null = null;
    let bestSelfD = Infinity;
    for (const e of this.units) {
      if (e.side === unit.side || e.state !== 'active' || e.routed) continue;
      if (dist(anchor.pos, e.pos) > engageRadius + DIST_EPS) continue;
      const sd = dist(unit.pos, e.pos);
      if (sd < bestSelfD - 1e-12 || (Math.abs(sd - bestSelfD) <= 1e-12 && (!target || e.unitId < target.unitId))) {
        target = e;
        bestSelfD = sd;
      }
    }
    if (target) {
      this.planMeleeAttack(unit, target, false, dec);
      return;
    }
    if (dist(unit.pos, anchor.pos) > C('follow.keep_radius') + DIST_EPS) {
      dec.moveKind = 'point';
      dec.moveTo = { x: anchor.pos.x, y: anchor.pos.y };
      dec.stopDist = 0;
    } else {
      dec.face = anchor.facing;
    }
  }

  private setAttackDecision(dec: Decision, target: BattleUnit, useFist: boolean, ranged: boolean): void {
    dec.attackTargetId = target.unitId;
    dec.useFist = useFist;
    dec.ranged = ranged;
    dec.attacksThisStep = true;
  }

  private planMeleeAttack(unit: BattleUnit, target: BattleUnit, useFist: boolean, dec: Decision): void {
    const reach = computeAttackRange(unit, useFist) + unitRadius(target);
    if (dist(unit.pos, target.pos) <= reach + DIST_EPS) {
      if (isReady(unit.attackCooldown)) {
        this.setAttackDecision(dec, target, useFist, false);
      }
    } else {
      dec.moveKind = 'point';
      dec.moveTo = { x: target.pos.x, y: target.pos.y };
      dec.stopDist = reach;
    }
  }

  private planRangedAttack(unit: BattleUnit, target: BattleUnit, dec: Decision): void {
    const range = computeAttackRange(unit, false);
    if (dist(unit.pos, target.pos) <= range + DIST_EPS) {
      if (isReady(unit.attackCooldown)) {
        this.setAttackDecision(dec, target, false, true);
      }
    } else {
      dec.moveKind = 'point';
      dec.moveTo = { x: target.pos.x, y: target.pos.y };
      dec.stopDist = range;
    }
  }

  private holdFacing(side: BattleSide): number {
    return side === 'defender' ? Math.PI : 0;
  }

  private routedDirection(unit: BattleUnit): { x: number; y: number } {
    const width = C('battle.width');
    const height = C('battle.height');
    const options: { d: number; x: number; y: number }[] = [
      { d: unit.pos.x, x: -1, y: 0 },
      { d: width - unit.pos.x, x: 1, y: 0 },
      { d: unit.pos.y, x: 0, y: -1 },
      { d: height - unit.pos.y, x: 0, y: 1 },
    ];
    let best = options[0];
    for (let i = 1; i < options.length; i++) {
      if (options[i].d < best.d - 1e-12) best = options[i];
    }
    return { x: best.x, y: best.y };
  }

  // ---------------------------------------------------------------- 移动与碰撞

  private executeMovement(decisions: Map<number, Decision>, dt: number): void {
    const width = C('battle.width');
    const height = C('battle.height');
    const possessed = this.getPossessedUnit();

    for (const unit of this.units) {
      if (unit.state !== 'active') continue;
      const dec = decisions.get(unit.unitId) ?? emptyDecision();
      const oldX = unit.pos.x;
      const oldY = unit.pos.y;
      let moved = false;

      if (dec.moveKind === 'dir' && dec.moveDir) {
        const speed = computeMoveSpeed(unit);
        unit.pos.x += dec.moveDir.x * speed * dt;
        unit.pos.y += dec.moveDir.y * speed * dt;
        if (!unit.routed) {
          unit.pos.x = clamp(unit.pos.x, 0, width);
          unit.pos.y = clamp(unit.pos.y, 0, height);
        }
        const adx = unit.pos.x - oldX;
        const ady = unit.pos.y - oldY;
        const alen = Math.hypot(adx, ady);
        moved = alen > 1e-12;
        if (moved) {
          const keepAim = possessed && unit.unitId === possessed.unitId && this.tickAim;
          if (!keepAim) unit.facing = Math.atan2(ady, adx);
        }
      } else if (dec.moveKind === 'point' && dec.moveTo) {
        const speed = computeMoveSpeed(unit);
        const dx = dec.moveTo.x - unit.pos.x;
        const dy = dec.moveTo.y - unit.pos.y;
        const d = Math.hypot(dx, dy);
        if (d > 1e-12) {
          const maxMove = speed * dt;
          const allowed = dec.stopDist > 0 ? Math.max(0, d - dec.stopDist) : d;
          const moveDist = Math.min(maxMove, allowed);
          if (moveDist > 1e-12) {
            unit.pos.x += (dx / d) * moveDist;
            unit.pos.y += (dy / d) * moveDist;
            if (!unit.routed) {
              unit.pos.x = clamp(unit.pos.x, 0, width);
              unit.pos.y = clamp(unit.pos.y, 0, height);
            }
            const adx = unit.pos.x - oldX;
            const ady = unit.pos.y - oldY;
            const alen = Math.hypot(adx, ady);
            moved = alen > 1e-12;
            if (moved) {
              const keepAim = possessed && unit.unitId === possessed.unitId && this.tickAim;
              if (!keepAim) unit.facing = Math.atan2(ady, adx);
              if (unit.command && unit.command.type === 'hold' && !unit.command.arrived) {
                if (dist(unit.pos, unit.command.slot) < C('hold.arrive_eps')) {
                  unit.command.arrived = true;
                }
              }
            }
          }
        }
      }

      if (!moved && dec.face !== null && !unit.routed) {
        unit.facing = dec.face;
      }

      // 冲锋计时（仅骑槊）；被推开不计入，发动攻击后清零
      if (unit.weapon.type === 'lance' && !unit.routed) {
        if (moved) {
          unit.chargeTimer += dt;
          if (unit.chargeTimer + TICK_EPS >= C('cav.charge_time')) unit.charging = true;
        } else if (!dec.attacksThisStep) {
          unit.chargeTimer = 0;
          unit.charging = false;
        }
      }
    }

    // 碰撞分离：对每一对重叠的存活单位（倒地和已脱离的不算）
    const alive = this.units.filter((u) => u.state === 'active');
    for (let i = 0; i < alive.length; i++) {
      const a = alive[i];
      for (let j = i + 1; j < alive.length; j++) {
        const b = alive[j];
        const minD = unitRadius(a) + unitRadius(b);
        const dx = b.pos.x - a.pos.x;
        const dy = b.pos.y - a.pos.y;
        const d = Math.hypot(dx, dy);
        if (d >= minD) continue;
        if (d < 1e-12) {
          const half = minD / 2;
          a.pos.x -= half;
          b.pos.x += half;
        } else {
          const overlap = minD - d;
          const nx = dx / d;
          const ny = dy / d;
          a.pos.x -= nx * overlap * 0.5;
          a.pos.y -= ny * overlap * 0.5;
          b.pos.x += nx * overlap * 0.5;
          b.pos.y += ny * overlap * 0.5;
        }
      }
    }

    // 限制在边界内（溃逃中的单位除外）
    for (const unit of this.units) {
      if (unit.state !== 'active' || unit.routed) continue;
      unit.pos.x = clamp(unit.pos.x, 0, width);
      unit.pos.y = clamp(unit.pos.y, 0, height);
    }
  }

  // ---------------------------------------------------------------- 拒马迎击

  private executeBrace(): void {
    const polearms = this.units.filter(
      (u) =>
        u.state === 'active' &&
        !u.routed &&
        (u.weapon.type === 'spear' || u.weapon.type === 'ji') &&
        isReady(u.braceCooldown),
    );
    for (const u of polearms) {
      if (u.state !== 'active' || u.routed || !isReady(u.braceCooldown)) continue;
      const range = computeAttackRange(u, false);
      let best: BattleUnit | null = null;
      let bestD = Infinity;
      for (const c of this.units) {
        if (c.side === u.side) continue;
        if (c.state !== 'active' || c.routed) continue;
        if (c.weapon.type !== 'lance' || !c.charging) continue;
        const d = dist(u.pos, c.pos);
        if (d > range + unitRadius(c) + DIST_EPS) continue;
        if (!isInFront(u, c.pos)) continue;
        if (d < bestD - 1e-12 || (Math.abs(d - bestD) <= 1e-12 && (!best || c.unitId < best.unitId))) {
          best = c;
          bestD = d;
        }
      }
      if (!best) continue;

      u.facing = Math.atan2(best.pos.y - u.pos.y, best.pos.x - u.pos.x);
      const dmg = computeDamage(u, best, {
        attackerMeleeBrawl: false,
        targetInMeleeBrawl: false,
        chargeHit: false,
        brace: true,
      });
      const targetPossessed = this.isPossessed(best);
      const res = applyDamageToTarget(best, dmg, { possessed: targetPossessed });
      this.emit({
        type: 'hit',
        tick: this.tickCount,
        x: best.pos.x,
        y: best.pos.y,
        unitId: u.unitId,
        targetUnitId: best.unitId,
        amount: dmg,
        ranged: false,
      });

      // 骑兵立即结束冲锋；触发"被迎击"
      best.charging = false;
      best.chargeTimer = 0;
      changeMorale(best, C('morale.on_braced'), { possessed: targetPossessed });
      if (best.state === 'active') {
        applyRearHitMorale(best, u.pos, { possessed: targetPossessed });
      }
      this.notifyDamageReceived(best);
      if (res.downed) {
        applyKillRewards(u, best);
        this.emit({ type: 'downed', tick: this.tickCount, x: best.pos.x, y: best.pos.y, unitId: best.unitId });
        this.handleUnitDowned(best);
      }
      u.braceCooldown = C('polearm.brace_cooldown');
    }
  }

  // ---------------------------------------------------------------- 普通攻击

  private executeAttacks(decisions: Map<number, Decision>): void {
    for (const unit of this.units) {
      if (unit.state !== 'active' || unit.routed) continue;
      const dec = decisions.get(unit.unitId);
      if (!dec || !dec.attacksThisStep || dec.attackTargetId === null) continue;
      const target = this.unitMap.get(dec.attackTargetId);
      if (!target || target.state !== 'active') continue;

      const useFist = dec.useFist;
      let ranged = dec.ranged;
      if (ranged && isInMeleeBrawl(unit, this.units)) {
        // 动作结算时已处于近身搏斗，不能射击；本步不出手
        continue;
      }
      let inRange: boolean;
      if (ranged) {
        const range = computeAttackRange(unit, false);
        inRange = dist(unit.pos, target.pos) <= range + DIST_EPS;
      } else {
        const reach = computeAttackRange(unit, useFist) + unitRadius(target);
        inRange = dist(unit.pos, target.pos) <= reach + DIST_EPS;
      }
      if (!inRange) continue;

      const possessed = this.isPossessed(unit);
      if (!(possessed && this.tickAim)) {
        const dx = target.pos.x - unit.pos.x;
        const dy = target.pos.y - unit.pos.y;
        if (dx * dx + dy * dy > 1e-18) unit.facing = Math.atan2(dy, dx);
      }

      const chargeHit = !ranged && unit.charging;
      const targetInBrawl = isInMeleeBrawl(target, this.units);
      const dmg = computeDamage(unit, target, {
        attackerMeleeBrawl: useFist,
        targetInMeleeBrawl: targetInBrawl,
        chargeHit,
      });
      const targetPossessed = this.isPossessed(target);
      const res = applyDamageToTarget(target, dmg, { possessed: targetPossessed });

      this.emit({
        type: 'hit',
        tick: this.tickCount,
        x: target.pos.x,
        y: target.pos.y,
        unitId: unit.unitId,
        targetUnitId: target.unitId,
        amount: dmg,
        ranged,
      });
      this.notifyDamageReceived(target);

      if (res.downed) {
        applyKillRewards(unit, target);
        this.emit({ type: 'downed', tick: this.tickCount, x: target.pos.x, y: target.pos.y, unitId: target.unitId });
        this.handleUnitDowned(target);
      } else if (target.state === 'active') {
        // 乌号：远程命中未倒地目标
        applyWuhaoMorale(unit, target, ranged, { possessed: targetPossessed });
        if (chargeHit) {
          changeMorale(target, C('morale.on_charged'), { possessed: targetPossessed });
        }
        if (!ranged) {
          applyRearHitMorale(target, unit.pos, { possessed: targetPossessed });
        }
        if (chargeHit) {
          // 冲锋击退：沿攻击方向击退 cav.charge_knockback 米
          let dirX = target.pos.x - unit.pos.x;
          let dirY = target.pos.y - unit.pos.y;
          const d = Math.hypot(dirX, dirY);
          if (d > 1e-12) {
            dirX /= d;
            dirY /= d;
          } else {
            dirX = Math.cos(unit.facing);
            dirY = Math.sin(unit.facing);
          }
          const kb = C('cav.charge_knockback');
          target.pos.x += dirX * kb;
          target.pos.y += dirY * kb;
          if (!target.routed) {
            target.pos.x = clamp(target.pos.x, 0, C('battle.width'));
            target.pos.y = clamp(target.pos.y, 0, C('battle.height'));
          }
        }
      }

      unit.attackCooldown = computeAttackInterval(unit, useFist);
      // 发动攻击后冲锋计时清零
      unit.chargeTimer = 0;
      unit.charging = false;
    }
  }

  // ---------------------------------------------------------------- 每步末尾

  private executePerSecond(dt: number): void {
    for (const unit of this.units) {
      if (unit.state !== 'active') continue;
      if (!unit.routed && isInMeleeBrawl(unit, this.units)) {
        applyArcherMeleeMorale(unit, dt, { possessed: this.isPossessed(unit) });
      }
      ensureRouted(unit, this.isPossessed(unit));
    }
  }

  private checkFled(): void {
    const width = C('battle.width');
    const height = C('battle.height');
    for (const unit of this.units) {
      if (unit.state !== 'active' || !unit.routed) continue;
      if (unit.pos.x < 0 || unit.pos.x > width || unit.pos.y < 0 || unit.pos.y > height) {
        unit.state = 'fled';
        unit.command = null;
        unit.charging = false;
        unit.chargeTimer = 0;
      }
    }
  }

  private isSideCollapsed(side: BattleSide): boolean {
    for (const unit of this.units) {
      if (unit.side !== side) continue;
      if (unit.state === 'active' && !unit.routed) return false;
    }
    return true;
  }

  private checkVictory(): void {
    const attDown = this.isSideCollapsed('attacker');
    const defDown = this.isSideCollapsed('defender');
    if (attDown || defDown) {
      if (defDown && !attDown) this.finish('attacker_win');
      else this.finish('defender_win');
      return;
    }
    if (this.elapsedSec + 1e-9 >= C('battle.time_limit')) {
      this.finish('defender_win');
    }
  }

  // ---------------------------------------------------------------- 敌方 AI 与模式切换

  private checkDefenderAggroByDistance(): void {
    if (this.aggroTriggered || this.enemySide !== 'defender') return;
    const radius = C('ai.defender_aggro_radius');
    const defenders = this.units.filter((u) => u.side === this.enemySide && u.state === 'active');
    const players = this.units.filter((u) => u.side === this.playerSide && u.state === 'active');
    for (const d of defenders) {
      for (const p of players) {
        if (dist(d.pos, p.pos) <= radius + DIST_EPS) {
          this.triggerAggro();
          return;
        }
      }
    }
  }

  private notifyDamageReceived(target: BattleUnit): void {
    if (this.enemySide === 'defender' && target.side === this.enemySide) {
      this.triggerAggro();
    }
  }

  private triggerAggro(): void {
    if (this.aggroTriggered || this.enemySide !== 'defender') return;
    this.aggroTriggered = true;
    for (const u of this.units) {
      if (u.side !== this.enemySide) continue;
      if (u.state !== 'active' || u.routed) continue;
      u.command = { type: 'attack', targetUnitId: null };
    }
    this.emit({ type: 'aggro', tick: this.tickCount, text: 'aggro' });
  }

  private handleUnitDowned(victim: BattleUnit): void {
    if (this.controlMode !== 'possess' || this.possessedUnitId !== victim.unitId) return;
    if (victim.side !== this.playerSide) return;
    // 附身单位倒地：模式切换为只指挥，原本"跟随"的单位改为"进攻"
    this.controlMode = 'command';
    this.possessedUnitId = null;
    for (const u of this.units) {
      if (u.side !== this.playerSide || u.state !== 'active') continue;
      if (u.command && u.command.type === 'follow') {
        u.command = { type: 'attack', targetUnitId: null };
      }
    }
    this.emit({ type: 'mode', tick: this.tickCount, text: 'command' });
  }

  // ---------------------------------------------------------------- 结束

  private finish(outcome: BattleOutcome): void {
    if (this.finished) return;
    this.finished = true;
    this.outcome = outcome;
    // 战斗结束时仍在溃逃中的单位，按已脱离处理
    for (const u of this.units) {
      if (u.state === 'active' && u.routed) {
        u.state = 'fled';
        u.command = null;
      }
    }
    const playerUnits: PlayerUnitResult[] = this.units
      .filter((u) => u.side === this.playerSide && u.isPlayer && !u.isMilitia && u.soldierId !== null)
      .map((u) => ({
        soldierId: u.soldierId as SoldierId,
        final: (u.state === 'downed' ? 'downed' : u.state === 'fled' ? 'fled' : 'alive') as
          | 'alive'
          | 'downed'
          | 'fled',
        kills: u.kills,
        namedKills: u.namedKills,
      }));
    const enemyDowned: EnemyDownedInfo[] = this.units
      .filter((u) => u.side === this.enemySide && u.state === 'downed')
      .map((u) => ({
        weaponType: u.weapon.type as WeaponType,
        weaponTier: u.weapon.tier,
        armorType: u.armor.type as ArmorType,
        armorTier: u.armor.tier,
        isNamed: u.isNamed,
      }));
    this.result = {
      outcome,
      durationSec: this.elapsedSec,
      initialCounts: { ...this.initialCounts },
      playerUnits,
      enemyDowned,
    };
  }
}

/** 无画面运行整场战斗（D60 §3.6）：输入战斗初始化、输入序列（按模拟 tick 索引）和注入的随机源。 */
export function runBattle(
  init: BattleInitData,
  inputs: BattleInput[] = [],
  _rng?: unknown,
): BattleResult {
  const battle = new Battle(init);
  let index = 0;
  const maxTicks = Math.ceil(C('battle.time_limit') * C('battle.tick_hz')) + 2;
  while (!battle.finished && index < maxTicks) {
    battle.step(inputs[index] ?? {});
    index += 1;
  }
  if (!battle.result) throw new Error('战斗未在时间上限内结束');
  return battle.result;
}
