---
id: roofline-and-metrics
title: Roofline 模型与性能三角：算力墙 vs 带宽墙与算术强度拐点
type: concept
origin: direct
summary: >-
  连接第三章的请求调度与第四章的昇腾硬件：先拆清首字时延 TTFT、流式间隔 ITL、每词均值 TPOT 与系统吞吐组成的性能三角，再用算术强度与 Roofline 折线解释为什么单请求 Decode 卡在 HBM 带宽斜坡、Prefill 撞上 Cube 算力屋顶，以及批处理与 W8A8 量化如何移动工作点。
aliases:
  - Roofline
  - Roofline 模型
  - 计算强度
  - 算术强度
  - arithmetic intensity
  - 算力墙
  - 带宽墙
  - 性能三角
  - 脊点
  - ridge point
  - 算术强度拐点
  - MFU
  - 显存带宽墙
  - 吞吐与时延
legacyAnchors:
  怎么开: 指标采集与压测开箱配方
chapters:
  - '04'
sources:
  - 'https://www2.eecs.berkeley.edu/Pubs/TechRpts/2008/Archive/EECS-2008-134.pdf'
  - >-
    https://public-download.obs.cn-east-2.myhuaweicloud.com/ascend/%E6%98%87%E8%85%BE950%20NPU%E6%9E%B6%E6%9E%84%E7%99%BD%E7%9A%AE%E4%B9%A6.pdf
  - 'vllm@ced6857a:docs/benchmarking/cli.md#L123-L161'
  - 'vllm@ced6857a:docs/design/metrics.md#L48-L81'
  - 'vllm-ascend@c09d3e20:docs/source/developer_guide/performance_and_debug/performance_benchmark.md#L113-L203'
  - 'vllm@ced6857a:vllm/v1/metrics/stats.py#L455-L585'
  - 'vllm@ced6857a:vllm/v1/metrics/loggers.py#L139-L161'
  - 'vllm@ced6857a:vllm/v1/metrics/loggers.py#L1110-L1180'
  - 'vllm@ced6857a:vllm/v1/metrics/buckets.py#L14-L115'
  - 'vllm@ced6857a:vllm/v1/metrics/perf.py#L92-L148'
  - 'vllm@ced6857a:vllm/config/vllm.py#L446-L452'
  - 'vllm@ced6857a:vllm/model_executor/models/qwen3.py#L65-L135'
  - 'vllm@ced6857a:vllm/model_executor/models/qwen3_moe.py#L167-L213'
  - 'vllm-ascend@c09d3e20:vllm_ascend/quantization/methods/w8a8/w8a8_dynamic.py#L60-L95'
  - 'vllm-ascend@c09d3e20:vllm_ascend/platform.py#L232-L244'
  - 'raw:sha256-98d6d73e95b70ca222595dae1ec4a72589432e386f6e09b0ac90a1dc34696aef.md#L260-L292'
verified:
  - releases/v0.30.0
evidence: C
relations:
  - to: request-journey
    kind: builds-on
    note: 对齐请求从 API Server 进门到 SSE 流式回传的服务端 TTFT 与客户端 TTFB / TTFC 观测口径
  - to: prefill
    kind: builds-on
    note: Prefill 一次并行算完提示词、Decode 每步只进一个新词，两阶段行数差异直接决定了它们在 Roofline 上的落点
  - to: kv-cache
    kind: builds-on
    note: KV cache 免去了历史位置重复乘加，但在长上下文 Decode 中也会变成无法跨请求摊薄的显存带宽大户
  - to: matmul-and-weights
    kind: builds-on
    note: 沿线性投影矩阵乘法的行列形状统计乘加次数与读写字节数
  - to: hf-model-anatomy
    kind: builds-on
    note: 复用 Qwen3-8B 与 Qwen3-30B-A3B 的总参数、激活参数与每 token KV 静态账单
contradicts: []
updated: '2026-12-07'
---

**衡量推理服务快慢，先看首字时延、吐字间隔与系统吞吐三项请求级指标，而不能只看 NPU 忙碌百分比。要进一步判断一步计算究竟卡在“算得慢”还是“搬得慢”，还要算出每搬运一字节数据能做多少次乘加运算（算术强度），放到硬件的 Roofline 屋顶折线下定位瓶颈。**

在第三章走完 [Prefill 与 Decode](prefill.md)、[KV Cache](kv-cache.md) 与 [Chunked Prefill](chunked-prefill.md) 后，我们已经看到：处理提示词和逐词生成执行的是同一套权重，脾气却截然相反。迈入昇腾硬件与量化章节之前，本页先立起衡量推理快慢的标尺与物理上限模型，回答三个核心工程问题：

- 压测报告里的 `TTFT`、`TPOT`、`ITL` 与 `tokens/s` 各在量哪一段？
- 为什么单请求 Decode 连芯片 1% 的算力都发挥不出来？
- 拼批（Batching）和 `W8A8`（权重与激活均量化为 8 位）量化又是怎样把工作点往屋顶上推的？

先把“带宽墙 vs 算力墙”想成磨坊进料——**细吸管逐粒滴粮让大石磨半空转 vs 宽漏斗满载供料把双层齿轮啮合推满**：

```wiki-diagram
file: roofline-plate-millstone-straw-hopper
```

## 推理性能三角：TTFT、TPOT / ITL 与系统吞吐为什么互相拉扯

线上推理服务同时面对两类诉求：坐在屏幕前的用户关心“等多久出第一个字、后面吐字卡不卡”，平台方则关心“一张昇腾卡一秒总共能产出多少个词”（以及在满足时延目标前提下的有效达标吞吐 **Goodput**）。在 `v0.30.0` 主基线中，推理引擎与压测工具围绕一条请求的生命周期定义了四项时延指标与两类系统吞吐：

```wiki-diagram
file: roofline-triangle-and-timeline
```

顺着上图上半部分的请求生命线，可以把服务端统计（`vllm/v1/metrics/stats.py`）与压测客户端（`vllm bench serve`）的口径逐项对齐。**务必区分服务端与客户端边界**：推理服务端 `TTFT` 从请求进入引擎前端（`arrival_time`）算到第 1 个输出词生成完毕，早于网络回传与页面渲染，**不能与客户端收到 HTTP 首个响应头的 `TTFB`（首字节时延）或屏幕上冒出首个可见字符的 `TTFC / TTFVT` 混为一谈**（完整四把首响尺子对照见[敲下回车之后](request-journey.md#第一程敲下回车到首字上屏ttfb--ttft--ttfc--ttfa-各量哪一段)，跨工具压测口径见[性能测量基准](inference-benchmarking.md)）：

| 指标名称 | 统计起点与终点 | 公式或采样粒度 | 线上体感与工程含义 |
| --- | --- | --- | --- |
| **TTFT**（Time To First Token，首字时延） | 请求到达引擎（`arrival_time`）→ 第 1 个输出词生成完毕 | 单请求记 1 次：$\text{TTFT} = t_{\text{first}} - t_{\text{arrival}}$ | 推理侧“首字等待”，等于**队列排队时间 + Prefill 前向耗时**（第 1 个输出词由 Prefill 末位直接选出）；客户端压测另含内网收发与流式拆包 |
| **ITL**（Inter-Token Latency，流式包间隔） | 相邻两次流式输出（streamed output）就绪时刻之差 | 每次 Decode 流式产出记 1 次：$\text{ITL}_i = t_i - t_{i-1}$ | 阅读时的“逐次停顿感”；若有长提示词插队抢占，对应那一步的 `ITL` 会出现尖刺 |
| **TPOT**（Time Per Output Token，每输出词均摊耗时） | 第 1 个输出词 → 最后 1 个输出词（即整段 Decode 耗时）按剩余词数均摊 | 单请求结束时记 1 次：$\text{TPOT} = \frac{T_{\text{e2e}} - \text{TTFT}}{N_{\text{out}} - 1}$（$N_{\text{out}} > 1$） | 衡量整条请求在生成阶段的平均单字速度；分母减 `1` 是因为首词耗时已计入 `TTFT` |
| **E2E Latency**（端到端总延迟） | 请求到达引擎 → 最后一个输出词完成返回 | $T_{\text{e2e}} = \text{TTFT} + (N_{\text{out}} - 1) \times \text{TPOT}$ | 整条请求在推理侧从进门到收尾的总挂钟时间 |
| **Token Throughput**（系统吞吐，`tokens/s`） | 观测时间窗 $\Delta t$ 内全实例处理的输入词或生成词总数除以 $\Delta t$ | 输入吞吐 `prompt tok/s` 与生成吞吐 `output tok/s` | 单机/整群的产能效率；注意引擎日志里的输入吞吐只统计本地实际计算的 `computed` 词数（扣除前缀缓存命中），而监控采集系统 **Prometheus** 的 `vllm:prompt_tokens` 累加含命中的总词数 `total` |

这里最容易混淆的一对概念是 **`ITL` 与 `TPOT`**。在普通自回归解码（每次流式返回恰好吐出 1 个词）时，同一条请求的平均 `ITL` 与 `TPOT` 基本重合；但开启投机解码（如 **MTP**，即多 Token 预测草稿层一次验证通过多个草稿词）后，单次流式输出会打包返回多个词，两者就会拉开差距。

套用上游文档的基准算例算一遍：设首词耗时 `TTFT = 100 ms`，随后经历两次各 `40 ms` 的引擎步（端到端共 `180 ms`），第一步吐 `1` 个词、第二步一次吐 `3` 个词，共生成 $N_{\text{out}} = 5$ 个词：

- **`ITL`** 只记录两次返回之间的等待间隔，均值为 **`40 ms`**；
- **`TPOT`** 把首词之后的 `80 ms` 摊薄到后续 `4` 个词上，算出 **`(180 - 100) / (5 - 1) = 20 ms/token`**。

> **看板对账边界（单输出词请求）**：对于只生成 1 个词（$N_{\text{out}} \le 1$）的请求，服务端直方图 `vllm:request_time_per_output_token_seconds` 会记一笔 `0.0`，而客户端 `vllm bench serve` 会将其剔除出 `TPOT` 统计。双端看板对账前，必须先统一过滤口径。

把 **TTFT（首字响应）**、**TPOT / ITL（吐字流畅度）** 与 **Throughput（系统总吞吐）** 摆在一起，就构成了上图下半部分的**推理性能三角**——串联三角三个顶点的核心旋钮是单步并发批大小 $B$（以及单步 token 预算 `max-num-batched-tokens`）：

$$\text{Throughput}_{\text{gen}}(B) \approx \frac{B}{T_{\text{step}}(B)}$$

- **当并发批大小 $B$ 很小时**：把 $B$ 从 `1` 调大到 `8` 或 `16`，同一份权重从显存读入一次就能同时服务 $B$ 条请求。单步耗时 $T_{\text{step}}(B)$ 只微弱上涨（小幅牺牲 `TPOT`），分子 $B$ 却翻了十几倍，生成吞吐近乎线性飙升。
- **当并发批大小 $B$ 跨过硬件拐点继续堆高时**：计算单元已被填满，$T_{\text{step}}(B)$ 随 $B$ 同步拉长，吞吐曲线触顶拉平。再塞入更多并发或超大 Prefill 分块，不仅换不来吞吐，还会拉爆 `TTFT` 与 `TPOT`。
- **`--performance-mode` 的两端预设**：`interactivity` 在 `1..32` 小批量区间加密录制计算图，优先压低单步延迟；`throughput` 默认将 `max_num_batched_tokens` 与 `max_num_seqs` 双双翻倍，优先喂饱高并发吞吐。

## 算术强度与 Roofline 屋顶：一条折线分清带宽墙与算力墙

为什么小批量加批几乎不涨单步耗时，大批量却会撞墙？答案藏在昇腾 NPU 两项物理能力的比值里：矩阵计算核心（[AI Core](ai-core.md) 内的 **Cube** 单元）每秒最多做 $\pi_{\text{peak}}$ 次乘加运算，而高带宽显存（**HBM**）每秒最多向片上搬运 $\beta_{\text{HBM}}$ 字节数据。

定义一段计算的**算术强度**（Arithmetic Intensity，亦称计算强度）$I$ 为总浮点运算次数与显存读写字节数之比。**Roofline 模型**据此给出目标硬件的理论最高有效算力 $P_{\max}(I)$ 与**脊点**（Ridge Point，即算术强度拐点）$I_{\text{ridge}}$：

$$I = \frac{\text{FLOPs}}{\text{Bytes}}, \qquad P_{\max}(I) = \min\!\bigl(\pi_{\text{peak}},\; I \times \beta_{\text{HBM}}\bigr), \qquad I_{\text{ridge}} = \frac{\pi_{\text{peak}}}{\beta_{\text{HBM}}}$$

- **左侧斜坡（$I < I_{\text{ridge}}$，带宽墙 / Memory-Bound）**：每搬 1 字节数据能做的运算太少，$I \times \beta_{\text{HBM}} < \pi_{\text{peak}}$。Cube 算完手头这批数就得空等 HBM 送下一批权重，耗时下界由 $\text{Bytes} / \beta_{\text{HBM}}$ 决定，单堆算力峰值无效。
- **右侧平顶（$I > I_{\text{ridge}}$，算力墙 / Compute-Bound）**：每搬 1 字节能在片上反复参与大量乘加，$I \times \beta_{\text{HBM}} > \pi_{\text{peak}}$。显存搬运被计算时间掩盖，耗时下界转为 $\text{FLOPs} / \pi_{\text{peak}}$，单加带宽收益有限。

用标准标尺模型 `Qwen3-8B`（[目录与配置拆解](hf-model-anatomy.md)）里一块典型线性投影 `q_proj` 算一笔明账：输入激活 $X$ 形状为 $[M, K]$，权重 $W$ 为 $[K, N]$，输出 $Y = XW$ 为 $[M, N]$，其中 $M$ 为本步一起计算的词元行数，$K = 4096$，$N = 32 \times 128 = 4096$。

按一次乘加记 `2` 次浮点运算，总运算量为 $\text{FLOPs} = 2MNK$。在理想缓存复用假设下（从 HBM 各读写一次 $X, W, Y$，**BF16** 即 16 位脑浮点每元素 `2` 字节），总显存流量为 $\text{Bytes}_{\text{BF16}} = 2(MK + KN + MN)$，算术强度化简为：

$$I_{\text{BF16}}(M) = \frac{2MNK}{2(MK + KN + MN)} = \frac{1}{\frac{1}{M} + \frac{1}{N} + \frac{1}{K}}$$

当隐藏维 $K, N = 4096$ 远大于小批量行数 $M$ 时，$\frac{1}{K}$ 与 $\frac{1}{N}$ 都只有 $\frac{1}{4096}$，分母由 $\frac{1}{M}$ 主导。因此，**小批量线性层的算术强度近似等于本步打包的词元行数 $M$**。把四种场景并排对比如下：

```wiki-diagram
file: roofline-matmul-intensity
```

将 $K = N = 4096$ 代入精确公式：权重矩阵共 $4096 \times 4096 = 16,777,216$ 个参数，BF16 下重 `32.00 MiB`。`W8A8` 动态量化把权重与输入激活压至每元素 `1` 字节、输出仍按 `2` 字节 BF16 计（忽略千分位级缩放系数字节），四档典型工况对账如下：

| 推理工况与精度 | 矩阵乘形状 $[M, K] \times [K, N]$ | 乘加运算量 $\text{FLOPs}$ | 理想 HBM 总流量 $\text{Bytes}$ | 算术强度 $I$ | 在常见硬件上的瓶颈归属 |
| --- | --- | --- | --- | --- | --- |
| **单请求 Decode（BF16）** | $[1, 4096] \times [4096, 4096]$ | `33.55 MFLOPs` | `32.02 MiB`（权重占 `99.95%`） | **`1.00 FLOP/B`** | 深度受限于 **HBM 带宽斜坡** |
| **单请求 Decode（W8A8）** | $[1, 4096] \times [4096, 4096]$ | `33.55 MOPs` | `16.01 MiB`（权重压半至 `16 MiB`） | **`2.00 OP/B`** | 仍处带宽斜坡，但权重搬运减半、强度**右移翻倍** |
| **小批 Decode（BF16，$M=16$）** | $[16, 4096] \times [4096, 4096]$ | `536.87 MFLOPs` | `32.25 MiB`（16 行共享 1 次权重） | **`15.88 FLOP/B`** | 沿带宽斜坡向上爬升，吞吐随 $M$ 近线性放大 |
| **Prefill / 大批（BF16，$M=512$）** | $[512, 4096] \times [4096, 4096]$ | `17.18 GFLOPs` | `40.00 MiB`（权重 `32M` + 激活读写 `8M`） | **`409.60 FLOP/B`** | 越过脊点，登上 **Cube 算力平顶** |

把这四个工况点画到对数坐标的 Roofline 屋顶图上，再对照右栏昇腾 `910B3` 真机在 `M=2048, K=N=4096` 大批算力墙区间的实测算子耗时，就能一眼看清“理论屋顶”与“真机实测提速”之间的落差。左上折线采用 $\pi_{\text{peak}} = 320\text{ TFLOP/s}$、$\beta_{\text{HBM}} = 1.6\text{ TB/s}$、脊点 $I_{\text{ridge}} = 200\text{ FLOP/B}$ 的**教学示意标尺**；Atlas A2 / 910B 不同子型号实机标称值须按具体机型手册核对，不能混用单一数字：

```wiki-diagram
file: roofline-ceiling-and-shift
```

对照上图中的四个落点、右上 `910B3` 实测微基准与官方硬件规格，可以得出四条直接指导调优的硬结论：

1. **单请求 Decode 极度“饥饿”，Prefill 天然吃满算力**：当 $M = 1$（BF16）时，$I \approx 1.00\text{ FLOP/B}$，远低于 `120–270 FLOP/B` 量级的硬件脊点。在 `1.6 TB/s` 示意带宽下，最高只能跑出 `1.6 TFLOP/s` 有效算力，不足 `320 TFLOP/s` 屋顶的 **`0.5%`**。反过来，处理一条 `512` 词提示词的 Prefill 时，搬一次 `32 MiB` 权重即可一口气算完 `512` 行，强度跃升至 `409.6 FLOP/B`，稳稳停在水平算力屋顶上。
2. **`W8A8` 量化带来双重增益，但要守住卡型前提**：对小批量 Decode 启用昇腾 **ModelSlim**（昇腾模型压缩与量化工具）`W8A8` 量化（[量化选路](quantization.md)），先把权重字节从 `2 B` 砍到 `1 B`，让同批行数 $M$ 下的算术强度**右移约 2 倍**、省掉一半 HBM 搬运时间；同时低比特 INT8 / **FP8**（8 位浮点）Cube 指令把屋顶抬高约一倍（图中紫色虚线屋顶），兼顾大批 Prefill 上限。但须注意卡型边界：原生分块 FP8 权重只在昇腾 `950` 上转为 `1 B` 的 **MXFP8**（微缩放 8 位块浮点，见[低精度格式](low-precision-formats.md)），在 `Atlas A2 / A3` 上加载后会被反量化回 `2 B` 的 BF16，此时没有右移省带宽效果。
3. **高带宽硬件左移脊点，直接抬高 Decode 斜坡**：查核已公开的[昇腾 950 架构白皮书](ascend-950-architecture.md#pr-与-dt-的规格怎样读才不串成一款产品)（以高配档仅 Cube BF16 峰值对照，不可跨档混配），`950PR`（`432 TFLOPS` ÷ `1.6 TB/s`）的矩阵乘脊点为 **`270 FLOP/B`**。推理强化型的 `950DT`（`486 TFLOPS` ÷ `4.0 TB/s`）凭借 `4 TB/s` 超高内存带宽，把脊点**左移至 `121.5 FLOP/B`**——只需一百多行有效批规模就能喂饱 Cube 屋顶，小批量 Decode 斜坡也整体抬高了 `2.5` 倍。
4. **真机微基准实证：未融合量化算子的额外搬运会吃掉大半屋顶增益**：在单卡 `Ascend 910B3` 上对 `M = 2048, K = N = 4096`（典型 Prefill 算力墙形状）采集 3 步活跃算子耗时，可以看到纯矩阵乘与整段链路之间的显著衰减：

| 精度路径与算子链路（`910B3`，`M=2048, K=N=4096`） | 关键算子实测均值（3 步活跃采样） | 硬件核心占用特征 | 相对 BF16 提速口径 |
| --- | --- | --- | --- |
| **BF16 基准链路**（AddRmsNorm + `MatMulV3`） | `63.58 µs`（`63.04~64.00 µs`）+ `256.61 µs`（`256.12~257.10 µs`）= **`320.19 µs`** | `AI_VECTOR_CORE / 40`（`aiv_vec_ratio 74.3%~75.2%`）；`AI_CORE / 20`（`cube_utilization 96.82%~97.01%`） | 基准 `1.000×` |
| **W8A8 动态链路**（AddRmsNorm + DynamicQuant + `QuantBatchMatmulV3`） | `65.04 µs`（`64.74~65.26 µs`）+ `31.79 µs`（`31.28~32.80 µs`）+ `195.61 µs`（`193.56~197.34 µs`）= **`292.45 µs`** | `QuantBatchMatmulV3` 走 `MIX_AIC / 20+20`（`cube_utilization 91.17%~92.85%`）；DynamicQuant 走 `AI_VECTOR_CORE / 40` | 纯矩阵乘 **`1.312×`** → 含 DynamicQuant **`1.128×`** → 含 AddRmsNorm 整段 **`1.095×`** |

单看矩阵乘，`QuantBatchMatmulV3` 相比 `MatMulV3` 省下 `61.00 µs`（`1.312×`）；但独立下发的 DynamicQuant 多出一次激活张量的 HBM 读写往返，单步就花掉 `31.79 µs`，把有效增益腰斩到 `1.128×`，连同前置 AddRmsNorm 一起算整段只剩 `1.095×`。这正印证了 Roofline 落地的一条铁律：**在算力墙附近抬高矩阵乘屋顶时，必须把前置归一化与动态量化融进同一片上流水，避免额外搬运把算术强度拖回斜坡**。

> **口径边界声明**：上述 `910B3` 数据为单卡单层算子链微基准实测；**端到端推理服务在 `910B3` 上的整机 MFU、MBU 与实测显存带宽利用率本站暂无真机实测记录**。前文 `320 TFLOP/s ÷ 1.6 TB/s = 200 FLOP/B` 为教学示意标尺，`950PR`（`270 FLOP/B`）与 `950DT`（`121.5 FLOP/B`）脊点为官方架构白皮书静态规格推导。

## 从单算子放到整座模型：长上下文 KV Cache、稀疏 MoE 与立项初筛

真实模型的一步前向不仅有线性层矩阵乘，还受主机 CPU 算子下发间隔、逐位置读取历史上下文的注意力计算、跨卡通信与稀疏专家分发共同制约（详细硬件映射与下发取证见[硬件体系](hardware-devices.md)、[昇腾算子下发流水与运行时调优](ascend-runtime-and-tuning.md#为什么推理时延常卡在-host-cpu-下发空泡而非-ai-core-计算)及[性能分析](inference-performance-analysis.md)）。把单算子结论外推到整座 `Qwen3-8B`（稠密 **GQA**，即分组查询注意力）与 `Qwen3-30B-A3B`（稀疏 **MoE**，混合专家架构）时，必须额外算清下图中的两道边界：

```wiki-diagram
file: roofline-fig-kv-and-moe-dilution
```

- **边界一：拼批能摊薄线性层权重，却摊薄不了非共享的长上下文 KV cache**。`Qwen3-8B` 全模型 BF16 权重占 `15.26 GiB`，每个 token 的全层 BF16 KV cache 占 `144.0 KiB`（推导见 [HF 模型目录解剖](hf-model-anatomy.md#逐个读懂-configjson用-qwen3-8b-与-qwen3-30b-a3b-算清架构与显存)）。短上下文并发 $B = 16$ 时，16 条请求共享一份 `15.26 GiB` 权重。若它们各自带着互不重合的 `32,768` 词历史，单步 Decode 光读 KV cache 就要搬运 $16 \times 32,768 \times 144\text{ KiB} = \mathbf{72.0\text{ GiB}}$，接近模型权重的 **5 倍**。更关键的是，独立 KV 只服务所属那 1 条请求：在 `4:1` GQA 下，每读一对 BF16 K/V 元素（`4 B`）仅供 4 个查询头各做一次乘加，注意力强度锁死在 $I_{\text{attn}} \approx \frac{4 \times (2 + 2)\text{ FLOP}}{(2 + 2)\text{ B}} = \mathbf{4\text{ FLOP/B}}$ 左右，不随 $B$ 增长。长文 Decode 想破带宽墙，只能靠 [KV cache C8 量化](kv-cache-quantization.md)（把历史缓存压至 8 位整数）、[前缀缓存复用](prefix-caching.md)或 **MLA**（多头潜注意力，见 [MLA 潜向量压缩](mla.md)）。
- **边界二：稀疏 MoE 的单步有效行数被专家路由稀释**。`Qwen3-30B-A3B` 总参数 `30.53B`（BF16 常驻 `56.87 GiB`），单 token 仅激活 `128` 个路由专家中的 `8` 个（激活参数 `3.35B`）。单请求 $B = 1$ 时只读 8 个选中专家。但在**路由近似均匀打散的典型解码批**下（排除全部请求集中命中同一组 8 个专家的极端退化情形），并发升到 $B = 32$ 会产生 `32 × 8 = 256` 次指派；按独立均匀近似会点亮约 $128 \times (1 - (120/128)^{32}) \approx \mathbf{112}$ 个专家，迫使搬运 `56.87 GiB` 中的绝大部分权重。摊到每个被激活专家的有效行数平均仅约 $256 / 112 \approx \mathbf{2.3}$ 行（按全部 128 个专家均摊为 `2` 行，局部算术强度仅约 **`2 FLOP/B`**）。因此大型 MoE 线上常采用 [PD 分离](pd-disaggregation.md)（预填充与解码拆池部署），在 Decode 侧用大 **DP + EP**（数据并行叠加专家并行）汇聚数百路并发，把单专家有效行数推回高强度区间。

结合权重静态显存、运行时预留（完整 7 级扣减见 [KV 显存划定](kv-cache-memory-profiling.md)）与上述算术强度规律，可在下方初筛台切换预设模型与昇腾拓扑对照容量与瓶颈落点：

```wiki-tool
tool: deploy-calculator
mode: minimal
title: 算术强度与立项容量初筛台
summary: 选择 Qwen3 预设与昇腾卡型，直观查看 Prefill / Decode 在 Roofline 上的落点与显存边界
```

## 常见误解

先用双对数示意 Roofline 把「等 HBM 忙碌」与「真算力吃满」在坐标上拉开，再逐条对照五组高频压测误区：

```wiki-diagram
file: roofline-five-myths
```

- **“监控显示 NPU 忙碌度 90% 就是算力跑满，忙碌度偏低就是卡本身太慢。”** 算子执行期间计算核心停在片上等待 HBM 送数，同样会被计入设备忙碌时长；要分辨真正在做乘加还是卡在搬运，应开启 `--enable-mfu-metrics`（MFU 即 Model FLOPs Utilization，模型算力利用率）对照每秒有效算力（`TF/s/device`）与估算带宽（`GB/s/device`）。反过来，若小批 Decode 时延偏高而 `AICore(%)` 长期偏低或呈锯齿抖动，算力与带宽往往都没吃满，应优先排查 **Host CPU 算子下发空泡等待**（设备在相邻小算子之间空等主机 Python / 昇腾底层运行时接口 **ACL** 提交，取证与调优见[算子下发流水与运行时调优](ascend-runtime-and-tuning.md#为什么推理时延常卡在-host-cpu-下发空泡而非-ai-core-计算)）或跨卡通信阻塞。
- **“只要显存够，无脑调大并发 Batch 总能继续提吞吐。”** 线性层越过脊点 $I_{\text{ridge}}$ 后已撞上算力屋顶，且非共享长上下文 KV cache 的注意力读取强度恒定在低位（`4:1` GQA 约 `4 FLOP/B`），盲目堆批只会让 `TTFT` 和 `TPOT` 急剧恶化。
- **“MoE 模型单词只激活 3.35B 参数，跑 32 并发就像稠密 3B 模型一样轻。”** 在路由近似均匀打散的典型批次下，32 路并发会覆盖绝大部分专家（独立均匀近似约 `112/128` 个），被激活专家平均仅分到约 `2.3` 行，整批却被迫搬运 `56.87 GiB` 中的绝大部分权重。
- **“面板里的 ITL 和 TPOT 是一回事，随便挑一个设告警就行。”** 投机解码单步返回多个词时，`ITL` 量的是两次流式包间隔，而 `TPOT` 按总生成词数摊薄；且只生成 1 个词的请求在服务端 `vllm:request_time_per_output_token_seconds` 会记 `0.0`，与客户端排除口径不同。
- **“引擎日志打印的 Prompt 吞吐应该和 `/metrics` 里的提示词计数速率相等。”** 周期日志（`_track_iteration_stats`）只统计本地实际计算的 `computed` 提示词（扣除前缀缓存命中与外部 KV 传入），而 Prometheus 的 `vllm:prompt_tokens`（`counter_prompt_tokens`）累加包含缓存在内的全部提示词 `total`（例如 1,000 词提示词命中 800 词前缀缓存时，周期日志仅计本地实算的 200 词，Prometheus 计满 1,000 词，并非统计丢数）。

## 指标采集与压测开箱配方

在 `v0.30.0` 主基线上，按以下三步即可把 `Qwen3-8B` 的时延直方图与每设备算力/带宽估算指标跑通。先拉起在线服务并开启 `--enable-mfu-metrics`（显式留足显存余量，并按业务侧重在 `balanced` / `interactivity` / `throughput` 间选择性能模式）：

```bash
export VLLM_USE_MODELSCOPE=True
vllm serve Qwen/Qwen3-8B \
  --gpu-memory-utilization 0.85 \
  --enable-mfu-metrics \
  --performance-mode balanced
```

服务就绪后，用内置基准套件发起一轮可控输入/输出长度的在线压测，获取客户端视角的 `TTFT`、`TPOT`、`ITL` 与系统吞吐：

```bash
vllm bench serve \
  --backend vllm \
  --model Qwen/Qwen3-8B \
  --endpoint /v1/completions \
  --dataset-name random \
  --input-len 512 \
  --output-len 128 \
  --num-prompts 32
```

压测期间或结束后，直接抓取服务端 `/metrics` 的核心延迟直方图与每卡算力/读字节估算计数器，与客户端结果逐项对账：

```bash
curl -s http://127.0.0.1:8000/metrics | grep -E \
  '^vllm:((time_to_first_token_seconds|inter_token_latency_seconds|request_time_per_output_token_seconds|e2e_request_latency_seconds)_(count|sum)|estimated_(flops|read_bytes|write_bytes)_per_gpu_total)'
```

验收要点：确认 `estimated_flops_per_gpu_total` 与 `estimated_read_bytes_per_gpu_total` / `estimated_write_bytes_per_gpu_total` 随压测请求持续递增，并核对引擎周期日志中的 `TF/s/device`、`GB/s/device` 与实测算术强度比值是否与目标工况（短文 Decode 斜坡 vs 大批 Prefill 平顶）一致。

## 生产边界与防坑速查表

| 边界项 / 常见踩坑 | 触发条件与精确约束（`v0.30.0` 主基线） | 失败表现与工程处置 |
| --- | --- | --- |
| **服务端 `TTFT` vs 客户端 `TTFB / TTFC`** | 服务端 `vllm:time_to_first_token_seconds` 止于首词产出，早于反分词、服务端事件流（**SSE**）打包与网络回传 | 切勿把网关响应头 `TTFB` 当首词时延，双端对账先统一时钟与观测点（见[敲下回车之后](request-journey.md#第一程敲下回车到首字上屏ttfb--ttft--ttfc--ttfa-各量哪一段)） |
| **单输出词请求（$N_{\text{out}} = 1$）TPOT 对账漂移** | 服务端 `vllm:request_time_per_output_token_seconds` 记 `0.0`，压测客户端 `vllm bench serve` 将其剔除 | 做 P50/P99 对账或设置服务等级目标（**SLO**）告警前，统一过滤 $N_{\text{out}} \le 1$ 样本 |
| **昇腾在线默认批预算回落 `2048`** | 初始化前调用 `get_device_total_memory` 受守卫拦截，未显式配置时在线默认 `max_num_batched_tokens` 回落 `2048` | 高吞吐压测前显式设置 `--max-num-batched-tokens` 或使用 `--performance-mode throughput` |
| **原生分块 FP8 在 `Atlas A2/A3` 无省带宽收益** | 原生分块 FP8 权重在 `A2 / A3` 加载后反量化回 `2 B` BF16；仅昇腾 `950` 转 `1 B` `MXFP8` | 在 `A2 / A3` 上压低 Decode 权重搬运须采用昇腾 ModelSlim `W8A8`（INT8）配方 |
| **W8A8 未融合量化吃掉大批屋顶收益** | `910B3` `M=2048, K=N=4096` 实测独立 DynamicQuant 耗时 `31.79 µs`，把纯矩阵乘 `1.312×` 提速拉低至 `1.128×`（含 AddRmsNorm 整段仅 `1.095×`） | 启用归一化 + 量化融合算子消除激活二次 HBM 读写；勿把低比特理论峰值直接当整层端到端提速 |
| **长上下文独立 KV 与稀疏 MoE 强度稀释** | `4:1` GQA 非共享 KV 读取强度锁死约 `4 FLOP/B`；`30B-A3B` 32 并发下每专家仅约 `2.3` 行 | 长文 Decode 靠 `C8` 量化 / 前缀复用 / MLA 降读；大 MoE 靠 `PD` 分离加 Decode 侧大 `DP + EP` 聚批 |
| **只看 `AICore(%)` 误判算力打满** | 等 HBM 送数与小算子 Host 下发空泡都会扭曲忙碌度读数 | 开启 `--enable-mfu-metrics` 对照 `TF/s/device` 与 `GB/s/device`，结合 trace 区分带宽墙与 Host 空泡 |

## 对照源码

### 源码位置

- **四版本演进对账**：`v0.30.0`、`v0.32.0rc`、`v0.34.0` 与 `main` 四个窗口内的时延直方图名、`buckets.py` 自定义分桶覆写 `overrides`、`vllm:prompt_tokens_cached_by_source` 与 `PerfStats` 演进详见**上方版本切片**。
- **Roofline 模型、硬件规格与 `910B3` 真机微基准**：UC Berkeley Roofline 原始报告定义算术强度与双屋顶上界 [S1]；昇腾 `950PR`（`432 TFLOPS` / `1.6 TB/s`）与 `950DT`（`486 TFLOPS` / `4 TB/s`）仅 Cube BF16 峰值及显存带宽见官方白皮书 [S2]；单卡 `Ascend 910B3` `M=2048, K=N=4096` 的 AddRmsNorm / `MatMulV3` vs DynamicQuant / `QuantBatchMatmulV3` 实测耗时与三层提速衰减见真机 Profiler 快照 [M16]。
- **指标口径与官方压测指南**：`vllm bench serve` 对 `TTFT` / `ITL` / `TPOT` 定义及投机多词打包算例（`40 ms` vs `20 ms/token`）[S3]；单输出词请求记录 `0` 及双端差异说明 [S4]；昇腾 `v0.30.0` `Qwen/Qwen3-8B` 基准测试流程 [S5]。
- **V1 引擎统计、分桶与性能模式（`v0.30.0`）**：`IterationStats` 计算首字时延、流式间隔与扣除首词的 `TPOT` [C6]；`LoggingStatLogger` 仅计本地实算 `computed` [C7]，`PrometheusStatLogger` 累加全量计数器与延迟直方图 [C8]；集中式分桶表 `buckets.py` [C9]、`PerfStats` 估算每卡 FLOPs 与读写字节 [C10]、`--performance-mode` 控制小批录图与吞吐翻倍预算 [C11]，以及昇腾初始化前总显存查询守卫 [C15]。
- **模型结构参数与推导边界**：`Qwen3-8B` 线性层（`4096 × 4096`）[C12]、`Qwen3-30B-A3B` 稀疏专家块（`128` 选 `8`）[C13] 与昇腾 `W8A8` 动态量化 1 字节权重存储 [C14]；算术强度 $I(M)$、GQA 约 `4 FLOP/B`、`72.0 GiB` 长文 KV 读取与 MoE 每专家约 `2.3` 行均由张量形状严格推导 [D]；理想单次 HBM 读写及 `320 TFLOP/s ÷ 1.6 TB/s = 200 FLOP/B` 主图折线为教学示意标尺 [A]；非共享 KV 无法随并发 $B$ 摊薄、跨档规格不可混配与端到端 910B3 MFU/MBU 暂无真机记录为工程归纳与实测边界 [I]。
