// 生成 docs/tables/*.json。只由 Claude 维护，实现方不要运行或修改。
// 数据来源：D21、D23、D25、D40、D42。地图来自 D21 §1（与 D21 的表格由同一份草稿生成）。改文档后同步改这里，再运行：
//   node tools/gen-tables.mjs && node tools/check-tables.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'tables');
mkdirSync(OUT, { recursive: true });
const write = (name, obj) => writeFileSync(join(OUT, name), JSON.stringify(obj, null, 2) + '\n');

// ---------- enums.json（D40）----------
write('enums.json', {
  _source: 'D40',
  resources: { grain: '粮草', coin: '刀布', iron: '兵铁', wood: '木材', stone: '石材', prestige: '威望' },
  attributes: { vitality: '气血', agility: '身法', courage: '胆魄', loyalty: '忠义', intellect: '韬略' },
  siteKinds: {
    city: { name: '城邑', levelNames: { 1: '聚落', 2: '县邑', 3: '重镇' } },
    rural: { name: '乡野地块', levelNames: null },
    wonder: { name: '奇观', levelNames: null },
  },
  terrains: { plain: '平原', forest: '林地', hill: '山岭', river: '河津', pass: '荒隘' },
  buildings: {
    farm: '屯田', lumber: '伐木场', mine: '铁坑', quarry: '采石场', market: '乡市',
    barracks: '军营', forge: '锻坊', office: '市署', granary: '官仓', infirmary: '医馆', wall: '坞壁',
  },
  factions: {
    player: { name: '授甲军' },
    neutral: { name: '乡豪与游寇' },
    xianwei: { name: '临山县署' },
    warlord_a: { name: '朔风坞' },
    warlord_b: { name: '赤骁营' },
    junshou: { name: '云中郡府' },
  },
  unitClasses: {
    unarmed: { name: '乡丁', selectKey: null, deployOrder: 2 },
    blade: { name: '刀卒', selectKey: '1', deployOrder: 0 },
    polearm: { name: '戟士', selectKey: '2', deployOrder: 1 },
    archer: { name: '弓手', selectKey: '3', deployOrder: 4 },
    cavalry: { name: '游骑', selectKey: '4', deployOrder: 3 },
  },
  slots: { weapon: { name: '主武器' }, armor: { name: '甲胄' } },
  moraleStates: { high: '高昂', normal: '正常', shaken: '动摇', routed: '溃逃' },
  injuries: { 0: '正常', 1: '微伤', 2: '轻伤', 3: '重伤' },
  commands: { attack: '进攻', hold: '坚守' },
  tileKinds: { plain: '平原', forest: '林地', hill: '山岭', water: '河水', pass: '荒隘', city: '城邑格' },
});

// ---------- constants.json（D42 中所有单值键）----------
write('constants.json', {
  _source: 'D42（键名与 D42 完全一致）',
  'attr.min': 0, 'attr.max': 100,
  'hp.base': 60, 'hp.per_vitality': 0.8,
  'affinity.match_mult': 1.15,
  'speed.infantry': 3.0, 'speed.cavalry': 6.0, 'speed.agi_base': 0.8, 'speed.agi_per': 0.004,
  'interval.agi_base': 1.2, 'interval.agi_per': 0.004,
  'armor.heavy_ranged_bonus': 20, 'armor.heavy_speed_mult': 0.9, 'armor.heavy_interval_mult': 1.1, 'armor.max_reduction': 0.75,
  'injury.mult': [1.0, 0.9, 0.75, 0.6],
  'blade.shield_ranged_mult': 0.4,
  'bow.unarmored_mult': 1.3,
  'archer.melee_range': 2.0, 'archer.melee_taken_mult': 1.2,
  'cav.charge_time': 2.0, 'cav.charge_mult': 2.2, 'cav.charge_knockback': 2.0,
  'polearm.brace_mult.spear': 1.5, 'polearm.brace_mult.ji': 2.0, 'polearm.brace_cooldown': 4.0,
  'morale.init_base': 40, 'morale.init_per_courage': 0.5, 'morale.rank_bonus': 3, 'morale.hungry_penalty': -15,
  'morale.high_min': 80, 'morale.normal_min': 35,
  'morale.high_atk_mult': 1.1, 'morale.high_interval_mult': 0.9,
  'morale.shaken_atk_mult': 0.8, 'morale.shaken_taken_mult': 1.2, 'morale.shaken_speed_mult': 0.9,
  'morale.on_kill': 5,
  'morale.hp50': -10, 'morale.hp25': -15, 'morale.on_charged': -10, 'morale.on_braced': -15,
  'morale.rear_hit': -8, 'morale.rear_hit_cooldown': 3.0, 'morale.archer_melee_per_sec': -2,
  'rout.speed_mult': 1.1,
  'battle.width': 80, 'battle.height': 50, 'battle.tick_hz': 20, 'battle.time_limit': 300,
  'battle.front_half_angle': 60, 'battle.rear_half_angle': 60,
  'unit.radius.infantry': 0.4, 'unit.radius.cavalry': 0.7,
  'deploy.column_size': 8, 'deploy.spacing': 1.5, 'deploy.first_column_x': 14, 'deploy.column_gap': 2.0,
  'input.snap_radius': 1.0,
  'hold.columns': 5, 'hold.spacing': 1.5, 'hold.arrive_eps': 0.3,
  'ai.defender_aggro_radius': 15,
  'post.survive_base': 0.35, 'post.survive_per_vitality': 0.006, 'post.survive_max': 0.95, 'post.survive_heavy_mult': 0.5,
  'post.loot_weapon_chance': 0.25, 'post.loot_armor_chance': 0.15,
  'cult.base': 5, 'cult.per_kill': 2, 'cult.win_mult': 1.5, 'cult.intellect_div': 200,
  'cult.first_step': 15, 'cult.step_mult': 5,
  'merit.per_kill': 1, 'merit.named_kill': 5, 'merit.win': 1,
  'prestige.win': 3, 'prestige.outnumber': 3, 'prestige.named_kill': 5, 'prestige.outnumber_ratio': 1.5,
  'loyalty.init_base': 50, 'loyalty.init_rand': 30, 'loyalty.hungry': -5, 'loyalty.unpaid': -5,
  'loyalty.mismatch': -3, 'loyalty.mismatch_gap': 2, 'loyalty.win': 2, 'loyalty.promote': 10,
  'loyalty.leave_below': 20, 'loyalty.warn_below': 30,
  'upkeep.grain_per_soldier': 1,
  'smelt.iron_return': 0.5,
  'unique.minghong_heal_pct': 0.2, 'unique.wuhao_morale': -4,
  'enemy.attr_default': 45, 'enemy.attr_named': 60, 'enemy.growth_every': 4, 'enemy.growth_cap': 4,
  'enemy.raid_every': 6, 'enemy.raid_count_stage1': 1, 'enemy.raid_count_stage2': 1,
  'fatigue.steps_per_level': 5, 'fatigue.max': 3, 'fatigue.morale_penalty': -15, 'fatigue.atk_mult': 0.85,
  'wall.militia_per_level': 2, 'infirmary.heal_per_level': 1, 'build.demolish_refund_div': 3,
});

// ---------- weapons.json（D40 §5~6、D42 §2）----------
const W = (name, cls, atk, interval, range, pen, ranged, isItem = true) => ({ name, class: cls, atk, interval, range, pen, ranged, isItem });
write('weapons.json', {
  _source: 'D40 §5~6、D42 §2',
  types: {
    fist: W('农锄', 'unarmed', 4, 1.0, 1.0, 0, false, false),
    ring_sword: W('环首刀', 'blade', 10, 1.2, 1.2, 5, false),
    spear: W('长矛', 'polearm', 9, 1.4, 2.2, 5, false),
    ji: W('战戟', 'polearm', 12, 1.8, 2.2, 25, false),
    bow: W('战弓', 'archer', 7, 1.5, 18, 0, true),
    crossbow: W('劲弩', 'archer', 15, 3.5, 26, 35, true),
    lance: W('骑槊', 'cavalry', 9, 1.4, 1.6, 10, false),
  },
  tiers: {
    1: { name: '凡铁', color: '#E0E0E0', atkMult: 1.00, forgeable: true, unique: false },
    2: { name: '百炼', color: '#4CAF50', atkMult: 1.28, forgeable: true, unique: false },
    3: { name: '宝兵', color: '#2196F3', atkMult: 1.50, forgeable: true, unique: false },
    4: { name: '绝品', color: '#9C27B0', atkMult: 1.75, forgeable: false, unique: true },
    5: { name: '镇世', color: '#FFC107', atkMult: 2.10, forgeable: false, unique: true },
  },
});

// ---------- armors.json（D40 §7、D42 §3）----------
write('armors.json', {
  _source: 'D40 §7、D42 §3',
  types: {
    none: { name: '无甲', isItem: false, tiers: { 0: { name: '无甲', armor: 0 } } },
    light: { name: '轻甲', isItem: true, tiers: { 1: { name: '粗革轻甲', armor: 15 }, 2: { name: '犀皮轻甲', armor: 22 }, 3: { name: '细鳞轻甲', armor: 28 } } },
    heavy: { name: '重甲', isItem: true, tiers: { 1: { name: '铁片重甲', armor: 30 }, 2: { name: '百炼铁铠', armor: 40 }, 3: { name: '玄铁重铠', armor: 48 } } },
  },
});

// ---------- realms.json（D40 §9、D42 §4/§10、D23 §5）----------
// 累计阈值：从境界 n 破入 n+1 需要 first_step × step_mult^(n−1)
const realmNames = ['凡胎', '淬体', '锻骨', '凝煞', '破军', '宗师', '无双'];
const realmMult = [1.00, 1.15, 1.35, 1.60, 1.90, 2.30, 2.80];
const FIRST = 15, MULT = 5;
let acc = 0;
write('realms.json', {
  _source: 'D40 §9、D42 §4 §10、D23 §5。realm 从 1 开始；cultThreshold 为累计修为阈值；每次破境都触发天命三选一',
  realms: realmNames.map((name, i) => {
    if (i > 0) acc += FIRST * MULT ** (i - 1);
    return { realm: i + 1, name, mult: realmMult[i], cultThreshold: acc };
  }),
});

// ---------- ranks.json（D40 §10、D42 §10）----------
write('ranks.json', {
  _source: 'D40 §10、D42 §10。rank 从 1 开始；cap 为 null 表示不限人数',
  ranks: [
    { rank: 1, name: '士卒', meritReq: 0, prestigeCost: 0, cap: null, salary: 0 },
    { rank: 2, name: '伍长', meritReq: 5, prestigeCost: 3, cap: null, salary: 1 },
    { rank: 3, name: '屯长', meritReq: 15, prestigeCost: 6, cap: 3, salary: 2 },
    { rank: 4, name: '军侯', meritReq: 30, prestigeCost: 10, cap: 2, salary: 3 },
    { rank: 5, name: '校尉', meritReq: 50, prestigeCost: 15, cap: 1, salary: 5 },
    { rank: 6, name: '偏将军', meritReq: 80, prestigeCost: 25, cap: 1, salary: 8 },
    { rank: 7, name: '上将军', meritReq: 120, prestigeCost: 40, cap: 1, salary: 12 },
  ],
});

// ---------- economy.json（D42 §12）----------
// 锻造费用：c(兵铁, 刀布, 木材)
const c = (iron, coin = 0, wood = 0) => ({ iron, ...(coin ? { coin } : {}), ...(wood ? { wood } : {}) });
write('economy.json', {
  _source: 'D42 §12。cities 的 upgradeCost / upgradeTurns 是升到这一级的费用和施工回合；forge.maxTier 为 0 表示没有锻坊不能锻造',
  cities: {
    1: { slots: 2, recruitCards: 1, production: { coin: 2, wood: 1 }, upgradeCost: null, upgradeTurns: null },
    2: { slots: 3, recruitCards: 2, production: { coin: 3, wood: 1 }, upgradeCost: { wood: 20, stone: 20, grain: 20 }, upgradeTurns: 2 },
    3: { slots: 4, recruitCards: 3, production: { coin: 4, wood: 1 }, upgradeCost: { wood: 40, stone: 40, grain: 40 }, upgradeTurns: 2 },
  },
  wonderProduction: { S08: { iron: 2 }, S27: { grain: 4 } },
  stageCaps: { 1: { roster: 16, battle: 12 }, 2: { roster: 35, battle: 25 } },
  forge: {
    maxTierRule: 'max own forge level',
    weapons: {
      ring_sword: { 1: c(4), 2: c(8), 3: c(20, 30) },
      spear: { 1: c(3, 0, 1), 2: c(6, 0, 2), 3: c(16, 25, 4) },
      ji: { 1: c(5), 2: c(10), 3: c(24, 35) },
      bow: { 1: c(4, 0, 1), 2: c(8, 0, 2), 3: c(20, 30, 4) },
      crossbow: { 1: c(6, 0, 1), 2: c(12, 0, 2), 3: c(28, 40, 4) },
      lance: { 1: c(8, 6, 1), 2: c(14, 10, 2), 3: c(30, 45, 4) },
    },
    armors: {
      light: { 1: c(3), 2: c(6), 3: c(15, 20) },
      heavy: { 1: c(6), 2: c(12), 3: c(30, 40) },
    },
  },
  start: {
    turn: 1, stage: 1,
    resources: { grain: 30, coin: 20, iron: 12, wood: 10, stone: 10, prestige: 0 },
    roster: { count: 5, quality: 1, siteId: 'S01' },
    armory: [
      { kind: 'weapon', weaponType: 'ring_sword', tier: 1, count: 2 },
      { kind: 'weapon', weaponType: 'bow', tier: 1, count: 1 },
    ],
  },
});

// ---------- buildings.json（D21 §8、D42 §12）----------
const lv = (res, a, b, d) => ({ 1: { [res]: a }, 2: { [res]: b }, 3: { [res]: d } });
const B = (name, on, maxLevel, cost, more = {}) => ({ name, on, maxLevel, cost, ...more });
write('buildings.json', {
  _source: 'D21 §8、D42 §12。rural 建筑的 byTerrain 只列可建的地形；production 为每回合产出；upgradeCost 键为目标等级',
  buildings: {
    farm: B('屯田', 'rural', 3, { wood: 5 }, { byTerrain: { plain: lv('grain', 9, 15, 24), forest: lv('grain', 3, 5, 8), river: lv('grain', 7, 12, 19) } }),
    lumber: B('伐木场', 'rural', 3, { wood: 3, coin: 2 }, { byTerrain: { forest: lv('wood', 6, 9, 14), hill: lv('wood', 4, 6, 9) } }),
    mine: B('铁坑', 'rural', 3, { wood: 6, coin: 3 }, { byTerrain: { hill: lv('iron', 5, 8, 12) } }),
    quarry: B('采石场', 'rural', 3, { wood: 6, coin: 3 }, { byTerrain: { hill: lv('stone', 6, 9, 14), pass: lv('stone', 4, 6, 9) } }),
    market: B('乡市', 'rural', 3, { wood: 4, stone: 2 }, { byTerrain: { plain: lv('coin', 5, 8, 13), river: lv('coin', 8, 12, 20) } }),
    barracks: B('军营', 'city', 3, { wood: 8, stone: 4 }, { effect: 'recruitQuality' }),
    forge: B('锻坊', 'city', 3, { wood: 8, stone: 6, iron: 4 }, { production: lv('iron', 1, 2, 3), effect: 'forgeTier' }),
    office: B('市署', 'city', 3, { wood: 8, stone: 4 }, { production: lv('coin', 4, 7, 11) }),
    granary: B('官仓', 'city', 3, { wood: 8, stone: 4 }, { production: lv('grain', 4, 7, 11) }),
    infirmary: B('医馆', 'city', 2, { wood: 8, coin: 6 }, { effect: 'heal' }),
    wall: B('坞壁', 'city', 3, { wood: 4, stone: 12 }, { effect: 'militia' }),
  },
  upgradeCost: { 2: { wood: 10, stone: 10 }, 3: { wood: 25, stone: 25 } },
  buildTurns: {
    rural: { build: 1, 2: 1, 3: 2 },
    city: { build: 1, 2: 2, 3: 2 },
  },
});

// ---------- recruit.json（D42 §13、D23 §2）----------
write('recruit.json', {
  _source: 'D42 §13、D23 §2。键为资质等级 = 本城军营等级（没有军营为 0）；候选人数看城邑等级（economy.json cities.recruitCards）；区间含两端，取整数',
  byQuality: {
    0: { attrMin: 20, attrMax: 50, potential: [2, 3], traitChance: 0.1, cost: { coin: 2 } },
    1: { attrMin: 35, attrMax: 65, potential: [3, 4], traitChance: 0.5, cost: { coin: 4 } },
    2: { attrMin: 45, attrMax: 75, potential: [4, 5], traitChance: 1.0, cost: { coin: 6 } },
    3: { attrMin: 50, attrMax: 80, potential: [4, 5, 6, 7], traitChance: 1.0, cost: { coin: 8 } },
  },
});

// ---------- map.json（D21 §1、§10）----------
const S = (id, name, kind, terrain, level, owner, garrison, buildings, region, adjacent, x, y) =>
  ({ id, name, kind, terrain, level, owner, garrison, buildings, region, adjacent: adjacent.split(' '), pos: { x, y } });
const WP = (id, name, raidSpawn, region, adjacent, x, y) =>
  ({ id, name, raidSpawn, region, adjacent: adjacent.split(' '), pos: { x, y } });
const MAP = {
  _source: 'D21 §1、§10。sites 是据点，waypoints 是节点（raidSpawn 为游寇出没点）；pos 为 100×100 画布坐标，y 向上；进入第二阶段前不能进入 region 2；buildings 是初始建筑，按槽位顺序',
  sites: [
    S('S01', '临山寨', 'city', null, 1, 'player', null, [{ building: 'forge', level: 1 }], 1, 'S02 S03 W02', 6, 50),
    S('S02', '东坡原', 'rural', 'plain', null, 'player', null, [{ building: 'farm', level: 1 }], 1, 'S01 S05 W02', 12, 64),
    S('S03', '北石坡', 'rural', 'hill', null, 'neutral', null, [], 1, 'S01 S04 W02', 12, 36),
    S('S04', '北山林', 'rural', 'forest', null, 'neutral', 'G_S1_A', [], 1, 'S03 W04', 14, 16),
    S('S05', '西河渡', 'rural', 'river', null, 'neutral', 'G_S1_A', [], 1, 'S02 W01 W03', 16, 84),
    S('S06', '东岩岭', 'rural', 'hill', null, 'neutral', 'G_S1_B', [], 1, 'W02 W03 W05', 26, 68),
    S('S07', '黑松林', 'rural', 'forest', null, 'neutral', 'G_S1_A', [], 1, 'S12 W02 W04', 26, 32),
    S('S08', '古秦武库', 'wonder', null, null, 'neutral', 'G_S1_ARMORY', [], 1, 'W03 W05', 38, 82),
    S('S09', '广平川', 'rural', 'plain', null, 'neutral', 'G_S1_B', [], 1, 'S12 W02 W05', 32, 50),
    S('S10', '临山城', 'city', null, 2, 'xianwei', 'G_S1_BOSS', [{ building: 'forge', level: 1 }, { building: 'barracks', level: 1 }], 1, 'S12 W05 W06', 46, 50),
    S('S11', '断石隘', 'rural', 'pass', null, 'neutral', 'G_S1_A', [], 1, 'S12 W04', 36, 16),
    S('S12', '石门坡', 'rural', 'hill', null, 'neutral', 'G_S1_B', [], 1, 'S07 S09 S10 S11', 40, 32),
    S('S13', '云中边邑', 'city', null, 1, 'neutral', 'G_S2_A', [{ building: 'granary', level: 1 }], 2, 'S14 S18 S19 W07', 60, 50),
    S('S14', '河口滩', 'rural', 'river', null, 'neutral', 'G_S2_A', [], 2, 'S13 W06', 54, 60),
    S('S15', '北原坪', 'rural', 'plain', null, 'warlord_a', 'G_S2_B', [{ building: 'farm', level: 1 }], 2, 'S17 W07', 72, 70),
    S('S16', '黑石岭', 'rural', 'hill', null, 'warlord_a', 'G_S2_B', [], 2, 'W07 W08 R3', 62, 80),
    S('S17', '朔风堡', 'city', null, 2, 'warlord_a', 'G_S2_WARLORD_A', [{ building: 'barracks', level: 1 }, { building: 'granary', level: 1 }], 2, 'S15 S25 W08', 80, 80),
    S('S18', '河曲林', 'rural', 'forest', null, 'neutral', 'G_S2_A', [], 2, 'S13 W06', 54, 38),
    S('S19', '云水渡', 'rural', 'river', null, 'neutral', 'G_S2_A', [], 2, 'S13 W09', 66, 40),
    S('S20', '南原邑', 'city', null, 1, 'warlord_b', 'G_S2_B', [{ building: 'office', level: 1 }], 2, 'S21 W09', 64, 20),
    S('S21', '南原野', 'rural', 'plain', null, 'warlord_b', 'G_S2_B', [], 2, 'S20 S23 W10', 74, 12),
    S('S22', '赤铁岭', 'rural', 'hill', null, 'warlord_b', 'G_S2_B', [{ building: 'mine', level: 1 }], 2, 'S24 W09', 76, 34),
    S('S23', '南山隘', 'rural', 'pass', null, 'neutral', 'G_S2_A', [], 2, 'S21 R4', 58, 8),
    S('S24', '赤骁寨', 'city', null, 2, 'warlord_b', 'G_S2_WARLORD_B', [{ building: 'forge', level: 1 }, { building: 'office', level: 1 }], 2, 'S22 S26 W10', 86, 24),
    S('S25', '玄矿岭', 'rural', 'hill', null, 'junshou', 'G_S2_C', [{ building: 'mine', level: 1 }], 2, 'S17 S27 W11', 88, 70),
    S('S26', '云津渡', 'rural', 'river', null, 'junshou', 'G_S2_C', [{ building: 'market', level: 1 }], 2, 'S24 S27', 90, 40),
    S('S27', '古猎场', 'wonder', null, null, 'neutral', 'G_S2_HUNT', [], 2, 'S25 S26 S28 S30', 84, 56),
    S('S28', '郡西林', 'rural', 'forest', null, 'junshou', 'G_S2_C', [], 2, 'S27 W07', 72, 56),
    S('S29', '南原林', 'rural', 'forest', null, 'warlord_b', 'G_S2_B', [], 2, 'W10', 82, 10),
    S('S30', '云中郡治', 'city', null, 3, 'junshou', 'G_S2_FINAL', [], 2, 'S27 W11', 96, 56),
  ],
  waypoints: [
    WP('W01', '西河驿', false, 1, 'S05 R1', 4, 74),
    WP('W02', '临山路口', false, 1, 'S01 S02 S03 S06 S07 S09', 20, 50),
    WP('W03', '南道驿', false, 1, 'S05 S06 S08', 28, 84),
    WP('W04', '北林驿', false, 1, 'S04 S07 S11 R2', 26, 16),
    WP('W05', '县前驿', false, 1, 'S06 S08 S09 S10', 40, 64),
    WP('W06', '边关驿', false, 2, 'S10 S14 S18', 52, 50),
    WP('W07', '北原驿', false, 2, 'S13 S15 S16 S28', 64, 64),
    WP('W08', '北隘口', false, 2, 'S16 S17', 72, 86),
    WP('W09', '南原驿', false, 2, 'S19 S20 S22', 70, 30),
    WP('W10', '南隘口', false, 2, 'S21 S24 S29', 80, 18),
    WP('W11', '郡北驿', false, 2, 'S25 S30 R5', 92, 66),
    WP('R1', '西荒古道', true, 1, 'W01', 2, 94),
    WP('R2', '北山荒口', true, 1, 'W04', 22, 2),
    WP('R3', '北原荒道', true, 2, 'S16', 60, 96),
    WP('R4', '南麓荒谷', true, 2, 'S23', 56, 0),
    WP('R5', '塞外风口', true, 2, 'W11', 100, 84),
  ],
  raidSpawnsByStage: { 1: ['R1', 'R2'], 2: ['R1', 'R2', 'R3', 'R4', 'R5'] },
  firstCapture: {
    S08: { randomWeapons: [{ tier: 1, count: 4 }, { tier: 2, count: 2 }, { tier: 3, count: 1 }] },
    S10: { uniques: ['minghong'], enterStage: 2 },
    S17: { uniques: ['juepin_a'] },
    S24: { uniques: ['juepin_b'] },
    S27: { uniques: ['wuhao'] },
    S30: { victory: true },
  },
};

// ---------- map_tiles.json（D21 §1.3）：六角格外观，由 MAP 的坐标推算，不影响规则 ----------
// odd-r 偏移坐标：尖角朝上，奇数行右移半格，第 0 行在最上方
const COLS = 40, ROWS = 26;
const POINTS = [...MAP.sites, ...MAP.waypoints];
const key = (c, r) => `${c},${r}`;
const cube = ([c, r]) => { const x = c - (r - (r & 1)) / 2; return [x, -x - r, r]; };
const hexDist = (a, b) => { const p = cube(a), q = cube(b); return Math.max(...p.map((v, i) => Math.abs(v - q[i]))); };
const neighbors = ([c, r]) => (r & 1
  ? [[c + 1, r], [c + 1, r - 1], [c, r - 1], [c - 1, r], [c, r + 1], [c + 1, r + 1]]
  : [[c + 1, r], [c, r - 1], [c - 1, r - 1], [c - 1, r], [c - 1, r + 1], [c, r + 1]])
  .filter(([x, y]) => x >= 0 && x < COLS && y >= 0 && y < ROWS);
// 每个点落在离坐标最近、且与已放置的点至少隔 1 格的格子上
const hexOf = {};
for (const p of POINTS) {
  const c0 = 2 + (p.pos.x / 100) * (COLS - 5), r0 = 2 + ((100 - p.pos.y) / 100) * (ROWS - 5);
  let best = null, bestScore = Infinity;
  for (let r = 1; r < ROWS - 1; r++) for (let c = 1; c < COLS - 1; c++) {
    if (Object.values(hexOf).some((h) => hexDist(h, [c, r]) < 2)) continue;
    const score = (c + (r & 1) / 2 - c0) ** 2 + ((r - r0) * 0.866) ** 2;
    if (score < bestScore - 1e-9) { bestScore = score; best = [c, r]; }
  }
  hexOf[p.id] = best;
  p.hex = { col: best[0], row: best[1] };
}
write('map.json', MAP);
// 辖地：距离 ≤ 1 的格子，平手归编号小的
const siteOf = {};
for (const s of MAP.sites) for (const h of [hexOf[s.id], ...neighbors(hexOf[s.id])]) {
  const k = key(...h);
  const cur = siteOf[k];
  if (!cur || hexDist(h, hexOf[s.id]) < hexDist(h, hexOf[cur])) siteOf[k] = s.id;
}
// 外观地形：两条河（经过河津地块旁边）、辖地按乡野地形、其余用固定的伪随机噪声
const noise = (c, r, k) => { let h = (c * 374761393 + r * 668265263 + k * 982451653) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const smooth = (c, r, k) => { const n = neighbors([c, r]); return (noise(c, r, k) * 2 + n.reduce((a, [x, y]) => a + noise(x, y, k), 0)) / (n.length + 2); };
const centers = new Set(Object.values(hexOf).map((h) => key(...h)));
const walk = (from, to, cost) => { // Dijkstra，平手取先入队的，结果固定
  const dist = { [key(...from)]: 0 }, prev = {}, open = [[0, 0, from]]; let n = 0;
  while (open.length) {
    open.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const [d, , cur] = open.shift();
    if (key(...cur) === key(...to)) break;
    if (d > dist[key(...cur)]) continue;
    for (const nb of neighbors(cur)) {
      const nd = d + cost(nb);
      if (nd < (dist[key(...nb)] ?? Infinity) - 1e-9) { dist[key(...nb)] = nd; prev[key(...nb)] = cur; open.push([nd, ++n, nb]); }
    }
  }
  const path = [to];
  while (key(...path[0]) !== key(...from)) path.unshift(prev[key(...path[0])]);
  return path;
};
const water = new Set();
const riverCost = (h) => (centers.has(key(...h)) ? 500 : 1) + noise(...h, 7) * 1.5;
const beside = (id) => neighbors(hexOf[id]).filter((h) => !centers.has(key(...h)));
const RIVERS = [[[0, 8], beside('S05')[3] ?? beside('S05')[0], [11, 0]], [[20, 0], beside('S14')[2], beside('S18')[0], beside('S19')[4] ?? beside('S19')[0], beside('S26')[4] ?? beside('S26')[0], [39, 19]]];
for (const pts of RIVERS) for (let i = 1; i < pts.length; i++) for (const h of walk(pts[i - 1], pts[i], riverCost)) if (!centers.has(key(...h))) water.add(key(...h));
const siteById = Object.fromEntries(MAP.sites.map((s) => [s.id, s]));
// 道路：每对相邻的点一条，尽量短，不穿过其他点，少走水
const roads = [];
const used = new Set();
for (const p of POINTS) for (const a of p.adjacent) {
  if (roads.some((x) => x.from === a && x.to === p.id)) continue;
  const path = walk(hexOf[p.id], hexOf[a], (h) => {
    const k = key(...h);
    if (centers.has(k) && k !== key(...hexOf[a])) return 1000;
    return 1 + (water.has(k) ? 1.2 : 0) + (used.has(k) ? 0.35 : 0);
  });
  path.slice(1, -1).forEach((h) => used.add(key(...h)));
  roads.push({ from: p.id, to: a, tiles: path });
}
const TILES = [];
for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
  const k = key(c, r), site = siteOf[k] ?? null, s = site && siteById[site];
  let t;
  if (water.has(k)) t = 'water';
  else if (s?.kind === 'city' && centers.has(k)) t = 'city';
  else if (s?.kind === 'rural') t = s.terrain === 'river' ? 'plain' : s.terrain;
  else if (s) t = 'plain';
  else { const f = smooth(c, r, 1), h = smooth(c, r, 2); t = h > 0.6 ? 'hill' : f > 0.57 ? 'forest' : h < 0.36 ? 'pass' : 'plain'; }
  const near = POINTS.reduce((b, p) => (hexDist(hexOf[p.id], [c, r]) < hexDist(hexOf[b.id], [c, r]) ? p : b));
  TILES.push({ col: c, row: r, kind: t, site, region: near.region });
}
write('map_tiles.json', {
  _source: 'D21 §1.3。六角格外观，odd-r 偏移坐标，不影响规则。tiles 按行排列；site 为所属辖地的据点；region 供第一阶段压暗区域 2；roads 的 tiles 从 from 到 to 逐格相邻',
  layout: 'odd-r', cols: COLS, rows: ROWS, tiles: TILES, roads,
});

// ---------- enemy_templates.json（D21 §11）----------
// 'ring_sword·1·light1·1×3' → { weapon, tier, armor, armorTier, realm, count }
const parse = (s) => s.split(';').map((r) => {
  const [spec, count] = r.trim().split('×');
  const [weapon, tier, arm, realm] = spec.split('·');
  const armor = arm === 'none' ? 'none' : arm.slice(0, -1);
  return {
    weapon, tier: weapon === 'fist' ? null : Number(tier),
    armor, armorTier: arm === 'none' ? 0 : Number(arm.slice(-1)),
    realm: Number(realm), ...(count ? { count: Number(count) } : {}),
  };
});
const T = (total, rows, named = null) => ({
  total, rows: parse(rows),
  named: named ? { name: named[0], ...parse(named[1])[0] } : null,
});
write('enemy_templates.json', {
  _source: 'D21 §6、§11。realm 为境界 1~7；rows[0] 是增长单位；total 含具名首领、不含增长；fist 的 tier 为 null；所有敌兵相性与武器一致；raidByStage 是每个阶段的游寇模板',
  raidByStage: { 1: 'G_RAID_S1', 2: 'G_RAID_S2' },
  templates: {
    G_S1_A: T(4, 'ring_sword·1·none·1×1; spear·1·none·1×1; fist·-·none·1×2'),
    G_S1_B: T(6, 'ring_sword·1·none·1×2; spear·1·none·1×2; bow·1·none·1×2'),
    G_S1_ARMORY: T(8, 'ring_sword·1·light1·1×3; spear·1·light1·1×2; bow·1·light1·1×2; lance·1·light1·1×1'),
    G_S1_BOSS: T(12, 'ring_sword·1·light1·1×4; ji·1·light1·1×2; bow·1·none·1×3; lance·1·light1·1×2',
      ['公孙磐', 'ring_sword·2·heavy1·2']),
    G_RAID_S1: T(5, 'ring_sword·1·none·1×2; spear·1·none·1×1; fist·-·none·1×2'),
    G_RAID_S2: T(10, 'ring_sword·1·light1·2×4; spear·1·light1·2×2; bow·1·light1·2×2; lance·1·light1·2×2'),
    G_S2_A: T(10, 'ring_sword·1·light1·1×3; spear·1·light1·1×2; bow·1·light1·1×3; lance·1·light1·1×2'),
    G_S2_B: T(14, 'ring_sword·2·light1·2×4; ji·2·light1·2×2; spear·2·light1·2×2; bow·2·light1·2×4; lance·2·light1·2×2'),
    G_S2_C: T(16, 'ring_sword·2·heavy1·2×5; ji·2·heavy1·2×3; bow·2·light2·2×4; crossbow·2·light2·2×2; lance·2·light2·2×2'),
    G_S2_WARLORD_A: T(20, 'ring_sword·2·heavy1·2×6; ji·2·heavy1·2×3; spear·2·light1·2×2; bow·2·light1·2×4; crossbow·2·light1·2×2; lance·2·light1·2×2',
      ['耿岳', 'ji·2·heavy2·3']),
    G_S2_WARLORD_B: T(20, 'ring_sword·2·heavy1·2×5; ji·2·heavy1·2×2; spear·2·light1·2×2; bow·2·light1·2×4; crossbow·2·light1·2×2; lance·2·light1·2×4',
      ['严骋', 'lance·2·heavy2·3']),
    G_S2_HUNT: T(12, 'bow·2·light2·3×6; crossbow·2·light2·3×2; lance·2·light2·3×3',
      ['申屠隼', 'bow·2·light2·3']),
    G_S2_FINAL: T(28, 'ring_sword·2·heavy2·3×8; ji·2·heavy2·3×4; spear·2·heavy1·3×2; bow·2·light2·3×6; crossbow·2·light2·3×3; lance·2·heavy1·3×4',
      ['桓镇', 'ring_sword·3·heavy2·4']),
  },
});

// ---------- uniques.json（D25 §8、D41 §5）----------
write('uniques.json', {
  _source: 'D25 §8、D41 §5。mechanic 为专属机制的 ID（规则见 D25 §8.1，数值见 D42 §2 的 unique.* 键），没有为 null',
  uniques: [
    { id: 'minghong', name: '鸣鸿', tier: 5, weaponType: 'ring_sword', affixes: [], mechanic: { id: 'yinxue', name: '饮血鸣锋' }, sourceSite: 'S10' },
    { id: 'wuhao', name: '乌号', tier: 5, weaponType: 'bow', affixes: [], mechanic: { id: 'jingxian', name: '惊弦落胆' }, sourceSite: 'S27' },
    { id: 'juepin_a', name: '镇朔', tier: 4, weaponType: 'ji', affixes: ['sharp', 'piercing'], mechanic: null, sourceSite: 'S17' },
    { id: 'juepin_b', name: '赤电', tier: 4, weaponType: 'lance', affixes: ['sharp', 'tough'], mechanic: null, sourceSite: 'S24' },
  ],
});

// ---------- 第二轮内容（D40 §13、D41，DEC-042、DEC-043）----------
const ALLW = ['ring_sword', 'spear', 'ji', 'bow', 'crossbow', 'lance'];
write('affixes.json', {
  _source: 'D40 §13、D42 §2。一把武器上所有词条的同名 effect 字段先相加再代入公式：atkPct 词条攻击，intervalPct 词条攻击间隔，penAdd 词条破甲，maxHpPct 词条生命，speedPct 词条速度，rangePct 词条距离，moraleAdd 词条士气。weaponTypes 为可出现的武器子类，3 阶武器只从中抽',
  affixes: [
    { id: 'sharp', name: '锋利', effect: { atkPct: 0.1 }, weaponTypes: ALLW },
    { id: 'swift', name: '轻灵', effect: { intervalPct: -0.1 }, weaponTypes: ALLW },
    { id: 'piercing', name: '破甲', effect: { penAdd: 10 }, weaponTypes: ['ring_sword', 'spear', 'ji', 'crossbow', 'lance'] },
    { id: 'tough', name: '坚韧', effect: { maxHpPct: 0.1 }, weaponTypes: ['ring_sword', 'spear', 'ji', 'lance'] },
    { id: 'gale', name: '疾风', effect: { speedPct: 0.08 }, weaponTypes: ALLW },
    { id: 'reach', name: '修远', effect: { rangePct: 0.1 }, weaponTypes: ['spear', 'ji', 'bow', 'crossbow'] },
    { id: 'valor', name: '振威', effect: { moraleAdd: 5 }, weaponTypes: ALLW },
  ],
});
const TR = (id, name, positive, mods, desc) => ({ id, name, positive, mods, desc });
write('traits.json', {
  _source: 'D40 §13、D41 §6。mods 为对基础属性的加减；天生特质从全部特质中抽，天命三选一只从 positive 为 true 的特质中抽（D23 §2、§5）',
  traits: [
    TR('brave', '骁勇', true, { courage: 10 }, '见血不退，临阵胆气过人'),
    TR('sturdy', '健壮', true, { vitality: 10 }, '体格魁梧，比常人更经得起刀剑劈砍'),
    TR('nimble', '敏捷', true, { agility: 10 }, '步履轻捷，进退闪挪皆快人一步'),
    TR('shrewd', '机敏', true, { intellect: 10 }, '心思活络，临战领悟军令尤为通透'),
    TR('ironbone', '铁骨', true, { vitality: 6, courage: 6 }, '筋骨硬朗，哪怕负伤亦不肯轻退半步'),
    TR('agile', '矫健', true, { agility: 6, vitality: 6 }, '动作舒展利落，动静间皆带锐劲'),
    TR('steadfast', '沉毅', true, { courage: 6, intellect: 6 }, '处变不惊，乱军之中仍守得住心神'),
    TR('fierce', '悍勇', true, { courage: 6, agility: 6 }, '杀性极重，搏命厮杀时气势逼人'),
    TR('veteran', '百战', true, { vitality: 4, agility: 4, courage: 4 }, '经年摸爬滚打，浑身上下皆是实战磨出的硬功'),
    TR('timid', '怯战', false, { courage: -10 }, '听到金鼓喊杀便心慌腿软，阵中极易动摇'),
    TR('frail', '体弱', false, { vitality: -10 }, '自幼缺衣少食，身子单薄难承重创'),
    TR('sluggish', '迟钝', false, { agility: -6, intellect: -4 }, '反应木讷，行阵接战总慢半拍'),
  ],
});
write('origins.json', {
  _source: 'D40 §13、D41 §6',
  origins: [
    { id: 'farmer', name: '农夫', mods: { vitality: 5 }, desc: '常年垦地扶犁，耐劳抗打，筋骨扎实' },
    { id: 'hunter', name: '猎户', mods: { agility: 5 }, desc: '惯在山林追逐野兽，脚程轻快稳健' },
    { id: 'smith', name: '铁匠', mods: { vitality: 3, courage: 2 }, desc: '终日抡锤打铁，膀大腰圆，见惯炉火不怯' },
    { id: 'frontier', name: '戍卒', mods: { courage: 5 }, desc: '曾服边郡兵役，见惯刀兵血火，遇敌不慌' },
    { id: 'clerk', name: '胥吏', mods: { intellect: 5 }, desc: '原是乡县小吏，识字通算，领会军略更快' },
    { id: 'refugee', name: '流民', mods: {}, desc: '战乱中失地流亡的百姓，无一技之长，唯求一口饱饭' },
  ],
});
write('texts.json', {
  _source: 'D41。界面上显示的说明文字和过场文本；cutscenes 的显示时机见 D20 §6',
  cutscenes: {
    opening: '销兵令废，天下大乱。临山脚下，你只剩一座夯土小寨、几亩薄田，和几个拎着农锄的庄稼汉。山外游寇将至，县城官军虎视眈眈。没有援兵，也没有退路——建起锻坊，打好第一批环首刀，把兵器亲手交到他们手里。从今天起，他们不再是任人宰割的乡丁，而是你的战团。',
    stage2: '临山城头易帜，县尉公孙磐伏诛，那柄被他深藏匣中的赤刀【鸣鸿】终见天日。可临山不过弹丸之地，东出边关，便是群雄割据的云中大地：朔风堡重戟如林，赤骁营铁骑纵横，更远处还有郡守桓镇坐镇郡治。擦干刀血，整备粮草，真正的乱世才刚刚开场。',
    victory: '郡治残旗落地，云中郡守桓镇败亡。硝烟散尽，你回头望去，身旁是满身旧疤、甲胄斑驳的老兵，花名册上则留着一路走来未能归来的名字。云中已定，天下犹在烽火之中，但从今往后，这片焦土之上再无人敢轻视你亲手授甲的这支战团。',
  },
  cityLevels: { 1: '夯土围垣的小型边地寨落，可容少量工坊与募兵', 2: '设署立市的一县治所，坊里齐备，足以支撑一方战局', 3: '高墙厚垒的边郡雄城，工匠云集、兵源最丰' },
  buildings: {
    farm: '组织民夫开垦耕种，每旬稳定产出粮草', lumber: '采伐山林良木，为营建与长兵弓弩提供木材', mine: '开凿山岭矿脉冶炼生铁，每旬产出兵铁',
    quarry: '开采条石青岩，为修筑城邑与高阶建筑提供石材', market: '设于渡口平川的民间草市，征收商税获取刀布',
    barracks: '操练新卒的校场营房，决定本城招募候选人的资质', forge: '聚拢铁匠打造军械的工坊，决定能锻造装备的最高阶位并副产兵铁',
    office: '城中官办商署，统筹交易市租，每旬产出较高刀布', granary: '城内囤储军粮的公仓，每旬稳定产出粮草',
    infirmary: '专治金疮骨折的军中医舍，加快驻在本城伤兵的康复速度', wall: '围绕城垣加固的防御土堡，守城时可号召持矛乡勇助战',
  },
  terrains: {
    plain: '地势开阔肥沃，最宜辟为屯田，亦可兴建乡市', forest: '古木成片，最宜建伐木场采木，勉强垦田则收成偏薄',
    hill: '岩层深厚蕴藏矿脉，最宜建铁坑与采石场，亦可采木', river: '水陆往来要津，商旅络绎，最宜建乡市，亦适宜屯田',
    pass: '山石嶙峋、土地贫瘠的险要隘口，仅可开凿采石场',
  },
  realms: {
    5: '煞气凝锋，临阵时势若奔雷，寻常甲士见之未战先怯，已具单骑凿阵之威',
    6: '兵械随心，步法合度，一招一式皆无虚发，臻至百战武艺的浑圆极境',
    7: '人甲合一，气贯长虹，纵横千军乱世之中，此身便是后人难以逾越的绝巅',
  },
  uniques: {
    minghong: { look: '赤铁锻造的长刃环首刀，刀身隐现暗红火纹，挥斩时自有金铁鸣啸', lore: '传为前朝大匠采赤矿所铸，销兵之乱时流落边县，被临山县尉公孙磐秘藏府库', mechanic: '刀饮敌血而长鸣，斩敌越多，战意与生机越盛' },
    wuhao: { look: '柘木缠筋乌漆大弓，弓臂沉黑无光，满弦时似有孤乌哀鸣', lore: '昔年皇家猎苑镇苑神弓，力透重云，大乱后由旧守将申屠隼率部死守于古猎场', mechanic: '乌号一响，箭未穿胸，敌卒魂胆先裂' },
    juepin_a: { look: '精钢铸就的玄黑长柄卜字戟，戟刃阔厚冷冽，柄尾配重铁锤', lore: '耿岳早年戍守朔方时请边郡铁官合百炼精铁所铸，随其镇守北原十余载，刃口未卷', mechanic: null },
    juepin_b: { look: '枣红攒竹重杆配细长赤铁锋刃，通体轻韧，驰骋时如赤电掠原', lore: '严骋以赤铁岭上等铁精重金定制的传家重槊，杆身经油浸九蒸，纵马冲阵极难折断', mechanic: null },
  },
  leaders: {
    G_S1_BOSS: '临山县尉，借销兵令敛财自肥，暗藏前朝神刀却吝于出战',
    G_S2_WARLORD_A: '原北疆屯田老校，趁乱割据朔风堡，治军严酷、擅使重戟',
    G_S2_WARLORD_B: '边地马贩出身，靠私贩兵铁起家，拉起一支纵横南原的悍骑',
    G_S2_HUNT: '昔年皇家猎苑守将，朝廷崩乱后仍带旧部死守古猎场与神弓',
    G_S2_FINAL: '云中郡守，久历边战的铁血宿将，统御郡府最后的重甲精兵',
  },
});
write('names.json', {
  _source: 'D23 §2。姓名 = 1 个姓 + 1 个名；名有单字也有双字',
  surnames: '赵 钱 孙 李 周 吴 郑 王 冯 陈 卫 蒋 沈 韩 杨 朱 秦 许 何 吕 张 孔 曹 严 魏 陶 姜 谢 邹 章 苏 潘 葛 范 彭 鲁 韦 马 方 任 袁 柳 鲍 史 唐 费 薛 雷 贺 汤 殷 罗 毕 郝 安 常 乐 于 傅 卞 齐 伍 余 顾 孟 黄 穆 萧 尹 邓 郭 田 刘 高 林 梁 宋 曾 樊 蒙 项 英 灌 夏 侯 陆 丁 申 屠 季 江 石 程 庞 董 景 召 虞 栾 白'.split(' '),
  givenNames: '宁 武 勇 刚 固 守 成 定 远 达 忠 义 仁 德 山 川 磐 虎 豹 熊 喜 惊 意 黑 丑 敢 衍 舒 遂 庆 寿 福 禹 牧 樵 耕 坚 强 猛 烈 雄 威 震 豪 杰 骏 驹 骁 锐 锋 戈 甲 鼎 钧 铁 野 松 泉 桓 朔 黑夫 去疾 弃疾 不害 不疑 毋择 永年 千秋 广汉 世安 长卿 少卿 子孟 翁孙 胜之 破胡 破奴 却敌 武安 延寿 长生 万年 益寿 遂成 乐成 安乐 宜春 广德 少孺 仲卿 伯阳 季子 仲山 伯山 安期 子长 子都 孟卿 奴子 去病'.split(' '),
});

console.log('tables written to', OUT);
