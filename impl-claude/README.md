# impl-claude：《授甲》Claude 实现

依据 `../docs/`（v0.4）独立实现，不参考 `../impl-deepseek/`、`../impl-gpt/`。当前完成到 **M1 小循环**（已验收）：从新游戏打到占领临山城。结果见 [REPORT-M1.md](REPORT-M1.md)，文档疑问见 [QUESTIONS.md](QUESTIONS.md)。

## 运行

需要 Node 22 以上，在本目录执行：

| 命令 | 用途 |
| --- | --- |
| `npm install` | 安装依赖 |
| `npm run dev` | 开发运行，打开 <http://localhost:5175> |
| `npm run build` | 类型检查并打包到 `dist/` |
| `npm test` | 规则验收用例、标准战斗记录重放、整局通玩（约 2 秒） |
| `npm run sim` | S 组模拟，输出胜率表（约 8 秒） |
| `npm run golden` | 重新导出 4 场标准战斗记录到 `golden/`，只在规则改动后用；测试重放的是 `../docs/golden/` |

存档在浏览器本地，键名 `shoujia-claude-save`，只在每旬开始时写。战斗中途关掉页面，会回到这一旬的开头。

## 操作

- 地图：左键点城池、地块或队伍；`WASD` 或拖动平移，`Q` `E` 旋转，滚轮缩放。
- 派兵：据点面板的「驻军」页勾人，点「派出」，再点地图上的目的地。
- 战斗：`0`~`4` 选兵种，右键点敌人是进攻、点空地是坚守，空格暂停；暂停时也能下令。

## 代码结构

| 目录 | 内容 |
| --- | --- |
| `src/core/` | 全部规则。不引用 three.js 和 DOM，随机数用 mulberry32，战斗每秒 20 步。`battle.ts` 战斗，`game.ts` 回合与结算，`actions.ts` 玩家操作，`map.ts` 寻路，`panel.ts` 面板数值，`growth.ts` 成长，`scope.ts` M1 隐藏或暂停了什么 |
| `src/data/` | 读取 `../docs/tables/` 和 `../assets/manifest.json` |
| `src/view/` | 3D 画面。`kit.ts` 组装士兵，`map.ts` 地图，`battle.ts` 战场，`portrait.ts` 士兵详情里的立像 |
| `src/ui/` | 界面。`pages.ts` 生成各页内容，`app.ts` 处理点击、回合流程和存档 |
| `scripts/` | 模拟、导出记录、自动玩家。`browser-play.ts` 在开发模式的浏览器里点真实按钮，不进正式包 |
| `tests/` | 用例名带 D44 的编号 |
| `golden/` | 本实现导出的标准战斗记录（D64 §5），与 `../docs/golden/` 相同 |

## 与文档的偏差

- M1 不含的内容（D04 §1）没有按钮：游寇、疲劳、晋升、天命三选一、城邑升级、医馆、坞壁、第二阶段。修为够了照常破境，只是没有三选一。
- M1 暂停「德不配位」的忠义惩罚（DEC-059）。规则代码保留，开关是 `src/core/scope.ts` 的 `RULES.mismatchPenalty`，做 M2 时打开。
- 占领临山城后不进入第二阶段，改为显示「临山城已下」，可以接着经营（DEC-059）。
- 滚轮缩放以画面中心为准，不朝光标方向。

前三条是文档定下的 M1 范围。误差比较的适用范围还有一处待定，见 Q-014。
