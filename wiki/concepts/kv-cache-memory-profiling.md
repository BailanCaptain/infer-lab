---
id: kv-cache-memory-profiling
title: KV cache 显存预算：启动时怎样一项项扣出来
type: concept
legacyAnchors:
  放到-glm-双机一张卡的预算怎样扣: 混合注意力和两种-moe-路径怎样影响显存试跑
summary: >-
  每张 NPU 在启动期按「总显存 × 显存比例」划定自动预算，装完权重后先试跑前向（常规路径跑单步上限，满足融合通信门槛的混合专家模型先加跑小档），量出激活峰值与非 Torch 净增量，扣完三项后切成物理 KV 块；自动路径下录图与运行期新增缓冲由预算外 1−u 余量支付。
aliases:
  - KV Cache Memory Profiling
  - memory profiling
  - 显存探测
  - 显存量测
  - 显存预算
  - 显存容量
  - 缓存预算
  - gpu_memory_utilization
  - gpu-memory-utilization
  - '--gpu-memory-utilization'
  - kv_cache_memory_bytes
  - '--kv-cache-memory'
  - kv-cache-memory-bytes
  - '--kv-cache-memory-bytes'
  - num_gpu_blocks_override
  - num-gpu-blocks-override
  - KV 显式字节预算
  - KV 块数覆盖
  - profile_run
  - profile run
  - determine_available_memory
  - non_torch_increase
  - non_torch
  - 非 torch 增量
  - CacheConfig
  - total_npu_memory
  - 60.96 GiB
chapters:
  - '05'
sources:
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L460-L496'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L566-L667'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L668-L754'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L879-L955'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/model_runner_v1.py#L3909-L3923'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/model_runner_v1.py#L4328-L4348'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/model_runner_v1.py#L4372-L4478'
  - 'vllm-ascend@c09d3e20:vllm_ascend/platform.py#L209-L212'
  - 'vllm-ascend@c09d3e20:vllm_ascend/utils.py#L73-L77'
  - 'vllm-ascend@c09d3e20:vllm_ascend/utils.py#L1241-L1288'
  - 'vllm-ascend@c09d3e20:vllm_ascend/utils.py#L1482-L1545'
  - 'vllm-ascend@c09d3e20:vllm_ascend/patch/worker/patch_distributed.py#L39-L187'
  - 'vllm@ced6857a:vllm/utils/mem_utils.py#L81-L161'
  - 'vllm@ced6857a:vllm/utils/mem_utils.py#L228-L321'
  - 'vllm@ced6857a:vllm/config/cache.py#L103-L126'
  - 'vllm@ced6857a:vllm/config/cache.py#L228-L235'
  - 'vllm@ced6857a:vllm/v1/engine/core.py#L254-L320'
  - 'vllm@ced6857a:vllm/v1/engine/core_client.py#L814-L818'
  - 'vllm@ced6857a:vllm/v1/core/kv_cache_utils.py#L975-L1015'
  - 'vllm@ced6857a:vllm/v1/core/kv_cache_utils.py#L2697-L2774'
  - 'vllm@ced6857a:vllm/v1/worker/gpu_worker.py#L528-L600'
  - 'vllm@ced6857a:vllm/v1/worker/gpu_model_runner.py#L6522-L6535'
  - 'vllm@ced6857a:docs/configuration/conserving_memory.md#L78-L185'
  - 'vllm-ascend@8d6180e2:vllm_ascend/worker/worker.py#L475-L587'
  - 'vllm-ascend@8d6180e2:vllm_ascend/worker/worker.py#L670-L865'
  - 'vllm-ascend@8d6180e2:vllm_ascend/worker/worker.py#L1034-L1075'
  - 'vllm-ascend@8d6180e2:vllm_ascend/worker/v2/model_runner.py#L804-L835'
  - 'vllm@ba15685a:vllm/config/cache.py#L216-L256'
  - 'vllm@ba15685a:vllm/config/cache.py#L381-L390'
  - 'vllm@ba15685a:vllm/v1/core/kv_cache_planning.py#L1521-L1605'
  - 'vllm-ascend@2c59ff10:vllm_ascend/worker/worker.py#L527-L742'
  - 'vllm-ascend@2ed6cbba:vllm_ascend/worker/worker.py#L575-L819'
  - 'vllm@0fc695fc:vllm/config/cache.py#L67-L88'
  - 'vllm@568afb3a:vllm/config/cache.py#L68-L89'
  - >-
    https://github.com/vllm-project/vllm-ascend/blob/0576b6471c7a35707920a665352391d33c77451c/docs/source/tutorials/models/GLM5.3-Flash.md
  - 'vllm-ascend@db701c1f:vllm_ascend/worker/worker.py#L464-L597'
  - 'vllm-ascend@db701c1f:vllm_ascend/worker/worker.py#L717-L758'
  - 'vllm-ascend@db701c1f:vllm_ascend/attention/sfa_v1.py#L1660-L1666'
  - 'vllm@0fc695fc:vllm/model_executor/layers/mamba/gdn/kimi_gdn_linear_attn.py#L233-L284'
  - 'vllm-ascend@db701c1f:vllm_ascend/ops/kimi_kda.py#L244-L291'
  - 'vllm-ascend@db701c1f:vllm_ascend/patch/platform/patch_kv_cache_utils.py#L459-L548'
  - 'https://github.com/vllm-project/vllm/issues/56830'
  - >-
    raw:sha256-33dba601f999712c1a51ec9bd5b263c1cb45ff47b831f0e31ecff03e8120e6e3.md#L1-L1457
  - >-
    raw:sha256-98d6d73e95b70ca222595dae1ec4a72589432e386f6e09b0ac90a1dc34696aef.md#L3-L258
  - >-
    raw:sha256-98d6d73e95b70ca222595dae1ec4a72589432e386f6e09b0ac90a1dc34696aef.md#L705-L1077
  - >-
    raw:sha256-98d6d73e95b70ca222595dae1ec4a72589432e386f6e09b0ac90a1dc34696aef.md#L1466-L1505
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L762-L778'
  - 'vllm-ascend@c09d3e20:vllm_ascend/attention/attention_v1.py#L664-L686'
  - 'vllm-ascend@c09d3e20:vllm_ascend/device/device_op.py#L212-L224'
  - 'vllm-ascend@c09d3e20:vllm_ascend/compilation/acl_graph.py#L275-L281'
  - 'vllm@ced6857a:vllm/v1/worker/gpu_model_runner.py#L6888-L6932'
  - 'vllm-ascend@c09d3e20:vllm_ascend/patch/worker/_hccl_pg_registry.py#L28-L45'
  - 'vllm-ascend@c09d3e20:vllm_ascend/patch/worker/_hccl_pg_registry.py#L161-L181'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ascend_forward_context.py#L297-L316'
  - 'vllm@ced6857a:vllm/engine/arg_utils.py#L1262-L1278'
  - 'vllm-ascend@2ed6cbba:vllm_ascend/worker/worker.py#L511-L574'
verified:
  - releases/v0.23.0
  - releases/v0.26.0rc
  - releases/v0.30.0
  - main
evidence: C
relations:
  - to: kv-cache
    kind: builds-on
    note: 先理解每层为什么要跨步保留历史 K、V，才能看清为什么要把剩余显存全部拨给缓存池
  - to: paged-attention
    kind: builds-on
    note: 扣完非 KV 开销后的可用字节预算，最终要按固定块长切成物理分页块供请求借还
  - to: device-memory
    kind: builds-on
    note: 显存量测的七级账本对应设备 HBM 里权重、激活、非 Torch 与 KV 池四类物理占用
  - to: hccl-buffer
    kind: builds-on
    note: 建组前快照使已具象化 HCCL 缓冲已包含在 non_torch_increase 内，去重规则见该页
  - to: npu-worker-lifecycle
    kind: builds-on
    note: 显存快照、通信建组、装权重、量预算、建池与录图的严格先后顺序由 Worker 启动链固定
contradicts: []
updated: '2026-11-23'
origin: gap
rawSources:
  - >-
    raw/sha256-33dba601f999712c1a51ec9bd5b263c1cb45ff47b831f0e31ecff03e8120e6e3.md
  - >-
    raw/sha256-56af680207818f343bdc2d4b2dd36d4c1663bd196134b8a93711cb7d6ec2217f.md
  - >-
    raw/sha256-a1026f7df3575e077953d95909c1d1d1639fcad49299256f5fcb3069614b9e26.md
  - >-
    raw/sha256-98d6d73e95b70ca222595dae1ec4a72589432e386f6e09b0ac90a1dc34696aef.md
---

## 启动时怎样知道还能给 KV cache 多少显存？

**memory profiling（显存量测，对应 `NPUWorker.determine_available_memory`）是 vLLM 在接请求前做的一次显存记账。** [KV cache](kv-cache.md) 保存每条请求已算过的历史键值向量，经 [PagedAttention](paged-attention.md) 切成定长块按需借还；它分到多少显存，直接决定实例能同时留住多少条请求与多长的上下文。自动规划路径先按「整卡总显存 × 显存比例」划出实例预算，装完权重后再用假输入试跑一次单步最大批量前向（`profile_run`），把激活峰值与非 Torch 净增量一起扣掉，剩余预算一次性切成物理 KV 块。

这一步固定发生在 [NPUWorker 启动](npu-worker-lifecycle.md)的第 4 步：选卡建组与加载权重已经完成，但缓存池尚未分配，逐 token 生成（decode）阶段的静态图（[ACL Graph](acl-graph.md)，预先录制单步前向算子序列以便同形状直接回放）也尚未录制。以 `vllm-ascend` `v0.30.0`（配套 `vllm` `v0.30.0`）为主基线，整张 NPU 的高带宽显存（HBM，设备侧三类数据分工见[设备内存](device-memory.md)）按**七级顺序**切分落位：

```wiki-diagram
file: mem-prof-plate-cutaway
```

顺着剖面图的六根引线对照下方分层瀑布条，每一级都在上一级基础上继续收敛边界：

```wiki-diagram
file: kv-cache-memory-profiling
```

1. **第 1–2 级 · 拍启动快照、划定预算上限与预算外 `1 − u` 余量。** `NPUWorker._init_device` 在**初始化分布式通信组之前**拍下启动快照 `init_snapshot`（`MemorySnapshot`，记录某一时刻整卡空闲与 PyTorch 分配器读数的快照对象），记下总显存 `total_memory` 与空闲显存 `free_memory`。随后按 `requested_memory = total_memory × gpu_memory_utilization` 定下实例预算（`v0.30.0` 默认 `0.92`，生产脚本常手传 `0.90`）。若启动空闲显存已小于 `requested_memory`，说明同卡其他进程或底层上下文占走了超过 `1 − u` 的空间，进程当场抛 `ValueError` 退出。
2. **第 3 级 · 扣常驻模型权重（`weights_memory`）。** 建好通信组后，`load_model()` 在显存计量器（`DeviceMemoryProfiler`）内加载本卡权重分片，完成昇腾矩阵核偏好的分块排布（`FRACTAL_NZ`）与量化缩放系数构造。加载前后 `torch.npu.max_memory_allocated` 之差记为 `model_memory_usage`，推理全程常驻不释放。
3. **第 4 级 · 扣试跑激活与算子工作区峰值（`torch_peak_increase`）。** 进入 `memory_profiling` 上下文后，`model_runner.profile_run()` 按单步最大批量（`max_num_batched_tokens`）构造假输入跑前向；混合专家模型（**MoE**）满足 **MC2**（昇腾计算与通信融合算子）门槛时，会先加跑一次小档试跑。程序在**图捕获之前**读取 PyTorch 分配器峰值增量 `profile_torch_peak - before_profile.torch_peak`，避免把后续图池显存重复算进激活。
4. **第 5 级 · 扣非 Torch 净增量（`non_torch_increase`，已含试跑期落地的 HCCL 缓冲——严禁二次重扣！）。** HCCL（昇腾集合通信库）通信域缓冲与 CANN（昇腾底层算子与运行时库）流上下文不经过 PyTorch 分配器，只能用前后两张快照的非 Torch 占用净差衡量（单次读数为 `(total - free) - memory_reserved`）。`init_snapshot` 拍在建通信组**之前**，建组与试跑期间已落地且在采样时刻仍存在的通信与运行时占用**已经计入 `non_torch_increase`**。只有启动前纯纸面估算才需单独算 [HCCL buffer](hccl-buffer.md)；读启动日志时**绝不能在 `non_kv_cache_memory` 之上再手工减一遍 HCCL 缓冲**。
5. **第 6 级 · 切分页 KV 块池（`available_kv_cache_memory_bytes → min_num_blocks`）。** 自动预算扣完上述三项后，还会按需经过多组布局、层复用、稀疏卸载或跨流水线 KV 共享（`KVPP`）修正，再报给 `EngineCore`。`EngineCore` 按每块字节数（昇腾标准注意力默认 `block_size = 128` 个 token）在同组各卡间取最小块数 `min_num_blocks`，一次性分配物理 KV 池。
6. **第 7 级 · 切完 KV 才录制的 `ACL Graph` 与建议值里的 `150 MiB` 裕度。** 建完 KV 池后，`compile_or_warm_up_model()` 才执行预热并调 `capture_model()` 录图。在未传 `--kv-cache-memory-bytes` 的自动比例路径下，图显存（`npugraph_memory_bytes`）、快照前已占显存与运行期延迟创建的缓冲，全部由最右侧的**预算外 `1 − u` 余量**承担。Worker 录完图还会打印一行汇总日志：分别按 `requested_memory` 与启动 `free_memory` 计算两份字节建议值，各自扣掉权重、激活峰值、非 Torch 净增量、图显存及 **`150 MiB`**（`redundancy_buffer`）安全扣减项。

## 为什么要先试跑？代价落在哪里？

**权重、临时激活与 KV cache 的生命周期截然不同，决定了不能跳过试跑直接把“当前空闲显存”全分给缓存池。** 权重加载完体积就固定；每层中间结果与算子临时工作区（激活峰值）随单步 token 数、量化方案和通信路径波动，算完一步就能留给下一步复用；KV cache 则要替在途请求跨许多轮保留。装完权重后必须先真跑前向——常规路径按单步上限跑一次，满足 MC2 门槛的 MoE 先加跑小档再跑主上限——把峰值工作区与非 Torch 净增量圈出来，余量才能安全交给 KV 池。

这套机制的工程代价落在三处：

- **启动期多跑前向并触发首次编译。** `profile_run()` 要按单步 token 上限真跑前向（MoE 命中 MC2 时跑两次）。它同时承担算子与模型的首次编译，即便手动传了 `--kv-cache-memory-bytes` 指定字节预算，试跑也照常执行，省掉的只是自动比例扣减。
- **量测结果与当前配置强绑定。** 量到的是当前 `--max-num-batched-tokens`、量化精度、并行切分与执行模式下的开销（联动细节见[核心 CLI 调参](core-cli-params.md)）。改动任意一项，权重或工作区峰值都会变化，旧的预算建议值不再成立。
- **量不到切完 KV 之后才出现的占用。** 试跑时尚未录图，且试跑按 `force_eager` 逐算子执行、不构造真实注意力块表元数据（`_should_build_dummy_attn_metadata` 返回 `False`）。首次真实前向或录图阶段才创建的缓冲不在三项扣减之内，自动路径下全靠 `1 − u` 预算外余量兜底。

读启动日志与排障时，务必先把下面三个名字相近的量分清：

| 显存口径 | 计算关系 | 实际装什么 |
|---|---|---|
| 实例总预算（`requested_memory`） | $\text{总显存} \times \text{gpu\_memory\_utilization}$ | 自动路径下由权重、试跑激活峰值、非 Torch 净增量与可用 KV 池共用 |
| 可用 KV 显存（`available_kv_cache_memory_bytes`） | 自动路径为 $\text{实例总预算} - (\text{权重} + \text{激活峰值} + \text{非 Torch 净增量})$（含布局修正） | 只给 KV cache，按每块字节数一次性切成物理块 |
| 预算外余量（Unbudgeted Headroom） | $\text{总显存} \times (1 - \text{gpu\_memory\_utilization})$ | 自动路径下承担快照前已占显存、切完 KV 后录制的 `ACL Graph` 与运行期延迟缓冲 |

## 放到 v0.30.0 标准部署：Qwen3-8B 单卡与 Qwen3-30B-A3B 四卡怎么算？

把上述七级流水线写成自动比例路径的单卡代数算式。设单卡总显存为 $M_{\text{total}}$、预算比例为 $u$、常驻权重为 $M_{\text{weights}}$、试跑激活增量为 $\Delta M_{\text{torch\_peak}}$、非 Torch 净增量为 $\Delta M_{\text{non\_torch}}$，每块字节数为 $B_{\text{block}}$。在不触发特殊压缩或分层卸载缩放的标准路径下，单卡可用字节与同组最终块数满足：

$$M_{\text{KV}} = M_{\text{total}} \times u - \bigl(M_{\text{weights}} + \Delta M_{\text{torch\_peak}} + \Delta M_{\text{non\_torch}}\bigr), \qquad N_{\text{blocks}} = \min_{r} \left\lfloor \frac{M_{\text{KV}}^{(r)}}{B_{\text{block}}} \right\rfloor$$

下面落到 `64 GiB` Atlas 800 A2，对比本站两组标准标尺模型：

- **显存水位**：取默认 $u = 0.92$，对应预算上限 $58.88\text{ GiB}$、预算外余量 $5.12\text{ GiB}$。若生产环境显式传 `--gpu-memory-utilization 0.90`，预算上限收敛为 $57.60\text{ GiB}$，预算外余量扩至 $6.40\text{ GiB}$。
- **单卡 `Qwen3-8B`**：`BF16`（16 位脑浮点）稠密分组查询注意力（GQA），36 层、8 个 KV 头、`head_dim = 128`（参数推导见[读懂 HF 模型目录](hf-model-anatomy.md#完整算账对照qwen3-8b-vs-qwen3-30b-a3b)）。
- **四卡 `Qwen3-30B-A3B`**：`W8A8_DYNAMIC`（8 位权重量化与按 token 动态激活量化）混合专家，张量并行 `TP=4`、专家并行 `EP=4`、数据并行 `DP=1`；48 层、每层 128 个路由专家（每卡分 32 个本地专家），4 个 KV 头按 TP4 切到每卡 1 个 KV 头（量化布局见[量化](quantization.md#放到-v0300-标准部署两个-8-位分别从哪来)）。

```wiki-diagram
file: mem-prof-fig-qwen3-waterfall
```

对照上图的上下两栏，把两套部署在单张 64 GiB 卡上的七级账目逐行摊开。权重与每块 KV 字节可按模型配置、量化与分片规则静态推出；试跑激活峰值、非 Torch 实测增量与图显存随 CANN 版本及批大小变化，表中取示意值演示扣减闭环，真机以启动日志 `Actual usage` 行复核为准：

| 七级显存账目（单张 `64 GiB` A2 视角） | `Qwen3-8B`（`BF16`，`TP=1` 单卡） | `Qwen3-30B-A3B`（`W8A8_DYNAMIC`，`TP=4 + EP=4, DP=1`） |
|---|---|---|
| 1–2. 总显存与实例预算（默认 $u = 0.92$） | 总计 `64.00 GiB`；预算 `58.88 GiB`，预算外 `1 − u` 留 `5.12 GiB` | 总计 `64.00 GiB`；每卡预算 `58.88 GiB`，预算外 `1 − u` 留 `5.12 GiB` |
| 3. 常驻权重 `weights_memory` | 纯参数 `8.19B × 2 B ≈ 15.26 GiB`（默认 `weight_nz_mode=1` 下 `BF16` 保持常规行主序 `ND`；设 `2` 才转 `FRACTAL_NZ`） | 本卡 32 专家与切分投影 INT8（默认转 `FRACTAL_NZ`）+ 词表/门控 BF16 + 缩放系数 `≈ 7.40 GiB` |
| 4. 试跑激活峰值 `torch_peak_increase` | 按单步批上限跑 1 次前向（示意 `2.14 GiB`） | A2 上 `EP=4`（每卡 32 专家）不满足 MC2 门槛（需 `EP≥16` 且每卡 `≤24` 专家），走 AllGather 跑 1 次主试跑（示意 `2.30 GiB`） |
| 5. 非 Torch 净增量 `non_torch_increase`（含 HCCL） | 单卡 Python 配置字段 `world(200M) + dp(50M)`；含 CANN 流实占示意 `0.60 GiB` | 逻辑 7 组配置字段和 `1,250 MiB`（移除 `group_name` 差异的反事实复用下界为 `450 MiB`）；实占示意 `0.90 GiB`，**已含在试跑差值内** |
| 6. 可用 KV 池与 `128 token` 物理块切分 | 剩余 `40.88 GiB`；每 token 全层 `144 KiB`，每块 **`18.000 MiB`** $\to$ **`2,325` 块**（扣 1 空块剩 `2,324` 可用块） | 单卡剩余 `48.28 GiB`；每卡 1 个 KV 头对应 `24 KiB/tok`，每块 **`3.000 MiB`** $\to$ **`16,479` 块**（扣 1 空块剩 `16,478` 可用块） |
| 7. 切完 KV 后的 `ACL Graph` 与 `150 MiB` 裕度 | 自动路径下图显存从 `5.12 GiB` 预算外支付；建议值另扣 `150 MiB` | 自动路径下四卡录图从各自 `5.12 GiB` 预算外支付；建议值另扣 `150 MiB` |

第 5 级最容易混淆的是 **HCCL 通信域去重与实占的三层口径**（详见 [HCCL buffer](hccl-buffer.md)）。`v0.30.0` 里，普通通信组默认配 `_DEFAULT_BUFFER_SIZE = 200 MiB`，DP 组按 $\max(\lceil(\text{dp\_size}+1)\times 4 / 1\text{ MiB}\rceil, 50)$ 取保底 `50 MiB`。`patch_distributed.py` 的 `_HCCL_PG_REGISTRY` 虽忽略顶层 `group_name`，但 `create_hccl_pg_options` 会向嵌套字典 `Options.hccl_config` 写入各自的 `"group_name"`，而 `_hccl_pg_registry.py` 仍将嵌套 `hccl_config` 原样纳入归一化复用键。

以 `TP=4, EP=4, DP=1` 下的通信进程编号 **`rank 0`** 为例：按正式版嵌套 `group_name` 拆键，7 个逻辑组的 Python 配置字段和为 `1,250 MiB`（另有 `mc2` 组传 `pg_options=None`，交由 CANN 环境变量 `HCCL_BUFFSIZE` 控制）。只有在移除嵌套 `group_name` 差异的反事实完全复用下，字段和下界才降至 `450 MiB`。无论底层 CANN 物理落地多少兆字节，建组与试跑期内已落地且仍保留的占用**都已计入 `non_torch_increase`，读启动日志时绝不可再手工重扣**。

```wiki-tool
tool: formula-ruler
mode: cold-start-budget
model: qwen3-8b
title: 随文活体算例标尺 · 7 级冷启动显存扣减与 1−u 余量
summary: 切换目标卡型、显存比例 u、模型与 TP 并行度，一行核对预算内权重/激活扣减后的剩余 KV 池与预算外 ACLGraph 录图安全余量。
```

### 切成块：各卡取最小，块数不等于并发数

**`EngineCore` 收齐本组所有 Worker 报来的可用 KV 字节数后，先按每块字节数各自整除，再取全组最小的块数 `min_num_blocks` 统一分配，并把多算出的张量空间按比例缩回。** 各卡的激活峰值与非 Torch 增量存在细微波动，取最小值才能保证组内每张卡都装得下同一张块表，也避免大卡白占显存。多 DP 部署下，每个 `EngineCore` 只在自己管辖的卡组内取最小；前端 `core_client.py` 汇总日志时再把各 DP 引擎的 `num_gpu_blocks` 相加（API 侧打印的总块数是多组之和，而非单组容量）。

切块前还要按顺序过三步准入校验：
1. 若传了 `--num-gpu-blocks-override`，先按覆盖块数乘每块字节数重写容量；随后给有缓存组的 Worker 先扣出 `BlockPool` 永久保留的 **1 个空块（null block）**，得到有效校验预算 `check_memory`。
2. 有效校验预算 $\le 0$ 时，直接报 `No available memory`。
3. 剩余空间若连 1 条 `max_model_len` 满长请求都装不下，同样当场报错退出（多缓存组每块规格见 [KV cache 规格](kv-cache-spec.md)）。

**切出来的物理块数绝不等于能同时服务的并发请求数（`max_num_seqs`）。** 物理块池装的是 token 槽位——例如 `Qwen3-8B` 单卡 `2,324` 个可用块对应 `297,472` 个 token 槽位。线上全是 `512` token 短对话时，真正卡住上限的是调度阈值 `--max-num-seqs`（默认 `256`）。若是 `32,768` token 长文档（每条占 `256` 块），最多占满 9 条请求，第 10 条就会借光块池触发抢占重算。混合线性注意力模型还会每条请求固定占住状态块，块数与并发更不能划等号。

### Ascend 910B3 真机启动对账：60.96 GiB 实测基数、图显存逆向增长与 u=0.90 捕获期 OOM

把七级公式放到 `Ascend 910B3` 真机（`CANN 9.1.0` + `vllm-ascend v0.30.0`，原始日志见 [Ascend 910B3 实测基线](../sources/ascend-910b3-measured-baseline.md)）逐项核对，能看清四处纸面 `64 GiB` 算账容易漏掉的细节：

**第一，预算公式的真实基数是 OS 可见总显存 `60.96 GiB`，不是标称 `64.00 GiB`。** `npu-smi 25.5.0` 虽标称每卡 `65,536 MB`（空载板级占用 `3,426 ~ 3,453 MB`），但 `acl.rt.get_mem_info` 暴露给 PyTorch 的设备总容量只有 **`60.96 GiB`**（启动空闲 `60.57 ~ 60.59 GiB`）。`requested_memory = total_memory × u` 直接以 **`60.96 GiB`** 为基数（`u=0.85` 对应 `51.81 GiB`，`u=0.88` 对应 `53.64 GiB`）；相差的 `3.04 GiB` 属底层预留，不可二次扣减。

下表汇总 910B3 上 6 组真机启动的 `Actual usage` 对账（`INFO` 干净态 `rank 0` 读数；两组模型均设 `BF16`、`max_model_len=32768`，水位分别为 `u=0.85` 与 `u=0.88`）：

| 910B3 真机配置 | 权重 / 卡 | `peak_act` | `non_torch` | 可用 KV / 卡（总容量） | `ACLGraph` 图显存 (`INFO` 耗时) |
|---|---:|---:|---:|---|---:|
| `Qwen3-8B` · `TP=1` (`u=0.85`) | `15.29 GiB` | `0.20 GiB` | `0.03 GiB` | `36.29 GiB`（`264,192 tokens`） | **`2.59 GiB`** (`22s`) |
| `Qwen3-8B` · `TP=2` (`u=0.85`) | `7.66 GiB` | `0.20 GiB` | `0.43 GiB` | `43.52 GiB`（`633,728 tokens`） | **`2.92 GiB`** (`32s`) |
| `Qwen3-8B` · `TP=4` (`u=0.85`) | `3.84 GiB` | `0.18 GiB` | `0.43 GiB` | `47.36 GiB`（`1,379,200 tokens`） | **`3.10 GiB`** (`35s`) |
| `Qwen3-8B` · `TP=8` (`u=0.85`) | `1.94 GiB` | `0.17 GiB` | `0.44 GiB` | `49.27 GiB`（`2,869,888 tokens`） | **`3.21 GiB`** (`36s`) |
| `Qwen3-30B-A3B` · `TP=4+EP=4` (`u=0.88`) | `14.27 GiB` | `0.20 GiB` | `0.45 GiB` | `38.73 GiB`（`1,692,032 tokens`） | **`2.30 GiB`** (`67s`) |
| `Qwen3-30B-A3B` · `DP=2+TP=4+EP=8` (`u=0.88`) | `7.52 GiB` | `0.37 GiB` | `0.55 GiB` | `45.21 GiB`（`1,975,168`/DP，双 DP `3,950,336`） | **`2.64 GiB`** (`83s`) |

读表时须留意两点实测边界：`non_torch` 从单卡 `0.03 GiB` 涨到多卡 `0.43 ~ 0.55 GiB` 是两个时间点的非 Torch 占用净差，已含采样时刻仍存在的通信与 CANN 上下文，不能全贴 HCCL 标签、更不能在日志上二次扣除。另外，不同轮次或不同 `rank` 间存在约 `0.01 GiB` 自然波动（如 `DEBUG` 摘录中 `TP=2` 图显存为 `2.93 GiB`、`TP=4` 为 `47.35 GiB` KV / `0.44 GiB` `non_torch`，八卡 MoE 有 1 个 `rank` 报 `2.65 GiB` 图显存）。

**第二，固定 `u` 扩大 TP 时，每卡 KV 池与 `ACL Graph` 图显存反而双双逆向增长。** 单卡权重虽从 `15.29 GiB` 降到 `1.94 GiB`，自动预算却把腾出的空间全数回填进本地 KV 池（`36.29 → 49.27 GiB`）。同时，`capture_model()` 前后空闲显存差值（图显存）反从 **`2.59 GiB` 涨至 `3.21 GiB`**（`+0.62 GiB`）。块数从 `2,064` 增至 `22,421` 后，单层本地 K+V 视图从 `1.008 GiB` 扩至 `1.368 GiB`，融合推理注意力算子（`FIA`）在捕获期需按更大视图申请临时工作区（workspace）。该工作区与多卡集合任务、运行时资源和分配器保留共同计入空闲显存差值；缺少逐算子分配快照时，不能把 `+0.62 GiB` 单独归因给某一项。若线上整图回放（`FULL` 图）在普通 GQA 页交错非连续布局下重放整池连续化拷贝，扩 TP 推高本地 KV 池还会同步放大这项候选开销，详见 [FlashAttention 页](ascend-flash-attention.md#实测劣化剖析页交错-kv-布局为何在-fia-内部触发整池连续化) 与 [Tensor Parallel 页](tensor-parallel.md#ascend-910b3-实测qwen3-8b-从-tp1-扩到-tp8-为何出现负扩展)（待线上 `FULL` 设备时间线验证）。

**第三，`Qwen3-0.6B` 在 `u=0.90` 触发捕获期显存溢出（OOM），标出了 `1 − u` 余量生死线。** 小模型权重极轻，`u=0.90` 下预算几乎全分给了 KV 池。910B3 真机日志显示 `profile_run()` 顺利切出 **`53.47 GiB` KV（`500,480 tokens`，`max_model_len=4,096`，`122.19×`）**，35 档分段图（`PIECEWISE`）也全部录完。但切入整图 `FULL` Decode `1/35` 时，`device_op.py` 的 `FIA` 尝试申请 **`1.98 GiB`**，而此时仅剩 **`1.71 GiB` free**（`allocated 54.62 GiB`、`reserved 58.75 GiB`），当场 OOM 退出。把水位降至 `u=0.82` 后，KV 池收敛至 `48.59 GiB`（`454,912 tokens`，`111.06×`），录图耗时 `21 s`、占用 **`3.90 GiB`** 顺利就绪。可见小模型设高 `u` 不会死在 `profile_run()`，而是在 `capture_model()` 的 `FIA` 捕获阶段因 `1 − u` 余量被挤压而爆显存（也不能拿 8B 的 `2.59 GiB` 套 0.6B 图显存）。

**第四，生产排查后务必关闭 `VLLM_LOGGING_LEVEL=DEBUG`。** `NPUWorker.execute_model()` 每步都会进入 `log_memory_stats()`：`INFO` 级别立刻返回，`DEBUG` 级别则每步读取 `torch.npu.memory_reserved()` 与 `torch.npu.memory_allocated()` 并格式化日志（`TP=8` 服务日志达 `3,312` 行）。叠加 `ACL Graph` 在 `DEBUG` 下的输入 `data_ptr()` 遍历校验，910B3 `TP=8 c=1` 单样本总对照的首字延迟（`TTFT`）从 `139.07 ms` 涨到 `193.98 ms`（`+39.48%`；注意此处读的是分配器计数，并非每步触发设备 `mem_get_info` 同步，两项子开销的精确分摊仍待拆分）。

## 空闲显存变多，为什么量测反而失败

**“整张卡空闲了多少”与“当前 vLLM 实例新占了多少”是两笔不同的账。** `NPUWorker` 在量测末尾设了一条硬断言：`assert self.init_snapshot.free_memory > free_gpu_memory`，要求试跑结束时的整卡空闲显存严格小于启动快照时的值。容器只隔离进程视图，不隔离同卡物理 HBM；一旦同卡另一进程恰好在 `init_snapshot` 与 `after_profile` 之间释放显存，整卡差分读数就会失真。

下面这张图把「外部容器释放触发断言失败」与后一节「多模态试跑提示 ≠ 运行期限制」两类最常见的显存口径边界并排拆清：

```wiki-diagram
file: mem-prof-fig-external-interference
```

按图上方示意数核对一遍：设拍启动快照时整卡空闲 $80\text{ GiB}$，当前 vLLM 实例在加载与试跑期间净增占用 $2\text{ GiB}$，而同卡另一个容器恰好退场释放了 $10\text{ GiB}$：

$$M_{\text{free,after}} = 80 - 2 + 10 = 88\text{ GiB}, \qquad \Delta M_{\text{consumed}} = 80 - 88 = -8\text{ GiB}$$

把整卡表观读数与本实例真实增量并排对照：

| 观察视角 | 快照初值 | 窗口内变化 | 试跑后读数与判定结果 |
|---|---|---|---|
| 本实例真实占用（待测目标） | `0 GiB` | 加载与试跑新增 `+2 GiB` | 真实消耗 `+2 GiB`，本应从预算正常扣除 |
| 同卡其他进程占用（外部干扰） | 已占若干 | 量测窗口内释放 `−10 GiB` | 整卡空闲显存反而从 `80 GiB` 涨到 `88 GiB` |
| `NPUWorker` 整卡差分断言 | `init = 80 GiB` | 表观消耗 `80 − 88 = −8 GiB` | 违反 `init_snapshot.free_memory > free_gpu_memory`，抛 `AssertionError` 中止 |

这类 **`Error in memory profiling` 断言失败**说明“记账基准被外部污染”，与显存耗尽的 **OOM** 完全不是一回事。排障按两步确认：
1. 先按[启动排障](inference-troubleshooting.md#启动依赖与加载还没到接请求这一步)确认报错落在量测断言而非加载/录图，再核查同一时间窗内是否有同卡任务启停（排查时注意 PyTorch `memory_reserved` 包含缓存分配器待复用块，不能只看 `memory_allocated`；分配器跨流复用与大块切分策略见[昇腾算子下发流水与运行时调优](ascend-runtime-and-tuning.md#pytorch_npu_alloc_conf跨流显存提前复用-vs-禁切大块)）；
2. 用对照实验验证：旁路进程全程占稳不释放则正常通过，窗口内释放才复现断言失败。正确修法是隔离设备或错峰拉起，绝不能注释断言。

## 多模态输入的量测尺寸，等于运行时限制吗？

**传给试跑的多模态尺寸提示（profiling size hints），只决定启动时假输入张量按多大规格构造，不会在运行期缩放真实媒体或封顶编码特征缓存。** 多模态模型除了文本 token，还需视觉或音频编码器处理图片、视频与语音；图像分辨率、视频帧数与音频时长直接决定编码激活体积，单靠文本批上限无法覆盖。

对照上图下半部分，上游官方指南通过 `limit_mm_per_prompt` 同时传入数量上限与试跑尺寸提示（例如单请求最多 `5` 张图、试跑按 `512×512` 构造；最多 `1` 段视频、试跑按 `32` 帧 `640×640` 构造）。这两类字段的作用域截然不同：
- **`count` 是运行期准入硬限制**：超过上限的请求会直接拒收；
- **`width` / `height` / `num_frames` 只是 `profile_run()` 的假输入尺寸提示**（超模型上限时钳回有效最大值）。它们不会把线上真实大图缩成 `512×512`，也不会决定视觉编码器（ViT）运行期特征缓存管理器（`EncoderCacheManager`，按单张媒体哈希复用视觉特征向量）的显存预算（机制见[多模态视觉编码与特征缓存](multimodal-encoder-cache.md)）。

因此，线上允许更高清图片或更长视频时，必须在目标尺寸下实测峰值；若要压低线上媒体开销，应配置模型预处理器的像素上限，而非只调小试跑提示。同时须把设备 HBM 与主机内存分开看：多模态预处理缓存位于主机 DRAM（由 `mm_processor_cache_gb` 控制），缩减 NPU 侧 KV 预算不会缩小主机侧缓存。

## 混合注意力和两种 MoE 路径怎样影响显存试跑

当模型同时包含稀疏/线性混合注意力与按 token 数切换通信路径的 MoE 层时，单次试跑与假输入早退都会改变扣减账本。下面以历史 **GLM-5.3-Flash 双机算例**（例外 B，钉点 `vllm@0fc695fc + vllm-ascend@db701c1f`）对照[双机启动的第五步](glm-5-3-flash-two-node.md#启动时发生了什么)。该部署采用 2 台 Atlas 800 A2 共 16 卡、`TP8 / DP2 / EP16`、`W8A8` 量化，并将 `--gpu-memory-utilization` 设为 `0.85`（见[双机部署前提](glm-5-3-flash-two-node.md#部署前提)）。16 个 Worker 各自拍快照、建通信组、加载权重并试跑，两台机器的 `EngineCore` 再收齐本机 8 卡结果定块数、建池与录图：

```wiki-diagram
file: kv-cache-memory-profiling-flow
```

### 试跑两次：先按 128 个 token，再按 8192 个

**GLM 在同一个 `memory_profiling` 区间内连续试跑两次，是为了把 MoE 层的两条通信路径都量进去。** 该部署单步调度上限为 `8192` token（见[调度的 token 预算](one-request.md#第-2-站-调度4-个-token-的预算和-15-个块号)），但 MoE 层按总 token 数切换通信路径：不超过 `128` 走昇腾融合 MC2，超过 `128` 切到 AllGather（见[MoE 通信选择](one-request.md#moe-通信走-mc2-还是-allgather)）。若只按 `8192` 跑一次，MC2 分支永远不会触发。因此批上限大于 `mc2_tokens_capacity`（`128`）且命中 MC2 时，`profile_run()` 先跑 `128` token 假前向，再跑 `8192` token 主试跑，激活峰值取两次合起来的最高点减试跑前基准。

**但试跑按 eager 执行且不构造注意力元数据（`attn_metadata is None`），GLM 两类注意力核心计算均会提前返回：**

- **11 层稀疏多头潜在注意力（MLA）**（压缩键值向量并只挑关键历史块计算，见[稀疏注意力](sparse-attention.md)）：见到元数据为空直接填零返回，内部动态选块索引器（indexer）完全未运行。索引器在首次真实运行或录图时才转出的两份 FP32 副本（每卡约 `54 MiB`，见 [TP 页](tensor-parallel.md#加载权重之外每卡还会创建同样大的运行时副本)）也不会在试跑期出现。
- **34 层 KDA 线性注意力**（用定长二维递归状态代替逐 token 历史键值，见[线性注意力](linear-attention.md)）：照常算完输入侧的 `q`、`k`、`v`、$\beta$ 与门控投影，但在短卷积和分块递归之前就早退，拿着全零输出跑完层末归一化与输出投影。

由于真实请求的批次形状、缓冲复用与异步流生命周期不同于假输入，试跑跳过的分支既不能把单层差值乘 `34` 当上界，也不能断言最多只差一层；额外临时开销必须由预算外余量兜底并经实机压测确认。注意把“试跑跳过递归算子”与“常驻状态占块”分开：KDA 递归状态常驻 KV 池，每条请求固定占 `12` 个块号（仅 7 token 的短请求也要占 `15` 块，见[为什么短请求也占 15 个块](glm-5-3-flash-two-node.md#为什么短请求也占-15-个块)），不会因试跑早退而少占块。

### 三项扣减在 GLM 里各是什么

在双机历史绑定算例中，单张 64 GiB 卡按 `0.85` 划出 `54.40 GiB` 预算，三项非 KV 扣减构成如下：

| 扣减项 | GLM 双机单卡口径 | 算例取值与边界说明 |
|---|---|---|
| 权重 | 须涵盖语言主干、视觉塔、MTP 草稿层及量化辅助张量 | 教学算例假设整卡实载 `21 GiB`（已列语言子账 `21,078 MiB ≈ 20.58 GiB` 未含视觉塔等表外项，见[每张卡上放了什么](glm-5-3-flash-two-node.md#每张卡上放了什么)） |
| 激活峰值 | 128 与 8192 两次试跑合算的 PyTorch 分配最高点增量 | 缺实机日志，与下项合并按教学假设取值 |
| 非 Torch 增量 | 快照之后建立的 HCCL 跨卡通信组缓冲等 | 四个跨卡逻辑组配置字段之和为 `650 M`（折算参考约 `82` 块，不等同实占损失，见[HCCL 容量折算](hccl-buffer.md#配置值怎样折算成容量参考)）；与激活峰值合计假设为 `3.4 GiB` |

按这组教学假设扣完后，单卡剩余 **`30.00 GiB`** 可用 KV 显存，按每块 [7.969 MiB](glm-5-3-flash-two-node.md#占住一个块号要用多少显存)（`8,355,840 B`）切出 **`3,855` 块**。若仅代入已列语言权重子账可得 `3,908` 块，但尚未扣除视觉塔等表外项，不可当成精确设备容量。两组块数的完整字节推导只在唯一出处 [glm-5-3-flash-two-node「剩下的显存变成多少 KV cache」](glm-5-3-flash-two-node.md#剩下的显存变成多少-kv-cache) 维护，本页不重复展开。

### 预算外的 15%：图、副本和启动前已被占的

教程取 `0.85` 意味着每张 64 GiB 卡留出 **`15%`（`9.6 GiB`）** 不进预算（见[两种块数各在什么时候用](glm-5-3-flash-two-node.md#两种块数各在什么时候用)），用来承接四笔预算外开销：
- 启动快照前已被占用的显存；
- 切完 KV 后按 7 个固定尺寸录制的 decode 图（见[启动第七步](glm-5-3-flash-two-node.md#启动时发生了什么)）；
- 每卡约 `54 MiB` 的索引器 FP32 运行时副本；
- 试跑早退未覆盖到的稀疏 MLA 注意力与 KDA 短卷积/递归临时缓冲。

录完图后，未传 `--kv-cache-memory-bytes` 且已记录峰值统计的 Worker 会打印 `Actual usage` 四项汇总。同一条日志分别按 `requested_memory` 与启动 `free_memory` 计算两份再扣 `150 MiB` 的字节建议值（日志字面打印为 `--kv-cache-memory=...`，实际 CLI 参数名为 `--kv-cache-memory-bytes`）。这是核对冷启动激活峰值、非 Torch 净增量与图显存的直接入口；运行期排障仍须结合 PyTorch NPU 分配器与设备显存轨迹。

## 常见误解

先用五步时间线与 `64 GiB` 预算比例尺把快照起点、HCCL 扣账与录图预算外边界对齐，再逐条核实八项常见误解：

```wiki-diagram
file: mem-prof-fig-myths
```

- **「做显存对账时，拿 `profile_run` 扣完的数再减一遍 HCCL 缓冲才保险。」** 错。`init_snapshot` 拍在建通信组之前，`profile_run` 结束时的 `non_torch_increase` 已经包含了采样时刻已落地并保留的通信与运行时缓冲。再减一遍属于双重扣减，只会平白浪费 KV 容量。
- **「`0.92`（或教程的 `0.85`）就是专门留给 KV cache 的比例。」** 错。显存比例圈出的是自动路径下的整份实例预算，权重、试跑激活峰值和非 Torch 净增量全都先从这份预算里扣，扣剩下的尾款才归 KV cache。
- **「预算外那 `8%`～`15%` 空着也是浪费，把比例拉到 `0.98` 能多切块。」** 危险。自动比例路径下，昇腾 `NPUWorker` 切完 KV 后才调 `capture_model()` 录图，图显存、快照前占用与运行期延迟创建的缓冲全靠预算外 `1 − u` 余量承担；留太薄会在录图或首条请求时直接 OOM。
- **「权重越小的模型（或 TP 越大、单卡权重越小）越不容易在录图期 OOM，图显存也会同步缩小？」** 错。自动预算会把省下的显存回填进 KV 池。910B3 真机上 `Qwen3-0.6B` 在 `u=0.90` 下切出 `53.47 GiB` KV，随后在 `FULL` Decode `1/35` 的 `FIA` 捕获阶段因仅剩 `1.71 GiB` 而申请 `1.98 GiB` OOM（降到 `u=0.82` 后录图占 `3.90 GiB` 通过）。`Qwen3-8B` 从 `TP=1` 扩到 `TP=8` 时，单卡权重虽缩至 `1.94 GiB`，图显存反随本地 KV 视图扩大从 `2.59 GiB` 涨到 `3.21 GiB`。
- **「上游 GPU 代码会预先估算图显存并从预算扣除，昇腾也一样。」** 不一样。上游 `GPUWorker` 在 CUDA-like 平台（含 CUDA 与 ROCm）且启用图模式时会试算图显存估值；是否把该估值计入扣减则由环境变量 `VLLM_MEMORY_PROFILER_ESTIMATE_CUDAGRAPHS` 控制。昇腾 `NPUWorker` 两步都没有，自动路径下图显存一律从预算外支付。
- **「非 Torch 增量可以按张量形状算出来，试跑峰值就是任意真实负载的最高峰。」** 两半都错。非 Torch 占用不走 PyTorch 分配器，只能靠设备快照净差测量；而试跑不录图、不建注意力块表元数据（如稀疏 MLA 与 KDA 核心分支会早退），不能代表所有真实输入组合的绝对上界。
- **「切出来的物理块数就是能同时服务的并发请求数。」** 错。一条请求占多少块随上下文长度动态增长（混合线性注意力模型还额外占固定状态块），并发上限由块池容量与 `--max-num-seqs` 共同制约。
- **「传了 `--kv-cache-memory-bytes` 就不用跑 `profile_run` 了，启动能变快。」** 错。显式字节路径照常执行 `profile_run()` 完成首次编译，只跳过自动比例扣减；启动快照空闲检查与后续稀疏卸载、KVPP 约束依旧生效（`main` 还额外先做多组缩放）。

## 对照源码

### 怎么开

显存预算自动量测每次启动默认执行，无需手动开启；以下三个参数用于调整预算水位或按字节/块数显式接管：

| CLI 参数 / Python 字段 | `v0.30.0` 默认与校验边界 | 运行时实际作用 |
|---|---|---|
| `--gpu-memory-utilization` / `gpu_memory_utilization` | 浮点数，默认 **`0.92`**，范围 `(0, 1]`（常见生产脚本手传 `0.90`；GLM 教程设为 `0.85`） | 设定每卡实例总预算比例 `total_memory × u`，涵盖权重、试跑激活、非 Torch 增量与 KV 池 |
| `--kv-cache-memory-bytes` / `kv_cache_memory_bytes`（日志建议串写作 `--kv-cache-memory`，非 CLI 参数名） | 整数或 `None`，默认 `None`（字段定义无正数下限校验，`0`/负数分支见下） | 指定每卡（非 TP 合计）KV 字节预算；`NPUWorker` 对真值仍跑 `profile_run` 编译，跳过自动比例扣减[C55] |
| `--num-gpu-blocks-override` / `num_gpu_blocks_override` | 整数或 `None`，默认 `None`（按 `is not None` 判定，`0` 不恢复自动） | 在 `EngineCore` 规划阶段以 `override × bytes_per_block` 重写有效校验容量，主用于抢占测试 |

**覆盖先后顺序与 `None` / `0` / 单位陷阱：**
1. **先 Worker 报字节，再引擎定块数。** 未传显式字节时走四项记账；传正字节数时打印 `skipping memory profiling` 并跳过按 `u` 扣减，**但启动快照 `free_memory >= requested_memory` 检查仍按 `u` 执行**。进入 `EngineCore` 后，若 `num_gpu_blocks_override is not None`，则以指定块数重写有效预算（打印 `Overriding num_gpu_blocks=...`），不是与显式字节取较小值；在 GLM 双机历史钉点上，由于混合分组含不等页大小而上游 `get_uniform_page_size` 断言单页大小，切勿对 GLM 传 `--num-gpu-blocks-override`。
2. **`None`、`0` 与负数不可混用。** `NPUWorker` 用真值判断 `if kv_cache_memory_bytes := ...`：`None` 和 `0` 都走自动扣减，但录图后建议日志要求 `kv_cache_memory_bytes is None`，传 `0` 会静默吞掉建议日志；传负数则为真值，直接触发无可用缓存报错。`num_gpu_blocks_override` 用 `is not None` 判断，传 `0` 或负数会算出非正容量导致初始化失败。
3. **CLI 字节单位区分十进制与二进制。** `30g` 表示 $30 \times 10^9\text{ B}$，`30G` 表示 $30 \times 1024^3 = 32,212,254,720\text{ B}$（`30 GiB`）；`25.6g` 合法，而二进制后缀带小数（如 `30.5G`）会被参数解析器直接拒绝；Python API 直接传整数字节数（如 `30 * 1024**3`）。

标准部署与固化字节预算命令片段（接入完整 `vllm serve` 命令；`--max-num-batched-tokens` 在昇腾在线服务默认回落 `2048`、离线默认 `8192`，`--enforce-eager` 开启时跳过录图使图显存归零；多模态通过 `--limit-mm-per-prompt '{"image":{"count":5,"width":512,"height":512}}'` 传数量上限与试跑提示，主机预处理缓存用 `--mm-processor-cache-gb` 控制，CPU 后端的 `VLLM_CPU_KVCACHE_SPACE` 不作用于昇腾 NPU）：

```bash
# 1. 自动量测路径：显式留出 10% 预算外余量装 ACLGraph，并固定单步最大批预算
vllm serve Qwen/Qwen3-8B --gpu-memory-utilization 0.90 --max-num-batched-tokens 4096

# 2. 固化字节路径：首轮拿到 Actual usage 建议值后，同环境重启固定单卡 KV 池大小
vllm serve Qwen/Qwen3-8B --gpu-memory-utilization 0.90 --kv-cache-memory-bytes 38G
```

### 会报什么错

- `gpu_memory_utilization` 设为 `0`、负数或大于 `1`：配置校验阶段直接拒绝；设 `1.0` 语法合法，但预算外余量为 `0`，极易在录图或运行峰值时设备 OOM。
- `Free memory on device (x/y GiB) on startup is less than desired GPU memory utilization (...)`：拍 `init_snapshot` 时空闲显存已小于 `requested_memory`。先查同卡残留进程，再决定是否调低比例。
- `Error in memory profiling. Initial free memory ... current free memory ...`：昇腾 `NPUWorker` 要求 `init_snapshot.free_memory > free_gpu_memory`（严格大于，相等或回升均报错；上游 GPU 实现为 `>=`）。优先排查启动窗口内是否有同卡容器释放显存，对照方法见[空闲显存变多](#空闲显存变多为什么量测反而失败)。
- `No available memory for the cache blocks.`：有效校验预算 `check_memory`（按需应用块数覆盖并扣掉 1 个永久 `null block` 后）$\le 0$。
- `To serve at least one request with the model's max seq len (...)`：扣除 1 个保留空块后的有效校验预算装不下 1 条 `max_model_len` 请求，报错文本会附带当前显存可支撑的估算最大长度。
- 混合不等页大小模型开启 `--num-gpu-blocks-override`：在 `get_uniform_page_size` 处触发 `len(page_sizes) == 1` 断言失败，应移除该覆盖参数。
- 切完 KV 之后在 `capture_model()` 录图或首条真实请求阶段报底层 NPU 内存分配失败：无专属量测报错前缀，说明 `1 − u` 预算外余量不足，需调低 `--gpu-memory-utilization`、收敛图捕获尺寸或核查未量到的运行期分支。

### 开销和什么时候别开

- **显式字节预算只求块数稳定，不省启动耗时。** 自动路径与 `--kv-cache-memory-bytes` 都会执行 `profile_run()`（MoE 命中 MC2 条件时均跑两次）。显式预算仅适合独占整卡、配置锁死且希望每次重启块数严格一致的生产环境；一旦同卡有混部进程，或改了量化方案、并行度、批上限与图模式，必须撤掉显式字节重跑自动量测。
- **调高显存比例前先读 `Actual usage` 四项账单。** 确认 `total_memory × (1 - u)` 在装下 `npugraph_memory_bytes` 与 `150 MiB` 安全裕度后仍有富余，切忌只看 `npu-smi` 空闲数值盲目把比例推向 `0.98`。
- **`--num-gpu-blocks-override` 仅限受控容量/抢占测试。** 它改写的是整池块数而非单请求配额，设得高于真实物理可用块数只会把崩溃推迟到张量分配时刻。

### 版本差异

下表对照四套固定仓库快照在显存预算、试跑修正与块池规划上的演进（以 `v0.30.0` 正式版替换原 `rc2` 过渡快照）：

| 核对维度 | `v0.23.0` (`0fc695fc` / `2c59ff10`) | `v0.26.0rc` (`568afb3a` / `2ed6cbba`) | `v0.30.0` (`ced6857a` / `c09d3e20`) | `main` (`ba15685a` / `8d6180e2`) | 对使用者意味着什么 |
|---|---|---|---|---|---|
| 1. 比例默认值与主公式 | `CacheConfig` 默认 `0.92`；预算减权重、激活峰值与非 Torch 增量（`worker.py#L527-L742`） | 默认 `0.92`；主扣减公式与试跑见 `worker.py#L511-L574`（来源 56）及 `#L575-L819` | 默认 **`0.92`**[C15]；录图前读取 `profile_torch_peak` 防图池重复计入 | 字段改为 `None` 并延迟解析 `resolved_gpu_memory_utilization`（常规仍为 `0.92`，可扩展 KV 池为 `1.0`）[C28]，经 `_get_gpu_memory_utilization()` 读取 | 常规部署四版默认均为 `0.92` 且主扣减公式一致 |
| 2. MC2 双次试跑 | 批上限超 `mc2_tokens_capacity` 且命中 MC2 时加跑一次 | 加跑时关闭编译，稀疏卸载先分配 `topk` 缓冲 | `model_runner_v1.py#L4328-L4348` 延续加跑与 `disable_compilation`[C6]（A2 门槛见 `ascend_forward_context.py#L297-L316`，来源 54） | 迁入 MRV2 `v2/model_runner.py#L804-L835`，支持 DP `randomize_inputs`[C27] | MoE 在满足融合门槛时自动双跑覆盖峰值 |
| 3. 自动扣减后的布局缩放 | 无多组或分层缩放 | 新增层复用放大与稀疏 decode 卸载约束（`worker.py#L511-L574`，来源 56） | 依次执行 `_scale_kv_cache_memory_for_multi_group`、层复用、稀疏卸载与 KVPP；豁免 `deepseek_v4/v41` 及紧凑布局的 `Attention + (Mamba \| Step3.5/3.7 \| V2 共享池)`[C3] | 新增 `hisparse_config` 豁免、将 `glm5_next` 纳入显式豁免并将紧凑条件放宽至 `is_block_compact`[C25] | 混合多组模型的返回值是规划器逻辑字节，未必等于裸物理差值 |
| 4. 显式字节路径行为 | `profile_run` 后直接原样返回 | 仍经过稀疏卸载调整（`worker.py#L511-L559`，来源 56） | `profile_run` 后仍经过稀疏卸载与 KVPP 预算转换，不走多组缩放 | 显式字节在卸载与 KVPP 之前**同样先过 `_scale_kv_cache_memory_for_multi_group`**（`worker.py#L686-L706, #L785-L817`，来源 25） | `main` 修补了显式物理字节在私有分配多组下的越界风险 |
| 5. 保留空块与录图建议 | 无 `null block` 预扣；录图后给 `150 MiB` 裕度建议 | 同 `v0.23.0`，日志增报 reserved/allocated | `kv_cache_utils.py#L2700-L2762` 先按需应用覆盖再扣 1 个永久 `null block` 后做准入检查[C20]；录图后按 `requested_memory` 与启动 `free_memory` 各给扣 `150 MiB` 建议 | 规划迁入 `kv_cache_planning.py#L1521-L1605`[C30]，延续 1 空块预扣与 `150 MiB` 裕度 | `v0.30.0` 起临界容量比旧版少 1 块可用额度；多模态提示边界四版一致[S23] |

### 源码位置

以 `v0.30.0`（`vllm-ascend@c09d3e20` + `vllm@ced6857a`）为主基线定位七级闭环：

- **第 1–2 级（启动快照、比例校验与 HCCL 建组先后）**：`NPUWorker._init_device`（`vllm_ascend/worker/worker.py#L460-L496`）先建 `init_snapshot` 并校验 `free_memory >= requested_memory`，随后才调用 `_init_worker_distributed_environment()`[C1]；HCCL 组缓冲默认 `200 MiB`（`utils.py#L73-L77`）、DP 保底 `50 MiB` 与嵌套 `hccl_config["group_name"]` 写入（`utils.py#L1241-L1288`）、共享域 `_HCCL_PG_REGISTRY` 归一化键（`patch_distributed.py#L39-L187`[C12]、`_hccl_pg_registry.py#L28-L45, #L161-L181`，来源 52–53），标准块长 `128` 见 `refresh_block_size`（`utils.py#L1482-L1545`）。
- **第 3–5 级（权重量测、试跑峰值与非 Torch 净差）**：`NPUModelRunner.load_model`（`model_runner_v1.py#L4372-L4478`）与 `NPUPlatform.get_current_memory_usage`（`platform.py#L209-L212`）记录权重峰值增量[C7]；`MemorySnapshot` 与 `memory_profiling`（`vllm/utils/mem_utils.py#L81-L321`）定义前后两时间点 `(total - free) - memory_reserved` 非 Torch 净差[C14]；`determine_available_memory`（`worker.py#L566-L667`）包住 `profile_run`（`model_runner_v1.py#L3909-L3923` 不建注意力元数据，`gpu_model_runner.py#L6522-L6535` 含上游 `_dummy_sampler_run` 采样试跑），完成三项扣减、`free_memory` 严格递减断言与多组缩放[C2]。
- **第 6–7 级（跨卡取最小块数、录图与 `150 MiB` 建议值）**：`EngineCore._initialize_kv_caches`（`vllm/v1/engine/core.py#L254-L320`）与 `get_kv_cache_configs`（`kv_cache_utils.py#L975-L1015, #L2697-L2774`）处理块数覆盖、1 空块预扣与 `min_num_blocks` 收缩，多 DP 客户端在 `core_client.py#L814-L818` 汇总相加；`compile_or_warm_up_model`（`worker.py#L879-L955`）执行 `capture_model()` 并分别按 `requested_memory` 与启动 `free_memory` 打印扣 `150 MiB` 的建议值[C4]（CLI 参数 `--kv-cache-memory-bytes` 注册见 `arg_utils.py#L1262-L1278`，来源 55；上游 CUDA-like 图估值门控见 `gpu_worker.py#L528-L600`[C21]）。
- **GLM 双机例外与外部容器干扰参考**：「09 旗舰异构模型全案」GLM 教程 `0.85` 配方见 [S35]，固定镜像 `db701c1f` 的量测、录图、稀疏 MLA（`sfa_v1.py#L1660-L1666`）/ KDA（`kimi_gdn_linear_attn.py#L233-L284`、`kimi_kda.py#L244-L291`）早退及混合分组（`patch_kv_cache_utils.py#L459-L548`）均已归入本页来源索引；同卡容器释放显存触发断言的社区复现记录见 [issue #56830](https://github.com/vllm-project/vllm/issues/56830)[S42]。
- **`Ascend 910B3` 真机对账与捕获期 OOM 证据**：单卡与八卡 `npu-smi` 板级空载占用与 `60.96 GiB` OS 可见容量见 `sources` 第 44 项 [M44]；`Qwen3-8B` `TP=1..8` 与 `Qwen3-30B-A3B` `TP4+EP4 / DP2+TP4+EP8` 的启动 `Actual usage` 对账及 `DEBUG/INFO` 对比见第 45 项 [M45]；`Qwen3-0.6B` `u=0.90` 在 `capture_model()` `FIA` 处申请 `1.98 GiB`（仅剩 `1.71 GiB`）的真实 OOM 栈见第 46 项 [M46]；对应源码为 `worker.py#L762-L778`（`log_memory_stats` DEBUG 分配器计数）[C47]、`attention_v1.py#L664-L686`（`FIA` 捕获 workspace 申请，第 48 项）、`device_op.py#L212-L224`（FIA 调用点，第 49 项）、`acl_graph.py#L275-L281`（DEBUG 输入地址校验，第 50 项）与 `gpu_model_runner.py#L6888-L6932`（`start_free_gpu_memory - end_free_gpu_memory` 图显存定义）[C51]，完整档案见 [Ascend 910B3 实测基线](../sources/ascend-910b3-measured-baseline.md)。

证据归属与待核边界：采样时刻仍保留的通信与运行时占用已计入 `non_torch_increase` 且严禁二次重扣，由 `init_snapshot` 先于 `_init_worker_distributed_environment()` 及前后非 Torch 净差定义直接推出[D]；`Qwen3-8B`（`15.26 GiB` 权重、`18.000 MiB/块`）与 `Qwen3-30B-A3B`（TP4 下每卡 `3.000 MiB/块`、7 组 Python 字段和 `1,250 MiB` 及移除嵌套 `group_name` 差异后的反事实下界 `450 MiB`）由模型配置、量化分片与通信域规则静态推出[D]；两表中的试跑激活峰值、非 Torch 实占数及 `80 / 2 / 10 / 88 GiB` 差分例子均为教学示意设定，不代表真机实测读数[A]（真机 `910B3` 启动实测以紧随其后的 `Actual usage` 对账表为准）；将七步归纳为自动路径下“预算内三扣减 + 预算外录图兜底”属架构总结[I]；GLM 双机算例中的 `64 GiB`、`21 GiB`、`3.4 GiB` 沿用双机页教学假设[A]，该固定部署的真机 `Actual usage` 日志、`main` 分支实跑布局转储、各 HCCL 组在 CANN 底层的物理实占字节数、`Qwen3-8B` `TP=1→8` 图显存增幅 `+0.62 GiB` 的逐算子精确分摊，以及 `DEBUG` 模式下 `139.07 → 193.98 ms` 增幅在日志分配器计数与图地址校验之间的子项占比仍属待核项（详见 [HCCL buffer 待核说明](hccl-buffer.md)）。
