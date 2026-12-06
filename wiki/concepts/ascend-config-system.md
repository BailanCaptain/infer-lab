---
id: ascend-config-system
title: Ascend 配置：三个地方能写，哪个值真的生效
type: feature
legacyAnchors:
  落到-glm-双机一个-json-键都没传: 省略-json-时怎样核对最终生效值
  复杂异构实战对照glm-双机为何一个-json-键都没传: 省略-json-时怎样核对最终生效值
  v0300-与-main-的严格校验与环境变量收口: 解析完还会被改写：生效值不是你写的值
summary: >-
  昇腾开关分散在三个入口：vLLM 通用命令行参数、--additional-config JSON 与环境变量。本页以 v0.30.0 主基线的 Pydantic 严格解析链路讲清合并、校验、进程单例与平台角色改写机制。
aliases:
  - AscendConfig
  - additional_config
  - additional-config
  - init_ascend_config
  - get_ascend_config
  - envs.py
  - multistream_overlap_shared_expert
  - AscendConfig 配置系统
chapters:
  - '07'
order: 100
sources:
  - 'vllm@ced6857a:vllm/engine/arg_utils.py#L1730-L1736'
  - 'vllm@ced6857a:vllm/engine/arg_utils.py#L2625-L2650'
  - 'vllm@ced6857a:vllm/config/vllm.py#L430-L569'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ascend_config.py#L56-L128'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ascend_config.py#L562-L763'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ascend_config.py#L1500-L1525'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ascend_config.py#L1795-L1951'
  - 'vllm-ascend@c09d3e20:vllm_ascend/envs.py#L38-L103'
  - 'vllm-ascend@c09d3e20:vllm_ascend/platform.py#L307-L540'
  - 'vllm-ascend@c09d3e20:vllm_ascend/platform.py#L1116-L1146'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L140-L165'
  - 'vllm-ascend@c09d3e20:vllm_ascend/utils.py#L1071-L1105'
  - 'vllm-ascend@c09d3e20:vllm_ascend/patch/platform/__init__.py#L35-L55'
  - >-
    raw:sha256-e33d10f727ae241a4c63517340397bd46f2b5da6eed35c991c5eb541a6ca79a9.md#L1-L1264
verified:
  - releases/v0.30.0
evidence: C
relations:
  - to: engine-processes
    kind: builds-on
    note: 配置缓存是进程里的一个变量，进程边界决定它属于谁
  - to: npu-platform
    kind: builds-on
    note: NPUPlatform.check_and_update_config 在前置校验后触发 init_ascend_config 并按角色改写开关
  - to: ascend-patch-system
    kind: builds-on
    note: patch 换的是名字指向谁，发生得比配置更早
contradicts: []
updated: '2026-12-02'
origin: gap
rawSources:
  - >-
    raw/sha256-1d32b572cfa7effcf6bc2b6876b3b8d672a41e7c59caf52ef95d8903f1aa02f7.md
  - >-
    raw/sha256-e33d10f727ae241a4c63517340397bd46f2b5da6eed35c991c5eb541a6ca79a9.md
---

昇腾推理的开关分散在三个入口：vLLM 通用命令行参数、`--additional-config` 传入的 JSON 与操作系统环境变量。**`AscendConfig` 是 `vllm-ascend` 的进程内配置对象：它借助 Pydantic 把 JSON 拆成多组强类型子配置并缓存，供 Worker、调度器和算子读取。** 最终哪个值真正生效，还要经过派生校验、平台角色改写与下游消费者判断。

## 同一个开关，为什么有三个地方可以写

启动命令要交代跑什么模型、开多大并行、每步处理多少 token 及显存占用比例。在 `v0.30.0` 主基线下，三路输入各走各的通道：

- **命令行通用参数**：上游 vLLM 正式声明的选项（如 `--tensor-parallel-size`、`--gpu-memory-utilization`），解析后写入 `VllmConfig` 的各子配置；拼错参数名会当场启动失败。平台钩子 `pre_register_and_update` 还会把 `ascend` 注入 `--quantization` 的合法候选。
- **`--additional-config` JSON 容器**：上游留给硬件插件的不透明字典——上游不解释里面的昇腾键，只在计算编译缓存摘要（hash）时把非空字典整段纳入，少数后端选择键（如 GDN / KDA 预填充与解码后端键）也由上游写入。以 `Qwen3-8B` / `Qwen3-30B-A3B` 开启序列并行通信（`enable_flashcomm1` 默认关）或静态内核（`enable_static_kernel` 默认关，而同组归一化量化融合 `fuse_norm_quant` 默认已开）为例：
  ```bash
  --additional-config '{"ascend_compilation_config":{"enable_static_kernel":true},"enable_flashcomm1":true}'
  ```
- **环境变量**：`vllm_ascend/envs.py` 在 `v0.30.0` 维护着 `14` 条环境变量表，每次属性访问都会经 `__getattr__` 现读当前进程的 `os.environ`。此外还有极早期代码直接调 `os.getenv` 读取表外变量（如 `DYNAMIC_EPLB`、`EXPERT_MAP_RECORD`），以及由底层 TorchNPU / CANN 直接消费的任务队列与内存分配变量（详见[昇腾算子下发流水与运行时调优](ascend-runtime-and-tuning.md)）。

```wiki-diagram
file: ascend-config-system-fig-pydantic-flow
```

顺着上图可以看到演进方向：`vllm-ascend` 持续把零散环境变量收口回 `--additional-config` 强类型 schema，让拼写错误在构造期就被当场拦下；而直接读环境变量的路径绕过 `AscendConfig`，排查时要顺着具体消费者找。

## 为什么不合成一路，代价是什么

昇腾开关不全部做成上游 CLI 参数，是为了在不修改 vLLM 参数解析器的前提下独立发版。代价是**平台键的嵌套层级与组合约束都必须由插件自己把关**，且 JSON 内容仍须可序列化、可算哈希。保留环境变量则源于两项时机约束：一是全局 patch 在解析 CLI 参数阶段就已导入，早于 `AscendConfig` 构造（如动态 EPLB 必须靠环境变量触发，见[进程边界与补丁](engine-processes.md#进程怎么摆直接决定要打哪些补丁)）；二是算子编译期的构建开关与在线服务无关。

| 入口 | 谁负责解释键名 | 拼错名字会怎样（`v0.30.0` 主基线） |
| --- | --- | --- |
| **命令行通用参数** | 上游 vLLM 解析器 | 直接报错，服务无法启动 |
| **`--additional-config` JSON** | `vllm-ascend`（少数键归上游） | 进入重新构造且未被工厂提前消费或 `vllm_omni` 过滤的未知键，由 Pydantic `extra="forbid"` 当场拒收 |
| **环境变量** | 具体消费者或配置兜底逻辑 | 拼错通常无统一报错，且可能存在表外直读 |

需要分清两件事：`extra="forbid"` 只拒绝未声明的键名，并不禁止 Pydantic 的常规类型转换（布尔字段仍由 `TypeAdapter(bool).validate_python` 解析兼容值）；并且如果同一 `VllmConfig` 命中了进程内单例缓存（未触发 `refresh` 或 `rl_config.enabled` 重建），工厂会直接复用旧实例，不会重跑校验。

三路并存还有两笔隐性成本：一是**非空 `--additional-config` 整段参与编译缓存 hash**，改动看似无关的键也可能让默认编译缓存目录换名（不会主动删旧产物）；二是**旧环境变量持续退役**，分形排布（NZ）、融合注意力投影（MLAPO）、矩阵乘通信融合（MC2）与监控守护等旧变量均已收归 JSON，只留少数例外兜底。

## JSON 进来以后被拆成什么

在 `v0.30.0` 中，`init_ascend_config` 工厂会先剥离 `5` 个兼容的顶层旧调度键（`enable_balance_scheduling`、`recompute_scheduler_enable`、`short_request_first_config`、`profiling_chunk_config`、`batch_job_sched_config`）转交 `scheduler_config`，并消费控制标志 `refresh`；若环境装有 `vllm_omni`，未知顶层键会先打告警再被过滤（子配置内错键照样报错）。余项送入带 `extra="forbid"` 的 Pydantic 数据类，按职责拆成 **12 组子配置字段**与若干顶层开关：

| 子配置字段名 | 负责什么 |
| --- | --- |
| `ascend_compilation_config` | 图编译期融合 pass（如将归一化与量化融合成单算子，默认开启） |
| `ascend_fusion_config` | 运行期融合算子开关（如 MoE 分组矩阵乘、SwiGLU 激活与量化融合） |
| `ascend_warmup_config` | 启动预热开关（`v0.30.0` 两项默认 `false`） |
| `scheduler_config` | 昇腾扩展调度配置（收拢均衡调度、重算调度、短请求优先、批作业与 profiling 分块） |
| `finegrained_tp_config` | 细粒度张量并行，为输出投影、词嵌入与 `lm_head` 单独设并行度（见[细粒度 TP](fine-grained-tp.md)） |
| `eplb_config` | 专家负载均衡，统计专家热度并调整分布（见 [EPLB](eplb.md)） |
| `xlite_graph_config` | Xlite 轻量整图执行引擎配置 |
| `rejection_sampler_config` | 投机解码拒绝采样选项（见[投机解码](speculative-decoding.md)） |
| `rl_config` / `dynamic_spec_config` | 强化学习权重同步与训推一致性、动态投机解码配置 |
| `sparse_kv_offload_config` / `kvpp_config` | 稀疏 KV 卸载（注解 `Any`、工厂预构造）与 [KVPP](kvpp.md)（用户写顶层 `enable_kvpp`，工厂派生） |

**层级决定谁能读到。** 子配置只读取属于自己那一层的字典：把子配置键误写在顶层会被 `extra="forbid"` 当场拦下，顶层键与子配置同名键也不等价。拆解结果缓存在进程级模块变量 `_ASCEND_CONFIG` 中：`spawn` 拉起的新进程各自初始化，`fork` 虽继承分叉瞬间状态但后续修改互不可见（边界见[引擎三进程边界](engine-processes.md#补丁和配置为什么要每个进程各做一遍)）。[Patch 系统](ascend-patch-system.md)改的是模块符号指向，发生得比配置构造更早，两件事不能混为一谈。

## 三路撞在一起时，谁说话

同一开关同时出现在 JSON 与环境变量里时，早期手写版本与 `v0.30.0+` 会给出**截然相反的结果**。把同一组冲突输入 `JSON=false` 与 `VLLM_ASCEND_ENABLE_FLASHCOMM1=1` 送入两代解析流水线，再追到单例发布、平台改写与消费者判定，全链路如下：

```wiki-diagram
file: ascend-config-fig-two-gen-precedence
```

在 `v0.30.0` 主基线下，用户输入按三条规则收敛：

1. **绝大多数开关只认 `--additional-config` JSON**：进入重新构造时写则取值、缺省走默认，未声明键名直接由 `extra="forbid"` 拦截。
2. **唯一保留的环境变量兜底（`VLLM_ASCEND_ENABLE_FLASHCOMM1`）**：派生函数 `derive_and_validate` 校验 JSON 的 `enable_flashcomm1` 后，再与该环境变量（去空白转小写后仅 `"1"` / `"true"` 为真）做**逻辑或（`or`）**合并，并联动 DSA-CP、SP MoE 与稠密模型序列并行判定。环境变量已开启时，JSON 写 `false` 盖不掉它。
3. **无 JSON 对应键的环境变量**：直接由对应消费者读取（如构建期变量或全局 patch 阶段的 EPLB 变量）。

**缓存与懒读的时机边界**：写入 `_ASCEND_CONFIG` 的字段在构造完成那一刻定型；`envs.py` 则在每次属性访问时现读当前进程的 `os.environ`。在终端重新 `export` 环境变量不会改动已运行的进程，修改配置必须重启服务并核对启动日志。

## 解析完还会被改写：生效值不是你写的值

拿到解析后的字段值，还不等于运行时真正生效的值——落地前还要穿过两道关卡（校验收尾阶段平台还会补写 `PYTORCH_NPU_ALLOC_CONF` 等底层环境变量，见[昇腾运行时调优](ascend-runtime-and-tuning.md)）：

**第一道：派生校验后更新进程单例（`init_ascend_config`）**

Pydantic 构造完成后，工厂顺序执行 `derive_and_validate` 以及前置条件校验（`rl_config.apply`、`finegrained_tp_config`、`xlite_graph_config`）。全部通过且满足初始化完整性检查后，才顺序更新进程内 `_ASCEND_CONFIG` 与 `_INIT_VLLM_CONFIG`，并调用 `clear_enable_sp()` 清理派生的序列并行判断缓存。中途报错不会覆盖旧 `_ASCEND_CONFIG`，但派生步骤可能已经修改了传入的 `vllm_config`。以 `profiling_chunk_config` 为例：开启要求流水线并行 `PP > 1` 且与均衡调度互斥；最小块大于每步 token 预算时会被自动裁至预算值；即便未开启，传入的 `min_chunk`、`smooth_factor`、`max_fit_chunk` 仍须通过范围检查。

**第二道：平台前置校验与角色改写（`NPUPlatform.check_and_update_config`）**

平台先运行 `7` 个前置校验（runner、indexer-PP、routing replay、PCP/DCP、draft DCP、parallel、engram）以及量化检查与 `_fix_incompatible_config`，再调 `init_ascend_config`，随后按 [PD 分离](pd-disaggregation.md)角色改写部分开关（完整校验族见 [NPU 平台](npu-platform.md#校验与改写怎样影响执行)）：

- **PD 分离角色改写**：在预填充节点（`kv_producer`）上开启 `recompute_scheduler_enable` 会被忽略并打告警——平台将 `False` 写回嵌套字典 `vllm_config.additional_config["scheduler_config"]["recompute_scheduler_enable"]`，供后续拉起的 Worker 重建配置时读到关闭值（不直接修改当前进程已建好的 `AscendConfig` 实例）；非 `producer` / `consumer` 角色开启则直接抛 `ValueError`。
- **进程内单例复用守卫**：同一进程再次调用 `init_ascend_config` 时，若已有完整单例、绑定同一 `vllm_config` 对象且 `refresh` 为假，就会直接复用旧实例、跳过重新构造（`rl_config.enabled` 为真或 `rl_config` 非字典会强制置 `refresh=True`）。仅原地修改 `additional_config` 字典而不传 `refresh=True` 不会触发重解析；取配置时单例为空或缺守卫属性则抛未初始化错误。

## 省略 JSON 时，怎样核对最终生效值

启动命令省略 `--additional-config` 仅表示未从 CLI JSON 显式传参，仍须逐级核对默认派生、环境兜底、平台角色改写与下游消费者条件（例如共享专家数据并行会刷新序列并行 `enable_sp` 判定，PD 角色会改写重算调度）。历史 GLM 双机教程未传 JSON 时的默认派生分支与通用 CLI 参数对照见[双机关键参数各管哪一步](glm-5-3-flash-two-node.md#关键参数各管哪一步)。

不确定某个开关该写进环境变量还是 `--additional-config`、或担心组合后被静默重置时，可在下方调优旋钮雷达中按目标反查并实时模拟冲突：

```wiki-tool
tool: knob-radar
mode: minimal
preset: preset-legacy-docs-minefield
title: 昇腾三路配置入口与静默重置排雷雷达
summary: 按调优目标检索环境变量与 additional_config 键，实时模拟 extra="forbid" 拒收、退役环境变量与平台静默覆写
```

## 常见误解

- **“这段 JSON 是上游 vLLM 的功能，文档该在上游。”** 上游只提供容器并把非空字典纳入配置 hash（外加写入少数后端键），平台键与校验逻辑均定义在 `vllm-ascend`。
- **“环境变量和 JSON 是两条互不相通的路。”** `v0.30.0+` 仍对 `enable_flashcomm1` 与 `VLLM_ASCEND_ENABLE_FLASHCOMM1` 做逻辑或合并，排查时不能把两路当成绝对隔离。
- **“取不到配置是因为 JSON 写错了。”** `RuntimeError: Ascend config is not initialized` 是缓存为空或缺守卫属性导致的调用时机错误，并非 JSON 语法或字段错。
- **“同一个进程里配置只解析一次。”** 仅命中缓存且未触发刷新时复用；`refresh=True`、`rl_config.enabled=True`、绑定对象变更或缓存不完整都会触发重建。
- **“拼错键名总会报错，或者从不报错。”** 进入重构时 `extra="forbid"` 会当场拒收未知键，但命中缓存跳过重建、被工厂提前消费的兼容旧键，以及检测到 `vllm_omni` 时被过滤的未知顶层键属于例外。

## 生产边界与防坑速查表

| 症状 / 高频踩坑 | 真实根因与边界条件（`v0.30.0` 主基线） | 排查顺序与处置方式 |
| --- | --- | --- |
| **写了 `enable_flashcomm1: false` 依然生效** | 容器或终端遗留 `VLLM_ASCEND_ENABLE_FLASHCOMM1=1` / `true`，`derive_and_validate` 对两路做逻辑或（`or`） | 先检查进程实际 `env`，清除该环境变量后重启服务 |
| **启动直接报 `Extra inputs are not permitted`** | 子配置键误放到顶层、拼错键名或使用了已移除键，被 Pydantic `extra="forbid"` 拒收 | 对照当前版本 `ascend_config.py` 核对嵌套层级；注意装有 `vllm_omni` 时顶层未知键仅打告警不报错 |
| **传了旧环境变量（如 `VLLM_ASCEND_ENABLE_NZ`）毫无效果** | 旧版兼容环境变量已从 `envs.py` 退役并收归 `--additional-config` JSON 字段 | 改为在 JSON 中传对应键（如 `weight_nz_mode`、`enable_mlapo`、`enable_fused_mc2`、`msmonitor_use_daemon`） |
| **修改终端 `export` 或原地改字典后配置没变** | `_ASCEND_CONFIG` 构造完即定型；同一 `VllmConfig` 命中缓存会跳过重建 | 重启服务，或在编程调用中传 `refresh=True` 强制重解析 |
| **在 P 节点开重算调度无效果，或非 PD 节点直接启动失败** | `NPUPlatform` 对 `kv_producer` 告警并把字典里 `recompute_scheduler_enable` 重置为 `False`；非 PD 角色直接抛 `ValueError` | 仅在 PD 分离的 D 节点（`kv_consumer`）开启重算调度 |
| **改了一个无关 JSON 键后首次启动变慢** | 非空 `--additional-config` 整段参与 `VllmConfig.compute_hash()`，触发默认编译缓存换目录（不删旧产物） | 属预期行为，固定生产 JSON 键集合以复用编译缓存 |

## 对照源码

遇到“开关写了却没效果”或升级回归，按进程保留最终配置、安装文件路径与实际执行路径再对照启动命令（配置已开启、功能实际触发、指标改善是三次独立核对，见[版本与配置回归](inference-troubleshooting.md#版本与配置回归同一命令不等于同一路径)）。

### 怎么开

启动命令通过上游注册的 `--additional-config '{...}'` 传入 JSON，容器进入 `VllmConfig.additional_config` 并参与编译缓存 hash[C3]，上游也会写入少数后端选择键[C2]。平台钩子 `pre_register_and_update` 在解析阶段把 `ascend` 加入 `--quantization` 候选[C9]。进程内由 `init_ascend_config(vllm_config)` 构造单例、`get_ascend_config()` 读取、`clear_ascend_config()` 清缓存并连带调用 `clear_enable_sp()`[C7]；主调用点位于 `NPUPlatform.check_and_update_config` 与 `NPUWorker.__init__`[C11]。

### 会报什么错

- `RuntimeError: Ascend config is not initialized. Please call init_ascend_config first.`：取配置时单例为空或未通过完整性守卫，属于调用时机与进程初始化问题，非 JSON 错误[!]。
- Pydantic `ValidationError`（`extra="forbid"`）：重新构造时遇到未声明的额外键或非法类型（除工厂剥离的兼容旧键、`refresh` 与 `vllm_omni` 顶层过滤外）[C5]。
- `ValueError`（派生与平台阶段）：`profiling_chunk_config` 未满足 `PP > 1`、与 `enable_balance_scheduling` 冲突或参数越界；非 PD `producer`/`consumer` 角色开启 `recompute_scheduler_enable`[C10]。

### 源码位置

- **上游容器与 Hash**：`--additional-config` 注册与内部写键见 `arg_utils.py`[C1]，不透明字段与 `compute_hash` 见 `vllm.py`。
- **Pydantic 解析、派生与进程单例（`v0.30.0`）**：`AscendConfig` 12 组子配置、布尔转换、`derive_and_validate`（`VLLM_ASCEND_ENABLE_FLASHCOMM1` 逻辑或兜底）与 `init_ascend_config` 工厂见 `ascend_config.py`[C4][C6]；`enable_sp` 消费者覆写见 `utils.py`[C12]。
- **环境变量表与平台改写**：`envs.py` 14 条环境变量表（3 条带 `VLLM_ASCEND_` 前缀）与懒读 `__getattr__`[C8]；表外直读 `DYNAMIC_EPLB` / `EXPERT_MAP_RECORD` 见全局平台 patch 入口[C13]；离线核验底稿见快照[S14]。
- **口径说明**：子配置 `12` 组、环境变量 `14` 条（`3` 条带前缀）与 `7` 个前置校验均按 `v0.30.0`（`c09d3e20`）源码实点[D]；省略 JSON 仅证明未从 CLI 覆盖，最终生效值仍须结合派生与实机进程日志核对[I]。
