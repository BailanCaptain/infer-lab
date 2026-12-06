---
id: chunked-prefill
title: Chunked prefill：长提示词分几步算完，正在生成的请求不被卡住
type: feature
origin: gap
summary: >-
  Chunked prefill 让调度器在长提示词装不下本步剩余预算时按预算分段计算、跨段延续 KV 历史或递推状态，仅最后一段产出首个输出 token；它在不拆实例的前提下压低同批 decode 停顿，代价是长请求首字更晚、前缀历史跨段重读与试跑激活峰值耦合。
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
  - 'vllm@ced6857a:vllm/engine/arg_utils.py#L2904-L2994'
  - 'vllm@ced6857a:vllm/distributed/utils.py#L127-L160'
  - 'vllm@ced6857a:vllm/model_executor/models/config.py#L635-L650'
  - 'vllm-ascend@c09d3e20:vllm_ascend/platform.py#L231-L245'
  - 'vllm-ascend@c09d3e20:vllm_ascend/platform.py#L1075-L1115'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ascend_config.py#L712-L736'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ascend_config.py#L816-L828'
  - 'vllm-ascend@c09d3e20:vllm_ascend/core/scheduler_profiling_chunk.py#L107-L115'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/model_runner_v1.py#L1479-L1488'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/model_runner_v1.py#L1706-L1734'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/model_runner_v1.py#L3038-L3043'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L567-L637'
  - 'vllm-ascend@c09d3e20:vllm_ascend/utils.py#L1482-L1553'
  - 'vllm-ascend@c09d3e20:docs/source/user_guide/feature_guide/batch_invariance.md#L84-L195'
  - 'vllm-ascend@c09d3e20:docs/source/user_guide/feature_guide/dynamic_chunk_pipeline_parallel.md#L196-L208'
  - 'vllm-ascend@c09d3e20:docs/source/user_guide/feature_guide/pipeline_parallel.md#L180-L257'
  - 'vllm@ced6857a:vllm/v1/core/sched/scheduler.py#L1750-L1795'
  - 'raw:sha256-98d6d73e95b70ca222595dae1ec4a72589432e386f6e09b0ac90a1dc34696aef.md#L712-L717'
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
contradicts: []
updated: '2026-12-06'
legacyAnchors:
  怎么开: 两组可直接照抄的昇腾配置配方
  怎么切: 怎么切每一步都是同一道减法
  核心权衡: 代价在哪首个-token-更晚旧历史要再读几遍
  异构旗舰对照glm-双机与投机步下的分块账: 落到标准部署qwen3-8b-在-2048-预算下怎样切开-6000-词
  混合模型与投机步下的分块账尾状态尖峰从哪来: 落到标准部署qwen3-8b-在-2048-预算下怎样切开-6000-词
  放到-glm-双机20000-个-token-的提示词分三步: 落到标准部署qwen3-8b-在-2048-预算下怎样切开-6000-词
  20000-个-token-的提示词怎样按-814481443712-切三步: 落到标准部署qwen3-8b-在-2048-预算下怎样切开-6000-词
rawSources:
  - raw/sha256-a784826e7872c29e9344402dd0c34d9437753b13b503dd7eb663ea72c2414099.md
  - raw/sha256-ab8d477aec6bfdfa592d8282eafcfa581f0abbd5f9a7f08e30f386f9a7864ecd.md
  - raw/sha256-98d6d73e95b70ca222595dae1ec4a72589432e386f6e09b0ac90a1dc34696aef.md
---

## 一条很长的提示词，能不能分几步算完？

线上推理服务最常见的突发卡顿，往往来自一条几万字的长提示词：它刚冲进前向计算，同批里正在流式吐字的其他用户就会瞬间定住一两秒。**chunked prefill（分块预填充）就是调度器化解这种拥堵的机制：当一条提示词装不进本步剩余计算预算时，只先排入预算容得下的那一截并存好历史，下一步从断点续算，直到最后一段提示词算完才产出回答的第 1 个 token。**

先对齐两个高频术语：prefill 是读入整段提示词、建立后续计算所需历史的阶段，可以一步算完，也可以拆成多步；算完提示词最后一个位置后，模型才选出回答的第 1 个 token。随后请求进入 decode，普通路径每步推进 `1` 个位置，投机路径每步可验证多个草稿候选（区别见 [Prefill 与 Decode](prefill.md#回答的第一个字出来之前模型在算什么)）。「一步」是模型对一批请求做的一次前向，每步最多算多少个位置由调度器封顶（为什么按位置而非请求条数设预算，见[连续批处理](continuous-batching.md)与[调度器](vllm-scheduler.md#为什么按-token-设预算还要另设请求数上限)）。在单实例混部架构里，分块预填充负责给单步位置数封顶；它与[前缀缓存（Prefix Caching）](prefix-caching.md)先跳过重复前缀的分工互补，也与把两阶段拆到不同实例的 [PD 分离](pd-disaggregation.md)互为路线选择。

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

如果关闭分块，且单条请求上限保持默认的 `0`，一条提示词就必须一步算完。要让 `C` 进得来，每步预算至少得放宽到装得下整段提示词——在真实部署里，这意味单步预算不得小于允许的最长输入 `max_model_len`。`C` 进来的那一步立刻被撑大：

$$N_{\text{不切}} = 1 + 1 + 14 = 16\text{ 个位置}, \qquad N_{\text{切开}} = 1 + 1 + 6 = 8\text{ 个位置}$$

| 调度方式（示意：A、B 各占 `1` 个位置，C 提示词 `14` 个位置） | C 进场那一步的位置账 | 对同批 A、B 输出间隔（ITL）的影响 |
| --- | --- | --- |
| **不切（C 一步算完）** | `1 + 1 + 14 = 16` 个位置 | A、B 各只差 `1` 个位置，也必须等这 `16` 个位置整步算完才拿到下一个 token |
| **切开（每步最多 `8` 个位置）** | `1 + 1 + 6 = 8` 个位置 | 长提示词工作量摊入 3 步，每步最多 `8` 个位置，A、B 每步照常推进 |

同一步里的请求是一起算完、一起拿结果的。提示词越长，不切的那一步就越重：一条几万 token 的提示词，会让正在流式生成的请求在这一步上明显卡顿。衡量相邻两个输出 token 时间间隔的指标叫 **ITL**（Inter-Token Latency，词间间隔）。

分块还带来第二个收益：**每一步都能把 decode 和一段提示词拼在同一批里前向**，增加权重复用并分摊算子下发开销。decode 每条请求只有少量新位置，提示词块往往更宽，合批后多行输入共用同一张权重矩阵；实际访存量与加速幅度取决于缓存命中、内核分块和批次形状，理想复用模型见 [Prefill 与 Decode](prefill.md#为什么把已知的位置合成一步代价在哪)。不过在昇腾上也要看清另一面：若图模式设为 `FULL_DECODE_ONLY`（见 [ACL Graph](acl-graph.md)），纯 decode 步走整图重放，而混入预填充块的步会贴上 `ChunkedPrefill` 标签退回 Eager 执行。

关闭分块且单条上限保持默认 `0` 时，还会触发队首阻塞：只要 `waiting` 队首的新请求整段装不下本步余量，调度器这一步便直接停止接纳后续等待请求，排在后面的短请求也只能跟着干等。同时务必记住：**预算封住的是一步算多少个位置，不是一步花多少毫秒**；单步真实耗时还受模型结构、历史长度、并发规模与跨卡通信共同决定。

## 代价在哪：首个 token 更晚，旧历史要再读几遍

把长提示词切开不是免费的，工程代价集中在三处：

1. **C 的第一个 token 要等三步（拉长 TTFT）。** 不切时，`C` 在进场那一步末尾就能拿到 `y₀`；切开后前两步都在读提示词，从请求到达到首个输出 token 的耗时（**TTFT**，Time To First Token，分层口径见[敲下回车之后](request-journey.md#第一程敲下回车到首字上屏ttfb--ttft--ttfc--ttfa-各量哪一段)）随之拉长。调参前须先确认瓶颈在哪里：只有剩余预算真正构成截断上限、而非被单条上限 `--long-prefill-token-threshold` 或空闲 KV 块余量先行卡住时，调小或调大批预算才会直接改变分块宽度。
2. **后面的块仍要重访前面的可见历史。** 对保留全部因果历史的普通注意力，各位置要读取自己与前序位置的 K、V，它们存放在 [KV cache](kv-cache.md) 与分页块池 [PagedAttention](paged-attention.md) 中。第 2 段依赖第 1 段，第 3 段依赖前两段，因此分块越碎，跨步重复扫描的前缀历史越多。
3. **每一步都多一点步间杂活。** 步数变多后，调度与输入准备每步都要多跑一次；前两步末尾还会在 `C` 本段最后一个位置上白做一次词表投影和采样并丢弃结果——注意白做的只是这 `1` 个位置，不是整段前向重跑。

拿 `14` 个位置的示意算例对照一下：假设每个调度块内充分复用、每段可见历史只计一次（比较逻辑覆盖范围，而非实际 HBM 读取字节数），因果打分总对数仍保持 $\sum_{i=1}^{14} i = 105$ 对不变，但跨步重复覆盖的前序历史范围从 `14` 涨到了 `32`：

| 统计项（示意，普通因果注意力） | 不切（1 步算完） | 按 `6、6、2` 切成三段 | 因果与访存含义 |
| --- | --- | --- | --- |
| **可见历史范围分别计一次** | `14` 个位置 | $6 + 12 + 14 = 32$ 个位置 | 增加跨段重复覆盖的前序历史范围（实际 HBM 读量取决于内核分块与缓存复用） |
| **因果打分的位置对总数** | $1 + 2 + \dots + 14 = 105$ 对 | `105` 对 | 位置 $i$ 始终只和 $0 \dots i$ 打分，分块不删减因果计算量 |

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
  - **与前缀缓存的分工**：同时开启 [Prefix Caching](prefix-caching.md) 时，调度器先查出连续命中的完整前缀块并直接推进 `num_computed_tokens`；分块预填充只负责把剩余未命中的后缀按剩余预算切段计算，不会重算已命中的前缀。
  - **混合模型 `align` 模式边界**：若混合模型开启 [Prefix Caching](prefix-caching.md)、且不支持逐块保存线性注意力状态而回退到 `align` 模式，调度器会通过 `_mamba_block_aligned_split` 把每段向下取整到块长整数倍，最后不足一块的尾巴照常算。此模式下强制关闭分块会在启动期触发断言 `Chunked prefill is required for mamba cache mode 'align'.`。
  - **多模态整张媒体区间边界**：纯文本可在任意位置切开，但图像与视频编码器（ViT，视觉 Transformer 编码器）使用双向注意力，单张媒体必须整张一次编码。默认允许语言序列在多模态占位区间内跨步切分时，由 [`EncoderCacheManager`](multimodal-encoder-cache.md#encodercachemanager-如何独立于文本-prefix-caching-复用特征) 靠引用计数跨多个调度步保留编码结果供后续分块消费；若开启 `disable_chunked_mm_input` 或当步编码器计算预算装不下整张媒体，调度器会把切点回退到该媒体起点之前，绝不把半张媒体送进编码器。
- **单条请求一步的上限（`--long-prefill-token-threshold`）。** 该参数限制单条请求在一步里最多拿多少位置，默认 `0`（不限）。它在剩余预算之前先截一刀，且在 `running` 与 `waiting` 两边都生效。假如把首屏示意里的上限设成 `4`，`C` 就会按 `4、4、4、2` 分四步算完，前三步各给其他新请求留出 `2` 个位置，代价是 `C` 的首个输出 token 再晚一步。从 `v0.32.0rc` 起新增单请求独跑免截断与自适应开关 `long_prefill_token_threshold_adaptive`（仅在阈值 `> 0` 时生效，按 `max(阈值, input_budget // 请求数)` 为单条配额兜底；未设正阈值时开自适应不起作用）；从 `v0.34.0` 起进一步补上关闭分块时忽略该上限的守卫。
- **关掉分块。** 用户未显式传参时，框架按模型是否支持分块自动决定，生成式编码器-解码器结构默认返回不支持。手动关闭分块且单条上限保持默认 `0` 时，一条比余量长的新请求排不进来，本步会立即停止接纳后续等待请求。关闭分块同时要求每步预算不小于 `max_model_len`，否则启动直接报错；对支持分块的生成式模型手动关闭分块，上游还会打印警告提示可能引发崩溃或输出错误。
- **每步实际切多少，不只看静态预算。** 在跑请求数、空闲 KV 块余量、已算进度、为[投机解码](speculative-decoding.md)预留的草稿槽位、块池吃紧时的抢占，以及多 DP 组间的 `prefill_schedule_interval` 节拍门控，都会改变某一步实际分给长提示词的额度。首屏 `6、6、2` 只是定常手算例，不代表默认策略对多条长请求天然公平。
- **昇腾自带的扩展变体。** `vllm-ascend` 在 `v0.30.0` 提供按耗时画像动态切块的 `ProfilingChunkScheduler`（`v0.34.0+` 已移除），以及按批量作业水位控准入的调度器等扩展，未显式开启时默认不接管（见[昇腾上跑的是哪个调度器](vllm-scheduler.md#昇腾上跑的是哪个调度器)与 [profiling chunk 配置](../params/profiling-chunk-config.md)）。

## 落到标准部署：Qwen3-8B 在 2048 预算下怎样切开 6,000 词？

在 `v0.30.0` 标准昇腾部署中，以单卡 **`Qwen3-8B`**（BF16 权重，无投机解码，单组标准 GQA，`block_size = 128`）运行在线 `vllm serve` 为例，不手传参数时的默认单步预算为 **`max_num_batched_tokens = 2048`**。

假设此时 `running` 队列里已有 `2` 条正在 decode 的请求，每条每步只占 `1` 个位置（无投机候选，共占 `2` 格）。这时新来一条 `6,000` token 的长提示词，每步可供它使用的剩余预算为 $2048 - 2 = 2046$ 个位置，于是整段提示词拆成 `3` 步算完，**仅在最后一段产出首个输出 token `y₀`**：

| 步序（`Qwen3-8B`，总预算 `2048`） | `2` 条 decode 占用 | 新提示词本步排入 | 步末累计已算与 KV 块（`128` 词/块） | 本步末状态与产出 |
| --- | --- | --- | --- | --- |
| **第 1 步** | `2` | `2,046`（位置 `0–2045`） | `2,046 / 6,000`；累计借 `16` 块 | prefill 未完，段末采样丢弃 |
| **第 2 步** | `2` | `2,046`（位置 `2046–4091`） | `4,092 / 6,000`；累计借 `32` 块 | prefill 未完，段末采样丢弃 |
| **第 3 步** | `2` | `1,908`（位置 `4092–5999`） | `6,000 / 6,000`；累计借 `47` 块 | prefill 算完，产出首个输出 `y₀`；余 `138` 预算 |
| **第 4 步** | `2` | `1`（送入 `y₀`） | `6,001`；仍占 `47` 块 | 转入 decode，与前 `2` 条同批推进 |

把这笔账落到物理块池与真机显存上，两件事会立刻清晰：

- **切点直接落在物理块中间。** `2,046 = 15 × 128 + 126`：第 1 段停在第 `15` 个逻辑块的第 `126` 格，第 2 段从同一块剩下的 `2` 格接着写，填满后再借第 `16` 块。
- **单组 GQA 的借块单调平滑、没有临时尖峰。** `Qwen3-8B` 每块占 `18 MiB`，三步分别累计占用 `16 → 32 → 47` 块（共 `846 MiB`）。对照 [Ascend 910B3 真机实测基线](../sources/ascend-910b3-measured-baseline.md)，单卡 `910B3`（进程可见 `60.96 GiB`，`u = 0.85`）上 `Qwen3-8B` 加载权重 `15.29 GiB` 后可划出 `36.29 GiB` 可用 KV 池（`264,192 tokens`，另在预算外保留 `2.59 GiB` 录图显存），单条 `6,000` 词请求约占该 KV 池的 `2.3%`。至于多缓存组异构混合模型（如双机 `GLM-5.3-Flash` 在 `8,192` 预算下把 `20,000` 词拆成 `8,144 / 8,144 / 3,712` 三步，并因块长仅 `4` 的索引器尾状态组拉出单步 `2,037` 块尖峰），详见独立全案分册：[GLM 双池状态与 MTP 分册：混合模型批调度与尾状态尖峰](glm-5-3-flash-kv-and-mtp.md#混合模型批调度偏差与-kv-量化重定块推演)。

### v0.30.0 通用预算博弈：2048 默认值、激活峰值与并行耦合

在 `v0.30.0` 标准昇腾部署中，`max_num_batched_tokens` 从命令行解析、显存试跑一直到单步扣减，受六条直接耦合的规则牵制（完整 6 分支求值树见[核心 CLI 参数](core-cli-params.md)）：

```wiki-diagram
file: chunked-prefill-fig-budget-game
```

1. **为什么昇腾 `vllm serve` 默认预算只有 `2048`？** 上游 `EngineArgs.get_batch_defaults` 按设备总显存分三档给默认值：`>= 160 GiB` 在线给 `16384`，`70 ~ < 160 GiB`（非 A100）在线给 `8192`。但在标准 CLI 参数解析阶段，Worker 尚未初始化 `torch_npu`，`NPUPlatform.get_device_total_memory()` 主动抛 `NotImplementedError`，外层捕获后回落到 `device_memory = 0` 分支。因此在线 `vllm serve` 默认落到 `max_num_batched_tokens = 2048`、`max_num_seqs = 256`（离线 `LLM` 类默认 `8192` / `256`）。传入 `--performance-mode throughput` 会把未显式指定的两项各自翻倍。
2. **两类自动抬下限：关分块与多模态整图前缀模型。** 未手传 `--max-num-batched-tokens` 时，若传入 `--no-enable-chunked-prefill`，上游自动把预算下限抬到不小于 `max_model_len`（手传且更小则启动期直接报错）。若加载的是不可切块的多模态前缀模型（如 Gemma 4 这类 `is_mm_prefix_lm` 模型），上游会调用 `_get_min_mm_batched_tokens` 自动把批预算抬升到单项媒体的最低 token 下限，保证整张图或整段音频能装进同一步。
3. **`running` 先扣 `1` 或 `1 + K` 个投机槽位。** V1 `Scheduler.schedule` 将单步 `token_budget` 初始化为 `max_num_scheduled_tokens`，先遍历 `running` 为每条在跑 decode 请求扣除 `1 + K` 个位置（$K$ 为投机草稿数 `num_spec_tokens`，普通解码 $K = 0$）。剩余预算才切给续跑或新入场的长提示词：高并发或大草稿数会直接压缩每步分块宽度，迫使长文跨更多步并拉长 TTFT。
4. **`profile_run()` 激活峰值与可用 KV 池的显存耦合。** 调大 `--max-num-batched-tokens` 并非只影响时延：启动阶段 `NPUWorker.determine_available_memory` 会调用 `profile_run()`，直接按满宽 `self.max_num_tokens`（即最终生效的批预算）跑一遍摸底假前向，将测得的激活与工作区峰值从固定预算线 $M_{\text{total}} \times u$ 中扣掉，余下的显存才切成 KV 池（详见 [KV cache 显存预算](kv-cache-memory-profiling.md)）。在 `910B3` 可见 `60.96 GiB` 的固定池子里，盲目把批预算拉到 `16384` 或 `32768`，既会拉大单步激活峰值、反向压缩可用 KV 块数，又会增加高峰并发抢占的风险。
5. **`SP + PCP > 1` 告警后向上取整。** 开启[预填充上下文并行（PCP）](context-parallel.md)（`prefill_context_parallel_size > 1`）且[序列并行（SP）](sequence-parallel.md)生效时，`AscendConfig` 需要让各 `tp × pcp` 分片长度均等，因此会按以下公式向上取整 `max_num_batched_tokens`，并通过 `logger.warning_once` 显式打印调整值（并非静默改写）：

   $$B'_{\text{tokens}} = \left\lceil \frac{B_{\text{tokens}}}{\text{TP} \times \text{PCP}} \right\rceil \times (\text{TP} \times \text{PCP})$$

6. **`PP > 1` 与动态分块流水线（CPP）允许放宽 `2~4×`。** 开启[流水线并行](pipeline-parallel.md)（`PP > 1`）后，`get_pp_indices` 将层权重与 KV 拆到各阶段，非末级阶段省去 `lm_head` 与全词表 logits 峰值，单卡激活和显存余量更宽裕。在 `v0.30.0` 的 `PP > 1` 下叠加[动态分块流水线 CPP](dynamic-chunked-pp.md)（[`profiling_chunk_config`](../params/profiling-chunk-config.md)，与 [`enable_balance_scheduling`](balance-scheduling.md)、[`dyntra_lb_config`](dyntra-lb.md) 互斥），官方指南建议将批预算放宽到固定分块的 `2~4×`；`AscendConfig` 会**先于** `SP + PCP` 取整检查初始预算，若小于 `min_chunk` 则打 `logger.warning` 并将 `min_chunk` 下钳至该预算（`v0.34.0+` 已彻底移除 CPP）。

### 两组可直接照抄的昇腾配置配方

下面给出两类最常用的启动命令（均无行尾注释干扰，复制即可跑），每组下方说明取值理由。

**配方 A：单卡 `Qwen3-8B` 长提示词与在线对话混部（放宽预算 + 限制单条霸占）**

```bash
export ASCEND_RT_VISIBLE_DEVICES=0
export PYTORCH_NPU_ALLOC_CONF=expandable_segments:True
export VLLM_LOGGING_LEVEL=INFO
vllm serve /path/to/Qwen3-8B \
    --served-model-name qwen3-8b \
    --tensor-parallel-size 1 \
    --gpu-memory-utilization 0.85 \
    --max-model-len 16384 \
    --max-num-seqs 128 \
    --max-num-batched-tokens 8192 \
    --long-prefill-token-threshold 4096 \
    --enable-prefix-caching \
    --compilation-config '{"cudagraph_mode":"FULL_DECODE_ONLY"}'
```

- **为什么这样配**：将 `--max-num-batched-tokens` 从昇腾默认 `2048` 放到 `8192`，能显著减少长提示词分块步数与前缀 KV 重读遍数；同时配合 `--long-prefill-token-threshold 4096`，避免先进入 `running` 的超长请求吃满每步余量而饿死后续新单；水位留在 `0.85` 为 `profile_run()` 激活峰值和切完 KV 后的录图留足预算外空间。

**配方 B：逐位确定性（`batch_invariance`）场景显式关闭分块**

```bash
export ASCEND_RT_VISIBLE_DEVICES=0
export VLLM_BATCH_INVARIANT=1
export VLLM_LOGGING_LEVEL=INFO
vllm serve /path/to/Qwen3-8B \
    --served-model-name qwen3-8b-det \
    --tensor-parallel-size 1 \
    --gpu-memory-utilization 0.85 \
    --no-enable-chunked-prefill \
    --no-enable-prefix-caching \
    --block-size 128 \
    --max-model-len 8192 \
    --max-num-batched-tokens 8192 \
    --max-num-seqs 64
```

- **为什么这样配**：官方预构建确定性镜像仅在编译期安装了 AscendC 算子包与 `batch_invariant_ops` wheel，编译期环境变量不会自动留存到运行期，因此启动时必须显式导出 `VLLM_BATCH_INVARIANT=1`（非官方镜像须先装好 `batch_invariant_ops` 自定义算子）。同时，昇腾 `batch_invariance` 模式不支持分块预填充、前缀缓存与驱逐重算抢占，必须显式关闭两者并配 `--block-size 128`，将 `--max-num-batched-tokens` 抬至不小于 `--max-model-len`（并适当压低 `--max-num-seqs` 避免满池触发抢占破坏确定性）。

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
| **关闭分块且显式预算小于 `max_model_len`** | 传 `--no-enable-chunked-prefill` 且 `max_num_batched_tokens < max_model_len` | 启动直接抛 `ValueError: max_num_batched_tokens (...) is smaller than max_model_len (...)`；保持默认开启分块或把预算抬至 `>= max_model_len` |
| **开启逐位确定性（Batch Invariance）未关分块或漏设环境变量** | 昇腾 `batch_invariance` 须已安装 `batch_invariant_ops`（官方镜像已预装），运行期必须导出 `VLLM_BATCH_INVARIANT=1`，且不支持分块预填充、前缀缓存及驱逐重算抢占 | 须先 `export VLLM_BATCH_INVARIANT=1` 并显式传 `--no-enable-chunked-prefill --no-enable-prefix-caching --block-size 128` 且预算 `>= max_model_len`，压低 `--max-num-seqs` 防满池抢占 |
| **混合模型 `align` 模式强关分块** | 含线性状态层且回退 `mamba_cache_mode == "align"` 时要求必须开启分块 | 启动触发断言 `Chunked prefill is required for mamba cache mode 'align'.` |
| **`v0.30.0` 开 `profiling_chunk_config` 踩互斥/MRV1 坑** | `pp <= 1`、叠开 `balance`/`dyntra_lb`，或在 MRV1 下叠加 `async_scheduling` 均被拦截 | 启动抛 `ValueError`；配异步须切 `VLLM_USE_V2_MODEL_RUNNER=1`（且 `v0.34.0+` 已彻底移除 CPP） |
| **盲目拉大 `--max-num-batched-tokens` 挖空 KV 池** | `profile_run()` 按满宽批预算摸底激活峰值，固定 $M_{\text{total}} \times u$ 预算内峰值上涨会等量压缩可用 KV 块 | 放宽预算后须对照启动日志 `Actual usage` 与 `Available KV cache memory`，必要时先截短 `--max-model-len` |
| **多条长提示词互相饿死或单条吃满预算** | `--long-prefill-token-threshold` 默认 `0` 不限单条配额，先入 `running` 的长单会占满每步余量 | 按需设正整数 `--long-prefill-token-threshold`（`v0.32.0rc+` 可选自适应开关）或改用[短请求优先](short-request-first.md) |

## 对照源码

### 源码位置

以下列出 `v0.30.0` 主基线（`vllm@ced6857a` + `vllm-ascend@c09d3e20`）的核心源码与文档落点；`v0.30.0 / v0.32.0rc / v0.34.0 / main` 四版本演进矩阵与升级关注点见上方版本切片（完整调度器参数入口另见 [Scheduler 参数参考](vllm-scheduler.md#怎么开)与[核心 CLI 参数](core-cli-params.md)）：

- **原理、优化文档与调度切分**：SARATHI 论文提出长 Prefill 切块与 Decode 混批[S1]；上游优化文档总结批预算对 TTFT 与 ITL 的双向权衡[S2]；`Scheduler.schedule` 的 `running` 扣额与预算截断位于 `scheduler.py`[C3]（`waiting` 接纳与关分块 `break` 见来源 4，`_mamba_block_aligned_split` 见来源 6，多模态 `disable_chunked_mm_input` 与编码器预算回退见来源 27），`_update_after_schedule` 步前推进 `num_computed_tokens` 与 `is_prefill_chunk` 见同文件后段[C5]。
- **默认启用、6 分支求值与并行取整**：`SchedulerConfig` 打印 `Chunked prefill is enabled with max_num_batched_tokens=%d.` 并在 `verify_max_model_len` 拦截关分块且预算小于 `max_model_len` 的配置[C9]（按模型能力自动启用与手动关分块告警见来源 10）；`_set_default_max_num_seqs_and_batched_tokens_args` 覆盖关分块抬下限与多模态整图保底（如 Gemma 4）等 6 分支[C11]（`SchedulerConfig` 阈值与 `prefill_schedule_interval` 见来源 7–8，`get_pp_indices` 见来源 12，`refresh_block_size` 见来源 23）；`NPUPlatform.get_device_total_memory` 初始化前抛 `NotImplementedError` 使 `vllm serve` 回落 `2048` / `256`[C14]；`SP + PCP > 1` 打印 `warning_once` 后向上取整至 `tp × pcp`[C17]。
- **显存耦合、执行标签与硬性拦截**：`NPUWorker.determine_available_memory` 经 `profile_run()` 扣除满宽批预算激活峰值[C22]；`model_runner_v1.py` 计算 `discard_requests_mask` 丢弃未完段采样[C19]（`AscendAttentionState` 构建与带种子 RNG 偏移回拨 `4` 见来源 20–21）；混合模型 `mamba_cache_mode == "align"` 强关分块触发断言[C13]；`v0.30.0` `profiling_chunk_config` 与异步 MRV1/`dyntra_lb` 校验位于 `platform.py`[C15]（`pp <= 1`、均衡调度互斥与 `min_chunk` 截断见来源 16，`ProfilingChunkScheduler` 入口见来源 18），`batch_invariance` 的 `VLLM_BATCH_INVARIANT=1` / 关分块要求、CPP 预算放大建议与 `PP > 1` 划层分别见昇腾文档[S24][S25][S26]。
- **算例口径、实测基线与待核项**：每步预算 `8`（`A/B` 各 `1`、`C` `14 → 6, 6, 2`）为教学设定[A]；`Qwen3-8B` 在 `2,048` 预算下切分 `6,000` 词为 `2,046 / 2,046 / 1,908` 及 `16 → 32 → 47` 块（`846 MiB`）由分页公式严格推出[D]；单卡 `Ascend 910B3` 可见显存 `60.96 GiB`、`Qwen3-8B` 权重 `15.29 GiB`、可用 KV 池 `36.29 GiB`（`264,192 tokens`）与预算外录图 `2.59 GiB` 采自真机实测快照[M28]。待核：昇腾不同机型上连续扫描 `--max-num-batched-tokens` 对 TTFT 与 ITL 分位分布的实测曲线[I]。
