# infer-lab 总体架构与演进基线（大模型推理可视化实验室 · vLLM-Ascend 主线）

## 一、当前产品形态（Stage 3 正式基线）

- **单入口开场首页（`/` 与 `/#/home`）**：服务器城市 3D 背景 + 「开始阅读」主入口，直达 `/#/wiki` 知识主站（`/#/archive/home` 保留历史兼容）。
- **知识库主章节（`/#/wiki`）**：由 `src/content/wiki/toc.ts` 统一编排 `01..12` 共 12 个主题目录（206 篇正式页：87 篇概念页、62 篇特性页、49 篇参数页、7 篇来源档案、1 篇 PR 档案），覆盖模型结构、推理过程、KV Cache、调度、vLLM / vLLM-Ascend V1 架构、昇腾硬件、分布式并行、量化、投机解码、分离式部署与实机性能诊断。
- **「部署与排障」三站式工作台与实战闯关（`/#/tools`）**：顶部共享机器上下文（版本 / 卡型 / 模型）+ 万能粘贴分流 + 8 例真实病历一键载入，按上线顺序收敛为「① 算容量（`DeployCalculator`）→ ② 配参与体检（`ConfigDoctor` 审命令 ↔ `AscendKnobRadar` 95 项调优开关）→ ③ 查故障（`TroubleshootWorkbench`）」三站主链，右侧独立「🏆 故障实战闯关（`IncidentWarGame`，8 关）」；`AiCoreLab` 归位至 `ai-core` 概念页与 `/#/hardware` 硬件探索工具栏（`?tab=aicore` 兼容旧链）；页内嵌 6 模式交互公式尺 `FormulaRuler` 与 3D 整机部署透视双向深链互通。
- **双层视觉与交互 2D / 3D**：静态图共 715 张，采用 Edition-A 暖矿物色系（47 张透明去底 `PLATE` 立体剖面/趣味微缩场景插画 + 因景制宜 `FIG` 机制矢量图，其中 8 张绑定 SHA-256 指纹升级为精选页内 2D 交互沙盘）；14 篇核心页共 16 处通过 `wiki-scene` 内嵌交互 3D 场景，模型与硬件 3D 探索作为辅助观察入口。

## 二、版本与标尺契约

- **默认主基线**：`vllm-ascend v0.30.0 (c09d3e20)` + `vllm (ced6857a)`，同步对照 `releases/v0.23.0`、`releases/v0.26.0rc` 与 `main (8d6180e2)`；主线教学标尺采用 `Qwen3-8B`（Dense GQA）与 `Qwen3-30B-A3B`（MoE），第 `09` 篇承载 `GLM-5.3-Flash` 与 `DeepSeek-V4.1-Flash` 异构全案，并纳入 `Ascend 910B3` 1 卡/8 卡实机量测证据（`[M]`）。
- **显式例外**：例外 A（RFork 9 篇机制页 + 1 篇官方来源页共 10 篇）对齐上游 `main (8d6180e2)`；例外 B（GLM 4 篇案例与 14 篇共 16 处 `wiki-scene` 绑定算例）保持审定历史钉点。完整规则以 [docs/wiki-writing-standard.md](docs/wiki-writing-standard.md) 为唯一真相源。

## 三、核心技术栈与模块边界

- **前端与仿真**：Vite 8 + React 19 + TypeScript + Tailwind v4 + Zustand + Three.js + KaTeX；严格单向依赖 `design ← sim ← timeline ← viz2d ← content ← app`（由 `scripts/check-deps.ts` 校验）。
- **LLM-Wiki 知识闭环**：共用 `src/content/wiki/retrieve.ts` 支撑网页问答、CLI（`pnpm wiki:find`）与只读 MCP（`pnpm wiki:mcp`），配套缺口追踪（`pnpm wiki:gaps`）、材料投喂（`Drop`）与三出口守恒审阅发布流（`server/` + `scripts/wiki/`）。
- **核心 Feature 台账**：
  - [F001 — LLM Wiki：知识库与右侧问答](docs/features/F001-llm-wiki.md)
  - [F002 — 参数谱系与自动生成保护](docs/features/F002-param-lineage.md)
  - [F003 — GitHub 社区语料与外部核验](docs/features/F003-github-corpus.md)
  - [F004 — 知识更新与覆盖判定闭环](docs/features/F004-knowledge-loop.md)
  - [F005 — Wiki Drop 材料投喂与整组审阅](docs/features/F005-wiki-drop.md)

## 四、历史课程章号索引（供 frontmatter chapters 兼容映射）

保留历史课程标签编号：`00` · `01` · `02` · `03` · `04` · `05` · `06` · `07` · `08` · `09` · `10` · `11` · `12` · `13` · `14` · `15` · `16` · `17` · `18` · `19` · `20` · `21`（标题映射单一定义于 `src/content/chapters.ts` 与 `src/content/wiki/chapters.ts`）。
