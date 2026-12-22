// 平面几何与扇区判定（D26 §1）。
import { C } from '../../data/tables';

export interface Point {
  x: number;
  y: number;
}

export function dist(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function distSq(a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return dx * dx + dy * dy;
}

/** 归一到 (-π, π] 的夹角差。 */
export function angleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d <= -Math.PI) d += Math.PI * 2;
  return d;
}

function dirAngle(from: Point, to: Point): number | null {
  if (distSq(from, to) < 1e-18) return null;
  return Math.atan2(to.y - from.y, to.x - from.x);
}

const ANGLE_EPS = 1e-9;

/** 点是否位于目标正面扇区（目标朝向与"目标指向点"的夹角 ≤ front_half_angle）。 */
export function isInFront(target: { pos: Point; facing: number }, point: Point): boolean {
  const a = dirAngle(target.pos, point);
  if (a === null) return false;
  const half = (C('battle.front_half_angle') * Math.PI) / 180;
  return Math.abs(angleDiff(a, target.facing)) <= half + ANGLE_EPS;
}

/** 点是否位于目标背后扇区（夹角 ≥ 180° − rear_half_angle）。 */
export function isInRear(target: { pos: Point; facing: number }, point: Point): boolean {
  const a = dirAngle(target.pos, point);
  if (a === null) return false;
  const limit = Math.PI - (C('battle.rear_half_angle') * Math.PI) / 180;
  return Math.abs(angleDiff(a, target.facing)) >= limit - ANGLE_EPS;
}

/** 点到以 origin 为原点、朝 angle 方向 ± halfAngle（弧度）的扇形夹角是否在范围内。 */
export function isWithinSector(origin: Point, angle: number, point: Point, halfAngleRad: number): boolean {
  const a = dirAngle(origin, point);
  if (a === null) return false;
  return Math.abs(angleDiff(a, angle)) <= halfAngleRad + ANGLE_EPS;
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}
