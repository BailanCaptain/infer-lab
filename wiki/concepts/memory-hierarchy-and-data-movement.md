---
id: memory-hierarchy-and-data-movement
title: 存储层级与数据搬运：从 SSD、DRAM、HBM 到 L2 与片上 SRAM
type: concept
origin: direct
summary: >-
  从容量–带宽–延迟物理权衡出发，讲透 NVMe SSD、主机 DDR DRAM、片旁 3D 堆叠 HBM、片上共享 L2 Cache 与核内 Scratchpad SRAM 的工作原理，追踪模型冷启动（Page Cache / Pinned Memory / PCIe DMA）与单步前向（GM / L2 / MTE 双缓冲 / Cube-Vector）两条完整数据搬运链路。
aliases:
  - 存储层级
  - 内存层级
  - Memory Hierarchy
  - DRAM
  - DDR
  - DDR4
  - DDR5
  - SRAM
  - Scratchpad
  - L2 Cache
  - L2 缓存
  - HBM2e
  - HBM3
  - HBM3E
  - TSV
  - 硅通孔
  - Interposer
  - 硅中介层
  - DMA
  - PCIe DMA
  - Pinned Memory
  - 锁页内存
  - pin_memory
  - Pageable Memory
  - Page Cache
  - 数据搬运
chapters:
  - '04'
  - '07'
order: 105
sources:
  - 'vllm@ced6857a:vllm/utils/platform_utils.py#L44-L57'
  - 'vllm@ced6857a:vllm/model_executor/model_loader/utils.py#L186-L208'
  - 'vllm-ascend@c09d3e20:vllm_ascend/platform.py#L146-L150'
  - 'vllm-ascend@8d6180e2:vllm_ascend/platform.py#L170-L174'
  - 'vllm-ascend@2c59ff10:vllm_ascend/platform.py#L883-L887'
  - 'vllm-ascend@2ed6cbba:vllm_ascend/platform.py#L884-L888'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L567-L598'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L854-L875'
  - 'vllm-ascend@c09d3e20:vllm_ascend/device/hardware.py#L16-L35'
  - 'https://public-download.obs.cn-east-2.myhuaweicloud.com/ascend/%E6%98%87%E8%85%BE950%20NPU%E6%9E%B6%E6%9E%84%E7%99%BD%E7%9A%AE%E4%B9%A6.pdf'
  - 'https://www.hiascend.com/doc_center/source/zh/canncommercial/80RC2/developmentguide/opdevg/Ascendcopdevg/atlas_ascendc_10_0008.html'
  - 'https://developer.nvidia.com/blog/nvidia-hopper-architecture-in-depth/'
verified:
  - releases/v0.23.0
  - releases/v0.26.0rc
  - releases/v0.30.0
  - main
evidence: C
relations:
  - to: hardware-devices
    kind: builds-on
    note: 先认清芯片、板卡、整机与机柜的物理装配，再在本页拆解同一台机器内部五级存储介质与数据通路
  - to: device-memory
    kind: builds-on
    note: 本页讲清主机 DRAM、PCIe DMA 与 HBM 的物理机制，显存七段预算与 OOM 排障接续看该页
  - to: ai-core
    kind: builds-on
    note: 本页对比片上 L2 与核内 Scratchpad 分工，AI Core 内部 Cube/Vector 流水与算子融合接续看该页
  - to: roofline-and-metrics
    kind: builds-on
    note: 本页解释为什么搬运比计算贵，算术强度与算力/带宽屋顶曲线的定量推导接续看该页
  - to: ascend-flash-attention
    kind: builds-on
    note: FlashAttention 之所以不把注意力得分矩阵写回 HBM，根源正是本页拆解的 HBM 与片上 SRAM 带宽差
  - to: host-memory-and-hugepages
    kind: builds-on
    note: 主机侧锁页内存、memlock 上限与静态大页的内核调优细节接续看该页
contradicts: []
updated: '2026-11-30'
---

**大模型推理的本质不只是“做矩阵乘法”，更是一场跨越五级存储介质的数据接力：权重最初躺在断电不丢的 NVMe SSD 里，启动时先经过主机内存（DDR DRAM）与 PCIe 总线搬进加速卡的片旁高带宽显存（HBM），真正算每一个 token 时，数据还要穿过片上共享 L2 Cache，被搬运引擎切成小块装进紧贴计算核的片上高速暂存区（Scratchpad SRAM），最后才送进矩阵核与向量核。** 初学者常问：“既然片上 SRAM 这么快，为什么不直接把整张卡全做成 64 GB SRAM？”回答清楚这道物理题，后面的 [Roofline 带宽瓶颈](roofline-and-metrics.md)、[显存分账](device-memory.md)、[AI Core 流水线](ai-core.md) 和 [FlashAttention 分块](ascend-flash-attention.md) 就会瞬间串成一条线。

```wiki-diagram
file: memory-hierarchy-plate-kitchen
```

把推理服务器想象成一间高并发餐厅后厨：炒锅（**Cube / Vector 计算核**）翻炒速度极快，但灶台面积只有巴掌大，摆不下整间冷库的菜。想要锅不停火，就只能按**离灶越近、台面越小但取用越快**的阶梯排布五级存储——这也是现代芯片体系结构绕不开的物理法则。

## 为什么不能只用一种内存？容量、带宽与延迟的物理三角

决定一种存储介质能做多大、跑多快的，是它存储 1 个比特（0 或 1）所用的晶体管电路与物理走线距离：

- **SRAM（静态随机存储器）**：通常用 **6 颗晶体管（6T）** 组成双稳态锁存器存 1 比特，通电即稳态保持、无需刷新，读写只需 1 到几个时钟周期，但面积和静态漏电成本极高，单颗芯片上只能放下几十到上百 MB（共享 L2）以及每核几百 KB（L1 / UB / Shared Memory）。
- **DRAM（动态随机存储器）**：只用 **1 颗晶体管 + 1 颗微小电容（1T1C）** 存 1 比特，密度比 SRAM 高出一个数量级以上，可以轻松做成几十 GB 到数 TB，但电容会漏电、必须周期性充电刷新（Refresh），而且每次访问要经历行激活与列选通，延迟落在数十到数百纳秒级。
- **NAND Flash（NVMe SSD）**：利用浮栅/电荷陷阱晶体管持久化存电荷，断电数据不丢、单盘轻松数 TB 到数十 TB，但按页读写、按块擦除，经 NVMe/PCIe 协议栈访问延迟在数十微秒量级，比片上 SRAM 慢上万倍。

```wiki-diagram
file: memory-hierarchy-fig-ladder
```

从上面的对数比例阶梯可以看出一条铁律：**容量每往上缩 1 到 3 个数量级，带宽就往上翻 1 个数量级。** 这解释了大模型推理里两个最反直觉的现象：

1. **为什么模型权重不能直接从主机 DRAM 或 SSD 里现读现算？** 单向 PCIe 4.0×16 理论有效带宽约 `31.5 GB/s`（PCIe 5.0×16 约 `63 GB/s`），而单卡 HBM 带宽在 `1.6 TB/s` 到 `8 TB/s` 之间——中间差了 **25 倍到 100 倍以上**。Decode 每生成一个 token 都要扫一遍权重，如果经 PCIe 实时拉权重，算力核 98% 以上的时间都在干等。
2. **为什么连 HBM 都嫌慢，还要在片上再塞 L2 和几百 KB 的 UB / L1？** 现代加速卡的 BF16/FP16 矩阵峰值算力高达数百 TFLOPS 乃至 PFLOPS 级，如果每做一次乘加都从片外 HBM 读写一次，TB/s 级显存也会瞬间被吸干；唯有把数据留在几百 KB 的核内 SRAM 里反复算完再写回，才能真正喂饱计算单元。

## 四类核心存储介质：物理结构与工作原理

顺着下面这张从存储盘到计算核的立体剖面，把平时最容易混淆的四个名词——**主机 DRAM、设备 HBM、共享 L2 Cache、核内 Scratchpad**——一次拆清楚（你也可以直接 [打开 3D 整机内部爆炸图对照主机内存槽与 8 颗 NPU 模组的物理位置](#/hardware?vendor=ascend&model=atlas-800t-a2&level=2)）。

```wiki-diagram
file: memory-hierarchy-plate-cutaway
```

### 1. 主机 DDR4 / DDR5 DRAM：大容量中转仓与 NUMA 边界

插在服务器主板 CPU 两侧长条插槽里的内存条（DIMM）就是 **主机 DDR DRAM**。一台典型的 4 路鲲鹏或双路至强 AI 服务器可以插满 32 根内存条，轻松配到 `512 GB` 至 `2 TB+` 容量。

- **带宽是怎么算出来的？** 单条 DDR 通道的数据位宽是 **64-bit（即 8 字节）**（DDR5 在单条 DIMM 内拆成两条独立的 32-bit 子通道以提升并发，但总数据位宽仍为 64-bit）。按标称传输速率乘以位宽即可得到单通道理论峰值：

$$\text{DDR4-3200 单通道} = 3200\text{ MT/s} \times 8\text{ B} = 25.6\text{ GB/s}, \qquad \text{DDR5-4800 单通道} = 4800\text{ MT/s} \times 8\text{ B} = 38.4\text{ GB/s}$$

- 8 通道 DDR5-4800 单颗 CPU 理论带宽约 `307.2 GB/s`（12 通道约 `460.8 GB/s`），整机多路聚合可达 TB/s 级，但单个线程若访问挂在另一颗 CPU 下的内存，就必须跨片间总线绕路，触发 **NUMA（非统一内存访问）** 远端延迟与带宽下降（绑核策略详见 [CPU 绑核与 NUMA 亲和](cpu-binding.md)）。
- 在大模型推理里，主机 DRAM 承担三件事：**分词与请求调度队列、冷启动读取权重文件的中转缓冲、以及把超出显存的冷 KV 卸载到主机侧**（见 [本机 DRAM 卸载](kv-cache-cpu-offload.md)）。

### 2. 片旁 3D 堆叠 HBM：本质仍是 DRAM，靠极宽总线换 TB/s 带宽

初学者常以为 HBM 是和 DRAM 完全不同的魔法芯片。**事实是：HBM（High Bandwidth Memory）底层存储单元同样是 1T1C 电容型 DRAM，需要刷新，延迟也没有比 DDR 低一个数量级。** 它能跑出 TB/s 级恐怖带宽，靠的是封装工艺上的两项硬改：

1. **3D 垂直堆叠 + TSV（硅通孔）**：把多层 DRAM 晶圆竖着叠成一座“摩天楼”，用穿透硅片的微米级金属柱（TSV）垂直供电和传信号；
2. **2.5D 硅中介层（Silicon Interposer）超宽布线**：不走传统主板的厘米级长铜线，而是把 HBM 堆栈与计算裸片并排贴在同一块硅中介层上，把单个 HBM 堆栈的数据接口直接拉宽到 **1024-bit（128 字节）**——单根针脚频率反而比 DDR5 更保守，靠“超宽车道”把带宽堆上去：

$$\text{单栈 HBM3（6.4 Gbps/pin）} = \frac{6.4 \times 10^9\text{ bit/s} \times 1024}{8} = 819.2\text{ GB/s}$$

把 4 到 8 颗这样的堆栈围在计算裸片四周，就得到了各代旗舰卡的片旁显存规格（可切到 [Atlas 800T A2 封装晶粒 Decode 读权重 3D 演示](#/hardware?vendor=ascend&model=atlas-800t-a2&level=4&flow=decode) 与 [昇腾 950DT 四晶粒 L2/CV 直通 3D 演示](#/hardware?vendor=ascend&model=ascend-950dt&level=4&flow=l2) 直接观察堆栈排布与片内搬运路径）：

| 硬件平台 / 模组 | 封装显存形态与容量 | 标称显存带宽 | 公开片上共享 L2 口径 |
| --- | --- | --- | --- |
| **华为 Atlas 800T A2（910B）** | 单模组 64 GB HBM（片旁 4 栈） | ~1.6 TB/s（单 Die） | 数十至百 MB 级共享片上 L2（具体随型号/bin 变化） |
| **华为 Atlas 800I A3（双芯模组）** | 单模组 128 GB HBM（双 Die 合封，8 栈） | 3.2 TB/s（整模组） | 随双 Die 各自片上 L2 域组织 |
| **华为昇腾 950DT（白皮书）** | 4×高速内存模块，144 / 96 GB | 4 TB/s（整模组） | **128 MB** 全芯片共享 L2（950PR 为 128 / 112 MB，双 AI Die 合封） |
| **NVIDIA H100 SXM5（对照）** | 80 GB HBM3（启用 5 栈，5120-bit） | 3.35 TB/s | **50 MB** 统一片上 L2 Cache |
| **NVIDIA B200（对照）** | 180 GB HBM3e（8 栈，8192-bit） | 8 TB/s | 双光罩统一 L2 架构（容量高于 Hopper） |

> 在昇腾软件栈与算子文档中，整颗芯片共享的 HBM 设备全局显存常简称为 **GM（Global Memory）**；它既是权重和 KV cache 的常驻家园，也是不同 AI Core 之间默认交换数据的中转地（昇腾 950 另新增了核内 CV 直通，详见 [昇腾 950 架构](ascend-950-architecture.md)）。

### 3. 片上共享 L2 Cache：跨核共享的硬件透明缓冲

位于计算核阵列与 HBM 控制器之间的 **L2 Cache** 是一块几十到上百 MB 的片上高速 SRAM，由整颗芯片上的全部计算核共享。它有两个决定推理性能的关键作用：

1. **吸收跨核重复读**：做大矩阵乘或批量注意力时，几十个 AI Core / SM 往往需要读取同一份权重块或同一个公共前缀 KV 块。第一个核从 HBM 把它拉进 L2 后，其余核直接命中 L2，不必再重复占用片外 HBM 带宽。
2. **合并零碎写回与缓冲核间交接**：多个核写出小块结果时，L2 负责把碎写合并成整行事务再落回 HBM；在 Atlas A2/A3 的分离核架构中，Cube 写回 GM、紧接着 Vector 从 GM 读出的中间结果，只要体积放得进 L2 且没有被挤出，很大一部分实际是命中 L2 完成的，而未必每次都真正落穿到片外 HBM。

### 4. 核内 Scratchpad SRAM：为什么加速卡不用硬件 Cache，而要软件显式搬运？

越往计算单元里面走，昇腾 AI Core 里的 **`L1`（512 KB）、`L0A/L0B`（各 64 KB）、`L0C`（256 KB）、`UB`（每个 Vector 核 256 KB）**，以及 NVIDIA H100 每个 SM 里的 **Shared Memory（256 KB 合并池中最高可配 228 KB）**，走的就不再是传统 CPU 那种“硬件自动猜你要用什么”的 Cache 路线，而是 **Scratchpad（软件显式管理的片上高速暂存区）**：

| 对比维度 | 片上共享 L2 Cache（硬件透明缓存） | 核内 Scratchpad SRAM（L1 / UB / Shared Memory） |
| --- | --- | --- |
| **谁决定放什么数据** | 硬件缓存控制器按地址标签（Tag）和替换策略自动换入换出 | 算子代码（AscendC / Triton / CUDA）通过分块（Tiling）显式指定搬哪一块 |
| **会不会发生 Cache Miss** | 会：并发访存冲突或工作集超过容量时被驱逐，触发延迟抖动 | **不会发生不可预测的 Miss**：什么时候搬、放哪块地址完全确定 |
| **芯片面积利用率** | 需额外硬件保存 Tag 阵列与一致性电路 | 省去复杂 Tag 比较逻辑，几乎全部 SRAM 面积都用来存有效张量 |
| **延迟掩盖方式** | 靠硬件预取器与海量并发线程切换掩盖 | 靠 **显式双缓冲（Double Buffer）**——搬运引擎（MTE / TMA）预取下一块的同时，计算核正在算当前块 |

这也是为什么像 [昇腾 FlashAttention](ascend-flash-attention.md) 这类核心算子必须把长序列切成能装进几百 KB UB / Shared Memory 的小块（Tile），在线维护 `Softmax` 统计量一次算完再写回——一旦把 $N \times N$ 的完整注意力分数矩阵写回 HBM 再读回，带宽立刻崩溃。

## 两条端到端数据搬运链路：冷启动加载与单步前向计算

把五级存储连起来，一个模型从磁盘落到卡上、再吐出每一个 token，要跑通下面两条截然不同的搬运链路：

```wiki-diagram
file: memory-hierarchy-fig-dma-and-cache
```

### 链路 A（冷启动权重加载）：`NVMe SSD → Page Cache (DRAM) → PCIe DMA (H2D) → NPU HBM`

1. **读盘入主机内存**：进程打开 `.safetensors` 文件（或经 `mmap` 映射），操作系统先将磁盘块读入主机 DRAM 的 **Linux Page Cache**。如果主机内存充足，同一台机器重启同一模型时能直接命中 Page Cache，跳过慢速 SSD I/O（多机并发从共享存储读盘时的 NAS 惊群与并行文件系统选型见 [大规模推理集群基础设施](cluster-infrastructure-and-storage.md)）。
2. **跨 PCIe 总线拷进设备（H2D）**：主机与加速卡通过 PCIe 通道相连，单向理论有效载荷带宽按编码效率（128b/130b）换算为：

$$\text{PCIe 4.0}\times 16\text{ 单向} = 16\text{ GT/s} \times \frac{128}{130} \div 8 \times 16 \approx 31.5\text{ GB/s}, \qquad \text{PCIe 5.0}\times 16\text{ 单向} \approx 63.0\text{ GB/s}$$

3. **为什么锁页内存（Pinned Memory）能省掉一次 CPU 拷贝？** 普通的虚拟内存页（Pageable Memory）随时可能被操作系统换出或迁移物理页框，因此加速卡上的 **DMA（直接内存访问）** 硬件引擎不能直接去抓它的物理地址；驱动只能先动用主机 CPU 把数据拷进一块临时锁定的 Staging 缓冲区，再启动 PCIe DMA 搬往 NPU——既多吃一遍主机带宽，又容易阻塞异步流。调用 `pin_memory=True` 把主机缓冲锁死在物理内存中后，DMA 引擎就能跨 PCIe **一次直传（`non_blocking=True`）**。在 `vllm-ascend` 中，`NPUPlatform.is_pin_memory_available()` 始终返回 `True`，上游权重卸载/恢复与输入元数据缓冲会自动复用锁页路径（代价是锁页内存不可被 OS 回收，大配额时须检查容器 `memlock` 限制，见 [宿主机内存底座与静态大页](host-memory-and-hugepages.md)）。

> 想直观感受为什么跨 PCIe 如此之慢，可以 [在 3D 整机爆炸图里对照后置主机板（CPU + 32 槽 DDR）与下方 8 颗 NPU 载板的物理跨度](#/hardware?vendor=ascend&model=atlas-800t-a2&level=2)；两块电路板隔着转接背板走串行差分线，完全没法和硅中介层上紧贴裸片的 1024-bit HBM 相比。

### 链路 B（单步前向计算）：`HBM (GM) → L2 → MTE2 → L1/UB → Cube/Vector → FixPipe → HBM`

进入在线推理后，模型权重和 KV cache 已经常驻 HBM，真正决定每一步快慢的是片内搬运。以单卡常驻 `16 GB` 权重的 `Qwen3-8B`（BF16，示意）在单卡 `1.6 TB/s` 有效显存带宽下做 `batch = 1` 的单步 Decode 为例：每吐出 1 个新 token，几乎所有线性层权重都必须从 HBM 读进片上算一遍，仅读权重的理想时间下界就是：

$$t_{\text{weight-read}} = \frac{16\text{ GB}}{1600\text{ GB/s}} = 10\text{ ms / token}$$

在这 `10 ms` 里，AI Core 内部每一轮微循环都在严格执行：
- **MTE2** 从 GM（优先命中共享 L2 Cache）把当前分块（Tile）的权重和激活搬进片上 `L1` / `UB`；
- **MTE1** 把矩阵分块从 `L1` 装进 `L0A / L0B`，喂给 **Cube 矩阵核** 累加到 `L0C`；
- 下一块数据与此同时被预取进双缓冲的另一个槽位，把数百纳秒的 HBM 延迟藏进计算时间里；
- 算完的结果经 **FixPipe** 写回 L2/GM（或是在昇腾 950 上直通送入 `UB` 供 **Vector 核** 做归一化与激活），详细微架构流水接续看 [AI Core：计算单元与数据搬运](ai-core.md)。

## 存储层级常见误解对照

| 常见误解 | 事实与工程边界 |
| --- | --- |
| “HBM 不是 DRAM，而是像 CPU 缓存一样的 SRAM” | **错。** HBM 底层仍是 1T1C 电容型 DRAM，需要刷新；它靠 2.5D 硅中介层 + 3D TSV 堆叠把单栈位宽拉到 1024-bit，才换出 TB/s 级带宽。 |
| “L2 Cache 和核内 UB / Shared Memory 是一回事，只是容量不同” | **错。** L2 是全芯片共享、硬件透明自动换入换出的 Cache；UB / L1 / Shared Memory 是单核私有、由算子显式 Tiling 与双缓冲管理的 Scratchpad，两者设计目的完全不同。 |
| “PCIe 5.0 带宽翻倍，所以单卡大模型生成速度也会翻倍” | **错。** 常规常驻显存推理时，权重与 KV 都在 HBM 内循环，Decode 瓶颈是 HBM 带宽而不是 PCIe；PCIe 带宽主要影响**冷启动加载权重、CPU KV 卸载（Offload）以及多模态大图输入拷贝**。 |
| “CPU 拷数据进 NPU 一定是由 CPU 一个字节一个字节写过去的” | **不准确。** 开启 Pinned Memory 后，CPU 只下发描述符，真正搬运字节的是加速卡侧的 **PCIe DMA 引擎**；只有普通 Pageable 内存才会逼着 CPU 先拷贝到临时锁页区。 |

## 对照源码

本节汇总与锁页内存、权重加载和设备内存探测直接相关的固定源码锚点与四版本核验矩阵，以及本文硬件规格的一手出处。

### 四版本核验矩阵

| 检查项 | `v0.23.0` (`2c59ff10`) | `v0.26.0rc` (`2ed6cbba`) | `v0.30.0` (`c09d3e20`) | `main` (`8d6180e2`) |
| --- | --- | --- | --- | --- |
| `NPUPlatform.is_pin_memory_available()` | 返回 `True`（`platform.py#L884`） | 返回 `True`（`platform.py#L885`） | 返回 `True`（`platform.py#L147`） | 返回 `True`（`platform.py#L171`） |
| 上游 `is_pin_memory_available()` / 权重锁页卸载 | 统一委托 `current_platform`，权重卸载已支持 `VLLM_WEIGHT_OFFLOADING_DISABLE_PIN_MEMORY` | 同左 | 统一委托 `current_platform`（`vllm@ced6857a:platform_utils.py#L44-L57`），权重卸载已支持 `VLLM_WEIGHT_OFFLOADING_DISABLE_PIN_MEMORY`（`utils.py#L186-L208`） | 同左，延续平台委托与环境变量关闭权重锁页 |
| 设备显存探测与模型加载入口 | `NPUWorker.determine_available_memory` / `load_model` | 同左 | `worker.py#L567-L598`、`worker.py#L854-L875` | 逻辑一致，行号随文件演进后移 |
| 四族硬件档案识别（A2/A3/310P/A5） | 位于 `utils.py` `AscendDeviceType` | 位于 `utils.py` `AscendDeviceType` | 独立收口至 `device/hardware.py#L16-L35` 与 `hardware_profile.py` | 延续 `device/hardware.py` 独立模块 |

### 来源索引

- `[C1]` `vllm@ced6857a:vllm/utils/platform_utils.py#L44-L57` — 上游 `is_pin_memory_available()` 与 `is_uva_available()` 查询当前平台锁页与统一虚拟寻址能力。
- `[C2]` `vllm@ced6857a:vllm/model_executor/model_loader/utils.py#L186-L208` — 权重 CPU 卸载/恢复路径依据 `is_pin_memory_available()` 与 `VLLM_WEIGHT_OFFLOADING_DISABLE_PIN_MEMORY` 分配锁页内存并对接 UVA。
- `[C3]` `vllm-ascend@c09d3e20:vllm_ascend/platform.py#L146-L150`（对照 `2c59ff10#L883-L887`、`2ed6cbba#L884-L888`、`8d6180e2#L170-L174`）— `NPUPlatform.is_pin_memory_available()` 四版本均返回 `True`。
- `[C4]` `vllm-ascend@c09d3e20:vllm_ascend/worker/worker.py#L567-L598`、`#L854-L875` — NPU Worker 显存探测与模型加载入口。
- `[C5]` `vllm-ascend@c09d3e20:vllm_ascend/device/hardware.py#L16-L35` — 昇腾四族硬件 `AscendDeviceType` 定义。
- `[S1]` [昇腾 950 NPU 架构白皮书](https://public-download.obs.cn-east-2.myhuaweicloud.com/ascend/%E6%98%87%E8%85%BE950%20NPU%E6%9E%B6%E6%9E%84%E7%99%BD%E7%9A%AE%E4%B9%A6.pdf) — 昇腾 950 全芯片 128 MB（950PR 128/112 MB，双 AI Die 合封）L2、4×高速内存模块（144/96 GB、4 TB/s）与片上 L1/L0/UB 规格依据。
- `[S2]` [CANN Ascend C 架构与内存层级开发文档](https://www.hiascend.com/doc_center/source/zh/canncommercial/80RC2/developmentguide/opdevg/Ascendcopdevg/atlas_ascendc_10_0008.html) — GM、L1、L0A/B/C、UB 与 MTE 搬运引擎分工依据。
- `[S3]` [NVIDIA Hopper Architecture In-Depth](https://developer.nvidia.com/blog/nvidia-hopper-architecture-in-depth/) — 对照用的 H100 SXM5 80 GB HBM3（3.35 TB/s）、50 MB L2 与 SM 256 KB L1/Shared Memory（最高 228 KB）官方架构依据。
