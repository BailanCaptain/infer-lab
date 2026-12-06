---
id: host-memory-and-hugepages
title: 宿主机内存底座与静态大页：从 HugeTLB 锁页、THP 抖动到分配器调优
type: concept
origin: direct
summary: >-
  讲透百 GiB 级 KV 池与 RDMA 为何受困于 4 KiB 页表，对比 HugeTLB 静态大页（2 MiB/1 GiB）与透明大页 THP，厘清 TCMalloc/jemalloc（含 Atlas A3/950DT 禁配边界）、/dev/shm、memlock 与宿主机内核四件套。
aliases:
  - 静态大页
  - 大页内存
  - 透明大页
  - HugePages
  - HugePage
  - HugeTLB
  - Static HugePages
  - THP
  - MADV_HUGEPAGE
  - vm.nr_hugepages
  - nr_hugepages
  - Hugepages-Usage
  - HugePages_Total
  - Hugepagesize
  - jemalloc
  - TCMalloc
  - ptmalloc
  - libjemalloc
  - libtcmalloc
  - LD_PRELOAD
  - 主机内存分配器
  - 内存分配器
  - shm-size
  - '--shm-size'
  - /dev/shm
  - memlock
  - ulimit memlock
  - vm.swappiness
  - swappiness
  - scaling_governor
  - kernel.numa_balancing
  - numa_balancing
  - sched_migration_cost_ns
chapters:
  - '07'
  - '11'
order: 115
sources:
  - 'vllm-ascend@c09d3e20:docs/source/tutorials/models/GLM5.2.md#L3487-L3503'
  - 'vllm-ascend@c09d3e20:docs/source/user_guide/feature_guide/kv_cache_pool_ascend_store.md#L540-L572'
  - 'vllm-ascend@c09d3e20:docs/source/user_guide/feature_guide/kv_cache_pool_ascend_store.md#L1439-L1496'
  - 'vllm-ascend@c09d3e20:docs/source/getting_started/installation.md#L49-L71'
  - 'vllm-ascend@c09d3e20:docs/source/developer_guide/performance_and_debug/optimization_and_tuning.md#L10-L27'
  - 'vllm-ascend@c09d3e20:docs/source/developer_guide/performance_and_debug/optimization_and_tuning.md#L68-L88'
  - 'vllm-ascend@c09d3e20:docs/source/developer_guide/performance_and_debug/optimization_and_tuning.md#L145-L224'
  - 'vllm-ascend@c09d3e20:docs/source/tutorials/models/DeepSeek-V4.1-Flash.md#L1344-L1353'
  - 'vllm-ascend@c09d3e20:docs/source/tutorials/models/Kimi-K3.md#L800-L822'
  - 'vllm-ascend@c09d3e20:docs/source/tutorials/models/GLM5.2.md#L149-L173'
  - 'vllm-ascend@c09d3e20:vllm_ascend/distributed/kv_transfer/kv_pool/ascend_store/backend/mooncake_backend.py#L314-L330'
  - 'vllm-ascend@c09d3e20:vllm_ascend/distributed/kv_transfer/kv_pool/ascend_store/backend/mooncake_backend.py#L541-L572'
  - 'vllm-ascend@c09d3e20:vllm_ascend/distributed/kv_transfer/utils/mooncake_transfer_engine.py#L16-L41'
  - 'vllm-ascend@c09d3e20:vllm_ascend/models/deepseek_v41/engram/npu.py#L32-L38'
  - 'vllm-ascend@c09d3e20:vllm_ascend/models/deepseek_v41/engram/npu.py#L284-L335'
  - 'https://docs.docker.com/engine/containers/resource_constraints/'
  - 'vllm-ascend@c09d3e20:vllm_ascend/distributed/kv_transfer/kv_pool/ascend_store/pool_worker.py#L1154-L1173'
  - 'vllm-ascend@c09d3e20:vllm_ascend/distributed/kv_transfer/kv_p2p/mooncake_connector.py#L2583-L2603'
verified:
  - releases/v0.30.0
evidence: S
relations:
  - to: memory-hierarchy-and-data-movement
    kind: builds-on
    note: 承接主机 DDR DRAM、Page Cache、Pinned Memory 与 PCIe DMA 搬运原理，进一步深入宿主机大页页表与锁页注册调优
  - to: device-memory
    kind: builds-on
    note: 先分清主机 DRAM 与设备 HBM 两本独立内存账，再深入主机侧的页表粒度、锁页注册与分配器
  - to: cpu-binding
    kind: builds-on
    note: 理解 NUMA 节点局部性与线程绑核后，才能配置按 NUMA 节点预留大页与关闭自动 NUMA 均衡
  - to: ascend-env-and-serve
    kind: builds-on
    note: 承接单机容器 --shm-size 基础挂载，进一步区分 /dev/shm、memlock 与宿主机 vm.nr_hugepages 三道阈值
  - to: engine-processes
    kind: builds-on
    note: 多进程 Worker 的共享内存广播队列依赖 /dev/shm，并与 fork 写时复制共享匿名页分属不同机制
contradicts: []
updated: '2026-12-02'
---

**静态大页（Static HugePages，Linux 内核机制名为 HugeTLB）是指在服务启动前，由操作系统预先从物理内存中划出一批连续的 `2 MiB` 或 `1 GiB` 大尺寸内存页组成专用池，且常驻内存永不换出到磁盘交换区（Swap）。** 在单卡中小模型推理中，主机内存（**DRAM**，动态随机存取存储器；它与固态硬盘 **SSD**、设备高带宽显存 **HBM** 的五级存储边界见[存储层级与数据搬运](memory-hierarchy-and-data-movement.md)）只暂存权重文件与 Python 对象，默认 `4 KiB` 小页足以应付；一旦请求走到[外置 KV 缓存池](kv-pool.md)、[PD 分离跨机 KV 传输](mooncake-connector.md)、[本机 DRAM 卸载](kv-cache-cpu-offload.md)或 [Engram 主机条件记忆表](engram-conditional-memory.md)，主机侧要维护数十乃至数百 GiB 的高速张量池并交由网卡或 NPU 直接读写，宿主机内存底座的页粒度、锁页额度与分配器便成为决定吞吐和尾时延的地基。想先从物理空间直观看到双路宿主机 CPU、32 根 DDR 内存条如何经由 **PCIe**（外设高速串行总线）与 8 张 NPU 卡的 HBM 衔接，可直接打开[8 卡服务器主板 3D 视图](#/hardware?level=2)。

```wiki-diagram
file: host-hugepages-vs-thp
```

## 为什么 `4 KiB` 标准页在大内存池与 RDMA 传输下会拖垮性能？

现代操作系统把虚拟地址翻译成物理内存地址时，默认以 **`4 KiB`（`4,096 B`）** 为最小管理页。CPU 内部有一块极快但容量很小的地址翻译缓存，叫做 **TLB（Translation Lookaside Buffer，快表）**；支持 **RDMA / RoCE**（Remote Direct Memory Access / RDMA over Converged Ethernet，绕过内核协议栈直接跨机读写内存的高速网络技术，见 [CANN 与 HCCL](cann-hccl.md)）的智能网卡与 NPU 的 **SMMU / IOMMU**（设备侧地址转换单元）内部，同样维护着容量有限的页地址映射缓存（如网卡 **MTT**，Memory Translation Table 内存转换表）。

拿一段对齐的 **`1 GiB`（$1,073,741,824\text{ B}$）** 主机 KV 缓冲段算一笔页表账：

$$N_{4\text{KiB}} = \frac{1\text{ GiB}}{4\text{ KiB}} = 262,144\text{ 页}, \qquad N_{2\text{MiB}} = \frac{1\text{ GiB}}{2\text{ MiB}} = 512\text{ 页}, \qquad N_{1\text{GiB}} = \frac{1\text{ GiB}}{1\text{ GiB}} = 1\text{ 页}$$

当外置缓存池放大到生产常见的 **`390 GiB`** 时，继续使用 `4 KiB` 标准页会同时撞上三道墙：

1. **CPU TLB 与网卡地址缓存双重击穿**：`390 GiB` 需要超过 **`1 亿`个页表项（PTE，Page Table Entry）**。多线程随机检索不同请求的 KV 块或条件记忆行时，TLB 频繁未命中（TLB Miss），CPU 被迫反复遍历四级内存页表（Page Walk）；同时 RDMA 网卡与 NPU **DMA**（Direct Memory Access，直接内存访问）引擎在跨页搬运零散物理页时，硬件 MTT 缓存也会频繁换入换出，直接拉低有效带宽。
2. **首次触页缺页风暴与锁页耗时**：普通按需分配（Demand Paging）匿名映射在未合并大页的前提下，逐页首次写入 `1 GiB` 缓冲最多触发 `262,144` 次内核缺页中断（Page Fault）；后续向驱动或 RDMA 网卡做**锁页注册（Pin / Register Memory，将物理页固定在内存中禁止内核搬迁或换出）**时，内核须逐页锁定并建立散列地址表，初始化耗时呈数量级膨胀。
3. **后台回收与磁盘交换（Swap）抖动**：普通匿名页受内核内存回收线程（`kswapd`）扫描，一旦物理内存吃紧被换出到磁盘，下一次推理命中便会引发毫秒至秒级的磁盘 I/O 卡顿。

## 静态大页（HugeTLB）怎样工作？`2 MiB`、`1 GiB` 与观测口径

静态大页通过 Linux 内核专属的 **HugeTLB** 子系统绕开上述三道墙：**启动前提前预留连续物理页、页表项锐减 `512` 至 `262,144` 倍、且天生物理锁死永不进入 Swap**。在昇腾推理生产食谱中，静态大页存在三种典型配法，分别对应不同池化组件与硬件前提：

| 生产场景与组件 | 宿主机配置动作（需宿主机 `root` 权限） | 页粒度与容量算例 | 适用前提与故障征兆 |
|---|---|---|---|
| **超大外置 MemCache 池（如 GLM5.2 食谱）** | 预填充/解码每台宿主机启动 MemCache 前执行 `sysctl -w vm.nr_hugepages=200000` 并读回核验 | 默认 `Hugepagesize = 2048 kB`（`2 MiB`）时，$200,000 \times 2\text{ MiB} = 390.625\text{ GiB}$ | `vm.nr_hugepages` 操作内核默认大页尺寸；若物理内存已被碎片占满，实分页数会小于目标值，须读回确认等于 `200000` |
| **Yuanrong（远戎）Remote H2D** | `dscli` 开启 `--enable_huge_tlb true`，检查各 **NUMA**（Non-Uniform Memory Access，非一致性内存访问，见 [CPU 绑核](cpu-binding.md)）节点的 `2 MiB` 空闲大页 | 按 `/sys/devices/system/node/node*/hugepages/hugepages-2048kB/` 逐节点核对 `nr_hugepages` 与 `free_hugepages` | 走 RoCE 直传需网络链路可达；走片间高速互联 **HCCS**（Huawei Cache Coherence System，华为片间缓存一致性互联总线）时客户端须显式设 `DS_RH2D_LINK_TYPE=HCCS` |
| **950PR / 950DT 池化清理 vs `1 GiB` 预留** | 常规 Ascend Store 配方先将 NUMA `node0..3` 的 `1048576kB` 与 `2048kB` `nr_hugepages` 清零；仅当 MemCache DRAM 初始化卡住且内核报 `alloc_contig_range ... PFNs busy` 时改测预留 `1 GiB` 页 | 例如 `node0..7` 每节点预留 `32` 个 `1 GiB` 页：$8 \times 32 \times 1\text{ GiB} = 256\text{ GiB}$ | **严禁无脑照抄单一配方**：不需要 HugeTLB 的引擎若被残留静态大页占走数百 GiB，反而会挤爆普通主机内存；而需要连续大块却因碎片报 `PFNs busy` 时，启动早期按 NUMA 预留 `1 GiB` 页才能根治 |

### Mooncake / Ascend Store 的锁页内存注册三要素

在 [Mooncake 连接器](mooncake-connector.md) 与 [Ascend Store 缓存池](kv-pool.md) 的 `v0.30.0` 主基线中，`MooncakeBackend.register_buffer()` 按传输引擎配置走三条不同分支（注意区分 [Engram 主机卸载的内存注册机制](engram-conditional-memory.md#host-dram-卸载机内共享与-npu-并行组etp--edp)：Engram 同机共享表 `SharedUvaBuffer` 调用 **CANN**（Compute Architecture for Neural Networks，昇腾异构计算软件栈）接口 `aclrtHostRegisterV2` 锁定 **POSIX**（可移植操作系统接口）共享内存并映射 **UVA**（Unified Virtual Addressing，主机与设备统一虚拟编址），私有表 `HostUvaBuffer` 调用 `aclrtMallocHost`，跨机共享版本结合 **HIXL**（昇腾点对点高速传输库）走已注册锁页暂存缓冲，不经 Mooncake `TransferEngine`）：

- **全局传输引擎（默认 `global_te.register_buffer()`）**：底层调用 `TransferEngine.register_memory(ptr, size)` 完成硬件可直读的锁页注册，返回非零会直接抛出 `RuntimeError: Mooncake memory registration failed.`。
- **独立存储引擎（`store.register_buffer()`）**：返回非零仅打印错误日志而不抛异常。
- **Atlas A3 统一内存直传（开启 `ASCEND_ENABLE_USE_FABRIC_MEM` 且未开独立引擎）**：仅限 Atlas 800I/T A3 统一内存寻址直传，跳过此处显式注册。

代码默认 `protocol="ascend"`、`global_segment_size = 1 GiB`、`local_buffer_size = 1 GiB`（环境变量 `MOONCAKE_GLOBAL_SEGMENT_SIZE` 优先，部署配置要求显式设 `global_segment_size` 并按 **`1 GiB` 对齐**）。同时须区分两条 Worker 侧缓存注册路径对 **`2 MiB` 地址边界**的处理差异：

- **Ascend Store 缓存池（`pool_worker.py`）**：先合并共用底层 storage 的区间；混合缓存下经 `_align_kv_ptrs` 将区间起点向下按 `2 MiB` 对齐并重算覆盖长度后再送入后端。
- **普通 Mooncake P/D 连接器（`mooncake_connector.py`）**：在 `use_hybrid` 且无线性 Mamba 分组时，通过 `_get_registered_kv_tensor_buffers_hybrid` 严格校验张量起点，一旦未按 `2 MiB` 对齐直接抛出 `RuntimeError("Tensor start addr ... is not aligned to 2 MiB.")`，不会自动向下取整。

排查此类池化与 P/D 传输故障时，必须同时查异常与错误日志，把三件事分开核验：**池容量参数 `global_segment_size` 是否按 `1 GiB` 对齐、对应路径的 `2 MiB` 地址边界与锁页注册（`register_memory` + `memlock`）是否通过、以及外部池守护进程底层物理页究竟来自宿主机 HugeTLB 静态池还是普通页**。

### 为什么不能只看 `npu-smi info` 的 `Hugepages-Usage`？

不少运维人员执行 `npu-smi info` 时会看到表头的 `Hugepages-Usage(page)` 列（不同芯片与驱动版本的列项会有差异），误以为它就是宿主机静态大页池容量。实际上，**`npu-smi info` 展示的是设备与驱动视角的大页占用读数**；核验宿主机 Linux 静态大页池的总量、空闲页数与默认页大小，必须以宿主机的 `/proc/meminfo` 和 NUMA `sysfs` 为准：

```bash
# 1. 查看宿主机全局默认大页大小（Hugepagesize）与总页数/空闲页数/预留页数
grep -i huge /proc/meminfo

# 2. 按 NUMA 节点查看 2 MiB（2048kB）与 1 GiB（1048576kB）静态大页实时余量
cat /sys/devices/system/node/node*/hugepages/hugepages-2048kB/free_hugepages
cat /sys/devices/system/node/node*/hugepages/hugepages-1048576kB/free_hugepages
```

## 静态大页（HugeTLB）vs 透明大页（THP）：本质取舍在哪？

既然大页能大幅降低 TLB Miss，为什么不把所有内存都换成静态大页？因为 **HugeTLB 是“硬预留专用池”**——只要 `vm.nr_hugepages` 划走了 `390 GiB`，哪怕推理服务此刻一页没用，这 `390 GiB` 也无法借给 Python 进程、页面缓存或普通 `malloc` 使用；且应用程序必须通过 `mmap(MAP_HUGETLB)` 或 `hugetlbfs` 显式申请才能用上它。

**透明大页（Transparent HugePages，简称 THP）**走的是另一条路：应用代码无需改用特殊分配接口，内核在后台自动尝试把普通虚拟内存区间合并成 `2 MiB` 大页；物理连续空间不足时又可平滑退回 `4 KiB` 小页。但全局开启 `THP=always` 也有代价：主机运行日久产生碎片后，内核执行同步拼页整理（Direct Compaction）或后台 `khugepaged` 扫描搬迁页块，会在毫无征兆的时刻卡住业务线程，造成推理首字延迟 **TTFT**（Time To First Token，请求到达引擎到吐出首个生成词的耗时）与逐词延迟 **TPOT**（Time Per Output Token，平均每产出 1 个输出词的间隔）的长尾尖刺（如 P99 抖动）。

`vllm-ascend` 在 [DeepSeek-V4.1-Flash 的 Engram 主机共享表](engram-conditional-memory.md) 中给出了精准折中范式：同机多 Worker 通过 POSIX 共享内存建立 `SharedUvaBuffer` 后，先调 `_madvise_hugepage()` 执行 **`madvise(MADV_HUGEPAGE)`**，提示内核仅对该共享段优先启用共享内存 THP `2 MiB` 大页（宿主策略不支持时仅打 warning，不中断启动）；随后调用 **`aclrtHostRegisterV2`** 将其锁页固定，并通过 `aclrtHostGetDevicePointer` 映射进 NPU 的 UVA 地址空间（私有表 `HostUvaBuffer` 走 `aclrtMallocHost`）。

| 对比维度 | 静态大页（Static HugePages / HugeTLB） | 透明大页（THP / `MADV_HUGEPAGE`） |
|---|---|---|
| **物理内存分配时机** | 启动前由宿主机管理员显式预留，物理连续，未用部分普通进程不可借用 | 运行期由内核按需分配或后台合并，碎片严重时自动回退 `4 KiB` 页 |
| **Swap 与碎片整理抖动** | **永不进入 Swap，无后台拼页扫描**，时延确定性最高 | 可能被拆分换出；同步拼页与后台合并可能引入毫秒级毛刺 |
| **接入方式与昇腾典型场景** | 需组件显式支持（如 MemCache、`dscli --enable_huge_tlb true`） | 无需改分配器，按需对热点大表调 `madvise(MADV_HUGEPAGE)` + `aclrtHostRegisterV2`（如 Engram） |

## 多线程主机内存分配器：`ptmalloc` 锁争用 vs `TCMalloc` / `jemalloc` 与禁配红线

搞定了底层物理页，往上一层就是 Python 解释器、PyTorch C++ 运行时与分词/调度线程每秒高频调用的用户态 `malloc / free`。GNU C 库（`glibc`）默认自带的 **`ptmalloc`** 面向通用进程设计：多线程高频申请与释放不同尺寸的张量元数据、异步队列对象时，容易在全局或分区堆（Arena）互斥锁上发生争用，且小对象夹杂在长生命周期对象之间会阻止堆顶收缩，导致主机虚拟内存与物理驻留集 **RSS**（Resident Set Size，进程实际占用的物理内存）随压测时长持续虚胖。

为此，昇腾性能调优体系利用 Linux 动态链接器的 **`LD_PRELOAD`**（在加载程序时优先预载指定共享库的环境变量）机制，在不重编译 Python 和 `vllm` 的前提下，将用户态分配器替换为带**线程本地缓存（Thread-Local Cache）**的高并发分配器：

1. **`TCMalloc`（Thread-Caching Malloc，通用调优指南主推）**：为每个线程维护独立的小对象自由链表，绝大部分小块分配无需加锁；中大对象经中央空闲表按页跨度（Span）聚合管理，兼顾低时延与大对象吞吐。安装 `libgoogle-perftools4` 后，先用 `dpkg -L libgoogle-perftools4` 核对实际动态库 SONAME 路径（Debian/Ubuntu `aarch64` 运行库通常安装为 `libtcmalloc.so.4`，无后缀 `.so` 符号链接仅在安装 `-dev` 包后存在；路径写空会被加载器忽略），再通过 `export LD_PRELOAD="${LD_PRELOAD:+$LD_PRELOAD:}/usr/lib/aarch64-linux-gnu/libtcmalloc.so.4"` 注入，并用 `ldd "$(which python)"` 确认挂载生效。
2. **`jemalloc`（按模型食谱条件启用，严守硬件禁配红线！）**：按精细尺寸分级（Size Classes）与独立线程缓存压低碎片，在 `v0.30.0` 的 `DeepSeek-V4.1-Flash`（以及后续版本的 `DeepSeek-V4-Flash` 配方覆盖层）中当系统存在 `/usr/lib/aarch64-linux-gnu/libjemalloc.so.2` 时被前置注入。**但 `jemalloc` 绝非全机型通吃**：`Kimi-K3` 部署指南在 `v0.30.0` 即明确**禁止在 Atlas 800I A3 上预加载 `jemalloc`** 并要求 `unset LD_PRELOAD`，后续版本进一步明确 **Atlas 800I A3 与 950DT 均不支持在该场景预加载 `jemalloc`**（在 `aarch64` 64 KiB 页内核或特定 CANN 驱动内存钩子组合下易触发异常或退化）。跨卡型迁移脚本时务必遵守食谱约束或改用默认环境 / `TCMalloc`。

## 容器 `--shm-size`（`/dev/shm`）、`memlock` 与宿主机内核稳态四件套

线上排障另一类高发“主机内存报错”，是把容器共享内存、进程写时复制、锁页配额与内核调度参数混为一谈。在 vLLM 多进程架构中（详见[拆成几个进程的代价](engine-processes.md#拆成几个进程换来什么付出什么)与 [`fork` 写时复制 vs `spawn` 隔离](engine-processes.md#补丁和配置为什么要每个进程各做一遍)），`fork` 模式下子进程起初只靠**写时复制（COW，Copy-On-Write，父子进程共享只读页直到写入时才复制）**共享父进程匿名页，而多卡 `mp` 执行器的跨进程广播队列与同机共享缓冲则显式落入 `/dev/shm`。先用一张表把容器内外的两道配额彻底分清：

| 容器参数 | 控制哪块资源 | 设小了会出什么现象 | 典型生产推荐值 |
|---|---|---|---|
| **`--shm-size`** | 容器内 `/dev/shm`（基于内存的 `tmpfs` POSIX 共享内存文件系统）容量上限 | Docker 默认仅 **`64 MiB`**！多进程 Worker 广播元数据、共享预处理缓存或挂载 Engram 表时直接触发 `Bus error`（`SIGBUS`）、`No space left on device` 或共享内存创建失败 | 单卡最小 `1g`；常规多卡 TP/EP 设 `16g`；长上下文多机大池配方按需设 `64g` 至 `500g` |
| **`--ulimit memlock=-1:-1`** | 容器进程允许锁定在物理内存中（禁止换出）的字节上限 | 调用昇腾锁页分配或 RDMA 注册时额度耗尽，典型报错 **`aclrtMallocHostWithCfg error 207001`** 或 `Mooncake memory registration failed.` | 大规模 KV 卸载、跨机 RDMA 或长上下文部署建议在容器层放开 `memlock`（如 `-1:-1` 无限制） |

最后，在宿主机操作系统层（**必须在裸机或容器宿主机以 `root` 执行，普通容器内无权修改内核全局调度与电源状态**），官方调优指南给出了消除 CPU 抖动与跨节点访存毛刺的**宿主机内核稳态四件套**：

```bash
# 1. 锁定 CPU 频率调节器为 performance，禁止节能降频（ondemand/powersave）带来的唤醒延迟
echo performance | tee /sys/devices/system/cpu/cpu*/cpufreq/scaling_governor

# 2. 将交换倾向压到最低（0 或 1），防止大模型常驻内存页被换入磁盘引发秒级卡顿
sysctl -w vm.swappiness=0

# 3. 关闭内核自动 NUMA 平衡扫描（已启用 vLLM-Ascend 显式 CPU 绑核与 NUMA 亲和时必关，防后台页迁移打断算子下发）
sysctl -w kernel.numa_balancing=0

# 4. 检查并按内核版本调整调度器跨核迁移成本阈值（先读当前值再改！）
# 昇腾 Linux 5.10 / openEuler 调优指南示例为 sysctl -w kernel.sched_migration_cost_ns=50000；
# 注意上游 Linux 6.6+ 默认已为 500000 ns 且控制入口迁至 /sys/kernel/debug/sched/migration_cost_ns，切勿把 500000 盲目改小为 50000！
sysctl kernel.sched_migration_cost_ns 2>/dev/null || cat /sys/kernel/debug/sched/migration_cost_ns
```

## 常见误解

- **「配了 `sysctl -w vm.nr_hugepages=200000`，普通 `vllm serve` 的 Python 权重加载和 `/dev/shm` 就会自动变快」**：错。`vm.nr_hugepages` 预留的是内核专用 HugeTLB 静态池，只有显式启用 HugeTLB 的组件（如 MemCache、`dscli --enable_huge_tlb true`）才会从中取页；未开这些池化组件却白白锁死近 `390 GiB` 静态大页，反而会让普通进程因可用 RAM 枯竭被 **OOM**（Out Of Memory，内存溢出）强杀（`OOMKilled`）。
- **「`npu-smi info` 里看到 `Hugepages-Usage` 是 0，说明宿主机 `vm.nr_hugepages` 没配成功」**：错。`npu-smi info` 显示的是设备与驱动视角的大页计数（且表列随卡型和驱动变化），宿主机 Linux HugeTLB 池是否分配到位必须查 `/proc/meminfo` 的 `HugePages_Total / HugePages_Free` 与各 NUMA 节点的 `sysfs` 文件。
- **「加大了 `--shm-size=64g` 就等于放开了锁页内存，不会再报 `aclrtMallocHostWithCfg 207001`」**：错。`--shm-size` 只管 `/dev/shm` 文件系统大小，而 `aclrtMallocHost*` 受限于进程 `RLIMIT_MEMLOCK`（即 Docker `--ulimit memlock`）与物理可用内存，二者是完全独立的内核检查项。
- **「`jemalloc` 在所有昇腾机器上无脑加进 `LD_PRELOAD` 都能提速」**：错。`Kimi-K3` 官方食谱已明确禁止在 `Atlas 800I A3`（及后续版本明确包含 `950DT`）上预加载 `jemalloc` 并要求 `unset LD_PRELOAD`，跨代迁移启动脚本前须逐项核对分配器兼容性。

## 生产边界与防坑速查表

| 故障现象 / 生产踩坑 | 真实根因与边界条件（`v0.30.0` 主基线） | 首取证据与处置动作 |
|---|---|---|
| **容器报 `Bus error` 或 `No space left on device`** | Docker 默认 `--shm-size` 仅 `64 MiB`，被多进程广播队列或共享缓冲写满 | 查 `df -h /dev/shm`，单卡至少 `1g`、多卡常规 `16g`、大池按配方上调至 `64g–500g` |
| **报 `aclrtMallocHostWithCfg error 207001`** | 容器 `RLIMIT_MEMLOCK` 配额不足或物理可用内存耗尽，与 `--shm-size` 无关 | 查容器内 `ulimit -l`，启动容器加 `--ulimit memlock=-1:-1` 并留足宿主机非大页 RAM |
| **报 `Tensor start addr ... is not aligned to 2 MiB.` 或 `Mooncake memory registration failed.`** | 普通 Mooncake P/D 混合无 Mamba 路径严格校验 `2 MiB` 起点（不自动取整）；`global_te` 锁页注册返回非零直接抛错，独立 `store` 仅记 error 日志 | 同时检查异常栈与错误日志；核实 `global_segment_size` 按 `1 GiB` 对齐、`memlock` 放开与对应路径 `2 MiB` 边界 |
| **普通服务莫名 `OOMKilled` 但 `free` 显示已用极高** | 宿主机残留数百 GiB `vm.nr_hugepages` 静态大页，普通进程无法借用 | 查 `grep -i huge /proc/meminfo`；未用 HugeTLB 池化组件时将各 NUMA 节点 `nr_hugepages` 清零 |
| **MemCache 初始化卡死且 `dmesg` 刷 `PFNs busy`** | 宿主机运行日久内存碎片化，无法拼出连续物理大块 | 启动早期按 NUMA 节点预留 `1 GiB` 静态大页（`1048576kB/nr_hugepages`），并核对 `free_hugepages` |
| **在 Atlas A3 / 950DT 迁移脚本后启动异常或退化** | 沿用旧脚本在禁配机型上 `LD_PRELOAD` 注入 `libjemalloc.so.2` | 检查进程 `env` 与 `ldd "$(which python)"`，执行 `unset LD_PRELOAD` 或按通用调优改用 `TCMalloc` |

## 对照源码

### 怎么开

- **宿主机 HugeTLB 静态大页**：`GLM5.2` MemCache 食谱在 P/D 宿主机执行 `sysctl -w vm.nr_hugepages=200000` 并读回校验[S1]；远戎（Yuanrong）Remote H2D 通过 `dscli ... --enable_huge_tlb true` 启用并核对 `/proc/meminfo` 与各 NUMA 节点 `2048kB` 余量[S3]；`950PR/950DT` 标准 Ascend Store 默认先清空 `node0..3` 残留的 `1048576kB` 与 `2048kB` 大页[S2]。设备侧视图见 `npu-smi info` 的 `Hugepages-Usage(page)` 说明[S4]。
- **容器 `/dev/shm`、锁页额度与用户态分配器**：基础调优容器示例传 `--shm-size=1g`，`GLM5.2` 大池容器传 `500g`（Docker 资源约束语义见官方文档[S16]）。通用调优文档主推安装 `libgoogle-perftools4` 配置 `TCMalloc` 并用 `ldd "$(which python)"` 校验[S6]；`DeepSeek-V4.1-Flash` 在 `v0.30.0` 条件注入 `libjemalloc.so.2`，而 `Kimi-K3` 明确禁止 `Atlas 800I A3` 预加载 `jemalloc` 并要求 `unset LD_PRELOAD`[S9]。
- **宿主机内核稳态四件套与锁页注册入口**：宿主机 `root` 执行 `scaling_governor=performance`、`vm.swappiness=0`、`kernel.numa_balancing=0`，并按内核版本核查 `sched_migration_cost_ns`[S7]。代码侧由 `MooncakeBackend.register_buffer()` 与 `MooncakeStoreConfig`（默认 `1 GiB` 段大小）调用 `TransferEngine.register_memory()`[C11][C13]；混合缓存 `2 MiB` 边界在 Ascend Store 由 `pool_worker._align_kv_ptrs` 向下取整[C17]，在普通 Mooncake P/D 由 `_get_registered_kv_tensor_buffers_hybrid` 严格校验并抛错[C18]；Engram 共享表 `SharedUvaBuffer` 依次调用 `_madvise_hugepage(MADV_HUGEPAGE)`、`aclrtHostRegisterV2` 与 `aclrtHostGetDevicePointer`[C15]。

### 源码位置

- **池化大页、容器配额与内核调优文档（来源 1–10、16）**：`GLM5.2` 的 `vm.nr_hugepages=200000` 与 `--shm-size=500g` 见来源 1、10；`Ascend Store` 大页清零与远戎 `--enable_huge_tlb` 见来源 2、3；`npu-smi` 表列见来源 4；容器挂载、`TCMalloc` 与内核四件套见来源 5–7；`DeepSeek-V4.1-Flash` 与 `Kimi-K3` 的 `jemalloc` 启用/禁配边界见来源 8、9；Docker 容器内存与 `/dev/shm` 约束见来源 16。
- **锁页注册、2 MiB 对齐与 THP 提示代码锚点（来源 11–15、17–18）**：`MooncakeBackend.register_buffer`、`MooncakeStoreConfig` 与 `GlobalTE -> TransferEngine.register_memory` 见来源 11–13；`pool_worker._align_kv_ptrs` 与 `mooncake_connector._get_registered_kv_tensor_buffers_hybrid` 见来源 17–18；Engram `_madvise_hugepage` 与 `SharedUvaBuffer` 见来源 14–15。文中 `1 GiB` 页表项倍数与 `390.625 GiB / 256 GiB` 容量由页大小直接推算[D]；Mooncake 二进制内部选页细节不在本仓源码树内，须结合现场 `/proc/<pid>/smaps` 核验[I]。
