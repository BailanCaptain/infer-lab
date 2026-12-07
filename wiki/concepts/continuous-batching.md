---
id: continuous-batching
title: Continuous Batching：每步退旧补新、一维紧拼，打破静态批等待
type: concept
origin: direct
summary: >-
  摒弃整批对齐补零与慢请求锁死，按单步迭代动态挑选请求、一维无填充拼接 token，并在每步末尾对完结请求即退即释块；配合 waiting 与
  running 两队列、三道预算闸门及 LIFO 抢占重算，撑起高吞吐低延迟在线服务。
aliases:
  - Continuous Batching
  - 连续批处理
  - 迭代级调度
  - iteration-level scheduling
  - in-flight batching
  - 静态批处理
  - static batching
  - 随退随补
  - 两队列调度
  - ragged batching
  - FCFS
  - First-Come First-Served
  - 凑批
  - 动态攒批
chapters:
  - '02'
sources:
  - 'https://arxiv.org/abs/2309.06180'
  - 'https://arxiv.org/abs/2401.08671'
  - 'vllm@ced6857a:docs/configuration/optimization.md#L27-L80'
  - 'vllm@ced6857a:docs/design/arch_overview.md#L79-L90'
  - 'vllm-ascend@c09d3e20:docs/source/user_guide/feature_guide/graph_mode.md#L35-L54'
  - 'vllm-ascend@c09d3e20:docs/source/user_guide/feature_guide/preempt_offload_connector.md#L5-L39'
  - 'vllm@ced6857a:vllm/v1/engine/core.py#L589-L620'
  - 'vllm@ced6857a:vllm/v1/core/sched/scheduler.py#L561-L675'
  - 'vllm@ced6857a:vllm/v1/core/sched/scheduler.py#L728-L810'
  - 'vllm@ced6857a:vllm/v1/core/sched/scheduler.py#L1159-L1181'
  - 'vllm@ced6857a:vllm/v1/core/sched/scheduler.py#L1477-L1519'
  - 'vllm@ced6857a:vllm/v1/core/sched/scheduler.py#L2117-L2188'
  - 'vllm@ced6857a:vllm/v1/core/sched/utils.py#L94-L136'
  - 'vllm@ced6857a:vllm/engine/arg_utils.py#L2701-L2760'
  - 'vllm-ascend@c09d3e20:vllm_ascend/platform.py#L231-L245'
  - 'vllm-ascend@c09d3e20:vllm_ascend/platform.py#L1056-L1147'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/model_runner_v1.py#L1058-L1106'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/model_runner_v1.py#L1279-L1463'
  - 'raw:sha256-98d6d73e95b70ca222595dae1ec4a72589432e386f6e09b0ac90a1dc34696aef.md#L718-L751'
verified:
  - releases/v0.30.0
evidence: C
relations:
  - to: prefill
    kind: builds-on
    note: 单条请求拆成 Prefill（提示词并行建历史）与 Decode（逐词续写）两阶段，是同一步跨请求混排的基础
  - to: kv-cache
    kind: builds-on
    note: 已算位置的历史状态留在显存复用，才允许每步只把新增 token 紧致拼入前向并在完结当步释放缓存
  - to: request-overview
    kind: builds-on
    note: 沿用单次引擎迭代的「调度 → 前向 → 采样 → 停止检查」四步闭环，将其扩展到多请求动态进出
contradicts: []
updated: '2026-12-07'
legacyAnchors:
  静态批处理为什么会白烧算力三笔硬浪费与单步迭代破局: 静态整批等待浪费在哪里每步怎样退旧补新
  怎么开与核心观测旋钮: 开箱启动配方与核心观测旋钮
---

**Continuous Batching（连续批处理，论文中也称 iteration-level scheduling，迭代级调度）把批处理的重组粒度从「整批请求同进同出」细化到「每一次前向迭代（step）」。每一步开头重新挑选请求并一维无填充拼接本步待算 token；每一步末尾立即让生成完毕的请求退场释放 `KV cache`，并在下一步补入等待中的新请求。**

前面几站已经拆清了单条请求与显存分页的底层规律：[Prefill 与 Decode](prefill.md) 把生成拆成「并行处理提示词」与「逐词续写」两段，[KV cache](kv-cache.md) 与 [PagedAttention](paged-attention.md) 让历史状态按等长块留在显存里随借随还。但真实线上服务面对的是源源不断、长短悬殊的并发请求。单跑一条 Decode 请求时，模型每步只算 `1` 个新位置，却要把数 GB 权重从显存（HBM，高带宽显存）完整搬运一遍，芯片绝大部分矩阵算力都在空等带宽。把多条请求攒成一批（Batching）分摊一次权重读取，是拉高吞吐的必经之路；问题在于，不同请求的提示词长度和回答长度千差万别，这一批到底该怎么攒？

先把两种攒批思路想成餐厅翻台——**锁死整桌等最慢食客吃完才翻台 vs 回转吧台吃完即走、空位秒补新客**：

```wiki-diagram
file: continuous-batching-plate-revolving-bar
```

## 静态整批等待浪费在哪里，每步怎样退旧补新？

最朴素的做法是沿用传统深度学习分类模型的**静态批处理（Static Batching）**：凑齐一批请求后锁进一张形状为 `[batch_size, seq_len]` 的二维矩形张量，所有请求一起跑完 Prefill、再一步步同步跑 Decode。直到批内**最慢**的那条请求输出结束符（`eos_token_id`）或撞上长度上限，整批才算跑完并放下一批进场。在自回归生成场景下，这种静态整批等待会同时造成三处浪费：

```wiki-diagram
file: continuous-batching-static-vs-iter
```

对照上图上栏的等比例甘特示意（`R1` 提示词 2 个位置、输出 2 个词就撞上结束符 `EOS`（End of Sequence）；`R2` 提示词 5 个位置、要生成 4 步才完结；新请求 `R3` 提示词 3 个位置、输出 2 词并于 `t=2` 到达），静态批处理共拖长至 `6` 步，三笔硬浪费同时显现：

1. **短提示词补 `<pad>` 白跑乘加**：为了凑齐二维矩形宽度，`R1` 在 `t=1` 被迫塞入 3 个无意义的 `<pad>` 占位符向 `R2` 对齐，既白占显存，又让矩阵乘法在无效位置上空耗算力。
2. **短请求撞上 `EOS` 后陪跑空转**：`R1` 在 `t=2` 生成第 2 个词命中 `eos_token_id` 后早已完成使命，却因为二维批次形状锁死而退不出去，只能在 `t=3`、`t=4` 继续空转陪跑，占住的 `KV cache` 也无法归还。
3. **新请求队头阻塞（Head-of-Line Blocking）**：`R3` 在 `t=2` 就已到达引擎门口，明明 `R1` 已经停笔，却必须干等到 `t=4` 末 `R2` 把整批跑完，才在 `t=5` 随第二批进场，首词延迟（TTFT）被慢请求无端拖长。

由 Orca（OSDI'22）提出并被 vLLM 作为核心底座落地的 **Continuous Batching**，正是如上图下栏那样把整批等待拆成围绕 `EngineCore.step()` 的单步迭代——**每步末尾退旧补新**，配合**一维无填充拼接（1D Ragged Batching）**，将同样的三条请求压缩到 `4` 步全部收尾（直接省下 `t=5..6` 两步长尾）：

- **步首动态选人（`Scheduler.schedule`）**：每一步只决定「本步让哪些请求各算几个 token」（记入字典 `num_scheduled_tokens`）。在 `t=2` 步末，`update_from_output` 调用 `check_stop` 发现 `R1` 命中 `eos_token_id`，当场释放 `R1` 的缓存块并将它移出在跑列表；到了 `t=3` 步首，新请求 `R3` 立刻补入空槽，与正在逐词生成的 `R2` 混在同一批执行，并在 `t=4` 末与 `R2` 同步释块退场。
- **一维紧致拼接（`_prepare_inputs` 零 `<pad>` 拼批）**：Worker 不再构造 `[batch_size, max_seq_len]` 二维矩阵，而是把本步入选请求的待算 token 头尾相接，拍平成长度为 `total_num_scheduled_tokens` 的一维紧致序列。如图下栏底轨所示：`t=1` 将 `R1` 的 2 个提示词和 `R2` 的 5 个提示词拼成长 `[7]`（`query_start_loc = [0, 2, 7]`）；`t=3` 将 `R2` 的 1 个生成词与 `R3` 的 3 个提示词拼成长 `[4]`（`query_start_loc = [0, 1, 4]`）。
  线性层与前馈网络（MLP）对所有行做紧凑矩阵乘，注意力算子按 `query_start_loc` 与位置数组 `positions` 切回各自请求、只读各自历史缓存，请求之间**零 `<pad>` 填充**。

| 对比维度 | 静态批处理（Static Batching） | 连续批处理（Continuous Batching，vLLM V1） |
| --- | --- | --- |
| **调度重排粒度** | 请求级（整批同进同出，等最慢请求跑完才换批） | **迭代级（Step-level）**：每次前向 `step()` 重新选人与分额 |
| **输入张量形态** | 二维矩形 `[batch_size, max_seq_len]`，短序列补 `<pad>` | 一维紧致拼接 `[total_num_scheduled_tokens, hidden]` + `query_start_loc` 边界 |
| **完结退场时机** | 早完结请求锁在张量内空转，直至整批结束才释放显存 | `check_stop` 命中 `eos_token_id` 或 `max_tokens` **当步移出并立即归还 KV 块** |
| **新请求准入延迟** | 被批内长生成请求挡在门外，首字延迟剧烈抖动 | 只要下一步仍有预算和缓存块，无需等在跑请求结束即可插空混跑 |

## 两队列状态机：waiting 与 running 怎样在同一条公式下流转

理解了「按步重排、一维紧拼」的物理形态，下一步就要拆开 `vllm/v1/core/sched/scheduler.py` 里的调度状态机。很多初学者以为调度器内部有一把开关，一会儿切到「Prefill 轮」处理新请求，一会儿切到「Decode 轮」推进老请求；事实上，**vLLM V1 调度器内部根本没有 Prefill 阶段或 Decode 阶段的区分**，它只维护一前一后两个容器与一条统一的进度追赶公式：

- **`waiting` 队列（待准入队列）**：存放刚到达、还没算完首轮，或中途因显存吃紧被退回的请求（状态为 `WAITING` 或 `PREEMPTED`），默认按先来先服务（`FCFS`）双端队列排队，也可切换为优先级（`PRIORITY`）堆。
- **`running` 列表（在跑活跃列表）**：存放已经拿到缓存块、正在逐轮推进的活跃请求（状态为 `RUNNING`），受单实例并发槽位上限 `max_num_seqs`（内部记作 `max_num_running_reqs`）约束。

对任何一条请求 $i$，调度器只看两个计数器：当前总已知位置数 `num_tokens_with_spec`（提示词长度 + 已生成词数 + 投机草稿词数；未开投机解码时草稿数为 `0`）和已写入缓存的位置数 `num_computed_tokens`。每步分配名额时，不论它是刚进门的新提示词、分块剩下一半的长提示词，还是每步新增 `1` 词的普通生成请求，统统套用同一条差额公式，在剩余预算 `token_budget` 内追赶进度：

$$\Delta n_i = \min\!\big(\text{num\_tokens\_with\_spec}_i - \text{num\_computed\_tokens}_i,\ \text{token\_budget}\big)$$

唯一决定先后秩序的，是 `Scheduler.schedule()` 每步雷打不动的**两趟扫描顺序——先保 `running`，再用余量接 `waiting`**：

- **第一趟扫 `running`**：优先给已在生成中的老请求各分 `1` 个（或剩余未算完的）位置，防止流式吐字间隔（ITL）卡顿。
- **第二趟接 `waiting`**：只有第一趟未发生抢占，且 `token_budget` 与并发槽位仍有富余时，才从 `waiting` 队首取新请求塞进同一批次，顺带把偏访存受限的 Decode 步填满计算量。

```wiki-diagram
file: continuous-batching-two-queues-trace
```

顺着上图的教学小算例（单步预算 `token_budget = 8`；`R1` 提示词 3、最多生成 2 词；`R2` 提示词 2、最多生成 3 词；`R3` 提示词 4、最多生成 2 词并在 `t=1` 途中到达），三步迭代的队列与边界数组变化可逐格验算如下：

| 迭代步 | 步首 `waiting` → `running` 调度分配 | 一维拼批宽度与 `query_start_loc` | 步末 `update_from_output` 与 `check_stop` |
| --- | --- | --- | --- |
| **`t=1`** | `running` 空；从 `waiting` 接纳 `R1(+3)`、`R2(+2)` 转入 `running`，剩预算 `8 - 5 = 3`；步中 `R3` 入 `waiting` | 合拼 `[5]`（纯提示词），边界 `[0, 3, 5]` | `R1`、`R2` 各自选出第 1 个生成词（已算/待算进度变为 `3/4` 与 `2/3`） |
| **`t=2`** | ① 先续 `running`：`R1(+1)`、`R2(+1)` 扣 2 剩 6；② 再从 `waiting` 接纳 `R3(+4)` 入 `running`，剩预算 `2` | **Prefill/Decode（P/D）混跑 `[6]`**，边界 `[0, 1, 2, 6]` | `R1` 凑满 2 个生成词命中 `max_tokens`，当场释放块并由 `remove_all` 移出 `running`；`R3` 得首词 |
| **`t=3`** | `waiting` 为空；`running` 仅剩 `R2(+1)`、`R3(+1)` 续跑，`R1` 腾出的槽位与块已归还池中 | 纯生成 `[2]`，边界 `[0, 1, 2]` | `R2`（满 3 词）与 `R3`（满 2 词）同批命中停止条件，双双释块退场 |

## Qwen3-8B 算账推演：三道调度硬闸门与 LIFO 抢占重算

在线上真实负载中，`waiting` 能不能进场、`running` 能不能顺利往下走，每一步都受三道硬闸门约束：

1. **单步 token 总预算 `max_num_batched_tokens`**：控制单次前向的激活峰值显存与单步耗时；超长提示词放不下时自动走 [Chunked prefill](chunked-prefill.md) 分多步切分。
2. **并发序列上限 `max_num_seqs`**：`running` 满员即暂停从 `waiting` 拉新单。
3. **物理 KV 块池余量 `allocate_slots`**：分页块池与地址映射机制见 [PagedAttention](paged-attention.md) 与[块表](block-table.md)。

前两道闸门在步首就能静态算清，唯独第三道闸门藏着一个动态陷阱：**`running` 里的请求每步多吐 1 个词，`KV cache` 占用就会像吹气球一样持续膨胀；万一所有空闲块都被吃光，在跑请求同一步跨块借不到新槽怎么办？**

```wiki-diagram
file: continuous-batching-budget-and-preempt
```

下面用全站 `v0.30.0` 主基线的标准稠密模型 **`Qwen3-8B`** 把显存与抢占账算实。由[读懂 HF 模型目录](hf-model-anatomy.md)可知，`Qwen3-8B` 共 `36` 层、每层 `8` 个 KV 头、`head_dim = 128`，BF16（`2 B`）精度下每 token 的 `KV cache` 为 $2 \times 36 \times 8 \times 128 \times 2\text{ B} = 144\text{ KiB}$。昇腾后端默认按 `block_size = 128` 切分物理块，因此**每块物理 KV 块固定占 $128 \times 144\text{ KiB} = 18\text{ MiB}$**。

为方便徒手核对每一块的去向，下面构造一个缩小版**教学示意块池**：扣除永久保留的 0 号 `null_block` 后，池内共有 **`20` 个可分配物理 KV 块（`2,560` 个位置，合 `360 MiB`）**，单步预算 `max_num_batched_tokens = 2048`。按先后顺序入场的 `R1`、`R2`、`R3` 正处于 `running` 列表中：

| 演变时刻 | 三条请求的位置数与占块账（`128` 词/块） | `allocate_slots` 判定与调度器动作 | 显存块池余量与后续恢复 |
| --- | --- | --- | --- |
| **步前稳态** | `R1` 已算 `890`（占 $\lceil 890/128\rceil = 7$ 块，余 6 槽）；`R2` 已算 `896`（占满 $7$ 块，**余 0 槽**）；队尾 `R3` 已算 `700`（占 $6$ 块） | $7 + 7 + 6 = 20$ 块恰好占满池子 | 空闲块 `= 0` |
| **本步扫 `R1`** | `R1` 推进第 `891` 个位置，直接写进第 7 块剩余空槽 | 无需新块，`R1(+1)` 顺利排入本批 | 空闲块 `= 0` |
| **本步扫 `R2`** | `R2` 推进第 `897` 个位置，跨过 `128` 整块边界需新借 `1` 块，但 `allocate_slots` 返回 `None` | 触发 **LIFO（后进先出）抢占**：`self.running.pop()` 弹出队尾 `R3`，调 `_preempt_request` 释放其 `6` 块（`108 MiB`），置 `PREEMPTED`、`num_computed_tokens = 0`，并由 `prepend_request` 插回 `waiting` **队首** | `R2` 领走 `1` 块升至 `8` 块继续跑；池内剩 `5` 块；因 `preempted_reqs` 非空，本步**停收 `waiting`** |
| **完结后恢复** | 若干步后 `R1` 完结退场，一次性归还所持有的 `7` 块 | 空闲块变为 $5 + 7 = 12 \ge 6$；排在 `waiting` 队首的 `R3` 把「原提示词 + 已生成输出词」合并成一整段（`701` 位置 $\le 2048$）做一次宽 Prefill **重算（`RECOMPUTE`）** | `R3` 重新领回 `6` 块，从断点后一个词无缝续写，用户侧仅感知一次吐字停顿 |

这里有两个极易混淆的设计取舍值得单独拎清：

- **为什么默认挑 `running` 队尾（后进先出 LIFO）开刀？** 在默认 `FCFS` 策略下，队尾请求最晚入场、已生成的词通常最少，推倒重算浪费的算力最小；同时也能保住排在队首的老请求尽快跑完、腾出整片显存。
- **为什么 vLLM V1 默认采用 `RECOMPUTE`（释放重算）而不是早期 V0 的 CPU `SWAP`？** 被抢占时，请求已生成的词早已作为普通 token 编号保存在 CPU 对象里。恢复时把「提示词 + 已生成词」拼成连续序列，在 Cube 矩阵单元上扫一遍宽 Prefill，耗时往往远低于把零散的 `18 MiB` 大块经 **PCIe**（主机与加速卡高速互连总线）来回搬运。

> **边界与例外（`PRIORITY` 策略下的抢占顺序）**：开启 `PRIORITY` 策略时，`priority` 整数越小代表优先级越高。调度器改为通过 `max(self.running, key=lambda r: (r.priority, r.arrival_time))` 驱逐优先级最低（数值最大、同级最晚到达）的请求，而不再固定弹出队尾。

## 落到昇腾部署：2048 默认批预算、ACLGraph 补齐与扩展调度器边界

把通用连续批处理搬上昇腾 NPU 时，执行与配置层最容易引起误判的两条工程边界——**`ACLGraph` 向上补齐**与 **`vllm serve` 的 `2048` 默认预算**——拆开看如下：

```wiki-diagram
file: continuous-batching-fig-ascend-padding
```

结合上图把三条核心边界落到源码语义：

1. **为什么 64 GiB 昇腾卡跑 `vllm serve` 默认只给 `2048`？** 上游 `EngineArgs.get_batch_defaults` 在解析命令行默认值时，按 `get_device_total_memory()` 分档（$\ge 70\text{ GiB}$ 在线默认 `8192`）。此时 Worker 尚未初始化 `torch_npu`，`NPUPlatform.get_device_total_memory()` 为避免提前触发单次全局 NPU 运行时初始化而主动抛出 `NotImplementedError`，使外层回落到 `device_memory = 0` 分支。因此在线 `vllm serve` 默认拿到 `max_num_batched_tokens = 2048`、`max_num_seqs = 256`（离线 `LLM` 类为 `8192` / `256`；加 `--performance-mode throughput` 会将两者翻倍，详见 [vllm serve 核心参数](core-cli-params.md)）。
2. **`ACLGraph` 补齐（Padding）会不会把连续批处理打回静态批处理？** **不会。** 在昇腾默认 **ACLGraph**（昇腾图捕获与回放机制）模式下，`cudagraph_dispatcher` 与 `_pad_query_start_loc_for_fia` 把本步 `total_num_scheduled_tokens`（及纯 Decode 图下的 `num_reqs`）向上补齐到最近已捕获图档位（如 `19 → 24` 或 `32`），并将尾部 `slot_mapping` 填为 `-1`，阻止算子污染真实物理 KV 块。这种补齐**仅发生在单步算子回放层**；谁在步末 `EOS` 退场、谁在下一步从 `waiting` 补位、物理块何时借还，依然 100% 按步动态流转（多机 **DP**（数据并行）/ **MoE**（混合专家）陪跑见[多条请求同时跑](concurrent-requests.md)）。
3. **昇腾 `additional_config["scheduler_config"]` 策略扩展何时接管默认 `Scheduler`？** 针对特殊部署形态，`vllm-ascend` 提供三类可插拔调度器扩展，按场景严格互斥或受限：

| 扩展配置项（位于 `additional_config.scheduler_config`） | 替换的目标调度器类 | 适用拓扑与硬性边界（`v0.30.0` 主基线） |
| --- | --- | --- |
| **`recompute_scheduler_enable: true`** | [`RecomputeScheduler`](recompute-scheduler.md) / `AsyncRecomputeScheduler` | **仅限 P/D 分离（预填充与解码分离）的 D 节点**（`kv_role="kv_consumer"`）；混部模式直接抛 `ValueError`，P 节点告警忽略。可配 [`PreemptOffloadConnector`](recompute-cpu-offload.md) 将被抢占 KV 暂存至主机内存（DRAM）免重算 |
| **`batch_job_sched_config.enabled: true`** | [`BatchJobAwareScheduler`](batch-job-aware-scheduler.md) / `BatchJobAwareAsyncScheduler` | 面向离线/大批量并发防抢占抖动：限制活跃作业数 `max_jobs` 并预留安全块水位 `reserve_margin_blocks`；与 [`short_request_first_config`](short-request-first.md) 互斥 |
| **`profiling_chunk_config.enabled: true`** | [`ProfilingChunkScheduler`](../params/profiling-chunk-config.md) | 仅在流水线并行 `PP > 1` 下按耗时拟合动态分块尺寸，与 [`enable_balance_scheduling`](balance-scheduling.md) 互斥（`v0.34.0+` 已移除，见上方版本切片） |

### Ascend 910B3 并发扩展实测标尺与相邻机制分工

在 `Ascend 910B3`（`CANN 9.1.0`、`Qwen3-8B` `TP=1`、`--gpu-memory-utilization 0.85`、`max_model_len=32768`、`INFO` 干净态）上，vLLM V1 连续批处理把多条并发请求装进同一步前向分摊权重带宽的效果可以直接从实测数据看到（完整八组实录见 [Ascend 910B3 实测基线](../sources/ascend-910b3-measured-baseline.md)）：

| 并发请求数 (`c`) | 总输出吞吐 (`tok/s`) | 相对 `c=1` 吞吐倍数 | 中位 TTFT (`ms`) | 中位 TPOT (`ms`) | 单用户速率 (`tok/s`) |
| --- | ---: | ---: | ---: | ---: | ---: |
| `c=1` | `12.73` | `1.00×` | `73.24` | `78.54` | `12.73` |
| `c=4` | `50.04` | `3.93×` | `161.14` | `79.28` | `12.61` |
| **`c=16`** | **`195.28`** | **`15.34×`** | `222.17` | **`80.77`** (`+2.84%`) | `12.38` |

并发从 `1` 推高到 `16` 时，每步只多算少量激活并分摊同一份 `15.29 GiB` 权重读取，单用户中位 TPOT 仅微增 `+2.23 ms`（`+2.84%`），整卡输出吞吐跃升 **`15.34×`**。须明确口径边界：**上述为 vLLM V1 连续批处理下的多并发实测；静态批处理与连续批处理的同机 A/B 对比目前暂无本站 `Ascend 910B3` 真机实测**（上文 `R1/R2/R3` 6 步对 4 步时间轴与 `20` 块微缩池均属机制教学示意）。

连续批处理位于推理引擎的调度与拼批交界处，与四篇相邻机制页各司其职、互不重复：

| 相邻页面 | 负责的核心问题 | 与本页的分工界线 |
| --- | --- | --- |
| [Scheduler](vllm-scheduler.md) | 调度器内部类结构、预算闭环钩子与状态机源码 | 本页聚焦「为什么按步退旧补新、一维紧拼与抢占直觉」，不重复拆调度器全量方法树 |
| [Chunked prefill](chunked-prefill.md) | 长提示词单步切块策略与 TTFT / ITL 权衡 | 当单条新请求提示词超过 `max_num_batched_tokens` 时，由分块预填充在多步内接力喂完 |
| [PagedAttention](paged-attention.md) | 物理块分页、`block_table` 间接寻址与防碎片 | 本页说明完结即释块和缺块触发抢占，物理块池寻址与昇腾 FIA 读块归分页专页 |
| [异步调度](async-scheduling.md) | 主机 CPU 排步与 NPU 计算流跨步重叠 | 本页拆清单步内的选人与拼批逻辑，跨步隐藏 CPU 调度气泡归异步调度专页 |

## 常见误解

下图先用 `token_budget = 8` 算例把「正常步 P+D 混排」与「抢占步阻断 `waiting` 准入」拆开，再逐条核清四组常见误解：

```wiki-diagram
file: continuous-batching-four-myths
```

- **“连续批处理是在『纯 Prefill 轮』和『纯 Decode 轮』之间来回切挡。”** 错。V1 `Scheduler.schedule()` 没有阶段切换开关：同一步先给 `running` 分续写位置，只要 `token_budget` 还有余量，就把 `waiting` 的新提示词拼进同一轮一维批次混跑（详见 [Scheduler](vllm-scheduler.md)）。
- **“排队的新请求（`waiting`）等久了，会抢占正在生成的老请求（`running`）。”** 错。抢占**只**在第一趟扫描 `running` 续跑请求且 `allocate_slots` 返回 `None` 时触发；第二趟扫描 `waiting` 若缺块直接 `break` 等待。一旦本步产生 `preempted_reqs`，整步还会跳过 `waiting` 准入。
- **“`--max-num-seqs` 调得越大，并发越高、吞吐就一定越高。”** 错。盲目拉高并发槽位会让过多请求同时进入 `running` 并每步 `+1` 吞噬 KV 块；总需求撞破块池容量后，会陷入「跨块缺槽 → `PREEMPTED` 释放 → 重算 Prefill」的连环抢占抖动，有效吞吐反而断崖下跌。
- **“发生抢占时，vLLM 默认会把 KV cache 换出（Swap）到 CPU 内存。”** 错。那是早期 V0 的做法；vLLM V1 默认直接走 `RECOMPUTE`（释放物理块、`num_computed_tokens` 归零、排回 `waiting` 队首重算）。若需把抢占 KV 暂存 CPU 内存，必须显式配置 `KVConnector`（如 P/D D 节点的 `PreemptOffloadConnector`）。

## 开箱启动配方与核心观测旋钮

连续批处理与一维无填充拼批是 vLLM V1 `EngineCore` 的默认执行底座，无需额外开关；线上调优的核心是结合卡显存与延迟目标显式设定 `--max-num-batched-tokens`、`--max-num-seqs` 与 `--gpu-memory-utilization`，避免大显存昇腾卡落回 `2048` 默认预算或盲目扩并发诱发抢占抖动。

**配方一：大显存昇腾卡在线高吞吐基线**（显式覆盖初始化前守卫落回的 `2048` 预算，释放长上下文与混批吞吐）：

```bash
vllm serve /models/Qwen3-8B \
  --max-num-batched-tokens 8192 \
  --max-num-seqs 256 \
  --gpu-memory-utilization 0.85 \
  --max-model-len 32768
```

**配方二：低吐字延迟（稳态 ITL）与防抢占保守基线**（收紧单步批预算与并发槽位，防止长生成请求同批跨块吃光 KV 块池）：

```bash
vllm serve /models/Qwen3-8B \
  --max-num-batched-tokens 2048 \
  --max-num-seqs 64 \
  --gpu-memory-utilization 0.85 \
  --max-model-len 16384
```

**核心观测旋钮**：上线后重点对照服务指标中的 `vllm:num_requests_running`（当前在跑槽位）、`vllm:num_requests_waiting`（排队深度）以及 `num_preemptions` / `EngineCoreEventType.PREEMPTED`（抢占次数）；若在跑数长期打满且抢占计数持续抬升，优先适当压低 `--max-num-seqs` 或抬高 `--gpu-memory-utilization`，再视前缀复用率配合 [Prefix Caching](prefix-caching.md) 减压。

## 生产边界与防坑速查表

| 边界项 / 常见踩坑 | 触发条件与精确约束（`v0.30.0` 主基线） | 失败表现与工程处置 |
| --- | --- | --- |
| **大显存昇腾卡在线吞吐上不去** | `get_device_total_memory` 初始化前抛异常，使 `vllm serve` 回落默认 `max_num_batched_tokens = 2048` | 长请求被切得过碎或吞吐偏低；显式传入 `--max-num-batched-tokens 8192`（或按 **SLA**（服务等级目标）压测设定） |
| **盲目拉大 `--max-num-seqs` 导致延迟抖动** | 过多在跑请求持续跨块吃干 KV 池，频繁触发 LIFO 抢占与重算 | `vllm:request_num_preemptions` 持续上升、吐字周期性卡顿；适当压低 `--max-num-seqs` 或抬高 `--gpu-memory-utilization` |
| **混部节点误开 `recompute_scheduler_enable`** | 该扩展严格限定 P/D 分离的 D 节点（`kv_role="kv_consumer"`） | 混部启动直接抛 `ValueError`，P 节点告警忽略；混部无需配置该项 |
| **混用互斥的 `scheduler_config` 扩展** | `short_request_first_config` 与 `batch_job_sched_config` 互斥；`profiling_chunk_config` 与 `enable_balance_scheduling` 互斥 | 启动期参数校验直接报 `ValueError`；按业务主目标（短请求 TTFT vs 离线批吞吐）二选一 |
| **把 `ACLGraph` 档位补齐误认为退回静态批** | 单步图回放尾部补齐填 `slot_mapping = -1`，不改变请求每步进出与释块节奏 | 核对 `num_tokens_padded` 时只把它看作算子回放对齐开销，不必为此关闭图模式 |

## 对照源码

### 源码位置

- **论文与官方设计依据**：vLLM SOSP'23 论文结合分页块消除 `<pad>` 与外部碎片[S1]；Sarathi-Serve 阐述 Decode 优先与分块 Prefill 同批混跑折中[S2]；上游优化与架构文档定义 `RECOMPUTE` 抢占与 V1 统一调度循环[S3][S4]；昇腾文档说明 `ACLGraph` 图回放与 `PreemptOffloadConnector` 抢占卸载[S5][S6]。
- **V1 核心调度、抢占与步末停机回收（`v0.30.0`）**：`EngineCore.step` 驱动单步迭代闭环[C7]；`Scheduler.schedule` 先扫 `running` 续跑、再按余量接纳 `waiting`[C8]，`running` 缺块 LIFO 弹出并调 `_preempt_request` 置 `PREEMPTED` 退回队首[C9][C11]，`waiting` 缺块 `break` 不抢老单[C10]；步末 `update_from_output` 调 `check_stop` 判终态并立即归还 KV 块[C12][C13]。
- **昇腾默认预算、扩展调度器与一维图补齐**：`get_batch_defaults` 与 `NPUPlatform.get_device_total_memory` 初始化前 `NotImplementedError` 守卫决定在线 `2048` / `256` 默认值[C14][C15]；`NPUPlatform` 校验并装配可插拔 `scheduler_config` 扩展调度器[C16]；`NPUModelRunner` 完成一维无填充拼批、`query_start_loc` 边界构造与 `ACLGraph` 档位补齐（尾部 `slot_mapping = -1`）[C17][C18]。
- **跨四版本演进（`v0.30.0` → `v0.32.0rc` → `v0.34.0` → `main`）**：MRV2 自 `v0.32.0rc` 起默认接管一维拼批与图补齐、`v0.34.0` 起物理移除 MRV1 并移除 `profiling_chunk_config` 扩展调度器，以及四版本延续 LIFO `RECOMPUTE` 抢占与 `2048` 预算守卫的源码锚点详见上方版本切片。
- **真机实测与算例口径**：`Ascend 910B3`（`Qwen3-8B` `TP=1`、`u=0.85`、`INFO` 干净态）在 `c=1 / 4 / 16` 并发下的实测吞吐与延迟（`12.73 → 50.04 → 195.28 tok/s`，`TPOT` `78.54 → 80.77 ms`）见真机实测摘录[M19]。`Qwen3-8B` 每 token `144 KiB`、每块 `18 MiB`（`20` 块 `360 MiB`）由模型配置精确推出[D]；`R1/R2/R3` 6 步对 4 步时间轴、`token_budget = 8` 三步与 `20` 块微缩池均为机制教学示意[A]；静态批处理与连续批处理的同机 A/B 对比暂无本站 `Ascend 910B3` 真机实测，过高 `max_num_seqs` 诱发抢占抖动属工程归纳[I]。
