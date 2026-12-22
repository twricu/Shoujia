# impl-deepseek：《授甲》DeepSeek 实现

本目录由 **DeepSeek** 负责实现。它和 `../impl-gpt/`、`../impl-claude/` 依据**同一份设计文档**各自独立实现，各实现之间不共享代码。

> 当前状态：**M1 战斗原型已完成**（对应文档 v0.3 / DEC-044）。交付报告见 [REPORT-M1.md](REPORT-M1.md)，疑问与临时假设见 [QUESTIONS.md](QUESTIONS.md)。

## 运行方法

环境：Node.js LTS（本次开发使用 Node v22.23.4）、npm。依赖版本均为精确版本（无 `^` / `~`）。

```bash
cd impl-deepseek
npm install
npm run dev        # Vite 开发服务器，端口 5173（strictPort）
npm test           # Vitest：D44 A/B/C 组，共 50 条
npm run sim        # D44 S 组无画面模拟（S01~S06）
npm run typecheck  # tsc --noEmit（strict）
npm run build      # 类型检查 + vite build
```

- 浏览器打开 `http://localhost:5173/`。
- 测试入口默认：我方「混合 10 人（2 阶）」，敌军 `G_S2_A（10 人）`，进攻方、亲自操控、附身 #1。点击**开战**进入灰盒战场。
- 战斗操作（D26 §4）：`0~4` 选兵种（0 全军 / 1 刀卒 / 2 戟士 / 3 弓手 / 4 游骑），**右键**下令（点敌=进攻、点附身附近=跟随、点地=坚守），`空格` 暂停/继续，`WASD` 移动附身单位，**左键**（可按住）攻击。滚轮缩放，鼠标中键拖动或移到屏幕边缘平移。**撤退**按钮带二次确认。
- 当前版本只到 M1：没有战略地图、建造、招募、战后结算等 M2 内容；战斗结算后点「继续」回到测试入口。

## 目录与模块

```
impl-deepseek/
├── index.html              页面骨架（测试入口 / 战斗界面 / 弹窗）
├── package.json            精确版本依赖；scripts: dev / build / test / sim / typecheck
├── vite.config.ts          端口 5173；允许读取上级目录的 docs/tables JSON；Vitest 配置
├── tsconfig.json           strict: true，ES2022，bundler 解析，JSON 模块
├── src/
│   ├── data/tables.ts      只读加载 ../docs/tables/*.json（数值、名录、模板全部来自这里）
│   ├── core/
│   │   ├── types.ts        D40 / D62 枚举与数据结构
│   │   ├── rng.ts          可注入、可序列化种子的随机源（SeededRng / FixedRng）
│   │   ├── soldier.ts      士兵实际属性（基础 + 出身 + 特质，限制 0~100）
│   │   └── combat/
│   │       ├── geometry.ts 距离、扇区（正面 / 背后）、工具
│   │       ├── formulas.ts 最大生命、速度、攻击间隔、攻击值、射程、破甲、伤害、初始士气
│   │       ├── morale.ts   士气状态、士气变更、溃逃、伤害与生命阈值事件、冷却
│   │       ├── resolve.ts  背后受击、击杀奖励（含饮血鸣锋）、惊弦落胆、弓手近身搏斗士气
│   │       ├── unit.ts     战斗单位构造 makeBattleUnit
│   │       ├── deployment.ts  D26 §2 自动布阵
│   │       ├── setup.ts    BattleSetup + 士兵/物品 → 展开敌军模板、乡勇、分配 ID、默认指令 → Battle
│   │       └── battle.ts   Battle 类：固定步长模拟、输入、指令/AI、迎击、攻击、结算、BattleResult
│   ├── sim/run.ts          S 组模拟脚本（npm run sim）
│   ├── view/battleView.ts  three.js 灰盒渲染、相机控制、头顶标签、飘字与命中闪烁
│   ├── main.ts             测试入口 UI、战斗循环、输入采集、HUD、弹窗
│   └── style.css           界面样式
└── tests/
    ├── helpers.ts          标准单位与测试战斗构造辅助
    ├── a-damage.test.ts    D44 A 组（26 条）
    ├── b-morale.test.ts    D44 B 组（13 条）
    └── c-flow.test.ts      D44 C 组（11 条）
```

### 逻辑与表现分离（D60 §3）

- `src/core/` 不引用 `three`、DOM 或浏览器 API，只依赖 `src/data/tables.ts` 的只读 JSON；可在 Node 下直接通过 `tsx` / Vitest 运行整场战斗（`src/sim/run.ts` 用的就是同一份 `Battle`）。
- 固定步长：`battle.tick_hz = 20` 由 `constants.json` 读取；画面只读状态，`BattleView` 在相邻模拟步之间对单位位置做线性插值（`alpha`），不参与规则计算。
- 状态是纯数据：`BattleSetup` / `Soldier` / `Item` / `Battle` 内运行时字段均为普通对象/数组，不存函数和循环引用。后续 M2a 的 `GameState` 存档将复用 `core/types.ts`。
- 随机数通过 `Rng` 接口注入（`SeededRng(seed)` 支持种子复现，`FixedRng` 供测试注入 `roll`）；本 M1 战斗规则本身无随机，随机接口已为战后结算/招募预留。

## 技术取舍

- **TypeScript 7.1.2 + Vite 8.4.4 + three.js 0.187.0 + Vitest 5.1.2 + tsx 4.23.16**，全部写精确版本。
- **无 UI 框架**：界面为原生 HTML + CSS + TypeScript，避免额外依赖；布局按 D31 桌面目标设计（≥1280×720），并额外在窄于 1100px 时退化为单列，便于缩放预览。
- **数值加载**：通过 Vite/tsx 的 JSON 静态导入直接读取 `../docs/tables/`，保证唯一来源且不复制表；`vite.config.ts` 的 `server.fs.allow: ['..']` 允许开发服务器读取上级目录。
- **战斗核心形态**：`Battle` 维护 `units`（按 `unitId` 排序）、每步临时 `decisions`，先决策后移动、迎击、按 ID 结算攻击，完全遵循 D26 §9。`BattleEvent`（hit/downed/order/aggro/mode）只用于表现层，可在无画面模拟中关闭（`recordEvents: false`）。
- **灰盒战场**：three.js 地面 + `GridHelper`（缩放为 80×50）；兵种几何体：乡丁小圆柱、刀卒立方体、戟士圆锥头朝上、弓手球体、游骑横向加长长方体；阵营用蓝/红材质；脚下圆环取 `weapons.json` 的阶位颜色（无武器/农锄不显示圆环）；头顶标签用 DOM 叠加投影（血条绿色、士气条按高昂金/正常白/动摇橙/溃逃灰），目标闪烁采用放大脉冲，命中飘字向上淡出。相机固定 55° 俯角不可旋转，滚轮缩放（默认距离 60）、中键拖动或屏幕边缘平移（限制在战场范围附近）。
- **测试辅助**：`tests/helpers.ts` 统一制造 D44 标准单位（五维 50、境界 1、伤势 0、士气 60、无词条、相性与武器不一致），A/B/C 用例直接调用与 `Battle` 相同的 `formulas` / `morale` / `resolve` 函数或小型 `testBattle` 实例，避免测试与实现两套公式。

## 与文档的偏差及临时假设（完整清单见 QUESTIONS.md、REPORT-M1.md）

1. **测试范围**：M1 只实现并通过 D44 的 A / B / C 组；D / E / F 组按 D04 里程碑留待后续。词条求和、两条唯一武器机制、疾风/修远/振威等公式已按数据表通用支持，但 F 组用例未在本阶段编写。
2. **`BattleUnit` 补充字段**：`rank`、`affinity`、`name?`、`weapon.uniqueId?`（Q-006）。
3. **S 组临时约定**：相性与武器一致、四维 [40,60] 整数随机、S03 以「玩家防守方戟士坚守 / 敌方进攻方游骑」实现、S05 以「玩家防守方全体进攻、敌方进攻方全体进攻」实现对称对局、S06 我方 25 人构成自定义（Q-009）。
4. **Q-001 ~ Q-012** 的其他临时假设（坚守网格行距、边界按圆心、冲锋计时清零时机、决策/攻击重检时机、刀盾/近身搏斗判定、`BattleResult` 人数口径、敌方 3 阶武器无词条、右键/左键目标是否含溃逃敌人、乡勇属性等）均已在 `QUESTIONS.md` 登记并各有临时实现。
5. **M1 无战前准备/战后结算界面**：测试入口直接配置并开战；结算弹窗显示结果与基础统计，点「继续」返回测试入口。战前准备、战后结算、自动存档等界面属于 M2a。
6. 未修改 `docs/` 下任何文件，未参考其他实现目录，未执行 git 提交或推送。

## S 组模拟结果（2026-12-17 运行）

| 编号 | 目标方 | 胜率 | 平均时长 (s) | 设计意图 |
|---|---|---:|---:|---|
| S01 | 刀卒（进攻 10 弓手） | 100.0% | 28.63 | ≥ 70% |
| S02 | 游骑（进攻 10 弓手） | 100.0% | 23.56 | ≥ 70% |
| S03 | 戟士（10 游骑进攻，戟士坚守） | 100.0% | 19.80 | ≥ 70% |
| S04 | 弓手（10 长矛戟士进攻） | 100.0% | 26.25 | ≥ 55% |
| S05 | 我方刀卒（防守方，对 10 刀卒） | 71.0% | 22.67 | 40%~60% |
| S06 | 性能 25 对 32（10 场） | 平均每步 0.1277 ms | 平均 28.43 | < 2 ms |

S05 超出 40%~60%（敌方 29.0%），显示单位 ID 先手顺序在确定性近战中有偏向；这是设计验证的观察结果，已写入 REPORT-M1.md，留待文档维护者结合 D03 / D42 评估。S06 性能远低于每步 2 ms 目标。完整结果见 [REPORT-M1.md §3](REPORT-M1.md)。
