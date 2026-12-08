# infra-lab 全库文档深度整改指南与复用提示词

本文沉淀了我们在 `request-journey`、`core-cli-params` 及前 26 篇全库精审复盘中定位出的 6 条写作与配图根因，以及一套可直接复用的单页/分批整改提示词。目标不是“修过 lint”，而是把每一篇概念与调优页打磨到**比互联网上所有公开讲解都更清晰、更完整、零事实错误**。

---

## 一、必须避开的 6 条写作与配图病根

1. **视角倒挂（受旧稿残骸束缚）**：从“旧稿里有什么碎片”出发打补丁，而不是从“一个真人工程师带着什么问题打开这页”出发设计主线，导致前半截残缺（如单卡显存只提 5 个参数、漏掉 EP/量化/录图/HCCL）、后半截又突然塞进无关的源码边角料。
2. **规则反客为主**：把“旧事实守恒”理解成“不敢动旧结构”，越补越像 300 行法务合订本；或者被打回后走到另一极端——一刀砍掉一半干货、删图、缩水成一行一条的空壳目录。**守的是已核实的真知识不丢，不是守旧骨架。**
3. **把“讲人话”做成表面修辞**：用模糊日常词替代精确系统部件（把 `API Server` 叫成“网关”）；用公众号式对比钩子吹大本页主题（“跑通并不难，真正决定并发的是这五个旋钮”）；为了故事顺口随手编造 `GiB/ms` 数字。
4. **信息层级混炒**：把「决策全景地图」「第一性原理因果」「源码级排雷字典」搅成一根长文，初学者被边缘约束劝退，老手又嫌主线残缺。
5. **混入过时/NVIDIA 旧常识且缺少对抗式质询**：互联网公开博客充斥着 `torchair_graph_config`、`ascend_scheduler_config`、`gpu_memory_utilization` 默认 `0.9`、“加 TP 必提速”等过时或仅限 CUDA 的说法。自动门禁只查行号存在和 SVG 不重叠，**绝不能替代站在昇腾工程师立场的逐句挑刺**（实践证明使用跨模型独立只读审阅——如 Neon 写作 + Carbon 审阅——能显著提升 P1/P2 检出率）。
6. **配图保守惯性（把“不乱删好图”做成“旧框图一动不动”）**：只修旧图里的数字或错别字，却对多进程/多模块全景、跨进程协议时序、摘流恢复、多轨流水线等场景里残存的早期 `layout: figure` 竖条框图（`820–900px`）原封不动跳过，或正文新搭了五层架构却不补全景图，导致读者看不到本站最新的 **`1160px` T1 系统架构蓝图 / T2 双栏协议时序图 / T3 等比例甘特时间轴**。

---

## 二、全库整改复用提示词（直接复制给后续会话）

```text
请按以下标准精审并重构指定页面（不搞百页流水线，每批精磨 1～3 篇，每篇都必须达到“比互联网上所有公开讲解都更好懂、零事实错误”的标杆水准）：

【前置约束】
1. 先通读 `docs/wiki-writing-standard.md`、目标页面全文、其版本切片 `wiki/slices/<id>.yaml`、引用的全部 SVG/YAML 图，以及本站真实数据档案（如 `wiki/sources/ascend-910b3-measured-baseline.md` 与绑定原始快照 `wiki/raw/sha256-98d6d73e...`）。
2. 所有代码行为、参数名、默认值、报错与限制，必须直接查本地钉死仓库验证（当前活跃四版本窗：`v0.30.0` 主基线 `vllm@ced6857a + vllm-ascend@c09d3e20`、`v0.32.0rc` `5df63a72 + 8b228fa5`、`v0.34.0` `62d4bc3c + 4fdaeb39`、`main` `65ada0c4 + d9945916`，最新以 `wiki/seeds/vllm-ascend*.yaml` 为准），严禁凭通用 LLM 记忆或 NVIDIA CUDA 习惯套写昇腾。
3. 不受旧稿骨架束缚，但遵守“真知识零丢失”（旧事实五出口守恒）与规则五（冻结 3D `wiki-scene` 及绑定 GLM 算例单独成节、零跨标尺混算）：原有已核实的源码细节、互斥规则、工具/闯关入口、全部外部入站锚点（重命名 H2 必补 `legacyAnchors`）与真正讲清机制的既有好图不得随意砍掉。

【第一步：动笔前先在内部回答“范围、第一性原理与配图升级四问”】
1. 读者带着什么真实工程问题打开这页？他按什么顺序思考决策？
2. 决定这个问题的**完整因素全集**是什么？（本页详讲哪部分、哪部分链往哪篇专页，绝不把子集写成全集，也不把本页主题吹成“真正决定一切”。）
3. 读者读完前两屏能否建立完整心智模型并自己推导出因果，而不是死背口诀？
4. **配图升级核查（必答，破除保守惯性）**：逐张盘点本页现有图是 `layout: figure` 还是 `mode: "native-svg"`、画布宽是 `820–900px` 还是 `1160px`——哪些既有高密度 `native-svg` / `PLATE` / 已升 `1160px` 好图应原样保留，哪些**多进程系统全景、跨进程/分布式协议时序、摘流恢复、多轨流水线或新立全景架构**仍停留在早期 `layout: figure` 竖条框图（或无图）而**必须主动重绘升级为最新 `1160px` T1/T2/T3 架构图**？

【第二步：按“五层递进结构 + 8+1 最新视觉架构”组织正文与配图（按题材灵活适配，不套八股）】
- 第一层 · 全景地图 / 决策顺序：30 秒立住完整边界与核心要素全集（如调参页按真实上线顺序覆盖全部主要参数家族；机制页先分清参与部件与进程边界），不遗漏关键维度，不写公众号式夸大钩子。
- 第二层 · 物理因果与真机/源码实证：用本站真机实测（如 910B3 Dense `Qwen3-8B` + MoE `Qwen3-30B-A3B` 对照）和精确源码机制讲穿因果，直接破除常见反直觉误区；绝不编造伪装成真机账单的假 GiB/ms 数字。
- 第三层 · 零跳步推演 / 破案：用 1 个干净具体的小算例或执行链把“为什么改 A 会反噬 B / 为什么默认值是这个数”推到底，让读者换组数字也能自己算。
- 第四层 · 按危害分级的排雷表 + 场景配方：按“静默失效（最危险）→ 运行期炸雷 → 启动期硬拦截”分层呈现跨模块暗坑，并给出可直接照抄、逐行写清理由的真实场景命令（每个 `bash` 围栏只放 1 条 `vllm serve` 以保留“看 3D 切分 / 送去体检”交互按钮）与交互工具入口；`## 生产边界与防坑速查表` 必须位于 `## 对照源码` 之前。
- 第五层 · 文末折叠 `## 对照源码`：正文保持干净零 `[C#]` 角标与零 commit 哈希，直接把 `### 源码位置` 紧贴在 `## 对照源码` 下并引用 `上方版本切片`（因为 `composePageWithVersionSlice` 会把四版切片注入其上方）；合并角标 ≤ 30 且 `[C]` 占比 < 80%，`S/C/M` 均须带编号，若新增 `rawSources` 须确认 `origin` 不为 `direct`。
- **最新 `1160px` T1/T2/T3 架构图升级铁律（对齐 `docs/wiki-writing-standard.md` 8+1 图谱）**：
  - **T1 系统架构蓝图（`mode: "native-svg"`, `width <= 1160px`）**：适用多进程/多仓/多平面/分层运行时全景；必含**顶部双行节点+边语义图例、虚线进程/主机域、无状态逻辑与长寿命 `STATE` 分区、底部横切基座层、节点三层微排版、连线白底胶囊协议标签**（样板：`engine-processes.svg`、`vllm-ascend-overview-fig-two-repo-map.svg`、`dp-ep-groups.svg`）。
  - **T2 双栏协议时序图（`mode: "native-svg"`, `width <= 1160px`）**：适用跨进程调用、P/D 租约、中止、优雅摘流与时钟边界；必含**左栏规则/分级速查梯 + 右栏控制面/数据面角色生命线、彩色激活柱、编号阶段色带、实线同步/虚线异步、同步屏障与回滚分支**（样板：`pd-disaggregation.svg`、`sleep-mode-fig-levels-and-wakeup.svg`、`request-teardown-fig-abort-lifecycle.svg`）。
  - **T3 等比例多轨硬件甘特时间轴（`width <= 1160px`）**：适用异步调度、多流并发、流水线气泡（样板：`async-scheduling-fig-overlap-placeholder.svg`）。
  - **X0 禁画区与工程要求**：纯文字“常见误解 vs 真相”与参数速查归回 Markdown 表格；严禁在图底硬拼“2–3 张大文字总结卡 + 铁律条”；严禁画整幅外层底框；全站暖纸矿物语义色系（`src/design/tokens.css`），字号严格 `≥ 12px`；大 SVG 分块写入避免流式超时。
  - **画图前必读样板源码 + 旧图切轨规则**：动笔写 `1160px` SVG 前，**必须先 `read_file` 对应样板 SVG 全文**（T1 必读 `engine-processes.svg` 或 `vllm-ascend-overview-fig-two-repo-map.svg`，T2 必读 `pd-disaggregation.svg` 或 `sleep-mode-fig-levels-and-wakeup.svg`，T3 必读 `async-scheduling-fig-overlap-placeholder.svg`），直接复用同套 `<defs>`、色系、字号阶梯与排版骨架，禁止凭文字规则盲画；**凡将旧 `layout: figure` 图升级为手写 `1160px` 原生图，必须同步把同名伴生 `.yaml` 改写为 `mode: "native-svg"` + `size: [1160, <h>]` + 精确源码 `pins`**，否则 `pnpm wiki:diagrams --check` 会报错或重绘覆盖。

【文笔与可读性铁律（保深度不丢文采）】
- 像十年实战经验的架构师在白板前从容讲课：先落真实工程现场与直觉，再引出参数和公式；严禁把“反驳旧稿的辩护腔”（如“从来不是某几个开关”“远不止 X 个”）或“本文带你走完五件事”的目录官腔写进开篇，commit 哈希留给文末 `## 对照源码`。
- 短句优先，消灭 100 字以上括号嵌套压缩长句：括号里装不下的条件，拆成独立自然句；散文讲因果，表格只做速查收口，绝不连着堆“大表 + 压缩逗号列表”；有序列表内嵌套块公式须缩进 3 空格避免打断 CommonMark `<ol>`。
- 命令行配方保证复制即跑：严禁在 bash 续行符 `\` 后挂行尾 `#` 注释破坏语法，把取值理由写成命令下方精炼的“为什么这样配”。

【第三步：写完后必须执行“对抗式工程师 5 问”逐句质询（推荐跨模型独立只读审阅，如 Carbon）】
1. 主语准不准？（每个动作是否严格归属真实进程/部件，绝不把 API Server 混叫成网关、把前端反分词判停混叫成调度器判停。）
2. 范围全不全？（凡说“影响 X 的参数/因素有……”，是否漏掉 EP、量化、KV 量化、录图档位、HCCL 缓冲等同等权重项？）
3. 有没有照搬 CUDA 或旧版常识？（每条默认行为与性能规律是否与 `v0.30.0` 源码及 `910B3` 真机实测一致？）
4. 图文是否 100% 咬合、图型是否到位？（图内短标签有没有为了省字歪曲原意？数字口径是否和正文完全一致？**多进程/协议时序/架构全景场景里是否还遗留着早该升级为 `1160px` T1/T2/T3 的早期 `layout: figure` 竖框图？**）
5. 读者体验是否真正提升？（前两屏不靠删硬货也能一目了然，老手往下读能查到全部深水区暗坑。）

【第四步：交付前硬验证】
- 必须跑通：`pnpm wiki:build`、`pnpm wiki:lint`（0 错误 0 告警）、`pnpm wiki:diagrams --check`、`pnpm check:content`、`pnpm wiki:audit`、`pnpm wiki:gaps --check`、`pnpm wiki:svg-geometry <改过或新增的图>`、`pnpm typecheck`、`pnpm lint`、`pnpm build` 及相关 Vitest 测试（注意开发服务勿与 Vitest 抢 `workflow.lock`）。
- 必须用 Playwright / 浏览器实际渲染查看改过的页面与每一张图（含 `1160px` 宽图 1:1 展示与全屏 Lightbox 缩放），逐张截屏人工核验确认零重叠、零溢出、零裸公式、零报错；改动暂不 `git push`。
```

---

## 三、全库分批整改顺序与当前进度（2026-12-06）

先以 `core-cli-params.md` 与 `request-journey.md` 立住标杆，后续按风险与读者入口优先级分批推进（每批 2～3 篇）：

1. **第一梯队（10 篇 · 已全部验绿 ✅）**：`hf-model-anatomy`、`ascend-model-onboarding`、`ascend-env-and-serve`、`v030-release-baseline`、`ascend-runtime-and-tuning`、`inference-benchmarking`、`aisbench-and-evalscope`、`inference-capacity-and-reliability`、`inference-troubleshooting`、`inference-performance-troubleshooting`。
2. **第二梯队（7 篇 · 已全部验绿 ✅）**：`kv-cache-memory-profiling`、`acl-graph`、`tensor-parallel`、`expert-parallel`、`pd-disaggregation`、`cluster-infrastructure-and-storage`、`request-call-chain`。
3. **第三梯队首批（9 篇 · 已全部验绿 ✅）**：`npugraph-ex`、`npu-worker-lifecycle`、`pipeline-parallel`、`quantization`、`chunked-prefill`、`data-parallel`、`eplb`、`sleep-mode`、`prefix-caching`（另同步新增 `v0.34.0 / main` 7 篇正式参数页，全站正式参数页 `38 → 45`）。
4. **下一优先专项 · 最新 `1160px` T1/T2/T3 架构图补强批次（针对前 26 篇中残存旧 `layout: figure` 框图的高价值页面）**：
   - `request-call-chain`（T1 `1160px` 三进程架构蓝图 + T2 `1160px` 七站跨进程双栏协议时序图，替代旧 `figure` 竖框）
   - `ascend-runtime-and-tuning`（新建 T1 `1160px` 昇腾五层运行时全景架构蓝图）
   - `inference-capacity-and-reliability`（T2 `1160px` 计划摘流 vs 突然故障双栏恢复时序图，升级旧 `inference-recovery-flow`）
   - `inference-benchmarking`（T2 `1160px` 五层首响时钟边界双栏时序图，升级旧 `inference-metrics-events`）
   - `pipeline-parallel`（T1/T3 `1160px` 跨段移交与气泡比例时间轴图，升级 `880×1084` 旧竖图）
   - `expert-parallel`（T1 `1160px` MoE EP 分发/计算/聚合与单 8 卡故障域架构蓝图，升级 `880×1036` 旧竖图）
   - 后续按需补强 `inference-troubleshooting`、`npu-worker-lifecycle` 及剩余第三梯队专题页。
