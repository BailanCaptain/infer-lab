---
id: npu-worker-lifecycle
title: NPUWorker 启动：一张卡按什么顺序准备好接请求
type: feature
legacyAnchors:
  ①-构造函数-__init__进程内打补丁注算子与卡型门禁: 拆解-v0300-冷启动六步权重分形转换与-7-类预热
  ②-init_device逻辑卡号偏移建组前快照与-npumodelrunner: 拆解-v0300-冷启动六步权重分形转换与-7-类预热
  ③-load_model分片读盘nd--nz-分形后处理与读取量算账: ③-权重分形后处理与读取量算账
  ④-determine_available_memory-与-enginecore-全局最小块对齐: 拆解-v0300-冷启动六步权重分形转换与-7-类预热
  ⑤-initialize_from_config一次切出物理缓存池清零元数据置池外: 拆解-v0300-冷启动六步权重分形转换与-7-类预热
  ⑥-compile_or_warm_up_model7-类预热机制与-aclgraph-录图收尾: ⑥-7-类预热机制与-acl-graph-录图收尾
  ⑥-7-类预热机制与-aclgraph-录图收尾: ⑥-7-类预热机制与-acl-graph-录图收尾
  硬件变体与跨架构边界npuworker310-与双机全案对照: 冷启动步骤在不同硬件与混合状态模型中怎样变化
origin: gap
summary: >-
  紧接插件注册、运行时补丁与 AscendConfig 配置定型之后，每张软件可见的 NPU 都会拉起一位执行大管家 NPUWorker（310P 为 NPUWorker310）。本页以 v0.30.0 为主基线，带你走完从空进程到正式接客的六步冷启动流水线、权重分形重排与 7 类预热机制。
aliases:
  - NPUWorker
  - WorkerBase
  - Worker 生命周期
  - worker 启动
  - 启动时序
  - Worker 启动顺序
  - init_device
  - load_model
  - initialize_from_config
  - compile_or_warm_up_model
  - 六步启动
  - load_format
  - load-format
  - '--load-format'
  - 权重加载格式
  - safetensors_load_strategy
  - '--safetensors-load-strategy'
  - trust_remote_code
  - '--trust-remote-code'
  - 模型解析
  - hf_overrides
  - model_impl
  - tokenizer_revision
  - code_revision
chapters:
  - '07'
order: 110
sources:
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L123-L992'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L1185-L1305'
  - 'vllm-ascend@c09d3e20:vllm_ascend/_310p/worker_310p.py#L34-L208'
  - 'vllm-ascend@c09d3e20:vllm_ascend/model_executor/warmup/kernel_warmup.py#L1-L53'
  - 'vllm-ascend@c09d3e20:vllm_ascend/utils.py#L369-L434'
  - 'vllm@ced6857a:vllm/v1/engine/core.py#L254-L384'
  - 'vllm-ascend@c09d3e20:docs/source/tutorials/models/Qwen3-Dense.md#L230-L355'
  - 'vllm-ascend@c09d3e20:docs/source/tutorials/models/Qwen3-30B-A3B.md#L235-L285'
  - 'vllm@ced6857a:docs/configuration/model_resolution.md#L1-L23'
  - >-
    raw:sha256-98d6d73e95b70ca222595dae1ec4a72589432e386f6e09b0ac90a1dc34696aef.md#L705-L873
  - >-
    raw:sha256-98d6d73e95b70ca222595dae1ec4a72589432e386f6e09b0ac90a1dc34696aef.md#L1452-L1462
verified:
  - releases/v0.30.0
evidence: C
relations:
  - to: hardware-devices
    kind: builds-on
    note: 先明确物理板卡、A3 双裸片与软件可见 NPU 的对应关系，才能看懂单卡 Worker 绑卡与 SoC 校验
  - to: memory-hierarchy-and-data-movement
    kind: builds-on
    note: 第③步权重冷启动涉及本地 SSD → 主机页缓存 / 锁页内存 → PCIe DMA → HBM 逐级搬运
  - to: cann-hccl
    kind: builds-on
    note: 第②步建立 TP/PP/DP/EP 通信域依赖 HCCL 与底层 CANN 运行时
  - to: engine-processes
    kind: builds-on
    note: Worker 是否作为独立子进程派生、每个 EngineCore 管几个 Worker，由执行器决定
  - to: platform-plugin-registration
    kind: builds-on
    note: Worker 子进程初始化先加载通用插件注册模型与加载器，再进入设备准备
  - to: npu-platform
    kind: builds-on
    note: NPUPlatform 按硬件画像选出 NPUWorker 或 NPUWorker310 并提前改写块长与图配置
  - to: ascend-patch-system
    kind: builds-on
    note: 第①步构造函数在当前进程内打 worker 层补丁，生效范围受进程边界约束
  - to: ascend-config-system
    kind: builds-on
    note: 第①步在 Worker 进程内独立初始化 AscendConfig 缓存，后续加载与预热直接消费它
  - to: vllm-platform-interface
    kind: builds-on
    note: 上游执行器通过平台契约查询 worker_cls，才定位到昇腾侧的 NPUWorker 或 NPUWorker310
  - to: kv-cache-spec
    kind: builds-on
    note: 第④步上报状态规格、第⑤步分配物理缓存张量时，每层每页的字节与形状由规格决定
contradicts: []
updated: '2026-12-03'
rawSources:
  - >-
    raw/sha256-2591dc384678a937fe68a029644482014f40962be3f0c3e3f16bc30685fc3704.md
  - >-
    raw/sha256-ce73fe4f9a70a8b33634bccdddc0b84b99c25b5c54958d90f8c18d317dea45da.md
  - >-
    raw/sha256-98d6d73e95b70ca222595dae1ec4a72589432e386f6e09b0ac90a1dc34696aef.md
---

在上一页 [Ascend 配置系统](ascend-config-system.md) 中，命令行参数、`--additional-config` 与环境变量已经合力定下了配置单，[Patch 机制](ascend-patch-system.md)也替上游模块拨好了道岔。现在真正敲下 `vllm serve`（详见[容器镜像、核心环境变量与 vllm serve](ascend-env-and-serve.md)），平台类 [NPUPlatform](npu-platform.md) 会给每一张软件可见的昇腾 NPU 指派一位驻场大管家——**`NPUWorker`**（推理卡 `Atlas 300I DUO / 200I Pro` 则指派专属子类 `NPUWorker310`）。

从空进程被拉起到终端最终刷出 `Application startup complete.` 正式开门接客，中间动辄等待几十秒到几分钟。这段时间里，每张卡都在按一条丝毫不能颠倒的**六步冷启动流水线**干重活。本页以 `vLLM Ascend v0.30.0` 及标准标尺 `Qwen3-8B`、`Qwen3-30B-A3B` 为主线，带你逐站看懂每张卡怎样一步步武装完毕。

## 一张卡上的 Worker，启动时按什么顺序做准备？

正式进场前，先认清全程登场的四个角色：

- **KV cache（键值缓存）**：把对话里已经算过的历史键值向量存进显存，避免生成每个新字都把前文重算一遍（见 [KV cache](kv-cache.md)）。
- **通信组（HCCL 域）**：多卡协同推理时，约定哪几张卡通过昇腾集合通信库 **HCCL** 互相收发张量（见[通信基础](collective-communication.md)与 [CANN 与 HCCL](cann-hccl.md)）。
- **录图（ACL Graph）**：把单步神经网络前向的算子序列提前“录成录像带”，线上逐词生成（decode）时遇到相同批大小直接按录像回放，省去 CPU 逐个派发算子的开销（见[图执行](graph-mode-layer.md)与 [ACL Graph](acl-graph.md)）。
- **EngineCore（引擎核心）**：总控调度进程，负责统一收发请求、收集各卡剩余显存、拍板全局 KV 块数并管理逻辑块号表。

每张 NPU 卡上的 `NPUWorker` 都沿着同一条六步走廊前进：**① 进程内打补丁、注算子、立配置 → ② 绑卡拍显存快照、跨卡建通信组 → ③ 读盘装权重并做分形重排 → ④ 拿假数据试跑摸清显存峰值并上报预算 → ⑤ 按统一块数一次性切出物理 KV 缓存池 → ⑥ 跑预热并录制 ACL Graph 静态图**。

```wiki-diagram
file: worker-lifecycle
```

看这张泳道图能抓住两条主脉：前半程 ①–③ 由每个 Worker 子进程包装器（`WorkerProc`）自己顺次跑完；后半程 ④–⑥ 改由 `EngineCore` 跨卡广播统一指挥。中间横着**两道必须全组齐步走的跨卡栅栏**：

- **栅栏 1（第②步 HCCL 通信组握手）**：多卡建通信域就像开会点名，必须等组内每一张卡都报到才能完成握手。只要有一张卡慢起、网络不通或进程卡死，同组其余卡就会全员停在这一步干等。
- **栅栏 2（第④步与第⑤步之间 `EngineCore` 全局木桶对齐）**：每张卡各自试跑完，上报本卡每层缓存规格和可用字节预算。接下来分三步走：① `EngineCore` 先预留 1 块空块余量，校验当前显存至少装得下 1 条满长（`max_model_len`）请求；② 按整份预算算出各卡各自能切多少块 $n_r$，**取全组最小值** $\min_r(n_r)$ 作为统一块数，把富余卡多算出的空间按比例缩回，再发回给每张卡在第⑤步切**物理缓存池**；③ 六步收尾后，`EngineCore` 在调度器侧建起唯一的**逻辑块号池**（`BlockPool`），弹出 0 号永久空块（`null_block`）。同一 **tensor parallel（TP，把同一层的矩阵拆到多卡并行算）** 组内每卡布局完全一致；**pipeline parallel（PP，按层段接力）** 各段层结构不同时，单块字节允许不同。

Worker 是逻辑角色而非死板的进程数：单卡（`uni` 执行器）默认和 `EngineCore` 住在同一个进程里，多卡（`mp` 多进程执行器）则是每张 NPU 独占一个子进程（见[执行器与进程边界](engine-processes.md#executor-决定-worker-是不是独立进程)）。六步走完后，线上每步怎样由 `EngineCore` 派活给 Worker 里的运行器（[ModelRunner](npu-model-runner.md)），见[请求调用链](request-call-chain.md)。

## 为什么顺序一步都不能换？冷启动耗时花在哪？

vLLM V1 的物理 KV 缓存池就像盖房子前一次性浇筑好的承重地基——启动时切多大就定死多大，运行期不会动态扩容。正因为前一步的产出是后一步的硬入参，六步顺序一步都不能颠倒。下图左侧画出六步刚性产物链，右侧用时间轴对比默认串行启动、读盘期开启后台预热重叠，以及 [RFork](rfork.md)（跨实例直接借用显存权重的热启动）三条路径：

```wiki-diagram
file: worker-life-fig-dependency-chain
```

随便把哪两步对调，代码都会立刻撞墙：

| 假设把这两步对调 | 现实里为什么绝对走不通 |
| --- | --- |
| **先建 `ModelRunner`，再做第②步选卡（`init_device`）** | `NPUModelRunner` 构造时就要绑定具体卡号 `self.device` 并查询硬件能力，选卡前设备句柄还不存在 |
| **先装权重，再做第①步打补丁注算子** | 建模型层依赖已经注册好的昇腾自定义算子和本进程 `AscendConfig` 缓存，缺了它们模型连构造都过不去（见[进程与补丁](engine-processes.md#补丁和配置为什么要每个进程各做一遍)） |
| **先切物理 KV 池，再跑第④步 `determine_available_memory`** | 物理池能切多少块，全靠第③步实测权重体积与第④步最大批试跑（`profile_run()`）峰值扣减后的剩余字节决定，没试跑根本不知道剩多少 |
| **先录图（`capture_model`），再装权重或建 KV 池** | 录图必须真实跑通一遍前向计算——没权重算不出数，没物理 KV 池无处写缓存；而且图池吃的是 KV 预算之外的余量，只能等切完池后再录 |

冷启动之所以要等几十秒甚至几分钟，本质上是在**把线上首条请求会卡顿的重活全部搬到启动期一次性还清**：第③步要从磁盘搬运几十 GiB 的 `safetensors`（安全张量格式权重文件）进高带宽显存（HBM，物理链路见[存储层级与数据搬运](memory-hierarchy-and-data-movement.md)），并把符合条件的矩阵重排成贴合昇腾矩阵计算核的分形排布 **`FRACTAL_NZ`**（源码注释提示单进程首次触发格式转换的惰性初始化约 15～19 秒；`Ascend 910B3` 微基准实测首次 `7.1618 s`、第二次仅 `0.0007 s`）；第④步用假数据真跑最大批前向兼做首次编译；第⑥步还要把各档批大小的执行图录好。只要批量上限、图模式、并行切分或量化方案改动了任意一项，这套预算和录像带就得从头重走一遍（第④步详细显存扣减见下一站 [KV cache 显存预算](kv-cache-memory-profiling.md)，运行期借块还块见 [KV 块分配](vllm-kv-block-allocation.md)）。

## 装权重之前，怎样知道要构造哪一种模型？

模型目录里躺着三种文件：结构说明书（`config.json`）、数值权重（`*.safetensors`）和分词词典（`tokenizer.json` 等）。很多初学者以为只要模型目录指对了，后面就自然水到渠成——实际上“把模型跑起来”背后藏着**四项彼此独立的选择**。结构配置往往在创建 Worker 之前就已读好，Worker 到第③步只需按敲定的配置类与模型类搭起网络空壳、往里灌权重；而分词器只留在文本入口进程把用户输入切成整数编号，绝不是每张 NPU 各背一份：

```wiki-diagram
file: model-resolution-flow
```

对照上图，四项选择各自把一道关：

| 选择维度 | 看什么做决定 | 选对这一项后，还差什么才能跑通 |
| --- | --- | --- |
| **1. 配置类** | 读 `config.json` 里的 `model_type` 查内置登记类或 Hugging Face `AutoConfig`（本地直读，远端按 `revision` 先查缓存再访 Hub） | 此时只拿到层数、隐藏维、头数等图纸参数，还没建任何网络层，也没读一个字节权重 |
| **2. 执行实现类** | 读 `architectures` 查运行时 `ModelRegistry`（受 `--model-impl` 的 `auto` / `vllm` / `transformers` 与昇腾插件注册表共同决定） | 目标 Python 类能成功导入，且算子支持当前昇腾卡型与并行配置 |
| **3. 权重读取路径** | 加载器按模型来源、`revision` 与 `--load-format` 筛选分片文件，再按 `--safetensors-load-strategy` 决定读盘策略 | 文件里的张量名、形状和量化精度必须与模型类的参数加载器严丝合缝，再做布局后处理 |
| **4. 分词器（tokenizer）** | 独立的 `--tokenizer`、`--tokenizer-revision` 与 `--tokenizer-mode`（不传时默认跟随模型目录与修订） | 切出的 token 整数编号、特殊符号和聊天模板必须和训练词向量表的行号完全对齐 |

模型解析踩坑时，记住三条硬边界就能少走大半弯路：

- **覆盖架构名不会自动改造权重形状**：如果魔改仓库漏写了 `architectures` 字段，你可以用 `--hf-overrides` 指定等价实现（例如官方示例对 GPT-2 同构的 `Cerebras-GPT` 传入 `{"architectures": ["GPT2LMHeadModel"]}`）。但这个参数只管“实例化哪段代码”，绝不会把不兼容的权重矩阵强行重排成另一种结构；如果覆盖的是 `model_type`，更会直接改变第一步选用的配置类。
- **单换分词器不会重排词向量矩阵**：举个直观例子，假设模型训练时把“猫”放在第 `7` 行，对应词向量表 `embed_tokens` 的第 `7` 行；如果你硬换了一个把“猫”编成 `12` 的分词器，哪怕两张词表总行数一模一样、启动完全不报错，模型查到的也是牛头不对马嘴的第 `12` 行向量（详见 [token 与词向量](token.md)）。
- **`auto` 后端回退有严格门槛**：`--model-impl auto` 优先命中原生注册表（包括 `vllm-ascend` 注册的昇腾模型类）；只有当原架构压根没登记、且通过后端兼容检查时，才会尝试回退到 `Transformers` 后端。如果原生类已经选中、只是中途因权重名失配或设备算子缺失报错，`auto` 不会自动帮你切后端兜底。

## 拆解 v0.30.0 冷启动六步、权重分形转换与 7 类预热

把多进程执行器（`mp`）下每一步的指挥者、核心动作与验收日志排成一张全景表（单卡 `uni` 只是把六步放进 `EngineCore` 同进程内顺次调用）：

| 阶段 | 驱动方与方法 | 核心动作 | 关键产物与日志里程碑 |
| --- | --- | --- | --- |
| **① 构造与补丁** | `WorkerProc` → `__init__` | 打 worker 补丁、注册融合与昇腾自定义算子（`CustomOp`，A2/A3 另载算子加速库 ATB 扩展）、建本进程 `AscendConfig`，并校验安装包编译芯片代号（SoC）与真机一致 | 补丁与配置就绪；装错芯片包直接抛 `RuntimeError`，未编自定义核打告警 |
| **② 绑卡与建组** | `WorkerProc` → `init_device` | 选定本卡 `device` 并清缓存，在**建组前**拍显存快照验空闲 $\ge M_{\text{total}} \times u$（默认 $u=0.92$）；用 `"hccl"` 建张量并行 TP、流水并行 PP、数据并行 DP、专家并行 EP 与计算通信融合 MC2 域，注线性注意力算子（FLA）并建模型运行器（一代 MRV1 或二代 MRV2） | 设备句柄、通信组与运行器就绪；空闲不足当场抛 `ValueError` |
| **③ 读盘与分形** | `WorkerProc` → `load_model` | 在显存计量器内建参数空壳、按分片读入 `safetensors`，调用 `process_weights_after_loading` 做 `ND → FRACTAL_NZ` 分形重排与延迟注意力初始化 | 常驻权重与 `model_memory_usage`；打印 `Checkpoint size:` 与加载耗时（MRV1 报 `GB`，MRV2 报 `GiB`） |
| **④ 试跑与对齐** | `EngineCore` → `determine_available_memory` | 上报缓存规格并跑最大批 `profile_run()` 摸清图捕获前峰值（手传 `--kv-cache-memory-bytes` 仍照跑以完成首次编译）；`EngineCore` 预扣 1 空块验 `max_model_len`，再按整预算取全局最小块数 | `Available KV cache memory: ... GiB` 与全组对齐的 `KVCacheConfig` |
| **⑤ 切物理池** | `EngineCore` → `initialize_from_config` | 初始化 KV 传输连接器，按统一配置一次性切出本卡物理 KV 张量池，并按需在睡眠池外建回收块清零元数据 | 物理 KV 张量池就位（逻辑 `BlockPool` 与 0 号空块随后在 `EngineCore` 调度侧建立） |
| **⑥ 预热与录图** | `EngineCore` → `compile_or_warm_up_model` | 按开关与硬件能力跑预热，非即时执行下调 `capture_model()` 分桶录图；完整量测路径打印 `Actual usage:` 四项账单与 `150 MiB` 建议值，最后跑 ATB 收尾预热、CPU 绑核并重置随机种子 | `Graph capturing finished`、`Actual usage:` 与 `init engine ... took` |

这六步里有三个工程细节最值得留意：

- **为什么显存快照必须拍在建 HCCL 通信组之前（第②步）？** 因为通信组一旦握手成功，HCCL 就会在显存里占掉几百 MiB 通信缓冲。快照拍在建组前，这部分通信显存才能如实落进第④步的“非 Torch 净增量”里，避免后续记账漏算或重复扣减。另外，单机多 DP 下按本机序号偏移 `local_rank`，仅在非 Ray/外部启动器且未预分配设备列表时触发（`EngineCore` 之间的 CPU 控制组由引擎侧单建，见 [Data Parallel](data-parallel.md)）。
- **睡眠模式为什么把清零元数据专门放在睡眠池外面（第③⑤步）？** 开启 `enable_sleep_mode` 时，权重装进 `CaMemAllocator(tag="weights")`（单进程限单实例），KV 缓存本体装进 `tag="kv_cache"`，休眠时可以把这两块显存安全卸载腾空；但回收块清零元数据 `_init_kv_zero_meta` 需要在唤醒后维持结构指针（`v0.30.0` 下启用 MRV2，或 MRV1 叠加 Mamba 状态空间线性层与 Eagle3 投机草稿头且投机步数 `> 1` 时触发），所以必须放在睡眠池外。若启用了 `"dspark"` 投机方法配合稀疏融合注意力（SFA），第⑤步建连接器前还会先登记草稿层名；开在线强化学习（RL）权重同步时第③步另建 `WeightTransferEngine`。
- **全局木桶收口公式（第④步）**：`EngineCore` 收到各卡块数 $n_r$ 后取最小值 $N_{\text{blocks}} = \min_r(n_r)$，把富余卡同步收缩到 $N_{\text{blocks}} \times B_r$（$B_r$ 为该卡单块字节数，PP 不同阶段可不同）；单池均质且无额外缩放覆盖时就是直观的整除取小：

$$N_{\text{blocks}} = \min_{r}\,\bigl\lfloor M_{\text{KV}}^{(r)} / B_r \bigr\rfloor$$

### ③ 权重分形后处理与读取量算账

权重从硬盘搬上 NPU 后，并不能总是按原来的多维数组（`ND`）直接高效开算——昇腾芯片的矩阵计算核（Cube）更偏好把矩阵切成固定大小的分形砖块 **`FRACTAL_NZ`** 存放（见[张量存储布局](tensor-layout.md)）。加载收尾时，`maybe_trans_nz`（底层调用 `torch_npu.npu_format_cast`）负责这步格式重排，由 `--additional-config` 里的 `weight_nz_mode` 控制范围：

- **`1`（`v0.30.0` 默认）**：只转换 8 位整型（`INT8`）等量化权重，16 位脑浮点（`BF16`）与 16 位半精度浮点（`FP16`）权重保持 `ND`；
- **`0`（关闭）**：完全不转 `NZ`（仅当 `rl_config.enabled=true` 时会自动强制置 `0`）；
- **`2`（全转）**：连 `BF16` / `FP16` 浮点权重也一并重排为 `NZ`（如 `Qwen3-30B-A3B` 官方教程显式传入 `{"weight_nz_mode": 2}`）。

多卡读盘算账时，新手常把**逻辑扫描量**和**真实磁盘 I/O**混为一谈。默认关闭专家文件过滤（`enable_ep_weight_filter=False`）时，每张卡都会把整组主权重分片扫一遍、只留本卡负责的那份。若同一套主权重被扫描 $k$ 遍，逻辑扫描量是 $V_{\text{scan}} = k \times S_{\text{ckpt}}$；若挂了独立草稿模型包，则单卡逻辑扫描量是 $S_{\text{main}} + S_{\text{draft}}$。但在同一台宿主机上，第一张卡读过的分片会直接留在操作系统的**页缓存（Page Cache）**里，同机其他卡后续读取几乎全部命中主机内存，不会把物理 SSD 读上好几遍（详见[宿主机内存底座与静态大页](host-memory-and-hugepages.md)）。

用本站两把标准标尺对照一下单卡与四卡的真实账目（`Qwen3-30B-A3B` 总参 `30.532B`，128 个路由专家按 `EP4` 每卡分 32 个，采用权重与激活均量化为 8 位的 **`W8A8`** 方案，纯 1 字节基尺约 `28.44 GiB` / 单卡 `7.11 GiB`；表中 `约 30.0 GiB` 与 `约 7.8 GiB/卡` 为计入未量化浮点层、32 位单精度浮点（`FP32`）缩放系数与非均分副本后的教学示意数；走热启动 [RFork](rfork.md) 虽省掉常规读盘，但 W8A8 在请求租约前仍须在本地空参上补完 `NZ` 后处理）：

| 标准标尺部署 | 模型参数与并行切分 | 整包文件量 $S_{\text{ckpt}}$（示意） | 单卡驻留 $M_{\text{weights}}$（示意） | 读盘与后处理关键特征 |
| --- | --- | --- | --- | --- |
| **`Qwen3-8B` 单卡（`BF16`）** | `8.2B` 总参，`TP1` 整份驻留 | 约 `15.3 GiB`（910B3 实测 `15.29 GiB`） | 约 `15.3 GiB` | 默认 `weight_nz_mode=1` 下 `BF16` 保持 `ND`；显式设 `2` 才触发 `FRACTAL_NZ` 重排峰值 |
| **`Qwen3-30B-A3B` 四卡（`W8A8`）** | `30.532B` 总参（`128` 路由专家），`TP4 + EP4`（每卡 `32` 专家） | 约 `30.0 GiB`（纯 1B 基尺 `28.44 GiB`） | 约 `7.8 GiB` / 卡（纯均分基尺 `7.11 GiB`） | 默认各卡扫主包保留本卡分片（叠独立草稿包另扫 $S_{\text{draft}}$）；`W8A8` 默认转 `NZ` 且缩放系数存 `FP32` |

### ⑥ 7 类预热机制与 ACL Graph 录图收尾

物理 KV 池切好以后，引擎进入最后一站：把算子编译、格式转换惰性初始化与静态图录完，确保第一条真实用户请求进来就能直接跑出稳态低延迟（底层异步下发流水与分配器详见[昇腾算子下发流水与运行时调优](ascend-runtime-and-tuning.md)）。把第③步读盘期可选开启的后台重叠线程也算在内，`v0.30.0` 冷启动链路一共提供 **7 类按条件触发的预热机制**：

| 预热类别 | 触发位置与开关 | 干什么活与硬件门禁 |
| --- | --- | --- |
| **1. 早期 NZ 分形转换预热** | 第③步 `load_model` 开头；`enable_early_nz_warmup`（默认 `False`） | 后台线程构造 `256×256` `int8` 临时张量跑一次 `maybe_trans_nz` 并同步，把首次格式转换惰性开销藏进读盘期；返回前有限超时等待（超时只打告警） |
| **2. 编译区间尺寸假前向** | 第⑥步开头；读取 `compile_sizes` 与 `compile_ranges` | 非即时执行下剔除 `cudagraph_capture_sizes` 已覆盖档位、补齐区间右端点，从大到小跑 `_dummy_run(size)`；`enforce_eager` 下仅跑显式 `compile_sizes` |
| **3. Triton 拒绝采样预热** | 第⑥步 `kernel_warmup`（开 `enable_early_kernel_warmup` 可提前至第③步后台线程） | `HAS_TRITON` 为真时预编译 `rejection_sampler_triton_warmup`（`310P` 无 Triton 跳过整组 4 项） |
| **4. Triton 采样惩罚项预热** | 第⑥步 `kernel_warmup`（支持第③步后台线程重叠） | `HAS_TRITON` 为真时预编译 `penalties_triton_warmup`，防止带频率惩罚的首条请求卡顿 |
| **5. Triton RMSNorm 预热** | 第⑥步 `kernel_warmup`（支持第③步后台线程重叠） | `HAS_TRITON` 为真时预编译 `triton_rms_warmup` 归一化算子 |
| **6. Triton Indexer 预热** | 仅在第⑥步常规 `kernel_warmup` 执行（不在第③步早期线程名单内） | `HAS_TRITON` 为真时预编译稀疏注意力索引器 `indexer_triton_warmup` |
| **7. ATB 矩阵乘收尾预热** | 第⑥步录图之后；硬件具备 `ATB_WARMUP` 能力位时自动跑 | 跑一次极小尺寸 `torch_npu._npu_matmul_add_fp32`，避免首条真实请求写缓存（`ReshapeAndCache`）时延抖动；`NPUWorker310` 覆写为空操作跳过 |

前 6 类预热跑完后，只要没开 `enforce_eager` 且图模式不是 `NONE`，Worker 就会调用 `model_runner.capture_model()` 逐档录制执行图。**录图吃的显存来自切完 KV 池后的卡上预算外余量**（自动比例路径下即 $(1 - u) \times M_{\text{total}}$ 扣除建池前残留占用）。随后在完整量测路径打印 `Actual usage:` 四项账单与 `150 MiB` 裕度建议值，最后依次收尾：跑 `_warm_up_atb()`、做 CPU 亲和绑核（`enable_cpu_binding` 默认 `True`；开 `engram_config.cpu_offload` 时关闭跨非一致性内存访问节点 NUMA 迁页，见 [CPU 绑核](cpu-binding.md)）并重置随机种子。

### Ascend 910B3 冷启动微基准与阶段耗时底盘

冷启动每段究竟花掉多少秒？在单卡与八卡 `Ascend 910B3`（`v0.30.0`，完整档案见 [Ascend 910B3 真机实测基线](../sources/ascend-910b3-measured-baseline.md)）上，实测把冷启动耗时账单拆解到了秒级：

| 测量项（`Ascend 910B3` · `v0.30.0`） | 实测耗时 | 物理根因与调优启发 |
| --- | ---: | --- |
| **8 进程并发 Python 栈导入（无 `.pyc` → 预编译 `.pyc`）** | `24.311 s` → **`12.598 s`** | 提前编好 `.pyc` 字节码直接省掉 **`11.713 s`** 多进程并发解析源码开销 |
| **`torch.npu.set_device` + 首次 vs 二次 `npu_format_cast(NZ)`** | `1.9103 s` + **`7.1618 s`** vs **`0.0007 s`** | 首次 `FRACTAL_NZ` 转换承担一次性惰性初始化，后续每次仅 `0.7 ms` |
| **第④步 `Memory profiling`（`Qwen3-8B` `TP=4`）** | 约 **`56 s`**（`55.59 ~ 56.60 s`） | `TP=1..8` 跨度 `49.13 ~ 61.60 s`，含最大批假输入前向与首次图外准备 |
| **编译阶段 `torch.compile`（`Qwen3-8B` `TP=4`）** | 约 **`43 s`**（`42.48 ~ 43.13 s`） | `DEBUG` 与 `INFO` 共用缓存根目录但提前编译缓存键（AOT key）不同，两轮均跑约 `43 s` 编译 |
| **第⑥步 `ACLGraph` 捕获（`Qwen3-8B` `TP=4`）** | **`35 ~ 40 s`**（`INFO` `35 s` / `DEBUG` `40 s`） | `TP=1..8` `INFO` 跨度 `22 ~ 36 s`；`EngineCore` 汇总 `init engine` 耗时 `102.43 ~ 115.24 s` |

这里藏着一个非常隐蔽的调优误区：**纯 `BF16` 模型千万别盲目打开 `enable_early_nz_warmup`**。这个开关会在后台线程里建一块 `256×256` 的 `int8` 临时张量跑一次 `maybe_trans_nz` 来提前热身格式转换；但标准 `BF16` 模型（如 `Qwen3-8B`）在默认 `weight_nz_mode = 1` 下根本不转 `NZ`，强行打开只会让后台白做一次无收益的初始化、白白制造资源争用。它只适合 `W8A8` 量化或显式设 `weight_nz_mode = 2` 等真正触发 `NZ` 重排的部署。

## 冷启动步骤在不同硬件与混合状态模型中怎样变化

无论换什么昇腾卡型还是跨机复杂混合模型，六步先后骨架都不变，只在关键节点替换内部实现。先看 `Atlas 300I DUO / 200I Pro` 专属子类 **`NPUWorker310`** 的五处定制：

| 受影响步骤 | `NPUWorker310` 专属行为 | 使用者必须遵守的边界 |
| --- | --- | --- |
| **② 选卡与运行器** | 共享主机内存（Root Complex，简称 RC）模式改用宿主机内存估算可用空间；设 `jit_compile=False` 并建 `NPUModelRunner310` / `V2` | 与 A2/A3 的纯独立 HBM 查询路径不同 |
| **③ 权重与精度** | 硬件画像设 `FORCE_NZ`，强制把二维及以上支持矩阵转 `FRACTAL_NZ` | 不支持 `BF16`，浮点必须显式传 `--dtype float16` |
| **④ 显存折半** | RC 模式按 `(requested_memory - (vm.total - vm.available)) // 2`、独立卡按扣减后余量 `// 2` 折半并打印 `(halved for workspace)` | 强制给算子工作区留一半空间，可用 KV 块数减半 |
| **⑥ 预热与图限制** | 无 Triton 编译器且不支持 `npugraph_ex`；`kernel_warmup` 直接返回 | 必须关闭 `enable_npugraph_ex` |
| **⑥ ATB 预热** | `_warm_up_atb` 覆写为空操作（叠加能力位门禁双重兜底） | 自动跳过收尾矩阵乘预热 |

如果是同时带有稀疏多头潜在注意力（MLA）、线性注意力（KDA）与多词预测（MTP）草稿头的跨机混合模型（例如历史双机 16 卡 `GLM-5.3-Flash` 的两遍逻辑遍历、128 + 8192 双档试跑与主草分治录图），完整冷启动实录已集中归档于 [GLM-5.3-Flash 分册六：冷启动接线、Patch 与三项显存扣减](glm-5-3-flash-ascend-runtime.md#冷启动插件接线关键-patch-与三项显存扣减) 及 [双机启动时发生了什么](glm-5-3-flash-two-node.md#启动时发生了什么)。

## 常见误解

先对照下方五步生命周期轴与双卡 `100/80 → 80` 木桶收口图把冷启动次序和预算边界钉死（图内聚焦显存与设备动作的 5 个节点，略去第①步纯 Python 构造补丁），再逐条排雷：

```wiki-diagram
file: worker-life-fig-myths
```

- **“启动是先切好 KV 池再装权重，把 `--gpu-memory-utilization` 拉到 `0.98` 能多塞 KV 块。”** 错。必须先走完启动快照、装权重与 `profile_run()` 实测后再切 KV 池；最后的 `capture_model()` 录图吃的是预算外 $1 - u$ 余量，拉到 `0.98` 极易在录图期直接显存溢出（OOM）。
- **“多卡里哪张卡空闲显存多，多出来的 KV 块就能单独接客。”** 错。`EngineCore` 按全组最紧木桶取 `min_num_blocks` 同步收口——只要组内任意一张卡被残留进程吃掉几 GiB 显存，整组所有卡的 KV 池都会跟着一起缩水。
- **“权重加载只是原样搬进 HBM，不会额外抬高加载峰值。”** 错。触发 `FRACTAL_NZ` 分形重排（`W8A8` 默认、模式 `2` 连浮点也转、`310P` 强制转）时，重排与对齐临时缓冲会阶段性抬高加载期显存峰值。
- **“`--load-format dummy` 能拉起服务，就说明权重包没问题。”** 错。`DummyModelLoader` 只填随机占位权重，压根不校验真实权重文件与张量名完整性，只能用来摸显存水位或跑吞吐压测，严禁拿来做精度验收。
- **“手传 `--kv-cache-memory-bytes` 就能跳过第④步试跑加速启动。”** 错。显式字节预算只跳过自动比例扣减，`profile_run()` 依然照跑以完成首次图外编译；填得比物理空闲还大只会在第⑤步切张量时直接爆显存。
- **“录好了图线上每步都走图回放；`sleep_mode` 只在休眠那一刻生效。”** 均错。`FULL_DECODE_ONLY` 只回放纯 decode 步，混入 prefill 或任一 DP 副本失配都会整步退回逐算子执行（见 [ACL Graph](acl-graph.md)）；开启 `enable_sleep_mode` 从第③步装权重与第⑤步建 KV 池开始就会把张量装进 `CaMemAllocator` 专用池。

## 生产边界与防坑速查表

| 症状 / 卡住阶段 | 真实根因与边界条件（`v0.30.0` 主基线） | 首查证据与处置方式 |
| --- | --- | --- |
| **第①步报 `RuntimeError` 或自定义核告警** | 安装的 `vllm-ascend` 轮子包编译芯片代号（SoC）与真机不匹配，或镜像未编译自定义算子核 | 核对 `check_ascend_device_type()` 与镜像芯片型号（910B/A3/310P）及 `COMPILE_CUSTOM_KERNELS` |
| **第②步卡死不动或报 `Free memory ... less than desired`** | 卡死多因同组某张卡掉队导致 HCCL 握手（栅栏 1）一直等待；报错则是建组前快照发现同卡有杂进程占走了超过 $1 - u$ 的显存 | 查 `npu-smi info` 清杂进程，核对 `ASCEND_RT_VISIBLE_DEVICES` 与多卡网络连通 |
| **第③步报架构/格式/多线程策略错** | 缺 `architectures` 或错用未注册 `--load-format`；开启 `enable_multithread_load` 时只允许省略策略或 `lazy`，配 `eager`/`prefetch`/`torchao` 会直接报错 | 核对 `config.json`、`--load-format` 与 `--safetensors-load-strategy`；容器用 `prefetch` 须同步看宿主机容器资源控制组（cgroup）内存上限 |
| **第④步报 `Error in memory profiling`** | 同卡其他进程在试跑窗口内释放了显存，导致试跑后空闲显存反大于等于启动快照，触发严格递减断言 | 隔离同卡独占设备或错峰拉起，详解见[空闲显存变多为何失败](kv-cache-memory-profiling.md#空闲显存变多为什么量测反而失败) |
| **第⑥步录图期 OOM 或报错难定位** | 预算外 $1 - u$ 余量被挤干，无法承接 `capture_model()` 录图显存；或某档图捕获算子异常 | 先临时加 `--enforce-eager` 跳过录图隔离算子问题；若确认余量不足，调低 `--gpu-memory-utilization` 或缩减 `cudagraph_capture_sizes` |
| **升级 `v0.30.0 → v0.32.0rc / v0.34.0` 后找不到 `early_kernel_warmup`** | `v0.32.0rc+` 将预热体系重构为声明式 `JitWarmupRegistry` 并移除 `early_kernel_warmup.py`，`nz_warmup` 迁入 V2 runner | 核对文末四版本矩阵，改用新版声明式 JIT 预热配置而非旧模块路径 |

## 对照源码

### 怎么开

冷启动六步没有总开关，每次拉起服务都会按序走完；可用下方 `v0.30.0` 模板调优加载与预热，并按里程碑过滤启动日志：

```bash
# 1. Atlas A2/A3 四卡拉起 Qwen3-30B-A3B：浮点/量化全转 NZ + 加载期后台预热重叠
export ASCEND_RT_VISIBLE_DEVICES=0,1,2,3
vllm serve /path/to/Qwen3-30B-A3B-W8A8 \
    --served-model-name qwen3 \
    --tensor-parallel-size 4 \
    --enable-expert-parallel \
    --quantization ascend \
    --load-format auto \
    --safetensors-load-strategy prefetch \
    --gpu-memory-utilization 0.90 \
    --compilation-config '{"cudagraph_mode":"FULL_DECODE_ONLY"}' \
    --additional-config '{"weight_nz_mode":2,"ascend_warmup_config":{"enable_early_nz_warmup":true,"enable_early_kernel_warmup":true}}'

# 2. 按冷启动顺序抽取权重加载、KV 预算、预热与图捕获四道日志里程碑
grep -E "Checkpoint size:|Loading model weights took|Model loading took|Available KV cache memory:|Triton kernel warmup|Graph capturing finished|Actual usage:|init engine" serve.log
```

- **模型解析与加载器参数**：`--hf-config-path`（改配置来源不改主权重）、`--config-format`（探测 HF/Mistral 配置，独立于 `--load-format`）、`--hf-overrides`（覆写 `architectures`/`model_type` 不重排权重 [S9]）、`--model-impl`（`auto` / `vllm` / `transformers`）、`--tokenizer` / `--tokenizer-revision` / `--code-revision`（不可替代 `--trust-remote-code`）。`--load-format` 默认 `auto` 按 `consolidated*.safetensors` → `*.safetensors` → `*.bin` 探测，且显式 `safetensors` 禁止回落 `pt`；内置注册表含常规（`auto`/`hf`/`safetensors`/`pt`/`mistral`）、变体（`npcache`/`fastsafetensors`/`instanttensor`，其中 `instanttensor` 为 CUDA 专用）、专用/缓存（`tensorizer`/`sharded_state`/`runai_streamer*`/`modelexpress`/`ipc_cache`）与占位（`dummy`）；自定义格式如 [RFork](rfork-startup.md) 经插件 `register_model_loader` 注册。`--safetensors-load-strategy` 缺省在网络/并行文件系统（NFS/Lustre）且整包 `<= 90%` 主机内存时自动预读，否则走内存映射（`mmap`）。

### 源码位置与证据索引

- **`v0.30.0` 六步主体与 `NPUWorker310`**：`vllm_ascend/worker/worker.py#L123-L992` 涵盖 ① `__init__`、② `init_device`、③ `load_model`、④ `determine_available_memory` 与 ⑥ `compile_or_warm_up_model`（注意文件内方法书写顺序不等于运行顺序）[C1]；⑤ `initialize_from_config` 与 `_warm_up_atb` 见 `worker.py#L1185-L1305` [C2]；`NPUWorker310` 定制见 `vllm_ascend/_310p/worker_310p.py#L34-L208` [C3]。
- **预热、分形转换与上游驱动**：预热入口见 `kernel_warmup.py#L1-L53` [C4]；分形转换 `maybe_trans_nz` 见 `utils.py#L369-L434` [C5]；`EngineCore._initialize_kv_caches` 跨卡广播与全局最小块数收口见 `vllm/v1/engine/core.py#L254-L384` [C6]。
- **官方文档与 910B3 真机证据**：`Qwen3-Dense` [S7] 与 `Qwen3-30B-A3B` [S8] 官方食谱；910B3 真机冷启动阶段日志与 `.pyc` / `npu_format_cast(NZ)` 微基准见实测快照 [M10][M11]。标尺表中的 `30.0 GiB` 与源码注释 `15～19 秒` 属静态推导/源码标注口径 [A]，`Compile and warming up model for size` 实际触发档位及非 EPLB 下 `enable_ep_weight_filter` 仍须结合目标部署日志核实 [I]。
