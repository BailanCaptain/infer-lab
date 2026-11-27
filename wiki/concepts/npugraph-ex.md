---
id: npugraph-ex
title: 编译图融合：把相邻两步合成一个算子，再分档复用执行
type: feature
legacyAnchors:
  放到-glm-双机mtp-验证那一步用上了哪些: 捕获档、编译区间与融合命中怎样分别核对
  复杂异构实战对照glm-双机-mtp-验证中的融合与边界: 捕获档、编译区间与融合命中怎样分别核对
summary: >-
  从中间张量的一写一读讲清编译期算子融合。以 v0.30.0 三类核心本地融合规则（归一化接量化、Q/K 归一化接旋转位置编码、乘系数接相加）对照
  Qwen3-8B / Qwen3-30B-A3B 候选条件与历史异构部署边界，并区分 npugraph_ex 后端、static kernel、编译缓存与分档捕获的职责。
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
  - torchair
  - TorchAir
  - EZ3002
  - EZ3003
  - BackendCompilerFailed
  - Dynamo fullgraph
chapters:
  - '16'
order: 50
sources:
  - 'vllm-ascend@db701c1f:vllm_ascend/compilation/compiler_interface.py#L278-L301'
  - 'vllm-ascend@db701c1f:vllm_ascend/compilation/passes/base_pattern.py#L41-L63'
  - >-
    vllm-ascend@db701c1f:vllm_ascend/compilation/graph_fusion_pass_manager.py#L36-L79
  - >-
    vllm-ascend@db701c1f:vllm_ascend/compilation/passes/qknorm_rope_fusion_pass.py#L192-L230
  - 'vllm-ascend@db701c1f:vllm_ascend/compilation/compiler_interface.py#L71-L146'
  - 'vllm-ascend@db701c1f:vllm_ascend/compilation/compiler_interface.py#L149-L223'
  - 'vllm-ascend@db701c1f:vllm_ascend/ascend_config.py#L586-L641'
  - 'vllm-ascend@db701c1f:vllm_ascend/platform.py#L589-L645'
  - >-
    vllm-ascend@db701c1f:vllm_ascend/compilation/passes/norm_quant_fusion_pass.py#L49-L91
  - >-
    vllm-ascend@db701c1f:vllm_ascend/compilation/passes/muls_add_pass.py#L29-L105
  - >-
    vllm-ascend@db701c1f:vllm_ascend/compilation/passes/allreduce_rmsnorm_fusion_pass.py#L32-L159
  - 'vllm-ascend@db701c1f:vllm_ascend/ascend_config.py#L470-L496'
  - 'vllm-ascend@db701c1f:vllm_ascend/platform.py#L158-L173'
  - 'vllm@0fc695fc:vllm/compilation/backends.py#L940-L966'
  - >-
    vllm@0fc695fc:vllm/model_executor/layers/attention/mla_attention.py#L320-L324
  - 'vllm-ascend@db701c1f:vllm_ascend/models/glm5_next.py#L2078-L2092'
  - 'vllm-ascend@db701c1f:vllm_ascend/ops/layernorm.py#L28-L88'
  - 'vllm-ascend@2c59ff10:vllm_ascend/ascend_config.py#L607-L659'
  - 'vllm-ascend@2ed6cbba:vllm_ascend/ascend_config.py#L599-L661'
  - 'vllm-ascend@baa023ad:vllm_ascend/ascend_config.py#L103-L160'
  - >-
    vllm-ascend@baa023ad:vllm_ascend/compilation/graph_fusion_pass_manager.py#L50-L73
  - >-
    https://github.com/vllm-project/vllm-ascend/blob/db701c1f/docs/source/user_guide/feature_guide/graph_mode.md
  - >-
    https://github.com/vllm-project/vllm-ascend/blob/0576b6471c7a35707920a665352391d33c77451c/docs/source/tutorials/models/GLM5.3-Flash.md
  - >-
    raw:sha256-47f830dd90bb5d33379d0c67407ff01fee36bfbbcdd6d9c9b0e99f5d7a5bd3a7.md#L1-L930
  - >-
    vllm-ascend@db701c1f:vllm_ascend/compilation/passes/allreduce_rmsnorm_fusion_pass.py#L28-L29
  - 'vllm-ascend@db701c1f:vllm_ascend/ascend_config.py#L27-L43'
  - >-
    vllm-ascend@db701c1f:vllm_ascend/compilation/passes/norm_quant_fusion_pass.py#L657-L738
  - >-
    vllm-ascend@2c59ff10:vllm_ascend/compilation/graph_fusion_pass_manager.py#L49-L79
  - >-
    vllm-ascend@2ed6cbba:vllm_ascend/compilation/graph_fusion_pass_manager.py#L49-L74
  - 'vllm-ascend@baa023ad:vllm_ascend/config_utils.py#L28-L50'
  - >-
    vllm-ascend@baa023ad:vllm_ascend/compilation/passes/norm_quant_fusion_pass.py#L365-L393
  - 'vllm@0fc695fc:vllm/config/compilation.py#L106-L122'
  - 'vllm@568afb3a:vllm/config/compilation.py#L106-L122'
  - 'vllm@84030bbe:vllm/config/compilation.py#L106-L122'
  - 'vllm@0fc695fc:vllm/entrypoints/llm.py#L305-L344'
  - 'vllm@568afb3a:vllm/entrypoints/llm.py#L294-L333'
  - 'vllm@84030bbe:vllm/entrypoints/llm.py#L298-L338'
  - >-
    raw:sha256-9e54d59f6deb57e8785aab24c4142fa6daf432c67a81c0cc2fdba221f5407ea8.md#L1-L1351
  - 'vllm-ascend@7d825229:vllm_ascend/ascend_config.py#L114-L171'
  - >-
    vllm-ascend@7d825229:vllm_ascend/compilation/graph_fusion_pass_manager.py#L51-L73
  - 'vllm-ascend@7d825229:vllm_ascend/platform.py#L1302-L1343'
  - >-
    vllm-ascend@7d825229:vllm_ascend/compilation/passes/qknorm_rope_fusion_pass.py#L192-L293
  - >-
    vllm-ascend@7d825229:vllm_ascend/compilation/passes/qknorm_rope_fusion_pass.py#L333-L378
  - >-
    https://github.com/vllm-project/vllm-ascend/blob/921ccc52c6d8c9864190b981792318a489aeadf4/docs/source/user_guide/feature_guide/graph_mode.md
  - 'vllm-ascend@db701c1f:vllm_ascend/compilation/compiler_interface.py#L39-L68'
  - 'vllm@0fc695fc:vllm/compilation/backends.py#L845-L849'
  - 'vllm-ascend@db701c1f:vllm_ascend/ops/triton/muls_add.py#L8-L57'
  - 'vllm-ascend@db701c1f:vllm_ascend/ops/register_custom_ops.py#L303-L309'
  - 'vllm-ascend@db701c1f:vllm_ascend/models/glm5_next.py#L2189-L2241'
  - 'vllm@0fc695fc:vllm/engine/arg_utils.py#L2235-L2257'
  - 'vllm@568afb3a:vllm/engine/arg_utils.py#L2387-L2401'
  - 'vllm@84030bbe:vllm/engine/arg_utils.py#L2644-L2658'
  - 'vllm-ascend@baa023ad:tests/ut/test_ascend_config.py#L937-L956'
  - 'vllm@0fc695fc:vllm/config/compilation.py#L527-L539'
  - 'vllm@568afb3a:vllm/config/compilation.py#L535-L547'
  - 'vllm@ced6857a:vllm/config/compilation.py#L542-L554'
  - 'vllm@84030bbe:vllm/config/compilation.py#L535-L547'
  - 'vllm@0fc695fc:vllm/compilation/decorators.py#L385-L411'
  - 'vllm@568afb3a:vllm/compilation/decorators.py#L385-L411'
  - 'vllm@ced6857a:vllm/compilation/decorators.py#L387-L413'
  - 'vllm@84030bbe:vllm/compilation/decorators.py#L387-L413'
  - 'vllm@0fc695fc:vllm/compilation/piecewise_backend.py#L133-L154'
  - 'vllm@568afb3a:vllm/compilation/piecewise_backend.py#L133-L154'
  - 'vllm@ced6857a:vllm/compilation/piecewise_backend.py#L133-L154'
  - 'vllm@84030bbe:vllm/compilation/piecewise_backend.py#L133-L154'
  - 'vllm@0fc695fc:vllm/model_executor/models/qwen2_5_vl.py#L460-L473'
  - 'vllm@568afb3a:vllm/model_executor/models/qwen2_5_vl.py#L458-L471'
  - 'vllm@ced6857a:vllm/model_executor/models/qwen2_5_vl.py#L462-L475'
  - 'vllm@84030bbe:vllm/model_executor/models/qwen2_5_vl.py#L461-L474'
  - 'vllm@0fc695fc:vllm/model_executor/models/qwen3_vl.py#L411-L416'
  - 'vllm@568afb3a:vllm/model_executor/models/qwen3_vl.py#L410-L415'
  - 'vllm@ced6857a:vllm/model_executor/models/qwen3_vl.py#L437-L451'
  - 'vllm@84030bbe:vllm/model_executor/models/qwen3_vl.py#L437-L451'
  - 'vllm@0fc695fc:vllm/config/compilation.py#L1034-L1081'
  - 'vllm@0fc695fc:vllm/compilation/backends.py#L96-L120'
  - 'vllm@0fc695fc:vllm/compilation/backends.py#L1026-L1095'
  - 'vllm@568afb3a:vllm/compilation/backends.py#L1031-L1100'
  - 'vllm@ced6857a:vllm/compilation/backends.py#L1031-L1100'
  - 'vllm@84030bbe:vllm/compilation/backends.py#L1031-L1100'
  - 'vllm@0fc695fc:vllm/compilation/compiler_interface.py#L193-L209'
  - 'vllm-ascend@db701c1f:vllm_ascend/compilation/compiler_interface.py#L236-L258'
  - 'vllm-ascend@db701c1f:vllm_ascend/compilation/compiler_interface.py#L303-L368'
  - 'vllm-ascend@2ed6cbba:vllm_ascend/platform.py#L549-L556'
  - 'vllm-ascend@baa023ad:vllm_ascend/platform.py#L1188-L1195'
  - 'vllm@0fc695fc:docs/design/debug_vllm_compile.md#L1-L361'
  - 'vllm@0fc695fc:docs/design/torch_compile.md#L1-L261'
  - 'vllm@0fc695fc:docs/design/torch_compile_multimodal.md#L1-L107'
  - 'vllm@0fc695fc:docs/design/fusions.md#L1-L397'
  - https://github.com/meta-pytorch/tlparse/blob/98b8782b90f076f3d77a4a414316e3c8d0d127d4/README.md
  - 'vllm@0fc695fc:vllm/compilation/decorators.py#L506-L515'
  - 'vllm-ascend@db701c1f:vllm_ascend/platform.py#L176-L181'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ascend_config.py#L112-L170'
  - 'vllm-ascend@c09d3e20:vllm_ascend/platform.py#L1310-L1354'
  - 'vllm-ascend@c09d3e20:vllm_ascend/compilation/graph_fusion_pass_manager.py#L51-L73'
  - 'vllm-ascend@8d6180e2:vllm_ascend/ascend_config.py#L119-L177'
  - 'vllm-ascend@8d6180e2:vllm_ascend/platform.py#L1515-L1559'
  - 'vllm-ascend@8d6180e2:vllm_ascend/compilation/graph_fusion_pass_manager.py#L52-L79'
  - 'vllm-ascend@c09d3e20:vllm_ascend/compilation/compiler_interface.py#L19-L31'
  - 'vllm-ascend@c09d3e20:vllm_ascend/compilation/compiler_interface.py#L72-L288'
  - 'vllm-ascend@8d6180e2:vllm_ascend/compilation/compiler_interface.py#L19-L89'
  - 'vllm-ascend@c09d3e20:vllm_ascend/compilation/passes/base_pattern.py#L41-L66'
  - 'vllm-ascend@c09d3e20:vllm_ascend/compilation/passes/qknorm_rope_fusion_pass.py#L303-L340'
  - 'vllm@ced6857a:vllm/model_executor/models/qwen3.py#L150-L167'
  - 'vllm@ba15685a:vllm/model_executor/models/qwen3_vl.py#L447-L458'
  - 'vllm-ascend@2c59ff10:vllm_ascend/xlite/xlite_worker.py#L22-L30'
verified:
  - releases/v0.23.0
  - releases/v0.26.0rc
  - releases/v0.30.0
  - main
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
updated: '2026-11-26'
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

假如乘和加作为两个独立算子顺序执行，哪怕只是算一句简单的 `z = x * s + y`，设备也要分两趟干活。第一趟把张量 `x`（多维数组）从设备显存读进计算核乘上系数 `s`，再把整块中间结果写回显存；第二趟紧接着又把刚写进去的中间结果读回来，加上 `y` 后写出。数学运算一次没多，显存带宽和算子下发却白白多跑了一轮。

**编译图融合（Graph Fusion）就是在模型启动编译阶段扫描 PyTorch `FX` 计算图（以节点记录算子、以边记录输入输出依赖的程序图），把符合规则的相邻几步替换成一个融合算子。** 这样既减少分步任务下发，也有机会省掉中间张量的显存往返（中间结果能否全程留在核内片上缓冲，仍取决于具体融合实现、片上空间以及后续算子是否还要消费它）。

在昇腾上，配置类里外部编译后端开关 `enable_npugraph_ex` 声明默认为 `True`（基于 **GE，Graph Engine 昇腾图编译引擎**扩展接口）。但它是否真在运行期保持开启，还要看最终图捕获档位：纯整图模式（如 `FULL_DECODE_ONLY`）保留外部后端；默认含分段图的混合模式（如 `FULL_AND_PIECEWISE`）则会把外部后端静默关回 `False`，改由仓库内的本地融合规则管理器完成替换。

完成图融合改写后，引擎还可以视配置继续往下走两步：一是为选定输入宽度提前把算子编译成固定形状程序（`Static Kernel`）乃至合并相邻二进制大核（`Super Kernel`）；二是配合分档图捕获（[ACL Graph](acl-graph.md)）把整串任务的提交次序录下来反复回放（多请求进入前向那一站 B4 的图档位宽度补齐见[进入前向之前的图尺寸补齐](concurrent-requests.md#进入第-4-站之前宽度先按自己补再按对面补)）。编译期匹配、产物生成与浮点次序微调后的精度验收都是前置成本，后续执行的步数越多越划算。

站在昇腾编译栈全景看，本页逐层拆解的三级递进——`npugraph_ex` 算子图融合 → `Static Kernel` 选定形状预编译 → `Super Kernel` 二进制大核合并——在执行层级与门控关系上对应下面这张立体拆解图：

```wiki-diagram
file: npugraph-plate-three-tier
```

## 为什么值得合：中间张量也要写出再读回

一个[算子](ops-and-kernels.md)最终要由设备上的 kernel 执行。算完一个算子，结果落在设备显存里；下一个算子再把它整块读出来。数学运算一次都没省，多出来的是这趟存取，以及把多个任务分别交给设备的开销。**融合省的是这些边界成本，不是计算量本身。**

拿上面那段乘加来算一笔。设这块张量有 4 行、8 列——行是本轮要处理的位置，列是每个位置的一排特征——每个数按 BF16 占 2 字节。

```wiki-diagram
file: npugraph-ex
```

上半是不融合的走法：中间结果整块进设备显存，下一个算子再整块读回来。下半是融合后的走法，这块中间结果不出算子。下面按教学示意数估算（非设备实测）：融合后这 128 B 有机会省掉，$x$、$y$ 和最终结果该读该写的仍要读写：

$$\text{中间张量} = 4 \times 8 \times 2\text{ B} = 64\text{ B}, \qquad \text{写出再读回} = 2 \times 64\text{ B} = 128\text{ B}$$

| 访存分项（4 行 × 8 列，BF16 每数 2 B·示意） | 计算式 | 字节数 | 说明 |
| --- | --- | --- | --- |
| 中间张量大小 | $4 \times 8 \times 2\text{ B}$ | **64 B** | 单份中间张量体积 |
| 不融合时的额外一写一读 | $2 \times 64\text{ B}$ | **128 B** | 融合后有机会省掉 |

能省到什么程度，要看融合实现自己怎么用近端存储、怎么组织内部流水，所以**少两个图节点不等于少两次任务下发，也推不出一个固定加速比**。代价在另一侧：编译器得先认出这一段、准备好实现，还要验证数值——融合通常会改变浮点运算的先后次序，误差是否仍在允许范围内要单独确认。

## 怎么找出能合的一段，又怎么替换

一条融合规则由三部分组成：要找的计算结构（pattern）、找到之后换上的实现（replacement）、以及适用条件。**匹配看的是图里的算子和依赖关系，不是源码里两行挨着写。** 如果中间结果还有别的消费者，替换必须把它们要的数据照样留下。

最容易在量化模型里出现的是「归一化接量化」这一类。先取其中静态量化的候选：图里先是一个支持偏置输入的「残差加 + RMSNorm」算子，紧跟着一个把结果按系数压成 8 位整数的量化算子，这两步被换成一个同时做完的算子。它一次给出两样东西：量化后的整数张量，和要继续往下传的残差。

下面拿一个位置上的两个数走一遍，暂不加偏置，设 RMSNorm 权重全为 1、量化系数 $s = 0.1$（$s$ 的求法见[量化](quantization.md#一个数怎样压下去再还原回来)）。下图对比改写前后的数据流：融合省掉的是第 3 步 BF16 中间结果的写出与读回，而 `[4, 6]` 残差与 `[8, 12]` 整数张量仍须写出：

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

归一化（RMSNorm，按均方根缩放向量幅度）本身怎么算见 [MLP、残差与归一化](mlp-residual-norm.md)。注意上面只是「这条规则在找什么」，图里真的出现同样的算子和连线才算命中——**配置开关打开、候选模式已注册、某一层计算图真正匹配替换，是三件逐级递进的事**。在 `v0.30.0` 标准主基线下，本地管理器 `GraphFusionPassManager` 默认开启三类核心规则：

| 规则（`v0.30.0` 本地管理器） | 合的是相邻哪两步 | 登记与命中前提 |
|---|---|---|
| 归一化接量化（`fuse_norm_quant`） | 残差加（把上一步输入原样加回）+ RMSNorm，紧跟静态或动态量化 | 硬件具备 `GRAPH_NORM_QUANT_FUSION`（非 310P）；模型精度 BF16/FP16；排除含指定 W4A4 动态权重的模型；静态与带偏置候选另需自定义算子开启 |
| Q/K 归一化接旋转位置编码（`fuse_qknorm_rope`） | 查询（Q）、键（K）向量先做逐头归一化，紧跟施加旋转位置编码（RoPE） | 基础 Q/K 候选要求 BF16、能发现上游 `Attention` 层且首层 `head_dim == 128`；新增 Gemma 式 Q/K/V 联合候选另遍历各注意力层形状，要求 Triton 可用、硬件支持且单 token 分块能放进片上 UB |
| 乘系数接相加（`fuse_muls_add`） | 整块张量乘一个固定缩放系数，紧跟逐位置相加 | 硬件具备 `GRAPH_MULS_ADD_FUSION`（非 310P）；精度 FP16/BF16/FP32；只注册模型配置指定的路由缩放常数（缺省 `1.0`） |

**版本与并行扩展规则**：到了 `main` 分支，当开启序列并行（sequence parallel，沿序列维切分归一化与通信）且硬件支持时，管理器还会追加「矩阵乘接 Reduce-Scatter」融合；而在早期 `v0.23.0` 与历史 GLM 镜像（`db701c1f`）中，本地管理器曾包含第四条「未量化矩阵乘后 [All-Reduce](collective-communication.md#all-reduce) 接残差 RMSNorm」（`fuse_allreduce_rms`，本地要求编译区间起点 `> 512` token）及两条旧 SP 规则，`v0.26.0rc` 起已从本地清单移除。各条规则开关彼此独立。

归一化里的小常数 $\varepsilon$（`rms_norm_eps`）用来防止除以零；上述归一化量化和基础 Q/K 规则只登记了 $\varepsilon \in \{10^{-5}, 10^{-6}\}$ 的候选。拿 `v0.30.0` 标准模型对照，就能看清「进入候选池」与「实际命中」的边界：

- **`Qwen3-8B` 与 `Qwen3-30B-A3B` 的 Q/K 归一化接 RoPE**：两者均为 BF16、使用标准上游 `Attention` 层、每头维度 `head_dim = 128`、$\varepsilon = 10^{-6}$，且前向先做逐头 Q/K RMSNorm 再做 RoPE。这些配置与结构满足第二条规则的**候选登记条件**；具体编译区间里最终替换了几处，仍取决于追踪出的 FX 节点连线与所走编译后端。
- **W8A8 量化下的残差加 + RMSNorm 接量化**：两款模型的解码层均采用带 `residual` 实参的 `Add + RMSNorm`（$\varepsilon = 10^{-6}$），开启 A2/A3 W8A8（权重与激活均压成 8 位整数）量化后紧接量化算子，满足第一条规则的**候选拓扑**。注意动态量化会按当前输入实时求缩放系数，不能套用上例固定的 `0.1`；代码还按是否带偏置及是否采用 MX 微缩放格式拆分为不同子模式。

乘加也有类似限制：若模型指定乘 2，规则登记的是乘 2 再相加，图里乘 3 的另一段不会因此自动命中。**这些开关允许编译器尝试替换，不会替模型修改计算定义。**

## 两条编译路径：规则只注册一次，应用的人不一样

规则注册时做了两件事：既登记进 PyTorch 的 pattern matcher（按计算结构查找并替换的机制），也登记进外部后端自己的替换接口。所以**后面走哪条路，用的都是同一批规则**（双路消费与三级融合门控的完整路线统一见下节架构图）。

默认开着外部后端时，编译交给 `npugraph_ex`，由它按登记的替换改图。把这个开关关掉，则由本地 `fusion_pass_compile` 通过 AOTAutograd 取得 FX 计算图，交给昇腾自己的 pass manager（按顺序组织改写规则的管理器）改写并返回。它借用了 Inductor 的匹配工具，实际选择的编译器仍是平台提供的 `AscendCompiler`。**所以关掉这个开关不是关掉融合，而是切换到本地改图路径。** 后端选择与本地实现的证据在页末源码索引。

两条路径共享候选定义，应用条件却不能完全等同：本地管理器调用每条规则的编译区间检查，外部注册接口收到的是另一项流作用域检查。比如 512 token 门槛写在本地区间检查里，不能直接拿来判定外部后端的结果。外部后端还有本库看不到的实现和版本条件，本地列出四条规则，不等于一共只有四项优化。

在这之前，平台 `_setup_compile_backend` 会按严格顺序决定编译与三项开关的去留：
1. 先判 `cudagraph_mode == NONE`：把编译模式同步设为 `NONE`，并将 `additional_config["ascend_compilation_config"]` 子字典里的三项开关写回 `False`；
2. 再判需要分段编译的模式（`PIECEWISE`、`FULL_AND_PIECEWISE`）：若编译模式不是 `VLLM_COMPILE` 且未开可打断图环境变量，先抛 `AssertionError`；校验通过后填入分段切点算子，同样把子字典内三项写回 `False`；
3. 接着判剩余支持整图的纯整图模式（如 `FULL_DECODE_ONLY`、`FULL`）：清空切分算子名单 `splitting_ops`，保留三项开关供后续 `AscendCompiler` 消费类型化配置；
4. 其他不受支持档位则回退到 `NONE` 并将三项置 `False`。310P 设备因缺少硬件能力，也会将外部后端和 `static kernel` 直接关闭。

| 机制 | 改的是哪一层 | 生效要什么 |
|---|---|---|
| 图融合 | 把一段计算换成融合实现 | 规则与算子图真的匹配上 |
| static kernel | 为选定形状提前编译算子程序 | 外部后端开着、显式打开、形状在范围内 |
| [ACL Graph](acl-graph.md) 捕获回放 | 复用一整段任务的提交次序 | 本轮的形状命中已录好的那一档 |

融合先发生，捕获再把改写后的执行录下来。某一轮不满足回放条件，只说明这一轮不用录好的执行次序，不说明融合失效了。下面这张门控与筛选图把「硬件与纯整图两道门控」「规则双路消费」以及 `static kernel` 按 `[1+k, N×(1+k)]` 筛出 `{2, 4, 8}` 档位的规则放在同一视图里：

```wiki-diagram
file: npugraph-ex-fig-three-tier-fusion
```

## static kernel：为选定形状提前编译

**static kernel 是给固定形状提前编译好的算子程序，把一部分运行时准备挪到启动阶段。** 它默认关着，且受 `enable_super_kernel -> enable_static_kernel -> enable_npugraph_ex` 的三级依赖链和两道门控约束：

- **支持 `npugraph_ex` 的硬件（A2 / A3 / A5 等）**：配置校验阶段强制检查依赖。若开启 `enable_static_kernel=True` 却关闭 `enable_npugraph_ex`，直接抛出 `AssertionError`。同理，单开 `enable_super_kernel=True` 而关闭 `enable_static_kernel` 也会触发断言失败。
- **不支持 `npugraph_ex` 的硬件（310P 等）**：硬件能力检查先于断言执行。对原本开启的项打印 warning 后，直接将三者**静默刷成 `False`**，不触发断言失败。
- **非纯整图模式静默刷回 `False`**：即使硬件支持且合法开启了上述开关，只要最终 `cudagraph_mode` 不是 `FULL_DECODE_ONLY` 或 `FULL`，三项均失效。包括 `NONE`、`PIECEWISE`、`FULL_AND_PIECEWISE` 及不受支持档位，平台 `_setup_compile_backend` 都会把 `ascend_compilation_config` 里的三项全部**静默刷回 `False`**。

打开并保留生效后，编译接口从已配置的捕获宽度表里筛出闭区间 $[1 + \text{草稿数},\; \text{max\_num\_seqs} \times (1 + \text{草稿数})]$ 内的宽度送去静态编译。在 `v0.30.0` 中，捕获表里原本没有的宽度不会凭空补出来；到了 `main` 分支，若同时启用 V2 模型运行器且图模式采用独立整图例程（`separate_routine()`），筛选器除了保留原值，还会把捕获表各项按统一查询宽度向上取整且不超过 `max_cudagraph_capture_size` 的值一并加入（例如 5 步草稿统一查询宽为 `6` 时，配置宽度 `56` 会额外补入 `60`）。

**Super Kernel 合并的是已经编译好的算子二进制。** 2026-11-02 官方指南描述：在 ACL 图捕获期间识别可融合子图，把子 kernel 合成较大的 kernel，并按依赖插入同步，以减少任务下发与调度等待。它依赖 static kernel，后者又依赖 `npugraph_ex`；不兼容的算子会截断融合范围。

**边界与例外（Super Kernel 版本演进）**：在 `v0.30.0` 与 `main` 中，若显式给出 `enable_static_kernel` 而省略 `enable_super_kernel`，前置校验会让后者跟随前者。固定 v0.26 维护分支、`v0.30.0` 与 `main` 均检查该依赖；最初的 `v0.26.0rc1` tag 和旧 GLM 镜像则无该字段（见 [Super Kernel 版本区别](../params/enable-super-kernel-ce990e186bfa.md)）。

用一组独立的示意配置走一遍：捕获宽度表是 `2, 4, 8, 16, 32`，最大并发 4 条请求，草稿数 1（示意配置，不是本部署取值）：

$$L_{\text{step}} = 1 + 1 = 2, \qquad U_{\text{static}} = 4 \times 2 = 8, \qquad S_{\text{static}} = \{x \in \{2,4,8,16,32\} \mid 2 \le x \le 8\} = \{2, 4, 8\}$$

| 筛选参数（static kernel 宽度区间·示意） | 计算式 | 结果 |
| --- | --- | --- |
| 每条请求一步占的位置（下界） | $1 + 1$ | **2** |
| 最大并发对应位置数（上界） | $4 \times 2$ | **8** |
| 送去静态编译的宽度 | 捕获表中满足 $2 \le x \le 8$ 的项 | **`2, 4, 8`** |

草稿数改为 3，区间变为 4 到 16。它只决定「哪些形状提前编译」，与运行期实际接受几个草稿 token 无关。档位越多，启动编译耗时与产物存储越高；运行期初始化还会按节点与进程拓扑推导 `LOCAL_WORLD_SIZE`（历史版本另建节点分组协调安装产物），并刻意关闭原地改写优化以防部分算子回退 CPU 触发主机拷贝。

## 编译过一次，下一次启动能直接用吗？

**编译缓存存的是可重加载的程序产物，不是请求输出或 KV cache。** 冷启动追踪、改写、编译并落盘；后续启动键与产物匹配即复用，但仍须加载权重、建缓冲与录图，并非瞬间启动。默认键涵盖环境、配置、编译器与追踪源文件，按执行 rank、DP rank 和组件前缀分目录（视觉与语言前缀不同；CANN 运行时环境变量、容器镜像层与下发流水协同见[昇腾算子下发流水与运行时调优](ascend-runtime-and-tuning.md)）。

| 看到的记录 | 它能解释什么 | 下一步看哪里 |
|---|---|---|
| 计算图与变换后程序 | 追踪到了哪些操作与形状条件 | 编译追踪图与约束 |
| 缓存键与加载记录 | 复用旧产物还是重编译 | 缓存目录、编译器名与命中日志 |
| 编译或融合成功 | 产物已成或规则匹配过 | 同输入数值与执行记录 |
| 设备运行记录 | 实际任务与耗时 | [性能分析](inference-performance-analysis.md)对照基准 |

图内遇到按输入值分支的 Python 控制流可能无法追成整图；按位置数取模也可能加动态维度约束。先看图中断和形状约束再调策略，并做数值对照。下面这张对照图把视觉编译的末段放宽与 GLM 双机四条本地规则的门槛收在一起：

```wiki-diagram
file: npugraph-ex-fig-cache-vision
```

## 视觉编码器也能编译吗？

**视觉编码器编译改写图片编码程序，视觉图捕获则录下可复用任务次序**（装批见[视觉图捕获](acl-graph.md#图片先过视觉编码器这一步也能录成图吗)；两者都仍在当前请求上执行编码，命中后直接跳过编码计算的机制见[多模态视觉编码与特征缓存](multimodal-encoder-cache.md)）。模型须给组件接上编译入口（如 Qwen2.5-VL 视觉块，不代表所有视觉模型已接），共享编译配置并用组件类名隔离缓存。

编码器位置数不受语言主干调度预算限制，固定上游只把**末段编译区间上界放宽至 $2^{31}-1 = 2{,}147{,}483{,}647$**（保留前段与末段起点，不预分配内存）：

$$\text{原区间 } [1, 4],\;[5, 8] \;\longrightarrow\; \text{视觉编译区间 } [1, 4],\;[5, 2^{31} - 1]$$

| 阶段（视觉组件放宽末段区间·示意） | 区间设定 / 输入 | 命中结果 |
| --- | --- | --- |
| 原语言编译区间 | $[1, 4]$、$[5, 8]$ | 上界止于 8 |
| 放宽后的视觉编译区间 | $[1, 4]$、$[5, 2{,}147{,}483{,}647]$ | 保留前段与起点 5，放宽末段上界 |
| 本次输入 10 个视觉位置 | $10 \in [5, 2{,}147{,}483{,}647]$ | **进入第二个编译区间** |

若只有一个从 1 开始的区间，则整体放宽至该上界；最终仍受模型形状、显存与后端约束。

## 捕获档、编译区间与融合命中怎样分别核对

排查混合架构上的图优化时，不能把“开了图模式”混成一笔账。以历史双机 A2 W8A8 绑定算例（[部署前提](glm-5-3-flash-two-node.md#部署前提)：张量并行 TP8、数据并行 DP2、专家并行 EP16，采用 `FULL_DECODE_ONLY`，外部后端默认开、`static kernel` 默认关）为例，逐项对照那套历史代码里的四条本地规则就能看清边界：

- **归一化接量化**：该模型的超连接（mHC）主干先调 `hc_pre` 再做不带 `residual` 的纯 RMSNorm，不构成「残差加 + RMSNorm → 量化」拓扑；旧实现里的纯 RMSNorm 候选只面向 MX 微缩放量化，不适用于该 A2 W8A8 部署，其他模块与外部后端须另核。
- **Q/K 归一化接 RoPE**：注册时先查上游标准 `Attention` 层并读首层头长，查不到则不登记。该模型主干采用多头潜在注意力（MLA）与线性注意力，是否登记要看包含视觉塔与草稿头在内的完整注册上下文。
- **All-Reduce 接归一化（历史本地第 4 条）**：编译区间起点 `> 512` 只是本地 `GraphFusionPassManager` 规则的门槛，宽度至多 `128` 的 decode 区间不满足该本地条件（大区间还须同时匹配未量化矩阵乘 + All-Reduce + 残差 RMSNorm）。不过默认走外部后端 `npugraph_ex` 时，其闭源内部改写仍待实测与编译追踪图核定，不能仅凭 $128 < 512$ 断言外部后端绝不融合。
- **乘系数接相加**：精度满足后，还要求图内常数恰好等于模型配置的路由缩放系数，实际命中次数看调试日志。

因此核对现场生效范围应拆成三次独立检查：

1. **查静态档位是否覆盖**：若在 `v0.30.0` 同类配置下显式打开 `static kernel`，每请求一步占 4 位、并发 32 会筛出闭区间 `4–128`，正好覆盖 7 档捕获宽度（来历见[固定查询长度下的 7 档捕获宽度](graph-mode-layer.md#固定查询长度下的-7-档捕获宽度)）。注意 `4` 是送入验证的查询长度；单步实际接受几个草稿由[投机解码](speculative-decoding.md)决定，文本如何逐段吐出见[流式输出](streaming-output.md)。
2. **查融合规则是否匹配**：即使宽度落在 `4–128` 内，仍要结合实际编译后端（`npugraph_ex` 或本地管理器）日志与编译追踪图，确认各层算子连线和门槛是否真正匹配。
3. **查运行时是否回放**：单步前向最终有没有走整图回放，由[五条回放判据](graph-mode-layer.md#这一轮回放哪一张图五条判据)、[跨组补齐](concurrent-requests.md#进入第-4-站之前宽度先按自己补再按对面补)与[空闲组陪跑](concurrent-requests.md#空闲的-dp-组为什么还要陪跑变体-m)独立决定，与编译期融合是否命中互不替代。视觉编译默认关闭，旧 GLM 视觉支持看 [ACL Graph 版本表](acl-graph.md#版本差异)；Ascend 编译器会把昇腾 PyTorch 适配包 `torch_npu` 的版本、外部后端开关与 `static kernel` 开关一起计入缓存哈希，产物缺失时重编译。

## 常见误解

- **「关掉 `enable_npugraph_ex` 就没融合。」** 关掉会切回本地 FX 改图；只有强制 eager 才同时关编译与图回放。
- **「配置开就说明融合生效。」** 配置打开、候选注册、实际匹配是三回事（All-Reduce+Norm 默认值在字段与原字典甚至一关一开）。
- **「少两个图节点就少两次下发。」** 须看融合算子实际访存、排布与端到端耗时。
- **「融合等于捕获回放。」** 融合改「算什么」，捕获改「怎么提交」，本部署两层并用。
- **「开了 `static kernel` 整图全是静态核。」** 仅提前编译区间内形状，不保证图内全算子命中。
- **「融合不动数值。」** 浮点顺序常改变，须按容差验收。
- **「四条本地规则就是全部优化。」** 外部后端另有闭源改写，不能把四条当总数。

## 对照源码

钉点：`v0.23.0` 为 vLLM `0fc695fc` + Ascend `2c59ff10`（维护分支，没有 GLM 代码；**正文 GLM 绑定算例按专用镜像 Ascend `db701c1f`**）；`v0.26.0rc` 为 Ascend `2ed6cbba`（配套 vLLM `568afb3a`）；`v0.30.0` 为 Ascend `c09d3e20`（配套 vLLM `ced6857a`）；`main` 为 Ascend `8d6180e2`（配套 vLLM `ba15685a`）。

### 怎么开

**这是一组启动配置。** `ascend_compilation_config` 是 `additional_config` 内的 JSON 对象，省略或给空对象都会使用各字段默认值；它本身不是布尔总开关。上游负责传递字典，Ascend 再取子对象构造配置（来源 26），整体解析顺序见 [Ascend 配置系统](ascend-config-system.md#怎么开)。这些键不放进 Chat 请求，也不放进上游的 `compilation_config.pass_config`：上游同名 fuse_norm_quant 在三线声明默认 None，属于另一组规则，Ascend 管理器读的是本页默认 true 的子键（来源 32–34）。

上游[融合规则表](https://github.com/vllm-project/vllm/blob/0fc695fc/docs/design/fusions.md)主要列 CUDA/ROCm 的精度、硬件和整图条件。例如上游 All-Reduce + RMSNorm、注意力输出量化和 AsyncTP 分属不同规则，不构成本页 NPU 的支持矩阵。查看配置时先确认实际平台返回哪个管理器；上游的操作语义与实现选择见 [IR 算子入口](ops-and-kernels.md#同一个算子为什么还会出现-ir-优先级)。

| 项目 | 字段、类型与默认（后三项位于子对象内） | 打开后允许做什么 |
|---|---|---|
| 容器 | ascend_compilation_config：对象，缺省等效于 {} | 集中配置本页的编译后端与规则，不能写成 true/false |
| 乘加 | fuse_muls_add：布尔值，true | 为乘路由缩放常数再相加注册候选；不是任意标量融合保证 |
| 归一化量化 | fuse_norm_quant：布尔值，true | 为满足精度、量化类型和算子条件的归一化接量化注册候选 |
| Q/K 位置变换 | fuse_qknorm_rope：布尔值，true | 读取 Attention 头信息，为 BF16、头长 128 的结构注册候选 |

**一次只关一条来定位问题。** 例如仅关闭归一化量化融合，将下列片段合入两台机器各自原有启动命令；模型、并行和图模式等参数沿用[固定部署](glm-5-3-flash-two-node.md#部署前提)。其余两条因省略而保持 true：

```bash
--additional-config '{"ascend_compilation_config":{"fuse_norm_quant":false}}'
```

若要同时关闭本页三条规则，JSON 完整层级如下。已有 additional-config 时合并到同一个对象，保留其他子配置；权重布局键放在外层，具体取值见 [ND/NZ 的配置](tensor-layout.md#怎么开)。

```json
{
  "ascend_compilation_config": {
    "fuse_muls_add": false,
    "fuse_norm_quant": false,
    "fuse_qknorm_rope": false
  }
}
```

Python 的 LLM 将额外关键字传给 EngineArgs，EngineArgs 再把 additional_config 字典送入 VllmConfig；使用 Python 的 False，传入的对象层级不变（来源 35–37、50–52）。这里没有逐请求开关，也没有这三项一一对应的兼容环境变量。关闭三条仅排除这些候选，外部后端的其他改写、GLM 分支的 All-Reduce 规则及捕获回放仍各自受原配置控制。

**启用 static/Super Kernel 的片段。** 支持该能力的版本与硬件上，将以下子对象合入已有 additional-config；图档位还须允许这条编译路径。显式写出三个值，方便比较实验：

```json
{"ascend_compilation_config":{"enable_npugraph_ex":true,"enable_static_kernel":true,"enable_super_kernel":true}}
```

只评估 static kernel 时把最后一项设为 false。省略 super 的继承规则见版本表；切换它可能使静态编译缓存重建，启动时间要另计。按 921ccc52 指南，static 的启动编译提示只能证明触发过编译，缓存复用时也可能没有提示；在 op_statistic.csv 查 static_kernel 条目确认执行。Super Kernel 的启用日志只证明优化步骤被调用，应再比较 kernel_details.csv 中的任务、耗时及 Block Dim，确认融合覆盖；采集方法见[性能分析](inference-performance-analysis.md#怎么开)。

- **默认就开着。** `enable_npugraph_ex` 默认真，`enable_static_kernel` 默认假 [C7]。官方双机命令两项都没写，所以外部后端开、static kernel 关 [S23]。
- **规则按 `pattern_key()` 去重，登记两处。** 每条 pattern 构造时既调上游 pattern matcher 的 `register_replacement`，也调外部后端的同名接口并附带流作用域检查；全局集合按 `pattern_key()`（默认包含类名与 $\varepsilon$，部分子类还会拼入形状）只注册一次 [C101]（历史对照见来源 2）。pass manager 由上游在构建编译后端时实例化并配置一遍，与最终走哪条编译路径无关（来源 14、46）。
- **谁来应用。** `enable_npugraph_ex` 为真走 `npugraph_ex_compile`，为假走 `fusion_pass_compile`；后者才会从编译配置里取出 pass manager，并按编译区间逐条判断适用性 [C99]（来源 1）。昇腾把这个自定义 pass 的键改成了自己的名字，不是上游那个 inductor 键。
- **历史 GLM 的四条开关。** 旧版管理器按原始子字典读，缺省均真；310P 跳过归一化量化与乘加，`enable_sp` 另加两条 sequence parallel 规则（来源 3）。其中 `fuse_allreduce_rms` 作为字段默认假、切分点处按字典缺省真，两处不一致 [C12]；`v0.30.0` 起已改为消费校验后的类型化 `AscendCompilationConfig` [C94]。
- **平台先定要不要编译。** `_setup_compile_backend` 依次判 `NONE`、`requires_piecewise_compilation()`（先校 `CompilationMode.VLLM_COMPILE` 否则抛 `AssertionError`，再将子字典三项置 `False`）、`has_full_cudagraphs()`（清空 `splitting_ops` 并保留开关）与其余回退分支 [C93]（历史对照见来源 8）。
- **static kernel 怎么开。** 置真后编译接口将筛出的宽度表写进后端选项；`v0.30.0` / `main` 运行时初始化按拓扑推导 `LOCAL_WORLD_SIZE` 并配置不兼容算子黑名单（来源 99；历史 `db701c1f` 还曾建节点通信组协调安装产物，来源 5）。

**视觉编译与编译取证的入口。** 下表是启动选项；合并到已有配置中，保留模型、并行和其他编译字段。视觉编译的开关片段是 `--compilation-config '{"compile_mm_encoder":true}'`，其中 `true` 是 JSON 布尔值。支持范围还须满足版本表中的模型入口和平台条件。

| 项目 | 类型、默认与入口 | 生效位置 |
|---|---|---|
| `compile_mm_encoder` | `CompilationConfig` 中的 `bool`，默认 `false`；CLI 如上，Python 字典用 `True` | 带对应装饰器门控的视觉组件；`NONE`、组件忽略或未开启时直接运行 `forward`；`STOCK` 模式由上层 runner 负责 |
| `cudagraph_mm_encoder` | 同一对象中的独立 `bool`，默认 `false` | [视觉图捕获](acl-graph.md#怎么开)，不等于视觉编译开关 |
| `VLLM_DISABLE_COMPILE_CACHE` | 环境变量，默认 `0`；诊断时设 `1` | 停用 vLLM 这一层的编译产物缓存；编译仍运行。不能据此断言 PyTorch 或外部后端的所有内部缓存均已停用，首次与复用启动耗时应分别记录 |
| `TORCH_TRACE` / `tlparse` | 前者指定追踪目录，后者将日志解析为 HTML | 看编译图、图中断、各 rank 记录及动态维度约束；它不是设备耗时测量工具 |

取证时给原启动命令加上 `TORCH_TRACE` 指定目录和 `VLLM_LOGGING_LEVEL=DEBUG`，服务退出后用 `tlparse` 解析实际生成的 rank 日志。可用 `tlparse <追踪目录> -o <输出目录> --latest` 查看目录里最新的一份，排查多 rank 差异则分别指定单个文件解析；尖括号是需要替换的路径。记录实际 backend、缓存目录和形状约束，避免只截取一条“编译完成”，仍须与设备真实耗时分开核对。官方的 [`tlparse` 用法](https://github.com/meta-pytorch/tlparse/blob/98b8782b90f076f3d77a4a414316e3c8d0d127d4/README.md)说明了两种输入方式。

**开关能隔离哪一层要按平台看。** 上游诊断表的 backend=eager 跳过编译器生成优化实现，但保留前端路径；IR 包装开关的职责见算子页。Ascend 的图模式 NONE 会连 compilation.mode 一起改成 NONE；enforce_eager 也同时关闭编译和图。因而这两个操作不能证明故障只在图捕获一层。先看最终配置和实际编译器，再做一次只改变可区分路径的对照。

### 会报什么错

| 现象 | 看到什么 | 怎么办 |
|---|---|---|
| 子对象写成 null、布尔值或数组 | 固定 GLM / v0.23 / rc 在展开子对象为关键字参数时抛 TypeError；main 也要求有效子配置 | 用 {} 表示默认，用对象内的 false 关闭某项 |
| 字段拼错或层级写错 | 旧版多数键静默忽略；三项写在外层时管理器仍按缺省 true 读取 | 对照上方 JSON；main 未知子键由配置校验拒绝 |
| 用字符串 "false" 关规则 | 旧版原始字典中非空字符串为真，规则仍开启；null 则为假，但并非合法布尔配置约定 | 始终写 JSON 布尔 false；main 会按布尔规则转换字符串，并拒绝 null |
| 只开 `static_kernel`（关 `npugraph_ex`）或只开 `super_kernel`（关 `static_kernel`） | A2/A3/A5 等支持 `NPUGRAPH_EX` 的硬件在配置校验阶段抛 `AssertionError`；310P 先由硬件检查静默置假、不抛断言 [C7] | 遵循 `super -> static -> npugraph_ex` 依赖链，或一并关闭 |
| 已双开/三开 `npugraph_ex` + `static_kernel`（+ `super_kernel`），但图模式不是纯整图（如 `PIECEWISE`、`FULL_AND_PIECEWISE` 或 `NONE`） | 平台 `_setup_compile_backend` 将三项静默刷回 `False`（不抛错） | 需要 static/super kernel 时使用 `FULL_DECODE_ONLY`（或支持的纯整图档位） |
| 在 310P 上配了这两项/三项 | 对原本开启的项发 warning，随后自动静默置假 | 该设备上没有 `HardwareCapability.NPUGRAPH_EX` 路径 |
| 缺失或半旧版本的 `npugraph_ex` 包 | `v0.30.0` / `main` 在 `compiler_interface.py` 顶层直接导入 `npugraph_ex._acl_concrete_graph.static_kernel` [C98]，整包未安装会在导入该模块时即报 `ModuleNotFoundError`；仅当顶层导入满足后，函数内部才保留 `ImportError -> torchair` 的旧接口兼容分支（早期历史分支无顶层强导入，来源 6、100） | 按版本配套安装匹配的 `npugraph_ex`；函数内兼容分支不是整包缺失或编译报错的通用兜底 |
| 图里含 Triton kernel | 跳过编译缓存并打一条 info：索引是进程内的，换进程加载会断言失败（来源 6、99） | 正常现象，下次重新编译 |
| 早期版本（`v0.23.0` / `v0.26.0rc`）设了 `ASCEND_LAUNCH_BLOCKING=1` 又没关图 | 旧平台配置检查抛 `ValueError`（来源 8；`v0.30.0` 与 `main` 平台层已移除该显式拒绝，来源 93、96） | 属于图模式层检查，见 [ACL Graph](acl-graph.md#对照源码) |
| `torch.compile(..., fullgraph=True)` 遇到不支持的 Python 控制流或图中断 | 抛 `torch._dynamo.exc.Unsupported` 或 Dynamo `fullgraph` graph break 导致编译终止 | 先核对图中断位置与动态维度约束，可用 `TORCH_TRACE` / `tlparse` 抓取追踪图 |
| 编译后端抛出 `BackendCompilerFailed` 或 GE 算子/核选择、host tiling 失败 | 报 `EZ3002`（算子类型不受支持）、`EZ3003`（找不到支持的 kernel/engine）、`coreNum is 0, tiling failed` 或 `EZ9999` 通用算子校验（如 `CheckMlaAttrs`） | 归属编译、算子选择或 host tiling 阶段（区别于已提交执行期 `507015` / SMMU 异常）；先用 `--enforce-eager` 对照并核对 CANN/OPP 版本配套 |
| 静态编译 DP / 节点并行整除约束未满足 | `compiler_interface.py` 抛 `RuntimeError: External DP static compilation requires the full DP worker world` 或 `Static compilation requires worker world size divisible by node count` | 核对静态编译时的完整 DP worker world 与每节点卡数整除关系 |

**没有命中不一定报错。** 本地规则会在不支持的 dtype、未发现 Attention 等分支写 debug 并返回；乘加与 QK 的匹配日志分别含 “Fused … muls_add patterns” 与 “Fused … QKNorm and Rope patterns”，归一化量化记录 “Replaced … patterns”。先确认走的是本地管理器还是外部后端，再看对应日志；外部路径不能仅以缺少本地计数判断失败。核对门控的来源分别为 10、4、27。

视觉编译没有对应装饰器入口时，给出开关也不会自动改写该组件；进入编译后出现图中断或形状约束错误，应查看对应追踪条目。把整个 mode 改为 NONE 会一起改变语言主干编译，不能当成只关闭视觉编译的实验。只有确实走 Inductor 的环境才沿官方指南检查其生成 kernel、运行时断言或 unpacked 产物；Ascend 默认后端的产物按自己的加载记录检查。

### 开销和什么时候别开

- **编译期**：进入本地改写的区间要运行匹配；static kernel 还可能增加按宽度编译、跨节点分发安装的成本。增加档位不直接给出启动耗时增量，需区分首次编译与缓存复用。
- **数值**：融合改变浮点次序，精度要按容差单独验证，不能因为图跑通就认为数值等价 [I]。
- **刻意关掉的优化**：这条路径把原地改写优化关了，避免某些算子回退 CPU 带来主机与设备之间的拷贝。所以不要按外部后端的一般能力推断它启用了原地复用。
- **什么时候别开**：排查精度或 hang 时常用强制 eager，但那会把编译改写和图回放一起关掉，问题消失只能把范围缩到这两层；要分开看，先只关一层 [D]。形状长期不整齐时，收益会被补齐和退回吃掉。
- 本页所有结论都来自配置与源码，没有 NPU 实测，不给加速比 [I]。

### 版本差异

**`v0.30.0`（`c09d3e20`）与 `main`（`8d6180e2`）统一将 `AscendCompilationConfig` 收口为 Pydantic `@config` 校验模型，声明默认值与最终生效值须结合硬件能力与图模式分别核对：**
- **依赖链与硬件分化**：`enable_npugraph_ex` 默认 `True`，`enable_static_kernel` / `enable_super_kernel` 默认 `False`；显式传 `enable_static_kernel` 且省略 `enable_super_kernel` 时，前置校验令后者跟随前者。随后后置校验先检查 `HardwareCapability.NPUGRAPH_EX`（310P 不支持，打 warning 后将三者静默刷回 `False`），再在 A2/A3/A5 上以 `assert` 强校验 `super -> static -> npugraph_ex`，单开即抛 `AssertionError`。
- **非纯整图静默刷回 `False`**：`_setup_compile_backend` 在 `NONE`、`requires_piecewise_compilation()`（含 `PIECEWISE` 与 `FULL_AND_PIECEWISE`）及不受支持档位下，都会将三者全部静默写回 `False`；仅在纯整图（`has_full_cudagraphs()` 且不需要 piecewise，如 `FULL_DECODE_ONLY`）保留并清空 `splitting_ops`。
- **融合规则演进**：`v0.30.0` 在 `GraphFusionPassManager` 登记 `AddRMSNormQuantFusionPass`、`QKNormRopeFusionPass`（含 Gemma 式 QKVNormRoPE 模式，另要求 `HAS_TRITON`、`GRAPH_QKV_NORM_ROPE_FUSION` 与单 token tile 进 UB）和 `MulsAddFusionPass`；`main` 在此基础上当 `enable_sp(config)` 且支持 `GRAPH_MM_REDUCE_SCATTER_FUSION` 时新增 `MatmulReduceScatterFusionPass`。

| 核对项 | `v0.23.0 (2c59ff10)` | `v0.26.0rc (2ed6cbba)` | `v0.30.0 (c09d3e20)` | `main (8d6180e2)` |
|---|---|---|---|---|
| 配置形态与输入检查 | 普通类，未知子键忽略、字符串 `"false"` 按真处理 | 同 `v0.23.0` | Pydantic `@config`（`extra="forbid"`），`"false"` 转 `False`，拒绝 `null` 与未知子键 | 同 `v0.30.0` |
| `npugraph_ex` / `static` / `super` 默认与联动 | `npugraph_ex=True`、`static=False`；无 `enable_super_kernel` | 新增 `enable_super_kernel`（省略或 `None` 跟随 `static`；最初 `rc1` tag 无此字段） | 声明默认 `True / False / False`；显式给 `static` 省 `super` 时跟随；A2/A3/A5 单开 `AssertionError`，310P 静默关；非纯整图（`NONE` / `PIECEWISE` / `FULL_AND_PIECEWISE` 等）刷回 `False`；静态宽度仅从捕获表闭区间筛选 | 同左；且 MRV2 独立整图例程（`separate_routine()`）在保留原宽度外，额外补入按统一查询宽度向上取整的值（如 MTP5 下 `56 -> 60`）[C100] |
| 融合 Pass 清单与开关读取 | 4 条（含 `fuse_allreduce_rms`）+ 2 条 SP 规则；读原始字典、按设备型号判 310P | 删除 `allreduce_rms`；仍读原始字典 | 3 类核心 pass（`norm_quant`、`qknorm_rope`［含 QKVNormRoPE］、`muls_add`）；读配置对象并按 `HardwareCapability` 门控 | 在 3 类之上，SP + `GRAPH_MM_REDUCE_SCATTER_FUSION` 时新增 `MatmulReduceScatterFusionPass` |
| `fuse_muls_add` 字段 | 仅走 `**kwargs`，非正式字段 | 同 `v0.23.0` | 正式布尔字段（默认 `True`） | 同 `v0.30.0` |
| 视觉编译入口（`compile_mm_encoder`） | `Qwen2.5-VL` 有门控；`Qwen3-VL` 尚无；图 `NONE` 同步关编译 | 同 `v0.23.0` | `Qwen2.5-VL` 保留，`Qwen3-VL VisionBlock` 新增门控；图 `NONE` 仍同步关共享编译 | 同 `v0.30.0` [C104] |
| 捕获层实现 | `ACLGraphWrapper` 与独立 `XliteWorker` [C105] | 同 `v0.23.0` | 扩展 `BreakableACLGraphWrapper` 与 `updatable_graph`，保留 `XliteWorker` | 延续三类实现，MRV2 统一编排 |

官方文档把图模式与编译改写分两层介绍并列出昇腾支持的档位取值 [S22]。默认开关不证明当前图命中规则或获得加速；视觉编译表列的是已读组件入口，不代表所有多模态模型均已接入；固定 GLM 主线保持原配置，升级后应重新核对候选与日志。

### 源码位置

- `v0.30.0 (c09d3e20)` 与 `main (8d6180e2)` 实核：`AscendCompilationConfig` 依赖链、310P 降级与 A2/A3/A5 `AssertionError` 见 `c09d3e20:ascend_config.py#L112-L170` 与 `8d6180e2:ascend_config.py#L119-L177`；非纯整图静默刷回 `False` 见 `c09d3e20:platform.py#L1310-L1354` 与 `8d6180e2:platform.py#L1515-L1559`；`GraphFusionPassManager`（含 `main` 新增 `MatmulReduceScatterFusionPass`）见 `c09d3e20:compilation/graph_fusion_pass_manager.py#L51-L73` 与 `8d6180e2:compilation/graph_fusion_pass_manager.py#L52-L79` [C92][C95]。

- 选路与两条编译实现：`compiler_interface.py` 的 `AscendCompiler.compile`、`npugraph_ex_compile`、`fusion_pass_compile`；宽度筛选与后端选项在同一文件的 `_compute_decode_cudagraph_batch_sizes`、`_configure_backend`。
- 规则注册：`passes/base_pattern.py` 的 `register`；pass manager 与四条开关：`graph_fusion_pass_manager.py`；上游实例化与配置它的地方：`vllm/compilation/backends.py` [C14]；自定义 pass 键：`platform.py` [C13]。
- 四条融合规则的固定源码索引：归一化接量化的静态 pattern 见来源 9，完整候选门控见来源 27；其中 W4A4_DYNAMIC / W4A4_FLATQUANT_DYNAMIC 权重描述会跳过整条 pass，不带 bias 的动态候选不依赖 enable_custom_op，静态和带 bias 候选依赖它，MX 候选另需相应符号和 A5 条件。Q/K 注册与筛选见来源 4，All-Reduce 注册与区间见来源 11（512 常量见 25），乘加读取 hf_text_config.routed_scaling_factor、缺省 1.0 并注册常数，见来源 10。[C9]
- GLM 主干的候选边界：来源 17 的昇腾归一化算子区分有无 residual，来源 49 的 mHC 前向实际传单个输入；两类注意力分支的构造见来源 16。来源 15 的上游通用 MLA 类本身也不是普通 Attention 的子类，但不能用这一类声明代替整个 GLM 服务的注册上下文检查。
- 配置字段、310P 降级与 static kernel 断言：`ascend_config.py`；档位与平台改写：`platform.py`。

- 视觉编译的默认与图捕获字段分立：来源 54–57；四版组件初始化门控：58–61；最后一个编译区间的扩展：62–65。Qwen2.5-VL VisionBlock 四版入口为 66–69，Qwen3-VL 对应为 70–73。运行时直接 forward 的退出分支见 90。
- 真正的编译器选择：74 先取平台 backend，75 的 make_compiler 选择适配器，91 返回 AscendCompiler。平台里旧 use_inductor/oot_compiler 赋值不能替代这条消费者链。本地改图实现仍由来源 45 支持。
- 编译缓存：默认键、组件目录与禁用入口见 76–79（其中含历史中间快照 `84030bbe`）；缓存开关消费见 80；固定 Ascend 自己的哈希与实际加载/缺失重编译见 81–82。图 `NONE` 关闭编译的正式版与 `main` 入口见来源 93、96（历史中间快照见来源 8、41、83–84），`Qwen3` Q/K 归一化候选结构与 `Qwen3-VL` `main` 视觉门控见来源 102–104。
- 官方母文全文见 85（追踪和排查）、86（编译与缓存）、87（多模态编译）、88（上游融合矩阵）；tlparse 的目录/latest 与单日志两种输入见 89。母文中的模型收益数值不作为本页 NPU 收益；范围扩展的例子由实际源码推演，原区间与 10 个位置是教学设定。

**运行时边界**：四条规则各自命中几处、最终上下文有没有符合条件的 Attention 层，以及外部后端自己完成了哪些改写，需要启动日志或编译图确认；static kernel 的编译和执行收益需要设备对照，本页没有这些运行期数据。

来源 2、9、10 对应固定 db701c1f 的规则注册与替换：归一化接量化仍返回残差，乘加换成融合接口。乘加接口实际注册到 Triton 实现，代码只加载 x、y 并写最终结果，没有单独分配乘法中间张量（来源 47–48）；这支持前面的 128 B 张量读写示意，不等于设备总访存实测。Super Kernel 的机制、启用及采集验证见 921ccc52 官方图模式指南；配置依赖与默认在 `v0.26.0rc`（`2ed6cbba` L599–661）、历史快照（`baa023ad` L103–160 / `7d825229` L114–171）与 `v0.30.0`（`c09d3e20`）/ `main`（`8d6180e2`）间一脉相承。布尔字符串转换与未知键拒绝还有固定配置类测试覆盖（来源 53），本页没有运行该 NPU 相关测试。
