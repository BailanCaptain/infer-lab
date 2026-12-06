---
id: block-table
title: Block Table：请求里的第几个位置，落在缓存池的哪一格
type: concept
origin: gap
summary: >-
  block table（块表）是一张整数表：一行对应批次里的一条请求，第 i 格记着它的第 i 个块在缓存池里的块号；worker
  每步按它把位置换算成槽位（slot_mapping），注意力算子也按它逐块读历史。标准单组模型（如 Qwen3-8B）全层共用一张表；多缓存组混合模型则按组分表并可把大分配块零搬运展开为内核块。
aliases:
  - Block Table
  - BlockTable
  - MultiGroupBlockTable
  - 块表
  - 块映射表
  - 逻辑块号
  - 物理块号
  - slot mapping
  - 槽位映射
chapters:
  - '02'
sources:
  - 'https://arxiv.org/abs/2309.06180'
  - 'vllm-ascend@c09d3e20:docs/source/developer_guide/Design_Documents/ModelRunner_prepare_inputs.md#L49-L62'
  - 'vllm-ascend@c09d3e20:docs/source/developer_guide/Design_Documents/ModelRunner_prepare_inputs.md#L153-L196'
  - 'vllm@ced6857a:vllm/v1/worker/block_table.py#L57-L260'
  - 'vllm@ced6857a:vllm/v1/worker/block_table.py#L288-L410'
  - 'vllm@ced6857a:vllm/v1/worker/gpu_input_batch.py#L348-L550'
  - 'vllm@ced6857a:vllm/v1/worker/gpu_input_batch.py#L582-L735'
  - 'vllm@ced6857a:vllm/v1/worker/utils.py#L330-L390'
  - 'vllm@ced6857a:vllm/v1/core/kv_cache_manager.py#L35-L85'
  - 'vllm@ced6857a:vllm/v1/core/kv_cache_coordinator.py#L66-L120'
  - 'vllm@ced6857a:vllm/v1/core/block_pool.py#L143-L203'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/block_table.py#L22-L165'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/block_table.py#L290-L529'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/v2/block_table.py#L29-L114'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/model_runner_v1.py#L1295-L1315'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/model_runner_v1.py#L1615-L1640'
  - 'vllm-ascend@c09d3e20:vllm_ascend/utils.py#L1482-L1554'
  - 'vllm-ascend@c09d3e20:vllm_ascend/platform.py#L389-L426'
  - 'vllm-ascend@c09d3e20:vllm_ascend/attention/utils.py#L284-L318'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ascend_config.py#L240-L265'
verified:
  - releases/v0.30.0
evidence: C
relations:
  - to: paged-attention
    kind: builds-on
    note: PagedAttention 将显存池切成定长物理块按需借还，块表负责把逻辑块号翻译成物理块号
  - to: kv-cache
    kind: builds-on
    note: 块表与槽位映射决定新 token 的历史 K、V 实际写入和读取哪一格缓存
  - to: kv-cache-spec
    kind: builds-on
    note: 多缓存组如何编排及 block_size 含义由缓存规格定义，块表按组维护并展开内核块号
contradicts: []
updated: '2026-12-03'
legacyAnchors:
  异构旗舰对照glm-53-flash-的五张块表与块长展开: 多缓存组与两层块长分配块和内核页为什么可能不同
  混合模型的五张块表与两层块长展开: 多缓存组与两层块长分配块和内核页为什么可能不同
  放到-glm-双机r1-的-15-个块号进了哪几张表: 多缓存组与两层块长分配块和内核页为什么可能不同
  r1-的-15-个块号分别写进哪几张表: 多缓存组与两层块长分配块和内核页为什么可能不同
rawSources:
  - >-
    raw/sha256-09d9fe34460514f6a6c15a0c2b458d5d0989c7e35abbd7d6f08ae3b7be89359a.md
  - >-
    raw/sha256-60066a112b62266d1a64ee662bb2e7c96078f0778d6fcd89bdc26d5fc7f58546.md
  - >-
    raw/sha256-a9a1d51dedc32b21b632436524adce0ff490e3ad1e64ccc33b64b2b4c98864d8.md
---

## 请求里的第 p 个位置，KV 该写进缓存池的哪一格？

**block table（块表）是一张整数表：一行对应这一批里的一条请求，第 i 格记着「这条请求的第 i 个块，落在缓存池的第几号块上」。** [KV cache](kv-cache.md) 是每一层为已经算过的位置留下的历史状态，新 token 读它就不必重算旧位置。

存这些状态的设备显存（HBM，高带宽显存）事先切成一个个等长的**块**，每块装固定个数的位置。整片显存叫**缓存池**，每块有一个编号叫**块号**。一条请求分到哪几块，由它推进到哪里、池里当时哪块空着决定，事先写不死；块表就是记这笔账的地方。

有了块表，「第 p 个位置写到哪」只剩两步：先算它是这条请求自己的第几块、块里第几格，再到表里查那一块在池里的编号。请求自己从 0 往后数的块序号叫**逻辑块号**，池里的编号叫**物理块号**（下文直接叫块号）；块表是这两种编号之间唯一的翻译。

```wiki-diagram
file: block-table
```

图里一块只装 4 个位置，只为了手算方便；标准模型 `Qwen3-8B`（昇腾默认块长 `128`）与多缓存组模型的真实块长都在后文展开。读图分三步：

1. **拆位置。** 位置 6 除以块长 4，商 1、余 2：它在这条请求的逻辑块 1 里，块内偏移 2。
2. **查表。** 到这条请求那一行的第 1 格，读出块号 2。
3. **算槽位。** 池里的格子从块 0 起连续编号，块 $b$ 的第 $j$ 格编号是 $b \times \text{块长} + j$。块 2 的第 2 格就是 $2 \times 4 + 2 = 10$。这个统一编号叫**槽位**（slot），新 token 的 K、V 就按它写进缓存。

注意第 3 步用的是块内偏移，不是完整位置：写成「块号 × 块长 + 6」，一过第一块就会写到别人的格子上。

同一条请求的三个块在池里是 7、2、9，互不相邻，中间夹着别的请求的块。表里的顺序就是这条请求读历史的顺序，和块在显存里挨不挨着无关。在这个普通分页示例里，查表定位后的写入只更新槽位里的缓存内容；只要还在使用已分配的块，表里的块号本身不会改变——缓存内容更新与块表映射更新是两件事。

下面先追踪一次写入：**位置 6 属于 4–7 这一组，查表得到块 2，再找到其中第 3 行（对应 0 起算的偏移 2）。** 蓝色的一行落进去后留在原位，块表仍是 `[7,2,9]`，变的是缓存内容。K、V 在图中各取两个示意通道，位置 p 的一行依次为 `[p,p+1,p+2,p+3]`；块 9 已预留但尚未写入。

画面接着演示共享与释放：把刚才这条生成任务称为**请求 A**，新来的另一条称为**请求 B**。B 共用已算好、内容与身份都匹配的完整前缀块 7，两条关系线连到同一块；蓝色行所在的块 2 仍由 A 单独使用。随后 A、B 依次结束，只有没有请求再用的块才能归还（空闲不等于擦除，旧内容等到重新分配时再失效或覆盖）。全程使用同一个缓存池，不复制数据，也不切换场景。

```wiki-scene
inference-mechanism:1
```

## 为什么要一张表？代价在哪？

**因为请求开始时，没人知道它最终会写多长。** 不查表，就只能让每条请求的历史在显存里连成一段；这段要多长，只能按上限预留。以标准模型 **`Qwen3-8B`** 为例，它的默认上下文上限是 `40,960` 个位置，按昇腾默认块长 `128` 换算需要 `320` 个块；如果一条刚进来的短提示词只有几十个 token，第一步实际只需 `1` 个块。按上限预留会让绝大部分空间永远空置，并发一上来显存就被空洞吃光；退一步「不够再挪」也不行，换一段更大的连续空间就得把已有历史整段搬运。

块表的做法借自操作系统的虚拟内存：程序看到的是连续的逻辑地址，内存按定长的页管理，一张页表把逻辑页翻译成物理页，页和页不必相邻。KV cache 照搬这个思路，这套布局因此得名 [PagedAttention](paged-attention.md)（分页注意力）。「页」只出现在这个类比和专名里；vLLM 里存储单位叫**块**，「页」另指一个块号落到某一层上的那段显存（见 [KV cache 规格](kv-cache-spec.md)）。分块布局有三个性质，各换来一样东西：

- **定长**：块长启动时就定死。任何空块都能给任何请求，池里不会剩下「长度不合适、塞不进谁」的碎片。
- **按需**：写满一块才要下一块，回答多长占多少，用不着预知未来。
- **不连续**：新要的块拿到哪块算哪块，所以读写都要先查表。

代价有三处。

**第一，每次寻址都要翻译。** 写新 token 时要先查表算槽位；读历史时，注意力算子也要按表一块一块跳着读。所以分块必须由算子自己支持。如果先在算子外面把 K、V 拼回一段连续的再算，等于每步把整段历史复制一遍，分块就白分了。

**第二，末块会空着一截。** 只看单个按位置增长的标准注意力缓存组、且没有前缀共享与额外预留时，长度 $n$、块长 $B$ 的历史要 $\lceil n / B \rceil$ 块。最后一块空着 $\lceil n / B \rceil \times B - n$ 格，最多浪费 $B - 1$ 格。在 `Qwen3-8B`（`block_size = 128`）上，这个单组尾部上限是 `127` 格；块越长，末块空置上限越高。

> **边界与例外**：开启[投机解码](speculative-decoding.md)为候选 token 预留位置，或遇到带多缓存组补页与固定线性注意力状态的混合模型时，额外预留块和固定状态页会远超单一末块，不能把「最多浪费不到一块」直接套用到整条请求。

**第三，表本身要维护。** 请求加入、结束、换位置时要改表；每一步开头要把表送到 NPU，再为每个 token 算一次槽位。这一页后面讲的，基本都是这笔维护账怎样做得便宜。

相邻的几个概念各管一件事：

| 概念 | 回答的问题 | 什么时候变 |
|---|---|---|
| 块号 | 池里哪一块，归谁用 | 调度器分块、请求结束还块时（[KV 块分配](vllm-kv-block-allocation.md)） |
| block table | 这条请求的第 i 块是哪个块号 | 请求要了新块、换了行、结束时 |
| 槽位映射（`slot_mapping`） | 这一步每个新 token 写进池里哪一格 | 每一步都重算 |
| 缓存组 | 哪些层共用一张块表 | 启动时定一次（[KV cache 规格](kv-cache-spec.md)） |

## 表怎样随请求变化，槽位每步怎样算？

**一行对应的是这一批里的一个座位，不是某条请求的身份。** 每张卡上有一个 worker 进程，负责把调度结果翻译成张量、调用模型。它在两步之间保留一份「持久批次」，记录哪些请求在跑、各自坐第几行、进度到哪。请求编号和行号的对应记在持久批次里；块表只是一块按行号读写的整数内存，里面没有请求编号。行号一旦和请求对错，读写的就是别人的历史；每行另有一个游标，记着这一行已经写到第几格。

表只在这几种时候改：

- **新请求加入**：给它一个空行，游标归零，写入调度器发来的块号。
- **老请求要了新块**：从游标那一格往后追加，游标前移。每当请求推进跨过块长整数倍（例如在标准 `block_size = 128` 下跨过位置 `128` 或 `256`），逻辑块号加 `1`，这一行才追加一个新块号。
- **请求结束**：用过的格子填回 `0`，游标归零。
- **批次压紧、重排**：某一行空出来，就把最后一行整行搬进来；两条请求对调位置，两行整行对调。
- **被抢占后恢复**：块号整组换成新分的一批，当作新请求重新入座。

没用到的格子填 `0`，但 `0` 不会和普通分配的块号撞车：缓存池启动时就把块号 `0` 取出来当占位块（`null_block`），从不作为普通块分给请求。别处的填充值不一样：槽位映射用 `-1`（`PAD_SLOT_ID`）表示不写入。追一个具体的数时，先弄清它属于块表还是槽位映射，不能把某一处的填充值当全局的「空」标记。

**落到标准模型 `Qwen3-8B`：全层共用 `1` 张块表，跨过 `128` / `256` 才追加新块。** `Qwen3-8B` 的 `36` 层全都是同构的标准 GQA（分组查询注意力），昇腾 `v0.30.0` 默认 `block_size = 128`。因此整座模型只有 `1` 个缓存组、**只有 `1` 张块表**，所有 `36` 层读写的逻辑块号与物理块号一一对应，不需要 kernel 块展开。一条普通请求从位置 `0` 推进到 `300` 的块表变化如下：

| 推进阶段（`Qwen3-8B`，单组 `block_size = 128`） | 逻辑块号与块内偏移 | 块表该行动作与槽位算式 |
| --- | --- | --- |
| 位置 `0–127` | 逻辑块 `0`，偏移 `0–127` | 写入首块 `b₀`；槽位 `b₀ × 128 + 偏移` |
| 跨过 `pos = 128`（`128 ÷ 128 = 1` 余 `0`） | 逻辑块 `1`，偏移 `0` | 游标前移，向第 `1` 格追加新块号 `b₁` |
| 跨过 `pos = 256`（`256 ÷ 128 = 2` 余 `0`） | 逻辑块 `2`，偏移 `0` | 游标前移，向第 `2` 格追加新块号 `b₂` |
| 写入 **`pos = 300`**（`300 ÷ 128 = 2` 余 `44`） | 逻辑块 `2`，偏移 `44` | 查第 `2` 格得物理块号 `b`（即 `b₂`），槽位 = **`b × 128 + 44`** |

**表很少动，槽位每步都算。** 一条请求生命周期里，它那一行只在「要了新块」和「结束」时变；而每一步、每个新 token 都要做一次「除、查、乘加」算槽位。两者节奏相差悬殊，因此分别落在 CPU 与 NPU 两端，并按「读历史用块表、写新词用槽位」拆开交接：

```wiki-diagram
file: block-table-fig-cpu-npu-sync
```

- **表留在 CPU 上按行改**：步首准备输入时先异步拷前 `num_reqs` 行到 NPU，拷贝一发出就继续其余 CPU 准备，两边并行重叠。
- **槽位在 NPU 上并行算**：核函数按 `num_reqs + 1` 路展开，各请求并行算槽位，多出的一路把用不到的尾部统一填 `-1`（`PAD_SLOT_ID`），固定 [ACLGraph 图模式](acl-graph.md)重放尺寸。
- **读、写各自领走**：拷到 NPU 的那几行 `block_table` 交给注意力算子（如融合推理注意力 **FIA** 或稀疏融合注意力 **SFA**）**读**历史；按 token 展开的 `slot_mapping` 交给写入算子把新状态**写**进池中。CPU 与 NPU 因此各存一份块表。

> **边界与例外**：开启[上下文并行](context-parallel.md)（把一条长请求的历史切给多张卡，如解码上下文并行 DCP）时，槽位计算按 `physical_block_size × DCP` 定位虚拟物理块再映射到本卡，不归本卡的位置写入 `-1`；未开启上下文并行的部署不走这一支。

## 多缓存组与两层块长：分配块和内核页为什么可能不同？

标准单组 GQA 模型（如 `Qwen3-8B`）只需一张块表、内外块长一致；换成带线性注意力（如状态空间序列模型 **Mamba**、门控增量线性注意力 **KDA** 或门控增量网络 **GDN**）或滑窗注意力的混合模型后，引擎会按缓存组拆出多张表（`MultiGroupBlockTable` / `AscendBlockTables`），所有组共从同一物理块池借号，但按各自角色使用：普通注意力组算逐位置槽位，线性状态组不算槽位、块号直接当定长状态页编号，环形尾状态组（`is_circular`）每请求仅占 1 格且要求 `DCP = 1`。

### 分配块与内核页可能不同

当混合模型为了统一不同层的页大小而把调度分配块（`physical_block_size`）设得大于注意力算子支持读取的内核页（`kernel_block_size`，代码里也称 `logical_block_size`）时，worker 会调用 `select_common_block_size` 选出能整除分配块长的内核块长，并在该组块表里把每个物理块号 $b$ **零搬运展开**为连续 $k = B_{\text{alloc}} / B_{\text{kernel}}$ 个内核块号 $kb, kb+1, \dots, kb+k-1$。显存中数据纹丝不动，算出的槽位与按大分配块直算完全恒等：

$$\text{slot}(p) = \left(kb + \left\lfloor\frac{p \bmod B_{\text{alloc}}}{B_{\text{kernel}}}\right\rfloor\right) \times B_{\text{kernel}} + (p \bmod B_{\text{kernel}}) = B_{\text{alloc}} \cdot b + (p \bmod B_{\text{alloc}})$$

在昇腾 `v0.30.0` 启动服务时，平台还会按固定次序执行四路 `block_size` 对齐检查：**A5**（昇腾 950）**`C8_MXFP`**（微缩放 8 位块浮点量化，配 **QFA** 量化融合注意力内核）要求 `512` 倍数，`deepseek_v4` 限定 `32/64/128`，混合架构交由模型与平台钩子对齐，普通模型开启前缀缓存、分块预填充或 **`xlite`**（轻量融合图加速模式）时自动钳回 `128`。下图把四路对齐漏斗、混合模型中 `640` 物理块零搬运展开为 `5` 格连续 `128` 内核块（以及稀疏索引器 `indexer K` 按 `table[:, ::5] // 5 → b` 折回 `160` 池/块物理块号的路径），以及块表占位 `0` 与槽位填充 `-1` 的区别收在一处对照：

```wiki-diagram
file: block-table-fig-size-alignment
```

至于异构混合模型 `GLM-5.3-Flash` 如何将 5 个缓存组、R1 首步 15 个块号（full 1 + 尾状态 2 + KDA 12）与 `640 → 5 × 128` 零搬运展开以及 `4.19 MiB` 五表容量装进同一缓存池，请直接对照独立全案分册：[GLM-5.3-Flash 5 缓存组规格协商与块表写入](glm-5-3-flash-kv-and-mtp.md#5-缓存组规格协商块表写入与前缀复用边界)。

### 表本身占多少，每步花多少？

**表里一格只是 `4` 字节的 `int32` 整数，它指着的物理块却以 MiB 计。** 块表的宽度在启动时按 `max_model_len` 预先定死，行数按并发上限 `max_num_seqs` 预先留好：

- **标准 `Qwen3-8B` 容量账**：默认最大长度 `40,960`、块长 `128`，每行仅需 $40960 \div 128 = 320$ 格 `int32`，单行仅 **`1,280 B`（`1.25 KiB`）**。即便按 `max_num_seqs = 256` 留满 `256` 行，整张表也只有 **`320 KiB`**（CPU 与 NPU 各一份），相比单块 `18 MiB` 的全层 KV 缓存微不足道。
- **每步开销落在拷表与算槽位**：步首 `commit_block_table(num_reqs)` 提前异步提交前 `num_reqs` 行，与 CPU 侧其余准备重叠；随后 NPU 上一次并行核函数为本步全部新 token 算出 `slot_mapping` 并将尾部填 `-1`。

## 分页布局和同名算子是两回事

**「用了分页缓存」说的是历史怎样存、怎样寻址；「调用了哪个注意力算子」说的是怎样计算。** 不能因为没看到一个叫 PagedAttention 的算子，就说系统没用分页缓存。

在标准单组模型（如 `Qwen3-8B`）上，所有 `36` 层 GQA 均通过 `block_table` 按分页布局读写 KV 池，但平时走的是昇腾通用融合注意力算子（FIA，`npu_fused_infer_attention_score`），而不是同名算子。昇腾普通注意力后端里确实有一个名字叫 PagedAttention 的调优分支（`using_paged_attention`），但判断入口明确屏蔽投机解码与 A5，且仅在 `FULL_DECODE_ONLY` 图模式且本步 token 数命中 `additional_config.pa_shape_list`（默认为空列表）或特定大头维回退时才会启用。

**块怎样分配、共享、回收，归 [KV 块分配](vllm-kv-block-allocation.md)。** 块表只记结果：调度器分给谁，表里就写谁；请求结束、块号还池后，对应列清回 `0`。共享同一段前缀的请求会在各自的行里写入同一个块号，该块在还有引用时禁止覆写（标准 `Qwen3-8B` 默认开启[前缀缓存](prefix-caching.md)）。

## 常见误解

- **「块表里存的是显存地址。」** 存的是块号，一个 `int32` 整数。槽位也只是「池里第几格」，不是字节偏移；一格对应多少字节、落在哪一层，要按缓存布局（层、头数、维度、精度）再算，见 [KV cache](kv-cache.md)。
- **「每一步都要重建这张表。」** 一行只在要了新块、换了行、请求结束时变。每步重算的是槽位映射 `slot_mapping`，而且在 NPU 上并行算。
- **「表里的 `0` 是请求实际分到的普通块。」** `0` 指向池里保留的占位块 `null_block`，从不作为普通块分配；槽位映射用 `-1`（`PAD_SLOT_ID`）表示不写入，两种标记不能混用。
- **「一个模型永远只有一张块表。」** 准确说是一个缓存组一张。标准单组模型（如 `Qwen3-8B`）全层共用 `1` 张；多缓存组混合模型按组维护多张表，线性状态组不算槽位、块号直接当状态页编号。
- **「源码里的 `logical_block_size` 就是本页的逻辑块号。」** 昇腾块表代码里的 `physical_block_size` 指分配块、`logical_block_size` 指算子内核块，说的是块长的两层；本页的逻辑块号则是请求从 `0` 数的块序号（对应论文里的 logical block），读代码时需按上下文区分。
- **「没看到 PagedAttention 算子，就是没用分页缓存。」** 分页是存储布局，算子名是计算实现。标准 GQA 所有层都按块表原地寻址，默认却走融合注意力算子 FIA。

## 生产边界与防坑速查表

| 边界项 / 常见踩坑 | 触发条件与精确约束（`v0.30.0` 主基线） | 失败表现与工程处置 |
| --- | --- | --- |
| **分配块长不能被内核块长整除** | `physical_block_size % kernel_block_size != 0`，或同组注意力后端无公共内核块长 | 启动直接抛 `None of the kernel sizes [...] can divide physical block size ... evenly` 或 `No common block size for ...`；保持默认或按模型对齐规则配置 |
| **块表占位 `0` 与槽位 `-1` 混用排查** | 块表未用列填 `0`（指向 `null_block`），槽位未写入填 `-1`（`PAD_SLOT_ID`） | 读张量日志时切勿把块表里的 `0` 当成非法槽位或真实有效数据块 |
| **环形尾缓存组叠加 DCP > 1** | `is_circular` 环形缓存组每请求仅占 1 格且不支持跨卡切分 | 开启 DCP 时直接报 `Circular tail caches do not support context parallelism.` |
| **误以为开了图模式就会走同名 `PagedAttention` 算子** | `using_paged_attention` 要求无投机解码、非 A5、`FULL_DECODE_ONLY` 且命中非空 `pa_shape_list` | Profiling 看到 `FIA` 而非 `PagedAttention` 属正常分页执行，无需强配 `pa_shape_list` |
| **升级 `v0.34.0+` 后旧块表路径失效** | `v0.34.0` 起上游与昇腾均物理删除旧 V1 `worker/block_table.py` | 源码追踪与补丁适配请统一迁至 `vllm_ascend/worker/v2/block_table.py`（`AscendBlockTables`） |

## 对照源码

### 怎么开与核心机制

块表无开关、每步必经；在 `v0.30.0`（`vllm@ced6857a` + `vllm-ascend@c09d3e20`）主基线下，从调度到槽位计算的完整链路如下：

- **原理与按组建表**：PagedAttention 论文 §4 定义逻辑/物理块表[S1]，昇腾设计文档给出 `(max_num_reqs, max_model_len / block_size)` 与槽位四步换算[S2][S3]。调度侧 `KVCacheBlocks` 与 `KVCacheCoordinator` 按组分发块号并共享 `BlockPool`（`0` 号块固定弹出作 `null_block`）[C9][C11]。
- **行操作、提交与槽位计算**：持久批次 `InputBatch` 在请求增删、交换与压紧时调用 `BlockTable` / `MultiGroupBlockTable` 的 `add_row`、`append_row`、`clear_row`、`swap_row`、`move_row`[C6][C12]；步首在 `model_runner_v1` 提前调用 `commit_block_table` 异步提交，再在 NPU 上调 `compute_slot_mapping`（V2 由 `AscendBlockTables` 接管）[C14][C15]。
- **两层块长、四路对齐与同名算子门控**：`select_common_block_size` 选出同组公共内核块长，上游 `map_to_kernel_blocks` 与昇腾块表完成零搬运展开[C4][C8]；`refresh_block_size` 与 `NPUPlatform` 完成四路 `block_size` 对齐[C17][C18]；`using_paged_attention` 与默认空 `pa_shape_list` 控制同名独立算子入口[C19][C20]。
- **算例口径**：块长 `4` 与块表 `[7, 2, 9]` 为便于手算与 3D 联动演示的教学设定[A]；`Qwen3-8B` 单行 `320` 格（`1.25 KiB`）与 `256` 行 `320 KiB` 表容量由 `max_model_len = 40,960` 与 `int32` 精确推出[D]；拷表与 CPU 准备的实际重叠收益需结合真机 profiling 确认[I]。
