---
id: vllm-kv-block-allocation
title: KV 块分配：块从池里借出、共享、归还
type: concept
summary: >-
  启动时切好的 KV 块由 BlockPool 记账：请求需要新空间时从空闲队头借块（ref_cnt 0 → 1），前缀命中的满块通过 touch
  加计数共享；归还时带哈希的缓存块排回队尾保护前缀，无哈希或未开缓存的块插回队头优先重用。先以 Qwen3-8B（TP1、BF16，128 tok/块、18
  MiB/块）算清单组账，再拆解多缓存组共用同池的滑窗回收与抢占边界。
legacyAnchors:
  放到-glm-双机r1-从借块到还块: 多缓存组共用同池：滑窗、线性状态与跨组协同
  kda-组和尾状态组借法和普通注意力不同: 多缓存组共用同池：滑窗、线性状态与跨组协同
  decode-每一步full-组和-kda-组多数步不借尾状态组边借边还: 多缓存组共用同池：滑窗、线性状态与跨组协同
  结束1617-块一次还清: 标准主干走读：Qwen3-8B 单池单组的借块、共享与归还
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
  - 'https://huggingface.co/Qwen/Qwen3-8B/raw/main/config.json'
  - 'vllm@ced6857a:docs/design/hybrid_kv_cache_manager.md#L1-L246'
  - 'vllm@ced6857a:docs/design/prefix_caching.md#L1-L236'
  - 'raw:sha256-5880dc1d5cd47e1b03bbc8cfcc475c3f7a3a19d00400145d91c88cf91632eba6.md#L1-L1185'
  - 'vllm@ced6857a:vllm/v1/core/block_pool.py#L143-L198'
  - 'vllm@ced6857a:vllm/v1/core/block_pool.py#L664-L700'
  - 'vllm@ced6857a:vllm/v1/core/block_pool.py#L749-L805'
  - 'vllm@ced6857a:vllm/v1/core/kv_cache_coordinator.py#L66-L185'
  - 'vllm@ced6857a:vllm/v1/core/kv_cache_coordinator.py#L365-L390'
  - 'vllm@ced6857a:vllm/v1/core/kv_cache_manager.py#L265-L320'
  - 'vllm@ced6857a:vllm/v1/core/kv_cache_manager.py#L370-L445'
  - 'vllm@ced6857a:vllm/v1/core/kv_cache_manager.py#L499-L625'
  - 'vllm@ced6857a:vllm/v1/core/single_type_kv_cache_manager.py#L570-L600'
  - 'vllm@ced6857a:vllm/v1/core/single_type_kv_cache_manager.py#L840-L925'
  - 'vllm@ced6857a:vllm/v1/core/single_type_kv_cache_manager.py#L944-L1020'
  - 'vllm@ced6857a:vllm/v1/core/single_type_kv_cache_manager.py#L1444-L1520'
  - 'vllm@ced6857a:vllm/v1/core/single_type_kv_cache_manager.py#L1989-L2127'
  - 'vllm@ced6857a:vllm/v1/core/kv_cache_utils.py#L246-L438'
  - 'vllm@ced6857a:vllm/v1/kv_cache_interface.py#L539-L560'
  - 'vllm@ced6857a:vllm/v1/kv_cache_interface.py#L1530-L1543'
  - 'vllm@ced6857a:vllm/config/model.py#L2132-L2151'
  - 'vllm@ced6857a:vllm/v1/core/sched/scheduler.py#L690-L799'
  - 'vllm@ced6857a:vllm/v1/core/sched/scheduler.py#L1477-L1515'
  - 'vllm-ascend@c09d3e20:vllm_ascend/utils.py#L1480-L1520'
  - 'vllm-ascend@c09d3e20:vllm_ascend/patch/platform/patch_mamba_manager.py#L53-L91'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L1215-L1235'
verified:
  - releases/v0.30.0
evidence: C
relations:
  - to: kv-cache-memory-profiling
    kind: builds-on
    note: 池子里一共有多少块，是启动时量显存切出来的；本页从「块已经切好」开始讲
  - to: kv-cache-spec
    kind: builds-on
    note: 不同层怎样按规格分组、物理页怎样对齐；本页按组借块，不讲组怎么编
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
updated: '2026-12-02'
origin: gap
rawSources:
  - >-
    raw/sha256-5880dc1d5cd47e1b03bbc8cfcc475c3f7a3a19d00400145d91c88cf91632eba6.md
  - >-
    raw/sha256-b04517d824fad69abd6e4965f36d2e0b1aab52770fbc3c7fc17dda58cb3466c3.md
---

## 请求要存 KV 时，块从哪里来、用完去哪里？

**KV 块分配，是调度器替每条请求向公共块池借块、记账、还块的过程。** 这里的 KV 块（KV block）是启动时从加速卡显存里切好的固定存储单元，每块带一个整数块号：普通注意力按 token（词元编号）位置存历史键值，一块装固定个数位置；线性递推状态等规格则按请求定额留块。池子由 vLLM 的 **BlockPool**（块池对象）管理，借还依赖两笔账：

- **空闲块队列**（`FreeKVCacheBlockQueue`）：当前没有请求持有的块排成双向链表，新借块总是从队头取。
- **引用计数**（`ref_cnt`）：每块记下当前有几条请求在用它。借出时从 `0` 变 `1`；多条请求共享同一块时大于 `1`；一条请求释放就减 `1`，减到 `0` 的普通块才重回空闲队列。

有一块例外：`0` 号块在建池时就被摘出来充当「这里没有块」的空占位（`null_block`），**不进空闲队列、不用于普通请求借块**，归还时也会过滤跳过。

这一步发生在引擎每轮调度的借块环节（见 [Scheduler 四关](vllm-scheduler.md#调度器怎样排一步还差几个--截断--借块--记账)）。按需借能把空闲容量留给别的请求，代价是尾块未写满的空位，以及池子不够时的等待或抢占。

```wiki-diagram
file: block-allocation
```

从图里能读出三条规则：

1. **借，只动队列和计数。** 从队头取出块号，计数 `0 → 1`；分配器自己不碰设备显存。
2. **共享，只加计数。** B 的开头和 A 相同，直接指向 A 已写满并登记过哈希的块 1，数据零拷贝，块 1 的计数加到 `2`。图按常规整块前缀命中绘制，B 后半段不同仍须自借块 3；部分尾块登记条件见后文。
3. **还，减计数并按是否带缓存哈希分头入队。** 计数减到 `0` 的普通块回空闲队列：在 `v0.30.0` 下，**已登记内容哈希的缓存块排回队尾**（留到最后再驱逐），**无哈希或关闭前缀缓存的块插回队头**（下次优先重用）。块内物理数据原样留在显存，直到被队头取走写入新内容才覆盖。

**分配器手里只有整数，不碰显存。** 三个关联问题各有专页：
- 块号怎样由计算设备上的 Worker 按块表（[block table](block-table.md)）换算成写入槽位；
- 池子一共切出多少块、每块占多少字节，见[启动时量显存](kv-cache-memory-profiling.md)；
- 不同层怎样按规格分组、对齐页大小，见 [KV cache 规格](kv-cache-spec.md)。

## 为什么按块借、还要记引用计数？代价在哪？

**按块借，是为了让一条请求按当前需要占空间。** 请求开始时不知道会生成多长。如果按最大长度给每条请求预留整段显存，大多数请求用不完，别的请求也拿不到；按块借时，先拿够已算历史、本步新算和必要预留的位置，覆盖范围跨过块边界才补借，其余的块留给别人。

把上图第二步算一遍：池子有 7 块可借，A 持有两块，B 也持有两块，其中块 1 共享。引用次数与实际占住的块数并不相同：

$$N_{\text{ref}} = 2 + 2 = 4, \qquad N_{\text{used}} = 2 + 2 - 1 = 3\text{ 块}, \qquad N_{\text{free}} = 7 - 3 = 4\text{ 块}$$

| 两条请求共用 1 块（示意：总池 7 块可借） | 算式 | 结果 |
| --- | --- | --- |
| 两条请求持有的引用总次数 | $2 + 2$ | **`4` 次** |
| 实际占住的不同物理块数 | $2 + 2 - 1$ | **`3` 块**（块 1 共享，只占 1 份空间） |
| 池中还可借出的空闲块数 | $7 - 3$ | **`4` 块** |

**引用计数是为了共享。** 打开 prefix caching（前缀缓存：几条请求开头相同时，复用已经算好的 KV）以后，几条请求可以指着同一块。这时一块能不能回收，不能看「某条请求结束了没有」，而要看「还有几条请求在用」，这就是计数的用处。没有共享时，计数只在 `0` 和 `1` 之间跳。

代价有三处：
- **尾块没写满的部分，不能另借给无关请求。** 借出的整块占着容量；块越大，借块次数越少，但超短请求的末块空位占比越高。
- **按需借，中途会有借不到的时候。** 几条长请求一起增长可能用光池子，需要等待或抢占，见[后文](#池子不够时宁可抢占也不借一半)。
- **每步都要记账。** 调度器每一步都为每条要继续算的请求问一次「还差几块」。这件事在 CPU 上做，慢了也会拖延下一批计算。

## 引用计数什么时候大于 1：共享、登记与驱逐

**开启自动前缀缓存（APC，Automatic Prefix Caching，即 prefix caching）后，多条开头相同的请求可以通过哈希查表共用同一物理块。** 在 `v0.30.0` 下，生成式混合模型（generative hybrid）同样默认支持前缀缓存，且当物理块长大于前缀哈希块长时支持登记提示词最后一个完整哈希边界（详见 [prefix caching](prefix-caching.md)）。

下面这张图把 `FreeKVCacheBlockQueue` 双向链表里「无哈希块前插优先重用、带哈希块后插按 LRU（最近最少使用）顺序延后驱逐」的策略、`null_block` 隔离、`touch()` 命中记账以及跨池归还串在一起：

```wiki-diagram
file: vllm-kv-block-allocation-fig-lru-queue
```

拆开来看，前缀共享与驱逐依赖五条精细规则：

- **整块登记、部分尾块边界与 Mamba 检查点。** 分配器按块内 token、前序链哈希与附加标识算出块哈希（`block_hash`）登记进表。常规「缓存块长 = 哈希块长」时，只有写满的完整块才登记；若缓存块长大于哈希粒度，`_cache_partial_tail_block` **只登记提示词（prompt）的最后一个完整哈希边界**（须已计算完毕、严格落在物理块内部且对应块存在，块内中间哈希边界会跳过）。混合模型的 Mamba `align` 模式则另行维护对齐边界检查点。
- **命中时只加计数，但命中空闲块同样消耗本次可借容量。** 新请求到来时，调度器查表找出开头命中的块，通过 `touch` 把 `ref_cnt` 加 `1`，仅这部分命中块免于重算。若某命中块原本 `ref_cnt == 0`（正躺在空闲队列里），`touch` 会先把它从空闲队列 `remove` 摘出，因此这类命中块也会计入本次容量核算。
- **最后一个 token 必须重算。** 就算整段 prompt 都命中，也要留最后一个 token 重新算，用它的前向输出去采样首个新 token。由于已算位置需对齐块边界，当 prompt 恰好填满整数块时，最后一整块都要重算。
- **还块保留哈希，且 `null_block` 不进空闲队列。** 带哈希的普通块在 `ref_cnt` 归 `0` 后回到空闲队尾，哈希登记仍在；在它滑到队头被新请求取走并抹掉旧登记（LRU 驱逐）之前，后来的请求仍能命中捡回它。`null_block` 不进入空闲队列，池中总块数不能直接等同于可借容量。
- **单请求块表倒序扫描，两类块分头回队。** 释放一条请求时，先按该请求块表的倒序（从末尾块到首块）送入 `free_blocks`：**带哈希的缓存块追加到队尾**（`append_n`，开头前缀块最后入队尾、留得最久）；**无哈希的尾块或关闭缓存时的全部块则前插到队头**（`prepend_n`，LIFO 后进先出，优先复用）。

## 标准主干走读：Qwen3-8B 单池单组的借块、共享与归还

在 `v0.30.0` 标准主基线下，以单卡 **`TP=1`、`BF16` 精度、未配外部 KV connector** 的 **Qwen3-8B** 为例：全 36 层同属一个 `FullAttentionSpec`（全注意力规格，8 个 KV 头、头维 128，`block_size = 128`），每块容量为 $128 \times 2 \times 8 \times 128 \times 2 \times 36\text{ B} = \mathbf{18\text{ MiB}}$（若开多卡 TP，每卡本地 KV 头数按 TP 切分，单卡每块字节数相应除 TP）。整个引擎只维护一个 `BlockPool`、一笔块数账（下图两行分别对应[请求七站](request-journey.md)的第 2 站调度借块与第 7 站收尾退块）：

```wiki-diagram
file: block-allocation-flow-qwen3
```

1. **前缀共享（`get_computed_blocks` + `touch`）**：`waiting` 新请求进调度时，按每 `128` token 一块查前缀哈希。命中的完整块调用 `touch` 把 `ref_cnt` 加 `1`（原为 `0` 则先移出空闲队列），这部分命中块免于重算。
2. **单组借块（`allocate_slots` → `get_new_blocks`）**：只需对单一缓存组计算缺口块数（例如 `300` token 提示词共需 $\lceil 300 \div 128 \rceil = 3$ 块，命中前 `2` 块则只需新借第 `3` 块并重算后 `44` 个 token）。空闲池够用就从队头弹出新块（`ref_cnt: 0 → 1`）；不够则一块都不借——无延迟释放阻塞且默认先来先服务（`fcfs`）时，`running` 请求抢占队尾，`waiting` 请求留待下一步。
3. **倒序扫描、分头归还（`free` → `free_blocks`）**：请求结束或被抢占时，单组块表按倒序逐块把 `ref_cnt` 减 `1`（跳过 `null_block`）。归 `0` 时，已登记哈希的满块排回队尾保留复用机会，尚未登记哈希的未满尾块插回队头优先重用，显存里的物理数值均不擦除。

| 阶段动作（`Qwen3-8B`，`TP=1`、BF16、无 connector） | 核心函数 | 池与计数变化 |
| --- | --- | --- |
| 前缀命中共享 | `touch` | 命中块 `ref_cnt + 1`，原为 `0` 则移出空闲队列 |
| 借出新块 | `allocate_slots` / `get_new_blocks` | 队头弹出，`ref_cnt: 0 → 1` |
| 收尾或抢占还块 | `free` / `free_blocks` | 倒序 `ref_cnt - 1`；归 `0` 时带哈希块回队尾、无哈希尾块插队头 |

## 多缓存组共用同池：滑窗、线性状态与跨组协同

当模型混装不同注意力形态（例如全注意力叠加滑窗注意力 SWA，或注意力混装定长线性递推状态 Mamba / KDA 核增量注意力）时，`KVCacheCoordinator` 仍在一个 EngineCore 内建共用 `BlockPool`（常规路径一协调器一池，HiSparse 分层稀疏主机卸载源管理器另可绑定独立主机池），按兼容规则为各类层建独立单组管理器，所有组共用同一条空闲队列——同一时刻一个物理块号只属于一个组（多模态视觉编码器特征由独立的 `EncoderCacheManager` 管理，不从 `BlockPool` 借块，见[多模态视觉编码与特征缓存](multimodal-encoder-cache.md)）：

- **全注意力组（`FullAttentionManager`）**：按「已算 + 本步新算 + 前瞻预留（`lookahead`，等于投机草稿数）」覆盖位置，只有跨过块边界才补借，直到请求结束或抢占才还。多卡 TP 组内由调度器借一次块号发给组内全部 Worker，总块数取各卡可用块数的最小值。
- **滑窗注意力组（`SlidingWindowManager`）**：在通过 `full_sequence_must_fit` 完整输入前置预检后，`remove_skipped_blocks` 会先将整块落在安全窗口（扣除在途未完步 `num_in_flight_tokens`）之外的旧块提前归还，并在块表对应槽位填上 `null_block`（`0` 号占位）。运行期间呈现「边借边还」特征；但长提示词单步 prefill 时仍须一次容纳当前分块内全部位置，会产生瞬时借块峰值。
- **线性递推状态组（`MambaManager` / `AscendMambaManager`）**：按请求定额留块（当前状态 + 投机候选状态页），首步一次借齐、直到请求结束才还，不随序列长度线性增块。开前缀缓存时，若某块是本步另一请求刚产出的递推状态，`MambaManager` 会返回 `num_gpu_blocks + 1` 故意触发容量失败，把该请求推到下一步避免同拍竞争；另需注意 `v0.30.0` 下昇腾 `AscendMambaManager` 对运行中请求每组会多报 `+1` 块参与准入比较（实际仍借 `0` 块，使抢占略提前，已在 `v0.34.0+` 修复）。
- **跨组一次整体判定**：`allocate_slots` 先汇总所有缓存组的新增块缺口再与空闲块数比较一次：够则全部借出，不够则一块都不借。被拒投机候选多借的块不立刻退回，留给下一步续写。

双机 16 卡异构混合模型 **GLM-5.3-Flash**（24 片双档物理页、5 缓存组、`3,855` 块池、`R1` 首步 15 块、尾状态组 `6,000` token 预填充 `1,501` 块瞬时脉冲与 `67K` 抢占重入 `2,167` 块预检）的完整算账，请直接前往[GLM 双池状态与 MTP 分册](glm-5-3-flash-kv-and-mtp.md#5-缓存组规格协商块表写入与前缀复用边界)。

## 池子不够时：宁可抢占，也不借一半

**「不够」是一次整体判断。** 各缓存组还差的块数（加上外部 KV 异步传输实际启用时要求的额外预留块）合起来大于空闲块数，就判定借不到，一块都不借。接下来怎么办，取决于这条请求在调度器的哪个队列：

- **running 里的请求借不到**：在无外部 connector 延迟释放阻塞时，默认先来先服务（`fcfs`）策略从 `running` 队尾取出最晚进场的一条抢占（`priority` 策略则挑优先级最低、到达最晚者）。它所有组的块全部还回池子，已算位置清零、候选清空、抢占次数加 `1`，退回 `waiting` 队首；然后再试一次。若被抢占的正是当前条，`running` 扫描随即结束。
- **waiting 里的新请求借不到**：不抢占任何人，本步停止接纳新请求，下一步再试。
- **这一步只要发生过抢占**，也不再接纳任何新请求。

因此池子里的块不会被两条请求同时写，也不会有请求拿着半套块进入前向。开启前缀缓存时，被抢占请求归还的已登记满块会留在空闲队尾，重进时若尚未被驱逐即可直接命中免重算；若关闭前缀缓存或包含不可部分复用的线性递推状态，则须从头重算。

## 常见误解

- **「每生成一个 token 都要借一次块。」** 不是。全注意力按 `block_size`（昇腾默认 `128`）整块借出，只有跨过块边界时才补借 1 块；线性状态组首步借齐后整段 decode 都不再借。
- **「池子每条请求一份，或者整台机器只有一个池子。」** 每个 DP 组的 EngineCore 维护自己的块池，组内所有请求与各缓存组共用；多 DP 组之间块池完全独立。
- **「还块就是把显存数据清零。」** 归还只改 `ref_cnt` 与双向链表指针，物理显存不擦除；这正是归还后仍能前缀命中的前提。只有 `needs_kv_cache_zeroing` 为真且满足执行侧清零器条件时，才在新借出时清零。
- **「引用计数降到 0 的块就不能再被命中了。」** 开启前缀缓存时，计数为 `0` 但哈希仍在的块滑到队头被驱逐前仍可命中；命中时 `touch` 先把它从空闲队列摘出再加计数。
- **「借不到块会直接抛异常报错。」** 正常路径上 `allocate_slots` 只返回 `None`，由调度器触发抢占或让新请求等待；抢占本身也不报错，仅累加 `num_preemptions`。

## 生产边界与防坑速查表

| 边界项 / 常见踩坑 | 触发条件与精确约束（`v0.30.0` 主基线） | 失败表现与工程处置 |
| --- | --- | --- |
| **池总块数直接当成可借容量** | `BlockPool` 启动即 `popleft` 摘出 `0` 号 `null_block` 永不借出；新增主机池也有独立保留块 | 计算容量上限须先扣 `1` 个 `null_block`，且前缀命中空闲队列内 `ref_cnt==0` 块同样占本次可借容量 |
| **单组常规模型手动乱调 `--block-size`** | 昇腾 `refresh_block_size` 在开启前缀缓存或分块预填充时，通用注意力分支会自动把非 `128` 改回 `128` 并仅打 info 日志 | 除 `C8_MXFP`（8 位微缩块浮点 KV 量化，块长 `512`）或特定混合模型对齐需求外，保持默认 `128` 并核对启动日志 |
| **频繁抢占但日志里看不到任何 Error** | `_preempt_request` 仅更新状态为 `PREEMPTED` 并递增 `num_preemptions`，不抛异常 | 监控 `num_preemptions` 指标与 KV 缓存利用率；合理调小 `max_num_seqs` 或增大显存利用率 |
| **滑窗/混合模型长 prefill 引发瞬时块荒** | 滑窗组虽在 decode 期边借边还，但长提示词单步 prefill 会按「窗口 + 本步分块」瞬时借走大量块 | 核对 `max_num_batched_tokens` 与各缓存组单步峰值，避免单条长输入瞬间抽干块池 |
| **混合模型运行期提前约 3 块触发抢占（`v0.30.0`）** | `v0.30.0` `AscendMambaManager` 对运行中请求每 Mamba 组多报 `+1` 块参与准入比较（实际借 `0` 块） | 属于已知准入多报行为，升级至 `v0.34.0+` 后已改按 `num_local_computed_tokens` 修复 |

## 对照源码

### 怎么开

块分配没有总开关，每步必跑；外部可调项均在上游配置或平台阶段定型：

- **前缀缓存**：`v0.30.0` 对生成式混合模型未显式指定时默认支持；关闭时 `get_computed_blocks` 直接返回空、`allocate_slots` 跳过 `cache_blocks`。
- **块长**：昇腾 `refresh_block_size` 未设时默认 `128`，通用注意力开前缀缓存或分块预填充时强制归 `128` 并打 info 日志（混合模型交由专用对齐逻辑）。
- **前瞻预留（`lookahead`）**：等于投机草稿数，`allocate_slots` 按「已算 + 本步新算 + `lookahead`」封顶 `max_model_len` 核算。
- **抢占策略**：默认 `fcfs` 弹出 `running` 队尾；`priority` 按优先级最低且到达最晚挑选。

### 会报什么错

- `ValueError("Cannot get {num_blocks} free blocks from the pool")`：仅在绕过前置总数比较强调 `get_new_blocks` 时抛出，正常 `allocate_slots` 路径会先返回 `None`。
- 块长自动改写仅打 info 日志 `Block size is set to 128 if prefix cache or chunked prefill is enabled.`；抢占不报错，只累加 `num_preemptions` 计数。

### 开销和什么时候别开

- **尾块空置**：单块越大，借还次数越少，但超短请求的末块未用槽位占比越高 [D]。
- **整块重算边界**：`get_computed_blocks` 将命中上限压至 `num_tokens - 1` 以便对末词采样 logits，命中恰好对齐整块边界时需重算最后一整块 [D]。
- **跨池与清零器**：仅当模型含 Mamba 组使 `needs_kv_cache_zeroing` 为真且 Worker 初始化了清零器时，才在借出时执行清零；普通纯注意力模型零清零开销。

### 源码位置

- **模型配置、上游设计与底稿**：`Qwen3-8B` 单块 `18 MiB` 结构参数取自官方 `config.json` [S1]；混合缓存管理与前缀缓存设计见上游文档 [S2][S3]；块分配离线整理底稿见快照 [S4]。
- **块池、双向链表、协调器与借还主链（`v0.30.0`）**：`BlockPool` 摘出 `null_block`、`get_new_blocks` 队头取块与驱逐、`touch` 命中摘链与 `free_blocks` 分头回队及跨池转交见 `block_pool.py` [C5][C6][C7]；`KVCacheCoordinator` 建池与跨组调度、`KVCacheManager.get_computed_blocks` / `allocate_slots` / `free`、`SlidingWindowManager` 与 `MambaManager` 见对应模块 [C8][C10][C15]。
- **抢占循环与昇腾适配**：`Scheduler` 抢占循环与 `_preempt_request` 见 `scheduler.py` [C22]；昇腾 `refresh_block_size`、`AscendMambaManager` 与 `NPUWorker` 清零器条件见 `vllm-ascend@c09d3e20` [C25]。
- **推导口径与待核项**：7 块示意池引用计数账（`4` 次引用、`3` 块实占、`4` 块空闲）与 `Qwen3-8B`（`TP=1, BF16, block_size=128`）每块 `18 MiB` 及 `300` token 需 `3` 块由源码公式严格推出 [D]；频繁抢占或滑窗预填充峰值下的端到端吞吐降幅需按实际请求长度分布真机实测确认 [I]。待核：不同块长与高并发前缀命中率下 `BlockPool` CPU 记账耗时在单步调度中的占比实测。
