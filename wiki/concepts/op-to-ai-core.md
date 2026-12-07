---
id: op-to-ai-core
title: 从算子到 AI Core：分工、融合与分块
type: concept
summary: >-
  逐层前向中，算子怎样拆成矩阵（Cube）与向量（Vector）执行段、主机侧（Host）怎样制定分块规划（tiling）、设备核怎样搬入计算并写回；以 v0.30.0 标准 Qwen3-8B 残差融合均方根归一化对照单参归一化路径说明。
legacyAnchors:
  复杂异构实战对照glm-双机的-rmsnorm-与算子执行链路: 残差在哪里相加，决定能否用融合归一化
  glm-实际从哪里调用-rmsnorm: 残差在哪里相加，决定能否用融合归一化
aliases:
  - 算子链路
  - AscendRMSNorm
  - AscendGemmaRMSNorm
  - npu_add_rms_norm_bias
  - AscendC
  - op_kernel
  - op_host
  - tiling
  - tiling key
  - UB
  - 算子四层
chapters:
  - '16'
order: 20
sources:
  - 'vllm@ced6857a:vllm/model_executor/custom_op.py#L103-L210'
  - 'vllm-ascend@c09d3e20:vllm_ascend/utils.py#L544-L588'
  - 'vllm-ascend@c09d3e20:vllm_ascend/utils.py#L819-L955'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ops/layernorm.py#L81-L124'
  - 'vllm-ascend@c09d3e20:vllm_ascend/device/hardware_profile.py#L250-L382'
  - 'vllm-ascend@c09d3e20:csrc/moe/add_rms_norm_bias/add_rms_norm_bias_torch_adpt.h#L21-L53'
  - 'vllm-ascend@c09d3e20:csrc/moe/add_rms_norm_bias/op_host/add_rms_norm_bias_tiling.cpp#L19-L108'
  - 'vllm-ascend@c09d3e20:csrc/moe/add_rms_norm_bias/op_host/add_rms_norm_bias_tiling.cpp#L208-L355'
  - 'vllm-ascend@c09d3e20:csrc/moe/add_rms_norm_bias/op_host/add_rms_norm_bias_tiling.cpp#L373-L420'
  - 'vllm-ascend@c09d3e20:csrc/moe/add_rms_norm_bias/op_kernel/add_rms_norm_bias.cpp#L23-L71'
  - 'vllm-ascend@c09d3e20:csrc/moe/add_rms_norm_bias/op_kernel/add_rms_norm_bias.h#L96-L208'
  - 'vllm-ascend@c09d3e20:vllm_ascend/quantization/methods/w8a8/w8a8_dynamic.py#L94-L140'
  - 'vllm-ascend@c09d3e20:vllm_ascend/device/device_op.py#L332-L355'
  - 'https://www.hiascend.com/doc_center/source/zh/canncommercial/80RC2/developmentguide/opdevg/Ascendcopdevg/atlas_ascendc_10_0008.html'
  - 'https://arxiv.org/abs/1910.07467'
  - >-
    raw:sha256-aff81f9c6042e3957465a5c11de61e00df90aaeb7fb0374c9e78093ed5f01635.md#L1-L1057
verified:
  - releases/v0.30.0
evidence: C
relations:
  - to: ops-and-kernels
    kind: builds-on
    note: 先区分算子接口与设备核函数
  - to: mlp-residual-norm
    kind: builds-on
    note: RMSNorm 的数学定义与残差结构
  - to: device-memory
    kind: builds-on
    note: 全局内存（GM）与片上缓冲（UB）之间的往返流量决定融合与分块收益
  - to: tensor-layout
    kind: builds-on
    note: 矩阵乘与向量算子在片上分块搬运时受张量排布与对齐约束
  - to: prepare-inputs-flow
    kind: builds-on
    note: 往前追踪准备输入阶段的块表、槽位和注意力元数据
  - to: ai-core
    kind: builds-on
    note: 算子执行段的分工、分块与交接建立在 AI Core 的计算单元和存储搬运机制之上
contradicts: []
updated: '2026-12-02'
origin: gap
rawSources:
  - >-
    raw/sha256-9cd315276f36a94063a7beec730fc38d97d240379e7e59507b5df5afb6850116.md
  - >-
    raw/sha256-aff81f9c6042e3957465a5c11de61e00df90aaeb7fb0374c9e78093ed5f01635.md
---

## 一次算子调用，卡里究竟谁在干活？

**算子规定要算什么，kernel（核函数）是设备上执行它的程序；AI Core（昇腾计算核心）是 NPU 芯片中承担主力计算的单元。** 把算子落到 AI Core，就是把数学运算拆成适合硬件的执行段，由片上数据搬运引擎（**MTE**）把数据搬入多级片上缓冲（矩阵通路经 **L1 → L0A/L0B** 输入、累加结果落入 **L0C** 再经 **FixPipe** 后处理通路写回；向量通路直连片上统一缓存 UB），再让各段按依赖顺序完成。

```wiki-diagram
file: op-to-aicore-plate-cutaway
```

例如「矩阵乘后接激活」：先把输入与权重对应相乘、累加，再对结果里的每个数做非线性变换。**Cube（矩阵计算单元）** 擅长矩阵乘加；**Vector（向量计算单元）** 负责逐元素运算与归约（把一整行数汇成一个标量，例如求和）。如下方示意算例所示，输入 `[1, 2]` 乘权重 `[[1, -1], [2, 0]]` 先在 Cube 算出中间结果 `[5, -1]`，再交给 Vector 执行 **ReLU**（修正线性激活，把负数置零）得到 `[5, 0]`——一个融合算子可以把 Cube 与 Vector 两类执行段组织在一起。

另一种运算 **RMSNorm**（均方根归一化）先求一行数的均方，加上防止除零的小常数 $\varepsilon$ 后取倒数平方根调整尺度，再乘逐通道权重，输出仍与输入同宽。如下方旁轨示意，输入 `[3, 4]` 在 Vector 内完成整行归约算出缩放因子 $r \approx 0.283$ 并逐元素缩放得到 `[0.85, 1.13]`，全程不经过 Cube——跑在同一张 NPU 卡上，不代表都交给 Cube。

```wiki-diagram
file: op-to-ai-core-intuition
```

图中的箭头表示前一段产出的数据要交给后一段。矩阵与向量单元怎样组织、数据经过哪些存储，见 [AI Core](ai-core.md)。本页接续[算子与 kernel](ops-and-kernels.md)的第五层，追踪执行段在片上怎样分块、交接与写回。

## 为什么要分块和融合，代价在哪？

**数据必须先搬到计算单元能直接读取的片上缓冲，计算才会开始。** 设备全局内存 **GM**（Global Memory，即显存）保存完整大张量；片上统一缓存 **UB**（Unified Buffer，向量核紧邻的高速片上暂存）容量有限，只能装下当前正在处理的一小块。输入太宽或行数太多时，就必须分块搬运并循环计算。分块会带来搬运、循环控制与同步等待的开销：后一段依赖的数据还没准备好，就必须停等。

**融合改变的是相邻运算的组织方式。** 原来先做残差相加、再做归一化，两次独立算子调用之间可能要先把残差和写出 GM、再重新读回；融合让同一核函数在片上接着消费刚算出的残差和，从而减少重复读取与单独下发（残差指绕过子层、留待相加的主干向量，数学关系见[MLP、残差和归一化](mlp-residual-norm.md)）。

不过，融合并不等于所有中间结果都留在片上。仓库中的 C++ 残差融合扩展实际预分配并返回 **3 份张量**（`y, rstd, s`）：归一化输出 `y`、每行倒数平方根缩放统计量 `rstd`（记录该行归一化因子）、以及更新后的残差 `s`。其中 `s` 在搬入片上相加后立刻写回 GM 供后续层复用，Python 包装层 `AscendRMSNorm` 再向上返回 `(y, s)`。因此一次融合究竟省下多少访存，必须逐个张量核对哪些仍需写回。

这与把工作切给多张卡是两个层次：本页的分块、搬运与等待发生在单卡设备执行内部；跨卡通信只在多卡并行需要合并结果时发生（见[张量并行](tensor-parallel.md)与[专家并行](expert-parallel.md)）。

## 融合分支改变的是执行组织

**融合前后数学目标完全一致，改变的是如何下发、搬运和存放中间结果。** 给归一化同时传入当前子层输出 `x` 与残差 `residual` 时，先相加得到更新后的残差 `s`，再求均方尺度并乘逐通道权重 $\gamma$、按需加偏置 `bias`。设每行隐藏维宽为 $H$，$\varepsilon$ 为防止除零的小正数：

```text
s = x + residual
r = 1 / sqrt(sum(s[j]²) / H + ε)
y[j] = s[j] × r × γ[j] + bias[j]   # 没有 bias 时省去末项
C++ 扩展返回 (y, rstd, s)，Python 包装层返回 (y, s)
```

**不传 `residual` 时，令 $s = x$，仍按上面的 $r$、$y$ 两式归一化。** 此时直调 `torch_npu.npu_rms_norm`（不进入三输出 C++ 融合扩展），Python 包装层只返回单个张量 `y`。

用两元素向量走一次数据交接（数值为示意）：$x = [1, 3]$、$\text{residual} = [1, -1]$、$\gamma = [1, 1]$，无 bias。为便于手算，在相加后非零（$s = [2, 2] \neq 0$）的前提下暂取 $\varepsilon = 0$（真实模型始终使用正数 $\varepsilon$）：

$$s = x + \text{residual} = [2, 2] \neq 0,\quad \varepsilon = 0 \implies r = \frac{1}{\sqrt{(2^2 + 2^2)/2 + 0}} = 0.5,\quad y = s \cdot r \cdot \gamma = [1, 1]$$

| 步骤（示意，无 bias，$\varepsilon = 0$） | 算式 | 结果 | 数据去向 |
| --- | --- | --- | --- |
| 更新后残差 $s$ | $[1 + 1,\; 3 - 1]$ | **`[2, 2]`** | 写回全局内存供后续层复用 |
| 整行均方 | $(2^2 + 2^2) \div 2$ | **$4$** | 片上中间标量 |
| 缩放因子 $r$ | $1 \div \sqrt{4}$ | **$0.5$** | 片上中间标量 |
| 归一化输出 $y$ | $[2 \times 0.5 \times 1,\; 2 \times 0.5 \times 1]$ | **`[1, 1]`** | 交给下一算子 |

后续计算收到的归一化输出 $y$ 是 $[1, 1]$，保留的主干残差 $s$ 是 $[2, 2]$，两者用途不同，不能互相替代。在 `v0.30.0` 主基线下，`AscendRMSNorm` 带 `residual` 分支会调用 `enable_custom_op()` 后直调自编译扩展 `npu_add_rms_norm_bias`（尚未用返回值做回退分支，自 `v0.34.0` 起恢复 `if enable_custom_op()` 回退，详见页末版本差异）；不传 `residual` 时则走单参分支 `torch_npu.npu_rms_norm`。

## Host tiling：把张量任务划给设备

**Host 是主机 CPU 侧；tiling（分块规划）是按输入形状与硬件资源把计算任务划给多核并定出单轮搬运大小的过程。** 隐藏维宽度固定时，本批词元（token）数决定输入行数。主机侧先算出哪些行分给哪个核、每轮搬多少数据，再把分块参数连同算子任务异步送入设备流队列，交由 AI Core 执行（主机异步下发与空泡排查见[昇腾算子下发流水与运行时调优](ascend-runtime-and-tuning.md#为什么推理时延常卡在-host-cpu-下发空泡而非-ai-core-计算)）。

下面这张四段流水图追踪带残差扩展 `npu_add_rms_norm_bias` 从 Python 入口到 AI Core 片上的执行链（无 `residual` 的单参路径则直调 `torch_npu.npu_rms_norm`）：

```wiki-diagram
file: op-to-ai-core-fig-execution-pipe
```

Python 包装层先进入 C++ 适配层，预分配三份 GM 输出（归一化结果 `y`、缩放统计量 `rstd` 与更新后残差 `s`），随后经宏 `EXEC_NPU_CMD(aclnnAddRmsNormBias, ...)`（`aclnn` 是 CANN 单算子 C 接口）交由 **CANN**，把主机侧 **AscendC**（昇腾 C++ 核函数框架）的 `op_host` 分块规划与设备侧 `op_kernel` 核实现衔接起来。

主机 `op_host` 先读取可用向量核数与片上统一缓存 **UB** 容量，按 16 位半精度浮点（FP16）、32 位单精度浮点（FP32）或 16 位脑浮点（BF16）、行宽以及是否带 `bias` 选定模板。随后从 UB 容量中扣掉预留空间，按本批行数与行宽算出每核处理范围与每轮搬运参数——阈值随精度和偏置改变，元素总数相同也须重选模板。

行分配先按「总行数 $\div$ 可用向量核数」向上取整得普通核配额，再求实际启用核数，末核接余行。以 10 行、4 个可用向量核为例（宽度与精度满足模板条件）：

$$\text{former} = \lceil 10 \div 4 \rceil = 3\text{ 行}, \qquad \text{used\_cores} = \lceil 10 \div 3 \rceil = 4, \qquad \text{tail} = 10 - 3 \times (4 - 1) = 1\text{ 行}$$

| 分核参数（示意：10 行，4 个可用向量核） | 计算公式 | 结果 | 说明 |
| --- | --- | --- | --- |
| 普通核行配额 | $\lceil 10 \div 4 \rceil$ | **3 行** | 前 3 核依次算第 0–2、3–5、6–8 行 |
| 实际使用核数 | $\lceil 10 \div 3 \rceil$ | **4 个核** | 若仅 2 行分 4 核则配额为 1、只启 2 核（`BlockDim = 2`） |
| 尾核行数 | $10 - 3 \times (4 - 1)$ | **1 行** | 第 4 核处理第 9 行 |

**每核分几行与每轮搬几行是两次划分。** 每轮搬入行数还看行宽、精度、偏置与 UB 余量；普通模板按范围循环，末轮只算余行。设备入口读取主机编码的模板选择号（**tiling key**）跳进对应实现分支；源码里的空间阈值仅代表该算子的分块安排，不是整颗 NPU 的硬件上限。

另须把这里的片上分块与前一步[准备输入阶段](prepare-inputs-flow.md)构造的缓存寻址表分开：块表（block table）与槽位映射（slot mapping）专门交给注意力算子读写键值缓存（KV cache）；本节 tiling 只切分当前算子的片上计算任务，不动缓存块。

## 设备侧：搬入、归约、缩放、写回

**设备按分块参数循环执行「搬入 → 归约缩放 → 写出」三段片上流水：**

- **CopyIn**：把本轮 `x` 与 `residual` 从 GM 搬入片上 UB，完成残差相加并立刻将更新后的残差 `s` 写回 GM。
- **Compute**：在 Vector 单元内对整行做平方和归约、加 $\varepsilon$、求倒数平方根，再逐元素乘缩放因子与权重 $\gamma$。
- **CopyOut**：写出归一化结果 `y`，并在对应循环末尾保存每行缩放统计量 `rstd`。

沿用前面的 `[2, 2]` 残差和：缩放必须等归约完成，核函数靠同步屏障与事件保序；低精度（FP16 / BF16）模板还会在局部缓冲转为 FP32 计算，片上临时占用大于输入张量本身。这是 Vector 上的归约与逐元素算子；标量单元（Scalar）负责循环与地址控制、搬运单元负责 GM 与 UB 间传输，完整硬件路径见 [AI Core 矩阵与向量交接路径](ai-core.md#一块数据怎样经过矩阵计算和逐项计算)。

## 残差在哪里相加，决定能否用融合归一化

**残差若在进入归一化时才相加，就能走双参融合分支；若当前子层没有前置残差（如第 0 层输入归一化），或模型已在进层前把多路残差预先合成单一路张量，归一化就只会收到单个参数，直调 `torch_npu.npu_rms_norm`。** 下图把无 `residual` 单参路径与 `v0.30.0` 标准 `Qwen3-8B`（36 层，`hidden_size = 4,096`、`intermediate_size = 12,288`、BF16）带 `residual` 融合路径放在同一分叉处对照（异构模型 `GLM-5.3-Flash` 因多路残差 `mHC` 先混出单路输入而全程落入单参分支的案例见[GLM 昇腾运行时分册](glm-5-3-flash-ascend-runtime.md#输入打包npumodelrunner-两步步进与逐层算子映射)）：

```wiki-diagram
file: op-to-ai-core
```

### 归一化之后，矩阵和向量执行段怎样接上

- **标准稠密前馈网络（`Qwen3-8B`，Cube → Vector → Cube）**：注意力输出回到主干后，`post_attention_layernorm(x, residual)` 命中带残差融合归一化，产出 `[N, 4096]` 归一化输出 `y`；随后 `gate_up_proj` 由 **Cube** 单元做矩阵乘得到两路拼接特征（单卡张量并行 `TP = 1` 时每行 `[1, 24576]`），紧接着由 **Vector** 单元执行门控逐元素激活 **SwiGLU**（对一路做平滑非线性激活 **SiLU** 后与另一路逐元素相乘）压回 `[1, 12288]`，最后再交 **Cube** 跑 `down_proj` 回到 `[1, 4096]` 供下一层融合残差。
- **动态 W8A8 量化线性层**：实际选中动态 W8A8 时，先由 Vector 侧做激活动态量化产出 INT8 与逐 token 缩放系数，再交给 Cube 侧做整数矩阵乘并在算子内部恢复 BF16 输出。部分权重加载策略会把线性层拆成两次矩阵乘再拼接，不能只数一次 Python 调用就断言只启动了一个 kernel。
- **混合专家 MoE 分组矩阵乘（如 `Qwen3-30B-A3B`）**：MoE 把前馈网络换成一组可选择的专家网络，把 token 派发到选中专家所在卡后，按专家把收到的行打包进 **grouped matmul**（一次接口处理多组「输入行 × 专家权重」矩阵乘）。在 MC2（计算通信融合路径）且首组权重无额外缩放偏置与量化偏移时，第一组矩阵乘与 SwiGLU 激活及量化可走融合算子 `npu_grouped_matmul_swiglu_quant`（由 Cube 与 Vector 在融合算子内衔接），或拆开分步执行；若派发算子已带回量化结果则直接复用，不再重复量化。

### 一行中间结果，写出再读回是多少

**宽度和精度决定单行逻辑数据量，融合真正省下多少访存，必须看更新后的残差是否仍须写回。** 取 `Qwen3-8B` 隐藏宽度 `4,096`、BF16 每数 `2 B`，考察单个 token 的一行中间张量：

$$M_{\text{row}} = 4{,}096 \times 2\text{ B} = 8{,}192\text{ B} = 8\text{ KiB}, \qquad M_{\text{rw}} = 8\text{ KiB} + 8\text{ KiB} = 16\text{ KiB}$$

| 逻辑访问项（单 token，隐藏宽 `4,096`，BF16） | 算式 | 逻辑数据量 | 残差融合扩展实际情况 |
| --- | --- | --- | --- |
| 单行残差和写出 GM | $4{,}096 \times 2\text{ B}$ | **8 KiB** | 仍须写回 GM 供后续层复用（不可省） |
| 归一化重读残差和 | $4{,}096 \times 2\text{ B}$ | **8 KiB** | **融合后直接消费片上数据，省去这趟逻辑读取** |
| 理想无后续消费者时的往返上限 | $8\text{ KiB} + 8\text{ KiB}$ | **16 KiB** | 仅当中间张量完全无需写回 GM 时才可全额省掉 |

判断优化是否成立时，应先核对数值语义与精度误差，再确认实际分派、精度、排布与 tiling 模板，最后靠设备 profiling 核实访存与耗时；物理总线流量还受片上缓存命中与访存合并影响，源码静态推导不替代同环境实测。同样的「中间结果是否写出再读」思路也适用于分析[昇腾 950 架构](ascend-950-architecture.md)的片上交接路径。

## 常见误解

- **「跑在 NPU 上就一定用 Cube？」** RMSNorm 主体是向量归约与逐元素缩放，在 Vector 上执行；矩阵乘才进 Cube，矩阵乘接激活才涉及 Cube 与 Vector 交接。
- **「模型有残差，就必然进残差融合归一化？」** 是否进融合分支取决于调用时是否传入 `residual` 实参；首层输入或前置已混好残差的模型只传单参，走 `torch_npu.npu_rms_norm`。
- **「融合后所有中间结果都留在片上，一次省满 16 KiB？」** 后续层还要用的更新残差 `s`（`8 KiB`）仍须写回 GM，融合省去的是为归一化重读这 `8 KiB` 的逻辑访问。
- **「Host tiling 是再给请求分配一次 KV 块？」** tiling 划的是当前算子在 AI Core 上的行块与片上循环，与准备输入阶段为注意力构造的 KV 块表无关。
- **「每层 2 个 RMSNorm 乘层数，就是前向的 kernel 总数？」** 一次算子调用可能拆出多个 kernel，且子层外还有归一化与状态处理，真实启动数须看设备 profiling。

## 生产边界与防坑速查表

| 症状 / 高频踩坑 | 真实根因与边界条件（`v0.30.0` 主基线） | 排查顺序与处置方式 |
| --- | --- | --- |
| **`v0.30.0` 开启 `VLLM_BATCH_INVARIANT` 或缺扩展时，带残差归一化报错** | `AscendRMSNorm.forward_oot` 带残差分支调用了 `enable_custom_op()` 但未用返回值做 `if` 分支，继续直调 `vllm_ascend_C` 的 `npu_add_rms_norm_bias` | 确认镜像内自编译扩展已正确加载；若需批不变或自动回退 `torch_npu.npu_add_rms_norm`，升级至 `v0.34.0+` |
| **输入形状不合规范或传入负 $\varepsilon$ 导致核函数初始化失败** | `op_host` 校验输入输出形状非法时记录 `Input shape invalid.`，检测到负 $\varepsilon$ 时记录 `Epsilon less than zero, please check.` 并返回失败 | 检查上游传入张量维度对齐与模型配置 `rms_norm_eps >= 0`（真实模型取正小数） |
| **小批 decode 时融合算子并未带来明显端到端提速** | 仅 2 行输入分 4 核时实际仅启 2 核（`BlockDim = 2`），且小批下 Host 下发与同步开销常占大头 | 用 profiling 区分 Host 下发空泡与设备执行耗时，结合[ACL Graph](acl-graph.md)减少 Host 逐算子提交 |
| **同一总元素数换精度（FP16 ↔ FP32）或加 bias 后性能突变** | Host tiling 的 UB 预留与模板选择阈值随精度、行宽与是否带 `bias` 变化，可能切到不同 `tiling key` 模板 | 在 profiling 中核对实际命中的 `tiling key` 与单轮搬入行数，避免只按元素总数外推 |
| **只看源码里有融合分支就默认在线命中** | `CustomOp` 注册、方法绑定与运行期扩展加载是三道独立关卡，且需满足输入实参（如带 `residual`）条件 | 先查实际调用实参与 profiling 算子名，再下融合命中结论 |

## 对照源码

### 怎么开

- `vllm-ascend` 启动时将 `RMSNorm` 登记为 `AscendRMSNorm`，上游 `CustomOp` 在构造期绑定 `forward_oot` 或 `forward_native` 供后续前向直调 [C1][C3]。
- `AscendRMSNorm.forward_oot` 按调用方是否传入 `residual` 分流：不传 `residual` 直调 `torch_npu.npu_rms_norm`；传入 `residual` 在 `v0.30.0` 下经 `npu_add_rms_norm_bias` 进入三输出 C++ 扩展（扩展门控 `enable_custom_op()` 由 `VLLM_BATCH_INVARIANT` 与 `HardwareCapability.RUNTIME_CUSTOM_OPS` 控制）[C2][C4][C5]。

### 会报什么错

- 扩展加载失败时 `enable_custom_op()` 记录 `Failed to register custom ops, all custom ops will be disabled.`；在 `v0.30.0` 下带 `residual` 分支因无 `if` 回退会继续调 `vllm_ascend_C` 报错（`v0.34.0+` 恢复 `torch_npu.npu_add_rms_norm` 回退）。
- `op_host` 在 `Tiling4AddRmsNormBias` 中校验输入输出形状非法时打日志 `Input shape invalid.` [C9]，在 `GetEpsilonParameter` 中检测到负 $\varepsilon$ 时打日志 `Epsilon less than zero, please check.` 并返回失败 [C8]。

### 开销和什么时候别开

- 核对顺序为「数值误差 → 精度与排布 → 实际分派与 tiling → profiling 设备耗时与访存」；低精度模板在 UB 内做 FP32 中间转换会放大片上占用，小批下发与同步也可能掩盖融合收益 [I]。
- C++ 适配层经 `EXEC_NPU_CMD(aclnnAddRmsNormBias, ...)` 下发只标定执行入口，不提供实测 kernel 数量、带宽占用或加速比 [C6]。

### 源码位置

- **架构与数学基础**：AI Core 矩阵/向量分工与内存层级见 CANN 开发指南 [S14]；RMSNorm 均方缩放定义见原论文 [S15]；离线核验底稿见快照 [S16]。
- **Python 注册与分派（`ced6857a` / `c09d3e20`）**：`CustomOp` 构造绑定见 `custom_op.py`（来源 1），扩展门控、注册与硬件档案见 `utils.py`、`hardware_profile.py`（来源 2–3、5），`AscendRMSNorm` 与 `AscendGemmaRMSNorm` 见 `layernorm.py`（来源 4）。
- **C++ 适配、Host Tiling 与设备核（`c09d3e20`）**：三输出预分配与 `aclnnAddRmsNormBias` 下发见 `add_rms_norm_bias_torch_adpt.h`（来源 6）；常量预留、资源读取、`CalculateBlockParameters` 分核配额与 `BlockDim` 设置见 `add_rms_norm_bias_tiling.cpp`（来源 7–9）；`tiling key` 入口与 `CopyIn / Compute / CopyOutY` 片上流水见 `add_rms_norm_bias.cpp` 与 `add_rms_norm_bias.h`（来源 10–11）[C8][C11]。
- **量化与 MoE 衔接（`c09d3e20`）**：动态 W8A8 线性层见 `w8a8_dynamic.py`（来源 12），分组矩阵乘接 SwiGLU 量化见 `device_op.py`（来源 13）。
- **推导与待核边界**：10 行分 4 核与单行 `8 KiB / 16 KiB` 逻辑访存账由 Host tiling 公式与 `Qwen3-8B` 形状静态推导 [D]；两元素 `[1,3]` 算例为教学示意 [D]；实际设备的 kernel 数量、总线流量与加速幅度仍缺 NPU profiling [I]。
