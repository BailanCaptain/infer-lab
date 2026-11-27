---
id: rfork-transfer
title: RFork 传输：登记空位、核对清单、分批读字节
type: feature
summary: >-
  在向 Planner 借租约之前，B 的每个 Worker 先把空位显存登记给传输引擎并绑定结构摘要；借到 seed 后，经 HTTP
  拉取清单、过五道门核对，再分批同步读回字节。可恢复阶段遇错且通过安全门清理后才回退默认加载；同时说明存储保活与主/草稿共享排除边界。
aliases:
  - RFork manifest
  - RFork shape mismatch
  - RFork dtype mismatch
  - RFork weight transfer completed
  - Failed to transfer weights chunk
  - get_rfork_transfer_engine_info
  - RFork 元数据校验
  - RFork 内存注册
  - RFork storage owner
  - RFork shared draft
  - batch_register_memory_ex
  - RFork registration rollback
  - RFork tensor range
  - RFork 五道门
  - RFork 切段装批
  - RFork 同步读
  - RFork HIXL
chapters: []
order: 70
sources:
  - 'vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/seed_client.py#L58-L110'
  - 'vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/manifest.py#L17-L86'
  - 'vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/manifest.py#L87-L214'
  - >-
    vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/transfer_backend.py#L695-L806
  - >-
    vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/transfer_backend.py#L128-L165
  - >-
    vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/transfer_backend.py#L807-L876
  - >-
    vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/tensor_layout.py#L205-L226
  - 'vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/session.py#L115-L276'
  - 'vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/seed_server.py#L178-L198'
  - >-
    vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/transfer_backend.py#L38-L45
  - >-
    vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/transfer_backend.py#L47-L126
  - >-
    vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/transfer_backend.py#L167-L190
  - >-
    vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/transfer_backend.py#L338-L410
  - >-
    vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/transfer_backend.py#L411-L551
  - >-
    vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/transfer_backend.py#L552-L639
  - >-
    vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/transfer_backend.py#L641-L694
  - >-
    vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/rfork_loader.py#L712-L728
  - >-
    vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/rfork_loader.py#L805-L815
  - 'vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/session.py#L446-L478'
  - >-
    raw:sha256-d771f816da47b59060f7a56b0945b2a280aba7cd5e02232825b5f69b7dd9d448.md#L1-L1055
  - >-
    vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/transfer_backend.py#L227-L273
  - 'vllm-ascend@c09d3e20:vllm_ascend/model_loader/rfork/manifest.py#L64-L214'
  - 'vllm-ascend@c09d3e20:vllm_ascend/model_loader/rfork/tensor_layout.py#L30-L61'
  - >-
    vllm-ascend@baa023ad:vllm_ascend/model_loader/rfork/transfer_backend.py#L394-L482
  - 'vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/types.py#L68-L81'
  - >-
    vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/rfork_loader.py#L775-L957
  - >-
    vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/tensor_layout.py#L445-L458
  - 'vllm-ascend@c09d3e20:vllm_ascend/model_loader/rfork/seed_client.py#L76-L96'
  - >-
    vllm-ascend@c09d3e20:vllm_ascend/model_loader/rfork/transfer_backend.py#L36-L42
  - >-
    vllm-ascend@c09d3e20:vllm_ascend/model_loader/rfork/transfer_backend.py#L768-L805
  - >-
    vllm-ascend@2c59ff10:vllm_ascend/model_loader/rfork/transfer_backend.py#L217-L239
  - >-
    vllm-ascend@2ed6cbba:vllm_ascend/model_loader/rfork/transfer_backend.py#L217-L239
verified:
  - main
evidence: C
relations:
  - to: rfork
    kind: builds-on
    note: 先看清总览里的三条通道分工，再拆解显存注册、清单五门核对与分批同步直读
  - to: rfork-layout
    kind: builds-on
    note: 必须先确定最终可传张量，才能登记它们此刻对应的内存范围
  - to: rfork-identity
    kind: builds-on
    note: key 匹配只负责挑候选来源，选中以后仍必须核验逐张量元数据
  - to: device-memory
    kind: builds-on
    note: Ex 批量登记依赖 NPU 显存分配块快照与双列表 storage 保活，防止旧存储被分配器回收复用
  - to: cann-hccl
    kind: builds-on
    note: 传输引擎通过点对点数据面（HIXL/RDMA）按地址跨卡拉取权重，独立于推理期 HCCL 集合通信组但共用底层物理链路
contradicts: []
legacyAnchors:
  放到-glm-双机每张卡传两次字节和批数分开记: 独立会话怎样分批内存登记怎样延长张量寿命
updated: '2026-11-19'
rawSources: []
---

## 找到 seed 以后，B 怎样把 A 显存里的权重搬过来

跨卡读取权重前，先分清三样凭证。**显存登记**是把参与读写的设备显存地址范围预先注册给点对点传输引擎，未登记的地址引擎拒绝访问。**租约**（lease）是协调服务 Planner 按[身份匹配](rfork-identity.md)发给接收方的借用凭据，指明去连哪个来源实例（seed，即 A）。**清单**（manifest）是 A 经 HTTP 返回的权重目录，记录每块权重的名字、起始地址、形状、数据类型（`dtype`）和 NPU 存储格式，本身不含权重字节。**传输**把「先登记本地空位绑定结构摘要 → 借到租约后取清单过五道门 → 分批同步读回字节」串成闭环；若在可恢复阶段遇错，先停服务、注销登记并撤掉半成品，通过安全门后才回退到默认加载（配置错误等不可恢复异常仍直接中止）。

拿一个只有三块权重的小模型来看，大小是示意数：A 的第 r 号卡上放着 W1、W2、W3，分别是 0.6、0.3、0.8 GiB；B 的第 r 号卡已经把模型搭好，三块权重的位置都留好了，还空着。

```wiki-diagram
file: rfork-transfer
```

1. **登记空位（借租约前）。** B 先把这三段空位所在的[设备显存](device-memory.md)登记给 YuanRong 传输引擎，并算出结构摘要绑定 `seed_key`。该点对点数据通道底层按拓扑走昇腾机内 HIXL 互联或跨机 RDMA/RoCE 网络，独立于推理期的 [CANN 与 HCCL](cann-hccl.md) 集合通信组。注意登记与原生引擎初始化都发生在选 seed 之前，哪怕随后没借到 seed 也已经执行过；A 那一侧的登记则早在它成为 seed 时完成。
2. **要清单（借到 seed 后）。** B 通过 HTTP 问 A：每块权重叫什么、在 A 显存的哪个地址、有多少个元素、每个元素几字节、什么形状和类型。这份清单（manifest）只是描述，权重本身不走 HTTP。
3. **核清单。** B 拿 A 的清单和自己的逐项对照，三块全部对上才往下走；有一项对不上，一个字节都不读。
4. **分批读。** 由 B 发起，按「A 的地址 → B 的地址」把字节读过来。一批累计不超过 1 GiB：W1 和 W2 合起来 0.9 GiB 装一批，再放 W3 就是 1.7 GiB，超了，所以 W3 另起一批。

读完以后，B 的三段和 A 的三块一模一样；A 那边什么都没少，这是读、不是搬走，A 照常推理、继续当 seed。

这四步是 [RFork 总览](rfork.md)里那八步的展开（第 1 步登记发生在借租约之前，第 2–4 步在借到 seed 之后）。Planner、HTTP 元数据、权重字节三条通道各管什么，见总览的[三条通道](rfork.md#三条通道协调清单字节各走各的)。

## 为什么不直接拷：每一步各防一种事故

B 已经知道要的是哪一份权重，看起来只要「把 A 的那段显存复制过来」就行。实际上上面每一步都在挡一种具体的事故：

- **不登记，传输引擎不碰这段内存。** 传输引擎只按登记过的地址读写。传输引擎的登记表只记地址，不管地址背后的存储死活；所以主线实现在登记这一步还另外把这些存储保住，免得它们在传输途中被回收、改分给别的张量（见下文[登记了地址，权重就能活到传输结束吗](#登记了地址权重就能活到传输结束吗)）。
- **不要清单，B 不知道去哪读。** A 和 B 是两个进程，各自向分配器要显存，同一块权重在两边的地址不一样。A 那边的地址只能问 A。
- **不先整份核对，字节会被读错意思。** 显存里只是一串字节，怎么解释全靠形状和类型。float16 和 bfloat16 都是每个元素 2 字节，按字节数完全对得上，可把 float16 的字节当 bfloat16 去用，得到的全是错的数。所以核对要在第一个字节写进来之前做完，而且要整份做完：边读边核的话，后面某一项不通过时，前面几块已经被覆盖，模型成了半新半旧。
- **失败不撤销，卡上会同时有两份模型。** 登记时保住的存储会一直占着显存，半成品模型也还在；不先注销、撤掉，回退时再从存储加载一份，就是两份权重同时占卡。

分批读不在这张事故清单里：它是代码给单次同步读定的上限，累计不超过 1 GiB、不超过 512 段，超过 1 GiB 的大张量先切段。为什么取这两个值，源码里没有说明。

代价也要算清。传输省掉的只是「找文件、从存储读、名字映射与切片、主机到卡的拷贝」这几步；B 照样要先搭模型，要转布局的模型（开了量化、权重 NZ 模式为 2 或硬件要求 NZ）还要先对空参数跑一遍后处理（见[张量布局](rfork-layout.md#先看-b-要不要转布局)）。登记、要清单、核对也各占一点时间，日志里分段记着，见下文[「传完了」只说明这些读都成功返回了](#传完了只说明这些读都成功返回了)。

## 要搬多少字节：只看清单，不看请求

RFork 在服务接请求之前加载权重，所以要搬的量只由清单决定：每块权重「元素个数 × 每个元素几字节」，全部加起来。至于后续用户请求有多长、推理期键值缓存（[KV Cache](kv-cache.md)）每个 token 占多少字节，算的是运行期动态状态，和启动期权重直读无关。

用一个只为演示算法的两项示意清单算一遍（不对应任何真实模型）：

| 权重（示意清单） | 形状与元素数 | dtype 与每元素字节 | 读取字节数 |
|---|---|---|---|
| `W1` | $1024 \times 1024 = 1{,}048{,}576$ | `float16`（$2\text{ B}$） | $2{,}097{,}152\text{ B}$ |
| `W2` | $1024$ | `float32`（$4\text{ B}$） | $4{,}096\text{ B}$ |

$$\text{合计} = 2{,}097{,}152 + 4{,}096 = 2{,}101{,}248\text{ B} \approx 2.004\text{ MiB}$$

多机同构扩容时主模型与草稿会话各自读取多少，见下文[独立会话怎样分批，内存登记怎样延长张量寿命](#独立会话怎样分批内存登记怎样延长张量寿命)。

## 第一步：先把 B 的空位登记给传输引擎

B 搭好模型以后，先把这次要收的每块权重登记给传输引擎。登记写下的不只是「权重从哪开始、有多长」，还有它所在的那一整块内存；同时通过双保活列表锁住登记那一刻的原始存储，并用主模型已登记块为草稿划出排除区间。三件事的关系先看下图：

```wiki-diagram
file: rfork-fig-storage-slice
```

**用一小段权重看清两种范围。** 分配器给出一块 `[1000, 2024)` 的示意内存（`1000` 不是真实地址）；权重 `W` 从 `1128` 开始，有 `64` 个 `float16` 元素。`W` 自己那一段叫**逻辑范围**，它所在的整块叫**支撑范围**，登记时把四个数一起交：

| 量（示意地址） | 算式 | 结果 |
|---|---|---|
| `W` 的长度 | $64 \times 2\text{ B}$ | $128\text{ B}$ |
| `W` 的终点 | $1128 + 128$ | $1256$ |
| 所在整块（支撑范围）长度 | $2024 - 1000$ | $1024\text{ B}$ |
| 登记四元组 | `(`逻辑起点, 逻辑长度, 支撑起点, 支撑长度`)` | `(1128, 128, 1000, 1024)` |

传输引擎只读写逻辑范围，不会把整块都当成权重。这里的范围都是半开区间：包含起点、不包含终点，所以相邻的两段可以在同一个端点衔接，不会重复一个字节。

**先找所在的块，再登记权重那一段。** 具体分四步：

1. 从 NPU 显存快照里取出所有正在使用的分配块，挑出和要传的权重有交集的那些，排好序，把重叠或首尾相接的块并成一段。为了不让每块权重都把全部分配块扫一遍，先给权重范围排序、记下前缀里最远的终点，再二分查找。
2. 如果是草稿模型，减掉主模型已经登记过的块（见下文[主模型和草稿模型共享地址](#主模型和草稿模型共享地址时谁登记谁来传)）。
3. 逐个检查每块权重的逻辑范围是否**完整落在**剩下的某一段里；找不到完整覆盖就直接失败，不会把越界的范围硬塞给传输引擎。
4. 同一段里相交或相邻的逻辑范围合成一项，中间有空洞就分成几项；每项带着那四个数，每批最多 4096 项，交给带支撑范围的批量注册接口（下文叫 Ex 注册）。

Ex 注册是客户端这边的调用约定。第一次调用 `register_memory_region` 时会先初始化原生传输引擎，再做混合设备状态检查：只检查非空且已物化的参数和 `buffer` 是否全在 NPU 上，同时豁免已由本地加载完成的 Engram 宿主表。另外，只有待提交的 `logical_registrations` 非空时才要求引擎提供 `MemoryRegistration` 与 `batch_register_memory_ex`；现场的 YuanRong 运行时能否在同一个分配块里接受多段逻辑范围，仍须在真实 NPU 上验证。

## 登记了地址，权重就能活到传输结束吗

光靠传输引擎的登记表不能。引擎只记录这段设备地址允许读写，并不阻止 PyTorch 的 NPU 缓存分配器在旧对象无人引用后回收并复分这块显存（分配器与流生命期见 [CANN Runtime 与任务下发调优](ascend-runtime-and-tuning.md)）。注意这里保活的是持有 NPU 显存块的底层存储对象（`storage owner`），不同于操作系统对主机内存（DRAM）物理页做的 `mlock` 锁页注册（见[主机内存、大页与 IPC 稳态](host-memory-and-hugepages.md)）；真正保住权重活过整段传输的，是 `main@8d6180e2` 在登记阶段维护的双保活列表。

设想 W 的地址已经登记好，随后某个后处理步骤把 W 的数据整个换成了新张量。在 Python 里 W 还活着，但它已经指向新的存储；旧地址还留在传输引擎的登记表里，旧存储一旦没人引用，就会被分配器回收、再分给别的张量。这时远端按旧地址读到的就是别人的数据。只保住 W 这个对象，挡不住这件事。

所以当前实现在登记的同时维护两张保活列表：一张存登记时收集到的张量，另一张单独存**登记那一刻**取到的原始存储；取不到有效的存储持有者就直接失败。两张列表要等确认注销、或者整个传输引擎顺利结束以后才放手。

这也解释了为什么有时要重新登记一次。走 checkpoint 布局时（大致是不量化、也不强制昇腾 NZ 格式的模型；NZ 是昇腾的一种分块存储格式），权重读完后才跑后处理，后处理有时会给张量换上新存储；从磁盘回退加载也一样。这两种情况下，B 当 seed 前都要按最终模型重新登记，保证对外暴露的是最终模型真正在用的地址。

走处理后布局时（量化模型都走这条），传输时登记的已经是最终缓冲区，B 当 seed 时直接沿用这份登记，不再重登。走哪条布局怎么判定，见[张量布局](rfork-layout.md)。

## 第二步：用 HTTP 向 A 要清单

登记好并绑定结构摘要、拿到租约后，B 带上 `seed_key` 向 A 的 seed 服务发送 `GET /get_rfork_transfer_engine_info?seed_key=...`。返回的 JSON 包含四项核心内容：

| 内容 | 用在哪一步 |
|---|---|
| 协议版本 `rfork_protocol_version`（必须为整数 `1`） | 防止不兼容协议版本混传 |
| A 侧传输引擎会话标识（发送端按 `host:rpc_port` 生成，接收端仅校验为非空字符串） | 真正读数据时要连的远端端点 |
| 每块权重的名字 → 五元组信息 `(ptr, numel, element_size, shape, dtype)` | 和本地清单对照，生成要读的地址列表 |
| 每块权重的名字 → NPU 存储格式（`rfork_transfer_engine_format_info`） | 逐项核对 ND/NZ 等底层 NPU 格式是否完全一致 |

当前 `main` 主基线一次响应就把协议版本、会话标识、权重五元组和 NPU 存储格式清单全部返回，不再存在老版本单独请求 shape 接口的兼容路径。协议版本不符、响应不是映射、主字段不是两项、会话标识为空、权重或格式清单格式非法，都在读任何数据之前失败。**所以不能只凭 HTTP 端口通了就说这一步完成了。**

`seed_key` 不对时，A 的 `/get_rfork_transfer_engine_info` 直接返回 **HTTP 404**，不再回空字段 JSON；而健康检查 `/health_check_with_key` 在 key 不对时返回 **HTTP 400**。排错时要记下接口路径、状态码和内容。

## 清单上每一项写着五个量，元素个数和字节数要分清

清单里每块权重是一项，只接受严格五元组：A 那边这块权重的**起始地址**、**元素个数**、**每个元素几字节**、**形状**和**类型**，并由单独的格式表提供每个名字对应的整数 **NPU 存储格式**。前三个决定读哪一段字节，后两个加 NPU 存储格式决定这串字节该怎么解释。

元素个数 × 每个元素几字节 = 这块要读的字节数。比如前面两项清单里的 W1，是 1024 × 1024 的 float16：元素个数 1,048,576，每个 2 字节，要读 2,097,152 字节。不完整或非五元组的旧格式条目会被直接拒绝。

## 第三步：第一个字节写进来之前，整份清单要过五道门

1. **名字与共享跳过。** 本地与远端名字须非空且本地无重复（远端 JSON 经解析器转成字典后，若原始报文曾含重复键已被解析器覆盖，客户端无法事后检出）；扣除已验证落在主模型登记块内的跳过项后，两边剩余名字集合必须相等，且跳过项必须存在于远端清单并已从本地剔除。
2. **字段与格式表合法。** NPU 存储格式表的名字集合必须与**完整远端权重清单**（含跳过项）相等且取值为整数；对**未跳过项**逐条解析五元组，要求地址、元素个数、单元素字节数为正整数（排除布尔值），形状各维非负且乘积等于元素个数。
3. **逐块核对元素、dtype 与 NPU 格式。** 对每个未跳过的本地张量，核对远端元素个数、单元素字节数、`dtype` 与 `torch_npu.get_npu_format` 存储格式全部相等。
4. **总量核对与稠密布局检查。** 未跳过项的总条数与总字节数必须相等；按需调完视图后，发读前还会复验本地可传张量均满足无空洞、无重叠稠密存储（`is_non_overlapping_dense_tensor`）。
5. **整份核完才动手。** 全部通过后，才生成读取列表开始分批同步读，不会出现「后面某一项没通过，前面几项已经悄悄传过来了」的情况。

这是一组**结构、类型与 NPU 存储格式的核对，不是对权重内容做校验和**。传输只按 `numel × element_size` 读取连续稠密字节段，不隐式搬运分配器余量或描述符 padding；布局与内容相容仍依赖两端配置指纹、结构摘要及硬件/代码前提一致。

## 形状可以换个看法，元素个数和类型不能变

远端形状和本地一样，就什么都不动。不一样但元素个数相同，就把本地这块权重**换一个形状去看同一段存储**，也就是换个视图；换不了就终止。这只是换视图，不是插值、不是转置、也不是扩容：地址不变，登记也不受影响。

比如本地是 6 个元素排成一行，远端是 2×3：2 × 3 = 6，元素个数相同，可以换视图。本地 6 个、远端 2×4 = 8 个，就不能「自动适配」。**字节数一样也不行**：float16 和 bfloat16 都是每个元素 2 字节，类型不同照样拒绝。

## 第四步：大张量切成不超过 1 GiB 的段，再按批读

读之前先切段：一块权重超过 1 GiB 的，切成若干段、每段不超过 1 GiB。然后按清单顺序把段装批：装下一段会让这批超过 1 GiB，或者这批已经有 512 段，就封批、另起一批。这两个上限写死在代码里，不能从启动选项改。四个张量怎么装成几批，总览里[演过一遍](rfork.md#借一次权重b-的每个-worker-走哪几步)；这里只看切段时地址怎么走。

一块 $2.5\text{ GiB}$ 的大权重会切成 `1`、`1`、`0.5 GiB` 三段。每段的源地址和目标地址都按已经切出去的字节往后挪，不是把同一个地址读三遍。设这块权重在 A 那边从 $a$ 开始、在 B 这边从 $b$ 开始，取 $1\text{ GiB} = 1024^3\text{ B} = 1{,}073{,}741{,}824\text{ B}$：

| 切段（示意） | A 侧源起点 | B 侧目标起点 | 段长度 |
|---|---|---|---|
| 第 1 段 | $a$ | $b$ | $1\text{ GiB} = 1{,}073{,}741{,}824\text{ B}$ |
| 第 2 段 | $a + 1{,}073{,}741{,}824$ | $b + 1{,}073{,}741{,}824$ | $1\text{ GiB} = 1{,}073{,}741{,}824\text{ B}$ |
| 第 3 段 | $a + 2 \times 1{,}073{,}741{,}824 = a + 2{,}147{,}483{,}648$ | $b + 2{,}147{,}483{,}648$ | $2.5 - 2 = 0.5\text{ GiB}$ |

读由接收方 B 发起：一批一次同步读取，B 给出自己的目标地址、A 的源地址和每段长度。任何一批返回错误，都记下是第几批、这批第一块和最后一块权重叫什么、底层返回的错误，然后走下一节的失败撤销。

有一个有意保留的代价：不同名字的权重有时指向同一段存储（别名）。实现上仍然按名字逐个读，因为只看本地地址合并不安全——证明不了两个名字在远端也有同样的偏移关系。所以重叠的字节可能被读两遍，日志里统计的字节数也可能比去重后的真实存储量大。

## 任何一步失败：先撤销，再回退

每次进入登记（切 `CLEANUP_REQUIRED`，登记成功转 `REGISTERED`）或进入取清单与分批读（再切 `CLEANUP_REQUIRED`）后，若在可恢复阶段遇错（配置缺失等不可恢复异常仍直接中止），加载器按以下顺序清理：

1. **会话清理（至多试 2 轮）。** 依次停掉本地 seed 服务、安排后台归还租约（`_release_seed_locked`，不要求此刻已在网络上确认收回），并在服务停妥后注销已登记显存。
2. **恢复进程级全局状态并释放本轮宿主表。** 按构造前拍下的快照撤掉半成品模型留下的全局登记。
3. **回退安全门检查。** 只要服务未停妥或显存未注销干净，就立即报错**拒绝回退**，防止旧权重仍被钉在显存时再分配第二份模型。
4. **切默认加载并按条件尝试发布。** 安全门通过后改从存储加载；仅当会话已存在、第 4 步模型状态准备原本成功且清理合格时，才重新登记整份模型并尝试发布为新 seed。

回退之后的完整路径见[启动路径](rfork-startup.md)。下面三条讲内存登记这一层怎样才算撤干净。

**登记失败时不能直接清空列表。** 批量注册报错时，未必会告诉调用方「前面哪几项其实已经成功了」。所以当前实现在**每一批提交之前**，就把这一批所有尝试登记的逻辑起点记进待清理列表，存储持有者也继续保着。失败后它会尝试注销这些地址；回滚没做干净，就把所有仍说不清状态的地址和持有者都留着，等后面再清。这时不能当作「什么都没发生」的失败。

**注销返回「查无此地址」，也要逐个确认。** 按接口约定，批量注销遇到第一个不存在的地址就可以停下，后面的地址根本没处理。所以批量注销返回「查无此地址」时，当前实现不把整批当成已经干净，而是逐个地址重试；单个地址返回「查无此地址」，才算这一项确实不存在。

**注销登记和结束引擎各管一层。** 注销登记只释放当前这批权重，回退路径仍可复用同一个引擎实例。结束引擎（`finalize_transfer_engine`）才会彻底关停引擎，且只有在返回 `kNotReady` 时才继续重试：默认**最多调用 10 次，含 9 个 1 秒等待间隔**；其他错误或抛异常立即返回失败。此外只要本地 seed HTTP 服务仍被会话持有，就会直接拒绝注销登记，避免对外公布已失效的地址。

## 「传完了」只说明这些读都成功返回了

传完那条日志里的权重块数、批数、GiB、耗时、每秒 GiB，只算这段读取本身。搭模型、布局处理、显存登记、HTTP 取清单的时间都不在里面：登记、取清单、读取三段另有一条分段耗时日志，搭模型和布局处理也各有自己的耗时日志。

它也不自动证明端到端输出和默认加载一样。现场验收要用同一个模型、同样的采样设置和输入去比输出，并覆盖量化、MoE、主模型和草稿模型共享这些实际会用到的路径。「成功」分几种层次，见总览的[「成功」至少有四种](rfork.md#成功至少有四种不能压成一个开关)。

## 主模型和草稿模型共享地址时，谁登记、谁来传

投机解码的草稿模型（draft）常和主模型（target）共用一部分权重（见[投机解码](speculative-decoding.md)），两者各持一套会话。草稿加载时先取主模型已登记的支撑块作「排除区间」，按共享程度走两条不同路径：

- **全量共享快路径（不向远端取清单）。** 在本地跑完 `can_reuse_shared_weights` 发现草稿所有可传张量都具稠密无重叠范围且完整落在主模型已登记块内、同时无未豁免非 NPU 状态时，直接切 `eval()` 返回（`source=shared_target`），既不登记显存、不借租约，也不向远端拉取清单。
- **部分共享路径（本地排除 + 远端差集核验）。** 本地先跳过完整落在主模型块内的张量，只登记草稿独有部分；拿到远端清单后，再核验跳过项确实存在于远端权重与格式表中、且差集名字逐一相等。

| 情况 | 当前主线怎么处理 | 排查时要确认什么 |
|---|---|---|
| 没有共享 | 照常登记、照常传全部可传张量 | 两端清单是否一致 |
| 部分共享 | 本地排除完全被主模型块覆盖的张量，远端核对差集后只传独有部分 | 共享块和独立块是否真的不重叠 |
| 所有可传权重都共享 | 走全量共享快路径直接切 `eval()` 返回，不取远端清单 | 主模型已正确加载；没有未豁免的非 NPU 状态 |
| 张量只有一部分落在排除区间里 | 不算共享；减掉排除区间后可能找不到完整覆盖而失败 | 不能只凭地址相邻就说能安全传输 |

全部共享时连后处理也跳过：后处理可能原地改动共享的存储，或者给共享的参数重新换数据，那样会把主模型弄坏。这个提前返回发生在申请租约和对空参数做后处理之前，所以这时草稿连租约都不申请。共享判断只看地址区间，不检查主模型权重的数值对不对。

字节也按会话分开统计：被跳过的共享张量不进草稿的本地清单与读取批次；当主模型自身也经远端传输加载时，这部分共享权重就只在主模型那次传输里读一遍（注意即便主模型走本地加载并登记成 seed，它的已登记块同样可供草稿做排除）。因此「主模型传输字节 + 草稿传输字节」不会把共享部分重复计入两次。

## 独立会话怎样分批，内存登记怎样延长张量寿命

以下按历史 GLM 16 卡拓扑与 `8d6180e2` 的 RFork 规则联合推演，实际清单和可用性以合并部署记录为准（社区上游已含 `glm5next` 模型实现，但 `Glm5NextMTP` 暂未纳入自动 checkpoint 归属恢复；完整拓扑见[部署前提](glm-5-3-flash-two-node.md#部署前提)）。各会话的批数与显存保活结果均依赖相应会话走到了登记与传输阶段。

沿用总览的[所列语言张量子账](rfork.md#每张卡读多少读的字节和常驻的权重是两本账)，`3121f187` 快照下主模型约 `20,572 MiB`、至少 21 批；MTP 草稿模型（负责先猜后面 token 的预测层）子账约 `844 MiB`；合计约 `21,416 MiB`（`20.91 GiB`）。这些数未计视觉塔、MTP 旋转矩阵等表外项，不能当作完整清单。这里只讲传输这一层要分清的三件事。

**两份清单分两个会话，从不装进同一批。** 主模型和草稿模型各走一遍上面的四步，各有自己的清单和批次。草稿的 `844 MiB` 只是子账，完整草稿至少需要一批；只有补齐表外项后总字节仍不超过 `1 GiB`、切段数不超过 `512`，才能断言一批读完。

| 算法（GLM 所列语言张量下限） | 算式 | 批量读下限 | 说明 |
|---|---|---|---|
| **分开装批（正确）** | $21 + 1$ | **22 次** | 主模型子账已至少 21 批；独立草稿会话至少 1 批，完整清单可能更多 |
| 合起来除（错误） | $\lceil 21{,}416 \div 1{,}024 \rceil$ | 21 次 | 两份清单不会装进同一批，合起来除会少算草稿那一批 |

说是下限，是因为装批还要看张量的大小和顺序，总字节除以 1 GiB 只是最少的批数；实际批数以两条传完日志为准，现场还没有实测。

**排除区间防止共享部分算两遍；在这套部署里它没有东西可排。** 草稿加载时拿主模型登记过的块当排除区间。按源码推，传输那一刻草稿手里的张量没有一块落在主模型的块里：MTP 层是独立的一整套权重，草稿自建的词嵌入和输出头也是新分配的显存，要等加载结束以后才换成主模型的同名张量。所以草稿一块都不跳过，两份字节直接相加，没有重复。

**登记会把草稿的旧词表钉住。** 两份自建词表在传输时要读，而默认加载后的 MTP 所列模块子账 540.75 MiB 没有它们；该子账还没计 MTP 旋转矩阵等，范围见[部署页](glm-5-3-flash-two-node.md#量化版本和视觉塔怎样补进这份账)。加载结束后草稿改用主模型的同名张量，可登记时保住的旧存储放不掉；W8A8 走处理后布局，B 当 seed 时又沿用这份登记。按源码推，B 当 seed 期间每卡多占约 302.5 MiB；其余预算不变时约少 38 个 KV 块，尚未实测，推导与教学起点的条件见总览的[这套部署现在能不能受益](rfork.md#这套部署现在能不能受益)。

## 常见误解

- **「HTTP 回了成功，说明权重传完了。」** 那只是拿到了清单；权重还要走传输引擎读过来。
- **「元素个数或类型对不上，一定是网络把数据弄坏了。」** 这类不一致在读任何字节之前就被发现，先查两端的版本和布局。
- **「吞吐高就说明启动快。」** 读取只是启动里的一段，要把分段耗时和整个服务就绪的时间放在一起看。
- **「清一下显存缓存，这些权重就释放干净了。」** 还被保活列表、全局登记表或传输资源拿着的存储，不会因此变成可释放。
- **「同一个分配块里只能登记一个张量。」** 客户端明确支持在一块里写多段逻辑范围；现场运行时支不支持，要实测。

- **「把保活列表删掉，就能解决显存不够。」** 列表里保着的，正是还不能证明可以安全释放的内存；应该先查登记、注销和全局引用。
- **「主模型字节加草稿字节，会把共享的权重算两遍。」** 完全共享的张量在草稿会话里被跳过，只在主模型那次传输里读一遍。GLM 双机上，传输那一刻草稿没有共享块，两份直接相加。

## 对照源码

### 怎么开

选用 `--load-format rfork` 后，第一步本地显存登记（`register_destination`）与原生引擎初始化在选 seed 之前执行，未命中时也会跑过；后三步（取清单、核清单、分批读）则在拿到租约后执行。参数与端口见[配置与部署](rfork-config.md)；分批上限 `MAX_TRANSFER_CHUNK_BYTES = 1024**3` 与 `MAX_TRANSFER_CHUNK_SEGMENTS = 512` 是模块常量，不可由 CLI 修改。[C10]

### 会报什么错

第一步登记（`register_memory_region`）先初始化引擎，再调 `find_non_npu_state_tensors` 检查非空已物化参数/`buffer`（豁免已本地加载的 Engram 表），违规报 `RFork does not support mixed-device model state; ...`。缺 `get_rpc_port` 或在非空登记列表下缺 `batch_register_memory_ex` 时，分别报对应的 YuanRong 接口缺失错误。[C13][C21][C27]

取清单（`fetch_seed_transfer_info`）：接收端 GET `/get_rfork_transfer_engine_info?seed_key=...`（`allow_redirects=False`）。[C1]

| 正文说的情况 | 日志原文 |
|---|---|
| 请求非 200（含 `seed_key` 不匹配时 seed 服务端返回 404） | `RFork seed metadata request returned status=...` |
| 回应不是 mapping | `RFork seed returned malformed transfer metadata response.` |
| 协议版本缺失或不是整数 `1` | `RFork seed protocol mismatch: expected=1 got=...` |
| 主字段不是两项序列 | `RFork seed returned malformed transfer metadata.` |
| session ID 不是非空字符串，或 weight manifest 不是 mapping | `RFork seed returned an invalid session or weight manifest.` |
| 格式清单缺失或非法 | `RFork seed returned malformed format metadata.` |
| 网络或 JSON 解析异常 | `RFork seed metadata request failed for ...` |

seed 服务端仅暴露两个路由：`/get_rfork_transfer_engine_info` 在 key 不符时回 404，`/health_check_with_key` 在 key 不符时回 400，不再提供独立 shape 接口。[C9]

清单五门核对（`manifest.py#L87-L214`）依次报错：严格五元组非法报 `Invalid weight info for ...`；格式表缺失或键集合不等于完整远端清单报 `remote format manifest is missing, malformed, or differs`；元素/类型/NPU 格式不一致分别报 `Weight info/dtype/storage format mismatch`；条数或总字节不等报 `manifest count/bytes differ`；差集不等报 `manifest names differ after validated shared skips`。[C3]

形状调整在 `numel` 不等时报 `Weight shape mismatch`，无法 `view` 报 `Failed to reshape RFork tensor`；调整成功则在 `tp_rank == 0` 打 `INFO` 汇总 `RFork reshaped %d tensor(s) to the seed layout`（其余 `DEBUG`），并在发读前复验非重叠稠密布局。[C7]

分批同步读每批调 `batch_transfer_sync_read(session_id, client_ptrs, seed_ptrs, lengths)`（本地目标地址在前）；失败报 `Failed to transfer weights chunk %d/%d, first: %s, last: %s, ret=%s` 并返回 `False`。[C6]

内存登记与引擎收尾：找不到完整支撑块报 `is not fully covered by a registration block`；取不到有效 `storage owner` 直接失败；回滚未完成打 `registration rollback is incomplete`。批量注销回 `kNotFound` 时逐地址确认，单地址 `kNotFound` 视为已不存在；`finalize_transfer_engine` 仅在返回 `kNotReady` 时继续重试（最多 10 次调用、9 个 1 秒间隔）；持有 seed 服务期间拒绝注销并报 `refuses to unregister memory while the seed server is owned`。[C15][C16][C19]

失败撤销：可恢复异常打印 `RFork transfer failed: ..., clean up and fall back to default loader`，至多调 2 轮 `prepare_for_fallback`；安全门 `can_schedule_seed` 要求 `service_stopped and memory_reset`，不满足则抛 `RFork fallback aborted ...` 中止启动，满足且状态准备成功时才在本地加载后尝试发布 seed。[C25][C26]

### 开销和什么时候别开

分块：单个 tensor 字节段超过 1 GiB 先拆成不超过 1 GiB 的连续片段，再按累计 ≤ 1 GiB、段数 ≤ 512（`MAX_TRANSFER_CHUNK_SEGMENTS`）分批。[C5] 2.5 GiB 张量切成 1 + 1 + 0.5 GiB 三段是教学例子。[A][D] 别名按逻辑名逐个读，字节统计可能大于去重存储量。

完成日志 `RFork weight transfer completed`（`tp_rank == 0` 打 `INFO`，其余 `DEBUG`）只统计同步读循环本身；会话另打 `DEBUG` 级的 `RFork transfer stages` 分段日志。[C6][C8]

内存登记每批最多 4096 项（`MAX_MEMORY_REGISTRATION_BATCH_ITEMS`），finalize 至多 10 次调用（9 个 1 秒间隔）。教学字节例（W1 + W2 ≈ 2.004 MiB）与 GLM 双机子账推导规则同前，详细读取推导仅维护在 [RFork 总览](rfork.md#每张卡读多少读的字节和常驻的权重是两本账)。[A][D]

### 版本差异

| 维度 | `v0.23.0` (`2c59ff10`) | `v0.26.0rc` (`2ed6cbba`) | `v0.30.0` (`c09d3e20`) | `main` (`8d6180e2`) |
|---|---|---|---|---|
| 模块与元数据协议 | 旧六文件，`seed_protocol.py`；无 `manifest.py` 与格式校验 | 同左 | 独立 `manifest.py` 与 `seed_client.py`；显式核 `rfork_protocol_version=1`、严格五元组与 NPU format，错 key 回空字段 | 同 `v0.30.0` 校验，错 key 改为回 HTTP 404（来源 28） |
| 分块与登记 | 1 GiB 仅作装批阈值，单个超大张量不切段可超 1 GiB；无 storage 保活与草稿排除 | 同左（来源 31、32） | 单张量先切段（≤1 GiB）再按 ≤1 GiB / ≤512 段（`MAX_TRANSFER_CHUNK_SEGMENTS`）装批；Ex 登记、storage 保活、草稿排除、读前稠密复验与布局摘要 | 同 `v0.30.0`（来源 29、30），复用登记扫描结果并新增 `RFork reshaped` 汇总日志 |

固定镜像 `db701c1f` 与 `v0.23.0` 一致；旧开发快照 `baa023ad` 已合入张量引用保活与草稿排除区间，但仍属六文件结构（对照来源 22–24）。[C24][I] 完整总表见 [RFork 总览](rfork.md#版本差异)。

### 源码位置

以下均为社区上游 `vllm-ascend@8d6180e2`，路径前缀 `vllm_ascend/model_loader/rfork/`：

| 步骤 | 位置 |
|---|---|
| 先登记 → 借租约 → 取清单 → 读，分段耗时日志 | `session.py#L115-L276` |
| 取清单与协议版本校验 | `seed_client.py#L58-L110` `fetch_seed_transfer_info` |
| 严格五元组条目解析与字段合法性 | `manifest.py#L17-L86` |
| 逐张量元素/dtype/NPU format、条数与总字节校验 | `manifest.py#L87-L214` `validate_weight_manifest` |
| 名称集合、共享项跳过、视图调整、reshape 汇总与稠密复验 | `transfer_backend.py#L695-L828` |
| 大张量拆段与分批（1 GiB / 512 段） | `transfer_backend.py#L38-L45`、`#L128-L165` |
| 读列表、批量同步读、完成日志 | `transfer_backend.py#L807-L876` |
| 形状视图调整与非 NPU 混合设备检查 | `tensor_layout.py#L205-L226`、`#L445-L458` |
| seed 服务端路由（错 key 回 404 / 400） | `seed_server.py#L178-L198` |
| 引擎初始化与 `get_rpc_port()` | `transfer_backend.py#L227-L273` |
| 分配块索引、storage 保活与草稿排除 | `transfer_backend.py#L47-L126`、`#L167-L190`、`#L338-L410` |
| 完整覆盖、`batch_register_memory_ex` 与失败回滚 | `transfer_backend.py#L411-L551` |
| `unregister_memory_region`（`kNotFound` 逐地址重试）与 `finalize_transfer_engine` | `transfer_backend.py#L552-L694` |
| 草稿全共享快路径与回退安全门/条件发布 | `rfork_loader.py#L712-L728`、`#L775-L957`（来源 17、18、26） |
| 拒绝注销检查、清理顺序与 `can_schedule_seed` | `session.py#L446-L478`、`types.py#L68-L81` |

仅当 `logical_registrations` 非空时才要求 `MemoryRegistration` 与可调用的 `batch_register_memory_ex`；提交前缺接口会清空登记状态，提交途中出错则保留未解决地址进入回滚分支（来源 14）。
