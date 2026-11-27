---
id: vllm-engine-core
title: EngineCore：vLLM 里一圈一圈推着请求往前走的循环
type: concept
summary: >-
  EngineCore 是 vLLM 里驱动请求不断往前推进的主循环，归属同一实例的请求共用这一个循环。本页先按同步两圈示意拆解「收消息 → 调度 → 交出执行 →
  更新」的四步骨架，再对照单实例 Qwen3-8B 与跨机双组部署讲清批次队列重叠、单步产出数与空闲组陪跑通信。
legacyAnchors:
  复杂异构实战对照glm-双机中的双-enginecore-与异步批次队列: 两个调度组怎样推进，空闲组为何也参加通信
  落到-glm-双机两个-enginecore-各转各的圈: 两个调度组怎样推进，空闲组为何也参加通信
aliases:
  - busy loop
  - 忙循环
  - 引擎循环
  - 引擎核心
  - engine step
  - EngineCoreProc
  - run_busy_loop
  - step
  - step_with_batch_queue
  - batch queue
  - 批次队列
  - EngineCore 主循环
chapters:
  - '10'
order: 20
sources:
  - 'vllm@0fc695fc:vllm/v1/engine/core.py#L1223-L1262'
  - 'vllm@0fc695fc:vllm/v1/engine/core.py#L443-L473'
  - 'vllm@0fc695fc:vllm/v1/engine/core.py#L484-L598'
  - 'vllm@0fc695fc:vllm/v1/engine/core.py#L188-L220'
  - 'vllm@0fc695fc:vllm/v1/core/sched/scheduler.py#L1393-L1407'
  - 'vllm@0fc695fc:vllm/v1/engine/core.py#L1211-L1217'
  - 'vllm@0fc695fc:vllm/v1/engine/core.py#L1264-L1281'
  - 'vllm@0fc695fc:vllm/v1/engine/core.py#L1515-L1543'
  - 'vllm@0fc695fc:vllm/v1/engine/core.py#L600-L608'
  - 'vllm@0fc695fc:vllm/v1/engine/core.py#L1869-L1900'
  - 'vllm@0fc695fc:vllm/config/vllm.py#L497-L507'
  - 'vllm@0fc695fc:vllm/config/vllm.py#L931-L1002'
  - 'vllm@0fc695fc:vllm/v1/core/sched/output.py#L112-L120'
  - 'vllm@0fc695fc:vllm/v1/core/sched/output.py#L181-L215'
  - 'vllm@0fc695fc:vllm/v1/engine/__init__.py#L83-L92'
  - 'vllm@0fc695fc:vllm/v1/engine/__init__.py#L170-L185'
  - 'vllm@0fc695fc:vllm/v1/engine/core.py#L474-L482'
  - 'vllm@0fc695fc:vllm/engine/arg_utils.py#L1414-L1417'
  - 'vllm@0fc695fc:vllm/engine/arg_utils.py#L343-L345'
  - 'vllm@0fc695fc:vllm/config/scheduler.py#L146-L146'
  - 'vllm@0fc695fc:vllm/v1/executor/multiproc_executor.py#L511-L513'
  - 'vllm@0fc695fc:vllm/v1/core/sched/async_scheduler.py#L19-L36'
  - 'vllm@0fc695fc:vllm/v1/engine/core.py#L819-L841'
  - 'vllm@0fc695fc:vllm/v1/engine/core.py#L1984-L1990'
  - 'vllm@568afb3a:vllm/v1/engine/core.py#L576-L615'
  - 'vllm@568afb3a:vllm/v1/engine/core.py#L2015-L2022'
  - 'vllm@568afb3a:vllm/config/scheduler.py#L153-L153'
  - 'vllm@568afb3a:vllm/config/vllm.py#L1108-L1111'
  - 'vllm@84030bbe:vllm/v1/engine/core.py#L1403-L1413'
  - 'vllm@84030bbe:vllm/config/vllm.py#L1332-L1394'
  - >-
    vllm-ascend@2c59ff10:vllm_ascend/patch/platform/patch_balance_schedule.py#L688-L692
  - >-
    vllm-ascend@db701c1f:vllm_ascend/patch/platform/patch_balance_schedule.py#L661-L666
  - 'vllm-ascend@db701c1f:vllm_ascend/ascend_config.py#L69-L73'
  - >-
    vllm-ascend@2ed6cbba:vllm_ascend/patch/platform/patch_balance_schedule.py#L950-L959
  - 'vllm-ascend@baa023ad:vllm_ascend/patch/platform/patch_engine_core.py#L32-L73'
  - >-
    raw:sha256-3a52087c588e5a77b6d45b6cfdc4ea40ca0f179c50f352fa0a3ce4824042b3e2.md#L1-L848
  - >-
    vllm@0fc695fc6d1d82e9a5ac6835ac8e4e1c83703665:vllm/v1/engine/core.py#L472-L472
  - >-
    vllm@0fc695fc6d1d82e9a5ac6835ac8e4e1c83703665:vllm/v1/engine/core.py#L1264-L1279
  - 'vllm@ced6857a:vllm/v1/engine/core.py#L584-L619'
  - 'vllm-ascend@7d825229:vllm_ascend/patch/platform/patch_engine_core.py#L32-L56'
  - 'vllm@ced6857a:vllm/v1/engine/core.py#L630-L710'
  - 'vllm@ced6857a:vllm/v1/engine/core.py#L1403-L1425'
  - 'vllm@ced6857a:vllm/config/vllm.py#L589-L610'
  - 'vllm-ascend@c09d3e20:vllm_ascend/patch/platform/patch_engine_core.py#L32-L74'
  - 'vllm@ba15685a:vllm/v1/engine/core.py#L709-L800'
  - 'vllm@ba15685a:vllm/v1/engine/core.py#L1764-L1785'
  - 'vllm@ba15685a:vllm/config/vllm.py#L616-L635'
  - 'vllm-ascend@8d6180e2:vllm_ascend/patch/platform/patch_engine_core.py#L31-L68'
  - 'vllm@ced6857a:vllm/v1/engine/core.py#L630-L744'
  - 'vllm@ced6857a:vllm/v1/engine/core.py#L1455-L1477'
  - 'vllm@ced6857a:vllm/v1/engine/core.py#L2181-L2211'
  - 'vllm@ba15685a:vllm/v1/engine/core.py#L754-L867'
  - 'vllm@568afb3a:vllm/config/vllm.py#L1020-L1111'
  - 'vllm@ced6857a:vllm/config/vllm.py#L1396-L1487'
  - 'vllm@ba15685a:vllm/config/vllm.py#L1770-L1850'
  - 'vllm-ascend@8d6180e2:vllm_ascend/mrv2_utils.py#L29-L89'
verified:
  - releases/v0.23.0
  - releases/v0.26.0rc
  - releases/v0.30.0
  - main
evidence: C
relations:
  - to: vllm-v1-shape
    kind: builds-on
    note: 组件分工和两道边界上每一圈交接什么在那一页，本页只展开 EngineCore 这个循环本身
  - to: request-call-chain
    kind: builds-on
    note: 进程、类、函数调用链与每步两次 RPC 只在那一页展开，本页只讲循环的顺序和分支
  - to: async-scheduling
    kind: builds-on
    note: 批次队列打开后占位怎样记账、时间上怎样叠
  - to: continuous-batching
    kind: builds-on
    note: 所有归属同一引擎的请求共用一个循环并动态拼批，核心动因来自连续批处理
  - to: chunked-prefill
    kind: builds-on
    note: 长提示词拆段与 decode 混排进同一循环圈，决定了「转一圈未必交回新 token」
contradicts: []
updated: '2026-11-26'
origin: gap
rawSources:
  - >-
    raw/sha256-3a52087c588e5a77b6d45b6cfdc4ea40ca0f179c50f352fa0a3ce4824042b3e2.md
  - >-
    raw/sha256-95d5af7e0acf264a6d2c150ad45f823fc21dad0e1f5cd55177169e3f73f7398e.md
---

## EngineCore 是什么：谁在一圈一圈地推着请求往前走？

**EngineCore 是 vLLM（大模型推理服务引擎）里专门跑主循环的核心组件，默认独占一个 CPU 进程。** 在最基础的同步模式下，它每转一圈（一次步函数调用）依次完成四件事：收下新到的消息、让调度器排出本步计划、交给计算设备上的 Worker（负责驱动卡上模型运算的执行端，多卡部署常每卡一个进程）跑一次模型，最后按结果更新每条请求并送回前端。归属同一个 EngineCore 的生成请求全都共用这一个循环（启用异步批次队列时，提交新批次与收回旧结果会在相邻两圈之间错开，见后文「批次队列」）。

大模型写回答是一点一点往后写的：算一次模型，每条请求新长出若干个 token（词元编号），再拿新写出的 token 接着往后算。一条回答要反复算很多次，而同一时刻往往有很多条请求都写到一半。总得有个角色不停地转：看看谁在排队、谁还没写完，安排这一次算谁，算完把结果分回各条请求。EngineCore 就是这个转圈的角色。

共用循环可以把多条请求拼成一批同算，也让前端收发与后端计算各自推进。代价是各处要通过消息交接、分别维护请求状态；新请求不能插进已经发出的那一批计算，取消也要等当前在算批次跑完再丢弃结果。

```wiki-diagram
file: engine-core-loop
```

图里 EngineCore 进程中的四格就是同步一圈的标准路径：

1. **收消息。** 前端（API server：对外接 HTTP 网络请求、把文字切成 token 编号的进程）送来的新请求，进入调度器的等待队列（`waiting`）；用户断连之类的取消消息与其他控制消息也在这里收下。
2. **调度。** Scheduler（调度器）决定这一步让哪些请求上场、每条算几个位置、这些位置的 KV cache 写进哪些物理块，汇总成一份调度计划。KV cache 是模型为每个已算位置留下的注意力历史键值缓存，后续生成要反复读取它；它按固定大小的块管理，每块有一个块号。
3. **交出执行、等结果。** 计划交给各卡 Worker 准备输入、跑模型前向并采样出新 token；同步路径下 EngineCore 等它们交回本批新 token 编号。
4. **按结果更新。** 把新 token 接到各条请求末尾，检查谁碰到了结束条件；结束的请求归还块号。新 token 编号送回前端还原成文字推给用户。

举个同步两圈的例子。你问了一句短话，切成 3 个 token，这条请求记作 R；模型的回答共 2 个 token，第 2 个就是结束记号。第 1 圈，调度器让 R 把 3 个提示词位置一次算完，交回回答的第 1 个 token；第 2 圈只算 1 个位置（上一圈刚交回的那个 token），交回结束记号，R 完成。循环为它转了 2 圈。

本例第 1 圈把提示词一次算完，属于 [prefill](prefill.md)（预填充）阶段；更长的提示词可以分多圈完成。之后逐轮往后生成的阶段叫 decode（解码）。循环本身不区分这两种阶段：每一圈走的都是同样的骨架，差别只在调度器这一圈给每条请求排了几个位置，见 [Scheduler](vllm-scheduler.md#一步要算哪些请求各算几个-token谁来定)。

假如在 R 跑第 1 圈计算的半途中又来了一条新请求，它不会另开一个循环，而是在第 2 圈开头被收下，与尚未结束的 R 拼进同一批一起算。所有请求共用一个循环，是理解 EngineCore 最要紧的一点。

## 为什么要一个共用的循环，还单独放进一个进程？

这是两个问题，分开回答。

**为什么请求共用一个循环。** 算一次模型有一些可以由多条请求分摊的成本，例如调用、算子下发与权重读取。4 条请求各差 1 个位置时，放进同一圈可让 4 行输入共用同一张权重，增加批内复用机会；分 4 次调用则重复组织计算。实际 HBM（高带宽显存）读取次数取决于缓存与内核分块，MoE（混合专家模型）还只涉及本轮选中的专家，不能按“整份模型每轮读一次”计实流量。vLLM 让同一 EngineCore 的调度器每圈把能一起算的请求凑成一批；为何还要限制一圈最多几条请求，见 [Scheduler](vllm-scheduler.md#为什么按-token-设预算还要另设请求数上限)。

**为什么放进单独的进程。** 服务里除了算模型，还有很多 CPU 上的杂活：接 HTTP 连接、套聊天模板、分词、把新 token 还原成文字、一段一段推给用户。进程是操作系统里独立运行的一份程序，有自己的内存，也各自占用 CPU 时间。杂活放在前端进程里做，EngineCore 进程只转那个循环，两边就能同时干活：

- 卡上正在算 A、B 这一圈的时候，C 到了。前端马上接住、分好词，把请求消息发给 EngineCore；EngineCore 进程里一个专管收消息的后台线程把它放进输入队列。这一圈结束、下一圈开头，EngineCore 从队列里取出 C，下一圈就能排上它。
- 同一时间，前端正把 A 上一圈拿到的新 token 还原成文字，推给用户。

如果收发请求和算模型挤在同一个循环里，每一圈都得先等这些杂活做完，卡就空着；反过来，一圈没算完，新请求也没人接。拆开以后，前端收发和后端算模型互不阻塞。

代价是交接要打包成消息。进程之间不能直接递对象，请求要编码后发过去，计划和结果也一样；同一条请求的状态分在前端、EngineCore、Worker 三处各存一份，结束时要逐处清掉。一个服务具体拆成几类进程、每类进程存什么、拆开还要付出什么，见 [拆成几个进程，换来什么、付出什么](engine-processes.md#拆成几个进程换来什么付出什么)。

EngineCore 和它的几个邻居容易混，按职责分开；这几种角色每一圈在边界上交接什么，见 [vLLM V1 的形状](vllm-v1-shape.md#两道边界上每一圈交接什么)：

| 谁 | 管什么 | 不管什么 |
|---|---|---|
| 前端（API server） | 收发 HTTP、分词、反分词、流式推送 | 这一步算哪些请求 |
| EngineCore | 转循环：收消息、叫调度器排计划、交出执行、按结果更新 | 张量怎么摆、卡上怎么算 |
| Scheduler（在 EngineCore 里） | 每一步算谁、各几个位置、借哪些块 | 把计划送到卡上 |
| Executor 与 Worker | Executor 是 EngineCore 里专管和 Worker 打交道的对象，把计划送给各 Worker、收回结果；Worker 里的 model runner 把计划拼成模型输入（见[准备输入](prepare-inputs-flow.md)、[NPUModelRunner](npu-model-runner.md)），再前向、采样 | 决定这一步算谁 |

## 一圈按什么顺序走？一条示意请求转两圈

一圈里的先后顺序是固定的，就是直觉图里的 ①–④，外加一道「有没有活」的门，每一格都有它的理由：

- **① 收消息：先把输入队列里已经到的消息全部收下。** 新请求进等待队列，取消的请求从调度器里删掉。收完才开始排这一圈，所以一条请求最早在它到达之后的那一圈开头被看到，不会插进一圈的半中间。
- **看有没有活。** 没有请求要算，就停下来等消息，见后面「源码里的一圈」一节。
- **② 调度。** 调度器排出这一圈的计划：每条请求算几个位置、新借了哪些块号；第一次上场的请求，计划里带着它的完整资料（提示词编号、采样参数等），以后每圈只带变化的部分。
- **③ 交出执行、等结果（同步普通生成示例）。** 计划经执行器（Executor）发给 Worker 的 `execute_model`，EngineCore 先拿到一张结果未就绪的异步回执（`future`）。趁 Worker 在算前向，EngineCore 在 CPU 上准备[结构化输出](structured-output.md)所需的允许词表位掩码（`grammar_bitmask`，限制下一个 token 只能落进合法 JSON 等语法集合），随后等待前向回执：若 `execute_model` 返回 `None`（常规两阶段生成路径），再调第二次 `sample_tokens` 把掩码送去采样并取回输出（若池化任务或特殊路径在第一次调用已直接返回结果则不发第二次，详见[一步之内：EngineCore 给 worker 发两次调用](request-call-chain.md#一步之内enginecore-给-worker-发两次调用)）。
- **④ 先处理取消，再按结果更新。** 结果回来以后，先把算的这段时间里新到的取消处理掉，再把新 token 接到各条请求上、检查结束条件、让结束的请求还块。顺序不能反：反过来就会给一条用户已经取消的请求记上新 token。最后每条请求这一圈的新 token 编号放进输出队列，由另一个后台线程发回前端。

下面把第一节那条请求 R 在两圈里的交接按圈画出来，一圈一格：提示词 3 个 token，回答 2 个 token，整个服务里只有它一条请求。每格三行依次是前端、EngineCore、Worker 手里的编号，格子里的数是 token 编号，格子上面是它在这条请求里的位置，圆圈里的 1–4 对应上面的 ①–④。

```wiki-diagram
file: engine-core-rounds
```

两圈里走的四格完全一样，差别在计划里装了什么。第 1 圈 R 第一次上场，计划带着它的 3 个提示词编号，Worker 把这份资料缓存在自己进程里。第 2 圈计划里只剩「R 这一步算 1 个位置」和需要时新借的块号：第 1 圈选出的 5 本来就是 Worker 自己采样出来的，它手里已经有，不用 EngineCore 再发一遍。EngineCore 这边始终记着 R 的全部编号和算到了第几个位置；前端每圈只收到新 token。R 结束后，EngineCore 在下一份计划里带上「R 已结束」，Worker 才删掉自己那份缓存。

在不分块、不复用已算前缀、不开投机解码的前提下，示意请求 R 共算 4 个位置、循环转 2 圈（回答 $n$ 个 token 即转 $n$ 圈）：

$$N_{\text{pos}} = 3 + 1 = 4\text{ 个位置}, \qquad N_{\text{steps}} = 2 \div 1 = 2\text{ 圈}$$

| 示意请求 R 的执行圈 | 本圈算的位置 | 本圈交回 |
| --- | --- | --- |
| 第 1 圈（完整 prefill） | 3 个（整段提示词） | 回答的第 1 个 token |
| 第 2 圈（普通 decode） | 1 个（第 1 圈交回的 token） | 第 2 个 token（结束记号） |
| **两圈合计** | **4 个位置** | **2 个 token（2 圈）** |

## 一圈交回几个 token？看这一圈安排的是什么活

上面的例子里每圈正好交回 1 个 token，这只在最简单的情况下成立。一圈交回什么，取决于调度器这一圈给每条请求安排的是什么活：


普通 step 还返回一个布尔值，按本轮调度的 token 总数是否大于零计算。安排了计算位置与产出了新 token 不同：这个标志不是逐请求的产出确认，也不是设备执行完成的独立测量。

| 这一圈给这条请求安排的活 | 这一圈交回的新 token |
|---|---|
| 完整的 prefill：提示词剩下的位置一次算完 | 算到提示词末尾，交回回答的第 1 个 token |
| prefill 的中间一段：长提示词分几圈算，这一圈还没到末尾 | 没有，这一段只写 KV cache |
| 普通 decode：接着上一个 token 往后算 1 个位置 | 1 个 |
| 带候选的 decode：投机解码先猜几个候选，这一圈一起验证 | 接受 k 个候选就交回 k + 1 个，第一个候选就被拒时交回 1 个 |
| 这一圈没排上，或者刚被取消 | 没有 |

表里第 2 行说的是 [chunked prefill](chunked-prefill.md)（分块预填充：一圈能算的位置有上限，长提示词分几圈算完）；第 4 行说的是[投机解码](speculative-decoding.md)（先用便宜的办法猜后面几个 token，再让主模型一次验证）。

多条请求时，一圈的结果按请求分开记账。同一批里，A 这一圈交回 1 个 token，B 这一圈还在算提示词的中间一段、什么也不交回；调度器按各自的结果推进各自的进度，不是把同一个 token 发给整批请求。批里有谁也每圈在变：比如 A、B 先一起跑了两圈，第 2 圈 A 交回结束记号；第 3 圈开头 C 到了，这一圈就是 B、C 一起算；B 结束后，第 4 圈只剩 C。循环始终是这一个，变的是每圈那一批的成员；模型权重一直留在卡上，没结束的请求的进度和块号也一直留着。

所以不能拿回答长度直接换算引擎转了几圈，更不能换算耗时。长提示词要多转几圈才交回第 1 个 token；开了投机解码，一圈能交回好几个；请求还会在等待队列里排队、被抢占后重算、被取消。回答 n 个 token 转 n 圈，只是上面那个算例假设条件下的结论。

## 源码里的一圈：等活、选分支、交回结果

把上面的顺序对到源码上，`EngineCoreProc` 进程的主线程只跑一个不停转的**忙循环**（busy loop），而前端通信交给后台收发线程处理。它有两处关键分支：没活时去等，有活时按有没有建「批次队列」走两条路之一。下面这张图把队列解耦、同步 `step()` 与带队列 `step_with_batch_queue()` 的执行差异，以及多卡 DP 陪跑与 `v0.30.0` / `main` 的昇腾入口补丁收在一处，便于对照后文逐条核对：

```wiki-diagram
file: vllm-engine-core-fig-queue-loop
```

**没活的时候停下来等。** 「有活吗」看三样：调度器里还有未完成请求；批次队列里还有已发出、未取结果的在途批；开了数据并行（DP）时，别的组仍在跑。
- **三样都没有时**：循环直接阻塞在 `input_queue` 上让出 CPU，来消息才醒；醒来先处理这条消息，确认有活后再把已到消息一并收下，不会空转提交空计算。只有弹性 EP（专家并行运行期扩缩容）进行时，才临时改成非阻塞看一眼就走。
- **本轮未执行模型（`not model_executed`）但调度器仍持有请求（`scheduler.has_requests()`）时**：主循环休眠 `1 ms` 让出 Python 全局锁，供后台线程推进工作（源码注释举了等待远端 KV cache 传入 `WAITING_FOR_REMOTE_KVS` 或延迟释放两类典型情形；`1 ms` 只是单次让出时间片，并非请求总时延）。

**取消怎样插进来。** 收消息的后台线程收到取消后，会同时写入 `input_queue`（保证与新请求的先后次序）与独立取消队列（每圈在 ④ 更新前清空一次）。更新时，调度器见到请求已结束就跳过它本圈的结果——因此**取消不打断卡上正在算的那一批**，只是结果被丢弃不推给用户。调度器的中止操作幂等，消息经过双队列也不会重复改状态。

**新请求在哪里变成调度器认识的样子。** 前端发来的消息包含请求编号、提示词 token 编号与采样参数。收消息后台线程当场将其转成调度器请求对象（需要结构化输出的顺带启动语法准备），再送入 `input_queue`；主线程只负责收下并挂进 `waiting` 队列。

**开了数据并行时多一个分支。** 数据并行（DP）下每组一个 EngineCore、各转各的圈。MoE（混合专家模型）的专家权重分散在全部卡上；当 DP 忙循环发现本轮未实际执行模型（`not executed`），而本地仍有未完成请求（`local_unfinished_reqs`）或全组仍有引擎在跑（`engines_running`）时，本组会触发一次空批次（dummy batch）陪跑，以凑齐跨卡集合通信。各组还会定期同步活跃状态，全都空闲才一起停下（调用路径见[同一条请求，第 1 步和第 2 步走的分支不同](request-call-chain.md#同一条请求第-1-步和第-2-步走的分支不同)）。

## 批次队列：下一圈的调度和这一圈的计算叠起来

同步分支 `step()` 也能重叠一部分 CPU 与设备工作：③ 发出前向拿到回执后，CPU 顺手准备结构化输出允许词表位掩码（`bitmask`），与本轮前向并行。但它必须等本轮结果回来并完成更新，才能调度下一圈；上图 A 轨里那段斜纹空档正是由此产生。

要消掉跨步空档，就需要让 EngineCore 不等本批结果就先排下一批。最多允许几批同时在途由配置决定：只开异步调度、不开流水线并行（PP）时，V1 模型运行器（MRV1）下为 `2`；开了 PP（把模型层按段切给多组卡接力计算）或采用 V2 运行器（MRV2）时按对应公式放宽。只要上限大于 `1`，EngineCore 就启用批次队列 `batch_queue`，走上图 B 轨 `step_with_batch_queue()` 的逻辑：
1. **先填新批**：若调度出计算位置，先发出前向；普通两阶段生成若结构化输出依赖上一批尚未回来的 token，则先把本批记为延迟采样（`deferred_scheduler_output`），否则直接把采样调用或单阶段池化回执压入 `batch_queue`（本步未执行模型且队列为空时则直接返回 `None`）。
2. **判断能否提前返回**：若本批无须延迟采样、入队后队列仍未满，且本步执行了模型或调度器仍有请求，直接返回 `None` 进入下一圈，不等旧结果。
3. **取最老一批并补发延迟采样**：队列已满或需排空时，弹出最老的一批等待结果（若 `sample_tokens` 返回 `None` 说明原 `execute_model` 异常，重抛原前向异常），先清取消再更新；若刚提交的新批在等延迟采样，此时拿到所需 token 后计算语法掩码、补发 `sample_tokens` 并挂进队列。

因此，不开 PP 的 V1 异步调度下，EngineCore 最多领先 Worker **一步**（两步调用怎样对上批次，见[一步之内：EngineCore 给 worker 发两次调用](request-call-chain.md#一步之内enginecore-给-worker-发两次调用)）。

代价落在记账上：排下一批时前一批新 token 尚未回来，调度器只能先记占位，等结果回来再对账；依赖前一批 token 的结构化输出掩码也要推迟到前一批更新后再发（详见[异步调度](async-scheduling.md)）。此外，上游配置检查对旧一代 MRV1 开启“异步调度 + 流水线并行”设有专门限制，不能只看队列容量公式就推定任意组合可用（逐项条件见页末[怎么开](#怎么开)与[版本差异](#版本差异)）。

以 `v0.30.0` 单机标准部署 **`Qwen3-8B`**（张量并行 `TP=4`、`DP=1`、`PP=1`，不开投机解码）为例：整个服务只有 **1 个 `EngineCore` 进程**统管 4 个 Worker，不存在跨 DP 空闲组陪跑。异步调度默认自动开启（MRV1 下 `batch_queue = 2`）：第一圈填满队列前先返回空输出；进入稳态纯 decode 后，`EngineCore` 趁 4 张卡算第 `k` 步时提前排好第 `k+1` 步（每条在跑请求记 `1` 个输出占位），每个成功完成的普通 decode 批次为每条在跑请求稳定交回 `1` 个新 token。下面再看跨机双 DP + 投机解码叠加后的复杂形态。

## 两个调度组怎样推进，空闲组为何也参加通信

跨机专家并行下的双 DP 拓扑（[部署前提](glm-5-3-flash-two-node.md#部署前提)：两台机器各 8 张卡，每台一个 DP 组、组内 TP8、全集群 EP16）会把单实例循环扩成两组协同推进（主机进程间 ZMQ 与本地 Worker 共享内存队列的资源约束见[宿主机内存、大页与共享内存治理](host-memory-and-hugepages.md#容器---shm-sizedevshmmemlock-与宿主机内核稳态四件套)）：

- **两个 EngineCore，各转各的圈。** node0 上的 `EngineCore_DP0` 管本机 8 个 Worker，node1 上的 `EngineCore_DP1` 管另外 8 个。每个 EngineCore 拥有独立调度器、独立 KV 块池与等待队列；前端只有 node0 上一个（全部进程分布与通道见[七站分在三种进程里](request-call-chain.md#七站分在三种进程里)）。
- **每一步的上限。** 每个 EngineCore 一步最多算 8192 个位置、最多排 32 条请求。开启 3 步 MTP（多 token 预测层：每步草拟 3 个候选 token、下一步一并验证）后，调度时每条请求还要为下一步的 3 个候选预留位置（见[混合缓存与投机占位怎样消耗一步预算](vllm-scheduler.md#混合缓存与投机占位怎样消耗一步预算)）。
- **走带批次队列的分支。** 未显式指定异步调度开关时，MTP 与多进程执行器均满足自动开启条件，进入上一节的带批次队列分支，队列容量上限为 `2` 批。

下面跟着示例请求 R1（提示词 4 token，教学设定，见[示例请求 R1](one-request.md#示例请求-r1-与官方双机部署)）看 DP0 怎样在异步调度下推进。异步模式中，只要入队后批次队列仍有余量、且当前批次无须推迟采样或当圈排空消费，本圈发出的计划就会留到下一圈才收回结果，按圈摊开如下：

| 圈次 | 本圈发出的计划（DP0 → 8 Worker） | 本圈收回并更新的结果 | 批次队列在途 |
|---|---|---|---|
| R1 到达前 | 无（两台 EngineCore 均阻塞在 `input_queue` 上等活） | 无；前端把 R1 派给 DP0（见[第 1 站](one-request.md#第-1-站-入口从-http-到-node0-的引擎)） | `0` 批 |
| 第 1 圈 | 收下 R1，排第 1 步：算 4 个提示词位置、带完整资料与新借块号（见[第 2 站](one-request.md#第-2-站-调度4-个-token-的预算和-15-个块号)），无候选 | 队列未满且 R1 仍可推进 → **不等结果，提前返回** | `1` 批（步 1） |
| 第 2 圈 | 趁步 1 在算，排第 2 步：`1` 个未回 token 占位 + `3` 个 MTP 候选占位，共 4 位置 | 入队后队列满（`2` 批）→ 取回步 1 结果 `y₀` 推给前端；3 个候选留在 Worker 供步 2 直接用 | `2 → 1` 批（步 2） |
| 第 k+1 圈（稳态） | 排第 `k+1` 步（`1` 确定 + `3` 候选共 4 位置） | 取回第 `k` 步验证结果：**接受 `m` 个候选交回 `m+1` 个 token（1~4 个）** | `2 → 1` 批（步 k+1） |
| R1 命中结束圈 | 当前仍可排其它在跑请求 | 结果出现结束记号 → 标完成、一次性还块（见[第 7 站](one-request.md#第-7-站-返回与收尾)）、运行数减 1，并把 R1 记入待清理名单 | 该批移出在途 |
| 紧随其后的下一圈 | 下一份 `SchedulerOutput` 带上 `finished_req_ids={R1}`，通知 8 个 Worker 清理本地缓存 | 继续正常回收后续在途批次（若全组再无请求则排空停下） | 视新批而定 |

主线算例假设第 2 步接受 1 个候选、第 3 步全部接受，前三步依次交回 `1、2、4`（共 `7` 个 token，逐项账见[第二圈和第三圈](one-request.md#第二圈和第三圈decode-步一次验证-1--3-个-token)）。注意这是引擎单步产出，前端可把多步增量并成一个流式片段（无 4 token 上限，见[流式输出的合并](streaming-output.md#前端跟不上时几步的文字并成一段)）；运行数则每圈前后经协调器推给前端选组（见 [DP 请求路由](dp-request-routing.md#计数表从哪来为什么会过时)）。

同一时间里，DP1 一条请求都没有。但 MoE 专家分在 16 张卡上，node0 的 token 要发往 node1 计算，因此 DP1 每一步都陪跑一次空批次参与通信（见[空闲的 DP 组为什么还要陪跑](concurrent-requests.md#空闲的-dp-组为什么还要陪跑变体-m)）。

一个 DP 组跑满 32 条 decode 请求时，在 32 条都带齐 3 个候选正常跑完该步、未被预算或最大长度截断也未中途取消的前提下，每条算 4 个位置，一步共 128 个位置（见[关键参数各管哪一步](glm-5-3-flash-two-node.md#关键参数各管哪一步)）。此时这一步交回多少 token，取决于候选被接受了几个：

$$N_{\text{out,min}} = 32 \times 1 = 32, \qquad N_{\text{out,max}} = 32 \times (1 + 3) = 128$$

| 满载 32 条 decode 步（每条 1 确定 + 3 候选，均正常完成未截断） | 算式 | 单步交回 token 数 |
| --- | --- | --- |
| 3 个候选全被拒（下界） | $32 \times 1$ | **32 个 token** |
| 3 个候选全被接受（上界） | $32 \times (1 + 3)$ | **128 个 token** |

所以在开启 3 步投机验证时，「引擎转了几圈」和「交回了多少 token」差得更远：同样转一圈，交回的 token 数能差 4 倍。

**边界与例外（昇腾补丁入口）**：`vllm-ascend` 按版本条件式包装 `EngineCoreProc` 启动入口：
- **早期 `v0.23.0` 与历史镜像（`db701c1f`）**：位于 `patch_balance_schedule.py`（另在 `PP > 1` 且开启 `profiling_chunk_config` 动态分块时挂 `patch_profiling_chunk.py`）；
- **`v0.30.0` 正式版**：集中到 `patch_engine_core.py` 安装入口包装器，内部按需选择动态负载均衡 `DyntraLBDPEngineCoreProc` 或均衡调度 `BalanceDPEngineCoreProc`、触发 `profiling_chunk` 补丁并处理 `PP + MTP` 后处理 `pp_mtp`，未命中上述开关时落入包装器默认分支直接调上游类；
- **`main` 分支**：延续 `patch_engine_core.py` 包装器，已移除 `patch_profiling_chunk`。历史双机配方未开均衡调度且 `PP=1`，每圈原样运行上游主循环（调度器类替换见[昇腾上跑的是哪个调度器](vllm-scheduler.md#昇腾上跑的是哪个调度器)）。

## 常见误解

- **「每条请求有自己的循环。」** 没有。所有请求共用 EngineCore 这一个循环，一圈里一起往前走一步。开了 DP 时每组各有一个循环，但一条请求只归其中一组。
- **「转一圈，每条请求就多一个 token。」** 不是。长提示词分几圈算时，前几圈什么也不交回；开了投机解码，一圈能交回好几个；GLM 双机上一步交回 1 到 4 个。
- **「没有请求时，引擎在不停地查有没有新请求。」** 不是。它阻塞在输入队列上，把 CPU 让出来，来消息才醒；只有弹性 EP 扩缩容进行时，才改成不阻塞地看一眼。
- **「引擎是事件驱动的，新请求一到就插进正在算的这一圈。」** 不是。EngineCore 的主线程是按部就班的循环：每圈开头把已到的消息一起收下，再调度；卡上正在算的那一批已经定了，新请求最早排进下一圈的计划。同时挂着很多连接、来一个处理一个的，是前端。
- **「交出执行、拿到回执，就是调度和计算重叠了。」** 不是，重叠要靠批次队列，见[批次队列](#批次队列下一圈的调度和这一圈的计算叠起来)一节。
- **「开了异步调度，引擎就不是一圈一圈转的了。」** 还是一圈一圈转，只是在批次队列有余量时发出的计划和收回的结果错开一圈，见[两个调度组怎样推进](#两个调度组怎样推进空闲组为何也参加通信)一节 R1 的逐圈走法。
- **「取消会马上打断卡上的计算。」** 不会，这一圈照样算完、结果被丢掉，见[源码里的一圈](#源码里的一圈等活选分支交回结果)。
- **「EngineCore 交回的是文字。」** 不是。它交回的是 token 编号；还原成文字、匹配停止字符串，都在前端做，token 和编号的关系见 [token](token.md)。

## 对照源码

### 怎么开

- **循环本身没有开关。** EngineCore 进程起来就进入 `EngineCoreProc.run_busy_loop`：`while self._handle_shutdown()` 里先 `_process_input_queue()`，再 `_process_engine_step()`，后者调用一次 `self.step_fn()` 并把结果放进输出队列。
- **步函数在初始化时选定一次。** `batch_queue_size = vllm_config.max_concurrent_batches`，大于 1 才建 `batch_queue`；`step_fn` 在没有批次队列时是 `step`，有时是 `step_with_batch_queue`。
- **最多并发批数。** `max_concurrent_batches`：开了异步调度时，V1 model runner 在 PP=1 时返回 2，V2 model runner 返回 `pp_size + 1`；其余情况返回 `pp_size`。所以批次队列既服务于异步调度，也服务于 PP。
- **异步调度开关。** 命令行 `--async-scheduling` / `--no-async-scheduling`，对应 `SchedulerConfig.async_scheduling`，默认 `None`，由配置阶段自动判定。`v0.30.0` 自动分支排除 `pooling` 模型、非 `EAGLE`/`MTP`/`NGram GPU`/`draft_model`/`dspark` 投机方法、`disable_padded_drafter_batch=True`、ROCm DeepEP 高吞吐 DBO 与不支持的执行器，其余默认置 `True`（来源 54；`main` 将投机方法、`disable_padded_drafter_batch` 与 `PP > 1` 收束为上游 MRV1 专属不兼容检查并增放行 `dflash`，而昇腾 `main` 已全面切至 MRV2，来源 55–56）。历史 GLM 双机用 `method="deepseek_mtp"`（归一为 `mtp`）与 `MultiprocExecutor`，按其所在快照规则同样推断为 `True`（来源 12）。
- **vllm-ascend 的入口补丁。** 历史镜像与 `v0.23.0` 在 `patch_balance_schedule.py` 替换 `EngineCoreProc.run_engine_core`；`v0.30.0` 与 `main` 统一在 `patch_engine_core.py` 安装入口包装函数，仅当包装函数内部命中 `DyntraLB`、`enable_balance_scheduling`、动态分块（仅 `v0.30.0`）或 `PP + MTP` 时走定制分支，其余情况在包装函数内转调上游原实现（来源 44、48）。

### 会报什么错

- 显式 `--async-scheduling` 时不做降级，不兼容就在启动时失败（报错随版本放行清单演进）：
  - `v0.30.0`：`ValueError: Currently, async scheduling is only supported with EAGLE/MTP/Draft Model/NGram GPU/DSpark kind of speculative decoding`（`v0.23.0` 无 `/DSpark`；`main` MRV1 报 `Async scheduling is not supported by the V1 model runner with ...`）
  - `ValueError: Async scheduling is not compatible with disable_padded_drafter_batch=True.`
  - ``ValueError: `<backend>` does not support async scheduling yet.``
- **同步与异步的一处分工差别。** 同步模式下，启用投机解码且本轮执行了模型时，圈末的 `post_step` 才调 `take_draft_token_ids()` 把草拟的候选取回交给调度器；异步时候选留在 Worker 进程里，由 `AsyncScheduler` 在调度时记占位（`num_output_placeholders += 1 + 候选数`）。
- 默认 `None` 撞上同样的条件，只打一行 warning 并关掉异步调度，不报错。
- 判断本次走哪条分支：v0.23、v0.26 启动时有一行 info 日志 `Asynchronous scheduling is enabled.` 或 `Asynchronous scheduling is disabled.`；批次队列建起来时还有 debug 日志 `Batch queue is enabled with size 2`。
- 循环空闲与恢复只打 debug 日志：`EngineCore waiting for work.`、`EngineCore loop active.`。看不到它们不代表循环没转，只是日志级别不够。
- EngineCore 自身崩溃、Worker 异常怎样一层层转报到前端，报错原文和排查顺序见[请求调用链的会报什么错](request-call-chain.md#会报什么错)。

### 开销和什么时候别开

- **同步分支的空档。** 调度和按结果更新在 CPU 上进行，可能造成设备空档；结构化输出表可以在前向发出后准备，与本轮前向重叠，不能把所有 CPU 工作时间都算成设备空闲。同步分支仍须等本轮结果更新后才调度下一轮；decode 步较短时，这种等待更显眼，批次队列用来增加重叠机会。本部署两条分支各自的吞吐与时延没有实测数。
- **批次队列的代价。** 调度器要为还没回来的 token 记占位，结构化输出请求在依赖前一批时要推迟第二次调用，排错时正在更新的清单属于上一批。定位调度或记账问题时，可以临时加 `--no-async-scheduling` 让每圈的结果当圈回来，但这时测到的吞吐和时延不代表原部署。
- **空闲等待不占 CPU。** 空闲时阻塞在输入队列上，不空转，也不提交空计算；上游只在弹性 EP 扩缩容时才临时改成不阻塞地看一眼。

### 版本差异

按知识库四版本正式钉点核对：`v0.23.0`（`vllm@0fc695fc` / `vllm-ascend@2c59ff10`，GLM 绑定算例另钉专用镜像 `db701c1f`）、`v0.26.0rc`（`vllm@568afb3a` / `vllm-ascend@2ed6cbba`）、`v0.30.0` 主基线（`vllm@ced6857a` / `vllm-ascend@c09d3e20`）与 `main`（`vllm@ba15685a` / `vllm-ascend@8d6180e2`）。各钉点与部署的对应关系见[来源基线](../sources/glm-5-3-flash-baseline.md)。

| 核验维度 | `v0.23.0`（`0fc695fc` / `2c59ff10`） | `v0.26.0rc`（`568afb3a` / `2ed6cbba`） | `v0.30.0`（`ced6857a` / `c09d3e20`，主基线） | `main`（`ba15685a` / `8d6180e2`） |
| --- | --- | --- | --- | --- |
| `EngineCore` 主循环与步函数位置 | `step()` L443、`step_with_batch_queue()` L484、`run_busy_loop()` L1223 | `schedule()` 新增 `_should_throttle_prefills()` 节拍参数；`step()` 挂接 `capture_iteration_details` | `step()` L589、`step_with_batch_queue()` L630–L744 [C49]、`run_busy_loop()` L1403–L1425（非 DP 循环前后调 `_maybe_publish_request_counts()`，`_process_engine_step()` 含 1 ms 休眠 [C50]，DP 空批陪跑见 L2181–L2211 [C51]） | `step()` L709、`step_with_batch_queue()` L754–L867（来源 52）、`run_busy_loop()` L1764–L1785；骨架与延迟采样挂接一致 |
| 异步调度自动判定与日志 | 放行 EAGLE/MTP/NGram GPU（显式分支另认 `draft_model`）；启动打 `Asynchronous scheduling is enabled/disabled.` info 日志 | 已加入 `dspark` 与 ROCm DeepEP 高吞吐 DBO 门控（自动分支 `draft_model` 尚未并入）；保留 info 日志（来源 53） | 自动分支补入 `draft_model` [C54]；删除该 info 日志，DP>1 MoE 改打禁用 NCCL DP 同步提示 | 上游将投机方法（新增 `dflash`）、`disable_padded_drafter_batch` 与 `PP > 1` 归入 MRV1 专属不兼容检查（来源 55）；昇腾 `main` 已移除 MRV1、固定启用 MRV2 [C56] |
| 昇腾 `patch_engine_core.py` 演进 | 条件式入口补丁分散在 `patch_balance_schedule.py`（仅开均衡调度时换 `BalanceDPEngineCoreProc`） | 仅均衡调度开启时替换 `DPEngineCoreProc` 为 `BalanceDPEngineCoreProc` | `patch_engine_core.py#L32-L74` 安装入口包装器：内部按需选 `DyntraLBDPEngineCoreProc` / `BalanceDPEngineCoreProc`、开 `profiling_chunk` 时调 `_apply_profiling_patches()`，并挂 `pp_mtp` `post_step` 补丁（来源 44） | `patch_engine_core.py#L31-L68` 安装入口包装器：**移除 `patch_profiling_chunk` / `_apply_profiling_patches()` 调用**，保留 DyntraLB / BalanceDP 分支与 `pp_mtp` `post_step` 补丁 [C48] |

`v0.26.0rc` 起引入的 `_should_throttle_prefills()` 受 `prefill_schedule_interval`（默认 1）、容量与运行请求条件共同制约，详见 [DP prefill 节奏](vllm-scheduler.md#多个-dp-组怎样对齐-prefill-的节奏)。在四版中，未开启 DyntraLB、均衡调度与 PP+MTP 特例时，昇腾均原样运行上游 `EngineCore` 循环；上述一致性仅说明源码路径，不将固定 GLM 绑定算例改写为 `v0.30.0` / `main` 实测。

### 源码位置

读 EngineCore 从一圈的骨架看起：先看忙循环怎样等活、收消息，再看两种步函数怎样调度、交出执行、处理取消、更新，最后看配置阶段怎样决定走哪一种。

| 看什么 | 位置 |
|---|---|
| 忙循环、收消息、有没有活 | `vllm@0fc695fc:vllm/v1/engine/core.py#L1211-L1262` |
| 一圈结束：结果进输出队列、`post_step` | `vllm@0fc695fc:vllm/v1/engine/core.py#L1264-L1281`；`#L474-L482` |
| 同步步函数 `step()` | `vllm@0fc695fc:vllm/v1/engine/core.py#L443-L473` |
| 带批次队列的 `step_with_batch_queue()` | `vllm@0fc695fc:vllm/v1/engine/core.py#L484-L598` |
| 批次队列的建立与 `step_fn` 的选择 | `vllm@0fc695fc:vllm/v1/engine/core.py#L188-L220` |
| 收消息线程：新请求预处理、取消进两个队列 | `vllm@0fc695fc:vllm/v1/engine/core.py#L1515-L1543`；`#L819-L841`；`#L600-L608` |
| 更新时跳过已结束的请求 | `vllm@0fc695fc:vllm/v1/core/sched/scheduler.py#L1393-L1407` |
| DP 的忙循环与空批次 | `vllm@0fc695fc:vllm/v1/engine/core.py#L1869-L1900` |
| 计划里带什么、只发变化量 | `vllm@0fc695fc:vllm/v1/core/sched/output.py#L112-L120`；`#L181-L215` |
| 前端与 EngineCore 之间的请求和输出 | `vllm@0fc695fc:vllm/v1/engine/__init__.py#L83-L92`；`#L170-L185` |
| 最多并发批数、异步调度的判定与日志 | `vllm@0fc695fc:vllm/config/vllm.py#L497-L507`；`#L931-L1002` |
| 异步调度的占位 | `vllm@0fc695fc:vllm/v1/core/sched/async_scheduler.py#L19-L36` |
| vllm-ascend 的入口补丁（四版演进） | `vllm-ascend@db701c1f:vllm_ascend/patch/platform/patch_balance_schedule.py#L661-L666`；`vllm-ascend@c09d3e20:vllm_ascend/patch/platform/patch_engine_core.py#L32-L74`；`vllm-ascend@8d6180e2:vllm_ascend/patch/platform/patch_engine_core.py#L31-L68` |
| `v0.30.0` / `main` 上游主循环、并发批数与 MRV2 切换 | `vllm@ced6857a:vllm/v1/engine/core.py#L584-L744`、`#L1403-L1477`、`#L2181-L2211`、`config/vllm.py#L589-L610`、`#L1396-L1487`；`vllm@ba15685a:vllm/v1/engine/core.py#L709-L867`、`#L1764-L1785`、`config/vllm.py#L616-L635`、`#L1770-L1850`；`vllm-ascend@8d6180e2:vllm_ascend/mrv2_utils.py#L29-L89` |

**正文证据归档。** 一圈先收完已到的消息、没活时阻塞在输入队列上 [C1]，「有活」看调度器、批次队列和 DP 运行状态三样 [C6]；只有弹性 EP 扩缩容时改为不阻塞 [C24]。一圈的顺序（调度、交出执行、准备结构化输出的表、等结果、先处理取消再更新）见 `step()` [C2]，结果进输出队列见来源 7。取消同时进输入队列和取消队列 [C8]，更新时跳过已结束的请求 [C5]；「取消不打断卡上正在算的这一批」由这两处推出 [D]。新请求在收消息线程里转换成调度器的请求对象（来源 23）；它最早排进到达之后那一圈的计划，由「先收消息、再调度」的顺序推出 [D]。

第一次上场带完整资料、之后只发变化量、新 token 编号只在 PP 下随计划下发，见计划的字段注释 [C13]（来源 14、16）。批次队列的建立和分支选择 [C4]，最多并发批数 [C11]，带队列分支「未满且能推进就不等结果」 [C3]，异步调度的默认值、自动判定与日志见来源 12，占位见 [C22]。DP 空闲组陪跑空批次 [C10]。

示意请求 R 转两圈、回答 n 个 token 转 n 圈，是在不分块、不复用前缀、不开投机解码的假设下由一圈的结构推出的 [D]。GLM 双机上 EngineCore 最多领先 Worker 一步，由批次队列长度 2 推出 [D]；R1 前三步交回 7 个 token、满载一步交回 32 到 128 个 token，由主线底稿「每步产出 1 到 4 个 token」推出 [D]。本部署异步调度打开，是按自动判定规则推出的，缺本部署的启动日志 [I]。前端与后端拆成两个进程后互不阻塞，是由进程分工推出的直觉说法，没有本部署的对照测量 [I]。

**实测边界。**

- 缺本部署的启动日志，用来确认 `Asynchronous scheduling is enabled.` 与批次队列长度 2。
- 缺同步分支与带批次队列分支在本部署上的吞吐、时延对照，以及每圈 CPU 调度与更新各占多少时间。

远端 KV 等待或延迟释放可以让调度器仍有工作；这与当前轮是否执行模型是两件事。固定上游的中止操作具有幂等性，同一取消经两条队列处理不会要求请求释放两次（来源 7、8）。

固定上游的并发批次上限在异步 V2 下为 PP 大小加一，异步 V1 且 PP=1 时为二，其他情况为 PP 大小。这只是队列容量规则；异步 V1 对 PP 的支持还有实现限制，不能用容量公式证明某个模型和后端组合可用，实际条件见[流水线并行](pipeline-parallel.md)（来源 3、11）。

- 来源 37、38：vllm@0fc695fc，vllm/v1/engine/core.py，L472–L472、L1264–L1279。
