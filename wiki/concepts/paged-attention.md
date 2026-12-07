---
id: paged-attention
title: PagedAttention：把 KV 显存切成等长物理块，告别碎片与重复拷贝
type: concept
origin: direct
legacyAnchors:
  怎么配与核心报错: 常用部署配方复制即跑
summary: >-
  把 KV cache 显存池切成固定长度（昇腾默认 128 token）的等长物理块按需借还，通过块表把连续逻辑位置映射到离散物理块（与操作系统虚拟内存分页同理），彻底消灭外部显存碎片、支持相同前缀零拷贝共享，并将单序列内部预留浪费严格收敛到最后一块以内。
aliases:
  - PagedAttention
  - Paged Attention
  - 分页注意力
  - 分页布局
  - 分页 KV 缓存
  - 分页缓存
  - KV 分页
  - 内存碎片
  - 显存碎片
  - 内部碎片
  - 外部碎片
  - 物理块池
  - KVCacheBlock
  - free_block_queue
  - page_size_bytes
  - '--block-size'
chapters:
  - '02'
sources:
  - 'https://arxiv.org/abs/2309.06180'
  - 'vllm@ced6857a:docs/design/paged_attention.md#L1-L80'
  - 'vllm-ascend@c09d3e20:docs/source/developer_guide/Design_Documents/ModelRunner_prepare_inputs.md#L45-L65'
  - 'vllm-ascend@c09d3e20:docs/source/developer_guide/Design_Documents/non_contiguous_kv_cache.md#L1-L48'
  - 'vllm@ced6857a:vllm/v1/core/kv_cache_utils.py#L175-L225'
  - 'vllm@ced6857a:vllm/v1/core/block_pool.py#L143-L203'
  - 'vllm@ced6857a:vllm/v1/core/block_pool.py#L664-L801'
  - 'vllm@ced6857a:vllm/v1/core/kv_cache_manager.py#L265-L465'
  - 'vllm@ced6857a:vllm/v1/kv_cache_interface.py#L478-L530'
  - 'vllm@ced6857a:vllm/config/cache.py#L71-L80'
  - 'vllm@ced6857a:vllm/platforms/interface.py#L609-L646'
  - 'vllm-ascend@c09d3e20:vllm_ascend/platform.py#L405-L427'
  - 'vllm-ascend@c09d3e20:vllm_ascend/platform.py#L1370-L1375'
  - 'vllm-ascend@c09d3e20:vllm_ascend/utils.py#L1446-L1554'
  - 'vllm-ascend@c09d3e20:vllm_ascend/attention/attention_v1.py#L109-L152'
  - 'vllm-ascend@c09d3e20:vllm_ascend/attention/attention_v1.py#L897-L954'
  - 'vllm-ascend@c09d3e20:vllm_ascend/attention/attention_v1.py#L1558-L1612'
  - 'vllm-ascend@c09d3e20:vllm_ascend/attention/utils.py#L284-L318'
  - 'vllm-ascend@c09d3e20:vllm_ascend/attention/attention_v1.py#L1158-L1200'
  - 'raw:sha256-98d6d73e95b70ca222595dae1ec4a72589432e386f6e09b0ac90a1dc34696aef.md#L294-L1077'
verified:
  - releases/v0.30.0
evidence: C
relations:
  - to: kv-cache
    kind: builds-on
    note: 理解每一层为什么要跨步保留历史 K、V，才能看清这些随生成逐词增长的张量为什么会耗尽显存
  - to: continuous-batching
    kind: builds-on
    note: 请求随时进场、长短交错退场的连续批处理调度，正是传统连续预留产生外部碎片与并发瓶颈的直接诱因
contradicts: []
updated: '2026-12-07'
---

**PagedAttention（分页注意力）是 vLLM 管理 [KV cache](kv-cache.md) 显存并直接跨块计算注意力的机制：它把设备显存池（HBM，高带宽显存）事先切成大小相同的等长物理块（每块容纳 `block_size` 个 token），让请求按需借还，再靠整数[块表（Block Table）](block-table.md)把连续逻辑位置映射到离散物理块，引导注意力算子原地跨块读取历史，不再要求一条请求的缓存连续存放。** 这一做法借鉴自操作系统的虚拟内存分页——程序自己看到连续的逻辑页，底层物理内存切成等长页框并由页表翻译地址。

在[敲下回车之后](request-journey.md)与[连续批处理](continuous-batching.md)的主线中，每当新请求进场或在线请求每轮往前生成 1 个新词，调度器都要先确认“它的历史 K、V 往哪儿放”。一旦这笔空间账管不好，NPU 的算力还没跑满，HBM 显存就会先一步见底，把原本能接纳几十条并发请求的批次硬生生卡死在几条。

## 为什么连续预留 KV cache 会提前卡死并发？

在传统深度学习框架里，一个张量必须在显存里占据一整段首尾相连的连续地址。但大语言模型生成文本有一个天然难题：**请求刚进门时，谁也不知道它最终会生成 20 个词就遇到结束符停下，还是写满 `4,096` 甚至 `32,768` 个词才结束。** 如果强行要求每条请求的 KV cache 保持连续，引擎只能按模型允许的最大上下文长度（`max_model_len`）提前划出一整段连续显存，当场制造出三类显存黑洞：

1. **内部预留浪费（Internal Fragmentation，占比最大）**：为了防备极少数写满上限的长回答，短请求也被迫占死几千乃至几万个尚未写入的空白位置；这些预留空洞在请求结束前别的请求一个字节也借不走。
2. **外部碎片死角（External Fragmentation）**：在连续批处理下，长短不一的请求随时穿插退场，显存条上留下一段段互不相连的零碎夹缝；哪怕所有空闲夹缝加起来足够装下新请求，只要找不到一整段够长的连续空间，新请求就只能排队干等，或者付出高昂带宽把在途大张量整段搬家拼合。
3. **相同前缀被迫重复拷贝**：线上服务里成百上千条请求往往带着完全相同的长系统提示词（system prompt）或公共参考文档；每条请求独占一段连续缓冲区时，相同的开头只能在显存里复制几十份，白付成倍显存与重复的 Prefill 计算。

先把这笔显存账想成现实里的住宿分配——**传统大包间酒店 vs 定长标准太空舱旅馆**：

```wiki-diagram
file: paged-attention-plate-hotel-scene
```

为什么右边这套旅馆方案能一口气治好三种浪费？因为它来自操作系统几十年前解决进程内存碎片的同一把钥匙——**虚拟内存分页（Paging）**：程序自己看到的是从 `0` 开始连续增长的虚拟页，底层物理内存则切成等长的物理页框，靠一张页表做翻译。PagedAttention 把这套思想原封不动搬进了 HBM 显存池：

```wiki-diagram
file: paged-attention-plate-cutaway
```

顺着上面立体剖面图的五根引线从左往右看，分页体系由五个环节咬合而成：

- **① 连续逻辑切分**：左侧每条请求只管按 `BLOCK 0, 1, 2...` 连续切分自己的逻辑历史，每块固定装 `block_size` 个位置，启动时不必预知最终输出长度。
- **② 整数块表翻译**：中央的整数块表（`BLOCK TABLE`）像操作系统页表一样，把逻辑块号翻译成右侧显存池里的物理块号，注意力算子直接原地跨块读取，全程零张量拼接拷贝。
- **③ 相同前缀零拷贝共享**：请求 A 与请求 B 相同的系统提示词直接共指右上角同一个 `SHARED` 物理块（引用计数 `ref_cnt = 2`），既省显存也省 Prefill 计算。
- **④ 末块有界内部余量**：请求写满上一块才按需借下一块，没用完的空位被关在每条请求的最后一块里。
- **⑤ 等长物理块池**：右下整个 `HBM KV POOL` 全部由尺寸一模一样的物理抽屉组成。

把传统连续预留与定长块池放到同一条 HBM 显存带上正面对比，三类黑洞是怎样被逐一拆解的一目了然：

```wiki-diagram
file: paged-attention-fig-waste-vs-paging
```

对照上图下半幅的 8 块教学示意池（按昇腾默认块长 `block_size = 128` 示意，`Block 0` 为系统保留块）：请求 A 含 `128` 词公共系统提示词与 `90` 词独有内容（共 `218` 词），块表记为 `[1, 3]`。请求 B 含同一段 `128` 词公共提示词与 `70` 词独有内容（共 `198` 词），块表记为 `[1, 5]`。两者共指满块 `Block 1`（`ref_cnt = 2`），直接省掉一份 `128` 词的重复显存。物理上互不挨着的 `Block 2, 4, 6, 7` 全是等长 `128` 格抽屉，新请求 C 进场时直接拼进块表就能用，**外部碎片彻底归零**。

对于单条长度为 $L_{\text{seq}}$（$L_{\text{seq}} \ge 1$）、块长为 $B$ 的普通注意力序列，它借用的物理块数与落在本请求最后一块里的未写满空槽位数（内部浪费）严格满足：

$$N_{\text{blocks}}(L_{\text{seq}}) = \left\lceil \frac{L_{\text{seq}}}{B} \right\rceil, \qquad W_{\text{internal}} = N_{\text{blocks}}(L_{\text{seq}}) \cdot B - L_{\text{seq}} \le B - 1$$

只看一个按位置增长的标准注意力缓存组，且未额外预留投机草稿槽位时，**空位只会留在每条请求的最后一块，最多 `B - 1` 格**。代入上图教学示意 `B = 128`：请求 A 末块空 `38` 格，请求 B 末块空 `58` 格，单条请求内部浪费的硬上限是 `127` 格。

> **边界与例外（哪些场景会在 `B - 1` 之外另计预留块）**
> - **固定页线性注意力状态组**：模型包含 KDA / Mamba 等线性注意力层时，对应缓存组按固定页大小保存递推状态而非按 token 位置增长，预留块数按该组规则单独核算（见 [KV 块分配](vllm-kv-block-allocation.md)）。
> - **投机解码草稿槽位**：开启投机解码（`num_lookahead_tokens > 0`）时，调度器会在当前长度之外为草稿验证额外预留槽位，物理块需求按加回草稿槽位后的总位置另计（见 [KV 块分配](vllm-kv-block-allocation.md)）。

## 定长物理块池怎么运转：借块、共享与归还

要把分页直觉变成每步微秒级的工程调度，vLLM 把**设备侧 HBM 里的真实张量**和**主机侧 CPU 上的块号账本**彻底拆开。NPU Worker 在启动期完成 [KV cache 显存预算](kv-cache-memory-profiling.md)探测后，一次性在 HBM 里切好整座缓存张量，推理全程不再向驱动反复申请或释放显存。下面这张全景图把「主机侧 `BlockPool` 借还 → 下发 `slot_mapping` / `block_table` → 昇腾 `reshape_and_cache` 散写 → 主力 FIA 跨块读取」完整串成一条链路：

```wiki-diagram
file: paged-attention-fig-ascend-exec-flow
```

主机侧的 `KVCacheManager` 与 `BlockPool` 只通过双向链表 `free_block_queue`（`FreeKVCacheBlockQueue`）流转轻量级 `KVCacheBlock` 元数据对象；多组协调与抢占细节见 [KV 块分配](vllm-kv-block-allocation.md)。

一个物理块号从启动到复用，在 `BlockPool` 里只走五步确定性状态流转：

| 生命周期动作 | 核心入口函数 | `ref_cnt` 变化 | 空闲队列 `free_block_queue` 与 HBM 显存行为 |
| --- | --- | --- | --- |
| **启动预留 0 号块** | `BlockPool.__init__` | 不维护（`is_null = True`） | 从队头永久弹出 `block_id = 0` 作为 `null_block`（供填零占位或滑窗外淘汰位置使用），剩余 `num_gpu_blocks - 1` 块留在空闲队列 |
| **按需借出新块** | `allocate_slots` → `get_new_blocks` | `0 → 1` | 请求写满上一块越界时，从队头 `popleft_n` 取出所需块数；若原块带有旧前缀哈希，当场注销旧哈希并覆写新计算的 K、V |
| **命中前缀共享** | `get_computed_blocks` + `allocate_slots` → `touch` | `0 → 1` 或 `k → k + 1` | [前缀缓存](prefix-caching.md)（自动前缀缓存，简称 **APC**）先由 `get_computed_blocks` 匹配到已写满的哈希块，再在 `allocate_slots` 实际分配时调 `touch`（若 `ref_cnt == 0` 先从空闲队列摘出，再累加引用计数），HBM 零拷贝 |
| **归还未哈希块** | `free` → `free_blocks`（无哈希） | `1 → 0` | 未写满的尾块或关闭前缀缓存时的块归零后，用 `prepend_n` 插回**队头（后进先出 LIFO）**优先复用，HBM 旧数据原地保留不擦除 |
| **归还已哈希满块** | `free` → `free_blocks`（带哈希） | `k → k - 1`（至 `0` 入队） | 仍有其他请求共指（`ref_cnt > 0`）时仅减计数；减至 `0` 后用 `append_n` 挂入**队尾（按先进先出 FIFO / 最近最少使用 LRU 顺序等待复用或淘汰）**保留哈希，等后续请求命中或队头耗尽时再淘汰 |

理解这张状态表能打通两个关键工程细节：

- **满块共享、尾块独占**：只有写满 `block_size` 个已确认位置并登记内容哈希的块，才会被多条请求共享。未写满的尾块满足 `is_block_writable`（`ref_cnt == 1` 且无哈希）；两条共享系统提示词的请求在各自回答段分叉时，会分别借用私有尾块追加，绝不互相踩踏。
- **无缝衔接分块预填充**：[分块预填充（Chunked Prefill）](chunked-prefill.md)把长提示词拆成多步计算时，下一步只需顺着 `allocate_slots` 在上一轮未写满的尾块后继续追加，写满再按需补借新块。

## 一块到底占多少显存：Qwen3-8B 与 Qwen3-30B-A3B 算账

知道了块号怎么借还，部署前最关心的问题就是：**昇腾上一个默认物理块（`block_size = 128`）究竟吃掉多少 MiB 显存？给定一块固定的 KV 预算，到底能切出多少个块？** 先看主基线两款标准模型 `Qwen3-8B`（稠密 GQA）与 `Qwen3-30B-A3B`（稀疏 MoE GQA）在 `block_size = 128`、BF16 精度下的单块字节解剖与粒度对照图：

```wiki-diagram
file: paged-attention-fig-qwen3-block-bytes
```

承接 [HF 模型目录解剖](hf-model-anatomy.md)与 [GQA](gqa.md) 的单 token 推导，记块长为 $B$、单卡本地 KV 头数为 $n_{\text{kv,local}}$、每头维度为 $d_h$、单元素字节数为 $b_{\text{dtype}}$（BF16 为 `2 B`）、总层数为 $L$。单层单块页字节数（`AttentionSpec.page_size_bytes`）与全模型跨 $L$ 层的单块显存如下：

$$n_{\text{kv,local}} = \max\!\left(1,\, \frac{n_{\text{kv}}}{T}\right), \qquad \text{Bytes}_{\text{layer-page}} = 2 \times B \times n_{\text{kv,local}} \times d_h \times b_{\text{dtype}}, \qquad \text{Bytes}_{\text{block}} = L \times \text{Bytes}_{\text{layer-page}}$$

> **边界与例外（张量并行度 $T$（TP）与 KV 头复制）**
> - **均分切头（$T \le n_{\text{kv}}$ 且 $n_{\text{kv}}$ 被 $T$ 整除）**：每卡分得 $n_{\text{kv,local}} = n_{\text{kv}} / T$ 个不重叠 KV 头，加卡可等比例缩小单卡单块显存。
> - **跨卡复制（$T > n_{\text{kv}}$ 且 $T$ 被 $n_{\text{kv}}$ 整除）**：每卡保底复制 `1` 个完整 KV 头（$n_{\text{kv,local}} = 1$），单块显存不再减半。例如 `Qwen3-30B-A3B`（$n_{\text{kv}} = 4$）扩到 `TP = 8` 时，每卡仍按 `1` 个头计 **`3 MiB/块`**，绝不能套用 `n_kv / T = 0.5` 错算成 `1.5 MiB/块`（规则见 [GQA 张量并行](gqa.md#张量并行时kv-头不够分就要复制)）。

下面代入昇腾默认块长 $B = 128$ 与 BF16（$b_{\text{dtype}} = 2\text{ B}$），先用每卡 `10 GiB`（`10,240 MiB`）静态可用 KV 预算做**公式静态推导（教学示意）**对比。真实服务须先经启动期探测扣除权重、激活峰值与通信缓冲，且池中 `0` 号块固定留给 `null_block`。

| 核算维度（BF16，昇腾默认 $B = 128$，公式静态推导示意） | `Qwen3-8B`（单卡 `TP = 1`） | `Qwen3-30B-A3B`（整模口径 `TP = 1`） | `Qwen3-30B-A3B`（4 卡 `TP = 4` 每卡） |
| --- | --- | --- | --- |
| 层数 $L$ / 总 KV 头 $n_{\text{kv}}$ / 单卡 KV 头 / $d_h$ | `36` / `8` / `8` / `128` | `48` / `4` / `4` / `128` | `48` / `4` / **`1`** / `128` |
| 单层单 token 字节数 / 全层单 token 字节数 | `4 KiB` / **`144 KiB`** | `2 KiB` / **`96 KiB`** | `512 B` / **`24 KiB`**（4 卡合为 `96 KiB`） |
| 单层 1 块 `page_size_bytes`（`128` token） | `128 × 4 KiB = 512 KiB` | `128 × 2 KiB = 256 KiB` | `128 × 512 B = 64 KiB` |
| **全模型 1 个物理块占用 $\text{Bytes}_{\text{block}}$** | **`18 MiB`**（`512 KiB × 36`） | **`12 MiB`**（`256 KiB × 48`） | **`3 MiB / 卡`**（4 卡合计 `12 MiB`） |
| 单请求末块内部浪费上限（`127` 个空槽位） | `< 18 MiB`（至多 `17.86 MiB`） | `< 12 MiB`（至多 `11.91 MiB`） | `< 3 MiB / 卡`（至多 `2.98 MiB / 卡`） |
| 每卡 `10 GiB` 静态预算总块数（教学示意） | `568` 块（`⌊10,240 / 18⌋`） | `853` 块（`⌊10,240 / 12⌋`） | `3,413` 块（`⌊10,240 / 3⌋`） |
| 扣 `0` 号 `null_block` 后可借块数 | `567` 块 | `852` 块 | `3,412` 块 |
| 可装总 token 位置（每块 `128` 格） | `72,576` tok | `109,056` tok | `436,736` tok（约 `43.67` 万，4 卡同步支撑） |

把「单块多大」与「整卡装不装得下」拆成两笔账，架构参数的作用一目了然：

- **单块多大只看层数与 KV 头数**：`Qwen3-30B-A3B` 层数比 `Qwen3-8B` 多三分之一（`48` vs `36`），但总 KV 头数减半到 `4`。因此整模 1 个 `128`-token 物理块反而从 **`18 MiB` 降到 `12 MiB`**。切到 `TP = 4` 后每卡只存 `1` 个 KV 头，单卡每块仅占 **`3 MiB`**；继续扩到 `TP = 8` 时按复制规则仍保底 `1` 头即 `3 MiB/块`，不再减半。
- **整卡余量边界（为何 30B-A3B 常规需切多卡）**：`Qwen3-30B-A3B` 总参数达 `30.53B`，BF16 纯权重即占 **`56.87 GiB`**。在 `64 GiB` 卡上按 `0.92` / `0.90` 预算扣掉权重与运行时开销后余量极紧，常规多并发部署需切多卡；在 `128 GiB` 级大显存卡上单卡即可从容装下权重并留出充足 KV 块池。

### Ascend 910B3 真机切池实测对照

对照 `Ascend 910B3`（单卡进程可见总显存 `60.96 GiB`、`CANN 9.1.0`、`v0.30.0` 默认 `block_size = 128`）真机启动日志，真实切出的物理块数与可用 token 位置如下（完整账本见 [Ascend 910B3 真机实测基线](../sources/ascend-910b3-measured-baseline.md)）：

| 实测模型与拓扑（`Ascend 910B3`，默认 `block_size = 128`） | 可用 KV / 卡 | 实测物理块池 / 总 token 位置 |
| --- | ---: | --- |
| `Qwen3-8B` · `TP=1`（`u=0.85`） | **`36.29 GiB`** | **`2,064`** 块（`shape=(2, 2064, 128, 8, 128)`，可装 **`264,192`** tokens） |
| `Qwen3-8B` · `TP=1`（`u=0.75` Eager 剖析） | — | **`1,678`** 块 |
| `Qwen3-8B` · `TP=4`（`u=0.85`） | **`47.35 GiB`** | 可装 **`1,379,200`** tokens |
| `Qwen3-30B-A3B` · `TP=4 + EP=4`（`u=0.88`） | **`38.73 GiB`** | 可装 **`1,692,032`** tokens |

> [!NOTE]
> **实测红线诚实说明**：上文 8 块池与每卡 `10 GiB` 预算均为教学示意与公式静态推导；**不同 `block_size` 档位（如 `16 / 64 / 128 / 512`）的 A/B 吞吐对比及线上实时碎片率统计，暂无本站 `Ascend 910B3` 真机实测**。

## 昇腾 v0.30.0 的块长对齐：为什么默认 128，何时变成 512？

上游 GPU 版 `CacheConfig` 在 `v0.30.0` 把基准默认块长定为 `16`（更高版本演进见上方版本切片），而 `vllm-ascend` 始终默认采用 **`block_size = 128`**。

根源在于硬件访存与算子对齐：昇腾 AI Core 的突发 **DMA**（直接内存访问搬运）、**NZ** 分形排布（昇腾高维分形块存储格式），以及主力后端 `AscendAttentionBackend`（底层调用融合推理注意力算子 `npu_fused_infer_attention_score`，简称 **FIA**，详见[昇腾 FlashAttention（FIA）](ascend-flash-attention.md)），均以 `128` 个位置为标准内核页。取 `128` 既满足 `C8 INT8` 缓存量化的 `32` 倍数断言，又把块表列宽压到 `16` 时的 `1/8`，避免小页拖垮 HBM 带宽利用率。

在 `v0.30.0` 主基线下，`NPUPlatform` 通过 `refresh_block_size` 与 `update_block_size_for_backend` 两道关口协同拍板最终生效的 `block_size`：

| 启动配置场景 | `v0.30.0` 生效块长 | 触发条件与运行时行为 |
| --- | --- | --- |
| **默认不传 `--block-size`**（BF16 / FP16 / C8 INT8） | **`128`** | `refresh_block_size` 与 `AscendAttentionBackend` 首选块长一致落定 `128`；若启用 `C8 INT8` 还会额外校验 `block_size % 32 == 0` |
| **显式传 `--block-size 16 / 32 / 64`**（常规模型） | **默认打印 info 日志并改回 `128`** | 只要 `enable_prefix_caching` 或 `enable_chunked_prefill` 任一开启（V1 默认双开），即打印 `logger.info` 提示并强制重置为 `128`；开启 `xlite`（轻量融合图加速模式）且 `> 128` 时也会钳回 `128` |
| **开启 `--kv-cache-dtype mxfp8`**（`C8_MXFP`，微缩放 8 位块浮点缓存量化） | **`512`（或其整数倍）** | 昇腾量化融合注意力内核 **QFA**（Quantized FlashAttention）要求整 `512`-token 块（`A5_C8_MXFP_KV_CACHE_BLOCK_SIZE = 512`）：未传 `--block-size` 时自动抬升为 `512`；显式错传非 `512` 倍数直接抛 `ValueError` |
| **特殊模型与混合架构**（`deepseek_v4` / Attention+Mamba） | **按模型规则对齐** | `deepseek_v4` 限定 `{32, 64, 128}`（越界告警改回 `32`）；Attention+Mamba 混合模型跳过通用 `128` 覆盖，交由多缓存组对齐逻辑处理 |

块池分配好整数块号后，每层 HBM 缓存张量默认按 `(2, num_blocks, block_size, num_kv_heads, head_size)` 排布；将环境变量 `VLLM_KV_CACHE_LAYOUT` 设为 `LBHNC` 或 `HND` 时，轴顺序切为 `(2, num_blocks, num_kv_heads, block_size, head_size)`。注意在 `v0.30.0` `Ascend 910B3` 上，默认共享单块布局下通过步长视图拆出的 K / V 张量跨页不连续，Eager 模式剖析已实测触发整池连续化复制热点，详见 [Ascend 910B3 整池 KV 非连续物化剖析](../sources/ascend-910b3-measured-baseline.md#1-整池-kv-非连续物化与稠密-tp18-单调负扩展)。

前向执行时，写路径先调 `reshape_and_cache` 按 `slot_mapping` 将本步新算 K / V 离散落槽；读路径常规直接把 `block_table` 和 `block_size` 传给融合算子 `npu_fused_infer_attention_score` 原地跨块读取。同名独立算子分支 `PagedAttention`（`using_paged_attention`）仅在特定条件启用：未开投机解码、`FULL_DECODE_ONLY` 图模式，且本步 token 数命中 `additional_config.pa_shape_list`（或特定大头维回退）。至于混合模型里“调度分配块长、内核 `128` 块长、压缩索引与线性状态页”四套尺寸如何在块表中对齐并换算成 `slot_mapping`，紧接着由下一站 [Block Table](block-table.md) 拆解。

## 常用部署配方（复制即跑）

PagedAttention 在 vLLM V1 中常驻生效，无需手动开启。昇腾上最稳妥的做法是**不手传 `--block-size`**，让平台按模型与缓存精度自动锁定 `128`（或在 A5 `mxfp8` 下自动抬升为 `512`）。上线前可先用[配置体检器](#/tools?tab=doctor)做冲突预检，并用[旋钮雷达](#/tools?tab=radar)核对显存与并行参数。

### 配方一：单卡标准 BF16 部署（省略 `--block-size`，平台自动锁 `128`）

```bash
vllm serve Qwen/Qwen3-8B \
  --gpu-memory-utilization 0.85 \
  --max-model-len 32768
```

### 配方二：4 卡 MoE 混部（自动对齐 `128` 块长，每卡单块缩至 `3 MiB`）

```bash
vllm serve Qwen/Qwen3-30B-A3B \
  --tensor-parallel-size 4 \
  --enable-expert-parallel \
  --gpu-memory-utilization 0.85 \
  --max-model-len 32768
```

## 常见误解

先用块长 `block_size = 4`、`block_table = [7, 3]` 的教学示意（位置 `pos = 4` 落入块 `#3` 偏移 `0`，得 `slot = 12`、末块余 `3` 格）对照排雷，再逐条澄清五类常见误解：

```wiki-diagram
file: paged-attention-fig-myths
```

- **“上了 PagedAttention，KV 显存浪费就变成 0 了。”** 错。彻底归零的是物理块之间的**外部碎片**；每条在途请求的最后一块只要没写满，仍留有至多 `block_size - 1` 个位置的**有界内部余量**（投机解码草稿槽位与混合状态页另计）。
- **“命令行写了 `--block-size 16`，昇腾上就一定按 16 切块。”** 错。V1 引擎默认同时开启前缀缓存与分块预填充：在常规非混合且非 MXFP8 模型上，只要其中任一项开着，`refresh_block_size` 就会打印一条 `logger.info` 提示并把非 `128` 的块长自动改回 `128`；若启用了 `--kv-cache-dtype mxfp8`，则会更早命中 `512` 对齐分支，显式传 `16` 直接抛出 `ValueError`。
- **“算注意力前，Worker 会先把分散的物理块拼回一段连续张量。”** 错。若每步都把历史块重拷拼接一遍，分页省下的带宽和显存当场归零；真实算子直接拿整数块表在离散物理块上原地寻址。
- **“Profiling 里只看到 `FIA` 没看到 `PagedAttention` 算子，说明分页没生效。”** 错。分页是 KV 缓存的存储与寻址机制；昇腾主力算子 `FIA`（`npu_fused_infer_attention_score`）与稀疏注意力算子 `SFA` 均原生接收 `block_table` 完成零拼拷原地分页读取，不依赖同名算子。
- **“请求一结束，`free_blocks` 就会把物理块里的 K、V 清零。”** 错。归还动作只在 CPU 上递减 `ref_cnt` 并把空闲块挂回双向链表（无哈希插队头、带哈希挂队尾作 LRU 候选），HBM 里的数值原封不动留到下次被覆写或直接被后续相同前缀命中复用。

## 生产边界与防坑速查表

| 风险级别 | 边界项 / 常见踩坑 | 触发条件与精确约束（`v0.30.0` 主基线） | 失败表现与工程处置 |
| --- | --- | --- | --- |
| 🔴 严重 | **`--kv-cache-dtype mxfp8` 叠加 `--block-size 128`** | Ascend 950（`A5`）`C8_MXFP` 要求块长为 `512` 整数倍 | 启动直接抛 `ValueError: C8_MXFP requires --block-size to be a multiple of 512.`；省略 `--block-size` 自动对齐 `512` |
| 🔴 严重 | **块池余量耗尽触发 `get_new_blocks` 防线** | `allocate_slots` 返回 `None` 时由调度器排队或抢占；绕过余量检查直接向空队列要块 | 抛 `ValueError: Cannot get ... free blocks from the pool`；线上重点监控 `num_preemptions` 与显存水位 |
| 🟡 中高 | **`C8 INT8` 关闭重写后传非 `32` 倍数块长** | 需满足 `block_size % 32 == 0` | 触发 `AssertionError: C8 INT8 KV cache requires block_size to be a multiple of 32`；保持默认 `128` |
| 🟡 中高 | **`TP > n_kv` 误算单卡单块显存减半** | 如 `Qwen3-30B-A3B`（`n_kv = 4`）扩至 `TP = 8` 时每卡保底复制 `1` 头 | 每卡单块仍为 `3 MiB`（而非 `1.5 MiB`）；扩容并发容量应改用 DP 或 KV 量化 |
| 🟢 运维 | **手传 `--block-size 16/32/64` 未生效** | 常规非混合模型开启前缀缓存或分块预填充（V1 默认双开）时，`refresh_block_size` 统一重置为 `128` | 打印 `Block size is set to 128 if prefix cache or chunked prefill is enabled.`；常规部署省略 `--block-size` 即可 |

## 对照源码

### 源码位置

- **版本演进汇总**：`v0.30.0` 至 `main` 四版上游 `DEFAULT_BLOCK_SIZE`（`16 → 64`）、昇腾 `refresh_block_size` 收口 `128 / 512` 与内核块长接口演进见上方版本切片。
- **分页原理与官方设计文档**：SOSP'23 原始论文给出虚拟内存分页类比、末块内部碎片上界与前缀共享模型[S1]；上游 `paged_attention.md` 区分 KV 逻辑/物理块与硬件线程块[S2]；昇腾设计文档定义块表逻辑到物理地址翻译、槽位映射与非连续分页视图[S3][S4]。
- **块元数据结构与 `BlockPool` 核心账本**：`KVCacheBlock` 定义 `block_id`、`ref_cnt` 与 `is_null`[C5]；`BlockPool.__init__` 永久弹出 0 号 `null_block`，`get_new_blocks`、`touch`、`is_block_writable` 与 `free_blocks` 实现借块、共享及 LIFO/LRU 双端归还[C6][C7]；`KVCacheManager` 驱动每步匹配与分配[C8]。
- **单块字节数、块长对齐与读写算子接入**：`AttentionSpec.page_size_bytes` 定义单层页字节[C9]；`CacheConfig.block_size`、`NPUPlatform` 与 `refresh_block_size` 完成 `128 / 512` 块长校准[C10][C12][C14]；`AscendAttentionBackend` 经 `reshape_and_cache` 按槽写入[C19]、将 `block_table` 直传 FIA 原地跨块读取并做 `C8 INT8` 32 倍数断言[C16][C17]，独立同名算子由 `using_paged_attention` 门控[C18]。
- **真机实测与算例口径**：`Ascend 910B3` 多拓扑可用 KV 块池（`2,064` 块 / `1,678` 块等）与非连续视图观测采自真机启动与剖析快照[M20]；8 块池与每卡 `10 GiB` 静态预算为教学对照设定[A]；`Qwen3-8B`（`18 MiB/块`）与 `Qwen3-30B-A3B`（`12 MiB/块`、`TP=4` 每卡 `3 MiB/块`）及末块浪费上界 $\le B - 1$ 均由配置与页公式静态推出[D]；`128` 块长对 DMA 与块表宽度的权衡由硬件规格归纳，不同 `block_size` 档位扫参及在线碎片率暂无本站 `910B3` 真机实测[I]。
