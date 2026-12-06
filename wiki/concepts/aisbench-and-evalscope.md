---
id: aisbench-and-evalscope
title: AISBench 与 EvalScope 实战：压测模式、指标口径对齐与精度基线评测
type: concept
origin: direct
legacyAnchors:
  常见误解: 生产边界与防坑速查表
summary: >-
  在昇腾 vLLM Ascend（v0.30.0 基线）上用 AISBench、EvalScope 与 vllm bench serve 做性能压测和精度评测的实战指南：讲清闭环固定并发与开环到达率模式下的协调遗漏陷阱，严格对齐 TTFB、推理引擎 TTFT、压测客户端 TTFT、TTFC/TTFVT 与 TTFA 以及 TPOT/ITL 口径，并给出预热去污染与四类精度掉点排查清单。
aliases:
  - AISBench
  - EvalScope
  - ais_bench
  - evalscope eval
  - evalscope perf
  - evalscope[perf]
  - 并发模式与到达率模式
  - TTFT TPOT ITL 口径对齐
  - TTFB TTFT TTFC TTFA 对齐
  - 数据集精度基线
  - Coordinated Omission
  - 协调遗漏
chapters:
  - '08'
order: 4
sources:
  - 'vllm-ascend@c09d3e20:docs/source/developer_guide/evaluation/using_ais_bench.md#L1-L245'
  - 'vllm-ascend@c09d3e20:docs/source/developer_guide/evaluation/using_evalscope.md#L1-L120'
  - 'vllm-ascend@c09d3e20:docs/source/developer_guide/performance_and_debug/performance_benchmark.md#L70-L230'
  - 'vllm@ced6857a:vllm/benchmarks/serve.py#L403-L466'
  - 'vllm@ced6857a:vllm/benchmarks/serve.py#L568-L640'
  - 'vllm@ced6857a:vllm/benchmarks/lib/endpoint_request_func.py#L402-L434'
  - 'vllm@ced6857a:vllm/v1/metrics/stats.py#L438-L475'
  - 'vllm@ced6857a:vllm/v1/metrics/stats.py#L540-L580'
  - 'vllm@ced6857a:vllm/v1/metrics/loggers.py#L811-L839'
  - 'vllm@ced6857a:vllm/v1/metrics/loggers.py#L1133-L1175'
verified:
  - releases/v0.30.0
evidence: C
relations:
  - to: request-journey
    kind: builds-on
    note: 严格对齐在线请求旅程中的 TTFB、推理引擎 TTFT、压测客户端 TTFT、TTFC/TTFVT 与 TTFA 五层首响边界
  - to: inference-benchmarking
    kind: builds-on
    note: 承接吞吐、尾延迟、Goodput 与协调遗漏的一般测量原则，落地到昇腾常用工具实操
  - to: inference-capacity-and-reliability
    kind: builds-on
    note: 结合 Prometheus /metrics 指标与运行点曲线，把工具压测结果换算成线上并发容量
  - to: prefix-caching
    kind: builds-on
    note: 压测重复提示词时自动前缀缓存会虚高吞吐，理解块级前缀复用机制可避免测试污染
  - to: core-cli-params
    kind: builds-on
    note: 评测长思维链数据集时需联动调大 --max-model-len 与批预算，避免答案被截断
contradicts: []
updated: '2026-12-03'
---

**把模型在昇腾 NPU 上用 `vllm serve` 拉起来、跑通第一条 `curl` 对话，只算过了“能跑”的门槛；真正敢切线上流量前，团队必须答清两道验收考题：“这组部署能扛住多大流量、延迟达不达标？”和“换成量化权重或升级 `v0.30.0` 后，模型答题有没有变笨？”**

前两篇已经把测量尺子（[推理测量](inference-benchmarking.md)）和容量换算方法（[容量与恢复](inference-capacity-and-reliability.md)）讲透，这一页直接落到昇腾生态最常用的三把工具——**AISBench**（昇腾官方主推的精度与性能评测套件）、**EvalScope**（ModelScope 轻量一体化评测压测工具）和上游自带的 **`vllm bench serve`**。

但实战里最让人抓狂的，往往不是工具跑不起来，而是**测同一台机器，两份报告却打得不可开交**：压测端报出来的“首字延迟”比服务监控高出一截；测试环境里 **P99**（99% 的请求不超过的尾部延迟）漂亮得像教科书，一上生产高峰就瞬间排长队；同一份 `Qwen3-8B` 权重，换个脚本跑 **`GSM8K`**（小学数学应用题推理评测集），分数直接掉了一大截。下面按工具分工、发压模式、双端指标对齐与精度防错四步，把这些坑逐一拆开。

## AISBench、EvalScope 与 `vllm bench serve` 怎么分工？

三套工具本质上干的是同一件事：像真实业务网关一样，通过标准 HTTP OpenAI 兼容接口（`/v1/completions` 或 `/v1/chat/completions`）向正在运行的 `vllm serve` 发请求，再把返回结果拿去算速度或批改得分。它们不是谁替代谁的关系，而是按场景分工：

| 工具 | 核心定位 | 典型命令入口 | 最适合什么时候用 |
|---|---|---|---|
| **AISBench** | 昇腾官方主推的精度 + 性能一体化套件 | `ais_bench --models vllm_api_general_chat --datasets ... --mode all` | 正式验收与发版回归：内置昇腾常用七大评测集配置（`C-Eval`、`MMLU`、`GPQA`、`MATH-500`、`LiveCodeBench`、`AIME 2024`、`GSM8K`），原生带思维链剥离后处理器（`extract_non_reasoning_content`）、逐题落盘（`--dump-eval-details`）以及性能汇总模式（`--summarizer default_perf --mode perf`） |
| **EvalScope** | 轻量上手的精度评测（`eval`）与并发压测（`perf`） | `evalscope eval --eval-type server ...` / `evalscope perf --parallel ... --stream` | 开发期快速摸底与冒烟：`pip install evalscope[perf]` 即装即用，一行命令就能拉起 `--datasets gsm8k --limit 10` 连通校验，或 `--dataset openqa --parallel 5 --number 20` 试跑流式压测 |
| **`vllm bench serve`** | vLLM 上游内置的服务压测脚本 | `vllm bench serve --backend openai-chat --request-rate ...` | 线上容量拐点与 **SLO**（服务等级目标）达标测试：与引擎源码同仓演进，精细控制泊松/伽马开环到达率（`--request-rate` + `--burstiness`）、随机/多模态/前缀重复合成负载，以及原生达标有效吞吐 **Goodput**（单位时间内既成功完成又满足全部延迟红线的请求数）统计 |

简单记一句选型口诀：**开发调参随手摸底用 `EvalScope`，测线上真实流量到达率与达标吞吐用 `vllm bench serve`，昇腾全量精度基线与正式验收报告用 `AISBench`**。

## 并发模式 vs 到达率模式：为什么测完吞吐还要测到达率？

压测工具往服务端送请求，表面上都是在“加压”，其实背后藏着两种截然不同的发包节奏。打个生活里的比方：想象一家拉面馆，**第一种发包法**是店门口站着个迎宾员，规定店里最多同时坐 `16` 桌，只要后厨还没端出面，迎宾员就拦着新客人不让进——不管厨房卡顿多久，店里永远秩序井然；**第二种发包法**是到了午高峰，外面每分钟照常涌进来固定人流，偶尔还整车来旅游团，厨房稍微慢半拍，门口立刻排起长龙。

压测里的两种模式，和拉面馆一模一样：

1. **固定并发模式（Closed-loop，闭环压测）**：对应 AISBench 里配 `batch_size` 且 `request_rate = 0`、EvalScope 的 `--parallel N`、以及 `vllm bench serve --max-concurrency N`。客户端把同时在途的请求数死死按在 `N` 条，完成一条才补发下一条。它非常适合**摸清机器吃饱时的最大输出吞吐拐点**（例如观察每秒输出词元数随并发从 `1 → 4 → 16 → 64 → 128` 爬升到哪一档开始掉头）。但它有一个极容易骗人的盲区——**Coordinated Omission（协调遗漏）**：只要某一轮因为长提示词预填充或显存块紧张发生抢占而卡住，压测端自己就会“好心地停下来等旧请求返回”，无意中替服务端削掉了波峰，把真实线上本该排起的队列藏得干干净净，测出来的 P99 延迟自然好看得失真。
2. **到达率模式（Open-loop，开环压测）**：对应 `vllm bench serve --request-rate R --burstiness B`，或在 AISBench 里设置非零 `request_rate`。无论服务端快慢，客户端都按预定时间表以平均每秒 `R` 条的速率发单。在 `vllm/benchmarks/serve.py` 里，突发度参数 `burstiness` 控制请求间隔的疏密：`burstiness = 1.0` 按指数分布抽样标准泊松随机到达（若限定总时长或总条数，会在有限窗口内做重缩放）；`0 < burstiness < 1` 模拟扎堆涌入的流量尖刺；`burstiness > 1` 则越发趋近均匀等间隔。它专门用来**划出线上安全承载上限**：在给定业务 **SLO**（例如首字时延 `≤ 2 s`、单输出词平均耗时 `≤ 50 ms`）下，这台机器能稳稳接住多少 **QPS**（每秒请求到达数）和多少 **Goodput**（单位时间内既成功完成又全部达标的有效请求吞吐，完整口径见[推理测量](inference-benchmarking.md#吞吐提高了多少要先说清数了什么)）。

## 客户端指标 vs 服务端 `/metrics`：如何把 TTFT、TPOT 与 ITL 对齐？

两拨人拿着同一轮压测结果吵架，十有八九不是谁的脚本算错了，而是**大家嘴里都喊“首字延迟”，量尺的起点和终点却根本不是同一个地方**。

回顾[敲下回车之后](request-journey.md#第一程敲下回车到首字上屏ttfb--ttft--ttfc--ttfa-各量哪一段)与[推理测量](inference-benchmarking.md#先把一个请求的几种等待分开)统一钉死的业界五层首响边界：从发包到用户真正读到正式回答，时间是一层套一层加上去的：

| 业界指标层 | 起点 → 终点 | 真实覆盖的环节与极易混用的边界 |
|---|---|---|
| **`TTFB`**（首字节时延） | 客户端发出 HTTP → 收到首个 HTTP 响应头或首字节 | 在 **SSE**（Server-Sent Events，服务端逐段推送的流式事件）接口下，`API Server`（或代理转发）一返回 `200 text/event-stream` 响应头或保活注释就会停表；此时模型往往还在算预填充，**`TTFB` 快绝不代表已经产出首词** |
| **推理引擎 `TTFT`**（`vllm:time_to_first_token_seconds`） | `API Server` 收到请求开始渲染 → `OutputProcessor` 收到引擎首个输出并记账 | 推理引擎标准的 **TTFT（Time to First Token，首词元时延）**：覆盖模板分词、首次排队与 NPU 预填充出首词；**早于增量反分词、SSE 打包与网络回传**，不含外部网关/公网往返 |
| **压测客户端 `TTFT`**（`vllm bench serve` / `AISBench` / `EvalScope`） | 压测端发出请求 → 收到首个有效流式 SSE 片段 | 在推理引擎 `TTFT` 之上，叠加了内网/反向代理传输、前端增量反分词与首个 SSE 包回传；注意 `v0.30.0` 上游 Chat 压测端在收到首个非空 `choices` 片段时即停表（即使 `content` 为空只含角色），后续版本才收紧过滤空增量首包 |
| **`TTFC` / `TTFVT`**（首可见字符时延） | 用户敲下回车 → 屏幕渲染出第 1 个非空可见字符 | 在压测客户端 `TTFT` 之外，还要跳过仅写角色的空首包、等齐多字节 UTF-8 汉字，并叠加公网/业务网关往返与前端页面渲染耗时 |
| **`TTFA`**（首答案时延） | 用户敲下回车 → 屏幕出现第 1 个正式回答正文词 | 面向 `Qwen3`、`DeepSeek` 等思考模型：即便 `TTFT` 与 `TTFC` 很快停表并开始输出 `<think>...</think>` 思考过程，用户真正看到最终答案仍需等到思考结束后的 `TTFA` |

看清五层首响之后，再把压测客户端与服务端 Prometheus `/metrics`（指标字典详见[容量与恢复](inference-capacity-and-reliability.md)）的 **TTFT**、**TPOT**（Time Per Output Token，首字之后每个输出词的平均耗时）和 **ITL**（Inter-Token Latency，相邻两次输出的间隔）铺在同一条水平时间轴上，偏差出在哪一段一眼就能看穿：

```wiki-diagram
file: aisbench-fig-metrics-alignment
```

把图里客户端和服务端这两套公式并排写进一张表，日常对账直接按行查偏差来源：

| 指标 | 压测客户端口径（以 `vllm bench serve` 为例） | 服务端 Prometheus `/metrics` 口径 | 常见偏差从哪来 |
|---|---|---|---|
| **TTFT**（首词元时延） | 收到首个有效流式片段时刻减去 HTTP 发包时刻（`v0.30.0` OpenAI Chat 客户端在首个非空 `choices` 分片停表，即便该分片只含角色且 `content` 为空） | `vllm:time_to_first_token_seconds`：API 前端统计 `iteration_timestamp - arrival_time`，覆盖入队、预填充与引擎回传前端，**早于反分词和发包** | 客户端多出序列化、网络建连与加密传输（TCP/TLS）、反代转发、反分词与首包回传；若漏加 `--stream`（跑成非流式），客户端只能把整段 **E2E**（端到端总耗时）记作 TTFT |
| **TPOT**（单输出词均耗） | 对输出词数 $N_{\text{out}} > 1$ 的请求：$\text{TPOT} = \frac{\text{E2E} - \text{TTFT}}{N_{\text{out}} - 1}$ | `vllm:request_time_per_output_token_seconds`：请求完成后记 $\frac{\text{decode\_time}}{N_{\text{gen}} - 1} = \frac{\text{last\_token\_ts} - \text{first\_token\_ts}}{N_{\text{gen}} - 1}$（$N_{\text{gen}} \le 1$ 记 `0`，止于末次引擎出词事件，不含 SSE 回传） | 若流式响应把多个 token 打包进同一个分片，或服务端未返回 `usage` 导致客户端用本地分词器重算 $N_{\text{out}}$，分母会与引擎真实 `num_generation_tokens` 差出 1 到数个词 |
| **ITL**（相邻输出间隔） | 相邻两个有效 SSE 片段到达客户端的时间差列表 | `vllm:inter_token_latency_seconds`：首输出之后每次引擎向前端交付输出事件的间隔（投机解码或多步合并时，单次事件可能一次带出 $>1$ 个 token） | 网络抖动或反向代理开启了缓冲（例如 Nginx 未关闭 `proxy_buffering`）会把连续多个 token 攒成一包再吐给客户端，制造出“先长停顿再 `0 ms` 连发”的假毛刺 |

哪怕口径完全对齐了，**测前环境没隔离干净，同一份配置依然会测出截然不同的两份成绩**。上压测前务必守住三条冷热与缓存隔离红线：

1. **热态稳态先预热并丢弃首轮**：即便服务启动时已经做完图捕获和基础预热（见[NPUWorker 启动](npu-worker-lifecycle.md)），第一批真实业务请求仍可能触发 **ATB**（Ascend Transformer Boost，昇腾 Transformer 加速库）矩阵乘缓存写入、首轮动态形状分支或 TCP 长连接建连（底层运行时与编译缓存机理见[昇腾运行时与调优](ascend-runtime-and-tuning.md)）。正式采样前先打一轮小批量热身流量，把这轮数据直接丢弃。
2. **区分“复用磁盘编译缓存”与“纯冷态启动”**：如果宿主机磁盘或容器挂载目录里还留着上一次运行生成的图编译缓存，你测到的其实是“热盘重启”速度；需要评估纯冷启动时，必须清空缓存目录单独起测并单独标明。
3. **剔除前缀缓存与视觉特征缓存的“免费加速”**：只要服务端开着文本自动前缀缓存（[Prefix Caching](prefix-caching.md)）或多模态视觉编码缓存（[多模态特征缓存](multimodal-encoder-cache.md)），评测报告就必须写明测的是冷缓存还是命中态。测稳态算力吞吐时绝不能拿同一条提示词反复发压：文本路径可以给每条请求拼一段随机前缀绕开前缀缓存；但**多模态路径只改随机文本前缀没用**——视觉编码缓存按媒体内容哈希索引，必须更换不同图片或视频输入。做跨拓扑横向对比时，接口、输入长度分布与统计口径也必须严格一致：比如 [Ascend 910B3 真机实测基线](../sources/ascend-910b3-measured-baseline.md) 就明确拆开了单卡 `/v1/chat/completions`（提示词 `24 ~ 40` 词，中位数）与八卡 `/v1/completions`（提示词 `262` 词，均值）——两者可以对照稳态 `TPOT`，但受输入长度直接支配的 `TTFT` 绝不能混作单变量 A/B。

## 数据集精度基线与四类高频掉点陷阱

换成 W8A8（权重与激活均量化为 8 比特）低比特权重或者升级到 `v0.30.0` 之后，拿 AISBench 或 EvalScope 跑完一轮精度集，突然发现分数掉了一截。这时候先别急着把锅扣给昇腾算子——因为缺少跨模型与数据集的统一归因比例样本，我们既不能轻率断言“八成不是算子问题”，也不该一上来就扎进底层张量转储。更稳妥的做法，是**先把下面四类彼此独立、又常常叠加出现的评测配置陷阱逐项排干**，确认配置清白后再下沉到算子排查：

```wiki-diagram
file: aisbench-fig-accuracy-pitfalls
```

1. **输出长度设短了，思考链还没写到答案就被拦腰截断**：官方 AISBench 指南明确要求，评测服务端的 `--max-model-len` 建议大于 **`35000`**，且客户端里的 `max_out_len`（通常配 `32768`）加上输入长度必须小于 `--max-model-len`。对于 `MATH-500`、`AIME 2024`、`GPQA` 这类需要长 **CoT（Chain-of-Thought，思维链）** 的推理题，如果顺手把 `max_out_len` 写成 `1024` 或 `2048`，模型还在草稿纸上推导就被强行掐断——打开 `--dump-eval-details` 落盘明细看到满屏 `finish_reason == "length"`，提取器自然永远抓不到最终答案框。
2. **忘了剥离 `<think>...</think>`，判分正则抓错了中间试错数**：`Qwen3` 思考模式或 `DeepSeek` 推理模型会先把试错过程写在 `<think>...</think>` 里，最后才给出正式结论。AISBench 的 `VLLMCustomAPIChat` 模板里专门配了 `pred_postprocessor=dict(type=extract_non_reasoning_content)` 来剥掉思考段；如果手写配置时漏了这行，判分正则就会把思考过程里算错的中间数字抓出来判零分。
3. **小样本集没锁采样参数，跨次随机起伏伪装成“掉点”**：如果对比两次基线时保留着高温随机采样（且 `seed=None`），小样本集本身就会剧烈晃动——比如 `AIME 2024` 总共只有 `30` 道题，仅仅多对或少对 `1` 题，分数就会上下跳动约 `3.33` 个百分点。做工程回归（验证量化、参数调整或版本升级）时，务必先锁定 `temperature=0`（贪婪解码）或固定多组随机种子取均值；只有在对齐论文公开榜单分数时，才切回模型推荐采样参数（例如 `temperature=0.6, top_p=0.95`）。
4. **镜像环境变量各管各的路，混用照样卡在数据集下载**：`VLLM_USE_MODELSCOPE=True` 只管 vLLM 加载模型权重和分词器，**完全不会**把 HuggingFace 数据集下载转向镜像；通过 `huggingface_hub` 或 `datasets` 拉评测集时要配 `HF_ENDPOINT`，而脚本里直接写死的 `wget` 或 `git clone` 静态链接更不受 `HF_ENDPOINT` 影响，必须手动替换源地址。

四类配置陷阱全排清后如果依然显著掉点，先用[配置体检器](#/tools?tab=doctor)核查启动参数有无版本冲突，再挑出单条稳定复现的错题送入 [msprobe 逐层精度对齐](msprobe-accuracy-debug.md) 定位第一处分歧算子（若伴随线上多卡异常报错，也可直接进入[排障工作台](#/tools?tab=troubleshoot)定位首错卡）。

## 生产边界与防坑速查表

| 高频误判 / 线上踩坑现象 | 真实根因与边界条件 | 正确验收与排障动作 |
|---|---|---|
| **“用 `evalscope perf --parallel 16` 测出 P99 TTFT 只有 400 ms，线上每秒来 16 个请求肯定稳”** | `--parallel 16` 是固定并发闭环压测（并非 `16 req/s` 到达率），服务一慢客户端就停发，触发协调遗漏（Coordinated Omission）掩盖排队放大 | 上线容量评审必须补跑开环到达率压测（如 `vllm bench serve --request-rate` + `--burstiness`）并核对 Goodput 拐点 |
| **“压测客户端 TTFT 比 `/metrics` 高 30 ms，是不是 vLLM 漏记了排队时间？”** | 服务端 `vllm:time_to_first_token_seconds` 从 API 前端收到请求计到首输出批记账，已覆盖排队、预填充与回传前端；多出的 30 ms 是内网/反代、反分词与首包回传 | 按 `TTFB` → 引擎 `TTFT` → 压测 `TTFT` → `TTFC`/`TTFVT` → `TTFA` 分层对齐，先查网络与反代再查引擎 |
| **“漏加 `--stream` 跑压测，怎么 TTFT 跟总耗时一模一样？”** | 非流式请求下服务端必须等整条回答全部生成完毕才一次返回 JSON，客户端无从区分首词与末词 | 压测在线对话服务务必显式传入 `--stream`，并确认反向代理关闭 `proxy_buffering` 避免攒包制造假 ITL 毛刺 |
| **“多模态压测给提示词加了随机文本前缀，吞吐还是高得反常”** | 多模态视觉编码缓存按媒体内容哈希索引，仅改文本前缀不会绕过已命中的图像/视频编码结果 | 测多模态稳态算力时须更换不同图片或视频样本，并与文本前缀缓存冷暖状态分别建账 |
| **“`evalscope eval --datasets gsm8k --limit 10` 跑出 0.8，可以直接签发量化上线”** | `--limit 10` 只是 1–2 分钟的连通性冒烟测试，样本量极小不具备统计代表性 | 正式验收须跑全量 `GSM8K` / `C-Eval` / `MMLU` / `MATH-500` 等对应业务集；排除四类配置陷阱后仍掉点，再进 [msprobe 逐层精度对齐](msprobe-accuracy-debug.md) |
| **“换了思考模型跑 `MATH-500` 或 `AIME 2024` 分数腰斩”** | 常见于 `max_out_len` 过短截断思维链（`finish_reason == "length"`），或未启用 `extract_non_reasoning_content` 导致正则误抓 `<think>` 中间数 | 将 `--max-model-len` 设至 `> 35000`、`max_out_len` 设至 `32768`，启用思维链剥离后处理器，并锁 `temperature=0` 做回归对照 |

## 对照源码

### 怎么开与标准评测命令

```bash
# 1. 启动被测 vLLM Ascend 服务（评测长思维链数据集时 --max-model-len 建议 > 35000）
vllm serve /path/to/Qwen3-8B \
    --served-model-name qwen3-8b \
    --host 0.0.0.0 --port 8000 \
    --max-model-len 40960

# 2. AISBench 全量精度评测（落盘逐题详情，并在配置中启用 extract_non_reasoning_content）
ais_bench --models vllm_api_general_chat \
    --datasets gsm8k_gen_0_shot_cot_chat_prompt.py \
    --mode all --dump-eval-details --merge-ds

# 3. EvalScope 快速精度冒烟与流式并发压测
evalscope eval --model qwen3-8b --api-url http://localhost:8000/v1 --api-key EMPTY --eval-type server --datasets gsm8k --limit 10
evalscope perf --url "http://localhost:8000/v1/chat/completions" --parallel 16 --number 200 --model qwen3-8b --api openai --dataset openqa --stream

# 4. 同步抓取服务端 Prometheus 指标做双端 TTFT / TPOT / ITL 核对
curl -s http://localhost:8000/metrics | grep -E "time_to_first_token|inter_token_latency|time_per_output_token"
```

### 源码位置与口径说明

本页正文以 `v0.30.0`（`vllm-ascend@c09d3e20` + `vllm@ced6857a`）为默认主基线（`v0.30.0 / v0.32.0rc / v0.34.0 / main` 四版本演进差异见下方折叠切片）：

- **AISBench、EvalScope 与昇腾官方评测规范**：`using_ais_bench.md` 规定了服务端 `--max-model-len > 35000` 建议、`VLLMCustomAPIChat` 配置模板（含 `request_rate`、`batch_size`、`max_out_len` 与 `extract_non_reasoning_content` 思维链后处理）、七大标准数据集（`C-Eval`、`MMLU`、`GPQA`、`MATH-500`、`LiveCodeBench`、`AIME 2024`、`GSM8K`）精度命令及 `--summarizer default_perf --mode perf` 性能入口[S1]；`using_evalscope.md` 给出 `evalscope eval --eval-type server` 与 `evalscope perf --parallel --stream` 标准用法[S2]；`performance_benchmark.md` 明确区分 `VLLM_USE_MODELSCOPE=True` 与 `HF_ENDPOINT` 的作用域，并说明 `wget`/`git clone` 静态链接不受改写[S3]。
- **客户端发压与时延聚合公式**：`vllm/benchmarks/serve.py` 按 `request_rate` 与 `burstiness`（`1.0` 为泊松，`<1` 更突发，`>1` 更均匀）生成开环到达间隔[C4]，在 `calculate_metrics()` 中对 `output_len > 1` 按 `(latency - ttft) / (output_len - 1)` 推导 TPOT，并在缺少 `output_tokens` 时退回本地分词器回算（源码注释明确提示可能轻微虚增）[C5]；`endpoint_request_func.py` 在 `v0.30.0` 的 OpenAI Chat 流式分支里以首个非空 `choices` 分片停表记录客户端 TTFT，忽略尾部纯 `usage` 分片[C6]。
- **服务端 Prometheus `/metrics` 拆段记账**：`stats.py` 记录迭代级 `time_to_first_tokens_iter`[C7]，并将完成请求拆分为 `queued_time`、`prefill_time`、`decode_time`，以 `decode_time / (num_generation_tokens - 1)` 计算 `mean_time_per_output_token`（不足两词记 `0`）[C8]；`loggers.py` 注册并写入 `vllm:time_to_first_token_seconds`、`vllm:inter_token_latency_seconds` 与 `vllm:request_time_per_output_token_seconds` 三个核心时延直方图[C9][C10]。
- **数值与实测边界**：`AIME 2024` 共 `30` 题故单题权重 `1/30 ≈ 3.33` 个百分点为精确算术推导[D]；具体集群上的 QPS 拐点、延迟数值与精度分数高度依赖硬件卡型、权重版本与输入分布，须以目标集群实测为准[I]。
