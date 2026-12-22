// 各面板的内容（D31 §5~§14）。只读局面、拼出 HTML；操作都写成 data-do，由 app.ts 处理。
import {
  BUILD_TURNS, BUILDINGS, ENUMS, FIRST_CAPTURE, FORGE_ARMORS, FORGE_WEAPONS, K, ORIGINS, POINTS, rankDef, REALMS, realmDef, SITE, STAGE_CAPS, TEXTS, TIERS, TRAITS, UNIQUES, WEAPONS, ARMORS,
} from '../data/tables';
import { palette } from '../data/assets';
import {
  checkBuild, checkDemolish, checkForge, checkRecruit, checkSmelt, checkUpgrade, forgeCost, holderOf, maxForgeTier, recruitCost, stationed, upgradeInfo, type ForgeType,
} from '../core/actions';
import { battleCap, type PendingBattle, type SettlementReport } from '../core/game';
import { findRoute, isOwn, ruralsOf, siteProduction, slotProduction } from '../core/map';
import { actualAttr, computePanel } from '../core/panel';
import { M1_HIDDEN_BUILDINGS } from '../core/scope';
import { sortForBattle, soldierUnit } from '../core/setup';
import type { AttrId, BuildingId, GameState, Item, SiteId, SlotId, Soldier } from '../core/types';
import { button, esc } from './dom';
import {
  armorHtml, ATTR_NAMES, className, costHtml, enemyHtml, enemyTotal, gainText, injuryHtml, itemHtml, itemSub, rankName, realmName, RESOURCE_IDS, siteName, turnName, unitClassOf, weaponHtml,
} from './text';

export const CITY_TABS = ['城建', '城外', '招募', '驻军', '锻造'] as const;
export type CityTab = (typeof CITY_TABS)[number];
export type SortKey = 'name' | 'class' | 'weapon' | 'armor' | 'realm' | 'rank' | 'injury' | 'loyalty' | 'place';
export interface UiState {
  tab: CityTab;
  /** 正在挑选新建什么的槽位，形如 S01:1 */
  building: string | null;
  picked: Set<number>;
  sort: { key: SortKey; desc: boolean };
  equipSlot: SlotId | null;
}

const muted = (t: string): string => `<p class="muted">${t}</p>`;
const loyaltyHtml = (s: Soldier): string => {
  const v = Math.floor(actualAttr(s, 'loyalty'));
  return s.base.loyalty < K['loyalty.warn_below'] ? `<span class="warn" data-tip="忠义低于 ${K['loyalty.leave_below']} 就会离队">⚠ ${v}</span>` : String(v);
};
const place = (state: GameState, s: Soldier): string => {
  if (s.siteId) return SITE[s.siteId].name;
  const m = state.marches.find((x) => x.soldierIds.includes(s.id));
  return m ? `行军中，去${SITE[m.targetSiteId].name}` : '行军中';
};

// ---------- 顶栏 ----------

export function topBar(state: GameState, busy: boolean): string {
  const grain = state.roster.length * K['upkeep.grain_per_soldier'];
  const salary = state.roster.reduce((n, s) => n + rankDef(s.rank).salary, 0);
  const income: Record<string, number> = {};
  for (const id of Object.keys(state.sites)) if (isOwn(state, id)) for (const [k, v] of Object.entries(siteProduction(state, id))) income[k] = (income[k] ?? 0) + v;
  const res = RESOURCE_IDS.map((r) => {
    const out = r === 'grain' ? grain : r === 'coin' ? salary : 0;
    const net = (income[r] ?? 0) - out;
    const tip = r === 'prestige' ? '打胜仗得到威望' : `下一旬产出 ${income[r] ?? 0}${out ? `，${r === 'grain' ? '吃粮' : '军饷'} ${out}` : ''}`;
    return `<span class="res ${state.resources[r] + net < 0 ? 'short' : ''}" data-tip="${tip}">${ENUMS.resources[r]} <b>${Math.floor(state.resources[r])}</b>${r === 'prestige' ? '' : `<small>${net >= 0 ? '+' : ''}${net}</small>`}</span>`;
  }).join('');
  return `<span class="turn"><b>${turnName(state.turn)}</b><small>第${state.stage === 1 ? '一' : '二'}阶段</small></span><span class="all-res">${res}</span>
    <span class="acts">${button(`花名册 ${state.roster.length} / ${STAGE_CAPS[state.stage].roster}`, { do: ['open', 'roster'] })}${button(`军备库${state.armoryItemIds.length ? ` ${state.armoryItemIds.length}` : ''}`, { do: ['open', 'armory'] })}${button('结束回合', { do: ['endTurn'], cls: 'primary', reason: busy ? '正在行军' : null })}</span>`;
}

// ---------- 据点面板 ----------

const slotEffect = (id: SiteId, b: BuildingId, level: number): string => {
  const prod = slotProduction(id, { building: b, level: level as 1, spentWood: 0, spentStone: 0 });
  const effect = BUILDINGS[b].effect;
  const e = effect === 'forgeTier' ? `可锻造到 ${level} 阶` : effect === 'recruitQuality' ? '来投的人资质更好' : '';
  return [e, Object.keys(prod).length ? `每旬 ${gainText(prod)}` : ''].filter(Boolean).join('，');
};

function slotHtml(state: GameState, id: SiteId, i: number, ui: UiState): string {
  const site = state.sites[id];
  const def = SITE[id];
  const slot = site.slots[i];
  const c = site.construction?.slotIndex === i ? site.construction : null;
  if (!slot) {
    if (ui.building !== `${id}:${i}`) {
      const reason = site.construction ? (def.kind === 'city' ? '每座城邑同时只能有 1 项施工' : '这块地已经在施工') : null;
      return `<div class="slot empty"><div>空地</div>${button('新建', { do: ['pickBuild', id, i], reason })}</div>`;
    }
    const pool = (Object.keys(BUILDINGS) as BuildingId[]).filter((b) => !M1_HIDDEN_BUILDINGS.includes(b) && BUILDINGS[b].on === def.kind
      && (def.kind === 'city' || BUILDINGS[b].byTerrain?.[def.terrain!]) && !site.slots.some((s) => s?.building === b));
    const turns = BUILD_TURNS[def.kind as 'city' | 'rural'].build;
    return `<div class="slot empty picking"><div class="row"><b>建什么？</b><small>工期 ${turns} 旬</small>${button('收起', { do: ['pickBuild', '', ''] })}</div><div class="opts">${pool.map((b) =>
      button(`${BUILDINGS[b].name}<small>${slotEffect(id, b, 1)}</small>${costHtml(BUILDINGS[b].cost)}`, { do: ['build', id, i, b], reason: checkBuild(state, id, i, b), tip: TEXTS.buildings[b as keyof typeof TEXTS.buildings] })).join('')}</div></div>`;
  }
  const b = BUILDINGS[slot.building];
  if (slot.level === 0) return `<div class="slot"><div><b>${b.name}</b><small>建造中，还要 ${c?.turnsLeft ?? 0} 旬</small></div>${button('取消施工', { do: ['cancel', id], tip: '费用全部退回' })}</div>`;
  const up = upgradeInfo(state, id, i);
  const acts = c
    ? button('取消施工', { do: ['cancel', id], tip: '费用全部退回' })
    : `${up ? button(`升级${costHtml(up.cost)}`, { do: ['upgrade', id, i], reason: checkUpgrade(state, id, i), tip: `工期 ${up.turns} 旬，升级后${slotEffect(id, slot.building, slot.level + 1)}` }) : ''}${button('拆除', { do: ['demolish', id, i], reason: checkDemolish(state, id, i) })}`;
  return `<div class="slot"><div data-tip="${TEXTS.buildings[slot.building as keyof typeof TEXTS.buildings]}"><b>${b.name}</b> T${slot.level}<small>${c ? `升到 T${slot.level + 1}，还要 ${c.turnsLeft} 旬` : slotEffect(id, slot.building, slot.level)}</small></div><div class="acts">${acts}</div></div>`;
}

function garrisonPage(state: GameState, id: SiteId, ui: UiState): string {
  const list = sortForBattle(stationed(state, id));
  if (!list.length) return muted('没有驻军。');
  const n = list.filter((s) => ui.picked.has(s.id)).length;
  return `<div class="row"><label class="check"><input type="checkbox" data-do="pickAll" data-a="${id}" ${n === list.length ? 'checked' : ''}> 全选</label>${button(`派出${n ? ` ${n} 人` : ''}`, { do: ['dispatch', id], cls: 'primary', reason: n ? null : '先勾选要派出的人' })}</div>${list.map((s) =>
    `<div class="slot man"><input type="checkbox" data-do="pick" data-a="${s.id}" aria-label="选 ${s.name}" ${ui.picked.has(s.id) ? 'checked' : ''}><button class="link" data-do="soldier" data-a="${s.id}">${s.name}</button><div><span>${className(unitClassOf(state, s))}　${weaponHtml(state, s)}　${armorHtml(state, s)}</span><small>${realmName(s.realm)}・${rankName(s.rank)}・${injuryHtml(s.injury)}</small></div></div>`).join('')}${muted('点名字看详情、授甲。')}`;
}

function recruitPage(state: GameState, id: SiteId): string {
  const pool = state.sites[id].recruitPool;
  if (!pool.length) return muted('这一旬没有人来投，下一旬再看。');
  const cost = recruitCost(state, id);
  return pool.map((c, i) => {
    const attrs = (['vitality', 'agility', 'courage', 'intellect', 'loyalty'] as AttrId[]).map((a) => `<span>${ATTR_NAMES[a]} <b>${Math.floor(actualAttr(c, a))}</b></span>`).join('');
    const traits = c.traits.map((t) => `<span class="trait ${TRAITS[t].positive ? '' : 'bad'}" data-tip="${esc(TRAITS[t].desc)}（${modsText(TRAITS[t].mods)}）">${TRAITS[t].name}</span>`).join('') || '无特质';
    return `<div class="card"><div class="row"><b>${c.name}</b><span data-tip="${esc(ORIGINS[c.origin].desc)}（${modsText(ORIGINS[c.origin].mods)}）">${ORIGINS[c.origin].name}</span><span>擅长${className(c.affinity)}</span></div><div class="attrs">${attrs}</div><div class="row"><span>${traits}</span>${button(`招募${costHtml(cost)}`, { do: ['recruit', id, i], reason: checkRecruit(state, id, i) })}</div></div>`;
  }).join('') + muted('每旬换一批，没招的就走了。军营等级越高，来的人越好。');
}

export function forgePage(state: GameState): string {
  const max = maxForgeTier(state);
  const row = (t: ForgeType, name: string): string => `<tr><th>${name}</th>${[1, 2, 3].map((k) => `<td>${button(`${t in FORGE_ARMORS ? ARMORS[t as 'light'].tiers[k].name : TIERS[k].name}${costHtml(forgeCost(t, k)!)}`, { do: ['forge', t, k], cls: `t${k}`, reason: checkForge(state, t, k) })}</td>`).join('')}</tr>`;
  return `<table class="forge">${Object.keys(FORGE_WEAPONS).map((t) => row(t as ForgeType, WEAPONS[t as 'bow'].name)).join('')}${Object.keys(FORGE_ARMORS).map((t) => row(t as ForgeType, ARMORS[t as 'light'].name)).join('')}</table>${muted(max ? `现在最高能打 ${max} 阶。打好的东西进军备库，全军共用。` : '还没有锻坊。')}`;
}

export function rewardText(id: SiteId): string {
  const r = FIRST_CAPTURE[id];
  return [...(r?.randomWeapons ?? []).map((w) => `${TIERS[w.tier].name}武器 ${w.count} 件`), ...(r?.uniques ?? []).map((u) => `${WEAPONS[UNIQUES[u].weaponType].name}【${UNIQUES[u].name}】`)].join('、');
}

export function sitePanel(state: GameState, id: SiteId, ui: UiState): string {
  const s = SITE[id];
  const st = state.sites[id];
  const own = isOwn(state, id);
  const kind = s.kind === 'city' ? `城邑・T${st.level} ${ENUMS.siteKinds.city.levelNames[String(st.level) as '1']}` : s.kind === 'wonder' ? '奇观' : `乡野・${ENUMS.terrains[s.terrain!]}`;
  const c = st.construction;
  const prod = `<p class="line">每旬产出　<b>${gainText(siteProduction(state, id))}</b></p>`;
  const work = c ? `<p class="line work">正在施工：${c.slotIndex === null ? '城邑' : BUILDINGS[st.slots[c.slotIndex]!.building].name}，还要 ${c.turnsLeft} 旬</p>` : '';
  const reward = !st.firstCaptureDone && rewardText(id) ? `<p class="line gift">首次占领可得　<b>${rewardText(id)}</b></p>` : '';
  const lost = st.lostItemIds.length ? `<p class="line lost">可以夺回　${st.lostItemIds.map((x) => itemHtml(state.items[x])).join('、')}</p>` : '';
  let body: string;
  if (own && s.kind === 'city') {
    const page: Record<CityTab, () => string> = {
      城建: () => st.slots.map((_, i) => slotHtml(state, id, i, ui)).join('') + muted(TEXTS.cityLevels[String(st.level) as '1']),
      城外: () => ruralsOf(state, id).map((r) => `<h4>${button(SITE[r].name, { do: ['site', r], cls: 'link' })}<small>${ENUMS.terrains[SITE[r].terrain!]}</small></h4>${slotHtml(state, r, 0, ui)}`).join('') || muted('还没有占下城外的地。'),
      招募: () => recruitPage(state, id),
      驻军: () => garrisonPage(state, id, ui),
      锻造: () => forgePage(state),
    };
    body = `<div class="pages">${CITY_TABS.map((t) => button(t, { do: ['tab', t], cls: t === ui.tab ? 'on' : '' })).join('')}</div>${page[ui.tab]()}`;
  } else if (own) {
    body = `${s.kind === 'rural' ? `<h4>开发</h4>${slotHtml(state, id, 0, ui)}` : ''}<h4>驻军</h4>${garrisonPage(state, id, ui)}`;
  } else {
    const t = st.garrisonTemplateId;
    const can = s.kind === 'rural' ? (Object.keys(BUILDINGS) as BuildingId[]).filter((b) => BUILDINGS[b].byTerrain?.[s.terrain!]).map((b) => BUILDINGS[b].name).join('、') : '';
    const built = st.slots.filter((x) => x).map((x) => `${BUILDINGS[x!.building].name} T${x!.level}`).join('、');
    body = `${t ? `<h4>守军 ${enemyTotal(t, state.turn)} 人</h4>${enemyHtml(t, state.turn)}` : muted('没有守军，派人走到就能占下。')}${built ? `<p class="line">城里有　${built}</p>` : ''}${can ? `<p class="line">占下后可建　${can}</p>` : ''}${s.terrain ? muted(TEXTS.terrains[s.terrain]) : ''}${s.region === 2 && state.stage === 1 ? muted('现在还去不了这里。') : ''}`;
  }
  return `<header style="--team:${palette.factions[st.owner]}"><div><h2>${s.name}</h2><p>${kind}・${ENUMS.factions[st.owner].name}</p></div>${button('✕', { do: ['closePanel'], cls: 'x', tip: '关闭（Esc）' })}</header><div class="body">${prod}${work}${reward}${lost}${body}</div>`;
}

export function marchPanel(state: GameState, id: number): string {
  const m = state.marches.find((x) => x.id === id)!;
  const route = findRoute(state, m.at, m.targetSiteId);
  const men = sortForBattle(state.roster.filter((s) => m.soldierIds.includes(s.id)));
  return `<header style="--team:${palette.factions.player}"><div><h2>行军队伍</h2><p>${men.length} 人・现在在【${POINTS[m.at].name}】</p></div>${button('✕', { do: ['closePanel'], cls: 'x', tip: '关闭（Esc）' })}</header><div class="body">
    <p class="line">从 ${siteName(m.originSiteId)} 去 ${siteName(m.targetSiteId)}</p>
    <p class="line">${route ? (route.length > 1 ? `还有 <b>${route.length - 1}</b> 步：${route.slice(1).map((p) => POINTS[p].name).join(' → ')}` : '已经到了，结束回合后驻下') : '没有可走的路，原地停着'}</p>
    ${button('改道', { do: ['redirect', id], cls: 'primary wide', tip: '重新选目的地，也可以选出发的地方掉头回去' })}<h4>成员</h4>${men.map((s) =>
      `<div class="slot man"><button class="link" data-do="soldier" data-a="${s.id}">${s.name}</button><div><span>${className(unitClassOf(state, s))}　${weaponHtml(state, s)}　${armorHtml(state, s)}</span><small>${realmName(s.realm)}・${rankName(s.rank)}・${injuryHtml(s.injury)}</small></div></div>`).join('')}</div>`;
}

// ---------- 花名册、士兵详情 ----------

const COLUMNS: { key: SortKey; name: string; value(state: GameState, s: Soldier): string | number; html(state: GameState, s: Soldier): string }[] = [
  { key: 'name', name: '姓名', value: (_, s) => s.name, html: (_, s) => `<b>${s.name}</b>` },
  { key: 'class', name: '兵种', value: (st, s) => ENUMS.unitClasses[unitClassOf(st, s)].deployOrder, html: (st, s) => className(unitClassOf(st, s)) },
  { key: 'weapon', name: '武器', value: (st, s) => (s.weaponId === null ? 0 : st.items[s.weaponId].tier), html: weaponHtml },
  { key: 'armor', name: '甲胄', value: (st, s) => (s.armorId === null ? 0 : ARMORS[st.items[s.armorId].armorType!].tiers[st.items[s.armorId].tier].armor), html: armorHtml },
  { key: 'realm', name: '境界', value: (_, s) => s.realm, html: (_, s) => realmName(s.realm) },
  { key: 'rank', name: '军职', value: (_, s) => s.rank, html: (_, s) => rankName(s.rank) },
  { key: 'injury', name: '伤势', value: (_, s) => s.injury, html: (_, s) => injuryHtml(s.injury) },
  { key: 'loyalty', name: '忠义', value: (_, s) => actualAttr(s, 'loyalty'), html: (_, s) => loyaltyHtml(s) },
  { key: 'place', name: '位置', value: (st, s) => place(st, s), html: (st, s) => place(st, s) },
];
export function rosterPage(state: GameState, ui: UiState): string {
  const col = COLUMNS.find((c) => c.key === ui.sort.key)!;
  const dir = ui.sort.desc ? -1 : 1;
  const list = [...state.roster].sort((a, b) => {
    const x = col.value(state, a), y = col.value(state, b);
    return dir * (typeof x === 'number' ? x - (y as number) : x.localeCompare(y as string, 'zh')) || a.enlistOrder - b.enlistOrder;
  });
  return `<header><h2>花名册　${state.roster.length} / ${STAGE_CAPS[state.stage].roster}</h2>${button('✕', { do: ['back'], cls: 'x', tip: '关闭（Esc）' })}</header><div class="body"><table class="list"><thead><tr>${COLUMNS.map((c) =>
    `<th>${button(`${c.name}${c.key === ui.sort.key ? (ui.sort.desc ? ' ▾' : ' ▴') : ''}`, { do: ['sort', c.key], cls: 'link' })}</th>`).join('')}</tr></thead><tbody>${list.map((s) => `<tr data-do="soldier" data-a="${s.id}">${COLUMNS.map((c) => `<td>${c.html(state, s)}</td>`).join('')}</tr>`).join('')}</tbody></table>${muted('点一行看详情、授甲。')}</div>`;
}

const modsText = (mods: Partial<Record<AttrId, number>>): string => Object.entries(mods).map(([k, v]) => `${ATTR_NAMES[k as AttrId]} ${v > 0 ? '+' : ''}${v}`).join('、');

function equipList(state: GameState, s: Soldier, slot: SlotId): string {
  const current = slot === 'weapon' ? s.weaponId : s.armorId;
  const free = state.armoryItemIds.map((id) => state.items[id]).filter((i) => i.kind === slot);
  const worn = Object.values(state.items).filter((i) => i.kind === slot && i.id !== current && !state.armoryItemIds.includes(i.id)).map((i) => ({ i, by: holderOf(state, i.id) })).filter((x) => x.by);
  const row = (i: Item, note: string): string => `<button class="pick-item" data-do="equip" data-a="${s.id}" data-b="${i.id}"><span>${itemHtml(i)}${fit(s, i)}</span><small>${itemSub(i)}</small><small class="who">${note}</small></button>`;
  const best = (a: Item, b: Item): number => b.tier - a.tier || (a.weaponType ?? a.armorType!).localeCompare(b.weaponType ?? b.armorType!) || a.id - b.id;
  return `<div class="pick-list"><h4>选一件${ENUMS.slots[slot].name}</h4>${groupItems(free.sort(best)).map(({ item, count }) => row(item, `军备库 ${count} 件`)).join('') || muted('军备库里没有，可以去锻造。')}${worn.length ? `<h4>别人身上的</h4>${worn.sort((a, b) => best(a.i, b.i)).map(({ i, by }) => row(i, `${by!.name}在用`)).join('')}` : ''}</div>`;
}
const fit = (s: Soldier, i: Item): string => (i.weaponType && WEAPONS[i.weaponType].class === s.affinity ? ' <em class="fit">擅长</em>' : '');

/** 一模一样的物品并成一行 */
export function groupItems(items: Item[]): { item: Item; count: number }[] {
  const out = new Map<string, { item: Item; count: number }>();
  for (const i of items) {
    const k = i.uniqueId ?? [i.kind, i.weaponType, i.armorType, i.tier, ...i.affixes].join('|');
    const g = out.get(k);
    if (g) g.count++; else out.set(k, { item: i, count: 1 });
  }
  return [...out.values()];
}

export function soldierPage(state: GameState, id: number, ui: UiState): string {
  const s = state.roster.find((x) => x.id === id)!;
  const u = soldierUnit(s, state.items, state.turnFlags.hungry);
  const p = computePanel(u);
  const next = REALMS[s.realm];
  const cult = !next ? '已到顶' : s.cultivation >= next.cultThreshold ? '已到瓶颈' : `修为 ${Math.floor(s.cultivation)}，离${next.name}还差 ${Math.ceil(next.cultThreshold - s.cultivation)}`;
  const attrs = (Object.keys(ATTR_NAMES) as AttrId[]).map((a) => {
    const from = [`基础 ${Math.floor(s.base[a])}`, ...[ORIGINS[s.origin], ...s.traits.map((t) => TRAITS[t])].filter((m) => m.mods[a]).map((m) => `${m.name} ${m.mods[a]! > 0 ? '+' : ''}${m.mods[a]}`)];
    return `<div><span>${ATTR_NAMES[a]}</span><b>${a === 'loyalty' ? loyaltyHtml(s) : Math.floor(actualAttr(s, a))}</b><small>${from.join('　')}</small></div>`;
  }).join('');
  const stat = (n: string, v: string): string => `<div><span>${n}</span><b>${v}</b></div>`;
  const slot = (k: SlotId): string => {
    const itemId = k === 'weapon' ? s.weaponId : s.armorId;
    const item = itemId === null ? null : state.items[itemId];
    return `<div class="gear ${ui.equipSlot === k ? 'on' : ''}"><button data-do="equipSlot" data-a="${k}"><small>${ENUMS.slots[k].name}</small>${item ? `${itemHtml(item)}${fit(s, item)}<small>${itemSub(item)}</small>` : `<span class="item none">${k === 'weapon' ? '农锄' : '无甲'}</span><small>点这里授甲</small>`}</button>${item ? button('卸下', { do: ['unequip', s.id, k] }) : ''}</div>`;
  };
  return `<header><h2>${s.name}</h2><p>${ORIGINS[s.origin].name}・擅长${className(s.affinity)}・第 ${s.enlistOrder} 个入伍・${place(state, s)}</p>${button('✕', { do: ['back'], cls: 'x', tip: '关闭（Esc）' })}</header><div class="body soldier">
    <section><div id="portrait-slot"></div>${slot('weapon')}${slot('armor')}</section>
    <section>${ui.equipSlot ? `${equipList(state, s, ui.equipSlot)}${button('收起', { do: ['equipSlot', ui.equipSlot] })}` : `
      <h4>五维</h4><div class="stats five">${attrs}</div>
      <h4>特质</h4>${s.traits.map((t) => `<p class="line"><span class="trait ${TRAITS[t].positive ? '' : 'bad'}">${TRAITS[t].name}</span> 天生　${esc(TRAITS[t].desc)}（${modsText(TRAITS[t].mods)}）</p>`).join('') || muted('没有特质。')}
      <h4>境界与军职</h4><p class="line"><b>${realmName(s.realm)}</b>　${cult}</p><p class="line"><b>${rankName(s.rank)}</b>　战功 ${Math.floor(s.merit)}　军饷每旬 ${rankDef(s.rank).salary}</p>
      <p class="line">伤势 ${injuryHtml(s.injury)}${s.injury ? `，还要养 ${s.injury} 旬` : ''}</p>`}</section>
    <section><h4>上阵时</h4><div class="stats">${[
      stat('兵种', className(u.unitClass)), stat('最大生命', String(Math.ceil(p.maxHp))), stat('攻击', p.atk.toFixed(1)), stat('攻击间隔', `${p.interval.toFixed(2)} 秒`),
      stat(p.ranged ? '射程' : '攻击距离', `${p.range.toFixed(1)} 米`), stat('破甲', String(p.pen)), stat('护甲', String(p.armor)), stat('移动速度', `${p.speed.toFixed(1)} 米/秒`), stat('初始士气', String(Math.floor(u.morale)))].join('')}</div>
      <h4>战绩</h4><div class="stats">${stat('参战', `${s.stats.battles} 场`)}${stat('击杀', `${s.stats.kills} 人`)}${stat('斩将', `${s.stats.namedKills} 名`)}</div>${realmDef(s.realm).mult > 1 ? muted(`${realmName(s.realm)}：生命和攻击 ×${realmDef(s.realm).mult}`) : ''}</section></div>`;
}

// ---------- 军备库 ----------

export function armoryPage(state: GameState): string {
  const items = groupItems(state.armoryItemIds.map((i) => state.items[i]).sort((a, b) => b.tier - a.tier || a.kind.localeCompare(b.kind) * -1 || (a.weaponType ?? a.armorType!).localeCompare(b.weaponType ?? b.armorType!)));
  return `<header><h2>军备库</h2><p>没人用的武器和甲胄，全军共用</p>${button('✕', { do: ['back'], cls: 'x', tip: '关闭（Esc）' })}</header><div class="body two"><section><h4>库存 ${state.armoryItemIds.length} 件</h4>${items.map(({ item, count }) =>
    `<div class="slot"><div>${itemHtml(item)}${count > 1 ? ` ×${count}` : ''}<small>${itemSub(item)}</small></div>${checkSmelt(state, item.id) ? '' : button('熔毁', { do: ['smelt', item.id] })}</div>`).join('') || muted('空的。')}</section><section><h4>锻造</h4>${forgePage(state)}</section></div>`;
}

// ---------- 战前准备、战后结算 ----------

export function prepPage(state: GameState, p: PendingBattle, index: number, total: number, chosen: Set<number>): string {
  const t = state.sites[p.siteId].garrisonTemplateId!;
  const cap = battleCap(state);
  const men = sortForBattle(state.roster.filter((s) => p.soldierIds.includes(s.id)));
  return `<header style="--team:${palette.factions[state.sites[p.siteId].owner]}"><h2>进攻 ${siteName(p.siteId)}</h2><p>${turnName(state.turn)}・本旬第 ${index} 场 / 共 ${total} 场</p></header><div class="body two prep"><section><h4>守军 ${enemyTotal(t, state.turn)} 人</h4>${enemyHtml(t, state.turn)}${rewardText(p.siteId) && !state.sites[p.siteId].firstCaptureDone ? `<p class="line gift">首次占领可得　<b>${rewardText(p.siteId)}</b></p>` : ''}</section>
    <section><h4>我方　已选 ${chosen.size} / ${cap}</h4><table class="list"><thead><tr><th></th><th>姓名</th><th>兵种</th><th>武器</th><th>甲胄</th><th>境界</th><th>军职</th><th>伤势</th><th>士气</th></tr></thead><tbody>${men.map((s) => {
    const on = chosen.has(s.id);
    const full = !on && chosen.size >= cap;
    return `<tr data-do="prepPick" data-a="${s.id}" class="${on ? 'sel' : ''}" ${full ? `data-tip="最多出战 ${cap} 人"` : ''}><td><input type="checkbox" tabindex="-1" ${on ? 'checked' : ''} ${full ? 'disabled' : ''}></td><td><b>${s.name}</b></td><td>${className(unitClassOf(state, s))}</td><td>${weaponHtml(state, s)}</td><td>${armorHtml(state, s)}</td><td>${realmName(s.realm)}</td><td>${rankName(s.rank)}</td><td>${injuryHtml(s.injury)}</td><td>${Math.floor(soldierUnit(s, state.items, state.turnFlags.hungry).morale)}</td></tr>`;
  }).join('')}</tbody></table></section></div><footer>${button('不打', { do: ['prepDecline'], tip: '队伍退回上一处，没有人倒地' })}${button('开战', { do: ['prepFight'], cls: 'primary', reason: chosen.size ? null : '至少选 1 人' })}</footer>`;
}

const FATE = { alive: '无恙', fled: '溃逃脱离', survived: '倒地后生还，重伤', dead: '阵亡' } as const;
export function settlePage(r: SettlementReport, more: boolean): string {
  const title = { win: '胜利', lose: '战败', retreat: '撤退', declined: '不战而退' }[r.result];
  const pr = [r.prestige.win && `胜利 ${r.prestige.win}`, r.prestige.outnumber && `以少胜多 ${r.prestige.outnumber}`, r.prestige.named && `斩将 ${r.prestige.named}`].filter(Boolean);
  const total = r.prestige.win + r.prestige.outnumber + r.prestige.named;
  const items = (list: Item[]): string => groupItems([...list].sort((a, b) => b.tier - a.tier)).map(({ item, count }) => `<li>${itemHtml(item)}${count > 1 ? ` ×${count}` : ''}<small>${itemSub(item)}</small></li>`).join('');
  return `<header class="${r.result}"><h2>${title}</h2><p>${r.capture ? `${siteName(r.siteId)}归我军所有` : `没能拿下${siteName(r.siteId)}，队伍退回`}</p></header><div class="body two"><section><h4>出战士兵</h4><table class="list"><thead><tr><th>姓名</th><th>结果</th><th>击杀</th><th>战功</th><th>修为</th><th></th></tr></thead><tbody>${r.soldiers.map((s) =>
    `<tr class="${s.fate}"><td><b>${s.name}</b></td><td>${FATE[s.fate]}</td><td>${s.kills}</td><td>${s.merit ? `+${s.merit}` : '－'}</td><td>${s.cultivation ? `+${Math.floor(s.cultivation)}` : '－'}</td><td>${s.newRealms.length ? `<span class="up">破入${s.newRealms.map(realmName).join('、')}境</span>` : ''}</td></tr>`).join('')}</tbody></table></section>
    <section><h4>威望 +${total}</h4>${pr.length ? muted(pr.join('、')) : ''}${r.capture?.rewards.length ? `<h4>首次占领所得</h4><ul class="foes">${items(r.capture.rewards)}</ul>` : ''}${r.capture?.recovered.length ? `<h4>夺回</h4><ul class="foes">${items(r.capture.recovered)}</ul>` : ''}${r.result === 'win' ? `<h4>缴获</h4>${r.loot.length ? `<ul class="foes">${items(r.loot)}</ul>` : muted('这一仗没捡到能用的。')}` : ''}${r.lost.length ? `<h4>丢失</h4><ul class="foes">${items(r.lost)}</ul>` : ''}</section></div><footer>${button(more ? '继续，还有一场' : '继续', { do: ['settleNext'], cls: 'primary' })}</footer>`;
}

// ---------- 本局统计 ----------

export function summary(state: GameState): string {
  const top = [...state.roster].sort((a, b) => b.stats.kills - a.stats.kills || a.enlistOrder - b.enlistOrder).slice(0, 3).filter((s) => s.stats.kills > 0);
  return `<p>历时 ${state.turn} 旬${state.roster.length ? `，花名册上还有 ${state.roster.length} 人` : ''}。</p>${top.length ? `<p>斩敌最多：${top.map((s) => `${s.name}（${s.stats.kills} 人）`).join('、')}</p>` : ''}`;
}
