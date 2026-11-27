---
id: vllm-ascend-overview
title: vllm-ascend 如何接入 vLLM
type: concept
legacyAnchors:
  一条请求走到这里a0a4-每站换了什么: 异构模型怎样接管缓存输入和前向
summary: >-
  vllm-ascend 是让 vLLM 跑在昇腾 NPU 上的独立插件包：沿用 vLLM 的请求与引擎框架，通过平台、patch、模型注册、算子与配置五个扩展点接进主线，按需接管缓存规格、输入拼接、模型前向与集合通信。
aliases:
  - vLLM-Ascend
  - vLLM Ascend
  - vllm_ascend
  - 昇腾适配层
  - 昇腾插件
  - NPU 插件
  - 硬件插件
  - out-of-tree 插件
  - Ascend 接入
  - 职责与状态归属
  - 分工
  - 边界
  - vLLM 与 vllm-ascend
  - 状态归属
  - 关键代码在哪
  - 归属边界
  - 五个扩展点
  - NPU 硬件插件
  - vllm-ascend 架构
chapters:
  - '10'
order: 20
sources:
  - 'vllm-ascend@db701c1f:setup.py#L543-L550'
  - 'vllm-ascend@db701c1f:vllm_ascend/__init__.py#L18-L35'
  - 'vllm-ascend@db701c1f:vllm_ascend/__init__.py#L38-L75'
  - 'vllm@0fc695fc:vllm/plugins/__init__.py#L14-L19'
  - 'vllm@0fc695fc:vllm/plugins/__init__.py#L28-L82'
  - 'vllm@0fc695fc:vllm/platforms/interface.py#L105-L113'
  - 'vllm-ascend@2c59ff10:vllm_ascend/platform.py#L96-L146'
  - 'vllm-ascend@db701c1f:vllm_ascend/platform.py#L184-L203'
  - 'vllm-ascend@db701c1f:vllm_ascend/platform.py#L650-L662'
  - 'vllm-ascend@db701c1f:vllm_ascend/platform.py#L805-L832'
  - 'vllm-ascend@db701c1f:vllm_ascend/platform.py#L869-L871'
  - 'vllm-ascend@db701c1f:vllm_ascend/worker/worker.py#L89-L96'
  - 'vllm-ascend@db701c1f:vllm_ascend/worker/worker.py#L505-L520'
  - 'vllm-ascend@db701c1f:vllm_ascend/worker/worker.py#L599-L677'
  - 'vllm-ascend@db701c1f:vllm_ascend/worker/model_runner_v1.py#L287-L310'
  - 'vllm-ascend@db701c1f:vllm_ascend/models/__init__.py#L1-L25'
  - 'vllm-ascend@db701c1f:vllm_ascend/utils.py#L563-L567'
  - 'vllm-ascend@2c59ff10:vllm_ascend/attention/attention_v1.py#L78-L79'
  - >-
    vllm-ascend@2c59ff10:vllm_ascend/distributed/device_communicators/npu_communicator.py#L23-L23
  - 'vllm@0fc695fc:vllm/v1/executor/abstract.py#L37-L92'
  - 'vllm@0fc695fc:vllm/v1/engine/core.py#L236-L290'
  - 'vllm@0fc695fc:vllm/v1/engine/core.py#L443-L472'
  - 'vllm@0fc695fc:vllm/v1/core/sched/output.py#L181-L241'
  - 'vllm@0fc695fc:vllm/v1/outputs.py#L234-L267'
  - 'vllm-ascend@db701c1f:vllm_ascend/worker/model_runner_v1.py#L850-L870'
  - 'vllm-ascend@db701c1f:vllm_ascend/worker/model_runner_v1.py#L1262-L1278'
  - 'vllm-ascend@db701c1f:vllm_ascend/worker/worker.py#L894-L907'
  - 'vllm-ascend@db701c1f:vllm_ascend/models/glm5_next.py#L2072-L2105'
  - 'vllm-ascend@db701c1f:vllm_ascend/models/glm5_next.py#L1138-L1232'
  - >-
    vllm-ascend@db701c1f:vllm_ascend/patch/platform/patch_kv_cache_utils.py#L517-L548
  - 'vllm-ascend@2c59ff10:setup.py#L506-L551'
  - 'vllm-ascend@2ed6cbba:setup.py#L543-L551'
  - 'vllm-ascend@baa023ad:setup.py#L506-L517'
  - 'vllm-ascend@2c59ff10:docs/source/index.md#L24-L26'
  - 'https://docs.vllm.ai/projects/ascend/en/latest/index.html'
  - >-
    raw:sha256-7309d8d8afbceef48c4722eaa0dfaa463eb2e91502daea9f8c398efbebe0ed7e.md#L1-L1169
  - 'vllm-ascend@7d825229:setup.py#L506-L517'
  - 'vllm-ascend@7d825229:vllm_ascend/models/__init__.py#L62-L88'
  - >-
    vllm-ascend@7d825229:vllm_ascend/patch/platform/patch_use_v2_model_runner.py#L18-L42
  - 'vllm-ascend@7d825229:vllm_ascend/ascend_config.py#L1906-L1928'
  - 'vllm@0fc695fc:vllm/platforms/__init__.py#L212-L281'
  - 'vllm@0fc695fc:vllm/entrypoints/serve/utils/api_utils.py#L149-L167'
  - 'vllm@0fc695fc:vllm/entrypoints/cli/main.py#L34-L39'
  - 'vllm-ascend@db701c1f:vllm_ascend/worker/worker.py#L693-L719'
  - 'vllm-ascend@db701c1f:vllm_ascend/platform.py#L668-L700'
  - 'vllm-ascend@db701c1f:vllm_ascend/patch/platform/__init__.py#L17-L57'
  - 'vllm-ascend@db701c1f:Dockerfile.a2#L88-L99'
  - 'vllm-ascend@db701c1f:vllm_ascend/patch/worker/__init__.py#L77-L89'
  - 'vllm-ascend@db701c1f:vllm_ascend/utils.py#L763-L768'
  - 'vllm-ascend@db701c1f:vllm_ascend/ops/indexer_kpool_mla.py#L78-L84'
  - 'vllm-ascend@db701c1f:vllm_ascend/worker/block_table.py#L14-L101'
  - 'vllm-ascend@db701c1f:vllm_ascend/worker/block_table.py#L329-L387'
  - 'vllm-ascend@c09d3e20:setup.py#L506-L517'
  - 'vllm-ascend@c09d3e20:vllm_ascend/__init__.py#L52-L110'
  - 'vllm-ascend@c09d3e20:vllm_ascend/device/hardware_profile.py#L278-L355'
  - 'vllm-ascend@c09d3e20:vllm_ascend/patch/platform/patch_use_v2_model_runner.py#L18-L42'
  - 'vllm-ascend@8d6180e2:setup.py#L506-L517'
  - 'vllm-ascend@8d6180e2:vllm_ascend/__init__.py#L52-L118'
  - 'vllm-ascend@8d6180e2:vllm_ascend/device/hardware_profile.py#L372-L465'
  - 'vllm-ascend@8d6180e2:vllm_ascend/mrv2_utils.py#L29-L65'
  - 'vllm-ascend@c09d3e20:vllm_ascend/platform.py#L247-L288'
  - 'vllm-ascend@c09d3e20:vllm_ascend/platform.py#L1363-L1377'
  - 'vllm-ascend@c09d3e20:vllm_ascend/utils.py#L1482-L1553'
  - 'vllm-ascend@c09d3e20:vllm_ascend/models/__init__.py#L7-L101'
  - 'vllm-ascend@c09d3e20:vllm_ascend/observability/provider.py#L8-L21'
  - 'vllm@ced6857a:vllm/model_executor/models/registry.py#L196-L205'
  - 'vllm@ced6857a:vllm/platforms/interface.py#L134-L164'
  - 'vllm@ba15685a:vllm/platforms/interface.py#L136-L166'
relations:
  - to: vllm-v1-shape
    kind: builds-on
    note: 先认识引擎、执行器、Worker 与 Runner，再定位 Ascend 的接入位置
  - to: engine-processes
    kind: builds-on
    note: 插件清单与补丁防重标志均驻留在单进程内存中，先看清多进程拓扑再定位插件在各进程的加载入口
  - to: hardware-devices
    kind: builds-on
    note: 插件总览对 NPU 平台与本部署每卡 Worker 的分工说明，以硬件页区分处理器、软件可见设备和设备执行进程为基础。
  - to: ascend-model-onboarding
    kind: builds-on
    note: 先从新模型上线的实用路径认识昇腾支持边界，再深入插件包的五个系统扩展点
  - to: cann-hccl
    kind: builds-on
    note: 插件层将设备通信器绑定到 NPUCommunicator 并对接底层 HCCL 集合通信库
verified:
  - releases/v0.23.0
  - releases/v0.26.0rc
  - releases/v0.30.0
  - main
evidence: C
contradicts: []
updated: '2026-11-19'
origin: gap
rawSources:
  - >-
    raw/sha256-07ac167778fb354bab1262ce0c43ab7108f83f2ebe56ed167d006f77e072ff62.md
  - >-
    raw/sha256-7309d8d8afbceef48c4722eaa0dfaa463eb2e91502daea9f8c398efbebe0ed7e.md
---

## 装上 vllm-ascend 以后，vLLM 里哪些部分换成了昇腾的？

`vllm-ascend` 是让 vLLM（通用大模型推理引擎）跑在昇腾 NPU（华为 AI 加速卡）上的独立插件包，本知识库也叫它「昇腾适配层」。它不复制 vLLM 仓库：收发请求、分词和主循环继续走 vLLM 框架，卡上计算（前向）、注意力算子、模型层和卡间通信则换成昇腾实现；遇到特殊缓存布局或调度策略时，插件也会反过来调整引擎侧配置。

可以把两边的关系想象成「通用总控台配专用硬件底座」：**平台**（platform）回答框架对硬件的一切提问，**Worker**（卡上执行者）守着一张加速卡干活。一条请求进来后，引擎里的调度器（Scheduler）先排好「本步算哪些词元（token）、借哪些键值缓存（KV cache）块」，执行器（Executor）把这份轻量计划发给 Worker；Worker 内部的模型运行器（Model Runner）再把计划翻成 NPU 张量，驱动模型与昇腾算子算完交回引擎（Worker 是否独立成子进程由 `uni` / `mp` 执行器决定，见[引擎进程](engine-processes.md)）。

## 为什么做成插件，不直接改一份 vLLM？代价在哪

如果把上游代码复制一份自己改（fork），上游每发一版都要手工合并冲突。`vllm-ascend` 改走硬件插件（out-of-tree）路线：vLLM 在核心链路预留扩展口，昇腾包在安装时写下一张入口清单（entry points），运行期由 vLLM 按需读取并挂接。两个包各自独立发版，上游预留的平台契约见 [vLLM 的平台接口](vllm-platform-interface.md)。

插件化换来独立演进，也带来三笔固定代价：

- **没留接口的地方只能打补丁（patch）**：在进程内存里把上游函数或类改绑到昇腾实现，因此单读上游源码未必等于实际执行逻辑（四代版本 `patch_*.py` 数量演进见文末[版本差异](#版本差异)）。
- **多进程各自重复初始化**：插件加载记录与补丁防重标志只保存在当前 Python 进程内存里。命令行默认采用 `spawn` 启动全新子进程解释器时，前端、EngineCore（引擎核心）和每个独立 Worker 都要各读一次清单、各打一次补丁；未走命令行准备钩子的 EngineCore 子进程，就要靠通用插件入口补齐全局补丁。
- **与上游版本紧耦合**：上游一旦改动函数名或入参签名，对应补丁就要同步适配；部分补丁还挂着版本判断或第二代运行器（MRV2）门控。

## 两边各管什么：五个扩展点

**vLLM 管请求接入与调度账本，vllm-ascend 管 NPU 执行与硬件适配**，双方在五个扩展点交汇：

```wiki-diagram
file: vllm-ascend-overview-fig-two-repo-map
```

先沿一条标准 **`Qwen3-8B`** 请求（`v0.30.0` 主基线，跑在常见 Atlas A2 / A3 卡上），看清五个扩展点各自做什么：

- **平台（`NPUPlatform`）**：启动时读取硬件档案，选定标准 `NPUWorker`、注意力后端与卡间通信器（`NPUCommunicator`），并在普通非混合模型未指定块长（或开启前缀缓存 / 分块预填充）时将 `block_size`（每个缓存块的词元容量）定为 `128`。详见[插件发现与模型注册](platform-plugin-registration.md)与 [NPUPlatform](npu-platform.md)。
- **补丁（patch）**：在上游未留接口处替换函数或类，按作用进程分为平台侧补丁与 Worker 侧补丁（如模型运行器代际开关、缓存分组对齐）。详见 [Patch 机制](ascend-patch-system.md)。
- **模型注册**：像 `Qwen3-8B`（`Qwen3ForCausalLM`）直接复用上游内置模型类；上游未内置或需昇腾定制的架构，则由插件在模型注册表（`ModelRegistry`）中指向昇腾实现——`v0.30.0` 共执行 **29 条 `register_model` 注册调用**（含兼容架构别名与 `Qwen3_5*` 覆写项，见[模型入口](platform-plugin-registration.md#模型入口从架构名找到昇腾的-glm-实现)；多模态视觉塔 ViT 特征缓存见[多模态视觉编码与特征缓存](multimodal-encoder-cache.md)）。
- **算子与核函数（kernel）**：把关键计算落到昇腾底层算子库 CANN 与集合通信库 HCCL 上——标准分组查询注意力（GQA）走 `AscendAttentionBackend` 调融合注意力算子 FIA（`FusedInferAttentionScore`），此外还覆盖混合专家（MoE）、8 位权重量化与激活量化（W8A8）矩阵乘及卡间通信。详见[算子与 kernel](ops-and-kernels.md)、[注意力后端](attention-backend-family.md)、[CANN 与 HCCL](cann-hccl.md) 与 [W8A8 量化](quantization.md)。
- **配置（`AscendConfig`）**：把命令行参数（CLI）、`--additional-config` JSON 字符串与环境变量三路开关收拢成进程内的配置对象。详见 [Ascend 配置](ascend-config-system.md)（底层运行时环境变量见[昇腾算子下发流水与运行时调优](ascend-runtime-and-tuning.md)）。

边界与演进分支集中看三点：`v0.30.0` 用 `HardwareProfile` 统一描述 `A2` / `A3` / `_310P`（推理卡 310P 另选 `NPUWorker310` 与兼容注意力后端）/ `A5` 四代硬件，开启 Xlite 图或满足 FA3、混合注意力、`deepseek_v4`、`C8` 量化条件时各有专门的 Worker、后端或块长分支；运行器代际上，`v0.30.0` 默认跑第一代 `NPUModelRunner`（MRV1）并与 `worker/v2/`（MRV2）并存，`main` 分支则已移除 MRV1 并退役 `patch_v2/` 子目录。

状态归属同样沿这条线切开：排队进度与整数块号归上游调度器，本步张量映射、注意力元数据与显存里的 KV cache 张量归 Worker。请求卡住没排上，先查队列预算与块分配；生成内容读错上下文，再查位置索引与 [block table](block-table.md)（块表）。

## 异构模型怎样接管缓存、输入和前向

当模型从同构 GQA 换成混合注意力加跨机专家并行时，五个扩展点会一路接管缓存规格、块表展开与模型层实现。下表对照历史 **GLM-5.3-Flash** 双机绑定算例（例外 B：`2×A2×8`、`TP8` 张量并行 / `DP2` 数据并行 / `EP16` 专家并行、`W8A8` 量化，钉住 `vllm@0fc695fc + vllm-ascend@db701c1f`，出处见[部署前提](glm-5-3-flash-two-node.md#部署前提)与[一条请求](one-request.md)）：

| 主线站点 | 上游 vLLM 负责什么 | `vllm-ascend` 在这一站接管什么 |
|---|---|---|
| **A0 启动** | 拉起 20 个核心角色进程（16 个 Worker 守卡，不含 `node1` 驻留启动器与辅助进程）；默认 `spawn` 假设下 `1 + 2 + 16 = 19` 个核心角色进程各加载一次通用插件组（平台插件按首次访问懒解析另计） | 平台选定 `NPUWorker`、注入 `--quantization ascend`；切出 KV 池后非 eager（非逐算子即时执行）路径进入预热与图捕获（见[引擎进程](engine-processes.md)） |
| **A1 入口** | HTTP 网络收发、聊天模板、分词与 DP 选组全部复用上游 | 参数解析与通用插件期打好模型类型配置补丁并登记独立模型架构，使 `vLLM 0.23.0` 识别 GLM 配置与类名 |
| **A2 调度** | `Scheduler` 排步与块池记账归上游 | 昇腾补丁算定块长与分组：逻辑块统一对齐为 `640` 个位置，四类状态编成 `5` 个缓存组（唯一推导见 [KV cache 规格](kv-cache-spec.md)） |
| **A3 准备输入** | 调度计划跨进程下发 | `NPUModelRunner` 将计划转成 NPU 张量、维护 5 张块表，并把 full 组 `640` 逻辑块拆成 `640 ÷ 128 = 5` 个 `128` 内核块（见 [Block Table](block-table.md)） |
| **A4 逐层前向** | 驱动前向与采样接口 | 全 45 层由昇腾包 GLM 模型组织：34 层线性注意力 [KDA](linear-attention.md) 走自定义算子 `CustomOp`、11 层[稀疏 MLA](sparse-attention.md) 绑定专用后端（`34 + 11 = 45`）；42 个主干 [MoE](moe.md) 层按 [EP16](expert-parallel.md) 分摊到 16 张卡 |

## 常见误解

- **「它是 vLLM 的 fork」**——不是。仓库里没有 vLLM 的代码副本，两个包各自安装。
- **「插件就不碰上游代码」**——只对一半。没接口的地方在运行时换掉上游函数，GLM 基线有 59 个 patch 文件。
- **「入口清单交的就是平台对象」**——交的只是一行类路径。vLLM 挑定硬件后才导入，免得提前拉起昇腾底层库。
- **「昇腾的行为不在继承类里，就在 patch 里」**——对 GLM 不成立：模型代码整份在昇腾包里，专用算子在昇腾的算子目录里。
- **「调度归上游，和昇腾无关」**——KV cache 的块长和分组由昇腾 patch 决定。
- **「哪个版本都能跑本页 GLM-5.3-Flash」**——固定 v0.23 维护版和 v0.26 rc 的模型目录里没有本页这份 GLM5Next 实现；不能据此推断所有 GLM 系列模型都不支持，见[版本差异](#版本差异)。

## 对照源码

### 怎么开

安装插件包后，vLLM 还需通过入口清单发现它，并按允许加载名单筛选；包可导入并不代表插件已激活。`v0.30.0` 正式版在 `setup.py#L506-L517` 中声明三组共 6 个 entry point：平台组 `vllm.platform_plugins` 为 `ascend = vllm_ascend:register`（仅返回类路径字符串 `"vllm_ascend.platform.NPUPlatform"`，由 vLLM 自行导入）；通用组 `vllm.general_plugins` 有 4 个入口（分别登记 KV 连接器与权重传输引擎、[netloader](netloader-guide.md) 与 rfork 加载器、服务级 profiling 配置、模型架构实现，`main` 在 `register_connector` 中另增 `ec_transfer` 注册）；第三组 `ms_service_metric.providers` 面向外部服务指标采集消费方，经 `get_metric_provider()` 懒导入 `ms_service_metric` 依赖（`observability/provider.py#L8-L21`），不在 `vllm` 自身启动时强依赖该包。历史 GLM 双机镜像声明前两组共 5 个入口名 [来源 1](https://github.com/vllm-project/vllm-ascend/blob/db701c1f/setup.py#L543-L550)、[来源 3](https://github.com/vllm-project/vllm-ascend/blob/db701c1f/vllm_ascend/__init__.py#L38-L75)，启动流程见[双机启动时发生了什么](glm-5-3-flash-two-node.md#启动时发生了什么)。平台组在每个进程第一次访问当前平台时懒解析加载 [来源 4](https://github.com/vllm-project/vllm/blob/0fc695fc/vllm/plugins/__init__.py#L14-L19)、[来源 5](https://github.com/vllm-project/vllm/blob/0fc695fc/vllm/plugins/__init__.py#L28-L82)。

四个通用入口里有三个先调 `_ensure_global_patch()`，模型入口不调：当 EngineCore 作为未执行 CLI 准备钩子的 `spawn` 子进程启动（或端到端测试主进程的 `conftest` 钩子未带入子进程）时，全局补丁靠这些通用入口补齐 [来源 2](https://github.com/vllm-project/vllm-ascend/blob/db701c1f/vllm_ascend/__init__.py#L18-L35)。

`NPUPlatform` 继承上游 `Platform`（`vllm@ced6857a:vllm/platforms/interface.py#L134-L164`、`vllm@ba15685a:vllm/platforms/interface.py#L136-L166`，历史见 [来源 6](https://github.com/vllm-project/vllm/blob/0fc695fc/vllm/platforms/interface.py#L105-L113)），标记为 `OOT`（out-of-tree），设备名 `npu`，可见设备环境变量 `ASCEND_RT_VISIBLE_DEVICES`，dispatch key 为 `PrivateUse1`，简单编译后端设为 `eager`（关闭默认 `torch.compile`，[来源 7](https://github.com/vllm-project/vllm-ascend/blob/2c59ff10/vllm_ascend/platform.py#L96-L146)；昇腾图模式走独立管线，见[图模式层](graph-mode-layer.md)）。参数解析前，`pre_register_and_update` 向解析器补充 `--quantization ascend` 并触发全局 patch [来源 8](https://github.com/vllm-project/vllm-ascend/blob/db701c1f/vllm_ascend/platform.py#L184-L203)。

`v0.30.0` 其余核心分派：`worker_cls` 为 `auto` 时按 `HardwareProfile` 选定继承 `WorkerBase` 的 `NPUWorker`（支持标准补丁且开启 Xlite 时切 `XliteWorker`，310P 选 `NPUWorker310`，见 `platform.py#L1363-L1377`；`refresh_block_size` 对普通非混合模型及前缀缓存/分块预填充对齐 `128`，对 `C8`、`deepseek_v4` 与混合模型各有分支，见 `utils.py#L1482-L1553`）；`NPUWorker` 默认创建继承 `GPUModelRunner` 的 `NPUModelRunner`（显式开关切 V2，`main` 全量走 `worker/v2/`）；注意力后端先判非 PCP 下的 FA3 条件，再按 `COMPATIBILITY`（310P）、PCP 与常规三元组查表（`platform.py#L247-L288`）；模型注册在 `models/__init__.py#L7-L101` 执行 29 条 `ModelRegistry.register_model` 调用（上游内置 `Qwen3ForCausalLM` 等见 `vllm@ced6857a:vllm/model_executor/models/registry.py#L196-L205`），通信器返回 `NPUCommunicator` [来源 11](https://github.com/vllm-project/vllm-ascend/blob/db701c1f/vllm_ascend/platform.py#L869-L871)。历史 GLM 镜像（`db701c1f`）对应的 Worker、Runner、FA3/后端查表、KDA `CustomOp`、稀疏 MLA 与架构注册分别见 [来源 9](https://github.com/vllm-project/vllm-ascend/blob/db701c1f/vllm_ascend/platform.py#L650-L662)、[来源 10](https://github.com/vllm-project/vllm-ascend/blob/db701c1f/vllm_ascend/platform.py#L805-L832)、[来源 13](https://github.com/vllm-project/vllm-ascend/blob/db701c1f/vllm_ascend/worker/worker.py#L505-L520)、[来源 16](https://github.com/vllm-project/vllm-ascend/blob/db701c1f/vllm_ascend/models/__init__.py#L1-L25) 及来源 28、49、50。

### 会报什么错

| 现象 | 原因 | 去哪查 |
|---|---|---|
| `Only one platform plugin can be activated` | 装了两个会激活的平台插件 | [插件发现](platform-plugin-registration.md#会报什么错) |
| 加载插件失败的日志，之后没选中 NPU | 导入出错被跳过 | 同上 |
| EngineCore 或 Worker 启动抛错，栈里有 patch | patch 出错打断所在进程 | [Patch 机制](ascend-patch-system.md#会报什么错) |
| 配置组合被拒 | 平台的配置校验 | [NPUPlatform](npu-platform.md#会报什么错) |
| 量化方法 ascend 无效 | 先查平台准备钩子是否成功给解析器加入该选项，不能只凭现象认定平台未激活 | 查平台注册与参数解析 |
| GLM 配置类型或架构名找不到 | 先查目标版本是否有对应实现，以及配置补丁、模型入口是否成功执行 | [版本差异](#版本差异) |

### 开销和什么时候别开

启动开销包括扫描安装元数据、导入插件与初始化实现。按本页核心角色和默认 spawn 假设，通用插件登记计 19 次；这不是平台解析、所有模块导入或底层运行库初始化次数的统一计数，见[登记次数的口径](platform-plugin-registration.md#这张清单在本部署被读了-19-遍)。CLI 仅在环境未预设启动方式时写入 spawn（来源 42、43），其他启动方式须重新核对。每步开销看各站选中的实现。若同一环境还要使用别的硬件，应在启动前用 `VLLM_PLUGINS` 排除 ascend 或卸载插件：这个固定平台注册入口不查设备，唯一激活的外部插件会优先于内置候选（来源 3、41）。

### 版本差异

按知识库四版本正式钉点核对：`v0.23.0`（`vllm-ascend@2c59ff10`，GLM 双机绑定算例专用镜像 `db701c1f` 同属此分支期并自带单文件 GLM5Next 实现）、`v0.26.0rc`（`vllm-ascend@2ed6cbba`）、`v0.30.0` 主基线（`vllm-ascend@c09d3e20`）与 `main`（`vllm-ascend@8d6180e2`）。**`v0.30.0` 引入 `HardwareProfile` 四家族（`A2` / `A3` / `_310P` / `A5`）统一封装硬件能力与默认 Worker 类，并保留 MRV1 与 `worker/v2` 并存（未设 `VLLM_USE_V2_MODEL_RUNNER` 时默认 MRV1）；`main` 则正式移除 MRV1（`model_runner_v1.py`），将全部执行路径收束至 `worker/v2/`（MRV2），并将 `patch/worker/patch_v2/` 合并回 `patch/worker/`。**

下表按四版本正式钉点核对（`patch_*.py` 计数按 `patch/platform` + `patch/worker` + `patch/worker/patch_v2` 三个目录的直接文件统计，不等于单次启动全部执行数量）：

| 核验维度 | `v0.23.0`（`2c59ff10`） | `v0.26.0rc`（`2ed6cbba`） | `v0.30.0`（`c09d3e20`，主基线） | `main`（`8d6180e2`） |
|---|---|---|---|---|
| 硬件抽象 `HardwareProfile` | 按设备判断分支散落在平台与算子处 | 同 `v0.23.0` | `device/hardware_profile.py#L278-L355` 收敛为 `A2` / `A3` / `_310P`（`NPUWorker310`）/ `A5` 四家族档案与 `HardwareCapability` 能力集 | `device/hardware_profile.py#L372-L465` 延续四家族档案，新增 `WeightFormat` 枚举统一权重排布策略 |
| Model Runner 演进（MRV1 → MRV2） | 默认 MRV1，显式开关切 MRV2 | 同左 | MRV1 与 `worker/v2/` 并存；`patch_use_v2_model_runner.py#L18-L42` 未设环境变量仍默认 `False`（MRV1） | **移除 MRV1**；`mrv2_utils.py#L29-L65` 固定返回 `True`（显式 `=0` 报错），全量走 `worker/v2/` |
| `patch_*.py` 文件分布 | 59（GLM 镜像 `db701c1f` 同为 59） | 64 | **65**（`platform` 32 + `worker` 19 + `worker/patch_v2` 14） | **59**（`platform` 29 + `worker` 30，`patch_v2/` 已退役并合入 `patch/worker/`） |
| `setup.py` entry points | 2 组 5 个 [C31]（GLM `db701c1f` 同 [C1]） | 2 组 5 个 [C32] | 3 组 6 个（新增 `ms_service_metric.providers` -> `observability:get_metric_provider`，`#L506-L517`） | 3 组 6 个（指标入口迁至 `observability.ms_metrics:get_metric_provider`，`register_connector` 新增 `ec_transfer` 注册，`__init__.py#L52-L118`） |
| GLM-5.3-Flash 模型代码 | 维护分支无（专用镜像 `db701c1f` 在 `models/glm5_next.py` 等 3 文件） | 无 | 目录化至 `models/glm5next/`（模型、MTP、KDA、稀疏索引器分文件，含 GLM5 DSpark 登记） | 延续 `models/glm5next/` 目录化结构 |

`v0.23.0` 维护版与 `v0.26.0rc` 的补丁目录中有 GLM 工具调用或推理用量的适配，并不等同于包含本页 GLM5Next 模型实现。GLM 基线的 A2 Dockerfile 明确在构建时应用 Transformers 补丁（来源 47）；根目录的 `vllm_patch` 文件是否进入所用镜像，还需要对应构建记录，不能当成已执行的运行时 patch。其他目录见[目录地图](vllm-ascend-repo-map.md)，官方定位见 [S34][S35]。

### 源码位置

均为 GLM 基线 db701c1f，另注的除外：

- 入口：setup.py 第 543–550 行，`vllm_ascend/__init__.py` 第 18–75 行；上游加载在 `vllm/plugins/__init__.py`。
- platform.py：初始化第 184–203 行，选 Worker、注意力后端、通信类在第 650、805、869 行起；类属性取 v0.23 维护分支第 96–146 行。
- patch 入口 utils.py 第 563 行；GLM 的 KV 分组在 patch_kv_cache_utils.py 第 517–548 行。
- NPUWorker 在 worker.py 第 89 行，NPUModelRunner 在 model_runner_v1.py 第 287 行，GLM 模型在 glm5_next.py。
- v0.23 维护分支的 AscendAttentionBackend 在 attention_v1.py 第 78 行，NPUCommunicator 在 npu_communicator.py 第 23 行。

安装元数据提供插件发现入口，VLLM_PLUGINS 还可过滤清单，导入和入口调用也必须成功。发现条目不能代替实际启动成功或设备可用性的验证；上述条件属于所列固定上游实现。[C5]

补丁防重标志属于进程内状态，EngineCore 子进程还要经过自己的通用插件入口。不同进程和不同补丁的调用路径须分别判断，不能用父进程加载成功证明每个子进程都已完成补丁初始化。[C2][C3]

平台影响调度的实际例子见来源 45：重算调度在 prefill 角色被关闭，在 decode 角色才创建相应配置。来源 46、48 给出两处平台补丁和一处 Worker 补丁的直接版本判断，以及另行门控的 V2 补丁。图捕获入口的非 eager 条件见来源 44。多组块表与物理块拆成 kernel 块的规则见来源 51、52；640 与 128 及五组的部署数值仍以链接的 KV 规格页为唯一推导。
