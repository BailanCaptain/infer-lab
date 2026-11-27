---
id: request-call-chain
title: 一条请求的代码路径：七站各在哪个进程、经过哪些函数
type: concept
legacyAnchors:
  同一条请求第-1-步和第-2-步走的分支不同: 同一请求在预填充和投机验证中怎样分流
summary: >-
  把单条生成请求的七站落回代码：前端注册输出队列与反分词器后经 ZMQ 提交给 EngineCore，EngineCore 排步并驱动 Worker 准备输入、跑前向、在前向返回空值时采样并回传 token；结合日志前缀、traceback 与三层超时定位故障站点。
aliases:
  - 调用链
  - call chain
  - 请求路径
  - 请求调用链
  - 一次请求的调用链
  - 请求调用链：从调度计划到模型输出
  - execute_model 链路
  - 代码路径
  - 按 traceback 认站
  - 请求停在哪一站
  - VLLM_EXECUTE_MODEL_TIMEOUT_SECONDS
  - VLLM_RPC_TIMEOUT
  - HCCL_CONNECT_TIMEOUT
  - HCCL_EXEC_TIMEOUT
  - LLM.enqueue
  - LLM.enqueue_chat
  - wait_for_completion
  - LLM.collective_rpc
  - LLM.apply_model
  - ZMQ 通道
  - RPC
  - 远程过程调用
  - Remote Procedure Call
  - RPC 超时
chapters:
  - 09
order: 10
sources:
  - 'vllm@0fc695fc:vllm/entrypoints/openai/chat_completion/serving.py#L219-L356'
  - 'vllm@0fc695fc:vllm/v1/engine/async_llm.py#L280-L415'
  - 'vllm@0fc695fc:vllm/v1/engine/core_client.py#L1344-L1426'
  - 'vllm@0fc695fc:vllm/v1/engine/core_client.py#L515-L559'
  - 'vllm@0fc695fc:vllm/v1/engine/utils.py#L1000-L1045'
  - 'vllm@0fc695fc:vllm/v1/engine/core.py#L1118-L1164'
  - 'vllm@0fc695fc:vllm/v1/engine/core.py#L1223-L1273'
  - 'vllm@0fc695fc:vllm/v1/engine/core.py#L484-L598'
  - 'vllm@0fc695fc:vllm/config/vllm.py#L497-L507'
  - 'vllm@0fc695fc:vllm/config/vllm.py#L957-L1002'
  - 'vllm@0fc695fc:vllm/v1/core/sched/scheduler.py#L340-L967'
  - 'vllm@0fc695fc:vllm/v1/executor/multiproc_executor.py#L307-L400'
  - 'vllm@0fc695fc:vllm/v1/executor/multiproc_executor.py#L969-L1031'
  - 'vllm@0fc695fc:vllm/v1/executor/multiproc_executor.py#L495-L509'
  - 'vllm-ascend@db701c1f:vllm_ascend/worker/worker.py#L599-L666'
  - 'vllm-ascend@db701c1f:vllm_ascend/worker/model_runner_v1.py#L1917-L2370'
  - 'vllm-ascend@db701c1f:vllm_ascend/worker/model_runner_v1.py#L2373-L2582'
  - 'vllm-ascend@db701c1f:vllm_ascend/worker/model_runner_v1.py#L2803-L2839'
  - 'vllm-ascend@db701c1f:vllm_ascend/compilation/acl_graph.py#L138-L259'
  - 'vllm-ascend@db701c1f:vllm_ascend/models/glm5_next.py#L2053-L2123'
  - 'vllm-ascend@db701c1f:vllm_ascend/attention/sfa_v1.py#L135-L184'
  - 'vllm-ascend@db701c1f:vllm_ascend/ops/kimi_kda.py#L169-L260'
  - 'vllm-ascend@db701c1f:vllm_ascend/ops/fused_moe/fused_moe_0_23_0.py#L420-L557'
  - >-
    vllm-ascend@db701c1f:vllm_ascend/spec_decode/llm_base_proposer.py#L1173-L1454
  - 'vllm@0fc695fc:vllm/v1/core/sched/scheduler.py#L1329-L1650'
  - 'vllm@0fc695fc:vllm/v1/engine/output_processor.py#L576-L675'
  - 'vllm@0fc695fc:vllm/v1/engine/core.py#L1869-L1945'
  - 'vllm-ascend@db701c1f:vllm_ascend/worker/model_runner_v1.py#L692-L740'
  - 'vllm-ascend@db701c1f:vllm_ascend/__init__.py#L21-L41'
  - 'vllm-ascend@db701c1f:vllm_ascend/platform.py#L650-L660'
  - 'vllm-ascend@db701c1f:vllm_ascend/platform.py#L805-L831'
  - 'vllm-ascend@db701c1f:vllm_ascend/utils.py#L690-L823'
  - >-
    vllm-ascend@db701c1f:vllm_ascend/patch/platform/patch_balance_schedule.py#L661-L718
  - 'vllm-ascend@db701c1f:vllm_ascend/models/__init__.py#L10-L24'
  - 'vllm@0fc695fc:vllm/utils/system_utils.py#L201-L253'
  - 'vllm@0fc695fc:vllm/v1/engine/core.py#L386-L400'
  - 'vllm@0fc695fc:vllm/logging_utils/dump_input.py#L56-L81'
  - 'vllm@0fc695fc:vllm/v1/engine/core.py#L1193-L1198'
  - 'vllm@0fc695fc:vllm/v1/engine/exceptions.py#L9-L18'
  - 'vllm@0fc695fc:vllm/v1/executor/multiproc_executor.py#L270-L295'
  - 'vllm@0fc695fc:vllm/envs.py#L1647-L1648'
  - 'vllm-ascend@db701c1f:vllm_ascend/platform.py#L636-L648'
  - 'vllm-ascend@baa023ad:vllm_ascend/models/__init__.py#L82-L91'
  - 'vllm@0fc695fc:vllm/config/scheduler.py#L168-L173'
  - 'vllm-ascend@db701c1f:vllm_ascend/models/glm5_next_multimodal.py#L643-L692'
  - >-
    vllm-ascend@db701c1f:vllm_ascend/patch/platform/patch_glm5_next_mamba_scheduler.py#L7-L60
  - 'vllm@0fc695fc:vllm/v1/core/sched/scheduler.py#L259-L263'
  - >-
    vllm-ascend@db701c1f:vllm_ascend/patch/platform/patch_kv_cache_coordinator.py#L461-L531
  - 'vllm@0fc695fc:vllm/v1/core/sched/async_scheduler.py#L12-L67'
  - 'vllm@0fc695fc:vllm/v1/engine/core.py#L106-L136'
  - 'vllm-ascend@db701c1f:vllm_ascend/spec_decode/llm_base_proposer.py#L227-L236'
  - 'vllm-ascend@db701c1f:vllm_ascend/worker/model_runner_v1.py#L2898-L2996'
  - 'vllm-ascend@db701c1f:vllm_ascend/ops/indexer_kpool_mla.py#L74-L82'
  - 'vllm-ascend@db701c1f:vllm_ascend/attention/indexer_kpool_mla_v1.py#L521-L527'
  - >-
    raw:sha256-8c7c025d5824f3b45a76b291c2cfc08bd855e9ee845cae77e5e2aa329e66c270.md#L1-L4556
  - >-
    vllm@0fc695fc6d1d82e9a5ac6835ac8e4e1c83703665:vllm/v1/engine/async_llm.py#L408-L412
  - >-
    vllm-ascend@db701c1fd31de40ab028628ee2580ae68c7fd3c0:vllm_ascend/worker/model_runner_v1.py#L2027-L2057
  - 'vllm-ascend@db701c1f:vllm_ascend/platform.py#L1264-L1272'
  - >-
    https://www.hiascend.com/doc_center/source/en/CANNCommunityEdition/910/commlib/hcclug/docs/en/user_guide/hccl_env/HCCL_CONNECT_TIMEOUT.md
  - >-
    https://www.hiascend.com/doc_center/source/en/CANNCommunityEdition/910/commlib/hcclug/docs/en/user_guide/hccl_env/HCCL_EXEC_TIMEOUT.md
  - 'vllm-ascend@0576b647:docs/source/tutorials/models/GLM5.3-Flash.md#L232-L312'
  - 'vllm@0fc695fc:vllm/envs.py#L2082-L2088'
  - 'vllm@0fc695fc:vllm/engine/arg_utils.py#L1708-L1718'
  - 'vllm@568afb3a:vllm/envs.py#L1675-L1676'
  - 'vllm@84030bbe:vllm/envs.py#L1791-L1792'
  - 'vllm-ascend@2c59ff10:vllm_ascend/platform.py#L1274-L1282'
  - 'vllm-ascend@2ed6cbba:vllm_ascend/platform.py#L1056-L1087'
  - 'vllm-ascend@baa023ad:vllm_ascend/platform.py#L863-L871'
  - 'vllm@0fc695fc:vllm/engine/arg_utils.py#L710-L714'
  - 'vllm@ced6857a:vllm/entrypoints/openai/chat_completion/api_router.py#L21-L24'
  - 'vllm@ced6857a:vllm/v1/engine/core.py#L600-L617'
  - 'vllm-ascend@7d825229:vllm_ascend/spec_decode/__init__.py#L41-L69'
  - 'vllm-ascend@7d825229:vllm_ascend/models/glm5next/model.py#L839-L853'
  - 'vllm-ascend@7d825229:vllm_ascend/spec_decode/multi_kv_cache_group_proposer.py#L18-L48'
  - 'vllm@ced6857a:vllm/v1/engine/core.py#L589-L628'
  - 'vllm@84030bbe:vllm/v1/engine/core.py#L589-L628'
  - 'vllm@ced6857a:vllm/envs.py#L1762-L1764'
  - 'vllm-ascend@7d825229:vllm_ascend/platform.py#L941-L948'
  - 'vllm-ascend@db701c1f:vllm_ascend/models/glm5_next_multimodal.py#L643-L648'
  - 'vllm@0fc695fc:vllm/config/model.py#L1623-L1632'
  - 'vllm@0fc695fc:vllm/config/model.py#L1749-L1765'
  - 'vllm@0fc695fc:vllm/config/model.py#L1848-L1857'
  - 'vllm@0fc695fc:vllm/engine/arg_utils.py#L2370-L2410'
  - 'vllm-ascend@db701c1f:vllm_ascend/ops/indexer_kpool_mla.py#L120-L134'
  - 'vllm-ascend@db701c1f:vllm_ascend/patch/platform/patch_kv_cache_utils.py#L53-L54'
  - 'vllm-ascend@db701c1f:vllm_ascend/patch/platform/patch_kv_cache_utils.py#L517-L548'
  - 'vllm-ascend@db701c1f:vllm_ascend/patch/platform/patch_kv_cache_coordinator.py#L42-L60'
  - 'vllm@0fc695fc:vllm/v1/core/kv_cache_coordinator.py#L689-L741'
  - 'vllm@0fc695fc:vllm/v1/engine/core.py#L443-L473'
  - 'vllm@568afb3a:vllm/v1/engine/core.py#L576-L606'
  - 'vllm-ascend@baa023ad:vllm_ascend/models/__init__.py#L81-L94'
  - 'vllm-ascend@baa023ad:vllm_ascend/spec_decode/__init__.py#L41-L69'
  - 'vllm-ascend@baa023ad:vllm_ascend/spec_decode/multi_kv_cache_group_proposer.py#L18-L44'
  - "vllm@0fc695fc:docs/serving/offline_inference.md#L1-L114"
  - "vllm@0fc695fc:vllm/entrypoints/llm.py#L487-L569"
  - "vllm@0fc695fc:vllm/entrypoints/llm.py#L710-L785"
  - "vllm@0fc695fc:vllm/entrypoints/offline_utils.py#L523-L626"
  - "vllm@0fc695fc:vllm/v1/engine/llm_engine.py#L152-L177"
  - "vllm@0fc695fc:vllm/v1/engine/core_client.py#L82-L104"
  - "vllm@0fc695fc:vllm/v1/engine/core_client.py#L288-L298"
  - "vllm@0fc695fc:vllm/v1/engine/core_client.py#L834-L874"
  - "vllm@0fc695fc:vllm/envs.py#L1248-L1250"
  - "vllm@0fc695fc:vllm/entrypoints/llm.py#L807-L845"
  - "vllm@0fc695fc:vllm/v1/engine/core.py#L727-L779"
  - "vllm@0fc695fc:vllm/v1/engine/core.py#L1621-L1668"
  - "vllm@568afb3a:vllm/entrypoints/llm.py#L476-L558"
  - "vllm@568afb3a:vllm/entrypoints/llm.py#L699-L774"
  - "vllm@568afb3a:vllm/entrypoints/offline_utils.py#L523-L626"
  - "vllm@568afb3a:vllm/v1/engine/llm_engine.py#L161-L186"
  - "vllm@568afb3a:vllm/v1/engine/core_client.py#L83-L105"
  - "vllm@568afb3a:vllm/v1/engine/core_client.py#L289-L299"
  - "vllm@568afb3a:vllm/v1/engine/core_client.py#L849-L889"
  - "vllm@568afb3a:vllm/v1/engine/core.py#L1358-L1416"
  - "vllm@568afb3a:vllm/envs.py#L1327-L1329"
  - "vllm@568afb3a:vllm/v1/engine/core.py#L860-L914"
  - "vllm@568afb3a:vllm/v1/engine/core.py#L1764-L1811"
  - "vllm@ced6857a:vllm/entrypoints/llm.py#L483-L565"
  - "vllm@ced6857a:vllm/entrypoints/llm.py#L706-L781"
  - "vllm@ced6857a:vllm/entrypoints/offline_utils.py#L531-L634"
  - "vllm@ced6857a:vllm/v1/engine/llm_engine.py#L166-L191"
  - "vllm@ced6857a:vllm/v1/engine/core_client.py#L91-L129"
  - "vllm@ced6857a:vllm/v1/engine/core_client.py#L361-L371"
  - "vllm@ced6857a:vllm/v1/engine/core_client.py#L944-L979"
  - "vllm@ced6857a:vllm/v1/engine/core.py#L1403-L1477"
  - "vllm@ced6857a:vllm/envs.py#L1382-L1384"
  - "vllm@ced6857a:vllm/v1/engine/core.py#L879-L933"
  - "vllm@ced6857a:vllm/v1/engine/core.py#L1918-L1963"
  - "vllm@ced6857a:vllm/v1/engine/core.py#L834-L839"
  - "vllm@84030bbe:vllm/entrypoints/llm.py#L483-L565"
  - "vllm@84030bbe:vllm/entrypoints/llm.py#L706-L781"
  - "vllm@84030bbe:vllm/entrypoints/offline_utils.py#L531-L634"
  - "vllm@84030bbe:vllm/v1/engine/llm_engine.py#L166-L191"
  - "vllm@84030bbe:vllm/v1/engine/core_client.py#L91-L129"
  - "vllm@84030bbe:vllm/v1/engine/core_client.py#L361-L371"
  - "vllm@84030bbe:vllm/v1/engine/core_client.py#L944-L979"
  - "vllm@84030bbe:vllm/v1/engine/core.py#L1403-L1477"
  - "vllm@84030bbe:vllm/envs.py#L1411-L1413"
  - "vllm@84030bbe:vllm/v1/engine/core.py#L879-L933"
  - "vllm@84030bbe:vllm/v1/engine/core.py#L1918-L1963"
  - "vllm@84030bbe:vllm/v1/engine/core.py#L834-L839"
  - 'vllm@0fc695fc:vllm/entrypoints/llm.py#L571-L614'
  - 'vllm@568afb3a:vllm/entrypoints/llm.py#L560-L603'
  - 'vllm@ced6857a:vllm/entrypoints/llm.py#L567-L610'
  - 'vllm@84030bbe:vllm/entrypoints/llm.py#L567-L610'
  - 'vllm@0fc695fc:vllm/v1/engine/llm_engine.py#L410-L420'
  - 'vllm@0fc695fc:vllm/v1/engine/core.py#L810-L817'
  - 'vllm@0fc695fc:vllm/v1/engine/core_client.py#L920-L927'
  - 'vllm@0fc695fc:vllm/v1/engine/core_client.py#L355-L362'
  - 'vllm@0fc695fc:vllm/v1/executor/uniproc_executor.py#L79-L104'
  - 'vllm@568afb3a:vllm/v1/executor/uniproc_executor.py#L79-L106'
  - 'vllm@ced6857a:vllm/v1/executor/uniproc_executor.py#L90-L117'
  - 'vllm@84030bbe:vllm/v1/executor/uniproc_executor.py#L90-L117'
  - 'vllm@0fc695fc:vllm/v1/executor/multiproc_executor.py#L340-L404'
  - 'vllm@568afb3a:vllm/v1/executor/multiproc_executor.py#L343-L405'
  - 'vllm@ced6857a:vllm/v1/executor/multiproc_executor.py#L375-L448'
  - 'vllm@84030bbe:vllm/v1/executor/multiproc_executor.py#L375-L448'
  - 'vllm@0fc695fc:vllm/v1/worker/worker_base.py#L125-L130'
  - 'vllm@0fc695fc:vllm/v1/worker/worker_base.py#L327-L328'
  - 'vllm@0fc695fc:vllm/v1/serial_utils.py#L486-L510'
  - 'vllm@0fc695fc:vllm/v1/executor/multiproc_executor.py#L605-L619'
  - 'vllm@0fc695fc:vllm/v1/executor/uniproc_executor.py#L46-L69'
  - 'vllm-ascend@db701c1f:vllm_ascend/worker/worker.py#L791-L792'
  - 'vllm-ascend@db701c1f:vllm_ascend/worker/model_runner_v1.py#L742-L746'
  - 'vllm@568afb3a:vllm/v1/executor/multiproc_executor.py#L986-L1011'
  - 'vllm@ced6857a:vllm/v1/executor/multiproc_executor.py#L1035-L1059'
  - 'vllm@84030bbe:vllm/v1/executor/multiproc_executor.py#L1035-L1059'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L498-L518'
  - 'vllm-ascend@c09d3e20:vllm_ascend/platform.py#L942-L950'
  - 'vllm-ascend@c09d3e20:vllm_ascend/spec_decode/__init__.py#L41-L69'
  - 'vllm-ascend@8d6180e2:vllm_ascend/platform.py#L606-L622'
  - 'vllm-ascend@8d6180e2:vllm_ascend/platform.py#L1106-L1114'
  - 'vllm-ascend@8d6180e2:vllm_ascend/worker/worker.py#L589-L618'
  - 'vllm@ba15685a:vllm/envs.py#L1952-L1954'
  - 'vllm@ba15685a:vllm/v1/engine/core.py#L709-L760'
  - 'vllm@ba15685a:vllm/entrypoints/llm.py#L490-L618'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L774-L845'
  - 'vllm-ascend@c09d3e20:vllm_ascend/patch/platform/patch_use_v2_model_runner.py#L18-L63'
  - 'vllm@ba15685a:vllm/entrypoints/llm.py#L725-L793'
  - 'vllm@ba15685a:vllm/envs.py#L1505-L1508'
  - 'vllm@ba15685a:vllm/v1/engine/core.py#L1071-L1111'
verified:
  - releases/v0.23.0
  - releases/v0.26.0rc
  - releases/v0.30.0
  - main
evidence: C
relations:
  - to: learning-guide
    kind: builds-on
    note: 阅读指南给出五页主线的顺序，本页把七站对回代码
  - to: request-overview
    kind: builds-on
    note: 先建立单条请求从入口到输出的全景框架，再沿本页把七站落到具体进程、通道与函数
  - to: vllm-v1-shape
    kind: builds-on
    note: 先理解前端、EngineCore、Worker 三类角色的两道边界，再展开每道边界的具体 RPC 与函数调用链
  - to: engine-processes
    kind: builds-on
    note: 进程是怎样被拉起来的、每种进程里还有哪些对象，在那一页展开；本页只用到「谁在哪个进程里」
  - to: npu-worker-lifecycle
    kind: builds-on
    note: 第 3 到第 5 站跑在每张卡的 NPUWorker 内，先看清 Worker 启动如何备好权重、通信域与 KV 池
  - to: async-scheduling
    kind: builds-on
    note: 官方部署默认开着异步调度，EngineCore 因此走带批次队列的那条循环；占位 token 的记账规则在那一页
contradicts: []
updated: 2026-11-03T00:00:00.000Z
origin: direct
---

[调用链](#七站分在三种进程里)是一串函数的调用关系：A 调 B，B 再调 C。普通生成请求走完一个切词单元（token）共经七站：前端先在本地输出处理器（`OutputProcessor`）登记输出队列与反分词器（把 token 编号还原成文字的组件），再把请求发给引擎核心（`EngineCore`）。`EngineCore` 每步排出调度计划，驱动设备执行器（`Worker`）准备输入并执行前向；前向未直接返回结果时再调一次采样，最后把新 token 送回前端（4 个提示词 token 的形状与字节算例见[一条请求](one-request.md)）。

本页沿七站标出角色与进程归属、跨进程通道、入口函数，以及报错或卡住时怎样对日志认站。Python 报错打印的 traceback（调用栈回溯）只列出出错进程那一刻的函数链；跨进程交接必须把多份日志串起来看，分清「前端本地完成登记」与「`EngineCore` / `Worker` 实际接手执行」。

## 七站分在三种进程里

**进程**是操作系统里一份独立运行的程序，有自己的一块内存。两个进程不能直接读对方的变量，交换数据必须经过网络或共享内存通道。因此「一站交给下一站」分两种情况：同进程内是普通函数调用，跨进程则要编码、传输再解码。

**先把「三个核心角色」和「实际起了几个进程」分开看：** vLLM V1 始终由三类角色分工——前端 API server（接收网络 HTTP 请求并流式回传，管第 1、7 站）、`EngineCore`（内置调度器 scheduler，管第 2 站排步与第 6 站结果更新）、以及 `Worker`（把调度清单落成 NPU 计算，管第 3–5 站）。进程数量随并行方式变化：单卡默认走单进程执行器 `UniProcExecutor`，`Worker` 就建在 `EngineCore` 进程内直接调用（整机仅 `API server + EngineCore` 两个进程）；开启张量并行（TP，多卡切分同层权重）等走多进程执行器 `MultiprocExecutor` 时，每张卡才会单独起一个 `Worker` 子进程：

| 站 | 负责角色 | 入口函数（`v0.30.0` 默认 MRV1） | 进程归属（单卡 `uni` vs 多卡 `mp`） | 代码仓库 |
|---|---|---|---|---|
| 1 入口 | API server | `OpenAIServingChat.create_chat_completion`（聊天补全入口） | API server 进程 | `vllm` |
| 2 调度 | `EngineCore` | `Scheduler.schedule` | `EngineCore` 进程 | `vllm`（部分函数被 `vllm-ascend` 补丁替换） |
| 3 准备输入 | `Worker` | `NPUWorker.execute_model` | 单卡在 `EngineCore` 内直调；多卡在各 `Worker` 进程 | `vllm-ascend` |
| 4 逐层前向 | `Worker` | `NPUModelRunner._model_forward` | 同第 3 站 | `vllm-ascend` |
| 5 采样与草拟 | `Worker` | `NPUModelRunner.sample_tokens`（仅前向未直接返回结果时调用） | 同第 3 站 | `vllm-ascend` |
| 6 结果更新 | `EngineCore` | `Scheduler.update_from_output` | `EngineCore` 进程 | `vllm` |
| 7 返回与收尾 | API server | `OutputProcessor.process_outputs` | API server 进程 | `vllm` |

把这套三角色骨架放进本站历史 GLM-5.3-Flash 双机绑定算例（`2×A2×8`，机内 `TP8`、两机数据并行 `DP2`、跨机专家并行 `EP16`，见[部署前提](glm-5-3-flash-two-node.md#部署前提)），再加上双机 DP 协调器，共展开为 **`1 + 2 + 16 + 1 = 20` 个进程**：

- **API server（1 个）**：`node0` 上唯一接收 HTTP 请求的前端进程，管第 1、7 站。
- **EngineCore（2 个）**：每个 DP 执行组一个引擎进程，记作 `EngineCore_DP0`、`EngineCore_DP1`（日志同前缀），管第 2、6 站。
- **Worker（16 个）**：每张卡一个，每个 `EngineCore` 通过 `MultiprocExecutor` 管本机 8 个 `Worker`，管第 3–5 站（[TP](tensor-parallel.md) 与 [EP](expert-parallel.md) 分组见部署页）。
- **DP 协调器（1 个）**：在 `node0` 上，不经手请求正文，只汇总两个 DP 组的负载条数并在两组间传递启停信号（前端选组规则见 [DP 请求路由](dp-request-routing.md)）。

```wiki-diagram
file: request-call-chain
```

在双机算例里，示例请求 `R1`（4 个提示词 token 的单条对话请求）被分到 `DP0`，第 2 至第 6 站都在 `node0` 上（`EngineCore_DP0` 与 `node0` 的 8 个 `Worker`）。`node1` 的 `EngineCore_DP1` 和 8 个 `Worker` 不经手 `R1`，却每步都要陪跑一次空批次：混合专家模型（MoE）把专家分在 16 张卡上，`node0` 算 MoE 时必须与 `node1` 交换 token。陪跑走哪几个函数，留在下文「同一请求在预填充和投机验证中怎样分流」展开。

## 进程之间的四条通道

图上的连线分四种。前两种按先后顺序把请求和结果从一个进程送到下一个进程；后两种是几个进程同时参与的集合通信，按固定的节奏发生，R1 的每一步都会用到其中一部分。

**ZMQ：API server 和每个 EngineCore 之间。** ZMQ（ZeroMQ，轻量级进程间消息传输库）支持本机 IPC（同机进程间通信）与跨机 TCP。API server 开一发一收两个口子，两个 EngineCore 通过 node0 的 TCP 端口连入，消息用 msgpack（紧凑二进制序列化格式）打包。EngineCore 另有两个后台**线程**专管收发：收线程把解码后的请求放进进程内队列，发线程从另一队列取出结果回传；主线程只跑不停转圈的**忙循环**——取新请求、跑一步、放结果。

**共享内存队列：EngineCore 和本机多个 worker 之间。** 共享内存是同机进程都能读写的内存，传数据不经过网络（容器 `/dev/shm` 容量与宿主机内存页机制见[宿主机内存底座与静态大页](host-memory-and-hugepages.md#容器---shm-sizedevshmmemlock-与宿主机内核稳态四件套)）。多进程执行器 `MultiprocExecutor` 管理本机 worker（如双机算例每机 8 个）：把「要执行的函数名和参数」写进广播队列一次，各 worker 读到同一条消息。回程每个 worker 各有一条响应队列；常规生成内部调用指定 `output_rank`（单段流水线即 TP 组内 0 号 worker）回复，执行器只读那一条（公开 Python RPC 默认收齐各 Worker 结果）。

**HCCL：worker 和 worker 之间，搬张量。** HCCL（昇腾集合通信库）负责卡与卡之间的数据交换。机内 8 张卡在每层的张量并行里合并结果，16 张卡在 MoE 层里互相派发 token。这些通信各发生几次、每次多少字节，见[一条请求](one-request.md)第 4 站的「一次前向的通信账」。

**gloo：进程之间对几个小数字。** gloo 是 PyTorch 自带的 CPU 集合通信后端，适合传很小的控制数字。双机算例里它用在两处：两个 `EngineCore` 每 32 步交换一次「我这边还有没有请求」，两边都空才一起停下；两台机器对应 `Worker` 每步开算前对齐「这一步算多宽、用不用图」（开启 `dp_allreduce_on_npu` 时改走 HCCL，默认关闭）。

把 `R1` 走完一个新 token 的通道按去回两程拆开看：去程走 ZMQ（API server → `EngineCore_DP0`）再走共享内存广播（`EngineCore_DP0` → 8 个 `Worker`）；卡上执行期间穿插 gloo 步宽对齐与 HCCL 张量通信；回程由指定回复卡 `output_rank`（单段流水线即组内 0 号 `Worker`）经共享内存响应队列回给 `EngineCore_DP0`，再经 ZMQ 回给 API server。

## 一步之内：EngineCore 给 worker 发两次调用

让另一个进程执行某个函数、再把返回值送回来，叫**远程过程调用**（RPC）。在多进程执行器（`mp`）的常规生成步里，`EngineCore` 先发一次前向调用，当前向未直接产出最终输出（返回 `None`）时再发第二次采样调用：

1. `execute_model`：把调度清单 `SchedulerOutput`（哪些请求、各算几个 token、新分哪些块）广播给本组 `Worker`，完成第 3 站拼输入与第 4 站逐层前向。待预测行的词表分数（logits）暂存进 `ExecuteModelState`（跨两次调用传递前向状态的容器），本次调用返回 `None`。
2. `sample_tokens`：`Worker` 从 `ExecuteModelState` 取出 logits 做第 5 站采样；开启多 token 预测（MTP，用轻量草稿层一次猜出后续几个候选 token）等投机解码时接着草拟下一轮候选，最后返回装有新 token 编号的 `ModelRunnerOutput`。

拆成两次调用后，`EngineCore` 可趁卡上跑前向的同时在 CPU 上编译语法掩码表（限定模型只输出合法 JSON 等格式），随第二次调用一并下发（见[结构化输出](structured-output.md)）。

**相邻边界与例外（并非每步都是跨进程双 RPC）：**
- **单进程直调（`uni`）**：单卡默认 `UniProcExecutor` 在 `EngineCore` 同进程内顺序直调 `execute_model` 与 `sample_tokens`（仅当前向返回 `None` 时），不经过共享内存广播队列。
- **池化模型直接返回**：句向量/重排等池化任务（pooling，只把输入编码成向量而不逐词生成）在 `execute_model` 内直接返回池化输出，不写 `ExecuteModelState`，也不调 `sample_tokens`。
- **零 token 空步分流**：整批无调度 token 时提前返回空结果，或走跨实例键值传输器（KV connector）协作路径；外置启动器配 DP 时还可能先跑一次空跑对齐（dummy run）。即便本请求未排上 token，同批其他请求或跨 DP 陪跑仍可能让设备忙碌，不能把「本请求无前向」等同于「设备空闲」。

```wiki-diagram
file: request-call-chain-step
```

**异步调度让两步叠在一起。** 本部署未显式设置异步调度开关，所用的 MTP 投机解码方法与执行器都支持异步调度，因此按自动判定打开：上一步的结果还没回来，就先把下一步排好发出去，见[异步调度](async-scheduling.md)。EngineCore 的忙循环因此走带批次队列的分支：

图中 future 是「结果以后才会到」的占位对象。普通文本请求发出两次 RPC 后将 future 入队；队列未满且仍能推进时，沿左侧回环优先安排下一批。队列已满或没有后续请求可调度时，沿向下分支等待最老一批，再做第 6 站。结构化输出依赖前批 token 时，第二次 RPC 会延后到前批更新之后。

在这种重叠执行中，worker 尚未完成第 N 步时，EngineCore 就能先发出第 N+1 步的清单。读 traceback 时，应按批次或执行步骤编号，将第 6 站的结果更新与它所属的旧清单配对，再看新清单；仅按日志相邻位置拼接，会把两步混成一步。实际是否启用异步调度，以启动日志为准，日志格式见页末。

异步调度还会把调度器换成子类 `AsyncScheduler`：排步主体继续复用父类 `Scheduler`，候选 token 占位与结果回填则走自己的记账方法。因此要看栈里的具体方法名判断第 2、6 站做到了哪一步，不能只凭类名认站。页末[源码位置](#源码位置)列出已核方法及继承关系的验证办法；本部署运行时的继承链仍缺实际打印记录。

## vllm-ascend 从六个口子接进 vLLM

vLLM 是主程序，vllm-ascend 是装在它上面的插件，不单独起自己的进程。它的代码之所以出现在请求路径上，是因为 vLLM 在六个地方留了口子，或者被它从外面改了：

1. **平台插件回答硬件问题。** vLLM 启动时发现插件并拿到昇腾平台类 `NPUPlatform`，此后靠它查询设备能力与默认后端，见[平台注册](platform-plugin-registration.md)。
2. **worker 类接管执行。** 平台选定 `NPUWorker`，在 `v0.30.0` 默认创建继承自上游 `GPUModelRunner`（GPU 模型执行器基类）的 `NPUModelRunner`（`main` 统一改走独立基类的 Model Runner V2），接管第 3–5 站主要方法。
3. **注意力后端选择实现。** 通用路径按注意力类型向平台查表选后端；历史 GLM 算例的稀疏多头潜在注意力（MLA）由层内部直接返回 `AscendIndexerKPoolMLABackend`，其计算实现类继承自稀疏融合注意力 SFA（`sfa_v1.py`），详见[后端家族](attention-backend-family.md)与[稀疏注意力](sparse-attention.md)。
4. **custom op 替换整层。** 标为自定义算子（custom op）的模块允许硬件插件换实现；`Worker` 初始化时把 MoE 与 KDA（用固定二维状态保存历史的线性注意力）换成昇腾实现，见[线性注意力](linear-attention.md)。
5. **patch 改变已有入口的指向。** 每个进程加载通用插件（general plugin）时，把部分上游函数或类就地替换成昇腾补丁；`EngineCore` 也会加载，所以第 2 站同样受影响，见[Patch 机制](ascend-patch-system.md)。
6. **模型注册选择 GLM 实现。** 将权重配置里的架构名映射到昇腾模型类。具体注册名、路径和版本条件集中在页末。

所以「这一站属于哪个仓库」不能只看站号：第 2 站的主体是 vLLM 的调度器，却跑着 vllm-ascend 打进去的补丁；第 4 站的 GLM 模型文件在 vllm-ascend 里，它的层又继承 vLLM 的基类。按报错定位时，看的是出错那一帧的文件路径。

## 七站逐站：从哪个函数进，往下调谁

图把七站的主要调用串起来：竖向箭头表示先后顺序，横向箭头表示跨进程交接。各站的细分方法保留在页末「源码位置」表；形状、数字和字节数见[一条请求](one-request.md)。

```wiki-diagram
file: request-call-chain-functions
```

**① 入口为⑦返回留下接收点。** 异步引擎客户端 `AsyncLLM` 把输入包成引擎请求，登记**反分词器**（detokenizer）和输出队列；后续结果按请求 ID 回到这里。选 DP 组的规则见[数据并行](data-parallel.md)；包成引擎请求之前的检查、套模板与分词见[API server 入口](api-server-entry.md)。

**②的入口是等待队列，出口是本步清单。** [EngineCore](vllm-engine-core.md) 从输入队列取出请求，预处理后交给 scheduler 等候；下一圈调度决定本步工作并申请块号。running、waiting 与抢占的判断见[多条请求的调度图](concurrent-requests.md#第-2-站-调度一步-8192-个-token-怎样分给-13-条请求)。

历史双机算例在这里涉及缓存分组、分配协调、KDA 状态管理与负载平衡五处补丁，但并非全都进入当前执行路径。该部署设 `mamba_cache_mode=none`，只在 `align` 模式调用的 `_mamba_block_aligned_split` 不执行；`BalanceScheduler` 的开关也关着，直接转回原实现。读 traceback 时顺着补丁函数往下看实际执行的方法，就能分清卡在「排本步工作」还是「分配缓存」；五处替换清单见页末[源码位置](#源码位置)。

**③ 是清单变成张量的边界。** 调度清单经广播队列交给每张卡的 [worker](npu-worker-lifecycle.md)，由 `NPUWorker.execute_model` 完成监控计步与流水线收发检查后转交给 [model runner](npu-model-runner.md)。Runner 先同步**持久批次**（`input_batch`，跨步保存请求、块号和进度的表），本步有 token 才准备输入与注意力元数据。位置与槽位算法见[准备输入](prepare-inputs-flow.md)。

**④ 把结果暂存在 worker，⑤再消费它。** 前向上下文保存本步宽度和 MoE 通信方式，供模型各层读取。主干注意力按层型进入 KDA 或稀疏 MLA，前馈层进入稠密多层感知机（MLP）或 MoE；MoE 经 prepare / finalize 派发和收回 token。前向结束后，词表分数留在 `ExecuteModelState`，等第二次调用取用。

**⑤交回确定的 token，并为下一步留下候选。** 采样器执行普通采样或验证候选，整理实际产出后，草稿器再生成下一步候选。GLM 草拟固定走 eager（逐算子即时执行，不录制静态图），具体迭代见[一条请求](one-request.md)第 5 站。ModelRunnerOutput 经第 0 号 worker 的响应队列交回 EngineCore；异步调度还要等待 NPU 结果拷回 CPU。

**⑥的向上箭头延续生成，向下箭头持续返回。** 结果更新按拒绝数修正进度，再追加 token、检查停止条件。结束时归还块号，完成的请求 ID 随下一份清单通知 worker 清理。每步结果都经 ZMQ 发回前端。

**⑦沿请求 ID 找回①留下的队列。** 后台输出任务反分词并检查停止字符串；HTTP 侧从收集器取出文字，以 SSE（HTTP 上分段推送的格式）返回。两处停止判断怎样衔接，见[一条请求的返回与收尾](one-request.md#第-7-站-返回与收尾)；增量反分词和 SSE 片段怎样拼出来，见[流式输出](streaming-output.md)。

## 同一请求在预填充和投机验证中怎样分流

上面是每一步共用的调用主干。同一条请求在第 1 步（prefill，把提示词一次算完）和第 2 步（首个 decode 步，带投机候选一起验证）走过同一串入口函数，却在三个岔口拐向不同分支。双机算例的具体形状与数字见[一条请求](one-request.md)的第 2–6 站与「第二圈」：

```wiki-diagram
file: request-call-chain-branches
```

沿左右两列看，三个判断各管一件事：队列决定从哪里调度，输入进度与形状决定主模型能否回放图，候选元数据决定用哪个采样器。`AscendRejectionSampler` 逐位接受或修正候选；两列汇合后都继续草拟。图模式完整条件和两组宽度的计算统一见[多条请求](concurrent-requests.md#进入第-4-站之前宽度先按自己补再按对面补)。

第 2 步的 3 个候选从哪来？异步调度开着时，候选 token 留在 worker 进程里，下一步直接取用，不经 EngineCore 转手；只有异步调度关掉时，EngineCore 才在每步末尾把它们取回来交给调度器。

**node1 每一步在做什么。** `R1` 落在 `DP0` 上，`node1` 的调度器一直是空的。当 `DPEngineCoreProc.run_busy_loop` 发现本圈无可跑请求、但对侧组仍在忙时，便走空批次陪跑链：`execute_dummy_batch` → `MultiprocExecutor.execute_dummy_batch` → `NPUWorker.execute_dummy_batch` → `NPUModelRunner._dummy_run`。空批次先经 `_sync_metadata_across_dp` 与 `node0` 对齐宽度和图模式，再完整跑完 45 层主干与草稿层，凑齐 MoE 通信所需的 16 张卡。在 `node1` 的 `Worker` 栈里看到 `_dummy_run` 属于正常陪跑，不代表 `node1` 收到了真实请求。

## 离线脚本能先提交几组请求，再一起取结果吗？

**可以。离线队列把“提交输入”和“等生成结束”分成两次调用。** 离线是由 Python 脚本直接调用已有的 LLM 对象，省去 HTTP 前端；模板、分词、调度、模型计算和结果整理仍然要做。提交时先取得每条请求的编号，脚本可以接着提交另一组，再一起等结果。这种分工适合分批准备输入，但提交阶段仍花前处理时间，所有在途请求和最终输出也仍占内存。

默认情况下，引擎在独立的后台进程中运行：**第一组发过去以后就可以开始算，不必等脚本调用等待方法。** 若改成进程内引擎，则由调用方在等待循环里逐步推进计算；模式的选择见[进程布局](engine-processes.md#executor-决定-worker-是不是独立进程)。两种入口最终都交给前面的调度、Worker 和结果更新环节，但收结果的一端变成脚本。

```wiki-diagram
file: request-offline-queue
```

用一个普通生成示意：已有引擎尚未提交过请求，每个输入只要一个答案。先交题目 A、B、C，取得编号 0、1、2；再交 D、E，取得编号 3、4。

$$\text{提交请求总数} = 3 + 2 = 5\text{ 条}, \qquad \text{完整返回结果} = 5 \times 1 = 5\text{ 份}$$

| 阶段（分两次提交，最后一起收齐·示意） | 对应题目与请求编号 | 计数 |
| --- | --- | --- |
| 第一次 `enqueue` | A、B、C（编号 `0, 1, 2`） | 3 条请求 |
| 第二次 `enqueue` | D、E（编号 `3, 4`） | 2 条请求 |
| 一次 `wait_for_completion` 统一收齐 | 按编号 `0, 1, 2, 3, 4` 排序返回 | **5 份完整结果** |

假设实际完成顺序是 2、0、4、1、3，等待结束返回的列表仍按编号 0、1、2、3、4 排列，方便与 A 到 E 对回去。**等待的是当前引擎里全部未完成的请求，不能只传第一组的编号、要求单独等这三条。** 编号方便识别结果，本接口没有按编号选择等待子集的参数。

“提交一组”也不表示整组同时入队：实现会逐条准备和加入。若后面一条失败，会取消这次调用已经加入的请求，再抛出异常；前面几条在默认后台模式下已来得及做的计算不会因此倒流。若确实需要全部先入队再开算，可以在一个原本清醒、尚无已有工作的引擎上先暂停调度，提交两组后恢复，再等待；具体 level 0 调用及其对已有请求的处理见页末。这里讲的是离线提交方式，前面 GLM 双机的 HTTP 配方仍沿用原七站路径。

### 脚本能直接检查各个 Worker 吗？

**公开 RPC 让脚本把一个小操作交给当前执行器管理的各个 Worker，再收回结果列表。** 例如检查每个 Worker 装入了什么模型类，可以分别在各进程读取类名，只传回短字符串；不用创建一条生成请求，也不经过 HTTP 模板和采样流程。跨进程仍要编码、传输和等待，因此它更适合控制信息，回传整份权重或大张量会增加拷贝、传输及对象保留成本。

两个入口的区别在于函数收到谁：collective_rpc 接收 Worker 方法名，或以 Worker 侧对象为首参的函数；apply_model 则把各 Worker 已加载的模型对象交给函数。前者可能收到一个转发属性的包装对象，不能直接当成模型。后者看到的是本 Worker 的模型；使用 TP/PP 时，分片不会因为调用这个接口就拼回完整模型。

用两个 Worker 的**示意**说明返回范围：两边回调分别返回字符串 A、B，脚本拿到两项结果列表；这是两次回调的返回值，不是两枚生成 token。这里的“各 Worker”限定当前执行器管理的组，不自动扩展为部署中所有 DP 组。公开调用没有指定生成路径的单一回复 rank，因此也不能照搬前文“只收第 0 号回复”的规则。

指定超时也要先看执行器。MP 共享一个截止时间等待响应；等待超时会报错，但不会撤销远端已经完成的动作。四版 UniProc 的同步公共分支直接运行方法，没有按 timeout 计时中断。实际调用片段与版本差异见[怎么开](#怎么开)和[版本差异](#版本差异)。

## 出问题时，判断它停在哪一站

服务出问题时，按三步定位。**先认进程**：凭日志前缀区分 API server、`EngineCore` 还是某张卡的 `Worker`（含其通信进程编号 `rank`）。**再认执行站**：凭最内层 traceback 帧落到第 1 至第 7 站的具体函数。**最后取首错上下文**：顺着异常回传方向找回最早出错或未到齐的那个进程日志，避开前端转报的 `EngineDeadError` 或其余卡的连带超时（HCCL 双超时与下发调优见[昇腾算子下发流水与运行时调优](ascend-runtime-and-tuning.md#hccl-关键运行期调优aiv-直驱-roce链路-qos-与双超时机制)）。下面这张地标图把异常回传、日志前缀、三层超时作用域以及 `v0.30.0`（默认 MRV1）与 `main`（唯一 MRV2）的第 3–5 站入口收在同一画布上：

```wiki-diagram
file: request-call-chain-fig-log-landmarks
```

先沿异常回传方向找回真正先报错的原始进程日志（不要停在前端转报的 `EngineDeadError`），再对照进程与站点的对应关系缩小范围。日志前缀格式为 `(名字 pid=进程号)`；worker 名字依次带 DP、TP、EP 编号，例如 node1 本机编号 3 的卡是 `Worker_DP1_TP3_EP11`。进程把范围缩到几站，最内层 traceback 再把范围缩到具体函数。

**第二步看报错链。** Python 打印的调用链从外往里排，最内层的栈帧指出异常在哪里被发现或抛出。先用它定位站点，再结合原始日志找原因；跨进程转报和异步设备错误还要追到更早的执行记录。按最里层那一帧的文件与方法名判断（注意 `patch/platform/` 目录里既有第 2 站调度/缓存补丁，也有 `patch_use_v2_model_runner.py` 这类启动期配置校验，不能仅凭目录名一刀切归入第 2 站）：

| 最里层在哪 | 是哪一站 | 先看什么 |
|---|---|---|
| `vllm/entrypoints/` | 1 或 7 | 请求参数、聊天模板、分词 |
| `scheduler.py` 的 `schedule`、`kv_cache_manager.py`、`block_pool.py`、`async_scheduler.py` 的 `_update_after_schedule`，或 `patch_balance_schedule.py` / `patch_kv_cache_coordinator.py` / `patch_mamba_manager.py` 的调度与块分配方法 | 2 | 预算、块够不够；看具体方法属于排步还是缓存协调（同目录 `patch_use_v2_model_runner.py` 属启动配置校验） |
| `scheduler.py` 的 `update_from_output`，或 `async_scheduler.py` 的 `_update_request_with_output` | 6 | 追加、回退、停止条件 |
| `worker/worker.py` 的 `execute_model` 转交，及 MRV1 `model_runner_v1.py`（`_update_states`、`_prepare_inputs`）或 MRV2 `worker/v2/model_runner.py`（`_prepare_inputs`、`_update_states_after_model_execute`） | 3 | 请求和批次的对应关系、块号、位置越界 |
| `vllm_ascend/attention/`、`vllm_ascend/ops/`、`torch_npu` 或 CANN 单算子库（`aclnn`）调用 | 4 | 形状、数据类型、算子支持范围 |
| MRV1 `vllm_ascend/sample/`、`spec_decode/`，或 MRV2 `worker/v2/sample/`、`worker/v2/spec_decode/` | 5 | 采样参数、候选的接受与回退 |
| `vllm/v1/engine/output_processor.py`、`detokenizer.py` | 7 | 停止条件、特殊 token |

反过来不成立：栈里出现 `vllm/` 的文件不代表问题在上游，因为 vllm-ascend 的类继承上游的类，也可能把上游的函数换掉了。

**用原始日志补齐图上的线索。** worker 异常要看它自己的日志；EngineCore 异常前会 dump 本步输入与调度清单；进程直接退出则查看监视线程日志及退出原因。可搜索的完整报错串见页末[会报什么错](#会报什么错)。

**卡住不动怎么判断。** `execute_model` 与 `sample_tokens` 两次 RPC 各自按执行等待预算独立计时；超时只说明 worker 没在限时内回话。先查同一步各卡最后完成了什么：若仍在计算，继续查前向耗时；若部分卡已进入集合通信，另一些还未到达，就沿未到达的卡往前查。通信要组内成员到齐才结束（如双机算例中机内 TP 是 8 张，跨机 MoE 是全部 16 张）。一张卡故障会让其余卡一起等，因此要将所有 worker 的日志按时间对齐，跨节点部署还须核对机器时钟；缺少某张卡的记录时先补齐，不能把最后报超时的卡当根因。三层超时的计时作用域见页末（历史双机 `3000` 秒等环境变量配方见[双机部署怎么开](glm-5-3-flash-two-node.md#怎么开)）。

**图模式下怎样定位算子。** 先看 CANN 运行日志（plog）；若要打开算子同步下发逐个定位报错算子，应先关闭静态图录制回放（ACL Graph）让第 4 站改走 eager。历史 `db701c1f` 镜像在启动期显式拒绝两者同开，`v0.30.0` 与 `main` 虽移除了该平台报错检查，仍不建议把同步调试直接叠加在图回放上（演进详见[ACL Graph 版本差异](acl-graph.md#版本差异)）。

## 常见误解

- **「一次 HTTP 请求对应一次模型执行」**——一条请求要走几十上百步，每步都是一次完整的执行；反过来，一步里的一次执行同时服务着这一步排进来的所有请求。
- **「worker 那一站在跑模型」**——`NPUWorker.execute_model` 本身只做几件杂事就转交给 `NPUModelRunner`。这套部署没开流水线并行，它连卡间收发中间结果都不用做。
- **「第 3 站开始就全是 vllm-ascend 的代码」**——MRV1 的 `NPUModelRunner` 继承上游 `GPUModelRunner`（MRV2 也复用上游组件），未重写的方法仍跑上游代码；反过来第 2 站虽是上游调度器，却可能跑着被补丁替换过的方法。
- **「前端报出来的那一句就是根因」**——跨进程的错会被重新抛出一次，前端和 EngineCore 看到的往往是转达，根因在更靠里那个进程的日志里。
- **「node1 没接到请求就是空闲的」**——它每一步都在陪跑一次完整的前向，MoE 的通信要 16 张卡凑齐。

## 对照源码

把调用链用于排障时，先对齐同一请求、同一执行步骤和各 rank 的记录；函数已经提交任务，不代表设备已经就绪。按最后成功的交接继续查，具体证据与实验见[推理排障入口](inference-troubleshooting.md)，时间线的判别见[性能分析](inference-performance-analysis.md)。

### 怎么开

部署参数统一见[部署前提](glm-5-3-flash-two-node.md#部署前提)。启动命令未显式传 `--async-scheduling`；vLLM 在 MTP 方法与执行器都支持时自动启用，运行状态用 `Asynchronous scheduling is enabled.` / `... disabled.` 日志确认。两次 RPC 与批次队列的代码入口见下文。

**离线队列沿用已经创建好的 llm。** `enqueue` 接收普通生成输入，`enqueue_chat` 接收对话并先套模板；两者都返回请求 ID 列表，限生成模型。未传 sampling_params 时使用模型默认采样参数。下面只示意调用顺序，不重新加载一份模型：

```python
first_ids = llm.enqueue(["题目 A", "题目 B", "题目 C"], use_tqdm=False)
second_ids = llm.enqueue(["题目 D", "题目 E"], use_tqdm=False)
outputs = llm.wait_for_completion(use_tqdm=False)
```

若需要先收齐输入再调度，在上述第一行前调用 `llm.sleep(level=0)`，两次提交后、等待前调用 `llm.wake_up(tags=["scheduling"])`。这个局部例子从清醒且无已有工作的引擎开始；默认 mode="abort" 会终止已有请求。level 0 只停调度并继续收请求，不卸载模型权重，也不主动清除 prefix cache；level 1/2 的内存休眠是另一种操作。仅取消进程间运行时，还要核对 VLLM_ENABLE_V1_MULTIPROCESSING 及显式强制条件，见[进程开关](engine-processes.md#怎么开)。

wait_for_completion 默认接受 RequestOutput 或 PoolingRequestOutput。显式传 output_type 是检查返回类型，不是过滤器；共享循环仅收最终输出，再按数字请求 ID 排序。调用时没有未完成请求，返回空列表。这里的“提交与等待分开”也不同于[异步调度](async-scheduling.md)：后者讨论 EngineCore 怎样把调度与设备执行重叠，不能仅凭用了 enqueue 判断它是否启用。

**公开 RPC 沿用同一个 llm。** 以下只取类名，返回的是列表中的短字符串；第一项检查 Worker 侧对象类型，第二项检查局部模型类型。先完成当前实验的生成工作，便于把检查结果对应到明确状态：

```python
worker_types = llm.collective_rpc(lambda worker: type(worker).__name__)
model_types = llm.apply_model(lambda model: type(model).__name__)
print(worker_types)
print(model_types)
```

collective_rpc 的默认 timeout=None；显式 timeout 以秒计，args 默认空元组，kwargs 默认 None。它们传给当前执行器处理，不能用这里的参数替代生成内部两次 RPC 的环境变量。apply_model 没有公开 timeout 参数。固定 GLM 的 get_model 会去掉 ACLGraphWrapper 外壳再返回局部模型，但不会跨卡汇总参数；上面的类名只能识别入口对象，不能单独证明权重完整、数值正确或设备空闲。

**三个超时分别等什么。** 建链是在通信成员之间建立连接，执行同步是已连上的成员等彼此完成通信，Worker RPC 则是 EngineCore 等 Worker 回应一次方法调用。三者各自独立计时、覆盖的阶段不同（HTTP 空闲连接保活另见 [API 入口](api-server-entry.md#怎么开)，HCCL 模式与网络调优见[昇腾算子下发流水与运行时调优](ascend-runtime-and-tuning.md#hccl-关键运行期调优aiv-直驱-roce链路-qos-与双超时机制)，历史 GLM 双机的 `3000 / 1200 / 3600` 环境变量配方统一见[双机部署怎么开](glm-5-3-flash-two-node.md#怎么开)）：

| 环境变量 | 输入、定义默认与生效边界 | 计时机制与跨层边界 |
|---|---|---|
| `VLLM_EXECUTE_MODEL_TIMEOUT_SECONDS` | 整数字符串，秒；上游默认 300。Ascend 平台配置检查把小于 1836 的模块属性值改为 3000（`v0.26.0rc` 例外），等于或大于 1836 保留；不是读取 HCCL 配置动态联动 | `execute_model` 和 `sample_tokens` 各调用一次 `collective_rpc`，**每次调用独立按单调时钟计算截止时间** |
| `HCCL_CONNECT_TIMEOUT` | CANN 9.1.X：整数秒，范围 120–7200，默认 120；通知各节点初始化失败原因另加 20 秒，文档建链等待为设置值加 20 | 仅约束通信域首次建链握手阶段，不是每次 decode 都预留这段时间 |
| `HCCL_EXEC_TIMEOUT` | A2 HOST/HOST_TS：整数秒，0–2147483647，默认 1836，0 表示不设限。AIV：0–1091 秒，默认 1091，可按 10 ms 精度输入；0 或超上限按 1091，最终还按硬件时间间隔量化 | AIV 模式下即使环境导出更大值（如 `3600`），按对应 AIV 规则仍受 1091 秒上限约束；通信域 `hcclExecTimeOut` 可优先于环境值 |

Worker 的截止时间在发起 `collective_rpc` 时由单调时钟计算，读响应队列时用剩余预算；`non_block` 返回 future 也沿用这个截止时间，不是在调用 `future.result` 时重新开始计时。例如单次预算若已用掉 80 秒，之后等待只剩剩余秒数；它只约束当次 Worker 调用，不会把多步 decode 合并成同一份预算，而 `execute_dummy_batch` 等未传此参数的调用也不能一概套用。

上游 getter 只做 `int` 转换，没有把 `0`、负数或 `None` 字符串定义为“无限”；Ascend 平台又会改写小于阈值的值，因此不能靠填 `0` 关闭这项等待。HCCL 两种展开模式对 `0` 的含义也不同，不能把 HOST 的关闭方式复制到 AIV。延长等待只会推迟发现停滞，不会让选错的网卡恢复连通。

**`VLLM_RPC_TIMEOUT` 在 V1 引擎不是有效 Worker 超时入口。** 所查固定 vLLM 环境注册表与 Ascend 运行包均无该变量的定义或消费者，它不是上表 `VLLM_EXECUTE_MODEL_TIMEOUT_SECONDS` 的别名；默认环境校验会对未知 `VLLM_` 变量打告警（启用 `fail_on_environ_validation` 时直接拒绝），历史教程若残留该变量应与当前有效参数分开识别。

### 会报什么错

离线 enqueue / enqueue_chat 用于非生成模型时，会报只支持 generative models 的 ValueError；用等待方法的 output_type 指定了与实际结果不匹配的类型，会触发类型断言。逐条加入过程中出错时，已加入的本次请求会被取消，原异常继续抛出；调用方应按这次失败处理，不能把这次半组输入当作成功完成。

公开 RPC 的方法名不存在、回调自身失败或结果无法传回，沿执行器异常路径报告。MP 普通公共调用读取各响应队列，不能用“生成只收一个 rank”的现象推断它会忽略其余 Worker 的错误。MP 超时表示等待没有按时结束，远端操作可能已发生；含修改的调用不能把超时当成可无条件重试的依据。UniProc 的同步分支没有同样的超时保障。

- worker 的 `WorkerProc hit an exception.` 是原始异常；EngineCore 会转报 `Worker failed with error '...'`。进程死亡则是 `Worker proc ... died unexpectedly, shutting down executor.` [C40]。
- EngineCore 先以 `Dumping input data for V1 LLM engine` 开头 dump 本步清单（`vllm@0fc695fc:vllm/logging_utils/dump_input.py#L56-L81`），再报 `EngineCore encountered a fatal error.`；前端的 `EngineDeadError` 用于指路。
- RPC 等待由上表的定义默认、平台改写和显式配置共同决定；本 GLM 配方为 3000 秒。超时报 `RPC call to {method} timed out.`，例如 `RPC call to execute_model timed out.` [C12]。
- `ASCEND_LAUNCH_BLOCKING=1` 让每个算子提交后同步等待。历史 `db701c1f` 镜像在平台配置检查阶段显式拒绝它与 ACL Graph 同开并提示看 plog [C42]；`v0.30.0` 与 `main` 已移除该显式报错检查（详见[ACL Graph 版本差异](acl-graph.md#版本差异)）。plog 默认目录是 `$HOME/ascend/log/debug`；做同步定位时仍应关闭图模式让第 4 站改走 eager。

待核：生成内部仅收第 0 号回复的路径中，非 0 号 worker 抛异常时，EngineCore 收到超时还是转达的异常，尚缺本基线的实证。

Worker 超时变量为空或不是整数时，int 转换会报 ValueError。旧变量可能触发 `Unknown vLLM environment variable detected`，不代表它已生效。HCCL 建链与执行超时的具体日志随 CANN 路径而异：前者先查地址、路由、端口与对端是否启动；后者先把各 rank 同一步最后完成的操作对齐，再判断是否有某张卡提前失败。不要通过不断增大超时掩盖缺失成员。

### 开销和什么时候别开

异步调度用最多两批的队列重叠调度和执行，EngineCore 最多领先 worker 一步；排错时需将清单与对应批次配对。通信还要求所有成员到齐，一张卡卡住可能让同组其余卡一起超时，报错卡不一定是根因 [D]。同步调试用于定位算子，但关闭图模式后不再代表原来的图回放性能。

超时预算本身不会增加吞吐。调大后，故障请求及其占用的 KV/进程资源可能保留更久，故障反馈也更晚；调小则可能把仍正常运行的长步骤误判失败。需要长等待时先证实正常步骤耗时，并核 HCCL 模式上限；三层等待开始时间不同，不能简单比较数值后认定必然由哪一层先报错。

离线队列等待会积攒所有请求的最终结果，再返回整个列表；一次放入很多长输入、长输出时，应同时规划主机内存与设备缓存。普通 generate / chat 已经能处理一组输入，仅为“一次生成多条”不必拆成提交和等待两步；确实需要分别准备输入、统一收尾时再采用这组接口。

### 版本差异

**核心演进：`v0.30.0`（`c09d3e20`）默认仍走 MRV1（`VLLM_USE_V2_MODEL_RUNNER=1` 可选切 V2），而 `main`（`8d6180e2`）已删除 `model_runner_v1.py` 与旧 `spec_decode/`，通过 `apply_v2_model_runner_config_patch()` 将 [Model Runner V2](model-runner-v2.md) 收口为唯一执行路径。** 读 traceback 认第 3–5 站时，必须先确认当前版本是 MRV1 还是 MRV2：
- **`v0.30.0 (c09d3e20)`**：`NPUWorker.init_device` 默认实例化 `vllm_ascend/worker/model_runner_v1.py` 中的 `NPUModelRunner`（仅当 `use_v2_model_runner` 为真时切换至 `vllm_ascend/worker/v2/model_runner.py`）；MTP proposer 由 `vllm_ascend/spec_decode/__init__.py` 的统一 `get_spec_decode_method` 分派，草稿配置 `model_type == "glm5_next_mtp"` 或 `architectures` 含 `Glm5NextMTPModel` 时才命中白名单 `AscendMultiKVCacheGroupMTPProposer`（不是运行时见多 KV 组就自动选择）；GLM 实现已拆分至 `vllm_ascend/models/glm5next/` 目录。
- **`main (8d6180e2)`**：`NPUPlatform.check_and_update_config` 入口首行即调用 `apply_v2_model_runner_config_patch()` 强制启用 MRV2，`NPUWorker.init_device` 不再有 MRV1 分支（除多模态编码器专用 runner 外统一创建 `vllm_ascend.worker.v2.model_runner.NPUModelRunner`），投机解码栈也收归 `vllm_ascend/worker/v2/spec_decode/`。第 3–5 站的 V2 常驻设备缓冲与调用栈详见 [Model Runner V2](model-runner-v2.md)。
- **离线队列与公共控制流**：下表按四组配套快照（上游 `0fc695fc / 568afb3a / ced6857a / ba15685a` 与 Ascend `2c59ff10 / 2ed6cbba / c09d3e20 / 8d6180e2`）对照；正文七站教学图与 GLM 双机配方仍锚定历史绑定镜像 `db701c1f`（单文件 `models/glm5_next.py` 与 `ops/fused_moe/fused_moe_0_23_0.py`，不与社区发布分支混算）。

| 核对项 | `v0.23.0 (2c59ff10)` / `vllm@0fc695fc` | `v0.26.0rc (2ed6cbba)` / `vllm@568afb3a` | `v0.30.0 (c09d3e20)` / `vllm@ced6857a` | `main (8d6180e2)` / `vllm@ba15685a` |
|---|---|---|---|---|
| 第 3–5 站执行器（MRV1 vs MRV2） | 有效执行路径为 MRV1（`worker/model_runner_v1.py`） | 有效执行路径为 MRV1（`worker/model_runner_v1.py`） | **MRV1 默认**，`VLLM_USE_V2_MODEL_RUNNER=1` 可选切 `worker/v2/model_runner.py` | **MRV2 唯一路径**：`model_runner_v1.py` 移除，`platform.py` 强制 V2 补丁，见 [Model Runner V2](model-runner-v2.md) |
| 上游普通文本 `step` | 调度、执行；无直接结果时采样；处理取消后更新 | 保留次序，调度增加 prefill 节流输入 | 同 `v0.26.0rc`；HTTP SSE 辅助移至 `entrypoints/serve/utils` | 同 `v0.30.0`（`core.py#L709-L760`） |
| GLM 模型与 MTP 入口 | 维护分支 `2c59ff10` 无同名模型；专用镜像 `db701c1f` 为单文件 `models/glm5_next.py` + 旧 proposer + `fused_moe_0_23_0.py` | `2ed6cbba` 无同名 GLM 模型链 | `models/glm5next/` 分模块目录；`spec_decode/__init__.py` 按白名单分派 `AscendMultiKVCacheGroupMTPProposer` | `models/glm5next/` 延续；旧 `spec_decode/` 退役，投机栈迁入 `worker/v2/spec_decode/` |
| 离线队列与 `level=0` 暂停 | `enqueue`/`enqueue_chat`/`wait_for_completion`；默认多进程（`VLLM_ENABLE_V1_MULTIPROCESSING=1`）；`level=0` 仅停调度 | `wake_up` 额外检查执行器内存已完全唤醒；UniProc 取出 `AsyncModelRunnerOutput` | 完成暂停时另同步设备；MP 将剩余负 timeout 钳为 0；新增内部 EC 输出聚合 | 延续 `v0.30.0` 离线与公开 RPC 契约（`llm.py#L490-L618, #L725-L793`、`envs.py#L1505-L1508`、`core.py#L1071-L1111`） |
| `VLLM_EXECUTE_MODEL_TIMEOUT_SECONDS` | 上游默认 300 s；`2c59ff10` 与 `db701c1f` 将 `<1836` 改写为 3000 | 上游默认 300 s；`2ed6cbba` 无平台小值改写 | 上游默认 300 s；`c09d3e20` 平台将 `<1836` 改写为 3000 | 上游默认 300 s；`8d6180e2` 平台延续将 `<1836` 改写为 3000 |
| HCCL 两个超时 | 由安装的 CANN 版本与硬件/展开模式决定（本页 A2 数值限 CANN 9.1.X 文档） | 同左，须独立核运行时 | 同左，须独立核运行时 | 同左，须独立核运行时 |

上表公开 RPC 只核对 UniProc/MP 的默认同步调用，Ray 与自定义执行器按其实现检查；在从未卸载内存的清醒引擎上，先 `level=0` 暂停、后只恢复 `scheduling` 的示例适用于所列四版，若此前做过内存休眠则须先恢复所需内存。后版 prefill 节流条件见[调度器](vllm-scheduler.md)，V1 架构总览见[V1 架构版本表](vllm-v1-shape.md#版本差异)；GLM 双机 DP 协同暂停与实际 AIV 硬件量化等待仍需对应镜像实测。旧 `VLLM_RPC_TIMEOUT` 不适用结论限定固定 GLM 代码，不能将历史单位或其他版本行为移植过来。[!][D]

### 源码位置

超时证据：来源 41 是上游定义默认，12 是两次 RPC 的参数传递、截止时间与队列等待；58 是固定 Ascend 改写，59–60 是 CANN 9.1.X 范围与覆盖规则，61 是配方输入。62–63 对照未知环境变量检查，69 补充严格检查默认关闭；64–68 对照上游三版默认和 Ascend 分支差异。v0.26 rc 的无改写结论还核过整个固定运行包文本，而非仅搜索一个函数。

`v0.30.0` / `main`（及历史候选快照）的入口与分派对应来源 70–76；77–78 补齐超时默认和平台改写。GLM 缓存协调器的静态选择由 79–83 的模型识别与默认、84–86 的缓存标记及分组、87 的 DeepSeek 特判、48 的 Ascend 工厂和 88 的上游工厂共同支撑；不能只凭其中一个函数名推断最终对象。

来源 89–90 对照旧两版的普通 step（包括取消处理），91–93 支持 main 的 GLM 注册、MTP 分派和草稿白名单。发布分支缺少本文同名 GLM 模型的结论，限定于固定 2c59ff10 / 2ed6cbba 的 models 目录树及文本检索，不扩张为所有外部插件都不能支持该模型。

离线队列的官方入口见来源 94；95–97 对应提交、对话模板入口、逐条加入时的异常处理，以及等待全部、仅收最终结果、按编号排序。98–102 与原来源 7 对应默认多进程、立即发送及后台循环和进程内直接 step，103–105 对应暂停与唤醒。106–116、117–128、129–140 依次对照 `v0.26.0rc`、`v0.30.0 (ced6857a)` 与历史归档上游快照 `84030bbe` 的相同调用入口；当前 `main (ba15685a)` 的入口、默认多进程与 `level=0` 休眠见页末新增锚点（`llm.py#L490-L618, #L725-L793`、`envs.py#L1505-L1508`、`core.py#L1071-L1111`）。128、140 是新版完成暂停时的设备同步。`LLM.enqueue` 注释中“不开始处理”的一句话须结合客户端模式阅读，默认后台模式的结论来自实际发送与忙循环，不能只引用这句注释。

公开 RPC：141–144 是 `0fc695fc / 568afb3a / ced6857a` 与归档 `84030bbe` 的 Python 签名与用途（当前 `ba15685a` 见 `llm.py#L490-L618`）；145–148 将入口追到当前 EngineCore/执行器，149–152 是对应 UniProc，153–156 是对应 MP 的默认结果收集与截止时间。157–161 区分模型回调、Worker 包装器和方法分派；162–163 接到固定 GLM 的实际 `get_model`。原来源 13 与新增 164–166 对照 Worker 异常及输出处理边界，`c09d3e20` 执行转交与 V2 配置校验补丁分别见 `worker.py#L774-L845` 与 `patch_use_v2_model_runner.py#L18-L63`。这里的两项 A/B 是控制返回示意，没有在 NPU 上执行回调。

**读源码的顺序。** 先确认版本，GLM 的文件名和类名变化见上表；模型文件可能仍写上游类名，运行时对象已被替换，搜索时要追到注册入口。

1. `vllm/v1/engine/core.py`：`EngineCoreProc.run_busy_loop` 和 `EngineCore.step_with_batch_queue`，看一步的骨架。
2. `vllm/v1/core/sched/scheduler.py`：`Scheduler.schedule` 和 `update_from_output`，看第 2、6 站。
3. `vllm/v1/executor/multiproc_executor.py`：`MultiprocExecutor.collective_rpc` 和 `WorkerProc.worker_busy_loop`，看跨进程交接。
4. `vllm_ascend/worker/model_runner_v1.py`：`NPUModelRunner.execute_model` 和 `sample_tokens`，看第 3–5 站，其余方法按调用跳转。
5. `vllm_ascend/models/glm5_next.py`：`AscendGlm5NextDecoderLayer`，看一层怎样分派到 KDA、稀疏 MLA、MoE。

七站的编号沿用[一条请求](one-request.md)，是教学上的分段，源码里没有叫这个名字的东西 [A]。

**一步的骨架**

- 引擎忙循环：`EngineCoreProc.run_busy_loop` → `_process_input_queue` → `_process_engine_step` → `self.step_fn()`。
- `step_fn` 指向 `step` 还是 `step_with_batch_queue`，由批次队列的长度决定：异步调度打开、用 v1 runner、没开流水线并行时 `max_concurrent_batches` 是 2（`vllm@0fc695fc:vllm/config/vllm.py#L497-L507`），于是走后者 [C8]。官方启动命令里没写 `--async-scheduling`，按自动判定它是开着的 [I]，启动日志的 `Asynchronous scheduling is %s.` 那一行可以确认 [C10]。
- 调度器类：异步调度打开时 `get_scheduler_cls` 返回 `AsyncScheduler` [C44]，它除了构造函数 `__init__`（调完父类后只建 `_spec_token_placeholders`、记下 `pp_size`）之外，只重写 `_update_after_schedule` 和 `_update_request_with_output` 两个方法 [C49]。EngineCore 初始化时先 `load_general_plugins()`、再取调度器类（`vllm@0fc695fc:vllm/v1/engine/core.py#L106-L136`），`async_scheduler.py` 在这之后才第一次被导入，所以它的父类应当是已被换名的 `BalanceScheduler` [I]；要实证，可在启动后打印调度器对象的 `__mro__`。
- `step_with_batch_queue` 的普通文本路径见两次 RPC 图；队列已满或没有后续请求可调度时，取最老一批 `future.result()`，再 `update_from_output`。需要前批 token 的结构化输出会延后采样。队列最多装两批，所以 EngineCore 最多领先 worker 一步 [D]。

**进程边界**

| 边界 | 通道与代码 |
|---|---|
| API server ↔ EngineCore | `MPClient` 建一个 ROUTER 口发、一个 PULL 口收；本部署两组引擎跨机器，地址取 node0 的 TCP 端口而不是本机 IPC 路径 [C5] |
| EngineCore → 8 个 worker | `collective_rpc` 把 `(方法名, args, kwargs, output_rank)` 写进 `rpc_broadcast_mq`，`non_block=True` 时返回 future |
| worker → EngineCore | `worker_busy_loop` 取出消息、`getattr(self.worker, method)` 调用，再把结果写回自己的响应队列；本页生成调用指定只读 `output_rank` 那一路，它等于 `world_size − tp × pcp`（pcp 是 prefill 上下文并行的组大小，本部署为 1），算出来是 0 [C14] |
| 每一步的 DP 对齐 | `_sync_metadata_across_dp` 把 `[num_tokens, cudagraph_mode]` 拼成 `2 × dp_size` 的 int32 张量做一次 All-Reduce，默认走 DP 组的 CPU（gloo）组，`dp_allreduce_on_npu` 打开才走 NPU 组 [C28] |
| 两个 EngineCore 之间 | `DPEngineCoreProc.run_busy_loop` 里没活可跑就 `execute_dummy_batch`，每 32 步用 `_has_global_unfinished_reqs` 做一次 All-Reduce [C27] |

`MultiprocExecutor` 在一种情况下会被换成 `AscendMultiprocExecutor`：设了环境变量 `DYNAMIC_EPLB` 或 `EXPERT_MAP_RECORD` 时才导入那个 patch（`vllm-ascend@db701c1f:vllm_ascend/patch/platform/__init__.py#L47-L48`），它只重写 `_init_executor`。官方双机部署没设这两个变量，所以本页写的类名在官方配置下成立；开了 EPLB 的部署会在栈里看到另一个类名。

**第 2 站的五处 patch**

| 被换的东西 | 换成什么、什么时候生效 |
|---|---|
| `get_kv_cache_groups` | 按 GLM 的布局把各层分成缓存组，见 `vllm-ascend@db701c1f:vllm_ascend/patch/platform/patch_kv_cache_utils.py#L517-L548` |
| `get_kv_cache_coordinator` | 换成 Ascend 工厂；固定 GLM 配方默认关闭 prefix caching，回上游得到 `KVCacheCoordinatorNoPrefixCache`；显式开启且保留多个缓存组时才走 `AscendHybridKVCacheCoordinator` [C48] |
| `MambaManager` | 换成 `AscendMambaManager`，改的是前缀命中与外部 KV 的分支（`vllm-ascend@db701c1f:vllm_ascend/patch/platform/patch_mamba_manager.py#L18-L84`） |
| `Scheduler._mamba_block_aligned_split` | 换成对 GLM 按状态存档点对齐切 token 的版本 [C46]；`schedule` 只在 `mamba_cache_mode == "align"` 时调用它（`vllm@0fc695fc:vllm/v1/core/sched/scheduler.py#L259-L263`），官方部署为 `none`，R1 的路径上不执行 |
| `Scheduler` 这个名字与 `EngineCoreProc.run_engine_core` | 指向 `BalanceScheduler` 与补丁版启动函数；`enable_balance_scheduling` 关着时两者都直接转给原来的实现 [C33]，见 [Balance Scheduling](balance-scheduling.md) |

这里的缓存协调器选择由有效配置决定。固定 GLM 同时有不同类型的注意力状态，上游将它识别为 hybrid 模型，生成任务默认关闭 prefix caching，官方配方也未覆盖这一项。它的缓存标记是 glm5_next，不满足工厂中优先的 deepseek_v4 特判；关闭前缀缓存后，即使有多个缓存组，也回到上游的无前缀复用协调器。改成显式开启时再结合组数选择，不能仅凭“混合模型”推断一定使用 AscendHybrid。该结论来自固定源码与配方，实际安装和最终配置仍以启动信息为准。

**七站的函数**

| 站 | 入口 | 往下调 |
|---|---|---|
| 1 | `OpenAIServingChat.create_chat_completion` | `render_chat_request` → `AsyncLLM.add_request`（`process_inputs`，构造 `EngineCoreRequest`）→ `_add_request`（`output_processor.add_request`、`add_request_async`）；选 DP 组见[数据并行](data-parallel.md) |
| 2 | EngineCore 收件经 `preprocess_add_request` 构造 `Request` → `Scheduler.add_request` 入队 → `schedule`（`Scheduler` 上定义；按上述导入顺序推断经 `BalanceScheduler` 转入，待 MRO 验证） | `KVCacheManager.allocate_slots` → 各缓存组管理器 → `BlockPool.get_new_blocks`；收尾 `AsyncScheduler._update_after_schedule`；规则见[调度器](vllm-scheduler.md) |
| 3 | `NPUWorker.execute_model` [C15] | `NPUModelRunner.execute_model` → `_update_states` → `_prepare_inputs` → `_determine_batch_execution_and_padding` → `_build_attention_metadata` |
| 4 | `_model_forward` | `ACLGraphWrapper.__call__` → `AscendGlm5NextDecoderLayer` → `AscendSFAImpl` / `AscendKimiGatedDeltaNetAttention` / `AscendFusedMoE.forward_impl` |
| 5 | `NPUModelRunner.sample_tokens` | `_sample` → `_bookkeeping_sync` → `propose_draft_token_ids` → `_run_merged_draft` |
| 6 | `update_from_output`（`Scheduler` 上定义） | `AsyncScheduler._update_request_with_output` → `_free_request` → `KVCacheManager.free` |
| 7 | `OutputProcessor.process_outputs` | `detokenizer.update` → `RequestOutputCollector` → `chat_completion_stream_generator` |

- 第 3 站整批没有 token 时，`execute_model` 在 `_prepare_inputs` 之前分流：没有 KV 传输组就返回空结果，否则调用 `kv_connector_no_forward`；外部启动器 `external_launcher` 与 DP 同开时，这一分支还先执行 `_dummy_run(1)`，以免组间协调失步（来源 16、57）。本页固定部署不使用外部启动器，它的空闲组陪跑走前述 `execute_dummy_batch` 路径。第 4 站算完 `compute_logits` 把结果存进 `ExecuteModelState` 并返回空值，第 5 站从那里取 [C16]。
- 第 4 站的 `set_ascend_forward_context` 保存宽度和 MoE 通信方式；第 6 站 `_free_request` 后，`finished_req_ids` 随下一份清单通知 worker，`EngineCoreOutputs` 经 ZMQ 回前端。
- `NPUWorker.execute_model` 在这套部署下按 msmonitor 配置计步，已建立 profiler 时也推进剖析步数，然后转交 runner；流水线并行的收发分支因为只有一个 stage 不执行。
- 草拟总走 eager：草稿器初始化时 `_is_glm_model` 为真就把 `use_cuda_graph` 置回 False [C51]；`GLM series models with speculative decoding currently do not support graph mode` 这条警告只在草稿原本要录图（草稿配置没写 `enforce_eager: true`）时才打，官方双机命令写了，所以这套部署不打，见[投机解码的 GLM 双机一节](speculative-decoding.md#落到-glm-双机每步-1--3-个位置mtp-层连跑-3-遍)。

**vllm-ascend 的六个接入点**

| 接入点 | 代码 |
|---|---|
| 平台插件 | 包元数据里的 `vllm.platform_plugins` 入口 `vllm_ascend:register` 返回 `"vllm_ascend.platform.NPUPlatform"`；general plugin 入口里的 `_ensure_global_patch` 调 `adapt_patch(is_global_patch=True)`，注释写明是为了让 EngineCore 子进程里也打上补丁 |
| worker 类 | `NPUPlatform.check_and_update_config` 把 `parallel_config.worker_cls` 设成 `vllm_ascend.worker.worker.NPUWorker` |
| 注意力后端 | `get_attn_backend_cls` 按 `(use_mla, use_sparse, use_compress)` 查表，走通用路径的稀疏 MLA 命中 `(True, True, False)` → `AscendSFABackend`；GLM 的稀疏 MLA 层不经过这张表，后端由层内部的缓存层返回 `AscendIndexerKPoolMLABackend`（`ops/indexer_kpool_mla.py#L78`、`#L136-L137`），该后端直接继承 `AttentionBackend`，和 `AscendSFABackend` 是兄弟类；继承只发生在下一层——实现类 `AscendIndexerKPoolMLAImpl` 继承 `AscendSFAImpl`，元数据类和它的构建器同样各自继承 SFA 的对应类 |
| custom op | `register_ascend_customop` 在 worker 初始化时逐个 `CustomOp.register_oot`；vLLM 是 0.23.0 时将 `FusedMoE` 与 `KimiGatedDeltaNetAttention` 分别替换为 `AscendFusedMoE` 与 `AscendKimiGatedDeltaNetAttention` [C32] |
| patch | 第 2 站的五处见上表 |
| 模型注册 | `Glm5NextForConditionalGeneration` → `AscendGlm5NextForConditionalGeneration`，它内部再按 `Glm5NextForCausalLM` 建文本模型 |

进程名兼日志前缀：EngineCore 进程是 `EngineCore_DP{rank}`，worker 按并行配置拼成 `Worker_DP{}_TP{}_EP{}` [C13]，整体格式是 `(名字 pid=N) `；异常字符串统一见上方「会报什么错」。

- 来源 56：vllm@0fc695fc，vllm/v1/engine/async_llm.py，L408–L412。
- 来源 57：vllm-ascend@db701c1f，vllm_ascend/worker/model_runner_v1.py，L2027–L2057。
- `v0.30.0 (c09d3e20)` 与 `main (8d6180e2)` 演进实核：MRV1 默认 vs MRV2 唯一路径见 `vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L498-L518`、`vllm-ascend@8d6180e2:vllm_ascend/platform.py#L606-L622` 与 `vllm-ascend@8d6180e2:vllm_ascend/worker/worker.py#L589-L618`；两版超时小值改写见 `c09d3e20:platform.py#L942-L950` 与 `8d6180e2:platform.py#L1106-L1114`；`v0.30.0` MTP 统一分派见 `c09d3e20:spec_decode/__init__.py#L41-L69`；上游 `ba15685a` 超时、`step`/`step_with_batch_queue` 与离线入口见 `vllm@ba15685a:vllm/envs.py#L1952-L1954`、`vllm/v1/engine/core.py#L709-L760`、`vllm/entrypoints/llm.py#L490-L618`。
