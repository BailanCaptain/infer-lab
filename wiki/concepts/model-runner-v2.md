---
id: model-runner-v2
title: Model Runner V2：常驻设备缓冲、异步调度与从可选到统一的执行引擎演进
type: concept
origin: direct
summary: >-
  Model Runner V2 把每步状态从主机重排迁往固定请求行与常驻设备缓冲：以 AscendInputBuffers 预留步内切片空间、用 UVA 承载请求历史 token 编号并按索引异步收集，模块化承接 PCP 与上游控面 EPLB；v0.30.0 按环境变量开启，main 已统一为唯一执行路径。
aliases:
  - MRV2
  - NPUModelRunnerV2
  - VLLM_USE_V2_MODEL_RUNNER
  - AscendInputBuffers
  - AscendRequestState
  - AscendPCPManager
  - AscendEPLBController
  - apply_v2_model_runner_config_patch
chapters:
  - '10'
order: 42
sources:
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L193-L195'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L509-L517'
  - 'vllm-ascend@c09d3e20:vllm_ascend/patch/platform/patch_use_v2_model_runner.py#L18-L49'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/v2/model_runner.py#L135-L170'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/v2/model_runner.py#L349-L393'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/v2/model_runner.py#L789-L845'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/v2/input_batch.py#L29-L85'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/v2/states.py#L24-L46'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/v2/block_table.py#L29-L60'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/v2/pcp_manager.py#L44-L70'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/v2/eplb.py#L20-L70'
  - 'vllm-ascend@c09d3e20:vllm_ascend/platform.py#L952-L999'
  - 'vllm-ascend@c09d3e20:vllm_ascend/platform.py#L1075-L1085'
  - 'vllm-ascend@c09d3e20:vllm_ascend/platform.py#L1639-L1658'
  - 'vllm-ascend@c09d3e20:docs/source/developer_guide/Design_Documents/model_runner_v2_eplb.md#L16-L90'
  - 'vllm-ascend@c09d3e20:docs/source/user_guide/release_notes.md#L9-L10'
  - 'vllm@ced6857a:vllm/config/vllm.py#L674-L724'
  - 'vllm@ced6857a:vllm/v1/worker/gpu/input_batch.py#L19-L41'
  - 'vllm@ced6857a:vllm/v1/worker/gpu/states.py#L9-L51'
  - 'vllm-ascend@2c59ff10:vllm_ascend/worker/worker.py#L160-L164'
  - 'vllm-ascend@2ed6cbba:vllm_ascend/worker/worker.py#L498-L501'
  - 'vllm-ascend@8d6180e2:vllm_ascend/mrv2_utils.py#L29-L89'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/model_runner_v1.py#L371-L375'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L698-L735'
  - 'vllm-ascend@c09d3e20:vllm_ascend/patch/platform/patch_eplb.py#L204-L239'
  - 'vllm-ascend@c09d3e20:vllm_ascend/platform.py#L974-L1017'
  - 'vllm-ascend@c09d3e20:vllm_ascend/platform.py#L1636-L1658'
  - 'vllm-ascend@8d6180e2:vllm_ascend/worker/worker.py#L589-L618'
verified:
  - releases/v0.23.0
  - releases/v0.26.0rc
  - releases/v0.30.0
  - main
evidence: C
relations:
  - to: npu-model-runner
    kind: variant-of
    note: MRV2 是第一代单体 NPUModelRunner（MRV1）的模块化换代实现，用常驻设备缓冲替代每步宿主重排，main 已彻底收敛至本页架构
  - to: prepare-inputs-flow
    kind: builds-on
    note: V1 在宿主侧组装输入批与注意力元数据的逐项步骤见该页，本页展开 V2 常驻缓冲的替代路径
  - to: async-scheduling
    kind: builds-on
    note: 异步调度让主机提前准备下一步，本页说明为什么 CPP 异步与部分新特性必须建立在 MRV2 之上
  - to: context-parallel
    kind: builds-on
    note: 理解 PCP 预填充上下文并行的序列切分原理后，回看本页的 AscendPCPManager 局部/全局批映射
  - to: eplb
    kind: builds-on
    note: 专家负载均衡策略与搬迁参数见该页，本页划清 MRV1 环境变量控面与 MRV2 上游控制面的互斥边界
contradicts: []
updated: '2026-11-26'
---

**Model Runner V2（简称 MRV2）**是 vLLM 与 vLLM Ascend 新一代**单卡模型运行器**，用来替代把所有职责塞进单个大文件的第一代运行器（Model Runner V1，简称 MRV1）。它住在每张卡的设备执行角色 `Worker` 里，专门负责拼输入、跑前向与采样（不同于引擎核心 `EngineCore` 里负责跨卡广播计划的 `Executor`）。高并发把单步耗时压到毫秒级后，旧版每步在主机 CPU 上反复搬动整张请求表再拷往 NPU 的准备时间很容易反超计算本身。MRV2 改走**“固定状态行、预留常驻缓冲、按索引取行”**：请求在存活期内占住固定行（例如请求 A 住第 7 行、C 住第 2 行，见 [V2 索引收集示意](npu-model-runner.md#model-runner-v2-为什么要重新组织状态)），每步只需按实际顺序索引（如 `[2, 7]`）读取并写入预分配好的设备缓冲。

用一个单机张量并行 `TP=4` 跑 **`Qwen3-8B`** 的小例子体会差别：假设 4 条在途请求进入逐词生成（decode）阶段，本步各算 1 个切词单元（token），共 4 个输入位置。旧版 MRV1 要先在 CPU 大表里增删压紧请求行，再把这 4 个位置的编号、位置与整批块表重新打成连续数组拷到 NPU。换成 MRV2 后，输入张量与块表基表在启动期就已常驻 NPU：CPU 每步只更新变动的序列长度计数、把本步请求行映射索引（`idx_mapping`）经 `async_copy_to_gpu` 异步拷上卡，再由设备侧轻量核就地填好前 4 格有效区间；只要满足静态图（[ACL Graph](acl-graph.md)）回放门控，就能直接沿固定显存地址回放。

## 为什么需要从 MRV1 演进到 MRV2？

先对照同一轮生成步在两代运行器里的工程分工。在 [NPUModelRunner](npu-model-runner.md)（MRV1）中，数千行逻辑集中在 `vllm_ascend/worker/model_runner_v1.py`，CPU 通过 `NPUInputBatch`（V1 主机侧持久批次表）维护全量请求行：每步先在 `_update_states` 增删改请求，再在 `_prepare_inputs` 串行打包输入编号、位置与块表拷往 NPU（见[输入拼装流程](prepare-inputs-flow.md)）。一旦叠加预填充上下文并行（**PCP**，把长提示词切到多卡并行算）、专家并行负载均衡（**EPLB**，按专家热度动态搬迁权重副本）或混合状态模型，所有特判都得挤进同一个巨型类。

MRV2 把这条路径拆成职责清晰的模块目录 `vllm_ascend/worker/v2/`，直接继承上游 vLLM 的 V2 `GPUModelRunner`，只在昇腾硬件语义不同的边界做薄层子类覆写：

```wiki-diagram
file: mrv2-fig-v1-vs-v2
```

对照上图，两代运行器在五个工程维度上的分工变化收束如下：

| 对比维度 | MRV1（`model_runner_v1.py`） | MRV2（`worker/v2/`）与工程收益 |
|---|---|---|
| 代码组织与对齐 | 单体大类，大量方法整段复制自上游 V1 并做昇腾改写 | 拆分为 `states`、`input_batch`、`block_table`、`pcp_manager`、`eplb`、`aclgraph_utils`、`spec_decode` 等子模块薄继承上游 V2 |
| 请求状态存放 | CPU 侧 `NPUInputBatch` 维护全量请求元数据与历史 token | `AscendRequestState` 继承上游用 **UVA**（统一虚拟寻址，允许设备按虚拟地址直读锁页主机内存）承载 `[max_num_reqs, max_model_len]` 请求历史编号表 `all_token_ids`，并以 `torch.from_numpy` 暴露共享底层存储的 `num_computed_tokens_cpu` 视图 |
| 输入缓冲与块表 | 每步在 CPU 整理 NumPy 数组再做主机到设备（**H2D**）拷贝 | `AscendInputBuffers` 在 NPU 预分配常驻缓冲，`AscendBlockTables` 用 **Triton**（Python 侧设备核编程语言）核在设备侧算 `slot_mapping`，契合命中门控时的固定地址图回放 |
| KV Cache 共池边界 | 声明 `supports_standardized_shared_kv_backing = True` 承接紧凑布局 `Attention + Mamba`，其余多组保留私有分配缩放 | 同声明共享底板能力，并额外解锁合格全注意力与滑动窗口注意力共池（`can_share_full_and_sliding_kv_cache`），按昇腾连续 K/V 与 2 MiB 对齐切出视图，缓解多组池间碎片 |
| 扩展能力边界 | 仅留旧 `DYNAMIC_EPLB`；不支持 PCP、路由专家回传与动态分块流水并行配异步调度 | 原生接入 `AscendPCPManager`、`AscendEPLBController`、统一投机解码目录与跨实例键值传输器（`kv_connector`），承接高阶并行主干 |

## 常驻设备缓冲与异步调度怎样配合？

MRV2 能压低每步 CPU 准备耗时并配合 [ACL Graph](acl-graph.md) 录图回放，关键在 `AscendInputBuffers` 的“启动预分配、步内就地切片”机制。上游基类 `InputBuffers` 在启动期一次性在设备侧分配好最大容量张量，包括 `input_ids`（长 `max_num_tokens`）、`positions`、`is_padding`、`query_start_loc`、`seq_lens` 与 `dcp_local_seq_lens`。每步不再重新分配显存，只需更新 CPU 侧序列长度、异步搬入映射索引并由设备核就地填好有效区间；满足图门控时即可沿固定显存地址回放（常驻缓冲与 Host 下发流水的配合见[昇腾算子下发流水与运行时调优](ascend-runtime-and-tuning.md)）。

昇腾在此基础上做了三处精准适配，而不是另起炉灶：

- **为 FIA `FULL` 图模式预留补齐边界格**：`AscendInputBuffers` 释放基类长度为 `max_num_reqs + 1` 的 `query_start_loc`，重分配为 `max_num_reqs + 2`。多出的 1 格专门给昇腾融合推理注意力算子（**FIA**）在整图（`FULL`）尾端补齐边界时使用，仍落在新缓冲合法范围内。
- **共享内存 CPU 视图桥接注意力后端**：当前昇腾注意力元数据构造仍需在 CPU 读取序列长度与已算 token 数。`AscendInputBuffers` 分配 `seq_lens_cpu` 并以 `.numpy()` 暴露共享底层内存的 `seq_lens_np`（每步由 `_update_seq_lens_cpu` 刷新）；`AscendRequestState` 则用 `torch.from_numpy` 包装 `num_computed_tokens_np` 成 CPU 张量视图，免去同一份计数在 NumPy 与 Tensor 之间二次复制。
- **与 [异步调度](async-scheduling.md) 协同**：开启异步调度时，调度器不等上一轮采样结果完全回 CPU 就先排下一轮。MRV2 在 `prepare_inputs` 里用 `async_copy_to_gpu` 异步搬运请求行映射索引 `idx_mapping`，并结合批次执行描述符（`BatchExecutionDescriptor`，记录本步图模式、档位请求数与 token 数的结构）对齐补齐宽度与有效草稿数。在 `v0.30.0` 上，同时开启基于画像的动态分块流水并行（CPP，即 `profiling_chunk_config`，见 [Dynamic Chunked PP](dynamic-chunked-pp.md)）与 `async_scheduling` 时，平台校验会直接拦截 MRV1 并要求启用 MRV2。

## PCP 与 EPLB 如何在 MRV2 中边界清晰地集成？

在 MRV1 时代，上下文并行和专家负载均衡曾因直接插桩在执行器内部而导致维护冲突；MRV2 把这两项高耦合特性抽离成独立管理器，严格划定了“上游控面 vs 昇腾数据面”的职责边界：

```wiki-diagram
file: mrv2-fig-pcp-eplb
```

1. **PCP 上下文并行（`AscendPCPManager`）**：开启 **PCP**（`prefill_context_parallel_size > 1`）时，长提示词被切分到多个 PCP 通信进程（rank）并行做 Prefill。`AscendPCPManager` 先经 `get_global_graph_num_reqs` 算出跨 rank 一致的图档位，再构建冻结对象 `AscendPCPAttentionContext`，成对保存全局批 `global_batch` / `global_slot_mappings` 与本卡局部切片及还原索引 `hidden_restore_idx`。到了 `sample_tokens` 阶段，只要 `execute_model_state` 非空，即便当前卡处于流水线并行（PP）非末段（`not self.is_last_pp_rank`），Runner 也会先把 `execute_model_state.input_batch` 切回 `pcp_manager.global_batch`，保证跨段接收与后处理沿用全局行序。`v0.30.0` 下 MRV1 不支持 PCP，未开 MRV2 而设 `prefill_context_parallel_size > 1` 会在启动期抛 `ValueError`。
2. **EPLB 专家负载均衡（`AscendEPLBController`）**：MRV2 直接继承上游 `EPLBController` 复用窗口统计、策略求解与后台异步重排，仅在三个边界做昇腾适配：
   - **搬迁面**：若用户显式指定 `eplb_config.communicator` 则直接使用；仅在自动选择路径下，才在所有专家并行（EP）rank 之间对绑定一致性求共识——全员解析出同一类昇腾高速互联（**HIXL**，零拷贝单边读通信库）绑定时选 `hixl`，任一 rank 缺失或绑定类别不一致则回退 `torch_gloo` CPU 中转。
   - **控制面**：批首按 `load_collection_phase`（`all` / `prefill` / `decode`，供 `STAIR` 分级搬迁策略过滤）决定本批是否记账。
   - **数据面**：每层 MoE 经路由适配器将逻辑专家 ID 映射为本地物理专家 ID，后台搬完后于主线程步间原地刷新专家状态容器 `AscendEplbState`。相应地，MRV2 独立拦截旧 `DYNAMIC_EPLB` / `EXPERT_MAP_RECORD` 环境变量、非白名单 `eplb_config` 字段及弹性 EP 混用。

## `v0.30.0` 按需开启 vs `main` 彻底统一

很多人读了上游 vLLM 源码后容易误判昇腾默认开的究竟是 V1 还是 V2。下图把跨仓与跨版三条开关决策以及 `v0.30.0` 的五类强制 MRV2 场景放在一起对照：

```wiki-diagram
file: mrv2-fig-version-switch
```

- **上游 `vLLM v0.30.0`**：未设 `VLLM_USE_V2_MODEL_RUNNER` 时，除要求 `HAS_TRITON` 为真且未命中不支持特性清单外，还会校验 HiSparse、watermark、ROCm 架构等门控，全部通过才默认返回 `True`（启用 MRV2）。
- **`vLLM Ascend v0.30.0`（默认主基线）**：补丁 `patch_use_v2_model_runner.py` 覆写了 `VllmConfig.use_v2_model_runner`——**仅读环境变量，未设时显式返回 `False`（默认 MRV1）**。只有导出 `VLLM_USE_V2_MODEL_RUNNER=1`，`NPUWorker` 才实例化 `worker/v2/model_runner.py`。
- **社区 `main` 分支**：`model_runner_v1.py` 等 V1 文件已物理删除，`mrv2_utils.py` 通过 `apply_v2_model_runner_config_patch()` 将开关恒定覆写为 `True`（纯多模态编码器模型另走 `MMEncoderModelRunner`）。旧脚本若残留 `VLLM_USE_V2_MODEL_RUNNER=0`，启动直接抛 `ValueError`（升级清点见 [v0.30.0 升级与避坑清单](v030-release-baseline.md)；多模态特征缓存接线见[多模态视觉编码与特征缓存](multimodal-encoder-cache.md#上游单级引用计数-vs-昇腾-scoreencodercachemanager-与-main-接线边界)）。

而在 `v0.30.0` 中，为 **`Qwen3-30B-A3B`** 等模型开启以下五类特性时已硬性要求导出 `VLLM_USE_V2_MODEL_RUNNER=1`，否则启动直接抛 `ValueError`：

1. 开启预填充上下文并行（`prefill_context_parallel_size > 1`）；
2. 在昇腾 950（A5）上运行 `DeepseekV41ForCausalLM` 或 `DeepseekV41DSparkModel`（细节见 [DeepSeek-V4.1-Flash](deepseek-v4-1-flash.md)）；
3. 开启路由专家回传（`enable_return_routed_experts`）；
4. 同时开启动态分块流水线 `profiling_chunk_config` 与异步调度 `async_scheduling`；
5. 使用 MRV2 新控面 EPLB（`--enable-eplb` 配 `load_collection_phase` / `stair_config`）。

## 常见误解

- **误解一：“装了 `triton-ascend`，`v0.30.0` 就会跟上游 vLLM 一样自动切到 MRV2。”**
  错。`vllm-ascend@v0.30.0` 的 `patch_use_v2_model_runner.py` 屏蔽了上游自动开启逻辑。未设 `VLLM_USE_V2_MODEL_RUNNER=1` 时默认仍走 MRV1，触发 PCP 等特性时也不会自动切换，而是报错退出。
- **误解二：“MRV2 是昇腾自己另写的一套全新 Runner，和上游 vLLM 互不相干。”**
  恰恰相反，MRV2 的首要目标就是缩小两仓分叉。昇腾 `v2/model_runner.py` 直接继承上游 `GPUModelRunner` 并经 `torch_cuda_wrapper` 复用状态更新、图管理与采样编排。昇腾只在 FIA `query_start_loc +2`、CPU `seq_lens_np` 视图、连续 K/V 与 2 MiB 对齐以及 PCP/EPLB 边界处覆写。
- **误解三：“切到 MRV2 后还能继续用 `DYNAMIC_EPLB=1` 控专家均衡。”**
  错。`DYNAMIC_EPLB` 与 `EXPERT_MAP_RECORD` 属于 MRV1 私有路径；在 MRV2 下设置它们会被 `_validate_eplb_config` 直接拦截，必须取消这两个环境变量并改用上游标准 `--enable-eplb` 入口。
- **误解四：“升到 `main` 后只要设 `VLLM_USE_V2_MODEL_RUNNER=0` 就能随时回退 MRV1。”**
  错。`main` 分支已物理删除 `model_runner_v1.py`，显式传 `0` 会触发 `apply_v2_model_runner_config_patch()` 抛出 `ValueError`。若确需停留在 MRV1，须使用 `releases/v0.30.0` 或更早支持 V1 的历史分支（如 `v0.26.0rc`）。

## 对照源码

### 怎么开与如何核验

```bash
# 1. 在 v0.30.0 上显式启用 Model Runner V2（以 Qwen3-30B-A3B 开启 EPLB 为例）
export VLLM_USE_V2_MODEL_RUNNER=1
vllm serve /path/to/Qwen3-30B-A3B \
    --tensor-parallel-size 4 \
    --enable-expert-parallel \
    --enable-eplb \
    --additional-config '{"eplb_config":{"load_collection_phase":"decode"}}'

# 2. 启动日志核验：出现下述提示说明已实例化 worker/v2/model_runner.py
grep -E "npu model runner v2|Model Runner V2" serve.log
```

- **核验开关与实例化入口**：`NPUWorker.__init__` 缓存 `self.vllm_config.use_v2_model_runner`（来源 1），随后在 `init_device()` 分支导入 `vllm_ascend.worker.v2.model_runner.NPUModelRunner` 并打印 `npu model runner v2 is in developing` 日志（来源 2）。在 `v0.30.0` 上，该属性被 `patch_use_v2_model_runner.py` 覆写为纯环境变量控制（未设置时返回 `False`）[C3]，覆盖了上游 vLLM 结合 `HAS_TRITON`、HiSparse、watermark、ROCm 架构与不支持特性自动求值的逻辑[C17]（官方发布说明亦明确 `v0.30.0` 默认 V1、下一版切换 V2[S16]）。
- **核验常驻缓冲、UVA 请求历史与共享视图**：`AscendInputBuffers` 继承上游 `InputBuffers`（来源 18），把 `query_start_loc` 扩至 `max_num_reqs + 2`（多 1 格预留补齐边界）[D][C7]，并维护共享内存的 `seq_lens_cpu` / `seq_lens_np`（每步由 `_update_seq_lens_cpu` 更新，并以 `async_copy_to_gpu` 异步搬运 `idx_mapping`，来源 6）；`AscendRequestState` 继承上游以 UVA 承载 `[max_num_reqs, max_model_len]` 请求历史编号表 `all_token_ids` 的 `RequestState`（来源 19），并以 `torch.from_numpy` 暴露共享底层存储的 `num_computed_tokens_cpu`[C8]；`AscendBlockTables` 接入 Triton `_compute_slot_mappings_kernel`（来源 9）。此外，V1 与 V2 Runner 均声明 `supports_standardized_shared_kv_backing = True`（来源 4、23），`worker.py#L698-L735` 再按紧凑布局、非稀疏条件及 V2 专属的 `can_share_full_and_sliding_kv_cache` 决定共池豁免（来源 24）。
- **核验 PCP 与 EPLB 边界**：`AscendPCPManager` 通过 `AscendPCPAttentionContext` 维护全局与局部批映射（来源 10），在 `sample_tokens()` 中当 `execute_model_state` 非空且非末段 PP 时先切回 `pcp_manager.global_batch`[C5]；`patch_eplb.py#L204-L239` 在未显式指定 `communicator` 时跨全组 EP rank 协商一致的 HIXL 绑定或回退 `torch_gloo`（来源 25）[S15]；`platform.py` 则分别校验 DeepSeek V4.1 A5、EPLB 白名单与旧环境变量、弹性 EP 互斥、CPP+异步调度、路由专家回传与 PCP 门控[C12]（来源 13–14、26–27）。4 条请求各 1 token 共 4 个输入位置与 `[2, 7]` 索引收集为教学示意[A]；具体单步 CPU 准备耗时降幅随模型与并发形态而异，须以同配置实机 profiling 对照确认[I]。

### 会报什么错

| 触发场景 | 报错信息 | 根因与修法 |
|---|---|---|
| `v0.30.0` 开启 `--prefill-context-parallel-size > 1` 但未设 V2 环境变量 | `ValueError: PCP (Prefill Context Parallelism) is not supported by vLLM Ascend.` | 导出 `VLLM_USE_V2_MODEL_RUNNER=1`（来源 14、27） |
| `v0.30.0` 在 A5 运行 DeepSeek V4.1 或开启 `--enable-return-routed-experts` | DeepSeek V4.1 报 `... requires Model Runner V2`；路由专家回传报 `routed-experts capture (--enable-return-routed-experts) is only supported by the V2 model runner...` | 导出 `VLLM_USE_V2_MODEL_RUNNER=1`（来源 12、27） |
| `v0.30.0` 在 MRV2 下保留 `DYNAMIC_EPLB=1` / `EXPERT_MAP_RECORD=1` | `ValueError: DYNAMIC_EPLB and EXPERT_MAP_RECORD are Model Runner V1 controls.` | 取消旧环境变量，改用 `--enable-eplb`（来源 12、26） |
| `v0.30.0` 在 MRV2 下向 `additional_config.eplb_config` 传入非白名单字段 | `ValueError: Model Runner V2 only accepts 'load_collection_phase' and 'stair_config' in additional_config.eplb_config...` | 只保留 `load_collection_phase` 与 `stair_config`（来源 26） |
| `main` 分支启动脚本残留 `VLLM_USE_V2_MODEL_RUNNER=0` | `ValueError: Model Runner V1 has been removed from vllm-ascend...` | 删除 `VLLM_USE_V2_MODEL_RUNNER=0` 环境变量（来源 22） |

### 版本差异

| 核验维度 | `v0.23.0` (`2c59ff10` / `vllm@0fc695fc`) | `v0.26.0rc` (`2ed6cbba` / `vllm@568afb3a`) | `v0.30.0` (`c09d3e20` / `vllm@ced6857a`) | `main` (`8d6180e2` / `vllm@ba15685a`) |
|---|---|---|---|---|
| 默认执行器与开关行为 | `worker.py` 检测 `vllm_version_is("0.23.0")` 时强制把 `use_v2_model_runner` 置回 `False` 并告警回退 V1[C20] | 默认 MRV1，支持通过 `VLLM_USE_V2_MODEL_RUNNER=1` 启用实验性 MRV2（来源 21） | `patch_use_v2_model_runner.py` 保持未设变量默认 `False`（MRV1），设 `=1` 开启 MRV2（来源 3） | **彻底删除 MRV1**；`mrv2_utils.py` 恒返 `True`（`worker.py#L589-L618` 实例化 V2 Runner，纯编码器走 `MMEncoderModelRunner`[C28]），设 `=0` 抛 `ValueError`[C22] |
| 强制依赖 MRV2 的特性 | 尚不支持 MRV2 生产路径 | `PCP > 1` 开始要求 MRV2 | `PCP > 1`、DeepSeek V4.1 (A5)、`--enable-return-routed-experts`、`CPP + async_scheduling`、新版上游控面 EPLB 均要求 MRV2 | 全部特性统一收敛至 MRV2 唯一执行路径 |
| KV Cache 共池与插件结构 | V1 独立分配与拷贝逻辑 | 早期 `worker/v2/` 骨架，尚无标准化共享 KV 底板 | V1 与 V2 均声明 `supports_standardized_shared_kv_backing = True`（紧凑 `Attention+Mamba` 共池），V2 另解锁合格全注意力与滑窗共池；补齐 `pcp_manager`、`eplb`、`kvpp` 与多族 `spec_decode` | 进一步放宽紧凑多组共池判据，补充 `encoder_only`、`hybrid_encoder`、`gemma4`/`lilicorr`/`multi_module_mtp` 投机与 `310P` V2 采样分发 |

### 源码位置

以下编号一一对应页首 `sources` 列表的第 1–28 项（源码项为 `C1`–`C14`、`C17`–`C28`，官方文档项为 `S15`–`S16`）：

- 来源 1（C1）：`vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L193-L195` — `NPUWorker.__init__` 读取并缓存 `use_v2_model_runner`。
- 来源 2（C2）：`vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L509-L517` — `init_device()` 按开关分支实例化 `NPUModelRunnerV2` 或 V1 `NPUModelRunner`。
- 来源 3（C3）：`vllm-ascend@c09d3e20:vllm_ascend/patch/platform/patch_use_v2_model_runner.py#L18-L49` — 覆写 `VllmConfig.use_v2_model_runner` 为纯环境变量控制（未设默认 `False`）。
- 来源 4（C4）：`vllm-ascend@c09d3e20:vllm_ascend/worker/v2/model_runner.py#L135-L170` — V2 `NPUModelRunner(GPUModelRunner)` 类声明、`supports_standardized_shared_kv_backing` 与初始化。
- 来源 5（C5）：`vllm-ascend@c09d3e20:vllm_ascend/worker/v2/model_runner.py#L349-L393` — `sample_tokens()` 中 PCP 全局批还原、PP 草稿广播及 `msprobe` 收尾。
- 来源 6（C6）：`vllm-ascend@c09d3e20:vllm_ascend/worker/v2/model_runner.py#L789-L845` — `prepare_inputs()` 异步拷贝 `idx_mapping`、PCP 图档位计算与 `attn_state` 构建。
- 来源 7（C7）：`vllm-ascend@c09d3e20:vllm_ascend/worker/v2/input_batch.py#L29-L85` — `AscendInputBuffers`（`query_start_loc +2`、共享内存 `seq_lens_cpu`/`seq_lens_np`）与 `AscendInputBatch`。
- 来源 8（C8）：`vllm-ascend@c09d3e20:vllm_ascend/worker/v2/states.py#L24-L46` — `AscendRequestState` 共享底层 NumPy 缓冲的 `num_computed_tokens_cpu`。
- 来源 9（C9）：`vllm-ascend@c09d3e20:vllm_ascend/worker/v2/block_table.py#L29-L60` — `AscendBlockTables` 接入 Triton `_compute_slot_mappings_kernel`。
- 来源 10（C10）：`vllm-ascend@c09d3e20:vllm_ascend/worker/v2/pcp_manager.py#L44-L70` — `AscendPCPAttentionContext` 与 `AscendPCPManager`。
- 来源 11（C11）：`vllm-ascend@c09d3e20:vllm_ascend/worker/v2/eplb.py#L20-L70` — `AscendEPLBController` 批级相位过滤与 `AscendEplbState` 构造。
- 来源 12（C12）：`vllm-ascend@c09d3e20:vllm_ascend/platform.py#L952-L999` — DeepSeek V4.1 A5 强制 MRV2 与 MRV2 EPLB 字段/旧环境变量互斥校验。
- 来源 13（C13）：`vllm-ascend@c09d3e20:vllm_ascend/platform.py#L1075-L1085` — `profiling_chunk_config` 与 `async_scheduling` 同开强制要求 MRV2。
- 来源 14（C14）：`vllm-ascend@c09d3e20:vllm_ascend/platform.py#L1639-L1658` — `--enable-return-routed-experts`（R3）与 `PCP > 1` 强制要求 MRV2。
- 来源 15（S15）：`vllm-ascend@c09d3e20:docs/source/developer_guide/Design_Documents/model_runner_v2_eplb.md#L16-L90` — MRV2 EPLB 三平面架构（控制面/数据面/搬迁面）与批级相位过滤设计文档。
- 来源 16（S16）：`vllm-ascend@c09d3e20:docs/source/user_guide/release_notes.md#L9-L10` — `v0.30.0` 默认 V1 与下一版本全面切换 V2 的发布声明。
- 来源 17（C17）：`vllm@ced6857a:vllm/config/vllm.py#L674-L724` — 上游 `VllmConfig.use_v2_model_runner` 按 `HAS_TRITON` 与不支持特性自动求值逻辑。
- 来源 18（C18）：`vllm@ced6857a:vllm/v1/worker/gpu/input_batch.py#L19-L41` — 上游 `InputBuffers` 常驻设备张量分配。
- 来源 19（C19）：`vllm@ced6857a:vllm/v1/worker/gpu/states.py#L9-L51` — 上游 `RequestState` 使用 UVA 承载 `all_token_ids` 与长度缓冲。
- 来源 20–22（C20–C22）：`v0.23.0`（`2c59ff10`）强制回退 V1、`v0.26.0rc`（`2ed6cbba`）按需开启与 `main`（`8d6180e2`）`mrv2_utils.py` 彻底移除 V1 的版本演进。
- 来源 23–28（C23–C28）：`c09d3e20` 下 V1 `supports_standardized_shared_kv_backing`（`model_runner_v1.py#L371-L375`）、多组共池豁免与 V2 滑窗共池（`worker.py#L698-L735`）、EPLB 通信器跨 rank 共识（`patch_eplb.py#L204-L239`）、`platform.py#L974-L1017, #L1636-L1658` 细分校验，以及 `main`（`8d6180e2`）`worker.py#L589-L618` 普通 V2 Runner 与 `MMEncoderModelRunner` 分流。
