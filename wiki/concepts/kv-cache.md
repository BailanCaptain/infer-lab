---
id: kv-cache
title: KV cache：新 token 留下历史，下一步接着读
type: concept
summary: >-
  KV cache 保存每一层为已处理位置算好的 K、V 历史状态：新 token 只算自己这一份并按块追加，后续步骤直接读取，将逐步生成期间重复处理旧位置的工作从 O(t²)
  降为 O(t)；代价是线性占用显存、每步通读历史的带宽与分页空间管理。
aliases:
  - KV Cache
  - KV 缓存
  - 推理缓存
  - 历史状态
  - 键值缓存
  - KV 显存
legacyAnchors:
  怎么开与开销边界: 常用启动配方与显存观测
chapters:
  - '02'
sources:
  - 'https://arxiv.org/html/2309.06180v1'
  - 'https://arxiv.org/html/2405.04434v5'
  - 'https://huggingface.co/Qwen/Qwen3-8B/raw/main/config.json'
  - 'https://huggingface.co/Qwen/Qwen3-30B-A3B/raw/main/config.json'
  - 'vllm@ced6857a:vllm/v1/kv_cache_interface.py#L478-L555'
  - 'vllm@ced6857a:vllm/model_executor/layers/attention/attention.py#L538-L670'
  - 'vllm-ascend@c09d3e20:vllm_ascend/attention/attention_v1.py#L108-L124'
  - 'vllm-ascend@c09d3e20:vllm_ascend/attention/attention_v1.py#L1170-L1204'
  - 'vllm-ascend@c09d3e20:vllm_ascend/device/device_op.py#L143-L173'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/model_runner_v1.py#L6314-L6406'
  - 'vllm@ced6857a:vllm/v1/core/kv_cache_manager.py#L250-L385'
  - 'vllm@ced6857a:vllm/v1/core/sched/scheduler.py#L1613-L1670'
  - 'vllm@ced6857a:vllm/engine/arg_utils.py#L2794-L2834'
  - 'vllm@ced6857a:vllm/config/cache.py#L39-L95'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ascend_config.py#L901-L943'
  - 'vllm-ascend@c09d3e20:vllm_ascend/quantization/configs/modelslim_config.py#L725-L744'
  - 'vllm-ascend@c09d3e20:vllm_ascend/attention/attention_c8_mxfp.py#L181-L192'
  - 'raw:sha256-db0aa5f4bce49076d38bcfb2b8989e17e966c146a35d96e9f005c6f608e5b0a2.md#L1-L1317'
  - 'raw:sha256-98d6d73e95b70ca222595dae1ec4a72589432e386f6e09b0ac90a1dc34696aef.md#L705-L1030'
verified:
  - releases/v0.30.0
evidence: C
relations:
  - to: attention-qkv
    kind: builds-on
    note: 缓存里保存的正是各层算出的 K 和 V；查询打分、加权汇合与因果掩码为什么保证旧 K/V 不变，在此基础上展开
  - to: gqa
    kind: builds-on
    note: 标准注意力每 token 每层的缓存字节数按 KV 头数计，GQA 减少 KV 头省下的正是这份容量与每步读取带宽
  - to: prefill
    kind: builds-on
    note: Prefill 建立提示词历史并产出首个生成词，Decode 每步在已有缓存上只补算新位置
contradicts: []
updated: '2026-12-07'
origin: gap
rawSources:
  - >-
    raw/sha256-2a28422539646c75979505776b955f43b90df34b9bea504dc8c318c36f21b2ed.md
  - >-
    raw/sha256-db0aa5f4bce49076d38bcfb2b8989e17e966c146a35d96e9f005c6f608e5b0a2.md
  - >-
    raw/sha256-98d6d73e95b70ca222595dae1ec4a72589432e386f6e09b0ac90a1dc34696aef.md
---

## KV cache 是什么？

**KV cache（键值缓存）是生成模型跨步保留的历史状态：标准因果注意力把每一层为已处理位置算好的 `k`、`v` 留在显存里，生成下一个 token 时直接读取，不必把旧位置重新过一遍模型。**

在[敲下回车之后](request-journey.md)和[穿过模型全景](request-overview.md)的主线里，大模型写文本是一个 [token](token.md) 接一个 token 往外吐的。请求先在 [Prefill](prefill.md)（预填充）阶段读完提示词并产出第 1 个输出 token，再进入 Decode（解码）阶段逐词续写。

每写一个词，最新位置都要做一次 [Attention](attention-qkv.md)（注意力）：每个位置算出查询 `q`、键 `k` 和值 `v`。最新位置用自己的 `q` 和前面所有位置的 `k` 打分，再按权重把各位置的 `v` 汇合起来。关键事实只有一句：**新位置每一步都要用到前面所有位置的 `k` 和 `v`。**

而前面位置的 `k`、`v` 一旦算出就不会再变。用 3 个提示词位置、每条向量 4 个数的教学示意例子走两步：第 1 步模型把位置 `0, 1, 2` 一起算完，每个位置在本层留下一行 `k`、一行 `v`，并采样出位置 `3` 的新词；第 2 步只有位置 `3` 是新的：

```wiki-diagram
file: kv-cache
```

第 2 步里，$k_0, k_1, k_2$ 和 $v_0, v_1, v_2$ 与第 1 步分毫不差。引擎只需为新位置 `3` 算出 $q_3, k_3, v_3$，把 $k_3, v_3$ 各追加成新的一行，再用 $q_3$ 对 4 行 `K` 打分、汇合 4 行 `V`。存这两张表的地方就是 **KV cache**。三条铁律定死了它的形态：

1. **为什么历史 $K_{0..t-1}, V_{0..t-1}$ 绝不会变？** 生成模型受[因果掩码](attention-qkv.md#因果掩码限定每个位置能访问的历史)约束，每个位置只能看见自己和前面的位置：新接上的词对旧位置零反向影响，读缓存与从头重算在数学上严格等价。
2. **为什么只存 `K`、`V`，不存 `Q`？** 查询只来自本步正在计算的新位置：$q_3$ 在第 2 步打完分使命即终结，后续步骤再也不会回头读取历史位置的 `q`。
3. **为什么每一层都必须各自存一份？** 模型由几十层堆叠而成，各层的 `k`、`v` 由该层自己的[隐藏向量](layers-and-hidden.md)乘本层投影矩阵算出，层间数值完全不同，因此每一层、每个历史位置都要留一份。

## 为什么需要 KV cache：不存的话要重算多少？

**不存缓存时，每生成一个新 token 都要把已有文本从头重过一遍模型，逐步生成期间累计处理的位置数随长度按 $O(t^2)$ 增长；存下缓存后，每步只送入新来的 1 个位置，这部分累计处理的位置数降为 $O(t)$。**

为什么不能只在需要时把旧位置的 `k`、`v` 投影重算一遍？因为只有第 1 层的 `k`、`v` 直接来自词表查表向量（[Embedding](embedding.md)）；第 2 层的输入依赖第 1 层算完后的隐藏向量，层层相扣。想重新拿到旧位置在每一层的 `k`、`v`，就必须从第 1 层一路重跑到最后一层。

把上面的 3 位置提示词例子接着走完，一共生成 4 个输出词。下图纵轴列出每一步前向，每行格子数对应本步送入模型处理并算投影的位置数：

```wiki-diagram
file: kv-cache-recompute
```

设提示词长度为 $P$、共生成 $G$ 个输出 token。由于第 $G$ 个输出词被采样出来后生成即告结束、不再进入下一轮前向，实际经历的 Decode 步数为 $G - 1$ 步。不存缓存与存缓存经过前向的位置总次数分别为：

$$N_{\text{no-cache}} = \sum_{k=0}^{G-1} (P + k) = G \cdot P + \frac{G(G - 1)}{2}, \qquad N_{\text{cached}} = P + (G - 1)$$

把小算例、短输入长答与常见长对话放在一起对照：

| 序列设定 | 前向总步数（`1` 步 Prefill + `G - 1` 步 Decode） | 不存缓存的位置前向次数 $N_{\text{no-cache}}$ | 存缓存的位置前向次数 $N_{\text{cached}}$ | 位置前向比值 |
| --- | --- | --- | --- | --- |
| 图示小算例（`P = 3, G = 4`，示意） | `1 + 3 = 4` 步 | `3 + 4 + 5 + 6 = 18` 个位置次 | `3 + 1 + 1 + 1 = 6` 个位置次 | **`3×`** |
| 短输入长答（`P = 4, G = 200`） | `1 + 199 = 200` 步 | `200 × 4 + 19,900 = 20,700` 个位置次 | `4 + 199 = 203` 个位置次 | **`≈ 102×`** |
| 常规长回答（`P = 512, G = 2,048`，示意） | `1 + 2,047 = 2,048` 步 | `1,048,576 + 2,096,128 = 3,144,704` 个位置次 | `512 + 2,047 = 2,559` 个位置次 | **`≈ 1,229×`** |

表末的 `102×` 或 `1,229×` 只是**经过前向的位置次数之比**，不能直接等同于端到端加速比：Prefill 一次算整批位置属于矩阵乘矩阵，而 Decode 单序列每步只算 1 个位置却要通读全部历史缓存，两者的访存占比与硬件算力利用率完全不同。

## 存一份要多少？从一个位置、一层往上乘

**标准注意力的 KV cache 容量 = 单位置单层元素数 × 模型层数 × 缓存位置数 × 单元素字节数。** 先从最小单元一层层往上乘，建立空间直觉：

```wiki-diagram
file: kv-cache-size
```

按上图的教学示意尺寸心算一遍：每层 1 组 `k`、`v` 各 `4` 个数，共 `3` 层，BF16 每数 `2 B`。1 个位置在 1 层存 `4 + 4 = 8` 个数，跨 `3` 层存 `24` 个数；生成 4 个输出后缓存里留着位置 `0..5` 共 `6` 个位置，总计 `24 × 6 = 144` 个数，折合 `288 B`。

### 多个 KV 头与 Qwen3 标准模型实算

真实大模型的一层注意力会并排拆成多个头，并普遍采用 [GQA](gqa.md#缓存容量按-kv-头数计算) 让多个查询头共享同一组 KV 头。设模型总层数为 $L$、总 KV 头数为 $n_{\text{kv}}$、张量并行卡数为 $T$、每头维度为 $d_h$、缓存数值字节数为 $b_{\text{dtype}}$（BF16/FP16 为 `2 B`，INT8/FP8 主体为 `1 B`）。每卡每 token 单层与全模型缓存字节数为：

$$\text{Bytes}_{\text{tok, layer}} = 2 \times \max\!\left(1, \frac{n_{\text{kv}}}{T}\right) \times d_h \times b_{\text{dtype}}, \qquad \text{Bytes}_{\text{tok, model}} = L \times \text{Bytes}_{\text{tok, layer}}$$

> **边界与例外（TP > n_kv 跨卡复制）**：当 $T \le n_{\text{kv}}$ 时，每卡均分 $n_{\text{kv}} / T$ 个 KV 头；当 $T > n_{\text{kv}}$ 时跨卡复制，每卡保底存 `1` 个头。例如 $n_{\text{kv}} = 4$ 的 `Qwen3-30B-A3B` 在 `TP = 8` 下每卡仍驻留 `1` 个头（即 `24 KiB/tok`），不会减半至 `12 KiB/tok`。

公式最前面的系数 `2` 对应 `K` 和 `V` 两张表。作为日常心算参照，常见 32 层、`8` 个 KV 头、`128` 维的 BF16 模型每词占 `128 KiB`，`4K` 占 `512 MiB`，`16` 条并发占 `8 GiB`。下面落到 `v0.30.0` 主基线的两款真实模型 [Qwen3-8B 与 Qwen3-30B-A3B](hf-model-anatomy.md)：

```wiki-diagram
file: kv-cache-fig-qwen3-scaling
```

按 `1 KiB = 1,024 B`、`1 MiB = 1,024 KiB`、`1 GiB = 1,024 MiB` 精确核算两款模型从单词到 `B = 32` 并发长上下文批次的显存账：

| 核算尺度 | `Qwen3-8B`（稠密 GQA，`TP = 1`） | `Qwen3-30B-A3B`（稀疏 MoE，整模口径） | `Qwen3-30B-A3B`（`TP = 4` 每卡口径） |
| --- | --- | --- | --- |
| 结构参数（$L$ / $n_q$ / $n_{\text{kv}}$ / $d_h$） | `36` 层 / `32` Q 头 / `8` KV 头 / `128` | `48` 层 / `32` Q 头 / `4` KV 头 / `128`（`128` 专家） | 每卡分担 `4 ÷ 4 = 1` 个 KV 头 |
| **1 token 单层 / 全模型（BF16 `2 B`）** | `4,096 B`（`4 KiB`）/ **`147,456 B`（`144 KiB`）** | `2,048 B`（`2 KiB`）/ **`98,304 B`（`96 KiB`）** | `512 B` / **`24 KiB / 卡`** |
| 单序列 `4K`（`4,096` tok，BF16） | **`576 MiB`** | **`384 MiB`** | **`96 MiB / 卡`** |
| 单序列 `32K`（`32,768` tok，BF16） | **`4.5 GiB`** | **`3.0 GiB`** | **`0.75 GiB / 卡`** |
| `B = 32` 并发 × `32K`（BF16） | **`144 GiB`**（单卡 `64 GiB` 装不下） | **`96 GiB`** | **`24 GiB / 卡`** |
| `C8`（INT8 8 比特 KV 量化，`1 B` 主体理想值 `0.5×`） | `72 KiB/tok`；`B=32×32K` 理想值 **`72 GiB`** | `48 KiB/tok`；`B=32×32K` 理想值 **`48 GiB`** | `12 KiB/tok`；`B=32×32K` 理想值 **`12 GiB / 卡`** |

这张表直接说明三个工程事实：

- **GQA 砍的是 KV 头数**：若 `Qwen3-8B` 不做 4:1 GQA 而存满 `32` 个 KV 头，单词立刻翻 4 倍至 `576 KiB`，单条 `32K` 序列就要吃掉 `18 GiB`。
- **KV 容量只看注意力层与 KV 头，不看总参数量**：`Qwen3-30B-A3B` 虽有 `30.5B` 参数和 `48` 层，但 `128` 个路由专家只占权重、不占逐词 KV。由于 $n_{\text{kv}} = 4$ 减半，整模每词反而比 `8B` 省三分之一（`96 KiB` vs `144 KiB`）。
- **`C8` 量化压低主存储字节**：长上下文叠加高并发令 BF16 缓存冲破百 GiB 时，昇腾 `C8` [KV cache 量化](kv-cache-quantization.md)可将主 K/V 从 `2 B` 压向 `1 B`（表中 `72 / 48 KiB/tok` 为按 `1 B` 主体计算的理想压缩值；具体启用门槛与 `MXFP8` 缩放因子开销见下方速查表）。

对照真机落池容量：上表单 token 字节与 `B = 32 × 32K` 均为**公式静态推导**；落到 `Ascend 910B3`（`CANN 9.1.0`、`v0.30.0`，进程可见总显存基数 `60.96 GiB`）启动实测中，扣除权重、激活峰值、`non_torch` 与图显存后的实际可用 KV 池容量如下（完整七级扣减见 [KV cache 显存预算](kv-cache-memory-profiling.md) 与 [Ascend 910B3 实测基线](../sources/ascend-910b3-measured-baseline.md)）：

| `Ascend 910B3` 实测拓扑（`v0.30.0`） | 显存比例 `u` | 每卡权重占存 | 每卡可用 KV 池 | 全实例 KV 容量（`tokens`） |
| --- | --- | --- | --- | --- |
| `Qwen3-8B` · `TP = 1` | `0.85` | `15.29 GiB` | **`36.29 GiB`** | **`264,192`**（`32K` 并发上限 `8.06×`） |
| `Qwen3-8B` · `TP = 4` | `0.85` | `3.84 GiB` | **`47.35 GiB`** | **`1,379,200`** |
| `Qwen3-8B` · `TP = 8` | `0.85` | `1.94 GiB` | **`49.27 GiB`** | **`2,869,888`** |
| `Qwen3-30B-A3B` · `TP = 4 + EP = 4` | `0.88` | `14.27 GiB` | **`38.73 GiB`** | **`1,692,032`** |
| `Qwen3-30B-A3B` · `DP = 2 + TP = 4 + EP = 8` | `0.88` | `7.52 GiB` | **`45.21 GiB`** | **`3,950,336`**（双 DP 合计） |

```wiki-tool
tool: formula-ruler
mode: kv-token-bytes
model: qwen3-8b
title: 随文活体算例标尺 · 单词与分块 KV 容量
summary: 切换模型预设、昇腾卡型、TP 并行度或自定义 config.json，实时换算单层/全层每 token 字节数、128-token 物理块大小与可用 KV 池容量。
```

## 省了重算，要付什么代价？

**KV cache 是拿空间和访存换计算：它把逐步生成期间重复处理旧位置的投影工作从 $O(t^2)$ 降到 $O(t)$，但普通全注意力的整个前向并未变成线性。** 新查询每步仍要按可见历史长度扫描并匹配全部已存 `K`、`V`（整段生成累计注意力匹配与读取仍为 $O(t^2)$），同时承担三笔持续开销：

1. **代价一：历史状态常驻 HBM 显存。** 缓存容量随序列长度和并发数线性增长。引擎不会每步临时向驱动要显存，而是在 Worker 启动期做完峰值探测（见 [NPUWorker 启动时序](npu-worker-lifecycle.md)与 [KV cache 显存预算](kv-cache-memory-profiling.md)）后，把余量一次性切成固定缓存池；池满时新请求排队或触发抢占。想省在线显存可用 [KV cache 量化](kv-cache-quantization.md)或外置到 [KV Pool](kv-pool.md)；而 [KV cache CPU 卸载](kv-cache-cpu-offload.md)把收回的块暂存主机内存，省的是再次调度时的重算，而非在线显存。
2. **代价二：省掉的是重算，不是每步读取。** Decode 阶段新位置仍要通读全部可见历史：`Qwen3-8B` 单序列到 `32K` 上下文时，仅解码 1 个新词就要从 HBM 通读整整 `4.5 GiB` 缓存，使 Decode 彻底落入显存带宽受限区。想砍掉读取流量，要靠[稀疏注意力](sparse-attention.md)或[线性注意力](linear-attention.md)。
3. **代价三：空间必须按块精细调度。** 三个相邻概念分工明确：**KV cache** 是状态数据本体；**[Block Table](block-table.md)** 是把逻辑位置翻译成物理块号的地址表；**[Prefix Caching](prefix-caching.md)** 是把写满的公共前缀块借给其他请求共读的复用机制。即便关闭跨请求 Prefix Caching，同一条请求在 Decode 期间照样每步读取自己的 KV cache。

## 缓存按块存放：一个位置的 k、v 写进哪一格？

**推理引擎不给每条请求预留大段连续显存，而是通过 [PagedAttention](paged-attention.md) 把缓存池切成固定长度（`block_size`）的物理块按需借还。** 每条请求用一张整数[块表](block-table.md)记录「第几个逻辑块落在池里第几号物理块」，彻底消除块间外部碎片，把未写满的空白关在最后一块里。

给定序列内的逻辑位置 $p$ 与块长 $B$，写入哪一格（槽位 `slot`）只需一次整除取余加一次查表：

$$b_{\text{logical}} = \left\lfloor \frac{p}{B} \right\rfloor, \qquad o = p \bmod B, \qquad \text{slot} = \text{BlockTable}[b_{\text{logical}}] \times B + o$$

下图用一条 `12` 个位置的请求、每块 $B = 4$ 个位置（示意）走完位置 $p = 6$ 查到槽位 `10` 的全过程（池中 `块 0` 永久留作占位 `null_block`，不发给普通写入）：

```wiki-diagram
file: block-table
```

**空间启动建好，前向按槽写入。** 标准注意力每层在启动时一次性分配缓存张量：默认形状为 `(2, num_blocks, block_size, num_kv_heads, head_size)`；若环境变量 `VLLM_KV_CACHE_LAYOUT` 设为 `LBHNC` 或 `HND`，块内位置轴与头轴对调为 `(2, num_blocks, num_kv_heads, block_size, head_size)`。每步前向算到本层时，昇腾后端直接在 `reshape_and_cache` 内按 `slot_mapping` 调用 `npu_scatter_pa_kv_cache`（310P 路径调 `_npu_reshape_and_cache`）把新算出的 `k`、`v` 散射进对应槽位，随即跨块读取历史完成注意力计算；请求结束时只把块号挂回空闲队列，设备上的大张量纹丝不动。

**占住的物理槽位与已写入的数据量要分开算。** 物理块按整块借出，最后一块没写满的空槽位在归还前也归该请求独占。以写入 `6` 个位置为例对照不同块长：

| 块长设定 $B$ | 借用块数 $\lceil 6 / B \rceil$ | 实际占住槽位数 | 已写数据利用率 | 工程含义 |
| --- | --- | --- | --- | --- |
| `B = 4`（小图示意） | `2` 块 | `2 × 4 = 8` 格 | `6 ÷ 8 = 75.0%` | 仅空 `2` 格，但块表极长 |
| `B = 16`（上游早期默认） | `1` 块 | `1 × 16 = 16` 格 | `6 ÷ 16 = 37.5%` | 空 `10` 格 |
| `B = 128`（昇腾 NPU 标准默认） | `1` 块 | `1 × 128 = 128` 格 | `6 ÷ 128 ≈ 4.7%` | 契合 NPU 突发 DMA 搬运，超短请求末块空余占比高 |

块号借还与抢占细节见[缓存块分配](vllm-kv-block-allocation.md)，每块字节规格见[缓存规格](kv-cache-spec.md)；想直观观察写入、前缀共享与释放复用，可播放交互场景[块表中的缓存生命周期](block-table.md#scene-inference-mechanism-1)。

## 已生成的 token，为何还可能没有自己的缓存？

**一个输出 token 在本步末尾被采样出来，要等下一步作为输入送进模型跑前向时，才会写下它自己的 `k`、`v`。** 下图把 `3` 词提示词 + `4` 词输出的 `7` 格文本与 `6` 格有效缓存对齐，并列出另外三类会让文本总长（`all_token_ids`）与已算进度（`num_computed_tokens`）错开的调度时刻：

```wiki-diagram
file: kv-cache-fig-computed-vs-text
```

同理，短输入长答（提示词 `4` 个词、生成 `200` 个输出）结束时，完整文本有 **`204` 个 token**，缓存里真正写入状态的只有 **`203` 个位置**。真实调度器里四类错位时刻的账本处理如下：

| 典型运行时刻 | 文本或候选进展 | 缓存真实状态 | 调度器账本处理 |
| --- | --- | --- | --- |
| **刚采样出新词 / 末词结束** | 已追加最新输出词 | 该词尚未跑过前向，**无自身 KV 槽位数据** | 下一步作为输入调度时补写；若已结束则直接释放块 |
| **[分块预填充](chunked-prefill.md)** | 长 prompt 已完整入队 | 仅前几块已算完，后半段未进前向 | `num_computed_tokens` 停在已算分块边界，后续步续算 |
| **[Prefix caching](prefix-caching.md) 命中** | 前缀与历史块哈希一致 | 直接挂接旧满块；全命中上限锁在 `num_tokens - 1` | 至少留最后 1 个词（按块对齐时可能整块）重算以取 `logits` |
| **[投机解码](speculative-decoding.md)草稿 / 抢占重算** | 草稿猜出多个候选词送验 | 被拒候选虽写过槽位但作废；被抢占请求块号已收回 | 验证后回退 `num_computed_tokens` 下步覆写；抢占恢复时重借块重算 |

## 不是每种 attention 都存完整的 K、V

**前文核算的是标准 GQA：每层、每个 KV 头、每个位置各存一条 `k` 和一条 `v`，且带 [RoPE](rope.md#在推理引擎里旋转发生在哪一步) 的模型会在写进缓存前先把 `k` 旋转好，后续读出即用。** 把前面讲完的 Prefill / Decode 数据流、昇腾 5D 物理块池布局，与五条正交减压路线合在一张全景蓝图里，能一眼看清每项优化到底砍在公式的哪一项上：

```wiki-diagram
file: kv-cache-fig-ascend-layout-and-relief
```

现代模型为了进一步压低容量或读取带宽衍生出多类变体，引擎把这些跨步保留的状态统称为 KV cache 纳入同一块池管理（定量对比见[四种注意力的代价](attention-cost.md)与[缓存规格](kv-cache-spec.md)）：

| 机制与对应规格 | 缓存里实际存什么 | 容量随长度 $t$ | 单步读取随长度 $t$ | 核心取舍与边界 |
| --- | --- | --- | --- | --- |
| **标准 [GQA](gqa.md)**（`FullAttentionSpec`） | 每组共享 KV 头的完整 `k`、`v` | $O(t)$ 线性增长 | 通读全部 $t$ 个位置 | 结构简单通用，长序列受限于容量与读取带宽 |
| **压缩 [MLA](mla.md)**（`MLAAttentionSpec`） | `k`、`v` 联合压缩的短潜向量加可选 RoPE 段 | $O(t)$，单位置大幅变窄 | 通读压缩潜向量 | 解压矩阵可吸收进查询与输出投影，免展开完整多头 K/V |
| **[稀疏注意力](sparse-attention.md) / SWA** | 稀疏 MLA 存全量潜向量与压缩索引 K；滑窗 SWA 可只留近期窗口 | 稀疏 MLA 为 $O(t)$；纯 SWA 有界 | 仅读 `top-k` 挑中位置或窗口内位置 | 稀疏 MLA 省读取不省主存；滑窗淘汰后需走 [SWA 有界回放](swa-bounded-replay.md) |
| **[线性注意力](linear-attention.md)**（KDA / GDN，`MambaSpec`） | 固定形状递推矩阵状态加短卷积状态 | **$O(1)$ 恒定大小** | **$O(1)$ 原地读写** | 长文本极省，但回退与任意切点复用受状态边界限制 |
| **跨层共享**（`kv_sharing_target_layer_name`） | 消费层**不建缓存**，直接共指前序目标层的 `K`、`V` | 共享层增量为 `0` | 读目标层同一份缓存 | 缓存管理器跳过消费层规格，写入入口拦截防误覆写 |

当一个异构混合模型同时把 `34` 层 KDA 线性状态、`12` 层稀疏 MLA 潜向量和 MTP 草稿层装进同一个块池时，缓存分组、双尺度分块与草稿拒收后的回退账本请直接看独立全案分册：[GLM-5.3-Flash 双池状态与 MTP 验稿回退](glm-5-3-flash-kv-and-mtp.md)。

## 常见误解

```wiki-diagram
file: kv-cache-fig-myths
```

- **“KV cache 是为了省显存，缓存的是 token 编号或词向量。”** 全反了：它是**拿显存换计算**，多占 HBM 换取每步只算新位置；量化与卸载才是在占住显存后设法省空间。缓存里存的也不是 token 编号或 [Embedding](embedding.md)，而是各层注意力算出的历史状态。
- **“文本已有 $N$ 个词，缓存里就一定有 $N$ 个位置的状态。”** 刚采样出的最新输出词要到下一步进前向才写缓存，分块预填充未算完时差额更大；在混合模型里也只有按位置追加的注意力层随长度增长，线性状态层与长度无关。
- **“TP 卡数翻倍，每卡缓存一定减半；有了缓存就不用再读旧内容。”** 标准注意力仅当 $T \le n_{\text{kv}}$ 时按头均分，超出则跨卡复制（如 `Qwen3-30B-A3B` 在 `TP = 8` 仍每卡留 `1` 头）；且缓存省的是重算，标准注意力每步仍需通读历史。
- **“开了缓存，生成结果会和从头重算不一样。”** 数学上严格等价；工程上 Prefill 与 Decode 走分块与逐词两套算子，浮点累加顺序差异偶尔在临界处改变采样结果（判别与固定方法见[批不变性](batch-invariance.md#为什么末位会跟着批变同一个和分几份来加)）。
- **“关闭 Prefix Caching 就没有 KV cache；请求结束会清零显存池。”** 同请求跨步缓存常驻开启，`--enable-prefix-caching` 只管跨请求共享；全命中上限锁在 `num_tokens - 1` 至少重算末词以取 `logits`。请求结束只释放块引用，HBM 数值原地留待复用或覆写。

## 常用启动配方与显存观测

同请求跨步 KV cache 常驻开启，无需额外开关；线上可按负载调节的是跨请求前缀复用（`--enable-prefix-caching`，`v0.30.0` 对生成类模型未显式传参时默认开启）、缓存精度（`--kv-cache-dtype`）与物理块长（`--block-size`，昇腾默认 `128`）。

1. **标准 BF16 在线服务（默认 `block-size = 128` + 跨请求前缀复用）**：

```bash
export VLLM_USE_MODELSCOPE=True
vllm serve Qwen/Qwen3-8B \
  --gpu-memory-utilization 0.85 \
  --block-size 128 \
  --enable-prefix-caching
```

2. **ModelSlim `C8` 量化检查点启用 INT8 KV 缓存**（须使用 `quant_model_description.json` 含 `"kv_cache_type": "C8"` 的校准量化权重，切勿直接对 BF16 权重单开 `--kv-cache-dtype int8`）：

```bash
vllm serve /path/to/Qwen3-8B-w8a8-c8 \
  --quantization ascend \
  --kv-cache-dtype int8 \
  --gpu-memory-utilization 0.85
```

启动核验要点：在启动日志中对照 `Available KV cache memory` 与 `NPU KV cache size: ... tokens` 两行输出，核对可用池容量是否与 `60.96 GiB × u` 扣减权重、激活峰值、`non_torch` 与图显存后的预期一致；如需压低跨请求重算或冷前缀驱逐开销，再叠加 [Prefix Caching](prefix-caching.md) 或 [KV cache CPU 卸载](kv-cache-cpu-offload.md)。

## 生产边界与防坑速查表

| 边界项 / 常见踩坑 | 触发条件与精确约束（`v0.30.0` 主基线） | 失败表现与工程处置 |
| --- | --- | --- |
| **`INT8 C8` KV 量化门槛** | GQA 模型开启 `--kv-cache-dtype int8` 必须同时满足 `--quantization ascend` 且 ModelSlim 检查点的 `quant_model_description.json` 声明 `"kv_cache_type": "C8"` | 对纯 BF16 权重单传 `--kv-cache-dtype int8` 在启动期直接抛 `ValueError`；不能凭权重量化 W8A8 推断缓存自动为 INT8 |
| **`MXFP8`（`C8_MXFP`）硬件与块长门槛** | `--kv-cache-dtype mxfp8` 仅限 Ascend 950（`A5`），`--block-size` 须为 `512` 整数倍，且另占 `+1/32` 字节 `E8M0` 缩放因子（约 `1.03125 B/数`，`Qwen3-8B` / `30B-A3B` 单词实际约 `74.25 / 49.5 KiB`） | 手动指定非 `512` 整数倍 `--block-size` 启动抛 `ValueError`；规划容量时须计入缩放因子 |
| **`enable_kv_nz` 启用限制** | 仅支持非稀疏 MLA 模型且须为 PD 解码节点路径 | 非 MLA、含稀疏或非 PD 解码节点开启时抛 `RuntimeError` / `NotImplementedError` |
| **`VLLM_KV_CACHE_LAYOUT` 轴序切换** | 设为 `LBHNC` 或 `HND` 会将头轴移至块内位置轴前，张量元素总数不变但内存排布与默认互不兼容 | 切轴序必须确认所用注意力后端与算子路径支持该布局，不能混读 |
| **`TP > n_kv` 显存不再减半** | 如 `Qwen3-30B-A3B`（$n_{\text{kv}} = 4$）在 `TP = 8` 时跨卡复制 KV 头，每卡保底 `1` 头（`24 KiB/tok`） | 扩容 TP 卡数无法继续压缩单卡 KV 单价；需配合 DP 或 KV 量化 |
| **手动调大 `--block-size` 副作用** | 昇腾默认 `128` 词/块已契合突发 DMA；盲目调大块长会放大短请求末块空余与混合模型状态页补齐开销 | 除 `C8_MXFP`（`512`）或特定混合模型对齐需求外，保持默认 `128`（细账见 [KV cache 规格](kv-cache-spec.md#开销和什么时候别开)） |

## 对照源码

### 源码位置

- **四版本演进对账**：`v0.30.0`、`v0.32.0rc`、`v0.34.0` 与 `main` 四个窗口内的默认轴序与写槽算子、MRV2 接管与物理移除 `worker/v1/`、`request.get_max_cache_hit_length()` 收口及 `glm5next` 独立 `draft_groups` 演进详见**上方版本切片**。
- **原理、模型参数与 `910B3` 真机实测来源**：PagedAttention 论文定义跨步历史复用与按需分页分配[S1]；DeepSeek-V2 论文给出 MLA 潜向量联合压缩[S2]；`Qwen3-8B` 与 `Qwen3-30B-A3B` 结构维度取自官方 `config.json`[S3][S4]，离线核验底稿见快照[S18]；`Ascend 910B3`（`v0.30.0`、`CANN 9.1.0`）`Qwen3-8B`（`TP=1/4/8`）与 `Qwen3-30B-A3B`（`TP4+EP4`、`DP2+TP4+EP8`）启动日志实测可用 KV 容量见真机快照[M19]。
- **标准注意力规格、形状、开关与写入（`v0.30.0`）**：上游 `FullAttentionSpec` 定义页字节数，`Attention` 因昇腾后端声明 `forward_includes_kv_cache_update = True` 跳过外部更新[C5][C6]；跨请求前缀复用默认开关与 `--kv-cache-dtype` 定义见 `arg_utils.py` 与 `cache.py`[C13][C14]；昇腾 `AscendAttentionBackend` 定义默认与 `LBHNC`/`HND` 轴序、`C8`/`C8_MXFP` 量化与 `reshape_and_cache` 跨层共享拦截[C7][C8]，底层由 `DeviceOperator` 分发至 `npu_scatter_pa_kv_cache`（A2/A3/A5）或 `_npu_reshape_and_cache`（310P）[C9]。
- **量化校验、前缀上限与跨层共享**：ModelSlim `C8`、`C8_MXFP`（`512` 块长）与 `enable_kv_nz` 校验分别位于 `ascend_config.py`、`modelslim_config.py` 与 `attention_c8_mxfp.py`[C15][C16][C17]；`KVCacheManager.get_computed_blocks` 将全命中上限锁在 `request.num_tokens - 1`[C11]，`Scheduler` 维护 `num_computed_tokens` 与 `all_token_ids`[C12]，`NPUModelRunner` 跳过跨层共享消费层规格[C10]。
- **数值推导与待核项**：3 位置 / 4 维与 `B = 4` 分块及 `B = 32` 并发规模为教学对照设定[A]；位置前向次数比值公式、`Qwen3-8B`（`144 KiB/tok`、`32K` 占 `4.5 GiB`、`B=32` 占 `144 GiB`、`C8` 理想 `72 GiB`、`MXFP8` `74.25 KiB/tok`）与 `Qwen3-30B-A3B`（整模 `96 KiB/tok`、`TP=4/8` 每卡 `24 KiB/tok`、`MXFP8` `49.5 KiB/tok`）均由模型配置与源码公式严格推出[D]；长上下文 Decode 受 HBM 带宽主导由单步通读量与算术强度归纳得出[I]。待核：Prefill 与 Decode 浮点累加顺序差异触发采样分叉的概率暂无本站 `Ascend 910B3` 真机实测对比。
