---
id: ascend-runtime-and-tuning
title: 昇腾算子下发流水与运行时调优：TASK_QUEUE_ENABLE、跨流显存复用与容器设备栈
type: concept
origin: direct
legacyAnchors:
  为什么推理时延常卡在-host-cpu-下发空泡而非-ai-core-计算: 为什么推理时延常卡在-cpu-喂活而不是芯片算得慢
  task_queue_enable0--1--2-二级异步下发流水线与两大边界: 算子下发队列与编译缓存让-cpu-喂活追上芯片节奏
  pytorch_npu_alloc_conf跨流显存提前复用-vs-禁切大块: 显存分配器把碎块拼成虚拟段并让通信流提前归还
  昇腾容器设备栈四件套与-npu-smi-info-实战判读: 容器怎么连上物理卡以及-npu-smi-info-该盯哪四个数
  hccl-关键运行期调优aiv-直驱-roce链路-qos-与双超时机制: 多卡通信怎么选展开位置配网络优先级与防超时误杀
summary: >-
  从物理直觉拆解昇腾推理运行时的四道核心机制：为什么小批解码容易卡在主机 CPU 喂活、CANN 算子下发队列与编译缓存如何消除空等、虚拟地址段显存池怎样让计算流与通信流提前交接，以及容器设备挂载与 HCCL 通信展开调优边界。
aliases:
  - TASK_QUEUE_ENABLE
  - 'TASK_QUEUE_ENABLE=2'
  - 二级流水
  - 二级下发流水
  - 二级异步下发流水线
  - 算子下发流水
  - Host-bound
  - 下发空泡
  - CPU_AFFINITY_CONF
  - 'expandable_segments:True'
  - max_split_size_mb
  - garbage_collection_threshold
  - 跨流显存复用
  - ACL_OP_INIT_MODE
  - npu-smi
  - npu-smi info
  - davinci_manager
  - /dev/davinci_manager
  - devmm_svm
  - hisi_hdc
  - /dev/davinci
  - libascend_hal.so
  - ascend_hal.so
  - drvGetDevInfo
  - '507008'
  - ACL_ERROR_RT_SOC_VERSION
  - '107002'
  - ACL_ERROR_RT_CONTEXT_NULL
  - aclrtGetPhyDevIdByUserDevId
  - DP adjusted local rank
  - 容器挂卡失败
  - 'HCCL_OP_EXPANSION_MODE=AIV'
  - HCCL_INTRA_ROCE_ENABLE
  - HCCL_RDMA_TC
  - HCCL_RDMA_SL
chapters:
  - '08'
order: 125
sources:
  - 'vllm-ascend@c09d3e20:Dockerfile#L53-L68'
  - 'vllm-ascend@c09d3e20:vllm_ascend/platform.py#L1445-L1481'
  - 'vllm-ascend@c09d3e20:vllm_ascend/device/device_op.py#L1255-L1261'
  - 'vllm-ascend@c09d3e20:csrc/mc2/dispatch_ffn_combine/op_host/dispatch_ffn_combine_tiling.cpp#L28-L66'
  - 'vllm-ascend@c09d3e20:vllm_ascend/envs.py#L31-L103'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L420-L488'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L615-L760'
  - 'vllm@ced6857a:vllm/config/cache.py#L100-L108'
  - 'vllm@ced6857a:vllm/envs.py#L240-L245'
  - 'https://github.com/Ascend/pytorch/blob/8751b36d5d6959e499e6bf6530c1928060ced030/torch_npu/csrc/core/npu/NPUCachingAllocator.cpp'
  - 'vllm-ascend@c09d3e20:docs/source/developer_guide/performance_and_debug/optimization_and_tuning.md#L10-L135'
  - 'vllm-ascend@c09d3e20:docs/source/tutorials/models/GLM5.2.md#L869-L880'
  - 'vllm-ascend@c09d3e20:docs/source/tutorials/models/Dots3-Note.md#L130-L205'
  - 'vllm-ascend@c09d3e20:docs/source/tutorials/models/Kimi-K3.md#L800-L812'
  - 'vllm-ascend@c09d3e20:docs/source/tutorials/models/DeepSeek-V4-Flash.md#L975-L988'
  - 'vllm-ascend@c09d3e20:docs/source/getting_started/installation.md#L49-L71'
  - 'https://www.hiascend.com/doc_center/source/zh/canncommercial/900/API/hcclug/hcclenvref_07_0009.html'
  - 'https://www.hiascend.com/document/detail/zh/CANNCommunityEdition/900beta2/commlib/hcclug/hcclenvref_07_0003.html'
  - 'https://www.hiascend.com/document/detail/en/CANNCommunityEdition/850/commlib/hcclug/hcclug_000073.html'
  - 'https://www.hiascend.com/doc_center/source/zh/CANNCommunityEdition/910beta1/API/hcclug/hcclcpp_07_0047.html'
  - 'https://www.hiascend.com/doc_center/source/en/CANNCommunityEdition/910/API/runtimeapi/aclcppdevg_03_1345.html'
verified:
  - releases/v0.30.0
evidence: S
relations:
  - to: op-to-ai-core
    kind: builds-on
    note: 先理解单个算子如何经主机分块落到计算核，再看连续几百个算子如何流水下发
  - to: acl-graph
    kind: alternative-to
    note: 静态图录播把整串算子录成单次重放，异步下发队列在单算子路径重叠主机准备；开启图捕获时须保持队列档位为 1 或 0
  - to: cpu-binding
    kind: builds-on
    note: vLLM-Ascend 的绑核开关与底层 TorchNPU 的亲和变量共同压制主机跨核调度抖动
  - to: cann-hccl
    kind: builds-on
    note: 承接 CANN 与 HCCL 通信体系，深入展开位置、网卡流量等级与建链/执行双超时调优
  - to: device-memory
    kind: builds-on
    note: 承接 NPU 显存缓存分配器基础，展开虚拟地址段跨流提前复用与睡眠模式互斥边界
contradicts: []
updated: '2026-12-03'
---

大模型服务跑起来以后，最让人困惑的现场往往不是“算力不够”，而是“芯片空着干等、显存莫名碎片、多卡通信偶发卡顿”。这些问题全部发生在 `vllm-ascend` Python 层之下——由 **CANN（昇腾异构计算软件栈）运行时队列、算子编译缓存、设备显存分配器、容器设备映射与 HCCL（昇腾集合通信库）** 共同掌管。本页以 `v0.30.0` 为主基线，先把每道环节的物理直觉讲透，再落到真正该动的环境变量与硬边界；若想一键检查线上启动脚本有没有撞上这些底层互斥规则，可以直接打开[配置体检器](#/tools?tab=doctor)和[旋钮雷达](#/tools?tab=radar)。

```wiki-diagram
file: ascend-task-queue-pipeline
```

## 为什么推理时延常卡在 CPU 喂活，而不是芯片算得慢

想象一家高档餐厅的后厨：炒菜的大厨（芯片上的 **AI Core 计算核**）手速极快，一份小炒 8 秒就能出锅；但前台服务员（宿主机 **Host CPU**）每接一单都得手写菜单、核对食材尺寸、算好每口锅装多少料，最后把单子递进传菜口，这一套准备工作要花 20 秒。结果整个晚上大厨有一大半时间都在对着空锅发呆。

昇腾推理的**算子下发流水（Operator Dispatch Pipeline）**就是这套“传菜与炒菜”的配合。沿[从算子到 AI Core](op-to-ai-core.md)走完一次调用就能看到，AI Core 看不懂 Python，每跑一个算子，主机 CPU 都必须先跑完四步：解释 Python 调用 → 核对张量形状并计算分块方案（`tiling`，把大矩阵切成能塞进片上缓存的小砖块）→ 组装昇腾运行时接口（**AscendCL / ACL**）任务描述 → 推进设备的硬件执行流（**Stream**，芯片上按顺序排队干活的流水通道）。多模态模型并发处理小尺寸图片跑视觉编码器时，也会撞上同样的逐算子发射开销（见[多模态特征缓存与视觉图](multimodal-encoder-cache.md)）。

为什么长提示词预填充（**Prefill**）时感觉不到这个问题，一到逐词生成（**Decode**）就暴露无遗？
- **Prefill 阶段**：一次塞进几千个 token 拼成巨型矩阵，大厨炒这一锅要几百微秒甚至几毫秒，服务员那十几微秒的备单时间完全被盖过去了。
- **小批量 Decode 阶段**：每步每条请求只算 `1` 个新词，矩阵瞬间缩水。即便像 `36` 层的 `Qwen3-8B` 或 `48` 层的 `Qwen3-30B-A3B` 要连续跑几百个算子，单个小算子在 AI Core 上往往只需 **`5`–`15 µs`**；可主机 CPU 组装一单却要 **`20`–`30 µs`**。

在“单条硬件执行流顺序运行、没有其他并发流填缝”的理想基线下，整步推理耗时下界由“CPU 备单总耗时”和“芯片算完总耗时”两者里的较大值决定：

$$T_{\text{step}} \ge \max\!\left(\sum_{i=1}^{M} T_{\text{host},i},\; \sum_{i=1}^{M} T_{\text{device},i}\right)$$

拿一个示意算例就能看清有多亏：假设一步解码包含 $M = 300$ 个均匀小算子，芯片算一个只要 $8\text{ }\mu\text{s}$（纯计算合计 $2.4\text{ ms}$），CPU 备单却要 $20\text{ }\mu\text{s}$（总下发 $6.0\text{ ms}$）。稳态下芯片每算完一单，都得白白空等 $12\text{ }\mu\text{s}$ 的**下发气泡（Host-bound 断流）**，整步时间被硬生生拉长到 $6.0\text{ ms}$——超过一半时间芯片都在摸鱼。

打破这个僵局只有两条路：一是用 [ACL Graph 静态图录播](acl-graph.md)，把整串算子提前录成一盘录像带，解码时 CPU 只喊一嗓子“重放”；二是在无法录图或单算子（Eager）路径上，让主机侧把备单拆进**后台异步队列**提前喂活。

## 算子下发队列与编译缓存：让 CPU 喂活追上芯片节奏

想让服务员不耽误大厨，最自然的做法是在传菜口放一条**传送带**：主线程（前台）只管飞快登记“下一道菜叫什么、食材在哪”，登记完立刻转头准备再下一道；真正的菜单排版和递单交给后台线程异步送进芯片。`torch_npu` 正是用环境变量 **`TASK_QUEUE_ENABLE`** 来控制这条传送带的级数：

| 档位 | 主机侧实际发生了什么 | 适合什么时候用 | 必须盯紧的代价与硬红线 |
|---|---|---|---|
| **`0`** | **撤掉传送带**：Python 主线程亲自做完分块计算与底层接口下发（注意芯片执行本身仍是异步的） | 线上出神秘算子崩溃时，配合 `ASCEND_LAUNCH_BLOCKING=1` 强迫每步等芯片算完，精准揪出报错的 Python 行号 | 彻底失去主机后台重叠，吞吐暴跌，**严禁留在生产压测脚本里** |
| **`1`** | **一级异步队列（官方镜像默认）**：主线程把算子塞进队列就返回，后台二级线程专门负责调用主要 **ACLNN**（AscendCL Neural Network，昇腾新一代单算子接口）下发 | 绝大多数线上部署的稳态基线，**完全兼容 [ACL Graph](acl-graph.md) 静态图录播** | 若模型算子极碎、后台消费速度仍追不上芯片，偶尔会残留少量空等气泡 |
| **`2`** | **二级异步下发流水线**：在一级队列之上加了两级线程负载均衡与线程唤醒优化，在受支持的二进制算子路径上进一步压榨多核 CPU 喂活吞吐 | 纯单算子模式、显存余量宽裕、且剖析确认严重卡在 CPU 下发的场景（净收益必须按真实业务压测验证） | **① 在 `v0.34.0` / `main` 开启昇腾神经网络处理器（NPU）图捕获时会直接报错退出**；**② 提前积压几十上百个在途算子，拉长中间激活显存寿命，显存紧张时反致频繁回收或显存溢出（OOM）** |

很多人容易把 `TASK_QUEUE_ENABLE=2` 当成“免费白嫖的性能开关”，结果线上踩出两种完全不同的坑：
- **显存为何会跟着涨？** 异步队列跑得太超前时，Python 代码早已执行完 `y = op(x)` 并顺手 `del x` 释放了变量名，但芯片上的 `op` 其实还在传送带后半段排队没轮到算！显存分配器绝不敢把 `x` 的地盘回收覆盖，只能一边死守旧激活、一边给后面超前入队的算子继续划新地盘。队列越深，同时“活着”的中间张量就越多，一旦撞上显存天花板触发同步回收等待，吞吐不仅没涨反而暴跌。
- **为什么会和静态图录播打架？** 静态图捕获需要精准截获主线程提交到指定硬件流的每一条底层指令；开启二级负载均衡流水后，下发时机与线程调度被打散，因此在 `v0.34.0` 与 `main` 的调优指南中已明确写死：开启 NPU 图捕获（ACL Graph）时若配了 `TASK_QUEUE_ENABLE=2`，会直接抛出 `RuntimeError` 叫停，必须切回 `1` 或 `0`。

除了“平时跑得快”，服务刚启动或第一条请求进来时，工程师还常碰到另一种卡顿：**冷启动首请求奇慢无比**。这背后的物理原因是**算子编译与初始化缓存**：昇腾底层同时运行着基于 **TBE（Tensor Boost Engine，昇腾算子开发与编译引擎）** 编译出的硬件二进制算子，以及面向动态形状的 **ACLNN** 两阶段算子库。首次遇到某种新形状或冷态算子组合时，运行时需要在主机侧完成算子初始化、分块策略解析甚至离线/在线内核加载；如果没有缓存复用或初始化加速，第一波请求就得替后面所有人买单。

因此在多个模型实战食谱中，你会看到两项与任务队列结伴出现的底层环境变量——它们都不在 `vllm_ascend/envs.py` 的插件表里，而是直接由底层 `torch_npu` 和 CANN C++ 运行时读取：
- **`ACL_OP_INIT_MODE=1`**：开启昇腾算子初始化与编译加速模式，配合持久化算子编译缓存减少冷启动与首次遇新形状时的编译初始化停顿。
- **`CPU_AFFINITY_CONF=1`**：打开 `torch_npu` 底层粗粒度 CPU 亲和绑定，把负责喂活的算子下发线程钉在离目标 NPU 最近的[非一致性内存访问（NUMA）节点](cpu-binding.md)上，避免操作系统把下发线程跨芯片插槽来回挪动导致微秒级抖动（与 `vllm-ascend` 自身的 `enable_cpu_binding` 目标一致）。

## 显存分配器：把碎块拼成虚拟段，并让通信流提前归还

解决完 CPU 喂活慢的问题，多卡推理里还藏着第二道容易让人摸不着头脑的坎：**明明算下来显存还剩不少，一到并发变长提示词或通算重叠，就突然显存吃紧甚至溢出。** 问题往往出在设备侧的**显存缓存分配器**——在 `torch_npu` 里叫 `NPUCachingAllocator`。它专门管片上高带宽显存（**HBM**），和宿主机内存分配器 `TCMalloc`/`jemalloc` 各管各的（宿主机侧详见[主机内存与大页](host-memory-and-hugepages.md)）。

你可以把 NPU 显存想象成一排连号仓库，同时有两支施工队在借场地：**计算流（Compute Stream）**负责矩阵运算，**通信流（Communication Stream）**负责跨卡搬运。多卡并行或通算重叠时，通信流往往排着一整串跨流依赖任务。传统缓存分配器为了绝对安全，哪怕通信流早就读完了某块临时缓冲，也必须死等整条通信依赖链全部收尾，才敢把这块仓库还给计算流复用；再加上长短请求反复来回借还，物理仓库被切得七零八碎，导致空位散落各处、新来一个大张量只能硬着头皮再找驱动要新显存。

`torch_npu` 通过环境变量 **`PYTORCH_NPU_ALLOC_CONF`** 提供了两条互相排斥的治碎思路：

1. **虚拟地址段与跨流提前复用（`expandable_segments:True`，非睡眠模式默认）**：不再要求底层物理显存块必须严丝合缝连在一起，而是借助底层虚拟内存映射把零散物理块拼成一段可动态伸缩的连续虚拟地址段；同时支持**多流显存提前复用**——只要通信流读完对应缓冲，就能立刻提前归还给计算流接手，大幅缓解变长 Prefill 碎片和双流并发显存虚高。在未开启[睡眠模式（Sleep Mode）](sleep-mode.md)时，`vllm-ascend` 启动会自动检测现有配置：只要你没写 `expandable_segments` 也没写互斥项，框架就会自动注入或追加 `expandable_segments:True`。
2. **大块防切保护（`max_split_size_mb:<N>`，如官方示例 `max_split_size_mb:250`）**：属于传统静态块池下的保底办法，硬性规定大于 `250 MiB` 的整块空闲显存禁止被拆碎去满足小张量申请，适合无法使用虚拟段的场景。

动这个开关时，有两条代码级硬边界绝不能踩：
- **互斥项不能混写**：`expandable_segments:True` 与 `max_split_size_mb`、`garbage_collection_threshold` 底层机制完全互斥，不可同时塞进 `PYTORCH_NPU_ALLOC_CONF`。只要你显式写了 `expandable_segments:False` 或任一互斥项，框架启动函数都会原样尊重你的配置，不再强行追加 `True`。
- **与睡眠模式物理卸载冲突**：[睡眠模式](sleep-mode.md)需要把闲置物理显存整块卸载还给系统，和可扩展虚拟段天生冲突。**单开 `--enable-sleep-mode` 时框架只会“跳过自动注入”**——如果你自己在 shell 里提前手工导出了 `expandable_segments:True`，它会原封不动留下来并撞上睡眠分配器断言失败；只有同时启用强化学习配置（`rl_config`）时，框架才会主动调用剥离逻辑把已有的 `expandable_segments` 项清掉。

## 容器怎么连上物理卡，以及 `npu-smi info` 该盯哪四个数

理解了进程怎么向 NPU 喂活和借显存，还有一个落地绕不开的现实问题：**模型服务跑在 Docker 或 Kubernetes 容器里，容器天生与宿主机内核隔离，它到底靠什么摸到机箱里的物理 NPU 卡？** 想先看清一台 8 卡服务器主板上双路主机 CPU、PCIe 总线与 8 颗 NPU 物理卡的连接拓扑，可以点开[双路主机与 8 卡硬件 3D 视图](#/hardware?level=2)。

容器里的用户态 CANN 动态库（`libascendcl.so`）本身不能直接驱动硬件，必须靠启动容器时的设备透传与目录挂载，把宿主机内核驱动的四类通道和匹配版本的硬件抽象层库一起递进容器（单机最小启动命令模板见[环境与起服务清单](ascend-env-and-serve.md)）：

| 容器透传项 | 角色分类 | 真实作用与漏挂后的常见症状 |
|---|---|---|
| **`/dev/davinci0..N`** | 逻辑计算设备节点 | 对应容器可见的每一颗逻辑 NPU。Atlas A2 整机 8 张单芯卡按直连（`DIRECT`）一一对应 `davinci0`–`davinci7`；**Atlas A3 双裸片**单张物理卡对应一对节点，整机 8 张物理卡会展开为 `davinci0`–`davinci15`，必须成对挂载 |
| **`/dev/davinci_manager`** | 全局设备管理节点 | 负责枚举卡号、查询芯片拓扑与下发驱动控制指令；一旦漏挂，容器内连一颗 NPU 都查不到 |
| **`/dev/devmm_svm`** | 共享虚拟内存管理（SVM） | 支撑主机与设备共享虚拟地址映射、锁页内存以及 `expandable_segments` 所需的底层虚拟段管理（注：`950DT` 容器快速入门架构不同，省去该节点并加挂 `hccn_tool`） |
| **`/dev/hisi_hdc`** | 主机–设备通信通道（HDC） | 宿主机与 NPU 控制核之间的高速控制、日志与健康状态传输管道 |
| **宿主机驱动库与工具（`-v`）** | `driver/lib64`、`dcmi`、`npu-smi`、`version.info`、`ascend_install.info` | 把与宿主机内核严格配对的硬件抽象层（HAL）库 `libascend_hal.so` 及管理工具挂进容器，防止容器内用户态 CANN 与宿主机内核驱动版本错位 |

进容器拉起服务前后，第一顺手的体检命令就是 **`npu-smi info`**（注意官方安装文档提示：具体显示的列名会随芯片型号与驱动版本略有差异）。现场盯盘时优先看清四个数：

1. **`Health` 与温度/功耗**：正常必须是 `OK`。一旦出现 `Warning` 或 `Alarm`，先跑 `npu-smi info -t health -i <id>` 排除光模块故障或过热降频，别在软件参数里白费功夫。
2. **`AICore(%)`**：芯片计算核瞬时忙碌度。如果压测时吞吐上不去，同时这里的百分比长期偏低还像锯齿一样剧烈抖动，十有八九就是前面讲的 **CPU 喂活断流（Host-bound 气泡）** 或多卡通信卡等。
3. **`HBM-Usage(MB)`（或 `Memory-Usage`）**：驱动层真实划出去的设备显存总量。vLLM 启动做完试跑后，会按 `--gpu-memory-utilization`（`v0.30.0` 默认 `0.92`，实战常设 `0.90`）提前把键值缓存（KV cache）整池圈好，所以服务空闲时稳稳占在 `90%` 上下是正常的预留池化，不是显存泄漏。
4. **底部 `Process` 进程表**：专门查有没有上一次强杀（`kill -9`）留下的僵尸 Worker 进程还死占着显存，导致新拉起的服务一上来就显存不足。

## 多卡通信怎么选展开位置、配网络优先级与防超时误杀

服务在单卡上跑稳以后，一旦扩成多卡**张量并行（TP）**或**专家并行（EP）**，每算完一层都要让所有卡彼此交换结果。如果把跨卡通信比作跨城物流，[HCCL（昇腾集合通信库）](cann-hccl.md) 在运行期要敲定三件最关键的事：**谁来当调度员拆分包裹、包裹走哪条专用车道配多大中转仓、以及迟到多久才算掉线报警**。这三件事对应三组核心环境变量：

1. **谁负责把集合通信算子拆成底层任务（`HCCL_OP_EXPANSION_MODE`）**：
   多卡发一次集合通信（如全局归约求和 All-Reduce），底层要按环路或树形拆出几十步收发指令。默认由谁来展开，**会随芯片代际与 CANN 版本变化**——CANN 9.0 文档明确规定 Atlas A2 默认在 **`HOST`（宿主机侧）**展开，部分型号与版本则由片上控制核 **`AI_CPU`** 负责，绝不能想当然以为“不设就一定走 AI CPU”。
   - 设为 **`"AIV"`** 时，把通信展开搬到芯片自带的 **AI Vector Core（片上向量核）** 上直接驱动，省去主机与控制核之间的中转延迟，特别契合小包高频的 Decode 通信。但它对**多机跨节点拓扑、静态图录播以及具体集合通信算子**都有明确版本与范围限制，**严禁跨机型或跨阶段盲抄**。
   - 看官方真实食谱就能明白差异有多大：`Kimi-K3` 在 Atlas A3 上做分离式部署时，Prefill 侧留空走默认展开，只给 Decode 侧配 `HCCL_OP_EXPANSION_MODE=AIV`（两侧 `HCCL_BUFFSIZE=1024`）；而到了新一代 `950DT`，混部场景保持留空，分离式 Prefill / Decode 两侧统一改配 **`CCU_SCHED`**（在 `device_op.py` 的 `npu_mm_reduce_scatter_base` 里会切换为 `"ccu"` 通信模式，把通信交给专用通信核）配 `HCCL_BUFFSIZE=800`。
2. **中转仓大小、机内选路与网卡优先级（QoS，服务质量）**：
   - **`HCCL_BUFFSIZE`**：设定任意两颗 NPU 之间共享通信中转缓冲区的大小（单位按 MiB 计）。混合专家（MoE）模型的矩阵计算与通信融合算子（**MC2**）在 C++ 分块计算（`tiling`）阶段也会直接读取这个值，MoE 场景常按配方调至 `256`、`800` 或 `1024`（完整双向占用算法见 [HCCL 缓冲](hccl-buffer.md)）。
   - **`HCCL_INTRA_ROCE_ENABLE`**：在特定双 `8P` 网状（Mesh）互联机器上，把原本默认的系统直接内存访问（**SDMA**）链路切换为基于以太网的远程直接内存访问（**RoCE / RDMA**）链路。
   - **`HCCL_RDMA_TC` 与 `HCCL_RDMA_SL`**：分别指定 RDMA 网卡数据包的**流量类别（Traffic Class，如 CANN 文档示例 `132`）**与**服务等级（Service Level，如示例 `4`）**。它们必须和机房交换机无损以太网的 **PFC（基于优先级的流控）** / **ECN（显式拥塞通知）** 队列严格对齐；配错任何一个，跨机大包就会丢包重传、尾延迟瞬间炸裂。
3. **建链与执行双超时防误杀（`HCCL_CONNECT_TIMEOUT` / `HCCL_EXEC_TIMEOUT`，单位均为秒）**：
   排查集群卡死或超时报错时，先在脑子里把**三套各自独立计时的闹钟**彻底分开——主机进程间远程调用（**RPC**）超时（如 `VLLM_EXECUTE_MODEL_TIMEOUT_SECONDS`，上游 `vllm` 默认 `300` 秒，昇腾平台在低于 `1836` 秒时自动抬至 `3000` 秒）、HCCL 启动建链握手超时、以及运行期设备流等待对端同步的执行超时（三层对照见[请求调用链「怎么开」](request-call-chain.md#怎么开)与[「会报什么错」](request-call-chain.md#会报什么错)）：
   - **`HCCL_CONNECT_TIMEOUT`**：管启动阶段各节点用 Socket 握手建通信组时最多等多久。CANN 文档常见默认 `120` 秒；超大模型多机冷启动加载权重慢、节点之间进组有时间差时，`DeepSeek-V4-Flash` 等食谱会放宽到 `1200` 秒避免把慢热节点当成失联误杀。
   - **`HCCL_EXEC_TIMEOUT`**：管运行期某张卡的硬件执行流死等对端通信算子同步的最长秒数。默认值随 CANN 版本、卡型和展开模式而变（例如 A3 在特定 CANN 版本下 AICPU 默认 `1836` 秒、AIV 默认 `1091` 秒）；`DeepSeek-V4-Flash` 快速失败配方反而将其收紧到 `204` 秒，让真正掉线的卡尽早报错暴露，不拖着整个集群干等半小时。

## 常见误解

- **“只要把 `TASK_QUEUE_ENABLE` 从默认 `1` 改成 `2`，所有昇腾推理服务都能白捡加速。”** 错。`TASK_QUEUE_ENABLE=2` 靠超前囤积在途算子掩盖 CPU 准备耗时，代价是显著拉长中间激活显存的存活时间、推高显存峰值；在显存紧平衡时反而会触发同步回收卡顿或显存溢出（OOM）。更关键的是，在 `v0.34.0` 与 `main` 中它与 ACL Graph 静态图捕获硬互斥，开图模式必须保持 `1`（或 `0`）。
- **“为了极致防碎片，应该把 `PYTORCH_NPU_ALLOC_CONF="expandable_segments:True,max_split_size_mb:250"` 两个一起写上。”** 错。`expandable_segments:True` 与 `max_split_size_mb`、`garbage_collection_threshold` 在 `torch_npu` 里底层互斥，不能同时配置；普通在线推理让框架自动注入 `expandable_segments:True` 即可。
- **“`HCCL_OP_EXPANSION_MODE=AIV` 是万能加速器，Prefill、Decode 和 `950DT` 全都配 `AIV` 最好。”** 错。通信展开位置强依赖硬件代际与业务阶段——比如 `Kimi-K3` 在 A3 Prefill 侧留空走默认展开、Decode 侧才开 `AIV`，而在 `950DT` 分离式部署中两侧要切到 `CCU_SCHED`。
- **“`npu-smi info` 显示显存占了 `90%` 以上，说明服务快要爆显存挂掉了。”** 错。vLLM V1 冷启动试跑后，会从 `--gpu-memory-utilization`（`v0.30.0` 默认 `0.92`）总预算中先扣掉 `non_kv_cache_memory`（已包含模型权重、激活峰值与非 PyTorch 占用），再把余额划成固定 KV cache 分页池；若属于多组 KV 布局且未命中 `DeepSeek V4` 或共享底层存储等豁免条件，还会按最大组页字节占总页字节比例经 `_scale_kv_cache_memory_for_multi_group` 缩减后再划池。因此空闲时显存占在 `90%` 左右属于正常的池化预留，真实剩余请求容量要看引擎日志里的 KV token 总槽位数与实时块使用率指标。

## 生产边界与防坑速查表

把启动命令推上生产前，建议先用[配置体检器](#/tools?tab=doctor)和[旋钮雷达](#/tools?tab=radar)扫一遍跨版本冲突，并对照下表快速定位最常见的运行时拦截与报错指纹：

| 拦截或异常位置 | 触发条件与硬边界 | 典型报错或退化现象 | 推荐排查与处置动作 |
|---|---|---|---|
| **NPU 图捕获遇二级队列（`v0.34.0` / `main`）** | 开启 ACL Graph 静态图录播的同时导出 `TASK_QUEUE_ENABLE=2` | 录图期直接抛 `RuntimeError: Do not support TASK_QUEUE_ENABLE = 2 during NPU graph capture, please export TASK_QUEUE_ENABLE=1/0.` | 凡启用图模式，统一保持镜像默认 `TASK_QUEUE_ENABLE=1`（排障同步定位时切 `0`） |
| **二级队列高显存水位运行** | 显存紧平衡时开启 `TASK_QUEUE_ENABLE=2`，超前积压拉长在途激活寿命 | 触发分配器频繁同步回收导致吞吐倒退，或直接报 `NPU out of memory` | 退回默认 `TASK_QUEUE_ENABLE=1`，或先留足显存余量再用真实业务压测对照净收益 |
| **显存分配器互斥与睡眠冲突** | `expandable_segments:True` 与 `max_split_size_mb` / `garbage_collection_threshold` 同写，或单开 `--enable-sleep-mode` 时手工残留 `expandable_segments:True` | 前者被 `torch_npu` 分配器拒收；后者在睡眠物理卸载分配器处触发断言失败 | 在线推理留空让框架自动注入；单开睡眠模式前清空 shell 里手工导出的 `expandable_segments:True`（仅启用 `rl_config` 时框架自动剥离） |
| **多机冷启动建链超时** | 超大模型各节点权重加载快慢不一，进通信组时间差超过 `HCCL_CONNECT_TIMEOUT`（常见默认 `120` 秒） | 启动阶段通信组握手超时退出 | 按多机食谱适当放宽 `HCCL_CONNECT_TIMEOUT`（如 `1200` 秒），并同步排查存储读盘慢节点 |
| **容器设备节点与 HAL 驱动漏挂** | 漏挂 `/dev/davinci_manager`、`/dev/davinci0..N`（A3 需成对挂 `0..15`）或宿主机 `driver/lib64`（`libascend_hal.so`） | `No such file or directory` / `Permission denied`、`libascend_hal.so: cannot open shared object file` 或 `undefined symbol` | 按四件套补齐设备透传与驱动只读挂载，确保宿主机驱动与容器 CANN 版本匹配 |
| **Runtime 返回码 `507008` / `107002`** | `drvGetDevInfo`、`aclrtSetDevice`、`rtSetDevice` 或 `aclrtGetPhyDevIdByUserDevId` 调用失败 | 返回 `507008`（`ACL_ERROR_RT_SOC_VERSION`，取芯片型号失败）或 `107002`（`ACL_ERROR_RT_CONTEXT_NULL`，当前上下文为空） | **切勿单凭这两个返回码直接断定容器漏挂卡**：遇 `107002` 先查 API 阶段与 `aclrtSetCurrentContext` / `aclrtSetDevice` 绑定，遇 `507008` 先核驱动版本与设备初始化状态，再查 `/dev/davinci*` 与 HAL |
| **Worker 可见设备三段越界守卫** | 详见[NPUWorker 启动](npu-worker-lifecycle.md)：① 预分配物理卡列表越界；② 逻辑序号超可见卡数；③ 非分布式框架 Ray / 非 `external_launcher` 且 `nnodes_within_dp == 1` 的多数据并行（DP，如单机 `TP=4, DP=2`）下 `local_world_size` 超可见卡数 | 分别报 `local_rank ... is out of bounds for assigned_physical_gpu_ids` / `local_world_size (...) exceeds assigned_physical_gpu_ids count`、`DP adjusted local rank ... is out of bounds for ... devices.` 与 `local_world_size (...) must be less than or equal to the number of visible devices` | 核对容器 `ASCEND_RT_VISIBLE_DEVICES` 实挂卡数、预分配物理卡列表与本机单 DP 组 `local_world_size` 是否匹配 |

## 对照源码

### 怎么开

- **下发队列、亲和绑定与初始化缓存**：官方 `Dockerfile` 默认写入 `TASK_QUEUE_ENABLE=1` 与 `OMP_NUM_THREADS=1`[C1]；这些底层运行时变量（含 `CPU_AFFINITY_CONF=1`、`ACL_OP_INIT_MODE=1`）均不注册在 `vllm_ascend/envs.py` 的插件变量表中，而是由底层 `torch_npu` 与 CANN 直接读取[C5]。纯单算子 Host-bound 场景测试 `TASK_QUEUE_ENABLE=2` 须留意显存峰值与吞吐退化说明[S11]；`CPU_AFFINITY_CONF=1`、`ACL_OP_INIT_MODE=1` 与 A3 `davinci0..15` 容器透传示例见官方模型食谱[S12][S13]，标准容器挂载与 `npu-smi` 视图口径见安装指南[S16]。
- **显存缓存分配器与预留口径**：非睡眠模式下 `NPUPlatform` 由 `_set_pytorch_npu_alloc_env()` 自动注入或追加 `expandable_segments:True`（避开已有键、`max_split_size_mb` 与 `garbage_collection_threshold`），启用强化学习路径时调用 `_disable_expandable_segments()` 主动剥离[C2]；底层缓存分配器实现见 `torch_npu` 的 `NPUCachingAllocator.cpp`[C10]。上游 `--gpu-memory-utilization` 默认值 `0.92` 定义于 `cache.py`[C8]，主机侧模型执行 RPC 超时 `VLLM_EXECUTE_MODEL_TIMEOUT_SECONDS` 默认 `300` 秒定义于上游 `envs.py`[C9]。
- **多卡通信展开、缓冲与双超时**：`device_op.py` 读取 `HCCL_OP_EXPANSION_MODE=="CCU_SCHED"` 切换 `comm_mode="ccu"`[C3]，MC2 融合算子在 C++ `tiling` 阶段读取 `HCCL_BUFFSIZE`[C4]。`Kimi-K3` 的 A3 / `950DT` 分阶段展开配方见[S14]，`DeepSeek-V4-Flash` 的 `1200` 秒建链与 `204` 秒执行超时配方见[S15]；CANN 官方文档关于 `HCCL_OP_EXPANSION_MODE` 分卡型默认与限制、`HCCL_CONNECT_TIMEOUT`、`HCCL_EXEC_TIMEOUT` 及 RDMA 通信域 TC/SL 配置分见[S17][S18][S19][S20]。

### 源码位置

- **Worker 设备守卫、显存预留扣减与 Runtime 返回码**：Worker 三段可见设备边界校验位于 `vllm_ascend/worker/worker.py#L420-L436` 与 `#L475-L488`[C6]；冷启动总预算、`non_kv_cache_memory` 扣减及 `_scale_kv_cache_memory_for_multi_group`（含 `DeepSeek V4` 与共享底层存储豁免提前返回）位于 `vllm_ascend/worker/worker.py#L615-L760`[C7]；CANN 9.1.0 Runtime 返回码 `507008`（`ACL_ERROR_RT_SOC_VERSION`）与 `107002`（`ACL_ERROR_RT_CONTEXT_NULL`）见官方 API 参考[S21]。
- **推演与待核边界**：文中 $M = 300$ 步单步耗时下界公式是在单硬件流顺序下发与顺序执行基准下的教学示意推算[D]；闭源 `libhccl.so` 在特定固件/驱动组合下的未公开默认参数仍需结合现场日志核验[I]。
