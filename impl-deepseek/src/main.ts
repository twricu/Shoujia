import './style.css';
import {
  C,
  armorsTable,
  enums,
  enemyTemplatesTable,
  ranksTable,
  realmsTable,
  weaponsTable,
} from './data/tables';
import { BattleView } from './view/battleView';
import { buildBattleFromSetup } from './core/combat/setup';
import { moraleState } from './core/combat/morale';
import type { Battle, BattleInput } from './core/combat/battle';
import type {
  Affinity,
  ArmorType,
  BattleSide,
  ControlMode,
  Item,
  MoraleState,
  Soldier,
  WeaponType,
} from './core/types';

function $<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`缺少元素 #${id}`);
  return el as T;
}

const setupScreen = $<HTMLElement>('setup-screen');
const battleScreen = $<HTMLElement>('battle-screen');
const viewport = $<HTMLElement>('viewport');

// ---------------------------------------------------------------- 我方阵容

interface LineupRow {
  id: number;
  name: string;
  weapon: WeaponType;
  tier: number;
  armor: ArmorType;
  armorTier: number;
  realm: number;
  rank: number;
  affinity: Affinity;
  injury: number;
  fatigue: number;
}

let nextRowId = 1;
let rows: LineupRow[] = [];

const WEAPON_ORDER: WeaponType[] = ['fist', 'ring_sword', 'spear', 'ji', 'bow', 'crossbow', 'lance'];
const AFFINITIES: Affinity[] = ['blade', 'polearm', 'archer', 'cavalry'];

const WEAPON_OPTIONS = WEAPON_ORDER.map((t) => ({
  value: t,
  label: t === 'fist' ? '无武器（农锄）' : weaponsTable.types[t].name,
}));

interface PresetRow {
  weapon: WeaponType;
  tier: number;
  armor: ArmorType;
  armorTier: number;
  realm: number;
  rank: number;
  affinity: Affinity;
}

function pr(
  weapon: WeaponType,
  tier: number,
  affinity: Affinity,
  armor: ArmorType = 'none',
  armorTier = 0,
  realm = 1,
  rank = 1,
): PresetRow {
  return { weapon, tier, armor, armorTier, realm, rank, affinity };
}

const PRESETS: { label: string; rows: PresetRow[] }[] = [
  {
    label: '10 刀卒',
    rows: Array.from({ length: 10 }, () => pr('ring_sword', 1, 'blade')),
  },
  {
    label: '10 戟士（战戟）',
    rows: Array.from({ length: 10 }, () => pr('ji', 1, 'polearm')),
  },
  {
    label: '10 戟士（长矛）',
    rows: Array.from({ length: 10 }, () => pr('spear', 1, 'polearm')),
  },
  {
    label: '10 弓手',
    rows: Array.from({ length: 10 }, () => pr('bow', 1, 'archer')),
  },
  {
    label: '10 游骑',
    rows: Array.from({ length: 10 }, () => pr('lance', 1, 'cavalry')),
  },
  {
    label: '10 乡丁',
    rows: Array.from({ length: 10 }, () => pr('fist', 0, 'blade')),
  },
  {
    label: '混合 10 人（2 阶）',
    rows: [
      ...Array.from({ length: 5 }, () => pr('ring_sword', 2, 'blade', 'light', 1, 2)),
      ...Array.from({ length: 2 }, () => pr('ji', 2, 'polearm', 'light', 1, 2)),
      ...Array.from({ length: 2 }, () => pr('bow', 2, 'archer', 'light', 1, 2)),
      pr('lance', 2, 'cavalry', 'light', 1, 2),
    ],
  },
];

const lineupBody = $<HTMLTableSectionElement>('lineup-body');
const lineupPresets = $<HTMLDivElement>('lineup-presets');
const lineupCount = $<HTMLSpanElement>('lineup-count');
const enemyTemplateSelect = $<HTMLSelectElement>('enemy-template');
const enemyPreview = $<HTMLDivElement>('enemy-preview');
const possessedSelect = $<HTMLSelectElement>('possessed-select');
const enemyExtraInput = $<HTMLInputElement>('enemy-extra');
const hungryInput = $<HTMLInputElement>('hungry');
const battleSummary = $<HTMLDivElement>('battle-summary');
const startButton = $<HTMLButtonElement>('start-battle');

function getRadioValue(name: string): string {
  const el = document.querySelector(`input[name="${name}"]:checked`) as HTMLInputElement | null;
  return el ? el.value : '';
}

function currentPlayerSide(): BattleSide {
  return getRadioValue('playerSide') === 'defender' ? 'defender' : 'attacker';
}

function currentControlMode(): ControlMode {
  return getRadioValue('controlMode') === 'command' ? 'command' : 'possess';
}

function applyPreset(preset: { rows: PresetRow[] }): void {
  rows = preset.rows.map((r, i) => ({
    id: nextRowId++,
    name: `兵${i + 1}`,
    weapon: r.weapon,
    tier: r.tier,
    armor: r.armor,
    armorTier: r.armorTier,
    realm: r.realm,
    rank: r.rank,
    affinity: r.affinity,
    injury: 0,
    fatigue: 0,
  }));
  renderLineup();
  renderPossessedOptions();
  updateSummary();
}

function makeSelect(
  options: { value: string; label: string }[],
  value: string,
  onChange: (v: string) => void,
  opts: { disabled?: boolean; title?: string } = {},
): HTMLSelectElement {
  const sel = document.createElement('select');
  for (const o of options) {
    const op = document.createElement('option');
    op.value = o.value;
    op.textContent = o.label;
    sel.appendChild(op);
  }
  sel.value = value;
  if (opts.disabled) {
    sel.disabled = true;
    if (opts.title) sel.title = opts.title;
  }
  sel.addEventListener('change', () => onChange(sel.value));
  return sel;
}

function tierOptionsFor(weapon: WeaponType): { value: string; label: string }[] {
  if (weapon === 'fist') return [{ value: '0', label: '—' }];
  return [1, 2, 3].map((t) => ({ value: String(t), label: `${t} ${weaponsTable.tiers[String(t)].name}` }));
}

function armorTierOptionsFor(armor: ArmorType): { value: string; label: string }[] {
  if (armor === 'none') return [{ value: '0', label: '—' }];
  const tiers = armorsTable.types[armor].tiers;
  return [1, 2, 3].map((t) => ({ value: String(t), label: tiers[String(t)]?.name ?? String(t) }));
}

function renderLineup(): void {
  lineupBody.innerHTML = '';
  rows.forEach((row, i) => {
    const tr = document.createElement('tr');

    const tdIdx = document.createElement('td');
    tdIdx.className = 'idx';
    tdIdx.textContent = String(i + 1);
    tr.appendChild(tdIdx);

    const tdWeapon = document.createElement('td');
    tdWeapon.appendChild(
      makeSelect(WEAPON_OPTIONS, row.weapon, (v) => {
        row.weapon = v as WeaponType;
        if (v === 'fist') row.tier = 0;
        else if (row.tier < 1) row.tier = 1;
        renderLineup();
        renderPossessedOptions();
        updateSummary();
      }),
    );
    tr.appendChild(tdWeapon);

    const tdTier = document.createElement('td');
    tdTier.appendChild(
      makeSelect(
        tierOptionsFor(row.weapon),
        String(row.tier),
        (v) => {
          row.tier = Number(v);
          updateSummary();
        },
        { disabled: row.weapon === 'fist', title: row.weapon === 'fist' ? '农锄不是物品，没有阶位' : undefined },
      ),
    );
    tr.appendChild(tdTier);

    const tdArmor = document.createElement('td');
    tdArmor.appendChild(
      makeSelect(
        ['none', 'light', 'heavy'].map((a) => ({ value: a, label: armorsTable.types[a].name })),
        row.armor,
        (v) => {
          row.armor = v as ArmorType;
          if (v === 'none') row.armorTier = 0;
          else if (row.armorTier < 1) row.armorTier = 1;
          renderLineup();
          updateSummary();
        },
      ),
    );
    tr.appendChild(tdArmor);

    const tdArmorTier = document.createElement('td');
    tdArmorTier.appendChild(
      makeSelect(
        armorTierOptionsFor(row.armor),
        String(row.armorTier),
        (v) => {
          row.armorTier = Number(v);
          updateSummary();
        },
        { disabled: row.armor === 'none', title: row.armor === 'none' ? '无甲没有阶位' : undefined },
      ),
    );
    tr.appendChild(tdArmorTier);

    const tdRealm = document.createElement('td');
    tdRealm.appendChild(
      makeSelect(
        realmsTable.realms.map((r) => ({ value: String(r.realm), label: `${r.realm} ${r.name}` })),
        String(row.realm),
        (v) => {
          row.realm = Number(v);
          updateSummary();
        },
      ),
    );
    tr.appendChild(tdRealm);

    const tdRank = document.createElement('td');
    tdRank.appendChild(
      makeSelect(
        ranksTable.ranks.map((r) => ({ value: String(r.rank), label: `${r.rank} ${r.name}` })),
        String(row.rank),
        (v) => {
          row.rank = Number(v);
          updateSummary();
        },
      ),
    );
    tr.appendChild(tdRank);

    const tdAffinity = document.createElement('td');
    tdAffinity.appendChild(
      makeSelect(
        AFFINITIES.map((a) => ({ value: a, label: enums.unitClasses[a].name })),
        row.affinity,
        (v) => {
          row.affinity = v as Affinity;
          updateSummary();
        },
      ),
    );
    tr.appendChild(tdAffinity);

    const tdInjury = document.createElement('td');
    tdInjury.appendChild(
      makeSelect(
        [0, 1, 2, 3].map((v) => ({ value: String(v), label: `${v} ${enums.injuries[String(v)]}` })),
        String(row.injury),
        (v) => {
          row.injury = Number(v);
          updateSummary();
        },
      ),
    );
    tr.appendChild(tdInjury);

    const tdFatigue = document.createElement('td');
    tdFatigue.appendChild(
      makeSelect(
        [0, 1, 2, 3].map((v) => ({
          value: String(v),
          label: v === 0 ? '0 正常' : v === 3 ? '3（上限）' : String(v),
        })),
        String(row.fatigue),
        (v) => {
          row.fatigue = Number(v);
          updateSummary();
        },
      ),
    );
    tr.appendChild(tdFatigue);

    const tdDel = document.createElement('td');
    const delBtn = document.createElement('button');
    delBtn.className = 'row-del';
    delBtn.textContent = '删除';
    delBtn.type = 'button';
    delBtn.addEventListener('click', () => {
      rows = rows.filter((r) => r.id !== row.id);
      renderLineup();
      renderPossessedOptions();
      updateSummary();
    });
    tdDel.appendChild(delBtn);
    tr.appendChild(tdDel);

    lineupBody.appendChild(tr);
  });

  lineupCount.textContent = `共 ${rows.length} 人（属性默认五维 50；出身流民；无特质；相性与武器兵种一致时攻击力 +15%）`;
  updatePossessedDisabled();
}

function renderPresets(): void {
  lineupPresets.innerHTML = '';
  for (const preset of PRESETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'preset-btn';
    btn.textContent = preset.label;
    btn.addEventListener('click', () => applyPreset(preset));
    lineupPresets.appendChild(btn);
  }
}

function enemyTotalCount(templateId: string, extra: number): number {
  const t = enemyTemplatesTable.templates[templateId];
  if (!t) return 0;
  return t.total + Math.max(0, extra);
}

function renderEnemyTemplates(): void {
  enemyTemplateSelect.innerHTML = '';
  for (const [id, t] of Object.entries(enemyTemplatesTable.templates)) {
    const op = document.createElement('option');
    op.value = id;
    op.textContent = `${id}（${t.total} 人${t.named ? ` · 首领 ${t.named.name}` : ''}）`;
    enemyTemplateSelect.appendChild(op);
  }
  if (enemyTemplatesTable.templates['G_S2_A']) enemyTemplateSelect.value = 'G_S2_A';
  else enemyTemplateSelect.value = Object.keys(enemyTemplatesTable.templates)[0] ?? '';
}

function describeEnemyRow(row: { weapon: string; tier: number | null; armor: string; armorTier: number; realm: number; count: number }): string {
  const wName = weaponsTable.types[row.weapon]?.name ?? row.weapon;
  const tierTxt = row.weapon === 'fist' || row.tier === null ? '无阶' : `${row.tier}阶`;
  const aName = armorsTable.types[row.armor]?.name ?? row.armor;
  const aTxt = row.armor === 'none' ? '' : `${row.armorTier}阶`;
  const rName = realmsTable.realms.find((r) => r.realm === row.realm)?.name ?? `境界${row.realm}`;
  return `${wName}·${tierTxt}·${aName}${aTxt}·${rName} ×${row.count}`;
}

function renderEnemyPreview(): void {
  const id = enemyTemplateSelect.value;
  const t = enemyTemplatesTable.templates[id];
  if (!t) {
    enemyPreview.textContent = '未知模板';
    return;
  }
  const extra = Math.max(0, Math.min(Math.floor(C('enemy.growth_cap')), Math.floor(Number(enemyExtraInput.value) || 0)));
  const parts: string[] = [];
  for (const row of t.rows) parts.push(describeEnemyRow(row));
  const lines: string[] = [];
  lines.push(`<b>模板构成：</b>${parts.join('、')}`);
  if (extra > 0 && t.rows.length > 0) {
    lines.push(`<b>增长：</b>${describeEnemyRow({ ...t.rows[0], count: extra })}`);
  }
  if (t.named) {
    const n = t.named;
    const wName = weaponsTable.types[n.weapon]?.name ?? n.weapon;
    const aName = armorsTable.types[n.armor]?.name ?? n.armor;
    const rName = realmsTable.realms.find((r) => r.realm === n.realm)?.name ?? `境界${n.realm}`;
    lines.push(
      `<span class="named">具名首领：${n.name}（${wName}·${n.tier}阶·${aName}${n.armor === 'none' ? '' : n.armorTier + '阶'}·${rName}）</span>`,
    );
  }
  lines.push(`<b>开战人数：</b>${enemyTotalCount(id, extra)} 人（模板 ${t.total} 人${extra > 0 ? ` + 增长 ${extra} 人` : ''}）`);
  enemyPreview.innerHTML = lines.join('<br/>');
}

function renderPossessedOptions(): void {
  const prev = possessedSelect.value;
  possessedSelect.innerHTML = '';
  rows.forEach((row, i) => {
    const op = document.createElement('option');
    op.value = `S${i + 1}`;
    const wName = row.weapon === 'fist' ? '乡丁' : weaponsTable.types[row.weapon].name;
    op.textContent = `#${i + 1} 兵${i + 1}（${wName}）`;
    possessedSelect.appendChild(op);
  });
  if ([...possessedSelect.options].some((o) => o.value === prev)) {
    possessedSelect.value = prev;
  } else if (possessedSelect.options.length > 0) {
    possessedSelect.selectedIndex = 0;
  }
  updatePossessedDisabled();
}

function updatePossessedDisabled(): void {
  const disable = currentControlMode() !== 'possess' || rows.length === 0;
  possessedSelect.disabled = disable;
  possessedSelect.title = disable ? '只指挥模式不下场，不能选附身士兵' : '';
}

function updateSummary(): void {
  const templateId = enemyTemplateSelect.value;
  const template = enemyTemplatesTable.templates[templateId];
  const extraRaw = Math.floor(Number(enemyExtraInput.value) || 0);
  const extra = Math.max(0, Math.min(Math.floor(C('enemy.growth_cap')), extraRaw));
  const enemyCount = template ? template.total + extra : 0;
  const sideTxt = currentPlayerSide() === 'attacker' ? '进攻方（左）' : '防守方（右）';
  const mode = currentControlMode();
  let modeTxt: string;
  if (mode === 'possess') {
    const idx = rows.findIndex((_, i) => `S${i + 1}` === possessedSelect.value);
    const possessedTxt = idx >= 0 ? `#${idx + 1} 兵${idx + 1}` : '未选择';
    modeTxt = `亲自操控（附身 ${possessedTxt}；其余单位跟随）`;
  } else {
    modeTxt = '只指挥（全体坚守布阵位置）';
  }
  battleSummary.innerHTML =
    `我方 <b>${rows.length}</b> 人 · 敌方 <b>${enemyCount}</b> 人<br/>` +
    `位置：${sideTxt} · 操控：${modeTxt}` +
    `${hungryInput.checked ? '<br/>本回合缺粮：我方初始士气 −15' : ''}`;
  startButton.disabled = rows.length === 0;
}

// 初始化设置界面
renderPresets();
renderEnemyTemplates();
renderLineup();
renderEnemyPreview();
renderPossessedOptions();
applyPreset(PRESETS[PRESETS.length - 1]); // 默认：混合 10 人（2 阶）

enemyTemplateSelect.addEventListener('change', () => {
  renderEnemyPreview();
  updateSummary();
});
enemyExtraInput.addEventListener('input', () => {
  renderEnemyPreview();
  updateSummary();
});
hungryInput.addEventListener('change', updateSummary);
possessedSelect.addEventListener('change', updateSummary);
document.querySelectorAll('input[name="playerSide"]').forEach((el) => el.addEventListener('change', updateSummary));
document.querySelectorAll('input[name="controlMode"]').forEach((el) =>
  el.addEventListener('change', () => {
    updatePossessedDisabled();
    updateSummary();
  }),
);

$<HTMLButtonElement>('add-unit').addEventListener('click', () => {
  rows.push({
    id: nextRowId++,
    name: `兵${rows.length + 1}`,
    weapon: 'ring_sword',
    tier: 1,
    armor: 'none',
    armorTier: 0,
    realm: 1,
    rank: 1,
    affinity: 'blade',
    injury: 0,
    fatigue: 0,
  });
  renderLineup();
  renderPossessedOptions();
  updateSummary();
});

// ---------------------------------------------------------------- 战斗界面

const MORALE_COLORS: Record<MoraleState, string> = {
  high: '#fbbf24',
  normal: '#ffffff',
  shaken: '#fb923c',
  routed: '#9ca3af',
};

const SELECT_ITEMS: { key: '0' | '1' | '2' | '3' | '4'; label: string }[] = [
  { key: '0', label: '0 全军' },
  { key: '1', label: '1 刀卒' },
  { key: '2', label: '2 戟士' },
  { key: '3', label: '3 弓手' },
  { key: '4', label: '4 游骑' },
];

interface BattleSession {
  battle: Battle;
  view: BattleView;
  rafId: number;
  lastTs: number;
  accum: number;
  intervalMs: number;
  pending: {
    selectKey: string | null;
    pauseToggle: boolean;
    orders: { x: number; y: number }[];
    retreat: boolean;
  };
  keys: Set<string>;
  attackHeld: boolean;
  pointerInside: boolean;
  pointerClient: { x: number; y: number } | null;
  prevPositions: Map<number, { x: number; y: number }> | null;
  cleanup: (() => void)[];
  resultShown: boolean;
  retreatModalOpen: boolean;
}

let session: BattleSession | null = null;

const hudTitle = $<HTMLDivElement>('hud-title');
const hudMode = $<HTMLSpanElement>('hud-mode');
const hudTimer = $<HTMLSpanElement>('hud-timer');
const hudPause = $<HTMLSpanElement>('hud-pause');
const hudSelected = $<HTMLSpanElement>('hud-selected');
const hudSelectBar = $<HTMLDivElement>('hud-select-bar');
const possessedPanel = $<HTMLDivElement>('possessed-panel');
const possessedTitle = $<HTMLDivElement>('possessed-title');
const possessedHpText = $<HTMLSpanElement>('possessed-hp-text');
const possessedHpFill = $<HTMLDivElement>('possessed-hp-fill');
const possessedMoraleText = $<HTMLSpanElement>('possessed-morale-text');
const possessedMoraleFill = $<HTMLDivElement>('possessed-morale-fill');
const retreatBtn = $<HTMLButtonElement>('retreat-btn');
const retreatModal = $<HTMLDivElement>('retreat-modal');
const retreatCancelBtn = $<HTMLButtonElement>('retreat-cancel');
const retreatConfirmBtn = $<HTMLButtonElement>('retreat-confirm');
const resultOverlay = $<HTMLDivElement>('result-overlay');
const resultTitle = $<HTMLHeadingElement>('result-title');
const resultDetail = $<HTMLDivElement>('result-detail');
const resultContinueBtn = $<HTMLButtonElement>('result-continue');

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function buildSelectBar(): void {
  hudSelectBar.innerHTML = '';
  for (const item of SELECT_ITEMS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.key = item.key;
    btn.textContent = item.label;
    btn.addEventListener('click', () => {
      if (!session || session.battle.finished) return;
      session.pending.selectKey = item.key;
      btn.blur();
    });
    hudSelectBar.appendChild(btn);
  }
}

function updateSelectBarActive(battle: Battle): void {
  hudSelectBar.querySelectorAll('button').forEach((btn) => {
    btn.classList.toggle('active', (btn as HTMLButtonElement).dataset.key === battle.selectedKey);
  });
}

function updateHud(s: BattleSession): void {
  const b = s.battle;
  hudTimer.textContent = `${formatTime(b.elapsedSec)} / ${formatTime(C('battle.time_limit'))}`;
  hudPause.hidden = !b.paused;
  const modeName = enums.controlModes[b.controlMode];
  hudMode.textContent =
    b.controlMode === 'possess' ? `操控：${modeName}（WASD 移动 / 左键攻击 / 空格暂停）` : `操控：${modeName}（点选兵种后右键下令 / 空格暂停）`;
  const selItem = SELECT_ITEMS.find((x) => x.key === b.selectedKey);
  hudSelected.textContent = selItem ? selItem.label : b.selectedKey;
  updateSelectBarActive(b);
  retreatBtn.disabled = b.finished || s.retreatModalOpen;

  const pu = b.getPossessedUnit();
  if (pu && pu.state === 'active') {
    possessedPanel.hidden = false;
    possessedTitle.textContent = `附身：${pu.name ?? '士兵'}（${enums.unitClasses[pu.unitClass].name}）`;
    const hpPct = Math.max(0, Math.min(1, pu.hp / pu.maxHp)) * 100;
    possessedHpFill.style.width = `${hpPct.toFixed(1)}%`;
    possessedHpText.textContent = `${Math.ceil(pu.hp)} / ${Math.ceil(pu.maxHp)}`;
    const ms = moraleState(pu);
    const mColor = MORALE_COLORS[ms];
    possessedMoraleFill.style.width = `${Math.max(0, Math.min(100, pu.morale)).toFixed(1)}%`;
    possessedMoraleFill.style.background = mColor;
    possessedMoraleText.textContent = `${Math.floor(pu.morale)}（${enums.moraleStates[ms]}）`;
  } else {
    possessedPanel.hidden = true;
  }
}

function collectInput(s: BattleSession): BattleInput {
  const input: BattleInput = {};
  const p = s.pending;
  if (p.selectKey !== null) {
    input.selectKey = p.selectKey;
    p.selectKey = null;
  }
  if (p.pauseToggle) {
    input.pauseToggle = true;
    p.pauseToggle = false;
  }
  if (p.orders.length > 0) {
    const order = p.orders.shift();
    if (order) input.rightClick = order;
  }
  if (p.retreat) {
    input.retreat = true;
    p.retreat = false;
  }
  const b = s.battle;
  if (!b.paused && !b.finished) {
    const mx = (s.keys.has('d') ? 1 : 0) - (s.keys.has('a') ? 1 : 0);
    const my = (s.keys.has('w') ? 1 : 0) - (s.keys.has('s') ? 1 : 0);
    if (mx !== 0 || my !== 0) input.move = { x: mx, y: my };
    if (s.pointerInside && s.pointerClient) {
      const w = s.view.screenToWorld(s.pointerClient.x, s.pointerClient.y);
      if (w) input.aim = w;
    }
    if (s.attackHeld) input.attack = true;
  }
  return input;
}

function showResult(s: BattleSession): void {
  const b = s.battle;
  const r = b.result;
  if (!r) return;
  if (s.rafId) {
    cancelAnimationFrame(s.rafId);
    s.rafId = 0;
  }
  const playerWon =
    (b.playerSide === 'attacker' && r.outcome === 'attacker_win') ||
    (b.playerSide === 'defender' && r.outcome === 'defender_win');
  let title: string;
  if (r.outcome === 'player_retreat') title = '撤退';
  else title = playerWon ? '胜利' : '战败';
  resultTitle.textContent = `战斗结束：${title}`;
  const units = r.playerUnits;
  const alive = units.filter((u) => u.final === 'alive').length;
  const downed = units.filter((u) => u.final === 'downed').length;
  const fled = units.filter((u) => u.final === 'fled').length;
  const kills = units.reduce((a, u) => a + u.kills, 0);
  const namedKills = units.reduce((a, u) => a + u.namedKills, 0);
  const rowsHtml = [
    `<div class="stat-row"><span>结果</span><span class="${playerWon ? 'win' : 'lose'}">${title}</span></div>`,
    `<div class="stat-row"><span>用时</span><span>${r.durationSec.toFixed(1)} 秒</span></div>`,
    `<div class="stat-row"><span>开战人数</span><span>我方 ${r.initialCounts.player} / 敌方 ${r.initialCounts.enemy}</span></div>`,
    `<div class="stat-row"><span>我方士兵</span><span>存活 ${alive} · 倒地 ${downed} · 脱离 ${fled}</span></div>`,
    `<div class="stat-row"><span>我方击杀</span><span>${kills}（具名 ${namedKills}）</span></div>`,
    `<div class="stat-row"><span>敌方倒地</span><span>${r.enemyDowned.length} 人</span></div>`,
  ].join('');
  resultDetail.innerHTML = rowsHtml;
  resultOverlay.hidden = false;
  possReset();
}

function possReset(): void {
  possessedPanel.hidden = true;
}

function closeRetreatModal(s: BattleSession): void {
  s.retreatModalOpen = false;
  retreatModal.hidden = true;
  s.keys.clear();
  s.attackHeld = false;
}

function openRetreatModal(s: BattleSession): void {
  if (s.battle.finished) return;
  s.retreatModalOpen = true;
  retreatModal.hidden = false;
  s.keys.clear();
  s.attackHeld = false;
}

function exitBattle(): void {
  const s = session;
  if (!s) return;
  if (s.rafId) cancelAnimationFrame(s.rafId);
  for (const off of s.cleanup) off();
  s.view.dispose();
  session = null;
  resultOverlay.hidden = true;
  retreatModal.hidden = true;
  battleScreen.hidden = true;
  viewport.innerHTML = '';
  setupScreen.hidden = false;
  updateSummary();
}

function enterBattle(battle: Battle, info: { playerCount: number; enemyCount: number }): void {
  setupScreen.hidden = true;
  battleScreen.hidden = false;
  resultOverlay.hidden = true;
  retreatModal.hidden = true;
  const view = new BattleView(viewport, battle);
  view.resize();
  hudTitle.textContent = `测试战斗 · 我方 ${info.playerCount} 人 vs 敌军 ${info.enemyCount} 人`;
  buildSelectBar();

  const intervalMs = 1000 / C('battle.tick_hz');
  const s: BattleSession = {
    battle,
    view,
    rafId: 0,
    lastTs: 0,
    accum: 0,
    intervalMs,
    pending: { selectKey: null, pauseToggle: false, orders: [], retreat: false },
    keys: new Set(),
    attackHeld: false,
    pointerInside: false,
    pointerClient: null,
    prevPositions: null,
    cleanup: [],
    resultShown: false,
    retreatModalOpen: false,
  };
  session = s;

  const onKeyDown = (e: KeyboardEvent) => {
    if (session !== s || battle.finished) return;
    if (s.retreatModalOpen) {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeRetreatModal(s);
      }
      return;
    }
    if (e.code === 'Space' || e.key === ' ') {
      e.preventDefault();
      if (!e.repeat) s.pending.pauseToggle = true;
      return;
    }
    if (e.key >= '0' && e.key <= '4') {
      s.pending.selectKey = e.key;
      return;
    }
    const k = e.key.toLowerCase();
    if (k === 'w' || k === 'a' || k === 's' || k === 'd') {
      e.preventDefault();
      s.keys.add(k);
    }
  };
  const onKeyUp = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    if (k === 'w' || k === 'a' || k === 's' || k === 'd') s.keys.delete(k);
  };
  const onBlur = () => {
    s.keys.clear();
    s.attackHeld = false;
  };
  const canvas = view.canvas;
  const onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
    if (session !== s || battle.finished || s.retreatModalOpen) return;
    const world = view.screenToWorld(e.clientX, e.clientY);
    if (world) s.pending.orders.push(world);
  };
  const onCanvasMouseDown = (e: MouseEvent) => {
    if (session !== s || battle.finished || s.retreatModalOpen) return;
    if (e.button === 0) {
      s.attackHeld = true;
      e.preventDefault();
    }
  };
  const onCanvasMouseMove = (e: MouseEvent) => {
    s.pointerInside = true;
    s.pointerClient = { x: e.clientX, y: e.clientY };
  };
  const onCanvasMouseLeave = () => {
    s.pointerInside = false;
  };
  const onWindowMouseUp = (e: MouseEvent) => {
    if (e.button === 0) s.attackHeld = false;
  };
  const onWindowResize = () => view.resize();

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('contextmenu', onContextMenu);
  canvas.addEventListener('mousedown', onCanvasMouseDown);
  canvas.addEventListener('mousemove', onCanvasMouseMove);
  canvas.addEventListener('mouseleave', onCanvasMouseLeave);
  window.addEventListener('mouseup', onWindowMouseUp);
  window.addEventListener('resize', onWindowResize);
  s.cleanup.push(() => {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
    canvas.removeEventListener('contextmenu', onContextMenu);
    canvas.removeEventListener('mousedown', onCanvasMouseDown);
    canvas.removeEventListener('mousemove', onCanvasMouseMove);
    canvas.removeEventListener('mouseleave', onCanvasMouseLeave);
    window.removeEventListener('mouseup', onWindowMouseUp);
    window.removeEventListener('resize', onWindowResize);
  });

  const frame = (ts: number) => {
    if (session !== s) return;
    s.rafId = requestAnimationFrame(frame);
    if (s.lastTs === 0) s.lastTs = ts;
    const delta = Math.min(Math.max(0, ts - s.lastTs), 250);
    s.lastTs = ts;

    if (!s.retreatModalOpen) {
      s.accum += delta;
      let steps = 0;
      while (s.accum >= s.intervalMs && steps < 5 && !battle.finished) {
        const input = collectInput(s);
        const prev = new Map<number, { x: number; y: number }>();
        for (const u of battle.units) prev.set(u.unitId, { x: u.pos.x, y: u.pos.y });
        battle.step(input);
        s.prevPositions = prev;
        s.accum -= s.intervalMs;
        steps += 1;
        for (const ev of battle.drainEvents()) {
          if (ev.type === 'hit') view.onHit(ev);
        }
      }
      if ((steps === 0 || steps >= 5) && s.accum > s.intervalMs) s.accum = s.intervalMs;
    } else {
      s.accum = 0;
    }

    if (battle.finished && !s.resultShown) {
      s.resultShown = true;
      updateHud(s);
      showResult(s);
      return;
    }

    const alpha = battle.finished || battle.paused || s.retreatModalOpen ? 1 : Math.max(0, Math.min(1, s.accum / s.intervalMs));
    view.update(battle, alpha, s.prevPositions, delta / 1000);
    updateHud(s);
  };
  s.rafId = requestAnimationFrame(frame);
  updateHud(s);

}

// 弹窗与撤退按钮
retreatBtn.addEventListener('click', () => {
  if (!session) return;
  openRetreatModal(session);
  retreatBtn.blur();
});
retreatCancelBtn.addEventListener('click', () => {
  if (session) closeRetreatModal(session);
});
retreatConfirmBtn.addEventListener('click', () => {
  if (!session) return;
  session.pending.retreat = true;
  closeRetreatModal(session);
});
resultContinueBtn.addEventListener('click', () => {
  exitBattle();
});

// 开战
startButton.addEventListener('click', () => {
  if (rows.length === 0) return;
  const playerSide = currentPlayerSide();
  const controlMode = currentControlMode();
  const enemyTemplateId = enemyTemplateSelect.value;
  const template = enemyTemplatesTable.templates[enemyTemplateId];
  if (!template) return;
  const extra = Math.max(0, Math.min(Math.floor(C('enemy.growth_cap')), Math.floor(Number(enemyExtraInput.value) || 0)));
  const hungry = hungryInput.checked;

  const roster: Soldier[] = [];
  const items: Record<string, Item> = {};
  rows.forEach((row, i) => {
    const sid = `S${i + 1}`;
    let weaponId: string | null = null;
    if (row.weapon !== 'fist') {
      weaponId = `W${i + 1}`;
      items[weaponId] = {
        id: weaponId,
        kind: 'weapon',
        weaponType: row.weapon,
        tier: Math.max(1, Math.min(3, Math.floor(row.tier))) as Item['tier'],
        affixes: [],
      };
    }
    let armorId: string | null = null;
    if (row.armor !== 'none') {
      armorId = `A${i + 1}`;
      items[armorId] = {
        id: armorId,
        kind: 'armor',
        armorType: row.armor,
        tier: Math.max(1, Math.min(3, Math.floor(row.armorTier))) as Item['tier'],
        affixes: [],
      };
    }
    roster.push({
      id: sid,
      name: `兵${i + 1}`,
      origin: 'refugee',
      affinity: row.affinity,
      base: { vitality: 50, agility: 50, courage: 50, loyalty: 50, intellect: 50 },
      potential: 5,
      traits: [],
      realm: row.realm,
      cultivation: 0,
      rank: row.rank,
      merit: 0,
      injury: row.injury as Soldier['injury'],
      fatigue: row.fatigue as Soldier['fatigue'],
      fatigueSteps: 0,
      siteId: 'S01',
      weaponId,
      armorId,
      enlistOrder: i + 1,
      stats: { battles: 0, kills: 0, namedKills: 0 },
    });
  });

  const possessedSoldierId =
    controlMode === 'possess' ? possessedSelect.value || roster[0]?.id || null : null;
  try {
    const battle = buildBattleFromSetup({
      setup: {
        siteId: 'S01',
        playerSide,
        controlMode,
        possessedSoldierId,
        playerSoldierIds: roster.map((s) => s.id),
        enemyTemplateId,
        enemyExtra: extra,
        hungry,
        militia: 0,
        militiaTier: 0,
      },
      roster,
      items,
    });
    enterBattle(battle, { playerCount: roster.length, enemyCount: template.total + extra });
  } catch (err) {
    console.error(err);
    battleSummary.textContent = `开战失败：${err instanceof Error ? err.stack ?? err.message : String(err)}`;
  }
  startButton.blur();
});

