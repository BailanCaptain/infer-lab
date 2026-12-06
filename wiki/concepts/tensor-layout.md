---
id: tensor-layout
title: ND 与 NZ：张量的数值没变，内存里怎样重新排列
type: concept
origin: direct
legacyAnchors:
  放到-glm-双机权重和-kv-cache-分别怎样处理: 权重与-kv-cache-布局边界及混合模型对照
  异构混合模型对照量化权重专家层与-mla-缓存各自的布局边界: 权重与-kv-cache-布局边界及混合模型对照
summary: >-
  ND 是 N-Dimension（通用行优先多维格式），NZ（FRACTAL_NZ）按块间大 N、块内小 z 的遍历形状命名；用同一张矩阵演示分块重排、补齐和地址变化，再区分
  shape、stride、dtype、量化打包与设备格式，核对 v0.30.0 昇腾权重与 KV cache 的布局边界。
aliases:
  - ND
  - NZ
  - ND NZ
  - ND和NZ
  - NZ和ND
  - N-Dimension
  - FRACTAL_NZ
  - ACL_FORMAT_ND
  - ACL_FORMAT_FRACTAL_NZ
  - ND转NZ
  - NZ格式
  - 张量布局
  - 数据排布
  - 存储格式
  - stride
  - contiguous
  - npu_format_cast
  - weight_nz_mode
  - VLLM_ASCEND_ENABLE_NZ
  - enable_kv_nz
  - 权重NZ模式
  - 权重布局开关
  - additional_config.weight_nz_mode
  - TransdataOperation
  - 分形排布
  - 内存补齐
  - 分形布局
  - NZ布局是什么
chapters:
  - '04'
order: 40
sources:
  - >-
    https://www.hiascend.com/document/detail/en/CANNCommunityEdition/910/API/ascendcopapi/docs/en/api/SIMD-API/basic_api/cube_compute_ISASI/cube_compute_fractal_intro/key_fractal_format_detailed_explanation.md
  - >-
    https://www.hiascend.com/doc_center/source/zh/canncommercial/850/devaids/atctool/atlasatc_16_0005.html
  - >-
    https://www.hiascend.com/doc_center/source/zh/CANNCommunityEdition/910/acce/ascendtb/ascendtb_01_0083.html
  - 'https://docs.pytorch.org/docs/2.14/tensor_view.html'
  - >-
    https://docs.vllm.ai/projects/ascend/en/latest/user_guide/configuration/additional_config.html
  - 'vllm-ascend@c09d3e20:vllm_ascend/utils.py#L352-L412'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ascend_config.py#L379-L386'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ascend_config.py#L615-L657'
  - 'vllm-ascend@c09d3e20:vllm_ascend/device/hardware_profile.py#L310-L320'
  - >-
    vllm-ascend@c09d3e20:vllm_ascend/quantization/methods/w8a8/w8a8_dynamic.py#L136-L155
  - >-
    vllm-ascend@c09d3e20:vllm_ascend/quantization/methods/w8a8/w8a8_dynamic.py#L279-L295
  - >-
    raw:sha256-98d6d73e95b70ca222595dae1ec4a72589432e386f6e09b0ac90a1dc34696aef.md#L1445-L1475
relations:
  - to: matmul-and-weights
    kind: builds-on
    note: 先认识矩阵的行列和转置，再看这些元素在物理内存中的顺序
  - to: ai-core
    kind: builds-on
    note: Cube 与片上缓冲说明为什么矩阵算子需要适配数据排布
verified:
  - releases/v0.30.0
evidence: S
contradicts: []
updated: '2026-12-03'
---

## ND、NZ 是什么，名字从哪里来？

**ND、NZ 规定张量中的数在内存里怎样排列。** 张量是一组带维度的数；同一张矩阵可以逐行存，也可以切成小块后逐块存。只做正确的格式转换时，逻辑位置上的有效数值保持不变。

直观来看，硬件矩阵单元成块取数时，按整行平铺的 `ND` 需要跨行跳着拼出小块，而预先按硬件块重排的 `FRACTAL_NZ` 可以整块顺序搬入片上缓冲：

```wiki-diagram
file: tensor-layout-plate-nd-vs-nz-bento
```

**ND 是 N-Dimension**，指通用的 N 维张量格式；二维连续矩阵通常按行优先存储，即先存完第一行，再存第二行。这里的 N 表示维数，不是特指 batch 大小。

**NZ 是 `FRACTAL_NZ` 的常用简称，官方也写作 `Nz`。** Fractal 在这里指分块的分形排布：块与块之间按列优先遍历，形状像大写 `N`；每块内部按行优先遍历，形状像小写 `z`。`N`、`z` 是两层遍历形状的命名依据，官方定义没有把它展开为两个英文单词的首字母。

```wiki-diagram
file: tensor-layout-intuition
```

图中用同一张矩阵说明：数字还是原来的数字，改变的是先存谁、后存谁。小块采用 `2×2` 只是教学示意；真实接口的对齐尺寸另在后文说明。它与[量化](quantization.md)的区别是：量化会用有限的编码近似原数；布局转换只负责安排这些编码在内存里的位置。

## 为什么矩阵算子关心数据怎样排？

**矩阵计算要成块读取数据，合适的排布能让算子按约定取到连续的小块。** **Cube** 是昇腾 NPU 里执行矩阵乘加的计算单元；数据先从设备显存搬入片上缓冲，再参与计算，路径见 [AI Core](ai-core.md)。若输入排布不满足算子接口，框架或算子内部就需要转换，有些接口则直接拒绝这种输入。

这项工作会在[模型加载后处理](npu-worker-lifecycle.md)和[请求全景逐层前向](request-overview.md)相遇：权重长期复用，适合在加载后先一次性整理；激活和键值缓存（KV cache）由运行时动态生成，按各自算子的接口组织。把权重提前转好，可以将转换移出重复执行的前向路径，但要付一次搬运与临时显存分配；尺寸未对齐时还要增加补齐空间。

内存中的权重格式、算子接口接收的格式、Cube 各级片上缓冲中的格式是不同层次。某个接口接受 `ND`，可以在内部完成搬运与转换；某个融合接口要求 `NZ`，也只说明该接口的约束。具体硬件代际的矩阵操作数格式不同，不能由“NPU 有 Cube”推出所有输入都必须在设备内存里存成 `NZ`。

## 同一张矩阵怎样从 ND 变成 NZ？

沿用首图的 `4×4` 矩阵。原来的四行依次是 `(1,2,3,4)`、`(5,6,7,8)`、`(9,10,11,12)`、`(13,14,15,16)`。`ND` 的线性顺序就是 `1` 到 `16`。

按示意的 `2×2` 小块切开，左上块是 `(1,2;5,6)`，左下块是 `(9,10;13,14)`，右上块是 `(3,4;7,8)`，右下块是 `(11,12;15,16)`。外层先沿第一列的块向下，再转到第二列；块内部仍逐行读。于是 `NZ` 顺序为：

**`(1,2,5,6) → (9,10,13,14) → (3,4,7,8) → (11,12,15,16)`。**

取原矩阵第 2 行第 1 列的 `5`（行列均从 1 开始）。它在 `ND` 中是第 5 个元素，在 `NZ` 中是第 3 个元素；其逻辑坐标仍是第 2 行第 1 列。转置则会交换它的行列坐标，这说明转置与 `NZ` 转换并非同一操作。

用零起始坐标写出一般映射更容易核对。原矩阵有 $M$ 行、$N$ 列，小块大小为 $m_0 \times n_0$；补齐后有 $M_1$ 个块行、$N_1$ 个块列。逻辑坐标 $(i, j)$ 对应物理维度顺序 **$(\lfloor j / n_0 \rfloor, \lfloor i / m_0 \rfloor, i \bmod m_0, j \bmod n_0)$**，也就是 $(N_1, M_1, m_0, n_0)$ 的索引。它明确区分了块间顺序和块内顺序。

## 行列不能整除块大小，要补多少空间？

**补齐让尾部也能容纳完整小块；新增位置不属于原矩阵的有效元素。** 昇腾 **ATB**（Ascend Transformer Boost，大模型加速库）的 `TransdataOperation` 接口约定：16 位半精度浮点 **`FP16`** 与 16 位脑浮点 **`BF16`** 的块尺寸 $m_0$、$n_0$ 都是 `16`；8 位定点整数 **`INT8`** 的 $m_0$ 是 `16`、$n_0$ 是 `32`。

假设一张 $17 \times 17$ 的 `FP16` 矩阵（示意尺寸），每元素占 `2` 字节，按上述接口 $m_0 = n_0 = 16$ 补齐为完整小块：

$$M_{\text{pad}} = \lceil 17 \div 16 \rceil \times 16 = 32, \qquad N_{\text{pad}} = \lceil 17 \div 16 \rceil \times 16 = 32, \qquad \Delta = 2{,}048 - 578 = 1{,}470\text{ B}$$

| 核算项（$17 \times 17$ FP16 示意尺寸） | 算式 | 结果 |
| --- | --- | --- |
| 补齐后的行数 / 列数 | $\lceil 17 \div 16 \rceil \times 16$ | 各 **`32`** |
| 有效数据载荷 | $17 \times 17 \times 2\text{ B}$ | **`578 B`** |
| 分块后载荷 | $32 \times 32 \times 2\text{ B}$ | **`2,048 B`** |
| 补齐增加空间 | $2{,}048\text{ B} - 578\text{ B}$ | **`1,470 B`** |

这是格式载荷的账，分配器对齐和临时副本另算。矩阵很小、边长刚越过对齐边界时，补齐比例会特别大；大而已对齐的矩阵则没有这笔尾部浪费。由此不能把“NZ 更适合某些算子”理解为“NZ 一定省显存”。

该 ATB 接口将 batch、块列、补齐后的行、块内列写成四维输出；框架张量则可能仍对外展示原逻辑形状（`shape`），并用设备格式元数据记录实际存储。判断搬多少字节，要同时查接口、格式和实际分配，不能仅凭打印出的 `shape`。

## shape、stride、dtype、打包各管什么？

这几个词描述同一个张量的不同方面：**`shape`** 是各维的逻辑长度；**`dtype`** 是单个元素的数值编码（如 `BF16`、`INT8` 或 32 位单精度浮点 `FP32`）；**`stride`**（步长）是普通带步长张量中，某一维下标加一要在存储里跨过多少个元素。

| 操作或属性 | 直接改变什么 | 核对重点 |
| --- | --- | --- |
| `shape` / `reshape` | 怎样按维度解释元素 | `reshape` 可能共享存储，也可能触发复制 |
| `transpose` / `contiguous` | 交换逻辑维度、必要时生成内存连续副本 | 普通 PyTorch 转置通常是零拷贝视图；`contiguous` 才可能真正搬数据 |
| 量化与反量化 | 数值编码及其与近似原值的对应关系 | 位数、缩放系数（`scale`）、零点与分组必须一起解释 |
| `INT4` 打包、`ND`/`NZ` 转换 | 编码如何塞进字节、元素如何排进物理存储 | 4 位半字节顺序和分形块顺序属于两套不同约定 |

比如两个 4 位整数（`INT4`）可以塞进一个 8 位字节，但“哪个编码在高半字节”由打包格式规定，之后仍可继续按矩阵分形布局排列。量化、打包、转置和设备格式转换可以连续发生，任一步都不能替代其余步骤。普通张量的连续性（`is_contiguous()`）不等于昇腾的设备格式编号；仅凭相同的 `shape` 与 `dtype`，也不能证明两份设备字节可以直接按地址互拷。

## 权重模式 0、1、2，是在哪一步作决定？

**它决定普通权重后处理是否调用 `NZ` 转换。** 权重先经过该层需要的转置、连续化等处理，再由普通策略检查数据类型和硬件档案；策略允许才调用格式转换，拒绝则原样返回传进来的张量。因此模式 `0` 的含义是“本入口不再转 `NZ`”，并不会把已经为 `NZ` 的输入反向还原为 `ND`。

以 Atlas A2 上一块进入普通策略的 `INT8` 权重、另一块 `BF16` 权重作对照（不含直接调用转换的专家分支）：

| `weight_nz_mode` | `INT8` 权重 | `BF16` / `FP16` 权重 | `FP32` 或无实体数据的 `meta` 占位张量 |
| --- | --- | --- | --- |
| `0` | 原样返回 | 原样返回 | 原样返回 |
| `1`（默认） | 调用 `NZ` 转换 | 原样返回 | 原样返回 |
| `2` | 调用 `NZ` 转换 | 调用 `NZ` 转换 | 原样返回 |

在 `v0.30.0` 主基线中，普通策略统一由 `additional_config` 顶层整数字段 `weight_nz_mode`（`0` / `1` / `2`，默认 `1`）控制，旧版环境变量 `VLLM_ASCEND_ENABLE_NZ` 已彻底退役不再读取。判定入口 `_should_trans_nz` 先排除 `FP32`、`meta` 以及至少二维且末两维含 `1` 的张量，再检查硬件档案的强制策略——例如 **Atlas 300I DUO（`310P`）通过 `WeightLayoutPolicy.FORCE_NZ` 强制转换 `FRACTAL_NZ`**，优先级高于 `weight_nz_mode`，不能拿 A2 上模式 `0` 的结果套给 `310P`。

落到全站标准标尺 **`Qwen3-8B`** 与 **`Qwen3-30B-A3B`** 上看：在 A2 / A3 默认 `weight_nz_mode = 1` 时，加载原版 `BF16` 权重的线性层保持 `ND` 原样返回；加载 **`W8A8`**（8 位权重 + 8 位激活量化）权重包时，`INT8` 线性层会在加载后一次性转成 `FRACTAL_NZ`。模式 `1` 和 `2` 的差别仅在于是否把半精度权重也送去转换，既不会把 `INT8` 变成 `BF16`，也不会把激活与缓存一并改格式。

把前面的大 N / 小 z 分形遍历、$17 \times 17 \to 32 \times 32$ 真实补齐面积、`_should_trans_nz` 决策闸门以及四个正交概念边界放在同一张图里对照：

```wiki-diagram
file: tensor-layout-fig-nd-nz-cube
```

## 权重与 KV cache 布局边界及混合模型对照

在实际大模型推理里，**普通线性层权重、混合专家架构（MoE）专家层权重、KV cache 布局与 KV cache 量化走四条相互独立的分支**，排查时必须逐项核对，切忌拿一个开关外推全部张量：

1. **普通线性层 vs W8A8 专家层**：在 `v0.30.0` 的动态 `W8A8` 实现中，普通线性层在加载后先转置连续化再经 `maybe_trans_nz` 走 `weight_nz_mode` 策略；而 MoE 专家层后处理对 `w13_weight`、`w2_weight` 转置后直接调用 `npu_format_cast(..., ACL_FORMAT_FRACTAL_NZ)` 以满足分组矩阵乘与融合门控算子的接口要求。因此 `weight_nz_mode = 0` 不是所有权重的全局“禁止 `NZ`”保证。
2. **权重 `NZ` vs KV cache `NZ` 与 `C8` 量化**：权重分形由 `weight_nz_mode` 控制，而缓存分形由独立字段 `enable_kv_nz` 控制，仅限非稀疏 **MLA**（多头潜注意力）的解码节点路径，不是所有缓存的通用开关；把缓存量化成 **`C8`**（8 位整数缓存）或微缩放浮点 `MXFP8` 改变的是位宽与缩放张量，不能与 `ND`/`NZ` 排布混为一谈（缓存量化边界见[KV cache 量化](kv-cache-quantization.md)）。
3. **异构混合模型逐层配方对照**：在历史双机 `GLM-5.3-Flash`（`db701c1f`）中，34 层 KDA 线性注意力保持浮点、12 层稀疏 MLA 与专家层按逐层量化描述快照分流，其详细配方与权重子账已集中归档至 [GLM-5.3-Flash 昇腾运行器与算子分册](glm-5-3-flash-ascend-runtime.md#双机-w8a8-逐层量化范围与-2058-vs-2081-gib-配方对照)。

## 常见误解

- **NZ 是一种 8 位精度？** `NZ` 只描述内存分块排布，`FP16`、`BF16`、`INT8` 都可能采用它。
- **ND 就表示未量化？** `INT8` 也可以按 `ND` 排；数值精度和物理排布必须分别记录。
- **转 NZ 就是转置或 `reshape`？** 转 `NZ` 改变物理分块存储顺序，转置交换逻辑轴，`reshape` 仅重新解释维度。
- **同一个矩阵直接按地址复制就行？** 接收方必须按相同设备格式解释有效数据、补齐位和元数据；跨实例共享权重（**RFork**）的格式一致要求见 [RFork 布局](rfork-layout.md)。
- **NZ 总能更快、更省显存？** 收益取决于算子与负载；转换工作区与未对齐补齐（如 $17 \times 17 \to 32 \times 32$ 放大 `3.54×`）同样占用时间与空间。

## 生产边界与防坑速查表

| 边界项 / 常见踩坑 | 触发条件与精确约束（`v0.30.0` 主基线） | 失败表现与工程处置 |
| --- | --- | --- |
| **旧环境变量 `VLLM_ASCEND_ENABLE_NZ` 已退役** | `v0.30.0+` 不再读取该环境变量，统一改由 `additional_config` 顶层整数 `weight_nz_mode`（`0 / 1 / 2`，默认 `1`）配置 | 仅导出旧环境变量不会生效；须改为 `--additional-config '{"weight_nz_mode": 1}'` |
| **配置写错层级或超出范围** | `weight_nz_mode` 须位于 `additional_config` 顶层（与 `ascend_compilation_config` 平级），由 **Pydantic**（配置结构与类型校验库）强约束为整数 `0 / 1 / 2` | 写进编译子对象、传 `null` 或非 `0/1/2` 整数时直接触发校验报错 `weight_nz_mode must be one of 0, 1, or 2` |
| **`310P` 硬件强制策略覆盖 `mode=0`** | `Atlas 300I DUO (310P)` 硬件档案登记 `WeightLayoutPolicy.FORCE_NZ`，判定顺序先于 `weight_nz_mode` | 即便显式设 `weight_nz_mode = 0`，普通权重在 `310P` 上仍会强制转为 `FRACTAL_NZ` |
| **睡眠模式热唤醒与首次 `NZ` 懒加载耗时** | `Sleep Mode` `wake_up()` 存在 `FRACTAL_NZ` 守卫拦截；910B3 真机实测首次 `npu_format_cast(NZ)` 懒加载耗时 **`7.1618 s`**（二次仅 `0.0007 s`） | 需开启[睡眠模式](sleep-mode.md)热唤醒时须提前设 `weight_nz_mode = 0`；冷启动排障须区分首次懒加载与稳态前向 |
| **强化学习（RL）自动覆写为 `0`** | 开启 `rl_config.enabled = true` 时，配置初始化主动告警并将 `weight_nz_mode` 覆写为 `0` | 便于 RL 频繁更新权重保持连续布局（详见 [RL 权重更新](vllm-ascend-for-rl.md)）；仍须核对不走普通入口的专家分支 |
| **误把 `weight_nz_mode=0` 当全局禁 `NZ` 或混淆 `enable_kv_nz`** | `mode=0` 不反向还原已是 `NZ` 的张量，也不拦截 W8A8 专家直接调用 `npu_format_cast`；`enable_kv_nz` 是独立缓存字段 | 排查布局错配须同时打印逻辑 `shape`、`dtype`、设备格式编号与调用算子接口 |

## 对照源码

### 怎么开与开销边界

正式入口为 `additional_config` 顶层的整数字段 `weight_nz_mode`（`0`、`1`、`2`，默认 `1`），与 `ascend_compilation_config` 平级[S5][C8]。在 `vllm serve` 启动命令中传入如下片段（Python 侧则传 `additional_config={"weight_nz_mode": 1}` 给 `LLM` 或 `EngineArgs`；通用配置生命周期见 [Ascend 配置系统](ascend-config-system.md#怎么开)）：

```bash
vllm serve Qwen/Qwen3-8B --additional-config '{"weight_nz_mode": 1}'
```

模式 `2` 会把 `BF16` / `FP16` 半精度权重也纳入加载期转换，应在相同负载下实测对比启动耗时、峰值显存、稳态时延与数值精度，不能凭模式数字更大就推定更快；该开关在启动加载期生效，不支持在单条 HTTP 请求内动态切换。在 `Ascend 910B3` 真机冷启动实测中，首次 `npu_format_cast(NZ)` 懒加载耗时 `7.1618 s`、二次仅 `0.0007 s`[M12]。`v0.30.0` 开启 `rl_config.enabled` 后会自动将 `weight_nz_mode` 覆写为 `0`[C7]。

### 源码位置

页首 `sources` 与正文结论逐条对应如下（四版本跨版演进矩阵与升级关注点由外部版本切片自动合成呈现）：

- **官方文档与格式规范**：`ND` 的 N-Dimension 名称与硬件代际边界见 CANN 分形格式说明[S1]；`NZ` 的大 N、小 z 命名与分块维度顺序见 ATC 格式说明[S2]；`FP16/BF16`（`16×16`）与 `INT8`（`16×32`）对齐规则及四维输出见 ATB `TransdataOperation`[S3]；视图、`reshape` 与连续副本行为见 PyTorch Tensor Views[S4]；`weight_nz_mode` 默认 `1` 与独立字段 `enable_kv_nz` 见官方配置页[S5]。
- **普通策略、强制硬件档案与配置校验（`v0.30.0`）**：`_should_trans_nz`、`maybe_trans_nz` 与 `maybe_trans_nz_with_scale` 位于 `utils.py`[C6]；`weight_nz_mode` 顶层字段、Pydantic `0/1/2` 范围校验与 `rl_config.enabled` 自动置 `0` 位于 `ascend_config.py`[C7][C8]；`310P` 的 `WeightLayoutPolicy.FORCE_NZ` 位于 `hardware_profile.py`[C9]。
- **动态 `W8A8` 线性层与专家层后处理（`v0.30.0`）**：线性层加载后调用 `maybe_trans_nz` 与专家层直接调用 `npu_format_cast(..., ACL_FORMAT_FRACTAL_NZ)` 均位于 `w8a8_dynamic.py`[C10][C11]。
- **真机实测与数值推导边界**：首次 `npu_format_cast(NZ)` `7.1618 s` 与二次 `0.0007 s` 懒加载耗时取自 910B3 真机冷启动归档[M12]；`2×2` 分块为教学假设[A]；坐标映射与 $17 \times 17 \to 32 \times 32$ 补齐字节账按格式规则推导[D]。待核：同负载下模式 `1` 与模式 `2` 的端到端稳态吞吐与显存峰值差异需真机对比补齐。
