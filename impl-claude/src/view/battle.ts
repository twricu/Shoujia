// 战场画面（D26 §10、D60 §7）。规则全在 core/battle.ts；这里只按固定步长推进、插值显示，并把事件变成动作和飘字。
import * as THREE from 'three';
import { K } from '../data/tables';
import { hitDelay, palette } from '../data/assets';
import { applyCommand, commandAt, DT, selectUnits, stepBattle, type Battle, type BattleEvent } from '../core/battle';
import { moraleState } from '../core/panel';
import type { BattleUnit, FactionId, UnitClass } from '../core/types';
import { Figure, scatter } from './kit';
import { CameraRig, groundAt, Labels, makeScene, type LitScene, type View } from './stage';

const W = K['battle.width'];
const H = K['battle.height'];
/** 规则坐标的 y 向上，画面的 z 向屏幕外 */
const toWorld = (x: number, y: number): THREE.Vector3 => new THREE.Vector3(x, 0, H - y);

interface Actor {
  u: BattleUnit;
  figure: Figure;
  ring: THREE.Mesh | null;
  bar: HTMLElement;
  fill: HTMLElement;
  prev: { x: number; y: number };
  angle: number;
  flash: number;
  downAt: number;
  gone: boolean;
}
interface Arrow { mesh: THREE.Mesh; from: THREE.Vector3; to: Actor; start: number; end: number }

const ringGeometry = new THREE.RingGeometry(0.42, 0.56, 28).rotateX(-Math.PI / 2);
const horseRingGeometry = new THREE.RingGeometry(0.85, 1.02, 32).rotateX(-Math.PI / 2);
const slotGeometry = new THREE.RingGeometry(0.18, 0.3, 20).rotateX(-Math.PI / 2);
const targetGeometry = new THREE.RingGeometry(0.8, 1, 28).rotateX(-Math.PI / 2);
const arrowGeometry = new THREE.BoxGeometry(0.035, 0.035, 0.9);
const arrowMaterial = new THREE.MeshBasicMaterial({ color: '#3a2c1c' });
const basic = (color: string, opacity = 1): THREE.MeshBasicMaterial =>
  new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });

/** 只有边框的矩形 */
function frame(w: number, h: number, t: number): THREE.Shape {
  const rect = (d: number): THREE.Vector2[] => [[-d, -d], [w + d, -d], [w + d, h + d], [-d, h + d]].map(([x, y]) => new THREE.Vector2(x, y));
  const s = new THREE.Shape(rect(t));
  s.holes.push(new THREE.Path(rect(0)));
  return s;
}

export interface BattleViewEvents { onEnd(): void; onChange(): void }

export class BattleView implements View {
  readonly scene: THREE.Scene;
  readonly rig: CameraRig;
  readonly labels: Labels;
  readonly battle: Battle;
  selected: UnitClass | null = null;
  paused = false;
  private readonly lit: LitScene;
  private readonly host: HTMLElement;
  private readonly events: BattleViewEvents;
  private readonly actors: Actor[];
  private readonly byId = new Map<number, Actor>();
  private readonly slots: THREE.InstancedMesh;
  private readonly targetRing: THREE.Mesh;
  private targetId: number | null = null;
  private targetUntil = 0;
  private arrows: Arrow[] = [];
  private later: { at: number; run: () => void }[] = [];
  private accumulator = 0;
  private time = 0; // 画面时间，暂停时不走
  private ended = false;

  constructor(host: HTMLElement, labels: Labels, battle: Battle, enemyFaction: FactionId, events: BattleViewEvents) {
    this.host = host;
    this.labels = labels;
    this.battle = battle;
    this.events = events;
    this.lit = makeScene('#c5cdc6', 32, [90, 180]);
    this.scene = this.lit.scene;
    this.rig = new CameraRig({ near: [7, 20], far: [70, 55], fov: 38, bounds: [0, 0, W, H], target: [W / 2, 0.6, H / 2 + 1], zoom: 1 });
    this.buildField();
    this.actors = battle.units.map((u) => this.makeActor(u, u.isPlayer ? 'player' : enemyFaction));
    for (const a of this.actors) this.byId.set(a.u.unitId, a);
    this.slots = new THREE.InstancedMesh(slotGeometry, basic('#fff3c4', 0.85), battle.units.length);
    this.slots.frustumCulled = false;
    this.targetRing = new THREE.Mesh(targetGeometry, basic('#d23a24', 0.9));
    this.targetRing.visible = false;
    this.scene.add(this.slots, this.targetRing);
  }

  /** 窗口大小变化。玩家没动过镜头时，重新取景到能看到双方全部的人 */
  resize(w: number, h: number): void {
    this.rig.resize(w, h);
    if (this.rig.touched || !w || !h) return;
    // 每人取脚下和头顶血条两个点；画面四周给顶栏、兵种按钮和半条血条留出位置
    const points = this.actors.flatMap(({ u, figure }) => [0, figure.mounted ? 3 : 2.5].map((y) => new THREE.Vector3(u.pos.x, y, H - u.pos.y)));
    this.rig.fit(points, [36 / w, 72 / h, 1 - 36 / w, 1 - 76 / h]);
  }

  private buildField(): void {
    const ground = (w: number, h: number, y: number, color: string): void => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ color, roughness: 1 }));
      m.rotation.x = -Math.PI / 2;
      m.position.set(W / 2, y, H / 2);
      m.receiveShadow = true;
      this.scene.add(m);
    };
    ground(400, 400, 0, '#7f8c55');
    ground(W, H, 0.01, '#8f9a60');
    let s = 11;
    const rnd = (): number => (s = Math.imul(s, 48271) & 0x7fffffff) / 0x7fffffff;
    // 深浅不一的草皮，只为看得出距离；场内没有障碍物
    const patch = new THREE.CircleGeometry(1, 7).rotateX(-Math.PI / 2);
    const patches = new THREE.InstancedMesh(patch, new THREE.MeshStandardMaterial({ color: '#7d8a4c', roughness: 1, transparent: true, opacity: 0.28, depthWrite: false }), 90);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < 90; i++) {
      const r = 0.8 + rnd() * 3.2;
      patches.setMatrixAt(i, m4.makeRotationY(rnd() * 6).scale(new THREE.Vector3(r, 1, r * (0.5 + rnd() * 0.5))).setPosition(rnd() * W, 0.018, rnd() * H));
    }
    patches.receiveShadow = true;
    patches.frustumCulled = false;
    this.scene.add(patches);
    // 场地边线
    const edge = new THREE.Mesh(new THREE.ShapeGeometry(frame(W, H, 0.18)), basic('#5f6a38', 0.8));
    edge.rotation.x = -Math.PI / 2;
    edge.position.set(0, 0.02, H);
    this.scene.add(edge);
    for (const [id, n] of [['tree', 130], ['rock', 40]] as const) {
      this.scene.add(scatter(id, {}, Array.from({ length: n }, () => {
        // 近处一侧少放一点，免得挡住镜头
        const far = rnd() < 0.72;
        return { pos: new THREE.Vector3(-30 + rnd() * (W + 60), 0, far ? -3 - rnd() * 28 : H + 6 + rnd() * 10), scale: far ? 5 + rnd() * 3 : id === 'tree' ? 3 : 4, angle: rnd() * 6 };
      })));
    }
  }

  private makeActor(u: BattleUnit, faction: FactionId): Actor {
    const figure = new Figure({ weapon: u.weapon.type, tier: u.weapon.tier, armor: u.armor.type, armorTier: u.armor.tier, faction });
    if (u.isNamed) figure.object.scale.setScalar(1.12);
    this.scene.add(figure.object);
    let ring: THREE.Mesh | null = null;
    if (u.weapon.tier > 0) {
      ring = new THREE.Mesh(figure.mounted ? horseRingGeometry : ringGeometry, basic(palette.tierTrim[u.weapon.tier], 0.9));
      this.scene.add(ring);
    }
    const bar = this.labels.add(`unit ${u.isPlayer ? 'mine' : 'foe'}`, `<span class="pick">▼</span>${u.isNamed ? `<span class="leader">${u.name}</span>` : ''}<span class="hp"><i></i></span>`);
    const angle = Math.atan2(u.facing.x, -u.facing.y);
    figure.object.position.copy(toWorld(u.pos.x, u.pos.y));
    figure.object.rotation.y = angle;
    return { u, figure, ring, bar, fill: bar.querySelector<HTMLElement>('.hp i')!, prev: { ...u.pos }, angle, flash: 0, downAt: Infinity, gone: false };
  }

  // ---------- 输入 ----------

  select(cls: UnitClass | null): void { this.selected = cls; this.events.onChange(); }
  rightClick(x: number, y: number): void {
    const p = groundAt(this.rig.camera, this.host, x, y);
    if (!p || this.battle.outcome) return;
    const c = commandAt(this.battle, selectUnits(this.battle, this.selected), p.x, H - p.z);
    if (!c) return;
    applyCommand(this.battle, c);
    if (c.type === 'attack') { this.targetId = c.targetUnitId; this.targetUntil = performance.now() + 1500; } else this.targetId = null;
  }
  /** 鼠标停在能进攻的敌人附近时换成准星，看得出右键会是进攻还是坚守 */
  hover(x: number, y: number): void {
    const p = groundAt(this.rig.camera, this.host, x, y);
    const c = p && commandAt(this.battle, selectUnits(this.battle, this.selected), p.x, H - p.z);
    this.host.style.cursor = c?.type === 'attack' ? 'crosshair' : '';
  }
  retreat(): void { applyCommand(this.battle, { type: 'retreat' }); }

  // ---------- 事件 → 表现 ----------

  private float(a: Actor, text: string, cls: string): void {
    const e = this.labels.add(`dmg ${cls}`, `<span>${text}</span>`);
    this.labels.place(e, a.figure.object.position.clone().setY(a.figure.mounted ? 2.9 : 2.2), this.rig.camera);
    this.later.push({ at: this.time + 0.8, run: () => e.remove() });
  }
  private hit(id: number, damage: number, missed: boolean, strong: boolean): void {
    const a = this.byId.get(id)!;
    if (missed) return;
    a.flash = 1;
    this.float(a, String(Math.max(1, Math.round(damage))), `${a.u.isPlayer ? 'hurt' : ''} ${strong ? 'strong' : ''}`);
  }
  private show(e: BattleEvent): void {
    if (e.type === 'strike') {
      const a = this.byId.get(e.attackerId)!;
      const delay = hitDelay(a.u.weapon.type);
      a.figure.attack();
      if (e.ranged) {
        const to = this.byId.get(e.targetId)!;
        const from = a.figure.object.position.clone().setY(1.45);
        const fly = Math.min(0.35, from.distanceTo(to.figure.object.position) / 70);
        const mesh = new THREE.Mesh(arrowGeometry, arrowMaterial);
        mesh.visible = false;
        this.scene.add(mesh);
        this.arrows.push({ mesh, from, to, start: this.time + delay, end: this.time + delay + fly });
        this.later.push({ at: this.time + delay + fly, run: () => this.hit(e.targetId, e.damage, e.missed, false) });
      } else this.later.push({ at: this.time + delay, run: () => this.hit(e.targetId, e.damage, e.missed, e.charge) });
    } else if (e.type === 'brace') {
      this.byId.get(e.attackerId)!.figure.attack();
      this.later.push({ at: this.time + 0.1, run: () => this.hit(e.targetId, e.damage, false, true) });
    } else if (e.type === 'down') {
      this.byId.get(e.unitId)!.downAt = this.time + 0.22;
    } else if (e.type === 'rout') {
      this.float(this.byId.get(e.unitId)!, '溃逃', 'rout');
    }
  }

  // ---------- 每帧 ----------

  tick(dt: number): void {
    this.lit.aim(this.rig.target);
    const running = !this.paused;
    if (running) {
      this.time += dt;
      if (!this.battle.outcome) {
        this.accumulator += Math.min(dt, 0.25);
        while (this.accumulator >= DT && !this.battle.outcome) {
          this.accumulator -= DT;
          for (const a of this.actors) { a.prev.x = a.u.pos.x; a.prev.y = a.u.pos.y; }
          stepBattle(this.battle);
          for (const e of this.battle.events) this.show(e);
        }
      }
      const due = this.later.filter((x) => x.at <= this.time);
      if (due.length) { this.later = this.later.filter((x) => x.at > this.time); for (const x of due) x.run(); }
    }
    if (this.battle.outcome && !this.ended) { this.ended = true; this.events.onEnd(); }
    this.draw(running ? dt : 0);
  }

  private draw(dt: number): void {
    const k = this.battle.outcome ? 1 : this.accumulator / DT;
    const cam = this.rig.camera;
    const v = new THREE.Vector3();
    const mine = this.selected;
    let n = 0;
    const m4 = new THREE.Matrix4();
    for (const a of this.actors) {
      const { u, figure } = a;
      const active = u.state === 'active';
      const o = figure.object;
      const x = a.prev.x + (u.pos.x - a.prev.x) * k;
      const y = a.prev.y + (u.pos.y - a.prev.y) * k;
      o.position.set(x, 0, H - y);
      if (active) {
        const want = Math.atan2(u.facing.x, -u.facing.y);
        const d = Math.atan2(Math.sin(want - a.angle), Math.cos(want - a.angle));
        a.angle += d * Math.min(1, dt * 14);
        o.rotation.y = a.angle;
        const speed = Math.hypot(u.pos.x - a.prev.x, u.pos.y - a.prev.y) / DT;
        figure.set(this.battle.outcome ? 'idle' : u.routed ? 'rout' : speed > 0.4 ? 'move' : 'idle');
      } else if (u.state === 'fled') { if (!a.gone) { a.gone = true; o.visible = false; } } else if (this.time >= a.downAt) figure.set('down');
      if (a.flash > 0) { a.flash = Math.max(0, a.flash - dt * 7); figure.flash(a.flash); }
      if (dt > 0) figure.tick(dt);
      if (a.ring) { a.ring.visible = active; a.ring.position.set(x, 0.03, H - y); }

      const chosen = active && u.isPlayer && !u.routed && (mine === null || u.unitClass === mine);
      const state = `label unit ${u.isPlayer ? 'mine' : 'foe'} ${moraleState(u.morale)}${chosen ? ' chosen' : ''}`;
      if (a.bar.className !== state) a.bar.className = state;
      const width = `${Math.max(0, (u.hp / u.maxHp) * 100).toFixed(0)}%`;
      if (a.fill.style.width !== width) a.fill.style.width = width;
      this.labels.place(a.bar, v.set(x, figure.mounted ? 2.75 : u.isNamed ? 2.3 : 2.08, H - y), cam, active);

      if (chosen && u.command?.type === 'hold' && !u.command.arrived) this.slots.setMatrixAt(n++, m4.makeTranslation(u.command.slot.x, 0.04, H - u.command.slot.y));
    }
    this.slots.count = n;
    this.slots.instanceMatrix.needsUpdate = true;

    const t = this.targetId === null ? null : this.byId.get(this.targetId)!;
    this.targetRing.visible = Boolean(t && t.u.state === 'active' && performance.now() < this.targetUntil);
    if (t) this.targetRing.position.copy(t.figure.object.position).setY(0.05);

    this.arrows = this.arrows.filter((w) => {
      const p = (this.time - w.start) / Math.max(0.01, w.end - w.start);
      if (p >= 1) { w.mesh.removeFromParent(); return false; }
      if (p >= 0) {
        const to = v.copy(w.to.figure.object.position).setY(1.2);
        w.mesh.visible = true;
        w.mesh.position.lerpVectors(w.from, to, p);
        w.mesh.lookAt(to);
      }
      return true;
    });
  }

  dispose(): void {
    this.host.style.cursor = '';
    for (const a of this.actors) { a.figure.dispose(); (a.ring?.material as THREE.Material | undefined)?.dispose(); }
    this.slots.dispose();
    this.labels.clear();
  }
}
