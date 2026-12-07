---
id: collective-communication
title: 通信基础：rank 之间怎样交换和归约张量
type: concept
origin: gap
legacyAnchors:
  放到-glm-双机一个-token-会在哪里通信: mc2
  双机-16-卡混合部署一个-token-在主干-218-个边界怎样通信: mc2
  从嵌入到逐层投影: 通信量里的-n-和-m-到底数什么
  大批输入为什么改用-reduce-scatter: mc2
  怎么开与入口对照: 通信入口映射与-hccl--缓冲专页分工
  源码位置与待核边界: 源码位置
summary: >-
  集合通信规定一组参与者怎样交换数据以及结束后每张卡持有什么：用 2 卡与 4 卡分格图及 3D 场景演示八种原语与 ring All-Reduce，区分逻辑载荷与链路传输量、机内 HCCS/UB 与跨机 RoCE 带宽悬崖，并结合 Ascend 910B3 真机微基准拆解 MC2 与 AllGather 通信路径。
aliases:
  - 集合通信
  - Collective Communication
  - AG
  - All-Gather
  - All-Reduce
  - Reduce-Scatter
  - All-to-All
  - Broadcast
  - 全归约
  - 全收集
  - 归约分散
  - 全互换
  - 广播
  - Send
  - Recv
  - rank
  - 通信组
  - Scatter
  - Gather
  - Reduce
  - ring All-Reduce
  - All-to-AllV
  - AllToAllV
  - process group
  - 点对点通信
  - 部分和
chapters:
  - '05'
sources:
  - 'https://www.hiascend.com/doc_center/source/en/CANNCommunityEdition/850/commlib/hcclug/hcclug_000009.html'
  - 'https://docs.pytorch.org/docs/2.14/distributed.html'
  - 'https://www.hiascend.com/doc_center/source/zh/CANNCommunityEdition/82RC1alpha001/opdevg/ascendcbestP/CANN%E7%A4%BE%E5%8C%BA%E7%89%88%208.2.RC1.alpha001%20Ascend%20C%E6%9C%80%E4%BD%B3%E5%AE%9E%E8%B7%B5%2001.pdf'
  - 'https://e.huawei.com/cn/documents/products/computing/b0b253c4d5da4e05ba80a39e3dc65fd2'
  - 'vllm@ced6857a:vllm/distributed/parallel_state.py#L721-L805'
  - 'vllm@ced6857a:vllm/distributed/device_communicators/base_device_communicator.py#L231-L365'
  - 'vllm@ced6857a:vllm/distributed/parallel_state.py#L1067-L1346'
  - 'vllm@ced6857a:vllm/config/parallel.py#L770-L815'
  - 'vllm-ascend@c09d3e20:vllm_ascend/distributed/device_communicators/npu_communicator.py#L23-L54'
  - 'vllm-ascend@c09d3e20:vllm_ascend/distributed/device_communicators/pyhccl.py#L105-L185'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ops/fused_moe/moe_utils.py#L63-L100'
  - 'vllm-ascend@c09d3e20:vllm_ascend/patch/worker/patch_distributed.py#L39-L175'
  - 'vllm-ascend@c09d3e20:vllm_ascend/utils.py#L1241-L1289'
  - 'vllm-ascend@c09d3e20:vllm_ascend/device/hardware_profile.py#L194-L343'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ascend_forward_context.py#L297-L413'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ascend_config.py#L574-L606'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ops/fused_moe/prepare_finalize.py#L452-L569'
  - 'raw:sha256-98d6d73e95b70ca222595dae1ec4a72589432e386f6e09b0ac90a1dc34696aef.md#L260-L292'
  - 'raw:sha256-98d6d73e95b70ca222595dae1ec4a72589432e386f6e09b0ac90a1dc34696aef.md#L705-L950'
verified:
  - releases/v0.30.0
evidence: C
relations:
  - to: matmul-and-weights
    kind: builds-on
    note: 分清矩阵按列切产生的独立分片与按行切产生的部分和，是选择拼接还是归约的前提
  - to: hardware-devices
    kind: builds-on
    note: 承接逻辑 Device 与机内 HCCS/UB、跨机 RoCE 带宽边界，解释高频同步为何锁在机内通信域
contradicts: []
updated: '2026-12-07'
rawSources:
  - 'raw/sha256-0cf9c30845c054dfd27aba2a44b05dac82bc0225367eb1ff61d8f59c959eec1e.md'
  - 'raw/sha256-98d6d73e95b70ca222595dae1ec4a72589432e386f6e09b0ac90a1dc34696aef.md'
---

**集合通信是一组分布式参与者（`rank`）按共同约定交换张量的操作：它明确规定每张卡拿出什么数据，以及经过拼接、分发或逐元素归约后每张卡手里得到什么结果。**

## 两张卡交换以后，各自手里多了什么？

一张卡的显存和算力都有限。模型大到一张卡放不下，或者一张卡算得太慢，就把工作拆给几张卡一起做：[TP](tensor-parallel.md)（Tensor Parallel，张量并行）把同一层的权重矩阵切开，每张卡只拿一片来算；[EP](expert-parallel.md)（Expert Parallel，专家并行）把 **MoE**（Mixture of Experts，混合专家，即由多个小型专家子网络组成的前馈层）里的多个专家分到不同卡上；[DP](data-parallel.md)（Data Parallel，数据并行）让几组卡各自处理不同的请求。拆开以后，一张卡手里往往只有结果的一部分：要么缺了别的卡上的那几片，要么每个数只加了自己那一份。下一步计算开始前，必须先把它们拼回来或者加起来。

在这里，`rank` 是参与者的整数编号，通常对应一个工作进程，一个进程绑定一个逻辑 `Device`（见[昇腾四族硬件体系](hardware-devices.md)）；**通信组**（process group）规定哪些 `rank` 一起参与某类操作。设备、进程和 `rank` 并不是同义词：同一进程可以同时加入 TP、DP、EP 等多个通信组，组内 `rank` 与全局 `rank` 要分别确认。与集合通信相对的是**点对点通信**（Send/Recv），只有指定的一个发送方和一个接收方参与，组内其他成员不必介入。

先看最小的例子（数为示意）。输入 `x = [1, 2]`，权重 `W` 有两行：第 1 行 `[1, 2]`，第 2 行 `[5, 10]`。[矩阵乘](matmul-and-weights.md) `x·W` 就是 `x` 的第 1 个数乘 `W` 的第 1 行，加上第 2 个数乘第 2 行：$x \cdot W = 1 \times [1, 2] + 2 \times [5, 10] = [11, 22]$。两张卡用 TP 合算时，把 `W` **按行**切开：

- 卡 0 拿第 1 行，只算 $1 \times [1, 2] = [1, 2]$；
- 卡 1 拿第 2 行，只算 $2 \times [5, 10] = [10, 20]$。

这两份都是**部分和**：形状已经和完整结果一样，但每个位置只加了自己那一行的贡献，两份按位置相加才是 `x·W = [11, 22]`。于是两张卡各把自己的两块发给对方，收到后加进同位置：

```wiki-diagram
file: collective-communication
```

交换后两张卡都是 `[11, 22]`，每个数都加进了两张卡的贡献，这就是后文的 All-Reduce。本页分格图统一采用同一套画法：每张图从上往下分成「发之前 → 发 → 发之后」几格，**浅青色是原有数值，深青色是通信结果**。中间那格里每列是一张收数据的卡，块上方标明来源；**紫色箭头表示跨卡发送，灰色虚线表示留在本地，空白格仅占位**。

如果把 `W` 改成**按列**切，情况就不一样：卡 0 拿第 1 列 `[1, 5]`，算出 $1 \times 1 + 2 \times 5 = 11$；卡 1 拿第 2 列 `[2, 10]`，算出 $1 \times 2 + 2 \times 10 = 22$。每张卡得到的已经是完整结果里的一个数，两份只要拼起来，不用相加，这对应后文的 All-Gather。切法决定了算完以后是「加」还是「拼」。

判断时还要看数据的含义，不能只看形状：即使两张卡拿着同形状的张量，它们也可能是同一结果的部分和，需要按位置相加；也可能分别对应完整结果的不同片段，需要保留各片段原来的数值再拼接。

交换约定可以用三个问题分开：谁拿出数据（单卡还是全员）？到了对方手里是原样放下（收集）还是按位置相加（归约）？结果只给根卡、每卡同份，还是每卡各一份？后面八种操作正好各占一种组合，归约示意均用 `SUM`（按位求和）。输出归属不等于删掉发送方输入，输入缓冲是否原地复用由后端决定。

## 为什么算完还要等其他卡？

当一张卡只拿到结果的一部分时：缺了别人的分片，要收集；形状齐了但数值只是部分和，要归约；下一个计算在另一张卡上，要把输入送过去。下一步要用的数据尚未就绪时，计算就得等待通信。

真实部署里，一次前向要经过很多交接点：普通稠密层在 attention（注意力，读取历史信息）的输出投影后、MLP（多层感知机，逐位置前馈变换）的降维后各合齐一次；MoE 层还要为专家分发、返回和合并安排通信。高频逐层同步的通信组必须锁在机内高速互联（**HCCS**，华为芯片间高速互联总线，或 **Unified Bus** 统一互联总线）内，低频交接才适合跨机走 **RoCE**（基于以太网的 RDMA 远程直接内存访问网络，物理链路规格见[硬件带宽对照](hardware-devices.md#官方带宽规格能说明什么)与后文标尺）。

[TP](tensor-parallel.md) 分同一层的矩阵，[EP](expert-parallel.md) 分完整专家，[DP](data-parallel.md) 分请求或批次；它们决定谁负责计算。集合通信决定计算中间怎样交接数据。推理 DP 没有训练时的梯度同步，但在跨组共享专家或协同调度时仍需跨组交换专家输入和运行状态。

## 八种操作各让每张卡得到什么？

下面固定用 **4 张卡**演示，每张卡的数据切成 4 块（数为示意）。要求和的操作里，卡 $k$ 的 4 块是 `[1, 2, 3, 4]` 乘以 $10^k$：卡 0 是 `[1, 2, 3, 4]`，卡 1 是 `[10, 20, 30, 40]`，卡 2 是 `[100, 200, 300, 400]`，卡 3 是 `[1000, 2000, 3000, 4000]`。每张卡的数落在不同的数位上，加完一看就知道加进了谁：`11` 是卡 0 加卡 1，`1111` 是四张卡都加齐了。图中四张卡从左到右排成一行：卡 0、卡 1、卡 2、卡 3。

说到通信量时，固定 **$N$ 张卡，每张卡的输入张量为 $M$ 字节**；Broadcast 的 $M$ 专指根卡提供的数据大小，其他卡只准备同样大的接收空间。均分的操作要求相应维度可整除 $N$，数据类型一致。每种操作先用一句话说它做什么，再看图，最后说推理里谁在用它；它们的通信量与链路映射放到[后面](#通信量里的-n-和-m-到底数什么)统一比较。

图里每一步都按「每张卡直接发给需要它的卡」来画，只表示谁的数据最后到了谁手里。通信库可以换成分几轮传的算法，结果不变；[ring 一节](#ring-all-reduce-每一步在传什么)演示最常见的一种。

按上一节的三个问题，八种操作各占一格：

| 操作 | 谁拿出数据 | 到了对方手里 | 结果给谁 |
| --- | --- | --- | --- |
| Broadcast | 一张根卡 | 原样放下 | 每张卡同样一整份 |
| Scatter | 一张根卡 | 原样放下 | 每张卡各不相同的一份 |
| Gather | 每张卡 | 原样放下 | 只给根卡 |
| All-Gather | 每张卡 | 原样放下 | 每张卡同样一整份 |
| Reduce | 每张卡 | 按位置相加 | 只给根卡 |
| Reduce-Scatter | 每张卡 | 按位置相加 | 每张卡各不相同的一份 |
| All-Reduce | 每张卡 | 按位置相加 | 每张卡同样一整份 |
| All-to-All | 每张卡 | 原样放下 | 每张卡各不相同的一份 |

只差一格的两种最容易混：Broadcast 和 Scatter 只差整份还是各一份；All-Gather 和 All-to-All 都不相加，差在每张卡收到的一样还是不一样；Reduce-Scatter 和 All-Reduce 都相加，差在每张卡留一片还是拿整份。

下面的交互 3D 场景沿用这组数值。选择一种操作后，看上方保留的输入怎样到达下方接收位置；归约会先显示收到的数，再更新同位置的和。每条路线表示逻辑收发关系，逐条播放便于追踪，不规定通信库的真实包顺序。选择 Ring All-Reduce 可看四张卡每轮同时各发一块，依次完成三轮归约和三轮收集。

```wiki-scene
collective-communication
```

### Broadcast

**Broadcast 把指定根 `rank` 的一份数据复制给通信组的所有成员；其他成员原来的内容不参与组合。** 根是本次操作指定的来源，不必是全局 `rank 0`。

```wiki-diagram
file: collective-communication-broadcast
```

通信前只有根卡 0 有 `[1, 2, 3, 4]`，其余三张卡只有空的接收位置；通信后四张卡都有 `[1, 2, 3, 4]`。根的数据大小为 $M$，$N-1$ 张非根卡各收到 $M$，全组有效传输约 $(N-1)M$。各卡必须就根、长度和类型达成一致。

推理里，启动时用于通信器握手的广播、宿主机 CPU 上把执行计划交给 worker（每张卡上执行模型的进程）的消息广播，要与设备张量的 **HCCL**（Huawei Collective Communication Library，华为集合通信库）Broadcast 分开记账；流水线或 KV 广播（见 [KVPP](kvpp.md)）场景才会在设备间逐层发起张量 Broadcast。

### Scatter

**Scatter 把根卡的数据切成 $N$ 块，第 $k$ 块发给卡 $k$，每张卡只拿到属于自己的那一块。** 它和 Broadcast 都从根卡发出，区别只在发整份，还是切开后各给一块。

```wiki-diagram
file: collective-communication-scatter
```

通信前根卡 0 有 `[1, 2, 3, 4]`；通信后卡 1 拿到 `2`，卡 2 拿到 `3`，卡 3 拿到 `4`，根卡自己留第 0 块的 `1`，另外三块是它发出去的输入，不算它的结果。直接发送时，根卡发出 $N-1$ 块、每块 $M/N$，这里的 $M$ 是根卡的整份数据；其余卡各收一块。真实大模型推理中较少单独调用 Scatter，更多使用带归约语义的 Reduce-Scatter（其后半段正是这种「每人一块」）。

### Gather

**Gather 是 Scatter 反过来：每张卡各提供一块，全部送到根卡，按组内 `rank` 顺序排好；只有根卡拿到全部。**

```wiki-diagram
file: collective-communication-gather
```

通信前卡 $k$ 手里只有第 $k$ 块：卡 0 是 `1`，卡 1 是 `2`，卡 2 是 `3`，卡 3 是 `4`；通信后根卡 0 收齐 `[1, 2, 3, 4]`，其余卡没有新增内容。直接发送时，每张非根卡发出自己那一块，根卡收下 $N-1$ 块。让每张卡都得到这个结果，就是下一节的 All-Gather。

### All-Gather

**All-Gather 把每张卡提供的分片按组内 `rank` 顺序收齐，使每张卡都得到所有分片。** 从结果看，它等于先 Gather 再 Broadcast。拼接不改变元素数值，即使各片内容碰巧相同，也会按各自 `rank` 保留。

```wiki-diagram
file: collective-communication-all-gather
```

通信前卡 $k$ 只有第 $k$ 块；通信后四张卡都有 `[1, 2, 3, 4]`，中间一格每块上方标着它来自哪张卡。每卡贡献 $M$（这里的 $M$ 是每卡分片），最终得到 $NM$，其中新增的远端数据为 $(N-1)M$。在 ring 模型（每卡只向相邻卡逐轮传块，见[后文](#ring-all-reduce-每一步在传什么)）中，每轮转发一块，$N-1$ 轮后每卡发送、接收各 $(N-1)M$。

拼接可沿 token（分词后的基本位置单位）行、通道或词表维进行，必须说明是哪一维；它不等于把数值相加。推理里，词表出口 `lm_head` 用 All-Gather 拼回不同卡负责的词表分数，MoE 路径用它收集不同卡上的 token 行或跨 DP 组的完整批次输入。

### Reduce

**Reduce 把所有卡的同位置元素按指定运算归约，结果只给根卡。** 归约是把多份值组合成一份值，除了 `SUM`，还可使用接口支持的 `MAX`、`MIN` 等运算。

```wiki-diagram
file: collective-communication-reduce
```

这 4 张卡的数可以看成 4 份部分和：像开头那样把一层权重按行切给 4 张卡，每张卡算出的都是同一个结果的一部分。通信前四张卡各有 4 块；三张卡把 4 块都发给根卡 0，根卡按位置相加，得到 `[1111, 2222, 3333, 4444]`，每块的个、十、百、千位都是 1，说明四张卡的数都加进来了。其余卡手里没有结果。直接发送时，根卡要收下其余 $N-1$ 张卡的整份输入。

Scatter、Gather、Reduce 都只有一张根卡发出或收下。推理中下一步往往每张卡都要接着算，因此主干里高频出现的是后面四种：All-Gather、Reduce-Scatter、All-Reduce，以及按目的地交换的 All-to-All。前三种可以拆成「根操作 + 一次分发」来理解：All-Gather 的结果等于 Gather 后再 Broadcast，Reduce-Scatter 等于 Reduce 后再 Scatter，All-Reduce 等于 Reduce 后再 Broadcast。这里只说结果相同；下面的 ring 算法无需先集中到一张卡，实际通信库仍会按消息规模与拓扑选择实现。


### Reduce-Scatter

**Reduce-Scatter 对所有卡的同位置元素归约，再按约定分片，让每张卡只得到归约结果中属于自己的那一片。** 从结果看，它等于先 Reduce 再 Scatter；「先归约、后分片」描述逻辑结果，实现可以边传边归约，不需要先在每卡生成完整结果。

```wiki-diagram
file: collective-communication-reduce-scatter
```

第 $k$ 块从各卡发到卡 $k$ 相加，所以通信后卡 0 留 `1111`，卡 1 留 `2222`，卡 2 留 `3333`，卡 3 留 `4444`，四个数位都是 1，说明四张卡都加进来了；每张卡原来的另外三块只是发出去的输入，不算它的结果。每卡输入 $M$（这里的 $M$ 是完整张量），输出 $M/N$。ring 共 $N-1$ 轮，每轮发送 $M/N$，因此每卡发送约 $\frac{N-1}{N}M$。只在本卡把 `[1, 2, 3, 4]` 切开，既没有远端贡献，也没有完成 Reduce-Scatter。

它适合「先合齐数值，下一步仍按片计算」的布局：在[序列并行（SP，按 token 行切分中间激活）](sequence-parallel.md)中，行切矩阵后直接做 Reduce-Scatter，让各卡只保留自己负责的 token 行做归一化；在跨 DP 组的 MoE `ALLGATHER` 路径中，它把各 DP 组算出的专家部分和归约并按归属切回各自执行组。

### All-Reduce

**All-Reduce 把所有卡的同位置元素按指定运算归约，并让每张卡都得到完整结果。** 从结果看，它等于 Reduce 后再 Broadcast，也等于 Reduce-Scatter 后再 All-Gather；下图按后一种拆成两步。

这里以 `SUM` 为例：各成员输入是同形状的部分和，且 Reduce-Scatter 与后续 All-Gather 使用一致的分片规则时，两步组合才得到与 `SUM` All-Reduce 相同的逻辑结果。浮点数加法的先后顺序可能不同，因此逻辑结果等价不保证计算结果逐位相同。

```wiki-diagram
file: collective-communication-all-reduce
```

第 1 步和 Reduce-Scatter 一样，卡 $k$ 得到第 $k$ 块的和；第 2 步和 All-Gather 一样，卡 $k$ 把这块和发给其余每张卡。结束后四张卡都是 `[1111, 2222, 3333, 4444]`。每卡输入和输出都是 $M$ 字节，元素个数没有增加。

它适合矩阵分片产生的部分和：各卡先算自己的贡献，再合成同一份结果。[TP](tensor-parallel.md) 把一层的一对矩阵先按列、再按行切给各卡后，每张卡得到形状完整、数值只算了一部分的结果，一次 All-Reduce 就把它们加齐，正是开头两张卡的例子。以 `Qwen3-8B`（36 层稠密模型，隐藏宽度 `4096`，`BF16` 每元素 `2 B`）按常规 TP 运行为例，每层有 `o_proj` 与 `down_proj` 两处行切投影，整座主干每步触发 `72` 次 `All-Reduce`；CPU 侧的 DP 运行状态同步也会用轻量 `All-Reduce`（例如两个 `int32` 共 `8 B`）汇总各组是否仍有未完成请求或暂停共识。它在环上怎样一步步完成，见[下一节](#ring-all-reduce-每一步在传什么)。

### All-to-All

**All-to-All 让每张卡把输入按目的 `rank` 分块，分别送给对应的卡；每张卡接收所有来源发给自己的块。** 规则一句话：卡 $i$ 的第 $j$ 块发给卡 $j$，放进对方的第 $i$ 格。每个块只有一个目的地，操作本身不做求和。

```wiki-diagram
file: collective-communication-all-to-all
```

通信后卡 0 是 `[1, 10, 100, 1000]`，卡 1 是 `[2, 20, 200, 2000]`，卡 2 是 `[3, 30, 300, 3000]`，卡 3 是 `[4, 40, 400, 4000]`。把通信前四张卡的内容排成一张 $4 \times 4$ 的表，通信后正好行列互换。它和 All-Gather 的区别是：All-Gather 里每张卡收到的内容一样，All-to-All 里每张卡收到的是别人专门发给它的块。等分时每卡把 $M$ 切成 $N$ 份，其中 $M/N$ 留本地（图中卡 $k$ 的第 $k$ 块没动），其余 $\frac{N-1}{N}M$ 发出，最后仍持有 $M$ 字节。

推理里，[EP](expert-parallel.md) 把 token 送到持有被选专家的卡、算完再送回源卡，数据流就是这种按目的地交换。专家路由常用不等长的 **All-to-AllV**：每对来源和目的地约定不同长度。此时卡 $i$ 的发送量是发给其他卡的各块之和，输出大小由收到多少决定，不能套用等分公式。MoE 还会在通信前把一个 token 复制给多个被选专家；复制因子属于路由，不是 All-to-All 自带的行为。昇腾上的通算协同快路径 **MC2**（计算与通信协同融合实现）同样承担这类定向派发和返回，见 [MC2](#mc2)。

最后，**Send/Recv** 不属于集合通信：指定的发送者发、指定的接收者收，例如卡 0 发 `[1, 2]`，卡 1 收 `[1, 2]`，其他成员不必参与这一条消息。前面的 Scatter、Gather、Reduce 虽然只有根卡一方收齐或发出，仍是组内集合操作。[流水线并行（PP）](pipeline-parallel.md)用点对点通信连接相邻层段；真实接口还支持交接元数据、多个张量及可选的组内切片重组。

## ring All-Reduce 每一步在传什么？

上一节的图里，一步之内每张卡要同时跟其余每张卡收发。ring（环）是另一种常见的安排：$N$ 张卡首尾相连成一圈，每一步每张卡只把 1 块发给环上的下一张卡（最后一张的下一张是卡 0），同时从上一张卡收 1 块。All-Reduce 在环上分两段走：

1. 前 $N-1$ 步做 Reduce-Scatter：每张卡把一块发给下一张，对方把它加进自己同位置的那一块；下一步，对方再把刚加过的这块接着往下传。一块每经过一张卡就多加进一张卡的数，传满 $N-1$ 次就加齐了。
2. 后 $N-1$ 步做 All-Gather：每张卡把手里加齐的那块沿环传一圈，收到就直接覆盖。

```wiki-diagram
file: collective-communication-ring
```

跟着卡 0 的第 0 块走一遍：第 1 步它发到卡 1，卡 1 的第 0 块变成 $1 + 10 = 11$；第 2 步发到卡 2 变成 `111`；第 3 步发到卡 3 变成 `1111`，四张卡的数全部加齐（图里变成深色）。另外三块同时在环上错开一格做同样的事，3 步后每张卡各握有一块加齐的结果（卡 0 的 `2222`、卡 1 的 `3333`、卡 2 的 `4444`、卡 3 的 `1111`）。第 4–6 步再把这四块沿环传一圈，每张卡就都拿到 `[1111, 2222, 3333, 4444]`；最后一格里的圆圈数字标出了该块在第几步收到。

为什么要这样绕一圈：每一步每张卡只发 1 块、只收 1 块，没有哪张卡要一次收下所有人的数据，环上每一段链路同时在用。把示意换成一般的 $N$ 和 $M$：把 $M$ 分成 $N$ 块，先用 $N-1$ 轮完成分块归约，再用 $N-1$ 轮收齐各块；每轮发送 $M/N$，所以每卡发送量满足：

$$V_{\text{ring, send}} = 2 \times \frac{N - 1}{N} M \xrightarrow{N = 4} 2 \times \frac{4 - 1}{4} M = 1.5 M$$

公式中的系数 $2$ 来自前后两个阶段，不是把发送和接收重复相加。卡数越多，$2(N-1)/N$ 越接近 $2$，每张卡发出的量大约是自己输入数据的两倍，几乎不随卡数增长。把图中 4 张卡（每卡整份输入 $M$ 对应 `4 块`）的账单拆开对照如下：

| 阶段与统计项 | 步数与单步块大小 | 占每卡整份输入 $M$ 的比例（`4 块` 示意） |
| --- | --- | --- |
| 单步每卡发出 | 每步固定发出 `1 块` | $M \div 4 = 0.25 M$（`1 块`） |
| 第 1 阶段：`Reduce-Scatter` | $(4 - 1) = 3$ 步 $\times (M \div 4)$ | $0.75 M$（发出 `3 块`） |
| 第 2 阶段：`All-Gather` | $(4 - 1) = 3$ 步 $\times (M \div 4)$ | $0.75 M$（发出 `3 块`） |
| **两阶段每卡共发出** | **$2 \times (4 - 1) \div 4 \times M$** | **$1.5 M$（共发出 `6 块`）** |

若各卡有同形状部分和 $Y_i$，完整结果为 $Y = \sum_i Y_i$。**Reduce-Scatter 后接 All-Gather**，在相同分片规则和理想算术下，与一次 All-Reduce 的逻辑结果相同：先各留 $Y$ 的一片，再每卡收齐 $Y$。这里第二步每卡输入已经是 $M/N$，因此两步每卡发送量相加仍为 $2\frac{N-1}{N}M$。浮点加法次序可能改变末位数值，逻辑等价不保证逐位相同。

如果后续计算只用本片，就可推迟 All-Gather，减少中间完整张量的驻留；这也是理解[序列并行](sequence-parallel.md)的基础。All-Gather 之后本地求和也能得到归约数值，但会先复制全部输入，成本不同，不能混淆两种操作的定义。序列并行分 token 的中间表示，[上下文并行（CP）](context-parallel.md)分历史位置及其相关计算；两者都要先确认下一阶段需要完整表示、哪些历史数据或哪些局部注意力结果，才能选择收集与归约的位置。

## 通信量里的 N 和 M 到底数什么？

先区分三本账。**逻辑载荷**是传给操作的张量或分片大小；**每卡发送量**是算法执行中这张卡送出去的有效数据；**全组传输量**把所有卡的发送量相加，每次发送只计一次，不再把接收重复加进去。表中按均衡 ring（每卡向相邻卡逐轮传块）、直接交换或无重复转发的树形广播估算，忽略协议头、对齐、重传和物理链路跳数。它们是解释成本的模型，实际 HCCL（华为集合通信库）选用的算法可不同。

| 操作 | 每卡输入 → 输出 | 每卡发送量 | 全组传输量 | 按完整张量 $S$ 换算 |
| --- | --- | --- | --- | --- |
| All-Reduce | $M \to M$ | $2(N-1)M/N$，ring | $2(N-1)M$ | $S = M$，每卡发 $2\frac{N-1}{N}S$ |
| All-Gather | $M \to NM$ | $(N-1)M$，ring | $N(N-1)M$ | $S = NM$，每卡发 $\frac{N-1}{N}S$ |
| Reduce-Scatter | $M \to M/N$ | $(N-1)M/N$，ring | $(N-1)M$ | $S = M$，每卡发 $\frac{N-1}{N}S$ |
| All-to-All | $M \to M$，等分交换 | $(N-1)M/N$，直接交换 | $(N-1)M$ | $S = M$，每卡发 $\frac{N-1}{N}S$ |
| Broadcast | 根 $M \to$ 每卡 $M$ | 依树位置不同；全组平均 $(N-1)M/N$ | $(N-1)M$ | $S = M$，同左 |

**除最后一列外，表中的 $M$ 一律按每卡输入计**。所以 All-Gather 的 $M$ 是每卡分片的大小，Reduce-Scatter 的 $M$ 是完整张量的大小；直接横比这两行，会误以为收集比分片归约贵 $N$ 倍。外部资料常按完整张量 $S$ 计：All-Gather 的 $S$ 是收齐后的输出 $NM$，其余四种的 $S$ 就是每卡输入 $M$。换成 $S$ 后，All-Gather、Reduce-Scatter 和等分 All-to-All 的每卡发送量都是 $\frac{N-1}{N}S$，All-Reduce 正好是前两者之和 $2\frac{N-1}{N}S$。

拿本页 4 张卡、每卡 4 块的例子代一次：All-Gather 每卡输入 1 块（$M = 1$），每卡发 `3` 块；Reduce-Scatter 每卡输入 4 块（$M = 4$），每卡也发 `3` 块。换成完整张量 $S = 4$ 块，两者都是 $\frac{N-1}{N}S$；All-Reduce 是两者之和 `6` 块，即 ring 一节的 $1.5 M$。前四行在均衡模型下每卡收发相等（问“发+收”须乘二）；Broadcast 每个非根卡收 $M$，根直发时发 $(N-1)M$，树形实现由中间卡转发，不能把全组均值当成根发送量。$N=1$ 时无需跨卡传输；Scatter、Gather、Reduce 的直接发送量见各自小节。

算清每卡发送量后，还要对照物理链路的带宽悬崖安排并行策略（硬件理论峰值见[昇腾四族硬件体系](hardware-devices.md#官方带宽规格能说明什么)，也可直接打开[芯片互联数据流 3D 视图](#/hardware?level=4&flow=interconnect)与[8 卡服务器主板 3D 拆解](#/hardware?level=2)查看片外互联与板内通道）。以华为《Atlas 800T A2 训练服务器 技术白皮书》标称值为参照，机内每颗处理器经 7 条 **HCCS** 链路聚合提供 `392 GB/s` 理论带宽（昇腾 950 演进为 **Unified Bus**，Atlas A3 SuperPoD 扩展超节点高速池）。跨出单机走 **RoCE**（基于以太网的 RDMA 远程直接内存访问）时，单个 `200GE` 端口线速仅折 `25 GB/s`（未扣协议开销），存在 **10 倍以上**带宽落差。下图自上而下把五大原语的完整张量 $S$ 单卡发送量、机内高速域与跨机 RoCE 的等比例带宽悬崖以及昇腾 `HCCL / MC2 / ALLGATHER` 路由收在一张蓝图里：

```wiki-diagram
file: coll-comm-fig-hccs-vs-roce
```

因此，每层执行 2 次阻塞 `All-Reduce`（外加词表 `All-Gather`）的 **TP**，以及拆为 `Reduce-Scatter + All-Gather` 的 **SP**，应优先锁在单机 `HCCS / Unified Bus` 或超节点高速域内。跨机 `RoCE` 更适合承载只在层段边界异步交接激活的 **PP**（`isend/irecv`）、请求级独立的 **DP**（仅做几字节 CPU 状态归约），或单机装不下全部专家时的跨机 **EP**。

### Ascend 910B3 真机标尺：TP=4 HCCS All-Reduce 微基准与理论峰值落差

把前面的 ring 公式与标称 `392 GB/s` 理论规格落到真实硬件上，能立刻看清“理论端口峰值”与“单次集合操作有效带宽”之间的差距。在 `Ascend 910B3`（`CANN 9.1.0` + `vllm-ascend v0.30.0`，完整证据见 [Ascend 910B3 实测基线](../sources/ascend-910b3-measured-baseline.md)）的独立 `TP=4` HCCL 微基准中，构造行并行矩阵乘 `[2048, 1024] × [4096, 1024]ᵀ`（`BF16` 输出 `[2048, 4096]`，单次逻辑载荷 $M = 16\text{ MiB}$）紧接 `hcom_allReduce_`，两轮采样实测如下：

| 910B3 `TP=4` 微基准观测项（`M=2048, N=4096`, `BF16`） | 实测读数 | 对应口径与物理含义 |
|---|---|---|
| 单卡对照 `MatMulV3`（`[2048, 4096] × [4096, 4096]ᵀ`） | `256.12 ~ 257.10 µs`（均值 **`256.61 µs`**） | `AI_CORE / 20`，`cube_utilization` `96.82% ~ 97.01%` |
| `TP=4` 分片 `MatMulV3`（`[2048, 1024] × [4096, 1024]ᵀ`） | `70.66 / 70.48 µs`（均值 **`70.57 µs`**） | 相对单卡仅省下约 **`186 µs`** 计算耗时 |
| 紧随其后的 `hcom_allReduce_` | **`525.10 / 522.66 µs`** | `step_trace_time` 两步通信合计 `1,047.76 µs`，通信重叠 **`0.0 µs`**（计算合计 `283.18 µs`，Stage `2,716.50 µs`） |
| 链路类型、环网 transit 与有效带宽 | 走机内 **`HCCS`**，单次 transit **`25.165824 MB`**，聚合 **`17.71 ~ 17.74 GB/s`** | `0→1/2/3` 矩阵样本 **`17.63 ~ 17.93 GB/s`**；`25.165824 MB` 恰好等于 $2 \times \frac{4-1}{4} \times 16\text{ MiB} = 24\text{ MiB}$（十进制 MB 计） |

这组真机轨迹把三条容易被忽视的工程边界摆上了台面：

1. **标称峰值不能直接拿来除载荷估时延。** 尽管 A2 标称 7 链聚合 `392 GB/s`，但针对单次 `16 MiB` 的四卡 `All-Reduce`，受四卡间实际可用链路数、归约计算与协议启动开销影响，实测聚合带宽 `17.71 ~ 17.74 GB/s`（通信矩阵 `0→1/2/3` 边样本 **`17.63 ~ 17.93 GB/s`**）。同时须注意：通信矩阵呈现的是该消息尺寸与统计分母下的链路观测，其本身不足以唯一反推 HCCL 内部选用的具体集合算法。
2. **微基准未重叠归约已盖过计算节省，但线上服务态重叠度与分项份额仍待实测。** 在 `M=2048` 独立微基准中，单次分片计算省下 `~186 µs`，一次未重叠 `HCCS` `All-Reduce` 却付出 `~524 µs`（`0.0 µs` 重叠为该独立 `16 MiB` 微基准的观测值）。放回 36 层 `Qwen3-8B` 服务态，启用多卡 TP 时源码每批存在 `36 × 2 = 72` 个行并行归约位置；实测 `TP=1 → 8` 在 `c ≤ 16` 呈现单调负扩展（`c=16` 吞吐 `195.28 → 160.38 tok/s`，详见 [Tensor Parallel 负扩展剖析](tensor-parallel.md#ascend-910b3-实测qwen3-8b-从-tp1-扩到-tp8-为何出现负扩展)），线上服务态的通信重叠度与固定显存占比下 KV 池布局嫌疑的各自时延份额均待线上设备时间线拆分。务必守住载荷口径：单 token Decode（`c=1`）每次归约仅 `[1, 4096] × 2 B = 8 KiB`（`c=16` 为 `128 KiB`），绝不能拿 `16 MiB` 微基准的 `525.1 µs × 72` 去算单 token 耗时。
3. **A2 上 `EP=4/8` 选 `ALLGATHER` 路线，但跨 DP 的 `All-Gather / Reduce-Scatter` 受 `dp_size > 1` 门槛控制。** 在 `v0.30.0` 的 A2 硬件画像（`CAPACITY_AND_EXPERT_DENSITY`）下，无 **LoRA**（低秩微调适配器）时需要 `ep_world_size >= 16` 才进入 `MC2`；因此 910B3 上 `Qwen3-30B-A3B` 的 4 卡 `TP4+EP4`（`DP=1`）与 8 卡 `DP2+TP4+EP8`（`DP=2`）均按源码选 **`ALLGATHER` 策略**（而非 `All-to-All` 或 `MC2`）。但 `prepare_finalize.py` 中的跨 DP `all_gather`（收集隐藏向量与路由分数）与 `_finalize_with_dp_group` 里的跨 DP `reduce_scatter` 均显式受 `if self.moe_config.dp_size > 1:` 门槛控制：**四卡 `TP4+EP4`（`dp_size = 1`）不执行这段跨 DP 通信，也无空闲 DP 假批陪跑；只有八卡 `DP2+TP4+EP8`（`dp_size = 2`）才进入跨 DP 的 `All-Gather / Reduce-Scatter` 与空闲 DP 同步推进。**

> **实测口径边界**：上述实测仅覆盖 `Ascend 910B3` 单机 `TP=4` HCCS `16 MiB` `All-Reduce` 独立微基准与 `Qwen3-8B` 服务态吞吐实录；其余集合原语（`All-Gather` / `Reduce-Scatter` / `All-to-All` / `Broadcast` / `MC2`）的单算子带宽以及跨机 `RoCE` 真实通信 trace 目前均暂无本站 `Ascend 910B3` 真机实测。


## MoE 通信路线：MC2 与 AllGather

### MC2

**MC2 是昇腾的一类计算与通信协同融合实现，不是第九种集合通信语义。** 普通集合通信只定义数据如何从输入变成输出；MC2 可以把分块计算与通信安排成相互重叠的流水，让已经就绪的块先传或先算，它仍需要通信组、数据传输和同步条件。

在 MoE 路径里，**dispatch**（派发）按选中的专家把输入发给持有卡，**combine**（收回）把专家结果送回源 token 所在卡并按路由权重组合。它在数据流上属于按目的地交换，但叠加了量化、重排、路由权重与有效行标记，因此不能把一次 MC2 调用直接等同于一次等长 All-to-All，也不能假定底层必然调用 `HcclAlltoAll`。一个 token 交给多个专家产生的多份副本来自上层路由选择，All-to-All 本身只按目的地交换交给它的数据，不会自动复制副本。

在 `v0.30.0` 基线下，`select_moe_comm_method` 按四族昇腾硬件画像自动在 **MC2**、**ALLGATHER**、**ALLTOALL** 与 **FUSED_MC2** 之间选路：

- **MC2 路线**：满足硬件画像的专家密度、EP 规模与当前批 token 容量门槛（例如 Atlas A2 要求无 LoRA、每卡专家数 $\le 24$、$\text{EP} \ge 16$ 且批宽 $\le$ 容量上限）时进入，通过 `npu_moe_distribute_dispatch_v2` / `combine_v2`（或无 `v2` 后缀接口）将派发、本地分组矩阵乘与收回做流水重叠，最后在 TP 组内拼回行布局并合齐共享专家部分和。
- **ALLGATHER 路线**：不满足 MC2 门槛（例如 A2 单机 4 卡/8 卡跑 `Qwen3-30B-A3B`，或双机大批次越过容量门槛）时走该路线。注意名称区别：**ALLGATHER** 是整条 MoE 通信路线名，不是只调用一次 `All-Gather`——当 `dp_size > 1` 时，它先在跨机 DP 组做两次 `All-Gather` 收齐隐藏向量与路由分数，本地算完所属专家后经 DP `Reduce-Scatter` 归约并交回各组行布局，再与共享专家结果一起做机内 TP `All-Reduce`。

> **延伸对照（双机 16 卡混合部署全账）**：固定双机 `2×Atlas 800 A2`（`TP8 / DP2 / EP16`）下 `GLM-5.3-Flash` 主干 `218` 个通信调用边界、均衡 ring `57,344 B` 估算及大批次 `Reduce-Scatter` 载荷切换全账，统一归档于 [GLM-5.3-Flash 分册四：双机 TP8/DP2/EP16 组网、通信账与并行耦合](glm-5-3-flash-parallel-comm.md#双机-16-卡通信域218-个同步边界与-hccl-缓冲账)。

## 常见误解

先用双卡分格算例把 `All-Reduce`（求和保形）与 `All-Gather`（拼接扩容）的语义拆清，再逐条复核现场高频混淆点：

```wiki-diagram
file: coll-comm-fig-myths
```

- **“All-Gather 就是求和，或者 All-Reduce 会把张量形状压小。”** All-Gather 保留各来源元素并拼接（$M \to NM$）；All-Reduce 按指定运算合齐同位置数值，输入输出形状都是 $M$。
- **“Reduce-Scatter 就是本地切片。”** 输出每一片都包含所有参与者在该位置的归约贡献，只切本卡张量没有合入远端部分和。
- **“All-to-All 给每个人一份完整输入。”** 每个目的地拿到的只是各来源专门切给它的那一块。
- **“MC2 取代了 HCCL 和所有集合通信，或 `ALLGATHER` 策略只调一次 All-Gather。”** MC2 改变通算组织方式，其前后仍可包含 TP `All-Gather` 与 `All-Reduce`；而 `MoECommType.ALLGATHER` 在 `dp_size > 1` 时包含两次 `All-Gather`、一次 `Reduce-Scatter` 与一次 `All-Reduce`。
- **“创建通信组不占显存，或者同成员通信组每次都会重开一套缓冲。”** HCCL 通信域初始化时会预留设备中转缓冲（挤压 KV cache 预算），而 `v0.30.0` 的 `HcclPgRegistry` 会按复用域合并相同成员与选项的底层组，详见 [HCCL 缓冲页](hccl-buffer.md)。
- **“异步返回就能读输出，或者 All-Reduce 一定走 ring 且必开新显存。”** 异步提交只允许主机继续派发工作，消费输出前须等待 `handle` 与设备流依赖；ring 只是成本估算模型，实际 HCCL 可选其他算法，存储上 `DeviceCommunicatorBase.all_reduce` 原位写回输入缓冲，独立 `PyHcclCommunicator` 也可另开输出。

## 通信入口映射与 HCCL / 缓冲专页分工

集合操作没有统一的“开启通信”总开关，模型切分方式与通信器路径决定在哪里调用。同一进程可同时属于 TP、DP、EP 多个通信组，核对日志时先确认通信组再看 `rank`。昇腾文档里常省略连字符，C API 与 `v0.30.0` Python 入口对照如下：

| 本页术语 | HCCL 操作 / C API | `v0.30.0` 主基线源码入口与说明 |
| --- | --- | --- |
| All-Reduce | AllReduce / `HcclAllReduce` | `GroupCoordinator.all_reduce` → `DeviceCommunicatorBase.all_reduce` → 原位 `dist.all_reduce` |
| All-Gather | AllGather / `HcclAllGather` | `GroupCoordinator.all_gather` → `dist.all_gather_into_tensor`；MC2 finalize 用 `dist.all_gather` |
| Reduce-Scatter | ReduceScatter / `HcclReduceScatter` | `GroupCoordinator.reduce_scatter` → `dist.reduce_scatter_tensor`（要求切分维整除组规模） |
| All-to-All | AlltoAll / `HcclAlltoAllV` | MoE 变长交换由 `moe_utils.async_all_to_all` 调 `dist.all_to_all_single` |
| Broadcast | Broadcast / `HcclBroadcast` | 张量 `dist.broadcast`；独立 `PyHcclCommunicator.broadcast` 亦提供包装（存在该类不代表主干默认经过它） |

在建组阶段，`GroupCoordinatorPatch` 通过 `create_hccl_pg_options` 按组名配置 `hccl_buffer_size`（`mc2` 组返回 `None` 改走 `HCCL_BUFFSIZE`），再经 `HcclPgRegistry`（`make_hccl_pg_key` 与 `_acquire_hccl_group`）按复用域去重底层 HCCL 组。通信底座三篇专页的分工界线如下：

| 通信专页 | 负责的核心问题 | 与本页的分工界线 |
| --- | --- | --- |
| **本页（通信基础）** | 八种原语数学语义、ring 流量公式、并行映射与 MC2/ALLGATHER 选路 | 解决「发什么、发多少、为什么锁机内」 |
| [CANN 与 HCCL](cann-hccl.md) | Worker 多域初始化、`HCCL_OP_EXPANSION_MODE`、四步网络预检、QoS 与三层超时 | 解决「怎么建组、怎么选展开模式、跨机怎么排障」 |
| [HCCL 缓冲](hccl-buffer.md) | `HCCL_BUFFSIZE` 五分支分配、`HcclPgRegistry` 去重、`non_torch` 显存账与 MC2 窗口 | 解决「通信域扣掉多少 KV 显存、窗口不够何时拦截」 |

## 生产边界与防坑速查表

| 场景 / 常见坑点 | `v0.30.0` 主基线边界与行为 | 工程处置与核验要点 |
| --- | --- | --- |
| **跨机切 TP 或拿标称峰值除载荷估时延** | A2 机内 HCCS 7 链标称 `392 GB/s`，跨机单口 `200GE RoCE` 仅折 `25 GB/s`；910B3 四卡 `16 MiB` 微基准实测仅 `17.71 ~ 17.74 GB/s` | 高频逐层 TP/SP 锁在机内 HCCS / 超节点 UB 域；估时延看真机微基准与通信 trace，不拿峰值直除 |
| **混淆 `All-Gather` 与 `Reduce-Scatter` 的公式口径 $M$** | 以每卡输入记 $M$ 时，All-Gather 输入是单卡分片（输出 $NM$），Reduce-Scatter 输入是完整张量（输出 $M/N$） | 跨操作横向对比一律换算到完整张量 $S$ 口径：两者每卡均发 $\frac{N-1}{N}S$，All-Reduce 为 $2\frac{N-1}{N}S$ |
| **跨机 RoCE 下同时开启 `PP > 1` 与 `DP > 1` 跑 MoE** | `MoeDistributeDispatch` 不支持跨节点 RoCE 的 `PP+DP` 混配，且 Python 启动阶段无 `assert` 拦截 | 跨机 RoCE 部署 MoE 务必保持 `PP=1` 或 `DP=1`，避免运行期通信挂起 |
| **误把 `dp_size > 1` 跨 DP 通信套到单机 `DP=1` EP 上** | `ALLGATHER` 路径的跨 DP `all_gather` / `reduce_scatter` 受 `if dp_size > 1:` 保护，4 卡 `TP4+EP4`（`DP=1`）不执行 | 排查 MoE 通信时先核 `dp_size` 与 `select_moe_comm_method` 实际选路，勿把四卡与八卡通信账混算 |
| **成员顺序、张量长度或设备绑定不一致** | 同组调用次序/长度不匹配会死等；`Reduce-Scatter` 要求切分维整除 `world_size`；`PyHcclCommunicator` 要求张量位于绑定设备 | 变长 `All-to-AllV` 逐对核对 `input/output_split_sizes`；出现挂起优先合并全组首错日志排查 |

## 对照源码

### 源码位置

- **语义、文档与硬件峰值依据**：昇腾 HCCL 操作定义与 C API 见华为官方文档[S1]，PyTorch 分布式原语契约见官方文档[S2]；MC2 分块流水重叠与小块效率边界见 CANN 8.2《Ascend C 最佳实践》[S3]；A2 7 链聚合 `392 GB/s` HCCS 与 `200GE` RoCE 规格见华为技术白皮书[S4]。
- **上游 vLLM 通信器、点对点与 DP 控制面（`v0.30.0`）**：`GroupCoordinator` 与 `DeviceCommunicatorBase` 的 `all_reduce / all_gather / reduce_scatter` 入口见 `parallel_state.py` 与 `base_device_communicator.py`[C5][C6]；PP 点对点字典收发（`isend_tensor_dict / irecv_tensor_dict`）与 DP CPU 控制面归约（`has_unfinished_dp` 用 `MAX`、`sync_dp_state` 用 `SUM`、`sync_kv_cache_memory_size` 用 `MIN`）见 `parallel_state.py` 与 `config/parallel.py`[C7][C8]。
- **昇腾 `v0.30.0` 通信封装、组去重与 MoE 选路**：`NPUCommunicator`、`PyHcclCommunicator` 与 MoE 变长 `moe_utils.async_all_to_all` 见[C9][C10][C11]；`GroupCoordinatorPatch`、`create_hccl_pg_options` 与 `HcclPgRegistry` 去重逻辑见 `patch_distributed.py` 与 `utils.py`[C12][C13]；四族 `HardwareProfile`、`select_moe_comm_method`、`enable_prefill_mc2 / enable_fused_mc2` 及 `prepare_finalize.py` 中受 `dp_size > 1` 保护的跨 DP `all_gather / reduce_scatter` 见[C14][C15][C16][C17]。
- **跨四版本演进（`v0.30.0` → `v0.32.0rc` → `v0.34.0` → `main`）**：上游 `v0.32.0rc` 新增 `reduce_scatterv_into_output`、昇腾修复 A5 `ep_world_size` 排除 `PP` 因子、`v0.34.0` 起 `pp_broadcast` 显式接入 `create_hccl_pg_options`、`enable_fused_mc2` 扩展至 `{0, 1, 2, 3}` 以及上游 `sync_dp_state` 迁入带超时的 `cpu_all_reduce_` 的源码锚点详见上方版本切片。
- **真机实测与推导口径**：`Ascend 910B3` `TP=4` HCCS `16 MiB` 微基准（`525.10 / 522.66 µs`、`0.0 µs` 重叠、单次 transit `25.17 MB`、聚合 `17.71 ~ 17.74 GB/s`、矩阵样本 `17.63 ~ 17.93 GB/s`、单卡 `MatMulV3` `256.61 µs`）与 `Qwen3-8B` `TP=1→8` 负扩展原始记录见 `rawSources`[M18][M19]；均衡 ring 公式与单口 `25 GB/s` 换算为静态推导[D]，分格图与 3D 数值为教学示意[A]。待核：其余原语（`All-Gather` / `Reduce-Scatter` / `All-to-All` / `Broadcast` / `MC2`）的单算子实测带宽、线上服务态重叠度及跨机 RoCE 真实通信 trace 目前均暂无本站 `Ascend 910B3` 真机实测[I]。
