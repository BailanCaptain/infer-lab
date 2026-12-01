---
id: netloader-guide
title: Netloader Guide：新实例怎样从已有 NPU 接过权重
type: feature
legacyAnchors:
  glm-双机这套部署会走-netloader-吗: 主模型和草稿通道怎样匹配分片
  复杂异构与多机边界对照ep16-异构分片与-mtp-草稿通道限制: 主模型和草稿通道怎样匹配分片
summary: >-
  Netloader 在启动时从已有实例的 NPU 接收同一分片的权重，省去重复读取权重文件。解释握手、逐张量传输、量化缓存、失败回退、v0.30.0 /
  main 的推理布局直传，以及跨机 EP 与 MTP 草稿模型的加载边界。
aliases:
  - NetLoader
  - Netloader Guide
  - NetLoader P2P
  - P2P
  - P2P 权重加载
  - 网络权重加载
  - 网络加载器
  - ModelNetLoaderElastic
  - INT8_CACHE
  - disk_fallback_loader_extra_config
chapters:
  - '19'
order: 35
sources:
  - >-
    vllm-ascend@2c59ff10:docs/source/user_guide/feature_guide/netloader.md#L7-L97
  - >-
    vllm-ascend@baa023ad:docs/source/user_guide/feature_guide/netloader.md#L34-L98
  - >-
    https://github.com/vllm-project/vllm-ascend/blob/0576b6471c7a35707920a665352391d33c77451c/docs/source/tutorials/models/GLM5.3-Flash.md#L237-L341
  - >-
    vllm-ascend@db701c1f:vllm_ascend/model_loader/netloader/netloader.py#L58-L437
  - >-
    vllm-ascend@db701c1f:vllm_ascend/model_loader/netloader/interaction/elastic.py#L61-L422
  - >-
    vllm-ascend@db701c1f:vllm_ascend/model_loader/netloader/executor/elastic_load.py#L50-L161
  - 'vllm-ascend@db701c1f:vllm_ascend/model_loader/netloader/load.py#L25-L77'
  - 'vllm@0fc695fc:vllm/config/load.py#L25-L34'
  - >-
    vllm-ascend@2c59ff10:vllm_ascend/model_loader/netloader/netloader.py#L58-L437
  - >-
    vllm-ascend@2ed6cbba:vllm_ascend/model_loader/netloader/netloader.py#L58-L437
  - >-
    vllm-ascend@baa023ad:vllm_ascend/model_loader/netloader/netloader.py#L118-L771
  - >-
    vllm-ascend@baa023ad:vllm_ascend/model_loader/netloader/interaction/elastic.py#L450-L521
  - >-
    vllm-ascend@baa023ad:vllm_ascend/model_loader/netloader/executor/elastic_load.py#L33-L646
  - >-
    raw:sha256-7bd72802edac08cf070a7be6ccb1aab69ab073de980d079ede56d74241d8f788.md#L1-L3002
  - 'vllm-ascend@7d825229:vllm_ascend/model_loader/netloader/utils.py#L24-L46'
  - >-
    vllm-ascend@7d825229:vllm_ascend/model_loader/netloader/netloader.py#L741-L765
  - 'https://github.com/vllm-project/vllm/pull/16226'
  - >-
    https://github.com/vllm-project/vllm/commit/6f0dd93801163a6418695c6dc0b43c516261f55a
  - >-
    vllm@0fc695fc:vllm/distributed/device_communicators/shm_broadcast.py#L103-L215
  - >-
    vllm@0fc695fc:vllm/distributed/device_communicators/shm_broadcast.py#L665-L717
  - >-
    https://www.hiascend.com/doc_center/source/zh/canncommercial/900/API/hcclug/hcclenvref_07_0005.html
  - 'vllm-ascend@c09d3e20:vllm_ascend/model_loader/netloader/utils.py#L24-L46'
  - 'vllm-ascend@c09d3e20:vllm_ascend/model_loader/netloader/netloader.py#L741-L765'
  - 'vllm-ascend@8d6180e2:vllm_ascend/model_loader/netloader/utils.py#L24-L46'
  - 'vllm-ascend@8d6180e2:vllm_ascend/model_loader/netloader/netloader.py#L741-L765'
  - 'vllm-ascend@c09d3e20:docs/source/user_guide/feature_guide/netloader.md#L34-L98'
  - 'vllm-ascend@c09d3e20:vllm_ascend/model_loader/netloader/netloader.py#L129-L660'
  - 'vllm-ascend@c09d3e20:vllm_ascend/model_loader/netloader/interaction/elastic.py#L457-L488'
  - 'vllm-ascend@c09d3e20:vllm_ascend/model_loader/netloader/executor/elastic_load.py#L171-L274'
  - 'vllm-ascend@c09d3e20:vllm_ascend/model_loader/netloader/load.py#L52-L96'
verified:
  - releases/v0.23.0
  - releases/v0.26.0rc
  - releases/v0.30.0
  - main
evidence: C
relations:
  - to: cluster-infrastructure-and-storage
    kind: builds-on
    note: 理解多节点并发扩容从通用 NAS 拉取大权重时的惊群带宽瓶颈，才能看清用卡间网络点对点传权重的工程价值
  - to: glm-5-3-flash-two-node
    kind: builds-on
    note: 挂靠启动时加载权重这一站，固定双机部署仍走存储加载
  - to: quantization
    kind: builds-on
    note: 理解原始 int8 权重为何需要保留，以及加载后处理会改变什么
  - to: tensor-parallel
    kind: builds-on
    note: Netloader 搬已有分片，分片怎样产生由 TP 页解释
  - to: rfork
    kind: alternative-to
    note: 对比显式来源地址与 RFork 的 seed 发现和租约机制
  - to: platform-plugin-registration
    kind: builds-on
    note: 区分加载器注册可用与启动时实际选中加载器
  - to: rfork-config
    kind: alternative-to
    note: 两页分别说明启动时复用已有实例权重的两种加载方案：Netloader 显式配置候选来源，RFork 通过 Planner 撮合来源并管理租约。
  - to: rfork-transfer
    kind: alternative-to
    note: >-
      两页描述启动时从已有实例复制权重的不同传输方案：Netloader 建立临时 HCCL 通信组逐参数收发；RFork
      接收端登记内存、核验清单后按地址分批读取。
  - to: rfork-startup
    kind: alternative-to
    note: >-
      两者都是启动阶段复用已有实例权重的加载方案：Netloader 按配置连接供方并传输权重，RFork 先准备本地模型，再向 Planner 申请
      seed 租约并读取权重；失败时均可回退到普通存储加载。
  - to: rfork-lifecycle
    kind: alternative-to
    note: >-
      两页涉及启动时从已有实例复用权重的不同方案：Netloader 显式配置来源并建立临时 HCCL 通信组；RFork 先向 Planner
      领取租约，传输后后台归还，确认归还后才能发布为 seed。
contradicts: []
updated: '2026-11-27'
origin: gap
rawSources:
  - >-
    raw/sha256-2acbcbacef9fb5d918586a7117773ea6ff7a1b1456031c15164a1c3eaaaf9a1b.md
  - >-
    raw/sha256-7bd72802edac08cf070a7be6ccb1aab69ab073de980d079ede56d74241d8f788.md
---

## 已有一张卡装好了模型，新实例还要从文件重读吗？

**NetLoader 是启动阶段的 P2P（Peer-to-Peer，点对点）卡间权重加载器：当一台机器或集群里已有一份 `Qwen3-8B` 实例装好了模型权重（计算所用参数），扩容拉起的新实例可以直接向旧实例请求同一分片，通过卡间网络把参数复制到新 NPU 的模型空位里，省去重复读盘（多机并发从共享存储读盘的惊群瓶颈与存储底座选型见 [大规模推理集群基础设施](cluster-infrastructure-and-storage.md)）。** 这里供权重的旧实例称为 server（供方），取权重的新实例称为 client（接收方），两者都可以对外提供推理服务。

```wiki-diagram
file: netloader-guide-intuition
```

这一步发生在 [NPUWorker 启动生命周期](npu-worker-lifecycle.md) 的权重加载阶段（对应双机案例的[启动流程第四步](glm-5-3-flash-two-node.md#启动时发生了什么)）：加载完权重才轮到估算可用显存、分配 KV cache（保存请求历史计算结果的缓存）和预热录图。等请求开始生成 token（文本切成的小片段）时，Netloader 的接收早已结束。

上线前先分清三条选型与阶段边界：

- **五个阶段的错误与回退并不相同**：① 未配 `SOURCE` 的首个供方直接回退 `DefaultModelLoader` 读盘；② 外层 `--model-loader-extra-config` 非字典在构造时抛 `RuntimeError`，主模型命中 `device_id` 却漏写 `"sources"` 键会在进入异常捕获前触发 `KeyError`；③ TCP 握手不匹配时继续尝试同一 rank 的下一个候选地址；④ 建 HCCL 组或收发阶段失败则清理并回退 `DefaultModelLoader`；⑤ 供方监听启动失败不影响供方自身已加载模型继续服务。
- **与 [RFork](rfork.md) 的分工**：NetLoader 通过静态配置候选 `SOURCE` 地址，为每对供需 rank 建立 2 进程临时 HCCL 通信组逐张量收发。RFork 则由中央 **Planner**（全局协调器）自动发现已就绪的 **seed**（权重源实例）、签发租约并按内存地址分批直读，适合弹性集群自动扩缩。
- **新旧版本布局分流**：`v0.30.0` 主基线与 `main` 在默认 `INT8_CACHE="no"` 下直接传输加载后处理完成的推理布局，握手响应携带张量形状清单（**`transfer manifest`**）供收发阶段校验，回退磁盘时保留多线程加载键；`v0.23.0` / `v0.26.0rc`（含例外 B 的 GLM 镜像 `db701c1f`）则在加载后处理前接收原始参数。

## 为什么值得从另一张卡取，代价落在哪里？

**节省的是重复读权重文件的工作，新增的是建链、卡间传输，以及供方为传输保留的资源。** 官方指南将扩容、恢复服务和减轻集中存储压力列为使用场景，但没有给这套 GLM 部署的加载加速倍数。

这条路径实际为一对供方、接收方建立一个 **2 进程的临时通信组**，用 HCCL（昇腾卡间通信库，通信域缓冲与建链超时边界见[昇腾运行时与调优](ascend-runtime-and-tuning.md)）发送和接收张量。张量就是带形状的一组数。源码允许供方在后台线程里发送，同时继续推理；发送线程与在线推理共享同一张 NPU 的显存带宽和通信资源，高并发下会产生带宽争用，具体影响幅度留待实机测量。

它不是每层前向都加一次通信。通信集中在启动加载阶段：先建立连接，再按参数顺序搬运；旧版每发或收一个参数都等待该次操作完成，最后还做一次 barrier（组内两端都到达后才继续的同步）。接收方要等这些权重齐备，才能沿启动流程继续走。建 HCCL 连接还需预留额外片上内存。Netloader 指南提到的 **200 MB** 是缓冲配置的默认量级，不能当成一个进程的总开销；CANN 9.0 的对应条目将每通信域的收、发缓冲合计描述为该配置值的两倍，实际还要考虑通信域数量与覆盖设置。

相邻机制处理的对象不同：默认加载器从模型文件取权重；Netloader 从已有卡取权重；[KV Pool](kv-pool.md) 复用的是请求历史缓存；[RFork](rfork.md) 同样复用已有权重，但它有自己的来源发现和租约流程。启用其中一个，并不会自动启用另一个。

## 一份权重怎样从旧卡走到新卡？

**先确定“要找哪一个分片”，再握手，最后让双方按相同顺序发送和接收参数。** Worker 是负责模型执行的进程；rank 是它在分布式通信中的进程编号。一个物理设备的编号和这个 rank 是两回事。

以两个同构实例为例，新实例的 rank 0 应向旧实例中负责同一分片的 rank 0 取权重，其他 rank 也各找各的来源。新实例先按自己的模型配置创建参数空位，然后通过 TCP（普通网络连接）告诉供方自己的 rank、模型路径以及 **TP**（Tensor Parallel，将矩阵切给多卡）和 **PP**（Pipeline Parallel，将模型层分给不同流水阶段）大小，具体划分见 [TP](tensor-parallel.md) 和 [PP](pipeline-parallel.md)。

供方先逐项比较 rank、模型路径字符串、TP 与 PP 四项。在 `v0.30.0` 与 `main` 中，若客户端请求携带了非空 `int8_cache` 字段，供方还会核对缓存模式是否一致；若供方处于 `INT8_CACHE="no"` 且已登记后处理张量形状，则把 `transfer_shapes` 清单放进握手应答 `JOIN_ACK` 返回给接收方，由接收方在建 HCCL 前核对各张量名称与元素总数（`numel`），并在接收完成后按清单调整张量形状视图（`view`）。历史 `v0.23.0` / `v0.26.0rc`（含 `db701c1f`）不传缓存模式与形状清单。**无论新旧版本，这都只是身份、分片与形状规模的检查，不包含模型文件哈希或逐字节内容校验**：两边路径字符串相同而权重内容不同不会被握手拦住，并行切分不同也不会自动重切片。

模型路径比较的是精确字符串，因此即使两端权重文件相同，只要路径字符串不同就会在握手时被拒。下图汇总了同分片加载的四个环节——TCP 握手与携带清单、rank 对 rank 建临时 HCCL 组搬运、`INT8_CACHE` 三轨布局分流，以及失败后保留多线程键回退磁盘：

```wiki-diagram
file: netloader-guide-fig-p2p-broadcast
```

接收过程可以用一个很小的张量账说明。假设同一分片有一个形状为 [2, 3] 的 int8 权重矩阵，即 2 行、每行 3 个一字节整数，还有长度为 2 的 FP16 缩放参数，即两个两字节浮点数。两端都按“矩阵、缩放参数”遍历，先把矩阵送进同形状空位，再送缩放参数；以下仅演示数据量，模型与形状均为教学假设。

```wiki-diagram
file: netloader-guide-tensors
```

按张量顺序搬运两个张量时，有效载荷等于各张量元素个数乘各自字节宽度之和（教学示意）：

$$V_{\text{payload}} = (2 \times 3 \times 1\text{ B}) + (2 \times 2\text{ B}) = 6\text{ B} + 4\text{ B} = 10\text{ B}$$

| 搬运张量（同一分片示意） | 形状与精度 | 有效载荷 |
| --- | --- | --- |
| 权重矩阵 | `[2, 3]`，int8（1 B/数） | $2 \times 3 \times 1\text{ B} =$ **6 B** |
| 缩放参数 | `[2]`，FP16（2 B/数） | $2 \times 2\text{ B} =$ **4 B** |
| **有效载荷合计** | 按遍历顺序依次收发 | **10 B** |

这里的 10 B 只是两个张量的有效载荷，连接状态、传输协议和通信缓冲另外占资源。接收不会改变矩阵值，也不把矩阵切成另一种形状。实际旧版发送器跳过名字含特定输入缩放标识的参数，接收器跳过零维参数；双方过滤规则不同，因此还依赖模型加载前后的参数集合与顺序相容。

来源地址可以为一个 rank 配多个候选。TCP 连接或注册失败时会继续试下一个；**已经选中供方、开始 HCCL 传输后失败，则返回默认加载路径**，不会在这次传输函数里接着轮询剩余供方。没有给当前 rank 配来源也直接从存储加载。这意味着第一批实例可以不配来源，先读盘成为供方；接收成功的新实例也会尝试开监听，供后来者继续取权重。

## 量化权重为什么还需要留一份原始缓存？

[Quantization](quantization.md) 的加载后处理会执行转置、设备布局转换或构造派生张量，使“推理布局”不再等同于“刚读文件时的原始参数”。围绕 `INT8_CACHE`（四版默认均为 `"no"`），代码分出三条布局与缓存路径：

1. **`v0.30.0` / `main` 默认 `INT8_CACHE="no"`（后处理推理布局直传）**：供方在完成权重加载后处理后登记传输清单，直接把推理布局发给接收方，省去额外原始副本（详见[版本差异](#版本差异)）。
2. **`v0.23.0` / `v0.26.0rc` 默认 `INT8_CACHE="no"`（旧版无缓存原始接收）**：接收方在加载后处理之前收参数。若供方权重已被原地改成推理布局再发过去做二次后处理，数值就会偏离；因此旧版指南提示量化模型不宜裸跑 `no`（不能拿新版直传反推旧版）。
3. **显式开启 `INT8_CACHE="hbm"` 或 `"dram"`（原始 int8 副本缓存）**：供方在量化后处理前，将命中筛选规则的原始 int8 参数另存一份在 NPU 片上高带宽显存 **HBM** 或宿主机内存 **DRAM**（主机内存与跨总线带宽边界见[主机内存与大页](host-memory-and-hugepages.md)）。未命中的参数仍发送模型当前值，接收方收齐后再执行自己的加载后处理；启用后须核验模型与量化路径兼容性。

## 主模型和草稿通道怎样匹配分片

单卡 `Qwen3-8B` 扩容新副本时，供需两端都只有 `rank 0` 一份主干模型。放到带跨机专家并行与投机草稿层的多机实例上，就必须逐项核对分片同构、双通道端口与缓存规则。注：例外 B 的 [GLM 双机部署](glm-5-3-flash-two-node.md#部署前提)官方在线配方使用 `safetensors` 文件预取，配套旧版 vLLM 默认 `load_format="auto"` 从本地磁盘加载权重，启动完成后推理直接使用各卡本机显存中的权重，并未开启 `--load-format netloader`。

若要在扩容第二套 `DP2 + TP8 + EP16` 双机实例时接入 Netloader，有两处容易踩坑的边界：

1. **同一套双机的两台节点不能互当供方**：两台机器对应卡上的稠密层 `TP8` 分片虽然相同，但 `EP16` 把 288 个专家拆成 16 份互不相同的分片，两机全局 `rank`（`0–7` 与 `8–15`）不同（见[双机分组](glm-5-3-flash-two-node.md#16-张卡怎样分组)），且首次冷启动时尚无已就绪权重。扩容时必须另有一整套已加载完毕的 16 卡同构实例，让新实例 `rank k` 一对一指向旧实例 `rank k`。
2. **`W8A8 + MTP` 草稿通道的端口偏移与强制 `hbm` 缓存**：开启 [MTP 投机解码](speculative-decoding.md) 后，主模型与 draft（草稿层）拆成两条独立加载与监听通道，主模型加载完进入 draft 前做进程组同步。显式设置 `LISTEN_PORT` 时，主通道监听 `LISTEN_PORT + rank`，draft 通道再加 `+10000`（未设 `LISTEN_PORT` 走随机空闲端口时不加 `rank`，仅在进入 draft 时加 `+10000`）。在原始 `int8` 缓存路径下，只要 `INT8_CACHE != "no"`，draft 供方都会被强制改写为 `"hbm"`（哪怕配置写 `"dram"` 也会先尝试存进 HBM，失败降级见[开销](#开销和什么时候别开)）。

## 哪些理解容易把它用错？

- **“装了插件就从网络加载。”** 注册只让加载器可被选择；启动时还要明确选它。GLM 教程没有选。
- **“同一个模型名字就能混用分片。”** 旧版比的是模型路径字符串、rank、TP、PP；调用服务时展示的名字不参与这次核对，握手也没有验证权重文件内容。
- **“来源列表会把权重分散到多台同时下载。”** 旧版顺序尝试连接，选择一个可注册的来源；HCCL 传输失败后回默认加载。
- **“服务起来就证明网络加载成功。”** 默认加载回退也能把服务启动起来。要把接收成功日志、回退日志和加载耗时放在一起看。
- **“从别卡借权重就不占本卡显存。”** 本卡仍保存一份可用于推理的权重；供方开启原始 int8 缓存时还要另存一份副本。

## 对照源码

### 怎么开

用 `--load-format netloader` 选加载器，配置放在 `--model-loader-extra-config` 的 JSON 对象里，不属于 additional_config。先按官方指南的单卡例子理解两端：供方不配 SOURCE，读文件后开监听；接收方配置供方日志里公布的 Netloader 地址。`--port` 是推理 API 端口，LISTEN_PORT 才是权重服务的基础端口。

以下是面向 `v0.30.0` 主基线的 Linux/NPU 配置形式示例（以单卡 `Qwen3-8B` 演示供需两端命令写法，未在设备上执行）。假定两个进程各占一张独立 NPU、同一模型路径 `/models/Qwen3-8B` 可访问，不开草稿模型；`<供方IP>` 换成供方实际地址。旧版官方指南曾额外附带 `VLLM_SLEEP_WHEN_IDLE=1`（早期减少空闲 CPU 忙等的旧开关，上游 PR #28053 已删除，详见后文），因此下面不再加入该过时变量。

```bash
# 供方：当前机器的物理卡 0；不配 SOURCE，先从磁盘加载并监听 19000
ASCEND_RT_VISIBLE_DEVICES=0 \
vllm serve /models/Qwen3-8B --tensor-parallel-size 1 --enforce-eager \
  --port 8000 --load-format netloader \
  --model-loader-extra-config '{"LISTEN_PORT":19000}'

# 接收方：同机示意用另一张物理卡 1，进程分布式 rank 仍是 0
ASCEND_RT_VISIBLE_DEVICES=1 \
vllm serve /models/Qwen3-8B --tensor-parallel-size 1 --enforce-eager \
  --port 8001 --load-format netloader \
  --model-loader-extra-config '{"SOURCE":[{"device_id":0,"sources":["<供方IP>:19000"]}],"LISTEN_PORT":20000}'
```

| 字段 | 默认值和实际作用 |
| --- | --- |
| SOURCE | 默认无来源；数组中的 `device_id` 对应 `torch.distributed.get_rank()`，`sources` 是该 rank 的候选地址列表 |
| MODEL | 默认取模型路径并记日志；各版实际传给握手及服务端的是 `model_config.model`，不能靠它给不同路径起共同别名 |
| LISTEN_PORT | 未设时调 `find_free_port()` 随机选空闲端口（不加 `rank`，`v0.30.0`/`main` 重试要求 `<= 55535` 给 draft 留余量）；显式指定时实际端口为 `LISTEN_PORT + rank`，draft 再加 `10000` |
| INT8_CACHE | 默认 `no`；`hbm` 存显存副本，`dram` 存主机副本；draft 供方只要不是 `no` 就强制用 `hbm`（含配 `dram` 时）；非法值回退默认，字符串转小写 |
| INT8_CACHE_NAME | 默认不筛选 int8 参数；列表元素按转义后的子串匹配参数名，并非只做全名精确匹配 |
| OUTPUT_PREFIX | 默认不输出；主模型把地址写入“前缀 + rank + `.txt`”；不为 draft 另写文件 |
| CONFIG_FILE | 默认不用文件；读入非空 JSON 对象后整份替换命令行配置（**不逐键合并**）；文件读取失败或解析为 `null`（`None`）时回退使用命令行额外配置 |

上述是实现口径。官方表格将 `MODEL` 写成一致性检查名称、将文件优先级描述成 `SOURCE` 覆盖；具体解析行为见旧版 `netloader.py:77–125` 与 `v0.30.0` `netloader.py:129–186`[C4][C27]。额外配置及配置文件都应填写 JSON 对象。

主模型的来源筛选在进入传输 `try` 块之前直接读取匹配 `device_id` 条目的 `s["sources"]`（旧版 `load.py:54`、`v0.30.0` `load.py:55`）[C7][C30]：没有匹配 `device_id` 或 `sources` 为空列表会走默认回退，但若匹配了 `device_id` 却漏写 `"sources"` 键则会直接抛出 `KeyError`。

端口校验须区分显式配置与随机分配、旧版与新版：
- **旧版（`v0.23.0` / `v0.26.0rc` / `db701c1f`）**：显式 `LISTEN_PORT` 仅检查基础值落在 `range(1024, 65535)`（即 `1024..65534`），加上 `rank` 与 draft `+10000` 后不再复检越界[C4]。
- **`v0.30.0` 与 `main`**：校验计算后的最终监听端口落在 `1024..65535`（含 draft 来源端口 `<= 65535` 检查）[S26][C27]。因此开启 draft 时须满足 `LISTEN_PORT + 最大 rank <= 55535`；例如 16 rank（最大 rank `15`）部署的基础端口上界为 `55520`。

### 会报什么错

下表列出加载器构造、握手与收发阶段的核心报错与日志（旧版行号取 `db701c1f`，主基线行号取 `c09d3e20`）：

| 原文 | 文件与行号（旧版 / `v0.30.0`） | 触发条件、接下来会怎样 |
| --- | --- | --- |
| `NetLoader requires --model-loader-extra-config to be a JSON object.` | `netloader.py:72–75` / `132–135` | 外层不是字典，构造加载器时直接抛 `RuntimeError`，尚未进入回退 |
| `CONFIG_FILE not found` / `CONFIG_FILE is not a valid JSON file` | `netloader.py:82–85` / `142–145` | 配置文件不存在或 JSON 解码失败，记错误后回退读取命令行额外配置 |
| `Did not get valid source info, use DefaultModelLoader` | `netloader.py:230–243` / `505–512` | 当前 rank 无有效来源项；正常首个供方也会打印该提示并走磁盘加载 |
| `Received data {client_desc} does not consist with this server {server_desc}` | `interaction/elastic.py:376–391` / `485–488` | rank、路径、TP、PP 或非空 `int8_cache` 不一致，服务端拒绝；客户端继续试下一候选 |
| `Processed-layout P2P send requires registered transfer items.` | 仅 `v0.30.0`/`main` `executor/elastic_load.py:262–273` | 后处理布局发送前未登记 `transfer manifest`，抛出 `RuntimeError`[C29] |
| `Failed to recv model: %s` | `executor/elastic_load.py:93–98` / `402–407` | 清单校验、建 HCCL 组或接收异常，记录原因并清理返回失败 |
| `Netloader elastic loading fails, use load format DefaultModelLoader` | `netloader.py:288–309` / `576–614` | 网络加载返回失败，快照清理后回退 `DefaultModelLoader`（主模型失败后 draft 跳过网络加载） |
| `Failed to start Netloader server for rank: %s, details: %s` | `netloader.py:359–379` / `662–685` | 监听绑定或服务构造失败；本实例已加载模型继续运行，但无法对外供权重 |

`Finish recv` 表示底层接收函数跑完。外层确认拿到模型时，旧版 `db701c1f` 在 `load.py:73` 打印 `Finish elastic load (duration: %ss)`[C7]，而 `v0.30.0` 与 `main` 在 `load.py:90–95` 改为打印 `Netloader P2P load time: %s, device_id: %s, group: %s`[C30]。日志完成仍不替代贪心输出一致性核验；供方监听失败与接收方拉取失败分属两阶段，须分开排查。

### 开销和什么时候别开

加载时间可拆成连接与握手、建 HCCL 组、逐张量搬运、加载后处理以及其余启动步骤。要判断收益，分别量这些耗时，并与同模型、同并行划分的默认文件加载比较；官方建议用 temperature 为 0 的相同请求比较输出。本页没有设备耗时和精度实测。

供方开启 hbm 缓存后，要额外容纳被选中 int8 参数的副本；复制失败时旧版会尝试降为 DRAM。dram 模式减少该副本的显存常驻量，却增加发送前的主机到设备搬运。即便不缓存，也还有通信组、临时连续化和运行时状态的代价；显存预算应重新测量，入口见[双机显存预算](glm-5-3-flash-two-node.md#剩下的显存变成多少-kv-cache)。

通信缓冲变量的正确拼写是 HCCL_BUFFSIZE。CANN 9.0 文档规定其取正整数、默认 200、单位 MB；每通信域收发缓冲合计按两倍配置值计，若通过 HcclCommConfig 指定域级缓冲，则域级设置优先。Netloader 指南写成 HCCL_BUFFERSIZE；不能照抄这个拼写。GLM 固定教程实际设置 HCCL_BUFFSIZE=1024，因此也不能把默认 200 当作该教程的配置值。这里引用的是文档口径，设备上最终分配与额外通信域仍须计入实测。

没有同构供方、文件加载已经很快、供方推理对带宽干扰敏感，或者量化路径尚未通过一致性验证时，维持默认加载更合适。旧版每个监听线程串行处理连接和发送；多个新实例同时找同一个 rank，会遇到供方排队。接收端开始推理后，Netloader 监听仍可能为下一批实例服务，所以供方代价不只发生在自身启动时。

### 版本差异

以下矩阵对照四版社区钉点；例外 B 的 GLM-5.3-Flash 双机镜像 `db701c1f` 与 `v0.23.0`、`v0.26.0rc` 的 `netloader` 子目录逐文件相同，单列备查。

- **`v0.30.0` 与 `main` 逐文件一致**：默认 `INT8_CACHE="no"` 改为传输后处理完成的推理布局；握手时符合条件的 `no` 供方在 `JOIN_ACK` 中附带 `transfer_shapes` 清单（请求带非空 `int8_cache` 时同时比较缓存模式），接收端在建 HCCL 前核对元素数并在接收后调整形状视图。磁盘回退时通过 `disk_fallback_loader_extra_config`（`utils.py#L24-L46`、`netloader.py#L741-L765`）保留 `enable_multithread_load`、`num_threads`、`enable_weights_track` 三项 `DefaultModelLoader` 参数并剔除 Netloader 专用键，避免静默丢失多线程配置或报未知键错误[C22]（来源 23–25）。
- **与 [RFork](rfork.md) 的协议边界**：Netloader 依赖静态 `SOURCE` 列表并为每对供需 rank 建 2 进程临时 HCCL 组逐张量收发；RFork 由 Planner 撮合 seed 租约、登记内存并按地址分批直读，两者协议与排障路径独立。

| 核验维度 | `v0.23.0`（`2c59ff10`） | `v0.26.0rc`（`2ed6cbba`） | `v0.30.0`（`c09d3e20`，主基线） | `main`（`8d6180e2`） |
| --- | --- | --- | --- | --- |
| 默认加载与 `INT8_CACHE` | 显式 `--load-format netloader`；`SOURCE` 默认无、`INT8_CACHE=no` | 同 `v0.23.0`（与 `db701c1f` 逐文件相同） | 入口与默认值不变；`no` 改为传输后处理后的推理布局（`hbm`/`dram` 仍走原始 int8 缓存） | 与 `v0.30.0` 逐文件一致 |
| 握手携带与收发核对 | 仅核 rank、模型路径字符串、TP、PP；无缓存模式核对与张量清单 | 同 `v0.23.0` | 请求含非空 `int8_cache` 时比较缓存模式；`no` 供方在 `JOIN_ACK` 携带形状清单，收发阶段在 HCCL 前核元素数、接收后调整视图[C28]（来源 29） | 与 `v0.30.0` 逐文件一致 |
| 失败回退与配置保留 | 仅清理少量上下文；回退时清空额外配置 | 同 `v0.23.0` | 快照清理新增注册/引用并回收显存；主模型失败后 draft 跳过网络加载；`disk_fallback_loader_extra_config` 保留 3 项多线程键（来源 22–23） | 与 `v0.30.0` 逐文件一致（来源 24–25） |
| 同步组与端口校验 | 主模型到 draft 做全局 barrier；显式基础端口判 `range(1024, 65535)` 不复检偏移后越界 | 同 `v0.23.0` | 优先本地进程组同步；显式端口校验加 `rank`（及 draft `+10000`）后的最终范围 `1024..65535`，随机端口重试保证 `<= 55535`（来源 27） | 与 `v0.30.0` 逐文件一致 |

新旧协议（`v0.23.0`/`v0.26.0rc` 原始参数顺序 vs `v0.30.0`/`main` 后处理布局与清单协议）不可跨版混接。新版指南已测模型列表为 `DeepSeek-V3.1-w8a8-mtp`、`Deepseekv4-flash-w8a8-mtp`、`DeepSeek-V4-Pro-w4a8`、`GLM-5.1-w4a8`、`GLM-5.1-w8a8`[S26]；其中仍不含 `GLM-5.3-Flash`，不能拿 `GLM-5.1` 替代本部署实测。

**指南中的空闲等待开关已过时。** vLLM PR #16226 在 2025 年引入 `VLLM_SLEEP_WHEN_IDLE` 降低共享内存队列空闲轮询频率[S17]；后续 PR #28053（`6f0dd938`）删除该开关并改为 ZeroMQ 通知等待[S18]。主基线与历史固定 vLLM 均已包含该提交，继续设置旧变量不会改变 Netloader 路径。

### 源码位置

下面编号对应页首 `sources` 列表的第 1–30 项：

- **官方指南与 GLM 在线配方（来源 1–3、14、26）**：`v0.23.0` / `v0.26.0rc` 指南定义、配置表与缓冲建议见 [S1]，`v0.30.0` 指南 draft `< 55535` 端口提示与已测模型列表见来源 26（历史过渡提交对照见来源 2、归档记录见来源 14）。GLM 双机在线教程使用 `safetensors` 预取且未选 Netloader 见 [S3]。
- **旧版与例外 B 加载实现（来源 4–10）**：`db701c1f` 的配置解析、draft 强制 `hbm`、握手、HCCL 收发、`load.py` 筛选及旧 vLLM 默认 `load_format="auto"` 见来源 4–8；`v0.23.0` 与 `v0.26.0rc` 同树核验见来源 9–10。
- **`v0.30.0` 与 `main` 后处理直传、清单核对与回退保留（来源 11–13、15–16、22–25、27–30）**：`v0.30.0` 的配置解析、显式/随机端口与回退主流程见来源 27，`JOIN_ACK` 缓存模式比较与形状清单携带见来源 28，清单元素数前置校验、视图重整与缺登记 `RuntimeError` 见来源 29，`load.py` 来源筛选与耗时日志见来源 30；`v0.30.0` 与 `main` 的 `disk_fallback_loader_extra_config` 见来源 22–25（过渡提交对照见来源 11–13、15–16）。
- **空闲等待演进与 HCCL 缓冲文档（来源 17–21）**：`VLLM_SLEEP_WHEN_IDLE` 引入与删除提交 `6f0dd938` 及 `shm_broadcast.py` 见来源 17–20；CANN 9.0 `HCCL_BUFFSIZE` 默认 `200 MB`、双倍收发缓冲与域级覆盖规则见 [S21]。

**待核：** 缺固定 GLM 双机在 Netloader 下主模型及 MTP 的实机输出一致性、逐阶段加载耗时和显存峰值；缺供方同时推理与服务多个接收实例时的干扰测量，以及目标镜像的通信域数量、域级覆盖与实际缓冲分配。

**配置和传输边界小结。** 路径比较为字符串相等（来源 5、28）；主模型匹配 `device_id` 却缺 `"sources"` 键的读取位于 `try` 之外会直接抛 `KeyError`（来源 7、30）。后处理布局发送未登记清单时抛 `Processed-layout P2P send requires registered transfer items.`（来源 29）；清单仅核张量名称与元素总数，不含权重内容哈希，非连续张量在接收后执行 `view` 调整时仍可能失败（来源 29，`173–228` 行）；客户端未带 `int8_cache` 时握手放行缓存模式比较（来源 28，`457–483` 行）[I]。
