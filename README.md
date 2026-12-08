<div align="center">

# infra-lab · 《大模型推理之旅》

**把 vLLM 与 vLLM-Ascend 的底层执行链路、显存账本、多卡并行与线上排障，变成可交互、可验算、可逐行对照源码的开源推理实验室。**

[![License: MIT](https://img.shields.io/badge/License-MIT-black.svg)](LICENSE)
[![在线体验](https://img.shields.io/badge/在线体验-GitHub_Pages-087f73.svg)](https://bailancaptain.github.io/infra-lab/)
[![Baseline](https://img.shields.io/badge/vllm--ascend-v0.30.0_%7C_main-c78300.svg)](wiki/index.md)
[![Knowledge Base](https://img.shields.io/badge/知识库-206_篇源码词条_%7C_249_项参数-4c65b6.svg)](wiki/index.md)

[在线体验](https://bailancaptain.github.io/infra-lab/) · [全书总目](https://bailancaptain.github.io/infra-lab/#/?section=toc) · [知识星图](https://bailancaptain.github.io/infra-lab/#/wiki?view=graph) · [部署与排障工作台](https://bailancaptain.github.io/infra-lab/#/tools) · [3D 模型舞台](https://bailancaptain.github.io/infra-lab/#/model) · [3D 硬件透视](https://bailancaptain.github.io/infra-lab/#/hardware)

</div>

<p align="center">
  <img src="docs/assets/preview-cover.png" alt="infra-lab 3D 算力之城首页与全书总目" width="100%" />
</p>

---

## 为什么做这个项目

做大模型推理工程（尤其是面向 **vLLM** 与 **昇腾 NPU / vLLM-Ascend**）时，真正卡住进度的往往不是概念本身，而是下面三类具体问题：

- **显存账算不清**：标称 `64 GiB` 的昇腾 910B3，为什么进程可见总显存只有 `60.96 GiB`？为什么 `gpu_memory_utilization = 0.92` 建完 KV 池没有报错，却在 `ACLGraph` 录图阶段触发 `EZ9999` OOM？
- **多卡报错分不清主次**：8 卡推理满屏刷 `HCCL EI0002` 通信超时，究竟是网络故障，还是某一张卡先一步 OOM 或算子挂死拖垮了整个集合通信组？单机 8 卡、16-Die 与 32-Die `2× Atlas A3` 什么时候该切 PD 分离？
- **文档与源码对不上**：CLI 参数、`additional_config` 与环境变量跨版本静默改写或废弃，看二手总结永远差一层真相。

`infra-lab` 不需要本机具备 NPU、CANN 驱动或几十 GB 模型权重——打开浏览器，就能把每一步算清、看透，并逐行对齐到固定 commit 的真实源码。

---

## 核心模块

### 01 · 源码钉点知识库与导览星图

> **12 章 · 206 篇词条 · Core-26 必读主线 · 1,034 条因果边**

按一条推理请求的真实生命期组织全书主线（[从第 01 篇开始阅读](https://bailancaptain.github.io/infra-lab/#/wiki/request-overview)）：

```text
Tokenization → QKV / GQA / MLA → PagedAttention Block Table
  → 达芬奇 Cube / Vector 流水线 → HCCL 集合通信 → PD 分离 → 7 级冷启动显存画像
```

- **四版本源码钉点**：以 `vllm-ascend v0.30.0 (c09d3e20)` 与 `vllm (ced6857a)` 为主基线，同步标注 `v0.23.0`、`v0.26.0rc`、`v0.30.0`、`main` 四版演进与精确行号；右侧边栏锚定对应 AST 源码证据，点击即可高亮行号核对。
- **随读随问与全库直达**：阅读正文时可划词追问或复制引用、按 `/` 结合本篇源码深挖、用 `Ctrl+K` 跨篇章 / 昇腾参数 / 故障签名 / 工作台动作即时检索（粘贴含 `--api-key` 等凭据的启动命令时自动脱敏）。
- **交互式知识导览星图（[`/#/wiki?view=graph`](https://bailancaptain.github.io/infra-lab/#/wiki?view=graph)）**：围绕 206 篇词条与 1,034 条真实因果边提供三视角导览——**星系全景**（六大主题星云与一跳因果光弧）、**Core-26 主线脉络**（四站进阶轨道与分章导读）与 **53 项调参影响半径**（以参数为中心的放射因果图与联动机制表），并随浅色/深色主题同步切换。

<p align="center">
  <img src="docs/assets/preview-reader.png" alt="源码实证阅读器：正文机制推导、右侧 AST 源码行号核对与随文追问" width="100%" />
</p>

<p align="center">
  <img src="docs/assets/preview-galaxy.png" alt="交互式知识导览星图：星系全景、六大主题星云与因果依赖拓扑" width="100%" />
</p>

### 02 · 部署容量算账、Pareto 自动配参与因果排障工作台（[`/#/tools`](https://bailancaptain.github.io/infra-lab/#/tools)）

四站顶部共享一套版本、卡型与模型上下文；支持直接粘贴 `config.json`、`vllm serve` 启动命令、报错堆栈或 `/metrics` 自动识别进站，也内置 8 份真实生产病历一键回放。

| 站点 | 解决的工程问题 |
| --- | --- |
| **① 显存算账与 Pareto 配参** | 7 级冷启动显存账本（覆盖 Atlas A2 / A3 / 310P / 950DT）与 4K~32K 全集群多卡搜索，支持 32-Die `2× Atlas A3` PD 分离 Pareto 前沿求解、实测日志反向对账，并与 3D 硬件显存透视联动 |
| **② 启动命令体检与参数词典** | 基于 249 项昇腾参数词典与耦合规则，对单机与 PD 命令执行静态联检、跨参数冲突校验、静默改写拦截以及 `v0.30.0 → main` 版本升级核查 |
| **③ 多卡因果排障与 3D 机架回放** | 解析报错堆栈、CANN / HCCL 错误码与 `/metrics`，拆分首错根因与次生级联超时（如 Rank 3 `EZ9999` 拖垮全组 `EI0002`），在 3D 整机槽位回放传播链路并一键带命令回 ② 站修复 |
| **④ 生产故障实战闯关（8 关）** | 8 道源自源码守卫、910B3 真机实测与社区工单改编的排障关卡，先定位首错根因再修改启动命令通过确定性判卷 |

<p align="center">
  <img src="docs/assets/preview-workbench.png" alt="多卡因果排障工作台与 3D 整机故障传播回放" width="100%" />
</p>

<details>
<summary>展开查看：32-Die Atlas A3 PD 分离 Pareto 求解与 1:1 机制矢量图</summary>

<p align="center">
  <img src="docs/assets/preview-pareto.png" alt="32-Die Atlas A3 PD 分离 Pareto 前沿自动求解" width="100%" />
</p>

<p align="center">
  <img src="docs/assets/preview-diagram.png" alt="MoE 专家路由与通信机制 1:1 矢量图" width="100%" />
</p>

</details>

### 03 · 2D / 3D 交互推理实验室

- **712+ 张架构与硬件剖面矢量图**：涵盖注意力计算、KV 块表、MoE 通信、量化布局与芯片存储层级，全量通过真实浏览器几何校验（零越界、零重叠、清晰可读），支持灯箱缩放细读。
- **随文参数卡尺与公式标尺**：显存与并行核心篇章内嵌交互式 HBM / TP 卡尺（直接拖拽微调 `gpu_memory_utilization`、并发批次、序列长度与并行度并实时生成 CLI）、8 个 2D 交互沙盒以及 6 模式 `FormulaRuler`。
- **原生 3D 空间实验室与分屏停靠**：开场 3D 算力之城与 16 处内嵌 WebGL `WikiScene` 教学场景（支持 `Ctrl+\` / `⌘\` 将 3D 舞台或参数卡尺停靠至右侧分屏，边读推导边调参），配合独立的 [3D 模型逐层计算舞台（Qwen3-8B / GLM-5.3-Flash）](https://bailancaptain.github.io/infra-lab/#/model)（分步播放层内前向与张量流转，配交互式章节蓝图）与 [昇腾整机至晶粒五级透视](https://bailancaptain.github.io/infra-lab/#/hardware)（从整座机柜、节点主板、多卡互联逐级下钻至封装晶粒与片上存储层级）。

---

## 快速开始（零硬件离线运行）

阅读全部正文、知识导览星图、2D/3D 实验室、四站工作台与 `Ctrl+K` 全文搜索，**不需要 NPU、CANN 驱动、模型权重或外部源码仓**。

**环境要求**：Node.js `22.21+` 或 `24.5+`，pnpm `10.x`（参见 [`package.json`](package.json)）。

```bash
# 1. 安装依赖
pnpm install --frozen-lockfile

# 2. 构建知识索引并启动开发服务器（默认 http://localhost:5173）
pnpm wiki:build
pnpm dev
```

生产构建产物输出至 `dist/`，可直接托管至 GitHub Pages 或任意静态站点：

```bash
pnpm build
pnpm preview
```

### 可选：CLI 检索、只读 MCP 与本地问答服务

```bash
# 命令行同源检索 206 篇词条与昇腾参数
pnpm -s wiki:find "ACL Graph"

# 启动只读 MCP 服务，供 Claude Code / Codex / Cursor 等外部 Agent 查库
pnpm wiki:mcp

# 同时启动前端 (:5173) 与本地问答/审阅服务 (:8790)
pnpm dev:all
```

- 外部 Agent 查库与 MCP 配置说明：[`wiki/AGENTS-GUIDE.md`](wiki/AGENTS-GUIDE.md)
- 本地问答接入 Claude Code Router (CCR) 说明：[`docs/wiki-ccr-setup.md`](docs/wiki-ccr-setup.md)

---

## 目录结构与依赖边界

```text
infra-lab/
├── src/
│   ├── design/        # 亮/暗双主题设计 token 与基础样式
│   ├── sim/
│   │   ├── catalog/   # 249 项昇腾参数词典、耦合谓词与版本生命周期
│   │   ├── pareto/    # 多卡集群与 32-Die PD 分离 Pareto 求解器
│   │   └── ...        # 7 级显存算账、CLI 体检、因果排障与闯关判卷
│   ├── timeline/      # 时序与事件轨迹模型
│   ├── viz2d/         # 2D 交互可视化与标尺组件
│   ├── content/       # 知识库 Schema、全文检索索引与内容清洗
│   └── app/           # React 19 页面、阅读器、星图、工作台与 3D 场景
├── wiki/              # 206 篇 Markdown 词条、712+ 份图定义与版本 seeds
├── server/            # 可选本地问答与审阅工作流后端
├── scripts/           # 知识构建、图编译、几何校验、行号审计与 MCP
├── tests/             # Playwright 端到端测试套件
└── docs/              # 写作与 3D 验收标准、实测基线与工程文档
```

源码严格遵守单向依赖边界（由 `pnpm check:deps` 守护）：

```text
design ← sim ← timeline ← viz2d ← content ← app
```

---

## 常用校验命令

```bash
pnpm check                  # 全量静态门禁：依赖边界、知识索引、Lint、图表编译、内容校验与类型检查
pnpm test:unit              # Vitest 单元测试
pnpm test:integration       # Vitest 知识库与构建集成测试
pnpm wiki:svg-geometry      # Chromium 真实渲染矢量图几何校验
pnpm wiki:gaps --check      # 扫描概念引用缺口
pnpm build                  # 生产构建（输出至 dist/）
pnpm test:e2e               # Playwright 浏览器端到端验收
```

---

## 参与贡献、文档索引与开源协议

欢迎提交勘误、补充新版本/新卡型规则或完善源码词条，贡献流程见 **[`CONTRIBUTING.md`](CONTRIBUTING.md)**。

<details>
<summary>维护者规范与工程文档索引</summary>

| 文档 | 说明 |
| --- | --- |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | 贡献流程、PR 门禁与提 Issue 规范 |
| [`docs/wiki-writing-standard.md`](docs/wiki-writing-standard.md) | 知识库写作、版本基线与 2D 图表规范 |
| [`docs/3d-teaching-standard.md`](docs/3d-teaching-standard.md) | 教学 3D 场景验收标准 |
| [`wiki/HANDBOOK.md`](wiki/HANDBOOK.md) | 知识库 Schema 与维护工作流 |
| [`wiki/AGENTS-GUIDE.md`](wiki/AGENTS-GUIDE.md) | 外部 Agent 只读查库指南（直读 / `wiki:find` / MCP） |
| [`docs/PLAN.md`](docs/PLAN.md) | 产品演进基线与课程编号索引 |
| [`docs/DESIGN.md`](docs/DESIGN.md) | 视觉设计系统规范 |
| [`docs/HANDOFF.md`](docs/HANDOFF.md) / [`docs/HANDOFF-LLM-WIKI.md`](docs/HANDOFF-LLM-WIKI.md) | 主干与知识库运维交接文档 |
| [`docs/wiki-ccr-setup.md`](docs/wiki-ccr-setup.md) | 本地问答接入 Claude Code Router (CCR) 说明 |
| [`docs/PITFALLS.md`](docs/PITFALLS.md) | 项目工程踩坑记录 |

</details>

- 站内引用的 `vLLM` 与 `vLLM-Ascend` 源码片段遵循上游 `Apache-2.0` 协议，均标注固定 commit 与行号。
- 图形、立体剖面插画与实测基线来源说明见 [`docs/wiki-assets-and-attribution.md`](docs/wiki-assets-and-attribution.md)。
- 本项目基于 **[MIT 许可证](LICENSE)** 开源。
