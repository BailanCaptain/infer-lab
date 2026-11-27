---
id: rfork-startup
title: RFork 启动：准备模型以后才借 seed，失败后先清理再重建
type: feature
summary: >-
  新实例用 RFork 加载模型时，每个 Worker 先在本卡搭好模型、转好布局，再向 Planner 借
  seed、按地址读权重；借不到或读失败，先清理干净再从存储普通加载。本页按十步走一遍，讲清为什么晚申请租约、两处提前离开、回退怎样清理、三类「没有可用
  seed」，以及 GLM 双机第一次冷启动怎么走。
aliases:
  - RFork 启动
  - RFork load_model
  - RFork fallback
  - RFork late acquisition
  - RFork has no available
  - RFork fallback aborted
  - RFork 十步
  - RFork 晚申请
  - RFork 冷启动回退
  - shared_target
chapters: []
order: 30
sources:
  - >-
    vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/rfork_loader.py#L641-L667
  - >-
    vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/rfork_loader.py#L674-L746
  - >-
    vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/rfork_loader.py#L747-L877
  - >-
    vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/rfork_loader.py#L878-L957
  - >-
    vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/rfork_loader.py#L309-L560
  - >-
    vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/rfork_loader.py#L153-L204
  - 'vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/session.py#L465-L478'
  - 'vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/types.py#L68-L81'
  - 'vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/safety.py#L9-L21'
  - 'vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/session.py#L232-L276'
  - 'vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/session.py#L115-L182'
  - >-
    vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/planner_client.py#L137-L195
  - 'vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/local_weights.py#L61-L97'
  - 'vllm-ascend@8d6180e2:examples/rfork/rfork_planner.py#L40-L80'
  - 'vllm-ascend@8d6180e2:examples/rfork/rfork_planner.py#L207-L229'
  - 'vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/session.py#L75-L114'
  - 'vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/session.py#L490-L559'
  - 'vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/rfork_loader.py#L72-L142'
  - >-
    vllm-ascend@2c59ff10:vllm_ascend/model_loader/rfork/rfork_loader.py#L219-L320
  - >-
    vllm-ascend@2ed6cbba:vllm_ascend/model_loader/rfork/rfork_loader.py#L214-L315
  - >-
    vllm-ascend@baa023ad:vllm_ascend/model_loader/rfork/rfork_loader.py#L330-L440
  - >-
    vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/transfer_backend.py#L227-L273
  - >-
    raw:sha256-b55b32722cce760cf460a51943536138061f6322f2cac46d335a5c783df5da72.md#L1-L1188
  - >-
    vllm-ascend@c09d3e20:vllm_ascend/model_loader/rfork/rfork_loader.py#L600-L710
  - 'vllm-ascend@c09d3e20:vllm_ascend/model_loader/rfork/session.py#L100-L160'
  - >-
    vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/transfer_backend.py#L208-L237
  - >-
    vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/transfer_backend.py#L338-L348
  - >-
    vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/planner_client.py#L157-L205
  - 'vllm-ascend@c09d3e20:vllm_ascend/model_loader/rfork/rfork_loader.py#L64-L66'
  - >-
    vllm-ascend@baa023ad:vllm_ascend/model_loader/rfork/rfork_loader.py#L374-L442
verified:
  - main
evidence: C
relations:
  - to: rfork
    kind: builds-on
    note: 总览先分清 Planner、元数据 HTTP 与字节传输，这里按真实调用顺序串起来
  - to: npu-worker-lifecycle
    kind: builds-on
    note: RFork 只替换 Worker 启动里装权重那一步，先知道前后还有哪些步骤
  - to: ascend-model-onboarding
    kind: builds-on
    note: RFork 启动路径的空模型构建、量化后处理与失败回退均依赖标准模型上线加载链路正常可用
  - to: sleep-mode
    kind: conflicts-with
    note: 启用 sleep mode 会命中可变权重安全守卫，加载器在建会话前整体绕过 RFork 改走默认磁盘加载
contradicts: []
legacyAnchors:
  放到-glm-双机一次冷启动32-个会话各走一遍: 主模型和草稿怎样各走一次加载
updated: '2026-11-19'
rawSources: []
---

## B 用 RFork 启动时，先做什么、后做什么，借不到怎么办

沿用[总览](rfork.md)的两个实例：A 已经正常加载、正在服务，是可以被借的 seed（已经加载好、能对外提供权重的来源）；B 正在启动，想把 A 显存里的权重直接读过来。B 不是整台机器一起借，而是每个 Worker（管一张卡的那个进程）各自走一遍加载。

**RFork 启动是 B 的每个 Worker 在「装权重」阶段走的十步路。** 每个 Worker 先在本卡搭好空模型；若开启量化或命中昇腾分形存储格式（NZ），再提前把空参数转成与 A 一致的最终布局并等待同步完成。随后 Worker 先把本地目的显存登记给传输引擎、算出结构摘要绑定配对键，最后才向外部协调服务 Planner 申请带名额与有效期（TTL）的租约，按地址拉取权重。借不到或读失败时，先把本轮资源清理干净，再从存储按普通方式加载一遍。两条路的终点一样：交回模型，并尝试把 B 自己也发布成 seed。「模型加载成功」和「发布成 seed 成功」是两件分开判断的事。

```wiki-diagram
file: rfork-startup
```

图左边的竖条把十步分成三段。前六步以及第 7 步前半段的本地显存登记与 `seed_key` 绑定都在本卡做完，还没向 Planner 要任何东西；第 7 步后半段向 Planner 拿到租约后才进入「占着租约」区间。第 8 步读完后不再读取 A 的权重字节，但名额仍要等 Planner 确认归还或回收；后台归还不阻塞模型继续启动，未确认时 B 自己的 seed 发布会延期。右边是两处提前离开和一条失败支路：失败支路先清理、再普通加载，最后汇回第 10 步。

RFork 只替换 Worker 启动里装权重的那一步，前后顺序见 [Worker 生命周期](npu-worker-lifecycle.md#一张卡上的-worker启动时按什么顺序做准备)：建通信组在它之前，量显存预算、建 KV cache 池、录图在它之后，这些步骤照常进行。本页讲的是社区上游 `main`（`8d6180e2`）的行为；更早社区版本的顺序不一样，放在页末对照。

## 为什么不一上来就借

最直觉的做法是 B 一启动就去 Planner 那里借 A，可当前主线偏偏把申请放到第 7 步后半段，先干完本地准备和目的显存登记。新旧顺序对租约窗口的影响如下：

```wiki-diagram
file: rfork-fig-lease-window
```

背后的原因有两层：

**第一层：B 得先有地方放，并绑定结构摘要。** 读权重是按地址把 A 显存里的字节写进 B 显存里的对应位置。B 必须先知道自己有哪些层、每个张量多大、什么数据类型（`dtype`）和存储布局，并在登记本地显存时扫出清单、算出结构摘要（`structural_digest`），才能合成最终 `seed_key` 去问 Planner。RFork 没法只拿一个模型名就把远端模型「挂」进 B，搭模型的成本照付。

**第二层：租约既占有限名额，又有有效期。** 仓库示例 Planner 每个 seed 默认只有 `1` 个借用名额，租约有效期（TTL）默认 `60` 秒。如果 B 先借再搭模型、转布局、登记显存，这些本地耗时全算进租约期：期间其他实例借不到同一个 A，准备稍慢就会在读权重前耗掉一大截 TTL。把本地准备与预登记全移出租约窗口后，租约只覆盖要清单、核清单、分批读和后台归还。过期后果见[租约与生命周期](rfork-lifecycle.md)。

**代价是没借到时白准备了一遍。** 第 7 步发现没有可借的 seed 时，B 已经搭过模型；要转布局的模型（开了量化、权重 NZ 模式配成 2、或硬件要求 NZ 格式，三条任一成立）还已经转过布局。当前上游主线（`main@8d6180e2`）不把这份空模型直接交给普通加载器去填，而是清掉重建，所以一次没命中的冷启动，搭模型和布局处理都要做两遍。这是晚申请换来的固定代价。

这几段各花多久，当前主线都单独打了耗时日志：搭模型、布局处理、申请租约、登记加读取各一条，读取内部还有登记、要清单、读数据三段的分段耗时，日志原文列在页末。要判断晚申请省了多少、未命中多付了多少，就拿这几条日志比。整个服务什么时候就绪也不能拿读权重那一段代替：模型交回以后还有量显存、录图等步骤。RFork 缩短的是加载等待，不改变之后逐步 decode 的速度。

## 十步各做什么，做完手里有什么

十步里每一步用到的定义都在本章别的页：身份怎么算看[身份匹配](rfork-identity.md)，布局两条路看[张量布局](rfork-layout.md)，读权重的四步看[传输与内存](rfork-transfer.md)，会话从「已初始化」到「当 seed」的各个阶段看[租约与生命周期](rfork-lifecycle.md)。这里只讲它们在启动里的先后。

| 步 | B 做了什么 | 做完手里有什么 |
|---|---|---|
| 1 | 启动参数选了 RFork 加载方式，解析 `RForkConfig` 并警告未知键 | 从加载器额外配置里读出的 RFork 配置 |
| 2 | 调 `mutable_weights_bypass_reason` 检查 sleep mode、在线权重传输或 `enable_eplb` | 命中就直接普通加载，不建会话、不发布 seed |
| 3 | 建这次加载的会话（主/草稿各一份）、取主模型已登记块并给进程全局状态拍快照 | 配置兼容性指纹、Planner 客户端、传输后端壳对象（此时尚未导入 `yr.datasystem`）；会话处在 `INITIALIZED` |
| 4 | 在卡上搭空模型（Engram 下构造失败不可回退）；DeepSeek MTP/DSpark 草稿按 checkpoint 恢复权重归属；开启条件记忆表 Engram 时从本地磁盘加载宿主侧 CPU 表 | 本次尝试的模型对象，空位和本地宿主表已准备好 |
| 5 | 看草稿模型是不是整份共用主模型权重；Engram 开启时经协调器核对各卡结论，若各卡判定不一致则直接中止 | 整份共用就切 `eval()` 返回（`source=shared_target`；Engram 下该收尾步不可回退），后面全跳过 |
| 6 | 要转布局的模型先对空参数做布局后处理，并等 NPU 同步完 | 空位已经是 A 对外暴露的最终布局 |
| 7 | 先登记本地目的显存（首次登记时才导入 `yr.datasystem` 并初始化原生传输引擎）、算出结构摘要绑定 `seed_key`，再向 Planner 申请租约 | 会话经 `REGISTERED` 进入 `LEASED`（带可选续租线程）；或明确没拿到 |
| 8 | 向 A 要清单并逐项核对（含 NPU 存储格式）、分批同步读 | 权重读进了空位，会话进入 `TRANSFERRED`，停止续租并安排后台归还 |
| 9 | processed 路径刷新 FlatQuant 量化旋转的宿主标量；checkpoint 路径做适用后处理并跳过未量化 MoE 重复转换，最后切 `eval()` 并记录布局摘要 | 可以交回去的模型，拿到最终结构摘要 |
| 10 | 交回之前，尝试把 B 发布成 seed，并按汇总分级打印 `source=transfer` | 已启动、延期或失败，三种都不影响模型交回 |

第 6 步和第 9 步的后处理二选一，由上文三个条件决定（细节见[张量布局](rfork-layout.md#先看-b-要不要转布局)）：

- **任一成立（转好布局再搬）**：后处理在第 6 步（登记与借租约之前）做完，第 9 步只做 FlatQuant 宿主标量刷新（如存在）并切 `eval()`。
- **全不成立（先读后处理）**：第 6 步跳过，读完后在第 9 步做适用后处理。注意这条路径虽叫 checkpoint，A 的未量化 MoE 权重也可能已转置，B 读取后会跳过重复后处理；不量化的模型只要权重 NZ 模式配成 `2` 或硬件强制 NZ，也会在第 6 步做后处理。

第 7 步把**目的显存登记与结构摘要绑定提前到了向 Planner 申请租约之前**，使登记耗时移出租约有效期，也让 `seed_key` 带着真实张量清单摘要去匹配。开始登记时会话先切到 `CLEANUP_REQUIRED`，登记成功进入 `REGISTERED`；借到租约进入 `LEASED`，取清单与分批读期间再经 `CLEANUP_REQUIRED`，全部读完切到 `TRANSFERRED` 并启动后台归还。第 10 步发布 seed 时，processed 路径沿用第 7 步登记，checkpoint 路径或回退新加载模型则先重新登记整份模型；租约尚未确认时发布记为延期，待后台补办。

把同样的十步放进三种情况，就能看清哪些步一定会做、哪些白做：

| 情况 | 走到哪几步 | 结果 |
|---|---|---|
| 借到了，读也成功 | 1–10 全走 | 权重来自 A；租约在后台归还，确认后 B 才真正当上 seed |
| Planner 里没有对得上的 seed | 1–7，然后回退 | 第 4 步（要转布局时还有第 6 步）白做一遍；清理后普通加载，再尝试发布成 seed |
| 借到了，读到一半失败 | 1–8，然后回退 | 租约交给后台去还；清理后普通加载，再尝试发布成 seed |

## 两处提前离开，不是漏了步骤

- **命中可变权重安全守卫就整个绕过 RFork。** 当前 `main` 主基线在建会话前统一调 `safety.py:mutable_weights_bypass_reason` 检查三项：开启休眠卸载 `enable_sleep_mode`（见 [sleep mode](sleep-mode.md)，会移动物理页）、配置在线权重传输 `weight_transfer_config`，或开启专家负载均衡 `parallel_config.enable_eplb`（见 [EPLB](eplb.md)）。任一命中就直接改走[新模型上线](ascend-model-onboarding.md)的默认磁盘加载，且不发布 seed。早期按 V1 EPLB 附加字段单独绕过的分支已删除；这条路上默认加载自身报错会直接抛出异常。
- **草稿模型整份共用主模型的权重。** 投机解码的草稿模型（先猜后续 token 再交主模型核验，见[投机解码](speculative-decoding.md)）与主模型各持一个会话。草稿建完会话后先读取主模型已登记的显存区间；若草稿所有可传张量都落在主模型区间内，且无未豁免的非 NPU 状态，加载器就直接切 `eval()` 交回并记 `source=shared_target`（Engram 开启时还须全卡一致，若部分卡可复用、部分卡不可复用则报错中止）。该路径不登记、不借租约、不重跑后处理，也不发布草稿 seed；仅部分共享时则继续走后续步骤，只传草稿独有张量，见[传输与内存](rfork-transfer.md#主模型和草稿模型共享地址时谁登记谁来传)。

## 借不到或读失败：先拆干净，再从磁盘重来

回退不是把模型变量删掉就完事。模型在搭建时，会被好几处进程级的登记表、缓存和已登记的内存引用着；这些引用不清掉，旧模型的显存就放不掉，再普通加载一份，就是两份权重同时占卡。下图是回退这一段的先后与分支：

```wiki-diagram
file: rfork-startup-fallback
```

会话建起来了，回退先做三件事：停掉 seed 服务、安排归还租约、注销这次登记的内存，最多试两轮。注销这一层怎样才算撤干净，见[传输与内存](rfork-transfer.md#任何一步失败先撤销再回退)。判断能不能继续往下走，看的是服务停了没有、内存注销了没有；租约是交给后台线程去还的，不要求这时已经确认还掉。

接着，只要第 4 步开始搭过模型，加载器就先按第 3 步拍下的快照，恢复五项进程级全局状态：

| 要恢复或释放的资源 | 为什么必须处理 |
|---|---|
| 编译前向上下文与全局 MoE 层列表 | 新建的层对象已注册进 `static_forward_context` 与 `static_all_moe_layers` |
| vLLM `_ROPE_DICT` 与昇腾三项 RoPE 缓存 | 搭模型会改写 `_ROPE_DICT`，并替换 `_cos_sin_cache`、`_cos_cache`、`_sin_cache` |
| Dynamo 编译器字节码钩子 | 按快照保留原有钩子，摘除绑定在本次废弃模块上的新钩子 |
| Engram 宿主侧 CPU 表（安全门通过且 `model` 非空时） | 调 `release_local_weights` 关闭本次新建宿主表，同时保留主模型所属共享表 |
| 传输后端持有的张量与底层存储 | 在注销成功前继续钉住底层显存，防止悬空访问 |

模型构造半途抛错、变量尚未赋值时也要恢复前五项进程级状态；但若开启 Engram CPU 卸载且模型在构造途中失败，由于半截宿主内存无法安全关闭，加载器会直接报错要求重启 Worker。

如果停服务或注销内存仍然失败，加载器直接报错终止，拒绝再分配一份模型：旧权重还被登记钉在显存里，再分配一份就是两份权重同时占卡。这是有意的保护，不是「把错误吞掉继续跑」，**不要为了让回退成功而删掉这个检查**。清理通过以后，加载器回收半成品模型、执行 4 轮垃圾回收并调 `torch.npu.empty_cache()` 清空 NPU 缓存池（运行期分配器与缓存清理边界见 [CANN Runtime 与任务下发调优](ascend-runtime-and-tuning.md)），再进入下一节的普通加载。

缺必填项或严格参数非法时，进程直接抛 `RForkConfigurationError` 中止启动，绝不静默回退。若环境未装 `yr.datasystem`，因原生传输引擎延迟到第 7 步首次登记显存时才导入，报错时会话已建好、空模型也已搭过：它会走已有会话的回退清理并切普通加载，随后第 10 步尝试发布 seed 再登记时仍会因缺包失败（模型照常交回）。只有在 `_ensure_rfork_session` 阶段就抛可恢复异常（例如复用了身份不符的旧会话属性）时，`session` 才保持 `None`，回退后直接跳过 seed 发布。

## 重来时，只把加载方式改回普通

回退用的加载配置是从原配置复制出来的一份：加载方式改成自动，RFork 的加载器额外配置清空，再交给 vLLM 的普通加载入口。这样 RFork 配置不会绕一圈又把普通加载带回 RFork。反过来，模型路径、权重文件及主机侧文件读取与页缓存条件（见[主机内存、大页与 IPC 稳态](host-memory-and-hugepages.md)）这些普通加载要用的东西必须照样可用；布局后处理由普通加载在读完 checkpoint 之后自己再做一遍。

普通加载自身也失败时，当前主线不再包装额外日志，而是直接向外传播底层异常。排查时要同时看两处：前面说明 RFork 为何触发回退的警告（或未命中提示），以及普通加载抛出的原始堆栈，避免把磁盘或路径故障误判为 RFork 故障。

普通加载成功后，必须同时满足三项条件才会尝试发布成 seed：会话已建立、回退清理通过安全门，且第 4 步的模型状态准备（`model_state_prepared`）原本已跑通（若在 checkpoint 归属恢复阶段就出错，回退加载后不会对外发布 seed）。满足条件时，回退得到的新模型会重新登记整份显存；租约仍在后台归还则记为延期。发布失败也不影响已加载模型正常返回推理。

## 「没有可用 seed」有三类来源，要靠旁边的日志分开

第 7 步没拿到租约时，加载器统一按未命中处理，打印 `RFork main/draft seed acquisition was unsuccessful; loading locally.`（注意该句只说明转入本地加载，并不承诺随后一定注册成 seed）。这条日志仅在 TP 组编号为 0 的 Worker 上打 `INFO`，其余 Worker 打 `DEBUG`。未命中有三类真实来源，要结合相邻日志区分：

| 哪一类 | 发生了什么 | 旁边能看到什么 |
|---|---|---|
| Planner 回 404 | 问到了，但 Planner 那里没有 `seed_key` 对得上且仍有空闲名额的 seed | 客户端只在 `DEBUG` 记一笔，默认日志无额外警告；接着核对两端配对键，见[身份匹配](rfork-identity.md) |
| 问了，但出错 | 网络异常、回了 200/404 以外状态码，或响应头缺字段、端口不在 `1..65535`、rank `<0`、可选 `LEASE_TTL_SEC` 非法 | 每个出错 Worker 都会打一条 `WARNING`，写明 `RFork planner seed acquisition failed` 与原因 |
| 会话自己挡回，未发请求 | 会话已关停、上一轮归还线程仍存活、仍有未结清旧租约，或状态不在 `REGISTERED` | 前三种静默返回 `False`（需翻本进程更早的归还日志）；状态不在 `REGISTERED` 时打一条 `ERROR`，见[租约与生命周期](rfork-lifecycle.md) |

因此排查顺序是：先查客户端 `WARNING`，再查会话状态与历史归还记录，最后才下「Planner 无匹配候选」的结论。反过来，默认 `INFO` 级别下无论是未命中提示还是最终 `_log_rfork_load_summary` 的 `source=` 汇总，都只在 `tp_rank == 0` 打印，且 `RFork lease acquired` 全程为 `DEBUG`；要逐卡核实全部会话的借用与回退结果，必须开启 `VLLM_LOGGING_LEVEL=DEBUG`，按 `global_rank`、主/草稿角色和最终 `source=` 关联核对。

## 主模型和草稿怎样各走一次加载

以下按历史 GLM 16 卡拓扑与 `8d6180e2` 的 RFork 规则联合推演，实际清单与可用性以合并部署记录为准。上游仓库虽已合入 `vllm_ascend/models/glm5next/`，但 `Glm5NextMTP` 尚未接入 `_prepare_rfork_model_state` 自动归属恢复，草稿复用需单独实测；每卡读取子账见[总览同构多机扩容推演](rfork.md#同构多机扩容时主模型与草稿各读多少)：

- **谁走这十步。** 部署是一个实例跨两台机器、16 张卡，TP8、DP2、EP16、W8A8，见[部署前提](glm-5-3-flash-two-node.md#部署前提)。16 个 Worker 各自加载主模型和 MTP 草稿模型（GLM 自带、在投机解码里先猜后面 token 的那一层），各有一个会话，一共 32 个会话，每个都按这十步独立推进。钥匙和租约为什么也是 32 份，见[身份匹配](rfork-identity.md)。
- **第 2 步守卫判定。** 可变权重一旦命中守卫（开启 sleep mode、在线权重传输或 `--enable-eplb`）即在第 2 步整体绕过 RFork 改走普通加载；均未开启时进入第 3 步。
- **第 5 步不会提前离开。** GLM 的草稿模型自己那一层 MTP 权重本来就独有，不在主模型的显存里；加载那一刻它还拿着自己新建的词嵌入和输出头，要等加载结束后才换成主模型的同名张量，这两份也要传。所以草稿会话也要走完第 6–10 步，见[传输与内存](rfork-transfer.md#主模型和草稿模型共享地址时谁登记谁来传)。
- **第 6 步一定做。** W8A8 开了量化，三个条件的第一条就成立，走「转好布局再搬」：搭完空模型，先对空参数做转置和昇腾 NZ 存储格式的转换，等 NPU 同步完再登记显存与申请租约；第 9 步只做必要宿主标量刷新并切推理模式。为什么省不掉这一步，见[张量布局](rfork-layout.md#为什么索引器工作区不随权重一起传)。
- **首次无候选时的回退条件。** DP2 只是实例内部的两组，不是两个实例。在 Planner 网络可达、采用示例接口约定且集群内确无可用同身份候选 seed 的前提下，走到第 7 步的 32 个会话都会收到 404，各自清理后从存储普通加载并尝试发布成 seed，搭模型和 W8A8 的布局后处理都付了两遍。收益只在扩副本或重启、且已有同构 seed 时出现，见[这套部署现在能不能受益](rfork.md#这套部署现在能不能受益)。
- **默认日志行数不能当成功率。** TP8 下 `tp_rank == 0` 的只有第 0 号和第 8 号卡，每台机器一张。一次全部未命中的冷启动在默认 `INFO` 日志里总共只打 4 行未命中与 4 行加载汇总（每机主、草稿各 1 行），其余 28 个会话均在 `DEBUG` 级别。核查全卡结果必须开启 `VLLM_LOGGING_LEVEL=DEBUG`，按全局编号和角色逐会话核对。
- **发布以后多占的显存。** 当会话顺利走到发布成为 seed 时，被登记张量的底层存储会持续保活。草稿那两份词表张量因此被钉住、KV 块变少的条件推断，见[这套部署现在能不能受益](rfork.md#这套部署现在能不能受益)。

## 常见误解

- **「借不到 seed 就等于什么都没做」**——申请排在搭模型、布局处理与本地目的显存登记之后，没借到时这些已经做过，冷启动要付两遍模型准备开销。
- **「回退就是在同一份模型上重新读一遍文件」**——当前主线先清理、再重建，避免转了一半的布局和普通加载器的假设冲突。
- **「配了 `dynamic_eplb` 等附加字段还会单独触发绕过」**——`AscendConfig` 仍保留这些字段供运行期使用，但 RFork 已删除按 V1 附加字段单独绕过的旧分支，统一只查 `enable_sleep_mode`、`weight_transfer_config` 和 `parallel_config.enable_eplb`。
- **「默认日志里只有几行未命中，其他卡就是借到了」**——未命中提示与最终 `source=` 汇总在默认 `INFO` 下都只在 `tp_rank == 0` 打印；逐卡统计结果必须开 `VLLM_LOGGING_LEVEL=DEBUG`，关联 `global_rank`、主/草稿角色与最终 `source=`。
- **「看到 seed 启动失败，就得重新加载模型」**——模型已经交回时，seed 只是附加服务；要单独看后面推理是否就绪。

## 对照源码

### 怎么开

启动参数 `--load-format rfork` 选中 `RForkModelLoader`，在 `__init__` 里从 `--model-loader-extra-config` 解析 `RForkConfig` 并警告未知键（来源 1）。必填项 `model_url`、`model_deploy_strategy_name`、`rfork_scheduler_url` 缺任一项时，`RForkSession` 构造直接抛 `RForkConfigurationError` 中止启动，不继承 `ValueError`/`RuntimeError`。[C4] 原生引擎在首次登记显存时才导入 `yr.datasystem`（来源 26、27）；缺包会作为 `RFORK_FALLBACK_EXCEPTIONS` 在已有会话保护下落入回退清理，随后再挡住发布前的重登记；只有建会话阶段自身失败才使 `session is None` 并跳过发布。完整配置见[配置](rfork-config.md)。

绕过守卫收敛在 `safety.py:mutable_weights_bypass_reason`：`enable_sleep_mode`、`weight_transfer_config is not None` 或 `parallel_config.enable_eplb` 任一成立即在建会话前改走默认加载，且不发布 seed。[C9] 旧 Model Runner V1 按 `dynamic_eplb`、`expert_map_record_path`、`expert_map_path` 单独绕过的分支已在 PR `#21707` 移除。

第 6 / 9 步分支由 `_requires_processed_layout_transfer` 判定（来源 2）：`model_config.quantization is not None`、`weight_nz_mode == 2` 或硬件 `weight_layout_policy == FORCE_NZ` 任一成立即返回 `True`。返回 `True` 时，第 6 步在 `_rfork_pre_transfer_weight_processing` 下跑 `process_weights_after_loading` 并在退出包装后调 `torch.npu.synchronize()`，第 9 步仅调 `_refresh_rfork_flatquant_state`；返回 `False` 时，第 9 步在 `_rfork_skip_unquantized_moe_post_load_processing` 下跑后处理。

回退配置由 `_make_fallback_load_config` 浅拷贝原 `LoadConfig`，将 `load_format` 设为 `"auto"` 并清空 `model_loader_extra_config`，再经 `_load_with_default_loader` 调 vLLM `get_model`（来源 5）；默认加载失败时直接向上传播异常。

### 会报什么错

| 日志原文 | 级别 | 对应上文哪一段 |
|---|---|---|
| `RFork transfer is disabled when %s is enabled; using the default model loader.` | warning | 第 2 步绕过（`sleep mode`、`online weight transfer (weight_transfer_config)` 或 `EPLB (enable_eplb)`） |
| `RFork planner seed acquisition failed: …` | warning，每个 Worker 都打 | 第 7 步向 Planner 申请出错，见来源 12、28 |
| `RFork seed acquisition requires registered buffers; state=…` | error | 会话状态不是 `REGISTERED`，没去问 Planner |
| `RFork %s seed acquisition was unsuccessful; loading locally.` | TP 编号 0 为 info，其余 debug | 第 7 步没拿到租约（`source=local`），三类来源不区分，见来源 4 |
| `RFork transfer failed: …, clean up and fall back to default loader` | warning | 可恢复异常触发回退（`source=fallback`）；第 10 步发布出错不回退 |
| `RFork fallback aborted because seed service or registered memory cleanup failed; … Refusing to allocate a second model while old weights are pinned.` | 抛 `RuntimeError` | 清理不干净，拒绝回退 |
| `RFork %s model loaded from %s is ready, but seed service startup failed; inference can continue.` | warning（抛异常时打 `…seed service startup raised; inference can continue.` exception 级） | 第 10 步发布失败或抛错，模型照样交回，见来源 6 |
| `RFork seed memory registration raised; cleaning up before continuing inference.` | exception | 第 10 步重新登记时出错，随后按发布失败处理 |
| `RFork seed promotion is deferred until the source seed lease is released; the transferred model remains available for inference.` | debug | 第 10 步租约还没确认归还，发布记成延期 |
| `RFork cannot prepare a finalized session for fallback.` | error | 会话已经关停（`FINALIZED`），清理三项都算失败，拒绝回退 |

借到租约时每个会话在 `DEBUG` 级别打 `RFork lease acquired: lease=… global_rank=… request_elapsed=…`；`_log_rfork_load_summary` 输出的 `source=transfer|local|fallback|shared_target` 仅在 `tp_rank == 0` 打 `INFO`（其余 `DEBUG`）。`session.acquire_seed()` 先检查关停事件、存活归还线程与未结清租约（命中直接返回 `False`），并要求状态为 `REGISTERED`；`RForkPlannerClient.acquire_seed` 对 404 打 `DEBUG`，对网络异常、非 200/404、缺头或非法端口（`<=0` 或 `>65535`）/rank/可选 `LEASE_TTL_SEC` 打 `WARNING` 并返回 `None`。[C11] [C28]

回退清理最多执行 `FALLBACK_CLEANUP_MAX_ATTEMPTS = 2` 轮 `prepare_for_fallback`（依次停 seed 服务、`_release_seed_locked`、注销 MR），安全门 `can_schedule_seed` 要求 `service_stopped and memory_reset`。[C8] 通过后恢复五项进程级状态，在 `model is not None` 时调 `release_local_weights` 关闭本轮新建宿主表（保留主模型共享表），再跑 4 轮 `gc.collect()` 与 `torch.npu.empty_cache()`（来源 4、13）；回退加载后仅当 `model_state_prepared` 为真且安全门通过才尝试发布 seed。

### 开销和什么时候别开

晚申请与先登记把 `register_destination` 放在建模型、状态恢复、本地宿主表加载与布局同步之后、`acquire_seed` 之前，使构图与显存登记都移出租约窗口。[C3]

示例 Planner 默认 `lease_ttl_sec=60`、`default_resource_points=1`（支持 `RFORK_MOCK_LEASE_TTL_SEC` 与 `RFORK_MOCK_DEFAULT_RESOURCE_POINTS` 覆盖），每次 `get_seed` 占 1 点。[C14]

开启 `VLLM_LOGGING_LEVEL=DEBUG` 后可收集全卡分段耗时：`model initialization took`、`model layout processing took`、`seed acquisition took`、`model registration and transfer took`、`RFork transfer stages`（含 `registration`/`metadata`/`read`），并结合各卡 `_log_rfork_load_summary` 的 `source=` 与 `global_rank` 核对全量结果（来源 3、6、10）。

未命中时已初始化的模型清掉重建，冷启动需付两遍模型准备开销；只有一个实例的部署首次必然未命中。[D] 命中 sleep mode、在线权重传输或 `enable_eplb` 时 RFork 自动绕过（来源 9）。

### 版本差异

| 维度 | `v0.23.0` (`2c59ff10`) | `v0.26.0rc` (`2ed6cbba`) | `v0.30.0` (`c09d3e20`) | `main` (`8d6180e2`) |
|---|---|---|---|---|
| 申请顺序 | 搭模型前先问 `is_seed_available()` | 同左 | 建模型 → 准备布局 → `register_destination` 绑定结构摘要 → `acquire_seed` | 同 `v0.30.0`，新增 MTP/DSpark 状态恢复、`load_local_weights` 与 `_RForkLoadCoordinator` |
| 绕过条件 | `layer_sharding` 或 V1 EPLB | V1 EPLB | `safety.py`（sleep mode / 在线权重传输）+ V1 EPLB | `safety.py` 统一检查 sleep mode、在线权重传输与 `enable_eplb`（删去 V1 EPLB 附加分支） |
| 配置错误与异常 | 回退保护内捕获 | 同左 | `RForkConfigurationError` 中止启动；已收窄 `RFORK_FALLBACK_EXCEPTIONS` 四元组 | 同 `v0.30.0` 四元组（来源 29）；Engram 下构造/共享收尾及共享判定分裂改为不可回退中止 |
| 回退全局恢复 | 注销内存后 `del model`，不恢复进程级表 | 同左 | 恢复编译上下文、MoE 列表、EPLB 适配表、RoPE 与 Dynamo 钩子 | 移除已废弃 `VllmEplbAdaptor` 快照；新增昇腾三项 RoPE 缓存恢复与 Engram 宿主表释放 |

旧开发快照 `baa023ad` 仍是先问后搭（已合入后处理同步与基础状态恢复，默认加载失败带旧日志包装且注销失败仅警告；对照来源 19–21、30）。[C21] 完整对照见[总览的版本差异](rfork.md#版本差异)。

### 源码位置

以下路径相对 `vllm-ascend@8d6180e2` 的 `vllm_ascend/model_loader/rfork/`：

| 上文的哪一步 | 代码 |
|---|---|
| 1 选中加载器 | `rfork_loader.py#L641-L667`：`RForkModelLoader`，读 `RForkConfig` 并警告未知键 |
| 2 绕过检查 | `safety.py#L9-L21`：`mutable_weights_bypass_reason` |
| 3 建会话与快照 | `rfork_loader.py#L452-L492`、`#L674-L728`、`#L775-L781`：`_snapshot_process_global_model_state`、`_ensure_rfork_session`、`_get_target_registered_blocks` |
| 4–6 搭模型、状态恢复、宿主表、全共享、后处理 | `rfork_loader.py#L782-L832`：`initialize_model` → `_prepare_rfork_model_state` → `load_local_weights` → `can_reuse_shared_weights` → `process_weights_after_loading` + `synchronize` |
| 7–10 先登记后借、传输、后处理、发布 | `rfork_loader.py#L833-L877`、`transfer_backend.py#L208-L237`、`#L338-L348`：首次 `register_destination` 导入 `yr.datasystem` → `acquire_seed` → `transfer_from_seed` → 收尾、`eval()` 与布局摘要 → 发布与汇总 |
| 回退清理与重建 | `rfork_loader.py#L495-L560`、`#L878-L957`、`local_weights.py#L88-L97`：`prepare_for_fallback`、`_reset_process_global_model_state`、`release_local_weights`、`_load_with_default_loader` |
| 「没有可用 seed」与协调器 | `session.py#L144-L182`、`planner_client.py#L137-L205`、`rfork_loader.py#L85-L142` |

进程级全局状态恢复涵盖 `compilation_config.static_forward_context`、`static_all_moe_layers`、`_ROPE_DICT`、`vllm_ascend.ops.rotary_embedding` 的 `_cos_sin_cache`/`_cos_cache`/`_sin_cache` 与 Dynamo 字节码钩子；宿主侧 CPU 表由 `release_local_weights` 关闭，显存持有者由 `transfer_backend` 维护。

草稿全量共享时，经 `coordinator.reuse_shared_weights(can_reuse)` 核验（Engram 下跨卡不一致直接抛 `_RForkLoadAborted`）后切 `eval()` 返回并记 `source=shared_target`：跳过登记、借租约、后处理与草稿 seed 发布。

**待核：缺什么**

1. 生产环境 Planner 的借用名额、租约有效期与是否支持 `LEASE_TTL_SEC` 续期。上文的 1 个名额、60 秒是示例 Planner 默认值。
2. 先登记后借在真实集群上省下多少租约时间、未命中多付多少准备时间：要在现场用上面的耗时日志实测。
3. GLM 双机的走法是推演，没有合并运行提交；首次冷启动全部回退、默认 INFO 汇总行为需实跑核对。[D]
4. 草稿两份词表张量被登记钉住、KV 块变少，是按源码推出的结论，同样缺实测。[I]
