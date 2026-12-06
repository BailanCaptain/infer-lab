---
id: inference-troubleshooting
title: 推理排障入口：先找到问题发生在哪一步
type: concept
origin: direct
legacyAnchors:
  现场实操双模交互式排障工作台: 现场实操：交互式排障工作台
  放到-glm-双机哪些前提先不要改: 多机与缩卡复现：哪些前提先不要改
summary: >-
  面对启动失败、首字或吐字慢、内存不足、输出异常、图编译与多卡通信超时等十类故障，先用白话分清「最后哪一步还正常」与「谁是最早出错的首错卡」，再沿最小取证与交互式排障工作台（含首错 Rank 3D 多机拓扑标红回放）精准进入对应机制页。
aliases:
  - 推理故障排查
  - 推理排障
  - 推理问题
  - 启动失败
  - 模型加载失败
  - OOM
  - 显存持续增长
  - 通信超时
  - 推理卡死
  - 推理回归
  - 配置不生效
  - 缓存命中不生效
  - 乱码排查
  - 首错 Rank
  - EI0006
  - EI0002
  - SIGKILL
  - exitcode -9
  - '137'
  - HCCL_E_WAIT_TIMEOUT
  - plog
  - '507015'
  - '507034'
  - '507035'
  - '161002'
  - EZ1001
  - CheckSmmuFault
  - retCode=0x26
  - SMMU故障
  - libopapi.so
  - ZMQError
chapters:
  - '08'
order: 4
sources:
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L461-L473'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L567-L635'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L906-L952'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L279-L286'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L762-L778'
  - 'vllm-ascend@c09d3e20:vllm_ascend/platform.py#L942-L951'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ascend_config.py#L545-L565'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ascend_config.py#L1895-L1914'
  - 'vllm-ascend@c09d3e20:vllm_ascend/attention/attention_v1.py#L570-L587'
  - 'vllm-ascend@c09d3e20:vllm_ascend/attention/fa3_v1.py#L50-L60'
  - 'vllm-ascend@c09d3e20:vllm_ascend/device/hardware_profile.py#L310-L332'
  - 'vllm@ced6857a:vllm/v1/engine/utils.py#L262-L285'
  - 'vllm@ced6857a:vllm/v1/core/sched/scheduler.py#L728-L795'
  - 'vllm@ced6857a:vllm/v1/engine/async_llm.py#L848-L860'
  - 'vllm@ced6857a:vllm/v1/metrics/loggers.py#L508-L572'
  - 'https://docs.vllm.ai/projects/ascend/en/latest/developer_guide/performance_and_debug/service_profiling_guide.html'
  - 'https://docs.vllm.ai/projects/ascend/en/latest/faqs.html'
  - 'https://www.hiascend.com/doc_center/source/en/CANNCommunityEdition/910/API/runtimeapi/aclcppdevg_03_1345.html'
  - 'https://www.hiascend.com/document/detail/en/CANNCommunityEdition/910/API/aolapi/context/ops-nn/aclnn_return_code_nn.md'
  - 'https://www.hiascend.com/doc_center/source/en/CANNCommunityEdition/900/API/hcclug/hcclug_000025.html'
  - 'raw:sha256-98d6d73e95b70ca222595dae1ec4a72589432e386f6e09b0ac90a1dc34696aef.md#L705-L950'
  - 'raw:sha256-98d6d73e95b70ca222595dae1ec4a72589432e386f6e09b0ac90a1dc34696aef.md#L1464-L2441'
relations:
  - to: request-call-chain
    kind: builds-on
    note: 按最后成功站点找到进程、函数和跨进程交接
  - to: npu-worker-lifecycle
    kind: builds-on
    note: 启动失败沿设备初始化、权重、预算与预热逐段定位
  - to: ascend-config-system
    kind: builds-on
    note: 核对实际生效值，判断升级或配置是否改变路径
  - to: platform-plugin-registration
    kind: builds-on
    note: 版本号相同但安装文件与启动环境不同，先核对实际加载的插件和实现
  - to: kv-cache-memory-profiling
    kind: builds-on
    note: 区分启动预检、冷启动加载与 KV 后图捕获三类显存不足
  - to: cann-hccl
    kind: builds-on
    note: 区分首错卡引发的 EI0002 / EI0006 次生超时假象与真实设备网络/链路故障
verified:
  - releases/v0.30.0
evidence: C
contradicts: []
updated: '2026-12-03'
---

**线上推理出了故障，最怕上来就盲改参数；排障第一步先定边界：这条请求或这次启动，最后在哪一步还是正常的？** 只要把“最后正常点”钉死在某一段交接里，下一份该取什么证据、不该浪费时间查什么，马上就清楚了。

下面我们先用一条“30 秒没回应”的真实思路把阶段边界立住，接着用内嵌的交互式排障工作台快速过一遍日志或监控快照，最后按十类高频现场故障逐一分诊。如果你想沿着同一条线系统学习性能剖析，读完本页后可以顺着进入[停顿样例](inference-performance-walkthrough.md)、[推理测量](inference-benchmarking.md)和[性能分析](inference-performance-analysis.md)。

## 同样是“没有回答”，为什么要走不同的路

聊天页面一直在转圈，用户嘴里说出来的现象都一样：“模型卡住了”。可是在机房里，这背后可能是三种风马牛不相及的状况：服务压根还没启动就绪；请求进门后一直堵在队列里没轮上计算；或者计算卡早就把结果算好了，只是文字卡在代理缓冲或回传路上。面对这三种情况，如果拿同一套调参办法往上套，不仅修不好，还会把现场搞乱。

把一次请求想象成工厂流水线，整条路就四道关卡：先把机器和权重准备好（启动阶段），接着 `API Server` 收下输入、套模板分词并交由**调度器**（决定每一轮让哪些请求上车计算的大脑）排班，然后昇腾 NPU 计算卡执行模型、产出以整数编号表示的文字单元 **token（词元）**，最后前端把编号还原成文字流式发回屏幕。排障要做的，就是顺着这四道关卡找“上一步还正常、下一步断了”的接口：

```wiki-diagram
file: inference-troubleshooting-boundary
```

举个最容易踩坑的例子：你查到入口日志里确实收到了这条请求，却在设备日志里找不到任何记录。这时千万不要立刻断定“计算卡偷懒没算”——它有两种完全不同的可能：要么请求一直留在排队队列里没被调度，要么调度器已经发车、但在发往设备的路上断了。更关键的是，**日志里没查到记录，只能说明当前采集缺证据，不能直接当成“设备没执行”**；先确认日志级别和采集位置确实覆盖了这条路径，再用缺失事件缩小范围。

## 把“没反应”变成能继续查的一条记录

我们拿一个**教学示意**走完一轮“证据推着判断走”的破案过程。假设入口在 `10:00:00` 收到了请求 R，但客户端等到 `10:00:30` 依然超时。单凭这两个时间点，根本不能说“模型算了 30 秒”。

假设客户端和服务之间隔了一层**代理**（负责转发流量的中间网关，如果代理开了**缓冲**，就会先攒满一大块数据再一起往外吐）。我们围绕同一条请求 R，按阶段补出三份记录（时刻与步号均为教学示意）：

| 从哪里补记录 | 同一条 R 的示意记录 | 判断怎么立刻拐弯 |
| --- | --- | --- |
| 调度记录与各卡完成记录 | R 被分到第 42 步，该步全部参与计算卡都已算完 | 排除“一直没排上队”和“卡死在某张卡上” |
| 引擎输出与服务发送记录 | 前端在 `10:00:01` 就发出了首个内容片段 | 模型第 1 秒就已经算完，30 秒等待不在模型计算里 |
| 代理接收与客户端接收记录 | 代理在 `10:00:01.1` 收到同一片段，客户端到超时仍未收到 | 锁定范围在代理转发缓冲、长连接或客户端读取链路 |

接下来怎么坐实猜想？在隔离环境里把录下来的同一段响应流按原时序重放一遍：直连服务时客户端能逐段收到；经过原配置代理时片段被卡在代理里；只关闭代理的流式缓冲后，经过代理也能逐段收到；把旧配置改回去，卡顿再次复现。这一来一回，才算真正坐实了代理缓冲的问题。最后再到真实服务上复测首字、完整回答、断连中止与异常报错，才算结案。

**反过来，只要其中一份证据变了，排查方向就得立刻掉头。** 如果 R 一直停在等待队列里，就去查队列积压、并发上限和缓存池容量；如果第 42 步只有一部分计算卡算完、另一部分卡没动静，就立刻去查没动静那张卡的最早报错。注意核对代理记录时，必须把同一条请求的片段编号对上——光看到“代理收到过数据”，那可能只是响应头、保活心跳或别人的请求。

```wiki-diagram
file: inference-troubleshooting-experiment
```

在真实机房里，通常靠三个主键把分散在不同进程里的记录串成一条线：用 **request ID（请求编号）** 认出同一条请求，用 **step ID（执行步号）** 认出同车计算的那一批，用 **rank（分布式卡号/进程编号）** 分清哪张计算卡在干活。默认日志未必把三者打全，缺哪一项就在复现环境补哪一项；进程和函数的对应关系见[请求调用链](request-call-chain.md)，现场采集动作表见[性能贯穿样例](inference-performance-walkthrough.md#现场怎样拿到这些记录)。

## 现场实操：交互式排障工作台

手里一旦拿到第一份现场文本——比如多卡交错刷屏的 **`EI0002`**（昇腾多卡通信 HCCL 在算子执行期等对端通知超时）、**`EI0006`**（HCCL 通信域建链阶段 Socket 超时，对端提前崩溃退出时也会连带触发）、进程突然消失留下的**退出码 `137`**（常见 shell 按 `128 + 9` 折算的 `SIGKILL` 强杀信号），或者一份 `curl /metrics` 监控快照——可以直接粘贴到下方速查面板，立刻剥离次生超时假象、揪出最早出错的那张卡并给出下一条取证命令。

如果你想把多机日志放进完整的 **[报错与排障工作台](#/tools?tab=troubleshoot&fromPage=inference-troubleshooting)**，那里不仅提供 6 类典型阻塞的教学时序对照，还内置了**首错 Rank 3D 多机拓扑标红回放**——能直接在 3D 机柜与多卡互联视图上高亮出最早崩溃的那张卡以及被它拖垮的通信域。

```wiki-tool
tool: troubleshoot-workbench
mode: logs
title: 报错日志与 /metrics 速查面板
summary: 粘贴报错日志、HCCL 错误码或 /metrics 快照，即时定位最早异常卡与下一条取证命令。
```

## 按已经确认的阶段继续查

顺着下面十条分诊路线往下查之前，先给自己留好“案发现场快照”：模型与分词器标识、实际安装版本和文件路径、完整启动命令、最终生效配置、原始输入以及第一处异常的上下文。多卡部署务必把同期所有卡的日志收齐，版本升级务必保留升级前后的对照；之后每次验证**只主动改一个条件**，并留意它连带改变了哪些路径。

| 现象归类 | 先拿哪一份最小首取证据 | 优先分流去向 |
| --- | --- | --- |
| 启动/加载失败 | Worker 最后一条成功里程碑、首处报错栈、退出码与安装包路径 | [NPUWorker 启动](npu-worker-lifecycle.md)、[插件注册](platform-plugin-registration.md) |
| 延迟/吞吐/长尾 | `/metrics` 中的 KV 缓存占比、等待队列数、引擎 `TTFT`（首词时延）与 `ITL`（词间间隔） | [性能排障](inference-performance-troubleshooting.md)、[Roofline 与指标](roofline-and-metrics.md) |
| 内存与容量 | `dmesg`/`OOMKilled`（主机或容器内存溢出强杀标志）+ 启动各阶段显存 + 运行期抢占次数 | [显存探测](kv-cache-memory-profiling.md)、[设备内存](device-memory.md) |
| 输出与数值异常 | 模板展开后的输入 token 编号、生效采样参数、输出编号与结束原因 | [输出正确性排障](inference-correctness-troubleshooting.md) |
| 图捕获与算子失败 | 失败前输入形状/精度、生效图模式与关闭图模式的逐算子对照 | [ACL Graph](acl-graph.md)、[NPUGraph-ex](npugraph-ex.md) |
| 分布式通信超时 | 全组各卡按时间戳合并的前序日志与昇腾底层日志 `plog` + 链路预检 | [HCCL 通信](cann-hccl.md)、[集合通信](collective-communication.md) |
| 缓存与 P/D 分离 | 前缀复用命中记录、发送端/接收端请求映射与传输连接器状态 | [Prefix Caching](prefix-caching.md)、[PD 分离](pd-disaggregation.md)、[Mooncake](mooncake-connector.md) |
| 接口/流式/解析 | 直连服务的原始流式片段 vs 代理与客户端收到的内容 | [API 入口](api-server-entry.md)、[流式输出](streaming-output.md)、[结构化输出](structured-output.md) |
| 长运行卡死/取消 | 连续活动请求数、完成计数、进程存活状态与取消后的块释放记录 | [请求收尾](request-teardown.md)、[容量与恢复案例](inference-capacity-and-reliability.md) |
| 版本与配置回归 | 升级前后 commit、安装路径与每进程最终生效的 `AscendConfig` | [配置系统](ascend-config-system.md)、[补丁系统](ascend-patch-system.md) |

### 启动、依赖与加载：还没到接请求这一步

服务还没亮起监听端口就退出了，最忌讳盯着最后一行泛泛的报错猜参数。先补齐三件事：顺着 [NPUWorker 启动顺序](npu-worker-lifecycle.md) 找到最后一条成功里程碑（比如“权重刚加载完，还没进显存试跑”）；留住第一处报错栈和出错卡号（多卡一定顺手收齐其他卡的同期日志）；确认实际跑起来的是哪份安装包和驱动（版本号一样，环境里装了两份包、导错路径的事在现场屡见不鲜）。

很多“一启动就报错”其实是在硬件档位与精度校验时主动拦下来的。例如在 `v0.30.0` 下，Atlas 300I DUO（`310P`）属于兼容性硬件档位，不支持 `bfloat16`（16 位脑浮点）与原生 `FP8`（8 位浮点），必须显式传入 `--dtype float16`（16 位半精度浮点）或 **ModelSlim**（昇腾离线量化压缩工具）导出的量化权重；再比如给普通 **GQA**（分组查询注意力）模型开 `--kv-cache-dtype int8` 时，需要离线静态校准好的 **C8 scale**（INT8 KV 缓存量化缩放因子），缺了它就会在注意力层直接抛出 `ValueError`。

还有一种特别容易让人走错方向的启动崩溃：日志戛然而止，进程悄无声息退掉，只留下一句退出码 `137`（或子进程 `exitcode: -9`）。**退出码 `137` 是操作系统发出的 `SIGKILL` 强杀信号，它本身绝不能证明昇腾 NPU 显存不够**——绝大多数时候是宿主机内存或容器内存限额被打爆了，或者是外部编排探针把它杀掉了。遇到 `137`，务必先走[进程退出的三步检查](device-memory.md#进程突然退出先查哪三件事)查 `dmesg`、**`cgroup`**（Linux 容器资源控制组）下的 `memory.events` 与 `OOMKilled`，排除主机侧限制后再查卡上显存。定位到具体阶段后，在隔离环境用最小配置复现，跑通后再一项项加回，把真正触发故障的开关揪出来。

### 延迟、吞吐与长尾：请求能完成，但等得不合适

服务明明能吐出正常回答，用户却抱怨首字慢、回答中途卡顿或并发一高就雪崩。动手调参之前，先对齐大家嘴里说的是哪一把尺子（详见[敲下回车之后](request-journey.md#第一程敲下回车到首字上屏ttfb--ttft--ttfc--ttfa-各量哪一段)与[推理测量](inference-benchmarking.md)）：引擎内部的 **`TTFT`**（Time to First Token，首词元时延）只量请求进门到产出第 1 个输出 token 的耗时，不包含公网往返和客户端把多字节汉字拼出来上屏的 **`TTFC / TTFVT`**（首可见字符时延），更不等同于网关刚回 HTTP 头的 **`TTFB`**（首字节时延）或思考模型跳出 `<think>` 后的 **`TTFA`**（首答案时延）。

在 `v0.30.0` 下，一份简单的 `/metrics` 快照就能帮你把线上最常见的两类“慢”一刀切开：

- **显存缓存枯竭型（调度抢占风暴）**：监控里 `vllm:kv_cache_usage_perc` 长期顶在 `0.95` 以上，同时 `vllm:num_preemptions`（抢占次数）一路攀升、`vllm:num_requests_waiting > 0`。底层触发抢占并不是写死 `0.95` 这条线，而是调度器给在跑请求继续借 KV 块时拿不到空槽，并且当前没有挂起待释放的传输块、队尾又存在可立刻回收块的请求，只能忍痛暂停队尾请求、腾出块给前面的人先跑完，等有空位再把被暂停的请求拉回来重算。
- **缓存很空却依然很慢（排除排队与容量）**：如果 KV 占比很低、等待队列也是 `0`，说明机器根本没挤满，此时按慢在首字还是慢在吐字分两路查：
  - **首字 `TTFT` 偏高**：先看是不是超长提示词把单步打满，查 [Chunked Prefill](chunked-prefill.md) 单步预算；其次排查有没有误留调试日志 `VLLM_LOGGING_LEVEL=DEBUG`——它会让每一步都额外去读显存分配器状态并在图回放时逐个张量校验指针（在 `Ascend 910B3` 实测里，`Qwen3-8B` 八卡单并发下仅这一项误留就把 `TTFT` 从 `139.07 ms` 拖到 `193.98 ms`，足足慢了 `+39.48%`）。
  - **吐字间隔 `ITL` / 平均单词耗时 `TPOT` 偏高**：优先检查是不是误加了 `--enforce-eager`（关闭静态图模式），让 CPU 每一步都得逐个算子往 NPU 喂指令——在实测的 `Qwen3-30B-A3B` 对比中，误走逐算子模式会把单并发 `TPOT` 从 `77.90 ms` 放大到 `307.83 ms`；此外也要核对是否踩中了盲目扩 **TP**（张量并行，把单层权重切分到多张卡）导致的通信反噬（完整实测数据见 [Ascend 910B3 真机实测基线](../sources/ascend-910b3-measured-baseline.md)）。

明确慢在排队、执行还是返回后，保持输入和流量不变，一次只调一个变量，确认那一段耗时和端到端体验同步改善。详细分支实验见[性能排障](inference-performance-troubleshooting.md)。

### 内存与容量：先分清在哪个时点装不下

看到“内存不足”四个字，切忌上来就猛调 `--gpu-memory-utilization`。先划清第一道楚河汉界：**是宿主机/容器内存（DRAM）爆了，还是昇腾计算卡显存（HBM）爆了？** 如果进程直接以退出码 `137` 消失，先顺着[主机与容器内存判别](device-memory.md#主机还有空闲为什么容器里的进程先被终止)与[主机内存与大页](host-memory-and-hugepages.md)把主机层排除掉。

确认问题确实发生在昇腾卡显存（HBM）一侧后，沿着从冷启动到稳定服务的四个连续时点逐个核对——这四个出口吃掉的是四笔完全不同的账，修法也截然不同：

```wiki-diagram
file: troubleshooting-fig-memory-triage
```

1. **出口 ① 启动前显存摸底就被拒（`init_snapshot`）**：还没开始加载权重，进程就发现当前卡上空闲显存比你要求的 `gpu_memory_utilization × 总显存` 还小，直接抛 `ValueError` 退出。八成是卡上躺着上次没退干净的僵尸进程或别的混布任务，第一步先敲 `npu-smi info` 看谁占着卡。
2. **出口 ② 加载权重或试跑摸峰期爆显存（`profile_run`）**：先看报错栈停在加载权重还是试跑前向。如果连权重还没装完就爆，说明单卡本来就装不下这么大权重（优先扩多卡切分 TP 或换低比特量化）；但也要留意：运行器初始化时会按你填的批预算（`max_num_batched_tokens` 与 `max_num_seqs`）提前圈出一块持久输入缓冲，开 **LoRA**（低秩微调适配器）时还会按批预算建索引表，而 `profile_run` 试跑则是按整批上限模拟一次假前向来测激活峰值。所以死在初始化缓冲、LoRA 建表或试跑峰值时，**先收紧批预算和并发上限**往往立竿见影，不必盲目大砍模型上下文长度。
3. **出口 ③ KV 缓存池划完之后的录图期爆显存（`capture_model`）**：最容易迷惑人的坑就在这里——权重装完了，KV 池也顺利划好了，偏偏最后录 **ACLGraph**（昇腾静态计算图）时崩了。原因是你把 `--gpu-memory-utilization`（$u$）拉得太满，留给图捕获内存池和 **CANN**（昇腾异构计算架构）底层工作区的表外余量 $F - u \times T$（空卡时就是 $(1 - u) \times T$）被吃空了。此时应适度下调 $u$（比如从 `0.90` 降到 `0.82`）；注意只有在成功录图（或跳过录图）且没手动传字节上限时，日志才会印出建议的 KV 字节数（日志文字误印成 `--kv-cache-memory=`，正式命令行参数应写 `--kv-cache-memory-bytes`），录图途中崩掉是看不到那行建议日志的。
4. **出口 ④ 运行期 KV 池顶满抢占 vs 真内存泄漏**：线上跑起来后，请求一结束你会发现 `npu-smi` 里的已用显存并没有掉下来——别慌，这叫**显存池复用**（PyTorch 缓存分配器和分页 KV 池把空块留在手里等着给下一条请求用，并不退给操作系统）。判断是不是真泄漏，要同时看活跃请求数和空闲 KV 块数：只有在相同并发、相同稳态时点下，已结束请求的块长期不归还、空闲块一路单调下跌，才按[请求收尾](request-teardown.md)追未释放引用。

换了量化方案、模型长度或缓存格式后，单块字节数和非缓存开销都会变，不能直接把旧部署的块数套过来；`v0.30.0` 标准主基线按 `Qwen3-8B` / `Qwen3-30B-A3B` 口径在[显存探测](kv-cache-memory-profiling.md)核账，历史双机 GLM 预算见[GLM 双机显存预算](glm-5-3-flash-two-node.md#剩下的显存变成多少-kv-cache)。

### 输出与数值：先找第一处不同

遇到乱码、复读机、空输出、同一句提问每次结果不对劲或出现 `NaN`（无效数值），千万不要一眼看到乱码就拍板“量化坏了”。文本、token 编号和模型打分是三个完全不同的层面——**屏幕上看起来一样的提示词，套完聊天模板后送进模型的 token 编号未必一样**。先比对展开后的输入 token 编号，再固定采样参数（如温度设为 `0` 做贪心解码）排除随机性，接着在同一段前缀下找出输出编号第一次分叉的位置：编号一致但显示乱码，查反分词和流式拼包；编号本身就分叉了，再对照[输出正确性排障](inference-correctness-troubleshooting.md)二分排查缓存、图模式与量化。

### 编译、图与算子：配置启用后，实际走了什么

昇腾推理默认用 **graph mode（图模式）** 把固定形状的计算过程预先录下来反复回放，省去 CPU 逐个下发算子的开销；而 **eager（逐算子模式）** 则是每步由主机现算现发（主机下发队列与运行时边界见[昇腾运行时与调优](ascend-runtime-and-tuning.md)）。遇到图捕获失败、频繁重编译或算子报形状/精度不支持，先留住报错前的输入形状、数据类型与实际生效图模式，顺着[图模式分层](graph-mode-layer.md)定界。

在 `v0.30.0` 下有两条高频硬边界最容易撞车：一是 **FA3**（第三代融合注意力算子）后端不支持叠加 `FULL_DECODE_ONLY` 整图捕获，强行混开会直接抛 `ValueError`；二是当硬件档案里没有 `NPUGRAPH_EX` 能力时（比如 `310P`），启动校验只会打一条警告并**静默关闭** `enable_npugraph_ex`、`enable_static_kernel` 和 `enable_super_kernel`——所以命令行写了参数且没报错，不代表它真的在跑。定位时可以固定输入，拿正常图模式和 `--enforce-eager` 做二分对照：只在图模式崩，就把范围锁在录图/回放及路径差异上（再分查 [ACLGraph](acl-graph.md) 与 [NPUGraph-ex](npugraph-ex.md)），但关图跑通只是定位手段，绝不能拿关图后的速度当性能结论。

### 分布式通信：区分交换慢和有人没到

多机部署第一次起服或改完网络配置，先按 [HCCL 设备网络预检](cann-hccl.md#启动多机前先检查哪一层网络) 把主机 IP、API 端口和 NPU 业务网卡连通性各自测通，再进推理排障。

一旦线上出现多卡通信超时或卡顿，脑子里立刻浮现一个基本常识：**集合通信就像大家约好在门口集合再一起出发——日志里喊“等超时了”的卡，往往是准时到场却被放鸽子的受害者。** 多卡通信慢或超时，背后其实是三条截然不同的时间线：

```wiki-diagram
file: troubleshooting-fig-first-fault
```

现场务必严格按 **A → B → C** 的顺序收敛，绝不能一见超时就先找网管换光模块：

1. **先排分支 A（揪出最早崩溃的“首错卡”）**：某张卡在前序算子或录图期就崩溃退出了，压根没走到集合屏障，导致其余正常卡苦等到超时，满屏刷出次生 **`EI0002`**（执行期等对端通知超时 / `HCCL_E_WAIT_TIMEOUT`）或 **`EI0006`**（建链阶段等对端 Socket 超时）。此时必须把全组所有节点的日志和 CANN 底层 `plog` 按时间戳合并排序，往前翻出时间最早的那条主报错——别默认盯着 Rank 0 看。
2. **再区分分支 B 与 C（有人迟到 vs 网络真慢）**：如果全组没有任何报错，只是通信耗时特别长，就去对比各张卡在设备侧真正抵达屏障的时刻。某张卡因为数据并行流量分偏了、MoE 专家热点挤爆了或者 Python 垃圾回收卡了一下而迟到，早到的卡干等它的时间全都会被算进通信耗时里；只有确认全员几乎同时抵达屏障、数据交换本身依然很慢，才落到分支 C，用匹配拓扑和消息规模的 `hccn_tool` / `hccl_test` 查链路，并继续核对真实并发负载下的带宽竞争（机制见[集合通信](collective-communication.md)与[性能分析](inference-performance-analysis.md)）。

### 缓存和分离部署：命中、可用、传到，是三件事

遇到前缀缓存命中率不对、输出串状态或 PD 分离（把预填充和逐词生成拆到不同机器跑）卡在传输上，要把三件事拆开查：**缓存键有没有命中、命中的数据此刻可不可用、跨机传输有没有送达确认**。例如在 `v0.30.0` 下，GQA 模型配 `MooncakeConnector` 时不支持同时开 C8 KV 量化，启动校验会直接拦下。

定位时固定输入跑冷、热两遍，确认不仅有“命中日志”，而且实际重算 token 数真的减少了；分离部署则核对发送端、接收端的请求映射与完成信号，把问题锁定在本地复用还是外部连接器交接，再分别进入 [Prefix Caching](prefix-caching.md)、[PD 分离](pd-disaggregation.md)、[Mooncake](mooncake-connector.md) 或[分层卸载](kv-cache-layerwise-offload.md)。想看“命中数一样多、第二次首字却更慢”的完整拆解，可对照 [DeepSeek 生产案例](deepseek-serving-case.md#命中一样多为什么第二次首字更慢)。

### 接口与服务能力：结果在哪一层变得不可用

流式半路断开、输出 JSON 缺括号、工具调用没解析出来或多模态图片被拒时，先留齐 HTTP 状态码、原始请求体、直连服务抓到的原始流式片段、结束原因和最终客户端内容。注意区分两道不同的工序：**结构化输出**是在生成阶段直接卡死词表约束模型能选哪些 token，而**工具解析器**是在生成之后把文本切分成结构化调用字段；多模态请求如果进门后视觉编码很慢或反复重算，另转[多模态特征缓存](multimodal-encoder-cache.md)。固定同一输入先直连服务对比代理与客户端：原始流完整而前端缺失就追传输与解析，入口被拒查[API 入口](api-server-entry.md)，约束失效查[结构化输出](structured-output.md)，增量切包查[流式输出](streaming-output.md)。

### 长运行与恢复：停止前后，谁还持有这条请求

服务跑着跑着卡死、用户点了停止生成但卡上还在空算、或者缩容排空下不去，先分清两件事：**是还有活在推进只是很慢，还是所有相关进度彻底停摆了？** 连续记录活跃请求数、完成计数、设备进度、各进程存活状态以及第一个停住的时间点。测试取消时，在隔离环境对单条可追踪请求发起断连，按[请求收尾](request-teardown.md)逐段核对前端取消通知、引擎中止与 KV 块引用归还。重启后暂时好了只说明状态被清空，不算找到根因；涉及缩扩容、实例下线与净消化能力评估转[容量与恢复案例](inference-capacity-and-reliability.md)，涉及 RFork 零拷贝快载协议转[RFork 排障专页](rfork-troubleshooting.md)。

### 版本与配置回归：同一命令不等于同一路径

升级版本后变慢、输出变了或参数看起来没起作用，先留好升级前后的精确 commit、安装包路径、镜像、启动日志和每进程最终生效配置。在 `v0.30.0` 下，`AscendConfig` 对 `--additional-config` 开了严格校验，正常环境下拼错配置键会直接拒跑；但**如果当前 Python 环境里能找到 `vllm_omni` 包**，初始化逻辑会在校验前打一条警告并把未知顶层键剥掉，服务依然继续启动。再加上前文提到的硬件档位静默降级，“命令没报错”绝不等于目标特性真的生效了。务必先对照[配置系统](ascend-config-system.md)核实生效值，再查[补丁系统](ascend-patch-system.md)是否替换了对应实现；切忌把新版本的参数硬贴回旧版本环境当修复。

### Ascend 910B3 真机高频报错与 DEBUG 延迟陷阱速查

把 `Ascend 910B3`（`v0.30.0`）单卡与八卡实机复现的五份高频故障标本与调试日志税汇成速查表（完整实机记录见 [Ascend 910B3 真机实测基线](../sources/ascend-910b3-measured-baseline.md)）：

| 实机故障标本 / 现象 | 首错栈位置与关键特征 | 易混淆陷阱与一步处置动作 |
| --- | --- | --- |
| **1. `u=0.90` 录图期 FIA（融合增量注意力算子）显存溢出** | 顺利通过试跑（如 `Qwen3-0.6B` 划出 `53.47 GiB` KV）和 35 档分段图后，在 `FULL` 第 `1/35` 档的融合注意力算子里申请 `1.98 GiB` > 剩余 `1.71 GiB` 抛 `NPU out of memory` | 并非试跑失败；录图崩掉不会输出建议字节日志，直接下调 `--gpu-memory-utilization`（如 `0.82`），成功录图后再按正式参数 `--kv-cache-memory-bytes` 固化（见 [ACL Graph](acl-graph.md)） |
| **2. Sleep 唤醒 `FRACTAL_NZ` 拦截** | 唤醒接口 `wake_up()` 抛 `ValueError: FRACTAL_NZ mode is enabled...` | 普通 BF16 权重在默认 `weight_nz_mode=1` 下并未转分形排布，但唤醒守卫只要非零即拒；显式传 `'{"weight_nz_mode":0}'`（见 [Sleep Mode](sleep-mode.md)） |
| **3. PD 分离 `TP_P % TP_D != 0`** | 如 Prefill 用 2 卡、Decode 用 4 卡，校验触发 `ValidationError`（`Prefill TP size must be divisible by Decode TP size.`） | 对齐两端张量并行度，保证 Prefill TP 能被 Decode TP 整除（见 [PD 分离](pd-disaggregation.md)） |
| **4. `MooncakeConnectorV2` 配 `kv_both`** | 解析为拉取连接器后在 worker 抛 `ValueError: Mooncake worker requires exactly one KV transfer role, got 'kv_both'` | 拆成独立 `kv_producer` 与 `kv_consumer`；注意正常日志里打印配置名或 `HCCL operator is 1836s` 绝不是报错（见 [Mooncake](mooncake-connector.md)） |
| **5. 未量化 GQA 传 `--kv-cache-dtype int8`** | 在注意力层抛 `ValueError: The current GQA‑related models adopt static quantization...`（含不换行连字符） | 属于缺少离线 C8 静态校准权重报错，区别于带 C8 权重配普通 Mooncake 的传输拦截（见 [KV cache 量化](kv-cache-quantization.md)） |
| **6. 误留 `VLLM_LOGGING_LEVEL=DEBUG`** | 不报错也不退出，但每步读分配器刷日志并在图回放时逐张量校验地址指针，`TP=8 c=1` 单样本 `TTFT` `+39.48%` | 压测与生产立刻切回 `VLLM_LOGGING_LEVEL=INFO`；不要误以为是每步调用设备同步接口（见 [设备内存](device-memory.md)） |

### CANN 与 AscendCL 高频数字错误码速查

外层 Python 报错常只停在笼统的 `synchronize stream failed` 或流同步超时 `AclrtSynchronizeStreamWithTimeout`，真正分清芯片计算异常、算子入参越界和图捕获限制的密码藏在底层数字错误码和 `plog` 日志里：

| 数字错误码与常见外层报错 | 官方定义 | 现场常见诱因（待日志核实） | 首取证据与下一步去向 |
| --- | --- | --- | --- |
| **`507015`**（`aicore exception` / `CheckSmmuFault` `retCode=0x26`） | **AI Core 执行异常**（区别于算术溢出码 `207003`） | 核函数访存未对齐、片上/全局显存越界或指令约束违例 | 进同 PID 的 `plog` 搜 `CheckSmmuFault`、`retCode=0x26` 和首处 `fault kernel_name`，转 [AI Core](ai-core.md) 或 [ACL Graph](acl-graph.md) |
| **`507034`**（`vector core timeout`） | **Vector Core 向量核执行超时** | 超长序列单步计算超阈值，或核内同步未释放 | 核对超长序列与单步批预算，多卡时同步按时间戳排 [HCCL 通信](cann-hccl.md) 慢卡拖尾 |
| **`507035`**（`vector core exception`） | **Vector Core 向量核执行异常** | 向量指令遇到特殊数值、分块偏移或片上缓冲越界 | 抓取 `plog` 里的 `vec error info` 与输入形状分布，转 [AI Core](ai-core.md) 与 [算子与 kernel](ops-and-kernels.md) |
| **`161002`**（`ACLNN_ERR_PARAM_INVALID`） | **`aclnn` 算子入参无效** | 输入输出精度、维度、步长或量化缩放因子不满足算子约束 | 查紧邻报错的 `aclGetRecentErrMsg` 明细，转 [算子与 kernel](ops-and-kernels.md) |
| **`107030`**（`CAPTURE_MODE_NOT_SUPPORT`） | **当前图捕获模式不支持该操作** | 录图流内混入受限同步或内存拷贝（部分算子仅打日志不中断推理） | 先核实服务是否真中断；若录图失败用 `--enforce-eager` 对照并转 [ACL Graph](acl-graph.md) |

## 多机与缩卡复现：哪些前提先不要改

排查跨卡或跨机等待时，先按实际生效的通信域（`TP` 张量并行、`DP` 数据并行、`EP` 专家并行、`PP` 流水线并行）锁定等待方与最早异常卡；开启跨组专家并行（EP）时，即便某个数据并行组此刻一条用户请求都没有，它也必须执行陪跑（dummy）步参与全局通信，千万别把这类等待直接当成前端堵塞。

想在测试环境复现线上问题时，记住：**缩小卡数、换小模型或改量化精度，都会连带改掉权重切分方式、静态图档位和算子路径**。因此务必先在原配置下把“最后正常在哪一步”的边界证据拿到手，再决定怎么精简复现；如果最小复现和线上条件有差异，要把差异坦诚写进结论。双机 16 卡（`TP8/DP2/EP16`）历史算例的排障后果归档于 [GLM-5.3-Flash 双机部署](glm-5-3-flash-two-node.md#这套部署给后面各章留下的后果)。

## 生产边界与防坑速查表

下面这张四卡时间轴一眼说清“为什么绝不能盯着末尾刷屏的通信超时乱查，而必须按时间戳反查 12 ms 首发故障的卡 3”，紧接着收束六条生产现场最高频的排障陷阱：

```wiki-diagram
file: troubleshooting-fig-myths
```

| 常见误判 / 线上陷阱 | 真实根因与边界条件 | 正确处置与下一步入口 |
| --- | --- | --- |
| **看到 `exitcode = -9` 或退出码 `137`，直接大砍 NPU KV 显存** | `137` 是操作系统 `SIGKILL` 强杀信号，常见诱因是宿主机/容器内存（DRAM）OOM 或探针驱逐；真正的昇腾显存不足会抛明确 Python 异常或启动预检拦截 | 先查 `dmesg`、cgroup `memory.events` 与 `OOMKilled`，确认非主机限制再查卡显存 |
| **多卡刷屏 `EI0002` 或 `EI0006`，就默认怪 Rank 0 或先换交换机** | `EI0002`（执行期等待超时）和 `EI0006`（建链期超时）都极易被单张早退崩溃卡连带触发，刷屏的往往是无辜受害卡 | 合并全组日志与 `plog` 按时间戳反查最早主错，或贴进[报错与排障工作台](#/tools?tab=troubleshoot&fromPage=inference-troubleshooting)用 3D 多机拓扑回放标红首错卡 |
| **加上 `--enforce-eager` 跑通了，就宣布故障已经修好** | 关图跑通只是完成二分隔离，证明问题落在录图/回放路径差异，绝非生产结案（关图会导致严重吐字退化） | 逐项加回对照修复根因，并回到原生产配置复测延迟与正确性 |
| **启动命令写了优化参数且没报错，以为功能肯定在跑** | 低档硬件（如 `310P`）会静默关闭融合图开关；环境装有 `vllm_omni` 时未知顶层配置键会被警告剥离而非直接拒跑 | 核对启动日志里每进程最终生效的 `AscendConfig` 与安装包实际路径 |
| **输出乱码直接甩锅量化，或日志里没看到就断定没执行** | 模板展开差异、反分词切包、采样参数都能引发乱码；日志缺失更可能只是日志级别或采集点未覆盖 | 先比对输入/输出 token 编号与采集覆盖面，再转[输出正确性排障](inference-correctness-troubleshooting.md) |
| **把教学示意图里的毫秒数或压测工具报错直接当硬件实测** | 示意图与工作台 6 类阻塞时序仅用来建立阶段定位直觉，不含具体机型实测耗时 | 现场定量验收必须回到实机日志、`/metrics` 与短窗口 profiling |

想在无卡环境下实战演练首错卡反查与高并发抢占雪崩定位，可直接进入 [故障实战闯关 · CASE-01（多卡超时假象与首错 Rank 3）](#/tools?tab=wargame&case=rank3-oom-ei0006&fromPage=inference-troubleshooting) 或 [CASE-03（高并发 `/metrics` 抢占雪崩）](#/tools?tab=wargame&case=metrics-preemption-avalanche&fromPage=inference-troubleshooting)。

## 对照源码

### 怎么开

排障没有“一开全亮”的万能开关——一次把所有调试开关全打开，反而会改变时序和显存占用，把原问题藏起来。按已确认阶段取最小现场证据的常用命令如下（多机复杂日志合并与跨时区去噪可直接粘贴到[报错与排障工作台](#/tools?tab=troubleshoot&fromPage=inference-troubleshooting)自动完成）：

```bash
# 1. 启动与显存四阶段里程碑速查（区分摸底预检 / 加载权重 / KV 池 / 录图）
grep -nE "Free memory on device|Loading model weights took|Model loading took|Available KV cache memory|capture_model|NPU out of memory" serve.log

# 2. 多机汇总日志按时间戳筛出最早主错（剔除纯次生 EI0002 / Notify 等待超时噪声）
grep -rnE "ERROR|CRITICAL|FATAL|OutOfMemoryError|NPU out of memory|507015|507034|507035|161002|EI0006" ./all_node_logs/ | grep -vE "EI0002|Notify.*timeout" | sort | head -n 40

# 3. 退出码 137 先查宿主机/容器内存 OOM，切勿直接砍 NPU KV
dmesg -T | grep -iE "killed process|oom-killer" | tail -n 20

# 4. 运行期采集 Prometheus /metrics（分流 KV 抢占风暴 vs 低 KV 高延迟）
curl -s http://127.0.0.1:8000/metrics | grep -E "vllm:(kv_cache_usage_perc|num_requests_running|num_requests_waiting|num_preemptions|time_to_first_token_seconds|inter_token_latency_seconds)"
```

如果请求能正常跑通但不知道时间卡在哪一段，继续按[贯穿样例的最小取证步骤](inference-performance-walkthrough.md#怎么开)收集请求、批次与设备轨迹。

### 源码位置与核验索引

本页以 `v0.30.0`（`vllm-ascend@c09d3e20` + `vllm@ced6857a`）为主基线（四版本演进差异见下方折叠切片）：

- **启动显存四阶段、Sleep 守卫与 DEBUG 日志开销**：`NPUWorker` 的 `init_snapshot` 初始空闲显存预检[C1]、`determine_available_memory` 中的 `profile_run` 峰值试跑[C2]、`compile_or_warm_up_model` 录图捕获与推荐 KV 字节日志（日志误印 `--kv-cache-memory=`，正式参数为 `--kv-cache-memory-bytes`）[C3]、`wake_up()` 对非零 `weight_nz_mode` 的 `FRACTAL_NZ` 拦截[C4]，以及 `execute_model` 在 `DEBUG` 级别下的每步分配器日志[C5]。
- **配置校验、硬件档位与兼容拦截**：`AscendConfig` 采用 Pydantic `extra="forbid"` 拒未知键及 PD/Mooncake 校验[C7]，`init_ascend_config` 在发现 `vllm_omni` 时警告剥离未知顶层键[C8]；`attention_v1.py` 拦截无静态 C8 校准权重的 GQA `int8` 配置[C9]，`fa3_v1.py` 拦截 FA3 叠加 `FULL_DECODE_ONLY`[C10]，`hardware_profile.py` 定义 `310P` 兼容档位并触发不支持特性的静默降级[C11]。
- **多卡超时、进程强退、调度抢占与收尾监控**：`platform.py` 在 `VLLM_EXECUTE_MODEL_TIMEOUT_SECONDS < 1836` 时自动抬升至 `3000s` 覆盖算子超时[C6]；上游 `utils.py` 汇总子进程退出码（`exitcode = -9`）[C12]，`scheduler.py` 判定 `allocate_slots` 返回 `None` 且无挂起 connector 释块时才触发抢占[C13]，`async_llm.py` 负责取消中止释放[C14]，`loggers.py` 注册 Prometheus 队列、缓存占比与时延指标[C15]。
- **官方文档与 `Ascend 910B3` 真机标本**：官方 Profiling 指南[S16]与 FAQ[S17]提供采集与排障索引；AscendCL Runtime 返回码[S18]、`aclnn` 返回码[S19]与 CANN 9.0 HCCL 错误码参考[S20]定义 `507015`/`507034`/`507035`/`161002`/`107030` 与 `EI0002`/`EI0006` 边界；`Ascend 910B3` 八卡扩展、`DEBUG` `+39.48%` 延迟对照与五份真实故障栈标本归档于真机实测基线[M21][M22]。
- **方法论与示意边界**：十类分诊与判别实验是基于上述机制组织的诊断方法[I]；抢占与表外余量 $F - u \times T$ 关系由源码与显存公式推出[D]；请求 R 的 30 秒超时与四卡 12 ms / 40 ms 时间轴为教学示意[A]，不代表目标硬件实测耗时。
