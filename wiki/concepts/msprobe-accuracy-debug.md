---
id: msprobe-accuracy-debug
title: msprobe 逐层精度对齐与输出异常定位：从张量转储到算子分歧隔离
type: concept
origin: direct
summary: >-
  介绍在昇腾上用 MindStudio msprobe 定位乱码、NaN 与量化掉点的逐层精度比对方法，厘清 Eager 与图模式接入、L0/L1/mix 采集、四类算子分歧指纹及与 Runtime Guard、batch_invariant 的分工。
aliases:
  - msprobe
  - MindStudio msprobe
  - mindstudio-probe
  - PrecisionDebugger
  - AclGraphDumper
  - aclgraph_dump
  - dump_config
  - dump_config_path
  - 逐层精度对齐
  - 张量转储
  - 精度比对排障
  - 余弦相似度
chapters:
  - '19'
order: 7
sources:
  - 'vllm-ascend@c09d3e20:docs/source/developer_guide/performance_and_debug/msprobe_guide.md#L1-L170'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ascend_config.py#L1163-L1190'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/model_runner_v1.py#L430-L450'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/v2/model_runner.py#L279-L312'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/v2/model_runner.py#L379-L393'
  - 'vllm-ascend@c09d3e20:vllm_ascend/batch_invariant.py#L166-L189'
  - 'vllm-ascend@c09d3e20:vllm_ascend/utils.py#L556-L565'
  - 'vllm-ascend@c09d3e20:docs/source/user_guide/feature_guide/batch_invariance.md#L1-L45'
  - 'vllm-ascend@8d6180e2:docs/source/user_guide/feature_guide/runtime_guard.md#L1-L60'
  - 'vllm-ascend@2c59ff10:vllm_ascend/worker/model_runner_v1.py#L345-L360'
  - 'vllm-ascend@2ed6cbba:vllm_ascend/worker/model_runner_v1.py#L358-L372'
  - 'vllm-ascend@8d6180e2:vllm_ascend/worker/v2/model_runner.py#L296-L315'
verified:
  - releases/v0.23.0
  - releases/v0.26.0rc
  - releases/v0.30.0
  - main
evidence: C
relations:
  - to: inference-correctness-troubleshooting
    kind: builds-on
    note: 先按该页排除聊天模板、分词与采样差异并锁定同输入首分歧，再进本页做逐层张量对账
  - to: batch-invariance
    kind: builds-on
    note: 理解批大小变动引起的浮点归约漂移与确定性核替换，再决定是否先用批不变模式做对照
  - to: aisbench-and-evalscope
    kind: builds-on
    note: 通常先由 AISBench 或 EvalScope 发现评测集掉点，再挑出单条典型错题送入本页排查
  - to: acl-graph
    kind: builds-on
    note: 若 Eager 模式正常、开启 ACL Graph 后异常，需按本页切换到 AclGraphDumper 捕图侧张量
  - to: model-runner-v2
    kind: builds-on
    note: MRV1 与 MRV2 在 load_model 与 sample_tokens/pool 均内建了等价的 msprobe 启停钩子
contradicts: []
updated: '2026-11-24'
---

按 [输出异常排查](inference-correctness-troubleshooting.md) 对齐后，两套服务收到的 **token ID（词元编号）** 完全一致，采样也固定为同一确定性条件（如 `temperature=0`）。此时若仍出现乱码、`NaN/Inf`（无效数值或无穷大），或在 [AISBench / EvalScope](aisbench-and-evalscope.md) 基准里相比参考标杆显著掉点，接下来的核心动作只有一个：**沿着同输入、同采样的前向计算链，找出第一份不一致的中间张量**——这正是昇腾 **MindStudio `msprobe`**（逐层精度比对与张量转储工具）解决的问题。

直接对几十层大模型做无过滤全量原始张量（`task: "tensor"`）落盘，产生的磁盘体积与推理减速幅度随模型层数、隐藏维、采集步数及存储带宽显著放大（具体落盘大小与耗时倍数取决于所配 `task`、`level` 与过滤范围，本页不含固定倍数的硬件实测）。因此工程上先分清 **`Runtime Guard`、`batch_invariant` 与 `msprobe`** 三套工具的分工，再按「统计初筛 → 缩小范围 → 真实张量」由粗到细四步锁定首个分歧算子：

```wiki-diagram
file: msprobe-fig-layer-isolation
```

## `msprobe` 与 `Runtime Guard`、`batch_invariant` 怎么分工？

这三套工具都服务于推理正确性，但触发时机、性能代价与回答的问题截然不同：

| 工具 | 适用阶段与版本可用性 | 回答什么问题 | 运行开销与副作用 |
|---|---|---|---|
| **Runtime Guard** | 线上生产监控（`main` 分支引入且限定 MRV2，默认关闭、支持 `runtime_config.json` 热更新） | 在线捕获**偶发性**重复生成（`token_repeat`）、非有限 `logits`（`logits_finite`）与投机接受率异常（`spec_acceptance`），生成结构化报告并可按配额转储 KV 切片（`dump_kv`） | 检测关闭时近零开销；不改模型结构，但只定位到请求/KV 级，不直接拆解单层内部算子 |
| **`batch_invariant` 模式** | 稳定性复现实验（各版均支持 `VLLM_BATCH_INVARIANT=1`，`v0.30.0` / `main` 另提供 `rl_config.enable_batch_invariant` 联动，需已安装 Triton 或 AscendC 批不变核） | 判断分歧是否源自**并发批大小/形状变化导致的浮点归约顺序差异**（见 [批不变性](batch-invariance.md)） | 会让 `enable_custom_op()` 返回 `False`（禁用受该门禁控制的 `vllm_ascend_C` 自定义核）并切到确定性核，吞吐下降；若打开后错误消失，需继续区分批形状敏感与自定义核差异 |
| **`msprobe` 逐层转储** | 离线精确定位（`v0.23.0` / `v0.26.0rc` 仅在 MRV1 接线，`v0.30.0` MRV1/MRV2 双轨内建钩子，`main` 仅保留 MRV2：`additional_config.dump_config`） | 针对**稳定复现的单条样本**，逐模块（`L0`）或逐算子（`L1`/`mix`）抓统计值与原始张量，与标杆对齐找出**第一处分歧算子** | 磁盘与耗时开销大，严禁直接开在生产高并发节点；须用单条固定请求、关闭干扰特性后在隔离环境采集 |

联合排查建议分三步推进。第一，在已升级 `main + MRV2` 的线上环境，可先用 **Runtime Guard** 拦下偶发异常样本与 KV 现场（`v0.30.0` 及更早分支直接从离线受控复现入手）。第二，在测试环境分别用 `--enforce-eager` 与 `VLLM_BATCH_INVARIANT=1` 做对照，切分问题是否与图模式、`vllm_ascend_C` 自定义核或批形状有关。第三，确认单条请求可稳定复现后，再启用 **`msprobe`** 逐层精准打点。

## Eager 与图模式（ACL Graph）的接入边界，以及由粗到细四步法

在 `vLLM Ascend` 中，通过 `--additional-config` 传入内联 `dump_config`（自动物化至 `.vllm_ascend/msprobe/msprobe_dump_config.json`）或旧版 `dump_config_path` 即可接入（二者互斥）。**MRV1**（第一代模型执行器）、[Model Runner V2](model-runner-v2.md)、**Eager 模式**与**图模式（[ACL Graph](acl-graph.md)）**四类组合所需的安装包、Dumper 实例与入口条件各不相同（图捕获与运行时流下发边界见[昇腾运行时与调优](ascend-runtime-and-tuning.md)）：

| 执行器与执行模式组合 | 所需安装包 | 实例化的 Dumper | 版本可用性与启停入口条件 |
|---|---|---|---|
| **MRV1 + Eager**（`VLLM_USE_V2_MODEL_RUNNER=0` + `--enforce-eager`） | 标准 `pip install mindstudio-probe`（`v0.30.0` 需 `>= v26.2.0`） | `PrecisionDebugger` | `v0.23.0` / `v0.26.0rc` / `v0.30.0` 默认执行器（`main` 已移除 MRV1）；**每真实调度步（token 迭代）**驱动一轮 `start → forward → stop → step`，支持 `step`、`async_dump`、`scope`、`list`、`dump_enable` |
| **MRV2 + Eager**（`VLLM_USE_V2_MODEL_RUNNER=1` + `--enforce-eager`） | 标准 `pip install mindstudio-probe`（`v0.30.0` / `main` 需 `>= v26.2.0`） | `PrecisionDebugger` | `v0.30.0` 显式切 V2、`main` 唯一默认执行器（`v0.23.0` / `v0.26.0rc` 的早期 V2 未接钩子）；每调度步在 `sample_tokens()` / `pool()` 等出口收尾，支持 `step`、`async_dump`、`scope`、`list`、`dump_enable` |
| **MRV1 + ACL Graph**（`VLLM_USE_V2_MODEL_RUNNER=0` + `FULL` / `FULL_DECODE_ONLY` / `PIECEWISE`） | 须从 `msprobe` 源码带 `aclgraph_dump` 编译安装 whl（`v0.26+` 用 `build.py -e include-mod=aclgraph_dump -e no-check=true`，`v0.23.0` 用 `setup.py`） | `AclGraphDumper` | `v0.23.0` / `v0.26.0rc` / `v0.30.0` 支持；在 `load_model()` 末尾、**图捕获开始前**提前启动插桩，不支持 **`step`、`async_dump`、`scope`、`dump_enable`** 四项，仅靠 `list` 收窄算子 |
| **MRV2 + ACL Graph**（`VLLM_USE_V2_MODEL_RUNNER=1` + `FULL` / `FULL_DECODE_ONLY` / `PIECEWISE`） | 须从 `msprobe` 源码执行 `python3 build.py -e include-mod=aclgraph_dump -e no-check=true` 编译安装 whl | `AclGraphDumper` | `v0.30.0` 与 `main` 支持；同样在 `load_model()` 末尾提前调 `_start_dump_data()` 对捕获与回放插桩，不支持 **`step`、`async_dump`、`scope`、`dump_enable`**，仅靠 `list` 收窄算子 |

执行抓取时严禁第一步就跑全模型 `task: "tensor"`，标准四步法如下：

1. **锁死单请求与对比基准**：准备 1 条稳定复现错误的 prompt，锁定 `temperature=0`，并将输出上限（`/v1/completions` 用 `max_tokens`，`/v1/chat/completions` 用 `max_completion_tokens`）设在首次出错步之后几步。若为单卡调试，`dump_config` 中的 `rank` 必须设为 `[]`。
2. **第一轮 `statistics` + `L1` / `L0` 粗筛**：`level` 管采集粒度（`L0` 逐模块并生成 `construct.json`，`L1` 逐算子 API，`mix` 同时保留两者），`task` 管保存内容（`statistics` 摘要或 `tensor` 原始张量）。首轮设 `"task": "statistics"` 抓 `max / min / mean / norm` 摘要与 `dump.json`，按执行序比对标杆，定位**第一个出现 `NaN/Inf` 或统计量断崖偏离的层号 `layers.k` 与调度步 `step`**。
3. **第二轮收窄范围并同步切换 `tensor` 子块**：锁定第 `k` 层第 `t` 步后，在 Eager 下填入 `"step": [t]`，并用成对起止名 `"scope": [start_name, end_name]`（或 `"level": "mix"` 配 `"list"`，不可传单元素 `scope`）圈定目标层。随后把顶层 `"task"` 改为 `"tensor"`，**同时将配置里的 `"statistics": {...}` 子字典替换为同名的 `"tensor": {"scope": [...], "list": [...], "data_mode": ["all"]}`**，仅落盘这一层的 `.pt` 张量。
4. **单算子多指标核验与根因收敛**：先确认两边张量的形状与 `dtype` 一致，再联合计算输入/输出的**最大绝对误差（及相对误差）**与**余弦相似度**（衡量方向一致程度，注意余弦相似度对正数整体倍数缩放不敏感，且全零张量无定义，不能单看余弦等于 `1.0` 就漏掉整体缩放漂移）。若**输入高度一致而输出骤然发散**，该算子即为高优先调查起点；再结合原始张量区分算子/缩放缺陷与近似相等候选在 `top-k` 边界的名次翻转。

## 四类高频首分歧算子的排查指纹

在昇腾推理精度排障实战中，若排查对象是多模态模型，进入语言主干第 `0` 层前应先核对视觉编码塔输出特征是否对齐、以及是否受[多模态特征缓存](multimodal-encoder-cache.md)冷热命中影响；语言主干内部的首次分歧则多收敛到以下四类核心模块。先对照指纹图定位症状形态，再按下方清单逐项核查：

```wiki-diagram
file: msprobe-fig-four-fingerprints
```

| 首分歧落点 | 典型统计与张量指纹 | 优先检查清单 |
|---|---|---|
| **RoPE（旋转位置编码）** | 第 `0` 层注意力前的 `Q` / `K` 投影还完全对齐，但经过 RoPE 旋转后立即出现大误差 | 检查位置索引 `positions`、`cos/sin` 预计算缓存（MRV2 MLA 的 `update_cos_sin`）、[RoPE](rope.md) 的交错（interleave）与分段旋转排布是否与模型权重一致 |
| **QuantMatmul（量化线性层）** | 进入 `W8A8` / `MXFP8` / `FP8` 线性层前输入一致，输出整体缩放倍数漂移或局部分布截断 | 核对权重 `scale` / `offset`、是否开启了 `weight_nz_mode`（NZ 转置与 RL/特定量化冲突）、或 `quant_description` 中 `norm.bias` / 量化类型（`W8A8` vs `W8A8_DYNAMIC`）是否误配（参见 [量化原理](quantization.md)） |
| **MoE 路由与融合专家** | 路由器（Gate）输出 `logits` 正常，但 `top-k` 专家索引分叉，或经 EP Dispatch/Combine 后某几行变全零/幅值减半 | 检查门控精度与 `top-k` 并列打平规则、**EPLB**（动态专家负载均衡）的逻辑-物理专家映射表（`AscendEplbState`）、以及融合 **MC2**（计算与通信协同融合算子）/ `vllm_ascend_C` 核（可通过 `VLLM_BATCH_INVARIANT=1` 对照实验进一步隔离自定义核与归约路径，参见 [MoE](moe.md)） |
| **FlashAttention / PagedAttention** | 首步 Prefill（`step 0`）全层对齐，但从第 `1` 步 Decode 开始逐步发散 | 重点查写入与读取 KV cache 的 `slot_mapping`（把本步各 token 映射到物理 KV 块槽位的索引表）、块表偏移、非连续或 **C8**（`INT8` 8 位量化 KV 缓存）的 scale 还原（如 GQA/MLA C8 缩放因子），以及 [Ascend FlashAttention](ascend-flash-attention.md) 在 Eager vs `FULL_DECODE_ONLY` 图模式下的 **FIA**（FusedInferAttentionScore 融合注意力算子）填充边界 |

## 常见误解

- **误解一：“`pip install mindstudio-probe` 装完后，直接开着 `FULL_DECODE_ONLY` 图模式就能抓 `msprobe`。”**
  错。图模式走的是 `AclGraphDumper`，普通 pip 轮子不含该扩展，启动会直接报 `Failed to import AclGraphDumper from msprobe`；要么加 `--enforce-eager` 切到 `PrecisionDebugger`，要么从 `msprobe` 源码执行 `python3 build.py -e include-mod=aclgraph_dump -e no-check=true`（`v0.23.0` 旧指南为 `setup.py bdist_wheel --include-mod=aclgraph_dump --no-check`）编译安装 whl。
- **误解二：“单卡测试时，`dump_config` 里把 `rank` 写成 `[0]` 最保险。”**
  错。官方 `msprobe_guide.md` 明确规定，单卡任务必须将 `"rank"` 设为 `[]`（空列表）；误写 rank 列表在单卡非分布式上下文中容易导致过滤掉全部数据。
- **误解三：“打开 `batch_invariant` 之后精度恢复正常，说明原问题一定是浮点随机误差，不是算子 bug。”**
  不一定。`VLLM_BATCH_INVARIANT=1` 除了替换确定性规约核，**还会让 `enable_custom_op()` 返回 `False` 从而禁用受该门禁控制的 `vllm_ascend_C` 自定义算子库**；如果打开后异常消失，务必继续对比“仅关 `vllm_ascend_C`”与“仅改批大小”，避免把某个 AscendC 自定义核的真实 bug 误判为浮点抖动。

## 对照源码

### 怎么开与标准采集命令

```bash
# 1. Eager 模式第一轮粗筛：仅抓 L1 算子统计量（第二轮改采原始张量时，把 task 改为 "tensor" 并将下方 "statistics" 键同步替换为 "tensor": {"scope": [...], "list": [...], "data_mode": ["all"]}）
vllm serve /path/to/Qwen3-8B \
    --dtype bfloat16 \
    --enforce-eager \
    --additional-config '{
      "dump_config": {
        "task": "statistics",
        "level": "L1",
        "dump_path": "/data/msprobe_dump",
        "rank": [],
        "step": [0, 1],
        "async_dump": false,
        "statistics": {"scope": [], "list": [], "data_mode": ["all"], "summary_mode": "statistics"}
      }
    }'

# 2. 发送单条确定性请求（/v1/completions 使用 max_tokens；每个真实调度步各自走完一轮 start -> forward -> stop -> step）
curl http://localhost:8000/v1/completions \
    -H "Content-Type: application/json" \
    -d '{"model":"/path/to/Qwen3-8B","prompt":"Explain gravity in one sentence.","max_tokens":8,"temperature":0}'
```

- **核验配置物化与双模式调试器**：`AscendConfig._resolve_dump_config_path` 强制校验 `dump_config` 与 `dump_config_path` 互斥，并将内联字典写入 `.vllm_ascend/msprobe/msprobe_dump_config.json`[C2]。在 MRV1 与 MRV2 中，若 `cudagraph_mode == CUDAGraphMode.NONE` 则实例化 `PrecisionDebugger`（每真实调度步传入 `scheduled_tokens` 启动，并在 `sample_tokens()` / `pool()` 及提前退出分支调 `_finalize_dump_data()` 收尾）；否则导入 `AclGraphDumper` 并在 `load_model()` 末尾、图捕获前提前启动[C3][C4][C5]。
- **核验三类工具边界**：`msprobe_guide.md` 定义了 `L0`/`L1`/`mix` 三级精度级别、Eager 与图模式字段支持矩阵（图模式不支持 `step`、`async_dump`、`scope`、`dump_enable` 四项）与单卡 `rank: []` 要求[S1]。`init_batch_invariance()` 在 `VLLM_BATCH_INVARIANT=1`（或 `rl_config.enabled` + `enable_batch_invariant`）且 Triton/AscendC 核在场时覆写确定性环境并注册批不变核[C6][S8]，同时 `enable_custom_op()` 返回 `False` 禁用受门禁控制的 `vllm_ascend_C`[C7]；`Runtime Guard` 位于 `main` 分支，提供 `token_repeat`、`logits_finite`、`spec_acceptance` 三类在线检测器与按需 `dump_kv` 热更新能力[S9]。具体余弦相似度与绝对误差的合格阈值需结合模型量化位宽（BF16 / W8A8 / MXFP4）及业务精度基线实测确定[I]。

### 会报什么错

| 触发场景 | 报错现象 | 根因与修法 |
|---|---|---|
| `--additional-config` 同时传入 `dump_config` 和 `dump_config_path` | `ValueError: Only one of additional_config.dump_config_path or additional_config.dump_config can be set.` | 仅保留其中一项，推荐直接传内联 `dump_config`（来源 2） |
| 开启图模式但仅用 `pip install mindstudio-probe` 安装标准包 | `RuntimeError: Failed to import AclGraphDumper from msprobe.` | 加 `--enforce-eager` 退回 `PrecisionDebugger`，或执行 `python3 build.py -e include-mod=aclgraph_dump -e no-check=true` 源码编译安装（来源 1、4） |
| `v0.30.0` / `main` 下安装的 `mindstudio-probe` 版本低于 `v26.2.0` | `TypeError: PrecisionDebugger.start() got an unexpected keyword argument 'scheduled_tokens'` | 升级 `mindstudio-probe >= v26.2.0` 以匹配新版每步 `scheduled_tokens` 传参（来源 1、4） |

### 版本差异

| 核验维度 | `v0.23.0 (2c59ff10)` | `v0.26.0rc (2ed6cbba)` | `v0.30.0 (c09d3e20)` | `main (8d6180e2)` |
|---|---|---|---|---|
| `msprobe` 在 Model Runner 中的支持 | 仅在 MRV1 接线（`model_runner_v1.py`；图构建用 `setup.py`）[C10] | 延续 MRV1 接线（图构建切至 `build.py -e include-mod=aclgraph_dump`）[C11] | MRV1 与 MRV2 双轨均完成对等接入（传入 `scheduled_tokens`，含 `sample_tokens` 与 `pool` 收尾）[C4][C5] | MRV1 移除后由 MRV2 唯一承接 `msprobe` 钩子[C12] |
| `Runtime Guard` 在线异常守卫 | 尚未引入 | 尚未引入 | 尚未合入 `v0.30.0` 正式版文档与主干 | 正式提供 MRV2-only `runtime_config` 热更新检测器与 `dump_kv` 能力[S9] |
| `batch_invariant` 确定性对照模式 | 仅环境变量，注册依赖 Triton/AscendC | 延续 `VLLM_BATCH_INVARIANT=1` | 新增 `rl_config.enable_batch_invariant`（需 `rl_config.enabled: true`）联动，经 `enable_custom_op()` 禁用 `vllm_ascend_C`[C6][C7] | 延续批不变模式，改调 `set_deterministic_level(3)` 并无条件拆分 `npu_add_rms_norm` |

### 源码位置

以下编号一一对应页首 `sources` 列表的第 1–12 项（官方文档项为 `S1`、`S8`、`S9`，源码项为 `C2`–`C7`、`C10`–`C12`）：

- 来源 1（S1）：`vllm-ascend@c09d3e20:docs/source/developer_guide/performance_and_debug/msprobe_guide.md#L1-L170` — `msprobe` 三级精度级别、图模式源码构建方法、字段支持表与采集周期说明。
- 来源 2（C2）：`vllm-ascend@c09d3e20:vllm_ascend/ascend_config.py#L1163-L1190` — `dump_config` 自动落盘与 `dump_config_path` 互斥校验。
- 来源 3（C3）：`vllm-ascend@c09d3e20:vllm_ascend/worker/model_runner_v1.py#L430-L450` — MRV1 中按 `cudagraph_mode` 切换 `PrecisionDebugger` / `AclGraphDumper`。
- 来源 4（C4）：`vllm-ascend@c09d3e20:vllm_ascend/worker/v2/model_runner.py#L279-L312` — MRV2 中调试器初始化与图模式下 `load_model()` 末尾提前启动。
- 来源 5（C5）：`vllm-ascend@c09d3e20:vllm_ascend/worker/v2/model_runner.py#L379-L393` — MRV2 在 `sample_tokens()` 与 `pool()` 出口收尾 `_finalize_dump_data()`。
- 来源 6（C6）：`vllm-ascend@c09d3e20:vllm_ascend/batch_invariant.py#L166-L189` — `init_batch_invariance()` 启用确定性环境与批不变核。
- 来源 7（C7）：`vllm-ascend@c09d3e20:vllm_ascend/utils.py#L556-L565` — `VLLM_BATCH_INVARIANT=1` 同步关闭 `vllm_ascend_C` 自定义库。
- 来源 8（S8）：`vllm-ascend@c09d3e20:docs/source/user_guide/feature_guide/batch_invariance.md#L1-L45` — 批不变模式使用边界与限制文档。
- 来源 9（S9）：`vllm-ascend@8d6180e2:docs/source/user_guide/feature_guide/runtime_guard.md#L1-L60` — `main` 分支 `Runtime Guard` 在线异常检测与 `dump_kv` 配置指南。
- 来源 10–12（C10–C12）：`v0.23.0`（`2c59ff10`）、`v0.26.0rc`（`2ed6cbba`）与 `main`（`8d6180e2`）下 `msprobe` 钩子从 MRV1 到 MRV2 的演进对照。
