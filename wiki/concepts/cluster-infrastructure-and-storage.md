---
id: cluster-infrastructure-and-storage
title: 大规模推理集群基础设施：机柜、双平面网络、共享存储与权重分发
type: concept
origin: direct
summary: >-
  补齐大模型推理集群的机房物理地基：从 42U 机柜功耗墙与机顶 ToR 讲到 Scale-up / 参数面 Rail-Optimized Clos（RoCEv2 + PFC/ECN）/ 业务存储三平面隔离，横向拆解本地 NVMe、通用 NAS、对象存储与并行文件系统（Lustre / 3FS）的惊群瓶颈，并串起 NetLoader、RFork 与拓扑感知调度闭环。
aliases:
  - 集群基础设施
  - 机房架构
  - 推理集群网络
  - ToR
  - Leaf-Spine
  - Clos 拓扑
  - Rail-Optimized
  - 轨优化
  - RoCEv2
  - PFC
  - ECN
  - DCQCN
  - 参数面网络
  - 业务面网络
  - 共享存储
  - NAS
  - NFS
  - 对象存储
  - 并行文件系统
  - Lustre
  - DeepSeek 3FS
  - 惊群效应
  - Thundering Herd
  - 拓扑感知调度
chapters:
  - '08'
  - '13'
  - '19'
order: 135
sources:
  - 'vllm-ascend@c09d3e20:vllm_ascend/distributed/device_communicators/npu_communicator.py#L40-L54'
  - 'vllm-ascend@8d6180e2:vllm_ascend/distributed/device_communicators/npu_communicator.py#L46-L70'
  - 'vllm-ascend@c09d3e20:vllm_ascend/distributed/kv_transfer/kv_p2p/mooncake/connector.py#L65-L95'
  - 'vllm-ascend@c09d3e20:vllm_ascend/distributed/kv_transfer/kv_pool/ascend_store/ascend_store_connector.py#L99-L130'
  - 'vllm-ascend@8d6180e2:vllm_ascend/distributed/kv_transfer/kv_pool/ascend_store/ascend_store_connector.py#L117-L148'
  - 'vllm-ascend@2c59ff10:vllm_ascend/distributed/kv_transfer/kv_pool/ascend_store/ascend_store_connector.py#L76-L105'
  - 'vllm-ascend@2ed6cbba:vllm_ascend/distributed/kv_transfer/kv_pool/ascend_store/ascend_store_connector.py#L80-L110'
  - 'vllm-ascend@c09d3e20:vllm_ascend/model_loader/netloader/__init__.py#L18-L20'
  - 'vllm-ascend@c09d3e20:vllm_ascend/model_loader/netloader/netloader.py#L432-L460'
  - 'vllm-ascend@c09d3e20:vllm_ascend/model_loader/rfork/rfork_loader.py#L588-L620'
  - 'vllm-ascend@c09d3e20:examples/external_online_dp/README.md#L1-L41'
  - 'https://zhuanlan.zhihu.com/p/2095560295930508953'
  - 'https://e.huawei.com/cn/documents/products/computing/b0b253c4d5da4e05ba80a39e3dc65fd2'
  - 'https://www.hiascend.com/doc_center/source/zh/canncommercial/900/API/hcclug/hcclenvref_07_0005.html'
verified:
  - releases/v0.23.0
  - releases/v0.26.0rc
  - releases/v0.30.0
  - main
evidence: C
relations:
  - to: hardware-devices
    kind: builds-on
    note: 单卡、整机与超节点的硬件边界在该页建立，本页向上扩展到整座机房的机柜、交换网络与共享存储底座
  - to: memory-hierarchy-and-data-movement
    kind: builds-on
    note: 单机内部 NVMe SSD、主机 DRAM、PCIe DMA 与 HBM 的逐级搬运由该页拆解，本页将其延伸至跨机柜集群存储与多平面网络
  - to: cann-hccl
    kind: builds-on
    note: 本页讲清底层 RoCEv2、Rail-Optimized Leaf-Spine 与无损队列，集合通信库如何把算子映射到物理链路见该页
  - to: cluster-serving
    kind: builds-on
    note: 看懂本页的物理机柜、网络平面与存储底座后，再在该页学习 K8s 外部 DP 编排、前缀感知路由与优雅摘流
  - to: netloader-guide
    kind: builds-on
    note: 弹性扩容想绕开共享存储带宽瓶颈时，实例间经 HCCL 直传权重的细节见该页
  - to: rfork
    kind: builds-on
    note: 基于 Planner 与租约的跨实例零拷贝权重快载机制详见该专题
  - to: kv-pool
    kind: builds-on
    note: 当并行存储/NVMe 不仅存模型权重还承接跨节点外置 KV 缓存时，接续阅读该页与 UCM
contradicts: []
updated: '2026-11-30'
---

**单台 8 卡或 16 逻辑卡服务器放进生产机房后，真正决定千卡推理集群稳不稳、扩容快不快的，不只是单卡算力，而是三套物理底座：机柜供电散热与超节点边界、物理隔离的多平面交换网络，以及抗得住百节点同时读几百 GB 权重的分布式存储体系。** 很多线上团队在单机把 `vllm serve` 跑得很顺，一上几十上百个节点就遇到“一扩缩容全集群卡死十几分钟”“跨机 EP 尾延迟忽高忽低”或“API 突发流量把 RDMA 通信拖垮”——根源几乎都藏在机柜、网络平面与 NAS/共享存储这层基础设施里。

```wiki-diagram
file: cluster-infra-plate-datacenter
```

看懂上面这张机房空间剖面，就能把“机柜—网络—存储”三张拼图放到同一张坐标系里（也可以直接 [打开 3D 42U 机柜「背面理线」视角观察竖装 PDU 电源与 ToR 光纤汇聚](#/hardware?vendor=ascend&model=atlas-800t-a2&level=0&rear=1)）。

## 从单台服务器到千卡集群：42U 机柜、功耗墙与 ToR 汇聚

把单台服务器批量堆成算力集群，第一道物理约束不是高度，而是**机柜供电与散热密度（功耗墙）**：

- **42U 标准机柜（1U = 44.45 mm）**：机柜总安装高度约 1.87 米，顶部通常留出 2U–4U 放两台互为冗余的 **ToR（Top-of-Rack，机顶交换机）**，背面两侧挂两根互为备份的竖装 **PDU（配电单元）**，分别接机房 A/B 两路市电或高压直流母线。
- **为什么 42U 机柜常常“装不满”？** 传统风冷机房单机柜供电和冷通道散热上限常在 **15–30 kW** 附近。一台满载 8 卡风冷 AI 服务器（如 Atlas 800T A2 / DGX H100）整机功耗在 5–10+ kW 量级，因此一个风冷柜实际只能装 **2 到 4 台整机**，其余 U 位必须装盲板防止热风回流短路（注：本站 3D 机柜层默认填满是为了直观展示机柜物理尺度，不代表风冷机房满载配电上限）。
- **走向液冷与超节点（SuperPoD）**：随着单卡功耗跨过千瓦级、且大模型 MoE / 长上下文要求更多卡留在同一个高速互联域，新一代架构把单柜功耗推向 **60–130+ kW** 液冷时代——例如 [华为 Atlas 800I A3 的 10U LAAC 液冷辅风整机背板（64×400GE 光口阵列）](#/hardware?vendor=ascend&model=atlas-800i-a3&level=1&rear=1) 通过灵衢（UB）交换柜扩展至超节点，而 [NVIDIA GB200 NVL72 机柜背面](#/hardware?vendor=nvidia&model=gb200-nvl72&level=0&rear=1) 直接在单柜内集成 18 台 1U 液冷计算托盘、9 台 NVLink Switch 托盘、竖装红蓝分液歧管与无源铜缆背板。

## 三大网络平面与 Rail-Optimized Clos 拓扑

把多座机柜连成集群时，绝对不能让用户的 HTTP 请求、K8s 监控心跳、磁盘拉权重和 NPU 之间的集合通信（HCCL / NCCL）挤在同一张网卡与同一套交换机队列里。现代 AI 推理集群标配**三平面物理隔离**：

```wiki-diagram
file: cluster-infra-fig-three-planes-rail
```

### 1. Scale-up 域（机内与超节点高速互联）

单台服务器内 8 张卡之间走 **HCCS / NVLink**，超节点进一步经 **灵衢（UB）/ NVLink Switch** 跨越单机箱把数十到数百张卡拉进同一个高带宽域。**工程铁律**：逐层高频同步的 **张量并行（TP）** 尽量锁在 Scale-up 域内，不到万不得已不跨普通以太网切 TP。

### 2. Scale-out 参数面（RoCEv2 / InfiniBand + Rail-Optimized Clos）

跨节点执行 **MoE 专家并行（EP）**、**流水线并行（PP）** 或 **PD 分离的 KV 传输**，走的是独立的参数面 RDMA 高速网（昇腾集群通常采用 200GE / 400GE **RoCEv2** 直出光口，参见 [CANN 与 HCCL](cann-hccl.md)）。它有两项关键设计：

- **无损以太网三件套（RoCEv2 + PFC + ECN/DCQCN）**：RoCEv2 将 RDMA 协议封装在 UDP/IP 报文中（UDP 目的端口 `4791`），从而能跑在标准三层 Leaf-Spine 交换网上。但 RDMA 极度怕丢包——哪怕丢一个包，Go-Back-N 重传就会把全组尾延迟拉爆。因此交换机需要同时配两道防线：
  1. **ECN（显式拥塞通知）+ DCQCN（主动温柔降速）**：当交换机队列水线刚抬头，立刻在 IP 头打上 CE 拥塞标记；接收端网卡看到后回发 **CNP（拥塞通知包）**，让发送端主动降低注入速率；
  2. **PFC（IEEE 802.1Qbb 优先级流量控制，链路级兜底刹车）**：万一突发流量（如 All-to-All 集中涌入）逼近缓冲区红线，交换机向上游发 PAUSE 帧短暂暂停该优先级队列以保零丢包。**关键陷阱**：如果只开 PFC 不调好 ECN，暂停帧会逐跳反压蔓延成“PFC 暂停风暴”甚至死锁，因此生产网必须把参数面放在独立无损优先级队列并开启 PFC 死锁检测恢复。
- **Rail-Optimized（轨优化）Leaf-Spine Clos 拓扑**：标准两层 Clos 网络由下层 **Leaf（叶交换机）** 和上层 **Spine（脊交换机）** 全互联构成。AI 集群里的每台 8 卡节点拥有 8 个独立参数面网口，**轨优化布线不是把同一台机器的 8 个口全插进同一台 Leaf，而是把所有服务器的 `NPU #0` 连进 `Rail Leaf #0`、`NPU #1` 连进 `Rail Leaf #1`……以此类推**。这样做的好处立竿见影：跨节点的同号卡通信（例如 DP 跨机同步或同 rank 通信）只需经过 **1 台 Rail Leaf** 即可直达，完全不占 Spine 带宽；只有跨不同号卡的 All-to-All 流量才经 Spine 转发（此时配合交换机自适应路由 DLB/AR 缓解静态 ECMP 哈希极化）。

### 3. 业务控制面与存储面（独立主机网卡）

挂载在主机 CPU 侧的普通以太网口负责**前端业务与控制面**（用户 OpenAI API 流量、前缀路由网关 `/load`、ZMQ `KVEvents`、K8s 探针与 Prometheus 指标）以及**存储面**（挂载共享存储读权重与外置 KV 落盘），并另配带外 **iBMC / IPMI** 管理口专管服务器开关机与硬件告警。与参数面物理隔离后，哪怕前端涌入突发大图请求或日志采集飙升，也绝不会干扰参数面的无损队列。

## 现代推理集群里的存储体系：为什么普通 NAS 扛不住百节点并发拉权重

搭完计算节点和交换网，另一个最容易被低估的组件是**集群存储**（单台服务器内从本地 SSD 经主机 DRAM 与 PCIe DMA 搬入 HBM 的细节见 [存储层级与数据搬运](memory-hierarchy-and-data-movement.md)）。在传统 Web 服务里，容器镜像只有几百 MB，挂一个普通 **NAS（网络附加存储，常见协议为 NFS / SMB）** 放配置文件绰绰有余；但在现代大模型推理集群里，一套大参数模型的 `.safetensors` 权重动辄 `140 GB` 到 `600+ GB`，还要支撑弹性扩容时几十台节点同时拉起，甚至承载跨节点外置 KV 缓存落盘。

```wiki-diagram
file: cluster-infra-plate-storage-herd
```

### 四类集群存储横向对比

| 存储形态 | 代表技术 / 协议 | 核心优势 | 典型瓶颈与限制 | 推理集群里的最佳定位 |
| --- | --- | --- | --- | --- |
| **本地 NVMe SSD** | 节点内置 U.2 / E1.S NVMe（单盘 3–14 GB/s，多盘 RAID 可达 20–50+ GB/s） | 带宽独占、延迟最低（数十 µs）、无网络竞争 | 节点间不共享；扩容新机须提前预热或同步镜像 | **节点热缓存层**（预热热门模型权重 + 本地 KV 卸载盘） |
| **通用 NAS** | NFSv3/v4、SMB 单/双控存储网关 | POSIX 目录即挂即用、运维最简单、适合配置文件与小团队共享 | 单网关出口带宽与元数据锁上限低；**百机同时读权重必触发惊群效应** | 小规模开发集群、配置/词表/轻量 LoRA 适配器目录 |
| **对象存储** | S3 / 华为云 OBS（HTTP/REST 分片并发） | 容量近乎无限、每 TB 成本最低、天然高持久多副本 | 非原生低延迟 POSIX 挂载；直拉受业务网出口与单桶限流约束 | **全局模型冷源主仓库**（配合预热器异步分发到本地或并行存储） |
| **并行文件系统 / AI 专用存储** | Lustre、OceanStor Pacific、**DeepSeek 3FS** | 同一份文件切块条带分布到几十上百台存储节点，经 RDMA 聚合出百 GB/s 至数 TB/s 吞吐 | 建造成本与运维复杂度高于 NAS，需配套高速存储网 | **大规模推理共享权重底座 + 外置 KV 落盘池**（如 3FS-KV / UCM 磁盘层） |

> **以 DeepSeek 生产实践中的 3FS 计算存储分离为例**：将持久化共享存储独立于计算集群部署后，多个 Prefill 实例不必绑定到原计算节点，就能直接从独立分布式文件系统集群经高速网络读取可复用的历史分页 `Block KV`（再经主机内存换入设备显存）；这种多存储节点并发吐出架构从根本上避开了单网关 NAS 的出口争抢。关于 3FS 与主机内存、设备显存的三层归属及缓存命中等待拆解，接续见 [DeepSeek 生产实践](deepseek-serving-case.md#计算拆开以后为什么还把存储独立出来)。

### 算一笔清晰账：惊群效应（Thundering Herd）有多致命？

假设一次线上流量洪峰或滚动发版需要 **64 台节点**同时冷启动一个约 `140 GB`（示意，相当于 70B 参数 BF16 权重体积）的模型：

- **挂在 `10 GB/s` 单出口通用 NAS 上**：单台机器测试时 `140 GB ÷ 10 GB/s = 14 s`，看起来很快；但 64 台同时开读时，每台实际只能分得 $10\text{ GB/s} \div 64 \approx 0.156\text{ GB/s}$，纯读权重时间下界直接暴涨到：

$$t_{\text{NAS-64}} = \frac{140\text{ GB} \times 64}{10\text{ GB/s}} = 896\text{ s} \approx 15\text{ 分钟}$$

如果此时 Kubernetes 的 `startupProbe` 宽限只设了 5 分钟，第 5 分钟所有 Pod 会同时被误杀重启、接着再次一起冲向 NAS 读盘，陷入**“超时重启 → 再次抢盘”的雪崩死循环**（探针与冷启动时序详见 [多实例集群部署与路由](cluster-serving.md#长冷启动录图期的-health-探针护栏)）。

```wiki-diagram
file: cluster-infra-fig-storage-scaling
```

## 把冷启动压到秒级：权重分发与拓扑调度闭环

真正成熟的大规模推理集群，不会指望单一一层存储硬扛所有场景，而是按“冷热分层 + 旁路快载 + 拓扑调度”组合拳落地：

1. **三层存储分工**：冷源权重统一托管在**对象存储（OBS/S3）**保持久与版本回滚；在线集群通过**并行文件系统**（或 DaemonSet 异步预热到各计算节点**本地 NVMe SSD**）承接首次拉起；小文件配置与日志放普通 NAS。
2. **弹性扩容走实例间高速旁路（绕开共享存储）**：当线上已有热实例在跑、只需要按分钟/秒级弹出新副本接洪峰时，根本不必再去读磁盘——
   - **[NetLoader](netloader-guide.md)**：新实例经显式配置的已有实例地址建立临时 HCCL 通信组，直接从热 NPU 显存逐张量拉取已切分好的分片权重；
   - **[RFork 权重快载](rfork.md)**：由 Planner 撮合种子实例并管理租约，新实例登记内存并核验清单后，经高速互联按地址分批零拷贝接管热权重。
3. **存储底座复用为外置 KV 池**：如果集群已经铺设了高性能并行存储或大容量节点 NVMe，就可以借 **[KV Pool](kv-pool.md)**（`AscendStoreConnector`）或 **[UCM](ucm.md)** 把超过 HBM 与主机 DRAM 容量的长对话/系统前缀 KV 落到分布式磁盘池，跨实例复用历史 Prefill 计算。
4. **Kubernetes + 拓扑感知调度（Topology-Aware Scheduling）**：硬件网络铺得再好，如果调度器把同一个多机 `EP16` 实例或一对高频交互的 P/D 实例随机塞到跨越多个 Spine 的远端机柜，跨机通信依然会劣化。生产集群通常配合 **Volcano** 等批/拓扑感知调度器与昇腾 Device Plugin，按 **超节点域（SuperPoD）→ 同 Leaf 机柜组 → 同 Spine 域** 的亲和层级编排 Pod，让最重的集合通信留在最短的物理跳数里。

## 集群网络与存储常见误解对照

| 常见误解 | 事实与工程边界 |
| --- | --- |
| “单机测 NAS 读权重只要十几秒，上线 50 台机器肯定也差不多” | **错。** 单机独占全部网关出口带宽，多机同时冷启动会平分同一个出口并放大元数据锁竞争，耗时近似按并发节点数线性恶化。 |
| “只要把以太网换成 400G 交换机，就能直接跑 RoCEv2 无损集合通信” | **错。** 带宽大不等于不丢包。RoCEv2 必须在交换机和网卡端协同配置无损优先级队列、**ECN/DCQCN** 拥塞降速与 **PFC** 防丢包及死锁检测，否则微突发丢包会拖垮整个集群尾延迟。 |
| “一个 42U 机柜高度够放 10 台 4U 服务器，机房就会塞满 10 台” | **不准确。** 机柜装机数首先受限于**机柜配电与散热功耗墙**；传统风冷机柜常只能装 2–4 台高功耗 AI 服务器，只有升级高密液冷与母排后才能逼近满 U 密度。 |
| “有了超节点和高速网络，就不需要关心 K8s 调度把 Pod 分到哪台机了” | **错。** 超节点域与 Rail Leaf 都有物理边界；若调度器不感知拓扑、把同一并行组拆散到不同超节点或不同 Spine 域，跨边界带宽可能陡降一个数量级。 |

## 对照源码

本节汇总 `vllm-ascend` 中承接参数面通信、PD 分离传输、外置 KV 存储池与跨实例权重快载的四版本固定源码锚点，以及本文网络与存储架构的一手公开资料。

### 四版本核验矩阵

| 集群基础设施对接面 | `v0.23.0` (`2c59ff10`) | `v0.26.0rc` (`2ed6cbba`) | `v0.30.0` (`c09d3e20`) | `main` (`8d6180e2`) |
| --- | --- | --- | --- | --- |
| 参数面集合通信器 `NPUCommunicator` | 经 HCCL 承接机内 HCCS 与跨机 RoCE | 同左 | `npu_communicator.py#L40-L54` | `npu_communicator.py#L46-L70` |
| PD 分离高速 KV 传输（Mooncake） | `mooncake_connector.py` | 同左 | 模块化拆分为 `kv_p2p/mooncake/connector.py#L65-L95`（`MooncakeBaseConnector`） | 延续模块化 `MooncakeBaseConnector` |
| 外置 KV 存储池 `AscendStoreConnector` | `ascend_store_connector.py#L76-L105` | `ascend_store_connector.py#L80-L110` | `ascend_store_connector.py#L99-L130` | `ascend_store_connector.py#L117-L148` |
| 实例间权重快载（NetLoader / RFork） | 已含 `register_netloader()` 与早期 `RForkModelLoader`（`rfork_loader.py`） | 同左，已含 NetLoader 与早期 `RForkModelLoader` | 含 `netloader/__init__.py#L18-L20`、`netloader.py#L432-L460`；RFork 演进至 Planner + Session 机制（`rfork_loader.py#L588-L620`） | 延续 NetLoader 与 Planner + Session 架构持续演进（RFork 专题主锚点在 `main`） |

### 来源索引

- `[C1]` `vllm-ascend@c09d3e20:vllm_ascend/distributed/device_communicators/npu_communicator.py#L40-L54`（对照 `8d6180e2#L46-L70`）— 昇腾设备侧集合通信器 `NPUCommunicator` 对接 HCCL 参数面通信域。
- `[C2]` `vllm-ascend@c09d3e20:vllm_ascend/distributed/kv_transfer/kv_p2p/mooncake/connector.py#L65-L95` — PD 分离跨节点 KV 高速传输基类 `MooncakeBaseConnector`。
- `[C3]` `vllm-ascend@c09d3e20:vllm_ascend/distributed/kv_transfer/kv_pool/ascend_store/ascend_store_connector.py#L99-L130`（对照 `2c59ff10#L76-L105`、`2ed6cbba#L80-L110`、`8d6180e2#L117-L148`）— 外置 KV 共享池连接器 `AscendStoreConnector`。
- `[C4]` `vllm-ascend@c09d3e20:vllm_ascend/model_loader/netloader/__init__.py#L18-L20`、`netloader.py#L432-L460` — NetLoader 注册与从热实例经网络加载权重入口。
- `[C5]` `vllm-ascend@c09d3e20:vllm_ascend/model_loader/rfork/rfork_loader.py#L588-L620` — RFork 跨实例零拷贝权重加载入口。
- `[C6]` `vllm-ascend@c09d3e20:examples/external_online_dp/README.md#L1-L41` — 多机多卡外部 DP 集群协同拉起参考示例。
- `[S1]` [DeepSeek 生产推理架构文章](https://zhuanlan.zhihu.com/p/2095560295930508953) — 面向大规模推理的 E/P/D 阶段分离与 3FS 计算存储分离架构依据（DeepInfer 固定问答指向的自有文章；站内详析见 [DeepSeek 生产实践](deepseek-serving-case.md)）。
- `[S2]` [华为 Atlas 800T A2 产品文档](https://e.huawei.com/cn/documents/products/computing/b0b253c4d5da4e05ba80a39e3dc65fd2) — 4U 整机与 8×200GE RoCE 参数面直出光口规格依据。
- `[S3]` [CANN HCCL 环境变量参考](https://www.hiascend.com/doc_center/source/zh/canncommercial/900/API/hcclug/hcclenvref_07_0005.html) — 参数面网卡隔离与 HCCL 建链配置依据。
