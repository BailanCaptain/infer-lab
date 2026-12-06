---
id: npugraph-ex
title: 编译图融合：把相邻两步合成一个算子，再分档复用执行
type: feature
legacyAnchors:
  放到-glm-双机mtp-验证那一步用上了哪些: 视觉编码器也能编译吗？
  复杂异构实战对照glm-双机-mtp-验证中的融合与边界: 视觉编码器也能编译吗？
  捕获档编译区间与融合命中怎样分别核对: 视觉编码器也能编译吗？
summary: >-
  从中间张量的一写一读讲清编译期图融合，列出 v0.30.0 本地三类核心融合规则与各自命中条件（以 Qwen3-8B / Qwen3-30B-A3B 的 QKNorm+RoPE、残差归一化量化为例），并拆解 npugraph_ex 后端、static kernel、super kernel、编译缓存与视觉编码器编译边界。
aliases:
  - 编译期图融合
  - 图融合 pass
  - GraphFusionPassManager
  - ascend_compilation_config
  - enable_npugraph_ex
  - enable_static_kernel
  - enable_super_kernel
  - static kernel
  - super kernel
  - fuse_qknorm_rope
  - fuse_norm_quant
  - fuse_allreduce_rms
  - fuse_muls_add
  - 归一化量化融合
  - QK归一化旋转位置融合
  - 乘加融合
  - Ascend编译配置
  - additional_config.ascend_compilation_config
  - ascend_compilation_config.fuse_muls_add
  - ascend_compilation_config.fuse_norm_quant
  - ascend_compilation_config.fuse_qknorm_rope
  - compile_mm_encoder
  - 编译缓存
  - TORCH_TRACE
  - tlparse
  - FX 图融合
  - Graph Engine
  - npugraph_ex
  - TorchAir
  - EZ3002
  - EZ3003
  - BackendCompilerFailed
  - Dynamo fullgraph
chapters:
  - '16'
order: 50
sources:
  - 'vllm@ced6857a:vllm/config/compilation.py#L542-L554'
  - 'vllm@ced6857a:vllm/compilation/decorators.py#L387-L413'
  - 'vllm@ced6857a:vllm/compilation/piecewise_backend.py#L133-L154'
  - 'vllm@ced6857a:vllm/compilation/backends.py#L1031-L1100'
  - 'vllm@ced6857a:vllm/model_executor/models/qwen2_5_vl.py#L462-L475'
  - 'vllm@ced6857a:vllm/model_executor/models/qwen3_vl.py#L437-L451'
  - 'vllm@ced6857a:docs/design/debug_vllm_compile.md#L1-L361'
  - 'vllm@ced6857a:docs/design/fusions.md#L1-L418'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ascend_config.py#L112-L170'
  - 'vllm-ascend@c09d3e20:vllm_ascend/platform.py#L1310-L1354'
  - 'vllm-ascend@c09d3e20:vllm_ascend/compilation/compiler_interface.py#L45-L195'
  - 'vllm-ascend@c09d3e20:vllm_ascend/compilation/compiler_interface.py#L300-L360'
  - 'vllm-ascend@c09d3e20:vllm_ascend/compilation/graph_fusion_pass_manager.py#L51-L73'
  - 'vllm-ascend@c09d3e20:vllm_ascend/compilation/passes/base_pattern.py#L41-L66'
  - 'vllm-ascend@c09d3e20:vllm_ascend/compilation/passes/norm_quant_fusion_pass.py#L49-L91'
  - 'vllm-ascend@c09d3e20:vllm_ascend/compilation/passes/qknorm_rope_fusion_pass.py#L192-L293'
  - 'vllm-ascend@c09d3e20:vllm_ascend/compilation/passes/muls_add_pass.py#L29-L105'
  - 'vllm-ascend@c09d3e20:tests/ut/test_ascend_config.py#L590-L597'
  - >-
    https://github.com/vllm-project/vllm-ascend/blob/921ccc52c6d8c9864190b981792318a489aeadf4/docs/source/user_guide/feature_guide/graph_mode.md
  - >-
    https://github.com/meta-pytorch/tlparse/blob/98b8782b90f076f3d77a4a414316e3c8d0d127d4/README.md
  - >-
    raw:sha256-47f830dd90bb5d33379d0c67407ff01fee36bfbbcdd6d9c9b0e99f5d7a5bd3a7.md#L1-L930
verified:
  - releases/v0.30.0
evidence: C
relations:
  - to: ops-and-kernels
    kind: builds-on
    note: 先分清算子接口和真正执行的 kernel，再看融合换掉了什么
  - to: ascend-config-system
    kind: builds-on
    note: enable_npugraph_ex、static kernel 与 super kernel 三级开关统一由 ascend_compilation_config 配置与门控
  - to: graph-mode-layer
    kind: builds-on
    note: 编译改「算什么」，捕获回放改「怎么提交」，两层的先后在那页
  - to: acl-graph
    kind: builds-on
    note: 编译图融合位于 ACLGraph 分档捕获之前，且仅在 FULL / FULL_DECODE_ONLY 纯整图档位保持开启
  - to: mlp-residual-norm
    kind: builds-on
    note: 融合规则里最常命中的那一对，先理解残差加与归一化的数据依赖
contradicts: []
updated: '2026-12-02'
origin: gap
rawSources:
  - >-
    raw/sha256-47f830dd90bb5d33379d0c67407ff01fee36bfbbcdd6d9c9b0e99f5d7a5bd3a7.md
  - >-
    raw/sha256-9e54d59f6deb57e8785aab24c4142fa6daf432c67a81c0cc2fdba221f5407ea8.md
  - >-
    raw/sha256-ae08a6168aec51b2a7846665a4e0aa2bc0ff900da2edf4d27d8df7939a1a6db0.md
---

## 两步计算能不能合着做，再反复用？

默认逐算子即时执行（eager）模型时，哪怕只是算一句 `z = x * s + y`，设备也要分两趟干活：第一趟把张量 `x` 从全局显存（GM）读进计算核乘上系数 `s`，把算出的整块中间结果写回显存；第二趟紧接着再把这块中间结果从显存读回来，加上 `y` 再写出。数学运算一次没多，显存带宽和算子下发却白白多跑了一轮。

**编译图融合（Graph Fusion）在模型启动编译阶段扫描 PyTorch `FX` 计算图（用节点表示算子、用边表示输入输出依赖的程序图），把符合规则的相邻几步整段替换成一个融合算子，从而减少分步任务下发与不必要的中间张量显存往返。** 中间结果能否全程留在片上缓冲，取决于具体融合核实现、片上空间以及后续算子是否还读取该张量。这项改写既可由昇腾本地融合管理器（`GraphFusionPassManager`）按规则替换，也可在纯整图条件下交由基于 **GE（Graph Engine，昇腾图编译引擎）** 扩展接口的外部编译后端 `npugraph_ex` 执行。

完成图融合后，编译栈还可继续向下为常用输入宽度提前编出固定形状的算子二进制（**`Static Kernel`**，静态核），甚至在图捕获期合并相邻二进制内核（**`Super Kernel`**，超核）；再叠加分档静态图捕获（`ACLGraph`），把整段算子的提交次序录下来反复回放。编译期模式识别、产物构建与浮点运算次序变化后的精度验收都是前置成本，后续推理步数越多越划算。

站在昇腾编译栈全景看，本页逐层拆解的三级递进——`npugraph_ex` 图融合 → `Static Kernel` 预编译 → `Super Kernel` 二进制合并——对应下面这张立体拆解图：

```wiki-diagram
file: npugraph-plate-three-tier
```

## 为什么值得合：中间张量也要写出再读回

一个[算子](ops-and-kernels.md)最终由设备上的 kernel 执行。算完一个算子，结果落在设备显存；下一个算子再整块读出来。**融合省的是这些边界访问与下发开销，不是数学计算量本身。**

拿上面的乘加 `z = x * s + y` 算一笔示意账：设张量有 4 行、8 列（行是位置、列是特征），每个数按 16 位脑浮点（BF16）占 2 字节：

```wiki-diagram
file: npugraph-ex
```

上半是不融合的走法：中间结果整块进显存，下个算子再整块读回；下半融合后中间结果留在核内（Triton 实现只读 `x`、`y` 并直接写最终结果，不单独分配中间张量）。下面按教学示意估算逻辑数据量（非设备实测）：融合后这 128 B 有机会省掉，`x`、`y` 和最终输出仍须正常读写：

$$\text{中间张量} = 4 \times 8 \times 2\text{ B} = 64\text{ B}, \qquad \text{写出再读回} = 2 \times 64\text{ B} = 128\text{ B}$$

| 访存分项（4 行 × 8 列，BF16 每数 2 B·示意） | 计算式 | 字节数 | 说明 |
| --- | --- | --- | --- |
| 中间张量大小 | $4 \times 8 \times 2\text{ B}$ | **64 B** | 单份中间张量体积 |
| 不融合时的额外一写一读 | $2 \times 64\text{ B}$ | **128 B** | 融合后有机会省掉 |

能省多少取决于融合核内部怎么利用片上存储与流水，所以**少两个图节点不等于少两次设备任务下发，也推不出固定加速比**。代价在另一侧：编译器要多做模式识别与产物准备，且融合常改变浮点运算先后次序，精度误差须按容差单独验收。

## 怎么找出能合的一段，又怎么替换

一条融合规则（pass）由三部分组成：要找的计算子图拓扑（pattern）、找到后换上的融合实现（replacement）、以及适用条件。**匹配看的是 FX 图里的算子与依赖边，不是源码里两行写在一起。** 如果中间结果还有别的消费者，替换后的算子必须照样产出它们需要的数据。

以量化模型最常见的「残差加 + 均方根归一化（RMSNorm）接静态量化」为例：替换前两步分别输出残差和与 BF16 归一化结果，量化算子再把 BF16 读回压成 8 位整数（INT8）；替换成单算子 `npu_add_rms_norm_quant` 后，BF16 中间值留在片上直接量化，同时照常返回残差 `[4, 6]` 与整数张量 `[8, 12]`（设输入 `x = [3, 4]`、`residual = [1, 2]`、权重全 1、量化尺度 `s = 0.1`，教学示意）：

```wiki-diagram
file: npugraph-ex-fig-pass-rewrite
```

$$\text{RMS} = \sqrt{\frac{4^2 + 6^2}{2}} = \sqrt{26} \approx 5.10, \qquad q = \text{round}\!\left(\frac{[4, 6] / 5.10}{0.1}\right) = [8, 12]$$

| 阶段（归一化接量化融合前后·示意） | 数值演算 | 融合后是否仍写出到显存 |
| --- | --- | --- |
| ① 残差加 | $[3, 4] + [1, 2] = [4, 6]$ | 是（残差继续往下传） |
| ② 求 RMS | $\sqrt{(4^2 + 6^2) / 2} = \sqrt{26} \approx 5.10$ | 算子内部中间标量 |
| ③ BF16 归一化输出 | $[4, 6] / 5.10 \approx [0.78, 1.18]$ | **否（融合后省去这趟写出再读回）** |
| ④ 静态量化输出 | $\text{round}([0.78, 1.18] / 0.1) = [8, 12]$ | 是（送往下一层整数矩阵乘） |

注意：**配置打开、候选已注册、某一层真的匹配上，是三件事。** 在 `v0.30.0` 的 `GraphFusionPassManager` 中，本地融合管理器默认登记 **三类核心规则**（开关默认均为 `True`，且额外受硬件能力门控；自 `v0.32.0rc` 起序列并行场景又新增 `MatmulReduceScatterFusionPass`，详见页末版本差异）：

| 规则（`v0.30.0` 本地核心三类） | 合的是相邻哪两步 | 额外条件与硬件门控 |
| --- | --- | --- |
| 归一化接量化（`fuse_norm_quant`） | 残差加 + RMSNorm，紧跟静态或动态量化 | 需 `GRAPH_NORM_QUANT_FUSION`（非 310P）；精度 BF16/FP16；排除指定 **W4A4**（权重与激活均 4 位量化）动态权重；静态候选另需自编译扩展 |
| Q/K 归一化接 RoPE（`fuse_qknorm_rope`） | Q、K 向量各自归一化后紧跟旋转位置编码（RoPE） | 精度 BF16 且发现标准 `Attention` 层；标准模式要求首层头长 `128`；Gemma 式 QKVNormRoPE 放开 `128` 限制，另需 Triton、硬件能力与单 token 进片上缓冲 UB |
| 乘系数接相加（`fuse_muls_add`） | 整块乘一个标量常数，紧跟逐位置相加 | 需 `GRAPH_MULS_ADD_FUSION`（FP16/BF16/FP32 且非 310P）；只登记模型指定的路由缩放常数 `routed_scaling_factor`（缺省 `1.0`） |

归一化里的防除零常数 $\varepsilon$ 只登记了 `1e-5` 与 `1e-6` 两档候选。拿 `v0.30.0` 标准模型对照，就能看清匹配逻辑：

- **`Qwen3-8B` 与 `Qwen3-30B-A3B` 的 Q/K 归一化接 RoPE**：两者均为 BF16、标准上游 `Attention` 层，且 `head_dim = 128`、`rms_norm_eps = 1e-6`，每层先对 Q、K 做逐头 RMSNorm 再加 RoPE，逐项满足第二条规则门槛。
- **W8A8 量化下的残差加 + RMSNorm 接量化**：标准 `Qwen3` 解码层走带 `residual` 的 `Add + RMSNorm`（`eps = 1e-6`），开 A2/A3 动态 W8A8 时紧接量化算子，直接落入第一条规则候选（动态量化按本批输入现算缩放系数，不套用上例固定 `0.1`）。

乘加同样严格校验常数：模型路由缩放为 2 时只登记乘 2 再加，图里出现乘 3 不会顺带命中。**开关只允许编译器尝试匹配，不会擅自篡改模型计算定义。**

## 两条编译路径：规则只注册一次，应用的人不一样

每条融合规则在构造时只注册一次，但同时登记到两处：PyTorch 的 pattern matcher（计算图模式匹配器）与外部后端 `npugraph_ex` 的替换接口。**后续无论走本地路径还是外部后端，消费的都是同一批规则定义。**

配置类 `AscendCompilationConfig` 虽然把 `enable_npugraph_ex` 默认设为 `True`，实际生效却与图模式强绑定：在 `v0.30.0` 默认的 `FULL_AND_PIECEWISE` 下，平台 `_setup_compile_backend` 会把 `enable_npugraph_ex`、静态核与超核一并静默刷回 `False`，切回分段编译与本地融合 `fusion_pass_compile`（经 **AOTAutograd**［PyTorch 提前追踪前向计算图的组件］拿到 FX 图后由 `GraphFusionPassManager` 顺序改写）。只有显式选定纯整图模式（`FULL_DECODE_ONLY` 或 `FULL`）且硬件支持时，编译才保持开启外部后端 `npugraph_ex_compile`（若缺包抛出 `ImportError` 则退回 **TorchAir** 兼容分支）。**因此关掉 `enable_npugraph_ex` 不是关掉融合，而是切回本地改图路径。**

外部后端除消费这批本地规则外，还带有本仓库看不见的闭源改写，因此不能把本地三类规则当成优化总数，也不应仅靠缺少本地命中日志就断定外部后端未做改写。三层机制的分工如下：

| 机制 | 改的是哪一层 | 生效要什么 |
| --- | --- | --- |
| 图融合 | 把一段相邻运算换成融合实现 | 规则与 FX 计算图拓扑真正匹配上 |
| `static kernel` | 为选定宽度提前编译固定形状算子二进制 | 外部后端开着、显式打开、宽度落在闭区间内 |
| [ACL Graph](acl-graph.md) 捕获回放 | 复用一整段任务的提交次序与固定地址 | 本轮宽度与描述符命中已录档位 |

融合先发生，捕获再把改写后的算子序列录下来；某一轮未触发图回放只说明没走录好的快车道，不代表编译期融合失效。下面这张门控图把硬件能力、纯整图档位、双路消费与 `static kernel` 宽度筛选收在同一视图：

```wiki-diagram
file: npugraph-ex-fig-three-tier-fusion
```

## static kernel 与 super kernel：为选定形状提前编译

**`static kernel`（静态核）为固定形状提前编好算子二进制，把运行期准备挪到启动阶段；`super kernel`（超核）则在 ACL 图捕获期把相邻已静态编译的子核二进制进一步合成大核并按依赖插同步。** 三级开关受 `enable_super_kernel -> enable_static_kernel -> enable_npugraph_ex` 依赖链与两道门控约束：

- **支持 `NPUGRAPH_EX` 的硬件（A2 / A3 / A5）**：若显式传 `enable_static_kernel` 而省略 `enable_super_kernel`，前置校验让后者自动跟随前者；违反依赖链（如单开 `static` 关 `npugraph_ex`，或单开 `super` 关 `static`）会在 Pydantic `@model_validator` 内触发外层 `pydantic_core.ValidationError`（`ValueError` 族，`type=assertion_error`）。
- **不支持 `NPUGRAPH_EX` 的硬件（310P）**：硬件能力检查先于依赖断言执行，打印告警后把三者**静默刷回 `False`**，不抛校验异常。
- **非纯整图档位静默刷回 `False`**：即使硬件支持且配置合法，只要最终 `cudagraph_mode` 不是 `FULL_DECODE_ONLY` 或 `FULL`，平台 `_setup_compile_backend` 也会将三者**静默刷回 `False`**。

三者保留开启后，编译接口从捕获宽度表中筛出落入闭区间 $[1 + k_{\text{draft}},\; N_{\text{seq}} \times (1 + k_{\text{draft}})]$ 的宽度送去静态编译，绝不凭空补造表外宽度。以捕获表 `{2, 4, 8, 16, 32}`、最大并发 $N = 4$、投机草稿数 $k = 1$ 为例（示意配置）：

$$L_{\text{step}} = 1 + 1 = 2, \qquad U_{\text{static}} = 4 \times 2 = 8, \qquad S_{\text{static}} = \{x \in \{2,4,8,16,32\} \mid 2 \le x \le 8\} = \{2, 4, 8\}$$

| 筛选参数（`static kernel` 宽度区间·示意） | 计算式 | 结果 |
| --- | --- | --- |
| 每条请求一步占的位置（下界） | $1 + 1$ | **2** |
| 最大并发对应位置数（上界） | $4 \times 2$ | **8** |
| 送去静态编译的宽度 | 捕获表中满足 $2 \le x \le 8$ 的项 | **`2, 4, 8`** |

若草稿数改为 `k = 3`，闭区间变为 `[4, 16]`，筛出 `{4, 8, 16}`；筛选只看送验步长，与实际接受草稿数无关。档位越多启动编译与落盘开销越高，多机下还需按节点分组协调编译与产物分发；同时该路径刻意关闭原地改写以防算子回退 CPU 拷贝。

## 编译过一次，下一次启动能直接用吗？

**编译缓存存的是可重加载的编译产物，不是请求输出或 KV cache。** 冷启动追踪、改写、编译并落盘；后续启动只要缓存键匹配即直接复用（仍须加载权重、建缓冲与录图，并非瞬间启动）。默认缓存键涵盖环境、`torch_npu` 版本、配置哈希与追踪源文件，按执行 rank、DP rank 与组件前缀分目录；若图中含 Triton kernel，则自动跳过编译缓存避免跨进程加载断言失败（CANN 运行时环境变量与容器层协同见[昇腾算子下发流水与运行时调优](ascend-runtime-and-tuning.md)）。

| 看到的记录 | 它能解释什么 | 下一步看哪里 |
| --- | --- | --- |
| 计算图与变换后程序 | 追踪到了哪些操作、图中断与形状约束 | `TORCH_TRACE` 目录 + `tlparse` 解析 HTML |
| 缓存键与加载记录 | 复用旧产物还是触发重编译 | 缓存目录、编译器名与 `VLLM_DISABLE_COMPILE_CACHE=1` 对照 |
| 编译或融合成功日志 | 产物已成或本地规则匹配次数 | 同输入数值验收与实际执行记录 |
| 设备运行记录 | 真实核函数耗时与融合覆盖 | [性能分析](inference-performance-analysis.md)查 `op_statistic.csv` / `kernel_details.csv` |

下面这张对照图把视觉编码器末段区间放宽、v0.30.0 本地三类核心融合规则门槛与编译取证入口收在一起：

```wiki-diagram
file: npugraph-ex-fig-cache-vision
```

## 视觉编码器也能编译吗？

**视觉编码器编译（`compile_mm_encoder`）改写图片编码程序，视觉图捕获（`cudagraph_mm_encoder`）录下可复用提交次序**（装箱机制见[视觉图捕获](acl-graph.md#图片先过视觉编码器这一步也能录成图吗)；两者仍对当前媒体执行计算，直接跳过计算的机制见[多模态视觉编码与特征缓存](multimodal-encoder-cache.md)）。模型须给视觉块接上 `@support_torch_compile` 门控（如 `Qwen2.5-VL` 与 `Qwen3-VL` 的 `VisionBlock`），共享编译配置并用组件类名隔离缓存。

由于视觉编码器输出位置数不受语言主干的 `max_num_batched_tokens` 调度预算限制，上游在视觉编译时将**最后一段编译区间的上界放宽至 $2^{31} - 1 = 2{,}147{,}483{,}647$**（保留前段与末段起点，且不预分配显存）：

$$\text{原区间 } [1, 4],\;[5, 8] \;\longrightarrow\; \text{视觉编译区间 } [1, 4],\;[5, 2^{31} - 1]$$

| 阶段（视觉组件放宽末段区间·示意） | 区间设定 / 输入 | 命中结果 |
| --- | --- | --- |
| 原语言编译区间 | $[1, 4]$、$[5, 8]$ | 上界止于 `8` |
| 放宽后的视觉编译区间 | $[1, 4]$、$[5, 2{,}147{,}483{,}647]$ | 保留 `[1, 4]` 与起点 `5`，仅放宽末段上界 |
| 本次输入 10 个视觉位置 | $10 \in [5, 2{,}147{,}483{,}647]$ | **命中第二个编译区间** |

面对异构多分支模型（如双机 16 卡 `GLM-5.3-Flash` 的 `FULL_DECODE_ONLY` + A2 W8A8 配置），核对图优化须把「静态档位是否覆盖」「融合规则拓扑与门槛是否命中」「运行期是否触发图回放」拆成三次独立检查，该模型的四条规则盘点与 `4–128` 静态档位实录已归档至[GLM 昇腾运行时分册](glm-5-3-flash-ascend-runtime.md#持久缓冲刷新aclgraph-分档捕获与-npugraph_ex-图融合)。

## 常见误解

- **「关掉 `enable_npugraph_ex` 就没融合。」** 关掉只切回本地 `fusion_pass_compile` 改图；只有 `--enforce-eager` 或图模式 `NONE` 才连编译一起关。
- **「配置默认开就说明线上一定生效。」** `enable_npugraph_ex` 默认 `True`，但在 `v0.30.0` 默认的 `FULL_AND_PIECEWISE` 下会被平台静默刷回 `False`；规则开启、候选注册与图中命中也是三件事。
- **「少两个图节点就少两次设备下发。」** 须看融合核的真实访存、权重排布与 profiling 耗时。
- **「融合等于图捕获回放。」** 融合改「算什么」，捕获回放改「怎么提交」，两者先后协作、互不替代。
- **「开了 `static kernel` 整张图就全是静态核。」** 仅对闭区间内的捕获宽度提前编译，且不兼容算子会截断 `super kernel` 融合范围。
- **「融合不改变数值。」** 融合会改变浮点加法与舍入次序，上线前必须按容差做精度验收。

## 生产边界与防坑速查表

| 症状 / 高频踩坑 | 真实根因与边界条件（`v0.30.0` 主基线） | 排查顺序与处置方式 |
| --- | --- | --- |
| **配了 `enable_static_kernel: true` 却毫无静态编译效果** | 默认 `O2` 落到 `FULL_AND_PIECEWISE`，平台 `_setup_compile_backend` 会将 `npugraph_ex` / `static` / `super` 全部静默刷回 `False` | 显式切到纯整图模式（`FULL_DECODE_ONLY` 或 `FULL`），并在 `op_statistic.csv` 核对 `static_kernel` 条目 |
| **单开 `static` 关 `npugraph_ex`，或单开 `super` 关 `static` 启动报错** | A2/A3/A5 在 Pydantic `@model_validator` 触发 `pydantic_core.ValidationError`（`ValueError` 族，`type=assertion_error`）；310P 则先静默刷 `False` | 严格遵循 `super <= static <= npugraph_ex` 依赖链；注意传 `static` 省 `super` 时后者会自动跟随 |
| **把 `fuse_*` 键写到 `additional_config` 顶层或拼错键名启动报错** | `v0.30.0` `AscendCompilationConfig` 启用 Pydantic `extra="forbid"`，拒绝未知键与 `null` 布尔值 | 全部放进 `additional_config.ascend_compilation_config` 对象内，布尔值写标准 JSON `true` / `false` |
| **开启 `static kernel` + 外部 DP 负载均衡报拓扑整除 `RuntimeError`** | 未设 `LOCAL_WORLD_SIZE` 且开 `data_parallel_external_lb` 时，`_initialize_static_kernel_runtime` 要求完整 DP worker world 且总卡数被节点数整除 | 显式设置 `LOCAL_WORLD_SIZE` 或核对完整 DP 拓扑与每节点卡数整除关系 |
| **编译阶段报 `BackendCompilerFailed`、`EZ3002`/`EZ3003` 或 `tiling failed`** | 属于图编译、GE 算子/核选择或 Host tiling 失败（区别于执行期 `507015` 硬件访存异常） | 用 `--enforce-eager` 做对照隔离，再核对 CANN / **OPP**（CANN 算子包）版本配套并用 `TORCH_TRACE` + `tlparse` 查 **Dynamo**（PyTorch 字节码图捕获前端）图中断 |
| **改了代码或配置却复用了旧编译产物导致排查混乱** | 默认编译缓存复用磁盘产物；含 Triton kernel 时则会自动跳过缓存 | 排障时加 `VLLM_DISABLE_COMPILE_CACHE=1` 禁用 vLLM 层编译缓存并分别记录冷/热启动 |

## 对照源码

### 怎么开

- **JSON 配置与单条关闭**：`ascend_compilation_config` 是 `--additional-config` 内的强类型 JSON 对象（省略等效 `{}`），三类本地融合开关 `fuse_norm_quant` / `fuse_qknorm_rope` / `fuse_muls_add` 均默认 `true`（区别于上游 `compilation_config.pass_config` 同名字段）[C9][S8]。排查单条规则时可单独置 `false`：
  ```bash
  --additional-config '{"ascend_compilation_config":{"fuse_norm_quant":false}}'
  ```
- **三级加速与取证入口**：开启完整三级加速时，配合纯整图档位传入 `{"ascend_compilation_config":{"enable_npugraph_ex":true,"enable_static_kernel":true,"enable_super_kernel":true}}`；在 `op_statistic.csv` 核对 `static_kernel`，在 `kernel_details.csv` 核对 `super kernel` 合并覆盖 [S19]。视觉编译经 `--compilation-config '{"compile_mm_encoder":true}'` 开启 [C1]；图中断取证配合 `TORCH_TRACE=<目录>`、`VLLM_LOGGING_LEVEL=DEBUG` 与 `tlparse <目录> -o <输出> --latest` [S7][S20]。

### 会报什么错

- **Pydantic 校验与依赖链**：传入未知子键、`null` 或违反 `super <= static <= npugraph_ex` 依赖在 A2/A3/A5 上抛 `pydantic_core.ValidationError`（310P 先由硬件检查静默置假）[C9][C18]。
- **静态核拓扑与编译后端错误**：缺 `LOCAL_WORLD_SIZE` 且开外部 DP 负载均衡时，`_initialize_static_kernel_runtime` 校验 DP world 与节点整除关系失败抛 `RuntimeError` [C11]；缺少 `npugraph_ex` 包触发 `ImportError` 时自动退回 TorchAir；遇 Python 控制流图中断抛 Dynamo `Unsupported`，GE 选核或 tiling 失败报 `BackendCompilerFailed`（`EZ3002` / `EZ3003` / `EZ9999`）[S7]。

### 开销和什么时候别开

- **编译与数值权衡**：`static kernel` 会增加按宽度编译与跨节点安装耗时；该路径主动关闭原地改写以防算子回退 CPU 拷贝；融合会改变浮点次序，必须按容差验收数值 [I]。排查故障时先区分 `--enforce-eager`（同时关编译与图）与单关 `enable_npugraph_ex`（切回本地 pass 改图）[D]。

### 源码位置

- **上游视觉编译、缓存与设计母文（`vllm@ced6857a`）**：`compile_mm_encoder` 与 `@support_torch_compile` 见 `compilation.py`、`decorators.py`（来源 1–2），视觉末段放宽至 `2^31 - 1` 见 `piecewise_backend.py` [C3]，编译缓存与 `make_compiler` 见 `backends.py`（来源 4），`Qwen2.5-VL` / `Qwen3-VL` 视觉门控见来源 5–6，调试与融合母文见来源 7–8。
- **昇腾三级配置、编译接口与融合 pass（`vllm-ascend@c09d3e20`）**：`AscendCompilationConfig` 与单测见 `ascend_config.py`、`test_ascend_config.py`（来源 9、18），纯整图门控见 `platform.py` [C10]，双路径选路、静态核筛选与缓存哈希见 `compiler_interface.py`（来源 11–12），三类核心 pass 与双路注册见 `graph_fusion_pass_manager.py` [C13]、`base_pattern.py`、`norm_quant_fusion_pass.py`、`qknorm_rope_fusion_pass.py`、`muls_add_pass.py`（来源 13–17），官方指南与离线底稿见来源 19–21 [S21]。
- **推导与待核边界**：`128 B` 乘加访存、`[4, 6] → [8, 12]` 归一化量化、`{2, 4, 8}` 静态核筛选与 `[5, 2^31 - 1]` 视觉区间均为源码规则与教学示意推导 [D]；实际模型融合命中次数、外部 `npugraph_ex` 闭源改写与静态/超核实测加速比均须以同负载启动日志与设备 profiling 核定 [I]。
