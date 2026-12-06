---
id: hccl-buffer
legacyIds:
  - gap-a5164fe10fa9184412f8
title: HCCL buffer：通信缓冲怎样配置与占用显存
type: concept
legacyAnchors:
  放到-glm-双机本部署建了哪些组各留多大: 标准单机对照qwen3-8b-与-qwen3-30b-a3b-建哪些组
  复杂异构实战对照glm-双机建了哪些组如何折算容量: 标准单机对照qwen3-8b-与-qwen3-30b-a3b-建哪些组
  双机-16-卡混合部署建了哪些组如何折算容量: 标准单机对照qwen3-8b-与-qwen3-30b-a3b-建哪些组
  配置值怎样折算成容量参考: 标准单机对照qwen3-8b-与-qwen3-30b-a3b-建哪些组
summary: >-
  HCCL buffer 是昇腾集合通信库用于多卡交换数据的设备中转空间；以 Qwen3-8B / Qwen3-30B-A3B 常见拓扑讲清逐组配置分派、四元组注册表复用、MC2
  环境变量窗口边界及非 torch 增量对 KV cache 预算的真实扣减方式。
aliases:
  - HCCL buffer
  - HCCL_BUFFSIZE
  - HCCL_BUFFSIZE_EP
  - hccl_buffer_size
  - HCCL 缓冲区
  - HCCL 通信缓冲
  - HCCL 显存占用
  - 通信域复用
  - GroupCoordinatorPatch
  - HCCL buffer：每个通信组各自预留的一块显存
chapters:
  - '13'
order: 40
sources:
  - 'https://www.hiascend.com/doc_center/source/en/CANNCommunityEdition/910/commlib/hcclug/docs/en/user_guide/hccl_env/HCCL_BUFFSIZE.md'
  - 'vllm-ascend@c09d3e20:docs/source/developer_guide/performance_and_debug/optimization_and_tuning.md#L130-L145'
  - 'vllm-ascend@c09d3e20:vllm_ascend/utils.py#L73-L77'
  - 'vllm-ascend@c09d3e20:vllm_ascend/utils.py#L1241-L1289'
  - 'vllm-ascend@c09d3e20:vllm_ascend/patch/worker/patch_distributed.py#L39-L170'
  - 'vllm-ascend@c09d3e20:vllm_ascend/patch/worker/_hccl_pg_registry.py#L60-L135'
  - 'vllm-ascend@c09d3e20:vllm_ascend/distributed/parallel_state.py#L87-L115'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L567-L625'
  - 'vllm@ced6857a:vllm/utils/mem_utils.py#L285-L320'
  - 'vllm-ascend@c09d3e20:csrc/mc2/dispatch_ffn_combine/op_host/dispatch_ffn_combine_tiling.cpp#L63-L85'
  - 'vllm-ascend@c09d3e20:csrc/mc2/dispatch_ffn_combine/op_host/dispatch_ffn_combine_tiling.cpp#L285-L295'
  - 'raw:sha256-97e6c7fb6e76903d70deec459437f24b4f1a2befdd32030314f387b98bfcba1e.md#L1-L719'
verified:
  - releases/v0.30.0
evidence: C
relations:
  - to: collective-communication
    kind: builds-on
    note: 先看清一次集合通信的输入输出是什么
  - to: cann-hccl
    kind: builds-on
    note: 通信组怎么分、走哪条物理链路在那页
  - to: device-memory
    kind: builds-on
    note: 理解权重以外的设备内存开销
contradicts: []
updated: '2026-12-03'
origin: gap
rawSources:
  - >-
    raw/sha256-905971ffcb5c66867cbc02fe98b1ecaf3394ac7dae5cda4eaa98c5343ee85cb0.md
  - >-
    raw/sha256-97e6c7fb6e76903d70deec459437f24b4f1a2befdd32030314f387b98bfcba1e.md
  - >-
    raw/sha256-c00f9564c28c3b320827d06525af4c3bd334639d8bcda54d5260c760197302d8.md
---

## HCCL buffer 是什么，通信缓冲为什么占显存？

**通信组（process group）**是一组共同参与通信的加速卡，成员列表与组内编号在冷启动建组时确定，[集合通信](collective-communication.md)（如 All-Reduce、All-Gather、All-to-All）就在指定组内执行。**HCCL buffer（华为集合通信库缓冲区）是昇腾集合通信库（HCCL）在设备高带宽显存（HBM）中为跨卡交换数据预留的中转空间。** 估算它的显存成本时，必须同时看**逐组配置值**与**底层通信域是否复用**，不能把应用里的逻辑组数直接乘上配置大小当作真实显存占用。

```wiki-diagram
file: hccl-buffer
```

图中本卡加入三个独立的底层通信域，每个色块代表该域含收发在内的整套缓冲。**通信域**是通信库在底层真正分配资源的成员集合；应用层建出的多个逻辑组只要满足条件，可以复用同一个底层通信域。此外，某一步通信输入的业务张量与通信库缓冲区是两回事——输入张量本身有多大，不改变启动时已经定下的缓冲配置。想在真实物理整机上对照 8 张 NPU 卡的 HBM 显存分布与机内高速互联（HCCS）走线，可直接打开[8 卡服务器主板 3D 拆解视角](#/hardware?level=2)。

通信组如何划分、走机内 HCCS 还是跨机以太网远程直接内存访问（RoCE）见 [CANN 与 HCCL](cann-hccl.md)；各原语的数据流见[集合通信](collective-communication.md)。本页聚焦这块中转区：谁定它的大小、如何去重复用、以及它怎样扣减 KV cache 显存预算。

## 为什么要提前留，代价落在哪里？

多卡交换数据时，通信库需要预先可用的设备中转区以减少每步反复向驱动申请显存的开销。但中转资源常驻在设备 HBM 中，会直接压缩留给 [KV cache](kv-cache.md)（键值缓存，保存历史注意力的显存池）的空间——不能因为此刻没有发包就把通信缓冲当成空闲 KV 显存。

**实际新增的通信占用通过“非 torch 增量”扣减 KV 预算。** 昇腾 Worker 在启动期按固定时序摸底：先在建通信组之前拍一次初始显存快照（`before_create`），再建通信组、加载模型权重、执行峰值试算（profiling），最后结算：

$$\text{可用 KV 预算} = \text{目标显存额度} - (\text{模型权重} + \text{试算激活峰值} + \text{非 torch 增量})$$

- **非 torch 增量口径**：等于试算结束时的非 torch 显存减去建组前初始快照，自动涵盖建组后仍驻留的 HCCL 通信域缓冲等非 PyTorch 显存，且**已复用的通信域不会重复计费**。
- **严禁按配置值直接相乘估算**：通信库实际在何时分配、收发各占几份（CANN 文档按收发各一份口径计预算）、单成员组是否真实分配，都须以实机显存探测日志为准（完整七步显存摸底见[KV cache 显存预算](kv-cache-memory-profiling.md)）。

反方向留太小同样有代价：中转窗口装不下单次搬运数据时，普通集合通信需拆批导致性能下降（CANN 指南提示）；而在开启融合 **MC2**（通算协同快路径）的 `DispatchFFNCombine` 算子里，算子在计算 **tiling**（切分与片上搬运方案）时会硬校验窗口，装不下直接失败退出。

## 建组时怎么挑值，建完能不能复用？

`vllm-ascend` 用补丁整体接管了上游的设备通信组创建入口：每建一个逻辑组，先按组名查出逐组缓冲大小、构造传给底层 HCCL 的 `Options`（通信选项），再过一道进程级复用注册表（`_HCCL_PG_REGISTRY`）。

在 `v0.30.0` 主基线中，分派函数共走五条分支（`1 M = 1024² B`）：

- **组名含 `mc2`**：返回 `None`——仍构造带组名的 `Options`，但刻意**不写逐组 `hccl_buffer_size` 字段**，把控制权让给环境变量 `HCCL_BUFFSIZE`；
- **`sleep_lifecycle_anchor`**（睡眠模式生命周期锚点组）：配 **`1 M`**（仅规定组名对应值，未启用睡眠模式时不会创建）；
- **`dp`**（数据并行元数据组）：按公式 $\max(\lceil (\text{dp\_size} + 1) \times 4 / 1024^2 \rceil,\; 50)$ 取下限 **`50 M`**；
- **`dynamic_eplb`**（动态专家负载均衡组）：配 **`100 M`**（注意 `v0.34.0+` 已改为组名 `eplb` 配 **`32 M`**，见文末版本矩阵）；
- **其余所有未特判组**（含 `world`、`tp`、`ep`、`pp / dcp / pcp`［流水线并行、解码/预填充上下文并行］以及走 `hccl` 后端的 `edp / etp`［专家数据并行 / 专家张量并行］扩展组）：一律落入默认 **`200 M`**。

建组注册表则用四元组拼出复用键，键完全相同时只加引用计数、不新建底层通信域：

- **四元组复用键**：`(有序成员列表, 后端, Options 配置, 复用域)`。成员顺序也参与算键——成员相同但排列顺序不同仍算不同键。
- **三条隔离复用域**：组名含 `eplb` 自成一域，含 `mc2` 自成一域，其余落入 `shared` 共用域，防止不同用途的通信相互抢占资源。
- **回退与现场边界**：若 `Options` 含未知非默认字段或成员不匹配，注册表退回逐个新建；此外顶层 `group_name` 虽被排除在键外，但构造阶段仍会把组名写入底层 `hccl_config`，跨不同组名在实机上是否真正合为一个底层域仍须以现场日志核实。

```wiki-diagram
file: hccl-buffer-fig-domain-ledger
```

### DP 组为什么只留 50 M？

`dp` 是唯一按并行规模计算的组：把 DP 规模加 1 个标记位（每项一个 4 字节 `int32`）换算成 MiB 向上取整，再与常量下限 `50` 取大：

$$B_{\text{dp}} = \max\!\left(\left\lceil \frac{(\text{dp\_size} + 1) \times 4}{1024^2} \right\rceil,\; 50\right)\text{ MiB}$$

| 核算步骤（以 `dp_size = 2` 为例） | 算式 | 结果 |
| --- | --- | --- |
| 按公式换算 | $\lceil (2 + 1) \times 4\text{ B} \div 1{,}048{,}576\text{ B} \rceil$ | **1 M** |
| 与源码下限取大 | $\max(1\text{ M},\; 50\text{ M})$ | **50 M** |

`50 M` 只是公式下限，绝不代表每步真的传输 50 M 元数据——DP 组间常规状态同步仅传几个 `int32` 标记，且默认走宿主机 CPU 的 **Gloo**（CPU 通信后端）通道，只有显式开启 `dp_allreduce_on_npu` 才改走这条 NPU HCCL 组。

### 标准单机对照：`Qwen3-8B` 与 `Qwen3-30B-A3B` 建哪些组

把五条分派规则落到 `v0.30.0` 两款标准模型的常见单机部署上，就能清楚分辨哪些组真正跨卡、哪些只是单卡占位：

| 标准单机部署拓扑 | 真正跨卡的逻辑组与配置值 | 单成员组（仅含本卡）与说明 |
| --- | --- | --- |
| **`Qwen3-8B` 单机 4 卡**（`TP=4, DP=1, PP=1`） | `world`（4 卡，`200 M`）、`tp`（4 卡，`200 M`）；两者有序成员均为 `[0,1,2,3]` 且同属 `shared` 域 | `dp`（`50 M`）、`pp / dcp / pcp`（各 `200 M`）均仅含本卡；不建 `ep` 与 `mc2` 组 |
| **`Qwen3-30B-A3B` 单机 8 卡**（`TP=4, DP=2, EP=8`） | `world`（8 卡，`200 M`）、`tp`（4 卡，`200 M`）、`ep`（8 卡，`200 M`）、`mc2`（8 卡，留空听 `HCCL_BUFFSIZE`）、`dp`（2 卡，`50 M`） | `pp / dcp / pcp` 仅含本卡；`mc2` 未设环境变量时默认按 `200 M` 窗口 |

把跨机混合模型（双机 16 卡 `TP8/DP2/EP16`）的 650 M 跨卡配置折算（约合 82 个 KV 块直觉参考）与官方教程 `HCCL_BUFFSIZE=1024`（双向 `2 GiB` 预算）全账本留在独立全案分册中，详见[GLM-5.3-Flash 并行与通信分册](glm-5-3-flash-parallel-comm.md#双机-16-卡通信域218-个同步边界与-hccl-缓冲账)。

## MC2 组为什么不按组配？

`mc2` 分支刻意不写逐组 `hccl_buffer_size` 字段，是因为融合 **MC2** 算子直接读取环境变量 `HCCL_BUFFSIZE` 划分片间通信窗口（也可切至[片间互联数据流 3D 视角](#/hardware?level=4&flow=interconnect)观察跨卡搬运通路）；如果外层再给该组硬塞不同的逐组值，会导致通信域缓冲与算子窗口划分错位。

以开启 `enable_fused_mc2=1` 时的 `DispatchFFNCombine` 算子为例：它在算 tiling 时读取 `HCCL_BUFFSIZE`（未设默认 `200 M`），按 token 数 $m$、隐藏维 $k$、每 token 选专家数 `topK` 算出三份 `int8` 数据再加 `10 MiB` 固定余量与窗口比对（注：报错文案虽打印 `+ 3MB`，源码实际按 `+ 10 MiB` 判定）：

$$(m \times k \times \text{topK} \times 1\text{ B}) \times 3 + 10\text{ MiB} \le \text{HCCL\_BUFFSIZE}$$

窗口装不下时 tiling 直接失败，不会自动拆批回退。按 CANN 文档口径，`HCCL_BUFFSIZE` 合法值为 `>= 1` 的正整数（默认 `200`，单位按 `1024² B`），且单个通信域收发方向各占一份（例如设 `1024` 对应单域双向 `2 GiB` 预算）；此外该变量必须在建组前导出给所有 Worker，运行期改 shell 变量不会影响已建通信域。关于建链超时与链路服务质量优先级（QoS）调优，另见[运行时与调优](ascend-runtime-and-tuning.md#hccl-关键运行期调优aiv-直驱-roce链路-qos-与双超时机制)。

## 常见误解

- **「留了 200 M，就是这个组每次通信传 200 M。」** 错。缓冲是启动期定下的中转容量上限；单次实际搬多少字节由当步张量形状决定。
- **「逻辑组数 × 200 M 就是进程实占通信显存。」** 错。注册表会复用满足键条件的底层域，单成员组另算，且底层收发双份与内部开销需以实机显存探测中的非 torch 增量为准。
- **「`HCCL_BUFFSIZE` 和逐组 `hccl_buffer_size` 是一回事。」** 错。逐域 `hccl_buffer_size` 优先级高于环境变量，仅管该组；`mc2` 组特意不写该字段，从而统一听从 `HCCL_BUFFSIZE`。
- **「设 `HCCL_BUFFSIZE_EP` 可以单独调大 EP 组缓冲。」** 错。`vllm_ascend/` 与 `csrc/` 全仓源码对 `HCCL_BUFFSIZE_EP` **零读取**，仅曾出现在个别模型教程脚本中，不能当作有效覆盖开关。
- **「通信空闲时，HCCL 缓冲自动还给 KV cache。」** 错。底层通信域资源在生命周期内常驻 HBM，不因当前无发包就归还给 KV 池。

## 生产边界与防坑速查表

| 边界项 / 常见踩坑 | 触发条件与精确约束（`v0.30.0` 主基线） | 失败表现与工程处置 |
| --- | --- | --- |
| **启动时报空闲显存不足却怪 HCCL 建组** | `Free memory on device ... is less than desired GPU memory utilization` 检查发生在分布式建组**之前** | 反映的是启动前卡上已有残留进程或系统占用；先清理残留进程再查 profiling 非 torch 增量 |
| **融合 MC2 报 `HCCL_BUFFSIZE is too SMALL`** | `enable_fused_mc2=1` 下 `DispatchFFNCombine` 满足 $(m \times k \times \text{topK}) \times 3 + 10\text{ MiB} > \text{HCCL\_BUFFSIZE}$ | tiling 直接失败退出（注意报错文案写 `+ 3MB`、实际按 `+ 10 MiB` 判定）；调大 `HCCL_BUFFSIZE` 并重估剩余 KV |
| **盲目把 `HCCL_BUFFSIZE` 调极大** | CANN 按收发各一份为采用环境值的通信域分配双向预算（如 `1024` 对应单域 `2 GiB` 预算） | 大幅推高非 torch 增量、挤压 KV cache 池甚至触发显存溢出（OOM）；仅按实测窗口需求适度上调 |
| **误用 `HCCL_BUFFSIZE_EP` 覆盖 EP 缓冲** | 全仓代码不读取 `HCCL_BUFFSIZE_EP`；常规 `ep` 组已被逐组 `Options` 写死 `200 M` | 环境变量静默不生效；调整 MC2 窗口请用 `HCCL_BUFFSIZE` |
| **`HCCL_BUFFSIZE` 越界或写非正整数** | `DispatchFFNCombine` 解析超 `uint16` 时打 warning 回落默认 `200 M`；CANN 要求 `>= 1` 正整数 | 统一导出纯正整数字符串（如 `200` / `512` / `1024`），且在所有 Worker 启动前生效 |
| **升级 `v0.34.0+` 后 EPLB 缓冲变化** | `v0.30.0`/`v0.32.0rc` 为 `dynamic_eplb = 100 M`；`v0.34.0+` 改为 `eplb = 32 M` | 若脚本监控组名或估算非 torch 显存基线，升级后须同步刷新口径 |

## 对照源码

### 怎么开与开销边界

逐组缓冲常量写死在源码中、无需开关[C3][C4]；唯一面向用户调节的窗口开关是环境变量 `HCCL_BUFFSIZE`（单位按 `1024² B`，CANN 默认 `200`，收发各一份，逐域 `HcclCommConfig.hcclBufferSize` 优先级更高）[S1][S2]。分布式路径不可把缓冲完全关掉，调优时须同步观察峰值显存、可用 KV 块与通信耗时。

### 源码位置

- **CANN 规范与官方调优文档**：`HCCL_BUFFSIZE` 合法范围、默认 `200`、收发两份及逐域优先级见 CANN 文档[S1]；`vllm-ascend` 调优指南说明见[S2]；离线核验底稿见[S12]。
- **逐组常量与五分支分派（`v0.30.0`）**：`_DEFAULT_BUFFER_SIZE = 200`、`_MIN_DP_BUFFER_SIZE = 50`、`SLEEP_LIFECYCLE_ANCHOR_BUFFER_SIZE = 1`、`_DYNAMIC_EPLB_BUFFER_SIZE = 100` 及 `get_hccl_config_for_pg_options`、`calculate_dp_buffer_size` 在 `utils.py`[C3][C4]。
- **建组补丁、复用注册表与扩展组**：`GroupCoordinatorPatch._init_device_groups` 与 `_resolve_reuse_domain` 在 `patch_distributed.py`[C5]；四元组键 `make_hccl_pg_key` 在 `_hccl_pg_registry.py`[C6]；`edp` 等扩展组初始化在 `parallel_state.py`[C7]。
- **显存摸底与 MC2 窗口校验**：`determine_available_memory` 与上游 `memory_profiling`（非 torch 增量自 `before_create` 起算）在 `worker.py` 与 `mem_utils.py`[C8][C9]；`DispatchFFNCombine` 的 `GetMaxWindowSize` 解析与 `+ 10 MiB` tiling 判据（文案写 `+ 3MB`）在 `dispatch_ffn_combine_tiling.cpp`[C10][C11][!]。
- **推演与待核边界**：`dp_size = 2` 代入公式得 `max(1, 50) = 50 M` 及两款 `Qwen3` 拓扑的组列表为按源码规则推出的教学算例[A][D]；单成员组（`pp / dcp / pcp`）真实设备占用、实机 `torch_npu` 保留 `hccl_config` 组名字段后跨组名复用的真实行为以及调小缓冲对耗时的影响，仍缺实机显存与通信日志核实[I]。
