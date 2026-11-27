---
id: engram-conditional-memory
title: Engram 条件记忆：N-gram 哈希查表与 Host DRAM / RDMA 共享
type: concept
origin: direct
summary: >-
  Engram 是按紧邻词元短组合（N-gram）哈希稀疏查表的只读记忆层。因整表可达数百 GiB 且每步仅读少量命中行，昇腾支持将其卸载到主机主存或跨实例共享池，把板载高带宽显存留给主干权重与动态 KV cache。
aliases:
  - Engram
  - Engram CPU offload
  - dp_shared_memory
  - engram-config
  - 条件记忆表
  - Engram 条件记忆
  - Conditional Memory
  - N-gram 哈希记忆
  - shared_engram
  - Shared Engram
  - EngramConfig
  - embedding_across_dp
  - ETP
  - EDP
  - Host UVA
  - HOST_UVA
  - HostUvaBuffer
  - SharedUvaBuffer
  - aclrtHostRegisterV2
  - HIXL
chapters:
  - '07'
order: 1
sources:
  - 'https://arxiv.org/html/2609.19969v1'
  - 'vllm@ced6857a:vllm/config/engram.py#L18-L115'
  - 'vllm-ascend@c09d3e20:vllm_ascend/patch/platform/patch_engram_config.py#L19-L45'
  - 'vllm-ascend@c09d3e20:vllm_ascend/distributed/parallel_state.py#L79-L107'
  - 'vllm-ascend@c09d3e20:vllm_ascend/models/deepseek_v41/engram/hash_state.py#L31-L105'
  - 'vllm-ascend@c09d3e20:vllm_ascend/models/deepseek_v41/engram/parallel.py#L22-L96'
  - 'vllm-ascend@c09d3e20:vllm_ascend/models/deepseek_v41/engram/embedding.py#L51-L120'
  - 'vllm-ascend@c09d3e20:vllm_ascend/models/deepseek_v41/engram/embedding.py#L345-L405'
  - 'vllm-ascend@c09d3e20:vllm_ascend/models/deepseek_v41/engram/layer.py#L14-L57'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ops/triton/docs/engram.md#L1-L36'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ascend_config.py#L681-L689'
  - 'vllm-ascend@8d6180e2:vllm_ascend/distributed/parallel_state.py#L80-L137'
  - 'vllm-ascend@8d6180e2:vllm_ascend/models/deepseek_v41/engram/npu.py#L25-L69'
  - 'vllm-ascend@8d6180e2:vllm_ascend/models/deepseek_v41/engram/npu.py#L156-L215'
  - 'vllm-ascend@8d6180e2:vllm_ascend/models/deepseek_v41/engram/npu.py#L296-L360'
  - 'vllm-ascend@8d6180e2:vllm_ascend/models/deepseek_v41/engram/embedding.py#L100-L175'
  - 'vllm-ascend@8d6180e2:vllm_ascend/models/deepseek_v41/engram/embedding.py#L220-L335'
  - 'vllm-ascend@8d6180e2:vllm_ascend/ascend_config.py#L457-L491'
  - 'vllm-ascend@8d6180e2:vllm_ascend/ascend_config.py#L795-L819'
  - 'vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/local_weights.py#L1-L97'
  - 'vllm-ascend@8d6180e2:docs/source/user_guide/feature_guide/shared_engram.md#L1-L189'
  - 'vllm-ascend@8d6180e2:docs/source/user_guide/feature_guide/shared_engram_rdma.md#L1-L86'
  - 'vllm-ascend@8d6180e2:vllm_ascend/models/deepseek_v41/engram/shared_rdma.py#L27-L56'
  - 'vllm-ascend@8d6180e2:vllm_ascend/models/deepseek_v41/engram/shared_rdma.py#L252-L356'
verified:
  - releases/v0.30.0
  - main
evidence: C
relations:
  - to: deepseek-v4-1-flash
    kind: builds-on
    note: DeepSeek-V4.1-Flash 整机结构与 CED / CSA2 / Engram 三笔内存账的分工背景
  - to: deepseek-serving-case
    kind: builds-on
    note: 跨实例 P/D 部署下 Engram 与 KV 传输、连接器拓扑如何配合
  - to: kv-cache-cpu-offload
    kind: alternative-to
    note: 同样占用主机 DRAM，但一个是只读模型参数表、一个是每请求动态 KV 历史
  - to: rfork
    kind: builds-on
    note: main 上 RFork 快载如何单独加载、豁免并释放 Engram Host DRAM 表
  - to: cann-hccl
    kind: builds-on
    note: HCCL 设备通信与 Gloo 主机协调组在 ETP / EDP 分组中的职责差异
  - to: model-runner-v2
    kind: builds-on
    note: A3 跨实例 shared_engram 强制 Model Runner V2，且 MRV2 在多 DP/PCP 下自动推导开启 dp_shared_memory
  - to: cpu-binding
    kind: builds-on
    note: Engram 启用 Host DRAM 卸载时绑核须跳过页迁移（migrate_memory=False），避免破坏 HOST_UVA 钉页映射
  - to: host-memory-and-hugepages
    kind: builds-on
    note: SharedUvaBuffer 借助 POSIX /dev/shm、MADV_HUGEPAGE 透明大页提示与 aclrtHostRegisterV2 锁页建立主机底座
  - to: sleep-mode
    kind: conflicts-with
    note: A3 跨实例 shared_engram 与 Sleep Mode 互斥，不能在同一消费实例上同时启用
contradicts: []
updated: '2026-11-19'
---

**Engram（条件记忆表）在模型主干指定层中按层、按独立查表分支（哈希头）存放只读参数大表。推理到每个 token（分词编号）时，先拼成相邻短语组合（N-gram）算出各头行号，取出命中向量后经门控权重融入当前隐藏状态。** 它让模型不必把海量事实短语塞进每步必乘的注意力或专家矩阵里，改用按内容稀疏查表扩充容量。

这项机制只插在主干的少数指定层里（见 [DeepSeek-V4.1-Flash](deepseek-v4-1-flash.md#固定配置里哪些数字属于哪一部分)）。读本页先把三笔工程账拆开：第一，**单步前向只读取哈希命中的极少数行**；第二，**主机卸载（`cpu_offload`）只把整表静态底存从 NPU 板载显存（HBM）移到主机主存（Host DRAM）**；第三，**机内或跨实例共享只减少重复的静态底存副本，各副本每步查表、反量化与通信仍有各自成本**。

```wiki-diagram
file: engram-plate-dram-cutaway
```

## 为什么大表不塞进计算权重，而改用 N-gram 哈希查表？

普通大模型每步前向都要把整层密集矩阵（注意力投影、前馈网络 MLP 或选中的混合专家 MoE）搬进计算单元乘一遍；若靠扩大计算矩阵记短语知识，显存与访存带宽会同步暴涨。**Engram 换了一条路：只扩只读“词典”，不扩每步参与矩阵乘的参数量。** 对每个当前 token，它只按紧邻的短窗口（2-gram、3-gram……直至上限 `engram_max_ngram_size`）在指定层（`engram_layer_ids`）算哈希，从上亿行表里取出几行，经轻量投影与门控加回残差流。

```wiki-diagram
file: engram-fig-lookup-flow
```

沿图上四步拆开看单步前向怎样运行：

1. **拼短语前文并算 N-gram 哈希。** 哈希状态类 `AscendNgramHashState` 依次从当前批次块前文、回看缓冲 `lookback` 与可选的滑动窗口注意力（SWA）槽位补齐前文编号。遇到图片占位符等死标记（`engram_dead_mask`）时当场截断前文，防止拼出跨模态伪短语；空请求与填充位填 `-1`，不会串读其他请求。输出为 `[tokens, num_layers, (max_ngram - 1) * num_heads]` 的 `int32` 哈希行号。
2. **按需跨副本汇集哈希。** 仅当存在同节点跨副本切分表的 **`EDP` 组**（Engram Data Parallel，跨数据并行与上下文并行副本拆表）**且未开启机内共享**时，各副本才需经 `gather_engram_hashes` 在 `edp` 组内做 `All-Gather` 拼齐待查哈希。单副本、纯张量并行（TP）设备驻留，或已开启 `dp_shared_memory` 让同机副本共读同一份主机表时，均直接本地查表，**不触发这一步跨副本通信**。
3. **按头分片查表与分组反量化。** 全部哈希头均分给参与分片的卡，每卡负责 `local_heads` 个连续头段。自定义算子框架 Triton 编写的查表核 `engram_lookup` 为每个 `(token, head)` 写出一行，越界或无效 ID 直接置 0；支持 `BF16`、组宽 32 的 `INT8`（配 `FP32` 缩放）与 A5 原生 `MXFP8`（每 32 项配 1 字节 `E8M0` 指数尺）。**无论整表驻留在 HBM 还是 Host DRAM，每步只有命中的几行被反量化成 `BF16` 写进 HBM。**
4. **归集全部头并做门控融合。** 若表按 `EDP` 跨副本切分且未开共享，先用 `exchange_engram_rows` 做 `AllToAll` 把命中行送回源请求副本；再当 `TP > 1` 时经 `tensor_model_parallel_all_gather` 拼齐本副本的全部头。最后 `AscendEngram` 用复制线性层 `wkv` 投出键值向量，按当前隐藏状态算门控权重加回残差流（A5 无旋转矩阵时走融合核 `fused_engram_gate`）。

用一个极简教学示意看清规模对比。设某层有 $H = 4$ 个哈希头（每头 $2.5 \times 10^7$ 行，整层共 $10^8$ 行）、每头宽 $d = 256$、采用组 32 的 INT8 存储（每行 256 B 量化码加 32 B 缩放，共 $288\text{ B}$）。整层底存为 $10^8 \times 288\text{ B} = 28.8\text{ GB} \approx 26.82\text{ GiB}$（按 $1024^3\text{ B}$ 折算）；设本步仅处理 $T = 8$ 个 token，每 token 每头命中 1 行：

| 维度 | 整表静态底存 | 本步实际查表命中量（示意） | 关键差异 |
|---|---|---|---|
| 行数 | $100{,}000{,}000$ 行（$4$ 头合计） | $8 \times 4 = 32$ 行 | 每步只触达千万分之几的条目 |
| 数据量 | $10^8 \times 288\text{ B} \div 1024^3 \approx \mathbf{26.82\text{ GiB}}$ | $32 \times 288\text{ B} = \mathbf{9{,}216\text{ B}}$（反量化 `BF16` 为 **16 KiB**） | 访存极度稀疏，按命中行线性计费 |
| 归属与生命周期 | 模型只读权重，所有请求共用 | 结果仅供本步使用（缓冲可复用或随图保留） | 不像 KV cache 随上下文持续累积 |

正因为**底存极大、单步触达极少、内容全程只读**，把整张表硬留在昂贵的 NPU HBM 里极不划算：每张卡既要被几百 GiB 的大表挤爆显存，又要为极低密度的随机读付出高昂容量代价。反过来，Host DRAM 容量大、成本低，只要能避免“每步先把整表搬回 NPU”，就能把宝贵的 HBM 腾出来给 KV cache 和主干权重。

## Host DRAM 卸载、机内共享与 NPU 并行组（`etp` / `edp`）

昇腾上的 Engram 不是只有一种摆法，而是按显存预算、主机内存预算和设备拓扑形成四档渐进方案：

```wiki-diagram
file: engram-fig-offload-sharing
```

### 1. 为什么 `cpu_offload` 不用把整表拷回 NPU？

打开 `--engram-config '{"cpu_offload":true}'` 后，`AscendParallelEngramEmbedding` 不在 HBM 申请整表，而是由 `HostUvaBuffer` 在主机内存分配空间，利用统一虚拟寻址（**UVA**，让 NPU 直接按统一指针访问锁页后的主机内存）。随后它调昇腾 CANN 运行时的 `aclrtHostRegisterV2` 将该段内存钉页注册，并用 `aclrtHostGetDevicePointer` 取得 NPU 可直读的设备地址（宿主机 `memlock`、`/dev/shm` 与大页见[主机内存、大页与 IPC 稳态](host-memory-and-hugepages.md)；开启 [CPU 绑核](cpu-binding.md) 时，`v0.30.0+` 设 `migrate_memory=False` 跳过页迁移以保护 UVA 映射）。

为避免对数亿行大表使用全局 32 位偏移造成整数溢出，`npu.py` 按 `CHUNK_ROWS = 1 << 22`（每块 $4{,}194{,}304$ 行）切块并发布一张**分块设备指针表**。前向时，NPU 上的 Triton 核 `gather_dequantize_host_uva` 持该指针表越过总线按行直读 Host DRAM、现场反量化成 `BF16` 写回 HBM，既不做整表主机到设备（H2D）拷贝，也无需 CPU 代劳查表。

### 2. `dp_shared_memory`（Gloo）与 NPU 并行组（`etp` / `edp`）的分工

多卡多副本部署时，Engram 面临两套互相牵制的分布式组（设备通信组与主机协调组的底层差异见 [CANN 与 HCCL](cann-hccl.md)）：

| 通信组 / 选项 | 底层后端与设备通信器 | 负责什么 | 适用前提与取舍 |
|---|---|---|---|
| `etp`（`embedding_across_dp=true`） | `HCCL`（设备通信） | 跨 `TP × DP` 联合切分嵌入表（`main` 在 `PCP > 1` 时重建真实 `TP × DP` 组） | 缩小单卡分片，但每步跨 DP 通信；不支持弹性 EP |
| `edp`（`dp_shared_memory=false`） | `HCCL`（`use_device_communicator=True`） | 把表头按同节点 `DP × PCP` 切分，每步先 `All-Gather` 哈希、再 `AllToAll` 交换命中行 | 要求 `n_hash_cols` 必须能被 `TP × EDP` 总分片数整除 |
| `edp`（`dp_shared_memory=true`） | **`Gloo`**（`use_device_communicator=False`） | 仅启动时协调 POSIX 共享内存段名与加载同步；运行期各副本直读同一份主机内存 | 查表层视 `dp_size=1`，**免除每步 EDP 通信**并解除跨 DP 头整除限制 |

这段分工解释了两个常被问到的现象：

- **什么时候需要开 `dp_shared_memory`？** 若单机跑了 $D$ 个本地 DP 副本（每份表大小为 $E$），各自用 `HostUvaBuffer` 加载会把主机内存占成 $D \times E$。启用 `dp_shared_memory` 后，`SharedUvaBuffer` 由组内 leader 在 `/dev/shm` 创建一份 POSIX `SharedMemory`（并尝试 `MADV_HUGEPAGE` 透明大页），其余同机副本直接 attach 并各自钉页注册，把主机底存从 $4E$ 压到 $E$。此时 `edp` 组只在启动期走 CPU 侧 **Gloo** 交换段名，运行期无跨 DP 查表通信。
- **为什么 A3 教程或 MRV2 多副本下不开共享会报错或自动改写？** 建层要求哈希头数被 `TP × EDP` 整除。以 24 个头配单台 A3 的 16 个逻辑设备（如 `DP4 × TP4`）为例，不开共享时 $24 \div 16 = 1.5$ 不整除而抛 `ValueError`；开启后只按本副本 `TP=4` 切头（$24 \div 4 = 6$）。此外，在 [Model Runner V2](model-runner-v2.md) 且 `DP > 1` 或 `PCP > 1` 时，为避免空闲副本无哈希可算而卡死集合通信，`main` 在配置存在、`cpu_offload=True` 且尚未开启共享时自动把 `dp_shared_memory` 置为 `True`（`v0.30.0` 此处漏检了 `cpu_offload` 守卫，若显式设 `cpu_offload=false` 会触发校验冲突）。

### 3. 跨实例共享（`main`：`shared_engram`）与两种传输路线

机内 `dp_shared_memory` 把“每副本一份”压成了“每台机器一份”。但在多机 P/D 分离集群里（见 [DeepSeek 生产实践](deepseek-serving-case.md)），做个简化推演：设 3 台 P 加 1 台 D 共 4 台主机各持一份约 `200 GiB` 的表，全集群仅表底存就占约 `800 GiB` Host DRAM，与 KVPool 争抢主机内存（分账见[主机内存、大页与 IPC 稳态](host-memory-and-hugepages.md)）。

`vllm-ascend@main`（`8d6180e2`）为此新增跨实例 `shared_engram`：由独立常驻 **Owner 进程**加载唯一一份只读表，各消费实例校验 checkpoint 指纹后接入，本地贡献 0 字节整表底存。它按硬件互联分两条路线：A3 经超节点共享内存服务 **MemFabric BM** 暴露跨机全局虚拟地址（**GVA**）直接映射（启动前先预热芯片内控制核 **AICPU** 元数据算子防录图阻塞）；A2/A5 经高速单边传输库 **HIXL** 走远程直接内存访问（**RDMA**，A2 走 RoCE 网卡、A5 走灵衢 UB/URMA 总线）按行拉取：

| 特性 | A3 路径（`backend: "a3"`，MemFabric BM GVA） | A2 / A5 路径（`backend: "a2" \| "a5"`，HIXL RDMA） |
|---|---|---|
| 表驻留与共享方式 | Owner 将 INT8 加载进 MemFabric BM DRAM；消费者经 `gva_to_va(..., LOCAL_DEVICE)` 一次解析为 NPU 指针表 | Owner 将 INT8 或 FP8 留在普通 DRAM，按每个连接读者分配有界钉页中转区（协商行数 `capacity ≤ 262,144`） |
| 运行期查表路径 | **远程指针直读**：现有 NPU Triton 核直接 load + 反量化进 HBM，无每步拷贝或 GVA 查询 | **显式按行拉取**：NPU 哈希 → CPU 发 TCP 给 Owner → **HIXL READ**（RoCE 或 UB/URMA）写进消费者 HBM 缓冲 → 反量化 |
| 多层打包优化 | 两层 Engram 共享同一进程级 BM 会话、各自使用独立 BM 对象 | 当 Owner 宣告 `batch_lookup` 且两层选中总行数 $\le \text{capacity}$ 时单次 READ 打包拉回；旧 Owner、超容量及单 rank 直接图缓冲路径退回逐层读 |
| 前置硬约束 | **强制 MRV2** 与 `cpu_offload`；需修复版 MemFabric wheel（`cafd1251`）；预热 AICPU 算子；不支持 `dummy` 与 `sleep_mode` | 需编译 `libengram_hixl.so`；**强制 `--shutdown-timeout > 0`**（默认 120s）优雅退租；A5 传 `--local-comm-res` 指定 UB 资源 |

区别于上文 `4 × 200 ≈ 800 GiB` 的简化推演，官方 `shared_engram.md` 记录了一组 4 台 A3 超节点实测（3 组 `DP4/TP4` Prefill + 1 组 `DP8/TP2` Decode，共 64 个逻辑 NPU，CANN 9.2 + torch-npu 2.10；运行时调优见 [CANN Runtime 与任务下发调优](ascend-runtime-and-tuning.md)）。1 个 Owner 持有 2 层表（4 个 BM 对象），64 个 Worker 挂载 128 个层视图，**全集群 Engram 表底存实测从约 824 GiB 降至约 208 GiB**（4 份合 1 份，该组 `824 / 208 GiB` 数字仅统计表底存，不含其余系统或设备内存）。实测 1440/1440 请求零错误，各长度桶 QPS 与原生机内卸载持平；20–40K 桶两侧 TTFT P50 均未达 7s 目标。

### 4. 与 RFork 权重快载的协同边界（`main`）

当模型启用 [RFork 权重快载](rfork.md) 时，跨节点 NPU HBM 传输只搬运设备侧主干权重，不把几百 GiB 的主机 Engram 表塞进设备传输域（主机注册内存与设备显存生命周期的运行期边界见 [CANN Runtime 与任务下发调优](ascend-runtime-and-tuning.md)）。`vllm_ascend/model_loader/rfork/local_weights.py` 在 `main` 上专门为 `cpu_offload=True` 的 `AscendParallelEngramEmbedding` 做了三段协同：

1. **本地独立填表**：加载前由 `load_local_weights` 从本地存储独立填满 Host 表，并记录弱引用与地址指针；
2. **豁免网络登记**：随后由 `get_local_tensor_ids` 将已就绪的 Host 表张量豁免于 RFork 传输登记；
3. **安全回退释放**：若 RFork 失败回退，由 `release_local_weights` 仅对归属当前模型的表调用 `close_host_offload` 释放钉页映射，防止草稿模型误释放与主模型共享的表存储。

## 常见误解

- **“把 Engram 卸载到 CPU，就能把请求的 KV cache 也顺带卸载到主机内存。”** 不对。Engram 是所有请求共用的只读权重表，KV cache 是每条请求随上下文增长的动态历史（其主机卸载见 [KV Cache CPU 卸载](kv-cache-cpu-offload.md)）；开启 `cpu_offload` 不搬动 KV cache，也不免除主干权重与算子的 HBM 占用。
- **“开了 `dp_shared_memory`，整个 P/D 集群就只存一份 Engram 表。”** 不对。`dp_shared_memory` 基于节点内共享内存段与 `Gloo` 组，只做到**每台机器一份**；跨多台机器合为一份需用 `main` 的跨实例 `shared_engram`。
- **“多副本共享一份主机内存，总线读取带宽和查表计算也就合并成一份了。”** 不对。共享省的是主机 DRAM **容量**与启动时的重复加载；运行期每个 DP 副本处理的 token 不同，各自的 NPU 仍要独立发起查表、反量化和 TP 归集，跨总线带宽需求与并发查表量仍按副本叠加。
- **“在 A2/A5 上启用 HIXL `shared_engram` 必须关掉解码图模式，或者直接强杀消费者进程也没关系。”** 都不对。在该 HIXL 路径下，查表在解码图回放前执行（单 rank 直接图缓冲路径保留逐层查表，不引入新解码图限制）；但无超时强杀消费者会让 Owner 保守滞留租约，须设 `--shutdown-timeout > 0` 并先停消费者再停 Owner。
- **“只要看到 `cpu_offload` 打开，就一定避免了所有 NPU 通信。”** 不对。`TP > 1` 时查完命中行仍需 `tensor_model_parallel_all_gather` 拼齐本副本各头；若存在 `EDP` 拆表且未开 `dp_shared_memory`，还会执行跨副本 `All-Gather` 哈希与 `AllToAll` 换行（单副本或纯 TP 则无 EDP 通信）。

## 对照源码

### 怎么开

1. **单机 Host DRAM 卸载与机内 DP 共享（`v0.30.0` 及 `main`）**
   必要条件是节点内共享组能访问同一共享内存段且 `/dev/shm` 容量够放整表与对齐开销（容器部署中通常通过 `--ipc=host` 建立共同 IPC 视图）。启动 `vllm serve` 时传入：

   ```bash
   --engram-config '{"cpu_offload":true,"dp_shared_memory":true}'
   ```

   `cpu_offload` 缺省读取环境变量 `VLLM_PLE_CPU_OFFLOAD`（上游默认启用）。`dp_shared_memory` 要求 `cpu_offload=True` 且 `DP > 1` 或 `PCP > 1`（`patch_engram_config.py` 将上游仅认 `DP > 1` 放宽为 `DP > 1` 或 `PCP > 1`，并移除 CUDA-only 限制）。在 MRV2 下，`main` 仅在配置存在、`cpu_offload=True`、尚未开启共享且 `DP > 1` 或 `PCP > 1` 时自动置 `dp_shared_memory=True`；`v0.30.0` 的 `derive_and_validate` 漏检了 `cpu_offload`，若显式设 `cpu_offload=false` 会触发派生校验冲突。

2. **跨实例共享池（仅 `main`）**
   - **A3（MemFabric BM GVA）**：先在独立监督进程启动 Owner，等待日志输出 `POOL_READY`（Owner 与消费实例须使用同一不可变 checkpoint，且消费端强制 Model Runner V2）：
     ```bash
     python -m vllm_ascend.shared_engram \
       --backend a3 --model /models/immutable-checkpoint \
       --endpoint OWNER_ADDRESS:29500 --device 0
     ```
     各消费实例在保持 `--engram-config '{"cpu_offload":true,"dp_shared_memory":true}'` 的同时，向 `--additional-config` 合并：
     ```json
     {"shared_engram":{"backend":"a3","endpoint":"OWNER_ADDRESS:29500"}}
     ```
   - **A2 / A5（HIXL RDMA）**：先编译 `libengram_hixl.so`，启动 Owner（`--backend a2|a5` 加 `--fabric ub|roce`，配 `--engine-endpoint` 及互斥的 `--listen-port` 或 `--local-comm-res`）。消费端须设 `--shutdown-timeout > 0` 并合并 `shared_engram`；连接时按 `max(65536, capacity, max_tokens × local_heads)` 协商行数（上限 `262,144` 行）。停服须**先停流量与全部消费者，确认退出后再停 Owner**。

### 会报什么错

| 触发条件 | 源码检查与报错信息 | 排查入口 |
|---|---|---|
| 显式传 `dp_shared_memory=True` 但 `cpu_offload=False`（或 `v0.30.0` MRV2 漏守卫自动派生冲突） | `ValueError: dp_shared_memory requires cpu_offload=True` | 核对 `--engram-config` 与版本分支 |
| 单副本、缺节点内共享组或同开弹性 EP | `dp_shared_memory requires data_parallel_size > 1 or prefill_context_parallel_size > 1.` / `dp_shared_memory needs a node-local sharing group with more than one rank` / `...not supported with elastic EP.` | 核对 `DP / PCP`、共享组与 `enable_elastic_ep` |
| 头数无法被 `TP × EDP` 均分 | `ValueError: Engram requires uniform head shards: ... cannot be divided over ... TP x EDP shards...` | 调整 `TP` 或启用 `dp_shared_memory` |
| TP 或 EDP 跨节点 | `Ascend Engram requires the TP ranks of one replica to stay on a single node` / `...all DP replicas to share the same node and shared-memory namespace` | 核对节点拓扑与共享内存视图 |
| A3 `shared_engram` 缺 MRV2、缺 `cpu_offload`、传 A2/A5 字段或同开 `sleep_mode` / `dummy` | `shared_engram requires Model Runner V2` / `shared_engram requires Engram cpu_offload` / `A3 does not accept A2/A5 shared Engram options` / `Shared host Engram does not support dummy loading or sleep mode` | 核对 `VLLM_USE_V2_MODEL_RUNNER=1`、`cpu_offload` 与附加字段 |
| A2/A5 未设退出超时，或配置 / 派生 / 单层运行期行数超限 | `shared_engram requires --shutdown-timeout > 0...` / 静态 `shared Engram capacity must be in [1, 262144]` / 派生 `shared Engram lookup needs ... rows, exceeding the supported limit 262144` / 运行期 `EngramCapacityError: Engram batch exceeds configured remote capacity` | 加大 `--shutdown-timeout`，核对 `max_tokens × local_heads` 与协商 `capacity` |
| CANN 主机内存钉页失败 | `RuntimeError: aclrtHostRegisterV2 failed: rc=...` | 核对 `/dev/shm` 上限、容器 `IPC`、宿主机锁定内存限额（`ulimit -l`） |

### 开销和什么时候别开

- **Host DRAM 与 `/dev/shm` 账目须单算**：卸载只是把数百 GiB 的表从 HBM 搬到 Host DRAM。部署前须按[主机内存、大页与 IPC 稳态](host-memory-and-hugepages.md)把唯一表底存、HIXL 每个连接读者的钉页中转缓冲、KVPool 与进程内存分开核算；`dp_shared_memory` 共享段不按 worker 数重复乘算。
- **不适用场景**：需要 [Sleep Mode](sleep-mode.md) 或 `dummy` 加载时不能开 A3 `shared_engram`。控制面 TCP 不带鉴权加密，须在可信内网使用；旧版未合入 `cafd1251` 的 MemFabric wheel 在退出时可能重复加载原生库中止；A2/A5 无法保证消费者优雅退出或独立监听端口时，不要开 HIXL 共享。
- **辅助流重叠开关**：`additional_config.multistream_engram_overlap` 可将哈希、查表与 DP/TP 交换放到辅助流提前准备，但实际收益与解码图配合仍须在目标负载上实测。

### 版本差异

| 核验维度 | `v0.23.0 (2c59ff10)` | `v0.26.0rc (2ed6cbba)` | `v0.30.0 (c09d3e20)` | `main (8d6180e2)` |
|---|---|---|---|---|
| Engram 模块与配置补丁 | 无（0 个相关文件） | 无（0 个相关文件） | 引入 `models/deepseek_v41/engram/`、`ops/triton/engram_*.py` 与 `patch_engram_config.py`（路径名含 `engram` 共 23 个文件，含文档与测试） | 扩展至 39 个含 `engram` 路径文件（含文档与测试），新增跨实例共享与生命周期/RFork 协同 |
| 并行组初始化（`etp` / `edp`） | 无 | 无 | `parallel_state.py` 仅在 `PCP > 1` 时建 `edp` 组（共享用 `gloo`、非共享用设备后端），未单独重建 `_ETP` | 新增 `etp` 组重建（`embedding_across_dp` 且 `PCP > 1` 覆盖上游 `_ETP` 回退），并放宽 `PCP == 1` 下 `dp_shared_memory` 的 `edp` 建组条件 |
| Host DRAM 卸载与机内共享 | 无 | 无 | 支持 `HostUvaBuffer`、`SharedUvaBuffer`；MRV2 在 `DP > 1` 或 `PCP > 1` 时自动置 `dp_shared_memory=True`（缺 `cpu_offload` 守卫） | 新增 `HOST_OFFLOAD_STORAGE_ATTR` 防 reload 建回 NPU；MRV2 自动开启补齐 `cpu_offload=True` 等五项前提 |
| 跨实例共享（`shared_engram`） | 无 | 无 | 无（无 `shared_pool.py` / `shared_rdma.py` / `SharedEngramConfig`） | 新增 A3 MemFabric BM GVA（`shared_engram.md`）与 A2/A5 HIXL RoCE/UB RDMA（`shared_engram_rdma.md`），含 `csrc/engram_hixl/native.cpp` |
| RFork 宿主表协同 | 无 | 无 | 无 `model_loader/rfork/local_weights.py` | 新增 `local_weights.py`，实现本地独立加载、弱引用就绪豁免与安全回退释放 |

### 源码位置

| 机制环节 | 固定源码与文档锚点 |
|---|---|
| 上游 `EngramConfig`、字段默认与校验 | `vllm@ced6857a:vllm/config/engram.py#L18-L115` |
| 昇腾配置补丁（解除 CUDA 限制与放宽 `PCP > 1`） | `vllm-ascend@c09d3e20:vllm_ascend/patch/platform/patch_engram_config.py#L19-L45` |
| `etp` 与 `edp`（Gloo vs HCCL）建组 | `c09d3e20`：`parallel_state.py#L79-L107`；`8d6180e2`：`parallel_state.py#L80-L137` |
| N-gram 哈希状态、SWA 槽位适配与死标记过滤 | `vllm-ascend@c09d3e20:vllm_ascend/models/deepseek_v41/engram/hash_state.py#L31-L105` |
| `EDP` 哈希汇集（含 A5 recompute 固定槽位）与 `AllToAll` 换行 | `vllm-ascend@c09d3e20:vllm_ascend/models/deepseek_v41/engram/parallel.py#L22-L96` |
| 分片嵌入表、Host UVA 卸载与前向查表 | `c09d3e20`：`embedding.py#L51-L120`、`#L345-L405`；`8d6180e2`：`embedding.py#L100-L175`、`#L220-L335` |
| `HostUvaBuffer` / `SharedUvaBuffer`、`CHUNK_ROWS` 与 INT8 量化 | `vllm-ascend@8d6180e2:vllm_ascend/models/deepseek_v41/engram/npu.py#L25-L69`、`#L156-L215`、`#L296-L360` |
| `AscendEngram` 投影与门控融合 | `vllm-ascend@c09d3e20:vllm_ascend/models/deepseek_v41/engram/layer.py#L14-L57` |
| Triton 算子职责与 A3/A5 硬件边界 | `vllm-ascend@c09d3e20:vllm_ascend/ops/triton/docs/engram.md#L1-L36` |
| `SharedEngramConfig`、HIXL 容量协商与 MRV2 自动共享推导 | `c09d3e20`：`ascend_config.py#L681-L689`；`8d6180e2`：`ascend_config.py#L457-L491`、`#L795-L819`、`shared_rdma.py#L27-L56`、`#L252-L356` |
| RFork 宿主 Engram 表本地加载、豁免与释放 | `vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/local_weights.py#L1-L97` |
| 跨实例共享用户指南（A3 MemFabric BM 与 A2/A5 HIXL RDMA） | `vllm-ascend@8d6180e2:docs/source/user_guide/feature_guide/shared_engram.md#L1-L189`；`shared_engram_rdma.md#L1-L86` |

**证据与边界索引：** 论文结构动机见 [S1]；上游字段与昇腾补丁见 [C2][C3]；`etp` / `edp` 建组与 Gloo 分支见 [C4][C12]；哈希、跨副本换行、分片查表与门控见 [C5][C6][C7][C8][C9]，Triton 路由边界见 [S10]。MRV2 自动开启差异、UVA/共享缓冲、重载保护、配置校验及 HIXL 容量协商与批量回退见 [C11][C13][C16][C18][C19][C23][C24]；RFork 协同见 [C20]；A3 4 机 824→208 GiB 实测与 HIXL 停服要求见 [S21][S22]。正文 $H=4, d=256, 10^8$ 行与 $4E \to E$ 为教学推导 [A][D]，未在真实硬件复跑压测。
