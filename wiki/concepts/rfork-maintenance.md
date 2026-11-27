---
id: rfork-maintenance
title: RFork 版本维护：上游演进脉络、历史补丁归档与升级隔离
type: feature
summary: >-
  RFork 已完成从早期工作分支到社区上游 vllm-ascend main（8d6180e2）的演进与合入。这页讲：如何核对当前运行代码与上游提交，
  早期七份历史补丁与衔接差异为何曾分叉、如今怎样对应社区 PR，升级时要回看哪几页并如何隔离旧 seed 池，以及哪些事只能到真机现场确认。
aliases:
  - RFork 版本
  - RFork patch7
  - RFork patch1-6
  - RFork 补丁维护
  - RFork 代码位置
  - '3284850'
  - 2db39b6
  - 7b1a690
  - RFork 升级隔离
  - RFork 策略名隔离
  - RFork 历史补丁
chapters: []
order: 110
sources:
  - >-
    vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/rfork_loader.py#L747-L957
  - 'vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/session.py#L289-L478'
  - 'vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/session.py#L588-L659'
  - 'vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/tensor_layout.py#L34-L42'
  - 'vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/safety.py#L9-L21'
  - >-
    raw:sha256-7ddf61a5cd0186fd58b6ced0f29398dc3675db2d1ded92cc39c2b9ed331ab916.md#L1-L293
  - 'vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/local_weights.py#L61-L97'
  - >-
    vllm-ascend@c09d3e20:vllm_ascend/model_loader/rfork/rfork_loader.py#L600-L710
  - 'vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/rfork_loader.py#L85-L404'
  - >-
    vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/rfork_loader.py#L729-L746
  - >-
    vllm-ascend@2c59ff10:vllm_ascend/model_loader/rfork/rfork_loader.py#L230-L295
  - >-
    vllm-ascend@2ed6cbba:vllm_ascend/model_loader/rfork/rfork_loader.py#L225-L290
verified:
  - main
evidence: C
relations:
  - to: rfork
    kind: builds-on
    note: 本章全部机制已对齐社区上游 main，更新升级时要保持整章与代码一起演进
  - to: rfork-identity
    kind: builds-on
    note: 配置指纹不含 RFork 代码提交号，升级时可在配置侧通过更换 model_deploy_strategy_name 隔离旧 seed 池
  - to: rfork-layout
    kind: builds-on
    note: 维护涉及权重采集、布局或量化方法的改动时，需依据布局页核对张量采集与运行时工作区排除规则
  - to: rfork-config
    kind: builds-on
    note: 升级核对涉及 13 项配置键、双槽端口与 Planner 协议开关变动时，须同步回归配置页
  - to: rfork-troubleshooting
    kind: builds-on
    note: 排错前先识别实际运行版本，旧报错不能直接套用后来版本的行为
  - to: npu-worker-lifecycle
    kind: builds-on
    note: 升级验证须覆盖加载器交回模型后的完整 Worker 启动、回退保护与资源清理闭环
  - to: netloader-guide
    kind: alternative-to
    note: 同为昇腾跨节点权重快载方案，RFork 侧重已就绪实例显存点对点借用，NetLoader 侧重网络广播分发
contradicts: []
updated: '2026-11-19'
rawSources: []
---

## 同事又发来一份补丁，现在跑的到底是哪版代码

升级或合入 RFork 新改动前，第一个问题就是：「现在运行的是哪一份完整代码？」是社区 `v0.30.0`、社区上游 `main`，还是历史上在外部独立维护的补丁链？

**版本维护的第一步，是先分清自己手里拿的是哪一类材料：目标环境真正在跑的上游提交、某份补丁所依赖的基底提交，还是早期独立归档的补丁原件。** RFork 本身是什么见[总览](rfork.md)。判断现行行为只认目标环境实际安装的社区上游完整源码（本章主基线为 `vllm-project/vllm-ascend` `main@8d6180e2`），并同步记录运行依赖（`vllm`、`torch_npu`、`CANN`、`yr.datasystem`）；早期独立工作分支的七份补丁仅作为历史背景归档，用来追溯某道保护当初为何引入，不再代表现行代码。

下图记录了早期独立工作分支上七份历史补丁的分叉关系（它们针对的问题已在上游后续重构中按社区方案落地，但原补丁文件的具体改动、两路分叉细节与当前上游 `8d6180e2` 源码是两套独立证据，不能直接画等号）：

```wiki-diagram
file: rfork-patch-history
```

各阶段合入的社区 PR 清单、仓库钉点位置与自动核验命令统一集中在文末[对照源码](#对照源码)。

## 七份补丁不是一条链

直觉上，前六份补丁依次打完，再打第七份，就该得到当时的工作版代码。实际不是这样。

看上图：补丁 1 到 3 是两路共有的，**从补丁 3 之后，历史分成了两路**。上面一路是原来的补丁 4、5、6；下面一路先有另外三次提交，再往后才是补丁 7。按这三次提交自己的说明，它们和补丁 4–6 主题相近，但实现和覆盖范围不同：重构传输和会话、适配 v0.26 的接口并在回退时放掉 MoE 的旧权重、回退之前摘掉编译留下的钩子。补丁 7 是对着下面这一路写的。

于是第七份补丁改到的一部分测试文件，在补丁 6 的终点上根本不存在；一个管张量布局的文件，前后文也对不上。图上标着「直接打不上」的那条虚线就是这个意思。

在补丁 6 终点的干净工作区上试打第七份补丁会直接报错。只有从两路终点之间单独导出一份**衔接差异**（图中从补丁 6 拐向补丁 7 基底的那条虚线），按「基线 → 补丁 1–6 → 衔接差异 → 补丁 7」重放，还原出的整棵代码树才与**历史独立工作版终点 `3284850b`** 逐字节一致。

这份衔接差异共跨 18 个文件（`+3080 / -185` 行）：大头是隔离单测与一份租约生命周期设计文档；落在 `vllm_ascend/model_loader/rfork/` 包内六个实现模块上的改动为 `+130 / -169` 行，外加示例 Planner `examples/rfork/rfork_planner.py` 的 `+1 / -2` 行。因此下面那一路三次提交带来的变化，既不能算在补丁 4–6 头上，也不能算在补丁 7 头上。

原始补丁没有被悄悄改写；衔接差异单独存放，并明确标成「从版本历史另外生成的材料」，不冒充用户给的补丁内容。

## 每份补丁管什么，读的时候边界在哪

每份补丁具体改了什么、社区各版本有没有合进去，只在[总览的版本对照](rfork.md#版本差异)里写一份。这里只讲**拿着补丁原件读的时候，能说明什么、不能据此断言什么**：

| 材料 | 原件管的事 | 读的时候的边界 |
|---|---|---|
| 第一份补丁 | 布局传输、NPU 同步与回退相关处理 | 不能据此断言已经覆盖后面所有清理问题 |
| 第二份补丁 | 保留登记过的张量的所有者 | 当前实现还额外保留了原始存储，应看最终代码 |
| 第三份补丁 | 投机解码的 draft 模型和主模型重复登记的问题 | 什么时候算共享、全部共享时怎么走，仍以最终代码为准 |
| 第四到第六份补丁 | 传输与会话层重构、v0.26 接口适配、清理与并发处理 | 走的是图上面那一路，和补丁 7 的底不同，不能把这里的实现细节平移到当前代码 |
| 衔接差异 | 两路终点之间的差：租约、回退、清理、张量安全和测试 | 单独记录，不算进「第七份补丁的内容」 |
| 第七份补丁本身 | 来源服务的 HTTP 端口可以按 rank 固定下来；采集时跳过本机的 top-k 下标缓冲区 | 不负责固定传输引擎的端口；跳过名单里只有这一个缓冲区，不是所有临时缓冲区 |

第七份补丁的端口怎么配见[配置](rfork-config.md#四类端口谁监听谁来连由什么决定)，那个缓冲区为什么不从来源搬见[布局](rfork-layout.md#本机的工作区不从-a-搬)。当前代码里另外一些行为——晚一点才去申请租约（见[启动](rfork-startup.md)）、先快后慢的后台归还租约（见[生命周期](rfork-lifecycle.md)）、回退时清理全局编译与 MoE 引用——都要看最终的加载器和会话代码；第七份补丁本身能直接对上的，只有端口和 top-k 采集这两处变化。

维护后台归还租约时要分清成功与停止重试：归还确认（`RELEASED`）先清租约再补办延期发布；暂态错误（`RETRYABLE`）先做默认 3 次快速调用（含首试），超次后转入至少 60 秒间隔慢速重试；只有收到永久拒绝（`REJECTED`）、后台归还线程启动失败或进程关停时，才会取消或阻止延期发布（模型推理照常继续）。

此外，历史独立分支当年为适配旧版 `v0.26` 缺少硬件档案接口曾引入过适配文件 `compat.py`；社区上游 `v0.30.0`（`c09d3e20`）与 `main`（`8d6180e2`）本身已具备原生 `vllm_ascend.device.hardware_profile` 模块，故不再保留 `compat.py`，而可变权重绕过守卫则独立收口在 `safety.py` 中。

## 代码放在哪：一份快照用来读，一份完整仓库用来改

项目里与 RFork 相关的代码位置分工如下：

- **社区上游完整克隆（`tools/repos/vllm-ascend/`）**：唯一现行代码来源，钉点 `main@8d6180e2` 与 `releases/v0.30.0@c09d3e20` 供源码核验与行号审计使用。
- **历史补丁归档（`rfork/`）**：保留早期七份原始补丁、衔接差异与历史工作版快照，仅用于追溯演进脉络，**不再作为现行实现基线**。

读历史快照时仍守住几条边界：看到有测试，不等于这一轮在 NPU 上跑过；示例 Planner 只证明示例协议，代替不了现场的生产 Planner；文档与代码冲突时以实际运行的上游源码为准。

## 新补丁来了：回看哪些页，上线时怎样和旧版隔开

按改动涉及的区域，至少回看这些页：

| 改到的区域 | 至少回看哪些页 |
|---|---|
| 配置、端口、网络端点 | [配置](rfork-config.md)、[排错](rfork-troubleshooting.md)、[总览里的架构图](rfork.md) |
| 身份、rank、draft 判断 | [身份](rfork-identity.md)、[排错](rfork-troubleshooting.md)里找不到来源的那部分 |
| 权重采集、布局、量化方法 | [布局](rfork-layout.md)、[传输](rfork-transfer.md#传完了只说明这些读都成功返回了)、[输出一致性验收](rfork-config.md#怎样验收这套配置真的有用) |
| 传输内存的登记、注销、收尾 | [传输](rfork-transfer.md)、[生命周期](rfork-lifecycle.md)、[排错](rfork-troubleshooting.md)里清理失败的那部分 |
| 会话、租约、Planner 协议 | [启动](rfork-startup.md)、[生命周期](rfork-lifecycle.md)、[配置](rfork-config.md)、[排错](rfork-troubleshooting.md)里 400/404 的那部分 |
| 回退、全局模型引用 | [启动](rfork-startup.md)、[传输](rfork-transfer.md)、[排错](rfork-troubleshooting.md)里 OOM 的那部分 |

升级到新的上游提交时，依次更新仓库钉点、核对行为差异、通过本地图表与正文校验，并同步复核 RFork 专题的 **9 篇概念页、1 篇来源核读页**（[官网核读页](../sources/rfork-official-guide.md)）及全部 RFork 2D 图的源码符号。

```wiki-diagram
file: rfork-fig-upgrade-isolation
```

改好的代码要上线时，最容易踩的坑是**代码升级未必会改变 `seed_key`**。配置指纹里有部署策略名、协议版本和模型权重的版本号，**却没有 RFork 代码本身的提交号**（见[身份](rfork-identity.md#部署指纹里写了什么)）。只要模型配置、张量结构摘要与协议版本等指纹输入未变，新旧代码仍会算出同一把钥匙，可能跨版本混借。

配置侧最直接的隔离手段是更换 `model_deploy_strategy_name`：它同时进入配置指纹与 `seed_key`，一改就会分成新池。切换前先核对 Planner 候选、旧登记与活跃传输，再安排实例与 Planner 协同切换；**绝不能拿清空 Planner 账本代替等待在读实例排空或底层显存清理确认。** 上线验收还须联动覆盖 [Worker 启动生命周期](npu-worker-lifecycle.md)的显存画像与图捕获闭环；若集群需要网络广播分发而非点对点借用，可对照 [NetLoader 指南](netloader-guide.md)。

## 哪些已经核过，哪些要到现场

本地能核的有：上游 `main@8d6180e2` 源码与 `v0.30.0@c09d3e20` 差异；知识页引用的文件、行号与图 `pins` 符号是否存在；页面格式和链接是否正确。**这些都证明不了真实 NPU 上已经把权重传完。**

这一轮未接入真实 NPU、CANN、YuanRong 及运行期环境，不声称执行过设备集成测试。上线复测前须先记录运行期软件栈与环境变量指纹（见 [CANN Runtime 与任务下发调优](ascend-runtime-and-tuning.md)），再在实机核实：显存 Ex 登记与清理、MTP/DSpark 归属恢复、Engram 宿主表加载、输出一致性、并发扩容及来源实例推理时延。

清理失败的现场验收还要检查旧权重是否继续受到保护。在 RFork 加载失败后准备回退的路径上，若 seed 服务或登记内存的清理结果仍不允许继续，加载器会抛错，保留使张量存储继续有效的引用，并拒绝在旧权重仍被固定时分配第二个模型。现场需要核对的不只是是否报错，还包括保活引用是否保留、第二个模型的分配是否被阻止。

## 常见误解

- **「RFork 专题仍是独立于社区的外部工作分支」**——当前全章已原子重锚至社区上游 `vllm-project/vllm-ascend` `main`（`8d6180e2`），早期工作分支的七份补丁只作为历史演进归档保留。
- **「补丁能合进去或升级成功就能直接上线」**——还要核行为、Planner 协议兼容、回退安全门和真实设备上的输出一致性。
- **「指纹里有版本号，RFork 一升级钥匙自然就变了」**——那个版本号是模型的，不是 RFork 代码提交号；要隔开新旧版本，得换部署策略名。
- **「早期补丁 7 的说明里没写的行为，就是补丁 1–6 带来的」**——历史分叉下的另外三次提交、衔接差异以及后续社区源码 PR（`#15935`、`#17366`、`#20111`、`#21333`、`#21707`）都带来了重要演进，不能只按旧补丁编号归因。
- **「当前版本修了某个问题，旧日志里一定也有这段保护」**——旧事故要回到当时实际运行的提交去看，不能拿后来的行为倒推。

## 对照源码

### 怎么开

- 本章全部 RFork 页面已原子重锚至 `vllm-project/vllm-ascend` 的 `main` 主基线（`8d6180e2`，钉点登记于 `wiki/seeds/vllm-ascend.yaml`，各页标 `verified: [main]`），历史独立分支钉点已归档至 `rfork/archived-seed.yaml`。
- 核验命令：`pnpm wiki:audit` 核实源码提交、路径、行号与图 `pins` 符号；`pnpm wiki:lint` 与 `pnpm check:content` 核实格式、锚点、链接与写作标准；`pnpm rfork:verify` 核实历史补丁与衔接归档完整性。
- 新旧版本切换可在配置侧使用独立的 `model_deploy_strategy_name` 隔离 seed 池。

### 会报什么错

历史归档记录（2026-09-21）：早期工作分支在 `7ddcfca9`（原 patch1–6 终点）上试打 patch7 会因缺少两份隔离单测文件及 `tensor_layout.py` 上下文分叉报错；导出 `7ddcfca9..09b8eeae` 衔接 diff（18 文件 `+3080/-185`，其中 `rfork/` 六模块 `+130/-169`、示例 Planner `+1/-2`）后重放，结果与历史独立实现终点 `3284850b` 的代码树（`62d2fd34...`）完全一致。[D]

### 开销和什么时候别开

- 配置指纹不包含 RFork 代码提交号，升级不能指望 `seed_key` 自动改变；切换时应更换 `model_deploy_strategy_name` 并先确认 Planner 候选、旧元数据与在读传输已排空，绝不用清空账本代替排空与底层清理确认。[I]
- `wiki:audit`、`wiki:lint` 都不证明实际 NPU 已完成权重传输。待现场核验：Ex 注册/清理契约、MTP/DSpark 共享与归属恢复、Engram 宿主表加载、输出一致性、并发扩容与 source 推理影响。

### 版本差异

| 阶段 / 版本 | 上游提交 / PR | 关键演进 |
|---|---|---|
| 早期独立工作分支（历史归档 `3284850b`） | 原 patch1–7 + 衔接 diff（已退役独立钉点） | 将 RFork 拆分为独立会话与校验模块，并引入分支适配垫片 `compat.py` 兼容旧版 `v0.26` 缺失的硬件档案接口 |
| `v0.23.0` (`2c59ff10`) | PR `#7392` 初期实现 | 旧 6 文件结构（来源 11），先借后搭，无流同步、无 storage 保活与草稿排除 |
| `v0.26.0rc` (`2ed6cbba`) | 社区 `v0.26` 过渡态 | 仍为旧 6 文件结构（来源 12），绕过检查仅覆盖旧 V1 EPLB 字段 |
| `v0.30.0` (`c09d3e20`) | 源码 PR `#12995`、`#15439`、`#15935` | 13 文件架构落地社区上游：直接接入原生 `vllm_ascend.device.hardware_profile`（无 `compat.py`），引入 `RForkSession`、`safety.py`、结构摘要、先登记后借、双槽端口、`get_rpc_port()` 与续租 |
| `main` (`8d6180e2`，当前主基线) | 源码 PR `#17366`、`#20111`、`#21333`、`#21707`；指南/翻译与工作流 PR `#20876` | 14 文件：新增 `local_weights.py`（Engram 宿主表）与 `_RForkLoadCoordinator`；MTP/DSpark 归属恢复；BFS 去重与 RoPE 缓存排除；13 项配置 + 未知键告警 + 可选 `LEASE_TTL_SEC` + 409 `draining`；统一细粒度 TP `size > 1` 并删除按 V1 EPLB 附加字段单独绕过的分支 |

完整四版本行为对照集中在[总览](rfork.md#版本差异)。

### 源码位置

以下路径相对社区上游 `vllm-ascend@8d6180e2` 的 `vllm_ascend/model_loader/rfork/`：

- 协调器、DeepSeek MTP/DSpark 状态恢复、原生硬件档案判定、主加载流程与回退安全门：`rfork_loader.py#L85-L404`、`#L729-L957`（来源 1、9、10）。[C1][C9]
- 会话后台归还（快慢重试、`REJECTED` 与线程启动失败停止）、延期发布与双槽端口：`session.py#L289-L478`、`#L588-L659`（来源 2、3）。[C2]
- 运行期张量排除名单（`topk_indices_buffer`、`_rope_derived_cos_cache`、`_rope_derived_sin_cache`）：`tensor_layout.py#L34-L42`（来源 4）。
- 可变权重统一绕过守卫：`safety.py#L9-L21`（来源 5）。[C5]
- Engram 宿主表本地加载与释放：`local_weights.py#L61-L97`（来源 7）。
- `v0.30.0` 对照：`vllm-ascend@c09d3e20:vllm_ascend/model_loader/rfork/rfork_loader.py#L600-L710`。[C8]

维护回归时须分别覆盖五项边界：后台归还 `RELEASED` 清租约并补办延期发布；`RETRYABLE` 跑完 3 次快速调用后转 ≥60s 慢试；`REJECTED` 立即停止并取消延期发布；归还线程启动抛 `RuntimeError` 时保留未结清租约且不发布 seed；以及回退前 `can_schedule_seed` 为假时保留 `storage owner` 并拒绝分配第二份模型。升级上游钉点时同步复核 RFork 全部 10 篇页面与 2D 图 `pins`。
