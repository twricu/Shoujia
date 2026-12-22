// three.js 灰盒战场渲染（D60 §7、D26 §10）。只读战斗状态，不修改规则。
import * as THREE from 'three';
import { C, enums, weaponsTable } from '../data/tables';
import { moraleState } from '../core/combat/morale';
import { unitRadius } from '../core/combat/formulas';
import type { Battle, BattleEvent } from '../core/combat/battle';
import type { BattleUnit, MoraleState, UnitClass } from '../core/types';

const COLOR_PLAYER = 0x3b82f6;
const COLOR_ENEMY = 0xef4444;

const MORALE_COLORS: Record<MoraleState, string> = {
  high: '#fbbf24', // 金色
  normal: '#ffffff', // 白色
  shaken: '#fb923c', // 橙色
  routed: '#9ca3af', // 灰色
};

interface UnitVisual {
  unit: BattleUnit;
  group: THREE.Group;
  mesh: THREE.Mesh;
  ring: THREE.Mesh | null;
  tag: HTMLDivElement;
  marker: HTMLDivElement;
  hpFill: HTMLDivElement;
  moraleFill: HTMLDivElement;
  nameEl: HTMLDivElement;
}

interface FloatText {
  el: HTMLDivElement;
  x: number;
  y: number;
  age: number;
  life: number;
}

const UNIT_HEIGHT: Record<UnitClass, number> = {
  unarmed: 0.9,
  blade: 0.95,
  polearm: 1.15,
  archer: 0.95,
  cavalry: 0.8,
};

export class BattleView {
  readonly container: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly overlay: HTMLDivElement;
  private readonly visuals = new Map<number, UnitVisual>();
  private readonly floats: FloatText[] = [];
  private readonly flashUntil = new Map<number, number>();
  private readonly disposables: { dispose(): void }[] = [];

  // 相机控制
  private readonly camTarget = { x: C('battle.width') / 2, z: -C('battle.height') / 2 };
  private camDist = 60;
  private readonly pitch = (55 * Math.PI) / 180;
  private pointerInside = false;
  private pointerX = 0;
  private pointerY = 0;
  private panning = false;
  private panLastX = 0;
  private panLastY = 0;

  private readonly onWindowMouseMove: (e: MouseEvent) => void;
  private readonly onWindowMouseUp: (e: MouseEvent) => void;
  private readonly onCanvasMouseMove: (e: MouseEvent) => void;
  private readonly onCanvasMouseLeave: () => void;
  private readonly onCanvasMouseDown: (e: MouseEvent) => void;
  private readonly onCanvasWheel: (e: WheelEvent) => void;

  constructor(container: HTMLElement, battle: Battle) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(container.clientWidth || 1280, container.clientHeight || 720);
    this.canvas = this.renderer.domElement;
    this.canvas.className = 'battle-canvas';
    container.appendChild(this.canvas);

    this.overlay = document.createElement('div');
    this.overlay.className = 'overlay-layer';
    container.appendChild(this.overlay);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x10161f);

    this.camera = new THREE.PerspectiveCamera(
      45,
      (container.clientWidth || 1280) / (container.clientHeight || 720),
      0.1,
      600,
    );

    this.buildGround();
    this.buildLights();
    this.buildUnits(battle);
    this.updateCamera(0);
    this.resize();

    // --- 相机控制：中键拖动平移、屏幕边缘平移、滚轮缩放（不可旋转）
    this.onCanvasWheel = (e: WheelEvent) => {
      e.preventDefault();
      this.camDist = Math.max(28, Math.min(130, this.camDist * Math.exp(e.deltaY * 0.0012)));
    };
    this.onCanvasMouseDown = (e: MouseEvent) => {
      if (e.button === 1) {
        e.preventDefault();
        this.panning = true;
        this.panLastX = e.clientX;
        this.panLastY = e.clientY;
      }
    };
    this.onWindowMouseMove = (e: MouseEvent) => {
      if (!this.panning) return;
      const k = this.camDist * 0.0015;
      this.camTarget.x -= (e.clientX - this.panLastX) * k;
      this.camTarget.z -= (e.clientY - this.panLastY) * k;
      this.panLastX = e.clientX;
      this.panLastY = e.clientY;
      this.clampCameraTarget();
    };
    this.onWindowMouseUp = (e: MouseEvent) => {
      if (e.button === 1) this.panning = false;
    };
    this.onCanvasMouseMove = (e: MouseEvent) => {
      this.pointerInside = true;
      this.pointerX = e.clientX;
      this.pointerY = e.clientY;
    };
    this.onCanvasMouseLeave = () => {
      this.pointerInside = false;
    };

    this.canvas.addEventListener('wheel', this.onCanvasWheel, { passive: false });
    this.canvas.addEventListener('mousedown', this.onCanvasMouseDown);
    this.canvas.addEventListener('mousemove', this.onCanvasMouseMove);
    this.canvas.addEventListener('mouseleave', this.onCanvasMouseLeave);
    window.addEventListener('mousemove', this.onWindowMouseMove);
    window.addEventListener('mouseup', this.onWindowMouseUp);
  }

  private track<T extends { dispose(): void }>(obj: T): T {
    this.disposables.push(obj);
    return obj;
  }

  private buildGround(): void {
    const W = C('battle.width');
    const H = C('battle.height');
    const groundGeo = this.track(new THREE.PlaneGeometry(W, H));
    const groundMat = this.track(new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.95, metalness: 0 }));
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(W / 2, 0, -H / 2);
    this.scene.add(ground);

    // 80×50 网格：GridHelper 默认 80×80，缩放 z 轴到 50
    const grid = new THREE.GridHelper(W, Math.round(W), 0x6b7280, 0x4b5563);
    grid.scale.z = H / W;
    grid.position.set(W / 2, 0.015, -H / 2);
    const gridMat = grid.material as THREE.Material;
    gridMat.transparent = true;
    gridMat.opacity = 0.5;
    this.scene.add(grid);
  }

  private buildLights(): void {
    const amb = new THREE.AmbientLight(0xffffff, 1.0);
    this.scene.add(amb);
    const dir = new THREE.DirectionalLight(0xffffff, 2.2);
    dir.position.set(C('battle.width') / 2 - 20, 50, 30);
    this.scene.add(dir);
  }

  private geometryForClass(cls: UnitClass): { geo: THREE.BufferGeometry; y: number } {
    switch (cls) {
      case 'unarmed':
        return { geo: this.track(new THREE.CylinderGeometry(0.28, 0.28, 0.8, 12)), y: 0.4 };
      case 'blade':
        return { geo: this.track(new THREE.BoxGeometry(0.66, 0.85, 0.66)), y: 0.425 };
      case 'polearm':
        return { geo: this.track(new THREE.ConeGeometry(0.46, 1.1, 16)), y: 0.55 };
      case 'archer':
        return { geo: this.track(new THREE.SphereGeometry(0.42, 16, 12)), y: 0.5 };
      case 'cavalry':
        return { geo: this.track(new THREE.BoxGeometry(1.5, 0.6, 0.85)), y: 0.32 };
    }
  }

  private buildUnits(battle: Battle): void {
    const playerMat = this.track(new THREE.MeshStandardMaterial({ color: COLOR_PLAYER, roughness: 0.55, metalness: 0.1 }));
    const enemyMat = this.track(new THREE.MeshStandardMaterial({ color: COLOR_ENEMY, roughness: 0.55, metalness: 0.1 }));
    const geoCache = new Map<UnitClass, { geo: THREE.BufferGeometry; y: number }>();
    const ringGeoCache = new Map<string, THREE.BufferGeometry>();
    const ringMatCache = new Map<string, THREE.MeshBasicMaterial>();

    for (const unit of battle.units) {
      let g = geoCache.get(unit.unitClass);
      if (!g) {
        g = this.geometryForClass(unit.unitClass);
        geoCache.set(unit.unitClass, g);
      }
      const isPlayerSide = unit.side === battle.playerSide;
      const mesh = new THREE.Mesh(g.geo, isPlayerSide ? playerMat : enemyMat);
      mesh.position.y = g.y;
      if (unit.unitClass === 'cavalry') mesh.scale.set(1, 1, 1);

      const group = new THREE.Group();
      group.add(mesh);

      // 武器阶位圆环（脚下）
      let ring: THREE.Mesh | null = null;
      const isFist = unit.weapon.type === 'fist' || unit.weapon.tier <= 0;
      if (!isFist) {
        const tierDef = weaponsTable.tiers[String(unit.weapon.tier)];
        const color = tierDef ? tierDef.color : '#9ca3af';
        const radius = unitRadius(unit) + 0.17;
        const key = `${radius.toFixed(2)}|${color}`;
        let rg = ringGeoCache.get(key);
        if (!rg) {
          rg = this.track(new THREE.TorusGeometry(radius, 0.055, 8, 24));
          ringGeoCache.set(key, rg);
        }
        let rm = ringMatCache.get(color);
        if (!rm) {
          rm = this.track(new THREE.MeshBasicMaterial({ color }));
          ringMatCache.set(color, rm);
        }
        ring = new THREE.Mesh(rg, rm);
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.03;
        group.add(ring);
      }

      this.scene.add(group);

      // 头顶 DOM 标签：三角标记 + 血条 + 士气条 + 具名
      const tag = document.createElement('div');
      tag.className = 'unit-tag';
      const nameEl = document.createElement('div');
      nameEl.className = 'unit-name';
      if (unit.isNamed && unit.name) nameEl.textContent = unit.name;
      const marker = document.createElement('div');
      marker.className = 'unit-marker';
      const hpBar = document.createElement('div');
      hpBar.className = 'unit-hp';
      const hpFill = document.createElement('div');
      hpFill.className = 'unit-hp-fill';
      hpBar.appendChild(hpFill);
      const moraleBar = document.createElement('div');
      moraleBar.className = 'unit-morale';
      const moraleFill = document.createElement('div');
      moraleFill.className = 'unit-morale-fill';
      moraleBar.appendChild(moraleFill);
      tag.append(nameEl, marker, hpBar, moraleBar);
      this.overlay.appendChild(tag);

      this.visuals.set(unit.unitId, { unit, group, mesh, ring, tag, marker, hpFill, moraleFill, nameEl });
    }
  }

  private clampCameraTarget(): void {
    const W = C('battle.width');
    const H = C('battle.height');
    this.camTarget.x = Math.max(0, Math.min(W, this.camTarget.x));
    this.camTarget.z = Math.max(-H, Math.min(0, this.camTarget.z));
  }

  private updateCamera(dtSec: number): void {
    const rect = this.canvas.getBoundingClientRect();
    if (this.pointerInside && !this.panning && rect.width > 0) {
      const margin = 28;
      const speed = 24; // 米/秒
      let dx = 0;
      let dz = 0;
      if (this.pointerX < rect.left + margin) dx -= speed * dtSec;
      else if (this.pointerX > rect.right - margin) dx += speed * dtSec;
      if (this.pointerY < rect.top + margin) dz -= speed * dtSec;
      else if (this.pointerY > rect.bottom - margin) dz += speed * dtSec;
      if (dx !== 0 || dz !== 0) {
        this.camTarget.x += dx;
        this.camTarget.z += dz;
        this.clampCameraTarget();
      }
    }
    const h = this.camDist * Math.sin(this.pitch);
    const horiz = this.camDist * Math.cos(this.pitch);
    this.camera.position.set(this.camTarget.x, h, this.camTarget.z + horiz);
    this.camera.lookAt(this.camTarget.x, 0, this.camTarget.z);
  }

  /** 屏幕坐标 → 战场地面坐标（世界 x 向右、y 向上），限制在场地内。 */
  screenToWorld(clientX: number, clientY: number): { x: number; y: number } | null {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((clientY - rect.top) / rect.height) * 2 - 1);
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const point = new THREE.Vector3();
    if (!raycaster.ray.intersectPlane(plane, point)) return null;
    const W = C('battle.width');
    const H = C('battle.height');
    return {
      x: Math.max(0, Math.min(W, point.x)),
      y: Math.max(0, Math.min(H, -point.z)),
    };
  }

  /** 战场地面坐标 → 视口 client 坐标（供界面叠加与测试使用）。 */
  worldToClient(worldX: number, worldY: number, height = 1): { x: number; y: number } {
    const p = this.project(worldX, worldY, height);
    const rect = this.canvas.getBoundingClientRect();
    return { x: rect.left + p.x, y: rect.top + p.y };
  }

  private project(worldX: number, worldY: number, height: number): { x: number; y: number; visible: boolean } {
    const v = new THREE.Vector3(worldX, height, -worldY);
    v.project(this.camera);
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    return {
      x: (v.x * 0.5 + 0.5) * w,
      y: (-v.y * 0.5 + 0.5) * h,
      visible: v.z <= 1 && v.z >= -1 && v.x >= -1.1 && v.x <= 1.1 && v.y >= -1.1 && v.y <= 1.1,
    };
  }

  /** 命中事件：目标闪烁 + 飘字。 */
  onHit(ev: BattleEvent): void {
    if (ev.targetUnitId === undefined) return;
    this.flashUntil.set(ev.targetUnitId, performance.now() + 150);
    if (ev.amount === undefined || ev.x === undefined || ev.y === undefined) return;
    const el = document.createElement('div');
    el.className = 'float-dmg';
    el.textContent = `-${Math.max(1, Math.floor(ev.amount))}`;
    this.overlay.appendChild(el);
    this.floats.push({ el, x: ev.x, y: ev.y, age: 0, life: 0.75 });
  }

  update(
    battle: Battle,
    alpha: number,
    prevPositions: Map<number, { x: number; y: number }> | null,
    dtSec: number,
  ): void {
    this.updateCamera(dtSec);

    const selectedSet = new Set<number>();
    for (const u of battle.getSelectedUnits()) selectedSet.add(u.unitId);
    const now = performance.now();

    for (const visual of this.visuals.values()) {
      const u = visual.unit;
      if (u.state !== 'active') {
        visual.group.visible = false;
        visual.tag.style.display = 'none';
        continue;
      }
      visual.group.visible = true;
      visual.tag.style.display = 'flex';

      const prev = prevPositions?.get(u.unitId) ?? u.pos;
      const drawX = prev.x + (u.pos.x - prev.x) * alpha;
      const drawY = prev.y + (u.pos.y - prev.y) * alpha;

      visual.group.position.set(drawX, 0, -drawY);
      visual.group.rotation.y = u.facing;

      const flash = (this.flashUntil.get(u.unitId) ?? 0) > now;
      const scale = flash ? 1.22 : 1;
      visual.mesh.scale.setScalar(scale);

      // 头顶标签投影
      const p = this.project(drawX, drawY, 1.7);
      if (!p.visible) {
        visual.tag.style.visibility = 'hidden';
      } else {
        visual.tag.style.visibility = 'visible';
        visual.tag.style.left = `${p.x.toFixed(1)}px`;
        visual.tag.style.top = `${p.y.toFixed(1)}px`;
      }

      // 标记：附身大三角 / 选中单位小三角
      const possessed = battle.isPossessed(u);
      visual.marker.className = `unit-marker${possessed ? ' possessed' : selectedSet.has(u.unitId) ? ' selected' : ''}`;

      // 血条与士气条
      const hpRatio = Math.max(0, Math.min(1, u.hp / u.maxHp));
      visual.hpFill.style.width = `${(hpRatio * 100).toFixed(1)}%`;
      const ms = moraleState(u);
      visual.moraleFill.style.width = `${(Math.max(0, Math.min(100, u.morale))).toFixed(0)}%`;
      visual.moraleFill.style.background = MORALE_COLORS[ms === 'routed' ? 'routed' : ms];
      visual.tag.classList.toggle('routed', u.routed);
      visual.tag.classList.toggle('shaken', ms === 'shaken');
      visual.group.visible = true;
    }

    // 飘字
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i];
      f.age += dtSec;
      if (f.age >= f.life) {
        f.el.remove();
        this.floats.splice(i, 1);
        continue;
      }
      const p = this.project(f.x, f.y, 1.5);
      const rise = (f.age / f.life) * 34;
      f.el.style.left = `${p.x.toFixed(1)}px`;
      f.el.style.top = `${(p.y - rise).toFixed(1)}px`;
      f.el.style.opacity = `${Math.max(0, 1 - f.age / f.life).toFixed(2)}`;
    }

    this.renderer.render(this.scene, this.camera);
  }

  resize(): void {
    const w = this.container.clientWidth || 1280;
    const h = this.container.clientHeight || 720;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    this.canvas.removeEventListener('wheel', this.onCanvasWheel);
    this.canvas.removeEventListener('mousedown', this.onCanvasMouseDown);
    this.canvas.removeEventListener('mousemove', this.onCanvasMouseMove);
    this.canvas.removeEventListener('mouseleave', this.onCanvasMouseLeave);
    window.removeEventListener('mousemove', this.onWindowMouseMove);
    window.removeEventListener('mouseup', this.onWindowMouseUp);
    for (const d of this.disposables) {
      try {
        d.dispose();
      } catch {
        // ignore
      }
    }
    this.renderer.dispose();
    this.canvas.remove();
    this.overlay.remove();
    this.visuals.clear();
    this.floats.length = 0;
  }
}
