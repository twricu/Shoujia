// 总控：界面切换、玩家操作、回合流程、存档（D20、D31）
import * as THREE from 'three';
import { BUILDINGS, ENUMS, K, SITES, TEXTS } from '../data/tables';
import {
  build, cancelConstruction, demolish, demolishRefund, dispatch, equip, forge, recruit, redirect, smelt, smeltReturn, stationed, unequip, upgradeBuilding, type ForgeType, type Result,
} from '../core/actions';
import { battleResult, battleSeconds, createBattle } from '../core/battle';
import {
  battleCap, battleSetup, defaultSelection, finishTurn, marchStep, newGame, settleBattle, type CaptureReport, type PendingBattle, type SettlementReport, type TurnReport,
} from '../core/game';
import { findRoute, isOwn } from '../core/map';
import { rngOf } from '../core/rng';
import { deserialize, SAVE_KEY, serialize } from '../core/save';
import { buildBattleUnits } from '../core/setup';
import type { BattleResult, BuildingId, FactionId, GameState, SiteId, SlotId, SoldierId, UnitClass } from '../core/types';
import { BattleView } from '../view/battle';
import { MapView } from '../view/map';
import { Portrait } from '../view/portrait';
import { Labels, makeRenderer, type View } from '../view/stage';
import { $, button, esc, render, setupTips } from './dom';
import { armoryPage, marchPanel, prepPage, rewardText, rosterPage, settlePage, sitePanel, soldierPage, summary, topBar, type CityTab, type SortKey, type UiState } from './pages';
import { className, costText, figureOf, itemBase, itemHtml, siteName, turnName } from './text';

type Panel = { kind: 'site'; id: SiteId } | { kind: 'march'; id: number } | null;
type Modal = { kind: 'roster' } | { kind: 'armory' } | { kind: 'soldier'; id: number };
type Choosing = { kind: 'dispatch'; from: SiteId; ids: SoldierId[] } | { kind: 'redirect'; march: number } | null;
type Message = { turn: number; text: string; cls: string };

const CLASS_KEYS: [string, UnitClass | null][] = [['0', null], ...Object.entries(ENUMS.unitClasses).filter(([, c]) => c.selectKey).map(([k, c]) => [c.selectKey!, k as UnitClass] as [string, UnitClass])];
const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export class App {
  state: GameState;
  battle: BattleView | null = null;
  private readonly view = $('view');
  private readonly renderer = makeRenderer(this.view);
  private readonly map: MapView;
  private readonly mapLabels = new Labels($('map-labels'));
  private readonly battleLabels = new Labels($('battle-labels'));
  private portrait: Portrait | null = null;
  private mode: 'menu' | 'map' | 'battle' = 'menu';
  private busy = false;
  private panel: Panel = null;
  private modals: Modal[] = [];
  private choosing: Choosing = null;
  private ui: UiState = { tab: '城建', building: null, picked: new Set(), sort: { key: 'rank', desc: true }, equipSlot: null };
  private messages: Message[] = [];
  private prep: { p: PendingBattle; index: number; total: number; chosen: Set<number>; done: (ids: SoldierId[] | null) => void } | null = null;
  private onSettled: (() => void) | null = null;
  private onBattleDone: (() => void) | null = null;
  private onScreen: Record<string, () => void> = {};
  private onConfirm: ((yes: boolean) => void) | null = null;
  private readonly keys = new Set<string>();
  private pointer: { x: number; y: number } | null = null;
  private hudKey = '';

  constructor() {
    this.state = this.load() ?? newGame(1);
    this.map = new MapView(this.view, this.mapLabels, {
      onSite: (id) => (this.choosing ? this.choose(id) : this.openPanel({ kind: 'site', id })),
      onMarch: (id) => this.openPanel({ kind: 'march', id }),
      onNothing: () => this.openPanel(null),
      routeTo: (id) => (this.choosing ? findRoute(this.state, this.choosing.kind === 'dispatch' ? this.choosing.from : this.march(this.choosing.march).at, id) : null),
    });
    this.map.sync(this.state);
    setupTips();
    this.bindInput();
    this.resize();
    new ResizeObserver(() => this.resize()).observe(this.view);
    this.showMenu();
    let last = performance.now();
    this.renderer.setAnimationLoop((now: number) => {
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      this.frame(dt);
    });
  }

  // ---------- 画面循环 ----------

  private get active(): View { return this.battle ?? this.map; }
  private resize(): void {
    const w = this.view.clientWidth;
    const h = this.view.clientHeight;
    this.renderer.setSize(w, h);
    this.map.rig.resize(w, h);
    this.battle?.rig.resize(w, h);
    this.mapLabels.resize(w, h);
    this.battleLabels.resize(w, h);
  }
  private frame(dt: number): void {
    const v = this.active;
    const on = (k: string): number => (this.keys.has(k) ? 1 : 0);
    const move = { x: on('KeyD') - on('KeyA'), z: on('KeyS') - on('KeyW'), turn: on('KeyQ') - on('KeyE') };
    if (this.battle && this.pointer && $('confirm').hidden) {
      // 战斗中鼠标移到屏幕边缘也会平移
      const { x, y } = this.pointer;
      if (x <= 3) move.x -= 1; else if (x >= innerWidth - 4) move.x += 1;
      if (y <= 3) move.z -= 1; else if (y >= innerHeight - 4) move.z += 1;
    }
    v.rig.update(dt, move);
    v.tick(dt);
    if (this.battle) this.drawHud();
    this.renderer.render(v.scene, v.rig.camera);
    this.portrait?.tick(dt);
  }

  // ---------- 输入 ----------

  private bindInput(): void {
    document.addEventListener('click', (e) => {
      const t = (e.target as Element).closest<HTMLElement>('[data-do]');
      if (!t || t.getAttribute('aria-disabled') === 'true') return;
      this.act(t.dataset.do!, t.dataset.a ?? '', t.dataset.b ?? '', t.dataset.c ?? '');
      if (t instanceof HTMLButtonElement) t.blur(); // 免得空格又按一次
    });
    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'Escape') { this.escape(); return; }
      if (this.blocked()) return;
      this.keys.add(e.code);
      if (!this.battle) return;
      if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) this.togglePause(); }
      const pick = CLASS_KEYS.find(([k]) => e.code === `Digit${k}` || e.code === `Numpad${k}`);
      if (pick) this.battle.select(pick[1]);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.pointer = null; });
    document.addEventListener('pointerleave', () => { this.pointer = null; });
    addEventListener('pointermove', (e) => { this.pointer = { x: e.clientX, y: e.clientY }; });
    addEventListener('contextmenu', (e) => e.preventDefault());

    let drag: { x: number; y: number; moved: boolean; button: number } | null = null;
    const v = this.view;
    v.addEventListener('pointerdown', (e) => {
      if (e.button === 1) e.preventDefault();
      if (e.button === 2) {
        if (this.choosing) this.cancelChoosing();
        else this.active.rightClick?.(e.clientX, e.clientY);
        return;
      }
      drag = { x: e.clientX, y: e.clientY, moved: false, button: e.button };
      v.setPointerCapture(e.pointerId);
    });
    v.addEventListener('pointermove', (e) => {
      if (!drag) { this.active.hover?.(e.clientX, e.clientY); return; }
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 5) return;
      drag.moved = true;
      const rig = this.active.rig;
      const k = (2 * Math.tan(THREE.MathUtils.degToRad(rig.camera.fov / 2)) * rig.distance) / v.clientHeight;
      rig.pan(-dx * k, -dy * k * 1.25);
      drag.x = e.clientX;
      drag.y = e.clientY;
    });
    const end = (e: PointerEvent): void => {
      if (drag && !drag.moved && drag.button === 0 && e.type === 'pointerup' && this.mode !== 'menu' && !this.busy) this.active.click?.(e.clientX, e.clientY);
      drag = null;
    };
    v.addEventListener('pointerup', end);
    v.addEventListener('pointercancel', end);
    v.addEventListener('wheel', (e) => { e.preventDefault(); this.active.rig.wheel(e.deltaY); }, { passive: false });
  }
  private blocked(): boolean { return !$('modal').hidden || !$('confirm').hidden || !$('screen').hidden; }
  private escape(): void {
    if (this.onConfirm) this.onConfirm(false);
    else if (this.modals.length) this.act('back');
    else if (this.choosing) this.cancelChoosing();
    else if (this.mode === 'map' && !this.busy && this.panel) this.openPanel(null);
  }

  private act(name: string, a = '', b = '', c = ''): void {
    const s = this.state;
    const did = (r: Result): void => { if (!r.ok) this.notice(r.reason); this.refresh(true); };
    switch (name) {
      case 'confirm': this.onConfirm?.(a === 'yes'); return;
      case 'screen': this.onScreen[a]?.(); return;
      case 'closePanel': this.openPanel(null); return;
      case 'open': this.modals = [{ kind: a as 'roster' | 'armory' }]; this.drawModal(); return;
      case 'back': this.modals.pop(); this.ui.equipSlot = null; this.drawModal(); return;
      case 'soldier': this.modals.push({ kind: 'soldier', id: Number(a) }); this.ui.equipSlot = null; this.drawModal(); return;
      case 'sort': this.ui.sort = { key: a as SortKey, desc: this.ui.sort.key === a ? !this.ui.sort.desc : a !== 'name' && a !== 'place' }; this.drawModal(); return;
      case 'equipSlot': this.ui.equipSlot = this.ui.equipSlot === a ? null : (a as SlotId); this.drawModal(); return;
      case 'equip': this.ui.equipSlot = null; did(equip(s, Number(a), Number(b))); return;
      case 'unequip': did(unequip(s, Number(a), b as SlotId)); return;
      case 'smelt': void this.askSmelt(Number(a)); return;
      case 'site': this.openPanel({ kind: 'site', id: a }); return;
      case 'tab': this.ui.tab = a as CityTab; this.ui.building = null; this.drawPanel(); return;
      case 'pickBuild': this.ui.building = a ? `${a}:${b}` : null; this.drawPanel(); return;
      case 'build': this.ui.building = null; did(build(s, a, Number(b), c as BuildingId)); return;
      case 'upgrade': did(upgradeBuilding(s, a, Number(b))); return;
      case 'cancel': did(cancelConstruction(s, a)); return;
      case 'demolish': void this.askDemolish(a, Number(b)); return;
      case 'recruit': {
        const who = s.sites[a].recruitPool[Number(b)]?.name;
        const r = recruit(s, a, Number(b));
        if (r.ok) this.say(`${who}投军，现驻${siteName(a)}`);
        did(r);
        return;
      }
      case 'forge': {
        const r = forge(s, a as ForgeType, Number(b), rngOf(s));
        if (r.ok && r.item) this.notice(`打成一件 ${itemHtml(r.item)}，已放进军备库`);
        did(r);
        return;
      }
      case 'pick': { const id = Number(a); if (!this.ui.picked.delete(id)) this.ui.picked.add(id); this.drawPanel(); return; }
      case 'pickAll': {
        const ids = stationed(s, a).map((x) => x.id);
        this.ui.picked = ids.every((x) => this.ui.picked.has(x)) ? new Set() : new Set(ids);
        this.drawPanel();
        return;
      }
      case 'dispatch': {
        const ids = stationed(s, a).map((x) => x.id).filter((x) => this.ui.picked.has(x));
        if (ids.length) this.startChoosing({ kind: 'dispatch', from: a, ids });
        return;
      }
      case 'redirect': this.startChoosing({ kind: 'redirect', march: Number(a) }); return;
      case 'cancelChoosing': this.cancelChoosing(); return;
      case 'endTurn': void this.endTurn(); return;
      case 'prepPick': {
        const p = this.prep!;
        const id = Number(a);
        if (!p.chosen.delete(id) && p.chosen.size < battleCap(s)) p.chosen.add(id);
        this.drawPrep();
        return;
      }
      case 'prepFight': this.prep!.done([...this.prep!.chosen]); return;
      case 'prepDecline': this.prep!.done(null); return;
      case 'settleNext': this.onSettled?.(); return;
      case 'select': this.battle?.select(a === '' ? null : (a as UnitClass)); return;
      case 'pause': this.togglePause(); return;
      case 'retreat': void this.askRetreat(); return;
      case 'battleDone': this.onBattleDone?.(); return;
    }
  }

  // ---------- 面板 ----------

  private march(id: number): GameState['marches'][number] { return this.state.marches.find((m) => m.id === id)!; }
  private openPanel(p: Panel): void {
    if (this.busy) return;
    this.panel = p;
    this.ui.picked.clear();
    this.ui.building = null;
    this.map.select(p?.kind === 'site' ? p.id : null, true);
    if (p?.kind === 'march') this.map.focusMarch(p.id);
    this.drawPanel();
  }
  private drawPanel(): void {
    const el = $('panel');
    const p = this.panel;
    el.hidden = !p || Boolean(this.choosing);
    if (!p) return;
    const k = p.kind + p.id + this.ui.tab;
    const html = p.kind === 'site' ? sitePanel(this.state, p.id, this.ui) : marchPanel(this.state, p.id);
    if (el.dataset.key === k) render(el, html); else el.innerHTML = html;
    el.dataset.key = k;
  }
  private drawModal(): void {
    const el = $('modal');
    const m = this.modals.at(-1);
    el.hidden = !m;
    this.keys.clear();
    if (!m) { el.innerHTML = ''; return; }
    const html = m.kind === 'roster' ? rosterPage(this.state, this.ui) : m.kind === 'armory' ? armoryPage(this.state) : soldierPage(this.state, m.id, this.ui);
    render(el, `<div class="window ${m.kind}">${html}</div>`);
    if (m.kind === 'soldier') {
      this.portrait ??= new Portrait();
      this.portrait.set(figureOf(this.state, this.state.roster.find((s) => s.id === m.id)!));
      $('portrait-slot').appendChild(this.portrait.element);
    }
  }
  private drawTop(): void { $('top').innerHTML = topBar(this.state, this.busy); }
  private drawLog(): void {
    this.messages = this.messages.filter((m) => m.turn >= this.state.turn - 1);
    const el = $('log');
    el.innerHTML = this.messages.map((m) => `<p class="${m.cls} ${m.turn < this.state.turn ? 'old' : ''}"><small>${turnName(m.turn)}</small>${m.text}</p>`).join('') || '<p class="old">先看看【临山寨】：给人授甲，再派出去占地。</p>';
    el.scrollTop = el.scrollHeight;
  }
  /** 局面变了：重画各处。world 表示地图上的东西也可能变了 */
  private refresh(world: boolean): void {
    if (this.panel?.kind === 'march' && !this.march(this.panel.id)) this.panel = null;
    if (world) this.map.sync(this.state);
    this.drawTop();
    this.drawPanel();
    if (this.modals.length) this.drawModal();
    this.drawLog();
  }
  private say(text: string, cls = ''): void { this.messages.push({ turn: this.state.turn, text, cls }); }
  private noticeTimer = 0;
  private notice(html: string): void {
    const el = $('notice');
    el.innerHTML = html;
    el.hidden = false;
    clearTimeout(this.noticeTimer);
    this.noticeTimer = window.setTimeout(() => { el.hidden = true; }, 2600);
  }

  private confirm(html: string, yes: string): Promise<boolean> {
    const el = $('confirm');
    el.innerHTML = `<div class="window ask"><p>${html}</p><footer>${button('取消', { do: ['confirm', 'no'] })}${button(yes, { do: ['confirm', 'yes'], cls: 'primary' })}</footer></div>`;
    el.hidden = false;
    this.keys.clear();
    return new Promise((resolve) => { this.onConfirm = (v) => { this.onConfirm = null; el.hidden = true; resolve(v); }; });
  }
  private async askDemolish(id: SiteId, i: number): Promise<void> {
    const b = this.state.sites[id].slots[i]!;
    const back = costText(demolishRefund(this.state, id, i));
    if (!(await this.confirm(`拆掉${siteName(id)}的${BUILDINGS[b.building].name}？返还：${back}。`, '拆除'))) return;
    const r = demolish(this.state, id, i);
    if (!r.ok) this.notice(r.reason);
    this.refresh(true);
  }
  private async askSmelt(id: number): Promise<void> {
    const item = this.state.items[id];
    if (!(await this.confirm(`熔掉一件 ${itemHtml(item)}？返还兵铁 ${smeltReturn(item)}。`, '熔毁'))) return;
    const r = smelt(this.state, id);
    this.notice(r.ok ? `熔掉了${esc(itemBase(item))}` : r.reason);
    this.refresh(false);
  }

  // ---------- 派兵与改道 ----------

  private startChoosing(c: NonNullable<Choosing>): void {
    this.choosing = c;
    const from = c.kind === 'dispatch' ? c.from : this.march(c.march).at;
    this.map.setTargets(SITES.map((s) => s.id).filter((id) => id !== from && findRoute(this.state, from, id)));
    this.drawPanel();
    $('notice').innerHTML = `点金色边框的地方，作为目的地。${button('取消', { do: ['cancelChoosing'] })}`;
    $('notice').hidden = false;
    clearTimeout(this.noticeTimer);
  }
  private stopChoosing(): void { this.choosing = null; this.map.setTargets(null); $('notice').hidden = true; }
  private cancelChoosing(): void { this.stopChoosing(); this.drawPanel(); }
  private choose(to: SiteId): void {
    const c = this.choosing!;
    this.stopChoosing();
    const r = c.kind === 'dispatch' ? dispatch(this.state, c.from, c.ids, to) : redirect(this.state, c.march, to);
    if (!r.ok) this.notice(r.reason);
    else this.say(c.kind === 'dispatch' ? `${c.ids.length} 人从${siteName(c.from)}出发，前往${siteName(to)}` : `队伍改道，前往${siteName(to)}`);
    this.ui.picked.clear();
    this.refresh(true);
  }

  // ---------- 回合流程 ----------

  private async endTurn(): Promise<void> {
    if (this.busy) return;
    if (this.choosing) this.stopChoosing();
    const s = this.state;
    this.busy = true;
    this.panel = null;
    this.map.select(null);
    this.refresh(false);
    const step = marchStep(s);
    await this.map.animateMoves(step.moves);
    for (const c of step.captures) this.sayCapture(c);
    for (const a of step.arrived) if (!step.captures.some((c) => c.siteId === a.siteId)) this.say(`${a.names.length} 人到达${siteName(a.siteId)}`);
    this.refresh(true);
    let goal = false;
    for (const [i, p] of step.battles.entries()) {
      const chosen = await this.askPrep(p, i + 1, step.battles.length);
      const result = chosen && (await this.fight(p, chosen));
      const report = settleBattle(s, p, result);
      this.saySettlement(report);
      this.refresh(true);
      if (result) await this.showSettlement(report, i + 1 < step.battles.length && s.outcome === 'ongoing');
      goal ||= report.capture?.goal ?? false;
      if (s.outcome !== 'ongoing') break;
    }
    const t = finishTurn(s);
    this.busy = false;
    if (!t || (s.outcome as string) !== 'ongoing') { this.showDefeat(); return; }
    this.sayTurn(t);
    this.save();
    this.refresh(true);
    if (goal) this.showGoal();
  }
  private sayCapture(c: CaptureReport): void {
    this.say(`我军占领${siteName(c.siteId)}`, 'good');
    if (c.rewards.length) this.say(`${siteName(c.siteId)}所得：${c.rewards.map(itemHtml).join('、')}`, 'good');
  }
  private saySettlement(r: SettlementReport): void {
    if (r.result === 'declined') this.say(`${siteName(r.siteId)}前不战而退`);
    else if (r.result !== 'win') this.say(`进攻${siteName(r.siteId)}${r.result === 'retreat' ? '中途撤退' : '战败'}`, 'bad');
    if (r.capture) this.sayCapture(r.capture);
    const dead = r.soldiers.filter((x) => x.fate === 'dead').map((x) => x.name);
    if (dead.length) this.say(`${dead.join('、')}阵亡`, 'bad');
  }
  private sayTurn(t: TurnReport): void {
    for (const c of t.completed) this.say(c.text, 'good');
    if (t.hungry) this.say('本旬粮草不足，全军初始士气下降，忠义下降', 'bad');
    if (t.unpaid) this.say('本旬刀布不够发饷，有军职的人忠义下降', 'bad');
    for (const n of t.left) this.say(`士卒${n}忠义过低，已离队，装备回到军备库`, 'bad');
  }

  private askPrep(p: PendingBattle, index: number, total: number): Promise<SoldierId[] | null> {
    return new Promise((resolve) => {
      this.prep = { p, index, total, chosen: new Set(defaultSelection(this.state, p)), done: (ids) => { this.prep = null; $('modal').hidden = true; resolve(ids); } };
      this.map.select(p.siteId, true);
      this.drawPrep();
    });
  }
  private drawPrep(): void {
    const { p, index, total, chosen } = this.prep!;
    render($('modal'), `<div class="window prep">${prepPage(this.state, p, index, total, chosen)}</div>`);
    $('modal').hidden = false;
  }
  private showSettlement(r: SettlementReport, more: boolean): Promise<void> {
    $('modal').innerHTML = `<div class="window settle">${settlePage(r, more)}</div>`;
    $('modal').hidden = false;
    return new Promise((resolve) => { this.onSettled = () => { this.onSettled = null; $('modal').hidden = true; resolve(); }; });
  }

  // ---------- 战斗 ----------

  private fight(p: PendingBattle, ids: SoldierId[]): Promise<BattleResult> {
    const setup = battleSetup(this.state, p, ids);
    const battle = createBattle(buildBattleUnits(this.state, setup), setup.playerSide);
    const faction: FactionId = this.state.sites[p.siteId].owner;
    const hud = $('hud');
    this.battle = new BattleView(this.view, this.battleLabels, battle, faction, {
      onEnd: () => this.battleOver(),
      onChange: () => { this.hudKey = ''; },
    });
    this.setMode('battle');
    hud.innerHTML = `<div class="bar"><span class="side mine">我方 <b id="n-mine"></b></span><span id="clock"></span><span class="side foe"><b id="n-foe"></b> ${siteName(p.siteId)}守军</span>${button('暂停', { do: ['pause'], cls: 'pause' })}${button('撤退', { do: ['retreat'], cls: 'retreat' })}</div>
      <div id="paused" hidden>已暂停　可以选兵种、下令、转动镜头</div><div id="classes"></div><div id="over" hidden></div>
      <div class="hint">0~4 选兵种　右键点敌人进攻、点空地坚守　空格暂停<br>WASD 平移　Q / E 旋转　滚轮缩放</div>`;
    this.hudKey = '';
    return new Promise((resolve) => {
      this.onBattleDone = () => {
        this.onBattleDone = null;
        const r = battleResult(battle);
        this.battle!.dispose();
        this.battle = null;
        this.setMode('map');
        resolve(r);
      };
    });
  }
  private drawHud(): void {
    const b = this.battle!;
    const alive = (mine: boolean, cls: UnitClass | null = null): number => b.battle.units.filter((u) => u.isPlayer === mine && u.state === 'active' && !u.routed && (!cls || u.unitClass === cls)).length;
    const counts = CLASS_KEYS.map(([, c]) => alive(true, c));
    const key = [Math.floor(battleSeconds(b.battle)), ...counts, alive(false), b.selected, b.paused].join('|');
    if (key === this.hudKey) return;
    this.hudKey = key;
    $('n-mine').textContent = `${counts[0]} / ${b.battle.initialCounts.player}`;
    $('n-foe').textContent = `${alive(false)} / ${b.battle.initialCounts.enemy}`;
    $('clock').textContent = `${clock(battleSeconds(b.battle))} / ${clock(K['battle.time_limit'])}`;
    $('paused').hidden = !b.paused;
    $('hud').querySelector('.pause')!.textContent = b.paused ? '继续' : '暂停';
    $('classes').innerHTML = CLASS_KEYS.map(([k, c], i) => button(`<kbd>${k}</kbd>${c ? className(c) : '全军'} <b>${counts[i]}</b>`, { do: ['select', c ?? ''], cls: `${b.selected === c ? 'on' : ''} ${counts[i] ? '' : 'none'}` })).join('');
  }
  private togglePause(): void {
    if (!this.battle || this.battle.battle.outcome) return;
    this.battle.paused = !this.battle.paused;
    this.hudKey = '';
  }
  private async askRetreat(): Promise<void> {
    const b = this.battle;
    if (!b || b.battle.outcome) return;
    const was = b.paused;
    b.paused = true;
    const yes = await this.confirm('撤退按战败处理，倒地的士兵会阵亡。确定吗？', '撤退');
    b.paused = was;
    if (yes) { b.paused = false; b.retreat(); }
  }
  private battleOver(): void {
    const o = this.battle!.battle.outcome;
    const win = o === 'attacker_win';
    $('over').innerHTML = `<h2 class="${win ? 'win' : 'lose'}">${win ? '胜利' : o === 'player_retreat' ? '撤退' : '战败'}</h2><p>用时 ${clock(battleSeconds(this.battle!.battle))}</p>${button('继续', { do: ['battleDone'], cls: 'primary' })}`;
    $('over').hidden = false;
    for (const b of $('hud').querySelectorAll<HTMLElement>('.pause, .retreat')) b.hidden = true;
  }

  // ---------- 整屏界面 ----------

  private setMode(m: 'menu' | 'map' | 'battle'): void {
    this.mode = m;
    $('notice').hidden = true;
    $('map-ui').hidden = m !== 'map';
    $('hud').hidden = m !== 'battle';
    this.mapLabels.show(m === 'map');
    this.battleLabels.show(m === 'battle');
    this.resize();
  }
  private screen(html: string, on: Record<string, () => void>, cls = ''): void {
    const el = $('screen');
    el.className = cls;
    el.innerHTML = `<div class="center">${html}</div>`;
    el.hidden = false;
    this.keys.clear();
    this.onScreen = Object.fromEntries(Object.entries(on).map(([k, f]) => [k, () => { el.hidden = true; f(); }]));
  }
  private showMenu(): void {
    this.setMode('menu');
    const saved = this.load();
    this.screen(`<h1>授甲</h1><p>建寨、打铁、招兵，把兵器亲手交给他们。</p><div class="menu">${saved ? button(`继续游戏<small>${turnName(saved.turn)}，${saved.roster.length} 人</small>`, { do: ['screen', 'load'], cls: 'primary' }) : ''}${button('新游戏', { do: ['screen', 'new'], cls: saved ? '' : 'primary' })}</div>`, {
      load: () => this.begin(this.load() ?? newGame(Date.now())),
      new: () => { void this.askNew(Boolean(saved)); },
    }, 'menu-screen');
  }
  private async askNew(saved: boolean): Promise<void> {
    if (saved && !(await this.confirm('开始新游戏会覆盖现有存档，确定吗？', '开始新游戏'))) { this.showMenu(); return; }
    const s = newGame((Math.random() * 2 ** 32) >>> 0);
    this.state = s;
    this.save();
    this.screen(`<p class="story">${TEXTS.cutscenes.opening}</p>${button('继续', { do: ['screen', 'go'], cls: 'primary' })}`, { go: () => this.begin(s) }, 'cutscene');
  }
  private begin(s: GameState): void {
    this.state = s;
    this.messages = [];
    this.modals = [];
    this.ui.tab = '城建';
    this.setMode('map');
    this.openPanel({ kind: 'site', id: SITES.find((x) => isOwn(s, x.id))!.id });
    this.refresh(true);
  }
  /** M1 的终点：占领临山城（QUESTIONS.md Q-001） */
  private showGoal(): void {
    this.screen(`<h1>临山城已下</h1><p>县尉公孙磐伏诛，${rewardText('S10')}归你所有。</p><p>这一版做到这里为止，后面的郡县还没有开放。你可以留下来接着经营，也可以回主菜单。</p>${summary(this.state)}<div class="menu">${button('接着经营', { do: ['screen', 'stay'], cls: 'primary' })}${button('回到主菜单', { do: ['screen', 'menu'] })}</div>`, {
      stay: () => undefined, menu: () => this.showMenu(),
    }, 'cutscene');
  }
  private showDefeat(): void {
    const why = this.state.roster.length === 0 ? '花名册上已经没有人了。' : '最后一座城邑也丢了。';
    this.clearSave();
    this.setMode('menu');
    this.screen(`<h1>战团覆灭</h1><p>${why}</p>${summary(this.state)}<div class="menu">${button('回到主菜单', { do: ['screen', 'menu'], cls: 'primary' })}</div>`, { menu: () => this.showMenu() }, 'cutscene');
  }

  // ---------- 存档 ----------

  private load(): GameState | null { try { return deserialize(localStorage.getItem(SAVE_KEY)); } catch { return null; } }
  private save(): void {
    try { localStorage.setItem(SAVE_KEY, serialize(this.state)); } catch { this.notice('存档没有写成功，关掉页面会丢失进度'); }
  }
  private clearSave(): void { try { localStorage.removeItem(SAVE_KEY); } catch { /* 读不到存储时没有存档可删 */ } }
}
