---
id: prefill
title: Prefill 与 Decode：提示词怎样处理，回答怎样接着往下写
type: concept
origin: gap
summary: >-
  Prefill 并行处理提示词中尚未计算的位置并写入 KV 历史（可单轮或跨多轮分块完成），完结当步仅切出最后一个位置的隐藏向量经 lm_head 选出第
  1 个输出 token；随后 Decode 每轮送入新位置、复用全量历史逐词续写。两者共享同一套模型权重，但在算术强度、显存带宽压力与执行分支上截然相反。
aliases:
  - Prefill
  - Decode
  - 预填充
  - 解码
  - 首 token 阶段
  - prompt 阶段
  - prefill 阶段
  - P 阶段
  - D 阶段
  - 首 token 延迟
  - prompt_logprobs
  - prompt logprobs
  - 提示词概率
  - 提示词对数概率
  - 为什么第一个字慢
  - 首字慢后面快
  - 第一个字慢
  - 首字延迟
chapters:
  - '02'
sources:
  - 'vllm@ced6857a:docs/design/metrics.md#L48-L81'
  - 'https://huggingface.co/Qwen/Qwen3-8B/raw/main/config.json'
  - 'https://huggingface.co/Qwen/Qwen3-30B-A3B/raw/main/config.json'
  - 'vllm@ced6857a:vllm/v1/engine/core.py#L589-L620'
  - 'vllm@ced6857a:vllm/v1/core/sched/scheduler.py#L561-L573'
  - 'vllm@ced6857a:vllm/v1/core/sched/scheduler.py#L656-L706'
  - 'vllm@ced6857a:vllm/v1/core/sched/scheduler.py#L1040-L1085'
  - 'vllm@ced6857a:vllm/config/scheduler.py#L70-L122'
  - 'vllm@ced6857a:vllm/config/scheduler.py#L274-L331'
  - 'vllm@ced6857a:vllm/engine/arg_utils.py#L2794-L2834'
  - 'vllm@ced6857a:vllm/v1/engine/input_processor.py#L440-L486'
  - 'vllm@ced6857a:vllm/config/compilation.py#L58-L88'
  - 'vllm@ced6857a:vllm/v1/cudagraph_dispatcher.py#L235-L325'
  - 'vllm-ascend@c09d3e20:vllm_ascend/attention/attention_v1.py#L154-L160'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/model_runner_v1.py#L1320-L1325'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/model_runner_v1.py#L1476-L1489'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/model_runner_v1.py#L1638-L1692'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/model_runner_v1.py#L1706-L1733'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/model_runner_v1.py#L2633-L2646'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/model_runner_v1.py#L3038-L3135'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/model_runner_v1.py#L3344-L3394'
  - 'vllm@ced6857a:vllm/sampling_params.py#L540-L645'
  - 'vllm@ced6857a:vllm/sampling_params.py#L888-L899'
  - 'vllm@ced6857a:vllm/v1/worker/gpu_model_runner.py#L5643-L5750'
  - 'vllm@ced6857a:vllm/v1/core/kv_cache_manager.py#L245-L255'
  - 'vllm@ced6857a:vllm/v1/core/kv_cache_utils.py#L600-L660'
  - 'vllm@ced6857a:vllm/entrypoints/openai/chat_completion/protocol.py#L710-L852'
  - 'vllm@ced6857a:vllm/entrypoints/openai/completion/protocol.py#L358-L542'
  - 'vllm@ced6857a:vllm/entrypoints/openai/chat_completion/serving.py#L1168-L1292'
  - 'vllm@ced6857a:vllm/config/model.py#L2137-L2139'
  - 'raw:sha256-98d6d73e95b70ca222595dae1ec4a72589432e386f6e09b0ac90a1dc34696aef.md#L705-L1390'
verified:
  - releases/v0.30.0
evidence: C
relations:
  - to: request-overview
    kind: builds-on
    note: 承接全景鸟瞰里的“两轮四件事”，深入拆开第一轮提示词并行建档与后续逐词续写的代价与执行分路
  - to: token
    kind: builds-on
    note: Prefill 与 Decode 按 token 在序列中所占的位置编号组织输入张量与进度计数
  - to: attention-qkv
    kind: builds-on
    note: 因果掩码规定并排送入的提示词位置各自只能看见自己与前文，也决定了旧位置的 K、V 无需重算
  - to: gqa
    kind: builds-on
    note: Qwen3-8B 等标准模型的分组查询头共享 K、V 头，直接决定两阶段每位置读写缓存的字节数与注意力算术强度
contradicts: []
updated: '2026-12-07'
legacyAnchors:
  异构混合层与双机-mtp-对照kda--稀疏-mla--glm-全案: 同样-4-行输入为什么只取-1-行或取-4-行-logits
  怎么开与请求参数边界: 常用部署配方与请求参数边界
rawSources:
  - >-
    raw/sha256-08c5c80fd562026f77c85a102ffd4cedae609ed7d2c5faa5498ec73d556ed625.md
  - >-
    raw/sha256-25219c3037f780c50966b146e2d9ae82e574fdca65a6362f6dec23d8d7a1bfea.md
  - >-
    raw/sha256-98d6d73e95b70ca222595dae1ec4a72589432e386f6e09b0ac90a1dc34696aef.md
---

## 回答的第一个字出来之前，模型在算什么？

**Prefill（预填充）是处理请求提示词中尚未计算的位置、为后续生成建立历史状态的阶段，可在一轮内并行算完，也可按预算跨多轮分块推进。提示词最后一段算完时，模型只取最后一个位置的输出选出第 1 个生成 token。** 随后请求转入 **Decode（解码）** 阶段：普通自回归路径下，每轮只把上一步刚选出的 1 个新 token 送进模型，读取已有历史状态并选出下一个输出 token。

先立住贯穿本页的两个基础词。提示词经分词器切分后变成一串离散编号（[token](token.md)），每个 token 占序列里的一个**位置**；**历史**则是模型为已算位置留在设备显存（HBM，高带宽显存）里的中间状态，供后续位置查阅。在 `Qwen3-8B` 这类标准 Transformer 中，每层通过 [attention](attention-qkv.md)（注意力）融合上下文：当前位置拿查询 `Q` 与自己及前文的键 `K` 打分，再按权重汇总值 `V`。因此每个算过的位置都会在各层存下一对 `K`、`V` 向量，合称 [KV cache](kv-cache.md)。混合线性注意力模型还会多出一类原地更新的定长状态，细节见[线性注意力](linear-attention.md)。

承接[敲下回车之后](request-journey.md)与[穿过模型全景](request-overview.md)的主线，下面这张全景图直接并排展开 Prefill 并行建档与 Decode 逐词续写的物理分化，并串联 vLLM V1 统一进度差混批、昇腾 ACLGraph 派发分流与 910B3 真机标尺：

```wiki-diagram
file: prefill
```

顺着图中的两阶段推进，能一次看清交接边界：

- **第 1 步（Prefill）：已知位置并排进门，因果掩码守住顺序。** 提示词 `x₀..x₃` 共 4 个 token 在请求到达时就已全部确定，无需拆成 4 次串行调用，直接拼成 4 行张量一次走完所有层。并排计算绝不等于偷看后文：注意力层的 **causal mask**（因果掩码，见[因果掩码限定历史范围](attention-qkv.md#因果掩码限定每个位置能访问的历史)）会遮住右上角未来位置。于是位置 `i` 只能读 `0..i`——`x₀` 只看自己，只有末尾 `x₃` 读齐了整句 `x₀..x₃`。
- **只有最后一行送去选词，当场产出首词 `y₀`。** 走完最后一层得到 4 行隐藏向量 `h₀..h₃` 后，执行器通过 `logits_indices` **只切出最后一行 `h₃`**，送进输出头 `lm_head`（把隐藏向量映射到词表分数 `logits`）并采样，直接选出第 1 个输出 token `y₀`。前 3 行 `h₀..h₂` 这一步只负责把位置 `0..2` 的 `K`、`V` 写入缓存，不参与选词。
- **第 2 步起（Decode）：每轮只进 1 个新词，通读前文历史。** 第 2 个输出词必须等 `y₀` 选出来才知道接在谁后面，无法提前并排算；而旧位置 `0..3` 的 `K`、`V` 因看不见后文永远不会变，无需重算。于是第 2 步只送入 `y₀` 1 个位置，读取缓存中 `0..3` 的历史并为自己写下第 `4` 格，选出 `y₁`；第 3 步再送入 `y₁` 选出 `y₂`。

由此可以直接推出两个常被数错的工程事实：

- **生成 `200` 个输出词 = `1` 步 Prefill + `199` 步 Decode。** 在不分块、不复用前缀、不猜候选的普通自回归路径上，单条请求共经历 `200` 步前向，而非 `1 + 200` 步。这里数的是单条请求经历的前向步数；引擎总循环次数还受并发排队与空转影响。
- **“选出一个词”和“把它送进模型”隔着轮次边界。** `y₀` 在第 1 步末尾选出，到第 2 步才进模型写缓存。当最后一个输出 token 刚被选出就撞上结束符 `eos_token_id` 或 `max_tokens` 时，它不再进入下一轮前向，也不会在 `KV cache` 里留下自己的槽位（详见 [KV cache 末词少一格](kv-cache.md#已生成的-token为何还可能没有自己的缓存)）。

## 为什么把已知的位置合成一步，代价在哪？

**把已知的提示词位置合成同一步并行前向，是为了让每步固定的“搬整套层权重、下发算子与跨卡通信”只付一次，把线性层变成高复用大矩阵乘；代价是这一步很宽，既拉长本请求的首字等待（TTFT），也会拖住同批陪跑的 Decode 请求。**

一步前向的开销要拆成三笔账。第一笔是**逐位置线性层（`q/k/v/o` 投影与前馈网络 FFN）**，计算量随输入位置数 $T$ 近似线性增长；第二笔是**标准因果自注意力打分与加权（$QK^\top$ / $AV$）**，随位置数呈二次方增长（每头 $T(T+1)/2$ 次打分，长序列下占比迅速上升）。第三笔则**每步固定付一遍**：把各层权重从 HBM 搬进计算单元、由主机 CPU 下发算子链，多卡切分时每层还要发起集合通信。

拿一条提示词 `6,000` 个 token、生成 `200` 个 token 的请求看直觉：若像 Decode 那样逐个位置串行喂进去，走到第 1 个输出词就要跑 `6,000` 步前向，理想模型下需把整套权重反复读取 `6,000` 轮。若在不分块的前提下合成 `1` 步 Prefill，每个提示词位置该做的数学乘加一次不少（`1 步 × 6,000 行 = 6,000 份`），却能在批内把同一片权重复用 `6,000` 次。随后请求再走 $N_{\text{decode}} = 200 - 1 = 199$ 步单位置 Decode，两阶段单步位置宽度相差 `6,000 : 1`。以上轮数是调度与理想权重复用对照，真实 HBM 读取次数还取决于片上分块、缓存与融合实现。

下面把这笔账落到全站 `v0.30.0` 主基线的标准稠密模型 **`Qwen3-8B`** 上。它的核心规格为 `36` 层、`hidden_size = 4096`、`32` 个查询头共享 `8` 个 KV 头、`head_dim = 128`、词表 `vocab_size = 151,936`。按 **BF16**（16 位脑浮点）静态核算，纯权重体积为 `8.19B × 2 B ≈ 16.38 GB`（折合 `15.26 GiB`），全层每 token `KV cache` 占 `144.0 KiB`（唯一推导见 [HF 模型目录解剖](hf-model-anatomy.md#完整算账对照qwen3-8b-vs-qwen3-30b-a3b)）。下图直观对比两阶段的硬件瓶颈与 `logits_indices` 末行切片收益：

```wiki-diagram
file: prefill-fig-compute-vs-bw
```

按[矩阵乘与权重](matmul-and-weights.md#同一片权重为什么能处理多行输入)与 [Roofline 模型与性能三角](roofline-and-metrics.md) 的理想单次读写模型，考察 `Qwen3-8B` 单层 `q_proj`（形状 $[M, 4096] \times [4096, 4096]$，BF16 权重 `32.00 MiB`）。它的算术强度（每搬运 1 字节显存数据所配的浮点运算次数）随本步总行数 $M$ 变化为：

$$I_{\text{BF16}}(M) = \frac{2MNK}{2(MK + KN + MN)} = \frac{1}{\frac{1}{M} + \frac{1}{4096} + \frac{1}{4096}}$$

下表并列对照 `Qwen3-8B` 在 `N = 2048` 提示词 Prefill、单条 Decode（`M = 1`）与 `12` 条并发 Decode（`M = 12`）下的核心指标（按静态张量形状推导，未计入算子工作区与跨卡通信）：

| 运行阶段与批宽（`Qwen3-8B` BF16，公式静态推导） | 全层权重理想读取 | `q_proj` 算术强度 $I_{\text{BF16}}$ | 全层 HBM `KV cache` 读写 | `lm_head` 输出分数张量（FP32，32 位单精度浮点） | 典型硬件受限倾向 |
| --- | --- | --- | --- | --- | --- |
| **Prefill（`N = 2048` 整段）** | `15.26 GiB` 读 1 遍复用 `2048` 行 | **`1024.0 FLOP/B`**（若 `N=6000` 达 `1526.8`） | 批量写入 `2048 × 144 KiB = 288.0 MiB` | `logits_indices` 切末行：`[1, 151936] ≈ 0.58 MiB`（省去全算 `1.16 GiB`） | 远高于硬件脊点（`~120–270`），偏 **[Cube 矩阵核](ai-core.md)算力受限** |
| **单请求 Decode（`M = 1`）** | `15.26 GiB` 仍须整套通读 1 遍 | **`1.00 FLOP/B`** | 读历史 `288.0 MiB` + 写新格 `144.0 KiB` | 单行输出：`[1, 151936] ≈ 0.58 MiB` | 深陷 **HBM 权重 + KV 带宽受限** |
| **拼批 Decode（`M = 12` 条同长历史）** | `15.26 GiB` 由 12 条请求分摊 | **`11.93 FLOP/B`**（单条的约 12 倍） | 读独立历史 `12 × 288 MiB = 3.38 GiB` | 12 行输出：`[12, 151936] ≈ 6.96 MiB` | 权重带宽摊薄，但仍处带宽斜坡且独立 KV 读取增至单路的 12 倍（`×12`） |

### Ascend 910B3 真机 TTFT / TPOT 实测标尺

落到真实 `Ascend 910B3`（`CANN 9.1.0`、`v0.30.0`，完整环境与口径见 [Ascend 910B3 真机实测基线](../sources/ascend-910b3-measured-baseline.md)），几组代表性混部与 PD 拆池的 TTFT（偏 Prefill + 排队）和 TPOT（偏 Decode）实测如下：

| 模型与实测配置（`Ascend 910B3`） | `c = 1` TTFT / TPOT (`ms`) | `c = 16` TTFT / TPOT (`ms`) | 计量边界说明 |
| --- | ---: | ---: | --- |
| `Qwen3-8B` · `TP=1`（`u=0.85`，Graph） | `73.24` / **`78.54`** | `222.17` / `80.77` | `/v1/chat/completions`（`24~40` 输入词，中位数）；并发扩 `16×` 时 TPOT 仅增 `+2.84%` |
| `Qwen3-8B` · `TP=2` 混部（Graph） vs `2P+2D`（Eager） | `125.84` / `87.12` vs **`763.42` / `150.59`** | `467.10` / `89.94` vs `2,343.86` / `160.15` | `/v1/completions`（均值 `262` 输入词）；PD 侧同时叠加 Eager 与代理二次建流 |
| `Qwen3-30B-A3B` · `TP4+EP4` 混部 vs `4P+4D`（Eager） | `331.10` / **`77.90`** vs **`728.07` / `307.83`** | `591.19` / `84.40` vs `3,064.87` / `325.09` | 同上八卡口径，4P4D 在均匀短输入下未能发挥拆池优势且受 Eager 拖累 |

> [!NOTE]
> **实测红线诚实说明**：`TP=1` 与八卡采用不同接口与输入长度，不可跨行作单变量 A/B；此外，**不同提示词长度扫参的 TTFT 增长曲线、混批时不同 `max_num_batched_tokens` 对 Decode ITL 的抬升量，以及开启 `prompt_logprobs` 的实测 TTFT 增量，暂无本站 `Ascend 910B3` 真机实测**。

从上表和剖面图能读出两头截然相反的工程处境：

- **Prefill 怕“一步太宽”卡住全场，所以要设每步预算并分块。** 假设实例上已有 `12` 条请求正在 Decode（每步合占 `12` 个位置），此时闯进前面那条 `6,000` token 的新提示词。如果不设单步位置上限，这一步就要硬算 `6,000 + 12 = 6,012` 个位置，耗时比前后两步（`12` 和 `13` 个位置）暴涨上百倍。一方面，新请求自己的 **TTFT**（Time To First Token，首词时延；服务端与客户端/首可见字符 `TTFC` 的口径分层见[敲下回车之后](request-journey.md#第一程敲下回车到首字上屏ttfb--ttft--ttfc--ttfa-各量哪一段)）随提示词拉长；另一方面，那 `12` 条同批 Decode 请求也被迫陪等这一大步算完才能拿到下一个词。为此，vLLM 用 `--max-num-batched-tokens` 设定每步 token 预算，超出剩余预算的长提示词自动切到后续轮次接力——这就是 [chunked prefill](chunked-prefill.md)（分块预填充）。以每步预算 `2,048` 个位置（公式静态推导示意）为例，在 `12` 条普通 Decode 持续在跑时，`6,000` 个提示词位置的三步切分账如下：

| 引擎步序号（教学示意） | 12 条在跑 Decode 先占 | 留给新请求 Prefill 的位置数 | 新请求累计已算进度 | 本步末尾是否产出新请求首词 |
| --- | --- | --- | --- | --- |
| 第 1 步 | `12 × 1 = 12` | $2048 - 12 = \mathbf{2036}$ | `2,036 / 6,000` | 否（中间分块采样结果丢弃） |
| 第 2 步 | `12 × 1 = 12` | $2048 - 12 = \mathbf{2036}$ | `4,072 / 6,000` | 否（中间分块采样结果丢弃） |
| 第 3 步 | `12 × 1 = 12` | $6000 - 4072 = \mathbf{1928}$（总宽 `1,940 ≤ 2,048`） | `6,000 / 6,000` | **是：末段位置 `5,999` 选出首词 `y₀`** |

- **Decode 怕“一步太窄”喂不饱硬件，所以靠拼批与投机解码破局。** Decode 每条请求每步只推进 1 个位置，算力利用率极低。工程上有两条破局路径：一条用 [continuous batching](continuous-batching.md)（连续批处理）把几十条请求攒进同一步分摊权重读取；另一条开启 [speculative decoding](speculative-decoding.md)（投机解码），先由轻量草稿机制猜出几个候选词，下一步由主模型并行验证、猜中几个就前进几格。观测流式推进时，务必区分相邻两包之间的间隔 **ITL**（词间间隔）与首词后按生成词数均摊的 **TPOT**（单输出词平均耗时，统一计时口径见[推理测量](inference-benchmarking.md#先把一个请求的几种等待分开)与 [Roofline 指标对账](roofline-and-metrics.md#推理性能三角ttfttpot--itl-与系统吞吐为什么互相拉扯)）。

> **边界与例外（MoE 架构下的路由稀释）**：换到带 [MoE](moe.md)（混合专家）的架构，算账还要多看路由稀释。以 `Qwen3-30B-A3B` 为例，它有 `128` 个路由专家、每词选 `8` 个，总权重 `56.87 GiB`、单词激活 `3.35B`。Decode 小批时只读本步被抽中的专家，但并发一大几乎会把全部专家点亮一遍，不能笼统断言 Decode 永远只读少量或永远读全量权重。Prefill 也不能把总行数直接套给单个专家：在 `64` 个专家每词挑 `2` 个的示意设定下，`6,000` 个提示词位置均摊到单个专家只有 $6000 \times 2 \div 64 \approx 188$ 行，虽远少于整步 `6,000` 行，仍明显宽于单步 Decode 的寥寥数行。

把围绕两阶段的四个高频相邻机制放在一起辨析：

| 概念 | 与 Prefill 的准确关系 |
| --- | --- |
| **Decode** | Prefill 完结后的逐轮生成阶段；普通自回归每步进 `1` 个新位置，开启投机解码时每步进 `1 + 候选数` 个位置 |
| **Chunked Prefill** | 同一条长提示词跨多轮引擎步分段完成 Prefill，只有最后一段真正产出首词 `y₀` |
| **Prefix Caching** | 开头与历史请求兼容的前缀块直接复用既有 `KV cache`，Prefill 只算剩余未命中位置，见 [prefix caching](prefix-caching.md) |
| **PD 分离** | 把 Prefill 与 Decode 拆到两组独立实例（各占一组卡）并通过网络传 `KV cache`，消除长 Prefill 对 Decode 的同批干扰，见 [PD 分离](pd-disaggregation.md) |

注意前缀缓存命中以**完整块哈希身份兼容**为前提：哈希同时纳入前块指纹、本块 token 编号，以及 [LoRA](lora.md) 适配器、多模态特征、缓存盐值 `cache_salt` 与直接输入嵌入标识。光有字面相同的开头文本并不保证可复用，且复用后的剩余后缀位置依然走提示词处理逻辑，不会提前变成生成输出。

## 提示词已经给定，为什么还要算它的概率？

**提示词概率（`prompt_logprobs`）是在每个已知提示词位置旁边补一份条件评分：给定前面的上文，模型原本认为这枚已知 token 出现的对数概率有多高。** 它常用于对比提示词写法或定位突兀词位，绝不会改写提示词，也不代表回答正确率（对数概率换算见[采样页](sampling.md#对数概率怎样读为什么不是置信度百分比)）。

沿用首屏 4 个已知位置 `x₀..x₃`：因为位置 `i` 的隐藏向量 `hᵢ` 已经看过 `xᵢ`，只能错一位投影去评下一枚 `xᵢ₊₁`。下图直接画出这套错位映射与开启后的两笔工程代价：

```wiki-diagram
file: prefill-fig-prompt-logprobs
```

对照图中的两排方块，核心规则只有三条：

- **首位置 `x₀` 无前序位置**：普通返回列表首项固定为 `None`，`flat_logprobs=true` 时首位置切片为空字典 `{}`——两者都表示「无条件概率」，绝非概率为 `0`。
- **错位取值与候选上限**：`h₀..h₂` 经 `lm_head` 投影后，按真实下一枚提示词编号取分（如 6 词示意中 `x₁` 是「你」，即便「猫」分更高仍取「你」的 $p \approx 0.233, \ln p \approx -1.457$）。传正整数 `k > 0` 时同位置至多附带 `k + 1` 项候选，传 `0` 则只保留实际词评分；末行 `h₃` 仍照常选出首词 `y₀`。
- **开销在输出头、不重跑主干**：`Qwen3-8B` 对 `N = 2048` 提示词开启记录（哪怕传 `prompt_logprobs = 0`）仍须把前 `2047` 行送进 `lm_head`，算出 `[2047, 151936]` 分数矩阵（FP32 下约 `1.16 GiB`）并做全词表归一化与跨设备拷回。分块 Prefill 期间，这些分数暂存在 `in_progress_prompt_logprobs_cpu`，等整段提示词算完一次交出。

> **边界与例外（自动跳过读取前缀缓存）**：既有 `KV cache` 只存 `K`、`V`，不保存词表分布。因此 `SamplingParams` 默认令 `skip_reading_prefix_cache = (prompt_logprobs is not None)`，只要开启提示词概率（含 `0`）就会自动跳过读取已有前缀缓存。这只跳过读取，不等于全局关闭缓存或禁止写入缓存（共享条件见 [prefix caching](prefix-caching.md#哪些块能被共享)）。

## 一步之内引擎怎样统一调度又分路执行

**vLLM V1 调度器内部不设独立的 Prefill 队列或 Decode 队列，只用同一条“未算位置进度差”公式分预算。** 真正的两阶段分路发生在 NPU 执行器侧：由 `AscendAttentionState`、整图判定 `uniform_decode` 与末行切片 `logits_indices` 分别接管。

1. **统一调度（无阶段队列）**：`Scheduler.schedule` 对每条请求统一算本步新增位置数 $\text{num\_new\_tokens} = \text{num\_tokens\_with\_spec} - \text{num\_computed\_tokens}$。该数值再依次受单条长提示词上限 `long_prefill_token_threshold`、整步剩余 `token_budget`（`max_num_batched_tokens`）与上下文上限 `max_model_len` 夹断，并按缓存组申请块号（详见 [KV cache 规格](kv-cache-spec.md)、[KV cache 分块](kv-cache.md#缓存按块存放一个位置的-kv-写进哪一格)与[调度器](vllm-scheduler.md)）。以 4 token 短提示词为例，同一道减法同时覆盖普通 `Qwen3-8B` 与带 **MTP**（多词元预测，Multi-Token Prediction，每步草拟 3 个候选）的请求：

| 步序 | `Qwen3-8B` 普通自回归 | 开启 MTP（草拟 3 个候选） | 语义归属 |
| --- | --- | --- | --- |
| 第 1 步 | $\text{应算 } 4 - \text{已算 } 0 = \mathbf{4}$ | $\text{应算 } 4 - \text{已算 } 0 = \mathbf{4}$ | 4 个未算提示词并行进门（Prefill） |
| 第 2 步 | $\text{应算 } 5 - \text{已算 } 4 = \mathbf{1}$（仅送 `y₀`） | $\text{应算 } (5 + 3) - \text{已算 } 4 = \mathbf{4}$（`y₀` + 3 候选） | 复用前 4 格历史续写或验稿（Decode） |

2. **执行侧状态标签与图模式派发**：`vllm-ascend` 的 runner 在准备输入时，按批内各请求进度贴上 `AscendAttentionState` 标签：
   - 整批从零起算贴 `PrefillNoCache`；全批每请求仅排 1 个位置贴 `DecodeOnly`（开启 MTP 时改贴 `SpecDecoding`）。
   - 混合批、分块续算或非 MTP 投机验证贴 `ChunkedPrefill`；关闭分块时的前缀命中贴 `PrefillCacheHit`。只要不是 `DecodeOnly` / `SpecDecoding`，就标记 `with_prefill = True`。
   - 随后 `CUDAGraphDispatcher.dispatch` 决定能否回放预录制的 **ACLGraph**（昇腾图捕获与回放机制，把一连串算子下发固化成整图，详见[图模式](graph-mode-layer.md)）。在 **`FULL_DECODE_ONLY`**（仅录纯解码整图，`mixed_mode = NONE`）下，只有满足 `uniform_decode == True` 的纯 Decode 批能回放 `FULL` 整图，**任何含 Prefill 的步或混合批都会退回 `NONE`（Eager 模式，即不录整图、算子逐个下发）**。在默认 **`FULL_AND_PIECEWISE`** 下，不超过 `max_cudagraph_capture_size` 的短 Prefill 或混合批可命中绕开注意力算子的 `PIECEWISE` 分段图，超宽 Prefill 批同样退回 Eager。
3. **末行切片与分块中间段丢弃**：普通生成时，`logits_indices = query_start_loc[1:num_reqs+1] - 1` 只挑每条请求的末尾行算 `compute_logits`。对尚未算完提示词的中间分块，runner 为保持流水简单照常采样一次，但由 `discard_requests_mask` 标记并在 `_bookkeeping_sync` 中清空输出。若请求自带随机种子，还会调用 `gen.set_offset(gen.get_offset() - 4)` 把随机数发生器（RNG）往回拨，防止白采样污染正式生成。

> **边界与例外（末 1 词尾块与 `uniform_decode` 判定）**：未开 MTP 时，恰剩最后 1 个提示词尾块的请求也会落入 `DecodeOnly` 单步执行分支，但请求语义上仍属提示词收尾。整图放行条件 `uniform_decode == True` 要求所有请求已有初始历史、混合模型已完成全部提示词，且每请求长度整齐等于 `uniform_decode_query_len`。

### 同样 4 行输入，为什么只取 1 行或取 4 行 logits？

开启 MTP（每步草拟 3 个候选）后，一条 4 token 短提示词请求在第 1 步 Prefill（`p₀..p₃`）与第 2 步 Decode（`y₀` 加 3 个候选 `d₁..d₃`）中，送入模型主干的张量宽度恰好都是 `4`；但一步末尾究竟只切 `1` 行还是切 `4` 行送进 `lm_head` 算 `logits`，内部执行路径完全不同：

```wiki-diagram
file: prefill-flow
```

这正印证了区分两阶段的不是表面宽度，而是**提示词是否算完、读写历史的方式与图派发分支**：

- **第 1 步（Prefill）**：贴 `PrefillNoCache`。因提示词尚未算完且无已有历史，在 `FULL_DECODE_ONLY` 下无法回放 4-token 解码整图而退回 Eager；`logits_indices` 仅切末尾 `1` 行选出首词 `y₀`，随后才由草稿机制猜出 `3` 个候选。
- **第 2 步（Decode + MTP）**：贴 `SpecDecoding` 且满足 `uniform_decode == True`，可回放已捕获的 4-token 解码整图；`logits_indices` 切出全部 `4` 行送入验证采样，一次确认 `1..4` 个输出词（若后续还需 `199` 个词，Decode 步数按接受率落在 `50..199` 步之间）。

至于异构混合模型（如双机 16 卡 `GLM-5.3-Flash` 的 `34` 层 KDA 线性注意力 + `11` 层稀疏 MLA + 3 步 MTP）在这两步中的算子分路与 `1.24 MiB` 状态交接账，详见[GLM 昇腾运行器与算子分册](glm-5-3-flash-ascend-runtime.md#输入打包npumodelrunner-两步步进与逐层算子映射)与[GLM 双池状态与 MTP 分册](glm-5-3-flash-kv-and-mtp.md#mtp-自回归草拟异步占位销账与多词流式收尾)。

### 长提示词和多条请求：prefill 混进 decode 批以后

**长提示词插进正在运行的实例时，会与别人的 Decode 拼成混合批：这一步打破 `uniform_decode` 无法回放纯解码整图，并按总预算 `max_num_batched_tokens` 把长提示词切段推进。**

在单卡 `Qwen3-8B`（在线默认预算 `2,048`）上，当 `12` 条普通 Decode 正在跑（占 `12` 格）时混入 `6,000` token 新提示词，首段分得 `2,036` 格、总宽拉满 `2,048`，整批贴 `ChunkedPrefill` 标签——在 `FULL_DECODE_ONLY` 下退回 Eager；后续两段继续无缝读取前段留下的 `KV cache`（见[历史状态跨段延续](chunked-prefill.md#历史状态必须跨段延续)）。若是在双机 MoE 部署下，任一 **DP**（数据并行）组混入宽 Prefill 跨过 `128` 门槛还会将对端组一并压回 Eager 并触发跨机通信切路（实录见[GLM 跨组拖宽效应](glm-5-3-flash-ascend-runtime.md#双机-cpu-绑核性能剖析与-glm5-教程同文件分叉)与[并发页](concurrent-requests.md#第-4-站-moe-通信6048-个-token-把两台机器一起推过-128-的门槛)）。注意分块能力只允许跨轮计算，不会放宽 `max_model_len` 上限。

此外还有三类可选调度变体：一是显式传 `--no-enable-chunked-prefill` 关闭分块（此时预算小于 `max_model_len` 会直接报错）；二是设 `--long-prefill-token-threshold` 单独压低单条长提示词每步配额（默认 `0` 不限，`v0.32.0rc+` 新增自适应选项见上方版本切片）；三是启用昇腾可选的[短请求优先](short-request-first.md)等扩展调度器。

## 常用部署配方与请求参数边界

Prefill 无需手动开启；未显式传参时，`EngineArgs` 按模型分块能力自动开启 `--enable-chunked-prefill` 与 `--enable-prefix-caching`。上线前建议把启动命令贴进[配置体检器](#/tools?tab=doctor)与[旋钮雷达](#/tools?tab=radar)排查预算与图模式冲突。

### 配方一：单卡低 ITL 分块混部（压低单条长提示词步宽）

```bash
vllm serve Qwen/Qwen3-8B \
  --max-num-batched-tokens 2048 \
  --long-prefill-token-threshold 1024 \
  --gpu-memory-utilization 0.85 \
  --max-model-len 32768
```

### 配方二：4 卡 MoE 标准混部（保持默认分块与前缀缓存）

```bash
vllm serve Qwen/Qwen3-30B-A3B \
  --tensor-parallel-size 4 \
  --enable-expert-parallel \
  --gpu-memory-utilization 0.85 \
  --max-model-len 32768
```

- **`prompt_logprobs` 边界**：逐请求传整数或 `None`（默认 `None`）；`0` 仅留真实词评分、`k > 0` 最多返 `k + 1` 项（受 `--max-logprobs` 默认 `20` 限制）、`-1` 需覆盖全词表；开启后自动派生 `skip_reading_prefix_cache = True`，且 HTTP 流式接口拒绝正数/`-1`（`echo=true` 会派生开启提示词投影）。

## 常见误解

先用 4 行提示词张量去向图与端到端时延标尺把两个最易混淆的直觉理清，再逐条核实其余常见误解：

```wiki-diagram
file: prefill-fig-myths
```

- **「Prefill 只是轻量预处理，不算真正的模型推理，也不产出 token。」** 错。Prefill 完整走遍全部模型层（如 `Qwen3-8B` 的 `36` 层），在长提示词下往往是整条请求单步算力消耗最重的一步，且在提示词算完当步直接产出第 1 个输出词 `y₀`；只有分块 Prefill 的中间段才把临时采样结果丢弃。
- **「提示词有 `N` 个 token，Prefill 就要选 `N` 次词。」** 错。普通生成路径下 `logits_indices` 只切出末尾 1 行进 `lm_head` 选 1 次词；前面 `N - 1` 行的价值是留下历史缓存，只有显式请求 `prompt_logprobs` 时才会额外对它们做词表投影。
- **「vLLM 调度器里分设了 Prefill 阶段队列和 Decode 阶段队列。」** 错。V1 调度器只按“应算位置减已算位置”的统一进度差分配预算，所谓 Prefill 与 Decode 是按本步送入位置的语义起的名字；`AscendAttentionState` 也只是昇腾 worker 为底层注意力与通信分路贴的执行侧标签。
- **「Prefill 一定比 Decode 宽，而 Decode 永远每步只进 1 个 token。」** 未必。开启 MTP 草拟 3 个候选时，4 token 短提示词的 Prefill 与后续 Decode 每步宽度都是 `4`（产出 `1..4` 个词）；执行器判断能否回放解码整图看的不是表面宽度，而是所有请求是否已有历史且提示词已全部算完。
- **「只要开了图模式，整条请求从头到尾都在回放整图。」** 错。在 `FULL_DECODE_ONLY` 下只有满足 `has_initial_state`（各请求已有历史且在解码上下文并行 DCP / 混合模型下已算完完整提示词）的整齐纯 Decode 批（`uniform_decode`）才回放整图，Prefill 与混合批一律退回 Eager；即便开启分段图 `FULL_AND_PIECEWISE`，超过 `max_cudagraph_capture_size` 的宽 Prefill 批同样走 Eager。
- **「TTFT 就是单次 Prefill 前向的耗时。」** 错。服务端 `TTFT` 包含模板分词、首次排队等待、多轮分块调度与同批混跑前向；用户体感首字（`TTFC`）和首答案（`TTFA`）还要再叠加网络、反分词与思考段耗时（分层口径见[敲下回车之后](request-journey.md#第一程敲下回车到首字上屏ttfb--ttft--ttfc--ttfa-各量哪一段)）。

## 生产边界与防坑速查表

| 风险级别 | 边界项 / 常见踩坑 | 触发条件与精确约束（`v0.30.0` 主基线） | 失败表现与工程处置 |
| --- | --- | --- | --- |
| 🔴 严重 | **提示词恰好等于 `max_model_len` 或为空** | 生成任务（`runner_type == "generate"`）至少须给输出留 `1` 个位置，不允许空提示词或 `len(prompt) >= max_model_len` | 输入校验直接拦截报 `longer than the maximum model length` 或 `cannot be empty`；调用前核对模板展开后总 token 数 |
| 🔴 严重 | **手动关闭分块却没调大预算** | 传入 `--no-enable-chunked-prefill` 且显式 `max_num_batched_tokens < max_model_len` | 启动校验直接抛 `ValueError: max_num_batched_tokens (...) is smaller than max_model_len (...)`；常规场景保持分块开启 |
| 🟡 中高 | **`prompt_logprobs = 0` 以为“零开销”** | 哪怕只传 `0`，前 `N - 1` 行仍须全量过 `lm_head` 并做词表归一化，且默认令 `skip_reading_prefix_cache = True` 跳过前缀复用 | 长提示词下触发 GB 级 FP32 logits 峰值并抬高 TTFT；仅诊断时按请求开启，避免线上全局透传 |
| 🟡 中高 | **流式接口叠加 `prompt_logprobs` 或 `echo`** | HTTP 拒绝 `stream=true` 配 `prompt_logprobs > 0` 或 `-1`；`echo=true` 会自动派生开启提示词投影；传 `-1` 须 `--max-logprobs >= vocab_size` | 报错 `` `prompt_logprobs` are not available when `stream=True`. `` 或超 `--max-logprobs` 拒绝；需要完整提示词评分请改用 `stream=false` |
| 🟢 运维 | **宽混合批打断 `FULL_DECODE_ONLY` 与拉高 `ITL`** | 长提示词混入同批会打破 `uniform_decode` 并撑大单步耗时 | 结合 `--max-num-batched-tokens`、`--long-prefill-token-threshold` 控宽，或切换 [PD 分离](pd-disaggregation.md)隔离两阶段 |

## 对照源码

### 源码位置

- **版本演进汇总**：`v0.30.0` 至 `main` 四版自适应长提示词阈值、MRV1 物理移除与 `PromptLogprobsWorker` 统一路径见上方版本切片。
- **单步循环、预算校验与统一调度（`v0.30.0`）**：`EngineCore.step` 与指标定义[S1][C4]；`Scheduler.schedule` 无阶段进度差公式与 `running`/`waiting` 分派[C5]；`EngineArgs` 默认推导、`verify_max_model_len` 校验与 `InputProcessor` 空/超长拦截[C9][C10][C11]；前缀块哈希身份涵盖前块、token、LoRA、多模态与 `cache_salt`[C26]。
- **昇腾状态标签、整图派发、末行切片与提示词概率**：`AscendAttentionState` 与 `_build_attn_state`[C18]；`FULL_DECODE_ONLY` / `PIECEWISE` 派发与 `uniform_decode`[C13][C21]；`logits_indices` 末行切片与分块中间段 `discard_requests_mask` / RNG 偏移回拨 `4`[C16][C20]；`prompt_logprobs` 四模式分路与分块聚合[C24]。
- **910B3 真机实测、数值推导与待核项**：`Qwen3-8B` / `Qwen3-30B-A3B` 规格取自官方 `config.json`[S2][S3]；`Ascend 910B3` 单卡与八卡混部 / PD 拆池 TTFT & TPOT 实测采自真机压测归档[M31]；`q_proj` 算术强度（`1024.0` / `1.00` / `11.93 FLOP/B`）、`288 MiB` 缓存、`0.58 MiB` vs `1.16 GiB` 分数张量与 `2036 + 2036 + 1928` 分块切分由张量形状严格推出[D]；6 词示意评分与单次理想读写模型为教学设定[A]，算力/带宽瓶颈倾向由 Roofline 归纳得出，提示词长度扫参 TTFT 曲线与开启 `prompt_logprobs` 实测增量暂无本站 `910B3` 真机实测[I]。
