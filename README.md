# infer-lab · 《大模型推理之旅》

> 无需 NPU、无需驱动、无需模型权重——面向 **vLLM 与 vLLM-Ascend** 的源码级交互知识库、无界力导向知识导览星图、2D/3D 空间实验室，以及昇腾多卡部署算账、Pareto 自动配参与因果排障工作台。

[![License: MIT](https://img.shields.io/badge/License-MIT-111315.svg)](LICENSE)
[![GitHub Pages](https://img.shields.io/badge/在线体验-GitHub_Pages-087f73)](https://bailancaptain.github.io/infer-lab/)
[![Baseline](https://img.shields.io/badge/vllm--ascend-v0.30.0_%7C_main-c78300)](wiki/index.md)
[![Node](https://img.shields.io/badge/Node-22.21%2B_%7C_24.5%2B-4c65b6)](package.json)

### 在线直达

- 🌐 **3D 算力城市首页与四幕两馆总目**：<https://bailancaptain.github.io/infer-lab/>
- 🌌 **无界力导向「知识导览星图」（206 篇 · 1,034 因果边）**：<https://bailancaptain.github.io/infer-lab/#/wiki?view=graph>
- 📖 **源码实证阅读器（Core-26 必读主线 · 12 章 206 篇）**：<https://bailancaptain.github.io/infer-lab/#/?section=toc>（[第 01 篇直达](https://bailancaptain.github.io/infer-lab/#/wiki/request-overview)）
- 🛠️ **部署算账、Pareto 自动配参与因果排障工作台**：<https://bailancaptain.github.io/infer-lab/#/tools>
- 🧊 **原生 3D 空间实验室**：[模型逐层计算（Qwen3 / GLM）](https://bailancaptain.github.io/infer-lab/#/model) · [昇腾整机与芯片微架构透视](https://bailancaptain.github.io/infer-lab/#/hardware)

---

## 项目实景预览

| 3D 算力城市首页与四幕两馆总目（浅色暖宣纸） | 无界力导向「知识导览星图」（深色四阶阳极玄武岩） |
| :---: | :---: |
| ![3D 算力城市首页](docs/assets/preview-cover.png) | ![无界力导向知识导览星图](docs/assets/preview-galaxy.png) |

| 双栏源码实证阅读与三位一体随手即问 | 四阶阳极玄武岩深色排障台与 3D 故障机架 |
| :---: | :---: |
| ![源码实证阅读与随手即问](docs/assets/preview-reader.png) | ![深色排障台与 3D 故障机架](docs/assets/preview-workbench.png) |

<details>
<summary>查看更多实景截图（多卡集群 Pareto 自动求解与 1:1 矢量剖面图）</summary>

| 32-Die Atlas A3 PD 分离毫秒级 Pareto 求解 | 1:1 编辑矢量架构与机制图 |
| :---: | :---: |
| ![多卡集群 Pareto 自动求解](docs/assets/preview-pareto.png) | ![MoE 机制矢量图 1:1 阅读效果](docs/assets/preview-diagram.png) |

</details>

---

## 核心能力

### 1. 四幕两馆知识体系、无界知识星图与双光学主题
- **四幕两馆 · 206 篇源码实证词条**：按「第一幕 穿过模型 → 第二幕 穿过推理系统 → 第三幕 突破单卡极限 → 第四幕 真实生产落地」与「独立全案馆 · 速查字典馆」编排，提炼 **Core-26 必读主线**。以 `vllm-ascend v0.30.0 (c09d3e20)` + `vllm (ced6857a)` 为主基线，同时标注 `v0.23.0` / `v0.26.0rc` / `v0.30.0` / `main` 四版演进与精确行号；右侧边注栏实时锚定 AST 源码证据，点击即在 `420px` 抽屉内高亮行号核对。
- **无界力导向「知识导览星图」**：全屏无拘束观测台，采用确定性多体力导向引擎排布 **206 篇节点与 1,034 条真实因果边**，渲染六大星云团簇与 3 阶星等光环；支持光标中心滚轮缩放、**4 级连续语义 LOD 零省略号防碰撞标注**、节点拖拽引力丝线、六星云交互筛选与 `340px` 毛玻璃标本卡一跳漫游。
- **双光学材质主题**：提供 **浅色暖宣纸** 与 **深色四阶阳极暖玄武岩**（`#0B0D11` 下沉槽 → `#0F1117` 画布 → `#161A23` 纸面 → `#1C212C` 浮层，配香槟钛主按钮与枪灰键帽），全站矢量图、代码槽与 3D WebGL 舞台零反色滤镜无缝融边。

### 2. 三位一体零打扰「随手即问」体系
- **底栏 `38px` 毛玻璃追问浮条**：居中贴合正文阅读脊柱，附随文上下文例题与 `/` 快捷键直达；通过 `IntersectionObserver` 在正文游标卡尺与 3D 播放条进入底部区域时自动退让避让，静态离线构建自动切换为全库检索与本页 AST 源码直通入口。
- **正文划词微浮标**：划选正文任意关键句即在选区上方 `8px` 弹出 `28px` 实墨微浮标（`✦ 问这段机制 | 复制引用 | 查源码`），自动挂载 `引用自 §章节 · 篇章` 可关闭引文芯片并定位源码锚点。
- **`Ctrl+K` 五域搜问一体直通**：覆盖「全部 · 知识篇章 · 昇腾参数 · 故障签名 · 工作台动作」五域纯静态离线检索；输入自然语言问题或零命中时自动置顶 **`✦ 直接向知识库问答深挖`** 一键直达，粘贴含 `--api-key` 等凭据的启动命令时自动彻底脱敏。

### 3. 多层 2D / 3D 交互视觉与随文实验台
- **712+ 张几何门禁守护矢量与立体剖面图**：采用暖矿物语义色系，涵盖 `PLATE` 立体剖面微缩场景与 `FIG` 架构/时序/张量/量化图，支持全屏灯箱缩放，并由 Chromium 真实渲染门禁保证零越界、零碰撞、字号 `≥ 12px`。
- **随文游标卡尺、交互沙盒与 6 模式公式尺**：核心显存与并行篇章内嵌精工游标卡尺 `LabSpecimen`（直接横向拖拽微调 `u / B / L / TP` 并实时生成 CLI）、8 个精选 2D 交互沙盒与 6 模式 `FormulaRuler`。
- **原生 3D 空间实验室与 `Ctrl+\` 分屏停靠**：开场 **3D 算力城市封面**（6 座可点选地标）+ **16 处内嵌 WebGL `WikiScene`**（支持 `Ctrl+\` / `⌘\` 将 3D 场景或卡尺停靠至右侧分屏边读边调），配合独立 `/#/model`（Qwen3 / GLM 逐层计算）与 `/#/hardware`（昇腾整机至芯片微架构下钻）入口。

### 4. 四站式工作台与 249 项昇腾参数真单源引擎（`/#/tools`）
顶部共享一套机器上下文（版本 / 卡型 / 模型），支持粘贴 `config.json`、`vllm serve` 命令、报错堆栈或 `/metrics` 自动识别进站，亦内置 8 份真实生产病历一键回放：

| 站点 | 解决的工程问题 |
| --- | --- |
| **① 算容量与 Pareto 配参** | 7 级冷启动显存账本（覆盖 A2 / A3 / 310P / 950DT）+ 4K~32K 全集群多卡搜索，支持 **32-Die `2× Atlas A3` PD 分离毫秒级 Pareto 前沿求解**、日志反向对账与 3D 硬件显存透视联动 |
| **② 配参体检与 249 项参数雷达** | 基于 `src/sim/catalog/` **249 项昇腾参数真单源目录**，执行单机/PD 命令静态联检、跨参数耦合谓词校验、静默改写拦截与 `v0.30.0 → main` 版本升级核查 |
| **③ 三窗因果排障与 3D 机架回放** | 粘贴报错堆栈、CANN/HCCL 错误码或 `/metrics`，三窗联动拆分主故障与次生级联超时（如 Rank 3 `EZ9999` 诱发群卡 `EI0002`），在 3D 整机槽位回放传播链路并一键带命令回 ② 站修复 |
| **④ 故障实战闯关（8 关）** | 8 道源自源码守卫、910B3 真机实测与社区工单改编的生产排障关卡，先定位首错根因再亲手修订启动命令通过确定性判卷 |

---

## 本地运行（零 NPU 离线可用）

阅读全部正文、知识导览星图、2D/3D 实验室、四站工作台与 `Ctrl+K` 全文搜索**不需要 NPU、驱动、权重文件或外部源码仓库**。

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
│   ├── design/        # 浅色暖宣纸 / 深色四阶阳极暖玄武岩设计 token 与样式
│   ├── sim/
│   │   ├── catalog/   # 249 项昇腾参数真单源目录与版本生命周期派生
│   │   ├── pareto/    # 32-Die PD 分离与多卡集群 Pareto 毫秒级求解器
│   │   └── ...        # 显存算账、CLI 体检、旋钮冲突引擎、排障日志与闯关判卷
│   ├── timeline/      # 时序与事件轨迹模型
│   ├── viz2d/         # 2D 交互可视化组件
│   ├── content/       # 知识库 Schema、全文索引、2D 交互注册与安全清洗
│   └── app/           # React 19 页面、阅读器壳层、力导向星图、随手即问、工作台与 3D 视图
├── wiki/              # 206 篇 Markdown 正文、712+ 份图 YAML/SVG、版本 seeds 与只读指南
├── server/            # 可选本地问答与审阅工作流后端
├── scripts/
│   ├── lab/           # 并发拓扑 DAG 构建与全站校验门禁（pnpm check）
│   └── ...            # 知识构建、图编译、SVG 几何验收、源码行号审计与 MCP 脚本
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
pnpm check                  # 并发拓扑 DAG 门禁：check:deps + wiki:build + biome + diagrams + content + wiki:lint + typecheck
pnpm test:unit              # Vitest 单元测试套件
pnpm test:integration       # Vitest 知识库与构建集成测试
pnpm wiki:svg-geometry      # Chromium 真实渲染几何校验（零越界 / 零碰撞 / 字号 ≥12px）
pnpm wiki:gaps --check      # 扫描概念引用缺口
pnpm build                  # 生产构建（输出至 dist/）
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
- 本项目基于 **[MIT 许可证](LICENSE)** 开源。
