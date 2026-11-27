---
id: vllm-kv-block-allocation
title: KV 块分配：块从池里借出、共享、归还
type: concept
summary: >-
  启动时切好的 KV 块由 BlockPool 记账：请求需要新空间时从空闲队头借块（ref_cnt 0 → 1），前缀命中的满块通过 touch
  加计数共享；归还时带哈希的缓存块排回队尾保护前缀，无哈希或未开缓存的块插回队头优先重用。先以 Qwen3-8B（TP1、BF16，128 tok/块、18
  MiB/块）算清单组账，再拆解 5 个混合缓存组共用同池的借还与滑窗回收。
legacyAnchors:
  放到-glm-双机r1-从借块到还块: 混合缓存怎样一起借块、滑窗归还和收尾
aliases:
  - BlockPool
  - KVCacheManager
  - allocate_slots
  - get_new_blocks
  - free_blocks
  - touch
  - null_block
  - null block
  - free block queue
  - 块池
  - 块分配
  - 缓存块分配
  - 空闲块队列
  - 引用计数
  - ref_cnt
  - 块归还
  - 块驱逐
  - 抢占回收
  - FreeKVCacheBlockQueue
  - Hybrid KV Cache Groups
  - LRU 驱逐
chapters:
  - '11'
order: 10
sources:
  - 'vllm@0fc695fc:vllm/v1/core/block_pool.py#L130-L177'
  - 'vllm@0fc695fc:vllm/v1/core/block_pool.py#L333-L363'
  - 'vllm@0fc695fc:vllm/v1/core/block_pool.py#L365-L441'
  - 'vllm@0fc695fc:vllm/v1/core/kv_cache_coordinator.py#L88-L119'
  - 'vllm@0fc695fc:vllm/v1/core/kv_cache_manager.py#L196-L236'
  - 'vllm@0fc695fc:vllm/v1/core/kv_cache_manager.py#L368-L446'
  - 'vllm@0fc695fc:vllm/v1/core/single_type_kv_cache_manager.py#L101-L180'
  - 'vllm@0fc695fc:vllm/v1/core/single_type_kv_cache_manager.py#L259-L336'
  - 'vllm@0fc695fc:vllm/v1/core/single_type_kv_cache_manager.py#L363-L378'
  - 'vllm@0fc695fc:vllm/v1/core/single_type_kv_cache_manager.py#L448-L501'
  - 'vllm@0fc695fc:vllm/v1/core/single_type_kv_cache_manager.py#L751-L793'
  - 'vllm@0fc695fc:vllm/v1/core/single_type_kv_cache_manager.py#L1054-L1120'
  - 'vllm@0fc695fc:vllm/v1/core/single_type_kv_cache_manager.py#L1197-L1209'
  - 'vllm@0fc695fc:vllm/v1/core/sched/scheduler.py#L459-L509'
  - 'vllm@0fc695fc:vllm/v1/core/sched/scheduler.py#L753-L781'
  - 'vllm@0fc695fc:vllm/v1/core/sched/scheduler.py#L974-L995'
  - 'vllm@0fc695fc:vllm/config/model.py#L1851-L1857'
  - >-
    vllm-ascend@db701c1f:vllm_ascend/patch/platform/patch_mamba_manager.py#L18-L84
  - >-
    vllm-ascend@db701c1f:vllm_ascend/patch/platform/patch_kv_cache_utils.py#L357-L378
  - 'vllm@0fc695fc:vllm/v1/core/sched/scheduler.py#L926-L930'
  - 'vllm@0fc695fc:vllm/v1/kv_cache_interface.py#L877-L879'
  - 'vllm@568afb3a:vllm/v1/core/block_pool.py#L719-L740'
  - 'vllm@568afb3a:vllm/v1/core/single_type_kv_cache_manager.py#L753-L782'
  - 'vllm@84030bbe:vllm/v1/core/block_pool.py#L734-L758'
  - 'vllm@84030bbe:vllm/v1/core/single_type_kv_cache_manager.py#L817-L836'
  - 'vllm-ascend@db701c1f:vllm_ascend/utils.py#L1396-L1433'
  - 'vllm-ascend@db701c1f:vllm_ascend/worker/worker.py#L917-L925'
  - 'vllm@0fc695fc:vllm/v1/worker/gpu_model_runner.py#L1103-L1106'
  - 'vllm-ascend@db701c1f:vllm_ascend/models/glm5_next.py#L339-L341'
  - 'vllm-ascend@db701c1f:vllm_ascend/core/kv_cache_interface.py#L366-L369'
  - 'vllm@0fc695fc:vllm/v1/kv_cache_interface.py#L499-L508'
  - 'vllm@0fc695fc:vllm/v1/core/kv_cache_manager.py#L354-L368'
  - 'vllm@0fc695fc:vllm/v1/worker/gpu_worker.py#L586-L589'
  - 'vllm-ascend@2c59ff10:vllm_ascend/worker/worker.py#L931-L938'
  - 'vllm-ascend@2ed6cbba:vllm_ascend/worker/worker.py#L1025-L1032'
  - 'vllm-ascend@baa023ad:vllm_ascend/worker/worker.py#L1146-L1158'
  - >-
    raw:sha256-5880dc1d5cd47e1b03bbc8cfcc475c3f7a3a19d00400145d91c88cf91632eba6.md#L1-L1185
  - 'vllm@ced6857a:vllm/v1/core/block_pool.py#L770-L800'
  - 'vllm@ced6857a:vllm/v1/core/single_type_kv_cache_manager.py#L2219-L2250'
  - 'vllm@ced6857a:vllm/v1/core/kv_cache_coordinator.py#L375-L380'
  - 'vllm@0fc695fc:vllm/v1/core/sched/scheduler.py#L562-L613'
  - 'vllm-ascend@7d825229:vllm_ascend/worker/worker.py#L1205-L1221'
  - 'vllm-ascend@7d825229:vllm_ascend/patch/platform/patch_mamba_manager.py#L53-L90'
  - 'vllm@0fc695fc:vllm/v1/core/sched/scheduler.py#L998-L1019'
  - 'vllm@0fc695fc:vllm/v1/core/sched/scheduler.py#L1414-L1431'
  - 'vllm@0fc695fc:vllm/v1/core/sched/async_scheduler.py#L19-L67'
  - 'vllm@0fc695fc:vllm/v1/core/single_type_kv_cache_manager.py#L1121-L1132'
  - 'vllm@0fc695fc:vllm/v1/core/single_type_kv_cache_manager.py#L228-L258'
  - 'vllm@84030bbe:vllm/v1/core/single_type_kv_cache_manager.py#L1947-L2063'
  - 'vllm@ced6857a:vllm/v1/core/single_type_kv_cache_manager.py#L840-L885'
  - 'vllm@ced6857a:vllm/v1/core/single_type_kv_cache_manager.py#L1989-L2127'
  - 'vllm@0fc695fc:docs/design/hybrid_kv_cache_manager.md#L1-L245'
  - 'vllm@0fc695fc:docs/design/prefix_caching.md#L1-L236'
  - 'vllm@568afb3a:vllm/v1/core/single_type_kv_cache_manager.py#L775-L793'
  - 'vllm-ascend@2ed6cbba:vllm_ascend/patch/platform/patch_mamba_manager.py#L51-L84'
  - 'vllm-ascend@baa023ad:vllm_ascend/patch/platform/patch_mamba_manager.py#L53-L91'
  - 'vllm@0fc695fc:vllm/v1/core/kv_cache_manager.py#L330-L354'
  - 'vllm@0fc695fc:vllm/v1/core/sched/scheduler.py#L731-L739'
  - 'vllm@568afb3a:vllm/v1/core/single_type_kv_cache_manager.py#L1620-L1684'
  - 'vllm@ced6857a:vllm/v1/core/kv_cache_manager.py#L370-L410'
  - 'vllm-ascend@c09d3e20:vllm_ascend/patch/platform/patch_mamba_manager.py#L53-L91'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L1215-L1232'
  - 'vllm@ba15685a:vllm/v1/core/block_pool.py#L798-L835'
  - 'vllm@ba15685a:vllm/v1/core/kv_cache_coordinator.py#L390-L420'
  - 'vllm-ascend@8d6180e2:vllm_ascend/patch/platform/patch_mamba_manager.py#L48-L95'
  - 'vllm-ascend@8d6180e2:vllm_ascend/worker/worker.py#L1305-L1320'
  - 'vllm@ced6857a:vllm/config/model.py#L2132-L2142'
  - 'vllm@ced6857a:vllm/v1/core/kv_cache_manager.py#L499-L563'
  - 'vllm@ba15685a:vllm/v1/core/block_pool.py#L798-L840'
verified:
  - releases/v0.23.0
  - releases/v0.26.0rc
  - releases/v0.30.0
  - main
evidence: C
relations:
  - to: kv-cache-memory-profiling
    kind: builds-on
    note: 池子里一共有多少块，是启动时量显存切出来的；本页从「块已经切好」开始讲
  - to: kv-cache-spec
    kind: builds-on
    note: 5 个缓存组怎样编成、block_size 五种含义的唯一出处；本页按组借块，不讲组怎么编
  - to: block-table
    kind: builds-on
    note: 借到的块号写进块表，worker 按表把位置换算成槽位
  - to: paged-attention
    kind: builds-on
    note: 分页注意力把连续历史切成固定大小的显存块，是块池按整数块号借还的前提
  - to: prefix-caching
    kind: builds-on
    note: 前缀缓存通过内容哈希查表与 touch 加引用计数，让多条请求零拷贝共用满块
  - to: vllm-scheduler
    kind: builds-on
    note: 调度器怎样决定每步算多少 token；本页只讲它向池子要块这一步
contradicts: []
updated: '2026-11-10'
origin: gap
rawSources:
  - >-
    raw/sha256-5880dc1d5cd47e1b03bbc8cfcc475c3f7a3a19d00400145d91c88cf91632eba6.md
  - >-
    raw/sha256-b04517d824fad69abd6e4965f36d2e0b1aab52770fbc3c7fc17dda58cb3466c3.md
---

## 请求要存 KV 时，块从哪里来、用完去哪里？

**KV 块分配，是调度器替每条请求向公共块池借块、记账、还块的过程。** 这里的 KV 块（KV block）是启动时从缓存显存里切好的固定存储单元，每块带一个整数块号：普通注意力按 token（词元编号）位置存历史键值，一块装固定个数位置；线性递推状态等规格则按请求定额留块。池子由 vLLM 的 **BlockPool**（块池对象）管理，借还依赖两笔账：

- **空闲块队列**（`FreeKVCacheBlockQueue`）：当前没有请求持有的块排成双向队列，新借块总是从队头取。
- **引用计数**（`ref_cnt`）：每块记下当前有几条请求在用它。借出时从 `0` 变 `1`；多条请求共享同一块时大于 `1`；一条请求释放就减 `1`，减到 `0` 的普通块才重回空闲队列。

有一块例外：`0` 号块在建池时就被摘出来充当「这里没有块」的空占位（`null_block`），**不进空闲队列、不用于普通请求借块**，归还时也会过滤跳过。

这一步发生在引擎每轮调度的借块环节（标准调度四关见 [Scheduler](vllm-scheduler.md#调度器怎样排一步还差几个--截断--借块--记账)，异构 15 块实例见[请求主线第 2 站](one-request.md#第-2-站-调度4-个-token-的预算和-15-个块号)）。按需借能把空闲容量留给别的请求，代价是尾块未写满的空位，以及池子不够时的等待或抢占。

```wiki-diagram
file: block-allocation
```

从图里能读出三条规则：

1. **借，只动队列和计数。** 从队头取出块号，计数 `0 → 1`；分配器自己不碰设备显存。
2. **共享，只加计数。** B 的开头和 A 相同，直接指向 A 已写满并登记过哈希的块 1，数据零拷贝，块 1 的计数加到 `2`。图按常规整块前缀命中绘制，B 后半段不同仍须自借块 3；部分尾块登记条件见后文。
3. **还，减计数并按是否带缓存哈希分头入队。** 计数减到 `0` 的普通块回空闲队列：在 `v0.30.0` / `main`（及 `v0.26.0rc`）中，**已登记内容哈希的缓存块排回队尾**（留到最后再驱逐），**无哈希或关闭前缀缓存的块插回队头**（下次优先重用）。块内物理数据原样留在显存，直到被队头取走写入新内容才覆盖。

**分配器手里只有整数，不碰显存。** 三个关联问题各有专页：
- 块号怎样由计算设备上的 Worker 按块表（[block table](block-table.md)）换算成写入槽位；
- 池子一共切出多少块、每块占多少字节，见[启动时量显存](kv-cache-memory-profiling.md)（历史双机口径见[部署页](glm-5-3-flash-two-node.md#剩下的显存变成多少-kv-cache)）；
- 「一块装几个 token」在不同代码层的五种含义，统一见 [KV cache 规格](kv-cache-spec.md#block_size-到底指哪一个五种含义)。

## 为什么按块借、还要记引用计数？代价在哪？

**按块借，是为了让一条请求按当前需要占空间。** 请求开始时不知道会生成多长。如果按最大长度给每条请求预留整段显存，大多数请求用不完，别的请求也拿不到；按块借时，先拿够已算历史、本步新算和必要预留的位置，覆盖范围跨过块边界才补借，其余的块留给别人。

把上图第二步算一遍：池子有 7 块可借，A 持有两块，B 也持有两块，其中块 1 共享。引用次数与实际占住的块数并不相同：

$$N_{\text{ref}} = 2 + 2 = 4, \qquad N_{\text{used}} = 2 + 2 - 1 = 3\text{ 块}, \qquad N_{\text{free}} = 7 - 3 = 4\text{ 块}$$

| 两条请求共用 1 块（示意：总池 7 块可借） | 算式 | 结果 |
| --- | --- | --- |
| 两条请求持有的引用总次数 | $2 + 2$ | **4 次** |
| 实际占住的不同物理块数 | $2 + 2 - 1$ | **3 块**（块 1 共享，只占 1 份空间） |
| 池中还可借出的空闲块数 | $7 - 3$ | **4 块** |

**引用计数是为了共享。** 打开 prefix caching（前缀缓存：几条请求开头相同时，复用已经算好的 KV）以后，几条请求可以指着同一块。这时一块能不能回收，不能看「某条请求结束了没有」，而要看「还有几条请求在用」，这就是计数的用处。没有共享时，计数只在 0 和 1 之间跳。

普通块的缓存命中省去重算，却仍可能占用空闲容量，两种引用状态见[共享、登记与驱逐](#引用计数什么时候大于-1共享登记与驱逐)。

代价有三处：

- **尾块没写满的部分，不能另借给无关请求。** 借出的整块占着容量；块越大，借块的次数越少，但尾部空位也可能越多。后面的GLM短请求算例会把这笔开销具体算出来。
- **按需借，中途会有借不到的时候。** 按完整运行峰值预留，能避免单因KV增长超出预留而缺块；它不保证其他资源或执行都成功。按需借时，几条长请求一起增长可能用光池子，需要等待或抢占，见[后文](#池子不够时宁可抢占也不借一半)。
- **每步都要记账。** 调度器每一步都为每条要继续算的请求问一次「还差几块」。这件事在CPU上做，本身不下发NPU算子，但会占用CPU时间，慢了也会拖延下一批计算。

分配和相邻几页的分工：

| 想知道 | 去哪一页 |
|---|---|
| 一个 token 要存哪些状态、为什么要存 | [KV cache](kv-cache.md) |
| 启动时能切出多少块、每块多少字节 | [KV cache 显存预算](kv-cache-memory-profiling.md) |
| 块里装哪几层、分几组、块大小指哪个数；怎样把 KV 存得更小 | [KV cache 规格](kv-cache-spec.md)、[缓存量化](kv-cache-quantization.md) |
| 块号怎样换算成槽位 | [block table](block-table.md) |

本页只管块切好以后的借、共享、还和驱逐。

## 引用计数什么时候大于 1：共享、登记与驱逐

**开启自动前缀缓存（APC，即 prefix caching）后，多条开头相同的请求可以通过哈希查表共用同一物理块。** 早期 `v0.23.0` 普通路径只登记写满的整块；`v0.26.0rc` 起当物理块长大于前缀哈希块长时支持登记最后一个有效哈希边界，并把生成式混合模型（generative hybrid）纳入默认支持前缀缓存的范围（详见 [prefix caching](prefix-caching.md)）。

下面这张图把 `FreeKVCacheBlockQueue` 双向链表里「无哈希块前插优先重用、带哈希块后插按 LRU（最近最少使用）顺序延后驱逐」的策略、`null_block` 隔离、`touch()` 命中记账以及 `v0.30.0` / `main` 跨池归还串在一起：

```wiki-diagram
file: vllm-kv-block-allocation-fig-lru-queue
```

拆开来看，前缀共享与驱逐依赖五条精细规则：

- **整块登记、部分尾块边界与 Mamba 检查点。** 分配器按块内 token、前序链哈希与附加标识算出块哈希（`block_hash`）登记进表。常规「缓存块长 = 哈希块长」时，只有写满的完整块才登记；在 `v0.30.0` / `main` 中，若缓存块长大于哈希粒度，`_cache_partial_tail_block` **只登记提示词（prompt）的最后一个完整哈希边界**（须已计算完毕、严格落在物理块内部且对应块存在，块内中间哈希边界会跳过）。混合模型的 Mamba `align` 模式则另行维护对齐边界检查点与 `retention=0` 约束。
- **命中时只加计数，但命中块不重算、未命中部分仍要算。** 新请求到来时，调度器查表找出开头命中的块，通过 `touch` 把 `ref_cnt` 加 `1`，**仅这部分命中的块免于重算**。若某命中块原本 `ref_cnt == 0`（正躺在空闲队列里），`touch` 会先把它从空闲队列摘出，因此这类命中块同样消耗本次可借空闲容量。
- **最后一个 token 必须重算。** 就算整段 prompt 都命中，也要留最后一个 token 重新算，用它的前向输出去采样首个新 token。已算位置数又要求对齐块边界，因此当 prompt 恰好填满整数块时，为了重算末尾 1 个 token，最后一整块都要重算。
- **还块保留哈希，且 `null_block` 不进空闲队列。** 带哈希的普通块在 `ref_cnt` 归 `0` 后回到空闲队尾，哈希登记仍在；在它滑到队头被新请求取走并抹掉旧登记（即 LRU 驱逐）之前，后来的请求仍能命中捡回它。`null_block` 不进入空闲队列，释放时也会过滤跳过（早期 `v0.23.0` 先减计数再按 `is_null` 过滤，`main` 直接在循环开头跳过 `is_null`），池中总块数不能直接等同于可借容量。
- **单请求块表倒序扫描，两类块分头回队。** 释放一条请求时，先按该请求块表的倒序（从末尾块到首块）送入 `free_blocks`：在 `v0.30.0` / `main`（及 `v0.26.0rc`）中，**带哈希的缓存块追加到队尾**（末尾块先入队尾、离队头更近，开头前缀块最后入队尾、留得最久）；**无哈希的尾块或关闭缓存时的全部块则前插到队头**，供下次分配立刻复用（早期 `v0.23.0` 基础 `free_blocks` 默认后插，仅滑窗管理器单独前插未登记块）。

**历史混合算例与新版默认的区别**：在早期 `v0.23.0` 与历史 GLM 专用镜像（`db701c1f`）中，`is_prefix_caching_supported` 对混合模型返回 `False`（后文 GLM 双机算例据此默认关闭前缀缓存，引用计数只在 `0` 和 `1` 之间切换）；而从 `v0.26.0rc` 起，上游已将生成式混合模型改为默认支持前缀缓存。

## 标准主干走读：Qwen3-8B 单池单组的借块、共享与归还

在 `v0.30.0` 标准主基线下，以单卡 **`TP=1`、`BF16` 精度、未配外部 KV connector** 的 **Qwen3-8B** 为例：全 36 层同属一个 `FullAttentionSpec`（全注意力规格，8 个 KV 头、头维 128，`block_size = 128`），每块容量为 $128 \times 2 \times 8 \times 128 \times 2 \times 36\text{ B} = 18\text{ MiB}$（若开多卡 TP，每卡本地 KV 头数按 TP 切分，单卡每块字节数相应除 TP）。整个引擎只维护一个 `BlockPool`、一笔块数账：

```wiki-diagram
file: block-allocation-flow-qwen3
```

1. **前缀共享（`get_computed_blocks` + `touch`）**：`waiting` 新请求进调度时，按每 128 token 一块查前缀哈希。**命中的完整块**调用 `touch` 把 `ref_cnt` 加 `1`（原为 `0` 则先移出空闲队列），这部分命中的块免于重算。
2. **单组借块（`allocate_slots` → `get_new_blocks`）**：只需对单一缓存组计算缺口块数（例如 300 token 提示词共需 $\lceil 300 \div 128 \rceil = 3$ 块，命中前 2 块则只需新借第 3 块并重算后 44 个 token）。空闲池够用就从队头弹出新块（`ref_cnt: 0 → 1`）；不够则一块都不借——无延迟释放阻塞且默认先来先服务（`fcfs`）时，`running` 请求抢占队尾，`waiting` 请求留待下一步。
3. **倒序扫描、分头归还（`free` → `free_blocks`）**：请求结束或被抢占时，单组块表按倒序逐块把 `ref_cnt` 减 `1`（跳过 `null_block`）。归 `0` 时，已登记哈希的满块排回队尾保留复用机会，尚未登记哈希的未满尾块插回队头优先重用，显存里的物理数值均不擦除。

| 阶段动作（Qwen3-8B，TP=1、BF16、无 connector） | 核心函数 | 池与计数变化 |
|---|---|---|
| 前缀命中共享 | `touch` | 命中块 `ref_cnt + 1`，原为 0 则移出空闲队列 |
| 借出新块 | `allocate_slots` / `get_new_blocks` | 队头弹出，`ref_cnt: 0 → 1` |
| 收尾或抢占还块 | `free` / `free_blocks` | 倒序 `ref_cnt - 1`；归 0 时带哈希块回队尾、无哈希尾块插队头 |

当模型拥有不同层布局（如注意力加滑窗注意力，或注意力混装线性递推状态）而编成多个缓存组时，便会从「单组一笔账」扩展为多缓存组共用同池的跨组分配（分组条件见 [KV cache 规格](kv-cache-spec.md)）。

## 混合缓存怎样一起借块、滑窗归还和收尾

当模型混装全量稀疏历史、定长线性递推状态与短滑窗尾状态时，多个缓存组会从同一个 `BlockPool` 协同借还。以双机 16 卡混合架构（2 台 Atlas 800 A2、每台 8 卡，TP8 / DP2 / EP16、W8A8，完整[部署前提](glm-5-3-flash-two-node.md#部署前提)）为例：R1 为 4 个 token 提示词的教学设定请求（真实请求套 chat 模板后的长度另算，见[一条请求](one-request.md#示例请求-r1-与官方双机部署)）。下图是它在第 2 站和第 7 站经过的 5 组分配路径：

```wiki-diagram
file: block-allocation-flow
```

### 池子在哪：每个 DP 组一个，5 个缓存组共用

**R1 的块由 DP0 的引擎进程借给它。** 两台机器对应两个 DP 组，各跑一个 EngineCore（CPU 侧调度进程），各有独立的调度器与 `BlockPool`。R1 被分到 DP0，只从 node0 的池子借块；DP1 的池子与它互不相干。

**在这个历史双机部署中，一个 EngineCore 只建一个池子，由 5 个缓存组共用（Hybrid KV Cache Groups，混合缓存组）。** 缓存组是指共用同一套块号规则、管理策略兼容的一批模型层，不要求各层单页字节完全一致。与纯注意力模型只用 `AttentionSpec`（按序列长度线性增块）不同，该模型同时混装多头潜在注意力（MLA）与线性递推状态 `MambaSpec`（按请求定额留块），编成 5 组：1 个 full 组（12 层 MLA 压缩历史与 indexer 索引键 K）、3 个 KDA 组、1 个 indexer 尾状态组（分组细节见 [KV cache 规格](kv-cache-spec.md)）。每组由各自管理器算缺口，但都从同一条空闲队列取号；同一时刻一个块号只属于一个组。注意这里管理的都是语言主干的注意力与递推状态块；多模态图像/视频的视觉编码器（ViT）输出向量由独立的 `EncoderCacheManager` 按媒体项管理，不从 `BlockPool` 借块（见[多模态视觉编码与特征缓存](multimodal-encoder-cache.md)）。

这里的 KDA 是线性注意力，为每条请求保留固定大小的递推状态。indexer 是筛选历史位置的索引器，每 4 个位置压成一条索引键 K，未凑满 4 个的位置暂存在尾状态里。前者按请求定额留块，后者既有随历史增长的索引键、又有持续滑动替换的尾状态，因此借还规则不同。

**一个块号在 8 张卡上使用相同编号，各卡显存独立。** TP8 的 8 张卡各自保存本地 KV 显存。调度器借一次块号发给 8 个 worker，各卡在本地显存里定位对应页；因此池子总块数取 8 张卡里的最小值，见[各卡取最小](kv-cache-memory-profiling.md#切成块各卡取最小块数不等于并发数)。

### 按最大长度预留，还是按需借块

每个 DP 组的池子按 3,855 块算（[部署页示例口径](glm-5-3-flash-two-node.md#两种块数各在什么时候用)），full 组每块覆盖 640 个位置。完整投机 decode 步中，历史之外还需 KDA 12 块与尾状态 3–4 块。下面扣除 1 个永久保留的 `null_block`，以较保守的 16 块状态作容量对比：

$$B_{\text{req,max}} = \lceil 133{,}120 \div 640 \rceil + 12 + 4 = 208 + 16 = 224\text{ 块}, \qquad \bar{L}_{32} = \frac{(3{,}855 - 1 - 32 \times 16) \times 640}{32} = 66{,}840\text{ token}$$

| 容量安排方式（总池 3,855 块，扣 1 个 null block） | 算式 | 容量结果 |
| --- | --- | --- |
| 按单条完整 decode 步上界静态预留 | $\lfloor 3{,}854 \div 224 \rfloor$ | **17 条** |
| 按需借块（32 条先留状态 512 块，余 3,342 块给历史） | $3{,}342 \times 640 \div 32$ | 按池理论均摊 **66,840 token / 条** |

**边界与口径说明**：上表的 **`66,840` 只是把剩余 3,342 块连续平摊给 32 条请求的池级均值**——实际借块时每条请求的 full 组仍须按 `640` 个位置独立向上取整（且 `waiting` 准入还要核算尾状态临时块），因此即使 32 条请求的平均长度低于 `66,840`，仍要逐请求核对向上取整后的总块数才能确定是否放得下。同时，`224` 是完整 decode 步下历史与状态组合的静态上界，并非请求全程峰值——长 prefill 单步的尾状态临时块可以远超 4 块；它也不是满长度最后一步的固定占用：位置封顶 `133,120` 后，尾状态可只剩 2 块，得到 $208 + 12 + 2 = 222$ 块（见 [KV cache 满长度算例](kv-cache.md)）。`17 条` 仅用于此处静态对比，不能直接等同于线上并发或吞吐。

### 第一步：7 个位置，5 个组一起借，得到 15 块

调度器挑中 R1 后先查前缀命中。因前缀缓存关闭，直接返回未命中，4 个 token 全部需要计算。

接着向池子要块。除了本步要算的 4 个输入 token，MTP（多 token 预测，先草拟 3 个候选再一并验证）还要求借块阶段提前预留 3 个 `lookahead` 候选槽位，总计按 7 个位置核算块数——注意调度器在这里只预留块内槽位，实际把提示词与候选写入显存发生在后续 Worker 执行前向与草稿验证阶段。

5 个组各自算出缺口块数后合并求和，再与空闲块数比较一次：够则一次全部借出，不够则一块都不借，**不会出现只借一半的状态**。不过要注意执行顺序：若开启完整序列预检（`full_sequence_must_fit=True`，如 `waiting` 首步），预检在 `remove_skipped_blocks` 之前就可直接失败返回；只有通过这道前置门（或不带完整预检的 `running` 步）进入 `remove_skipped_blocks` 后，才会先归还窗口外不再访问的旧块（`v0.30.0+` 还会扣去在途未完步的 `num_in_flight_tokens` 保护活跃注意力窗口），即使随后因本步缺块未能调度，这部分提前归还也已完成（full 组历史全程保留，不会提前还）。

R1 首步借到 **15 块**：full 组 1 块、3 个 KDA 组共 12 块、尾状态组 2 块（逐组算式见[一条请求第 2 站](one-request.md#第-2-站-调度4-个-token-的预算和-15-个块号)）。这 15 个块号从队头取出，计数全部从 0 变 1，按组打包发给 worker 写入各自 [block table](block-table.md)。尾块空位在此十分显著：full 组首步仅用 7 格，仍须占住整块 640 格的页，余下空位无法借给无关请求。

### decode 每一步：full 组和 KDA 组多数步不借，尾状态组边借边还

先看完整验证 3 个候选、且未被本步预算或长度上限截短的 decode 步：R1 要算 $1 + 3 = 4$ 个 token（上步确认 1 个 + MTP 候选 3 个），并再预留 3 个位置。若候选不足、受预算截短或逼近模型长度上限，则按实际新算数与封顶位置计算。调度器每步询问一次缺口，三类组行为不同：

- **full 组**：已有块覆盖「已算 + 本步新算 + 预留」就不借；只有总位置跨过 640 边界才补借，不必等实际历史写满。
- **KDA 组**：每组固定 4 块，不随序列长度变化，后续一步都不再借。
- **尾状态组**：完整步持续推进时，每前进 4 个位置先还 1 块窗口外旧块、再借 1 块新块，稳定持有 3 或 4 块。MTP 每步确认 1–4 个位置：候选全接受时每步借还各 1 块，全拒绝时每 4 步借还一次（起步过渡与截短步另按实际位置算）。
- **被拒候选不退块**：候选未通过验证时，为其多借的位置不退回，留给下一步继续用。

按完整步推算，R1 每 1–4 步从池子借 1 块尾状态，只有 full 组与 KDA 组才多数步不借。假设 R1 生成 200 个 token 且末步仍为完整 4 位置验证：末步开始时已算 199–202 个位置，加上本步 4 个与预留 3 个最多 209 个，始终落在 full 组第 1 块内。全过程 full 组只借 1 次；尾状态组累计借过 52–53 个块号，其中 49 块中途已还（见[一条请求第 7 站](one-request.md#第-7-站-返回与收尾)）。该计数属于声明条件下的静态推导，不替代截短步或异步在途状态的逐步记录。

### 结束：16–17 块一次还清

引擎判定 R1 结束后，调度器一次性释放所有组：每组按倒序将块交回 `BlockPool`，计数从 1 减回 0 并全部回队。按上述最后完整步计算，R1 持有 full 组 1 块、KDA 组 12 块、尾状态组 3 或 4 块，共还回 **16 或 17 块**（取决于末步起点与实际步长）。块内数据不擦除：GLM 固定镜像采用 MTP 与 V1 runner，借出和归还均不做清零（详见[开销和什么时候别开](#开销和什么时候别开)）。

由于前缀缓存关闭，这些块未曾登记内容哈希，排回队列哪一头只影响下次分配的编号顺序，不影响任何复用。R1 的请求 ID 随下一次调度结果下发给 node0 的 8 个 worker，各 worker 据此清理本地记录与块表对应行（引擎、前端与 worker 三处清理时机见[请求收尾](request-teardown.md#落到-glm-双机r1-结束时三处各还了什么)）。

## KDA 组和尾状态组：借法和普通注意力不同

普通注意力（`full` 组）按需覆盖位置：历史、本步与预留每跨过 640 边界才多借 1 块，请求结束才还。GLM 另外两类状态的借还逻辑完全不同——下图把 5 个异构缓存组的块表快照、`c=200` 与 `c=202` 的 4 格跨块对照，以及 6,000 token 预填充脉冲收在同一张视图里：

```wiki-diagram
file: vllm-kv-block-fig-glm-hetero-snapshot
```

**KDA 组：一条请求一页，第一步借齐，准入多报 +3 却不真借。** KDA（Kimi Delta Attention）每层只为每条请求保留定长递推状态。vLLM 将其块长设为最大长度 `133,120`，于是当前状态固定占 1 块，MTP 3 个候选各留 1 块——每组 4 块、三组共 12 块，首步一次借齐直到结束才还（短请求首步 15 块里有 12 块花在这里，见[部署页](glm-5-3-flash-two-node.md#为什么短请求也占-15-个块)）。它能与 MLA 共用同套块号，是因为逻辑块 640 本就按「一页 MLA 装得下一份 KDA 状态」倒推而来（见[为什么一个逻辑块是 640 个 token](glm-5-3-flash-two-node.md#为什么一个逻辑块是-640-个-token)）。

- **昇腾准入多报与版本修复边界**：在 `db701c1f` 及 `v0.23.0`–`v0.30.0` 中，昇腾替换的 `AscendMambaManager` 用「`total_computed_tokens > len(new_computed_blocks) * block_size` 且本步有新 token」判定是否存在同步外部 KV 加载。运行中请求的 `new_computed_blocks` 为空列表，因此即便关闭前缀缓存且外部 KV 为 `0`，已算位置大于 `0` 时每个 KDA 组仍会多报 **+1** 块（三组共 **+3** 块计入总量比较，实际 `allocate_new_blocks` 仍借 `0` 块），使抢占约提前 3 块触发。到了 `main` 分支，`AscendMambaManager` 优先采用 `num_local_computed_tokens` 度量本地已算进度，本地进度为正、外部 KV 为 `0` 的运行请求不再虚报 `+1`。

**尾状态组：通过前置门后运行中即还窗外旧块，旧槽位换成 `null_block`。** indexer 每 4 个 token 压成一条索引键，未满 4 个暂存在尾状态组（压缩见 [KV cache 规格](kv-cache-spec.md)）。这一组按滑动窗口管理（窗口 = 块 = 4）。在通过 `full_sequence_must_fit` 前置门后，`remove_skipped_blocks` 先把整块落在安全边界（`v0.30.0+` 扣除 `num_in_flight_tokens`）窗口外的旧块归还，并在请求块表里把该槽位换成 `null_block`（`0` 号占位，不代表仍持有原块）；因未登记哈希，归还后直接插回空闲队头供后续分配复用。

**尾状态块数取决于 `c mod 4`，完整 decode 步常见 3 或 4 块。** 设已算 $c$ 个位置、本步新算 $n$ 个；窗口保留最后 4 位，前面 $c - 3$ 位凑满的整块先还掉，再补齐到「$c + n + 3$」（不超过最大长度）。在未触及长度上限且块表需求未缩短时，持有块数为：

$$B_{\text{tail}}(c, n) = \left\lceil \frac{c + n + 3}{4} \right\rceil - \left\lfloor \frac{\max(0,\; c - 3)}{4} \right\rfloor$$

| 步形状场景（未封顶、需求未缩短） | 补到块数 $-$ 窗口外已还块数 | 本步持有尾状态块数 |
| --- | --- | --- |
| R1 第一步（$c = 0, n = 4$） | $\lceil 7 \div 4 \rceil - 0 = 2 - 0$ | **2 块** |
| decode（$c = 200 \equiv 0 \pmod 4,\; n = 4$） | $\lceil 207 \div 4 \rceil - \lfloor 197 \div 4 \rfloor = 52 - 49$ | **3 块** |
| decode（$c = 202 \equiv 2 \pmod 4,\; n = 4$） | $\lceil 209 \div 4 \rceil - \lfloor 199 \div 4 \rfloor = 53 - 49$ | **4 块** |
| 一步 prefill 6,000 token（$c = 0, n = 6000$） | $\lceil 6{,}003 \div 4 \rceil - 0$ | **1,501 块** |

如上图②网格所示，$n=4$ 时需盖住「窗口 3 位 + 本步 4 位 + 预留 3 位」共 10 个连续位置：$c \bmod 4 \in \{0, 1, 3\}$ 时跨 **3 块**，$c \bmod 4 = 2$（起点落在块内第 4 格）时挤出第 4 块边界、跨 **4 块**。较短步、逼近长度上限或异步调度下（调度先推已算、输出按拒收数回退，多借尾块不因需求变小立刻退回），须合看列表长度、已换 `null` 数与新增块重算。

**长 prompt 的 prefill 是瞬时脉冲。** 如上图③，6,000 token 提示词一步算完时，尾状态组当步临时借走 **`1,501` 块**（占 3,855 块池近四成）。进入下一完整 decode 步（$c=6000, n=4$），先归还窗外 $\lfloor 5997 / 4 \rfloor = \mathbf{1{,}499}$ 块、再新借 **1 块**（列表扩至 `1,502` 项），稳态落回 **3 块**（净释放 `1,498` 块）。满载 8,192 token chunk 时，这一组单步要借两千多块。

## 池子不够时：宁可抢占，也不借一半

**「不够」是一次整体判断。** 各缓存组还差的块数（加上外部 KV 异步传输实际启用时要求的额外预留块）合起来大于空闲块数，就判定借不到，一块都不借。接下来怎么办，取决于这条请求在调度器的哪个队列：running 放已经在跑的请求，waiting 放还没排进来、或被抢占退回来的请求。

- **running 里的请求借不到**：在无外部 connector 延迟释放阻塞时，默认先来先服务（`fcfs`）策略从 `running` 队尾取出最晚进场的一条抢占（`priority` 策略则挑优先级最低、到达最晚者）。它所有组的块全部还回池子，已算位置清零、候选清空、抢占次数加 1，退回 `waiting` 队首；然后再试一次。若被抢占的正是当前条，`running` 扫描随即结束。
- **waiting 里的新请求借不到**：不抢占任何人，本步停止接纳新请求，下一步再试。
- **这一步只要发生过抢占**，也不再接纳任何新请求。

所以池子里的块不会被两条请求同时写，也不会有请求拿着半套块进入前向。

**在历史双机无前缀缓存部署里，被抢占一次代价很高。** decode 期间每条请求常驻 `15–16` 块状态，full 组每 `640` 个位置占 1 块。按 `3,855` 块（扣 `1` 个 `null_block` 后 `3,854` 块可借）的算例，当 DP0 的 32 条请求推进到平均约 `67,000` 个位置附近时（若 32 条各占 120 块还余 14 块，一旦增至各占 121 块便超出可借池 18 块；精确触发点取决于各请求尾状态余数与本步调度位置，整批推导见[多条请求的 KV 块一节](concurrent-requests.md#kv-块一组的请求共用一个池子不够时最后进来的让位)），块池耗尽开始抢占。贵在三处：

1. **前缀缓存关着**，还回去的 `120–121` 块（每卡约 `956–964 MiB`）没有哈希登记，约 `67,000` 个位置要分多步从头重算。
2. **KDA 状态跟着丢**：抢占对所有组一视同仁，`12` 块 KDA 递推状态一并释放，34 层状态只能把整段重新扫一遍重建。
3. **重新准入预检远大于单次归还量**：退回 `waiting` 队首后，开启完整序列预检时需同时容纳 `full 105 + KDA 12 + 尾状态准入上限 2,050 = 2,167` 块（约 `2,170` 块），而首轮重算分块若打满 `8,192` 预算同样要临时借两千多块尾状态（若当轮剩余预算较小则按当轮新算位置重算本步借块）。单条抢占只腾出约 `120` 块，因此它和后续 `waiting` 请求要等池子空出足够容量才能重进。

## 常见误解

- **「每生成一个token都要借一次块。」** 看组与步形状。R1生成200个token仍在full组第一块里，KDA第一步借齐后不再借；昇腾KDA求和每组多报1块却不真借，见[KDA组一节](#kda-组和尾状态组借法和普通注意力不同)。尾状态则边借边还，完整验证步的具体演算见上文。
- **「池子每条请求一份」或「整台机器只有一个池子」。** 每个 DP 组的引擎进程一个池子，组内所有请求、所有 5 个缓存组共用；两台机器各一个。
- **「还块就是把数据清掉。」** 还块只改计数和排队位置。开着 prefix caching 时，数据仍在是归还后还能命中的前提。借出是否另有清零步骤要看平台和 runner：固定上游 GPU 混合路径会准备清零器；旧 Ascend 的 V1 路径要求 eagle3 且投机数大于 1，GLM 用 MTP，借出不做此清零。`v0.30.0` 与 `main` 的 V2 入口见版本表。
- **「计数到 0 的块就不能再被命中了。」** 开着 prefix caching 时，计数为 0 但登记还在的块，被队头取走之前仍可命中；命中时先从队列里摘出来，再加计数。

- **「借不到块会报错。」** 正常路径上分配器只回答「借不到」，由调度器抢占或让新请求等；抢占也不报错，只在请求上记一次抢占次数。
- **「块大小是分配器选的，可以随手调。」** 分配器只按各组给定的块大小算块数。GLM 双机上，逻辑块大小由昇腾补丁先写成 640，平台随后跳过「改回 128」的那段逻辑；来龙去脉见 [KV cache 规格](kv-cache-spec.md#block_size-到底指哪一个五种含义)。
- **「只有 4 个 token 的请求只占 1 块。」** 在 GLM 上它至少占 15 块，其中 12 块是 KDA 状态，与长度无关。

## 对照源码

### 怎么开

分配没有开关，每一步都在跑。和它有关、能调的是下面几项，都不在分配器里决定：

- **前缀缓存。** 固定旧版中，`enable_prefix_caching` 没显式给出时取 `is_prefix_caching_supported` 的结果，混合模型为False（来源17）。关着时 `get_computed_blocks` 第一行就返回空，`allocate_slots` 借完块直接返回、不调 `cache_blocks`，所以不登记也不驱逐。
- **块大小。** 固定镜像的 `refresh_block_size` 对未设值先填128，再处理专用分支：`deepseek_v4` 允许32、64或128，其他显式值会警告并改为32；混合模型随后直接返回，交给专用对齐逻辑。其余走通用注意力分支的模型，开前缀缓存或chunked prefill时把非128改回128，只打一条info日志 [C26]。GLM由镜像补丁写成640，五种含义和启动日志文案见[KV cache规格](kv-cache-spec.md#版本差异)。
- **lookahead。** 等于投机 token 数，本部署是 MTP 的 3；每次 `allocate_slots` 都按「已算 + 新算 + 3」留位置，封顶 `max_model_len`。
- **抢占策略。** 默认先来先服务，抢占 `self.running.pop()` 取出的那条；`policy=priority` 时抢占优先级最低、到达最晚的那条。

对象关系：`KVCacheManager` 持有一个 `KVCacheCoordinator`；协调器按 `kv_cache_config.num_blocks` 建**一个** `BlockPool`，再给每个缓存组建一个单组管理器，全部传进同一个池（来源4）。`BlockPool` 建好后先 `popleft` 出 0 号块当 `null_block`，它的计数不维护，还块时也跳过它。

### 会报什么错

- `ValueError("Cannot get {num_blocks} free blocks from the pool")`：`get_new_blocks` 要的块数超过空闲块数时抛出 [C2]。正常路径走不到：`allocate_slots` 先比过总数，不够就返回 `None` [C6]，调度器据此抢占或停止接纳新请求。
- 抢占不报错：`_preempt_request` 把状态改成 `PREEMPTED`、`num_computed_tokens = 0`、`num_preemptions += 1`，开了统计时记一次 `PREEMPTED` 事件，然后 `waiting.prepend_request` [C16]。抢占频繁时要看这个计数，日志里没有报错可找。
- 块大小自动改写不一定报错：上述通用分支只打info日志 `Block size is set to 128 if prefix cache or chunked prefill is enabled.`；`deepseek_v4` 非法块长则打warning并改为32。GLM的日志文案见kv-cache-spec。
- 排查「借不到块」时，要把 5 个组各差几块、空闲块数、请求的块表、命中记录和抢占计数对起来看。单看剩余显存或一个空闲块数，还原不出混合模型每条请求常驻的 15–16 块状态开销，也看不出长 prompt prefill 那一步尾状态组临时借走的上千块。

### 开销和什么时候别开

- **尾块与状态块的空置。** R1 首步占 15 块、每卡约 119.5 MiB，真正写进去的历史只有几十 KiB，数字见[部署页](glm-5-3-flash-two-node.md#为什么短请求也占-15-个块) [D]。短请求、高并发时，每条常驻的 15–16 块决定了池子能同时容纳多少条。
- **整块重算。** `get_computed_blocks` 把命中上限压成 `num_tokens - 1`，注释写明因为 `allocate_slots` 要求已算位置对齐块边界，这可能触发整块重算，将来去掉这条限制还能再快一点 [C5]。本部署前缀缓存关，不涉及。
- **只认写满的块。** 基类 `cache_blocks` 只登记 `num_tokens // block_size` 个整块 [C8]。
- **命中空闲队列里的块要占容量。** `get_num_blocks_to_allocate` 把命中块里计数为 0 的那些也算进「要借的块」，因为 `touch` 会把它们从空闲队列摘走 [C7]。

- **抢占。** 一次抢占还回整条请求所有组的块，但已算位置清零；本部署下重算没有前缀可复用，KDA 状态也一起丢 [I]。整批数字见 [concurrent-requests](concurrent-requests.md#kv-块一组的请求共用一个池子不够时最后进来的让位)，其中 3,855 块是算例 [A]。
- **KDA 组的一条特殊返回。** 开前缀缓存时，如果本请求要复用的块是本步另一条请求刚生成的，`MambaManager.get_num_blocks_to_allocate` 直接返回 `num_gpu_blocks + 1`，故意制造「不够」，把它推到下一步 [C12]。本部署前缀缓存关，走不到。
- **昇腾 KDA 管理器求块计数与 `main` 修复。** 在 `db701c1f` 及 `v0.23.0`–`v0.30.0` 中，`AscendMambaManager.get_num_blocks_to_allocate` 用 `total_computed_tokens > len(new_computed_blocks) * block_size` 且本步有新 token 判断同步外部 KV 加载（`db701c1f` L76–80；`2c59ff10`、`2ed6cbba`、历史快照 `baa023ad` 与 `v0.30.0` `c09d3e20` [C61] 均沿用该口径）。因运行请求的 `new_computed_blocks` 为空列表，已算位置大于 `0` 时每个 KDA 组多报 `+1`（三组合计 `+3` 进入比较，实际 `allocate_new_blocks` 仍借 `0` 块），使抢占约提前 3 块触发。到了 `main`（`8d6180e2`），`local_hit_tokens` 优先取 `num_local_computed_tokens`，运行中本地进度为正而外部 KV 为 `0` 时不再多报 `+1` [C65]。
- **尾状态组每一步借几块、还几块。** 窗口 = 块 = `compress_ratio` = 4，规格登记给上游`SlidingWindowManager`；求块数和借块走基类。设分配前列表长度为L，开头已经换成null的项数为Z，已算位置c、本步新算n、最大长度M。先归还窗口外的已有块，null项数变为`Z' = max(Z, min(floor(max(0,c−3)/4), L))`；成功分配后列表长度为`L' = max(L, ceil(min(c+n+3,M)/4))`，实际持有`L'−Z'`块。只有需求没有缩短、尚未封顶时，才简化为正文的ceil减floor；完整n=4步为3–4块。较短步可能继续持有之前多借的块，不能直接从新需求反推实占（来源 6–8、10–11）。

  chunked prefill还要容纳“窗口内已算 + 本步全部新token”，每请求准入上限为`cdiv(3 + 8192, 4) + 1 = 2,050`；waiting侧整段准入先用此上限检查 [C31]（来源 32）。异步调度时c可能含尚未验证的候选，调度后先加、输出后按拒绝数减；实际追踪须同时保留列表与null位置，不能宣称计数始终不回退（来源 44–46）。
- **借出不清零（GLM 双机）。** 调度器侧 `needs_kv_cache_zeroing` 在有 Mamba 组时为真，本步新借块号里规格属于 `FullAttentionSpec`、`TQFullAttentionSpec`、`MLAAttentionSpec` 三种精确类型的，列进待清零清单随调度结果下发。执行侧 `_zero_block_ids` 只在 runner 上有 `_kv_block_zeroer` 时才动手；上游 GPU worker 只要 `needs_kv_cache_zeroing` 为真就建它，昇腾 worker 却只在投机方法为 `eagle3` 且投机 token 数大于 1 时才建。GLM 用 `mtp`，所以清单下发了也不清零，抢占后重新借块也没有清零开销。

**待核。**

1. 异步调度：没有显式指定时自动判定，本部署的 `mtp` 与多进程执行器都满足打开条件，按默认值推断为开；打开时还块与输出回传会错开一步。没有启动日志确认 [!]。
2. 固定 GLM 教程未配 KV connector，抢占仍在本机重算；[抢占卸载](recompute-cpu-offload.md#放到-glm-双机主线不启用它)要求 PD 分离的 D 侧与 RecomputeScheduler，[通用 CPU offload](kv-cache-cpu-offload.md#放到-glm-双机主线没开它开了要搬多少)在该固定组合还有接口和多组布局障碍。GLM 混合状态的端到端恢复仍待设备验证 [!]。

### 版本差异

按知识库四版本正式钉点核对：`v0.23.0`（`vllm@0fc695fc` / `vllm-ascend@2c59ff10`）、`v0.26.0rc`（`vllm@568afb3a` / `vllm-ascend@2ed6cbba`）、`v0.30.0` 主基线（`vllm@ced6857a` / `vllm-ascend@c09d3e20`）与 `main`（`vllm@ba15685a` / `vllm-ascend@8d6180e2`）。**本页 GLM 绑定算例仍按专用镜像 `db701c1f` 与 `vllm@0fc695fc` 核对**；`v0.23.0`、`v0.26.0rc` 社区钉点不含同一 GLM 模型文件。

**`v0.30.0` 起上游打破了“一协调器一池”的单一前提，到 `main` 则用弱引用管理跨池归还、且昇腾侧因收敛至 MRV2 简化了 KV 清零器判定**：无 hash 或关闭 APC 的块仍插队首作 LIFO 重用，有 hash 的缓存块排队尾作 LRU 淘汰；HiSparse 源管理器可绑定独立 CPU host pool，块携带所属 pool 并在释放时转交所属池。

| 核验维度 | `v0.23.0`（`0fc695fc` / `2c59ff10`） | `v0.26.0rc`（`568afb3a` / `2ed6cbba`） | `v0.30.0`（`ced6857a` / `c09d3e20`，主基线） | `main`（`ba15685a` / `8d6180e2`） |
| --- | --- | --- | --- | --- |
| 池归属与共享 KV 底板 | 协调器建唯一 `BlockPool` 供各组共用 | 同 `v0.23.0` | `block_pool.py#L783` 与 `kv_cache_coordinator.py#L375-L380` 在相应协调器路径支持 HiSparse 源管理器绑定独立 host pool，归还按 `block.pool` 转交（来源 37、39） | `block_pool.py#L798-L840` 改用弱引用 `self._weak_self` 跨池转交防循环引用 [C69]；常规协调器仍按组共享设备池 |
| 还回块的队列顺序 | 基础 `free_blocks` 默认后插；仅滑窗未登记块单独插队头 | 无哈希块插队头，带哈希块排队尾 | 无 `block_hash` 或关闭 APC 插队头（`prepend_n`），带哈希缓存块排队尾（`append_n`）[C37] | 同左，另支持 `evict_first=True` 强制前插（来源 69） |
| 混合前缀支持与部分尾块登记 | 生成式混合默认不支持前缀缓存；full 组仅登记完整块 | 生成式混合改为默认支持；缓存块 > 哈希粒度时登记 prompt 最后完整哈希边界；Mamba `align` 登记尾状态 | 延续生成式混合默认支持 [C67] 与部分尾块仅登记最终完整哈希边界（来源 49）；`remove_skipped_blocks` 前置 `full_sequence_must_fit` 并扣 `num_in_flight_tokens` [C68] | 同 `v0.30.0` |
| 昇腾建 KV 清零器（`worker.py`） | 有 Mamba、且 `eagle3` + 投机数 > 1 | 同 `v0.23.0` | `worker.py#L1215-L1232`：`needs_kv_cache_zeroing` 为真且（启用 MRV2 或满足旧 V1 `eagle3` 条件）时初始化（来源 62） | `worker.py#L1305-L1320`：收敛至 MRV2 后**直接取 `kv_cache_config.needs_kv_cache_zeroing`**（来源 66） |
| 昇腾 `AscendMambaManager` 额外需求计数 | 本地命中不足已算数且有新 token 时 `+1` | 条件相同，提取 `local_hit_tokens` 变量 | `patch_mamba_manager.py#L53-L91` 仍用命中块数估算，运行请求无外部 KV 时仍多报 `+1`（来源 61） | `patch_mamba_manager.py#L48-L95` 优先取 `num_local_computed_tokens`，运行请求无外部 KV 时不再虚报 `+1` [C65] |

本部署关闭前缀缓存且无 KV connector，哈希粒度等于调度块大小 133,120，部分尾块登记不参与 R1 算例。四版共同的基础借还仍须区分普通块与保留的 `null_block`；新增 host pool 亦有独立保留块，不能把设备池总数直接搬作主机可用容量。

### 源码位置

R1 在代码里的路径（vLLM `0fc695fc`）：

1. **启动**：`KVCacheCoordinator` 建一个 `BlockPool`，所有缓存组共用；`BlockPool` 持有全部块和 `free_block_queue`，先 `popleft` 出 0 号块当 `null_block`。
2. **查命中**：`Scheduler.schedule` 排 waiting 时先调 `get_computed_blocks`；前缀缓存关，返回空。
3. **借块**：`allocate_slots(request, 4, num_lookahead_tokens=3)` 先 `remove_skipped_blocks`，再逐组 `get_num_blocks_to_allocate` 求和，与 `get_num_free_blocks() - reserved_blocks` 比；够则 `allocate_new_blocks` → `BlockPool.get_new_blocks`：`popleft_n`，开缓存时先 `_maybe_evict_cached_block`，再把 `ref_cnt` 从 0 改成 1。

容量检查也可以阻止尚不满足执行依赖的请求进入当前步。固定上游 Mamba 管理器不能复用其他请求在当前步骤刚生成的递推缓存，因此返回一个大于整个池容量的需求值，使申请失败。这表示缓存本步尚不可用，不等于物理显存耗尽；昇腾替换的 KDA 管理器须另按自身实现判断。
4. **decode**：每步running循环里再调`allocate_slots`，先让尾状态组归还窗口外旧块，再求各组容量需求。full组已有块够用时需求为0；固定Ascend的KDA容量检查每组仍多报1块，实际`allocate_new_blocks`才是借0块。尾状态组按上文L/Z关系求新增量；完整、未截短且需求向前的decode步跨过一个4位置边界时补1块，其他步形状须重算。
5. **命中别人的块**（开缓存时）：`touch`，`ref_cnt == 0` 的先从空闲队列 `remove`，再 `ref_cnt += 1`。
6. **结束或抢占**：`KVCacheManager.free` → 协调器 → 各组 `free`，按 `reversed(req_blocks)` 交给 `free_blocks`；`ref_cnt` 减 1，减到 0 且不是 `null_block` 的才回队列。

| 想看什么 | 去哪 |
|---|---|
| 借块、查命中、还块的入口 | `vllm/v1/core/kv_cache_manager.py`：`get_computed_blocks`、`allocate_slots`、`free` |
| 空闲队列、引用计数、登记表 | `vllm/v1/core/block_pool.py`：`BlockPool`、`get_new_blocks`、`touch`、`free_blocks`、`cache_full_blocks`；队列本身是 `kv_cache_utils.py` 的 `FreeKVCacheBlockQueue` |
| 一个协调器一个池 | `vllm/v1/core/kv_cache_coordinator.py` |
| 各组怎样算块数、怎样还 | `vllm/v1/core/single_type_kv_cache_manager.py`：基类、`SlidingWindowManager`、`MambaManager` |
| 抢占 | `vllm/v1/core/sched/scheduler.py`：running 循环里的抢占、waiting 侧借不到就停、`_preempt_request` |
| 昇腾替换的 KDA 管理器 | `vllm_ascend/patch/platform/patch_mamba_manager.py` [C18] |
| 块大小从哪来 | `vllm_ascend/utils.py` 的 `refresh_block_size`；GLM 分支见 kv-cache-spec |
| 尾状态组的窗口和块 | `vllm_ascend/models/glm5_next.py`（窗口 = 块 = `compress_ratio`）；`vllm_ascend/core/kv_cache_interface.py`（登记给 `SlidingWindowManager`） |
| 借出清零的条件 | 上游 `vllm/v1/worker/gpu_worker.py`（建清零器）、`gpu_model_runner.py` 的 `_zero_block_ids`；Ascend固定V1与新V2入口按版本表区分 |

**正文证据索引。** 空闲队列、null block与借块见来源1；命中、驱逐与还块见来源3；各组倒序还块见来源9；抢占循环与waiting侧不抢占见来源14。其余出处按sources顺序：一个EngineCore一个池（4）、命中上限与前缀缓存关时直接返回（5）、借块总判断与还块入口（6）、按组算块数与候选被拒不退块（7）、只登记整块（8）、尾状态组中途还块（10、11）、KDA组每组4块且不中途还块（12、13）、waiting侧借不到就停（15）、昇腾替换版KDA管理器（18）、调度块大小与哈希粒度（19）、借出清零的调度器侧（20、21）与执行侧（27、28、33）、尾状态组的窗口与块（29、30）、滑动窗口的prefill占用与准入上限（31、32）、三个钉点的清零条件（34–36）。

固定 block_pool 的 `touch` 对引用计数为零的普通块先移出空闲队列再加计数，已有持有者时直接加计数（来源 3）。所以命中省重算，却不一定省空闲容量；此结论排除 null block，适用于启用 prefix caching 的命中路径，固定 GLM 部署并未开启它。

null block 的初始化与引用计数例外见来源 1、3，列表占位与窗口外块归还见来源 10。池总块数包含不能作为普通块借出的占位块，因此总块数与可借容量不能直接等同；具体容量还取决于缓存规格和当前持有情况。

固定 `kv_cache_manager.py` 在容量判断前先调用 `remove_skipped_blocks`（来源 6 的 375–398 行），所以后续申请失败时，部分不再访问的旧块可能已经归还。前提是缓存规格允许释放；full 组不能因为某位置已算过就回收历史。

Mamba 的同一步缓存依赖检查见固定 `single_type_kv_cache_manager.py` 的 1063–1072 行（来源 12）：命中本步新缓存时返回 `num_gpu_blocks + 1` 使容量检查失败。这是该管理器的控制流，不能推广到所有缓存组或昇腾替换版 KDA 管理器。

- 历史候选快照（`7d825229`、`baa023ad`）的清零器与 KDA 计数记录见来源 36、42–43、55–56；`v0.30.0`（`c09d3e20`）与 `main`（`8d6180e2`）正式钉点的清零器判定与 `AscendMambaManager` 演进直接以来源 61–62、65–66 为准。调度提前推进、输出扣除拒绝候选及异步占位见来源 44–46。
- `none` 模式实际借块见来源 47，外部已算位置大于 `0` 时的追加路径见 48，运行请求默认空命中列表见 57。`waiting` 只有异步加载且 `use_eagle` 时取消 `lookahead`（58），固定 GLM 不走此例外。
- full 组部分尾块入口与最终哈希边界规则见来源 25、49–51、54；`v0.26.0rc` Mamba `align` 尾状态登记见 59；生成式混合默认支持前缀缓存、`full_sequence_must_fit` 前置门与 `num_in_flight_tokens` 保护及 `main` 完整跨池转交见来源 67–69。
- 上游设计全文与配套图见52–53。混合管理指南基于较早提交458e74，其分层接口和普通块示意可用于理解管理结构；单页大小、分组启发式及Mamba“仍在开发”的描述须结合本页固定源码和GLM专用两档页阅读。普通前缀设计中的整块与倒序归还规则按本页版本表区分。
- `v0.30.0`（`ced6857a` / `c09d3e20`）与 `main`（`ba15685a` / `8d6180e2`）跨池归还、清零器判定与 `AscendMambaManager` 核验见文首 `sources` 末尾 7 条（`kv_cache_manager.py`、`block_pool.py`、`kv_cache_coordinator.py`、`patch_mamba_manager.py`、`worker.py`）。
