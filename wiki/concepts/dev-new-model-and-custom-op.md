---
id: dev-new-model-and-custom-op
title: 新模型适配与自定义算子开发实战：权重映射、量化注册与三条 NPU 算子路径
type: concept
origin: direct
legacyAnchors:
  新模型接入昇腾的四道关口: 新模型接入昇腾的四个适配核查点
summary: >-
  串通新开源模型接入 vLLM Ascend 的四个核查点（架构登记、权重键映射、量化方案注册与树外算子分发），对比三条 NPU 算子开发路径与
  950/310P 硬件能力门控。
aliases:
  - 自定义算子开发
  - 新模型接入与算子开发
  - WeightsMapper
  - register_scheme
  - enable_custom_op
  - vllm_ascend_C
  - triton-ascend
  - AscendC 算子接入
  - HardwareProfile 能力门控
  - HAS_TRITON
  - RUNTIME_CUSTOM_OPS
  - fake_impl
  - torch_binding_meta.cpp
  - Meta 形状推导
chapters:
  - '16'
  - '20'
order: 35
sources:
  - 'vllm-ascend@c09d3e20:vllm_ascend/__init__.py#L106-L110'
  - 'vllm-ascend@c09d3e20:vllm_ascend/models/__init__.py#L1-L85'
  - 'vllm-ascend@c09d3e20:vllm_ascend/models/deepseek_mtp.py#L80-L95'
  - 'vllm-ascend@c09d3e20:vllm_ascend/quantization/methods/registry.py#L20-L62'
  - 'vllm-ascend@c09d3e20:vllm_ascend/utils.py#L540-L585'
  - 'vllm-ascend@c09d3e20:vllm_ascend/utils.py#L815-L955'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ops/__init__.py#L18-L55'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ops/layernorm.py#L47-L124'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ops/triton/triton_utils.py#L13-L65'
  - 'vllm-ascend@c09d3e20:vllm_ascend/device/hardware_profile.py#L310-L382'
  - 'vllm-ascend@c09d3e20:csrc/build_aclnn.sh#L35-L55'
  - 'vllm-ascend@c09d3e20:csrc/torch_binding_meta.cpp#L9-L55'
  - 'vllm-ascend@c09d3e20:docs/source/developer_guide/Design_Documents/add_custom_aclnn_op.md#L1-L33'
  - 'vllm@ced6857a:vllm/model_executor/models/utils.py#L47-L60'
  - 'vllm@ced6857a:vllm/model_executor/custom_op.py#L84-L105'
  - 'vllm-ascend@2c59ff10:vllm_ascend/quantization/methods/registry.py#L20-L50'
  - 'vllm-ascend@2ed6cbba:vllm_ascend/quantization/methods/registry.py#L20-L50'
  - 'vllm-ascend@8d6180e2:vllm_ascend/device/hardware_profile.py#L430-L500'
  - 'vllm@ced6857a:vllm/model_executor/models/utils.py#L199-L215'
  - 'vllm@ced6857a:vllm/model_executor/models/registry.py#L379-L382'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ops/triton/triton_utils.py#L71-L122'
  - 'vllm-ascend@2c59ff10:vllm_ascend/quantization/methods/registry.py#L20-L62'
  - 'vllm-ascend@2ed6cbba:vllm_ascend/quantization/methods/registry.py#L20-L62'
  - 'vllm-ascend@8d6180e2:vllm_ascend/quantization/methods/registry.py#L20-L62'
verified:
  - releases/v0.23.0
  - releases/v0.26.0rc
  - releases/v0.30.0
  - main
evidence: C
relations:
  - to: ops-and-kernels
    kind: builds-on
    note: 先理解 vLLM CustomOp 与昇腾 OOT 算子拦截的运行时机制，再按本页动手接入新算子
  - to: op-to-ai-core
    kind: builds-on
    note: 了解 Cube 与 Vector 核外搬运代价后，才能判断何时值得投入开发 AscendC 融合算子
  - to: platform-plugin-registration
    kind: builds-on
    note: 插件入口如何被 vLLM 发现并回调 register_model 与平台钩子见该页
  - to: quantization-methods
    kind: builds-on
    note: 常见昇腾量化格式（W8A8、MXFP8、FP8）的数学与权重布局见该页，本页聚焦方法注册接口
  - to: acl-graph
    kind: builds-on
    note: 新算子要进入完整图回放必须补齐 Meta 形状推导，图捕获与回放边界见该页
contradicts: []
updated: '2026-11-19'
---

拿到刚开源的 **Hugging Face**（主流模型权重与架构配置托管规范）新模型，或发现某层计算成为瓶颈时，新手最容易踩的坑是：**直接把整份模型抄进 `vllm_ascend/models/`，甚至从头手写 C++ 核函数。**

其实只要上游 vLLM 已经提供标准 Transformer 模型类（例如 `Qwen3-8B`、`Qwen3-30B-A3B`），昇腾插件的 **OOT（Out-of-Tree，树外扩展）**算子表就会自动把标准层替换成 NPU（昇腾神经网络处理器）实现：加载完权重就能直接跑通一次标准前向，根本不必重复维护一套模型文件。

只有遇到真实缺口或性能热点时，才按以下三步逐层下沉（本页以 `vLLM Ascend v0.30.0` 为主基线）：
1. **先查模型类复用**：优先走上游已有模型结构，仅在上游缺失、需兼容旧权重别名或有 NPU 专属前后处理时才补注册。
2. **对齐权重与量化表**：用标准映射器（`WeightsMapper`）和量化方案注册器（`@register_scheme`）接通权重加载与量化层，不硬写字符串替换或芯片型号分支。
3. **按需选定算子路径与能力门控**：只在瓶颈处从三条算子路径中选最省维护成本的一种——优先调 `torch_npu`（经 PyTorch 昇腾适配层 **PTA** 调用 **ACLNN** 单算子接口与 **ATB** 加速库），其次用 **`triton-ascend`**（Python Triton 核函数编译器），最后才下沉到 **AscendC**（面向 AI Core 计算核的 C++ 语言，编入 `vllm_ascend_C`），并接好昇腾 950 / 310P 的硬件能力门控。

## 新模型接入昇腾的四个适配核查点

把新模型加载进 NPU 显存并跑通前向，需要核对四个适配点：模型注册表、权重加载器、量化方案表和 OOT 算子分发。注意这四项是工程检查清单，运行期插件导入、`CustomOp`（上游可覆写自定义算子基类）注册、建空模型与读取 `safetensors`（安全张量权重文件）并非严格按 1→4 串行执行（插件回调时机见[平台插件注册](platform-plugin-registration.md)；若适配多模态视觉模型，还需一并核对视觉编码器 ViT 的编码预算、图协议与特征缓存，见[多模态视觉编码与特征缓存](multimodal-encoder-cache.md)）：

```wiki-diagram
file: custom-op-fig-model-onboarding
```

1. **架构名登记（`ModelRegistry.register_model`）**：vLLM 启动时读 `config.json` 里的架构键（`architectures`），在 `ModelRegistry` 里查对应 Python 实现类。只在三类场景下才需在 `vllm_ascend/models/__init__.py` 显式登记：
   - **上游缺失的专属架构**：例如昇腾专属草稿头架构键 `"Qwen3DSparkModel"`（映射到 `AscendQwen3DSparkForCausalLM`）；
   - **旧权重兼容别名**：例如架构键 `"KimiK3ForCausalLM"` 作为旧 checkpoint 兼容别名，指向重命名后的 `AscendKimiLinearForCausalLM`；
   - **覆写上游已有架构**：例如 `"DeepseekV41ForCausalLM"` 在 `v0.30.0` 配套上游已有注册，昇腾插件为定制多模态与稀疏执行将其覆写为 `AscendDeepseekV41ForCausalLM`。常规模型直接复用上游类即可。
2. **权重键名映射与委托加载（`WeightsMapper` + `AutoWeightsLoader`）**：不同权重发布方的参数名常与 vLLM 子模块树不一致（如带 `backbone.` 前缀、含无须加载的 `rot.` 缓存键，或需合并为 `qkv_proj`）。不要手写脆弱的字符串循环：前缀改名/丢弃（映为 `None`）、子串替换与堆叠改名（`orig_to_new_stacked`）由 `WeightsMapper` 声明，再交给 `AutoWeightsLoader.load_weights(weights, mapper=...)` 遍历分发；具体合并打包与张量并行分片切分则由子模块的 `load_weights` 或参数身上的 `weight_loader` 完成。
3. **量化方案注册（`@register_scheme`）**：昇腾量化把配置解析与方案表解耦。每种组合按 `(quant_type, layer_type)` 二元组（如 8 位动态量化 `("W8A8_DYNAMIC", "linear")` 或混合专家 `("W8A8_DYNAMIC", "moe")`）经 `@register_scheme` 登记进 `_SCHEME_REGISTRY`；运行期调 `get_scheme_class` 查表即可取得方案类（查无返回 `None`），格式与布局见 [量化方法与布局](quantization-methods.md)。
4. **OOT 算子拦截（`register_ascend_customop`）**：模型层调用的均方根归一化 `RMSNorm`、门控激活 `SiluAndMul`、旋转位置编码 `RotaryEmbedding`、列切分线性层 `ColumnParallelLinear` 与专家执行器 `MoERunner` 均继承自上游 `CustomOp`。`register_ascend_customop()` 按硬件能力档案组装 `REGISTERED_ASCEND_OPS`，循环调用 `CustomOp.register_oot` 挂上昇腾实现（原理见 [算子与内核分发](ops-and-kernels.md)）；检测到 `310P` 时还会把关键条目批量覆写为 `vllm_ascend/_310p/` 下的兼容子类。

## 三条自定义算子路径如何选型？

当内置 PyTorch 算子组合出现明显瓶颈（例如多次小算子往返片外显存或 Host 下发流水拉出空泡，参见[算子如何落到 AI Core](op-to-ai-core.md)与[昇腾算子下发流水与运行时调优](ascend-runtime-and-tuning.md)）或遇到新架构特有数学形式时，`vllm-ascend` 提供三条不同维护代价的算子落地路径：

```wiki-diagram
file: custom-op-fig-three-paths
```

把三条路径的工程成本、调试难度与图模式要求放在一起对照：

| 对比维度 | 路径 1：`torch_npu`（ACLNN / ATB） | 路径 2：`AscendC`（`vllm_ascend_C`） | 路径 3：`triton-ascend` |
|---|---|---|---|
| 调用与源码位置 | Python 直接调用 `torch_npu.npu_*` 或 ATB 扩展 | `csrc/` 下编写 `op_host` / `op_kernel`，经 `torch_binding.cpp` 暴露到 `torch.ops._C_ascend` | `vllm_ascend/ops/triton/` 纯 Python `@triton.jit` 核函数 |
| 构建与交付代价 | **零 C++ 编译**，跟随 `torch_npu` 与 CANN 发版 | 须接入 `csrc/build_aclnn.sh` 按 SoC 编译并维护 `csrc/cmake/func.cmake` 构建缓存键 | **零 C++ 编译**，运行时即时编译（JIT），依赖环境中安装 `triton-ascend` |
| 性能控制粒度 | 依赖 CANN 既有算子覆盖，无法把任意两段业务逻辑焊死在同一核内 | **最高**：可直控 AI Core 的 Cube/Vector 流水、L1/L0/UB 切块与通信融合（如 SFA、融合 MC2） | **中高**：可灵活编写逐元素、规约、块表索引与 QKV 拆切融合，但受片上 **UB**（Unified Buffer，向量核片上统一缓存）容量限制 |
| 图捕获（ACL Graph / `torch.compile`）要求 | 多数内置算子已带推导，但仍受具体算子图捕获支持与图模式约束 | **必须在 `csrc/torch_binding_meta.cpp` 补齐 Meta 实现**（为假张量 FakeTensor 推导输出形状与 `dtype`，不执行设备计算），这是构图追踪的必要前提；实际能否录进整图还取决于设备侧实现与图模式 | 经 `direct_register_custom_op` 包装并配 `fake_impl` 满足构图追踪；能否进分段图或整图同样取决于运行时图模式与设备执行约束 |
| 典型适用场景 | RMSNorm、融合推理注意力 FIA、标准量化矩阵乘、常规激活 | 极致热点融合（`npu_add_rms_norm_bias`、稀疏闪电注意力 SFA、通算融合 MC2） | 块表 `slot_mapping` 计算、`split_qkv_rmsnorm_rope` 融合、批不变确定性算子 |

三条路径的黄金顺序很明确：**能调 `torch_npu` ACLNN/ATB 绝不造轮子。** 遇非标融合且逻辑偏访存或索引时，优先用 `triton-ascend` 快速验证。只有经 profiling 证实为核心热点、且须精细协同矩阵核（Cube）与向量核（Vector）各级片上缓冲（L1/L0/UB）或做通信融合时，才下沉到 `csrc/` 写 AscendC 算子。

## 950（A5）与 310P 的硬件能力门控：千万别硬编码芯片名

`v0.30.0` 将历史零散的芯片型号判断统一重构为 `HardwareProfile` 不可变能力档案。新增算子或模型分支时，**严禁写 `if soc == "Ascend950"` 这类型号硬编码**，而应查询 `get_current_hardware_profile().supports(HardwareCapability.XXX)`：

```wiki-diagram
file: custom-op-fig-hardware-profile-gate
```

两类最容易踩坑的门控如下：

1. **昇腾 950（`AscendDeviceType.A5`）上的 `vllm_ascend_C` 惰性加载门控**：调用 `csrc/` 算子前必须先检查 `enable_custom_op()` 的布尔返回值。该函数一方面惰性加载扩展，避免过早初始化 CANN 运行时（RTS）而破坏多卡 `ASCEND_RT_VISIBLE_DEVICES` 重映射窗口；另一方面把守硬闸门——只要开启批不变确定性模式（`VLLM_BATCH_INVARIANT=1`，见 [批不变性](batch-invariance.md)），**或当前硬件档案不含 `HardwareCapability.RUNTIME_CUSTOM_OPS`**，或是扩展加载失败，它就返回 `False`。在 `v0.30.0` 中，950（A5）档案**尚未包含 `RUNTIME_CUSTOM_OPS`**（`main` 分支中 A5 已补回该能力位，但仍受批不变开关与加载结果约束）。`AscendGemmaRMSNorm.forward_oot` 的残差分支展示了标准双路径写法：`if enable_custom_op(): ... else: torch_npu.npu_add_rms_norm(...)`（反面教材是同文件 `AscendRMSNorm` 带 `residual` 分支在 `v0.30.0` 直接导入 `vllm_ascend_C` 且忽略 `enable_custom_op()` 返回值）。
2. **昇腾 310P（`AscendDeviceType._310P`）的兼容算子表、Triton 守卫与三档 UB 口径**：310P 档案用 `COMPATIBILITY_OP_IMPLEMENTATIONS` 驱动算子批量替换为 `Ascend*310` 子类，并用 `WeightLayoutPolicy.FORCE_NZ` 强制权重走分形 `FRACTAL_NZ` 排布。此外，310P 与纯 CPU 单测环境常未安装 `triton-ascend`，模块导入与调用前必须加 `HAS_TRITON` 守卫（解析 `insert_slice` 等扩展原语走 `triton_utils._resolve_triton_ascend_op`）。至于片上统一缓存 UB 容量，要分清三个不同数值：老一代 310P 真实硬件 UB 为 **`128 KiB`**；`triton_utils.py` 探测设备属性时用 **`4 KiB`**（`_MIN_UB_SIZE_BYTES`）过滤异常驱动哨兵值（如返回 `1`）；探测不到或低于 `4 KiB` 时统一回退默认 **`192 KiB`**（A2/A3 容量，亦可由正数环境变量 `VLLM_ASCEND_ROPE_UB_SIZE_KB` 覆盖）。

## 常见误解

- **误解一：“要适配一个新开源模型，必须先在 `vllm_ascend/models/` 下抄一份完整建模代码。”**
  错。只要上游 vLLM 已支持该架构，昇腾插件会自动通过 `register_ascend_customop()` 拦截标准层并换为 NPU 实现。只有在上游缺失、需兼容旧权重别名或有 NPU 专属前后处理时，才需在 `vllm_ascend/models/` 注册类。
- **误解二：“AscendC 算子不写 Meta 只能全局加 `--enforce-eager`；反过来只要写了 `fake_impl` 就一定能进完整图回放。”**
  两头都说过了头。Meta / `fake_impl` 提供构图追踪所需的形状与 `dtype`，缺了它确实会让经过该算子的 `torch.compile` 或图捕获追踪报错（除了全局 `--enforce-eager`，也可通过不启用该融合算子或拆出编译区间避开）；反过来，补齐形状推导只是构图前提，最终能否录进整图并正确回放，还取决于算子设备侧是否满足固定地址契约与当前图模式。
- **误解三：“既然 A2/A3 上 `torch.ops._C_ascend` 能跑，直接 `import vllm_ascend.vllm_ascend_C` 或只调一下 `enable_custom_op()` 不看返回值就行。”**
  危险。顶层或分支内直接 `import` 会绕过惰性门控提前初始化 CANN RTS，而忽略 `enable_custom_op()` 的 `False` 返回值会在 `v0.30.0` 的昇腾 950（A5）或 `VLLM_BATCH_INVARIANT=1` 场景下直撞未注册算子或破坏批不变性。
- **误解四：“`triton-ascend` 在所有昇腾卡上都随时可用，且按 `192 KiB` UB 写死分块就行。”**
  错。构建阶段不跑设备核函数，导入阶段须先过 `HAS_TRITON` 守卫，运行期执行则受真实硬件 UB（如老 310P 仅 `128 KiB`）约束；跨代核函数应调 `get_ub_size_bytes()`（含 `4 KiB` 异常值过滤、`192 KiB` 默认回退与环境变量覆盖）动态算分块。

## 对照源码

### 怎么开与最小接入骨架

```python
# 1. 在 vllm_ascend/models/__init__.py 登记架构（示意占位名；仅上游缺失、旧别名或需覆写时使用）
from vllm import ModelRegistry
ModelRegistry.register_model(
    "MyCustomForCausalLM",
    "vllm_ascend.models.my_custom:AscendMyCustomForCausalLM",
)

# 2. 在模型 load_weights 中组合 WeightsMapper 与 AutoWeightsLoader（切分由子模块/参数 loader 承接）
from vllm.model_executor.models.utils import AutoWeightsLoader, WeightsMapper
mapper = WeightsMapper(
    orig_to_new_prefix={"rot.": None, "backbone.": "model."},
    orig_to_new_stacked=[(".q_proj.", ".qkv_proj.", "q")],
)
loader = AutoWeightsLoader(self)
loaded_params = loader.load_weights(weights, mapper=mapper)

# 3. 接入新量化方案：按 (quant_type, layer_type) 注册到全局方案表（示意占位名）
from vllm_ascend.quantization.methods.registry import register_scheme
@register_scheme("MY_QUANT", "linear")
class MyQuantLinearScheme:
    ...

# 4. 在 OOT 算子 forward_oot 内保持同输入、同返回契约的双分支回退（摘自 AscendGemmaRMSNorm 残差路径）
from vllm_ascend.utils import enable_custom_op
if enable_custom_op():
    x, _, residual = torch.ops._C_ascend.npu_add_rms_norm_bias(
        x, residual, 1.0 + self.weight, None, self.variance_epsilon
    )
else:
    x, _, residual = torch_npu.npu_add_rms_norm(
        x, residual, 1.0 + self.weight, self.variance_epsilon
    )
return x, residual
```

- **核验模型与量化注册入口**：插件总入口 `vllm_ascend/__init__.py::register_model()` 转发到 `vllm_ascend/models/__init__.py` 调用 `ModelRegistry.register_model`（来源 1–2；上游 `DeepseekV41ForCausalLM` 已注册见来源 20）；权重键改名与分发复用上游 `WeightsMapper` + `AutoWeightsLoader`（来源 14、19；如 `deepseek_mtp.py` 忽略 `rot.` 前缀，来源 3）；量化方案通过 `@register_scheme(quant_type, layer_type)` 登记到 `_SCHEME_REGISTRY` 并由 `get_scheme_class` 查表 [C4]。
- **核验 OOT 分发与三条算子路径**：`vllm_ascend/utils.py::register_ascend_customop()` 汇总 `REGISTERED_ASCEND_OPS`，在检测到 `HardwareCapability.COMPATIBILITY_OP_IMPLEMENTATIONS`（310P）时批量替换为 `Ascend*310` 子类，再循环调用上游 `CustomOp.register_oot`（来源 6、15）。`AscendGemmaRMSNorm.forward_oot` 的残差分支检查 `enable_custom_op()` 返回值并保持 `(x, residual)` 同契约回退（注意同文件普通 `AscendRMSNorm` 带 `residual` 分支在 `c09d3e20` 未按返回值分支）[C8]；AscendC 算子按官方文档五步法接入 `csrc/`、`csrc/build_aclnn.sh`、`csrc/torch_binding.cpp` 与 `csrc/torch_binding_meta.cpp`（来源 11–12）[S13]；Triton 核在 `HAS_TRITON` 为真时导入，并经 `triton_utils.py` 以 `4 KiB` 下界过滤异常驱动值、回退 `192 KiB` 默认值（老 310P 物理 UB 为 `128 KiB`，支持 `VLLM_ASCEND_ROPE_UB_SIZE_KB` 覆盖）[C21]。自研融合核相比 `torch_npu` 组合的真实加速比须以同配置实机 profiling 数据为准 [I]。

### 会报什么错

| 触发场景 | 报错现象 | 根因与修法 |
|---|---|---|
| 同一 `(quant_type, layer_type)` 被两个量化方案重复装饰 | `ValueError: Scheme already registered for ...` | 避免重复注册或拆分独立 `quant_type` 键（来源 4） |
| `v0.30.0` 在昇腾 950（A5）或 `VLLM_BATCH_INVARIANT=1` 下未检查 `enable_custom_op()` 直调 `torch.ops._C_ascend` | `AttributeError` 或 `RuntimeError`（算子未注册进 `torch.ops._C_ascend`） | 改用 `if enable_custom_op(): ... else: torch_npu.*` 双路径回退（来源 5、8） |
| 310P 或无 Triton 环境未做 `HAS_TRITON` 守卫直接调用 `_resolve_triton_ascend_op` | `RuntimeError: Triton op '...' cannot be resolved because HAS_TRITON is False` | 模块导入与运行前均加 `if HAS_TRITON:` 守卫并提供非 Triton 回退（来源 7、9） |
| 新增 AscendC 或 Python 自定义算子未注册 Meta / `fake_impl` 推导 | `--enforce-eager` 正常，开图模式或 `torch.compile` 构图时报 `There was no fake impl registered for ...` 或 FakeTensor / Meta dispatch 缺失 | AscendC 算子按 `csrc/torch_binding_meta.cpp` 顶部规范补齐 `Meta` 分发键空张量返回；Python/Triton 自定义算子在 `direct_register_custom_op` 中补齐 `fake_impl`（来源 12、13） |

### 版本差异

钉点：`v0.23.0`（`vllm@0fc695fc` / `vllm-ascend@2c59ff10`）、`v0.26.0rc`（`vllm@568afb3a` / `vllm-ascend@2ed6cbba`）、`v0.30.0`（`vllm@ced6857a` / `vllm-ascend@c09d3e20`）、`main`（`vllm@ba15685a` / `vllm-ascend@8d6180e2`）。

| 核验维度 | `v0.23.0 (0fc695fc / 2c59ff10)` | `v0.26.0rc (568afb3a / 2ed6cbba)` | `v0.30.0 (ced6857a / c09d3e20)` | `main (ba15685a / 8d6180e2)` |
|---|---|---|---|---|
| 硬件能力门控机制 | 零散 `is_310p()` / 芯片类型分支判断 | 仍以芯片枚举函数分散判断 | 引入不可变 `HardwareProfile` 与 `HardwareCapability` 四家族档案（A2/A3/310P/A5）[C10] | 延续 `HardwareProfile` 架构并扩充 `native_weight_formats` 等语义能力 |
| 昇腾 950（A5）的 `vllm_ascend_C` 支持 | 尚未正式接入 950 能力档案 | 早期适配期，局部门控关闭 | A5 档案不含 `RUNTIME_CUSTOM_OPS`，`enable_custom_op()` 返回 `False` [C5] | A5 档案补回 `RUNTIME_CUSTOM_OPS`（仍受批不变与扩展加载结果检查）[C18] |
| 量化方案注册与目录 | `@register_scheme` 与 `get_scheme_class` 已建立（来源 22），配置类平铺于 `quantization/` | 延续 `@register_scheme` 与 `get_scheme_class`（来源 23） | 延续注册表（来源 4），量化配置下沉至 `quantization/configs/`，新增 `prepared_linear_input` 抽象 | 延续注册表与查表函数（来源 24），进一步收敛原生分块 FP8 硬件门控 |

### 源码位置

以下编号对应页首 `sources` 列表第 1–24 项（源码项 `C1`–`C12`、`C14`–`C24`，设计文档项 `S13`）：

- 来源 1–3、14、19–20：`vllm_ascend/__init__.py`、`models/__init__.py`、`models/deepseek_mtp.py` 与上游 `WeightsMapper` / `AutoWeightsLoader` / `ModelRegistry`（`DeepseekV41ForCausalLM` 已注册对照）。
- 来源 4、16–17、22–24：四版 `quantization/methods/registry.py#L20-L62` 的 `@register_scheme` 与 `get_scheme_class` 完整实现。
- 来源 5–10、15、18、21：`enable_custom_op()`、`register_ascend_customop()`、`CustomOp.register_oot`、`AscendGemmaRMSNorm` 双路径与 `AscendRMSNorm` 对照、`triton_utils.py`（`4 KiB` 下界、`192 KiB` 回退与 `init_device_properties_triton`）及 `v0.30.0` / `main` `HardwareProfile`。
- 来源 11–13：`csrc/build_aclnn.sh`、`csrc/torch_binding_meta.cpp` 与自定义 ACLNN/AscendC 五步接入文档。
