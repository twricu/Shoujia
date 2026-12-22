# AGENTS.md

<a id="documentation"></a>

## 会话接续与文档

先读[当前进度](docs/05-当前进度.md)，再按任务查阅对应文档。用户只说「继续」时，从进度中的下一步接续。

| 文档 | 维护内容 |
| --- | --- |
| [文档索引](docs/README.md) | 分工、目录、全部文档清单和写作约定 |
| [当前进度](docs/05-当前进度.md) | 已完成和已验证的范围、各实现的进度、阻塞条件和下一步 |
| [路线图](docs/04-路线图.md) | 里程碑与验收标准、节奏目标、数值调优、以后再做、风险 |
| [决策记录](docs/03-决策记录.md) | 按日期记录每条决定、理由和影响范围（变更记录） |
| [V1 范围](docs/01-V1范围.md) | V1 包含和不包含的内容 |
| 设计文档（D20~D26、D31） | 现行规则：流程、战略、士兵、装备、战斗、界面 |
| [数据字典](docs/40-数据字典.md) · [内容名录](docs/41-内容名录.md) · [数值表](docs/42-数值表.md) | 枚举、名字与文字、数值与公式，各自是唯一来源 |
| [规则验收用例](docs/44-规则验收用例.md) | 所有实现都必须通过的测试 |
| [技术规格](docs/60-技术规格.md) · [数据模型](docs/62-数据模型.md) | 技术栈、架构原则、存档、状态结构 |
| [资产规划](docs/63-资产规划.md) · [换引擎约定](docs/64-换引擎约定.md) | 3D 模型的拆分和组装规格；换引擎时带走什么、怎么核对 |
| [实现方工作约定](docs/65-实现方工作约定.md) | 实现方的阅读顺序、规则和启动提示词 |
| [配置表说明](docs/tables/README.md) | `docs/tables/` 各文件的结构 |

设计文档只写现行规则，不写猜想和计划；猜想、规划和进度分别写进 D04、D05。随改动更新对应文档，跨文档引用用编号或链接。收尾时区分已实现、已验证和待验证；验证结论写明方法和结果。`docs/archive/` 是历史草稿，不以它为准。

<a id="roles"></a>

## 角色与目录

| 角色 | 目录 | 职责 |
| --- | --- | --- |
| 仓库管理者（当前为 Claude） | `docs/`、`assets/`、`samples/`、`tools/`、根目录文件 | 维护文档，生成和核对配置表与 3D 模型，制作画面样张，回答实现方疑问，验收各实现，负责全部 git 提交和推送 |
| 实现方 DeepSeek | `impl-deepseek/` | 按 [D65](docs/65-实现方工作约定.md) 独立实现；`docs/`、`assets/`、`samples/`、`tools/` 只读；不执行 git 提交 |
| 实现方 GPT | `impl-gpt/` | 同上 |
| 实现方 Claude | `impl-claude/` | 同上；与仓库管理者分开，在单独的会话里实现 |

Claude 先实现，DeepSeek 和 GPT 暂停（DEC-056）。三个实现方互不参考别人的目录。疑问写进各自的 `QUESTIONS.md`，由仓库管理者记入 D03、补进文档后同步给各实现。

<a id="doc-changes"></a>

## 改动文档

1. 已锁定的文档要改时，先在 D03 新增一条决定，再改文档。
2. 数值、名录、地图或敌军模板有变动时，同步修改 `tools/gen-tables.mjs`，然后运行 `node tools/gen-tables.mjs && node tools/check-tables.mjs`，必须 0 failed。
3. 3D 模型有变动时，先改[资产规划](docs/63-资产规划.md)和 `tools/gen-assets.mjs`，再运行 `node tools/gen-assets.mjs && node tools/check-assets.mjs`，必须 0 failed。
4. 在 D05 记下改了什么、验证结果，以及需要通知实现方的内容。

<a id="commit-messages"></a>

## 自动提交与推送

由仓库管理者执行；实现方不执行 git 提交或推送。

- 每个独立任务完成后，检查本次改动，运行 `node tools/gen-tables.mjs && node tools/check-tables.mjs`；动过模型的另跑 `node tools/check-assets.mjs`。实现代码改动另在对应目录跑 `npm test`。
- 验证通过后检查工作区和暂存区，只提交本次改动。同一任务的中间调整合并提交。
- 提交信息遵循 Conventional Commits，首行写作 `type(scope): emoji 简洁的中文摘要`，范围必填。
  - 按改动选择类型和对应的 emoji，常用组合为 `feat ✨`、`fix 🐛`、`docs 📝`、`refactor ♻️`、`test ✅`、`chore 🔧`、`style 🎨`、`perf ⚡`、`ci 👷`、`build 📦`、`revert ⏪`。
  - 常用范围：`docs`（设计文档）、`tables`（配置表与生成脚本）、`assets`（3D 模型、样张与生成脚本）、`deepseek`、`gpt`、`claude`（验收后提交的实现代码）、`repo`（根目录约定）。
  - 首行后空一行，根据暂存区的实际差异列出 2 至 6 条主要变更。每条写作 `- emoji 中文说明`，使用与该项内容匹配的 emoji。
- 提交成功后立即推送当前分支到 `origin`，无需再次确认。报告验证结果、提交编号和推送结果，失败时说明原因。
