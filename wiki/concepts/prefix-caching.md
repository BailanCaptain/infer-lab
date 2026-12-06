---
id: prefix-caching
title: Prefix caching：相同的开头只算一次，靠什么认
type: feature
legacyAnchors:
  glm-双机上它开着吗: 混合注意力模型的多缓存组边界
  异构混合模型边界kda-与稀疏-mla-多组对齐glm-双机对照: 混合注意力模型的多缓存组边界
  五组混合缓存怎样找到共同恢复边界: 混合注意力模型的多缓存组边界
summary: >-
  通过链式块指纹复用相同开头已算好的 KV 块，省去重复的 Prefill 计算；拆解引用计数与空闲队列驱逐、固定分块哈希 APC 与 RadixAttention
  基数树差异、与分块预填充的协同，以及混合注意力模型的多缓存组共同恢复边界。
aliases:
  - Prefix Caching
  - 前缀缓存
  - 自动前缀缓存
  - Automatic Prefix Caching
  - APC
  - block hash
  - 块指纹
  - RadixAttention
  - Radix Tree
chapters:
  - '11'
sources:
  - 'https://arxiv.org/abs/2312.07104'
  - 'vllm@ced6857a:docs/design/prefix_caching.md#L1-L236'
  - 'vllm@ced6857a:docs/features/automatic_prefix_caching.md#L1-L25'
  - 'vllm@ced6857a:vllm/v1/core/kv_cache_manager.py#L265-L320'
  - 'vllm@ced6857a:vllm/v1/core/kv_cache_manager.py#L370-L430'
  - 'vllm@ced6857a:vllm/v1/core/kv_cache_utils.py#L600-L670'
  - 'vllm@ced6857a:vllm/v1/core/kv_cache_utils.py#L717-L809'
  - 'vllm@ced6857a:vllm/v1/core/block_pool.py#L749-L770'
  - 'vllm@ced6857a:vllm/v1/core/kv_cache_coordinator.py#L615-L684'
  - 'vllm@ced6857a:vllm/v1/core/kv_cache_coordinator.py#L841-L895'
  - 'vllm@ced6857a:vllm/config/model.py#L2099-L2145'
  - 'vllm@ced6857a:vllm/engine/arg_utils.py#L2794-L2834'
  - 'vllm@ced6857a:vllm/config/cache.py#L130-L154'
  - 'vllm-ascend@c09d3e20:vllm_ascend/patch/platform/patch_kv_cache_utils.py#L84-L140'
  - 'vllm-ascend@c09d3e20:vllm_ascend/patch/platform/patch_mamba_config.py#L122-L176'
verified:
  - releases/v0.30.0
evidence: C
relations:
  - to: kv-cache
    kind: builds-on
    note: 被复用的就是已算好的 KV 历史状态
  - to: paged-attention
    kind: builds-on
    note: 固定大小物理块分页管理是 vLLM 按块哈希与引用计数共享的基础
  - to: block-table
    kind: builds-on
    note: 命中共享块时只改写请求逻辑块到物理块号的映射表，不复制显存字节
  - to: kv-cache-spec
    kind: builds-on
    note: 多缓存组如何编排与块长对齐边界见缓存规格页
  - to: chunked-prefill
    kind: builds-on
    note: APC 跳过已命中前缀后由分块预填充切分剩余未命中后缀；混合模型 align 模式要求开启分块预填充
  - to: linear-attention
    kind: builds-on
    note: 线性注意力递推状态没有逐 token 的 K/V，只能按边界状态档恢复
  - to: kv-cache-cpu-offload
    kind: alternative-to
    note: 纯显存前缀缓存受 HBM 容量限制、冷前缀易被驱逐重算；主机内存富余时可选用 CPU offload 增设第二层冷前缀缓存
contradicts: []
updated: '2026-12-03'
origin: direct
---

## 两条请求开头相同，开头要算两遍吗？

满足复用条件时，可以省去命中部分的计算。**Prefix caching（前缀缓存，自动复用也叫 Automatic Prefix Caching，简称 APC）给算过的开头登记输入指纹，后来请求找到可用的前缀块，直接共享它们并接着算。**

把它想成一间文书房——**每人各自重抄三卷相同红皮开场白 vs 共享中央火漆封印卷宗柜、只在薄本上续写差异结尾**：

```wiki-diagram
file: prefix-caching-plate-wax-ledger
```

多条请求经常共享同一段开头——同一段系统提示、同一份长文档、同一场多轮对话的历史。这些开头的计算结果本来就躺在 [KV cache](kv-cache.md)（键值缓存，保存各层已算出的历史 Key/Value 状态）里，prefix caching 让后来的请求接着用，而不是把相同开头从头再算一遍。

```wiki-diagram
file: prefix-caching
```

图里画的是普通整块命中：请求 A 先来，开头两块已经算完且登记还在；请求 B 通过输入身份检查后共享这两块，各自不同的尾巴继续写自己的块。为了看清省掉多少计算，假设一块装 $4$ 个位置（示意），B 有 $10$ 个输入位置，其中前 $2$ 块（$8$ 个位置）命中：

| 两块共享前缀核算项（示意：每块 $4$ 位置，共 $10$ 位置） | 算式 | 结果 |
| --- | --- | --- |
| 命中的前缀位置数 | $2 \times 4$ | **$8$ 个**（跳过重算） |
| 本次仍须计算的位置数 | $10 - 8$ | **$2$ 个** |

这里还有 $2$ 个未命中位置，可以正常算出下一 token 所需的词表概率分布（`logits`）；如果整段输入全命中，引擎仍会按末 token 重算规则留出至少最后 $1$ 个位置（详见下方边界）。

落到 `v0.30.0` 主基线的标准单组模型 **`Qwen3-8B`**（昇腾默认物理块长 `block_size = 128`、每 token 占 `144 KiB`、单块 `18 MiB`，前缀缓存默认开启）上，流程非常直接：两条请求共享一段 `256` 词系统提示词时，请求 A 算完前 `2` 块（`Block 1, 2`）并登记链式哈希；请求 B 进场命中这两块后，调度器直接调用 `touch` 把引用计数从 `1` 加到 `2`，零拷贝共享 `36 MiB` 显存并跳过前 `256` 词 [Prefill](prefill.md)（预填充阶段），只算各自后面的独有问题。

## 为什么值得做，代价是什么

**直接省的是 Prefill 计算。** 命中并可恢复的前缀不必重跑这些位置的词嵌入（[Embedding](embedding.md)）、各层矩阵乘与注意力计算；新请求直接从实际恢复边界往后算。长文档问答和多轮对话常有很长的共享开头，因而能显著缩短首字等待时间 **TTFT**（Time to First Token，从请求到达到吐出首个输出 token 的时间）；实际收益取决于命中长度、排队等待与查表管理开销。

**省不掉新位置对历史的读取，也不会跳过解码与投机验证。** 新位置过注意力层时仍须回看全部可见历史（若采用稀疏注意力，索引器仍要扫描对应历史，见[注意力的代价](attention-cost.md)）。它同样不会跳过后续 Decode（逐词生成）以及[投机解码](speculative-decoding.md)的草稿验证。共享块虽可间接腾出显存容量、提升整体吞吐，但不能把 Prefill 命中率直接换算成 Decode 每步加速比。

代价有三条：

- **登记与查表消耗 CPU。** 按哈希粒度计算输入指纹、为写满的可复用块登记，并在新请求到来时逐段查表。长输入、哈希算法选择和并发登记量都会影响主机侧 CPU 开销，不能当作零成本。
- **空闲块保留登记与淘汰管理。** 没人用的块带着指纹排在空闲队列里，仍可随时分配给别的新请求；保留登记不等于继续独占显存容量。命中空闲队列里的块时会把它们摘出队列重新计数，会计规则见下节[池子的预算怎么分](#池子的预算怎么分满了怎么办)。
- **混合模型要为递推状态留档。** 带[线性注意力](linear-attention.md)（如 **KDA** 门控增量注意力或 **Mamba** 状态空间层）的混合模型不存逐 token 的 K/V，想从中间恢复必须额外留出边界状态档，详见[混合注意力模型的多缓存组边界](#混合注意力模型的多缓存组边界)。

如果业务里每条请求开头都不同，或共享开头短于一个可恢复块长，就没有命中收益，却仍需承担哈希登记与查表开销。

## 哪些块能被共享

一句话：**写满、指纹相同、登记还在、且每个缓存组都能从该位置续算——四个条件同时满足，才能共享。** 查表前还有一道请求级门槛：被标记跳过读取的请求（例如要求计算提示词逐词对数概率 `prompt_logprobs` 的请求，默认将 `skip_reading_prefix_cache` 置真），会直接跳过查表、按未命中处理。

```wiki-diagram
file: prefix-caching-fig-hash-hybrid
```

上图把决定命中的两条主线画在一起：上半区展示标准链式块指纹如何把「前块哈希 + 本块 token + 额外身份键」串成链，交给共享池做引用计数（`touch`）与淘汰；下半区以一条 `2,000` token 输入走过三类缓存组为例，演示混合模型如何在「各缓存组只能缩短候选命中长度」的规则下从 `2,000 → 1,920 → 1,280` 收敛到共同恢复边界（三组角色详解见[混合注意力模型的多缓存组边界](#混合注意力模型的多缓存组边界)）。

- **链式块指纹（`block hash`）识别的是累计前缀。** 每一块的指纹都把「前一块的指纹、当前块 token 序列、额外输入身份键」一起哈希，确保前面哪怕改了一个词，后续所有块的指纹都会连带变化（哈希存在理论碰撞可能，不是数学恒等证明）。标准整块路径只登记写满的物理块，不足一整块的尾部默认不参与复用；部分尾块登记的跨版本条件见[缓存块分配](vllm-kv-block-allocation.md#版本差异)。
- **指纹认的是完整输入身份，不只是纯文本。** 在兼容的模型实例内，额外身份键涵盖 [LoRA](lora.md)（低秩微调适配器）标识、多模态媒体内容指纹、请求方传入的隔离盐值 `cache_salt` 以及直接输入词向量的身份标识。相同文字配不同图片或不同 LoRA 不会错用同一前缀状态；反之，当前序文本改动导致语言层 APC 块哈希失配时，单张媒体自身的视觉特征仍由视觉编码缓存 [`EncoderCacheManager`](multimodal-encoder-cache.md#encodercachemanager-如何独立于文本-prefix-caching-复用特征) 按独立媒体指纹复用，不必重跑视觉编码器（**ViT**，Vision Transformer）。跨实例共享还须满足 [KV Pool](kv-pool.md) 的兼容条件。
- **登记仍在池中且需通过容量与依赖检查。** 命中查的是内存里的「指纹 → 物理块」登记表；块一旦被驱逐覆写，登记即被抹除。此外，调度器在分配阶段会按本步已确定的非投机位置预先登记块号，随后 Worker 才执行前向写入数据，因此“已登记”不等于显存字节已经落盘，递推状态层还须通过本步状态依赖检查。

## 池子的预算怎么分，满了怎么办

**没有单独的前缀缓存预算。** prefix caching 不划拨专属显存，共用引擎启动时切出的同一个物理块池。共享靠引用计数（`touch`）：几条请求指向同一物理块，计数就是几，**HBM**（High Bandwidth Memory，高带宽显存）里始终只存一份数据（完整机制见[缓存块分配](vllm-kv-block-allocation.md#引用计数什么时候大于-1共享登记与驱逐)）。记住三条核心账本规则：

- **共享零拷贝。** 命中仍被其他在跑请求持有的块时，只给引用计数加 1，空闲块数不变；命中已归还空闲队列的块时，会将其摘出队列并扣减空闲块数。两种情形都不必复制显存字节。
- **驱逐在被借走时顺手发生。** 计数归零的块带着旧指纹排回空闲队列；被新请求借走覆写前，后来请求仍可把它捡回复用，真正被借走时才抹掉旧指纹。归还按逻辑块倒序入队，使序列开头的块留在队尾最晚被淘汰——前缀恰好位于开头，这正好最大化复用机会。若冷前缀体量超过 HBM 池容量、频繁被淘汰重算，且主机内存富余，可搭配 [KV cache CPU offload](kv-cache-cpu-offload.md) 在主机内存增设第二层冷前缀备份。
- **池满按整条请求抢占。** 命中空闲块同样要计入本步容量核验；池子不够时宁可抢占整条请求退回等待队列，也不借半截块（详见[池子不够时](vllm-kv-block-allocation.md#池子不够时宁可抢占也不借一半)）。

共享与倒序归还的完整过程可在交互 3D 场景[块表中的缓存生命周期](block-table.md#scene-inference-mechanism-1)的“共享前缀”阶段直观观察。如果遇到“前缀命中率很高，但续算仍需额外回放准备”，需核对命中是否覆盖了滑窗缺失历史，详见 [SWA 有界回放](swa-bounded-replay.md#encoder-与-decoder-回放解决的是两件事)。

### 固定分块链式哈希 APC vs RadixAttention（基数树），以及与分块预填充的协同

业界前缀缓存主要有两条实现路线：**vLLM 的固定分块链式哈希 APC**，以及以 SGLang 为代表的 **RadixAttention（基数树，Radix Tree）**。两者目标一致，在匹配粒度与索引维护开销上各有取舍：

| 对比维度 | vLLM 固定分块链式哈希 APC | SGLang RadixAttention（基数树） |
| --- | --- | --- |
| **索引结构** | 固定块长 `block_size` 的链式哈希表 `hash(前块哈希, 本块 token, 额外键)` | 压缩前缀树（Radix Tree），每条边存放可变长 token 序列 |
| **命中粒度** | 整块对齐（如 `16` 或昇腾默认 `128` token；不足一整块的尾部默认不命中） | 树边可在任意分叉点劈开；`page_size=1` 时达**逐 token 粒度**，分页部署（`page_size > 1`）仍向下对齐到页边界 |
| **查表与维护开销** | 逐块 $O(1)$ 哈希查找，无树节点分裂、合并与指针维护，与 [PagedAttention](paged-attention.md) 物理页天然对齐 | 命中与淘汰需维护树边劈分、节点引用和叶节点 **LRU**（Least Recently Used，最近最少使用）驱逐队列，树管理略重 |
| **典型适用面** | 固定块分页执行器（含昇腾 `block_size=128` 向量化访存）、多组混合缓存按块对齐 | 多轮树状分支搜索、短分叉频繁、配合细粒度页减少尾部重算的场景 |

**与 [Chunked Prefill（分块预填充）](chunked-prefill.md) 的协同分工清晰明确：先由 APC 跳过已命中前缀，再由分块预填充切分剩余未命中后缀。** 请求进入调度时，`get_computed_blocks` 先查出连续命中的完整前缀块并推进已算进度 `num_computed_tokens`；随后分块预填充只对剩余未命中后缀按当步可用预算切块计算。例如在空载示意下，一条 `10,000` token 输入若命中前 `4,096` token、单步预算 `2,048` token，引擎直接跳过前 `4,096` token，仅对后 `5,904` token 分 `3` 步完成 Prefill。对于带线性注意力的混合模型，在 `align` 模式下若单步预算足够跨过可留档块边界，调度器会把切分终点向下对齐到块边界以便状态落档；块长大于单步余量时，也允许先推进不落档的子块步，待跨过整块边界再落档。

## 混合注意力模型的多缓存组边界

**在单组标准注意力模型（如 `Qwen3-8B`、`Qwen3-30B-A3B`）中，所有层共用同一套 `block_size = 128` 的物理块，只要前缀写满整块就能复用；但在同时包含全注意力与线性注意力的混合模型里，前缀复用必须跨所有缓存组求交集。**

调度器通过 `HybridKVCacheCoordinator` 在多组之间循环协商公共命中长度，核心规则只有一条：**各组只能缩短候选命中长度。** 从最长候选位置出发，逐组检查当前位置能否续算；只要有一组接不上，就把候选长度退回到该组能接上的最近边界，再让其余所有组重新核验，直到全部组停在同一恢复点：

- **全注意力 / 压缩注意力组（Full / MLA，多头潜在注意力）**：按物理块整块保存逐位置历史（稀疏变体还附带 `indexer` 稀疏索引器压缩键），要求整块写满、输入指纹匹配且登记仍在池中。
- **线性注意力 / 状态空间组（Mamba / KDA，门控核增量线性注意力）**：不存逐位置 K/V，只在块边界留下递推状态档。默认 `mamba_cache_mode="align"` 仅在调度步终点恰好落在块边界时留档（并强制要求开启分块预填充），旧状态档归还池子留作可淘汰缓存；恢复时只要目标位置恰好有档即可，前面跳过的位置用占位块填充。
- **不可缓存私有组与哈希粒度过滤**：部分混合模型含私有临时尾状态组（如 `indexer` 稀疏索引器滑动窗口尾状态，不满足 `is_prefix_cacheable`）。`v0.30.0` 起，昇腾在解析哈希粒度前先过滤掉不可缓存组，再对剩余可缓存组求最大公约数，避免私有小块把哈希粒度强行拉碎。

对照前图下半区的三组对齐尺（示意：Full 组与 KDA 组逻辑块长为 `640` token，输入长 `2,000` token）：先由 Full 组按 `640` 整块向下砍到 `1,920`（$3 \times 640$）；接着 KDA 组检查发现此前只在 `1,280`（$2 \times 640$）留下 `align` 状态档、`1,920` 无档，于是把候选再砍回 `1,280` 并触发全组重核；最后尾状态滑窗组确认 `1,280` 覆盖近期窗口放行，三组最终共同收敛在 **`1,280`**——这就是「输入哈希粒度再细，公共恢复边界仍受最严苛缓存组卡死」的直观写照。当需要进一步核对异构 5 缓存组（`12` 层稀疏 MLA + `34` 层 KDA + 尾状态、`align` 模式下 `640` token 公共恢复边界）的历史双机完整账本时，请直接阅读独立案例分册：[GLM-5.3-Flash 五组规格与前缀复用边界](glm-5-3-flash-kv-and-mtp.md#5-缓存组规格协商块表写入与前缀复用边界)。

## 常见误解

- **「开了前缀缓存，相同内容就绝不会在显存里存两份。」** 命中已有登记块时只填[块表](block-table.md)、增加引用计数，确实零拷贝；但如果两条相同开头的请求并发同时起算，在各自登记前仍可能暂时分配出两份相同内容的物理块（登记表允许一个指纹映射到多个物理块，不会事后合并）。
- **「前缀命中省的是显存读取，所以也能直接加速 Decode。」** 直接省的是 Prefill 阶段的重算；新位置仍要读取全部可见历史，且后续 Decode 与[投机解码](speculative-decoding.md)验证照常执行。TTFT 收益与 Decode 每步耗时应分开测量。
- **「两段文字一模一样，就一定能命中。」** 必须同时满足完整输入身份一致（含 LoRA 标识、多模态内容指纹、`cache_salt`）、达到可恢复整块边界且物理块尚未被驱逐。
- **「整段提示词 100% 命中，就一个 token 都不用算。」** 引擎必须把全命中上限锁在 `num_tokens - 1`，至少留最后 1 个词重算以产出下一词的 `logits`；按块边界对齐时甚至可能触发最后整块重算。
- **「输入哈希能切到多细，就能按多细的位置恢复。」** 哈希识别粒度不等于状态保存粒度；混合模型最终能复用的位置被最严苛的缓存组（整块或 `align` 状态档）卡死。

## 生产边界与防坑速查表

| 边界项 / 常见踩坑 | 触发条件与精确约束（`v0.30.0` 主基线） | 失败表现与工程处置 |
| --- | --- | --- |
| **混合模型开 APC 却关分块预填充** | 含线性注意力层的混合模型走 `mamba_cache_mode="align"` 时，强依赖分块预填充做步终点对齐 | 启动直接触发断言失败 `Chunked prefill is required for mamba cache mode 'align'.`；保持默认开启分块预填充 |
| **手动指定 `--prefix-match-unit` 无法整除** | 显式设置细粒度匹配单元但除不尽任一可缓存组的块长或状态压缩步长 | 启动期抛 `ValueError` 拒绝启动；按所有可缓存组块长的公约数配置或留空使用默认 |
| **请求携带 `prompt_logprobs` 却困惑零命中** | 只要请求启用提示词对数概率，引擎默认置 `skip_reading_prefix_cache = True` 跳过查表 | 表现上该请求 TTFT 不降但仍正常写缓存；仅在确需评估提示词概率时开启 |
| **多租户隔离错用默认空盐值** | 共享同一服务实例的不同租户未区分请求级 `cache_salt` | 共享相同前缀会命中同一缓存块并可能带来侧信道计时差异；多租户场景按租户注入不可预测的 `cache_salt`（注意它不是鉴权也不是显存配额） |
| **哈希算法切换缺少依赖或误判兼容** | `--prefix-caching-hash-algo` 默认 `sha256`；选 `xxhash` / `xxhash_cbor` 需安装 `xxhash` 包 | 缺包启动报错；`cbor`（CBOR，简明二进制对象序列化格式）仅提供规范序列化，不会让不同模型或不同量化配置的缓存块跨实例互通 |
| **纯短前缀或高唯一性流量硬开 APC** | 业务共享开头普遍不足 `128` token（昇腾默认块长）或每条开头均不相同 | 无 Prefill 复用收益却持续付出 CPU 哈希与查表开销；此时显式传 `--no-enable-prefix-caching` 关闭 |

## 对照源码

### 怎么开与开销边界

总开关为 `--enable-prefix-caching`（`v0.30.0` 未显式传参时读取 `ModelConfig.is_prefix_caching_supported`，生成式单组与混合模型均默认开启）[C11][C12]；关闭请显式传入 `--no-enable-prefix-caching`。哈希算法由 `--prefix-caching-hash-algo` 控制（默认 `sha256`，可选 `sha256_cbor`、`xxhash`、`xxhash_cbor`）[C13]；租户级隔离通过请求字段 `cache_salt` 注入首块指纹链，随后传递到整条前缀。离线对照验证可参考官方前缀缓存设计与使用文档[S2][S3]。

### 源码位置

- **命中查表、末词上限与引用计数**：`KVCacheManager.get_computed_blocks` 执行查表并将全命中上限锁在 `request.num_tokens - 1`[C4]，`allocate_slots` 按已确定非投机位置预先登记块号[C5]；`BlockPool.touch` 递增共享块引用计数并在命中空闲块时将其摘出空闲队列[C8]。
- **链式块指纹与额外身份键**：`generate_block_hash_extra_keys` 汇总 LoRA、多模态指纹、`cache_salt` 与输入嵌入标识，`hash_block_tokens` 将前块哈希、当前块 token 与额外键拼成链式指纹[C6]；`resolve_kv_cache_block_sizes` 解析调度粒度与哈希粒度[C7]。
- **多缓存组协同与昇腾补丁**：上游 `HybridKVCacheCoordinator.find_longest_cache_hit` 通过各组只能缩短候选长度的循环收敛公共恢复边界[C9][C10]；昇腾 `patch_kv_cache_utils.py` 依据 `is_prefix_cacheable` 剔除私有不可缓存尾状态组[C14]，`patch_mamba_config.py` 对齐线性注意力 `align` 块长[C15]。
- **架构对照、数值推导与待核项**：SGLang RadixAttention 压缩前缀树与叶节点 LRU 驱逐架构见原论文[S1]；`4` 位置/块、`10` 位置示例与 `10,000` 词分块示意为教学假设[A]；`Qwen3-8B` 单块 `18 MiB` 与共享 `2` 块零拷贝省 `36 MiB` 由 `144 KiB/tok × 128` 严格推出[D]；混合模型开启 `align` 留档的实际 TTFT 收益与高并发 CPU 哈希占比受负载与淘汰率影响，需在目标昇腾环境按同负载开关对照实测[I][!]。
