---
id: vllm-ascend-repo-map
title: 源码目录地图：把文件放回推理架构
type: concept
summary: 用启动、调度、执行、模型、状态与通信职责定位目录，沿 Qwen3-8B / Qwen3-30B-A3B 标准路径与异构自研模型入口选择阅读起点，区分上游框架和 Ascend 适配。
legacyAnchors:
  沿-glm-执行路径读一组文件: 遇到异构自研模型时怎样跨目录定位
aliases:
  - 目录结构
  - 代码结构
  - 仓库结构
  - repo map
  - vllm_ascend 目录
  - vllm-ascend 目录地图
  - 子系统地图
  - csrc 目录
chapters:
  - '20'
order: 10
sources:
  - 'vllm-ascend@db701c1f:vllm_ascend/__init__.py#L38-L77'
  - 'vllm-ascend@db701c1f:vllm_ascend/platform.py#L450-L475'
  - 'vllm-ascend@db701c1f:vllm_ascend/worker/worker.py#L599-L666'
  - 'vllm-ascend@db701c1f:vllm_ascend/worker/model_runner_v1.py#L2287-L2427'
  - 'vllm-ascend@db701c1f:vllm_ascend/models/glm5_next.py#L2212-L2235'
  - 'vllm-ascend@db701c1f:vllm_ascend/worker/worker.py#L975-L988'
  - 'vllm-ascend@db701c1f:vllm_ascend/utils.py#L735-L820'
  - 'vllm@0fc695fc:vllm/v1/engine/core.py#L443-L482'
  - 'vllm-ascend@db701c1f:vllm_ascend/models/glm5_next.py#L2075-L2105'
  - 'vllm-ascend@db701c1f:vllm_ascend/ops/indexer_kpool_mla.py#L78-L84'
  - 'vllm-ascend@db701c1f:vllm_ascend/attention/indexer_kpool_mla_v1.py#L521-L545'
  - 'vllm-ascend@db701c1f:vllm_ascend/worker/model_runner_v1.py#L2585-L2607'
  - 'vllm-ascend@db701c1f:vllm_ascend/spec_decode/draft_proposer.py#L1-L16'
  - >-
    raw:sha256-10dbcc4643349133e9f0120ad2262ba67af079e40d1a3f711e124b76e0a52434.md#L1-L579
  - 'vllm@0fc695fc:vllm/v1/outputs.py#L298-L307'
  - >-
    raw:sha256-c4d240be638906b9d141ca9d17810839ab8ea41079c8e044744bded5188845ab.md#L1-L592
  - >-
    vllm@0fc695fc6d1d82e9a5ac6835ac8e4e1c83703665:vllm/v1/engine/core.py#L450-L463
  - 'vllm-ascend@7d825229:vllm_ascend/models/__init__.py#L78-L88'
  - >-
    vllm-ascend@7d825229:vllm_ascend/quantization/methods/w8a8/w8a8_dynamic.py#L94-L134
  - >-
    vllm-ascend@7d825229:vllm_ascend/ops/fused_moe/router/grouped_topk_router.py#L80-L128
  - 'vllm-ascend@7d825229:vllm_ascend/worker/v2/eplb.py#L37-L83'
  - >-
    vllm-ascend@7d825229:vllm_ascend/patch/platform/patch_use_v2_model_runner.py#L18-L42
  - 'vllm-ascend@c09d3e20:vllm_ascend/ec_manager/score_ec_manager.py#L1-L40'
  - 'vllm-ascend@c09d3e20:vllm_ascend/device/hardware_profile.py#L250-L382'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/v2/model_runner.py#L1-L40'
  - 'vllm-ascend@c09d3e20:vllm_ascend/models/__init__.py#L70-L100'
  - 'vllm-ascend@8d6180e2:vllm_ascend/observability/runtime_guard/__init__.py#L1-L16'
  - 'vllm-ascend@8d6180e2:vllm_ascend/mrv2_utils.py#L29-L89'
  - 'vllm-ascend@8d6180e2:vllm_ascend/worker/v2/model_runner.py#L144-L165'
  - 'vllm-ascend@8d6180e2:vllm_ascend/core/kv_cache_config_builder.py#L1-L40'
  - 'vllm-ascend@c09d3e20:vllm_ascend/platform.py#L247-L285'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L808-L835'
  - 'vllm-ascend@c09d3e20:vllm_ascend/patch/platform/patch_use_v2_model_runner.py#L18-L44'
  - 'vllm-ascend@c09d3e20:vllm_ascend/quantization/methods/w8a8/w8a8_dynamic.py#L80-L120'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ops/fused_moe/router/grouped_topk_router.py#L70-L114'
  - 'vllm-ascend@8d6180e2:vllm_ascend/worker/v2/model_runner.py#L120-L137'
  - 'vllm@ced6857a:vllm/v1/engine/core.py#L600-L609'
verified:
  - releases/v0.23.0
  - releases/v0.26.0rc
  - releases/v0.30.0
  - main
evidence: C
relations:
  - to: vllm-v1-shape
    kind: builds-on
    note: 先认识 EngineCore、Executor、Worker 与 Runner 的运行时协作，再按职责映射仓库目录
  - to: vllm-ascend-overview
    kind: builds-on
    note: 先认识上游框架和设备适配的协作
  - to: platform-plugin-registration
    kind: builds-on
    note: 入口文件 __init__.py 与 platform.py 的执行时机依赖插件发现与激活机制
  - to: request-call-chain
    kind: builds-on
    note: 用实际数据交接定位源文件
  - to: ascend-patch-system
    kind: builds-on
    note: >-
      目录地图将 patch/ 定位为适配已加载行为或登记表的目录，并以平台与 Worker
      导入路径作为阅读入口；补丁机制页解释这两条入口如何在运行时完成替换。
contradicts: []
updated: '2026-11-26'
origin: gap
rawSources:
  - >-
    raw/sha256-10dbcc4643349133e9f0120ad2262ba67af079e40d1a3f711e124b76e0a52434.md
  - >-
    raw/sha256-5ace96083c87b9f40f2b3889e57d367dada6771eaf2fa6ce0f34adf72aeaeb77.md
---

## 想找一段推理逻辑，先打开哪个目录？

源码目录地图把启动、调度、模型计算、状态管理和通信这些职责对应到具体文件。例如要查「调度计划怎样变成模型输入张量」，应该先打开 `worker/` 目录里的模型运行器（Runner），而不是一上来扎进几千行的模型结构文件。

运行时主线串联四个核心角色：**EngineCore**（在 CPU 上组织每步调度与结果更新）、**Executor**（把执行任务分发给各张卡上的 **Worker** 进程）、Worker 内部的 **Runner**（准备输入并驱动模型前向），最后由模型调用注意力后端与底层设备算子。启动配置与插件注册只在启动期为它们选定具体实现；跨卡通信和图捕获回放则按需接入对应路径，并非每次请求额外串联的独立站点（五层子系统全景地图见下文）。

## 为什么需要这张地图，阅读的代价在哪？

同一个推理问题往往跨越多个目录。沿用开篇的例子：要查调度结果如何变成输入，先在 worker/ 找 Runner 的输入准备，再沿它接收的数据回查上游调度；若直接从 models/ 开始读，看到的是输入已经备好后的计算，仍需返回去找准备过程。按职责选入口，能先把问题缩小到负责这次交接的文件。

代价是要继续跨文件、跨仓库核对构造和调用关系；找到目录只是确定起点。查清完整先后顺序时，沿[请求调用链「七站逐站」](request-call-chain.md#七站逐站从哪个函数进往下调谁)继续走，本图是它的全线源码附录；职责概览见[框架总览](vllm-v1-shape.md)。

## 上游保留哪些职责

vLLM 的 v1/engine 组织引擎迭代，v1/core 中有调度与缓存管理，v1/executor 封装执行方式。一次迭代由 EngineCore 调度、提交执行并更新结果。这些共同框架与 Ascend 插件协作；找完整调用链时需要同时打开两个仓库。

沿普通同步 `step()` 阅读时，要区分「发出调用」与「拿到结果」：调度器生成本轮计划后，`EngineCore` 先非阻塞提交 `execute_model`，顺手准备结构化输出所需的语法允许位掩码（`grammar_bitmask`），随后阻塞等待前向结果（启用异步批次队列 `step_with_batch_queue()` 时，提交与回收在相邻圈之间另有排队规则，见 [EngineCore](vllm-engine-core.md#批次队列下一圈的调度和这一圈的计算叠起来)）。非阻塞的只是提交动作，不代表后续取结果无需等待。


Ascend 的 core/ 提供部分调度或资源机制适配，不能因名称相同就把它当成整个 EngineCore，也不能断言它完全没有运行时推理逻辑。阅读时以实际类、派生关系和调用点确定职责。

## Ascend 目录与学习问题

进入 `vllm_ascend/` 之前，先用下面这张按 `v0.30.0`（直接树项 36 项，含 24 个子目录）到 `main`（直接树项 39 项，含 24 个子目录）整理的五层子系统地图建立全局心智，把各代目录与仓库根 `csrc/` 的位置一次看清：

```wiki-diagram
file: vllm-ascend-repo-map-fig-v030-subsystems
```

下表以 `v0.30.0` 为基准列出 `vllm_ascend/` 各路径（凡在四版间有增删迁徙的目录均直接标明版本与后继入口，仓库根 `csrc/` 另行标出）：

| 路径 | 主要阅读问题 | 从哪里接入（含版本迁徙） |
|---|---|---|
| `__init__.py`、`platform.py`、`ascend_config.py` | 实现怎样注册，配置怎样检查和解析 | 插件发现与启动配置 |
| `worker/` | 设备如何初始化，调度结果怎样变成输入张量 | `NPUWorker`；`v0.23.0`–`v0.30.0` 默认 `model_runner_v1.py`（均提供按环境变量启用的 `worker/v2/`），`main` 删除 MRV1、唯一保留 `worker/v2/model_runner.py` |
| `models/`（及仅 `v0.26.0rc` 存在的 `transformers_utils/`） | 特定模型的结构与配置类型如何表达 | `models/__init__.py` 架构登记，如 `v0.30.0` / `main` 的 `models/glm5next/`（历史 `db701c1f` 为单文件 `models/glm5_next.py`；`v0.30.0` 已移出 `transformers_utils/`） |
| `attention/`、`ops/` | 各层怎样解释状态并执行设备计算 | 层的后端绑定、算子分派或直接调用 |
| `distributed/` | 参与者编号（rank）与通信组怎样组织，数据怎样传递 | Worker 通信初始化、并行层与连接器 |
| `compilation/`、`xlite/` | 如何进行图变换与执行结构复用 | 配置选择、Runner 与图包装 |
| `patch/` | 哪些已加载的行为或登记表被适配 | 平台与 Worker 导入路径 |
| `model_loader/`、`quantization/` | 前者选择权重加载方式；后者解释量化权重的精度与布局 | 实际加载器与量化方案实现 |
| `spec_decode/`、`sample/`（`v0.23.0`–`v0.30.0` 顶层；`main` 迁入 `worker/v2/`） | 前者生成供后续验证的草稿候选；后者实现采样与候选验证 | `v0.30.0` 顶层目录；`main` 已移出顶层，改读 `worker/v2/spec_decode/` 与 `worker/v2/sample/` |
| `kv_offload/`、`simple_kv_offload/`（仅 `v0.23.0`–`v0.26.0rc`） | 早期版本中状态在设备内外怎样搬运 | `v0.30.0` 起顶层已移出这两项，KV 远端交互改走 `distributed/kv_transfer/` 等连接器（`main` 另增 `hisparse/` 与 `kv_trace/`） |
| `_310p/`、`device/`、`device_allocator/` | 310P 兼容实现、硬件能力档案（`hardware_profile.py`）与显存分配 | 硬件条件、能力门控与分配器选择 |
| `ec_manager/`、`observability/`（`v0.30.0` 起） | 编码器特征缓存管理（`score_ec_manager.py`）与指标/运行时守护（`main` 在 `observability/` 内扩出 `runtime_guard/`、`ms_metrics/`、`runtime_config/`） | 多模态编码缓存与运行期观测钩子 |
| 仓库根 `csrc/` | C++ / AscendC（昇腾 AI Core 核函数语言）原生自定义算子源码（`main` 移除 `csrc/attention/sparse_attention_score/` 与 `msa_index_score/`，新增 `csrc/engram_hixl/`） | `torch.ops._C_ascend` 扩展调用 |

同一目录常含互斥实现，须按当前配置分支继续追。`main` 分支已物理删除 `worker/model_runner_v1.py`（MRV1，第一代模型运行器），并由 `mrv2_utils.py` 收敛至 `worker/v2/model_runner.py`（MRV2，第二代模型运行器），详见[版本差异](#版本差异)。

## 沿标准模型（Qwen3-8B / Qwen3-30B-A3B）追读主线目录

初次顺读 `v0.30.0`（或 `main`）源码时，先拿结构规整的 `Qwen3-8B`（稠密分组查询注意力 GQA）与 `Qwen3-30B-A3B`（混合专家 MoE：每层 128 个可路由专家集合、单 token 选 8 个）走通四步，最不容易迷路：

- **① 启动注册与硬件档案**：从 `vllm_ascend/__init__.py` 看插件入口，进 `platform.py` 与 `device/hardware_profile.py` 看平台怎样识别设备能力、初始化 `ascend_config.py` 并选定 `NPUWorker`。
- **② Worker 与输入准备**：打开 `worker/worker.py`，再进入模型运行器（`v0.30.0` 默认 `worker/model_runner_v1.py`，`main` 统一为 `worker/v2/model_runner.py`），看调度器下发的计划结构体 `SchedulerOutput` 怎样拼成输入编号 `input_ids`、位置 `positions` 与块表（记录 KV 物理块映射的表）。
- **③ 模型层、注意力与专家算子（分三处定位）**：
  - **网络结构**：两款 `Qwen3` 直接复用上游 `vllm/model_executor/models/`（`qwen3.py` 与 `qwen3_moe.py`），不在 `vllm_ascend/models/` 另写副本；
  - **注意力与逐层 CustomOp**：标准非 310P 默认配置下，`platform.py` 将 GQA 层选向 `attention/attention_v1.py`（`AscendAttentionBackend`；310P 或显式后端配置会走对应分支），并通过上游可覆写基类 `CustomOp` 把归一化与旋转编码分派到 `ops/layernorm.py`、`ops/rotary_embedding.py`；
  - **专家计算**：`Qwen3-30B-A3B` 的 MoE 路由与分发汇聚落进 `ops/fused_moe/`（`moe_comm_method.py`、`token_dispatcher.py`、`moe_mlp.py`）。
- **④ 编译融合与图捕获**：最后进 `compilation/compiler_interface.py`、`compilation/passes/`（如 `head_dim=128` 满足候选登记条件的 `qknorm_rope_fusion_pass.py`，实际替换还看编译图与门控）与 `compilation/acl_graph.py`，核对编译改写与图回放。

## 遇到异构自研模型时怎样跨目录定位

当模型不在上游 `vllm/model_executor/models/` 内，而是由昇腾插件自带异构层与私有算子时，先找 `Worker / Runner` 调用方核准输入与返回契约，再进 `models/` 追层绑定与算子实现：

- **调用方入口与跨代返回协议**：先看 `worker/worker.py` 怎样接收调度计划，再按所读快照打开对应运行器（历史镜像 `db701c1f` 与 `v0.30.0` 默认读 `worker/model_runner_v1.py`；显式开启 V2 或在 `main` 下读 `worker/v2/model_runner.py`）核对[准备输入](prepare-inputs-flow.md)。前向执行后，Runner 可能返回普通输出、需等待 `get_output()` 就绪的异步输出对象、`None` 或流水线并行（PP）中间张量：当处于非末段 PP rank 且由内部执行器接力时，Worker 先把中间张量异步发往下一段——随后 **MRV2 直接返回 `None`**，而 **MRV1 会检查 `kv_connector_output`**（无连接器信息返回 `None`，有则返回携带连接器完成集合的空结果对象）。回到上游普通同步 `step()`，只有 `execute_model` 返回 `None` 时才会继续发起第二次 `sample_tokens` 采样调用（带批次队列的 `step_with_batch_queue()` 另有入队与延迟采样判定）。
- **模型文件迁徙、层绑定与平台早退守卫**：确认调用方后再进 `vllm_ascend/models/` 查架构注册。例如 GLM-5.3-Flash 在 `v0.30.0` 与 `main` 中已拆分为 `models/glm5next/` 目录，而在历史镜像 `db701c1f` 中则是单文件 `models/glm5_next.py`；其超连接（mHC）残差、核化线性注意力（KDA）与动态稀疏注意力（DSA）怎样绑定 `ops/`、`attention/` 与草稿生成入口（`v0.30.0` 的 `spec_decode/` 或 `main` 的 `worker/v2/spec_decode/`），统一见[接下来把模型放进推理引擎](glm-5-3-flash.md#接下来把模型放进推理引擎)。排查跨卡通信与 CANN（昇腾异构计算架构）下发流水时结合 `distributed/`、`utils.py` 与[昇腾算子下发流水与运行时调优](ascend-runtime-and-tuning.md)；读 `platform.py` 配置更新函数时，还要先看顶部早退守卫（遇到非 NPU 设备或尚无 `model_config` 会直接返回）。

## 常见误解

- **目录越大、文件越长就越重要？** 组件职责看它接什么、改什么、交什么，不看目录或行数大小。
- **目录表列出了整个仓库？** 它只是按职责挑的入口；路径跨目录或涉及表外文件时仍要沿调用追。
- **目录名就是完整调用链？** 目录只标代码位置，先后顺序由构造和调用决定；同名 `core` 在双仓职责不同。
- **注册是每轮计算的一站？** 插件与平台注册在启动期完成，在线推理只用选好的实现，两段应分开追。

## 对照源码

### 怎么开

先在[请求调用链](request-call-chain.md#七站逐站从哪个函数进往下调谁)确定站点，再按上表打开对应文件；目录地图本身无需运行开关。

### 会报什么错

找不到文件或同名类时，先按下面的版本表核对提交。实际推理异常则用[日志与 traceback 定位](request-call-chain.md#出问题时判断它停在哪一站)，沿最内层调用找原始报错。

### 开销和什么时候别开

阅读地图不改变推理开销。需要分析时延或显存时，应进入该站的机制页和实际执行路径，目录大小不能代替性能证据。

### 版本差异

按知识库四版本正式钉点核对 `vllm_ascend/` 直接树项（含子目录数）与 `csrc/` 结构：`v0.23.0`（`2c59ff10` / 配套 `vllm@0fc695fc`）、`v0.26.0rc`（`2ed6cbba` / `vllm@568afb3a`）、`v0.30.0` 主基线（`c09d3e20` / `vllm@ced6857a`）与 `main`（`8d6180e2` / `vllm@ba15685a`）。**本页 GLM-5.3-Flash 绑定算例读的是专用镜像 `db701c1f`（单文件 `models/glm5_next.py`），与社区四版目录化演进分别核对**，完整钉点见 [GLM 固定来源基线](../sources/glm-5-3-flash-baseline.md)。

| 目录与演进维度 | `v0.23.0`（`2c59ff10` / `0fc695fc`） | `v0.26.0rc`（`2ed6cbba` / `568afb3a`） | `v0.30.0`（`c09d3e20` / `ced6857a`） | `main`（`8d6180e2` / `ba15685a`） |
| --- | --- | --- | --- | --- |
| `vllm_ascend/` 直接树项与子目录 | 直接树项 **36 项**（含 **23 个目录**）：含 `_310p/`、`device/`、`kv_offload/`、`simple_kv_offload/`、`sample/`、`spec_decode/`、`flash_common3_context.py` | 直接树项 **36 项**（含 **24 个目录**）：新增 `transformers_utils/`，移除 `flash_common3_context.py` | 直接树项 **36 项**（含 **24 个目录**）：**新增 `ec_manager/`、`observability/`、`weight_switch/`、`config_utils.py`**；移出 `transformers_utils/`、`kv_offload/`、`simple_kv_offload/`、`memcache_comm_fence.py` | 直接树项 **39 项**（含 **24 个目录**）：**顶层新增 `hisparse/`、`kv_trace/`、`mrv2_utils.py`、`shared_engram.py`、`shared_engram_rdma.py`（5 项），移出顶层 `sample/`、`spec_decode/`（2 项，后继迁入 `worker/v2/`）[C36]**；`observability/` 内部扩出 `runtime_guard/`、`ms_metrics/`、`runtime_config/`（来源 27） |
| `worker/` 与 Model Runner | 默认 `worker/model_runner_v1.py`（MRV1）；已有按环境变量选择的 `worker/v2/` 补丁 | 默认 MRV1；保留按显式环境变量选择的 `worker/v2/` 补丁 | **`worker/v2/` 扩展完善**（与 `model_runner_v1.py` 并存，由 `patch_use_v2_model_runner.py` 按 `VLLM_USE_V2_MODEL_RUNNER` 控制，未设默认走 MRV1，来源 33；PP 非末段 MRV2 直回 `None` [C32]） | **物理删除 `worker/model_runner_v1.py`**，由 `mrv2_utils.py` 升格 `worker/v2/model_runner.py` 为唯一执行器 [C28] |
| `device/`、`ec_manager/` 与 `core/` | `device/device_op.py`；无 `ec_manager/`；`core/` 含 `scheduler_dynamic_batch.py` / `scheduler_profiling_chunk.py` | `core/` 删 `scheduler_dynamic_batch.py`，增 `batch_job_aware_scheduler.py` / `short_request_first_scheduler.py` | `device/hardware_profile.py` 硬件能力档案（来源 24）；`ec_manager/score_ec_manager.py`（来源 23）；`core/` 含 `dyntra_lb_scheduler.py` 与 `scheduler_profiling_chunk.py` | `core/` **删除 `scheduler_profiling_chunk.py` 与 `profiling_chunk_predictor.py`**，新增 `kv_cache_config_builder.py`、`kv_cache_dtype_handlers.py`（来源 30） |
| `models/`、`quantization/` 与 `ops/` | 维护分支无 GLM（镜像 `db701c1f` 为 `models/glm5_next.py`）；W8A8 在 `quantization/methods/w8a8_dynamic.py` | 无 GLM（有 Kimi K3） | 目录化拆出 `models/glm5next/`（来源 26）、`quantization/methods/w8a8/`（来源 34）、`ops/fused_moe/router/`（来源 35） | 延续目录化拆分与 `models/glm5next/`、`quantization/methods/w8a8/` 结构 |
| 根目录 `csrc/` 扩展 | 含 `batch_matmul_transpose/`、`moe/`、`attention/` 等 | 删 `batch_matmul_transpose/`，增 `attention/sparse_attention_score/` CPP | 含 `attention/sparse_attention_score/` 与 `attention/msa_index_score/` CPP | **删除 `csrc/attention/sparse_attention_score/` 与 `msa_index_score/` 目录**，新增 `csrc/engram_hixl/` |

表中对比的是逐提交源码树变化；目录导航本身没有运行开关或默认值。读代码时先确认所读快照，再按职责、符号与调用关系定位；插件注册和执行行为的版本对照见 [Ascend 总览](vllm-ascend-overview.md#版本差异)，下一页给出 [问题驱动的阅读方法](reading-vllm-ascend.md)。

### 源码位置

除上游条目与新补正式版/`main` 锚点外，下表行号属于 GLM 专用提交 `db701c1f`，对应页首 `sources` 列表。固定源码证据按职责分三组：启动配置与资源接入（来源 1、2、6、7）[C1]；执行调度与采样交接（来源 3、4、8、12、13、32、37）[C37]；模型层与注意力后端（来源 5、9、10、11、31）[C31]。

正文按职责选择阅读入口的建议，是把来源 8 的调度提交、来源 3 的 Worker 接收与委派、来源 4 的 Runner 前向、来源 5 的模型层计算放在一起比较后，组织出的阅读顺序 [I]。它用于缩小查找范围；具体执行仍沿当前配置的构造、调用和分支逐步核对，不把这张目录地图当作一次现场请求的调用记录。

| 本页结论 | 文件与定位 |
|---|---|
| 插件登记、权重加载器登记与平台配置 | \_\_init\_\_.py 第 38–77 行；platform.py 第 450–475 行（来源 1、2） |
| Worker 接收执行任务，Runner 做前向并交接采样 | worker/worker.py 第 599–666 行；worker/model_runner_v1.py 第 2287–2427 行（来源 3、4） |
| 混合层选择，以及 mHC、注意力和前馈的连接 | models/glm5_next.py 第 2075–2105、2212–2235 行（来源 9、5） |
| Worker 初始化通信组；按条件登记 CustomOp | worker/worker.py 第 975–988 行；utils.py 第 735–820 行，包含登记表、310P 与版本条件，以及最终注册调用（来源 6、7） |
| 上游组织调度、提交执行与更新结果 | vllm@0fc695fc 的 vllm/v1/engine/core.py 第 443–482 行（来源 8） |
| ops 层绑定 attention 后端 | ops/indexer_kpool_mla.py 第 78–84 行；attention/indexer_kpool_mla_v1.py 第 521–545 行（来源 10、11） |
| 草稿候选生成与采样、验证的分工 | spec_decode/draft_proposer.py 第 1–16 行；worker/model_runner_v1.py 第 2585–2607 行按是否有草稿元数据选择 sampler 或 rejection_sampler（来源 13、12） |

待核：实际部署环境中安装包是否与这些 Git 快照一致，仍需镜像内的提交和文件证据；本页只核对源码快照，不提供硬件运行结果 [!]。

固定 GLM Worker 会直接返回普通输出、异步输出或 None（见来源 3、15）；中间张量则要求不是 external_launcher 且不是最后一个 PP rank，再发给下一段。没有连接器输出时返回 None；连接器的两种完成集合均空时返回共享空输出，否则复制空输出并携带连接器信息。异步输出的 get_output 会等待就绪且只能调用一次，不能把“拿到异步对象”当成“设备已完成”。

固定 GLM 的平台配置更新遇到已指定其他设备，或尚无 model_config 时会提前返回（见来源 2）。阅读该函数时，应先判断是否经过这两道条件，不能把函数里所有改写都当作每次启动必然发生。

- 来源 17：`vllm@0fc695fc:vllm/v1/engine/core.py#L450-L463`；来源 18–22 为历史候选快照 `7d825229` 对照记录。
- `v0.30.0`（`c09d3e20` / `ced6857a`）与 `main`（`8d6180e2`）正式钉点的目录化拆分、注意力选路、PP 返回分支与 `worker/v2/` 迁徙见页首 `sources` 第 23–37 条。
