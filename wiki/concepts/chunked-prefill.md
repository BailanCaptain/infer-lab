---
id: chunked-prefill
title: Chunked prefill：长提示词分几步算完，正在生成的请求不被卡住
type: feature
origin: gap
summary: >-
  Chunked prefill
  让调度器在一条长提示词装不下本步剩余预算时，只排预算容得下的那一段位置并存好历史、下一步从断点续算，历史与递推状态跨段延续，仅最后一段产出首个输出
  token；它保护同批 decode 请求不被长提示词卡住，代价是长请求首字更晚与前缀历史重复读取。
aliases:
  - Chunked Prefill
  - 分块预填充
  - 分块 Prefill
chapters:
  - '02'
sources:
  - 'https://arxiv.org/abs/2308.16369'
  - 'vllm@ced6857a:docs/configuration/optimization.md#L41-L62'
  - 'vllm@ced6857a:vllm/v1/core/sched/scheduler.py#L561-L685'
  - 'vllm@ced6857a:vllm/v1/core/sched/scheduler.py#L1066-L1095'
  - 'vllm@ced6857a:vllm/v1/core/sched/scheduler.py#L1520-L1550'
  - 'vllm@ced6857a:vllm/v1/core/sched/scheduler.py#L340-L435'
  - 'vllm@ced6857a:vllm/config/scheduler.py#L70-L95'
  - 'vllm@ced6857a:vllm/config/scheduler.py#L185-L194'
  - 'vllm@ced6857a:vllm/config/scheduler.py#L287-L315'
  - 'vllm@ced6857a:vllm/engine/arg_utils.py#L2705-L2816'
  - 'vllm@ced6857a:vllm/distributed/utils.py#L127-L160'
  - 'vllm-ascend@c09d3e20:vllm_ascend/platform.py#L231-L245'
  - 'vllm-ascend@c09d3e20:vllm_ascend/platform.py#L1075-L1115'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ascend_config.py#L712-L736'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ascend_config.py#L816-L828'
  - 'vllm-ascend@c09d3e20:vllm_ascend/core/scheduler_profiling_chunk.py#L107-L115'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/model_runner_v1.py#L1479-L1488'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/model_runner_v1.py#L1706-L1734'
  - 'vllm-ascend@c09d3e20:vllm_ascend/utils.py#L1482-L1553'
  - 'vllm-ascend@c09d3e20:docs/source/user_guide/feature_guide/batch_invariance.md#L186-L192'
  - 'vllm-ascend@c09d3e20:docs/source/user_guide/feature_guide/dynamic_chunk_pipeline_parallel.md#L196-L208'
  - 'vllm-ascend@c09d3e20:docs/source/user_guide/feature_guide/pipeline_parallel.md#L180-L257'
verified:
  - releases/v0.30.0
evidence: C
relations:
  - to: prefill
    kind: variant-of
    note: 同一条请求的 prefill 分到几步做，只有最后一段产出首个 token
  - to: continuous-batching
    kind: builds-on
    note: 复用 waiting 与 running 两队列及单步进度差公式，把长提示词余量拼进同轮迭代混跑
  - to: paged-attention
    kind: builds-on
    note: 前序段落算出的 KV 按分页块留在显存，后续分块直接跨段读取而无需事后拼接结果
  - to: block-table
    kind: builds-on
    note: 分块切点不必对齐物理块边界，执行侧按步前已算进度编位置号并查块表定位写入槽位
  - to: pd-disaggregation
    kind: alternative-to
    note: 分块把混进同一步的 prefill 压在预算内；PD 分离让 prefill 与 decode 不在同一步执行
contradicts: []
updated: '2026-12-03'
legacyAnchors:
  怎么切: 怎么切每一步都是同一道减法
  核心权衡: 代价在哪首个-token-更晚旧历史要再读几遍
  异构旗舰对照glm-双机与投机步下的分块账: 落到标准部署qwen3-8b-在-2048-预算下怎样切开-6000-词
  混合模型与投机步下的分块账尾状态尖峰从哪来: 落到标准部署qwen3-8b-在-2048-预算下怎样切开-6000-词
  放到-glm-双机20000-个-token-的提示词分三步: 落到标准部署qwen3-8b-在-2048-预算下怎样切开-6000-词
  20000-个-token-的提示词怎样按-814481443712-切三步: 落到标准部署qwen3-8b-在-2048-预算下怎样切开-6000-词
rawSources:
  - raw/sha256-a784826e7872c29e9344402dd0c34d9437753b13b503dd7eb663ea72c2414099.md
  - raw/sha256-ab8d477aec6bfdfa592d8282eafcfa581f0abbd5f9a7f08e30f386f9a7864ecd.md
---

## 一条很长的提示词，能不能分几步算完？

**chunked prefill（分块预填充）是调度器处理长提示词的方式：一条提示词在本步剩余预算里装不下时，只先排预算容得下的那一段位置并存好历史。** 下一步从断开的位置接着算，直到最后一段提示词算完，才选出回答的第 1 个 token。

prefill 是处理提示词、建立后续计算所需历史的阶段，可以经过一步或多步；处理到最后一个提示词位置后，选出回答的第一个 token。之后进入 decode，普通路径逐个推进，投机路径可以一轮验证多个候选，区别见 [Prefill 与 Decode](prefill.md#回答的第一个字出来之前模型在算什么)。「一步」是模型对一批请求做的一次前向；一步的位置预算由调度器封顶，为什么按位置而非请求条数算，见[连续批处理](continuous-batching.md)与[调度器](vllm-scheduler.md#为什么按-token-设预算还要另设请求数上限)。

进入数字算账前，先把这件事想成**货运长列车与同城快递车共用同一座收费道口**：

```wiki-diagram
file: chunked-prefill-plate-tollbooth
```

下面用一组便于手算的示意数走一遍。假设每步最多算 `8` 个位置。`A`、`B` 两条请求已经在生成回答，每步各算 `1` 个位置；这时来了一条新请求 `C`，提示词有 `14` 个 token，占位置 `0–13`。

```wiki-diagram
file: chunked-prefill
```

- **每一步先照顾 A、B。** 它们各拿 `1` 个，`8` 个里还剩 `6` 个，全给 `C`。
- **C 的 14 个位置分三步算完。** 第 1 步算位置 `0–5`，第 2 步算 `6–11`，第 3 步算 `12–13`。三段不是三份各自独立的提示词：第 2 段从位置 `6` 接着编号，并读第 1 段存下的历史。
- **只有最后一段产出回答。** 每一步末尾，模型都会在 `C` 本步最后一个位置上选一个 token，但前两步提示词还没读完，选出来的不作为请求输出；第 3 步算完位置 `13`，选出的 `y₀` 才是 `C` 的第一个输出 token。
- **第 4 步起 C 也转入 decode。** 它送进 `y₀`，和 `A`、`B` 一样每步 `1` 个位置。
- **A、B 一步也没停。** 这 4 步里它们每步都前进 `1` 个位置。

## 为什么要切：不切的话，一步会被一条长提示词撑大

在单条请求上限保持默认的示意场景中，关闭分块后，一条提示词必须一步算完。要让 `C` 进得来，每步的预算就得开到装得下整段提示词（真实部署里要装得下允许的最长输入 `max_model_len`），`C` 进来的那一步就被撑大了：

$$N_{\text{不切}} = 1 + 1 + 14 = 16\text{ 个位置}, \qquad N_{\text{切开}} = 1 + 1 + 6 = 8\text{ 个位置}$$

| 调度方式（示意：A、B 各占 `1` 个位置，C 提示词 `14` 个位置） | C 进场那一步的位置账 | 对同批 A、B 输出间隔（ITL）的影响 |
| --- | --- | --- |
| **不切（C 一步算完）** | `1 + 1 + 14 = 16` 个位置 | A、B 各只差 `1` 个位置，也必须等这 `16` 个位置整步算完才拿到下一个 token |
| **切开（每步最多 `8` 个位置）** | `1 + 1 + 6 = 8` 个位置 | 长提示词工作量摊入 3 步，每步最多 `8` 个位置，A、B 每步照常推进 |

同一步里的请求是一起算完、一起拿结果的。提示词越长，不切的那一步就越大：一条几万 token 的提示词，会让正在流式生成的请求在这一步上明显卡顿。衡量这种相邻两个输出 token 时间间隔的指标叫 **ITL**（Inter-Token Latency，词间间隔）。

分块还带来第二个好处：**每一步都能把 decode 和一段提示词拼在同一批里做前向**，增加权重复用和分摊算子下发开销的机会。decode 每条请求的新位置少，提示词块常包含较多位置，合批后多行输入共用同一张权重矩阵；实际访存量与加速幅度取决于缓存命中、内核分块和批次形状，理想复用模型见 [Prefill 与 Decode](prefill.md#为什么把已知的位置合成一步代价在哪)。

关闭分块且单条上限保持默认 `0` 时，还有一处排队阻塞：只要队首那条新请求整段装不下本步余量，调度器这一步便直接停止接纳后续等待请求，排在它后面的短请求也只能跟着干等。注意预算封住的是**一步算多少个位置**，不是一步花多少毫秒；每步实际耗时还取决于模型结构、历史长度、同批并发与跨卡通信。

## 代价在哪：首个 token 更晚，旧历史要再读几遍

把长提示词切开不是白来的，代价集中在三处：

1. **C 的第一个 token 要等三步（拉长 TTFT）。** 不切时，`C` 在进场那一步末尾就拿到 `y₀`；切开后前两步都只在读提示词，从请求到达到首个输出 token 的耗时（**TTFT**，Time To First Token，分层口径见[敲下回车之后](request-journey.md#第一程敲下回车到首字上屏ttfb--ttft--ttfc--ttfa-各量哪一段)）随之拉长。调参时须先看瓶颈在哪：只有在剩余预算实际构成截断上限（未被单条上限 `--long-prefill-token-threshold` 或 KV 块余量先行卡住）时，调小预算才会缩小单步分块，调大预算才给单步留出更多 prefill 空间。
2. **后面的块仍要重访前面的可见历史。** 对保留全部因果历史的普通注意力，各位置要读取自己与前序位置的 K、V（存放在 [KV cache](kv-cache.md) 与分页块池 [PagedAttention](paged-attention.md) 中）。第 2 段依赖第 1 段，第 3 段依赖前两段。假设每个调度块内充分复用、每段可见历史只计一次（比较逻辑覆盖范围，非实际 HBM 读取次数），因果打分总对数仍保持 $\sum_{i=1}^{14} i = 105$ 对不变，但跨步重复覆盖的前序历史范围显著扩大：

| 统计项（示意，普通因果注意力） | 不切（1 步算完） | 按 `6、6、2` 切成三段 | 因果与访存含义 |
| --- | --- | --- | --- |
| **可见历史范围分别计一次** | `14` 个位置 | $6 + 12 + 14 = 32$ 个位置 | 增加跨段重复覆盖的前序历史范围（实际 HBM 读量取决于内核分块与缓存复用） |
| **因果打分的位置对总数** | $1 + 2 + \dots + 14 = 105$ 对 | `105` 对 | 位置 $i$ 始终只和 $0 \dots i$ 打分，分块不删减因果计算量 |

3. **每一步都多一点步间杂活。** 步数变多后，调度与输入准备每步都要多跑一次；前两步末尾还会在 `C` 本段最后一个位置上白做一次词表投影和采样并丢弃结果（白做的只是这 1 个位置，不是整段前向重跑）。

## 怎么切：每一步都是同一道减法

调度器里没有单独的「切块模式」。它对每条请求只记两个数：应算到的位置和已算到的位置，两者之差就是还差几个。每一步先续 `running` 列表，再用剩余预算接纳 `waiting` 队列，对每条请求套用同一道减法——本步排给它的位置数，取「还差几个」与「剩余预算」中的较小值（两队列细节见[调度器](vllm-scheduler.md#调度器怎样排一步还差几个--截断--借块--记账)）：

$$\Delta n = \min(\text{应算总位置数} - \text{已算位置数},\ \text{剩余预算})$$

按剩余预算截断长提示词以允许分块为前提：关闭分块时，如果 `waiting` 请求经过单条上限截断后的位置数仍超过剩余预算，调度器会退出 `waiting` 接纳循环；允许分块时，才先排入预算容得下的部分，差不完的余数自然留到下一步。对照示意数（每步总预算 `8`，`A`、`B` 先扣 `2` 个，剩 `6` 个），`C` 的 `14` 个位置按 `6、6、2` 切成三步：

| 步序 | 步前已算与待补差额 | 本步分配算式 | 排批后调度计数与预算余量 |
| --- | --- | --- | --- |
| **第 1 步**（从 `waiting` 接纳） | 已算 `0`，还差 $14 - 0 = 14$ | $\min(14 - 0,\ 8 - 2) = 6$（算位置 `0–5`） | 调度计数更至 `6`；整步用满 `8` |
| **第 2 步**（留在 `running` 续跑） | 已算 `6`，还差 $14 - 6 = 8$ | $\min(14 - 6,\ 8 - 2) = 6$（算位置 `6–11`） | 调度计数更至 `12`；整步用满 `8` |
| **第 3 步**（在 `running` 收尾） | 已算 `12`，还差 $14 - 12 = 2$ | $\min(14 - 12,\ 8 - 2) = 2$（算位置 `12–13`） | 调度计数更至 `14`，本步产出 `y₀`；整步只用 `4`，余下 `4` 可排别的新请求或空着 |

下面的精简伪代码省略了前缀缓存命中、异步输出占位与借块回退，集中展示 `running` 先续跑、`waiting` 后接纳的截断顺序差异，以及「排批时按步前位置切段、排批完成后先更新调度计数（模型前向尚未开始）」的记账时机（`num_tokens_with_spec` 含已生成词与草稿候选，无草稿时等于 `num_tokens`）：

```python
scheduled = []  # (req, 步前已算位置, 本步排入位置数)
for req in running:  # 1. 先续已在 running 里的请求（含未算完的提示词续段）
    need = req.num_tokens_with_spec - req.num_computed_tokens
    if 0 < long_prefill_token_threshold < need:
        need = long_prefill_token_threshold
    n = min(need, token_budget)
    token_budget -= n
    scheduled.append((req, req.num_computed_tokens, n))

for req in waiting:  # 2. 再用剩余 token_budget 接纳 waiting 新请求
    need = req.num_tokens - req.num_computed_tokens
    if 0 < long_prefill_token_threshold < need:
        need = long_prefill_token_threshold
    if not enable_chunked_prefill and need > token_budget:
        break  # 关闭分块且截后仍超余量时，直接停止本步 waiting 接纳
    n = min(need, token_budget)
    token_budget -= n
    scheduled.append((req, req.num_computed_tokens, n))

for req, _, n in scheduled:  # 3. 排批完成后（_update_after_schedule）先更新调度计数
    req.num_computed_tokens += n
    req.is_prefill_chunk = req.num_computed_tokens < req.num_tokens
```

第 1 步 `C` 排进批次后就转入 `running`，第 2、3 步与 `A`、`B` 一起优先续跑；排批完成后（不等模型前向跑完），调度器先在 `_update_after_schedule` 里把 `C` 的调度计数按 `0 → 6 → 12 → 14` 更新，并标记提示词是否尚未算完。这份计划交给执行侧以后，一段提示词在一步内依次走过调度、输入准备、前向与采样四道工序：

```wiki-diagram
file: chunked-prefill-flow
```

1. **调度。** 定下这一段排几个位置；排批完成后先更新调度计数 `num_computed_tokens` 并标记 `is_prefill_chunk`。
2. **准备输入。** 执行侧仍使用**步前位置**（本步排批前的已算数，而非调度器刚更新的值）编位置号——第 2 段从 `6..11` 起编，不从 `0` 重来——并查 [block table](block-table.md) 算出写入槽位。本例各 prefill 段长度均大于 `1`，混批或续段整批贴 `ChunkedPrefill` 执行标签，表示「已有部分历史在缓存里」（拼批见[输入准备](prepare-inputs-flow.md)）。
3. **前向。** 普通注意力读前面各段存下的历史与本段新算的 K、V；线性注意力（如门控增量线性注意力 **KDA**）从上一段留下的状态接着推；本段新增历史写进槽位指定的地址。
4. **采样。** 每条请求都在自己本步最后一个位置选一个 token。`C` 的提示词还没算完时，这个 token 丢掉，下一步回到调度续排；算完了，选出的就是第一个输出 token `y₀`，下一步起 `C` 按 decode 排。

## 历史状态必须跨段延续

切成几段听上去像事后要把几段结果「拼起来」，其实根本没有拼接这一步。分块保持提示词原有位置顺序，后一段直接依赖前序已建好的历史，靠三样东西严丝合缝接上：

- **位置号接得上。** 第 2 段从位置 `6` 开始编，[因果掩码](attention-qkv.md#因果掩码限定每个位置能访问的历史)（每个位置只能看自己和前面的位置）照常生效：位置 `6` 看得到 `0–6`，位置 `11` 看得到 `0–11`。分段既不改位置编号，也不改因果依赖关系，算出的结果与一步算完一致。
- **历史接得上（保存形态随模型结构而异）。** 普通注意力保存逐位置 K、V：第 1 段写进 KV cache 的内容原样留着，第 2 段只追加新位置并读回旧历史。[线性注意力](linear-attention.md)（每条请求只维护定长递推状态）则不存逐位置 K、V，而是读入上一段算完的状态续算、再写回末状态——不能把「存好历史」一概理解为存逐位置 K、V。
- **请求之间互不干扰。** `A`、`B`、`C` 在同一步里一维紧致合批前向，但各自使用独立的位置号、各自的块表与状态槽；`A` 的 decode 读 `A` 的历史，`C` 的分块读 `C` 的历史。

丢弃采样只针对本步结束后已算数还没追上提示词长度的请求：这次选出的 token 既不追加到请求输出，也不返回客户端；若请求携带了随机种子，随机数生成器（RNG）偏移量还会往回拨 `4`，避免白采样打乱后续真正的生成采样。

## 细节：切点、单条上限和关掉分块

- **切点不看 KV 块的边界。** token 预算管一步算多少个位置，KV 块大小管历史按多大一格存、怎样寻址；即使两者数值相等，含义也不同。调度器按预算切分，一段可以停在物理块中间，下一段接着往同一块的剩余槽位写。
  - **边界与例外（混合模型 `align` 模式）**：只有混合模型开启 [prefix caching](prefix-caching.md)、且不支持逐块保存线性注意力状态而回退到 `align` 模式时，调度器才通过 `_mamba_block_aligned_split` 把每段向下取整到块长整数倍（最后不足一块的尾巴照常算）。
  - **边界与例外（多模态整张媒体区间与跨步特征复用）**：纯文本提示词可在任意位置切开，但图像、视频编码器（ViT，视觉 Transformer 编码器）使用双向注意力，单张媒体必须整张一次编码。默认允许语言序列在多模态占位区间内跨步切分时，由 [`EncoderCacheManager`](multimodal-encoder-cache.md#encodercachemanager-如何独立于文本-prefix-caching-复用特征) 通过引用计数跨多个调度步保留该张媒体的编码结果供后续分块消费；若开启 `disable_chunked_mm_input`（或当步编码器计算预算装不下整张媒体），调度器会把切点回退到该媒体起点之前，绝不把半张媒体送进编码器。
- **单条请求一步的上限（`--long-prefill-token-threshold`）。** 该参数限制单条请求在一步里最多拿多少位置，默认 `0`（不限）；它在剩余预算之前先截一刀，`running` 和 `waiting` 两边都生效。假如在首屏示意里设成 `4`，`C` 会按 `4、4、4、2` 分四步算完，前三步各给其他新请求留出 `2` 个位置，代价是 `C` 的首个输出 token 再晚一步。
- **关掉分块。** 用户未显式传参时，框架按模型是否支持分块自动决定（生成式编码器-解码器结构返回不支持）。手动关闭且单条上限为默认 `0` 时，一条比余量长的新请求排不进来，本步立即停止接纳后续等待请求。关闭分块还要求每步预算不小于 `max_model_len`，否则启动报错；生成式模型手动关闭分块时上游还会打印警告，提示可能引发崩溃或输出错误。
- **每步实际切多少，不只看预算。** 在跑请求数、空闲 KV 块余量、已算进度、为[投机解码](speculative-decoding.md)预留的位置以及块不够时的抢占，都会改变某一步实际分给长提示词的额度。首屏 `6、6、2` 只是便于手算的定常算例，不代表默认策略对多条长请求公平。
- **昇腾自带的扩展变体。** `vllm-ascend` 还提供按耗时画像动态切块的 `ProfilingChunkScheduler`（`v0.30.0` 可用，`v0.34.0+` 已移除）、按批量作业水位控准入的调度器等扩展（见[昇腾上跑的是哪个调度器](vllm-scheduler.md#昇腾上跑的是哪个调度器)与 [profiling chunk 配置](../params/profiling-chunk-config.md)），未显式开启时默认不接管。

## 落到标准部署：Qwen3-8B 在 2048 预算下怎样切开 6,000 词？

在 `v0.30.0` 通用昇腾部署（`vllm@ced6857a` + `vllm-ascend@c09d3e20`）中，以单卡 **`Qwen3-8B`**（无投机解码，单组标准 GQA，`block_size = 128`）运行在线 `vllm serve` 为例，默认单步预算为 **`max_num_batched_tokens = 2048`**。

假设此时 `running` 队列里已有 `2` 条正在 decode 的请求，每条每步只占 `1` 个位置（无投机候选，共占 `2` 格）。这时新来一条 `6,000` token 的长提示词：每步可供它使用的剩余预算为 $2048 - 2 = 2046$ 个位置，于是整段提示词干净地拆成 `3` 步算完，**仅在最后一段产出首个输出 token `y₀`**：

| 步序（`Qwen3-8B`，总预算 `2048`） | `2` 条 decode 占用 | 新提示词本步排入 | 步末累计已算与 KV 块（`128` 词/块） | 本步末状态与产出 |
| --- | --- | --- | --- | --- |
| **第 1 步** | `2` | `2,046`（位置 `0–2045`） | `2,046 / 6,000`；累计借 `16` 块 | prefill 未完，段末采样丢弃 |
| **第 2 步** | `2` | `2,046`（位置 `2046–4091`） | `4,092 / 6,000`；累计借 `32` 块 | prefill 未完，段末采样丢弃 |
| **第 3 步** | `2` | `1,908`（位置 `4092–5999`） | `6,000 / 6,000`；累计借 `47` 块 | prefill 算完，产出首个输出 `y₀`；余 `138` 预算 |
| **第 4 步** | `2` | `1`（送入 `y₀`） | `6,001`；仍占 `47` 块 | 转入 decode，与前 `2` 条同批推进 |

把这笔账和物理块池对照，可以直观印证两点：
- **切点直接落在物理块中间。** `2,046 = 15 × 128 + 126`：第 1 段停在第 `15` 个逻辑块的第 `126` 格，第 2 段从同一块剩下的 `2` 格接着写，填满后再借第 `16` 块。
- **单组 GQA 的借块单调平滑、没有临时尖峰。** `Qwen3-8B` 每块占 `18 MiB`，三步分别累计占用 `16 → 32 → 47` 块（共 `846 MiB`）。至于多缓存组异构混合模型（如双机 `GLM-5.3-Flash` 在 `8,192` 预算下把 `20,000` 词拆成 `8,144 / 8,144 / 3,712` 三步，并因块长仅 `4` 的索引器尾状态组拉出单步 `2,037` 块尖峰），详见独立全案分册：[GLM 双池状态与 MTP 分册：混合模型批调度与尾状态尖峰](glm-5-3-flash-kv-and-mtp.md#混合模型批调度偏差与-kv-量化重定块推演)。

### v0.30.0 通用预算博弈：2048 默认值、投机扣额与并行耦合

在 `v0.30.0` 标准昇腾部署中，`max_num_batched_tokens` 从命令行解析到单步扣减，共有四条直接影响分块粒度的耦合链路（完整求值树见[核心 CLI 参数](core-cli-params.md)）：

```wiki-diagram
file: chunked-prefill-fig-budget-game
```

1. **为什么昇腾 `vllm serve` 默认预算只有 `2048`？** 上游 `EngineArgs.get_batch_defaults` 按设备总显存分档给默认值，$\ge 70\text{ GiB}$ 在线默认本应给 `8192`。但参数解析时 Worker 尚未初始化 `torch_npu`，`NPUPlatform.get_device_total_memory()` 主动抛 `NotImplementedError`，外层回落到 `device_memory = 0` 分支。因此在线 `vllm serve` 默认落到 `max_num_batched_tokens = 2048`、`max_num_seqs = 256`（离线 `LLM` 类默认 `8192` / `256`）。传入 `--performance-mode throughput` 会把未显式指定的两者翻倍。
2. **`running` 先扣 `1` 或 `1 + K` 个投机槽位。** V1 `Scheduler.schedule` 将单步 `token_budget` 初始化为 `max_num_scheduled_tokens`。它先遍历 `running`，为每条在跑 decode 请求扣除 $1 + K$ 个位置（$K$ 为投机草稿数 `num_spec_tokens`，普通解码 $K = 0$）。剩余预算才切给续跑或新入场的长提示词：高并发或大草稿数会压缩每步分块长度，迫使长文跨更多步并拉长 TTFT。
3. **`SP + PCP > 1` 向上取整（打印 `warning_once`）。** 当开启[预填充上下文并行（PCP）](context-parallel.md)（`prefill_context_parallel_size > 1`）且[序列并行（SP）](sequence-parallel.md)生效时，`AscendConfig` 需要让各 `tp × pcp`（张量并行度 × 预填充上下文并行度）分片切得均等，因此按 $\lceil B / (\text{tp} \times \text{pcp})\rceil \times (\text{tp} \times \text{pcp})$ 向上取整 `max_num_batched_tokens`，并通过 `logger.warning_once` 显式打印调整值，并非静默改写。
4. **`PP > 1` 与动态分块流水线（CPP）允许把预算放宽 `2~4×`。** 开启[流水线并行](pipeline-parallel.md)（`PP > 1`）后，`get_pp_indices` 把层权重与 KV 拆到各阶段，非末级阶段省去 `lm_head` 与词表 logits 峰值，单卡可承受更大预算。若在 `v0.30.0` 的 `PP > 1` 下开启[动态分块流水线 CPP](dynamic-chunked-pp.md)（[`profiling_chunk_config`](../params/profiling-chunk-config.md)，与 [`enable_balance_scheduling`](balance-scheduling.md)、[`dyntra_lb_config`](dyntra-lb.md) 互斥），`AscendConfig` 会**先于** `SP + PCP` 取整检查初始预算；预算小于 `min_chunk` 时打印 `logger.warning` 并将 `min_chunk` 下钳至该值（`v0.34.0+` 已移除 CPP）。

## 常见误解

先用 `6` 个提示词位置按 `2 + 2 + 2` 三轮累计写入 KV 缓存并由 `discard_requests_mask` 丢弃前两轮采样的对照图拆解常见误区，再逐条核实：

```wiki-diagram
file: chunked-prefill-fig-myths
```

- **「chunked prefill 是要手动打开的优化」**——默认开着。用户未显式设置开关时，框架按模型是否支持分块来决定；生成式编码器-解码器结构返回不支持，其余标准解码器模型默认开启。
- **「切开以后总计算量变少了，或者块切得越碎越好」**——没有变少，也绝非越碎越好。因果打分的位置对切不切都一样多，切太碎反而会成倍放大历史 KV 重复读取带宽、每步调度与空采样过滤杂活并推高长请求 TTFT；它换来的是单步工作量封顶。
- **「每一段都会吐出一个 token」**——只有最后一段产出首个输出 token `y₀`。中间几段虽然也会采样，但结果被直接丢弃，不追加到请求输出。
- **「后一段要把前几段的结果拼起来」**——没有拼接这一步。后一段从下一个位置号接着算，直接读前面存下的 KV 历史或递推状态。
- **「关掉它，正在生成的请求就不会被 prefill 拖慢」**——恰恰相反。关掉后每步预算必须开到装得下最长输入，单步涌入的位置只会更多；真正让 prefill 与 decode 不挤在同一步的做法是把两者拆到不同节点，即 [PD 分离](pd-disaggregation.md)。
- **「每一段正好是一个 KV 块，或者预算限制了 `max_model_len`」**——单步预算既不等于物理块长（切点可落在块中间），在开启分块时也不限制 `max_model_len`（默认 `2048` 预算照常跨多步跑完几万词长文）。
- **「每步设了固定位置预算，每步时延就有了固定毫秒上限，且多条长单会自动均分预算」**——预算封住的是位置数而非毫秒；且默认 `--long-prefill-token-threshold=0` 时先入 `running` 的长请求会吃满余量，需显式设正阈值才会截断单条配额。

## 生产边界与防坑速查表

| 边界项 / 常见踩坑 | 触发条件与精确约束（`v0.30.0` 主基线） | 失败表现与工程处置 |
| --- | --- | --- |
| **关闭分块且显式预算小于 `max_model_len`** | 传 `--no-enable-chunked-prefill` 且 `max_num_batched_tokens < max_model_len` | 启动直接抛 `ValueError: max_num_batched_tokens (...) is smaller than max_model_len (...)`；保持默认开启分块 |
| **开启逐位确定性（Batch Invariance）未关分块** | 昇腾 `batch_invariance` 模式不支持分块预填充、前缀缓存及驱逐重算抢占 | 须显式传 `--no-enable-chunked-prefill --no-enable-prefix-caching --block-size 128` 且预算 `>= max_model_len` |
| **混合模型 `align` 模式强关分块** | 含线性状态层且回退 `mamba_cache_mode == "align"` 时要求必须开启分块 | 触发断言 `Chunked prefill is required for mamba cache mode 'align'.` |
| **`v0.30.0` 开 `profiling_chunk_config` 踩互斥/MRV1 坑** | `pp <= 1`、叠开 `balance`/`dyntra_lb`，或在 MRV1 下叠加 `async_scheduling` 均被拦截 | 启动抛 `ValueError`；配异步须切 `VLLM_USE_V2_MODEL_RUNNER=1`（且 `v0.34.0+` 已彻底移除 CPP） |
| **多条长提示词互相饿死或单条吃满预算** | `--long-prefill-token-threshold` 默认 `0` 不限单条配额，先入 `running` 的长单会占满每步余量 | 按需设正整数 `--long-prefill-token-threshold`（`v0.32.0rc+` 可选自适应开关）或改用[短请求优先](short-request-first.md) |

## 对照源码

### 怎么开

完整参数入口见 [Scheduler 参数参考](vllm-scheduler.md#怎么开)与[核心 CLI 参数](core-cli-params.md)，本节聚焦 `v0.30.0`（`vllm@ced6857a` + `vllm-ascend@c09d3e20`）分块关键开关与校验：

- **默认启用与预算回退**：`_set_default_chunked_prefill_and_prefix_caching_args` 按模型分块能力默认开启，启用打印 `Chunked prefill is enabled with max_num_batched_tokens=%d.`[C9][C10]；昇腾 `get_device_total_memory` 初始化前抛异常使 `vllm serve` 回落 `2048` / `256`[C12]；`SP + PCP > 1` 打印 `warning_once` 向上取整至 `tp × pcp`[C14]。
- **核心校验与确定性边界**：关分块且预算严格小于 `max_model_len` 由 `verify_max_model_len` 抛 `ValueError`[C9]；`profiling_chunk_config` 与 `batch_invariance` 约束分别见平台配置与昇腾文档[C13][S20]。

### 源码位置

- **原理与调度切分**：SARATHI 论文提出长 Prefill 切块与 Decode 混批[S1]；上游优化文档给出预算对 TTFT/ITL 的权衡[S2]；`Scheduler.schedule`、`running`/`waiting` 两趟截断、`_mamba_block_aligned_split` 与 `_update_after_schedule` 步前记账位于 `scheduler.py`[C3][C5]。
- **配置、昇腾预算耦合与执行标签**：`SchedulerConfig`、`get_pp_indices`、`AscendConfig` 与 `refresh_block_size` 定义阈值、DP 节拍门控、CPP 校验与常规 `128` 块长刷新[C7][C11][C19]；`model_runner_v1.py` 计算 `discard_requests_mask` 丢弃未完段采样并构建 `AscendAttentionState`[C17][C18]。
- **算例口径与待核项**：每步预算 `8`（`A/B` 各 `1`、`C` `14 → 6, 6, 2`）为教学设定[A]；`Qwen3-8B` 在 `2,048` 预算下切分 `6,000` 词为 `2,046 / 2,046 / 1,908` 及 `16 → 32 → 47` 块（`846 MiB`）由公式严格推出[D]。待核：昇腾不同机型上调整 `--max-num-batched-tokens` 对 TTFT 与 ITL 分位分布的实测曲线[I]。
