---
id: hardware-devices
title: 昇腾四族硬件体系：NPU、板卡、服务器与超节点
type: concept
origin: gap
summary: >-
  分清昇腾 NPU 裸片、加速板卡、服务器与超节点机柜四级物理结构及运行时逻辑 Device 边界，掌握 v0.30.0
  四族硬件能力档案（A2/A3/310P/A5）、主机内存与设备显存分账以及机内 HCCS/UB 与跨机 RoCE 带宽差距。
aliases:
  - NPU
  - 昇腾芯片
  - device
  - 卡
  - 单卡
  - 加速卡
  - 机器
  - 节点
  - 服务器
  - 单机
  - Atlas A2
  - Atlas A3
  - 超节点
  - SuperPoD
  - Atlas 900 A3 SuperPoD
  - 内存池化
  - MemFabric
  - MemCache
  - 910B
  - 910B3
  - 910C
  - Atlas 800T A2
  - Atlas 800I A2
  - Atlas 300I DUO
  - DUO
  - 310P
  - 310P Duo
  - NPUWorker310
  - HardwareProfile
  - SOC_VERSION
chapters:
  - '04'
order: 100
sources:
  - 'https://www.hiascend.com/developer/techArticles/20240914-1'
  - >-
    https://www.hiascend.com/doc_center/source/en/CANNCommunityEdition/910/others/acldevg/aclcppdevg_000537.html
  - >-
    https://www.hiascend.com/doc_center/source/zh/CANNCommunityEdition/900beta1/API/appdevgapi/aclcppdevg_03_0107.html
  - 'https://www.hiascend.com/developer/techArticles/20251203-5'
  - >-
    https://e.huawei.com/cn/documents/products/computing/b0b253c4d5da4e05ba80a39e3dc65fd2
  - 'https://e.huawei.com/cn/products/computing/ascend/atlas-800t-a2'
  - 'vllm-ascend@c09d3e20:docs/source/getting_started/installation/supported_hardware.inc.md#L1-L6'
  - 'vllm-ascend@c09d3e20:docs/source/getting_started/quick_start/ascend_image/atlas-a3.inc.md#L26-L55'
  - 'vllm-ascend@c09d3e20:docs/source/getting_started/quick_start/online/qwen3-0.6b-310p.inc.md#L1-L18'
  - >-
    raw:sha256-9a71c5e275ab2ca3591da54fcaba5bb8a352680d097760b4adf5f7e8a6d65d13.md#L1-L366
  - 'vllm-ascend@c09d3e20:vllm_ascend/device/hardware.py#L16-L76'
  - 'vllm-ascend@c09d3e20:vllm_ascend/device/hardware_profile.py#L42-L249'
  - 'vllm-ascend@c09d3e20:vllm_ascend/platform.py#L231-L244'
  - 'vllm-ascend@c09d3e20:vllm_ascend/cpu_binding.py#L736-L744'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ascend_config.py#L145-L170'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L391-L525'
  - 'vllm@ced6857a:vllm/distributed/parallel_state.py#L1772-L2240'
  - 'raw:sha256-98d6d73e95b70ca222595dae1ec4a72589432e386f6e09b0ac90a1dc34696aef.md#L1-L130'
verified:
  - releases/v0.30.0
evidence: C
relations:
  - to: roofline-and-metrics
    kind: builds-on
    note: 承接算力屋顶与显存带宽斜坡，将抽象的 π_peak 与 β_HBM 落到昇腾四族芯片、板卡与互联链路上
  - to: hf-model-anatomy
    kind: builds-on
    note: 复用 Qwen3-8B 与 Qwen3-30B-A3B 的总参数、激活参数与精度口径，核算各族硬件的选卡边界
contradicts: []
updated: '2026-12-07'
legacyAnchors:
  怎么开: 开箱硬件选卡启动配方与故障门禁
  会报什么错: 开箱硬件选卡启动配方与故障门禁
  开销和什么时候别开: 开箱硬件选卡启动配方与故障门禁
rawSources:
  - >-
    raw/sha256-4ad0a826ee278a8aae4b53a6b9dd14ca60685672bead700eda86212d11dd24a5.md
  - >-
    raw/sha256-9a71c5e275ab2ca3591da54fcaba5bb8a352680d097760b4adf5f7e8a6d65d13.md
  - >-
    raw/sha256-98d6d73e95b70ca222595dae1ec4a72589432e386f6e09b0ac90a1dc34696aef.md
---

**NPU（神经网络处理器）是执行并行张量运算的计算裸片（Die），加速板卡则把一颗或两颗裸片、片旁显存与供电电路封装成物理板卡。推理框架在代码里直接操作的并不是物理板卡，而是驱动按计算裸片暴露出来的逻辑设备（`Device`）。多块加速模组与主机 CPU、主机内存装进同一机箱构成单台服务器（节点），多台服务器再经交换网络或高速互联聚合成机柜集群与超节点（SuperPoD）。** 先认清“裸片—物理板卡—逻辑 `Device`”与“整机—超节点”这两组对应关系，[容器挂载与起服务清单](ascend-env-and-serve.md)里的 `/dev/davinci*` 映射、[Roofline 模型](roofline-and-metrics.md)里的带宽瓶颈以及多卡并行的通信代价才算得清账。

## 一张“卡”、一颗裸片与一台服务器有什么区别？

推理服务把输入文字切成离散整数编号 **token**，查表转成向量，再排成按行列组织的**矩阵**交给 NPU 计算。在硬件现场，“卡”“芯片”“设备”“节点”四个词经常被混着叫，但它们在物理装配和软件寻址上分属不同层级：

```wiki-diagram
file: hardware-plate-cutaway
```

顺着上面的立体拆解剖面，可以把**物理空间装配**与**软件绑定路径**上的三个关键边界一一对上（同机五级存储介质与数据搬运见 [存储层级与数据搬运](memory-hierarchy-and-data-movement.md)，芯片内部的计算核分工见 [AI Core](ai-core.md)，整座机房的机柜网络与共享存储见 [大规模推理集群基础设施](cluster-infrastructure-and-storage.md)；也可以直接切入 3D 五级硬件孪生舞台逐层下钻：[42U 整柜视角](#/hardware?level=0)、[8 卡服务器主板拆解](#/hardware?level=2)、[单张 NPU 模组与标卡](#/hardware?level=3) 以及 [Atlas 800I A3 10U 背板](#/hardware?vendor=ascend&model=atlas-800i-a3&level=1&rear=1)）：

1. **物理板卡不一定只含 1 个逻辑 `Device`**：在 **Atlas A2** 单芯板卡上，1 张物理卡搭载 1 颗计算裸片（Die）与配套显存，对应 1 个 `/dev/davinciX` 逻辑设备；而在 **Atlas A3** 双裸片（dual-Die）板卡上，1 张物理卡封装了 **2 颗片间高速互联的计算裸片**，系统会暴露出成对的 2 个逻辑设备（如 `/dev/davinci0` 与 `/dev/davinci1`），单台 8 物理模组服务器在软件眼里就是 **16 个逻辑 NPU（`davinci0..15`）**。
2. **程序按 `ASCEND_RT_VISIBLE_DEVICES` 认领逻辑编号**：宿主机可能有 8 个或 16 个 `/dev/davinci*`，但进程通过环境变量 `ASCEND_RT_VISIBLE_DEVICES=2,3` 过滤后，只会看见重映射为本地 `0, 1` 的两个逻辑 `Device`，并在选定设备后才分配显存、提交算子。
3. **机内总线与跨机网络差出一个数量级**：单台服务器内各 NPU 模组通过 **HCCS**（华为昇腾片间高速缓存一致性互联总线）或 **Unified Bus（UB）** 高速直连，主机 CPU 则经 **PCIe**（主机与加速卡间的标准总线）向设备传输控制与输入数据；一旦跨出单台服务器进入机柜交换层，普通集群就必须改走速率低得多的 **RoCE**（以太网承载远程直接内存访问 RDMA）网络接口。

## v0.30.0 四族昇腾硬件：从 SoC 识别到 HardwareProfile

在 `v0.30.0` 主基线中，业务代码不再到处散落按芯片名字硬编码的 `if` 分支，而是由 `vllm_ascend/device/` 包统一收敛为**四大家族语义能力档案（`HardwareProfile`）**。它的识别（依据芯片 **SoC**，即 System on Chip 片上系统型号码）与路由分两步闭环（`v0.32.0rc+` 新增 A5 `requires_2d_nz_linear_input` 与默认 MRV2、`v0.34.0+` 新增 `WeightFormat` 枚举与 A5 `RUNTIME_CUSTOM_OPS`，详见上方版本切片）：

- **编译期与运行期双校验锁卡**：构建阶段先按 `SOC_VERSION`（写入 `_build_info`）确定编译期家族 `AscendDeviceType`（`A2`、`A3`、`_310P`、`A5`）。Worker 启动时再调用 `check_ascend_device_type()` 读取 `torch_npu.npu.get_soc_version()` 的运行期整数码：`220..225` 对应 `A2`，`250..256` 对应 `A3`，`200..205` 对应 `_310P`，`260` 对应 `A5`。一旦预编译包与现场硅片家族不符，框架立即抛出 `RuntimeError`（标准 `pip install vllm-ascend` 默认 wheel 仅面向 `A2`）。
- **语义契约驱动执行路径**：`get_current_hardware_profile()` 为当前家族绑定不可变的 `HardwareProfile`。上层先按 `*Family`、`*Mode`、`*Policy` 选择注意力/量化后端、绑核与 MoE 通信策略，再用 `profile.supports(HardwareCapability.X)` 查询细粒度算子与图编译契约。下图自上而下把双校验锁卡、四路正交分派与四族硬件能力矩阵收在一张蓝图里：

```wiki-diagram
file: hardware-fig-four-families
```

把全站标尺模型 **`Qwen3-8B`**（稠密 GQA，`8.19B` 总参数）与 **`Qwen3-30B-A3B`**（稀疏 MoE，`30.53B` 总参数、每词激活 `3.35B` 参数，详见[模型目录与配置拆解](hf-model-anatomy.md)）放到四族硬件上选卡时，静态权重显存下界必须按**总参数量**计算——MoE 未选中专家同样常驻显存。按每参数字节数 $b_{\text{elem}}$ 折算为二进制 `GiB`（$1\text{ GiB} = 2^{30}\text{ B}$）：

$$W_{\text{GiB}} = \frac{N_{\text{params}} \times b_{\text{elem}}}{2^{30}}, \qquad W_{\text{Qwen3-8B, BF16}} \approx 15.26\text{ GiB}, \qquad W_{\text{Qwen3-30B-A3B, BF16}} \approx 56.87\text{ GiB}$$

结合 `v0.30.0` 官方支持矩阵与快速开始食谱，两个模型在四族硬件上的精度约束与推荐部署形态对照如下：

| 硬件家族（`AscendDeviceType`） | 代表产品型号 | `Qwen3-8B`（`8.19B` 稠密）部署形态 | `Qwen3-30B-A3B`（`30.53B` MoE）部署形态 | 关键硬件与软件契约边界 |
| --- | --- | --- | --- | --- |
| **Atlas A2**（`A2`） | `Atlas 800T/I A2`、`900 A2 PoD`、`300T A2`（典型 `64 GB/卡`） | 单卡 `TP1`（张量并行数 1）直接跑 `BF16`（16 位脑浮点，权重约 `15.26 GiB`）或 `W8A8`（权重与激活 8 位量化） | `BF16` 权重达 `56.87 GiB`，单卡扣预算后装不下足够 KV，推荐 `2~4` 卡（如 `TP2` 每卡约 `28.44 GiB`）或 `W8A8` | 标准 `NPUWorker`；原生分块 `FP8`（8 位浮点）权重加载时回退反量化为 `BF16` |
| **Atlas A3**（`A3`） | `Atlas 800T/I A3`、`900/9000 A3 SuperPoD`（每逻辑核 `64 GB`） | 单逻辑设备即可放下，但容器挂载须成对挂 `davinci0,1` | 官方推荐 `1~2` 张物理卡（1 张双裸片物理卡即提供 `2` 个 `64 GB` 逻辑设备跑 `TP2`） | `DUAL_CHIP_CARD` 按 `card_id = npu // 2`、`chip_id = npu % 2` 寻址；支持 `CANN_MEGAMOE`（CANN 融合大专家算子） |
| **Atlas 300I DUO**（`_310P`） | `Atlas 300I DUO`、`Atlas 200I Pro` | **不支持 `BF16`**；单芯 `TP1` 跑专用 `Qwen3-8B-W8A8SC`（8 位稀疏压缩量化）或小模型 `FP16` 并显式传 `--dtype float16` | **不支持 `BF16`**；采用 `Qwen3-30B-A3B-w8a8-QuaRot-310`（旋转平滑 8 位量化）权重跑 `TP2` 并显式传 `--dtype float16`（上限 `16k` 上下文） | 走 `NPUWorker310` 与 `FORCE_NZ`（强制昇腾分形块排布）；无 `NPUGRAPH_EX`（自动禁用扩展图编译后端、`static/super_kernel`），禁装 `triton` |
| **昇腾 950PR / 950DT**（`A5`） | `950DT`、`950PR`（`96 / 112 / 128 / 144 GB` 档位） | 单设备轻松跑 `BF16` 或原生 `FP8 / MXFP8` | `96 GB / 144 GB` 大显存档可单卡容纳，或启用硬件原生 `MXFP8`（微缩放 8 位块浮点）压缩至约一半字节 | `FP8_OPTIMIZED` 适配族；支持 `L0C→UB`（矩阵累加区直通向量缓冲）**CV 融合**（矩阵核与向量核片上直通）、原生 `FP8/MXFP8/MXFP4`（微缩放 4 位块浮点）与 **Unified Bus** 高速互联（见[昇腾 950 架构](ascend-950-architecture.md)） |

把上表落到真实机房常见的三款整机形态上，单看“服务器插了几张物理模组”仍不够，还要核对每块物理模组或 PCIe 板卡向驱动暴露出几个逻辑 `davinci` 设备：

```wiki-diagram
file: hardware-plate-slot-die-cutaway
```

## 主机内存和设备显存分别记什么账？

**CPU 上的进程数、主机内存（Host DRAM）容量与 NPU 的设备显存（HBM）预算是三本彼此独立的账。** 每个负责模型计算的 **Worker** 进程绑定一个逻辑 `Device`，此外主机上还运行着 API 前端、协调器、引擎核心以及容器监控父进程。主机内存保存原始文本、分词结果、请求调度队列以及从磁盘读取 `.safetensors` 时的加载中转缓冲；设备侧的 **HBM**（高带宽显存）则保存本卡分到的模型权重、**KV cache**（供后续 token 复用的历史键值状态，混合注意力模型还包含各自的线性或稀疏状态）、前向临时激活张量、集合通信缓冲与图捕获内存池。两本内存账的完整拆解见[设备内存](device-memory.md)。

这里有两条极易踩坑的硬件记账铁律：

1. **主机内存与邻卡显存不能自动拼成免费地址池**：主机 DRAM 再大，输入张量也须经 PCIe 拷入目标设备显存才能计算。启动时引擎先绑定设备并加载本卡权重，跑一次 `profile_run()` 实测非缓存峰值，再把 `gpu_memory_utilization` 预算内的剩余本卡显存切给状态块池（完整 7 级冷启动账见 [Worker 生命周期](npu-worker-lifecycle.md)与 [KV Cache 显存划定](kv-cache-memory-profiling.md)）。
2. **严格区分十进制 `GB`、教学二进制 `GiB` 与运行时可见总量**：白皮书标的 `64 GB` 采用十进制（$64 \times 10^9\text{ B} \approx 59.60\text{ GiB}$），而部分教学算例显式设定为 `64 GiB` 整，现场实测与教学设定必须分开记。此外操作系统与驱动会扣留系统预留内存，初始化后调用 `aclrtGetMemInfo`（CANN 运行时查询显存余量的接口）或 `torch.npu.mem_get_info(device_id)` 查到的总量**已扣除系统预留**，不能拿宣传册标称值硬减权重来猜剩余空间。例如本站 `Ascend 910B3`（A2 代际）真机指纹显示：`npu-smi 25.5.0` 板级标称 **`65,536 MB`/卡**（单卡空载占 `3,455 MB`、八卡空载占 `3,426~3,453 MB`），但进程内 `acl.rt.get_mem_info` 可见总量固定为 **`60.96 GiB`**，相差的 **`3.04 GiB`** 即为底层预留；对应八卡宿主机为 `192 vCPU`（`8 Socket × 24 Core`、八 NUMA 节点、`2.4 GHz` `aarch64` 鲲鹏架构，详见 [Ascend 910B3 真机实测基线](../sources/ascend-910b3-measured-baseline.md)）。须明确口径边界：**本站目前仅拥有 `Ascend 910B3`（A2 代际）真机实测指纹；Atlas A3、Atlas 300I DUO（`310P`）与昇腾 950PR/950DT（`A5`）的显存与带宽均为官方规格与源码契约，暂无本站实测吞吐数据。**

## 为什么多几张卡还会多出等待：机内 HCCS/UB 与跨机 RoCE

**把模型切给更多设备能分摊单卡显存和算力压力，但也会让部分中间结果必须跨过物理链路同步后才能继续下一步。** 在昇腾集群里，软件分工与底层硬件通过四层关系逐级落位：

| 层级 | 它回答什么问题 | 上下层怎样衔接 |
| --- | --- | --- |
| 裸片、板卡、服务器、机柜 | 硅片、显存与网口物理装在哪里 | 硬件包含关系；双裸片或直出网口形态按具体产品手册核对 |
| 逻辑 `Device` | 进程在哪分配显存、向谁提交算子 | 运行时枚举后经 `ASCEND_RT_VISIBLE_DEVICES` 过滤重编号 |
| `rank` 与通信组 | 哪些分布式工作进程按约定协同 | 本地设备号加节点偏移组成全局 `rank`，由 **HCCL** 建组 |
| `TP`、`EP`、`DP`、`PP` | 模型矩阵、专家与请求怎样切分 | **TP**（张量并行）切同层矩阵、**EP**（专家并行）分散完整专家、**DP**（数据并行）分摊并发请求、**PP**（流水线并行）按层分段，结果靠物理链路收发 |

理解多卡等待，核心是分清三类硬件互联与一层通信软件（集合通信原语与通信库分层详见[集合通信原语](collective-communication.md)与 [CANN 与 HCCL](cann-hccl.md)）：

- **HCCS 与 Unified Bus（UB）**：昇腾处理器之间的机内（及超节点内）高速直连协议（注意区分互联协议 **Unified Bus** 与 [AI Core](ai-core.md) 核内向量缓冲 **Unified Buffer**，二者常同缩写为 `UB`）。**TP（张量并行）**在每一层的注意力输出投影与前馈降维投影后都要做逐元素求和的 **All-Reduce**，通信极其频繁，因此优先锁在单机 `HCCS / UB` 高速域内。
- **RoCE**：在以太网上承载远程直接内存访问（RDMA）的跨机协议。在 Atlas 800T A2 等机型上，RoCE 网络接口可以由 **NPU 直接引出**，并非一律经过独立 PCIe 网卡。
- **HCCL**：昇腾集合通信软件库，负责编排哪些 `rank` 一起交换张量，底层自动调用机内 `HCCS / UB` 或跨机 `RoCE` 通道。

### 官方带宽规格能说明什么？

**官方规格峰值只刻画硬件链路的理论上限，真实推理通信耗时还受消息字节数、集合算法、网络拥塞与同步屏障共同决定。** 为给机内与跨机链路提供可核查的量级参照，下面引用 **华为《Atlas 800T A2 训练服务器 技术白皮书》（第 16 版）**与官方产品页规格（注：该白皮书明确对应 **800T A2 训练服务器**，用作同代系可追溯参照，不能直接等同于其他子型号或推理现场实测值）：

| 互联对象 | 官方标称理论峰值 | 统计口径与换算说明 | 推理部署切分启示 |
| --- | --- | --- | --- |
| **机内 HCCS** | **392 GB/s** | 每路 AI 处理器的 **7 条 HCCS 链路聚合值**，8 路处理器组成两两直连的 Full Mesh（白皮书表 5-2 未标明单向/双向口径，不可当成任意两卡间单条链路速率） | 承接每层反复同步的 `TP All-Reduce` 或高带宽机内 `EP` |
| **跨机 RoCE 端口** | **200 Gbit/s / 端口**（整机提供 **8 个 200GE QSFP** 高速光模块网口） | 单网络接口线速（小写 `b` 为 bit，大写 `B` 为 Byte）；NPU 可直出网口，未扣除以太网与 RDMA 协议头开销 | 带宽比机内聚合低一个数量级，适合放 `DP`、`PP` 或跨机 `EP` 激活派发，忌跨机切细粒度 `TP` |

把单个 `200 Gbit/s` RoCE 端口的位速率按十进制换算为字节速率（示意换算，不代表应用层有效吞吐）：

$$\text{Rate}_{\text{RoCE, port}} = \frac{200\text{ Gbit/s}}{8\text{ bit/B}} = 25\text{ GB/s}$$

即便不扣协议损耗，单口 `25 GB/s` 与机内多链聚合 `392 GB/s` 的悬殊差距，也直接决定了跨机并行的分工——**把每层反复同步的 TP 锁在机内 HCCS 域，跨机 RoCE 只传命中远端专家的激活向量**。下图以双机 16 卡 MoE 拓扑（`2 × Atlas 800 A2`、`TP8 / DP2 / EP16`）直观拆解这两条通路：

```wiki-diagram
file: hardware-fig-tp-hccs-vs-ep-roce
```

按上图这套典型的双机 16 卡 MoE 拓扑（`2 × Atlas 800 A2`、`TP8 / DP2 / EP16`）核对四条跨卡分工铁律：

- **节点与逻辑编号分工**：两台机器各自在本地看见设备 `0..7`，全局 `rank` 分别为 `0..7` 与 `8..15`。每张卡由 1 个 Worker 进程绑定，配合前端 API 与引擎核心进程组成整套服务。
- **高频 TP 全留机内 HCCS**：每层的注意力输出投影与前馈降维投影后都要执行逐元素求和的 `All-Reduce`，通信频次极高，因此机内 8 卡组成独立的 `TP8` 通信组，全部留在 `HCCS Full Mesh` 高速域内完成，不出机箱（详见[张量并行](tensor-parallel.md)与[专家并行](expert-parallel.md)）。
- **跨机 RoCE 仅传远端专家激活**：路由专家权重按 `EP16` 分散常驻各卡，绝不跨机搬运权重；只有当 MoE 层的 token 路由命中落在另一台机器上的专家时，才经 `RoCE` 外发激活向量并收回结果。因此两台 `DP` 机器合起来才持有完整专家集合，任一节点即便此刻没有本地请求，也会协助处理对端发来的远端专家计算。
- **`v0.30.0` 单节点免跨跳演进**：若把大模型部署到单台 16 逻辑设备的 **Atlas A3** 或 8 卡大显存的 **昇腾 950DT**（原生 `MXFP8`）上，单节点即可容纳全部专家，从而消除跨机 RoCE 跳数（现场对比带宽时仍须区分 **800T A2** 与 **800I A2** 等具体子型号）。想查看历史双机 16 卡异构 MoE 全案（`20` 角色启动账、`20.58 GiB/卡` 语言子账与 `91` 次机内 TP 归约），见独立分册[GLM-5.3-Flash 双机并行与通信](glm-5-3-flash-parallel-comm.md#双机-16-卡通信域218-个同步边界与-hccl-缓冲账)。

## 超节点与内存池化会改变这些边界吗？

**超节点（SuperPoD）通过更大规模的高速互联把多框计算资源织成紧耦合池，但软件仍须显式管理张量分片、状态归属与远端访问开销。** `Atlas 900 A3 SuperPoD` 与 `Atlas 9000 A3 SuperPoD` 的物理拓扑和带宽远强于普通双机 RoCE；记录线上环境时不能只写笼统的“Atlas A2 / A3”，必须写清完整产品型号、软件可见 `Device` 数与每设备实测可用显存。

官方 Atlas A3 内存池化实践在高速互联之上分出两层新边界：
- **MemFabric**：提供跨节点、跨介质（HBM 与主机 DRAM）的统一编址与内存访问语义。
- **MemCache**：在 `MemFabric` 之上封装按键存取（`Put / Get`）的对象缓存接口，用于承载跨实例可复用的历史 KV 状态池；它面向缓存对象存取，与 `HCCL` 按通信组执行集合张量运算分属两层。

即便有了统一编址，机器 A 复用保存在机器 B 上的历史状态时，依然要走完四步物理代价：**① 查找键值身份与物理位置 → ② 校验前缀与块布局能否复用 → ③ 跨链路读取或传输数据 → ④ 恢复成机器 A 当前算子可消费的显存块布局**。哪些前缀可复用见 [prefix caching](prefix-caching.md)，外部缓存池接入引擎见 [KV Pool](kv-pool.md)；昇腾 950 的 `PR / DT` 规格与任务互联细节分别见[昇腾 950 架构](ascend-950-architecture.md)与[950 调度与互联](ascend-950-execution-interconnect.md)。

## 常见误解

先用 Atlas A3 双裸片拓扑把「物理板卡」与「逻辑 Device」的成对映射厘清，再逐条核对现场排障最高发的五类硬件误区：

```wiki-diagram
file: hardware-fig-myths
```

- **「1 个逻辑 Device 就等于 1 张物理板卡。」** 错。「卡」只是口语简称，`Device` 才是软件分配 HBM 显存和提交算子的最小边界——在 Atlas A3 双裸片服务器上，单张物理卡含两颗裸片（`Card 0..7` 对应 `davinci0..15`），容器必须成对挂载同卡裸片节点（如 `davinci4,5`），漏挂配对节点会破坏拓扑。
- **「主机 DRAM 够大，或多机入柜之后显存就能直接合成一个池子。」** 错。Host DRAM 与每颗 Device 的 HBM 分记两本独立账本，启动期 `MemorySnapshot` 与 `mem_get_info` 仅核对当前 Device 空闲显存；即便有超节点池化复用，仍须付出查找、校验、跨链搬运与布局恢复四步代价。
- **「看标称峰值 TFLOPS 或 `392 GB/s` 就能直接算出实测吞吐。」** 错。必须区分多链路聚合峰值、单端口位速率与实际应用有效吞吐：`392 GB/s` 包含 `7` 条 HCCS 链路聚合，单口 `200GE` 折算 `25 GB/s` 尚未扣除协议头开销；高频同步的 TP 须留在机内 HCCS，跨机 RoCE 用于承载 DP / PP / EP。
- **「默认 wheel 包和 `BF16` 精度可以通跑 Atlas 300I DUO（`310P`）。」** 错。运行期由 `check_ascend_device_type()` 比对 `get_soc_version()`，跨卡族混跑直接抛 `RuntimeError`；`310P` 必须换专属镜像、显式传 `--dtype float16` 且关闭 `npugraph_ex`。
- **「HCCL 就是 HCCS、RoCE 必须经过主机网卡、两台 DP 机器各自存完整模型。」** 三半都错。HCCL 是统一编排集合通信与点对点收发的软件通信库，底层可走 HCCS / UB / RoCE（且部分机型 RoCE 由 NPU 裸片直出）；在跨机 `EP16` 部署中，两台 DP 机器合起来才持有一份完整的路由专家集合。

## 开箱硬件选卡、启动配方与故障门禁

启动前按目标硅片家族选择对应镜像并核对设备可见性与网络接口（单机容器挂载清单见[容器与起服务清单](ascend-env-and-serve.md)）：

- **设备选择与拓扑约束**：`ASCEND_RT_VISIBLE_DEVICES=0,1,2,3,4,5,6,7` 限定当前进程可见设备并将其按顺序重映射为本地 `0..N-1`；Atlas A3 容器至少成对挂载 `/dev/davinci0` 与 `/dev/davinci1`；Atlas 300I DUO（`310P`）即使加载 `310P` 专用量化权重（如 `W8A8SC` / `QuaRot-310`）也须显式传 `--dtype float16`，并关闭 `enable_npugraph_ex`。跨机通信按现场网卡填写 `HCCL_IF_IP` 与 `HCCL_SOCKET_IFNAME`。

**配方一：Atlas A2 单卡标准在线部署（`Qwen3-8B` BF16）**：

```bash
ASCEND_RT_VISIBLE_DEVICES=0 \
vllm serve /models/Qwen3-8B \
  --tensor-parallel-size 1 \
  --gpu-memory-utilization 0.85 \
  --max-model-len 32768
```

**配方二：Atlas 300I DUO（`310P`）兼容栈在线部署**（显式指定 `--dtype float16`、禁用 `enable_npugraph_ex` 并限定解码图模式）：

```bash
ASCEND_RT_VISIBLE_DEVICES=0 \
vllm serve /models/Qwen3-0.6B \
  --dtype float16 \
  --tensor-parallel-size 1 \
  --gpu-memory-utilization 0.85 \
  --compilation-config '{"cudagraph_mode": "FULL_DECODE_ONLY"}' \
  --additional-config '{"enable_npugraph_ex": false}'
```

**运行时四道硬件启动门禁**：CANN 层通过 `aclrtGetDeviceCount()` 枚举可见设备数，选定 `Device` 后用 `aclrtGetMemInfo` 查询已扣除系统预留的设备内存。在 `vllm-ascend` 中，`NPUPlatform` 声明 `device_type = "npu"`、可见变量与 `get_device_name()`（平台契约详见 [NPUPlatform](npu-platform.md)）；随后 `NPUWorker.init_device()` 调用 `_init_device()` 完成 DP 本地偏移、`torch.npu.set_device()` 绑定、空闲显存快照校验与 HCCL 分布式建组，再创建 `ModelRunner`（完整冷启动时序见 [Worker 生命周期](npu-worker-lifecycle.md)）：

```wiki-diagram
file: hardware-device-startup
```

**四类高频启动报错定位**：

- **`Current device type: ... does not match the installed version's device type`（`RuntimeError`）**：`NPUWorker.__init__` 调用 `check_ascend_device_type()` 发现运行期 `get_soc_version()` 与当前安装包编译期家族不一致，须切换对应硬件后缀镜像或按 `SOC_VERSION` 重装。
- **`DP adjusted local rank ... is out of bounds for ... devices`**：DP 本地偏移后的 `local_rank` 超出当前 `torch.npu.device_count()`，先核对容器挂载的 `/dev/davinci*`、`ASCEND_RT_VISIBLE_DEVICES` 与本机 DP/TP 乘积。
- **`Free memory on device ... is less than desired GPU memory utilization`**：`_init_device()` 中 `MemorySnapshot` 检测到启动空闲显存低于 `total_memory * gpu_memory_utilization`。
- **跨机分布式初始化卡住**：能枚举本机设备只证明本地运行时就绪；卡在建组时须逐端核对两端 `HCCL_IF_IP`、`HCCL_SOCKET_IFNAME`、防火墙端口、全局 `rank` 与总 `world_size`。

**多卡扩展与池化取舍**：多卡并行能分摊静态权重与激活开销，但每扩一档都会增加集合同步、通信缓冲和跨机传输成本；高频逐层同步的 `TP` 应留在机内 `HCCS / UB` 域，跨机网络优先承载 `DP`、`PP` 或专家容量受限时的 `EP`。`MemFabric / MemCache` 仅在确有跨节点历史状态复用需求、软硬件配套齐备且缓存命中收益足以覆盖远端传输与布局恢复开销时引入。

## 生产边界与防坑速查表

| 边界项 / 常见踩坑 | 触发条件与精确约束（`v0.30.0` 主基线） | 失败表现与工程处置 |
| --- | --- | --- |
| **安装包与物理硅片家族失配** | 默认 `pip install vllm-ascend` wheel 面向 `A2`；启动时 `check_ascend_device_type()` 校验 `get_soc_version()` | 误跑在 `A3 / 310P / A5` 上立即抛 `RuntimeError`；换对应硬件镜像或按 `SOC_VERSION` 重编 |
| **Atlas A3 双裸片容器挂载漏配对** | `DUAL_CHIP_CARD` 按 `card_id = npu // 2`、`chip_id = npu % 2` 寻址，同张物理卡暴露成对 `davinci` 节点 | 须成对挂载同卡节点（如 `/dev/davinci0,1`），单挂奇数节点会破坏拓扑与绑核 |
| **Atlas 300I DUO（`310P`）精度与图边界** | `310P` 不支持 `BF16`，走 `NPUWorker310` 与 `FORCE_NZ`，无 `NPUGRAPH_EX` | 即使加载 `310P` 专用量化权重也须显式传 `--dtype float16`，关闭 `npugraph_ex` 且勿装 `triton` |
| **标称 `64 GB` vs OS 可见总量 `60.96 GiB`** | `aclrtGetMemInfo` / `mem_get_info` 返回值已扣除系统底层预留（`910B3` 真机差额约 `3.04 GiB`） | 预算估算须以运行时可见总量为准，绝不可拿宣传 `64 GB` 硬减权重 |
| **显式 `kv_cache_memory_bytes` 仍受启动门禁约束** | `_init_device()` 空闲显存检查早于预算分配，且显式字节下仍须跑 `profile_run()` 触发编译 | 报 `Free memory on device ... is less than desired` 时先清同卡残留进程或下调 `u` |
| **机内 HCCS 与跨机 RoCE 带宽混算** | `800T A2` `392 GB/s` 为 7 链聚合理论值；单口 `200GE RoCE` 线速折合 `25 GB/s`（未扣协议头） | 高频逐层 `TP` 锁在机内 `HCCS / UB`，跨机 `RoCE` 仅承载 `DP / PP` 或远端 `EP` 激活 |

## 对照源码

### 源码位置

- **主机、CANN 与超节点官方说明**：CANN 架构说明 [S1]、`aclrtGetDeviceCount` 与 HCCL 参与者文档 [S2]、`aclrtGetMemInfo` 查询与系统预留边界 [S3]、Atlas A3 内存池化 `MemFabric / MemCache` 实践 [S4]。
- **HCCS 与 RoCE 官方峰值出处**：华为《Atlas 800T A2 训练服务器 技术白皮书》第 16 版 §5.1 表 5-1/5-2（每处理器 `64 GB`、7 条 HCCS 聚合理论峰值 `392 GB/s`、200GE RoCE）[S5] 与 Atlas 800T A2 产品页网络规格（8 个 200GE QSFP 口）[S6]；`Qwen3` 静态权重 `GiB` 与 `25 GB/s` 端口字节速率由参数量及位宽公式推导 [D]。
- **`v0.30.0` 文档与四族能力档案源码**：四大家族支持列表 [S7]、Atlas A3 双裸片成对挂载 `/dev/davinci0,1` [S8]、`310P` 必传 `--dtype float16` 快速开始 [S9] 及 `Qwen3` 支持矩阵（离线原文摘录见 [S10]）；`device/hardware.py` 家族识别 [C11]、`HardwareProfile` 四族语义能力契约 [C12]、`NPUPlatform` 总显存守卫 [C13]、`DUAL_CHIP_CARD` `npu // 2` 寻址 [C14]、无 `NPUGRAPH_EX` 自动降级 [C15]、Worker 选卡与显存快照 [C16] 及上游分布式建组 [C17]。
- **跨四版本演进（`v0.30.0` → `v0.32.0rc` → `v0.34.0` → `main`）**：`v0.32.0rc` 为 A5 新增 `requires_2d_nz_linear_input` 并默认切换 MRV2，`v0.34.0` 新增 `WeightFormat` 枚举、A5 `RUNTIME_CUSTOM_OPS` 并物理移除 MRV1，以及四版本延续 `get_device_total_memory` 初始化前守卫的源码锚点详见上方版本切片。
- **真机指纹与待核边界**：`Ascend 910B3`（A2 代际）单卡/八卡真机指纹（`npu-smi 25.5.0` `65,536 MB` vs `acl.rt.get_mem_info` `60.96 GiB`、八卡宿主机 `192 vCPU / 8 NUMA @ 2.4 GHz`）见真机实测快照[M18]。待核：Atlas A3、Atlas 300I DUO（`310P`）与昇腾 950PR/950DT（`A5`）暂无本站真机实测吞吐；`392 GB/s` 未标注单向/双向统计口径，且尚缺同口径机内 HCCS 与跨机 RoCE 实测有效带宽曲线；`MemFabric / MemCache` 跨机复用收益须按目标软件版本与硬件配套独立验收 [I]。
