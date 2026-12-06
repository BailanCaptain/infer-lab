---
id: sleep-mode
title: Sleep Mode：暂停推理时怎样把显存让给训练
type: feature
legacyAnchors:
  glm-双机中的一个-token-会遇到睡眠吗: 跨机专家并行怎样协调休眠与唤醒
  复杂异构与多机边界对照glm-双机若改同卡轮训会撞上什么: 跨机专家并行怎样协调休眠与唤醒
  推理暂时不用卡时能把显存让出来吗: 为什么训推同卡不能靠杀进程重起来让显存
  为什么需要它代价又在哪: 为什么训推同卡不能靠杀进程重起来让显存
  睡下去和醒过来各要保留什么: 虚实解绑camemallocator-怎么做到留壳不占显存
  哪些理解容易出错: 生产边界与防坑速查表
summary: >-
  Sleep Mode 在不杀推理进程的前提下通过虚实内存解绑归还物理显存：一级浅睡把权重暂存主机锁页内存以便秒级唤醒，二级深睡同时清空权重与键值缓存以便强化学习原地重载新权重，并拆解分配器互斥、分形排布守卫与 Ascend 910B3 实测账本。
aliases:
  - Sleep Mode
  - Sleep Mode Guide
  - 睡眠模式
  - 休眠模式
  - sleep_mode
  - enable_sleep_mode
  - '--enable-sleep-mode'
  - Level 1
  - Level 2
  - wake_up
  - is_sleeping
  - camem
chapters:
  - '08'
order: 60
sources:
  - 'vllm-ascend@c09d3e20:docs/source/user_guide/feature_guide/sleep_mode.md#L1-L74'
  - 'vllm-ascend@c09d3e20:docs/source/user_guide/feature_guide/sleep_mode.md#L90-L181'
  - 'vllm@ced6857a:vllm/config/model.py#L342-L344'
  - 'vllm@ced6857a:vllm/entrypoints/serve/dev/sleep/api_router.py#L21-L48'
  - 'vllm@ced6857a:vllm/entrypoints/llm.py#L803-L842'
  - 'vllm@ced6857a:vllm/v1/engine/core.py#L879-L938'
  - 'vllm@ced6857a:vllm/v1/engine/core.py#L1918-L2127'
  - 'vllm@ced6857a:vllm/v1/executor/abstract.py#L337-L376'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L247-L304'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L850-L866'
  - 'vllm-ascend@c09d3e20:vllm_ascend/device_allocator/camem.py#L135-L256'
  - 'vllm-ascend@c09d3e20:csrc/camem_allocator.cpp#L49-L197'
  - 'vllm-ascend@c09d3e20:vllm_ascend/device_allocator/sleep_mem_optimized.py#L48-L225'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ascend_config.py#L363-L394'
  - 'vllm-ascend@c09d3e20:vllm_ascend/utils.py#L373-L387'
  - 'vllm-ascend@c09d3e20:vllm_ascend/model_loader/rfork/safety.py#L9-L18'
  - 'raw:sha256-98d6d73e95b70ca222595dae1ec4a72589432e386f6e09b0ac90a1dc34696aef.md#L1392-L1451'
  - 'raw:sha256-98d6d73e95b70ca222595dae1ec4a72589432e386f6e09b0ac90a1dc34696aef.md#L1507-L1786'
verified:
  - releases/v0.30.0
evidence: C
relations:
  - to: npu-worker-lifecycle
    kind: builds-on
    note: 启动时权重与键值缓存进入睡眠专用显存池，决定后续哪些物理显存可被休眠释放
  - to: request-call-chain
    kind: builds-on
    note: 睡眠模式由请求调度层向守卡工作进程下发控制调用，主线页解释这些进程怎样衔接
  - to: device-memory
    kind: builds-on
    note: 睡眠仅释放专用池内的物理显存，池外常驻显存与板级空载基线归类见该页
  - to: host-memory-and-hugepages
    kind: builds-on
    note: 一级浅睡依赖宿主机锁页内存暂存整份模型权重，主机内存容量与大页边界见该页
  - to: ascend-runtime-and-tuning
    kind: builds-on
    note: 显存分配器 expandable_segments 与睡眠内存池互斥，运行时环境变量配置边界见该页
  - to: rfork
    kind: conflicts-with
    note: 启用 enable_sleep_mode 时，RFork 可变权重安全检查返回 "sleep mode" 并自动回退默认加载器
contradicts: []
updated: '2026-12-03'
origin: gap
rawSources:
  - raw/sha256-98d6d73e95b70ca222595dae1ec4a72589432e386f6e09b0ac90a1dc34696aef.md
---

## 为什么训推同卡不能靠“杀进程重起”来让显存？

想象一个非常真实的昇腾集群场景：在**强化学习（RL，Reinforcement Learning）后训练**（如 PPO、GRPO）里，同一组昇腾计算卡（**NPU**）需要不断交替干两件事——先由 vLLM 推理引擎做一轮**采样生成（rollout）**产出大批回答，再由训练框架接手这批回答做前向、反向传播并更新参数；又或者在一个多模型共享卡池里，某个低峰期的推理容器（Pod）需要暂时把卡让给高峰模型。

这时候如果只让推理引擎“暂停接请求”，远远不够：模型学到的**权重（weights）**和为了续算历史上下文而预占的**键值缓存（KV cache）**依然死死占着几十 GiB 的高带宽显存（**HBM**），训练进程一进来就会显存溢出（OOM）。那干脆把推理进程杀掉、等训练完再重启行不行？**绝对划不来**——每次从零冷启动都要重新导入 Python 与框架包、拉起多卡**华为集合通信库（HCCL）**通信组、从磁盘或网络把几十 GB 权重重新读进卡里、跑完显存探测并重录**昇腾静态计算图（ACLGraph）**。单卡 `Qwen3-8B` 冷启动就要花掉约 **`96` 秒**，大集群上动辄耗掉两三分钟，每一轮强化学习都在白白烧掉宝贵的卡时。

**睡眠模式（Sleep Mode）就是为了打破这个两难而生的**：它像“保壳休眠”的工坊——**保留推理进程、通信骨架与计算图外壳不拆，只把卡上真正吃空间的物理显存先退还给驱动**；等训练或别的模型用完让回卡，再通过 `wake_up` 把显存重新接回来，几秒内直接开跑。

```wiki-diagram
file: sleep-mode-plate-bakery-hibernation
```

按“醒来之后还要不要用原来那版权重”，睡眠模式提供两档释放深度，两者都会直接清空旧的键值缓存（KV cache）：

- **一级浅睡（`level=1`）**：先把权重拷到宿主机 CPU 内存里安全暂存，再释放昇腾卡上的权重与缓存物理显存。适合多模型分时复用、或醒来仍要继续跑同一版权重的场景——唤醒时直接从主机内存拷回显存，免去读盘和冷启动重排。
- **二级深睡（`level=2`）**：连权重内容也一并丢弃，不在主机内存留整份大拷贝，仅保住少量模型辅助状态。专门服务强化学习这种“训练完就会产出全新权重、唤醒前由训练端原地灌入新参数”的闭环，省下大块主机内存与一趟无谓的搬运。

```wiki-diagram
file: sleep-mode-intuition
```

在整套引擎架构里，睡眠模式位于[请求调用链的调度层与守卡进程之间](request-call-chain.md#一步之内enginecore-给-worker-发两次调用)：由掌管请求排队的**引擎核心（EngineCore）**先停住调度，再通知独占每张计算卡的**工作进程（Worker）**释放物理显存。它切换的是引擎与显存池状态，不会在模型每一层计算里增加额外算子。

在 `v0.30.0` 主基线上线前，务必先盯住两条一漏必报的启动硬门槛（可用[配置体检器](#/tools?tab=doctor)一键检查启动命令中的环境变量与参数冲突）：
1. **清除显存分配器里的 `expandable_segments:True`**：睡眠专用显存池与可扩展分配段天生互斥，启动前须检查环境变量 `PYTORCH_NPU_ALLOC_CONF` 并剔除该项（无其他键可直接 `unset`；若开启强化学习总开关 `rl_config.enabled: true`，框架会自动替你剥离）。
2. **关闭 `FRACTAL_NZ` 唤醒守卫**：须显式传入 `--additional-config '{"weight_nz_mode": 0}'`（或开启会自动将其清零的 `rl_config.enabled: true`），否则唤醒时直接触发 `ValueError`。

## 虚实解绑：CaMemAllocator 怎么做到“留壳不占显存”？

初学者最常疑惑的问题是：**既然 PyTorch 里的张量指针和已经录好的静态计算图（ACLGraph）都死死记着权重与缓存的显存地址，把显存还给驱动以后，醒来怎么不会指针失效、整图报废？**

把显存地址想成酒店的**门牌号（虚拟地址）**和房间里真正的**床位家具（物理显存页）**，道理就豁然开朗了：
- 普通 PyTorch 分配器把“门牌号”和“物理显存”焊死在一起——想要腾出物理显存，就只能连门牌号一起销毁，模型张量、指针和计算图全得推倒重来。
- 开启 `--enable-sleep-mode` 后，工作进程在加载权重和初始化键值缓存时，会把这两大块大户装进昇腾睡眠专用分配器 **`CaMemAllocator`** 接管的可插拔显存池（基于 `NPUPluggableAllocator` 与 `MemPool`）。它在底层调用**昇腾底层运行时接口（AscendCL）**把“门牌号”和“物理页”彻底拆开管理：

1. **启动申请时先占门牌再配房间**：底层先通过 `aclrtReserveMemAddress` 保留一段固定虚拟地址（门牌号不变），再调用 `aclrtMallocPhysical` 申请物理 HBM 大页，最后用 `aclrtMapMem` 把两者挂接起来，并在池里按用途贴上标签（权重贴 `weights`，键值缓存贴 `kv_cache`，跨睡眠常驻元数据贴 `sleep_persistent`）。
2. **休眠时“搬走家具、留着门牌”**：进入 `sleep()` 后，先同步卡上所有未完成计算；若是一级浅睡（`level=1`），就按分配器记录的实际对齐字节数在宿主机申请**CPU 锁页内存（pinned memory，锁定在物理主机内存中、供计算卡通过高速总线直搬的区域）**，通过设备到主机搬运（Device-to-Host）把权重原样拷出（可在[双路主机内存与显存 3D 视图](#/hardware?level=2)直观对照主机内存条 ↔ PCIe 总线 ↔ 8 卡 HBM 的物理路径，主机锁页容量与大页约束见[主机内存与大页](host-memory-and-hugepages.md)）；随后对可释放标签调用 `aclrtUnmapMem` 解除映射，并用 `aclrtFreePhysical` 把物理显存页真正退还给驱动。整个过程里，Python 模型对象、张量指针和虚拟门牌号纹丝不动。
3. **唤醒时“门牌不变、塞回新房”**：调用 `wake_up()` 时，分配器按原虚拟地址重新调用 `aclrtMallocPhysical` + `aclrtMapMem` 挂上新的物理 HBM 页。若是一级浅睡，立刻把主机锁页备份拷回设备并释放主机备份；若是二级深睡，权重池里拿到的只是“有空间、无有效内容”的空房间，等待训练端原地写入新权重，而键值缓存池拿到的同样是清空后的新空间（不保证每字节清零），旧缓存上下文不再保留。

这下也能一眼看懂**为什么 `expandable_segments:True` 会和睡眠模式势不两立**：在普通在线推理里，`expandable_segments:True` 让 PyTorch 默认缓存分配器自己动态拼接可伸缩的虚拟地址段来减少碎片（详见[昇腾运行时与调优](ascend-runtime-and-tuning.md)）；但 `CaMemAllocator` 需要亲自掌握每一块显存的 `aclrtMapMem` / `aclrtUnmapMem` 虚实映射句柄，两套虚拟内存管理机制在底层互不相容，因此 `CaMemAllocator` 初始化时会直接断言拒绝含 `expandable_segments:True` 的环境。特别要留神一个常见坑：**单开 `--enable-sleep-mode` 时框架只会跳过自动注入，不会清理你自己在终端里手工导出的 `expandable_segments:True`**；只有开启 `rl_config.enabled: true` 时，框架才会自动剥离该项、顺手把 `weight_nz_mode` 清零并打开开发模式环境变量 `VLLM_SERVER_DEV_MODE=1`。

## 一级浅睡与二级深睡：显存账、分阶段唤醒与额外清理

先用一个三行对比表，把“只停调度”“基本睡眠”和“深度额外清理”三挡动作分清楚：

| 相邻操作 | 显存与运行时变化 | 适合解决什么问题 |
| --- | --- | --- |
| 暂停调度（`level=0`） | 权重、键值缓存与通信域全部原地不动，仅暂停排班 | 短暂拦截流量或切配置，不需要把显存借给别人 |
| 基本睡眠模式（`level=1` 或 `2`） | 释放睡眠池内权重与键值缓存物理显存，保留进程、通信域与图壳 | 训推同卡交替或低峰让卡，希望几秒内热唤醒 |
| 叠加额外清理（`rl_config.sleep_mode_extra_cleanup`） | 在基本睡眠上进一步销毁业务通信组与计算图工作区，醒来重建 | 训练极度缺显存，连池外通信与图工作区都要抠出来 |

额外清理开关在 `v0.30.0` 中位于 `rl_config.sleep_mode_extra_cleanup`（须与 `rl_config.enabled: true` 同开；多卡销毁业务组前会建一个轻量通信锚点 `sleep_lifecycle_anchor` 保底，防止把最后一个通信组拆空，详细机制见[vLLM-Ascend 用于 RL](vllm-ascend-for-rl.md)）。即使不开额外清理，下面两档基本睡眠也完全独立成立。

**用一张卡的示意账看清空间怎样交接（数字为教学示意，口径按 `v0.30.0` 分配器池边界计算）。** 设单卡权重池可释放分配为 `2 GiB`（内含 `16 MiB` 不参与训练更新但运行必需的模型辅助张量 `buffers`，如位置编码表）、键值缓存池为 `3 GiB`、池内标为跨睡眠常驻的持久元数据占 `0.25 GiB`、池外常驻（运行时上下文与工作区）占 `0.75 GiB`（额外清理关闭、按实际对齐分配记账）：

$$M_{\text{before}} = 2 + 3 + 0.25 + 0.75 = 6\text{ GiB}, \qquad M_{\text{freed}} = 6 - (0.25 + 0.75) = 5\text{ GiB}$$

| 阶段与内存项（每卡示意账） | 算式 | 占用 / 释放结果 |
| --- | --- | --- |
| 睡前显存总占用 | $2 + 3 + 0.25 + 0.75\text{ GiB}$ | **6 GiB** |
| 两档睡后显存余量（持久 + 池外常驻） | $0.25 + 0.75\text{ GiB}$ | **1 GiB** |
| 两档释放显存（借给训练端） | $6 - 1\text{ GiB}$ | **5 GiB** |
| 一级浅睡新增主机锁页备份 | $2 \times 1024\text{ MiB}$ | **2,048 MiB** |
| 二级深睡新增主机备份（仅单存 `buffers`） | $0 + 16\text{ MiB}$ | **16 MiB** |
| 阶段一仅唤醒 `weights` 后的显存 | $1 + 2\text{ GiB}$ | **3 GiB** |
| 阶段二再唤醒 `kv_cache` 后的显存 | $3 + 3\text{ GiB}$ | **6 GiB** |

两档睡眠归还给训练端的 NPU 显存同样是 **`5 GiB`**，真正的分水岭在于**主机内存里留没留旧权重**：一级浅睡把 `2,048 MiB` 权重搬进主机锁页内存，醒来直接拷回并释放备份；二级深睡省掉这份大备份，只由工作进程另存 `16 MiB` 的 `named_buffers`（因此“丢弃权重”并不代表主机内存增量为零），醒来重绑权重物理页后只是拿到一块空壳空间，**绝不能看到显存回到 `3 GiB` 就以为模型能算了**——必须等训练端把兼容架构的新权重灌进去，再唤醒键值缓存池。

把两档显存去向、四角色协议时序、通信锚点桥接和两条硬前提合在一张图里，方便对照下面的控制层规则：

```wiki-diagram
file: sleep-mode-fig-levels-and-wakeup
```

沿着时序图从上往下走，控制层还有四条容易踩坑的边界必须摸清：
- **二级深睡必须按“三步走”分阶段唤醒**：先调用 `wake_up(tags=["weights"])` 给新权重腾出物理显存并恢复模型 `buffers` → 外部重载或经由训练端写入结构兼容的新权重 → 最后调用 `wake_up(tags=["kv_cache"])` 重建空缓存池（若开了额外清理，此时也会重建业务通信组与重录静态计算图）。注意：更换完全不同架构的新模型涉及模型对象与缓存规格重建，单靠睡眠接口无法完成。
- **在途请求处理与睡眠深度是两个独立旋钮**：`/sleep` 默认按 `mode=abort` 立刻中止在跑请求；在线服务若希望等当前请求自然吐完再睡，可改传 `mode=wait`（进程内离线引擎不支持等待排空）。暂停调度另支持 `mode=keep` 保留请求，但一旦进入 `level=1` 或 `2`，旧键值缓存一定会被清空，不能指望保留请求就能原地续用旧缓存。
- **分标签唤醒的调度放行时机**：在 `v0.30.0` 基线里，引擎核心在 `wake_up()` 中会检查执行器是否全部标签都已唤醒，只有全部醒来才恢复请求调度；因此单唤醒 `weights` 时调度器仍保持暂停。即便如此，**二级深睡务必在唤醒 `kv_cache` 之前完成新权重重载**——一旦先唤醒了 `kv_cache`（或不带标签一键全唤醒），执行器即宣告清醒并放行流量，读到未重载的脏显存就会吐出乱码。此外，切勿仅凭早期前端接口返回 HTTP 200 就立刻开训或放流，交接前应确认实际睡眠/唤醒操作落定。
- **多数据并行（DP）组的暂停共识**：当存在多个 DP 执行组时，暂停路径会先完成各卡的暂停共识；若上一轮暂停仍在途就急着调用恢复，引擎会直接报错要求等待暂停异步结果（`Future`）完成后再恢复。

## Ascend 910B3 真机实测：唤醒提速 38.61× 与 NZ 守卫拆解

官方入门冒烟示例用小模型 `Qwen2.5-0.5B-Instruct` 做最小验收：先记下建引擎前的卡上初始占用基线，再检查一级浅睡后“卡上总占用 − 初始基线”小于 **`1 GiB`**（`1,073,741,824 B`）且唤醒前后同提示词输出一致——注意这是入门示例的验收门槛，不能当成大模型的通用残留承诺。

为了看清真实生产尺寸的表现，我们在单卡 `Ascend 910B3`（`v0.30.0`，完整实测档案见[Ascend 910B3 真机实测基线](../sources/ascend-910b3-measured-baseline.md)）上对 `Qwen3-8B`（`BF16`，16 位脑浮点）做了五阶段对照实测，并把两条最容易困惑工程师的现场机制一次拆透：

1. **为什么 BF16 模型原本没转分形排布，唤醒却照样报 `FRACTAL_NZ` 错？** 先分清“张量真格式”和“守卫查什么”：在非 310P 设备上，普通 `BF16 / FP16` 权重只有在 `weight_nz_mode == 2` 时才会转为昇腾硬件友好的分形分块排布（`FRACTAL_NZ`），默认的 `weight_nz_mode == 1` 只转量化权重，所以 `Qwen3-8B` 的 BF16 权重其实一直保持普通行优先排布（`ND`）。但 `NPUWorker.wake_up()` 并不检查张量的实际布局，而是直接读配置项 `if nz_mode:`——只要非零就直接抛 `ValueError`（未改配置对照实测中，一级浅睡耗时 `16.593 s`、释放 `48.37 GiB`、工作进程报剩余 `3.02 GiB`，但在唤醒瞬间被该守卫拦截）。因此，对 BF16 模型显式设 `'{"weight_nz_mode": 0}'`（或开启 `rl_config.enabled: true`）**不会损失任何在线计算布局优化**。
2. **显式设 `weight_nz_mode=0` 后的五阶段真机账本**（主机进程树常驻物理内存记作 **RSS**）：

| 实测检查点（单卡 `Qwen3-8B` BF16，`weight_nz_mode=0`） | `npu-smi` 板级显存占用 | 扣除初始空载基线差值 | 主机进程树 RSS | 耗时与输出校验 |
| --- | ---: | ---: | ---: | --- |
| 阶段 0：建引擎前空载基线 | `3,453 MB`（`3.372 GiB`） | `0 GiB`（基线） | `1.371 GiB` | 板级初始占用基线 |
| 阶段 1：首次生成后活跃态 | `55,740 MB`（`54.434 GiB`） | `51.062 GiB` | `8.189 GiB` | 完整引擎冷启动 **`95.830 s`** |
| 阶段 2：一级浅睡（权重备份主机） | `6,211 MB`（`6.065 GiB`） | **`2.693 GiB`**（`+2,758 MB`） | `8.190 GiB` | `sleep(level=1)` **`8.070 s`** |
| 阶段 3：唤醒后二次生成 | `55,741 MB`（`54.435 GiB`） | `51.063 GiB` | `8.190 GiB` | `wake_up()` **`2.482 s`**，同输入逐字一致 |
| 阶段 4：二级深睡（丢弃全部池） | `6,210 MB`（`6.064 GiB`） | **`2.692 GiB`**（`+2,757 MB`） | `8.200 GiB` | `sleep(level=2)` **`4.334 s`**（仅测卸载） |

读这份真机账本要守住两条口径边界：第一，**`2.482 s` 唤醒比 `95.830 s` 冷启动快 `38.61×`**，比的是“保壳热唤醒重映射并拷回权重”与“从零启动（含导包、加载、试跑与录图）”；第二，`npu-smi` 睡后显示的 `6,211 MB`（`6.065 GiB`）是整卡板级总占用，扣除建引擎前原本就占着的 `3,453 MB` 空载基线后，本引擎净残留为 **`2.693 GiB`（`2,758 MB`）**（前提是同卡无其他进程中途增减分配），既不能把整张卡的 `6.065 GiB` 全算成框架开销，也不能直接照搬为多卡每卡残留。
3. **与同机多实例权重共享快启（[RFork](rfork.md)）互斥**：开启 `--enable-sleep-mode` 时，`RFork` 的可变权重安全检查 `mutable_weights_bypass_reason()` 会直接返回 `"sleep mode"`，随后打印告警并自动回退至默认加载器——即使把 `weight_nz_mode` 设为 `0`，也不会恢复 `RFork` 的显存直借传输。

## 跨机专家并行怎样协调休眠与唤醒

单卡 `Qwen3-8B` 只需本机进程完成池释放与重映射；放大到多机**混合专家模型（MoE）**配合**数据并行（DP）**与**专家并行（EP）**（例如跨机切分专家的 `Qwen3-30B-A3B` 或百亿级 MoE 集群）时，任何单台机器都只持有全部专家的一部分，休眠与唤醒必须同步跨过两道集群门禁：
1. **全局暂停共识与恢复同步屏障**：不能让一台机器先睡下去、另一台还在跑步进，否则跨机集合通信会立刻超时挂死。引擎核心通过跨 DP 组的暂停共识（先排空或中止所有在途请求，再统一冻结调度）与恢复屏障（全部 DP 组恢复就绪后才重新放行）保证全集群同进同出。
2. **多卡通信组保底与环境变量统一**：所有节点必须同步剔除 `expandable_segments:True` 并对齐 `weight_nz_mode=0`；若叠加开启 `rl_config.sleep_mode_extra_cleanup` 销毁业务通信组，多卡在拆除前会先创建并同步 `sleep_lifecycle_anchor` 锚点通信组，直到 `kv_cache` 阶段完成业务组、专家路由运行态与静态计算图重建后才释放该锚点（历史双机 `GLM-5.3-Flash` `EP16` 的未启用默认配置与改造边界详见[GLM-5.3-Flash 分册六：双机专家并行与睡眠模式边界](glm-5-3-flash-ascend-runtime.md#双机专家并行与睡眠模式边界)）。

## 生产边界与防坑速查表

上线或接入强化学习框架前，建议先用[配置体检器](#/tools?tab=doctor)核验环境变量与 `rl_config` 冲突，并在[双路主机内存与显存 3D 视图](#/hardware?level=2)确认宿主机内存条容量足以承接一级浅睡权重备份：

| 常见误解或生产陷阱 | 真实代码行为与底层边界 | 推荐处理策略 |
| --- | --- | --- |
| “开了 `--enable-sleep-mode`，闲着就会自动睡” | 启动开关仅把权重与缓存装进睡眠专用池，并不会自动触发休眠 | 须由外部控制器显式调用 `/sleep` 或 `llm.sleep()` 切换状态 |
| “在 JSON 请求体里传 `{"level": 2}` 就能二级深睡” | `/sleep` 路由只读取 URL 查询参数 `level`，JSON 请求体会被静默忽略并退回默认 `level=1` | 务必写成 `POST /sleep?level=2`（配合 `mode=wait` 同样走查询参数） |
| “终端里残留 `expandable_segments:True` 框架会自动删” | 仅传 `--enable-sleep-mode` 只跳过自动注入，不会清除手工导出的冲突键，建池直接断言失败 | 启动前显式 `unset` 或剔除该项，或直接启用自动剥离它的 `rl_config.enabled: true` |
| “二级唤醒 `weights` 后显存涨回来了就能直接推理” | 重绑物理页只恢复空壳与 `buffers`，旧权重已丢弃；若提前唤醒 `kv_cache` 会放行流量读到脏数据 | 严守三步序：`wake_up(["weights"])` → 外部重载新权重 → `wake_up(["kv_cache"])` |
| “睡完觉整张卡显存应该归零” | 基本睡眠只归还睡眠池内的权重与缓存；池内持久元数据、池外上下文与其他进程显存照常保留 | 用“睡后总占用 − 启动前空载基线”核算净残留；极度缺显存再按需开额外清理 |
| “唤醒传了单数 `tags=weight` 返回 200 就是醒了” | 执行器对无效标签只打 `warning` 后直接返回，不会抛 HTTP 500 | 标签必须用复数 `weights` 或 `kv_cache`，调用后核对 `/is_sleeping` 与输出 |

## 对照源码

### 怎么开

离线推理通过 `LLM(..., enable_sleep_mode=True)` 开启，在线服务通过 `--enable-sleep-mode` 开启，在 `v0.30.0` 主基线默认均为 `False` [C3][C5]。底层分配器依赖 `AscendCL` 扩展，按官方安装指南从源码编译即可（旧版环境变量 `COMPILE_CUSTOM_KERNELS=1` 仅针对早于 `v0.12.0rc1` 的历史版本）[S1]。以下为对齐 `v0.30.0`（与上文单卡 `Ascend 910B3` `Qwen3-8B` 实测口径一致）的在线一级浅睡与二级深睡操作流程 [S2][C4]：

```bash
export VLLM_WORKER_MULTIPROC_METHOD=spawn
export VLLM_SERVER_DEV_MODE=1
unset PYTORCH_NPU_ALLOC_CONF
vllm serve Qwen/Qwen3-8B \
  --enable-sleep-mode --additional-config '{"weight_nz_mode": 0}'

# 仅在受控内网/训练网开放管理端点；参数均通过 URL 查询串传入
# 1) 一级浅睡与整机唤醒
curl -X POST 'http://127.0.0.1:8000/sleep?level=1'
curl 'http://127.0.0.1:8000/is_sleeping'
curl -X POST 'http://127.0.0.1:8000/wake_up'

# 2) 二级深睡与分阶段唤醒（标签须为复数 weights / kv_cache）
curl -X POST 'http://127.0.0.1:8000/sleep?level=2'
curl -X POST 'http://127.0.0.1:8000/wake_up?tags=weights'
# 此处经由 collective RPC（广播远程调用）或权重传输引擎向各 Worker 灌入兼容新权重
curl -X POST 'http://127.0.0.1:8000/wake_up?tags=kv_cache'
```

开发模式（`VLLM_SERVER_DEV_MODE=1`）决定是否挂载管理端点，睡眠开关决定是否启用专用显存池，两者职责独立。`/sleep` 默认 `mode=abort`，在线服务需要等待在途请求自然排空时改用 `mode=wait`（进程内引擎不支持该模式）；仅暂停调度的 `level=0` 对应使用 `wake_up(tags=["scheduling"])` 恢复 [C6][C7]。

### 会报什么错

下表列出 `v0.30.0` 主基线（`vllm-ascend@c09d3e20` 与 `vllm@ced6857a`）最常见的五类报错与告警原文：

| 阶段与触发条件 | 报错/告警原文与源码位置 | 应如何处理 |
| --- | --- | --- |
| 创建睡眠分配器时，环境含冲突选项 | `Expandable segments are not compatible with memory pool. Please track https://github.com/pytorch/pytorch/issues/147851 for the latest updates.`（`vllm_ascend/device_allocator/camem.py:153-157`）[C11] | 清除 `PYTORCH_NPU_ALLOC_CONF` 中的 `expandable_segments:True`，或开启 `rl_config.enabled` [C14] |
| 同一工作进程已有睡眠池占用，又加载另一实例 | `Sleep mode can only be used for one instance per process.`（`vllm_ascend/worker/worker.py:857`）[C10] | 使用独立进程，不共用单例睡眠池 |
| 唤醒时 `weight_nz_mode` 非零 | `FRACTAL_NZ mode is enabled. This may cause model parameter precision issues in the RL scenarios. Please set weight_nz_mode=0 via --additional-config, or enable additional_config.rl_config (enabled: true) which disables NZ automatically.`（`worker.py:279-286`）[C9][M17] | 启动时显式设 `weight_nz_mode=0` 或开 `rl_config.enabled`；普通 BF16 权重在默认 `mode=1` 下本不转 NZ（`utils.py:373-387`）[C15] |
| 睡前后测得的可用显存差为负 | `Memory usage increased after sleeping.`（`worker.py:270`） | 排查同卡其他进程、未同步在途任务或外部显存分配 |
| 唤醒传入未知标签（如单数 `weight`） | 仅告警返回：`Tag %s is not in sleeping tags %s`（`vllm/v1/executor/abstract.py:356-360`）[C8] | 核对标签拼写（须为 `weights` / `kv_cache`）与 `/is_sleeping` 状态 |

### 开销和什么时候别开

验证释放量与一致性时，用 `torch.npu.mem_get_info()` 记录睡前、睡后与唤醒后的卡上占用，对照工作进程日志 `Sleep mode (level=%s) freed %.2f GiB memory, %.2f GiB memory is still in use.`（`worker.py:272-277`）以及相同输入的生成文本。该日志反映整卡前后差值，同卡其他进程的分配变动会直接影响读数。

主机锁页备份按分配器实际对齐字节数申请，而非仅按参数量估算；一级浅睡支付睡前与醒后两趟设备↔主机搬运，二级深睡则转为支付外部重载权重成本。基本睡眠还会触发 Python 垃圾回收与设备空闲缓存清理；开启额外清理后需额外承担业务通信组重建与计算图重捕获耗时（见[vLLM-Ascend 用于 RL](vllm-ascend-for-rl.md)）。若业务为持续在线推理、仅短暂空闲，或训练与推理本来就部署在物理隔离的不同卡上，开启睡眠模式反而引入无谓搬运延迟，应保持默认关闭。

### 源码位置

- **官方特性指南与实测标本**：`vllm-ascend@c09d3e20` 官方指南（来源 1–2）给出两档语义、额外清理与 `Qwen2.5-0.5B-Instruct` 冒烟验证；单卡 `Ascend 910B3` `Qwen3-8B` 未关 NZ 守卫报错标本与五阶段实测账本见来源 17–18 [M18]。
- **上游开关、路由、引擎调度与执行器**：`vllm@ced6857a` 的 `config/model.py#L342-L344`（默认关）、`api_router.py#L21-L48`、`entrypoints/llm.py#L803-L842`、`v1/engine/core.py#L879-L938`（全部标签唤醒才恢复调度）与 `#L1918-L2127`（`abort/wait/keep` 与 DP 组共识屏障）、`v1/executor/abstract.py#L337-L376`。
- **昇腾工作进程、虚实解绑与生态边界**：`vllm-ascend@c09d3e20` 的 `worker/worker.py#L247-L304` 与 `#L850-L866`、`device_allocator/camem.py#L135-L256`、`csrc/camem_allocator.cpp#L49-L197`（`aclrtReserveMemAddress` / `aclrtMallocPhysical` / `aclrtMapMem` / `aclrtUnmapMem` / `aclrtFreePhysical`）[C12]、`device_allocator/sleep_mem_optimized.py#L48-L225`（`sleep_lifecycle_anchor` 锚点保活）[C13]、`ascend_config.py#L363-L394`、`utils.py#L373-L387` 与 `model_loader/rfork/safety.py#L9-L18`（启用睡眠时返回 `"sleep mode"` 回退默认加载）[C16]。

**待核与边界：** 正文每卡 `6 GiB → 1 GiB → 3 GiB → 6 GiB` 空间交接为教学示意假设 [A] 与分配器池边界推导 [D]；单卡 `Ascend 910B3` 已实测 `Qwen3-8B` 一级浅睡唤醒耗时、板级净残留与输出一致性，但二级深睡仅实测到卸载（`4.334 s`），重载新权重后的端到端耗时与输出一致性及多机 MoE 跨机休眠实测仍有待补充 [I]。
