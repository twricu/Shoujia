// 战斗模拟（D26）。固定步长、无随机数、不涉及画面。
// 换引擎时照这个文件翻译即可：步骤顺序见 stepBattle()，与 D26 §9 一一对应。
import { ENUMS, K, WEAPONS } from '../data/tables';
import { clamp, computePanel, EPS, moraleState, type Panel } from './panel';
import type {
  BattleOutcome, BattleRecord, BattleResult, BattleSide, BattleSnapshot, BattleUnit, PlayerCommand, UnitClass, Vec,
} from './types';

export const DT = 1 / K['battle.tick_hz'];
const W = K['battle.width'];
const H = K['battle.height'];
const TIME_LIMIT_TICKS = Math.round(K['battle.time_limit'] * K['battle.tick_hz']);

/** 夹角只在载入时算一次 cos，之后都用点积比较（D64 §3）。抹掉末位误差，让 60° 正好是 0.5 */
const cosDeg = (d: number): number => Math.round(Math.cos((d * Math.PI) / 180) * 1e12) / 1e12;
const COS_FRONT = cosDeg(K['battle.front_half_angle']);
const COS_REAR = cosDeg(180 - K['battle.rear_half_angle']);

/** 这一步发生的事，只给画面看，不影响规则 */
export type BattleEvent =
  | { type: 'strike'; attackerId: number; targetId: number; damage: number; ranged: boolean; fist: boolean; charge: boolean; missed: boolean }
  | { type: 'brace'; attackerId: number; targetId: number; damage: number }
  | { type: 'down'; unitId: number; killerId: number }
  | { type: 'rout'; unitId: number }
  | { type: 'fled'; unitId: number };

export interface Battle {
  units: BattleUnit[]; // 按单位 ID 从小到大
  panels: Panel[]; // 与 units 同下标
  playerSide: BattleSide;
  tick: number;
  outcome: BattleOutcome | null;
  enemyProvoked: boolean; // 敌方守军已经改为进攻
  initialCounts: { player: number; enemy: number };
  events: BattleEvent[]; // 上一步的事件，每步开始时清空
}

// ---------- 布阵（D26 §2） ----------

const forwardX = (side: BattleSide): number => (side === 'attacker' ? 1 : -1);
const DEPLOY_ORDER = Object.fromEntries(Object.entries(ENUMS.unitClasses).map(([k, v]) => [k, v.deployOrder])) as Record<UnitClass, number>;

/** 给一方的单位排好初始位置和朝向 */
export function deploySide(units: BattleUnit[], side: BattleSide): void {
  const list = units.filter((u) => u.side === side)
    .sort((a, b) => DEPLOY_ORDER[a.unitClass] - DEPLOY_ORDER[b.unitClass] || a.unitId - b.unitId);
  const size = K['deploy.column_size'];
  const fx = forwardX(side);
  const firstX = side === 'attacker' ? K['deploy.first_column_x'] : W - K['deploy.first_column_x'];
  list.forEach((u, i) => {
    const col = Math.floor(i / size);
    const inCol = Math.min(size, list.length - col * size);
    u.pos = { x: firstX - fx * col * K['deploy.column_gap'], y: H / 2 + ((i % size) - (inCol - 1) / 2) * K['deploy.spacing'] };
    u.facing = { x: fx, y: 0 };
  });
}

/** 开战时的命令（D26 §2、§5.3）：我方和敌方守军坚守原地，敌方进攻方全体进攻 */
export function initialCommand(u: BattleUnit): BattleUnit['command'] {
  if (!u.isPlayer && u.side === 'attacker') return { type: 'attack', targetUnitId: null };
  return { type: 'hold', slot: { ...u.pos }, arrived: true };
}

export function createBattle(units: BattleUnit[], playerSide: BattleSide): Battle {
  const sorted = units.map((u) => structuredClone(u)).sort((a, b) => a.unitId - b.unitId);
  return {
    units: sorted,
    panels: sorted.map(computePanel),
    playerSide,
    tick: 0,
    outcome: null,
    enemyProvoked: false,
    initialCounts: {
      player: sorted.filter((u) => u.isPlayer && !u.isMilitia).length,
      enemy: sorted.filter((u) => !u.isPlayer).length,
    },
    events: [],
  };
}

// ---------- 小工具 ----------

const dist = (a: Vec, b: Vec): number => {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
};
/** 可攻击目标：战斗中且没有溃逃（D26 §5） */
const attackable = (u: BattleUnit): boolean => u.state === 'active' && !u.routed;
const unitIndex = (b: Battle, id: number): number => b.units.findIndex((u) => u.unitId === id);

/** 离 u 最近的、满足条件的敌人；距离相同取 ID 小的 */
function nearestEnemy(b: Battle, u: BattleUnit, ok: (e: BattleUnit, i: number, d: number) => boolean): number {
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < b.units.length; i++) {
    const e = b.units[i];
    if (e.side === u.side || e.state !== 'active') continue;
    const d = dist(u.pos, e.pos);
    if (d < bestD && ok(e, i, d)) { best = i; bestD = d; }
  }
  return best;
}
const findTarget = (b: Battle, u: BattleUnit): number => {
  const t = nearestEnemy(b, u, attackable);
  return t >= 0 ? t : nearestEnemy(b, u, (e) => e.routed);
};

/** 攻击者相对目标朝向的位置：正面、背后或侧面（D26 §1）。两者重合时按正面算 */
export function sector(target: { pos: Vec; facing: Vec }, attackerPos: Vec): 'front' | 'rear' | 'side' {
  const dx = attackerPos.x - target.pos.x;
  const dy = attackerPos.y - target.pos.y;
  const len = Math.sqrt(dx * dx + dy * dy);
  const dot = target.facing.x * dx + target.facing.y * dy;
  if (dot >= COS_FRONT * len) return 'front';
  return dot <= COS_REAR * len ? 'rear' : 'side';
}

/** 弓手 2 米内有可攻击目标，就处于近身搏斗（D26 §6） */
const inBrawl = (b: Battle, i: number): boolean => {
  const u = b.units[i];
  return u.unitClass === 'archer' && nearestEnemy(b, u, (e, _i, d) => attackable(e) && d <= K['archer.melee_range']) >= 0;
};

// ---------- 伤害（D42 §6） ----------

export interface StrikeOptions { fist?: boolean; special?: 'charge' | 'brace' | null; targetBrawling?: boolean }

export function strikeDamage(a: BattleUnit, ap: Panel, t: BattleUnit, tp: Panel, o: StrikeOptions = {}): number {
  const fist = o.fist ?? false;
  const ranged = ap.ranged && !fist;
  let dmg = fist ? ap.fist.atk : ap.atk;
  const am = moraleState(a.morale);
  if (am === 'high') dmg *= K['morale.high_atk_mult'];
  else if (am === 'shaken') dmg *= K['morale.shaken_atk_mult'];
  // 特性倍率：同一击最多一种
  if (o.special === 'charge') dmg *= K['cav.charge_mult'];
  else if (o.special === 'brace') dmg *= a.weapon.type === 'ji' ? K['polearm.brace_mult.ji'] : K['polearm.brace_mult.spear'];
  else if (a.weapon.type === 'bow' && !fist && t.armor.type === 'none') dmg *= K['bow.unarmored_mult'];
  if (ranged && t.weapon.type === 'ring_sword' && sector(t, a.pos) === 'front') dmg *= K['blade.shield_ranged_mult'];
  if (moraleState(t.morale) === 'shaken') dmg *= K['morale.shaken_taken_mult'];
  if (o.targetBrawling) dmg *= K['archer.melee_taken_mult'];
  const pen = fist ? ap.fist.pen : ap.pen;
  const reduction = clamp((tp.armor + (ranged && tp.heavy ? K['armor.heavy_ranged_bonus'] : 0) - pen) / 100, 0, K['armor.max_reduction']);
  return dmg * (1 - reduction);
}

/** 实际攻击间隔：面板间隔再乘高昂的加成 */
export const attackInterval = (u: BattleUnit, p: Panel, fist: boolean): number =>
  (fist ? p.fist.interval : p.interval) * (moraleState(u.morale) === 'high' ? K['morale.high_interval_mult'] : 1);

/** 实际移动速度：面板速度再乘动摇或溃逃的倍率 */
export const moveSpeed = (u: BattleUnit, p: Panel): number =>
  p.speed * (u.routed ? K['rout.speed_mult'] : moraleState(u.morale) === 'shaken' ? K['morale.shaken_speed_mult'] : 1);

const addMorale = (u: BattleUnit, delta: number): void => {
  const m = clamp(u.morale + delta, 0, 100);
  u.morale = m < EPS ? 0 : m;
};
const endCharge = (u: BattleUnit): void => { u.chargeTimer = 0; u.charging = false; };

/** 扣血，处理倒地、击杀和士气事件（D26 §6、§7）。返回目标是否倒地 */
export function applyHit(b: Battle, a: BattleUnit, t: BattleUnit, damage: number, o: { melee: boolean; rear: boolean; charge?: boolean; brace?: boolean }): boolean {
  t.hp -= damage;
  if (!t.isPlayer && t.side === 'defender') b.enemyProvoked = true;
  if (t.hp <= EPS) {
    t.hp = 0;
    t.state = 'downed';
    t.command = null;
    endCharge(t);
    a.kills++;
    if (t.isNamed) a.namedKills++;
    addMorale(a, K['morale.on_kill']);
    // 【饮血鸣锋】：同一步里已经倒地的持有者不再回血
    if (a.weapon.uniqueId === 'minghong' && a.state === 'active') a.hp = Math.min(a.maxHp, a.hp + a.maxHp * K['unique.minghong_heal_pct']);
    b.events.push({ type: 'down', unitId: t.unitId, killerId: a.unitId });
    return true;
  }
  if (!t.hp50Fired && t.hp < t.maxHp * 0.5) { t.hp50Fired = true; addMorale(t, K['morale.hp50']); }
  if (!t.hp25Fired && t.hp < t.maxHp * 0.25) { t.hp25Fired = true; addMorale(t, K['morale.hp25']); }
  if (o.charge) addMorale(t, K['morale.on_charged']);
  if (o.brace) addMorale(t, K['morale.on_braced']);
  if (o.melee && o.rear && t.rearHitCooldown <= EPS) {
    addMorale(t, K['morale.rear_hit']);
    t.rearHitCooldown = K['morale.rear_hit_cooldown'];
  }
  // 【惊弦落胆】：只在用乌号远程命中时
  if (!o.melee && a.weapon.uniqueId === 'wuhao') addMorale(t, K['unique.wuhao_morale']);
  return false;
}

// ---------- 玩家命令 ----------

/** 坚守的站位（D26 §5.2）：n 个人以 (x, y) 为中心的网格 */
export function holdSlots(n: number, x: number, y: number, side: BattleSide): Vec[] {
  const cols = K['hold.columns'];
  const gap = K['hold.spacing'];
  return Array.from({ length: n }, (_, i) => {
    const row = Math.floor(i / cols);
    const inRow = Math.min(cols, n - row * cols);
    return { x: clamp(x - forwardX(side) * row * gap, 0, W), y: clamp(y + ((i % cols) - (inRow - 1) / 2) * gap, 0, H) };
  });
}

export function applyCommand(b: Battle, c: PlayerCommand): void {
  if (b.outcome) return;
  if (c.type === 'retreat') return finish(b, 'player_retreat');
  const units = b.units.filter((u) => u.isPlayer && attackable(u) && c.unitIds.includes(u.unitId));
  if (c.type === 'attack') {
    const t = b.units.find((u) => u.unitId === c.targetUnitId);
    if (!t || t.isPlayer || !attackable(t)) return;
    for (const u of units) u.command = { type: 'attack', targetUnitId: t.unitId };
  } else {
    const slots = holdSlots(units.length, c.x, c.y, b.playerSide);
    units.forEach((u, i) => { u.command = { type: 'hold', slot: slots[i], arrived: false }; });
  }
}

/** 选中某个兵种（null = 全军）时包括哪些单位（D26 §4） */
export const selectUnits = (b: Battle, cls: UnitClass | null): number[] =>
  b.units.filter((u) => u.isPlayer && attackable(u) && (cls === null || u.unitClass === cls)).map((u) => u.unitId);

/** 右键点在 (x, y)：附近有敌人就进攻，否则在那里坚守（D26 §4） */
export function commandAt(b: Battle, unitIds: number[], x: number, y: number): PlayerCommand | null {
  if (!unitIds.length) return null;
  const p = { x: clamp(x, 0, W), y: clamp(y, 0, H) };
  let best: BattleUnit | null = null;
  let bestD = K['input.snap_radius'];
  for (const u of b.units) {
    if (u.isPlayer || !attackable(u)) continue;
    const d = dist(u.pos, p);
    if (d < bestD || (d === bestD && !best)) { best = u; bestD = d; }
  }
  return best ? { type: 'attack', unitIds, targetUnitId: best.unitId } : { type: 'hold', unitIds, x: p.x, y: p.y };
}

// ---------- 模拟步（D26 §9） ----------

interface Action { kind: 'idle' | 'move' | 'strike'; x: number; y: number; target: number; fist: boolean }

/** 第 2 步前：守军是否该改为进攻（D26 §5.3） */
function updateEnemyAi(b: Battle): void {
  if (b.playerSide !== 'attacker') return;
  if (!b.enemyProvoked) {
    const r = K['ai.defender_aggro_radius'];
    b.enemyProvoked = b.units.some((g) => !g.isPlayer && g.state === 'active'
      && b.units.some((p) => p.isPlayer && p.state === 'active' && dist(g.pos, p.pos) <= r + EPS));
  }
  if (!b.enemyProvoked) return;
  for (const u of b.units) if (!u.isPlayer && attackable(u) && u.command?.type === 'hold') u.command = { type: 'attack', targetUnitId: null };
}

function decide(b: Battle, i: number): Action {
  const u = b.units[i];
  const p = b.panels[i];
  const act: Action = { kind: 'idle', x: 0, y: 0, target: -1, fist: false };
  if (u.state !== 'active') return act;
  if (u.routed) {
    // 跑向最近的边界；距离相同时按左、右、下、上的顺序取
    const d = [u.pos.x, W - u.pos.x, u.pos.y, H - u.pos.y];
    const e = d.indexOf(Math.min(...d));
    const far = W + H;
    act.kind = 'move';
    act.x = e === 0 ? -far : e === 1 ? W + far : u.pos.x;
    act.y = e === 2 ? -far : e === 3 ? H + far : u.pos.y;
    return act;
  }
  const cmd = u.command;
  if (!cmd) return act;

  if (cmd.type === 'hold' && !cmd.arrived) {
    if (dist(u.pos, cmd.slot) < K['hold.arrive_eps']) cmd.arrived = true;
    else return { ...act, kind: 'move', x: cmd.slot.x, y: cmd.slot.y };
  }

  // 近身搏斗的弓手只能用农锄打 2 米内最近的敌人
  const brawl = u.unitClass === 'archer'
    ? nearestEnemy(b, u, (e, _i, d) => attackable(e) && d <= K['archer.melee_range']) : -1;
  const fist = brawl >= 0;
  const ranged = p.ranged && !fist;
  const reach = (t: number): number => (fist ? p.fist.range : p.range) + (ranged ? 0 : b.panels[t].radius);
  const canReach = (t: number): boolean => dist(u.pos, b.units[t].pos) <= reach(t) + EPS;

  let target: number;
  if (cmd.type === 'hold') {
    target = fist ? (canReach(brawl) ? brawl : -1) : nearestEnemy(b, u, (e, t) => attackable(e) && canReach(t));
    if (target < 0) { u.facing = { x: forwardX(u.side), y: 0 }; return act; }
  } else {
    if (fist) target = brawl;
    else {
      const cur = cmd.targetUnitId === null ? -1 : unitIndex(b, cmd.targetUnitId);
      target = cur >= 0 && attackable(b.units[cur]) ? cur : findTarget(b, u);
      cmd.targetUnitId = target >= 0 ? b.units[target].unitId : null;
    }
    if (target < 0) return act;
    if (!canReach(target)) return { ...act, kind: 'move', x: b.units[target].pos.x, y: b.units[target].pos.y };
  }
  return u.attackCooldown <= EPS ? { ...act, kind: 'strike', target, fist } : act;
}

function moveUnits(b: Battle, acts: Action[]): void {
  b.units.forEach((u, i) => {
    if (u.state !== 'active') return;
    const act = acts[i];
    let moved = false;
    if (act.kind === 'move') {
      const dx = act.x - u.pos.x;
      const dy = act.y - u.pos.y;
      const len = Math.sqrt(dx * dx + dy * dy);
      if (len > EPS) {
        const step = Math.min(moveSpeed(u, b.panels[i]) * DT, len);
        u.facing = { x: dx / len, y: dy / len };
        u.pos.x += u.facing.x * step;
        u.pos.y += u.facing.y * step;
        moved = true;
      }
    }
    if (u.weapon.type === 'lance' && !u.routed) {
      if (moved) {
        u.chargeTimer += DT;
        if (u.chargeTimer >= K['cav.charge_time'] - EPS) u.charging = true;
      } else if (act.kind !== 'strike') endCharge(u);
    }
  });
}

function separate(b: Battle): void {
  for (let i = 0; i < b.units.length; i++) {
    const u = b.units[i];
    if (u.state !== 'active') continue;
    for (let j = i + 1; j < b.units.length; j++) {
      const v = b.units[j];
      if (v.state !== 'active') continue;
      const dx = v.pos.x - u.pos.x;
      const dy = v.pos.y - u.pos.y;
      const min = b.panels[i].radius + b.panels[j].radius;
      const d2 = dx * dx + dy * dy;
      if (d2 >= min * min) continue;
      const d = Math.sqrt(d2);
      const nx = d > 0 ? dx / d : 1;
      const ny = d > 0 ? dy / d : 0;
      const push = (min - d) / 2;
      u.pos.x -= nx * push; u.pos.y -= ny * push;
      v.pos.x += nx * push; v.pos.y += ny * push;
    }
  }
  for (const u of b.units) if (u.state === 'active' && !u.routed) clampInside(u);
}
const clampInside = (u: BattleUnit): void => { u.pos.x = clamp(u.pos.x, 0, W); u.pos.y = clamp(u.pos.y, 0, H); };

function braceStep(b: Battle): void {
  b.units.forEach((u, i) => {
    if (u.unitClass !== 'polearm' || !attackable(u) || u.braceCooldown > EPS) return;
    const c = nearestEnemy(b, u, (e, ei, d) => attackable(e) && e.charging && d <= b.panels[i].range + b.panels[ei].radius + EPS && sector(u, e.pos) === 'front');
    if (c < 0) return;
    const t = b.units[c];
    const damage = strikeDamage(u, b.panels[i], t, b.panels[c], { special: 'brace' });
    endCharge(t);
    u.braceCooldown = K['polearm.brace_cooldown'];
    b.events.push({ type: 'brace', attackerId: u.unitId, targetId: t.unitId, damage });
    applyHit(b, u, t, damage, { melee: true, rear: sector(t, u.pos) === 'rear', brace: true });
  });
}

function attackStep(b: Battle, acts: Action[]): void {
  interface Hit { a: number; t: number; damage: number; ranged: boolean; fist: boolean; charge: boolean; rear: boolean; dir: Vec }
  const hits: Hit[] = [];
  // 5.1 先按第 4 步结束时的状态算出所有伤害
  const brawling = b.units.map((u, i) => u.state === 'active' && inBrawl(b, i));
  b.units.forEach((u, i) => {
    const act = acts[i];
    if (act.kind !== 'strike' || !attackable(u)) return;
    const t = act.target;
    const target = b.units[t];
    const p = b.panels[i];
    const ranged = p.ranged && !act.fist;
    if (target.state !== 'active' || (ranged && brawling[i])) return;
    const d = dist(u.pos, target.pos);
    if (d > (act.fist ? p.fist.range : p.range) + (ranged ? 0 : b.panels[t].radius) + EPS) return;
    const charge = u.charging;
    hits.push({
      a: i, t, ranged, fist: act.fist, charge,
      damage: strikeDamage(u, p, target, b.panels[t], { fist: act.fist, special: charge ? 'charge' : null, targetBrawling: brawling[t] }),
      rear: !ranged && sector(target, u.pos) === 'rear',
      dir: d > EPS ? { x: (target.pos.x - u.pos.x) / d, y: (target.pos.y - u.pos.y) / d } : { ...u.facing },
    });
  });
  // 5.2 按攻击者 ID 依次扣血；已倒地的目标不再受击，攻击者照常进入冷却
  for (const h of hits) {
    const u = b.units[h.a];
    const t = b.units[h.t];
    const missed = t.state !== 'active';
    b.events.push({ type: 'strike', attackerId: u.unitId, targetId: t.unitId, damage: h.damage, ranged: h.ranged, fist: h.fist, charge: h.charge, missed });
    if (missed) continue;
    const downed = applyHit(b, u, t, h.damage, { melee: !h.ranged, rear: h.rear, charge: h.charge });
    if (h.charge && !downed) {
      t.pos.x += h.dir.x * K['cav.charge_knockback'];
      t.pos.y += h.dir.y * K['cav.charge_knockback'];
      if (!t.routed) clampInside(t);
    }
  }
  // 5.3 转向目标、进入冷却
  for (const h of hits) {
    const u = b.units[h.a];
    u.facing = { ...h.dir };
    u.attackCooldown = attackInterval(u, b.panels[h.a], h.fist);
  }
  // 这一步要出手的游骑，冲锋状态保留到这里才清零
  b.units.forEach((u, i) => { if (acts[i].kind === 'strike') endCharge(u); });
}

const isBeaten = (b: Battle, side: BattleSide): boolean => b.units.every((u) => u.side !== side || !attackable(u));

function finish(b: Battle, outcome: BattleOutcome): void {
  b.outcome = outcome;
  for (const u of b.units) if (u.state === 'active' && u.routed) u.state = 'fled';
}

/** 模拟一步。命令要在调用前用 applyCommand 下达（第 1 步） */
export function stepBattle(b: Battle): void {
  if (b.outcome) return;
  b.events = [];
  for (const u of b.units) {
    u.attackCooldown = Math.max(0, u.attackCooldown - DT);
    u.braceCooldown = Math.max(0, u.braceCooldown - DT);
    u.rearHitCooldown = Math.max(0, u.rearHitCooldown - DT);
  }
  updateEnemyAi(b);
  const acts = b.units.map((_, i) => decide(b, i)); // 2
  moveUnits(b, acts); // 3
  separate(b);
  braceStep(b); // 4
  attackStep(b, acts); // 5
  // 6 近身搏斗的士气变化；判定新的溃逃
  const brawling = b.units.map((u, i) => attackable(u) && inBrawl(b, i));
  b.units.forEach((u, i) => { if (brawling[i]) addMorale(u, K['morale.archer_melee_per_sec'] * DT); });
  for (const u of b.units) {
    if (!attackable(u) || u.morale > 0) continue;
    u.routed = true;
    u.command = null;
    endCharge(u);
    b.events.push({ type: 'rout', unitId: u.unitId });
  }
  // 7 已脱离
  for (const u of b.units) {
    if (u.state === 'active' && u.routed && (u.pos.x < 0 || u.pos.x > W || u.pos.y < 0 || u.pos.y > H)) {
      u.state = 'fled';
      b.events.push({ type: 'fled', unitId: u.unitId });
    }
  }
  b.tick++;
  // 8 胜负
  const attackerBeaten = isBeaten(b, 'attacker');
  const defenderBeaten = isBeaten(b, 'defender');
  if (attackerBeaten || (!defenderBeaten && b.tick >= TIME_LIMIT_TICKS)) finish(b, 'defender_win');
  else if (defenderBeaten) finish(b, 'attacker_win');
}

export const battleSeconds = (b: Battle): number => b.tick / K['battle.tick_hz'];

export function battleResult(b: Battle): BattleResult {
  if (!b.outcome) throw new Error('战斗还没有结束');
  return {
    outcome: b.outcome,
    durationSec: battleSeconds(b),
    initialCounts: { ...b.initialCounts },
    playerUnits: b.units.filter((u) => u.isPlayer && !u.isMilitia && u.soldierId !== null).map((u) => ({
      soldierId: u.soldierId!, final: u.state === 'active' ? 'alive' as const : u.state, kills: u.kills, namedKills: u.namedKills,
    })),
    enemyDowned: b.units.filter((u) => !u.isPlayer && u.state === 'downed').map((u) => ({
      weaponType: u.weapon.type, weaponTier: u.weapon.type === 'fist' ? 0 : u.weapon.tier, armorType: u.armor.type, armorTier: u.armor.tier, isNamed: u.isNamed,
    })),
  };
}

// ---------- 无画面运行与标准战斗记录（D60 §3、D64 §5） ----------

export type BattleInputs = { tick: number; command: PlayerCommand }[];

/** 无画面跑完整场战斗。inputs 里的命令在对应的那一步开始前生效 */
export function runBattle(units: BattleUnit[], playerSide: BattleSide, inputs: BattleInputs = [], onTick?: (b: Battle) => void): Battle {
  const b = createBattle(units, playerSide);
  let next = 0;
  while (!b.outcome) {
    while (next < inputs.length && inputs[next].tick <= b.tick) applyCommand(b, inputs[next++].command);
    if (b.outcome) break;
    stepBattle(b);
    onTick?.(b);
  }
  return b;
}

const snapshot = (b: Battle): BattleSnapshot => ({
  tick: b.tick,
  units: b.units.map((u) => ({ id: u.unitId, x: u.pos.x, y: u.pos.y, hp: u.hp, morale: u.morale, state: u.state })),
});

export function recordBattle(name: string, units: BattleUnit[], playerSide: BattleSide, inputs: BattleInputs): BattleRecord {
  const snapshots: BattleSnapshot[] = [];
  const every = K['battle.tick_hz'];
  const b = runBattle(units, playerSide, inputs, (s) => { if (s.tick % every === 0 || s.outcome) snapshots.push(snapshot(s)); });
  if (snapshots.at(-1)?.tick !== b.tick) snapshots.push(snapshot(b));
  return { version: 1, name, units, playerSide, inputs, snapshots, result: battleResult(b) };
}

/** WEAPONS 里的兵种：武器决定兵种（D25 §1） */
export const classOf = (w: keyof typeof WEAPONS): UnitClass => WEAPONS[w].class;
