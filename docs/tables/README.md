# docs/tables 配置表

> 由 Claude 根据文档生成（`../../tools/gen-tables.mjs`），**实现方只读**。文档改动时，这里会一起重新生成，并通过 `../../tools/check-tables.mjs` 的核对。
> 生成日期：2026-12-22 ｜ 对应文档版本：v0.4（已锁定）

## 通用约定

- 所有文件都是 UTF-8 编码的 JSON。
- 以 `_` 开头的字段（例如 `_source`）是注释，程序忽略即可。
- 以数字为键的对象（例如 `"1": {...}`）中，键是阶位或等级，类型为字符串，读取时按数字解释。
- `null` 表示"不适用"，具体含义见各文件的 `_source` 说明。
- ID 的取值以 D40 为准。

## 文件清单

| 文件 | 内容 | 来源 |
|---|---|---|
| `constants.json` | D42 中所有单值键，键名与 D42 完全相同，例如 `"battle.time_limit": 300`。`injury.mult` 是数组，下标为伤势值 | D42 |
| `enums.json` | 所有枚举的中文名，以及资源、士兵五维 `attributes`、据点类别（含城邑各级名称）、地形、建筑、势力、兵种（含选择键和布阵顺序 `deployOrder`）、士气状态、伤势、指令、地块种类 `tileKinds` | D40 |
| `weapons.json` | `types`：武器子类（所属兵种、攻击、间隔、射程、破甲、是否远程、是否为物品）。`tiers`：阶位（名称、颜色、攻击倍率、能否锻造、是否唯一） | D40 §5~6、D42 §2 |
| `armors.json` | 甲胄类型与各阶护甲值；`none` 只有 `"0"` 阶，护甲值为 0 | D40 §7、D42 §3 |
| `realms.json` | `realms`：境界 1~7，包括名称、倍率、累计修为阈值 `cultThreshold`。每次破境都触发天命三选一 | D40 §9、D42 §4 §10、D23 §5 |
| `ranks.json` | 军职 1~7：战功门槛、威望花费、人数上限（`null` 为不限）、俸禄 | D40 §10、D42 §10 |
| `economy.json` | 城邑各级（槽位、招募卡、本身产出、升到这一级的费用和施工回合）、奇观产出、阶段上限、锻造费用（含木材）、开局状态 | D42 §12 |
| `buildings.json` | 11 种建筑：建在城邑还是乡野、最高等级、新建费用；乡野建筑按地形的产出 `byTerrain`（只列可建的地形）；城邑建筑的产出或效果；升级费用 `upgradeCost`（键为目标等级）；施工回合 `buildTurns` | D21 §8、D42 §12 |
| `recruit.json` | 按资质等级（= 本城军营等级，没有军营为 0）划分：属性区间、悟性候选值、特质概率、每人费用。候选人数看城邑等级，在 `economy.json` 的 `cities` 里 | D42 §13、D23 §2 |
| `map.json` | `sites`：30 个据点（类别、地形、等级、归属、守军模板、初始建筑、区域 `region`、相邻、坐标 `pos`、所在格子 `hex`）；`waypoints`：16 个节点（`raidSpawn` 为游寇出没点）；`raidSpawnsByStage`：每个阶段可用的出没点；`firstCapture`：首次占领奖励 | D21 §1、§10 |
| `map_tiles.json` | 六角格外观，只用于画面。`layout` 为 `odd-r`（尖角朝上，奇数行右移半格，第 0 行在最上面）；`tiles` 按行排列，每格有地块种类 `kind`、所属据点 `site`（没有为 `null`）、区域 `region`；`roads` 是每条连线从 `from` 到 `to` 依次经过的格子 | D21 §1.3 |
| `enemy_templates.json` | 敌军模板，含两个游寇模板和 `raidByStage`（每个阶段用哪个游寇模板）。`rows[0]` 是增长时添加的单位；`total` 包含具名首领，不包含增长人数；农锄（`fist`）的 `tier` 为 `null`；`realm` 为境界 1~7 | D21 §11 |
| `uniques.json` | 4 把唯一武器；`mechanic` 为专属机制（`id`、`name`），规则见 D25 §8.1，数值是 `constants.json` 里的 `unique.*` 键；没有机制为 `null` | D25 §8 |
| `affixes.json` | 7 条词条。一把武器上所有词条的同名 `effect` 字段先相加再代入公式：`atkPct` 词条攻击、`intervalPct` 词条攻击间隔、`penAdd` 词条破甲、`maxHpPct` 词条生命、`speedPct` 词条速度、`rangePct` 词条距离、`moraleAdd` 词条士气。`weaponTypes` 是可出现的武器子类，3 阶武器只从中抽 | D40 §13、D42 §2 |
| `traits.json` / `origins.json` | 特质 12 条、出身 6 种。`mods` 是对基础属性的加减；特质的 `positive` 为正面 / 负面，天命三选一只抽正面的；`desc` 是说明文字 | D40 §13、D41 §6 |
| `names.json` | 姓 100 个、名 100 个（名有单字也有双字）；姓名为 1 个姓加 1 个名。拼不出 5 名具名首领的名字 | D23 §2 |
| `texts.json` | 界面文字：过场文本 `cutscenes`（开场、第二阶段、通关），以及城邑各级、建筑、地形、高境界、唯一武器、具名首领的说明 | D41 |

**ID 和结构是固定的**：调整数值或名字时只改值，实现方不需要改代码。
