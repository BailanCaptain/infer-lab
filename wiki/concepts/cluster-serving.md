---
id: cluster-serving
title: 昇腾多实例集群部署与路由：DP 外部拉起、前缀感知分发与优雅摘流
type: concept
origin: direct
summary: >-
  面向昇腾多机多卡在线集群，对比外部 DP 协同与独立副本代理两类拓扑，拆解基于 /load、动态长度分桶与 ZMQ KVEventsConfig 的前缀感知路由，并对齐冷启动探针时序与 --shutdown-timeout 优雅摘流。
aliases:
  - 集群部署
  - 多实例路由
  - DP 外部拉起
  - 外部负载均衡
  - 前缀感知路由
  - KVEventsConfig
  - 优雅摘流
  - graceful drain
  - shutdown-timeout
  - startupProbe
  - readinessProbe
  - livenessProbe
  - enable_server_load_tracking
  - dynamic_bucket_load_balancer
chapters:
  - '13'
  - '19'
order: 25
sources:
  - 'vllm-ascend@c09d3e20:examples/external_online_dp/README.md#L1-L41'
  - 'vllm-ascend@c09d3e20:examples/external_online_dp/launch_online_dp.py#L8-L64'
  - 'vllm-ascend@c09d3e20:examples/external_online_dp/run_dp_template.sh#L1-L32'
  - 'vllm-ascend@c09d3e20:examples/dynamic_bucket_load_balancer/README.md#L1-L45'
  - 'vllm@ced6857a:vllm/entrypoints/cli/serve.py#L67-L148'
  - 'vllm@ced6857a:vllm/entrypoints/cli/serve.py#L179-L240'
  - 'vllm@ced6857a:vllm/entrypoints/launchers/dp_supervisor.py#L220-L329'
  - 'vllm@ced6857a:vllm/entrypoints/launchers/api_server/entry.py#L180-L202'
  - 'vllm@ced6857a:vllm/entrypoints/launchers/launcher.py#L124-L185'
  - 'vllm@ced6857a:vllm/config/vllm.py#L455-L460'
  - 'vllm@ced6857a:vllm/entrypoints/serve/instrumentator/health.py#L22-L33'
  - 'vllm@ced6857a:vllm/entrypoints/serve/instrumentator/basic.py#L30-L51'
  - 'vllm@ced6857a:vllm/entrypoints/serve/dev/rlhf/api_router.py#L29-L65'
  - 'vllm@ced6857a:vllm/config/kv_events.py#L10-L52'
  - 'vllm-ascend@2c59ff10:examples/external_online_dp/README.md#L1-L41'
  - 'vllm-ascend@2ed6cbba:examples/dynamic_bucket_load_balancer/README.md#L1-L40'
  - 'vllm-ascend@8d6180e2:examples/external_online_dp/README.md#L1-L41'
  - 'vllm@ced6857a:vllm/entrypoints/launchers/api_server/entry.py#L164-L201'
  - 'vllm@ced6857a:vllm/entrypoints/launchers/launcher.py#L212-L277'
  - 'vllm@0fc695fc:vllm/entrypoints/openai/dp_supervisor.py#L274-L310'
  - 'vllm@568afb3a:vllm/entrypoints/openai/dp_supervisor.py#L284-L323'
verified:
  - releases/v0.23.0
  - releases/v0.26.0rc
  - releases/v0.30.0
  - main
evidence: C
relations:
  - to: cluster-infrastructure-and-storage
    kind: builds-on
    note: 先建立物理机房 42U 机柜功耗、三平面网络隔离与共享存储惊群瓶颈的底层认知，再在本页编排多实例 K8s 代理与冷启动探针
  - to: data-parallel
    kind: builds-on
    note: 先理解 DP 组内通信与 MoE 跨 DP 共享 EP 的基本机制，再在本页决策采用外部 DP 还是独立副本
  - to: dp-request-routing
    kind: builds-on
    note: 单个多 DP 引擎内部的请求分配策略见该页，本页面向跨进程/跨节点集群级代理与健康探测
  - to: prefix-caching
    kind: builds-on
    note: 结合块级自动前缀缓存机制，理解为什么集群路由需要前缀亲和与 KVEventsConfig 事件同步
  - to: npu-worker-lifecycle
    kind: builds-on
    note: 了解昇腾权重转 NZ 与 ACL Graph 录图耗时来源，才能合理设置 K8s startupProbe 宽限窗口
  - to: pd-disaggregation
    kind: alternative-to
    note: 本页采用同质多副本或外部 DP 集群编排；超大规模长上下文场景将 Prefill 与 Decode 拆池部署并经 Mooncake 传输 KV 是另一种集群架构解法
  - to: inference-capacity-and-reliability
    kind: builds-on
    note: 结合该页的 SLA 与监控指标字典，建立集群级扩缩容与告警联动
contradicts: []
updated: '2026-11-27'
---

当单台昇腾服务器的 8 张或 16 张 NPU 已经跑满，或者线上需要多**副本**（各自能独立对外接单的推理服务实例）高可用与滚动发布时，工程重心会从“调优单条 `vllm serve` 命令”转向**多实例集群编排**。把单机服务搬上 Kubernetes 或多机网关时，团队常踩三类生产事故：

- **选错 DP 协同模式**：不分稠密（Dense）模型与混合专家（MoE）模型，盲目把所有实例耦进同一个 **DP**（Data Parallel，数据并行）通信组，失去**独立故障边界**（单个进程异常不波及其他副本的隔离边界），导致一个 **DP rank**（数据并行组内的单个引擎分片编号）故障拖垮整组；
- **盲目轮询打散缓存**：用普通随机或轮询负载均衡打散多轮对话，让块级历史缓存（KV cache）命中率骤降；
- **探针与摘流未适配**：未给**冷启动**（从进程拉起到权重加载、可选格式转换与图捕获完成并开始接单的过程）留出启动探针窗口，导致 Pod 被反复误杀。同时忽视 `--shutdown-timeout` 默认值 `0` 的立即中止（`abort`）行为，发版做**优雅摘流**（draining，先停接新流量、等在途请求吐完再退出）时直接掐断响应。

本页围绕四大工程支柱——**外部 DP 协同 vs 独立多实例代理、KV 与前缀感知路由、冷启动探针时序、优雅摘流**——给出与 `vLLM Ascend v0.30.0`（配套 `vLLM v0.30.0`）源码对齐的编排规范。如果你想先补齐底层物理机房的 42U 机柜功耗、三平面网络隔离（Scale-up / RoCEv2 参数面 / 业务存储面）与 NAS / 并行存储惊群原理，建议先读 [大规模推理集群基础设施](cluster-infrastructure-and-storage.md)，或直接 [查看 3D 42U 机柜背面理线与光口汇聚](#/hardware?vendor=ascend&model=atlas-800t-a2&level=0&rear=1)。

```wiki-diagram
file: cluster-fig-routing-and-probes
```

## 模式选型：DP 外部拉起 vs 独立多实例代理

把多张卡或多台机器上的服务组织起来有两条架构路线。核心判据只有一条：**各实例之间是否必须共享跨卡 MoE 专家并行（EP）通信组**（把全部路由专家拆到多张卡共同持有的集合通信域）。

| 对比维度 | 模式 A：外部 DP 协同（External DP Launcher / LB） | 模式 B：独立多实例代理（Multi-Instance Proxy） |
|---|---|---|
| 典型适用模型 | **大规模 MoE + EP**（如多机 `EP16/EP32` 需要跨 DP rank 共享专家通信组，见 [数据并行](data-parallel.md)） | **Dense 模型**（如 `Qwen3-8B`）或单实例内即可装下全部专家的独立副本 |
| 启动与进程拓扑 | 各 rank 配 `--data-parallel-size`、`--data-parallel-rank`、`--data-parallel-address`、`--data-parallel-rpc-port` 协同拉起；可按逐 rank `--data-parallel-external-lb`、从节点 `--headless` 无 API，或单节点多端口 `--data-parallel-multi-port-external-lb`（`DPSupervisor`）运行 | 每个副本运行完全独立的 `vllm serve` 进程，彼此**没有跨实例 HCCL 通信组**，前端挂统一网关（Nginx / Envoy / 推理路由代理） |
| 故障爆炸半径与扩缩容 | 任一 DP rank 异常可能阻断全局 EP/DP 同步步调，通常需按整组重建或扩缩 | **独立故障边界**：单实例崩溃立刻从网关摘除，按单副本粒度独立弹性扩缩 |
| 流量分发重点 | 须由外部 LB 均衡各 DP rank 负载，减少空 rank 陪跑开销（参见 [DP 请求路由](dp-request-routing.md)） | 网关可自由组合**前缀亲和、实时负载感知与长短请求分桶隔离** |

## KV 缓存与前缀感知路由：别让轮询毁掉前缀命中率

先用同一用户连续两轮对话看清路由与**首字时延（TTFT）**、**块缓存**的关系：第 1 轮在副本 1 算完后，历史词元按固定块写入副本 1 的 [自动前缀缓存（Prefix Caching）](prefix-caching.md)；第 2 轮若仍路由回副本 1，直接复用已有块、只算新增提问，TTFT 很短；若被普通轮询发往尚未持有这些块的副本 2，就得把第 1 轮历史重新 Prefill 一遍。

路由策略对缓存命中率的影响取决于前缀分布与淘汰边界：
- **全局热共享系统前缀**：若全站共用同一段系统提示词且已在全部 `N` 个副本铺满驻留，轮询落到任一副本都能命中这段公共前缀；但冷启动初期公共前缀尚未铺满各副本时，仍会产生重复计算。
- **独立多轮会话前缀与 $1/N$ 放置概率的条件**：多模态对话中重复图片的[多模态特征缓存](multimodal-encoder-cache.md)与文本块缓存一样驻留在单副本内，且两类命中率须分开观测。仅当下一轮请求等概率落入 `N` 个候选副本、且恰好只有 1 个热副本仍完整保留该会话可命中块时，单次路由重回该热副本的**放置概率**才是 $1/N$（确定性轮询的实际落点还受全局并发请求流交错影响，且块级命中率不同于整段会话放置概率）。若热块已被容量淘汰驱逐，或网关按“最少连接数”把同一会话推向更空闲的冷副本，即使固定副本或轮询也会失命。

生产级推理网关通常联合消费三种引擎信号：

1. **实时负载探测（`GET /load`）**：API Server 内置 `/load` 端点返回 `{"server_load": ...}`。配套开关 `--enable-server-load-tracking` 四版默认均为 `False`，未开启时该值恒为 `0`。开启后，它统计挂载了负载计数包装器的推理接口（如 `/v1/chat/completions`、`/v1/completions`、`/v1/responses`）上当前未结束的请求数；流式响应要等完整流结束才递减。冷请求或前缀命中打平时，网关优先选 `server_load` 最低的副本。
2. **基于 `KVEventsConfig` 的块事件广播与可选重放**：前缀哈希路由怕“索引以为块还在，实际早被 **LRU**（最近最少使用淘汰）驱逐”。开启 `enable_kv_cache_events=True` 后，引擎默认通过 **ZMQ**（ZeroMQ 消息队列）在 `endpoint="tcp://*:5557"` 实时发布块写入与驱逐事件。**注意四版默认 `replay_endpoint=None`，仅显式配置 `replay_endpoint` 时才启用最近 `buffer_steps=10_000` 步的断线重放**；当慢消费者积压超过 `max_queue_size=100_000` 或 ZMQ 高水位 `hwm=100_000` 时会丢弃事件，外部索引须支持降级或重建，且同机多副本必须分配互不冲突的发布与重放端口。
3. **动态长度分桶路由（`dynamic_bucket_load_balancer`）**：在 `examples/dynamic_bucket_load_balancer/` 示例中，代理把后端池拆成短请求组与长请求组。短组配较小的 `max-model-len` 保低时延，长组配大容量 KV 池隔离长 Prefill 阻塞；请求先按长度映射标准桶，再按邻居桶负载差与长度亲和因子动态重定向。

## 长冷启动录图期的 `/health` 探针护栏

昇腾大模型的冷启动往往比传统 Web 服务长。启动流程依次走过权重加载、按需权重转 **`FRACTAL_NZ`**（昇腾芯片偏好的分形权重排布，是否执行视量化与配置而定）、算子初始化与 HCCL 建链（编译缓存与建链超时见[昇腾运行时与调优](ascend-runtime-and-tuning.md)）、`profile_run()` 测显存以及开启图模式时的多档 **ACL Graph** / `npugraph_ex` 捕获（见 [NPUWorker 启动](npu-worker-lifecycle.md)）。在 [Ascend 910B3 真机实测基线](../sources/ascend-910b3-measured-baseline.md)中，单卡 `Qwen3-8B` 完整冷启动约 `95.83 s`，八卡 `Qwen3-30B-A3B` 仅 `ACLGraph` 录图一步即耗时 `83 s`；实际总时长随模型体积、存储带宽与捕获档位数变化，须在目标环境实测。

对照 `vLLM v0.30.0` 源码 `api_server/entry.py`、`launcher.py` 与 `dp_supervisor.py`，单实例与聚合监管器在启动期的端口与探针行为有五处关键边界：
1. **单实例先行绑定套接字**：进程启动初调用 `setup_server()` 提前创建并 `sock.bind` 服务端口，但此时 Uvicorn 尚未启动处理请求。
2. **完成引擎初始化后才服务 HTTP**：`run_server_worker()` 先跑完 `build_async_engine_client()`（含权重加载与图捕获），完成后才调用 `build_and_serve()` 开始响应 HTTP。
3. **单实例 `/health` 状态码**：HTTP 启动后，`GET /health` 调用 `await client.check_health()`，引擎正常返回 `200`，核心崩溃抛 `EngineDeadError` 时返回 `503`。
4. **多端口外部 DP（`DPSupervisor`）延后监听**：在 `--data-parallel-multi-port-external-lb` 模式下，`v0.30.0` 与 `main`（自 `v0.26.0rc` 起）的 `DPSupervisor` 先拉起并探查各子 DP Server，**等全部子服务就绪通过后才调用 `_start_server()` 监听聚合探针端口**（冷启动期间聚合端口尚无 HTTP 服务应答，不同于 `v0.23.0` 配套 `0fc695fc` 先开端口返 `503` 的早期实现）；开始监听后，`/health`、`/ready` 与 `/readyz` 按 `is_ready` 返回 `200`，收到退出信号或子进程失活置位后返回 `503`。

因此，在 Kubernetes 或容器编排中建议配置三层探针护栏：

- **独立配置长窗口 `startupProbe`（启动探针）**：将 `failureThreshold × periodSeconds` 设在实测最慢冷启动加安全余量之上（例如示例预算 `60 × 10 s = 600 s`）。`startupProbe` 通过前，Kubernetes 会抑制存活与就绪检查，避免把未开始应答 HTTP 的实例当死进程重启。
- **`readinessProbe`（就绪探针）指向 `/health`**：Kubernetes HTTP 探针将 `200`–`399` 判为成功、`503` 或连接拒绝判为失败；连续达到失败阈值并完成 EndpointSlice 传播后，Service 与网关才会停止向该 Pod 导流。
- **`livenessProbe`（存活探针）留出合理超时与失败阈值**：防止长 Prefill 造成事件循环短暂抖动时被误杀重启，触发新一轮冷启动。

## 滚动发布与缩容：别被默认 `--shutdown-timeout 0` 直接掐断请求

线上发版或缩容最隐蔽的坑藏在 `vLLM` 的默认退出策略里。四版源码中 `VllmConfig.shutdown_timeout`（命令行 `--shutdown-timeout`）**默认值均为 `0`**。`launcher.py` 的 `handle_shutdown()` 收到 `SIGINT` 或 `SIGTERM` 后，按 `mode = "abort" if timeout == 0 else "drain"` 分支：**不显式传 `--shutdown-timeout` 时，收到 `SIGTERM` 会立即走 `abort` 模式中断所有在途流式请求。**

下面这张全生命周期时间线把冷启动探针与四步优雅摘流（Graceful Drain）一次对齐：

```wiki-diagram
file: cluster-fig-probe-and-drain-timeline
```

规范的四步优雅摘流时序如下：

1. **配置排空超时窗口**：启动 `vllm serve` 时显式传入大于 `0` 的 `--shutdown-timeout <T>`（如 `120` 秒），使进程在退出信号到来时进入 `drain` 模式。注意仅大于 P99 时长仍无法保证极端超长尾请求百分之百吐完，须结合目标负载分布与客户端重试策略校准 `<T>`。
2. **先摘流量、再发 `SIGTERM`（`preStop` 钩子）**：在 Pod 的 `lifecycle.preStop` 中先触发摘流并等待 Kubernetes EndpointSlice 与网关配置传播（`sleep 10`~`15` 秒可作初始测量起点，线上按网关实测传播延迟设定）。`preStop` 结束后容器收到 `SIGTERM`，执行 `engine_client.shutdown(timeout=T)` 停止接新单并等待在途请求完成。
3. **对齐编排层强杀宽限期**：确保 `terminationGracePeriodSeconds > preStop 耗时 + shutdown_timeout + 进程收尾余量`；否则 kubelet 会在排空结束前直接发送 `SIGKILL` 强杀。
4. **在线原地暂停维护**：若无需退出进程、仅需原地停流换权重（如 [强化学习 RL 权重同步](vllm-ascend-for-rl.md)），在已挂载开发/控制面路由（如开启开发端点或对应 RLHF 控制路由）的前提下调用 `POST /pause`：`mode=wait` 等待在途请求排空，`mode=abort` 立即中止，`mode=keep` 冻结调度队列。

## 常见误解

- **误解一：“Dense 模型 8 卡机器想跑 8 个单卡副本，开 `--data-parallel-size 8` 比起 8 个独立 `vllm serve` 更好。”**
  未必。对于不需要跨卡共享 MoE 专家的 Dense 模型，8 个独立 `vllm serve` 实例配合前缀感知代理可实现单卡故障完全隔离与按卡独立弹性扩缩；而内部耦合的 DP 组会放大单卡故障的影响面。
- **误解二：“K8s 里只配一个 `livenessProbe: /health` 加大 `initialDelaySeconds` 就够了。”**
  不够安全。固定 `initialDelaySeconds` 设短了会在首次编译缓存或长录图时陷入 CrashLoopBackOff 死循环，设太长又会拖慢正常启动后的异常发现。标准做法是用 `startupProbe` 承接可变冷启动时长，通过后再交棒给 `readinessProbe` 与 `livenessProbe`。
- **误解三：“给 `vllm serve` 发 `SIGTERM` 本来就会等正在生成的请求说完再退出。”**
  错。`vLLM` 源码中 `--shutdown-timeout` 默认就是 `0`，收到 `SIGTERM` 默认直接进入 `abort` 模式中断所有在途请求；必须显式配置大于 0 的 `--shutdown-timeout` 才会进入 `drain` 优雅排空模式。

## 对照源码

### 怎么开与集群编排示例

```bash
# 1. 模式 A（外部 DP 协同）：在 examples/external_online_dp 目录填写 run_dp_template.sh 模型与网卡后
# 两台 8 卡机器组 DP4 × TP4 = 16 卡（单机 2 × 4 = 8 卡，引擎端口默认从 9000 按本地索引递增）
# 节点 0（拉起 DP rank 0, 1）
python launch_online_dp.py --dp-size 4 --tp-size 4 --dp-size-local 2 --dp-rank-start 0 --dp-address 10.0.0.1 --dp-rpc-port 12342
# 节点 1（拉起 DP rank 2, 3）
python launch_online_dp.py --dp-size 4 --tp-size 4 --dp-size-local 2 --dp-rank-start 2 --dp-address 10.0.0.1 --dp-rpc-port 12342

# 2. 模式 B（独立副本）：开启 ZMQ KV 事件广播（按需加 replay_endpoint，同机多副本须换端口）+ 优雅排空
vllm serve /path/to/Qwen3-8B \
    --host 0.0.0.0 --port 8000 \
    --enable-prefix-caching \
    --enable-server-load-tracking \
    --kv-events-config '{"enable_kv_cache_events":true,"publisher":"zmq","endpoint":"tcp://*:5557","replay_endpoint":"tcp://*:5558"}' \
    --shutdown-timeout 120
```

- **外部 DP 与动态分桶示例**：`launch_online_dp.py` 在示例目录内按本地 DP 秩切分 `ASCEND_RT_VISIBLE_DEVICES` 与 `9000 + i` 端口，并发调用 `run_dp_template.sh` 传入 `--data-parallel-size` / `--data-parallel-rank` / `--data-parallel-address` / `--data-parallel-rpc-port`[S1][C2]（来源 3）。上游 `cli/serve.py` 区分 `--headless` 无 API 从节点、逐 rank `--data-parallel-external-lb` / `--data-parallel-hybrid-lb` 与单节点多端口 `--data-parallel-multi-port-external-lb`（触发 `run_dp_supervisor`）[C5]（来源 6）。独立多副本可参考 `examples/dynamic_bucket_load_balancer` 按长度拆短/长序列组并动态重定向[S4]。
- **路由信号、启动探针与摘流实现**：`KVEventsConfig` 在 `enable_kv_cache_events=True` 时默认经 ZMQ `tcp://*:5557` 发布事件；四版默认 `replay_endpoint=None`，仅显式配置该端点时才缓存最近 `buffer_steps=10_000` 步供重放，超出队列/高水位（`100_000`）会丢事件[C14]。`GET /load` 在启用 `--enable-server-load-tracking` 后返回包装接口上的在途 `server_load`[C12]。单实例启动期先由 `setup_server()` 执行 `sock.bind`，跑完 `build_async_engine_client()` 后再进 `build_and_serve()` 服务 HTTP（来源 8、18–19）；`GET /health` 调 `client.check_health()` 返 `200` 或 `503`[C11]。`DPSupervisor` 在 `v0.30.0` 中等子 DP Server 全部就绪后才调 `_start_server()` 监听聚合端口，监听后按 `is_ready` 对 `/health`、`/ready`、`/readyz` 返 `200` 或 `503`[C7]。退出时 `shutdown_timeout` 默认 `0`（`abort`），大于 `0` 走 `drain`[C9][C10]；已注册控制面路由时可用 `POST /pause?mode=wait` 原地等待在途请求完成[C13]。集群冷启动秒数、网关摘除传播延迟与排空窗口需结合目标环境实测校准[I]。

### 版本差异

| 核验维度 | `v0.23.0 (2c59ff10 / 0fc695fc)` | `v0.26.0rc (2ed6cbba / 568afb3a)` | `v0.30.0 (c09d3e20 / ced6857a)` | `main (8d6180e2 / ba15685a)` |
|---|---|---|---|---|
| 外部 DP 拉起与动态分桶代理示例 | 已提供 `external_online_dp` 与 `dynamic_bucket_load_balancer`[S15] | 延续动态分桶与外部 DP 启动模板[S16] | 延续模板并与上游 `--headless`、外部 LB 及多端口 `DPSupervisor` 分支对齐（来源 1、5） | 延续外部 DP 与多实例代理范式[S17] |
| 聚合探针、事件重放与摘流接口 | `DPSupervisor` 先启聚合 HTTP 并在子服务就绪前返 `503`[C20]；`shutdown_timeout=0`、`replay_endpoint=None` | `DPSupervisor` 改为等子服务就绪后才调 `_start_server()` 监听聚合端口[C21] | 延续子服务就绪后再监听聚合 `/health`、`/ready`、`/readyz`（来源 7）；`--shutdown-timeout` 区分 `0 (abort)` 与 `>0 (drain)`（来源 9–10） | 延续就绪后监听、`shutdown_timeout` 排空与 `KVEventsConfig` 可选重放 |

### 源码位置

以下编号对应页首 `sources` 列表的第 1–21 项：

- **外部 DP 与动态分桶示例（来源 1–4、15–17）**：单机/双机外部 DP 说明见来源 1，本地设备切片与起进程见来源 2，单秩环境与启动模板见来源 3，长度分桶代理见来源 4，其余三版示例对照见来源 15–17。
- **CLI 模式、套接字绑定与探针（来源 5–8、11、18–21）**：`--headless` 与三类外部 LB 分支见来源 5–6；单实例先 `sock.bind`、初始化引擎后再起 HTTP 服务及 `/health` 检查见来源 8、11、18–19；`DPSupervisor` 从 `0fc695fc` 先监听返 `503` 到 `568afb3a` / `ced6857a` 子服务就绪后再监听的演进见来源 20、21、7。
- **负载信号、KV 事件与摘流/暂停（来源 9–10、12–14）**：信号处理与 `shutdown_timeout=0` 默认值见来源 9–10，`/load` 实时负载统计见来源 12，开发控制面 `/pause` 三种模式见来源 13，`KVEventsConfig` 发布、高水位与可选 `replay_endpoint` 配置见来源 14。
