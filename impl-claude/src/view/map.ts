// 战略地图（D31 §5、D60 §7）。六角格只是外观：点一格等于点它所属的据点。
import * as THREE from 'three';
import { FIRST_CAPTURE, MAP_TILES, POINTS, SITE, SITES, WAYPOINTS, type TileDef } from '../data/tables';
import { palette } from '../data/assets';
import { armorTypeOf, stationed, weaponTypeOf } from '../core/actions';
import { findRoute, garrisonCount, isOwn } from '../core/map';
import type { GameState, MapPointId, March, SiteId } from '../core/types';
import { Figure, flatMaterial, scatter, staticMesh } from './kit';
import { CameraRig, groundAt, Labels, makeScene, type LitScene, type View } from './stage';

const SQ = Math.sqrt(3);
const UP = new THREE.Vector3(0, 1, 0);
const at = (c: number, r: number): THREE.Vector3 => new THREE.Vector3(SQ * (c + (r & 1) / 2), 0, 1.5 * r);
const posOf = (id: MapPointId): THREE.Vector3 => at(POINTS[id].hex.col, POINTS[id].hex.row);
const { cols, rows, tiles, roads } = MAP_TILES;
const tileAt = (c: number, r: number): TileDef | null => (c < 0 || r < 0 || c >= cols || r >= rows ? null : tiles[r * cols + c]);
const key = (c: number, r: number): string => `${c},${r}`;
const roadTiles = new Set(roads.flatMap((r) => r.tiles.map(([c, w]) => key(c, w))));
const neighbours = (c: number, r: number): [number, number][] =>
  (r & 1 ? [[c + 1, r], [c + 1, r + 1], [c, r + 1], [c - 1, r], [c, r - 1], [c + 1, r - 1]] : [[c + 1, r], [c, r + 1], [c - 1, r + 1], [c - 1, r], [c - 1, r - 1], [c, r - 1]]);

/** 固定种子的随机，只用来摆树石，每次打开地图都一样 */
function decorRandom(): () => number {
  let s = 7;
  return () => (s = Math.imul(s, 48271) & 0x7fffffff) / 0x7fffffff;
}

/** 贴地的带子：道路、边界、行军路线 */
function strip(segments: [THREE.Vector3, THREE.Vector3][], width: number, y: number, color: string, opacity = 1): THREE.Mesh {
  const v: number[] = [];
  const n = new THREE.Vector3();
  for (const [a, b] of segments) {
    n.subVectors(b, a).setY(0).normalize().set(-n.z, 0, n.x).multiplyScalar(width / 2);
    const p = a.clone().add(n), q = a.clone().sub(n), r = b.clone().sub(n), s = b.clone().add(n);
    for (const u of [p, r, q, p, s, r]) v.push(u.x, y, u.z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 1, side: THREE.DoubleSide, transparent: opacity < 1, opacity, polygonOffset: true, polygonOffsetFactor: -1 }));
  m.receiveShadow = true;
  return m;
}
const pairs = (pts: THREE.Vector3[]): [THREE.Vector3, THREE.Vector3][] => pts.slice(1).map((p, i) => [pts[i], p]);
const smooth = (pts: THREE.Vector3[]): THREE.Vector3[] => (pts.length < 3 ? pts : new THREE.CatmullRomCurve3(pts, false, 'centripetal').getPoints(pts.length * 6));

/** 两个相邻点之间沿道路的折线 */
function roadLine(from: MapPointId, to: MapPointId): THREE.Vector3[] {
  const r = roads.find((x) => (x.from === from && x.to === to) || (x.to === from && x.from === to));
  if (!r) return [posOf(from), posOf(to)];
  const pts = smooth(r.tiles.map(([c, w]) => at(c, w)));
  return r.from === from ? pts : pts.slice().reverse();
}
const routeLine = (route: MapPointId[]): THREE.Vector3[] => route.slice(1).flatMap((id, i) => roadLine(route[i], id).slice(i ? 1 : 0));

/** 折线上走过 d 米的位置和方向 */
function along(pts: THREE.Vector3[], d: number): { pos: THREE.Vector3; dir: THREE.Vector3 } {
  for (let i = 1; i < pts.length; i++) {
    const len = pts[i].distanceTo(pts[i - 1]);
    if (d <= len || i === pts.length - 1) {
      const dir = pts[i].clone().sub(pts[i - 1]).normalize();
      return { pos: pts[i - 1].clone().addScaledVector(dir, Math.min(d, len)), dir };
    }
    d -= len;
  }
  return { pos: pts[0].clone(), dir: new THREE.Vector3(0, 0, 1) };
}
const length = (pts: THREE.Vector3[]): number => pairs(pts).reduce((n, [a, b]) => n + a.distanceTo(b), 0);

function clearGroup(g: THREE.Group): void {
  for (const o of g.children) if (o instanceof THREE.Mesh && o.material !== flatMaterial) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); }
  g.clear();
}

function siteBorder(id: SiteId, width: number, y: number, color: string, opacity: number): THREE.Mesh {
  const corner = (p: THREE.Vector3, i: number): THREE.Vector3 => {
    const a = -Math.PI / 6 + (i * Math.PI) / 3;
    return p.clone().add(new THREE.Vector3(Math.cos(a) * 0.94, 0, Math.sin(a) * 0.94));
  };
  const seg: [THREE.Vector3, THREE.Vector3][] = [];
  for (const t of tiles) {
    if (t.site !== id) continue;
    neighbours(t.col, t.row).forEach(([c, r], i) => {
      if (tileAt(c, r)?.site !== id) seg.push([corner(at(t.col, t.row), i), corner(at(t.col, t.row), i + 1)]);
    });
  }
  return strip(seg, width, y, color, opacity);
}

interface Walker { marchId: number; figure: Figure; tag: HTMLElement; line: THREE.Vector3[]; d: number }

export interface MapEvents {
  onSite(id: SiteId): void;
  onMarch(id: number): void;
  onNothing(): void;
  /** 选目的地时鼠标所在的据点 */
  routeTo(id: SiteId): MapPointId[] | null;
}

export class MapView implements View {
  readonly scene: THREE.Scene;
  readonly rig: CameraRig;
  readonly labels: Labels;
  private readonly lit: LitScene;
  private readonly host: HTMLElement;
  private readonly events: MapEvents;
  private readonly sites = new THREE.Group();
  private readonly selection = new THREE.Group();
  private readonly choices = new THREE.Group();
  private readonly preview = new THREE.Group();
  private readonly paths = new THREE.Group();
  private readonly tags: { id: SiteId; e: HTMLElement; pos: THREE.Vector3 }[];
  private readonly hoverTag: HTMLElement;
  private walkers: Walker[] = [];
  private targets: Set<SiteId> | null = null;
  private hovered: SiteId | null = null;
  private moving: { t: number; dur: number; done: () => void } | null = null;

  constructor(host: HTMLElement, labels: Labels, events: MapEvents) {
    this.host = host;
    this.labels = labels;
    this.events = events;
    this.lit = makeScene('#b9cbd3', 34, [55, 120]);
    this.scene = this.lit.scene;
    const W = SQ * cols;
    const H = 1.5 * rows;
    this.rig = new CameraRig({ near: [9, 50], far: [52, 56], fov: 34, bounds: [2, 2, W - 2, H - 2], target: [posOf('S01').x + 4, 0, posOf('S01').z], zoom: 0.5 });
    this.buildTerrain();
    this.scene.add(this.sites, this.selection, this.choices, this.preview, this.paths);
    this.tags = SITES.map((s) => ({ id: s.id, e: labels.add('site'), pos: posOf(s.id).setY(s.kind === 'city' ? 1.4 : 0.9) }));
    this.hoverTag = labels.add('steps');
  }

  private buildTerrain(): void {
    const rnd = decorRandom();
    const grey = new THREE.Color('#8d959b');
    const colors = tiles.map((t) => {
      const c = new THREE.Color(palette.tiles[t.kind]).multiplyScalar(0.94 + rnd() * 0.1);
      return t.region === 2 ? c.lerp(grey, 0.5) : c;
    });
    this.scene.add(scatter('tile', { ground: '#ffffff' }, tiles.map((t) => ({ pos: at(t.col, t.row).setY(t.kind === 'water' ? -0.16 : 0), scale: 1, angle: 0 })), colors));

    const centres = new Set(Object.values(POINTS).map((p) => key(p.hex.col, p.hex.row)));
    type Item = { pos: THREE.Vector3; scale: number; angle: number };
    const trees: Item[] = [], rocks: Item[] = [], hills: Item[] = [], farHills: Item[] = [];
    for (const t of tiles) {
      const busy = centres.has(key(t.col, t.row));
      const road = roadTiles.has(key(t.col, t.row));
      const p = at(t.col, t.row);
      const jitter = (r: number): THREE.Vector3 => {
        const a = rnd() * 7;
        const d = r * Math.sqrt(rnd());
        return p.clone().add(new THREE.Vector3(Math.cos(a) * d, 0, Math.sin(a) * d));
      };
      if (t.kind === 'forest' && !busy) {
        for (let i = 0; i < (road ? 3 : 8); i++) {
          const q = jitter(0.8);
          if (road && q.distanceTo(p) < 0.5) q.add(q.clone().sub(p).setLength(0.4));
          trees.push({ pos: q, scale: 0.85 + rnd() * 0.6, angle: rnd() * 6 });
        }
      }
      if (t.kind === 'plain' && !busy && !road && rnd() < 0.25) trees.push({ pos: jitter(0.7), scale: 0.8 + rnd() * 0.4, angle: rnd() * 6 });
      if (t.kind === 'hill' && !busy && !road) (t.region === 2 ? farHills : hills).push({ pos: p, scale: 0.95 + rnd() * 0.3, angle: Math.floor(rnd() * 6) * (Math.PI / 3) });
      if (t.kind === 'pass' && !busy) {
        for (let i = 0; i < 4; i++) {
          const q = jitter(0.75);
          if (!road || q.distanceTo(p) > 0.45) rocks.push({ pos: q, scale: 0.9 + rnd() * 0.9, angle: rnd() * 6 });
        }
      }
    }
    this.scene.add(scatter('tree', {}, trees), scatter('rock', {}, rocks), scatter('hill', { ground: palette.tiles.hill }, hills), scatter('hill', { ground: '#97958a' }, farHills));

    const bridged = new Set<string>();
    for (const r of roads) {
      const far = POINTS[r.from].region === 2 || POINTS[r.to].region === 2;
      this.scene.add(strip(pairs(smooth(r.tiles.map(([c, w]) => at(c, w)))), 0.2, 0.012, far ? '#a79f90' : '#c9b78e'));
      r.tiles.forEach(([c, w], i) => {
        if (tileAt(c, w)?.kind !== 'water' || bridged.has(key(c, w))) return;
        bridged.add(key(c, w));
        const m = staticMesh('bridge');
        m.position.copy(at(c, w));
        const d = at(...r.tiles[Math.min(i + 1, r.tiles.length - 1)]).sub(at(...r.tiles[Math.max(i - 1, 0)]));
        m.rotation.y = Math.atan2(d.x, d.z);
        this.scene.add(m);
      });
    }
    // 节点：小圆点；游寇出没点用红色圆环
    for (const w of WAYPOINTS) {
      const far = w.region === 2;
      const g = w.raidSpawn ? new THREE.RingGeometry(0.2, 0.34, 24) : new THREE.CircleGeometry(0.2, 20);
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: w.raidSpawn ? '#a2392b' : far ? '#8f897d' : '#8a7446', roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 }));
      m.rotation.x = -Math.PI / 2;
      m.position.copy(posOf(w.id)).setY(0.03);
      this.scene.add(m);
    }
  }

  /** 按当前局面重画归属、建筑、名牌和队伍 */
  sync(state: GameState): void {
    clearGroup(this.sites);
    for (const s of SITES) {
      const st = state.sites[s.id];
      const team = palette.factions[st.owner];
      const p = posOf(s.id);
      const add = (id: string, scale: number, pos: THREE.Vector3): void => {
        const m = staticMesh(id, { team });
        m.scale.setScalar(scale);
        m.position.copy(pos);
        this.sites.add(m);
      };
      this.sites.add(siteBorder(s.id, 0.11, 0.03, team, s.region === 2 ? 0.55 : 1));
      const working = (i: number): boolean => st.construction?.slotIndex === i;
      if (s.kind === 'city') {
        add(`city_${st.level}`, 1.2, p);
        const yard = neighbours(s.hex.col, s.hex.row)
          .filter(([c, r]) => { const t = tileAt(c, r); return t && t.site === s.id && t.kind !== 'water'; })
          .sort((a, b) => Number(roadTiles.has(key(...a))) - Number(roadTiles.has(key(...b))));
        st.slots.forEach((b, i) => {
          if (!b) return;
          const [c, r] = yard[i % yard.length];
          const q = at(c, r);
          if (roadTiles.has(key(c, r))) q.add(q.clone().sub(p).applyAxisAngle(UP, Math.PI / 2).setLength(0.5));
          if (b.level > 0) add(`b_${b.building}`, 1.25 + b.level * 0.18, q);
          if (working(i)) add('b_site', 1.2, b.level > 0 ? q.clone().add(new THREE.Vector3(0.45, 0, 0.45)) : q);
        });
      } else if (s.kind === 'wonder') add(`wonder_${s.id}`, 1, p);
      else {
        const b = st.slots[0];
        if (b && b.level > 0) add(`b_${b.building}`, 1 + b.level * 0.12, p);
        if (working(0)) add('b_site', 1, b && b.level > 0 ? p.clone().add(new THREE.Vector3(0.5, 0, 0.5)) : p);
        if (!b && st.garrisonTemplateId) add('camp', 1.1, p);
        else if (!b && st.owner === 'player') add('banner', 0.6, p);
      }
    }
    for (const { id, e } of this.tags) {
      const s = SITE[id];
      const st = state.sites[id];
      const own = isOwn(state, id);
      const n = own ? stationed(state, id).length : garrisonCount(state, id);
      const marks = [
        st.construction && `<em class="work">施工 ${st.construction.turnsLeft} 旬</em>`,
        !own && !st.firstCaptureDone && (FIRST_CAPTURE[id]?.randomWeapons || FIRST_CAPTURE[id]?.uniques) && '<em class="gift">有宝</em>',
        st.lostItemIds.length > 0 && '<em class="lost">夺兵</em>',
      ].filter(Boolean).join('');
      e.className = `label site ${own ? 'own' : ''} ${s.region === 2 ? 'far' : ''}`;
      e.style.setProperty('--team', palette.factions[st.owner]);
      e.innerHTML = `${st.level ? `<i>T${st.level}</i>` : ''}${s.name}${n ? `<b>${n}</b>` : ''}${marks}`;
    }
    this.syncMarches(state);
  }

  private syncMarches(state: GameState): void {
    for (const w of this.walkers) { w.figure.dispose(); w.tag.remove(); }
    clearGroup(this.paths);
    const crowd = new Map<string, number>();
    this.walkers = state.marches.map((m) => {
      const route = findRoute(state, m.at, m.targetSiteId) ?? [m.at];
      const line = route.length > 1 ? routeLine(route) : [posOf(m.at), posOf(m.at).add(new THREE.Vector3(0.6, 0, 1))];
      if (route.length > 1) this.paths.add(strip(pairs(line), 0.09, 0.036, palette.factions.player, 0.9));
      const k = `${m.at}>${route[1] ?? ''}`;
      const order = crowd.get(k) ?? 0;
      crowd.set(k, order + 1);
      const figure = this.marchFigure(state, m);
      const steps = route.length - 1;
      const tag = this.labels.add('army', `${m.soldierIds.length} 人<small>${steps > 0 ? `${steps} 步到【${SITE[m.targetSiteId].name}】` : `停在【${POINTS[m.at].name}】`}</small>`);
      tag.style.setProperty('--stack', String(order));
      const w: Walker = { marchId: m.id, figure, tag, line, d: (m.at in SITE ? 1.3 : 0.05) + order * 0.7 };
      this.placeWalker(w);
      return w;
    });
  }
  /** 带队的是军职、境界最高的一人 */
  private marchFigure(state: GameState, m: March): Figure {
    const lead = state.roster.filter((s) => m.soldierIds.includes(s.id)).sort((a, b) => b.rank - a.rank || b.realm - a.realm || a.enlistOrder - b.enlistOrder)[0];
    const w = lead.weaponId === null ? null : state.items[lead.weaponId];
    const a = lead.armorId === null ? null : state.items[lead.armorId];
    const f = new Figure({ weapon: weaponTypeOf(state, lead), tier: w?.tier ?? 0, armor: armorTypeOf(state, lead), armorTier: a?.tier ?? 0, faction: 'player' });
    const flag = staticMesh('banner', { team: palette.factions.player, trim: '#d8c48a' });
    flag.scale.setScalar(0.62);
    flag.position.set(-0.55, 0, -0.25);
    f.object.add(flag);
    f.object.scale.setScalar(0.62);
    this.scene.add(f.object);
    return f;
  }
  private placeWalker(w: Walker): void {
    const { pos, dir } = along(w.line, w.d);
    w.figure.object.position.copy(pos);
    w.figure.object.rotation.y = Math.atan2(dir.x, dir.z);
  }

  /** 播放这一步的行军，各队同时走 */
  animateMoves(moves: { marchId: number; from: MapPointId; to: MapPointId }[]): Promise<void> {
    if (!moves.length) return Promise.resolve();
    clearGroup(this.paths);
    const jobs = this.walkers.flatMap((w) => {
      const m = moves.find((x) => x.marchId === w.marchId);
      if (!m) return [];
      w.line = roadLine(m.from, m.to);
      const start = Math.min(w.d, length(w.line));
      w.figure.set('move');
      return [{ w, start, end: length(w.line) - (m.to in SITE ? 0.9 : 0) }];
    });
    return new Promise((resolve) => {
      this.moving = { t: 0, dur: 1.1, done: resolve };
      this.advance = (k) => { for (const { w, start, end } of jobs) { w.d = start + (Math.max(start, end) - start) * k; this.placeWalker(w); } };
    });
  }
  private advance: (k: number) => void = () => undefined;

  select(id: SiteId | null, focus = false): void {
    clearGroup(this.selection);
    if (!id) return;
    this.selection.add(siteBorder(id, 0.2, 0.05, '#ffffff', 0.95));
    if (focus) this.focus(posOf(id));
  }
  focusMarch(id: number): void {
    const w = this.walkers.find((x) => x.marchId === id);
    if (w) this.focus(w.figure.object.position);
  }
  /** 镜头移过去，稍微偏一点让出右侧面板 */
  private focus(p: THREE.Vector3): void { this.rig.goal.copy(p).setY(0).add(new THREE.Vector3(Math.cos(this.rig.yaw), 0, -Math.sin(this.rig.yaw)).multiplyScalar(this.rig.distance * 0.08)); }

  /** 进入或退出选目的地状态 */
  setTargets(ids: SiteId[] | null): void {
    clearGroup(this.choices);
    this.targets = ids && new Set(ids);
    this.hovered = null;
    this.drawPreview(null);
    for (const id of ids ?? []) this.choices.add(siteBorder(id, 0.24, 0.045, '#ffd257', 0.95));
  }
  private drawPreview(id: SiteId | null): void {
    clearGroup(this.preview);
    const route = id && this.events.routeTo(id);
    if (!id || !route || route.length < 2) { this.hoverTag.dataset.on = ''; return; }
    this.preview.add(strip(pairs(routeLine(route)), 0.16, 0.06, '#ffd257', 0.95));
    this.hoverTag.textContent = `${route.length - 1} 步`;
    this.hoverTag.dataset.on = '1';
  }

  private siteAt(x: number, y: number): SiteId | null {
    const hit = groundAt(this.rig.camera, this.host, x, y);
    if (!hit) return null;
    let best: TileDef | null = null;
    let bestD = 1.1;
    const r0 = Math.round(hit.z / 1.5);
    for (let r = r0 - 1; r <= r0 + 1; r++) {
      for (let c = Math.floor(hit.x / SQ) - 1; c <= hit.x / SQ + 1; c++) {
        const t = tileAt(c, r);
        const d = t ? at(c, r).distanceTo(hit) : Infinity;
        if (d < bestD) { bestD = d; best = t; }
      }
    }
    return best?.site ?? null;
  }
  private marchAt(x: number, y: number): number | null {
    const r = this.host.getBoundingClientRect();
    const v = new THREE.Vector3();
    let best: number | null = null;
    let bestD = 34;
    for (const w of this.walkers) {
      v.copy(w.figure.object.position).setY(0.7).project(this.rig.camera);
      const d = Math.hypot(((v.x + 1) / 2) * r.width + r.left - x, ((1 - v.y) / 2) * r.height + r.top - y);
      if (d < bestD) { bestD = d; best = w.marchId; }
    }
    return best;
  }
  click(x: number, y: number): void {
    const site = this.siteAt(x, y);
    if (this.targets) { if (site && this.targets.has(site)) this.events.onSite(site); return; }
    const march = this.marchAt(x, y);
    if (march !== null) this.events.onMarch(march);
    else if (site) this.events.onSite(site);
    else this.events.onNothing();
  }
  hover(x: number, y: number): void {
    if (!this.targets) return;
    const s = this.siteAt(x, y);
    const id = s && this.targets.has(s) ? s : null;
    if (id === this.hovered) return;
    this.hovered = id;
    this.drawPreview(id);
  }

  tick(dt: number): void {
    this.lit.aim(this.rig.target);
    if (this.moving) {
      const m = this.moving;
      m.t += dt;
      const k = Math.min(1, m.t / m.dur);
      this.advance(k * k * (3 - 2 * k));
      if (k >= 1) { this.moving = null; for (const w of this.walkers) w.figure.set('idle'); m.done(); }
    }
    const cam = this.rig.camera;
    const v = new THREE.Vector3();
    for (const w of this.walkers) {
      w.figure.tick(dt);
      this.labels.place(w.tag, v.copy(w.figure.object.position).setY(1.45), cam);
    }
    for (const { id, e, pos } of this.tags) this.labels.place(e, pos, cam, SITE[id].kind !== 'rural' || this.rig.distance < 44);
    this.labels.place(this.hoverTag, this.hovered ? v.copy(posOf(this.hovered)).setY(2.3) : v.set(0, 0, 0), cam, this.hoverTag.dataset.on === '1');
  }
}
