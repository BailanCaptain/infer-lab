# infer-lab · 大模型推理可视化实验室

> **An interactive LLM inference handbook, 2D/3D visual lab, and deterministic troubleshooting workbench for vLLM & vLLM-Ascend.**
> 无需 NPU、无需驱动、无需模型权重——把 `vLLM / vLLM-Ascend` 的底层机制、显存账本、启动参数与真实排障，做成可交互、可演算、可对照源码的开源学习与工程工作台。

[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![GitHub Pages](https://img.shields.io/badge/Live_Demo-GitHub_Pages-087f73)](https://bailancaptain.github.io/infer-lab/)
[![Baseline](https://img.shields.io/badge/vllm--ascend-v0.30.0_%7C_main-c78300)](wiki/concepts/learning-guide.md)
[![Node](https://img.shields.io/badge/Node-22.21%2B_%7C_24.5%2B-4c65b6)](package.json)

### 在线直达

- 🌐 **3D 城市开场首页**：https://bailancaptain.github.io/infer-lab/
- 📖 **知识库总览（12 大主题 · 206 篇）**：https://bailancaptain.github.io/infer-lab/#/wiki
- 🧭 **阅读指南与起步路线**：https://bailancaptain.github.io/infer-lab/#/wiki/learning-guide
- 🛠️ **部署与排障工作台（三站主链 + 8 关闯关）**：https://bailancaptain.github.io/infer-lab/#/tools
- 🧊 **3D 模型探索 / 硬件探索**：[模型探索](https://bailancaptain.github.io/infer-lab/#/model) · [硬件探索](https://bailancaptain.github.io/infer-lab/#/hardware)

---

## 项目预览

| 阅读器与知识总览（12 主题 · 全文检索 · 因果星图） | 三站式部署与排障工作台 + 8 关无卡实战闯关 |
| :---: | :---: |
| ![阅读器与起步导览](docs/assets/preview-reader.png) | ![部署与排障工作台](docs/assets/preview-workbench.png) |

<details>
<summary>查看更多实景截图（1:1 编辑矢量图与双栏阅读体验）</summary>

![MoE 机制矢量图 1:1 阅读效果](docs/assets/preview-diagram.png)

</details>

---

## 核心能力

### 1. 源码钉点知识库（206 篇正式页 · 12 大主题）
- **版本基线明确**：以 `vllm-ascend v0.30.0 (c09d3e20)` + `vllm (ced6857a)` 为全站默认主基线，文末默认折叠的「对照源码」区同步列出 `v0.23.0` / `v0.26.0rc` / `v0.30.0` / `main` 四版演进差异与精确行号锚点。
- **双标尺讲透机制**：主线算例采用 **Qwen3-8B（Dense GQA）** 与 **Qwen3-30B-A3B（MoE）**，并在第 `09` 篇「旗舰异构模型全案」深入剖析 **GLM-5.3-Flash** 与 **DeepSeek-V4.1-Flash**，同时收录 **Ascend 910B3** 单卡/八卡真机实测基线。
- **双路快速检索**：左栏吸顶目录搜索按概念/别名/参数瞬时过滤；顶栏「搜索全文」（`Ctrl+K` / `Cmd+K`）纯静态离线支持全库检索与跳转；支持切换「因果星图」按前置依赖漫游。

### 2. 多层视觉与可交互演算
- **715 张高清 2D 矢量图**：采用暖矿物语义色系，包含 **47 张透明底立体剖面与微缩场景图（`PLATE`）** 与各类架构/时序/张量/量化图（`FIG`），桌面端按 `1:1` 原始画布宽自适应呈现，支持全屏灯箱缩放，并由 Chromium 实测几何门禁守护零越界、零碰撞、最小字号 `≥ 12px`。
- **8 个精选交互 2D 沙盘 + 6 模式交互公式尺**：覆盖 BPE 分词、Chunked Prefill 预算、ACL Graph 录图余量、MoE 路由、投机解码、Roofline 算术强度、显存瀑布与 Context Parallel 交错槽位；页内嵌 6 模式 `FormulaRuler` 随手换数复算。
- **3D 探索与内嵌场景**：14 篇核心概念页共 16 处内嵌 `wiki-scene` 交互 3D 场景，配合独立 `/#/model`（逐层计算）与 `/#/hardware`（从机柜下钻至昇腾芯片与显存部署透视）双入口。

### 3. 「部署与排障」三站式工作台 + 8 关无卡练兵场（`/#/tools`）
顶部共享一套机器上下文（版本 / 卡型 / 模型），支持一键粘贴 `config.json`、`vllm serve` 命令、报错日志或 `/metrics` 自动识别进站，也可直接载入 8 份真实生产病历体验：

| 站点 | 解决的工程问题 |
| --- | --- |
| **① 算容量（部署算账）** | 选模型或贴 `config.json` 与昇腾卡型（A2 / A3 / 310P / 950DT），估算 7 级冷启动显存、KV 块池与最少卡数；支持粘贴启动日志反向对账并跳转 3D 硬件显存视图 |
| **② 配参与体检（审命令 ↔ 调 95 项开关）** | 「检查我的命令」静态联检单机/P-D 命令、静默改写与版本升级核查；「按目标调优开关」零命令可查 95 项源码实读开关，有命令时自动推导并行/图模式，拼出命令实时经体检复核 |
| **③ 查故障（在线排障）** | 粘贴报错堆栈、CANN/HCCL 错误码或 `/metrics`，自动区分主故障与次生超时、定位首错 Rank 并回放 3D 故障拓扑，一键带命令回 ② 站修复 |
| **🏆 故障实战闯关（8 关）** | 8 道源自源码守卫、910B3 真机实测与社区工单改编的生产故障关卡，先定位首错根因再亲手修命令通过确定性判卷 |

---

## 本地运行（零 NPU 离线可用）

阅读全部正文、2D/3D 图示、交互工作台与全文搜索**不需要 NPU、驱动、权重文件或外部源码仓库**。

**环境要求**：Node.js `22.21+` 或 `24.5+`，pnpm `10.x`（参见 `package.json`）。

```bash
# 1. 安装依赖
pnpm install --frozen-lockfile

# 2. 生成知识索引并启动本地开发服务器
pnpm wiki:build
pnpm dev
```

打开终端打印的本地地址（默认 `http://localhost:5173`）即可浏览。

```bash
# 生产静态构建与预览（产物位于 dist/，可直接托管至任意静态站点）
pnpm build
pnpm preview
```

> **可选：本地问答与审阅后端 / CLI 检索 / MCP**
> - 启动前后端（前端 `:5173` + 本地问答/审阅服务 `:8790`）：`pnpm dev:all`
> - 命令行同源知识检索：`pnpm -s wiki:find "ACL Graph"`
> - 只读 MCP 服务接入外部 Agent：`pnpm wiki:mcp`（说明见 [wiki/AGENTS-GUIDE.md](wiki/AGENTS-GUIDE.md)）
> - Claude Code Router (CCR) 接入配置见 [docs/wiki-ccr-setup.md](docs/wiki-ccr-setup.md)

---

## 目录结构与模块边界

```text
infer-lab/
├── src/
│   ├── design/        # 暖纸矿物设计 token 与样式
│   ├── sim/           # 确定性计算引擎（显存算账、CLI 体检、95 项旋钮、排障日志、闯关判卷）
│   ├── timeline/      # 时序与事件轨迹模型
│   ├── viz2d/         # 2D 交互可视化组件
│   ├── content/       # 知识库 Schema、检索索引、2D 交互注册与安全清洗
│   └── app/           # React 19 页面、阅读器壳层、工作台与 3D 视图
├── wiki/              # 206 篇 Markdown 正文、715 份图 YAML/SVG、版本 seeds 与只读指南
├── server/            # 可选本地问答与审阅工作流后端
├── scripts/           # 知识构建、图编译、SVG 几何验收、源码行号审计与 MCP 脚本
├── tests/             # Playwright 端到端验收套件
└── docs/              # 写作/绘图/3D 标准、实测基线与特性规格
```

代码保持严格单向依赖（由 `pnpm check:deps` 守护）：

```text
design ← sim ← timeline ← viz2d ← content ← app
```

---

## 常用校验命令

```bash
pnpm wiki:diagrams --check  # 校验图 YAML 规格与原生 SVG 安全白名单
pnpm wiki:svg-geometry      # Chromium 真实渲染几何校验（零越界 / 零碰撞 / 字号 ≥12px）
pnpm wiki:build             # 重建 wiki/index.md 与 src/content/wiki/registry.json
pnpm wiki:lint              # 校验 frontmatter、关系双向完整与角标边界
pnpm wiki:gaps --check      # 扫描概念引用缺口
pnpm check                  # 一键执行 typecheck + biome lint + vitest + deps + content + diagrams + wiki:lint
pnpm build                  # 生产构建
pnpm test:e2e               # Playwright 浏览器端到端验收
```

---

## 参与贡献与文档索引

欢迎提交勘误、补充新版本/新硬件规则或完善机制词条，详见 **[CONTRIBUTING.md](CONTRIBUTING.md)**。

<details>
<summary>维护者规范与内部工程文档</summary>

| 文档 | 说明 |
| --- | --- |
| [CONTRIBUTING.md](CONTRIBUTING.md) | 贡献流程、PR 门禁与提 Issue 规范 |
| [docs/wiki-writing-standard.md](docs/wiki-writing-standard.md) | 知识库写作、版本基线与 2D 视觉规范（唯一真相源） |
| [docs/3d-teaching-standard.md](docs/3d-teaching-standard.md) | 教学 3D 场景验收标准 |
| [wiki/HANDBOOK.md](wiki/HANDBOOK.md) | 知识库 Schema 与维护工作流协议 |
| [wiki/AGENTS-GUIDE.md](wiki/AGENTS-GUIDE.md) | 外部 Agent 只读查库指南（直接读文件 / `wiki:find` / MCP） |
| [docs/PLAN.md](docs/PLAN.md) | 总体产品演进基线与历史课程编号索引 |
| [docs/DESIGN.md](docs/DESIGN.md) | 视觉设计系统规范（配色、字阶、圆角、排版纪律） |
| [docs/HANDOFF.md](docs/HANDOFF.md) / [docs/HANDOFF-LLM-WIKI.md](docs/HANDOFF-LLM-WIKI.md) | 主干与知识库运维交接速查 |
| [docs/wiki-ccr-setup.md](docs/wiki-ccr-setup.md) | 本地问答接入 Claude Code Router (CCR) 说明 |
| [docs/PITFALLS.md](docs/PITFALLS.md) | 项目踩坑记录 |

</details>

---

## 引用、署名与开源协议

- 站内引用的 `vLLM` / `vLLM-Ascend` 源码片段遵循上游 `Apache-2.0` 协议，均标注固定 commit 与行号。
- 图形、立体剖面插画与实测基线来源说明见 [docs/wiki-assets-and-attribution.md](docs/wiki-assets-and-attribution.md)。
- 本项目基于 **[Apache-2.0 许可证](LICENSE)** 开源。
