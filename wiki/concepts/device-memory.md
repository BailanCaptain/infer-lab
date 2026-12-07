---
id: device-memory
title: 主机内存与显存：数据现在放在哪
type: concept
legacyAnchors:
  启动时主机读文件每卡留下自己的权重: 落到标准部署单张-64-gib-npu-跑-qwen3-8b-怎样记双账
  请求到来权重复用激活和历史各有去处: 落到标准部署单张-64-gib-npu-跑-qwen3-8b-怎样记双账
  启动预算显存里还要容纳权重之外的东西: 落到标准部署单张-64-gib-npu-跑-qwen3-8b-怎样记双账
  放到-glm-双机先装权重再接住一个-token: 落到标准部署单张-64-gib-npu-跑-qwen3-8b-怎样记双账
  分片加载混合状态分流与两笔预算账: 落到标准部署单张-64-gib-npu-跑-qwen3-8b-怎样记双账
  异构旗舰对照glm-双机语言权重子账与预算余量: 落到标准部署单张-64-gib-npu-跑-qwen3-8b-怎样记双账
  ascend-910b3-真机显存对账6096-gib-可见基数non_torch-跳变与-debug-热路径税: ascend-910b3-真机显存对账6096-gib-可见基数non_torch-跳变与-debug-日志开销
  怎么开: 冷启动预算与分配器配置配方复制即跑
  会报什么错: 分配器报错与-cgroup-v2-现场排查
  开销和什么时候别开: 生产边界与防坑速查表
summary: >-
  CPU 主机内存与昇腾 NPU HBM 显存各自独立记账，本页讲清权重一次 H2D 常驻、NPUCachingAllocator 分层管理、910B3 真机 60.96 GiB 可见基数与 non_torch 跳变，以及容器 cgroup v2 与设备 OOM 双侧分诊。
aliases:
  - 显存
  - 设备内存
  - HBM
  - 主机内存
  - host memory
  - CPU 内存
  - Host
  - 容器内存限制
  - cgroup v2
  - memory.high
  - memory.max
  - OOMKilled
  - 退出码 137
  - PYTORCH_NPU_ALLOC_CONF
  - expandable_segments
  - NPU 内存分配器
  - GM
  - Global Memory
  - H2D
  - UVA
  - Unified Virtual Addressing
  - 为什么显存会满
  - 显存为什么不够
  - EL0004
chapters:
  - '04'
order: 110
sources:
  - >-
    https://www.hiascend.com/doc_center/source/zh/CANNCommunityEdition/900beta1/API/appdevgapi/aclcppdevg_03_0107.html
  - >-
    https://www.hiascend.com/doc_center/source/en/CANNCommunityEdition/910/API/runtimeapi/aclcppdevg_03_1804.html
  - 'https://www.hiascend.com/developer/techArticles/20251203-5'
  - 'https://www.kernel.org/doc/html/v6.12/admin-guide/cgroup-v2.html'
  - >-
    https://docs.docker.com/reference/cli/docker/container/ls/#filter-by-exit-signal
  - >-
    https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/
  - >-
    https://github.com/Ascend/pytorch/blob/8751b36d5d6959e499e6bf6530c1928060ced030/torch_npu/csrc/core/npu/NPUCachingAllocator.cpp
  - 'https://www.hiascend.com/doc_center/source/en/CANNCommunityEdition/920/maintenref/troubleshooting/docs/en/troubleshooting/error-codes/Driver-Errors/EL0004-Memory_Allocation_Failure.md'
  - 'vllm@ced6857a:vllm/config/cache.py#L103-L105'
  - 'vllm@ced6857a:vllm/utils/mem_utils.py#L288-L307'
  - 'vllm-ascend@c09d3e20:vllm_ascend/platform.py#L1445-L1464'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L558-L635'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L762-L778'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/model_runner_v1.py#L4476-L4476'
  - 'vllm-ascend@c09d3e20:vllm_ascend/patch/worker/patch_v2/patch_uva.py#L29-L55'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ascend_config.py#L375-L388'
  - >-
    raw:sha256-98d6d73e95b70ca222595dae1ec4a72589432e386f6e09b0ac90a1dc34696aef.md#L3-L258
  - >-
    raw:sha256-98d6d73e95b70ca222595dae1ec4a72589432e386f6e09b0ac90a1dc34696aef.md#L705-L1077
verified:
  - releases/v0.30.0
evidence: C
relations:
  - to: hardware-devices
    kind: builds-on
    note: 先明确设备边界，才能回答某段内存归哪个设备使用
  - to: memory-hierarchy-and-data-movement
    kind: builds-on
    note: 先理解主机 DDR DRAM、PCIe DMA 锁页搬运与 3D 堆叠 HBM 的物理介质与带宽差距，再核对主机与设备两本内存账
  - to: matmul-and-weights
    kind: builds-on
    note: 权重矩阵作为推理期最大静态常驻项，决定了单卡显存预算的起点
  - to: kv-cache
    kind: builds-on
    note: 物理 KV 缓存池占满权重与激活峰值之外的剩余显存预算
contradicts: []
updated: '2026-12-07'
origin: direct
---

## 权重在主机里，为什么还要搬进显存？

**主机内存供 CPU 使用；显存（在昇腾硬件文档中也称 GM，即 Global Memory 全局内存）是计算设备本地的内存，本页的设备是负责模型计算的 NPU。** 权重是训练好的数值，常排成按行、列组织的[矩阵](matmul-and-weights.md)。

```wiki-diagram
file: device-memory-plate-cutaway
```

默认的本地计算路径要求 NPU 从本卡设备内存读取输入和权重，不能把普通 CPU 张量的主机地址直接交给算子使用。设备上的 HBM（高带宽内存）读取带宽远高于主机到设备链路；计算会反复读取所需权重，因此默认部署让权重常驻设备，只在加载时搬入，避免每轮计算都经过较慢的链路（DDR、PCIe DMA 锁页搬运、3D TSV HBM、共享 L2 与核内 SRAM 的物理原理详见 [存储层级与数据搬运](memory-hierarchy-and-data-movement.md)，也可在 [3D 整机主板爆炸图里对照主机 32 槽 DDR 与 8 颗 NPU HBM 的物理边界](#/hardware?level=2)）。支持主机注册、映射的路径另见下文：能远端访问，也仍要支付链路代价。

本页对应 [NPUWorker 启动生命周期](npu-worker-lifecycle.md)的加载与显存探测环节。默认加载路径先把权重文件读入主机内存，再把本卡要用的分片复制进设备显存。

```wiki-diagram
file: device-memory
```

图中两侧 `5×3` 网格都表示已经选出的本卡权重分片 `W`（不是左侧完整矩阵缩成右侧分片，所以两边格数相同）。左边是主机源数据，右边是加载期经一次 H2D 复制后的设备常驻副本；复制不会自动释放主机源数据，两边同时保留时各记一笔占用。同时右侧本卡 HBM 还必须独立装下试跑激活峰值、`non_torch` 缓冲、物理 KV 块池与录图余量，而左侧可选的主机锁页 UVA 区虽能经链路远端访问，物理上仍占主机内存、不计入右侧 HBM 容量。

## 为什么要分开记账，搬运的代价在哪里？

**NPU 执行默认的本地计算路径，需要本卡显存里已有输入和权重。** 以单张 `64 GiB` 昇腾 NPU 运行标准稠密模型 **`Qwen3-8B`**（`BF16` 精度，`8.19B` 参数）为例，常驻权重约占 **`15.25 GiB`**；除了权重，设备显存还要装下前向激活峰值、HCCL（昇腾集合通信库）通信缓冲、物理 KV cache 池以及图捕获开销。主机内存能装下磁盘上的 `.safetensors` 权重文件，只解决了读取与暂存这一侧的问题。

主机到设备的复制叫 **H2D**。加载器取出本卡权重分片后触发 H2D，依赖它的计算必须等数据就绪。常驻权重在启动阶段按张量分批搬入；进入稳态推理后，每层处理 token 时常驻权重的 H2D 次数为 **`0`**，全部直接读取本地 HBM。若另行启用卸载，把暂时不用的数据留在主机，用到时就要付出恢复传输或远端读取的代价，触发条件见 [KV cache CPU 卸载](kv-cache-cpu-offload.md)。

| 要区分的量 | 回答什么问题 |
|---|---|
| 主机内存／本卡显存 | 字节实际存在哪一侧，向谁申请空间？ |
| 容量／带宽 | 能放多少字节／每秒能搬多少字节？ |
| 权重／激活 | 训练后保留的参数／本次计算产生的中间结果？ |
| HBM／显存 | 内存技术名字／设备本地内存的用途叫法？ |

HBM 是高带宽内存技术，容量和带宽仍要看具体硬件；部分昇腾设备使用 DDR，运行时查询 HBM 时会按支持情况转查 DDR。设备内存不足是容量问题；装得下却算得慢，还要测取数、计算和通信各花了多久，不能仅凭「用了 HBM」判断瓶颈。

下面这张全景架构蓝图把整本双账与七层切分合在一幅图里：**顶层**对比主机侧 Host DRAM 与设备侧 NPU HBM 及 `NPUCachingAllocator`（`reserved` 与 `allocated` 分层、默认注入 `expandable_segments:True`）；**中区**按同比例（`1 GiB = 17 px`）上下并排对照「标称 `64 GiB` 单卡 `Qwen3-8B` 教学示意」与「`Ascend 910B3` 真机 `TP=4` 可见 `60.96 GiB` 实测切分」；**底部**横切汇总跨卡 `non_torch` 跳变、`VLLM_LOGGING_LEVEL=DEBUG` 热路径税、分配器与 UVA 门禁以及四版本预算演进：

```wiki-diagram
file: device-memory-fig-host-vs-hbm
```

## 落到标准部署：单张 64 GiB NPU 跑 Qwen3-8B 怎样记双账？

沿一条标准启动与推理链路，主机内存与本卡显存各自记自己的账：

| 主机账：每台服务器（Host DRAM） | 设备账：逐张 NPU 分别看（NPU HBM） |
|---|---|
| 磁盘 `.safetensors` 文件页缓存、加载中的 CPU 张量 | 本卡权重分片（如 `Qwen3-8B` BF16 约 `15.25 GiB`）与布局重排 |
| token 编号、请求队列、调度状态及块号表 | 执行用输入、激活峰值、算子临时工作区 |
| 启用卸载或 UVA（统一虚拟编址，见下文）时锁页留在主机的数据 | 已分配的物理 KV 缓存池、HCCL 缓冲与 `ACLGraph` 录图资源 |

在 `v0.30.0` 主基线上，单张 `64 GiB` NPU 运行 **`Qwen3-8B`** 按四步落位（教学示意）。默认 `--gpu-memory-utilization 0.92` 对应实例预算 `58.88 GiB`，预算外 `1 − u` 余量 `5.12 GiB`：

1. **主机读盘 → 一次 H2D 常驻权重**：加载器先将磁盘 `.safetensors` 读入主机页缓存与临时 CPU 张量，再逐张量 H2D 搬入 NPU HBM，落定 **`~15.25 GiB`** 常驻权重（推理期权重 H2D 为 `0`）。
2. **启动试跑（`profile_run`）扣峰值激活与非 Torch 增量**：先用最大单步批量跑一次假输入，按 `after_profile - before_create` 量出非 Torch 增量 `non_torch_increase`。同时 `worker.py` 在 `memory_profiling` 内、图捕获前读取 `allocated_bytes.all.peak`。再用它减去 `before_profile.torch_peak` 覆写 `torch_peak_increase`，避免把图捕获池算成激活峰值。两项在本算例示意共 **`~2.74 GiB`**。
3. **剩余预算切成物理 KV 缓存池**：扣完权重与试跑两项后，余下约 **`40.88 GiB`** 全拨给 KV 池。`Qwen3-8B` 在默认 `block_size = 128` 下每块占 **`18 MiB`**，共切出 `2,325` 块；扣除 `1` 个 `null_block`（框架预留的空哨兵块）后剩 **`2,324` 个可用块**，标准 GQA 零索引器额外副本。
4. **切完 KV 才录 `ACLGraph`**：图捕获显存与运行期延迟缓冲由预算外 `5.12 GiB` 余量支付；请求结束归还块只回收到池内复用，设备已保留显存不会立即下降。

完整的七级冷启动显存台阶、HCCL 通信域去重与四卡 MoE 预算推导统一见 [KV cache 显存预算](kv-cache-memory-profiling.md)、[HCCL 通信缓存](hccl-buffer.md)与 [NPU Worker 生命周期](npu-worker-lifecycle.md)；历史双机 16 卡异构 MoE 全案（`20.58 / 20.81 GiB` 语言权重子账、`3,855 / 3,908` 块预算与延迟创建的 `54 MiB/卡` 索引器副本）独立归档于 [GLM-5.3-Flash 昇腾运行器与显存三扣减](glm-5-3-flash-ascend-runtime.md#冷启动插件接线关键-patch-与三项显存扣减)；昇腾 950 的片上缓冲与远端访问细节见 [昇腾 950 架构](ascend-950-architecture.md)与 [远端访问与互联](ascend-950-execution-interconnect.md)。

### Ascend 910B3 真机显存对账：60.96 GiB 可见基数、`non_torch` 跳变与 DEBUG 日志开销

把上面的标称 `64 GiB` 示意算例落到 `Ascend 910B3` 真机（`v0.30.0`，完整档案见 [Ascend 910B3 真机实测基线](../sources/ascend-910b3-measured-baseline.md)）时，有三项实测口径直接决定预算对账与线上延迟测量是否准确（下表 `rank 0` 启动对账中，前四行 `Qwen3-8B` 采自绑定快照 `DEBUG` 启动日志，后两行 `Qwen3-30B-A3B` 采自 `INFO` 启动日志）：

| 模型与并行拓扑 | OS 可见总显存 / 启动空闲 | `u`（请求预算） | 权重 / 卡 | 激活峰值 | `non_torch` | 可用 KV / 卡 | 图显存 |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| `Qwen3-8B` · `TP=1` | `60.96` / `60.57 GiB` | `0.85`（`51.81 GiB`） | `15.29 GiB` | `0.20 GiB` | **`0.03 GiB`** | `36.29 GiB` | `2.59 GiB` |
| `Qwen3-8B` · `TP=2` | `60.96` / `60.58 GiB` | `0.85`（`51.81 GiB`） | `7.66 GiB` | `0.20 GiB` | **`0.43 GiB`** | `43.52 GiB` | `2.93 GiB` |
| `Qwen3-8B` · `TP=4` | `60.96` / `60.58 GiB` | `0.85`（`51.81 GiB`） | `3.84 GiB` | `0.18 GiB` | **`0.43~0.44 GiB`** | `47.35 GiB` | `3.10 GiB` |
| `Qwen3-8B` · `TP=8` | `60.96` / `60.58 GiB` | `0.85`（`51.81 GiB`） | `1.94 GiB` | `0.17 GiB` | **`0.44 GiB`** | `49.27 GiB` | `3.21 GiB` |
| `Qwen3-30B-A3B` · `TP=4+EP=4` | `60.96` / `60.58 GiB` | `0.88`（`53.64 GiB`） | `14.27 GiB` | `0.20 GiB` | **`0.45 GiB`** | `38.73 GiB` | `2.30 GiB` |
| `Qwen3-30B-A3B` · `DP=2+TP=4+EP=8` | `60.96` / `60.58 GiB` | `0.88`（`53.64 GiB`） | `7.52 GiB` | `0.37 GiB` | **`0.55 GiB`** | `45.21 GiB` | `2.64 GiB` |

1. **`60.96 GiB` OS 可见基数 vs 标称 `64.00 GiB`**：`npu-smi` 标称单卡 `65,536 MB`（`64.00 GiB`）、空载板级占用 `3,426 ~ 3,453 MB`。而 `acl.rt.get_mem_info` 暴露给操作系统的总显存固定为 **`60.96 GiB`**。自动预算 `requested_memory = total_memory × u` 乘的是 **`60.96 GiB`**（`u = 0.85` 即 `51.81 GiB`）。相差的 **`3.04 GiB`** 已在底层预留中扣在 `total_memory` 之外，手工核算绝不能再从 `60.96 GiB` 二次扣减（驱动、固件与页表细分占比无运行时独立读数）。
2. **`non_torch` 从 `TP=1` 的 `0.03 GiB` 跳变到 `TP≥2` 的 `0.43 ~ 0.55 GiB`，且不可二次扣减**：启动快照 `init_snapshot`（即 `before_create` 基线）拍在分布式建组与加载之前。上游 `mem_utils.py` 用 **`after_profile - before_create`** 计算 `non_torch_increase`。至于激活峰值增量 `torch_peak_increase`，`worker.py` 在 `memory_profiling` 内、图捕获前读 `allocated_bytes.all.peak` 并减去 `before_profile.torch_peak`。该差值会覆写上下文退出后的默认值，避免把后续 `ACLGraph` 捕获池算成激活峰值。单卡 `TP=1` 无跨卡通信，实测 `non_torch` 仅 **`0.03 GiB`**。扩至 `TP≥2` 或叠加 `EP/DP` 后，建组到 `profile_run()` 结束间的通信域资源与运行时缓冲均落入 `non_torch_increase`。实测稠密 `TP=2/4/8` 为 **`0.43 ~ 0.44 GiB`**，`TP=4+EP=4` 为 **`0.45 GiB`**，`DP=2+TP=4+EP=8` 为 **`0.55 GiB`**。这部分已在自动 KV 预算扣过，容量规划不能重复扣减，也不应全贴单一 HCCL 标签。
3. **`VLLM_LOGGING_LEVEL=DEBUG` 每步读取分配器计数并打印日志**：`NPUWorker.execute_model()` 每步调用 `log_memory_stats()`，默认 `INFO` 级别下直接返回。开启 `DEBUG` 后每步会读 `torch.npu.memory_reserved()` 与 `torch.npu.memory_allocated()` 并打印日志（并非每步调 `mem_get_info` 同步）。压测中 `Qwen3-8B` `TP=8` 在该分支打印达 `3,312` 行。叠加 `ACLGraph` 地址检查后，`TP=8` `c=1` 下首 token 延迟 `TTFT` 从 `139.07 ms` 升至 **`193.98 ms`（`+54.91 ms` / `+39.48%`）**。

## 主机还有空闲，为什么容器里的进程先被终止？

**主机有多少内存，与一个容器获准用多少内存，要分开看。** Linux 可以用 **cgroup（控制组）**把一组进程放在一起记账和限额。容器运行时利用这套机制约束主机内存；它没有替 NPU 增加显存。

用一个**教学示意**建立直觉：一台机器整机还有空闲，但某容器只获准使用 20 GiB 主机内存。加载权重时，这一组进程的占用逼近上限，继续申请的空间需要通过内核回收腾出来；腾不出时，就会遇到 **OOM（内存不足）**，内核可终止组内进程释放空间，具体处理还取决于申请类型。

排查容器主机内存时，要分清三层概念，避免把「变慢」和「被杀」混为一谈：

- **嵌套预算，不只看本容器：** 控制组可以嵌套，多个容器可以共用上层控制组的总预算。即使本容器未碰到自己的上限，上层预算用尽或整机内存耗尽时，组内进程仍会受内存压力影响；被终止的进程不一定就是造成压力的来源，因此必须分别核对**本容器、上层控制组与整机**。
- **`memory.high`（变慢）≠ `memory.max`（强杀）：** 这里的「回收」是内核尝试腾出可再利用的主机内存，也解释了为什么**服务没死，却突然变慢**。Linux cgroup v2 的 `memory.high` 是加强回收并节流推进的边界，超过它本身不会触发 OOM killer（内核因内存不足终止进程的机制）；`memory.max` 才是硬上限，触及后又无法降低占用时才可能走到 OOM 处理。两者不能混成「超过就立刻退出」的一条线。
- **Kubernetes 里的 `request` 与 `limit`：** `request` 主要供调度器安排节点，`limit` 约束运行时用量；现场仍须核对实际生效的控制组设置，不要仅凭配置里写了 `limit` 就假定 `memory.high` 一定设成同一个值。下文涉及的字段均以 Linux cgroup v2 为范围，其他版本先核对对应接口。

## 进程突然退出，先查哪三件事？

遇到进程突然退出或显存分配失败，先保存故障现场记录再重启复测——新进程占用很低，不能说明旧进程退出前也很低。先看下面的双侧排障分流图，区分问题落在主机 cgroup 还是设备 HBM：

```wiki-diagram
file: device-memory-fig-oom-triage
```

主机侧按以下三步收口，避免把误杀、节流与跨层压力混为一谈：

1. **认准同一次运行：** 留下容器 ID、进程 PID、退出时刻和最后一条成功日志，把平台终止原因、退出码与该次运行一一对应，避免把重启前后的记录混在一起。
2. **查清是谁终止了它：** Docker 显示退出码 **137** 时，先查同期操作审计、容器事件和内核日志——主动发送 `SIGKILL`（强制终止信号）同样返回 137，单凭退出码不能断言内存不足；平台标记 `OOMKilled` 时，再核对同一 PID 和时刻的内核 OOM 记录以确定故障范围。
3. **确认为 OOM 后，定位哪一层没余量：** 本容器超限就核对组内进程、文件缓存等占用及加载峰值；上层控制组超限或整机不足，就查共享该层预算的同机任务；若是设备分配报错，则回到逐卡显存账。先找对层，再决定减小哪种占用或调整哪一层预算。

**两个高频误读与恢复验收边界：**

- **`memory.events.local` 的 `oom_kill` 增加，不等于本组超限：** 它只说明本组有进程被 OOM killer 终止，仍要用匹配的内核记录区分本组限额、上层限额与整机压力；计数必须比较故障窗口前后，同一运行里的旧计数不能直接算作本次事件（字段细节见下文[分配器报错与 cgroup v2 现场排查](#分配器报错与-cgroup-v2-现场排查)）。
- **服务未死但 `high` 事件增加、回收等待变长：** 若设备单次执行耗时基本不变，先验证主机内存压力是否拖慢供给；确认上层与整机有余量后，可在隔离环境保持负载不变、仅调整这一边界做对照。回收等待下降只解释其中一段耗时，端到端延迟仍按[推理测量](inference-benchmarking.md)验收。
- **恢复不以「重启成功」结束：** 沿[容量与恢复案例](inference-capacity-and-reliability.md)恢复原负载（含同机共享预算任务），检查成功率、答案质量、用户可见延迟与各层资源余量；全部达标才收束，若只消除 OOM 但延迟仍不达标，则继续追剩余等待。

## 常见误解：能访问，就等于已经在本卡了吗？

**可访问地址、框架逻辑页与底层物理存放位置是三件不同的事。** 在硬件和运行时支持时，主机上的锁页张量或共享 `mmap` 区域可注册、映射成设备可访问的虚拟地址。设备沿该地址读取的仍是主机 DRAM 数据，注册动作本身没有把内容复制成本卡显存。同时，框架侧的 KV 逻辑页粒度也独立于 Linux 内核实际分配的 `4 KiB` 普通页或 `2 MiB / 1 GiB` 大页（主机页粒度、锁页注册三要素与 `/dev/shm` 配额详见[宿主机内存底座与静态大页](host-memory-and-hugepages.md)）。普通复制则要先申请设备空间，复制完成后才得到本地副本。

例如在 `v0.30.0` 的二代模型运行器（`Model Runner V2`）路径中，启用 **UVA（Unified Virtual Addressing，统一虚拟编址）** 须同时满足两项条件：一是 `PYTORCH_NPU_ALLOC_CONF` 含 `pinned_mem_register:True`，二是 `triton-ascend` 不在受缺陷影响的 `3.2.1` / `3.2.2` 列表中。即便 UVA 可用，锁页主机内存仍物理驻留在主机侧，不计入 HBM 容量。

在支持 **MemFabric**（超节点跨机统一内存编址框架）的部署中，这类软件可把分散在多机的内存组织成可访问的池；它改变了寻址和访问方式，各处存储介质与传输路径仍然存在。预算要分清本地分配、远端访问和实际复制；支持范围受产品及软件版本限制。

- **「CPU 还有内存，NPU 就不该分配失败。」** 设备分配检查的是所选卡的空间；卸载需要对应实现和数据恢复流程。
- **「权重装得下，服务就一定能启动。」** 试跑、缓存池、通信资源及录图都还会申请空间，加载后处理也可能出现临时副本。
- **「把多卡容量加起来，就是任意一张卡可用的池。」** 本卡分配仍受本卡约束；并行切片决定哪些数据放哪张卡，映射也不消除远端访问代价。

## 冷启动预算与分配器配置配方（复制即跑）

主机与设备的双账隔离是默认执行路径的基础，无需额外开关；线上可控的两处核心入口分别是**预算比例 / 显式字节**与 **`PYTORCH_NPU_ALLOC_CONF` 设备分配器配置**。

- **`PYTORCH_NPU_ALLOC_CONF` 三层默认规则**：该环境字符串在启动进程前由 `torch_npu` 缓存分配器读取（以逗号分隔 `key:value`，跨流提前复用及与 `max_split_size_mb`、睡眠模式的互斥详见[昇腾算子下发流水与运行时调优](ascend-runtime-and-tuning.md#pytorch_npu_alloc_conf跨流显存提前复用-vs-禁切大块)）。配套 `torch_npu` 构造默认关闭 `expandable_segments`；昇腾平台在有 `model_config` 且未启用 `sleep mode` 时，变量未设置即自动注入 `expandable_segments:True`；用户显式写 `expandable_segments:False` 时平台保留不覆写；已有其他项且不含 `max_split_size_mb`、`garbage_collection_threshold` 时平台追加 `expandable_segments:True`，含冲突键则不追加；启用强化学习 `rl_config.enabled` 时平台主动调 `_disable_expandable_segments()` 移除该项。修改已启动服务的外部 shell 环境不会重配内存池。
- **自动预算 vs 显式字节**：`--gpu-memory-utilization`（`v0.30.0` 默认 `0.92`，`v0.32.0rc+` 新增设备中性别名 `device_memory_utilization`，`v0.34.0+` 改为可空解析，详见**上方版本切片**）按 `acl.rt.get_mem_info` 返回的 OS 可见总显存乘比例，启动时同步校验空闲量。显式指定 `--kv-cache-memory-bytes` 时，Worker 仍须跑完 `profile_run()` 准备模型，再跳过自动公式并叠加 KV 卸载与预算修剪（`_apply_kvpp_memory_budget`；`v0.34.0+` 另经多组缩放修正）。

下图把本页显存扣减放回冷启动完整流水线（完整进程调用链见[请求调用链](request-call-chain.md)）：

```wiki-diagram
file: device-memory-startup
```

以下两条单条命令分别对应 `910B3` 稳态自动预算与显式 KV 字节预算（保持默认 `INFO` 日志避免 `DEBUG` 热路径税，生产使用请替换为实际模型路径）：

**配方 1：标准稳态启动（`u = 0.85` 留足录图余量 + 显式声明可扩展段）**

```bash
PYTORCH_NPU_ALLOC_CONF=expandable_segments:True vllm serve /models/Qwen3-8B \
  --tensor-parallel-size 4 \
  --gpu-memory-utilization 0.85
```

**配方 2：多卡共享环境固定物理 KV 池字节数（跳过自动公式，仍跑试跑准备）**

```bash
PYTORCH_NPU_ALLOC_CONF=expandable_segments:True vllm serve /models/Qwen3-8B \
  --tensor-parallel-size 4 \
  --kv-cache-memory-bytes 34359738368
```

> 若切到睡眠模式（sleep mode），须按 [sleep mode 的分配器约束](sleep-mode.md#怎么开)配置，不能直接沿用 `expandable_segments:True`。上线前可用 [配置体检器](#/tools?tab=doctor) 校验显存与并行参数，或沿[内存与容量排障](inference-troubleshooting.md#内存与容量先分清在哪个时点装不下)按「加载后 / 试跑后 / 建池后 / 录图后 / 请求结束后」五个采样时点逐段对账。

## 分配器报错与 cgroup v2 现场排查

设备分配器配置严格区分大小写（须写 `True` / `False`，写 `expandable_segments:true` 会被拒收）；未知键报 `Unrecognized CachingAllocator option`；显式同时传 `expandable_segments:True` 与非默认 `max_split_size_mb` 或 `garbage_collection_threshold` 会被底层分配器拒绝（平台的「不追加」保护不会替用户修正已写出的冲突）。地址预留能力检查失败报运行时错或回退告警时，先查匹配的 `torch_npu`、CANN 与驱动，别归为 KV 块不够。

- **三类设备显存报错**：`Free memory on device ... is less than desired GPU memory utilization` 表示启动快照空闲量低于请求份额（核对卡号、同卡进程与比例）；`Error in memory profiling` 断言检查试跑前后空闲量关系（同卡其他进程突然释放显存会扰乱测量）；CANN `EL0004: Failed to allocate memory.` 优先按可用内存/显存不足排查，须联查 `dmesg`、cgroup 与设备 HBM 日志，单凭 `EL0004` 不能直接断言驱动不兼容或 HBM 耗尽。
- **日志单位陷阱**：加载日志 `Loading model weights took ... GB` 在源码中除以 $2^{30}$，数值实际是 **GiB**，切勿拿日志里的 GB 标签直接与十进制硬件标称相减。
- **容器主机 cgroup v2 核查表**：确认追主机内存后，从宿主机确认故障进程所属的实际 cgroup 路径（含上层控制组），不要拿重建后的组代替；核对审计时记住 `docker kill` 默认发 `SIGKILL`（可用 `--signal` 改发其他信号），必须核对实际命令与执行时刻：

| cgroup v2 记录 | 用来回答什么 | 不能单独证明什么 |
|---|---|---|
| `memory.current`、`memory.peak` | 本组及后代当前占用、所记录期间的峰值；保留采样时间和峰值统计起点 | 退出后的小值不能还原退出前的峰值 |
| `memory.high`、`memory.max` | 回收节流边界与硬上限；同时读上层配置 | 本组没有设上限，不代表上层和整机无限 |
| `memory.events` / `memory.events.local` 的 `high`、`max`、`oom`、`oom_kill` 增量 | 分别看回收节流、触及硬边界、接近分配失败、进程被 OOM 终止 | `high` 增加不等于 OOM；`oom_kill` 增加不等于本组超限 |
| `memory.stat` | 区分匿名内存、文件缓存、内核等占用，决定往哪里追 | 不能把模型文件大小或几个进程占用简单相加，当成本组完整账单 |

`memory.events` 默认包含后代事件；`memory.events.local` 排除后代事件，**`local` 表示计数归属，不表示 OOM 起因一定在本组**（若挂载 `memory_localevents`，前者范围也会改变）。缺日志时保持「原因未定」，不要靠单个数补出根因。

## 生产边界与防坑速查表

按排查优先级从「容量核算误区」→「性能与分配器陷阱」→「启动与运行期硬拦截」排序：

| 风险级别 | 边界项 / 常见踩坑 | 触发条件与精确约束（`v0.30.0` 主基线） | 失败表现与工程处置 |
| --- | --- | --- | --- |
| 容量误算 | **标称 `64.00 GiB` vs OS 可见 `60.96 GiB`** | `acl.rt.get_mem_info` 返回值已扣除底层 `3.04 GiB` 系统预留，自动预算 `total × u` 乘的是 `60.96 GiB` | 手工容量核算切勿从 `60.96 GiB` 二次扣减预留，也不可拿十进制 `64 GB` 硬减日志里的 `GB`（实为 GiB）权重 |
| 容量误算 | **`non_torch` 跨卡跳变与不可二次扣减** | 单卡 `TP=1` 约 `0.03 GiB`；扩至 `TP≥2` / `EP` / `DP` 后建组与通信缓冲落入 `non_torch_increase`（`0.43 ~ 0.55 GiB`） | 该项已由 `determine_available_memory` 自动扣除，容量规划不可重复扣减或全贴单一 HCCL 标签 |
| 性能退化 | **`VLLM_LOGGING_LEVEL=DEBUG` 每步热路径开销** | `DEBUG` 级别下 `execute_model()` 每步读取分配器计数并打日志，叠加图地址检查（`910B3` `TP=8` 实测 `TTFT +39.48%`） | 线上稳态服务与性能压测保持默认 `INFO` 级别，排障抓完采样立即关闭 `DEBUG` |
| 误判归因 | **容器 `memory.high` 节流 vs `memory.max` 强杀与退出码 `137`** | `memory.high` 仅触发回收节流导致变慢；`memory.max` 才是硬上限；`docker kill` 同样返回 `137`，`memory.events.local` 计归属不代表本组超限 | 保留同次运行容器 ID、PID 与时间窗，联查内核 OOM 日志、上层 cgroup 与操作审计后再调预算 |
| 误判归因 | **UVA 锁页映射双门禁与「可访问 ≠ 本卡容量」** | 须同时满足 `pinned_mem_register:True` 且避开 `triton-ascend` `3.2.1` / `3.2.2`；映射数据物理仍在主机 DRAM | 勿把锁页主机区或 MemFabric 远端池计入本卡 HBM 容量，跨总线读取仍受 PCIe / 互联带宽约束 |
| 启动硬拦截 | **`PYTORCH_NPU_ALLOC_CONF` 大小写、键冲突与睡眠/RL 互斥** | 配置值严格区分 `True` / `False`；与非默认 `max_split_size_mb` / `garbage_collection_threshold` 互斥；`rl_config.enabled` 时平台主动移除 `expandable_segments` | 写错 `true` 或配冲突键会被分配器直接拒绝；启用 `sleep mode` 或强化学习按对应约束关闭可扩展段 |
| 运行硬拦截 | **`EL0004` / 空闲不足 / `Error in memory profiling`** | 启动快照空闲低于 `total × u`、试跑期间同卡他进程释放显存扰乱断言，或主机/设备任一侧耗尽触发 `EL0004` | 联查设备空闲、`dmesg` 与 cgroup 账单分流主/设备侧，确保目标卡独占且 `u` 为录图留足 `1 − u` 余量 |

## 对照源码

### 源码位置

- **四版本演进对照**：`v0.30.0` → `v0.32.0rc`（新增 `device_memory_utilization` 设备中性别名、`patch_uva.py` 上移至 `patch/worker/`）→ `v0.34.0`（`gpu_memory_utilization` 改为 `float | None`、显式 `kv_cache_memory_bytes` 分支叠加 `_scale_kv_cache_memory_for_multi_group` 多组缩放）→ `main` 的逐项变化见**上方版本切片**。
- **CANN 运行时与容器主机内存文档**：`aclrtGetMemInfo` 返回设备空闲与总字节（不支持 HBM 时转查 DDR）[S1]；`aclrtHostRegister` 映射主机地址给设备访问 [S2]；`MemFabric` 跨机内存映射实践 [S3]；CANN 9.2.0 驱动错误码 `EL0004`（`Memory_Allocation_Failure`）[S8]；Linux cgroup v2、Docker 退出码 137 / `docker kill` 与 Kubernetes 内存约束见 [S4][S5][S6]。
- **`torch_npu` 缓存分配器配置**：`PYTORCH_NPU_ALLOC_CONF` 键解析、大小写敏感及 `expandable_segments` 与 `max_split_size_mb` / `garbage_collection_threshold` 冲突拒启固定在 `torch_npu 8751b36d` [C7]。
- **`v0.30.0` 基线显存预算、试跑与平台注入**：`CacheConfig.gpu_memory_utilization`（默认 `0.92`）[C9]；上游 `mem_utils.py` 按 `after_profile - before_create` 计算 `non_torch_increase` [C10]；`NPUPlatform._set_pytorch_npu_alloc_env` 注入逻辑 [C11] 与强化学习模式主动清理 `_disable_expandable_segments` [C16]；`NPUWorker.determine_available_memory`（含 `torch_peak_increase` 图捕获前覆写与显式预算分支）、`DEBUG` 每步 `log_memory_stats` 及权重按 $2^{30}$ 报 GiB 见 [C12][C13][C14]；V2 路径 `is_uva_available()` 校验 `pinned_mem_register:True` 与 `triton-ascend` 版本见 [C15]。
- **真机实测、推导与待核边界**：`Ascend 910B3` 真机 `60.96 GiB` OS 可见基数（与标称 `64.00 GiB` 差 `3.04 GiB`）、`TP=1..8` / MoE `non_torch` 跳变（`0.03 → 0.43 ~ 0.55 GiB`）与 `DEBUG` 热路径 `TTFT` 对照见 [M17][M18]；单卡 `64 GiB` `Qwen3-8B`（`15.25 GiB` 权重、`2.74 GiB` 试跑、`40.88 GiB / 2,324` 可用块）为标准教学示意与公式推导算例 [D][A]。**待核边界**：`3.04 GiB` 底层预留在驱动、固件与页表间的子项占比无独立运行时计数器；两份 CANN 官方接口文档分别适用 `9.0.0-beta.1` 和 `9.1.0`，不构成已验证组合，`MemFabric` 现行支持仍须按部署版本核对 [I]。
