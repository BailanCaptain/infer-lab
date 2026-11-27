---
id: deepseek-v4-1-flash
title: DeepSeek-V4.1-Flash：长历史怎样少存、少重算
type: concept
origin: direct
summary: 为什么 40 层模型读长文不必把历史算 40 遍、存 40 份？顺着前半层编码、后半层共享全局键值历史与交界截断走一遍，分清少算、少存与少读，核对配置与三笔内存账。
aliases:
  - DeepSeek V4.1 Flash
  - CED
  - Causal Encoder Decoder
  - YOCO 跨层共享
  - You Only Cache Once
  - compact_yoco_boundary
  - is_yoco_consumer_layer
  - CSA2
  - Hierarchical Sparse Indexer
  - DeepSeek 状态布局
  - DeepInfer 模型配置
  - V4.1-Flash
  - DeepSeek-V4.1
  - DeepSeek-V4
chapters:
  - '19'
order: 1
sources:
  - >-
    https://huggingface.co/deepseek-ai/DeepSeek-V4.1-Flash-1017/blob/1bae0e1088993b9b82de08f59de5be5a34e42170/config.json
  - 'https://arxiv.org/html/2609.19969v1'
  - >-
    https://github.com/deepseek-ai/DeepInfer/blob/774ce244b87cc0eb8d4b94ab9f5de2ab22049f01/deepinfer/hugging_face/config.py
  - >-
    https://github.com/deepseek-ai/DeepInfer/blob/774ce244b87cc0eb8d4b94ab9f5de2ab22049f01/deepinfer/worker/cache_engine.py
  - >-
    https://github.com/deepseek-ai/DeepInfer/blob/774ce244b87cc0eb8d4b94ab9f5de2ab22049f01/deepinfer/model_executor/models/v4_modules/yoco.py
  - >-
    https://github.com/deepseek-ai/DeepInfer/blob/774ce244b87cc0eb8d4b94ab9f5de2ab22049f01/README.md
  - 'https://github.com/vllm-project/vllm-ascend/blob/921ccc52c6d8c9864190b981792318a489aeadf4/docs/source/tutorials/models/DeepSeek-V4.1-Flash.md'
  - 'https://github.com/vllm-project/vllm-ascend/blob/921ccc52c6d8c9864190b981792318a489aeadf4/docs/source/user_guide/support_matrix/supported_models.md'
  - 'https://github.com/vllm-project/vllm-ascend/blob/921ccc52c6d8c9864190b981792318a489aeadf4/docs/source/tutorials/models/GLM5.3-Flash.md'
  - 'vllm-ascend@c09d3e20:docs/source/tutorials/models/DeepSeek-V4.1-Flash.md#L1-L65'
  - 'vllm-ascend@c09d3e20:vllm_ascend/models/deepseek_v41/cache_config.py#L1-L50'
  - 'vllm-ascend@8d6180e2:docs/source/tutorials/models/DeepSeek-V4.1-Flash.md#L1-L65'
  - 'vllm-ascend@8d6180e2:vllm_ascend/models/deepseek_v41/decoder_replay_layers.py#L1-L35'
  - 'vllm-ascend@c09d3e20:vllm_ascend/models/deepseek_v41/cache_config.py#L37-L107'
  - 'vllm-ascend@8d6180e2:vllm_ascend/models/deepseek_v41/decoder_replay_layers.py#L41-L77'
  - 'vllm-ascend@8d6180e2:vllm_ascend/models/deepseek_v41/decoder_replay_layers.py#L144-L217'
  - 'vllm-ascend@c09d3e20:docs/source/tutorials/models/DeepSeek-V4.1-Flash.md#L1606-L1626'
  - 'vllm-ascend@8d6180e2:docs/source/tutorials/models/DeepSeek-V4.1-Flash.md#L69-L76'
relations:
  - to: deepseek-serving-case
    kind: builds-on
    note: 生产页说明状态在服务间怎样移动，本页说明这些状态为什么不同
  - to: attention-cost
    kind: builds-on
    note: 回看历史长度怎样影响注意力的计算和读取成本
  - to: inference-performance-analysis
    kind: builds-on
    note: 后半输入截断的收益判断依赖设备耗时与请求关键路径的区分：局部计算变快后，仍须检查交接、排队和其他计算是否决定首字时间。
  - to: sparse-attention
    kind: builds-on
    note: CSA2 与两级稀疏索引器建立在通用稀疏注意力的筛选预算与重归一化机制上
  - to: mla
    kind: builds-on
    note: V4.1 单头 512 维全局 KV 压缩表示与 MLA 低秩压缩共享同一核心降存思路
verified:
  - releases/v0.23.0
  - releases/v0.26.0rc
  - releases/v0.30.0
  - main
evidence: I
contradicts: []
legacyAnchors:
  放回-glm-双机哪些知识可以共用: 跨层共享与线性状态怎样分别减少历史成本
updated: '2026-11-03'
---

**普通的 40 层全注意力模型读入十万字长文时，每一层都要独立算出并存下一份键值历史（KV cache，供后续生成查阅的中间表示）。DeepSeek-V4.1-Flash 通过前半层编码全局历史、后半层直接复用并截断前排输入，让绝大部分长提示词免跑后半层的完整前向。** 要看懂这套省算又省存的设计，先看普通模型为什么每层都要重算一份历史，再顺着层间交界处追踪哪条依赖被改写了（注意将它与无跨层 KV 共享的早期 `DeepSeek-V4-Flash` 区分开，见[模型接入总览](ascend-model-onboarding.md)）。

## 同一份长文，为什么每一层都要重新准备历史

假设用户让模型读一份长说明书。输入文字先切分成 **token**（模型处理的词元编号），映射为向量后逐层向上传递。每一层中的 **注意力（attention）** 负责回头查阅前文：当前位置发出查询向量 `Q`，与前文各位置的键向量 `K` 比对打分，再按权重汇总对应的值向量 `V`。这里的 `K` 和 `V` 就是供后续生成查阅的“历史表示”。

在 `Qwen3-8B`（36 层）这类标准逐层因果模型里，第 2 层的输入是第 1 层加工后的隐藏向量，第 20 层的输入又是前 19 层层层加工的结果。各层所处的特征空间不同，第 1 层算出的 `KV` 不能直接拿给第 20 层用。引擎开启 **KV cache** 后，只是把每层已经算好的 `K, V` 留在显存里，免去后续逐字生成时重算旧位置；但在首次读入长文时，一个 40 层的常规模型仍须逐层算满 40 层，显存里也得按 40 层各存一份。

V4.1 的 **CED（Causal Encoder-Decoder，因果编码器-解码器）** 从训练结构上改写了后半层获取远文历史的路径。推理源码常按其跨层复用范式称为 **YOCO（You Only Cache Once，全局历史只缓存一次）**：40 层语言主干分为前半（`encoder`）和后半（`decoder`），全网只指定 **4 个全局 KV 来源层**写出压缩全局 `KV`；其余层直接拿自己的查询向量 `Q` 读最近来源层的全局 `KV`，不再各自重算和保存长历史。下图把模型缩成四层，对照标准逐层路径与 CED 跨层共享路径：

```wiki-diagram
file: deepseek-model-intuition
```

图中蓝色格子是保存下来的历史，绿色格子是本次真正走过该层前向计算的输入位置。两种模型都能回顾完整前文，区别在于后半层的长历史直接复用前半层准备好的全局 `KV`。这是模型预训练时就固化下来的权重结构，不能给普通模型临时跳过后半层来凑出同样结果。

既然远文已经有了共享全局 `KV`，为什么图里后半层还要算末尾那一小截绿色格子？因为模型同时配有另一条专门看近邻的通路：**SWA（Sliding Window Attention，滑动窗口注意力）**，每层只看最近固定窗口（如 128 个位置）内的局部上下文，使用的是**各层独立维护的滑窗状态**。共享的全局 KV 不能代替这些窗口；因此进入后半层时，仍须让提示词末尾一小段位置走过后半各层，把各层的 SWA 窗口填上。由于截断后边界处更早的输入不再逐层更新，恢复出的是**有界近似窗口**——[下一页](swa-bounded-replay.md#只回放三个位置究竟少看了什么)会用两层小算例推演误差怎样在窗口边界传播。

还要留意一处命名边界：CED 里的 `encoder` 和 `decoder` 指语言主干的前半与后半层栈；多模态输入里的图片则先经过独立的视觉编码器 `Vision Encoder`（复用机制见[多模态视觉编码缓存](multimodal-encoder-cache.md)）转成视觉特征再拼入语言主干，两个 `encoder` 不是同一个部件。

这项结构优化发生在[一条请求的逐层前向](one-request.md#第-4-站-逐层前向每张卡上的形状通信和字节)内部，改变的是单次前向怎样生成和复用历史；而预填充与解码分离部署（P/D 分离，见 [PD 分离](pd-disaggregation.md)）改变的是把首次读入与逐字生成放到哪些实例上执行，两者正交且常在生产中叠加使用。

## 少算的是什么，仍然要算的是什么

把首次读入长提示词、建立历史的阶段称为 **Prefill**，把利用已有历史逐个吐出新词的阶段称为 **Decode**。代码在交界处完成两件事：用布尔标记识别复用全局 KV 的后半消费层（源码名 `is_yoco_consumer_layer`），并在最后一个来源层写完共享缓存后把输入裁短到末尾窗口（边界压缩，源码名 `compact_yoco_boundary`）。

沿着一条 100 个位置的输入，可以把前因后果串成三步：

1. **全部来源层跑满全长，攒齐全局 KV**：位置 `0–99` 完整走完前半层并由第 `2, 8, 14` 层（0 起算）产出前 3 份全局 `KV`，跨入第 `20` 层（最后一个全局 `KV` 来源层）时也先为完整批次写出第 4 份共享全局 `KV`。“投影”就是普通矩阵乘法——例如前半输出向量为 $(2, 1)$，投影权重某一列为 $(3, -1)$，内积 $2 \times 3 + 1 \times (-1) = 5$ 就是生成的某一个键值分量（仅作算术示意，非真实权重）。多组共享全局 `KV` 的层各自拥有独立的查询投影与后续专家网络，共用同一份 `KV` 绝不意味着各层算出相同输出。
2. **写完共享历史后，后半层只接收末尾边界行**：第 `20` 层写完共享全局历史后（4 层缩影里对应前 2 层写完跨入后 2 层时），前排位置 `0–95` 已完成全局 `KV` 贡献，又落在后续层 SWA 窗口之外。边界压缩逻辑（DeepInfer 的 `compact_yoco_boundary`，或 `vllm-ascend` MRV2 的 `AscendDecoderReplayLayers`）遂裁掉前排冗余行，只把末尾保留窗口 `96–99` 送入后续层（教学例保留 4 位；真实配置覆盖 128 滑窗及投机回退余量），并保留原位置号以读取 `0–99` 全局历史。注意起始层号条件：昇腾 `main` 仅在满足 `trim_cut_layer`（`PCP == 1`、关闭序列并行且第 20 层非 Engram）时才从第 `20` 层就地收紧回放行（覆盖 `20–39` 共 20 层）；开启 `PCP=4` 的 A3 PD 主配方则从下一层第 `21` 层起收紧（覆盖 `21–39` 共 19 层）。
3. **进入 Decode 后，新词正常走完全程**：开始逐字生成后，每一步新吐出的 token 本身就处在序列最末尾，既要查阅全局 `KV` 和近邻 `SWA`，又要更新各层滑窗并产出最终预测词表，因此每个新位置都会正常走完 40 层语言主干。

省掉的计算范围由此清晰（下文“后半 20 层”为对半教学近似，开启 `PCP > 1` 等未满足 `trim_cut_layer` 的配方实际收紧后 19 层）：**只有长提示词 Prefill 阶段、落在末尾保留区间之前的前排位置，免去了后半层栈的完整前向。**

仍用前后各两层的教学模型，把输入设为 100 个位置、后半保留末尾 4 个位置，将“1 个位置经过 1 层”记为 1 份工作（暂不计投影、索引筛选与搬运开销）：

| prefill 路径对比（示意：4 层模型，100 个输入位置，后半保留末尾 4 个位置） | 算式 | 层-位置工作量 |
| --- | --- | --- |
| 完整逐层处理 | $100 \times 4$ | **400 份** |
| CED 前半处理全部输入 | $100 \times 2$ | **200 份** |
| CED 后半只处理保留末尾 | $4 \times 2$ | **8 份** |
| **CED 两部分合计** | $200 + 8$ | **208 份** |

减少的是后半层上那些不再需要完整前向的输入位置，绝不是删掉模型后半层。这个计数也不等于运行时间减半：投影、窗口恢复、通信和低精度转换仍会花时间。短提示词若原本就落在保留区间，省下的工作更少。现场应同时看前后半层实际处理的位置数和耗时。

## 长历史还怎样减少存储和读取

CED 解释了后半的长历史从哪里来。接下来还有两笔成本：保存这些历史要占空间，每次使用它们又要读取数据。**CSA2（Compressed Sparse Attention 2）** 用压缩、稀疏选择和跨层复用减少这些成本，但三种做法省下的东西不同。

仍用六个历史位置作教学示意。先按模型规定把它们压成三个条目，给条目起名 A、B、C；每个条目都包含供 attention 使用的数值。这只是条目数量的示意，不把真实压缩计算简化成求平均。再假设当前查询只选中了 A、C，而相邻两层可以共享这份历史。

| 做了哪件事 | 保存的内容怎样变 | 这次读取怎样变 |
| --- | --- | --- |
| 压缩六个位置 | 历史用 A、B、C 三个条目表示 | 后续在压缩条目上选择和读取 |
| 稀疏选择 A、C | A、B、C 都还在，B 没被删除 | 本次只读取选中的 A、C |
| 让两层共享历史 | 两层各存一份，变成共同使用一份 A、B、C | 两层仍用自己的查询计算，结果可以不同 |

因此，下一次查询若选中 B，它仍然可以读到 B。看到“这次只读两个条目”，不能把缓存容量也按两个条目计算；看到“两层共享”，也不能以为第二层连查询和汇总都省掉了。前面的 CED 例子减少完整前向的输入位置，这里的三种做法分别改变历史表示、读取范围和保存份数。

那谁来决定读 A 还是 B？**索引器**先给候选历史打分，再选出要读取的条目。用于选择的索引 K，与随后读取的主 KV 是不同对象；执行一次索引计算，也不等于新保存了一整份主 KV。模型可以分别规定索引计算、索引 K 和主 KV 的共享范围，查容量时必须分开数。

后半层的 **Hierarchical Sparse Indexer**（两级稀疏索引器）把选择分成两级：先挑较大的候选块集合，再在集合内细筛条目。它像先确定要查哪些章节，再挑具体段落；候选集合不是最终全部读取的内容，筛选本身也要计算并保存选择结果（一般原理见[稀疏注意力](sparse-attention.md)）。下面先按原版布局算一笔分页字节账，再对照昇腾打包布局与真实配置。

## 一块历史到底存多少，而不是“40 层乘一遍”

**Block KV** 按历史位置分页，**state cache**（状态缓存）则按请求保存固定窗口和运行中的中间态。先看 **DeepInfer 原版**低精度布局（位域与分组见[低精度格式](low-precision-formats.md#deepseek-为什么几种缓存不用同一种-fp4)）：主 KV 单条目占 **288 B**（512 维 4 位浮点 `E2M1` 载荷 $256\text{ B}$，配每 16 项 1 字节缩放尺 $32\text{ B}$），索引 K 占 **68 B**（128 维 4 位载荷 $64\text{ B}$ 配每 32 项 1 字节缩放尺 $4\text{ B}$）；SWA 原版窗口每位置占 **528 B**（512 维 8 位载荷 $512\text{ B}$ 配每 32 项 1 字节缩放尺 $16\text{ B}$）。

固定模型有四个主 KV 来源，其余需要全局历史的层按配置复用它们，不能按模型的 40 层各算一份。考虑 128 个原始历史位置这一块：前三个来源采用压缩率 2，每个产生 64 条；后半的来源采用压缩率 1，产生 128 条。以下只算这四份分页主 KV 和索引 K 的载荷，假设该块完整、不计分配对齐。

$$\text{DeepInfer 原版单块载荷} = \left(3 \times \frac{128}{2} + 128\right) \times (288 + 68)\text{ B} = 320 \times 356\text{ B} = 113{,}920\text{ B}, \qquad \frac{113{,}920}{128} = 890\text{ B/原始位置}$$

| DeepInfer 原版 128 位置完整块分页载荷（不含对齐与状态缓存） | 算式 | 结果 |
| --- | --- | --- |
| 原版每条主 KV 加索引 K | $288 + 68$ | **356 B** |
| 前三个压缩来源（压缩率 2）条目数 | $3 \times (128 \div 2)$ | **192 条** |
| 第四个后半来源（压缩率 1）条目数 | $1 \times 128$ | **128 条** |
| **原版单块分页载荷合计** | $(192 + 128) \times 356\text{ B}$ | **113,920 B**（折合 **890 B/原始位置**） |

**昇腾 `vllm-ascend` 的缓存字节数不同，不能拿 `890 B` 直接做昇腾显存预算。** 在启用 A5 打包缓存（`uses_a5_packed_cache`）的分支上，主 KV 与 SWA 的每组缩放尺改为 **2 字节 BF16**：主 KV 单条目变为 $256 + 32 \times 2 = \mathbf{320\text{ B}}$，索引 K 仍为 **68 B**，SWA 每位置变为 $512 + 16 \times 2 = \mathbf{544\text{ B}}$。按同样 320 条四来源配比，仅计主 KV 与普通索引 K 时单块为 $320 \times (320 + 68) = 124{,}160\text{ B}$，折合 **$970\text{ B/原始位置}$**（折叠候选索引缓存与块对齐开销另计）；未启用 A5 打包缓存的硬件分支则改用 BF16 主 KV 与 INT8 索引（配 FP16 缩放尺），须按对应 `KVCacheSpec` 单独核算。

无论哪套布局，上面都还没算 SWA、压缩中间态、草稿状态、块表和空闲预留。**压缩中间态**保存尚未凑齐一个压缩分组时的累积结果；**环形缓冲**循环使用固定槽位保存最近窗口，另留投机回退空间。[KV cache spec](kv-cache-spec.md) 解释为何不同类型不能用一条“每层固定字节数”公式包办。

生产系统只把可复用的前半 SWA 部分保存到主机内存；后半窗口重建后用于当前 decode。运行时丢弃区仍可能在显存里占空间，“不进入持久存储”不等于“不分配”。状态的机器位置与跨服务传递继续见[生产实践](deepseek-serving-case.md#再追问一句哪些历史能找回哪些还得准备)。

## 固定配置里，哪些数字属于哪一部分

现在对照公开的 V4.1-Flash-1017 配置。下图先把 40 层 CED 语言主干、4 个全局 KV 来源层、混合专家（384 选 6 加 1 共享）、3 层多步草稿模块（DSpark）与主机内存 8 位条件记忆表（INT8 Engram）对上号，再逐项核对配置表：

```wiki-diagram
file: deepseek-v4-1-flash-fig-layer-stack
```

层号采用源码的**从 0 开始**计数；例如来源层 2 是读者数到的第 3 层。query 是当前位置用来查询历史的向量，多头让它从多个角度查询。

| 历史相关部件 | 配置与作用 |
| --- | --- |
| attention | 64 个 query 头，共享 KV 头数为 1；每条 KV 表示 512 项，含 64 项位置编码分量 |
| 历史压缩 | 前两层只用 SWA；其余前半层使用压缩率 2，后半层使用压缩率 1 |
| 主 KV 来源 | 层 2、8、14、20；其他使用全局历史的层映射到不晚于自己的最近来源层 |
| 索引 | query 头数 32、每头 128 维，最终选择上限 512；索引模块来源为 2、8、14、20、24、28、32、36，索引 K 的来源默认跟随主 KV 来源 |
| 后半候选池 | 来源层 20，最多 2048 个候选块、每块 8 个位置；候选池还不是最终读入的 512 个条目 |
| SWA | 窗口 128；窗口之外的历史仍可通过全局注意力访问 |

例如，源码层号 9 使用来源层 8 的主 KV，层号 25 使用来源层 20 的主 KV。虽然索引模块的来源还包括 24、28 等层，也不能据此把主 KV 多算几份。前面的分页账只按四个主 KV 来源计算；各层的 SWA 窗口仍需另记。

其他配置说明计算经过哪些部件。**MoE** 把一层的部分计算交给若干专家网络，由路由器为每个位置挑选专家；图片的 **patch** 是切分后送入视觉模型的小图块。它们影响工作量，但不是上表的历史条目数。

| 计算部件 | 配置与作用 |
| --- | --- |
| 语言主干 | 40 层，前后各 20 层；隐藏向量 5120 维，即每个位置在层间传递的一排数有 5120 项 |
| MoE | 每层一个共享专家和 384 个可选专家；每个位置选中其中 6 个，再加共享专家的计算 |
| 草稿模块 | 另有 3 个 [DSpark](dspark.md) 层（DeepSeek 用于投机解码的多 token 预测草稿模块），一次提出 5 个候选；不计入前述 40 层主干 |
| 图片路径 | Vision Encoder 32 层、隐藏宽度 1024、patch 边长 14；特征经过空间降采样和投影进入语言主干 |

模型还含 **[Engram 条件记忆](engram-conditional-memory.md)**，即按短 token 组合查询的条件记忆表；以及 **[mHC](layers-and-hidden.md#为什么要四条流sinkhorn-又管什么代价在哪)**，即在多条残差信息流之间混合和传递中间结果的结构。它们不等于请求的 KV cache。参数文件大小、单次激活的参数量、每请求历史状态大小因此是三笔不同的账，不能用其中一个替代另外两个。

## Engram 为什么把另一笔内存账放到主机上？

**[Engram](engram-conditional-memory.md) 是模型学到的条件记忆表：根据连续几个 token 的短组合（N-gram）查找已有条目，把查得的表示融入当前计算。** 可以把它想成模型自带的短语索引。例如当前短组合是 A、B，查表得到向量 e 用于当前层；换成 A、C 就可能查到不同条目（真实哈希索引与融合按模型定义执行，不是直接映射成最终回答）。主机主存（Host DRAM）经昇腾 CANN ACL 运行时锁页后供 NPU 按指针直读，以及跨实例经超节点共享内存池（MemFabric）或单边传输库（HIXL）共享大表的完整机制，见 [Engram 条件记忆专页](engram-conditional-memory.md)。

这张表属于模型参数，加载后可被多条请求读取。KV cache 则是某条请求处理到当前位置形成的历史，随输入和生成过程变化。两者都可能占主机内存，但内容、生命周期和传输目的不同：把 Engram 放到 CPU，不会顺便把请求的 KV cache 全部搬到 CPU，也不会免去 NPU 上其余权重和算子的显存。

Ascend 的 A3 教程选择把 INT8 Engram 表留在主机内存，再让**同一主机上的 DP rank（[数据并行](data-parallel.md) 中的单个独立副本编号）共享这份分配**。共享省的是重复的主机副本。例如 4 个本地 DP rank 若各需同一份大小为 E 的表，重复保存是 4E；共享这份表后是 E，少掉 3E。这个示意只算相同表的载荷，实际预算还包括索引、对齐、暂存与传输缓冲，也不能把“每台一份”误写成“整个 P/D 集群一份”。

这里还有硬件布局限制。官方 A3 示例暴露 16 个逻辑设备，而模型有 24 个 Engram 头；24÷16=1.5，无法按该设备路径均分，因此教程要求主机卸载与本地 DP 共享同时开启。它不是一个可随意关闭的纯性能建议。A2、A3 的分片条件和容器拓扑分别核对，不能只看 TP2 或 TP4 能整除 24 就认定 A3 的 16 设备路径可用。

代价是主机容量、查表与主机到设备的数据供应。减少显存占用后，要确认主机没有因其他模型权重、KV pool 和 Engram 叠加而超预算；多个 DP rank 共享内存也不代表传输带宽和计算需求合并为一份。容器启动时还必须传 `--ipc=host` 共用宿主机 `/dev/shm` 进程间共享内存（IPC 命名空间；大页与 `memlock` 配置见[主机内存、大页与 IPC 稳态](host-memory-and-hugepages.md)），才能共享同一份主机表；具体命令见页末。

## Ascend 上的 1P1D 究竟用了多少设备？

**1P1D 首先数的是一组 prefill 服务和一组 decode 服务。每组有多少机器、多少数据并行（DP）引擎、每个引擎跨多少张量并行（TP）设备，要继续展开。** 以下是固定官方教程快照（`921ccc52` / `v0.30.0`）的 A3 W8A8 配置（昇腾 NPU 逻辑设备、集合通信库 HCCL 与环境变量配合见 [CANN Runtime 与任务下发调优](ascend-runtime-and-tuning.md)），既非 DeepInfer 离线设置，也非本站 GLM 双机案例。

| 服务布局 | 服务器 | DP 与 TP | 逻辑设备账 |
| --- | --- | --- | --- |
| P/D 共置 | 1 台 A3 | DP4 × TP4 | 4×4=16 |
| 1P1D 的 P 组 | 1 台 A3 | DP4 × TP4 | 4×4=16 |
| 1P1D 的 D 组 | 另 1 台 A3 | DP8 × TP2 | 8×2=16 |

因此，这个 1P1D 合计是 **2 台 A3、32 个逻辑设备、4 个 P 引擎和 8 个 D 引擎**。每台为 8 张 128 GB 物理 NPU，对容器呈现 16 个 64 GB 逻辑设备；两种口径描述同一套硬件，容量不能重复相加。单机共置一行是另一种部署，不计入后两行之和。

即使两个模型都写“1P1D”，内部并行也不相同：同快照的 GLM-5.3-Flash A3 示例是 P 侧 DP2/TP8、D 侧 DP4/TP4，仍各占 16 个逻辑设备。DeepSeek 用更小的 TP 安排更多 DP 引擎，并不意味着这些引擎与另一个模型的引擎等价，也不证明吞吐或时延更好。比较资源是否“更少”，须同时对齐权重量化、Engram 放置、上下文长度、并发、图和草稿设置，以及首字与逐字时延目标。

同一份 `v0.30.0` 教程中，A2 的 **W8A8** 1P1D 需要 4 台服务器（P 组跨两台、D 组跨两台；`main` 另为 A2 **W4A8** 提供了 2 台服务器的 1P1D 方案，A3 也保留 W8A8 的 DP/TP 备选拓扑）。服务器数、逻辑设备数、物理卡内存和主机内存是不同账目；流水线并行（PP）如何跨机器组织及为何节点号不等于流水线阶段号（PP rank），见 [PP 的多机解释](pipeline-parallel.md#两台机器怎样加入同一条流水线)。

## 从业者怎样判断自己有没有走到这些优化

先分清这次要解释的是**长输入处理得慢，还是运行时占的内存多**。留住输入编号、模型文件与执行配置作为比较基线，然后沿对应的一条路查。两类问题需要的第一份记录不同。

```wiki-diagram
file: deepseek-model-flow
```

图中的三处观察点分别回答：加载的是不是预期模型、共享关系是否按配置建立、执行时是否真的缩短后半输入。只看到模型名称或打开一个环境变量，都不能替代后两个检查。

### 占用比预想大，先查多出来的是哪一笔

先把同一运行阶段的占用拆成三笔：**共享的长历史（分页 Block KV）、每条请求自己的状态（State Cache）、其他运行内存**。多个模型层可以共用一份长历史，而每条请求仍要记住自己最近读过的内容以及继续生成所需的临时进度，跨层共享不等于把不同请求的运行状态合成一份；其他运行内存还包括权重与执行时临时使用的空间。

1. **先对齐“逻辑存量”与“物理分配量”**：当前真的存了多少内容，与已经分配了多少空间要分别看。例如池子预先留出了空位，后来请求把空位填上并不一定再次申请显存；是否预分配取决于具体实现，需查实际分配记录（定义见[逻辑容量与分配容量](attention-cost.md)）。
2. **只沿着增大的那一笔下钻**：
   - 若分页长历史没变、每请求状态增加：先核活跃请求数与每条请求保留的窗口槽位；差额仍无法解释时，再细查**压缩中间态**（一组历史尚未压好时保留的累积数据）与**草稿回退空间**（提前猜测后续输出、猜错后恢复所需的空间）。
   - 若有效内容没变、分配容量却增加：先核页对齐与空闲预留。
   - 只有差额指向长历史被多存了，才继续查主 KV、索引 K 各自的来源映射和实际分配，避免把多个别名重复计数；索引计算是否复用是另一项检查，不能用它的模块数量代替缓存份数。

这样可以先回答“差额在哪一类”，再进入页末列出的缓存对象和源码入口。若尚无分项记录，结论就停在“总量还不能说明共享是否失效”，下一步补分项占用，不必同时转储每层全部数值。

### 长输入仍然慢，先看后半实际处理了多少位置

仍用 100 个位置的教学模型，在进入前半、跨到后半边界、调用后半层时各记一次“请求、阶段、原位置范围、实际行数”。一组能支持截断生效的记录是：前半位置 0–99 共 100 行，后半位置 96–99 共 4 行，而且后半仍能读取覆盖长历史的共享 KV。若后半仍有 100 行，先查执行模式；若只有 4 行却把原位置记成 0–3，先查位置映射，不能直接宣布优化成功。这是建议整理的诊断记录，并非框架自带日志格式；源码区的边界函数是取证位置。

行数减少后，再比较设备耗时与请求首字时间。后半设备时间下降、首字时间却不变，说明还要找交接、排队或其他计算；不能继续把同一个截断参数调得更激进来补偿另一段等待。

性能对照应保持相同输入和输出目标，把 prefill 与 decode 分别测量；正确性则沿[首次分歧](inference-correctness-troubleshooting.md)比较相同前缀下的数值和结果。若差异随缓存命中位置改变，接着查[有界回放](swa-bounded-replay.md)，不要立刻把全部差异归给量化。

## 跨层共享与线性状态怎样分别减少历史成本

把 V4.1-Flash 与本站另一套异构长上下文案例 [GLM-5.3-Flash 双机部署](glm-5-3-flash-two-node.md#部署前提)（`2×A2×8`、`TP8/DP2/EP16`、`W8A8`）并排对照，正好能看清两类固定实现压降长文本历史成本的不同路线：

| 对照维度 | DeepSeek-V4.1-Flash（本页） | GLM-5.3-Flash（[模型页](glm-5-3-flash.md) / [双机页](glm-5-3-flash-two-node.md)） |
| --- | --- | --- |
| 怎样砍掉逐层长 KV 膨胀 | **前后半栈分工（CED / YOCO）**：40 层里仅 4 个来源层产出全局分页 KV（配合 CSA2 压缩与两级稀疏索引），其余层跨层共享；逐层仅留 128 窗口 SWA | **层间交替混合（KDA + Sparse MLA）**：45 层主干里 34 层改为定长递推矩阵 `KDA`（不随长度增长），仅 11 层保留分页 `Sparse MLA`（外加 1 层 MTP 共 12 个 MLA 层槽） |
| Prefill 计算路径差异 | 前半跑全长，交界处做**边界压缩**后，后半层栈（满足 `trim_cut_layer` 时 20 层，开启 `PCP>1` 时 19 层）只算末尾窗口 | 全部输入 token 仍须依次走完 45 层主干（KDA 层用 chunk 并行更新递推状态） |
| 额外记忆与投机模块 | 主机内存卸载的静态条件记忆表 `Engram` + 3 层多步草稿模块 `DSpark` | 无静态查表模块；采用单层多 token 预测头 `MTP` |

两套系统共用的是**“分页长历史、每请求定长状态、静态权重与通信搬运分开记账”**的框架。排障时先问“当前优化省掉的是哪一层、哪一类状态或哪一段传输”，再核对各自模型的共享来源层、字节数与硬件拓扑，不能把 CED 截断套到 KDA 层栈上。

## 常见误解

- **“后半层不算了。”** 大部分提示词免去完整后半前向；窗口准备和新 token 的完整生成仍然存在。
- **“40 层就有 40 份独立长历史。”** 要按实际来源与共享映射算；SWA 等逐层状态另记。
- **“窗口以外的内容都忘了。”** SWA 负责近邻，压缩全局历史负责较远的信息。
- **“模型支持百万上下文，就能按任意并发部署。”** 配置上限不提供显存预算或延迟保证。

## 对照源码

### 怎么开

使用与 DeepInfer 固定快照兼容的 V4.1 HF checkpoint，模型配置与 tokenizer 必须配套。CED 与共享来源是模型结构；后半输入是否实际截断另由 YoCo（You Only Cache Once，CED 后半层共享全局 KV 时的截断执行路径）执行设置决定，入口与检查步骤见[有界回放](swa-bounded-replay.md#怎么开)。

**Ascend A3 是另一套入口。** `v0.30.0` 官方示例使用 W8A8 权重、INT8 Engram、Model Runner V1（`VLLM_USE_V2_MODEL_RUNNER=0`）和 EP。共置用 DP4/TP4；P/D 脚本另配每轮 5 候选的 DSpark 与 `MooncakeHybridConnector`，P 开启 prefix caching，D 关闭并用 recompute 抢占。完整环境与启动脚本须对照固定提交（`c09d3e20` 或 `921ccc52`）的 `DeepSeek-V4.1-Flash.md` §3–5，不把下面两行当完整服务命令。

```bash
# A3 容器创建参数：让本地 DP 进程共享主机 IPC 命名空间
--ipc=host
# vllm serve 的模型选项：卸载 Engram，并共享本地主机分配
--engram-config '{"cpu_offload":true,"dp_shared_memory":true}'
```

参数是双横线 `--engram-config`。`cpu_offload` 决定表留在主机，`dp_shared_memory` 决定本地 DP rank 是否复用分配；二者含义不同，IPC 选项也不代替它们。先核容器、可见设备、主机内存与配置，再核每个 rank 的加载和分配结果。

接入 Memcache KV Cache Pool 时，CED 跨层共享布局不支持逐层池访问，**P 和 D 的池子连接器（`AscendStoreConnector`）在通过 `MultiConnector` 与 P→D 传输连接器（`MooncakeHybridConnector`）组合时，两端都须保持 `use_layerwise=false`**，不能套用通用 layerwise 样例。

### 会报什么错

DeepInfer 配置加载器拒绝不兼容的架构及 `dtype`、`num_key_value_heads`、`quantization_config` 等字段，按 `Unsupported HF {key}: {actual!r}; expected {expected!r}` 报错（例如误传 `DeepSeek-V4-Flash` 配置或修改共享头数时）；应核对原始 `config.json` 与加载器约束，切勿强改字段名绕过校验。

Ascend 的 Engram 分配失败先核 24 个头与可见设备分组、卸载和共享选项（报错明细见 [Engram 专页](engram-conditional-memory.md#会报什么错)）；本地多 rank 重复占主机内存时核 `--ipc=host`。模型加载与 P/D 交接报错分开排查（见[模型接入](ascend-model-onboarding.md)与 [PD 分离](pd-disaggregation.md)），不能用“模型已加载”代替首请求交接验证。

### 开销和什么时候别开

共享历史减少存储，但仍有索引、投影、窗口恢复与元数据成本。短输入和低缓存命中场景应单独测量；有界回放的数值容忍条件由下一页说明。

### 版本差异

本页结构定义与 `890 B` 原版分页字节账以 DeepInfer `774ce244` + HF 配置 `1bae0e10` 为基线。历史 A3/V1 案例对照 `921ccc52` 快照：其支持矩阵仍标 PD 不支持，同快照模型教程已给 A3/A2 PD 命令，且 A5/V2 与 A3/V1 分列，不能把 A5/V2 范围外推给 A3/V1 [S7][S8]。

在社区四版正式分支上核验结果如下：

| 核验维度 | `v0.23.0`（`2c59ff10` / `0fc695fc`） | `v0.26.0rc`（`2ed6cbba` / `568afb3a`） | `v0.30.0`（`c09d3e20` / `ced6857a`，主基线） | `main`（`8d6180e2` / `ba15685a`） |
| --- | --- | --- | --- | --- |
| V4.1 模型代码目录 | 仅含 `deepseek_v4.py` / `mtp`，无 `models/deepseek_v41/` | 仅含 `deepseek_v4.py` / `dspark` / `mtp`，无 `models/deepseek_v41/` | 完整合入 `models/deepseek_v41/`（`cache_config.py`、`compressor.py`、`dspark.py`、`engram/`、`indexer.py`、`model.py` 等）[C11] | 延续目录，新增 `decoder_replay_layers.py`、`decoder_replay_state.py`、`engram_lifecycle.py` 与 `engram/shared_*.py` [C13] |
| 官方模型教程与硬件配方 | 无 V4.1 教程 | 无 V4.1 教程 | 验证 A3 W8A8 + INT8 Engram + MRV1（PD 为 P DP4/TP4 + D DP8/TP2）、A2 W8A8 4 机 PD、950DT MXFP + MRV2 及 Memcache 池 [S10][S17] | 全硬件统一 **MRV2**；A3 主推 W4A8（P `DP4/PCP4/TP1` + D `DP16/TP1`，保留 W8A8 备选），A2 W4A8 支持 2 机 PD [S12] |
| Engram 卸载与共享 | 不适用 | 不适用 | 支持机内 CPU offload + `dp_shared_memory`（详见 [Engram 条件记忆](engram-conditional-memory.md)） | 扩展跨实例 Shared Engram（Host / Pool / RDMA 共享路径） |
| 与 DeepInfer `774ce244` 的关系 | 仅作架构概念参照，不可混套配置 | 同左 | 共享层映射同源，但**缓存字节不同**：A5 打包缓存改用 BF16 缩放尺（主 KV+索引折合 `970 B/位置`，SWA `544 B`），非 A5 用 BF16/INT8 [C14] | 同 `v0.30.0`；MRV2 下 `AscendDecoderReplayLayers` 仅在 `PCP==1` 等满足 `trim_cut_layer` 时从第 20 层收紧，否则从第 21 层起 [C16] |

### 源码位置

- 固定配置中的主干、共享来源、MoE、视觉和草稿字段 [S1]；CED、CSA2、Engram、mHC 的结构与动机见报告 §2 [S2]。
- 配置加载与最近来源层映射：`load_hf_model_config`、`_source_map`、`_shared_layer_cfg` [C3]。
- 分页缓存、SWA 与状态区：DeepInfer 见 `KVCache`、`StateBlock` [C4]；昇腾 A5 打包缓存（`320 B` 主 KV、`68 B` 索引、`544 B` SWA）与非 A5 分派见 `cache_config.py#L37-L107`（来源 11、14）。
- 后半层判断与输入收紧：DeepInfer 见 `is_yoco_consumer_layer`、`compact_yoco_boundary` [C5]；昇腾 MRV2 回放执行序与 `trim_cut_layer` 门控见 `decoder_replay_layers.py#L41-L77`、`#L144-L217`（来源 13、15、16）；公开边界见 README [S6]。
- 100 个位置的四层模型是教学假设 [A]；113,920 B（原版）与 124,160 B（昇腾 A5 主 KV+普通索引）是固定布局的分页载荷推导 [D]，均非单请求总显存。
- Ascend Engram 放置、IPC、DP/TP、连接器与 `use_layerwise=false` 约束见固定教程（来源 7、10、12、17、18），支持矩阵见来源 8，GLM A3 对照见来源 9 [S9]。4E→E 与设备乘法为明确条件下的推导 [D]，未含实机部署测量。
