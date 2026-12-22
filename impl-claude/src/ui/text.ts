// 把数据变成界面上的字
import { AFFIXES, ARMORS, ENUMS, K, rankDef, realmDef, SITE, TEMPLATES, TEXTS, TIERS, UNIQUES, WEAPONS, type TemplateRow, type AffixEffect } from '../data/tables';
import { armorTypeOf, weaponTypeOf } from '../core/actions';
import { growth } from '../core/map';
import type { AttrId, Cost, GameState, Item, ResourceId, SiteId, Soldier, UnitClass } from '../core/types';
import { esc } from './dom';

export const ATTR_NAMES: Record<AttrId, string> = { vitality: '气血', agility: '身法', courage: '胆魄', loyalty: '忠义', intellect: '韬略' };
export const RESOURCE_IDS = Object.keys(ENUMS.resources) as ResourceId[];
export const className = (c: UnitClass): string => ENUMS.unitClasses[c].name;
export const turnName = (n: number): string => `第 ${n} 旬`;
export const siteName = (id: SiteId): string => `【${SITE[id].name}】`;

export function costText(c: Cost): string {
  const t = Object.entries(c).filter(([, v]) => v).map(([k, v]) => `${ENUMS.resources[k as ResourceId]} ${v}`).join('、');
  return t || '无';
}
/** 写在按钮上的费用：每种资源不从中间断行 */
export const costHtml = (c: Cost): string => `<small class="cost">${Object.entries(c).filter(([, v]) => v).map(([k, v]) => `<span>${ENUMS.resources[k as ResourceId]} ${v}</span>`).join(' ')}</small>`;
export const gainText = (c: Cost): string => Object.entries(c).filter(([, v]) => v).map(([k, v]) => `${ENUMS.resources[k as ResourceId]} +${v}`).join('　') || '没有产出';

const pct = (v: number): string => `${v > 0 ? '+' : ''}${Math.round(v * 100)}%`;
const EFFECT: Record<keyof AffixEffect, (v: number) => string> = {
  atkPct: (v) => `攻击 ${pct(v)}`, intervalPct: (v) => `攻击间隔 ${pct(v)}`, penAdd: (v) => `破甲 +${v}`, maxHpPct: (v) => `生命 ${pct(v)}`,
  speedPct: (v) => `移动速度 ${pct(v)}`, rangePct: (v) => `攻击距离 ${pct(v)}`, moraleAdd: (v) => `初始士气 +${v}`,
};
export const affixText = (id: Item['affixes'][number]): string =>
  `${AFFIXES[id].name}（${Object.entries(AFFIXES[id].effect).map(([k, v]) => EFFECT[k as keyof AffixEffect](v as number)).join('、')}）`;

const MECHANIC: Record<string, string> = {
  minghong: `每击杀一名敌人，回复自身最大生命的 ${Math.round(K['unique.minghong_heal_pct'] * 100)}%`,
  wuhao: `每次射中敌人，目标士气 ${K['unique.wuhao_morale']}`,
};
export const itemBase = (i: Item): string =>
  (i.uniqueId ? UNIQUES[i.uniqueId].name : i.kind === 'weapon' ? WEAPONS[i.weaponType!].name : ARMORS[i.armorType!].tiers[i.tier].name);
/** 物品名，颜色是阶位 */
export const itemHtml = (i: Item): string =>
  `<span class="item t${i.tier}">${i.uniqueId ? `【${itemBase(i)}】` : i.kind === 'weapon' ? `${TIERS[i.tier].name}${itemBase(i)}` : itemBase(i)}</span>`;
export const itemSub = (i: Item): string => {
  if (i.kind === 'armor') return `${ARMORS[i.armorType!].name}・${i.tier} 阶・护甲 ${ARMORS[i.armorType!].tiers[i.tier].armor}`;
  const w = WEAPONS[i.weaponType!];
  const parts = [`${className(w.class)}${i.uniqueId ? `・${w.name}` : ''}`, `${i.tier} 阶`, ...i.affixes.map(affixText)];
  const u = i.uniqueId ? UNIQUES[i.uniqueId] : null;
  if (u?.mechanic) parts.push(`【${u.mechanic.name}】${MECHANIC[u.id]}`);
  return parts.join('・');
};

export const weaponHtml = (state: GameState, s: Soldier): string => (s.weaponId === null ? '<span class="item none">农锄</span>' : itemHtml(state.items[s.weaponId]));
export const armorHtml = (state: GameState, s: Soldier): string => (s.armorId === null ? '<span class="item none">无甲</span>' : itemHtml(state.items[s.armorId]));
export const unitClassOf = (state: GameState, s: Soldier): UnitClass => WEAPONS[weaponTypeOf(state, s)].class;
export const realmName = (r: number): string => realmDef(r).name;
export const rankName = (r: number): string => rankDef(r).name;
export const injuryHtml = (n: number): string => (n ? `<span class="hurt${n}">${ENUMS.injuries[String(n) as '1']}</span>` : '正常');

/** 敌军一行：子类·阶·甲·境界 */
const foeRow = (r: Omit<TemplateRow, 'count'>): string =>
  [WEAPONS[r.weapon].name, r.tier ? `${r.tier} 阶` : '', ARMORS[r.armor].tiers[r.armorTier].name, realmName(r.realm)].filter(Boolean).join('・');
export function enemyHtml(templateId: string, turn: number): string {
  const t = TEMPLATES[templateId];
  const extra = growth(turn);
  const rows = t.rows.map((r, i) => `<li>${foeRow(r)} <b>×${r.count + (i === 0 ? extra : 0)}</b>${i === 0 && extra ? `<small>其中 ${extra} 人是后来增援的</small>` : ''}</li>`).join('');
  const lore = (TEXTS.leaders as Record<string, string>)[templateId];
  const named = t.named ? `<li class="named">首领 ${t.named.name}（${foeRow(t.named)}）${lore ? `<small>${esc(lore)}</small>` : ''}</li>` : '';
  return `<ul class="foes">${rows}${named}</ul>`;
}
export const enemyTotal = (templateId: string, turn: number): number => TEMPLATES[templateId].total + growth(turn);

export const figureOf = (state: GameState, s: Soldier): import('../view/kit').FigureSpec => ({
  weapon: weaponTypeOf(state, s), tier: s.weaponId === null ? 0 : state.items[s.weaponId].tier,
  armor: armorTypeOf(state, s), armorTier: s.armorId === null ? 0 : state.items[s.armorId].tier, faction: 'player',
});
