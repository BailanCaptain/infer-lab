---
id: core-cli-params
title: vllm serve 核心参数全分支调优指南：显存水位、批预算 6 分支与图编译联动
type: concept
origin: direct
legacyAnchors:
  为什么昇腾在线服务默认批预算是-2048拆解-6-分支求值与-sppcp-静默取整: 默认批预算怎样从 2048 或 256 起步？拆解 6 分支求值与 SP+PCP 静默取整
  1-参数解析早退notimplementederror-如何把-device_memory-置零: 1-参数解析早退三档硬件表与-device_memory-归零
  2-未手传参数时的-6-条顺序分支: 2-6-条顺序分支与-max_num_seqs-的独立缺省求值
summary: >-
  串起 vllm serve 四大核心旋钮与单卡显存水位的联动关系，拆解默认批预算的三档硬件查表、批式 DP MoE 256 起点等 6 条求值分支，以及 SP+PCP 对齐取整、图编译与 P/D 分离的互斥红线。
aliases:
  - vllm serve 核心参数
  - 核心参数调优
  - CLI 参数调优
  - 启动参数调优
  - 批预算全分支
  - '--max-num-batched-tokens'
  - '--max-num-seqs'
  - '--max-model-len'
  - '--performance-mode'
  - performance_mode
  - 参数静默改写
  - 参数互斥联检
  - P/D 联检工作台
chapters:
  - '06'
order: 1
sources:
  - 'vllm@ced6857a:vllm/config/cache.py#L103-L110'
  - 'vllm@ced6857a:vllm/config/model.py#L2497-L2544'
  - 'vllm@ced6857a:vllm/config/scheduler.py#L42-L86'
  - 'vllm@ced6857a:vllm/config/compilation.py#L60-L111'
  - 'vllm@ced6857a:vllm/config/vllm.py#L1877-L1899'
  - 'vllm@ced6857a:vllm/engine/arg_utils.py#L2701-L2792'
  - 'vllm@ced6857a:vllm/engine/arg_utils.py#L2904-L2990'
  - 'vllm@ced6857a:vllm/v1/core/sched/scheduler.py#L581-L665'
  - 'vllm@ced6857a:vllm/v1/core/kv_cache_utils.py#L2722-L2742'
  - 'vllm@ced6857a:vllm/model_executor/models/qwen3.py#L297-L308'
  - 'vllm@ced6857a:vllm/v1/worker/gpu_model_runner.py#L6523-L6534'
  - 'vllm-ascend@c09d3e20:vllm_ascend/platform.py#L231-L245'
  - 'vllm-ascend@c09d3e20:vllm_ascend/platform.py#L1052-L1147'
  - 'vllm-ascend@c09d3e20:vllm_ascend/platform.py#L1313-L1408'
  - 'vllm-ascend@c09d3e20:vllm_ascend/platform.py#L1650-L1701'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ascend_config.py#L131-L170'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ascend_config.py#L697-L839'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ascend_config.py#L1019-L1043'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L461-L475'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L601-L638'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L907-L945'
  - 'vllm-ascend@c09d3e20:vllm_ascend/attention/fa3_v1.py#L42-L59'
  - 'vllm-ascend@c09d3e20:vllm_ascend/distributed/kv_transfer/kv_p2p/mooncake_connector.py#L2145-L2242'
  - 'vllm-ascend@c09d3e20:vllm_ascend/quantization/methods/w8a8/fp8_block.py#L17-L34'
  - 'vllm-ascend@c09d3e20:vllm_ascend/utils.py#L558-L563'
  - 'vllm-ascend@c09d3e20:vllm_ascend/envs.py#L66-L69'
  - 'vllm-ascend@c09d3e20:docs/source/faqs.md#L146-L150'
  - 'vllm-ascend@c09d3e20:docs/source/user_guide/feature_guide/pipeline_parallel.md#L180-L257'
  - 'vllm-ascend@c09d3e20:docs/source/user_guide/feature_guide/pipeline_parallel.md#L437-L440'
  - 'vllm-ascend@c09d3e20:docs/source/user_guide/feature_guide/flash_attention.md#L40-L145'
  - 'vllm-ascend@c09d3e20:docs/source/user_guide/feature_guide/dynamic_chunk_pipeline_parallel.md#L196-L208'
  - 'vllm-ascend@2c59ff10:vllm_ascend/platform.py#L274-L282'
  - 'vllm-ascend@2ed6cbba:vllm_ascend/platform.py#L273-L281'
  - 'vllm-ascend@8d6180e2:vllm_ascend/platform.py#L1518-L1601'
  - 'vllm-ascend@8d6180e2:vllm_ascend/quantization/methods/w8a8/fp8_block.py#L114-L128'
  - 'vllm@ba15685a:vllm/config/cache.py#L216-L228'
verified:
  - releases/v0.23.0
  - releases/v0.26.0rc
  - releases/v0.30.0
  - main
evidence: C
relations:
  - to: ascend-model-onboarding
    kind: builds-on
    note: 先锁死五维环境配套与权重路径，再按本页规则微调启动参数与双实例拓扑
  - to: chunked-prefill
    kind: builds-on
    note: 理解单步先扣 Decode 再分给 Prefill 的预算博弈，才能看清批预算参数对时延的影响
  - to: kv-cache-memory-profiling
    kind: builds-on
    note: 显存水位比例与试跑扣减账单在那页展开，本页聚焦四个参数如何联动挤压该账单
  - to: ascend-config-system
    kind: builds-on
    note: 理解 additional_config 的解析入口与校验时机，才能追踪跨子系统静默改写
  - to: npugraph-ex
    kind: builds-on
    note: 图模式与 static_kernel、super_kernel 的三级依赖状态机与录图开销细节见该页
  - to: pd-disaggregation
    kind: builds-on
    note: P/D 分离两侧不对称并行目标与 Mooncake 传输约束是双实例联检的架构前提
contradicts: []
updated: '2026-11-24'
---

在昇腾（Ascend）上跑通最小 `vllm serve` 命令只是起点。进入压测与上线调优时，容量、首字时延与解码吞吐由四个彼此咬合的核心旋钮共同决定：`--gpu-memory-utilization`、`--max-model-len`、`--max-num-seqs` 与 `--max-num-batched-tokens`。

如果把它们当成互不相干的开关单点拧动，最容易触发三类典型失配：

- **批预算反噬显存池**：单独调大 `--max-num-batched-tokens` 想降首字时延，会推高启动试跑的激活峰值，导致 **KV cache**（保存前文键值表示以避免重复计算的显存池）缩水。
- **水位拉满导致录图 OOM**：把 `--gpu-memory-utilization` 拉到 `0.98` 想多切块，却会在切完 KV 之后的 **ACL Graph**（昇腾图模式，预先捕获算子序列再按固定尺寸回放以省去逐算子下发开销）录图阶段直接显存溢出。
- **跨子系统组合被静默改写**：同时开启 `PIECEWISE`（在注意力算子边界分段编译的图模式）与 `enable_super_kernel`（把相邻静态算子融合成单个大内核的下沉开关）时，进程不会报错，却会把融合开关静默刷回 `False`。

本文以 `vLLM Ascend v0.30.0` 配对上游 `vLLM v0.30.0` 为标准主基线，以 `Qwen3-8B`（Dense GQA，多个查询头共享一组键值头的密集模型）和 `Qwen3-30B-A3B`（MoE，每个输入 token 仅路由激活部分专家的混合专家模型）为标尺。下文依次串通四大旋钮的显存联动、`--max-num-batched-tokens` 的 6 分支求值树，以及跨子系统的静默改写与硬互斥红线。

## 四个核心旋钮怎样共同切分显存与单步预算？

容量、首字时延（TTFT，从收到请求到吐出第一个生成 token 的耗时）与解码吞吐，都绕不开这四个参数的联动。前两者卡住单卡 **显存（HBM）** 的分配上下界；后两者决定每一轮 **step**（调度、前向与采样的单次迭代）的计算形状，而计算形状又会通过启动试跑反噬显存池：

```wiki-diagram
file: core-cli-four-knobs
```

顺着上图的显存比例条，在未手传 `--kv-cache-memory` 的常规自动路径中，设备执行进程 **Worker**（`NPUWorker`，完整冷启动顺序见 [NPUWorker 启动](npu-worker-lifecycle.md)）先按整卡总显存 $M_{\text{total}}$ 乘显存比例 $u$ 定出规划上限 `requested_memory`。接着它跑一次假输入前向 `profile_run()`，扣掉权重、试跑激活与非 Torch 三笔开销得到基础 KV 池（若开启多 KV 组、逐层缓存复用、KV 卸载或 KVPP，还会继续按比例缩放或裁剪；逐项记账见 [KV cache 显存预算](kv-cache-memory-profiling.md)）：

$$M_{\text{KV,base}} = M_{\text{total}} \times u - \bigl(M_{\text{weights}} + M_{\text{act}}(B_{\text{tokens}}) + M_{\text{non-torch}}\bigr)$$

把式中的每一项对应回四个命令行参数，就能看清谁在挤压谁：

| 核心参数 | `v0.30.0` 默认行为 | 直接控制什么 | 调大或调小的连锁反应 |
|---|---|---|---|
| `--gpu-memory-utilization` | 源码 `CacheConfig` 默认 **`0.92`**（部分旧 FAQ 仍沿写历史值 `0.9`，生产食谱也常手传 `0.9` 多留余量） | 按整卡 OS 可见总显存 $M_{\text{total}}$ 划定实例规划上限 $M_{\text{total}} \times u$（不自动扣除同卡其他进程已占空间；例如 `Ascend 910B3` 标称 64 GiB、OS 可见 `60.96 GiB`，详见 [Ascend 910B3 真机实测基线](../sources/ascend-910b3-measured-baseline.md)） | 调大可多切 KV 块；但 **ACL Graph / `npugraph_ex` 录图发生在切完 KV 之后**，录图与运行期波动只能使用卡上实际剩余空闲显存（同卡无其他占用时理论上界为 $(1 - u) M_{\text{total}}$），拉太满会在录图阶段直接 OOM（真机实测 `Qwen3-0.6B` 在 `u=0.90` 录 `FULL` 图即触 OOM，降至 `u=0.82` 成功） |
| `--max-model-len` | 默认取模型 `config.json` 推导上下文上限（如 `Qwen3-8B` / `Qwen3-30B-A3B` 为 `40960`；传 `-1` 按可用显存自动收敛） | 单条请求允许的「提示词 + 生成词」最大总长度；启动期在预留 1 个永久空块后，强制校验 $M_{\text{KV}}$ 至少装得下 1 条满长序列 | 不截短直接跑超长默认值时，若剩余 $M_{\text{KV}}$ 装不下 1 条 `max_model_len` 序列，引擎在接请求前即报错退出；超模型训练上限且未设 `VLLM_ALLOW_LONG_MAX_MODEL_LEN=1` 则抛 `ValueError` |
| `--max-num-seqs` | 容量/卡名查询置空、`0` 或 `< 70 GiB`（如 64 GiB），以及 `70~<160 GiB` 但设备名含 `"a100"` 时，在线与离线小档从 **`256`** 起算，无 `usage_context` 兜底从 **`128`** 起算（已初始化且命中 `>= 160 GiB` 或 `70~<160 GiB` 非 A100 档时为 `1024`；按每个 **DP** 数据并行副本独立计数；`v0.30.0` / `main` 另提供 API 排队上限 `--max-num-queued-reqs`） | 单步最多并发拼入多少条序列，同时决定采样张量上界与默认图捕获档位；即使手传了 `--max-num-batched-tokens`，未手传的 `--max-num-seqs` 仍独立求值 | 在 **chunked prefill**（分块预填充，把长提示词拆成多轮与解码混跑，见 [Chunked Prefill](chunked-prefill.md)）中，调度器先处理已在跑的 `RUNNING` 请求（普通稳定 **decode** 每条通常先占 `1` 个 token，投机解码验证草拟 $K$ 词则占 $1 + K$ 个，未算完的续跑块与槽位不足情况另按剩余预算裁剪），高并发会压缩留给新请求 **prefill** 的剩余额度 |
| `--max-num-batched-tokens` | 常规在线分支在查询置 `0`、`< 70 GiB`（含读到 64 GiB）或 `70~<160 GiB` 且名含 `"a100"` 时从 **`2048`** 起算（已初始化 `70~<160 GiB` 非 A100 从 `8192`、`>= 160 GiB` 从 `16384` 起算；离线 `LLM` 小档从 `8192` 起算；批式 DP MoE 固定从 **`256`** 起算），后续仍受吞吐模式、分块开关、媒体下限、容量上限与 `SP+PCP` 取整改写 | 单步所有请求合计调度的 token 总上限 $B_{\text{tokens}}$，并直接决定 `profile_run()` 假输入总 token 数 | 调大能让长提示词少切几刀、显著降低 TTFT 并提高矩阵乘算术强度；但会直接推高试跑激活与算子工作区峰值 $M_{\text{act}}(B_{\text{tokens}})$，等量扣减可用 KV 池 $M_{\text{KV}}$ |

看一组单卡标称 **64 GiB**（同卡无其他进程占用、未开启多组与卸载后处理）运行 `Qwen3-8B`（`BF16`）的容量联动示意（仅作算账关系示意；静态权重口径同 [模型显存与部署算账](ascend-model-onboarding.md)，`910B3` 真机 OS 可见为 `60.96 GiB`、实测权重 `15.29 GiB`，上线请以日志 `Actual usage` 为准）：

- **固定底座**：按静态张量核算驻留权重 $M_{\text{weights}} = 15.26\text{ GiB}$，设非 Torch 增量 $M_{\text{non-torch}} = 1.50\text{ GiB}$。该增量已包含 **HCCL**（昇腾集合通信库）按共享域去重后的通信缓冲；完整探测并录图成功后，日志还会扣除录图显存与 `150 MiB` 安全裕度打印 `--kv-cache-memory` 参考值。
- **默认批预算（$u = 0.92, B_{\text{tokens}} = 2048$）**：按标称 64 GiB 计规划池为 `58.88 GiB`（同卡无其他占用时，规划池外剩 `5.12 GiB` 供后续录图）。若试跑激活峰值 $M_{\text{act}} = 1.88\text{ GiB}$，可用 KV 池为 $58.88 - 15.26 - 1.88 - 1.50 = \mathbf{40.24\text{ GiB}}$。
- **猛拉批预算（$B_{\text{tokens}} = 16384$）**：若试跑激活峰值涨到 $6.38\text{ GiB}$，哪怕一条请求还没接，可用 KV 池也会立刻缩水到 **`35.74 GiB`**。

## 默认批预算怎样从 2048 或 256 起步？拆解 6 分支求值与 SP+PCP 静默取整

熟悉大显存 GPU 的开发者看到 Atlas A2/A3 单卡 64 GiB、950DT 达 128 GiB 以上，常以为 `vllm serve` 会自动命中上游 `8192` 或 `16384` 大档；反过来，也不能把 `2048` 当成所有昇腾在线部署的最终默认值。在 `v0.30.0` 中，常规在线分支（`use_batched_dp_moe == False`）先按三档硬件表确定起点：单卡 `< 70 GiB`（即使成功读到 64 GiB 仍落在此档）、未初始化查询失败置 `0`，或处于 `70~<160 GiB` 但设备名含 `"a100"` 时，一律从 **`2048`** 起算。若 `torch.npu` 已提前初始化且成功读到设备容量与名称，命中 `>= 160 GiB` 档从 **`16384`** 起算，命中 `70~<160 GiB` 且设备名不含 `"a100"`（如 128 GiB）则从 **`8192`** 起算。至于批式 DP MoE 分支（`use_batched_dp_moe == True`），则跳过硬件查表固定从 **`256`** 起算；随后两类分支都会继续经过吞吐模式翻倍、关闭分块预填充、多模态下限、容量封顶与 `SP+PCP` 整除对齐的顺序改写：

```wiki-diagram
file: core-cli-batch-tokens-tree
```

### 1. 参数解析早退：三档硬件表与 `device_memory` 归零

在 `v0.30.0` 与 `main` 中，上游 `EngineArgs.get_batch_defaults()` 在同一 `try` 块内先后调用 `get_device_total_memory()` 与 `get_device_name()`（任一调用抛异常即同时将 `device_memory` 置 `0`、`device_name` 置空串），再按顺序匹配三档基线（旧版 `v0.23.0` / `v0.26.0rc` 仅有 `70 GiB` 两档分叉，尚无 `160 GiB` 档）：
- **第一档（`>= 160 GiB`，不看设备名）**：在线（`OPENAI_API_SERVER`）与离线（`LLM_CLASS`）批预算均为 `16384`，请求数上限均为 `1024`。
- **第二档（`>= 70 GiB` 且 `< 160 GiB`，且设备名不含 `"a100"`）**：在线批预算 `8192`、离线 `16384`，请求数上限均为 `1024`。
- **第三档（`< 70 GiB` 含 `64 GiB`、`70~<160 GiB` 但名含 `"a100"`，或异常置 `0`）**：在线批预算 `2048`、离线 `8192`，在线与离线请求数上限均为 **`256`**；若调用入口未传入 `usage_context`，则回退 `SchedulerConfig` 兜底常量（批预算 `2048`、请求数 **`128`**）。

在昇腾标准 CLI 启动中，**命令行参数解析早于 Worker 派生与 `torch_npu` 运行时初始化**（底层运行时初始化与环境变量消费顺序见 [昇腾运行时与调优](ascend-runtime-and-tuning.md)）。过早读取显存会提前触发 `torch_npu` 单次初始化并干扰子进程派生。因此 `v0.30.0` 的 `NPUPlatform.get_device_total_memory()` 在 `not hasattr(torch, "npu") or not torch.npu.is_initialized()` 时直接抛出 `NotImplementedError`，使 `arg_utils.py` 捕获异常后把 `device_memory` 置为 `0`。

> **边界提示（自定义 Python 启动脚本）**：若外层脚本在构造 `EngineArgs` 前已初始化 `torch.npu`，查询会返回真实显存与设备名。此时 `64 GiB` 卡因 `< 70 GiB` 仍落回 `2048`，而 `128 GiB` 卡（设备名不含 `"a100"`）会命中 `8192` 档；实际生效值可临时设 `VLLM_LOGGING_LEVEL=DEBUG` 核对 `Defaulting max_num_batched_tokens to ...` 日志。

### 2. 6 条顺序分支与 `max_num_seqs` 的独立缺省求值

进入 `_set_default_max_num_seqs_and_batched_tokens_args()` 后，代码用 `orig_max_num_batched_tokens` 与 `orig_max_num_seqs` **分别记录两个参数是否未显式设置，二者独立求值**。即使手传了 `--max-num-batched-tokens`（跳过批预算 6 分支），只要没传 `--max-num-seqs`，`max_num_seqs` 仍会按硬件查表基线、`throughput` 翻倍，以及末尾 `min(max_num_seqs, max_num_batched_tokens)` 封顶独立算出：

| 执行顺序 | 触发条件 | 对未设 `max_num_batched_tokens`（及未设 `max_num_seqs`）的改写 | 典型结果示例 |
|---|---|---|---|
| **分支 1：常规入口按三档表取值** | `use_batched_dp_moe == False` | 按 `get_batch_defaults()` 顺序查表：已初始化 `>= 160 GiB` 时在线/离线均 **`16384`**（并发 **`1024`**）；已初始化 `70~<160 GiB` 非 A100（如 128 GiB）时在线 **`8192`**、离线 **`16384`**（并发 **`1024`**）；其余（`< 70 GiB`、`70~<160 GiB` 含 `"a100"` 或未初始化置 `0`）在线 **`2048`**、离线 **`8192`**（并发 **`256`**）；无 `usage_context` 兜底 `2048`（并发 **`128`**） | 标准 CLI 未初始化或已初始化 64 GiB 在线起算 `2048`（并发 `256`）；已初始化 128 GiB 在线起算 `8192` |
| **分支 2：Batched DP MoE 起点** | `parallel_config.use_batched_dp_moe == True`（多 DP 批量同步 MoE 路径） | 跳过分支 1 批预算查表，改从 `DEFAULT_MAX_NUM_BATCHED_TOKENS_FOR_BATCHED_DP = 256` 起算（未设 `max_num_seqs` 仍先取查表值） | 批预算起点压低为 `256` |
| **分支 3：吞吐模式翻倍** | `--performance-mode throughput` | 对各自未手传的项分别乘 `2`：未设 `max_num_batched_tokens` 时 `*= 2`，未设 `max_num_seqs` 时独立 `*= 2` | 常规在线变为 `4096`（并发 `512`）；批式 DP MoE 变为 `512` |
| **分支 4：关闭分块预填充抬下限** | `--no-enable-chunked-prefill`（`enable_chunked_prefill == False`） | 整条提示词须单步算完，未设批预算时取 $\max(\text{max\_model\_len},\ \text{当前值})$ | 若 `max_model_len = 8192`，由 `2048` 抬升至 `8192` |
| **分支 5：多模态 Prefix-LM 保底** | `is_multimodal_model` 且 `is_mm_prefix_lm`（如 Gemma 4） | 单项媒体输入不可切块，若单项 token 下限 `mm_min` 更大则抬升至 `mm_min`（该准入下限独立于运行期视觉特征复用，缓存边界见 [多模态特征缓存](multimodal-encoder-cache.md)） | 自动抬高以容纳单张大图或长音频 token 数 |
| **分支 6：模型容量与请求数双封顶** | 始终在末尾顺序执行 | 未设批预算时先取 $\min(\text{max\_num\_seqs} \times \text{max\_model\_len},\ \text{当前值})$；随后只要 `orig_max_num_seqs is None`（哪怕批预算已手传），都会执行 `max_num_seqs = min(max_num_seqs, max_num_batched_tokens)` | 手传 `--max-num-batched-tokens 128` 且未设并发时，`max_num_seqs` 从 `256` 收口为 `128` |

### 3. 后置静默取整与 `PP > 1` 抬升批预算的空间从哪来

走完上游求值后，昇腾插件构造 `AscendConfig` 时还会做对齐检查。先算完上游批预算。再核对 **sequence parallel**（`SP`，见 [Sequence Parallel](sequence-parallel.md)）与 **prefill context parallel**（`PCP`，`--prefill-context-parallel-size > 1`，见 [Context Parallel](context-parallel.md)）是否同时生效。满足条件时，无论批预算是默认推出还是命令行手传，都会按 $\text{TP} \times \text{PCP}$ 向上取整：

$$B'_{\text{tokens}} = \left\lceil \frac{B_{\text{tokens}}}{\text{TP} \times \text{PCP}} \right\rceil \times (\text{TP} \times \text{PCP})$$

你可以换任意一组数验算：设 `TP = 8, PCP = 2`，整除粒度为 $8 \times 2 = 16$。若命令行传入 `--max-num-batched-tokens 2050`，因 $\lceil 2050 / 16 \rceil = 129$，`AscendConfig` 会打印告警并静默改写为 `2064`，确保各卡分片等长。

反过来，什么时候应该**主动把 `--max-num-batched-tokens` 调大**？单机长文压测常从默认 `2048` 调到 `4096 ~ 16384` 以吃满矩阵核。开启 **pipeline parallel**（`PP > 1`，按层段纵切模型并异步 `Send/Recv` 传激活，见 [Pipeline Parallel](pipeline-parallel.md)）后，单卡还会释放三大块显存空间，使调大批预算格外划算：
1. **层权重与 KV 减负**：`N` 层 Transformer 均摊到 `PP` 个阶段。每张卡仅常驻约 $1/\text{PP}$ 的隐藏层权重和每 token KV 缓存。
2. **前 `PP - 1` 段免除词表 Logits 峰值**：阶段 `0 .. PP - 2` 把 `lm_head`（将末层隐藏状态投影到全词表分数的输出头）替换为占位层 `PPMissingLayer`，且 `profile_run()` 在非末段跳过 `_dummy_sampler_run`（仅末段执行全词表如 Qwen3 `151936` 的 Logits 投影试跑）。层数不能被 `PP` 整除时，vLLM 默认从倒数第二段（`partitions[-2]`）向前依次分配余数层（`PP > 2` 且余数不超过 `PP - 2` 时还会避开带输入词嵌入的首段，也可通过 `VLLM_PP_LAYER_PARTITION` 手工指定），为承担 `lm_head` 的末段腾出显存。
3. **叠开动态分块流水并行（`CPP`）推荐放大 `2~4` 倍**：`v0.30.0` 开启 [`profiling_chunk_config`](../params/profiling-chunk-config.md) 后，调度器把 `max_num_batched_tokens` 当作二次耗时拟合的首块基准来求解后续等时分块。官方指南建议设为固定分块时的 **2～4 倍**（如 64K 配 `20480`、128K 配 `32768`，见 [Dynamic Chunked PP](dynamic-chunked-pp.md)）。该特性要求 `PP > 1` 且与 `enable_balance_scheduling` 互斥；若填的 `min_chunk` 大于 SP 取整前的 `max_num_batched_tokens`，会打印告警并截断到该上限。

## 跨子系统联动：哪些组合会静默失效，哪些会直接报错？

把容量和批预算定稳后，真正的深水区在 `--compilation-config`（上游编译与图捕获配置）与 `--additional-config`（昇腾扩展字典，见 [Ascend 配置体系](ascend-config-system.md)）之间的跨模块校验。在 `v0.30.0` 中，不兼容组合有两类截然不同的结局：**硬性互斥**在启动期直接抛 `ValueError` / `AssertionError` 拦停进程；**静默改写**只打一行告警甚至不报错，悄悄把加速开关刷回 `False` 或换掉调度器：

```wiki-diagram
file: core-cli-graph-sched-matrix
```

### 1. 图模式、`FA3` 与三级图融合开关（`npugraph_ex → static_kernel → super_kernel`）

昇腾上的图执行分为外层捕获策略 `cudagraph_mode`（见 [ACL Graph](acl-graph.md)）与内层三级整图下沉优化 `enable_npugraph_ex`、`enable_static_kernel`、`enable_super_kernel`（见 [npugraph_ex](npugraph-ex.md)），二者耦合极紧：

- **三级依赖链与单开报错**：内层融合遵循单向依赖 `enable_npugraph_ex → enable_static_kernel →` [`enable_super_kernel`](../params/enable-super-kernel-ce990e186bfa.md)。若只传 `enable_static_kernel: true` 而省略 `enable_super_kernel`，`_default_super_kernel_to_static_kernel` 会**静默把 `enable_super_kernel` 补为 `true`**。反之，在 Atlas A2 / A3 / 950 上单开 `enable_super_kernel: true` 却未开 `enable_static_kernel: true`（或开 `static_kernel` 却关 `npugraph_ex`），启动直接抛 `AssertionError`。唯一例外是 **Atlas 300I DUO（`310P`）**：因硬件无 `NPUGRAPH_EX` 能力，会打告警并将三项开关**全部静默重置为 `False`**。
- **非完整图模式静默清空三项融合**：在 `NPUPlatform._setup_compile_backend` 中，只有 `FULL_DECODE_ONLY`（仅对 decode 录完整图）和 `FULL`（全路径录完整图）保留上述三项开关。一旦 `cudagraph_mode` 设为 `NONE`、`PIECEWISE`（在注意力处分段编译，未设 `VLLM_USE_BREAKABLE_CUDAGRAPH` 时要求 `CompilationMode.VLLM_COMPILE`）或 `FULL_AND_PIECEWISE`（decode 走整图、prefill 走分段图的混合模式），代码会**静默将三项融合开关全部刷回 `False`**。此外，开启 `PCP > 1` 时不支持 `FULL` 图模式。
- **`FA3`（Flash Attention 3）注意力后端与其它编译期联动**：启用 `FA3`（`AscendFAImpl`；若走强化学习路径，须同时满足 `rl_config.enabled=True`、`enable_training_consistency=True`、非 MLA/SFA 模型且已安装 `flash_attn_npu_v3`）且未加 `--enforce-eager` 时，主机侧分块逻辑不支持 `FULL_DECODE_ONLY`。配该模式会直接抛 `ValueError`，必须改用默认 FIA 后端、改配 `PIECEWISE` 或加 `--enforce-eager`。另须留意三处静默行为：
  - `v0.30.0` 在 `Ascend 950` 上因暂缺 `RUNTIME_CUSTOM_OPS`，会静默禁用 `vllm_ascend_C` 自定义算子库。
  - `PassConfig.enable_sp` 与 `PP > 1` 同开且未禁用 `-rms_norm` 时，会静默向 `custom_ops` 追加 `+rms_norm`。
  - 开启 `rl_config.enabled=True`（见 [vLLM-Ascend 用于 RL](vllm-ascend-for-rl.md)）会强制把 `weight_nz_mode` 置 `0`，并先从 `PYTORCH_NPU_ALLOC_CONF` 剥离 `expandable_segments`；但若未同时开启 `--enable-sleep-mode` 且未手配互斥分配项，后续平台初始化仍会重新补回 `expandable_segments:True`。

### 2. 多调度器并存时的「后写胜出」静默覆盖链

在 `additional_config.scheduler_config` 下配置扩展调度器时，系统先做前置互斥拦截，再按固定顺序赋值给同一个 `vllm_config.scheduler_config.scheduler_cls`：

- **前置硬拦截与角色门禁**：`recompute_scheduler_enable: true`（见 [Recompute Scheduler](recompute-scheduler.md)）仅服务于 **PD disaggregation**（PD 分离，见 [PD 分离](pd-disaggregation.md)）的 D 节点（`kv_role="kv_consumer"`）。单机混部或 `kv_role="kv_both"` 开启会抛 `ValueError`；P 节点（`kv_role="kv_producer"`）开启则**打告警并静默置回 `False`**。启用细粒度张量并行（`finegrained_tp_config` 中 `oproj_tensor_parallel_size > 0` 或 `mlp_tensor_parallel_size > 0`）强依赖 `recompute_scheduler_enable=True`，否则抛 `AssertionError`。`short_request_first_config`（见 [Short Request First](short-request-first.md)）禁止与 `batch_job_sched_config` 同开或用于 D 节点。`dyntra_lb_config`（见 [Dyntra LB](dyntra-lb.md)）仅限单节点 `DP > 1` 的 D 节点，与 `enable_balance_scheduling`、`profiling_chunk_config` 同开均抛 `ValueError`。
- **顺序无条件覆盖（Last Writer Wins）**：未触发上述异常时，`_setup_worker_and_scheduler` 在 `v0.30.0` 按 `dyntra_lb（未开 recompute 时）→ profiling_chunk_config → batch_job_sched_config` 依次覆盖 `scheduler_cls`（并按 `async_scheduling` 开关分别选用对应的同步或 `*AsyncScheduler` 子类）。在 D 节点同开 `recompute_scheduler_enable` 与 `profiling_chunk_config` 时，生效的是 `ProfilingChunkScheduler` / `ProfilingChunkAsyncScheduler`。若再开 `batch_job_sched_config`（见 [Batch-Job-Aware Scheduler](batch-job-aware-scheduler.md)），它会作为最后写入者**无声覆盖前序所有调度器**，最终只跑 `BatchJobAwareScheduler` / `BatchJobAwareAsyncScheduler`。

### 3. P/D 分离 `MooncakeConnector`、并行拓扑与量化红线

双实例联调时，单边参数合法不代表两侧拼起来能跑，上线前须逐条核验以下跨系统硬红线（Mooncake 细节见 [Mooncake Connector](mooncake-connector.md)）：

| 联检维度 | 硬性互斥或静默改写规则（`v0.30.0`） | 排障与修正方法 |
|---|---|---|
| **`MooncakeConnectorV1` 与普通 P/D 并行约束** | D 节点强制要求 **`PP_D == 1`**（`AssertionError`）且 **`PCP_D == 1`**（`ValueError`）；任一实例禁止 `PP > 1` 与 `PCP > 1` 同开；非 DeepSeek MLA 普通 P/D 由 `AscendConfig` 校验 **`TP_P % TP_D == 0`** | D 节点保持单段流水（靠大 `DP + EP` 扩吞吐），并将 P 端 `TP_P` 设为 D 端 `TP_D` 的整数倍 |
| **`Mooncake + GQA + C8` 量化冲突** | `MooncakeConnector` / `V1` / `V2` 在 GQA 模型上开启 `enable_c8_quant=True` 直接抛 `ValueError`（P 端存 `bf16`、D 端分 `int8`，裸传会把 `bf16` 字节误读为 `int8`） | 改用传输前逐层量化的 **`MooncakeLayerwiseConnector`**，或关闭 C8 KV 量化；另注意 P 动 D 静混合权重量化注册名为 `W8A8_MIX`（非 `W8A8_PDMIX`），`cache_dtype="mxfp8"` 要求 `block_size` 为 `512` 倍数（自动选块静默改 `512`，手传非倍数抛 `ValueError`） |
| **`PCP` / `DCP` 与 `MRV2`（[Model Runner V2](model-runner-v2.md)，新一代常驻缓冲模型执行器）门禁** | `PCP > 1` 必须显式设置环境变量 `VLLM_USE_V2_MODEL_RUNNER=1`（不会静默自动开启，漏设直接抛 `ValueError`）；`PCP=1` 时须 `TP % DCP == 0`，`PCP > 1` 时 `DCP` 只能取 `{1, PCP, TP*PCP}`；对 GQA 模型，只要 `DCP > 1` 即要求 `TP > num_kv_heads`，叠开 `PCP > 1` 且 `DCP > 1` 时还须满足 `PCP == DCP` | 开启上下文并行前先导出 `VLLM_USE_V2_MODEL_RUNNER=1`，并核对 KV 头整除关系（Ulysses / Ring 仅为架构对照路线，仓内零启动开关） |
| **跨机 RoCE MoE 与原生 `FP8`** | 跨机 RoCE 部署 **MoE**（带 **EP** 专家并行）严禁同时开 **`PP > 1` 与 `DP > 1`**（`MoeDistributeDispatch` 不支持，且**无 Python 启动期断言拦截**，会在运行时卡死或报错）；原生分块 `FP8` 在 `950DT` 重排为 `MXFP8`（约 `1 B`/参数），在 `A2/A3` 静默反量化回 `BF16`（翻倍至约 `2 B`/参数），`310P` 不支持 | 跨机 RoCE MoE 固定 `PP=1` 或 `DP=1`；A2/A3 优先选用 ModelSlim `W8A8` / `W4A8`（`--quantization ascend`） |

准备上线命令前，可先把单机命令粘入下方轻量体检器快速核查静默改写项与硬冲突；如需做 **P/D 双实例联检** 或 **跨版本升级核查**，点击右上角进入完整工作台：

```wiki-tool
tool: config-doctor
mode: minimal
title: vllm serve 启动参数速检器
summary: 对照 v0.30.0 源码规则快速核验单实例启动参数、静默改写与互斥冲突（完整 P/D 联检与版本升级核查见工作台 ②）
```

## 常见误解

先用三阶段参数求值链与 `64 GiB` 预算出口尺把「默认值 → 显式值 → 平台覆写」走通，再逐条核销四组高频调参误区：

```wiki-diagram
file: core-cli-myths-vs-truth
```

- **「64 GiB / 128 GiB 的昇腾卡跟 H100 一样默认 8192，或者反过来所有昇腾在线服务最终默认都固定是 `2048`」**：两头都错。首先，`64 GiB` 卡即使成功读出容量也因 `< 70 GiB` 落在 `2048` 小档；`128 GiB` 卡（非 `a100`）在标准 CLI 下则因参数解析早于 `torch_npu` 初始化、查询抛 `NotImplementedError` 使容量与设备名双双置空而落回 `2048`（若外层 Python 已提前初始化 `torch.npu`，`128 GiB` 非 A100 从 `8192` 起算，`>= 160 GiB` 从 `16384` 起算）。其次，批式 DP MoE 固定从 `256` 起算，后续吞吐模式翻倍、关闭分块预填充、多模态下限、容量封顶与 `SP+PCP` 取整仍会改写结果；显式传入批预算后，未设的 `--max-num-seqs` 仍独立求值。
- **「`--gpu-memory-utilization` 默认是 `0.9`，而且只要不超过它录图就不会 OOM」**：两半都错。首先，`v0.30.0` 源码 `CacheConfig` 默认值是 **`0.92`**（`0.9` 是旧 FAQ 历史写法或食谱保守手传值）。其次，ACL Graph 录图发生在切完 KV 块之后，只能使用卡上实际剩余空闲显存（同卡无其他占用时理论上界为 $(1 - u) M_{\text{total}}$），盲目拉到 `0.96+` 极易在录图阶段爆显存。
- **「开了 `PIECEWISE` 再把 `enable_static_kernel` 和 `enable_super_kernel` 都设成 `true` 能叠加提速」**：错。`_setup_compile_backend` 在 `NONE`、`PIECEWISE` 和 `FULL_AND_PIECEWISE` 下会把三项融合开关全部静默置为 `False`。只有 `FULL_DECODE_ONLY` 和 `FULL` 才保留三级图融合，在 A2/A3/950 上漏开 `static_kernel` 单开 `super_kernel` 会直接抛 `AssertionError`。
- **「脚本里的 `HCCL_BUFFSIZE_EP` 等环境变量在 `vllm_ascend/envs.py` 搜不到，说明是写错的废参数」**：错。`vllm_ascend/envs.py` 只惰性注册 `ASCEND_HOME_PATH`、`HCCL_SO_PATH` 等 Python 侧环境变量，仓内教程已实际导出的其余 `HCCL_*` / `ASCEND_*` 变量（如 `Qwen3.8` 官方教程中的 `HCCL_BUFFSIZE_EP=2048`）可能由底层 `libhccl.so` 或 CANN 运行时直接读取；未对照目标版本 CANN 手册确认消费行为前应归为待核 `unknown`，不能武断当成拼写错误删除。

## 对照源码

### 怎么开

上线调优与自检实际生效值时，可对照以下标准启动模板与日志取证命令：

```bash
# 1. Atlas A2/A3 四卡生产调优 Qwen3-30B-A3B：显式拉高批预算 + 开启完整 Decode 图与三级融合
export ASCEND_RT_VISIBLE_DEVICES=0,1,2,3
export PYTORCH_NPU_ALLOC_CONF=expandable_segments:True
# 生产与压测保持 INFO！切勿常驻 DEBUG（910B3 TP=8 实测开启 DEBUG 会每步查询分配器与校验指针，导致 TTFT 恶化 +39.48%）；仅排障核对默认求值树时短时改 DEBUG
export VLLM_LOGGING_LEVEL=INFO
vllm serve /path/to/Qwen3-30B-A3B-W8A8 \
    --served-model-name qwen3-30b-a3b \
    --tensor-parallel-size 4 \
    --enable-expert-parallel \
    --quantization ascend \
    --gpu-memory-utilization 0.90 \
    --max-model-len 16384 \
    --max-num-seqs 128 \
    --max-num-batched-tokens 8192 \
    --compilation-config '{"cudagraph_mode":"FULL_DECODE_ONLY"}' \
    --additional-config '{"ascend_compilation_config":{"enable_npugraph_ex":true,"enable_static_kernel":true}}'

# 2. 从启动日志核实默认批预算求值结果与显存四项实测账单
grep -E "Defaulting max_num_batched_tokens|Actual usage:|Available KV cache memory" serve.log
```

- **核验显存比例与预算外余量**：`CacheConfig.gpu_memory_utilization` 在源码中默认为 `0.92`[C1]（`faqs.md` 仍残留 `0.9` 旧文案[S27]）；未显式指定 `--kv-cache-memory` 时，`NPUWorker` 先按 `total_memory * gpu_memory_utilization` 计算 `requested_memory`（来源 19），经 `profile_run()` 扣减权重、激活峰值与非 Torch 增量后再应用多组缩放、逐层复用、卸载与 KVPP 调整（来源 20），最后执行 `capture_model()` 录图并基于 `requested_memory`（自动路径）或初始空闲显存扣除图显存与 `150 MiB` 裕度打印 `--kv-cache-memory` 参考建议[C21]。`--max-model-len` 未传时取 `config.json` 推导值，并在预留 1 个空块后通过 `_check_enough_kv_cache_memory` 校验单条满长容量（来源 2、9）。
- **核验批预算 6 分支与 `SP + PCP` 写回**：`NPUPlatform.get_device_total_memory()` 在 `torch_npu` 初始化前抛 `NotImplementedError`[C12]，使 `get_batch_defaults()` 将 `device_memory` 置 `0`、`device_name` 置空串而落入 `2048` / `8192` 小档（初始化后依次匹配 `>= 160 GiB` 与 `>= 70 GiB` 非 `"a100"` 档）[C6]，再经 `_set_default_max_num_seqs_and_batched_tokens_args()` 依次处理 `use_batched_dp_moe`、`throughput` 翻倍、关闭 `chunked_prefill`、多模态 `is_mm_prefix_lm` 与模型上限截断（来源 7；自定义启动器是否提前初始化 `torch_npu` 须由真机 debug 日志确认[I]）。开启 `PP > 1` 时前 `PP - 1` 段将 `lm_head` 替换为 `PPMissingLayer` 并跳过末段词表投影试跑[S28]（来源 10–11）；叠 `CPP` 时官方指南推荐将 `max_num_batched_tokens` 放大 `2~4` 倍[S31]；开启 `PCP > 1` 且 `enable_sp` 激活时，`AscendConfig` 按 `cdiv` 将其静默向上取整为 `tp * pcp` 倍数[C17]。
- **核验图模式、调度器与环境分级**：`enable_static_kernel=True` 在省略 `enable_super_kernel` 时默认联动置真，`310P` 静默全关，其余卡型缺前置单开抛 `AssertionError`[C16]；而 `NONE`、`PIECEWISE`、`FULL_AND_PIECEWISE` 会在 `_setup_compile_backend` 中将三项融合静默重置为 `False`（来源 14），且非 eager 模式下 `FA3`（`AscendFAImpl`）拒绝 `FULL_DECODE_ONLY`[S30]（来源 22）。未在 `vllm_ascend` Python/C++ 仓内直接读取但出现在官方部署教程中的 `HCCL_*` / `ASCEND_*` 变量（如 `HCCL_BUFFSIZE_EP`）不能排除底层 CANN 消费，统一判为待核 `unknown`[I]。

### 会报什么错

| 触发场景 | 现象（异常或静默改写） | 源码根因与修法 |
|---|---|---|
| A2/A3/950 单开 `enable_super_kernel: true` 未开 `enable_static_kernel` | 启动抛 `AssertionError: Super kernel generation requires static kernel to be enabled.` | 补齐 `enable_npugraph_ex: true` 与 `enable_static_kernel: true`，且保持 `FULL_DECODE_ONLY` / `FULL`（来源 16） |
| `FA3`（未开 `--enforce-eager`）配 `cudagraph_mode: "FULL_DECODE_ONLY"` | 启动抛 `ValueError: AscendFAImpl does not support ACL graph capture with FULL_DECODE_ONLY mode.` | 改用默认 FIA 后端、改为 `"PIECEWISE"` 或传 `--enforce-eager`（来源 22） |
| `PCP > 1` 未导出 `VLLM_USE_V2_MODEL_RUNNER=1` | 启动抛 `ValueError: PCP ... is not supported by vLLM Ascend.`（不会静默代开 `MRV2`） | 启动前设置 `export VLLM_USE_V2_MODEL_RUNNER=1`[C15] |
| 多扩展调度器同时开启（如 `recompute_scheduler` + `batch_job_sched`） | 不报错，`scheduler_cls` 被后写者静默覆盖为 `BatchJobAwareScheduler` / `BatchJobAwareAsyncScheduler`（与 `short_request_first` 同开则抛 `ValueError`） | 单实例只保留一种扩展调度策略[C13][C14] |
| `MooncakeConnectorV1` 在 GQA 模型开 C8 KV 量化，或 D 端 `PP > 1` / `PCP > 1` | GQA+C8 抛 `ValueError`；D 端 `PP > 1` 触发 `AssertionError`、`PCP > 1` 抛 `ValueError`；跨机 RoCE MoE 同开 `PP > 1` 与 `DP > 1` 无启动守卫但在运行期失败 | GQA+C8 换 `MooncakeLayerwiseConnector`[C18]；D 端固定 `PP=1`、`PCP=1`[C23]；跨机 RoCE MoE 固定 `PP=1` 或 `DP=1`[S29] |

### 版本差异

| 核验维度 | `v0.23.0 (2c59ff10)` | `v0.26.0rc (2ed6cbba)` | `v0.30.0 (c09d3e20)` | `main (8d6180e2)` |
|---|---|---|---|---|
| `get_device_total_memory` 与默认批预算 | 无条件抛 `NotImplementedError`[C32]，上游仅 `70 GiB` 两档表，常规在线从 `2048` 起算 | 仍无条件抛 `NotImplementedError`，上游延续 `70 GiB` 两档表与常规在线 `2048` 起点 | `torch_npu` 未初始化时抛 `NotImplementedError`（初始化后可读容量并匹配 `>=160` / `70~<160 GiB` 非 A100 三档表，新增 `--max-num-queued-reqs`）；未初始化常规在线从 `2048`、批式 DP MoE 从 `256` 起算，保留 `max_num_seqs` 独立收口与 `SP+PCP` 取整 | 延续未初始化抛 `NotImplementedError`、三档硬件表、独立缺省求值与 `SP+PCP` 整除写回机制 |
| `gpu_memory_utilization` 默认行为 | `CacheConfig` 字段默认 `0.92` | `CacheConfig` 字段默认 `0.92` | `CacheConfig` 字段默认 `0.92`（`faqs.md` 滞留 `0.9` 文本） | 字段改为 `None`，由 `resolved_gpu_memory_utilization` 在常规模式下解析为 `0.92`（可扩展 KV 模式为 `1.0`） |
| 三级图融合与 `950` 自定义算子 | 仅 `enable_npugraph_ex` / `enable_static_kernel`，尚无 `enable_super_kernel` | 引入 `enable_super_kernel`（省略时默认跟随 `static_kernel`，`310P` 与分段图静默置假） | 迁入 `@config` 校验链，保持单开 `AssertionError` 与非完整图重置；`950 (A5)` 缺 `RUNTIME_CUSTOM_OPS` 静默禁用 `vllm_ascend_C` | `950 (A5)` 补齐 `RUNTIME_CUSTOM_OPS` 默认启用 `vllm_ascend_C`（除非设 `VLLM_BATCH_INVARIANT`） |
| 扩展调度器链与动态分块 `CPP` | 顶层 `profiling_chunk_config` 要求 `PP > 1` 并覆盖前序调度器 | 收拢至 `scheduler_config` 下（顶层同名键打印弃用告警），延续多调度器顺序覆盖 | 迁入 `@config` Pydantic 校验链，保持嵌套兼容及 `profiling_chunk` → `batch_job_sched` 按同步/异步类依次静默后写覆盖 | **彻底移除 `profiling_chunk_config`（`CPP`，PR #21310）**，`batch_job_sched_config` 仍无条件覆盖前序调度器[C34] |
| 序列并行与原生分块 `FP8` 联动 | 早期 SP 与分块 `FP8` 适配阶段 | 延续上游 `PassConfig.enable_sp` | `PassConfig.enable_sp` 配 `PP > 1` 静默追加 `+rms_norm`；原生分块 `FP8` 在 `950` 转 `MXFP8`、在 `A2/A3` 静默反量化被转换权重回 `BF16`（该部分元素驻留字节翻倍）[D] | 上游移除 `PassConfig.enable_sp`（`FlashComm1` 激活时打印 `warning_once` 告警并关闭已启用的量化 All-Reduce）；缺 FP8 权重矩阵乘能力的 `A2/A3` 加载原生分块 `FP8` 改为直接抛 `NotImplementedError`[C35] |

### 源码位置

以下编号一一对应页首 `sources` 列表的第 1–36 项（源码项为 `C1`–`C26`、`C32`–`C36`，官方文档项为 `S27`–`S31`）：

- 来源 1（C1）：`vllm@ced6857a:vllm/config/cache.py#L103-L110` — `CacheConfig.gpu_memory_utilization` 默认值 `0.92` 与单实例比例定义。
- 来源 2（C2）：`vllm@ced6857a:vllm/config/model.py#L2497-L2544` — `max_model_len` 默认推导、`-1` 自动适配与 `VLLM_ALLOW_LONG_MAX_MODEL_LEN` 越界检查。
- 来源 3（C3）：`vllm@ced6857a:vllm/config/scheduler.py#L42-L86` — `DEFAULT_MAX_NUM_BATCHED_TOKENS=2048`、`BATCHED_DP=256`、`DEFAULT_MAX_NUM_SEQS=128` 及 `max_num_queued_reqs` 区别。
- 来源 4（C4）：`vllm@ced6857a:vllm/config/compilation.py#L60-L111` — `CUDAGraphMode` 枚举、`requires_piecewise_compilation()` 与 `has_full_cudagraphs()`。
- 来源 5（C5）：`vllm@ced6857a:vllm/config/vllm.py#L1877-L1899` — `PassConfig.enable_sp` 与 `PP > 1` 同开时静默追加 `+rms_norm`。
- 来源 6（C6）：`vllm@ced6857a:vllm/engine/arg_utils.py#L2701-L2792` — `EngineArgs.get_batch_defaults()` 捕获异常置 `device_memory = 0`、`device_name = ""` 及三档硬件查表。
- 来源 7（C7）：`vllm@ced6857a:vllm/engine/arg_utils.py#L2904-L2990` — `_set_default_max_num_seqs_and_batched_tokens_args()` 完整 6 分支顺序求值。
- 来源 8（C8）：`vllm@ced6857a:vllm/v1/core/sched/scheduler.py#L581-L665` — V1 调度器先遍历 `RUNNING` 请求扣减待算 token（普通稳定 Decode 为 `1`、投机验证为 `1+K`，受总预算与槽位约束）。
- 来源 9（C9）：`vllm@ced6857a:vllm/v1/core/kv_cache_utils.py#L2722-L2742` — 预留 1 个永久空块后执行 `_check_enough_kv_cache_memory` 校验 `max_model_len`。
- 来源 10（C10）：`vllm@ced6857a:vllm/model_executor/models/qwen3.py#L297-L308` — 非末段 PP 将 `lm_head` 替换为 `PPMissingLayer`。
- 来源 11（C11）：`vllm@ced6857a:vllm/v1/worker/gpu_model_runner.py#L6523-L6534` — `profile_run()` 在非末段 PP 跳过末段 `_dummy_sampler_run` 投影试跑。
- 来源 12（C12）：`vllm-ascend@c09d3e20:vllm_ascend/platform.py#L231-L245` — `NPUPlatform.get_device_total_memory()` 在 `torch_npu` 初始化前抛 `NotImplementedError`。
- 来源 13（C13）：`vllm-ascend@c09d3e20:vllm_ascend/platform.py#L1052-L1147` — `short_request_first`、`dyntra_lb`、`profiling_chunk` 异步校验及 `recompute_scheduler` 角色门禁。
- 来源 14（C14）：`vllm-ascend@c09d3e20:vllm_ascend/platform.py#L1313-L1408` — `_setup_compile_backend` 非完整图重置三项融合与 `_setup_worker_and_scheduler` 顺序覆盖链。
- 来源 15（C15）：`vllm-ascend@c09d3e20:vllm_ascend/platform.py#L1650-L1701` — `PCP > 1` 强制校验 `use_v2_model_runner` 及 `PCP + DCP` 整除约束。
- 来源 16（C16）：`vllm-ascend@c09d3e20:vllm_ascend/ascend_config.py#L131-L170` — `static_kernel` 默认联动 `super_kernel`、`310P` 静默降级与单开 `AssertionError`。
- 来源 17（C17）：`vllm-ascend@c09d3e20:vllm_ascend/ascend_config.py#L697-L839` — `DSA-CP`、`CPP` 约束、`FlashComm1` 降级、`SP+PCP` 向上取整写回及 `finegrained_tp` 校验。
- 来源 18（C18）：`vllm-ascend@c09d3e20:vllm_ascend/ascend_config.py#L1019-L1043` — `_check_mooncake_c8_kv_cache_quant` 拦截 GQA + C8 并提示改用 `MooncakeLayerwiseConnector`。
- 来源 19（C19）：`vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L461-L475` — `requested_memory = init_snapshot.total_memory * gpu_memory_utilization`。
- 来源 20（C20）：`vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L601-L638` — `determine_available_memory` 扣减权重、激活峰值与非 Torch 增量。
- 来源 21（C21）：`vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L907-L945` — KV 分配后 `capture_model()` 录图显存统计与 `150 MiB` 裕度建议。
- 来源 22（C22）：`vllm-ascend@c09d3e20:vllm_ascend/attention/fa3_v1.py#L42-L59` — `AscendFAImpl`（FA3）拒绝 `FULL_DECODE_ONLY`。
- 来源 23（C23）：`vllm-ascend@c09d3e20:vllm_ascend/distributed/kv_transfer/kv_p2p/mooncake_connector.py#L2145-L2242` — `MooncakeConnector` 禁止 `PP > 1` 与 `PCP > 1` 同开，并断言 D 端 `PCP == 1`、`PP == 1`。
- 来源 24（C24）：`vllm-ascend@c09d3e20:vllm_ascend/quantization/methods/w8a8/fp8_block.py#L17-L34` — 原生分块 `FP8` 在 `950` 转 `MXFP8` 与在 `A2/A3` 静默反量化回 `BF16`。
- 来源 25（C25）：`vllm-ascend@c09d3e20:vllm_ascend/utils.py#L558-L563` — `v0.30.0` 在 `950` 上静默禁用 `vllm_ascend_C`。
- 来源 26（C26）：`vllm-ascend@c09d3e20:vllm_ascend/envs.py#L66-L69` — 仓内显式注册的 `ASCEND_HOME_PATH`、`HCCL_SO_PATH` 等环境变量。
- 来源 27（S27）：`vllm-ascend@c09d3e20:docs/source/faqs.md#L146-L150` — FAQ 中保留的 `--gpu-memory-utilization` `0.9` 历史说明。
- 来源 28（S28）：`vllm-ascend@c09d3e20:docs/source/user_guide/feature_guide/pipeline_parallel.md#L180-L257` — PP 层段自动/手工划分与末段 `lm_head`/采样平衡说明。
- 来源 29（S29）：`vllm-ascend@c09d3e20:docs/source/user_guide/feature_guide/pipeline_parallel.md#L437-L440` — 跨机 RoCE MoE 禁止 `PP > 1` + `DP > 1` 及 D 端 `PP=1` 约束。
- 来源 30（S30）：`vllm-ascend@c09d3e20:docs/source/user_guide/feature_guide/flash_attention.md#L40-L145` — `FA3` 须配 `PIECEWISE` 图模式文档说明。
- 来源 31（S31）：`vllm-ascend@c09d3e20:docs/source/user_guide/feature_guide/dynamic_chunk_pipeline_parallel.md#L196-L208` — 动态分块 `CPP` 推荐将 `max_num_batched_tokens` 调大 `2~4` 倍。
- 来源 32–36（C32–C36）：`v0.23.0`（`2c59ff10`）、`v0.26.0rc`（`2ed6cbba`）无条件抛 `NotImplementedError`，以及社区 `main`（`8d6180e2` / `ba15685a`）移除 `CPP`、`A2/A3` 原生 `FP8` 报错与 `resolved_gpu_memory_utilization` 演进对照。
- 推导与待核边界说明：原版浮点与分块 `FP8` 在 `A2/A3` 上驻留字节翻倍由 `fp8_block.py`（来源 24）反量化回 `BF16`（2 字节/元素）直接推出；自定义 Python 入口是否提前初始化 `torch_npu` 及零仓内读取的 `HCCL_*` / `ASCEND_*` 变量是否被特定版本 CANN 消费，需结合运行期日志与对应版本 CANN 手册实测确认。
