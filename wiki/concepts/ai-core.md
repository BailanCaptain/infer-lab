---
id: ai-core
title: AI Core：计算单元与数据搬运
type: concept
origin: direct
legacyAnchors:
  放到-glm-双机一个-token-在卡上经历什么: 混合专家单卡接力一个-token-在-vector-与-cube-间怎样交替
  异构-moe-单卡接力一个-token-在-vector-与-cube-间怎样交替: 混合专家单卡接力一个-token-在-vector-与-cube-间怎样交替
  怎么开与开销边界: 算子选路开销边界与相邻页分工
summary: >-
  拆解昇腾 AI Core 内 Cube、Vector、Scalar 单元与各级片上缓冲（L1、L0A/B/C、UB）及搬运引擎（MTE、FixPipe）的分工；结合 Qwen3-8B 真机算子实测剖析流水重叠与量化开销，对比 910B 经核外 GM 交接与昇腾 950 片上直通差异。
aliases:
  - AI Core
  - AICore
  - Cube
  - Vector
  - Scalar
  - AIC
  - AIV
  - AI Cube
  - AI Vector
  - AI 核心
  - 计算单元与数据搬运
  - MTE
  - MTE1
  - MTE2
  - MTE3
  - L1
  - L0A
  - L0B
  - L0C
  - Unified Buffer
  - FixPipe
  - double buffer
  - 双缓冲
  - 矩阵核
  - 向量核
  - 片上缓冲
  - 片上缓存
  - 搬运引擎
  - 流水线重叠
chapters:
  - '04'
order: 120
sources:
  - >-
    https://www.hiascend.com/doc_center/source/zh/canncommercial/80RC2/developmentguide/opdevg/Ascendcopdevg/atlas_ascendc_10_0008.html
  - 'https://www.hiascend.com/developer/techArticles/20240819-1'
  - >-
    https://public-download.obs.cn-east-2.myhuaweicloud.com/ascend/%E6%98%87%E8%85%BE950%20NPU%E6%9E%B6%E6%9E%84%E7%99%BD%E7%9A%AE%E4%B9%A6.pdf
  - >-
    vllm-ascend@c09d3e20:csrc/moe/add_rms_norm_bias/op_kernel/add_rms_norm_bias.h#L96-L347
  - 'vllm-ascend@c09d3e20:vllm_ascend/device/hardware_profile.py#L148-L381'
  - 'vllm-ascend@c09d3e20:vllm_ascend/device/device_config.py#L65-L77'
  - 'vllm-ascend@c09d3e20:vllm_ascend/utils.py#L544-L588'
  - >-
    vllm-ascend@c09d3e20:vllm_ascend/quantization/methods/w8a8/w8a8_dynamic.py#L60-L155
  - >-
    vllm-ascend@c09d3e20:vllm_ascend/quantization/methods/w8a8/w8a8_dynamic.py#L279-L542
  - 'vllm-ascend@c09d3e20:vllm_ascend/ops/fused_moe/shared_experts.py#L448-L540'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ops/fused_moe/moe_utils.py#L310-L325'
  - >-
    raw:sha256-98d6d73e95b70ca222595dae1ec4a72589432e386f6e09b0ac90a1dc34696aef.md#L260-L292
  - >-
    raw:sha256-98d6d73e95b70ca222595dae1ec4a72589432e386f6e09b0ac90a1dc34696aef.md#L294-L703
verified:
  - releases/v0.30.0
evidence: C
relations:
  - to: matmul-and-weights
    kind: builds-on
    note: 认识线性投影矩阵乘所需的输入行、权重列与乘加次数
  - to: mlp-residual-norm
    kind: builds-on
    note: 对照 RMSNorm 归约、残差相加与 SwiGLU 逐项门控怎样与矩阵乘交替出现
  - to: roofline-and-metrics
    kind: builds-on
    note: 用算术强度与 Roofline 屋顶判断当前阶段受限于 HBM 搬运带宽还是 Cube 峰值算力
  - to: hardware-devices
    kind: builds-on
    note: 先分清 NPU 裸片、板卡、服务器与四族硬件档案（A2/A3/310P/A5），再进入核内单元
  - to: memory-hierarchy-and-data-movement
    kind: builds-on
    note: 承接 HBM、片上共享 L2 与核内 Scratchpad SRAM 的物理权衡，解释 AI Core 为何必须靠 MTE 分块双缓冲掩盖访存延迟
  - to: device-memory
    kind: builds-on
    note: 区分主机内存与设备侧 HBM（GM）的容量及带宽边界
contradicts: []
updated: '2026-12-07'
---

**AI Core 是昇腾 NPU（神经网络处理器）内部真正执行算子计算的硬件核心。它由负责 `16×16×16` 矩阵乘加的 Cube、负责逐元素与归约运算的 Vector、负责地址计算与分支控制的 Scalar 三类执行单元，配合多级片上缓冲与数据搬运引擎协同工作。** 当一条请求通过[算子与 kernel 分层](ops-and-kernels.md)落到单张昇腾卡上时，[线性投影矩阵乘](matmul-and-weights.md)与 [RMSNorm（均方根层归一化）、残差相加、SwiGLU 门控激活](mlp-residual-norm.md)并不会直接在[设备显存 HBM（高带宽显存）](device-memory.md)里原地相乘。输入与权重必须先经搬运引擎分块装入紧挨计算单元的片上缓冲，算完后再按芯片架构约定交接结果。

## AI Core 怎样把矩阵乘变成设备上的计算？

模型里最常见的一组动作是“先把输入向量和权重矩阵相乘，再对结果做逐项激活或整行归约”：前一步要做密集的行列乘加，后一步要做逐元素变换或求和统计，而且两步都必须先拿到操作数。昇腾分离架构按 `AIC:AIV = 1:2` 配比（如 `Ascend 910B3` 为 `20` 个矩阵核配 `40` 个向量核）把两类计算拆给独立核心。下面这张全景图把核外显存与共享 L2、异步搬运通道、AIC/AIV 三级片上缓冲及 910B3 真机实测对照放到同一张画布里：

```wiki-diagram
file: ai-core
```

首图按华为 CANN（昇腾异构计算架构）8.0.RC2 的典型**分离架构**展开（矩阵侧核心叫 **AIC**，向量侧核心叫 **AIV**，两侧各自配有独立的 Scalar 控制单元与指令流；方框只表达功能分工，不代表实际芯片的物理面积）。读懂这张图，关键是先分清“核外全局显存”与“核内片上缓冲”，再认准每类单元的职责边界：

| 硬件部件 / 存储层级 | 所在位置与职责 | 典型处理的运算或流向 | 初学者最易混淆的边界 |
| --- | --- | --- | --- |
| **GM（Global Memory，全局内存）与核外 L2** | 单卡设备侧全局内存空间（对应物理 HBM 高带宽显存）及核外共享二级缓存，长期存放输入、权重、KV 缓存与算子输出 | 算子读入源头与输出写回终点 | `GM` 是单卡内部地址空间，不是跨卡通信网络 |
| **Cube 与 L1 / L0A / L0B / L0C** | 矩阵侧核心：操作数先入一级缓冲 `L1` 暂存，再按 `16×16` 分形排布拆入左矩阵缓冲 `L0A` 与右矩阵缓冲 `L0B` 喂给 **Cube**（`16×16×16` 矩阵乘阵列）做分块乘加，累加结果落入 `L0C` | 线性层 `GEMM`（通用矩阵乘法）、专家分组矩阵乘 `Grouped MatMul`、注意力打分与加权乘 | `L0C` 常以更高位宽（如 32 位浮点 `FP32` 或 32 位整数 `INT32`）保存累加值，防止低精度乘加中途溢出 |
| **FixPipe** | 紧接 `L0C` 的随路后处理与写出引擎，负责量化尺度折算、类型转换与布局搬运 | 将 `L0C` 结果写回 `GM`（或可选写回矩阵侧 `L1`） | 在 910B 分离架构下，写回 `AIC` 的 `L1` **不等于**写进 `AIV` 的 `UB` |
| **Vector 与 UB（Unified Buffer，统一缓冲）** | 向量侧核心：数据装入片上缓冲 **UB** 后，由 **Vector** 原地读写完成向量级指令 | 逐项激活（ReLU / SiLU）、类型转换、动态量化，以及求和/求最大值等**归约** | `Vector` 不仅能逐项计算，RMSNorm 求均方、Softmax 求行最大值都靠它归约 |
| **Scalar 与 MTE1 / MTE2 / MTE3** | **Scalar** 负责标量算术、分块地址计算与循环分支控制；**MTE**（Memory Transfer Engine，片上数据搬运引擎）按指令异步搬运数据块 | `MTE2` 负责 `GM/L2 → L1/UB` 搬入，`MTE1` 负责 `L1 → L0A/L0B` 拆块，`MTE3` 负责 `UB → GM/L2` 写出 | 计算单元只消费片上缓冲里就绪的数据，等待 `MTE` 搬运完成同样计入真实耗时 |

## 为什么既要计算单元，也要片上缓冲？

既然权重与激活都已经放在设备显存 `GM` 里，为什么还要在核心内部再建一层只有百 KB 级的 `L1`、`L0` 与 `UB`？答案直接对应 [存储层级与数据搬运](memory-hierarchy-and-data-movement.md) 的物理权衡与 [Roofline 模型](roofline-and-metrics.md) 里的带宽墙：HBM 容量达数十 GB，但每次跨核外总线取数延迟高、带宽受限；片上 **SRAM**（静态随机存取存储器）容量虽小，却紧贴计算阵列、读写带宽远高于核外显存。你可以直接打开 [昇腾芯片晶粒 3D 视角（解码数据流）](#/hardware?level=4&flow=decode)，在三维芯片剖面里实时观察矩阵核、向量核、片上缓冲与 HBM 堆栈之间的搬运路径。

矩阵乘恰好具备极高的**数据复用潜力**：当同一块权重矩阵（已在加载期转为贴合 `16×16` Cube 分块的 `FRACTAL_NZ` 排布，细节见[张量排布](tensor-layout.md)）驻留在 `L1` / `L0B` 中时，多行输入向量（如 **Prefill** 预填充阶段的一批提示词，或拼批后的多条请求）可以反复拿这块权重做乘加，把一次 `GM → 片上` 搬运摊薄到成百上千次运算上。反过来，因为片上缓冲只有百 KB 级，真实的巨型权重与长序列张量装不进单次缓冲，软件必须做 **Tiling（分块）**——先搬入第 0 块、计算、写出结果，再接力处理后续分块。

因此，AI Core 执行一个算子的真实代价从来不只是“一共做了多少次浮点乘加（**FLOPs**）”。我们还必须分别衡量**核外访存流量（字节数）、片上缓冲占用（决定单块大小与能否双缓冲），以及搬入—计算—写出各阶段的耗时与同步等待**。不同量纲的指标不能直接相加，最终时延取决于哪些搬运与计算阶段能够重叠掩盖、哪一环成为瓶颈。尤其要注意层次边界：这里的 `GM ↔ L1 / UB` 搬运全部发生在一颗 NPU 内部；多张加速卡之间的张量汇聚与专家派发属于跨卡互联层，由机内高速互联 **HCCS** 与集合通信库 [CANN 与 HCCL](cann-hccl.md) 负责。

## 一块数据怎样经过矩阵计算和逐项计算？

### 矩阵结果如何交给向量侧？

**先由矩阵侧完成乘加得到中间向量，再把这份中间结果交接给向量侧做逐项或归约处理。** 用一组方便手算的**教学示意数**追踪首图的分离路径：设输入行向量 $x = [1, 2]$，权重矩阵 $W$ 的两行分别为 $[1, -1]$ 与 $[2, -2]$。矩阵乘之后接 $\text{ReLU}$（把负数截断为零的逐项激活函数；此处用 $\text{ReLU}$ 便于心算，标准大模型实际采用的 `SwiGLU` 门控激活在后文展开）：

$$\mathbf{z} = xW = [1 \times 1 + 2 \times 2,\; 1 \times (-1) + 2 \times (-2)] = [5,\; -5], \qquad \mathbf{y} = [\max(5, 0),\; \max(-5, 0)] = [5,\; 0]$$

沿首图的存储与执行部件逐步对照，这组数在单颗 910B 分离架构 NPU 内的落点与数值变化如下：

| 流水步序 | 经手部件与存储落点 | 当前数据块数值（示意） | 硬件动作说明 |
| --- | --- | --- | --- |
| **① 矩阵侧备料** | `GM` $\xrightarrow{\text{MTE2}}$ `AIC L1` $\xrightarrow{\text{MTE1}}$ `L0A / L0B` | $x = [1, 2]$，$W = \begin{bmatrix}1 & -1 \\ 2 & -2\end{bmatrix}$ | 搬运单元先把输入行与权重分块搬入 `L1`，再拆进 `L0A`、`L0B` 供矩阵阵列就近读取 |
| **② 矩阵乘加** | `L0A / L0B` $\rightarrow$ **Cube** $\rightarrow$ `L0C` | 第 1 列 $1\times 1 + 2\times 2 = 5$；第 2 列 $1\times(-1) + 2\times(-2) = -5$ | **Cube** 完成行列配对乘加（数学规则见[矩阵乘与权重](matmul-and-weights.md)），`L0C` 接住累加结果 `[5, -5]` |
| **③ 跨侧交接** | `L0C` $\xrightarrow{\text{FixPipe}}$ `GM 中间区` $\xrightarrow{\text{MTE2}}$ `AIV UB` | 中间结果 `[5, -5]` | 走写回 `GM` 的交接路径时，**FixPipe** 把 `[5, -5]` 写回 `GM` 中间缓冲（是否命中核外 `L2` 或触发 HBM 事务由缓存层决定）；向量侧再经 `MTE2` 将它搬入片上缓冲 **UB** |
| **④ 逐项激活与写回** | `UB` $\leftrightarrow$ **Vector** $\xrightarrow{\text{MTE3}}$ `GM 输出` | $[\max(5, 0), \max(-5, 0)] = [5, 0]$ | **Vector** 在 `UB` 内逐项执行 $\text{ReLU}$ 得到 `[5, 0]`，最后经 `MTE3` 写回 `GM` |

上面的二元微型数组只用于看清“数据在哪准备、在哪算完、何时交接”，并不代表真实硬件矩阵指令的最小分块尺寸（实际 Cube 指令按 `16×16×16` 固定分块粒度吞吐数据）。下图把同一组数映射到 910B 分离架构的核外显存与片上缓冲：

```wiki-diagram
file: aicore-handoff-walkthrough
```

### 一块向量的搬运与计算怎样配合？

**逐项计算与归约哪怕算术本身极简单，数据也必须一进一出跨越片上缓冲。** 单独拆出一个只看访存量的**教学示意小块**：假设向量侧处理 `4` 个 `FP32` 元素（每个 `FP32` 占 `32` 位即 `4 B`），做完一次逐项变换后仍写出 `4` 个 `FP32` 元素，则单块的逻辑读写字节数为：

$$\text{Bytes}_{\text{logical}} = \underbrace{4 \times 4\text{ B}}_{\text{装入输入 } 16\text{ B}} + \underbrace{4 \times 4\text{ B}}_{\text{写回输出 } 16\text{ B}} = 32\text{ B}$$

| 搬运方向 | 元素个数 × 单元素字节（示意） | 逻辑数据量 | 为什么不能直接除以峰值带宽算耗时？ |
| --- | --- | --- | --- |
| **CopyIn（装入输入）** | `4 × 4 B`（`FP32`） | `16 B` | 真实内存事务受最小突发粒度（如缓存行/对齐约束）、核外 `L2` 命中率与指令启动开销支配 |
| **CopyOut（写回输出）** | `4 × 4 B`（`FP32`） | `16 B` | 小块未满对齐宽度时会放大有效流量；单看 `FLOPs` 也测不出等待输入与写回 `GM` 的停顿 |
| **单块读写合计** | `16 B + 16 B` | **`32 B`** | 必须结合分块尺寸、片上复用次数与流水重叠程度评估真实访存效率 |

同一块数据必须“先搬到、再计算、算完才能写出”，但**不同数据块的不同阶段可以在时间上重叠**。编写昇腾设备算子（kernel，即在 NPU 核心上实际执行的一段程序）的 **Ascend C** 编程模型把向量流水明确拆成 `CopyIn`（搬入）、`Compute`（计算）、`CopyOut`（搬出）三段。代码里用片上排队缓冲队列（`TQue`）与流水屏障（`PipeBarrier` 及硬件事件标志）协调缓冲就绪与释放，完整算子走读见[从算子到 AI Core](op-to-ai-core.md)。在此基础上，**双缓冲（`double buffer`，常称 Ping / Pong 缓冲）** 在片上同时开辟两份槽位：当计算单元正在处理 `Ping` 槽里的第 $k$ 块时，`MTE2` 可以同时往 `Pong` 槽预取第 $k+1$ 块。下图展示稳态三拍重叠的双缓冲流水时间轴：

```wiki-diagram
file: aicore-fig-pipeline-myths
```

对照上图时间轴，进入稳态拍 `T3` 后，三段流水得以并行推进的前提是输入队列（`VECIN`）与输出队列（`VECOUT`）各自持有独立的 `Ping / Pong` 槽位。若复用同一槽位，也必须由 `TQue` 与硬件事件严格保证“块 0 写出并释放”先于“块 2 覆写”。但开启双缓冲有两条硬边界：① **片上空间减半**，若单块被迫切得过碎，指令与同步开销反而抬头；② **不突破物理屋顶**，双缓冲只能掩盖串行气泡、推近 [Roofline](roofline-and-metrics.md) 上界，无法让峰值算力翻倍。

你可以在下方的交互实验室中切换分块与双缓冲，直接观察低比特矩阵乘与后继 AddRMSNorm 在 `AIC / AIV` 各级缓冲泳道上的气泡消长：

```wiki-tool
tool: aicore-lab
mode: single
title: 昇腾 AI Core 算子与流水线实验室
summary: 观察低比特矩阵乘与后继 AddRMSNorm 在 AIC / AIV 各级片上缓冲与搬运泳道上的流水重叠
```

## 耦合与分离架构，改变了哪一处交接？

**耦合架构把 Cube 与 Vector 收在同一核心内组织；分离架构则拆成独立的 `AIC`（矩阵核）与 `AIV`（向量核），各自拥有独立的 Scalar 控制单元与指令流。** 在 910B（Atlas A2）及同源分离组织的 Atlas A3 上，按 CANN 8.0.RC2 架构规范，`AIC` 的典型数据链是 `GM → L1 → L0A/L0B → Cube → L0C → FixPipe → GM`（`FixPipe` 也可选择写回矩阵侧 `L1`），`AIV` 则是 `GM → UB → Vector → UB → GM`。**注意 `FixPipe` 写回 `AIC` 的 `L1` 并不等于写进 `AIV` 的 `UB`**，跨核交接仍须走核外 `GM / L2` 并做跨核同步。

到了新一代**昇腾 950（`AscendDeviceType.A5`）**，单个 AI 子系统集成了 `1` 个 Cube 与 `2` 个 Vector，打通了 **`L0C → UB` 片上直通通路**（支持随路数值类型与排布转换）及 `L1 ↔ UB` 直接交换（晶粒结构可对照 [昇腾 950DT 四晶粒 3D 视角](#/hardware?model=ascend-950dt&level=4)）。下图把两代架构在同一组 `[1, 2] → [5, -5] → [5, 0]` 教学示意算例与 `v0.30.0` 软件硬件档案（`HardwareProfile`，按芯片代际登记能力的配置类）下并排对照：

```wiki-diagram
file: aicore-fig-910b-vs-950
```

把上图中间那次跨侧交接放大为一个 `1024` 个 `FP32` 元素（`1024 × 4 B = 4096 B`）的**教学示意中间块**，两代硬件的物理通路与软件边界差异一目了然：

| 对比维度 | 910B / Atlas A2 & A3（分离 `AIC + AIV`） | 昇腾 950 / A5（矩阵向量融合子系统） | 阅读与排障时的边界提醒 |
| --- | --- | --- | --- |
| **子系统组织与片上缓冲** | `AIC` 与 `AIV` 分立取指；具体核数、面积与缓冲容量随产品型号变化，不能拿首图框数外推 | 单子系统含 `1 Cube + 2 Vector`；白皮书标明 `L1` `512 KB`、`L0A/L0B` 各 `64 KB`、`L0C` `256 KB`、两个 `UB` 各 `256 KB`（共 `512 KB`） | 产品开放的实际核数按具体型号档位核对，见[硬件设备](hardware-devices.md)与[昇腾 950 的计算与搬运](ascend-950-architecture.md) |
| **Cube → Vector 中间交接** | `L0C → FixPipe → GM / L2 → MTE2 → UB`；`4096 B` 示意块产生 `4096 + 4096 = 8192 B` 逻辑 `GM` 读写 | `L0C → UB` 片上直通（可随路完成支持的精度与排布转换），省去中间块 `8192 B` 核外 `GM` 逻辑往返 | 原路径若命中核外 `L2 cache`，逻辑 `GM` 流量不等于真实外部 HBM 事务，不能直接除以带宽当提速倍数 |
| **缓冲复用同步与精度能力** | 显式流水事件标志协调跨阶段读写；原生主力低比特为 `INT8` / `W4A8` | 引入 `Buffer ID`（`get_buf` / `rel_buf`）按缓冲生命周期同步；Cube 原生新增 `FP8`、`HiF8`、`MXFP8`、`MXFP4` | 看到硬件支持 `FP8` / `FP4` 先查[低精度格式](low-precision-formats.md)核对元素位域、分组缩放与累加精度，类型列表不等于整网加速比 |
| **`v0.30.0` 框架档案选路** | `HardwareProfile` 归入 `STANDARD` 适配族，开启 `RUNTIME_CUSTOM_OPS` 加载自定义算子库（`310P` 归 `COMPATIBILITY` 亦开启） | 归入 `FP8_OPTIMIZED` 适配族，启用原生 `MXFP` / `FP8` 融合能力；`v0.30.0` 暂门控关闭 `vllm_ascend_C` 自定义库（`v0.34.0+` 已补入，见上方版本切片） | 这里的 `UB` 是核内 **Unified Buffer**；[CANN 与 HCCL 的 AI QoS 一节](cann-hccl.md#ai-qos-怎样处理共享链路上的争用)里的 **Unified Bus** 是超节点互联协议，仅缩写重名 |

## 落到标准部署：Qwen3-8B 在 Ascend 910B3 上的一层算子实测走读

用全站 `v0.30.0` 主基线标尺 **`Qwen3-8B`**（`36` 层稠密模型，隐藏维度 $H = 4096$）在单张 **`Ascend 910B3`** 上的真机微基准（详见 [Ascend 910B3 真机实测基线](../sources/ascend-910b3-measured-baseline.md)），跟踪一段 $M = 2048$ 个词的 Prefill 激活张量 `[2048, 4096]`（数据类型为 16 位脑浮点 **`BF16`**）走过“层前归一化 → 线性投影矩阵乘”时，`AIV` 与 `AIC` 各自承担什么：

1. **层前融合残差与归一化（`AIV` 向量核主导）**：AddRmsNorm 同时读入当前激活 `[2048, 4096]`、残差 `[2048, 4096]` 与缩放向量 `[4096]`（均为 `BF16`）。实测由 `40` 个 `AIV` 核并行执行，平均耗时 **`63.58 µs`**。其中向量计算活跃占比 `aiv_vec_ratio` 达 **`74.4% ~ 75.2%`**，`MTE2` 搬入占 `18.0% ~ 18.9%`、`MTE3` 写出占 `26.8% ~ 27.0%`。对照自定义融合算子（`add_rms_norm_bias.h`），这正是数据经 `MTE2` 入 `UB`、由 `Vector` 求均方根并经 `MTE3` 写回 `GM` 的标准向量流水。
2. **`BF16` 线性投影矩阵乘（`AIC` 矩阵核 + `MTE1/MTE2` 重叠）**：归一化后的 `[2048, 4096]` 送入形状 `[4096, 4096]` 的投影权重（对应 `Qwen3-8B` 的 `q_proj` 或 `o_proj`），调用 `MatMulV3`。`20` 个 `AIC` 核平均耗时 **`256.61 µs`**，`cube_utilization` 高达 **`96.82% ~ 97.01%`**。拆看核内泳道占比：Cube 乘加 `aic_mac_ratio = 95.4%`，同时 `GM → L1` 搬入 `aic_mte2_ratio = 82.4%`、`L1 → L0A/L0B` 拆块 `aic_mte1_ratio = 82.0%`、`FixPipe` 写出 `14.9%`。仅乘加与搬入两项相加就达 `177.8% > 100%`，直观证实搬运下一分块与计算当前分块在硬件上高度重叠。
3. **切到 W8A8 动态量化（8 位权重 + 逐词动态 8 位激活量化）路径**：在 `v0.30.0` 的 `AscendW8A8DynamicLinearMethod.apply` 中，同一线性层拆成两步。第一步由 `40` 个 `AIV` 核跑 DynamicQuant（平均 **`31.79 µs`**，`aiv_vec_ratio` `78.0% ~ 81.6%`），把 `BF16` 激活压成 `INT8`（8 位定点整数）并算出每行 `FP32` 动态缩放系数 `pertoken_scale` 写回 `GM`。第二步由 `QuantBatchMatmulV3`（`20` 个 `MIX_AIC` 块，平均 **`195.61 µs`**，`cube_utilization` `91.17% ~ 92.85%`）读入 `INT8` 激活与权重，在 `L0C` 以 `INT32` 累加后随路乘回尺度输出 `BF16`。

| `Qwen3-8B` 线性段实测对比（`[2048, 4096] × [4096, 4096]^T`，910B3） | `BF16` 路径平均耗时 | W8A8 动态量化路径平均耗时 | 实测加速比与硬件原因 |
| --- | --- | --- | --- |
| **纯矩阵乘算子** | `256.61 µs`（`MatMulV3`） | `195.61 µs`（`QuantBatchMatmulV3`） | **`1.312×`**：`INT8` 乘加峰值更高、权重搬运减半 |
| **线性层两步合计**（含独立动态量化） | `256.61 µs` | `227.41 µs`（原始均值 `31.793 + 195.613 = 227.406`） | **`1.128×`**：未融合 DynamicQuant 多一次 `GM` 读写吃掉部分收益 |
| **连同前序 AddRmsNorm 全段** | `320.19 µs`（`63.58 + 256.61`） | `292.45 µs`（原始均值 `65.040 + 31.793 + 195.613 = 292.446`） | **`1.095×`**：遵循阿姆达尔定律，未变动的向量归一化稀释整段提速 |

反面同样有清晰的 `Ascend 910B3` 真机实证：在 `Qwen3-8B`（36 层、`u=0.75`、`1,678` 块）两步 Eager Decode 剖析中，因默认共享 KV 视图跨页不连续，设备端触发了 `144` 次整池连续化复制 Slice 核（合计耗时 **`92.3106 ms`**，占设备算子总时间 **`62.220%`**，每步最低读写 `58.992 GiB`），而真正算注意力的 `108` 次 `FIA` 核合计仅 **`2.356 ms`**。这直接说明：**一旦算子未融合或数据排布不连续导致反复回落 HBM 写后读，再高的 Cube 峰值算力也会被无效搬运瞬间淹没。**

> [!NOTE]
> **实测红线诚实说明**：上文微基准与 Eager 剖析数字均逐字采自 `Ascend 910B3` 真机快照；核内 SRAM 绝对带宽、核外 L2 实时命中率以及多机 MoE 融合分支线上命中率暂无本站 `910B3` 实测，文内 `[1, 2]`、`32 B` 与 `8192 B` 均为教学示意。

## 混合专家单卡接力：一个 token 在 Vector 与 Cube 间怎样交替？

**落到 `W8A8` 量化的混合专家（**MoE**，Mixture of Experts，每个词按路由只激活少数子网络）前向层（如 `v0.30.0` 标准标尺 `Qwen3-30B-A3B` 或带共享专家的 MoE）时，单个 token 在本卡上同样反复经历“Vector 归一化与动态量化 → Cube 分组矩阵乘 → Vector 门控与再量化 → Cube 二次投影”的四步接力：**

1. **进入线性层或专家前（Vector 主导）：** 先由向量侧完成 `RMSNorm` 归约与逐元素缩放，再经 `npu_dynamic_quant` 算出 `INT8` 激活与每行动态缩放系数 `pertoken_scale`。在带共享专家的 MoE 中，`v0.30.0` 的 `shared_experts.py` 还可通过 `prepare_input_for_overlap`（构造 `PreparedLinearInput`）在辅助流提前完成这段 `AIV` 动态量化，减少主计算流上的串行等待。
2. **专家第一跳（Cube 主导）：** 本卡按需选中的路由专家把 `INT8` 激活与常驻 `GM`、已在加载期转为分形排布（`FRACTAL_NZ`）的 `INT8` 权重搬入 `AIC`，在 `v0.30.0` 中由量化方案类的 `apply_gmm1_act_quant` 发起首次分组矩阵乘（`gmm1`）并结合尺度折算输出。
3. **门控激活、重量化与第二跳（Vector → Cube 接力）：** 中间结果经 `SwiGLU` 门控激活与再次动态量化后，交给 `apply_gmm2` 执行第二次分组矩阵乘恢复隐藏维度。[从算子到 AI Core 的量化执行链](op-to-ai-core.md#归一化之后矩阵和向量执行段怎样接上)把这套矩阵段、向量段与搬运交接串成了完整的单卡算子链。

若需查阅历史双机 `GLM-5.3-Flash` 专属执行实录，请直接查看独立全案分册：[GLM-5.3-Flash 昇腾运行器与算子分册](glm-5-3-flash-ascend-runtime.md)。

## 算子选路、开销边界与相邻页分工

AI Core 是芯片内的物理执行资源，框架没有“开启 AI Core”的布尔开关；模型前向把张量交给设备算子，由算子实现决定调用哪类核心与搬运路径。以稠密 `W8A8` 线性层为例，入口为 `AscendW8A8DynamicLinearMethod.apply`：未提前量化时先调 `torch_npu.npu_dynamic_quant` 生成 `INT8` 激活与每行尺度 `pertoken_scale`，再调 `torch_npu.npu_quant_matmul` 完成矩阵乘并按 `output_dtype` 随路反量化输出；自定义 C++ 算子库 `vllm_ascend_C` 由 `enable_custom_op()` 查询当前 `HardwareProfile` 的 `RUNTIME_CUSTOM_OPS` 能力按需加载。

工程权衡集中在加载期格式转换与片上缓冲占用：普通 `W8A8` 线性层在加载后经 `maybe_trans_nz` 决定是否转 `ACL_FORMAT_FRACTAL_NZ`，专家权重则直接调用 `npu_format_cast` 并展平尺度张量；`PreparedLinearInput` 仅由[共享专家多流重叠](moe.md)消费。启动前可用[配置体检器](#/tools?tab=doctor)与[旋钮雷达](#/tools?tab=radar)排查量化与图模式冲突；相邻硬件/算子概念的清晰分工如下：

| 相邻概念页 | 聚焦边界（与本页零重复） |
| --- | --- |
| [张量排布](tensor-layout.md) | 详拆 `ND` 与 `16×16` `FRACTAL_NZ` 分形内存排布、加载期 `maybe_trans_nz` 条件与 `weight_nz_mode` 边界 |
| [算子与 kernel 分层](ops-and-kernels.md) | 讲清从 Python 算子到 `aclnn` / 自定义 C++ 扩展、kernel 发射与多核分块的软件分层 |
| [从算子到 AI Core](op-to-ai-core.md) | 逐行跟读 `add_rms_norm_bias` Host Tiling 与 `CopyIn / Compute / CopyOut` Ascend C 核函数 |
| [存储层级与数据搬运](memory-hierarchy-and-data-movement.md) | 量化 HBM、核外共享 L2 与核内 SRAM 的容量/带宽物理权衡与算术强度搬运模型 |

## 常见误解

- **AI Core 就是整张 NPU 卡，或者就等于 Cube？** 一颗 NPU 除多个 AI Core 外，还包含 HBM 控制器、核外 `L2`、AI CPU 与片间互联端口；Cube 只是核内负责矩阵乘加的计算单元，`AIC` / `AIV` 则是分离架构下的两类核心名称，三者处于不同硬件层级。
- **Vector 只会做 ReLU 这类逐项运算？** Vector 同样承担整行求和、求最大值等**归约**运算——[MLP、residual 与 RMSNorm](mlp-residual-norm.md) 里的均方根统计与注意力里的 Softmax 归一化都依赖 Vector 归约，逐项激活只是最易手算的入门例子。
- **算子名叫 `matmul`，就能看出用了几个 Cube 核？** Python 侧函数名只表达数学语义；实际切分给多少个 `AIC / AIV` 核心、每块多大、开不开双缓冲，取决于 Host Tiling 计算结果与设备侧 kernel 实现，必须查运行轨迹（trace）才能确认。
- **经 GM 交接就是跨卡通信？** 首图与 910B 分离交接（`MTE` 在 `GM ↔ L1/UB` 间搬块）都在同一颗 NPU 的本地地址空间内完成（且 910B 分离核下 `FixPipe` 回 `L1` 不等于直通 `AIV` 的 `UB`，昇腾 950 才新增 `L0C → UB` 片上直通）；跨卡张量并行归约与专家派发走另一层 `HCCS` 与 `HCCL` 集合通信链路。
- **算子融合得越多、或者打开 `double buffer`，就一定更快？** 双缓冲只消除流水气泡、推近 Roofline，不会让峰值算力翻倍；扩大融合或开启双缓冲都会挤占有限的片上 `L1 / UB` 容量，当单块数据太小或流水已被计算本身占满时，优化结论必须以同一输入、同一精度下的实测时延与访存证据为准。

## 生产边界与防坑速查表

| 风险级别 | 边界项 / 常见踩坑 | 触发条件与精确约束（`v0.30.0` 主基线） | 失败表现与工程处置 |
| --- | --- | --- | --- |
| 🔴 严重 | **容器镜像与物理卡代际错配** | `vllm-ascend` 编译目标芯片代际与宿主机实际 NPU 型号不一致（如将 `A2` 包运行在 `A5` 设备） | 初始化抛出 `RuntimeError: Current device type ... does not match the installed version's device type`，须更换匹配代际的编译包 |
| 🔴 严重 | **分组矩阵乘 `group_list_type` 非法模式** | `cumsum_group_list` 仅接受模式 `0`、`1`、`2` | 传入其余值抛出 `ValueError: group_list_type should be in [0, 1, 2]`，须按目标算子契约校正分组清单格式 |
| 🟡 中高 | **910B 分离核的 `FixPipe` 交接边界** | Atlas A2 / A3（910B / 910C）的 `AIC` 与 `AIV` 物理隔离，`FixPipe` 写回 `AIC L1` 无法直入 `AIV UB` | 跨侧交接须经核外 `GM / L2`；只有昇腾 950（`A5`）才支持 `L0C → UB` 片上直通与 `Buffer ID` 同步 |
| 🟡 中高 | **自定义算子库 `vllm_ascend_C` 门控** | `enable_custom_op()` 查 `HardwareProfile.supports(RUNTIME_CUSTOM_OPS)`：`v0.30.0` 下 `A2 / A3 / 310P` 开启、`A5` 未列入 | `v0.30.0` 上 `A5` 自动关闭自定义库、改走 CANN 原生低比特融合路径（`v0.34.0+` 已为 `A5` 补入，见上方版本切片） |
| 🟢 运维 | **权重分形转换与辅助流预量化适用范围** | 权重 `FRACTAL_NZ` 转换只在加载期 `process_weights_after_loading` 执行一次；`PreparedLinearInput` 仅供 `shared_experts.py` 辅助流重叠消费 | 启动期转换不计入每步前向耗时；普通线性层不会无条件提前量化，排查时须区分加载期与运行期 |
| 🟢 运维 | **同名缩写 `UB` 混淆** | 本页与算子核内的 `UB` 指向量片上缓冲 **Unified Buffer**；超节点互联里的 `UB` 指统一总线 **Unified Bus** | 排查单卡片上溢出看 `Unified Buffer`（KB 级），排查 A3 / 950 跨卡拥塞看 `Unified Bus` 互联与 [AI QoS](cann-hccl.md#ai-qos-怎样处理共享链路上的争用) |

## 对照源码

### 源码位置

- **版本演进汇总**：`v0.30.0` 至 `main` 四版 `HardwareProfile`、`WeightFormat` 枚举、`A5` `RUNTIME_CUSTOM_OPS` 补入与 `MegamoeSharedExpertFusion` 演进见上方版本切片。
- **官方文档与硬件架构依据**：CANN 8.0.RC2「基本架构」给出 Cube/Vector/Scalar 职责、耦合与分离架构、`AIC/AIV` 经 `GM` 交接及 `FixPipe` 写回 `GM` 或 `L1` 的路径（`aicore-handoff-walkthrough` 据此绘制）[S1]；昇腾官方「流水优化」给出 `CopyIn/Compute/CopyOut` 三段流水、队列同步与 `double buffer` 的片上空间边界[S2]；《昇腾 950 NPU 架构白皮书》给出 `1 Cube + 2 Vector` 子系统、`L1/L0/UB` 容量、`L0C → UB` 随路转换直通与 `Buffer ID` 同步机制[S3]。
- **核内向量流水与硬件档案（`v0.30.0`）**：`add_rms_norm_bias.h` 逐行调用 `CopyIn`、`Compute`、`CopyOutY`，配合 `TQue`、`PipeBarrier` 与硬件事件实现片上搬运与同步[C4]；`hardware_profile.py` 与 `utils.py` 实现四族硬件档案与 `enable_custom_op()` 的 `RUNTIME_CUSTOM_OPS` 门控[C5][C7]；`device_config.py` 的 `check_ascend_device_type` 负责芯片代际不匹配 `RuntimeError` 校验[C6]。
- **`W8A8` 线性层、专家分组乘与共享专家重叠（`v0.30.0`）**：`w8a8_dynamic.py` 实现稠密线性入口、`PreparedLinearInput`、加载后 `maybe_trans_nz` 以及专家侧直接 `npu_format_cast` 与 `apply_gmm1_act_quant` / `apply_gmm2`[C8][C9]；`shared_experts.py` 在辅助流复用 `PreparedLinearInput`[C10]；`moe_utils.py` 的 `cumsum_group_list` 校验 `group_list_type`[C11]。
- **910B3 真机实测、数值推导与待核项**：单卡 `Ascend 910B3` 上 `[2048, 4096] × [4096, 4096]^T` 的 AddRmsNorm、`MatMulV3`、DynamicQuant 与 `QuantBatchMatmulV3` 实测耗时与核内泳道占比取自真机微基准归档[M12]；Eager Decode `144` 次整池 Slice（`92.3106 ms`、`62.220%`）对 `108` 次 `FIA`（`2.356 ms`）剖析取自同一实测档案[M13]；三组加速比 `1.312×` / `1.128×` / `1.095×` 及 `32 B` / `8192 B` 逻辑流量由设定直接算出[D]；`x = [1, 2]` 算例及 `4` / `1024` 个 `FP32` 块为教学示意设定[A]；核内 SRAM 绝对带宽、核外 `L2` 命中率与多机 MoE 融合命中率暂无本站 `910B3` 真机实测[I]。
