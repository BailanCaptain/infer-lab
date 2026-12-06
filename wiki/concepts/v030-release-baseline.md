---
id: v030-release-baseline
title: v0.30.0 生产基线与四版本升级冲击波：从 v0.30.0 到 v0.32.0rc / v0.34.0 / main 避坑指南
type: concept
origin: direct
legacyAnchors:
  清单-1退役环境变量与-additional_config-替代对照: v0.30.0 生产主基线：把旧脚本搬上来先避开哪四颗暗雷？
  清单-2量化方案命名与原生-fp8_block-跨卡行为差异: 底层三项硬变化：原生 FP8 跨卡命运、显存水位 0.92 与四家族硬件档案
  清单-3cacheconfig-显存水位-092hardwareprofile-重构与-mrv2-切换: 升级冲击波指南：从 v0.30.0 走到 v0.32.0rc → v0.34.0 → main，什么会直接炸？
summary: >-
  把 v0.30.0（c09d3e20 + ced6857a）立稳为全站唯一生产主基线，讲清旧脚本迁移至 v0.30.0 的隐蔽暗雷，并按版本阶梯拆解升往 v0.32.0rc、v0.34.0 与 main 的五大升级冲击波（MRV2 默认翻转与 MRV1 删除、FP8 A2/A3 硬报错、EPLB 外置收口与退市旋钮）。
aliases:
  - v0.30.0
  - v0.30.0 升级清单
  - v0.30.0 迁移指南
  - v0.30.0 避坑清单
  - 升级冲击波
  - VLLM_ASCEND_ENABLE_MLAPO
  - VLLM_ASCEND_ENABLE_FUSED_MC2
  - MSMONITOR_USE_DAEMON
  - VLLM_ASCEND_ENABLE_FLASHCOMM1
  - HardwareProfile 四家族重构
chapters:
  - '08'
order: 2
sources:
  - 'vllm-ascend@c09d3e20:docs/source/user_guide/release_notes.md#L1-L25'
  - 'vllm-ascend@c09d3e20:docs/source/user_guide/configuration/additional_config.md#L1-L50'
  - 'vllm-ascend@c09d3e20:docs/source/user_guide/feature_guide/quantization.md#L1-L25'
  - 'vllm-ascend@c09d3e20:docs/source/faqs.md#L146-L150'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ascend_config.py#L604-L672'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ascend_config.py#L745-L756'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ascend_config.py#L840-L872'
  - 'vllm-ascend@c09d3e20:vllm_ascend/quantization/methods/w8a8/w8a8_pdmix.py#L35-L50'
  - 'vllm-ascend@c09d3e20:vllm_ascend/quantization/methods/w8a8/fp8_block.py#L17-L34'
  - 'vllm-ascend@c09d3e20:vllm_ascend/device/hardware_profile.py#L310-L382'
  - 'vllm-ascend@c09d3e20:vllm_ascend/patch/platform/patch_use_v2_model_runner.py#L18-L32'
  - 'vllm-ascend@c09d3e20:vllm_ascend/platform.py#L952-L1016'
  - 'vllm@ced6857a:vllm/config/cache.py#L103-L115'
verified:
  - releases/v0.30.0
evidence: C
relations:
  - to: core-cli-params
    kind: builds-on
    note: 升级后同时核对五大核心启动旋钮、批预算 6 分支与跨子系统静默改写规则
  - to: model-runner-v2
    kind: builds-on
    note: 深入查看 v0.30.0 默认 MRV1、v0.32.0rc 默认翻转 MRV2 与 v0.34.0 删除 MRV1 的内部机制
  - to: ascend-config-system
    kind: builds-on
    note: 理解退役环境变量迁移进 additional_config 后的 Pydantic 校验链与优先级
  - to: quantization-methods
    kind: builds-on
    note: 查阅 W8A8_MIX、W8A8_DYNAMIC、MXFP8 与原生分块 FP8 的量化权重格式差异
  - to: dev-new-model-and-custom-op
    kind: builds-on
    note: 若维护自研模型或算子，需按本页 HardwareProfile 四家族能力档案迁移芯片分支判断
  - to: vllm-ascend-for-rl
    kind: builds-on
    note: 强化学习权重回写需保持 weight_nz_mode=0，详细配置见该页
contradicts: []
updated: '2026-12-03'
---

生产环境升级推理引擎，最怕的从来不是「命令敲下去当场报错」，而是**服务顺利拉起来了、压测也能吐字，实际上却悄悄跑在了另一套完全不同的执行路径上**——直到深夜流量洪峰砸下来，才突然爆显存或者吞吐腰斩。

全站以 **`vLLM Ascend v0.30.0` 正式版（`c09d3e20`）+ 上游 `vLLM v0.30.0`（`ced6857a`）** 作为当前唯一的**生产主基线**：它把旧版零散的环境变量收口进了强类型 JSON 配置，确立了四家族硬件能力档案，同时仍保留一代模型执行器（**MRV1**）为默认路径以维持线上稳定。而在它之后的三个演进节点——**`v0.32.0rc`（`8b228fa5`）→ `v0.34.0`（`7f89bbb5`）→ `main`（`9228f19e`）**——社区连续做了几刀彻底清退旧包袱的大手术：默认翻转并最终删除 MRV1、把 A2/A3 原生 FP8 从悄悄降级改成硬报错、把内置专家负载均衡外置收口到上游，并砍掉了若干退市配置旋钮。

先把整条四版本走廊的六大升级冲击波放在一张图里看清全貌，随后我们分两半讲透：**先立稳 `v0.30.0` 生产主基线，再拆解往 `v0.32.0rc / v0.34.0 / main` 升级时哪些地方会直接炸**：

```wiki-diagram
file: v030-mig-fig-checklist
```

如果你想把现网的 `vllm serve` 启动命令直接做一次自动化版本体检，立刻看到升到 `v0.32.0rc`、`v0.34.0` 或 `main` 时哪几个参数会静默失效或启动报错，可直接打开 [配置体检器与升级冲击波雷达](#/tools?tab=doctor)。

## v0.30.0 生产主基线：把旧脚本搬上来先避开哪四颗暗雷？

把一套早期线上脚本迁到 `v0.30.0` 正式版时，底层并没有完全打破兼容性，但有四处「不报错却变味」的配置收口最容易让人踩坑：

1. **四个旧环境变量已从 `envs.py` 退役，残留只会静默失效**：早期用环境变量控制权重分形排布（`FRACTAL_NZ`）、多头潜在注意力融合（MLA）、矩阵乘与集合通信融合（MC2）以及守护监控；到了 `v0.30.0`，它们统统迁进了 `--additional-config` 的 `AscendConfig` 强类型校验字段（基于 **Pydantic**，Python 配置结构校验库，严格模式下未知键直接拒收，解析链见 [Ascend 配置体系](ascend-config-system.md)）。导出旧环境变量不会有任何报错，但实际跑的却是 JSON 默认值。底层 CANN、HCCL 与内存分配器直接消费的系统环境变量不受影响（详见 [昇腾运行时与调优](ascend-runtime-and-tuning.md)）。
2. **`VLLM_ASCEND_ENABLE_FLASHCOMM1` 是唯一留着兜底的“回马枪”**：它虽然也从 `envs.py` 移除了，但 `ascend_config.py` 仍保留了 `os.getenv` 逻辑或（`or`）兜底——只要容器或旧脚本里还残留着 `VLLM_ASCEND_ENABLE_FLASHCOMM1=1`，哪怕你在 JSON 里明明白白写了 `"enable_flashcomm1": false`，也盖不掉它。
3. **`W8A8_MIX` 退出了 MoE 专家路径**：历史上大家习惯把“预填充动态激活、解码静态激活”的混合量化叫 `W8A8_PDMIX`，源码文件虽仍叫 `w8a8_pdmix.py`，但实际注册名是 **`W8A8_MIX`**。`v0.30.0` 彻底移除了它的 MoE 专家层注册，仅保留普通线性层（`linear`）；旧模型描述文件里把 MoE 专家标成 `W8A8_MIX` 的，必须改用 `W8A8_DYNAMIC`（详见 [量化方法与布局](quantization-methods.md)）。
4. **早期历史 JSON 键直接触发启动拒收**：`enable_async_exponential`、`weight_prefetch_config`、`multistream_overlap_gate` 等已移除键一旦还留在 `--additional-config` 里，会被 Pydantic `extra="forbid"` 当场拦停。

下表把 `v0.30.0` 主基线的环境变量与历史 JSON 键替代写法一次列齐，照表全局检索清理即可：

| 旧入口（环境变量或历史 JSON 键） | `v0.30.0` 真实状态 | 正式替代字段或处理动作 | 默认值与迁移注意点 |
|---|---|---|---|
| `VLLM_ASCEND_ENABLE_NZ` | 从 `envs.py` 移除（静默失效） | `weight_nz_mode`（`0` / `1` / `2`，控制权重分形排布） | 默认 **`1`**；开启强化学习 `rl_config.enabled: true` 自动刷回 `0`（见 [RL 权重更新](vllm-ascend-for-rl.md)），开启 [Sleep Mode](sleep-mode.md) 唤醒也要求设 `0` |
| `VLLM_ASCEND_ENABLE_MLAPO` | 从 `envs.py` 移除（静默失效） | `enable_mlapo`（布尔，MLA 融合前向优化） | 默认 **`true`**；若再开 `mlapo_keep_prefill_weights: true`，必须同时开启 `enable_mlapo` 且模型为 MLA，否则抛 `ValueError` |
| `VLLM_ASCEND_ENABLE_FUSED_MC2` | 从 `envs.py` 移除（静默失效） | `enable_fused_mc2`（`0` / `1` / `2`，通算融合算子） | 默认 **`0`**；`1` 走常规融合，`2` 尝试 MegaMoe（不支持则告警回 `0`）；与 `multistream_overlap_shared_expert` 同开时告警并将后者静默置 `False` |
| `MSMONITOR_USE_DAEMON` | 从 `envs.py` 移除（静默失效） | `msmonitor_use_daemon`（布尔，监控守护进程） | 默认 **`false`**；迁入 JSON 后与服务侧性能采样配置统一校验 |
| `VLLM_ASCEND_ENABLE_FLASHCOMM1` | 从 `envs.py` 移除，但保留 `os.getenv` 逻辑或兜底 | `enable_flashcomm1`（布尔，序列并行通信优化） | **残留 `=1` / `true` 会盖掉 JSON 里的 `false`**，升级务必从镜像、Helm 与脚本中彻底清除 |
| `enable_async_exponential` / `weight_prefetch_config` / `multistream_overlap_gate` | 已移除（传入触发未知键报错） | 直接从 `--additional-config` 删除 | 避免触发 Pydantic `extra="forbid"` 启动失败 |

## 底层三项硬变化：原生 FP8 跨卡命运、显存水位 0.92 与四家族硬件档案

除了开关搬家，`v0.30.0` 正式版在显存账单、量化加载与芯片抽象上也有三项底层变化，直接决定服务稳不稳、自研插件能不能跑：

```wiki-diagram
file: v030-mig-fig-fp8-memory-hardware
```

- **原生分块 FP8（`quant_method: "fp8"`）在 A2/A3 与 950 上的冰火两重天**：像社区发布的 `Qwen3.8-27B-FP8` 这类原生分块权重，每块存一份 1 字节 `float8_e4m3fn` 数据外加分块缩放因子。由于 `v0.30.0` 尚无直接吃这套分块排布的算子，权重加载完成后会按芯片硬件分流：
  - 在 **昇腾 950（A5）** 上，合格的线性层与 MoE 专家层会被原地重定量成硬件原生 **MXFP8**（微缩放八位浮点，每 32 个元素共享 1 个 E8M0 指数缩放），保持约 1 字节/参数并走原生量化矩阵乘（被注意力后端吸收的层以及归约维不整除 32 的层保留浮点）。
  - 在 **Atlas A2 / A3（910B / 910C）** 上，硬件没有 FP8 矩阵乘单元，`v0.30.0` 会在加载后处理中把被转换的分块 FP8 权重**悄悄反量化回 `BF16`（16 位脑浮点，从 1 字节涨到 2 字节）**再走普通矩阵乘——既没有 FP8 算力收益，还让这部分权重显存直接翻倍，最容易把原本按 FP8 算好的单卡 KV cache 空间一口吃光。
- **源码默认水位 `0.92` 比旧食谱 `0.90` 少留 `1.28 GiB` 录图余量**：上游 `CacheConfig` 的源码默认值是 **`0.92`**（部分旧版 FAQ 仍滞留 `0.9` 文案，生产食谱常手传 `0.90`）。在标称 64 GiB 卡上，不传参数就会把规划池抬高 `1.28 GiB`，等量把留给切完 KV 之后才录制的昇腾图模式余量从 `6.40 GiB` 压窄到 `5.12 GiB`。更要注意宿主机内存与 NPU 显存独立记账（见 [主机内存与大页](host-memory-and-hugepages.md)）；在 [Ascend 910B3 真机实测基线](../sources/ascend-910b3-measured-baseline.md) 中，OS 可见 HBM 仅 `60.96 GiB`，`Qwen3-0.6B` 在 `u=0.90` 录 `FULL` 图仍触发 OOM，下调到 `0.82` 才稳定通过。叠开大档位录图或较大 HCCL 缓冲时，务必显式传入 `0.90` 或更低值（完整显存账见 [核心参数全分支调优指南](core-cli-params.md) 与 [KV cache 显存预算](kv-cache-memory-profiling.md)）。
- **`HardwareProfile` 四家族能力档案重构**：`v0.30.0` 新增 `hardware_profile.py`，把过去散落各处的 `is_310p()` 等零散型号判断统一收拢为不可变的四家族档案——**`A2`、`A3`、`_310P` 与 `A5`（昇腾 950）**，业务层改查布尔能力位（`HardwareCapability`）与策略族。需要留意：`v0.30.0` 的 `A5` 档案暂未列入 `RUNTIME_CUSTOM_OPS`，因此 950 在该版本下会自动停用 `vllm_ascend_C` 自定义算子库并回退标准算子（自研模型与算子迁移见 [新模型适配与自定义算子开发](dev-new-model-and-custom-op.md)）。

## 升级冲击波指南：从 v0.30.0 走到 v0.32.0rc → v0.34.0 → main，什么会直接炸？

把现网先站稳在 `v0.30.0` 后，如果你想规划往后续版本升级，可以把 `v0.32.0rc` 看成**“带安全网的过渡站”**，而把 `v0.34.0` 与 `main` 看成**“拆掉安全网的硬切站”**。真正会让线上脚本直接崩溃或改变性能画像的，是下面五波冲击：

1. **冲击波一：执行器换血——`v0.32.0rc` 默认翻转 MRV2，`v0.34.0` 彻底删除 MRV1**
   - **`v0.30.0`**：默认仍是第一代执行器 **MRV1**；仅在开启预填充上下文并行（PCP）、DeepSeek V4.1（A5）、`--enable-return-routed-experts`、动态分块流水叠加异步调度或 V2 EPLB 时，才要求手动导出 `VLLM_USE_V2_MODEL_RUNNER=1`（见 [Model Runner V2](model-runner-v2.md)）。
   - **`v0.32.0rc`（默认翻转 + 7 项回退安全网）**：未设环境变量时默认切往 **MRV2**，但仍保留 `worker/v1` 回退路径——当配置命中 7 项尚未就绪的特性黑名单（多模态编码器图捕获、`draft_window_size`、`suffix`/`ngram`/`draft_model` 投机解码、DFlash2 图模式、并行草稿 `p-eagle`）或显式设 `VLLM_USE_V2_MODEL_RUNNER=0` 时，自动回退 V1。
   - **`v0.34.0` 与 `main`（MRV1 彻底删除）**：`worker/v1`、选择补丁与回退黑名单全部移除。此时如果启动脚本里还残留 `VLLM_USE_V2_MODEL_RUNNER=0`（或任意非 `1` 值），上游平台检查会**直接抛 `ValueError` 拒绝启动**；保留 `=1` 则会打印冗余提示告警。**建议在 `v0.30.0` / `v0.32.0rc` 阶段就提前用 MRV2 跑通精度与压测。**

2. **冲击波二：`v0.34.0` 起对 A2/A3 原生分块 FP8 亮红灯直接报错**
   - 在 `v0.30.0` 与 `v0.32.0rc` 里，在 A2/A3 上加载社区原生分块 FP8 权重只是默默反量化成 BF16，很多人误以为“能跑就是支持”。
   - 到了 **`v0.34.0` 与 `main`**，框架认为“顶着 FP8 的名字却占用双倍显存跑普通矩阵乘”比报错更危险，于是在量化入口新增硬件能力硬门控：只要硬件档案不支持原生 FP8 权重格式（即 A2 / A3 / 310P），加载即刻**抛 `NotImplementedError`**。同时在 **A5（950）** 上新增 `fp8_mode` 选项，可在默认 `"mxfp8"`（重定量微缩放）与 `"native"`（128×128 原生分块矩阵乘）之间切换。

3. **冲击波三：`v0.34.0` 起 EPLB 专家负载均衡外置收口，旧内置目录删除**
   - 在 `v0.30.0` 与 `v0.32.0rc` 中，昇腾仓库内部同时维护着一套旧版 V1 内置专家负载均衡（`eplb_worker.py`、`eplb_updator.py`）和一套对接上游的 V2 路径。
   - 到了 **`v0.34.0` 与 `main`**，旧内置 `vllm_ascend/eplb/` 目录被整体移除，专家负载均衡全面外置收口到上游 `--enable-eplb`（配 `vllm_ascend/distributed/eplb/` 与 `worker/v2/eplb.py`）。平台校验会主动告警并剔除 `additional_config.eplb_config` 中不属于 V2 白名单（`load_collection_phase`、`mode`、`expert_placement_path`、`stair_config`）的旧 V1 字段。

4. **冲击波四：`v0.34.0` 清理退市配置旋钮，旧 JSON 触发 `extra="forbid"`**
   - 动态分块流水并行 `profiling_chunk_config`（CPP）与 `dynamic_spec_config`（以及仅在 `v0.32.0rc` 短暂存在过的 `b1_paged_verify_config`）在 **`v0.34.0` 与 `main`** 中被彻底移除；旧部署脚本若继续传这些键，启动当场被 Pydantic 拒收。
   - 上游同期移除了 `PassConfig.enable_sp`；在 `v0.34.0` / `main` 中若同时开启序列并行与新增的 `quantized_all_reduce_config`，框架会打告警并自动关闭量化 All-Reduce。
   - 显存水位字段 `gpu_memory_utilization` 从字面默认 `0.92` 改为 `None` 按模式动态解析（常规模式仍解析为 `0.92`，可扩展 KV 池模式解析为 `1.0`）。

5. **冲击波五：`v0.34.0` 起 Ascend 950（A5）正式恢复自研算子库**
   - 前面提到的 `A5` 档案在 `v0.30.0` 与 `v0.32.0rc` 中暂缺 `RUNTIME_CUSTOM_OPS`；自 **`v0.34.0`** 起该能力位正式补回，950 默认启用 `vllm_ascend_C` 自定义算子库，算子性能路径与 `v0.30.0` 相比会发生显著提升（如需锁死一致性对照，注意排查自定义算子差异）。

每次升级前，建议把待发布的完整 `vllm serve` 命令和目标版本贴进 [配置体检器与升级冲击波雷达](#/tools?tab=doctor)，一键扫出所有退役变量、未知 JSON 键与跨版本硬冲突。

## 常见误解

- **「启动脚本里的 `VLLM_ASCEND_ENABLE_NZ=0` 没报错，说明分形排布已经关掉了」**：错。`v0.30.0` 已将该环境变量从 `envs.py` 移除，导出它既不报错也不生效，`weight_nz_mode` 仍取默认 `1`。强化学习回写权重等必须关闭分形排布的场景，须写进 `--additional-config '{"weight_nz_mode": 0}'`（或开启 `rl_config.enabled: true`）。
- **「在 Atlas A2 上直接拉起原生分块 FP8 权重并能正常回答，说明 A2 已经支持 FP8 算力加速」**：错。`v0.30.0` 与 `v0.32.0rc` 只是在加载后处理中把被转换权重静默反量化回 `BF16` 跑普通矩阵乘，不仅没有 FP8 加速，显存还翻倍；升到 `v0.34.0` / `main` 后会直接抛 `NotImplementedError`。
- **「FAQ 里写 `--gpu-memory-utilization` 默认 `0.9`，不传参数就留了 10% 给图捕获」**：错。源码真实默认值为 **`0.92`**，在同卡无其他占用时规划池外也只剩 `8%`；图捕获期报 OOM 时应先检查是否忘了显式传 `0.90` 或更低值。
- **「升到 `v0.30.0` 正式版就已经默认切到 Model Runner V2 了，或者升到 `v0.34.0` 还能设 `=0` 退回 V1」**：两头都错。`v0.30.0` 默认仍是 MRV1；默认翻转发生在 `v0.32.0rc`（保留黑名单与 `=0` 回退）；到 `v0.34.0` / `main` 时 MRV1 已被彻底删除，设 `=0` 直接启动报错。

## 生产边界与防坑速查表

| 升级跨度 / 现场症状 | 真实根因与版本边界 | 立即执行的排查与修法 |
|---|---|---|
| **旧脚本迁 `v0.30.0` 后写了 `enable_flashcomm1: false` 却仍开启** | 容器或终端遗留 `VLLM_ASCEND_ENABLE_FLASHCOMM1=1`，`ascend_config.py` 对两路做逻辑或兜底 | 全局清理 `VLLM_ASCEND_ENABLE_*` 环境变量后重启服务 |
| **迁 `v0.30.0` 后 MoE 量化模型加载失败（`W8A8_MIX`）** | `v0.30.0` 移除了 `W8A8_MIX` 的 MoE 注册，仅保留 `linear` 线性层 | 将量化描述文件中 MoE 专家层的方案改用 `W8A8_DYNAMIC`（ModelSlim 重导出） |
| **升 `v0.32.0rc` 后相同命令性能/显存曲线突然变化** | 未设环境变量时默认已从 MRV1 翻转为 MRV2（仅 7 项黑名单特性自动回退 V1） | 核对启动日志中的 runner 类型；排查期可短时设 `VLLM_USE_V2_MODEL_RUNNER=0` 对比，并尽早完成 MRV2 适配 |
| **升 `v0.34.0` / `main` 启动立刻报 `VLLM_USE_V2_MODEL_RUNNER=0 is no longer supported`** | MRV1 已彻底删除，上游禁止非 `"1"` 值 | 删除 `VLLM_USE_V2_MODEL_RUNNER=0`（保留 `=1` 亦冗余，可一并清理） |
| **升 `v0.34.0` / `main` 在 A2/A3 加载 FP8 报 `NotImplementedError`** | `_require_fp8_weight_matmul()` 硬拦截缺 FP8 矩阵乘的芯片，不再静默反量化 | 改用 `BF16` 原版权重或 ModelSlim / LLM-Compressor（vLLM 社区量化压缩工具）重定量权重（`--quantization ascend`） |
| **升 `v0.34.0` / `main` 启动报 `Extra inputs are not permitted` 或 EPLB 字段被忽略** | `profiling_chunk_config`、`dynamic_spec_config` 已移除；EPLB 统一收口至上游 `--enable-eplb` 与 V2 白名单 | 移除已退市 JSON 键；EPLB 改用 `--enable-eplb` 并清理 V1 私有字段，上线前先过 [配置体检器](#/tools?tab=doctor) |

## 对照源码

### 升级自检命令与 `v0.30.0` 规范启动模板

```bash
# 1. 全局扫描部署脚本 / K8s YAML 中残留的已退役环境变量、旧量化名与退市 JSON 键
grep -rnE "VLLM_ASCEND_ENABLE_(NZ|MLAPO|FUSED_MC2|FLASHCOMM1)|MSMONITOR_USE_DAEMON|VLLM_USE_V2_MODEL_RUNNER=0|W8A8_PDMIX|profiling_chunk_config|dynamic_spec_config" deploy/

# 2. v0.30.0 生产主基线规范写法（以 Qwen3-30B-A3B 迁入 JSON 字段 + 显式水位 0.90 为例）
vllm serve /path/to/Qwen3-30B-A3B-W8A8 \
    --tensor-parallel-size 4 \
    --enable-expert-parallel \
    --quantization ascend \
    --gpu-memory-utilization 0.90 \
    --additional-config '{
      "weight_nz_mode": 1,
      "enable_mlapo": true,
      "enable_fused_mc2": 0,
      "msmonitor_use_daemon": false,
      "enable_flashcomm1": false
    }'
```

### 源码位置

- **发布说明与官方文档基线（`v0.30.0`）**：`release_notes.md` 明确 `v0.30.0` 默认仍以 MRV1 为执行器并列出旗舰支持范围 [S1]；`additional_config.md` 给出 JSON 扩展配置入口 [S2]；`quantization.md` 推荐在昇腾上通过 ModelSlim / LLM-Compressor 生成量化权重 [S3]；`faqs.md` 仍残留 `0.9` 显存比例旧文案 [S4]。
- **环境变量收口与 `FLASHCOMM1` 兜底**：`ascend_config.py` 定义 `enable_fused_mc2`、`enable_mlapo`、`msmonitor_use_daemon`、`weight_nz_mode` 默认值与合法值/映射校验 [C5]，检查 `enable_fused_mc2` 互斥与 `mlapo_keep_prefill_weights` 前置依赖 [C7]，并对 `enable_flashcomm1` 保留 `os.getenv("VLLM_ASCEND_ENABLE_FLASHCOMM1", "0")` 逻辑或兜底 [C6]。
- **量化命名、原生 FP8、显存水位与硬件档案**：`w8a8_pdmix.py` 在 `v0.30.0` 仅保留 `@register_scheme("W8A8_MIX", "linear")` [C8]；`fp8_block.py` 在 A5 上重定量为 MXFP8、在 A2/A3 上将转换权重反量化回 `model_dtype`（`BF16` 下该部分权重字节翻倍 [D]） [C9]；上游 `CacheConfig.gpu_memory_utilization` 源码默认 `0.92` [C13]；`hardware_profile.py` 确立 `A2` / `A3` / `_310P` / `A5` 四家族能力契约且 `v0.30.0` 下 `A5` 暂不含 `RUNTIME_CUSTOM_OPS` [C10]。
- **执行器与 EPLB 校验（`v0.30.0`）**：`patch_use_v2_model_runner.py` 保持未设变量时默认返回 `False`（MRV1） [C11]；`platform.py` 实现 DeepSeek V4.1 A5 与 V1/V2 EPLB 字段校验红线 [C12]。完整四版本（`v0.30.0 / v0.32.0rc / v0.34.0 / main`）演进矩阵与跨版源码锚点由下方版本切片自动合并呈现。
