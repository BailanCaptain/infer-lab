# infra-lab 全库文档深度整改指南与复用提示词

本文沉淀了我们在 `request-journey`、`core-cli-params` 及前 26 篇全库精审复盘中定位出的 6 条写作与配图根因，以及一套可直接复用的单页/分批整改提示词。目标不是“修过 lint”，而是把每一篇概念与调优页打磨到**比互联网上所有公开讲解都更清晰、更完整、零事实错误**。

---

## 一、必须避开的 6 条写作与配图病根

1. **视角倒挂（受旧稿残骸束缚）**：从“旧稿里有什么碎片”出发打补丁，而不是从“一个真人工程师带着什么问题打开这页”出发设计主线，导致前半截残缺（如单卡显存只提 5 个参数、漏掉 EP/量化/录图/HCCL）、后半截又突然塞进无关的源码边角料。
2. **规则反客为主**：把“旧事实守恒”理解成“不敢动旧结构”，越补越像 300 行法务合订本；或者被打回后走到另一极端——一刀砍掉一半干货、删图、缩水成一行一条的空壳目录。**守的是已核实的真知识不丢，不是守旧骨架。**
3. **把“讲人话”做成表面修辞**：用模糊日常词替代精确系统部件（把 `API Server` 叫成“网关”）；用公众号式对比钩子吹大本页主题（“跑通并不难，真正决定并发的是这五个旋钮”）；为了故事顺口随手编造 `GiB/ms` 数字。
4. **信息层级混炒**：把「决策全景地图」「第一性原理因果」「源码级排雷字典」搅成一根长文，初学者被边缘约束劝退，老手又嫌主线残缺。
5. **混入过时/NVIDIA 旧常识且缺少独立上下文证伪**：互联网公开博客充斥着 `torchair_graph_config`、`ascend_scheduler_config`、`gpu_memory_utilization` 默认 `0.9`、“加 TP 必提速”等过时或仅限 CUDA 的说法。自动门禁只查行号存在和 SVG 不重叠，**绝不能替代在全新无历史上下文会话中站在昇腾工程师与初学者立场的只读证伪**（单模型开启干净只读子会话即可消除大部分自写自审盲区；本地配有多模型时也可作为可选渐进增强）。
6. **配图套路化与脱节（或盲目重画存量好图，或留着点数对不上的坏图）**：动笔前必须盘点既有配图——已把机制讲清的好图、`PLATE` 插画与冻结 `wiki-scene` 3D 场景原样保留；对正文讲 $N$ 点图只画一半、角色命名与正文打架、图底硬拼大块文字总结卡、或多进程/跨进程协议全景缺失视觉锚点的坏图，按题材选用紧凑机制图或 `1160px` T1/T2/T3 架构图精准升级（单算子几何与局部机制不盲目升大图）。

---

## 二、全库整改复用提示词（直接复制给后续会话）

```text
请按以下标准精审并重构指定页面（不搞百页流水线，每批精磨 1～3 篇，每篇都必须达到“比互联网上所有公开讲解都更好懂、零事实错误”的标杆水准）：

【前置约束】
1. 先通读 `docs/wiki-writing-standard.md`、目标页面全文、其版本切片 `wiki/slices/<id>.yaml`、引用的全部 SVG/YAML 图，以及本站真实数据档案（如 `wiki/sources/ascend-910b3-measured-baseline.md` 与绑定原始快照 `wiki/raw/sha256-98d6d73e...`）。
2. 所有代码行为、参数名、默认值、报错与限制，必须直接查本地钉死仓库验证（当前活跃四版本窗：`v0.30.0` 主基线 `vllm@ced6857a + vllm-ascend@c09d3e20`、`v0.32.0rc` `5df63a72 + 8b228fa5`、`v0.34.0` `62d4bc3c + 4fdaeb39`、`main` `65ada0c4 + d9945916`，最新以 `wiki/seeds/vllm-ascend*.yaml` 为准），严禁凭通用 LLM 记忆或 NVIDIA CUDA 习惯套写昇腾。
3. 不受旧稿骨架束缚，但遵守“真知识零丢失”（旧事实五出口守恒）与规则五（冻结 3D `wiki-scene` 及绑定 GLM 算例单独成节、零跨标尺混算）：原有已核实的源码细节、互斥规则、工具/闯关入口、全部外部入站锚点（重命名 H2 必补 `legacyAnchors`）与真正讲清机制的既有好图不得随意砍掉。

【第一步：动笔前先列“3 行微型意图卡”（不搞繁琐大表，对齐后再落笔）】
1. **体裁原型**：本页属于 A（数学/算子/模型结构）、B（运行时机制/资源池/并行调度）、C（运维排障/评测）还是 D（参数/源码参考）？
2. **保留资产**：旧稿中哪几段好正文、哪几张好图（含 `.webp` `PLATE`）、哪个冻结 3D `wiki-scene` 或真机表**原样保留**？哪些历史标题需写入 `legacyAnchors`？
3. **一贯标尺与配图 1:1 分工**：前半程直觉推演用哪套唯一算例角色一镜到底？后半程如何衔接到 `Qwen3-8B / Qwen3-30B-A3B` 主基线？每张图与正文哪几条困境/步骤 1:1 对应，遮住正文单看图能否独立读懂因果？

【第二步：按“四类体裁原型 + 六条认知不变量 + 8+1 视觉图谱”单声道统稿（绝不套固定模板）】
- **首屏与文末零复读**：H1 下方已渲染 `fm.summary`，正文首段严禁加粗重抄一遍 `summary`；文末取消复读机式的 `## 常见误解`（易混相邻概念在讲到该处时就地对比），也废除除 `## 对照源码` 外的一切固定结尾 H2 标题名：
  - 原型 A（数学/算子/模型结构）：退化反例 → 最小几何/数值手算（可配 3～6 行清晰 Python 伪代码）→ 形状开销与昇腾融合算子边界，**不硬塞 `vllm serve` 命令或排错表**；
  - 原型 B（运行时机制/资源池/并行）：朴素方案瓶颈 → 一套微缩算例一镜到底 → 控制面/执行面链路 → 主基线推演与 910B3 实测印证 → **仅在存在用户侧开关、静默覆盖或高频报错时**按主题自拟配置与报错核对节（每个 `bash` 围栏只放 1 条 `vllm serve` 以保留“看 3D 切分 / 送去体检”交互按钮）；
  - 原型 C（运维排障/评测）：零寒暄直入症状分诊树或决策表 → 首取证据命令 → 根因分支与止损处置 → 回链原型 A/B 机制专页；
  - 原型 D（参数/源码/开发参考）：精确事实表与四版差异先行 → 代码改写路径与代价。
- **正确性边界留正文，可选旁白进页边注**：凡漏看就会算错、配错、误判的条件（例外混合架构、`TP > n_kv` 复制拐点、未实测边界）必须明写在主干正文；不影响算对的术语渊源、教学简写说明或极窄源码分支自然沉入 GFM 页边注 `[^id]`。
- **文末折叠 `## 对照源码`**：正文保持干净零 `[C#]` 角标与零 commit 哈希，直接把 `### 源码位置`（或精炼核验小节）紧贴在 `## 对照源码` 下并引用 `上方版本切片`；合并角标 ≤ 30 且 `[C]` 占比 < 80%，`S/C/M` 均须带编号，若新增 `rawSources` 须确认 `origin` 不为 `direct`。
- **按题材选配图（8+1 视觉图谱，不盲目升大图，也不留坏图）**：
  - **T1 系统架构蓝图（`mode: "native-svg"`, `width <= 1160px`）**：适用多进程/多仓/多平面运行时全景（样板：`engine-processes.svg`、`vllm-ascend-overview-fig-two-repo-map.svg`、`dp-ep-groups.svg`）。
  - **T2 双栏协议时序图（`mode: "native-svg"`, `width <= 1160px`）**：适用跨进程调用、P/D 租约、中止、优雅摘流与时钟边界（样板：`pd-disaggregation.svg`、`sleep-mode-fig-levels-and-wakeup.svg`、`request-teardown-fig-abort-lifecycle.svg`）。
  - **T3 等比例多轨硬件甘特时间轴（`width <= 1160px`）**：适用异步调度、多流并发、流水线气泡（样板：`async-scheduling-fig-overlap-placeholder.svg`）。
  - **紧凑机制/张量/立体剖面图（`760–900px`）**：单算子几何、资源池分块与局部状态机保持紧凑高信息密度画幅（样板：`paged-attention-specimen-16slots-jam.svg`、`paged-attention-specimen-cutaway.svg`、`rope.svg`）。
  - **X0 禁画区与工程要求**：纯文字概念对比与参数速查归回 Markdown 表格；严禁在图底硬拼“2–3 张大文字总结卡 + 铁律条”；严禁画整幅外层底框；全站暖纸矿物语义色系（`src/design/tokens.css`），字号严格 `≥ 12px`；写原生 SVG 前先读对应样板 SVG 源码，升级旧 `layout: figure` 时同步更新同名 `.yaml` 为 `mode: "native-svg"` + 精确源码 `pins`。

【文笔与可读性铁律（清水白描，保深度不丢质感）】
- 平实精准直陈因果：主语严格归属真实进程/部件（不把 `API Server` 糊叫成“网关”），去除空洞硬汉修辞与口头禅；不把“反驳旧稿的辩护腔”或“本文带你走完五件事”的目录官腔写进开篇。
- 短句优先，消灭超长多重括号法务句；命令行配方严禁在续行符 `\` 后挂行尾 `#` 注释破坏语法；整篇文章由单一主笔会话（`Author`）统一落笔与修订，杜绝拼贴感。

【第三步：新开全新无历史上下文只读会话执行独立证伪（模型无关，单模型子会话或异构模型均适用）】
- **`Verifier`（只读源码证伪）**：仅喂入新稿、旧稿与钉死 commit 源码/切片，核查 ① 主语、标识符、默认值、分支条件、报错文案是否与 `v0.30.0` 及四版切片 100% 一致（零 CUDA 旧常识混入）；② 公式算术与图文数字是否一致；③ 旧事实五出口是否零无证丢失。*边界红线：不越界强改文风或要求加八股章节；冷门特例与主干流畅度冲突时，统一沉入单句自然限定、页边注 `[^id]` 或 `## 对照源码`。*
- **`ColdReader`（初学者冷读与双视口视觉核验）**：只看渲染后页面与截图，核查 ① 前两屏是否零复读 `summary`、零未解释黑话突袭；② 算例推演是否零跳步、图文点数与角色名是否 1:1 对齐、遮住正文单看图能否自解释；③ 交回 `Author` 单声道合并修订（最多 2 轮硬收敛）。

【第四步：交付前硬验证（含双视口实机浏览器验收）】
- 必须跑通：`pnpm wiki:build`、`pnpm wiki:lint`（0 错误 0 告警）、`pnpm wiki:diagrams --check`、`pnpm check:content`、`pnpm wiki:audit`、`pnpm wiki:gaps --check`、`pnpm wiki:svg-geometry <改过或新增的图>`、`pnpm typecheck`、`pnpm lint`、`pnpm build` 及相关 Vitest 测试（注意开发服务勿与 Vitest 抢 `workflow.lock`）。
- 必须在真实浏览器分别切到 **`~840px`（窄屏/分屏视口）** 与 **`~1440px`（桌面三栏视口）** 实际操作并截屏核验：确认配图零重叠/零溢出/无异常横向滚动条、页边注在双视口下均可见且点击「定位正文」准确居中高亮宿主段落、交互组件点选正常、控制台零报错；改动暂不 `git push`。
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
