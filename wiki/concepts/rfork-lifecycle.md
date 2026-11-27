---
id: rfork-lifecycle
title: RFork 生命周期：传完权重、交出模型、当上 seed、接请求各是一步
type: feature
summary: >-
  B 的一个 Worker 借完权重后，传完、交出模型、还上租约当 seed、整个实例接请求是四个时刻。讲会话八个状态（含先登记的
  REGISTERED）、还租约快慢重试与 400/404 各说明什么、可选 LEASE_TTL_SEC 周期续租、发布 seed
  的已启动/延期/失败、回退清理与关停留下什么。
aliases:
  - RFork 生命周期
  - RForkSession
  - RForkLifecycleState
  - LeaseReleaseResult
  - RForkSeedServiceStartResult
  - RForkFallbackCleanupResult
  - can_schedule_seed
  - RFork 租约归还
  - RFork lease release outcome
  - RFork DEFERRED
  - RFork lease release rejected
  - RFork lease remains unresolved
  - RFork seed promotion
  - RFork put_seed
  - RFork TTL
  - RFork 续租
  - RFork 心跳
  - RFork 延期发布
  - LEASE_TTL_SEC
  - CLEANUP_REQUIRED
legacyAnchors:
  会话的七个状态每个只说明本机这一侧: 会话的八个状态每个只说明本机这一侧
  五个钟各管各的现在没有续租: 五个钟各管各的可选周期续租
  放到-glm-双机一次热启动是-32-个会话各走各的: 主模型与草稿怎样各自归还租约发布和发心跳
chapters: []
order: 80
sources:
  - 'vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/types.py#L14-L120'
  - 'vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/session.py#L115-L276'
  - 'vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/session.py#L289-L445'
  - 'vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/session.py#L490-L659'
  - 'vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/session.py#L660-L864'
  - >-
    vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/planner_client.py#L196-L287
  - >-
    vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/planner_client.py#L289-L391
  - 'vllm-ascend@8d6180e2:examples/rfork/rfork_planner.py#L40-L80'
  - 'vllm-ascend@8d6180e2:examples/rfork/rfork_planner.py#L135-L206'
  - 'vllm-ascend@8d6180e2:examples/rfork/rfork_planner.py#L207-L339'
  - 'vllm-ascend@8d6180e2:examples/rfork/rfork_planner.py#L475-L567'
  - >-
    vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/planner_client.py#L137-L195
  - 'vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/config.py#L11-L16'
  - >-
    vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/rfork_loader.py#L153-L204
  - >-
    vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/rfork_loader.py#L858-L957
  - 'vllm-ascend@8d6180e2:docs/source/user_guide/feature_guide/rfork.md#L275-L380'
  - >-
    vllm-ascend@2c59ff10:vllm_ascend/model_loader/rfork/rfork_worker.py#L102-L108
  - >-
    vllm-ascend@2c59ff10:vllm_ascend/model_loader/rfork/seed_protocol.py#L157-L187
  - >-
    vllm-ascend@baa023ad:vllm_ascend/model_loader/rfork/rfork_loader.py#L393-L405
  - 'vllm-ascend@8d6180e2:vllm_ascend/model_loader/rfork/session.py#L75-L114'
  - >-
    raw:sha256-cf79cda8c5def129ae408d6c21bc35fa1f20df5d244b4aa3485fb569d08ba6ed.md#L1-L1300
  - >-
    vllm-ascend@c09d3e20:vllm_ascend/model_loader/rfork/planner_client.py#L117-L245
  - 'vllm-ascend@c09d3e20:vllm_ascend/model_loader/rfork/session.py#L149-L188'
  - 'vllm-ascend@c09d3e20:vllm_ascend/model_loader/rfork/session.py#L261-L364'
  - 'vllm-ascend@c09d3e20:vllm_ascend/model_loader/rfork/types.py#L31-L44'
  - 'vllm-ascend@c09d3e20:vllm_ascend/model_loader/rfork/session.py#L560-L596'
  - >-
    vllm-ascend@2ed6cbba:vllm_ascend/model_loader/rfork/rfork_worker.py#L102-L108
  - >-
    vllm-ascend@2ed6cbba:vllm_ascend/model_loader/rfork/seed_protocol.py#L157-L187
verified:
  - main
evidence: C
relations:
  - to: rfork-transfer
    kind: builds-on
    note: 最后一次同步读成功后才进入 TRANSFERRED；会话结束不能只清掉 Python 状态，还要确认服务与传输内存的清理条件
  - to: rfork
    kind: builds-on
    note: 总览里借权重的八步走完以后，这页接着讲第 8 步之后各件事什么时候算数
  - to: rfork-startup
    kind: builds-on
    note: 回退怎么拆模型、从存储重读在启动页；这页只讲清理结果怎样决定能不能回退、回退后还能不能当 seed
  - to: npu-worker-lifecycle
    kind: builds-on
    note: 加载器交出模型只完成 Worker 启动的权重阶段，之后仍须经历显存画像、KV 切块与图捕获才对外服务
  - to: device-memory
    kind: builds-on
    note: 当 seed 期间或归还被拒后，已登记显存存储持续保活至进程关停，直接扣除后续 KV cache 可用预算
  - to: sleep-mode
    kind: conflicts-with
    note: sleep mode 卸载并重映射权重物理页会破坏 seed 登记地址稳定性，因此被安全守卫直接绕过
contradicts: []
updated: '2026-11-19'
---

## B 的权重传完了，它算「起来了」吗

RFork 让新实例 B 的每个 Worker 向已经在跑的实例 A 借权重：先从外部的 Planner 服务领一张**租约**（一次借用名额，附带一个借用编号），再按地址把 A 显存里的权重读过来，八个步骤见[总览](rfork.md#借一次权重b-的每个-worker-走哪几步)。读完以后，「起来了」至少要拆成四件事，它们在不同的时刻成立：

1. **权重传完**：这个 Worker 列出的读取全部成功返回。
2. **交出模型**：加载器把装好权重、切到推理模式的模型交回 vLLM。
3. **当上可借的 seed**：借来的租约归还确认后，B 拉起本地元数据服务，且向 Planner 的登记已被接受并进入可分配候选池。
4. **接请求**：B 的所有 Worker 都做完加载之后的准备，API 服务开始收 HTTP 请求。

**RFork 生命周期**说的就是一个 Worker 上这几件事的先后，以及中途失败、进程退出时怎样清理。替它记账的是**加载会话**（`RForkSession`）：每个 Worker 的主模型一份，投机解码草稿模型（draft）另一份。会话管着租约、已登记显存、本地 seed 服务以及续租、还租约、心跳等后台线程。当本机还没腾退刚才借来的名额时，「发布成新 seed」会先挂起等待名额归还确认——这就是下文常说的**延期**（`DEFERRED`）。

举个例子。B 的某个 Worker 读完权重，后台去 Planner 还租约，Planner 这次回了 503（服务暂时不可用）。启动不会停下来等：模型照样交出去，vLLM 按 [Worker 启动生命周期](npu-worker-lifecycle.md)接着量显存、切请求级键值缓存（[KV cache](kv-cache.md)）块、捕获图；「当 seed」先记成**延期**。30 秒后后台再还一次，Planner 回 200，这个 Worker 才起服务、去登记。这半分钟里，B 的启动一直在往前走，甚至整个实例已经开始接请求，但别人还借不到它。这里假定未开启休眠卸载（[sleep mode](sleep-mode.md) 会重映射物理页，被守卫直接绕过），且已登记的[设备显存](device-memory.md)存储会在未注销前持续保活。

```wiki-diagram
file: rfork-lifecycle
```

上图分两栏看。上栏是会话的**八状态可循环状态机**：`CLEANUP_REQUIRED` 并不只代表故障，正常登记、读权重、重登刷新和停服务都会经过它；只要显存注销成功就会回到 `INITIALIZED`（即便手里还留着待后台归还的旧租约）。下栏是传完（`TRANSFERRED`）后的**双并行生命线**：启动线程不等网络归还，直接交回模型；后台归还线程按 `RELEASED`、`RETRYABLE`（3 次快速调用后转 ≥60 秒慢试）或 `REJECTED` 决定何时补办发布。

## 为什么要拆开：还租约不能拖住启动，没还清又不能当 seed

「延期」来自两条规矩同时成立：

- **启动线程不等待后台归还。** 还租约是发往 Planner 的一次 HTTP 请求，Planner 忙或网络慢时要等、要重试。早期版本由启动线程自己同步去还，Planner 那边一卡，整个 Worker 的启动就跟着卡。现在传完以后把归还请求交给后台线程，启动线程不等待这次网络往返便接着做后处理、交模型；两条线程仍会共享会话锁、本机 CPU 与网络资源，只是解耦了启动推进与归还确认的先后。
- **借来的账没了结，不对外当来源。** 会话还拿着一张没还上的租约时，代码直接拒绝起 seed 服务；当前代码只认确认过的归还（Planner 回 200 或 404）。于是 Planner 账上的 B 要么还是一笔没了结的借用，要么已经是可借的来源，两样不会同时成立。

代价也有两个。第一，**当 seed 会晚，甚至当不上。** 还租约至少要等一次 HTTP 往返；遇到 503 这类暂态错误，默认先做 3 次快速阶段调用（首试立即发出，后两次各隔 30 秒），超次后转入至少 60 秒间隔的慢速重试，直到确认还上、被永久拒绝或进程关停。只有被永久拒绝（如 400）、后台归还线程启动失败或进程关停时，才会取消或阻止延期发布。第二，**「起来了」不能只看一个信号**，四件事要分别拿证据，见[四件事分开验收](#四件事分开验收)。

## 会话的八个状态：每个只说明本机这一侧

一个会话从建好开始，大体按下表从上往下走。每个状态只记本机这边的资源走到了哪一步，读的时候最容易多推一步：

| 状态 | 什么时候进来 | 不能据此推断 |
|---|---|---|
| 已建立（`INITIALIZED`） | 会话刚建好；或者已登记显存成功注销（此时仍可能留着待后台归还的旧租约） | 模型已经装好；手里一定没有未结清旧租约；Planner 上有可借来源 |
| 已登记（`REGISTERED`） | 目的显存登记完成并绑定结构摘要，等待向 Planner 申请租约 | 已经拿到租约或开始读取权重 |
| 已借到（`LEASED`） | 从 Planner 拿到租约（若有 `LEASE_TTL_SEC` 则已起续租线程） | 权重已经读到 |
| 待清理（`CLEANUP_REQUIRED`） | 开始登记、开始读权重、开始起/停服务或清理未干净时 | 一定出了没法恢复的故障——正常执行阶段也会经过这个状态 |
| 已传完（`TRANSFERRED`） | 取清单、核对与分批读权重全部成功，已安排后台归还 | 后处理已经做完；租约已经还上 |
| 就绪（`READY`） | 当 seed 要用的模型和显存登记都备好了 | 租约已经还上；Planner 已经能找到自己 |
| 服务中（`SERVING`） | 本地 seed HTTP 服务与心跳线程已启动（首次 `/add_seed` 遇暂态错误也会先进入 `SERVING` 待心跳补报） | Planner 已接受首次登记并放入可分配候选池；整个 API 服务已就绪 |
| 已收尾（`FINALIZED`） | 进程退出时服务已停且本地传输引擎成功 finalize（无 TTL 的未归还旧租约仍允许引擎进入 `FINALIZED`，但 `shutdown()` 返回 `False`） | 所有外借租约都已确认归还；同进程另一会话也已收尾 |

「就绪」「服务中」只说 RFork 自己「当 seed」这件事走到了哪，不是 vLLM 的就绪信号。另有三处细节：

- **进「就绪」前要不要重新登记显存，看走的是哪条接收分支。** 走「转好布局再搬」的模型（开了量化、权重 NZ 模式为 2 或硬件要求 NZ）在读前已备好最终缓冲区，直接进「就绪」。走 `checkpoint` 路径的模型在接收完之后才跑适用后处理（来源端未量化 MoE 可能早已转置，这里只承诺接收端读后才做剩余后处理），后处理可能替换底层存储，因此必须按最终张量重新登记一遍；回退从磁盘加载出的新模型同理。重登期间会话切 `CLEANUP_REQUIRED`，失败则注销并报「失败」，模型照常推理。详见[布局页](rfork-layout.md)。
- **心跳遇暂态错误会继续后台重试**，状态保持「服务中」；若 Planner 返回永久拒绝（`REJECTED`）或本机 seed 服务退出，心跳线程停止并切到「待清理」，再按开关尝试撤回登记。
- **单独停掉 seed 服务时状态切到 `CLEANUP_REQUIRED`（不会退回 `READY`）**；随后若显存注销也成功，则经 `_reset_transfer_locked` 回到 `INITIALIZED`，没停干净就留在 `CLEANUP_REQUIRED` 保住显存登记。

## 按时间走一遍：传完到当上 seed，中间几条线程各干各的

把开头那个例子配上示意数，按时间排开。传完的那一刻记作 0 秒：会话进入「已传完」，同时停止续租线程并起一条还租约线程；启动线程不等它，跑完后处理、切到推理模式，第 3 秒去发布 seed，发现租约还在手里，就把模型和发布参数存进会话、返回「延期」，然后把模型交出去。

```wiki-diagram
file: rfork-lifecycle-threads
```

还租约线程这边的时间线如下（示意秒数，现场以日志为准；启动线程第 `3` 秒就交出了模型，没等这 `36` 秒）：

| 时刻（示意） | 事件与算式 | 累计时刻 |
|---|---|---|
| 第 1 次还租约 | $0\text{ 秒}$ 发出，耗时 $2\text{ 秒}$ 收到 `503` | $2\text{ 秒}$ |
| 第 2 次还租约 | $2 + 30\text{ 秒}$ 快速重试间隔 | $32\text{ 秒}$ |
| 确认还上 | $32 + 2\text{ 秒}$ 往返，Planner 回 `200` | $34\text{ 秒}$ |
| 进入服务中 | $34 + 2\text{ 秒}$ 起服务并首次登记 | $36\text{ 秒}$ |
| 第一次心跳 | $36 + 30\text{ 秒}$ 心跳间隔 | $66\text{ 秒}$ |

注意两点：发布 seed 是在**还租约线程里**接着做的，不是启动线程回头去做；心跳线程起来后先等满一个间隔才报第一次平安，因为首次登记刚刚报过。

## 还租约：一个后台线程，三种结果

权重传成功后，会话先停掉续租线程，再为这张租约起一条后台归还线程，**一张租约同时只有一条**：线程还活着、或者这张租约已被永久拒绝，就不再起新的。线程每一轮这样做：

1. 拿会话锁，取出要还的租约，把次数加一；
2. **放开锁**，向 Planner 发一次归还请求；
3. 拿回锁，先确认会话里还是同一张租约，再按结果处理。

| Planner 的回应 | 客户端怎么认 | 接下来 |
|---|---|---|
| 200 或 404 | 已归还（`RELEASED`） | 清掉租约；有延期的发布，就接着做完 |
| 网络出错、408、429、5xx | 可以再试（`RETRYABLE`） | 前 3 次调用按配置间隔（默认 30 秒，首试立即发）快速重试，之后转入至少 60 秒间隔的慢速重试，直到确认还上、被拒或关停 |
| 400、其他状态、重定向；请求前的准备出错；线程里抛了异常 | 被拒（`REJECTED`） | 立即停，取消延期发布 |

快速重试调用次数（默认 3，含立即发出的首试，共 2 段快间隔）和快速重试间隔（默认 30 秒）都能在[配置页](rfork-config.md)里改；超过快速次数后，暂态失败自动降频到 `max(配置间隔, 60 秒)` 继续慢速重试。重定向不跟随，直接算被拒。

被拒（`REJECTED`）以后：租约留在「没了结」状态；延期的发布任务被取消；日志写明这张租约没了结、不会把自己登记为来源、模型加载和推理可以继续。**已经装好的权重不会重新加载，只要此后没有触发另一轮成功清理，已登记显存就会一直保活到进程退出收尾。**

还有三点容易漏：

- **不占锁的只有这一段网络请求。** 登记显存、读权重仍然是在会话锁里做的；登记来源、撤销登记这些动作也包含网络请求。不能推广成「任何时候都不会被堵住」。
- **同一个会话再去借时，先看旧账。** 同一套加载配置再走一次 RFork 加载会复用会话。如果上一张租约的归还线程还活着、上一张租约已因永久拒绝或线程启动失败而停止重试，或者手里还留着没还的旧租约（这时会先补起一条还租约线程），会话这次直接不借。请求根本没发到 Planner，日志看上去和「没有可用来源」一样，见[启动页](rfork-startup.md)。
- **日志里的「被拒」字样要结合级别和下一行看。** 只要 HTTP 状态码不是 200 或 404，客户端都会打一条 `lease release rejected`：但可重试状态码（408、429、5xx）只在 `DEBUG` 级别打印，非可重试状态码（如 400）才打 `WARNING`；最终算哪一类以会话的 `lease release outcome` 日志为准，原文见[会报什么错](#会报什么错)。

## 400 和 404 各说明了什么

B 和 Planner 之间一共有**五种** HTTP 请求，参数都放在请求头里，不在 JSON 正文里。同样一个状态码在不同路由里含义不同：

| 请求在做什么 | 客户端怎么认 |
|---|---|
| 找一个可借的来源（`GET /get_seed`） | 200 且响应头带齐来源地址、端口、借用编号、rank（外加可选合法 `LEASE_TTL_SEC`）才算借到；404 是无可用来源 |
| 周期续租（`POST /renew_seed_lease`） | 仅当借用返回有限正数 `LEASE_TTL_SEC` 时调用；200 为续租成功 |
| 归还借来的租约（`POST /put_seed`） | 200 和 404 都当作已收回；这个请求不会把本机加进来源池 |
| 登记自己为来源与心跳（`POST /add_seed`） | 200 接受；408/429/5xx 或网络异常记为暂态可重试，其余记为被拒 |
| 撤销自己的来源登记（`POST /remove_seed`） | 200 算已撤回；404 **仅在撤回支持已确认**时算已不存在（未确认时记 `UNCONFIRMED`）；409 表示仍有活跃租约（进入排空态 `draining`，不再接新借用），最多快速试 3 次且可耗尽 |

找来源时，Planner 就算回了 200，该放在响应头里的字段如果只写在了 JSON 正文里，客户端也会因为信息不全而放弃。登记来源时客户端每次都带一个固定的「当前借用人数 0」，示例 Planner 收下也不拿它算名额，所以它**不能**证明这个来源此刻没人在读。

**404：只能算「按约定当作还了」。** 仓库自带的示例 Planner 在处理归还时，先把已经过期的租约清掉，再查这次的借用编号：查不到、或者来源身份对不上，都回 404。所以客户端接受 404，只说明这次归还按当前约定算完成，**不能证明传输期间租约一直有效**。上游设计文档专门提过：这会把「租约早就过期、名额已经放回去」藏起来，启动照样显示成功。

**400：本身不能证明租约过期。** 理由来自三处：

1. 示例 Planner 里，过期的租约走的是上面那条 404；400 只在请求头缺字段、或者端口和 rank 取值不合法时出现。
2. 现场用的是另一个 Planner。设计文档记录过一次现场：权重传完以后，还租约收到 400，但当时的日志没有留下响应体；另外拿一个编造的借用编号去试，得到的回复是「找不到这个编号」。这只说明那个 Planner 怎样回应不存在的编号，说明不了真实那次失败的原因。
3. 就算现场的 400 意思是「编号找不到」，找不到也不只过期一种来源，身份对不上、请求落到另一份内存状态、Planner 重启过都会造成同样的结果。

所以看到 400，要拿实际响应体、这张租约的日志编号、从借到起算的持有时长，和 Planner 那边的记录一起对，排查顺序见[排错页](rfork-troubleshooting.md)。当前实现没有把所有 400 都当成「已经还过了」，这是有意的：把它改判成功，会把真实的账目问题藏起来。

## 五个钟各管各的，可选周期续租

**TTL**（Time To Live，有效期）指一条记录从起算到被自动作废的时长。RFork 里同时走着好几个钟，谁也不替谁计时：

| 钟 | 谁在计 | 默认值 | 管什么 |
|---|---|---|---|
| 心跳间隔 | 来源这边的客户端 | 30 秒 | 上一次心跳请求结束后再等这么久，不是固定频率的定时器 |
| 心跳 TTL | 示例 Planner | 60 秒 | 来源太久没报平安，就转入排空态（`draining`）停止分配新租约 |
| 租约 TTL | 示例 Planner | 60 秒 | 从发出租约（或最近续租）起算，到点把名额收回 |
| 单次请求超时 | RFork 客户端 | 10 秒 | 一次 HTTP 的连接、读取各等多久，不是整件事的截止时间 |
| seed 服务健康检查 | RFork 客户端 | 5 秒 | 起 seed 服务时等它应答的时间 |

客户端这三个数能在配置里改；两个 TTL 是示例 Planner 自己的，客户端改不动。心跳只刷新「这个来源最近一次报平安的时间」，**不碰借用方租约的起算时间**——来源的心跳正常，不等于借来的租约不会过期。

**当前 `main` 主基线支持可选续租与慢速归还重试。** 当 `GET /get_seed` 返回有限正数 `LEASE_TTL_SEC` 时，会话拉起 `RForkLeaseRenewal` 后台线程：每次先等 `clamp(TTL / 3, 0.1, 30.0)` 秒（如 TTL = 60 秒时等 20 秒）再发一次 `POST /renew_seed_lease`，**上一次请求返回后才开始算下一段等待**。传输结束或关停时只置停止事件，不阻塞等待或取消已在途的续租请求。旧 Planner 不返回 `LEASE_TTL_SEC` 时则不启续租，改为在关停时做一次有界尾次归还。

后台归还遇暂态失败（网络异常、408、429、5xx）时，先做 3 次快速调用（后两次各隔默认 30 秒），超次后降频到至少 60 秒间隔慢速重试，直到 `RELEASED`、`REJECTED` 或进程关停；只有 `REJECTED` 或归还线程启动失败才会取消延期发布。撤回来源（`POST /remove_seed`）默认关闭，由 `rfork_seed_removal_supported`（`false` / `true` / `null` 自动探测）控制；示例 Planner 在仍有活跃租约时回 409（`draining`），不直接删掉在用租约。

## 发布 seed：已启动、延期、失败

模型交出之前，加载器会请会话「发布 seed」。会话按下面的顺序检查，结果只有三种：

1. 进程已经在关停 → **失败**。
2. 已经在「服务中」→ **已启动**（重复调用不出错）。
3. 手里有租约，而且它已因永久拒绝或归还线程启动失败而停止重试 → **失败**。
4. 状态不在「已建立、已借到、已传完、就绪」之内，比如还停在「待清理」→ **失败**。
5. 还没到「就绪」：按需要重新登记显存（见上面[八个状态](#会话的八个状态每个只说明本机这一侧)的第一条细节），成功就进「就绪」，失败就注销、报**失败**。
6. 租约还在手里 → 存下模型和发布参数，确认还租约线程成功跑起来（若线程启动失败则清掉延期并报**失败**），报**延期**。
7. 都不是 → 真正去发布：算端口、起本地 seed HTTP 服务、向 Planner 发首次 `/add_seed`、起心跳线程，进入 `SERVING` 并报**已启动**（注意首次 `/add_seed` 若遇暂态 `RETRYABLE`，代码也会进入 `SERVING` 交由心跳补报，因此返回 `STARTED` 并不等同于首次登记已被 Planner 接受）；永久拒绝或本地服务异常则报**失败**。

只有 `STARTED` 转布尔值为真。拿到 `DEFERRED` 时，会话只在 `DEBUG` 级别记一条「发布延后、模型照常可用」，加载器识别 `DEFERRED` 后直接放行，**不会**额外打印发布失败警告；只有真正返回 `FAILED` 时加载器才打 `WARNING`（抛异常时打带堆栈的 `ERROR`）。三种结果都照样把模型交回推理。

第 7 步失败时（比如端口绑不上、Planner 不收首次登记），会话先停服务、撤登记；停干净了，就把这次的显存登记也注销掉；停不干净就留在「待清理」，显存继续登记着。端口怎么算、什么时候会撞见[配置页](rfork-config.md#四类端口谁监听谁来连由什么决定)。

延期的发布在租约确认还上以后，由还租约线程原地接着做，过程同第 7 步；失败或抛异常只记警告，模型照样推理。延期期间，模型和已登记的显存都仍由这个会话拿着。「延期」承诺的是**还上了就接着发布**：遇暂态错误超过快速次数后会降频到至少 60 秒间隔的慢速重试，**不会**因快速次数用完而放弃；只有归还被永久拒绝（`REJECTED`）、归还线程无法启动或进程开始关停时，延期任务才会被取消。

## 中途失败：清理结果决定能不能回退、回退后能不能当 seed

传输中任何一步失败，或者根本没借到，加载器都先请会话「为回退做准备」，拿回一份**清理结果**，里面有三项：

| 项 | 成立的意思 |
|---|---|
| 服务停了 | seed 服务和心跳都停下，Planner 上的登记已撤掉 |
| 租约还了 | 手里没有没还的租约 |
| 显存注销了 | 这次登记给传输引擎的显存都注销了 |

三项都成立才算「全部干净」。但「能不能继续回退」只看**服务**和**显存**两项：租约是在后台还的，准备回退时如果还没还上，会话只确保还租约线程在跑，不要求此刻已经还上。加载器最多做两轮准备；两轮之后服务或显存仍没清干净，就直接报错、拒绝回退，因为旧权重还被登记钉在显存里，再分配一份模型就是两份权重同时占卡。回退还要清哪些全局登记、怎样从存储重读，见[启动页](rfork-startup.md#借不到或读失败先拆干净再从磁盘重来)。

回退加载成功后，若会话存在、第 4 步模型状态准备原本成功且清理通过了安全门，同一个会话会尝试发布为新 seed（日志把来源记为 `fallback` 或 `local`）。此时由于 `prepare_for_fallback` 已完成显存注销，会话处于 `INITIALIZED`（即便手里还留着待后台归还的旧租约），先按磁盘读出的新模型重新登记显存进 `READY`，再看手里的租约：

- **没借到就回退的**：手里本来就没有租约，直接发布，成功就是「已启动」。没有任何来源时，第一个实例走的就是这条。
- **借到了、读到一半失败的**：那张租约在准备回退时交给了后台去还。从存储重读要花一段时间，读完时归还已经确认，就直接发布；还没确认就「延期」，等后台确认后再发布；归还被拒，这次就当不上 seed。

会话未建起或模型状态准备失败时，回退加载完也不会去发布。

## 关停：进程退出时才收尾，返回「没清完」就是没清完

会话建好时把收尾函数注册到了进程退出钩子（`atexit`）上，退出时按四步收尾：

1. **发停止信号并取消延期。** 置位归还与续租停止事件，不再发起新重试，也不阻塞等待已在途的请求，同时取消挂起的延期发布。
2. **对无 TTL 旧租约做一次尾次归还。** 若手里持有无 `LEASE_TTL_SEC` 的旧式租约且此刻无在途归还请求，先发一次有界归还尝试。
3. **停心跳、撤登记并关本地 HTTP 服务。** 先 `join` 等待心跳线程退出；再按配置调 `/remove_seed`（至多快速试 3 次，间隔 0.1 秒、0.2 秒）并关闭本机 seed 服务。默认 `rfork_seed_removal_supported=false`（不支持撤回）在最终进程退出时属预期情况：只要心跳已停且本地 HTTP 服务顺利关闭，本步即算通过（非最终退出时遇到 `UNSUPPORTED` 或未确认 404 也会先关掉元数据 HTTP 服务停止接新单，但保留显存登记；只有 `RETRYABLE`/`DRAINING`/`REJECTED` 才会继续留着本地 HTTP 服务等下次重试）。
4. **按条件关闭传输引擎。** 当第 3 步通过、且「手里已无租约」或「仅剩无 TTL 旧式未还租约」时，调 `finalize_transfer_engine()` 进入 `FINALIZED`；但无 TTL 租约未还清时，`shutdown()` 仍诚实返回 `False`。

在停服务阶段（进程退出关停与回退停服务共用同一公式），心跳线程也许正卡在一次 `/add_seed` 请求上，而单次超时对连接和读取各计一次，因此 `join` 等待上限取「健康检查时间」与「2 × 单次请求超时 + 1 秒余量」中的较大值。代入默认参数（单次超时 `10` 秒、停跳余量 `1` 秒、健康检查下限 `5` 秒）：

$$\text{join 等待上限} = \max(5,\ 2 \times 10 + 1) = \max(5,\ 21) = 21\text{ 秒}$$

该 `21` 秒只是 `heartbeat.join` 的等待上限，会随 `rfork_request_timeout_sec` 或 `rfork_seed_timeout_sec` 变化；超时仍未退出则判定服务未停净，保留已登记显存。

`shutdown()` 返回 `False` 时，留下的资源各有分工：心跳未停或撤回遇到 `RETRYABLE`/`DRAINING`/`REJECTED` 时保留本地服务与显存登记；带 TTL 的租约未结清时保留传输引擎状态（在途请求仍可能确认，否则交由 Planner 过期回收）；无 TTL 旧租约未结清时虽允许本地引擎 finalize，但仍打警告提示需外部回收；引擎 finalize 自身未完成则同样保留引擎状态。**返回 `False` 绝不能当成「清理已完成」。**

还有两处容易看反：

- 会话里记的租约，是**本机向别的来源借来的那一份**，不是「别人正在向我借」的租约。它为空，只说明本机没有没还的外借。撤销来源登记只挡住以后的发现；关掉提供清单的 HTTP 服务，也不会取消远端已经拿到地址、正在进行的读取。能不能安全退出，要看传输引擎的清理约定，以及现场有没有先把正在读的借用方排空，不能单凭本机状态推出「远端都读完了」。
- 示例 Planner 把来源和租约都放在单个进程的内存里。多副本之间共不共享、重启以后怎么恢复、怎样可靠地保护正在读的借用方，是现场 Planner 自己要负责的事，不能拿这个 Python 示例当现场服务的约定。

## 四件事分开验收

[总览](rfork.md#成功至少有四种不能压成一个开关)列了几种「成功」各自证明什么。落到验收上，按下面的顺序一件一件拿证据，而且**每个会话都要有**：一个 Worker 有主模型、草稿两个会话，各自一套。

| 要验收的事 | 拿什么证据 | 拿到了也还没证明 |
|---|---|---|
| 传输：权重都读到了 | `RFork weight transfer completed` 的块数、批数、GiB、吞吐，外加 `RFork transfer stages` 分段耗时 | 读后处理、`eval()` 与发布已经做完 |
| 加载：模型从这条路交出 | 最终加载汇总打印 `source=transfer`（注意 `registration and transfer took` 早于读后处理与 `eval()`），且无回退警告 | 输出结果和默认加载完全一致 |
| 发布 seed：能被借了 | 本地打 `RFork seed service started`（`DEBUG`），**无** `advertisement is pending` 警告，且 Planner 侧已将其记入可分配候选池 | 之后每次心跳都成功；下一个实例一定配得上 |
| 可服务：能接请求了 | API 服务的健康检查正常，一条真实请求能出结果 | 每个 Worker 都当上了可借的 seed |

前两件说的是「权重从哪来」，后两件分属「能不能被借」和「能不能用」，任何一件都推不出另一件。输出是否和默认加载一致，要用同一个模型、同样的输入和采样设置去比，见[传输页](rfork-transfer.md)。

## 主模型与草稿怎样各自归还租约、发布和发心跳

以下按历史 GLM 16 卡拓扑与 `8d6180e2` 的 RFork 规则联合推演，实际清单与可用性以合并部署记录为准。上游虽已合入 `glm5next` 模型实现，但 `Glm5NextMTP` 尚未接入自动 checkpoint 归属恢复；部署前提与受益条件见[部署前提](glm-5-3-flash-two-node.md#部署前提)和[总览](rfork.md#这套部署现在能不能受益)。各会话的发布状态、心跳频率与保活显存均以走到对应阶段为前提。

该拓扑为一个实例跨两台机器、16 张卡，TP8、DP2、EP16、W8A8。再起一个同构实例 B 向已有来源借时，每张卡的主模型和 MTP 草稿模型各有一个会话，一共 32 个会话、32 张租约，谁向谁借见[总览](rfork.md#谁向谁借16-个-worker-各借各的主模型和草稿模型各一套)。生命周期也是 32 份独立状态：各有一条还租约线程，各自决定要不要延期，当上 seed 以后各起一个 seed 服务、各有一条心跳线程。

仅当 32 个会话全部完成发布进入 `SERVING`、且采用默认 `30` 秒心跳间隔时，Planner 收到心跳请求的条件频率上界为：

$$\text{seed 服务个数} = 16\text{ 张卡} \times 2\text{（主模型、草稿）} = 32\text{ 个}, \qquad \text{折合频率上界} = \frac{32}{30\text{ 秒}} \approx 1.07\text{ 次/秒}$$

因为每次心跳请求结束后才开始等下一个 `30` 秒间隔，且延期或发布失败的会话不会发心跳，实际频率低于 $1.07\text{ 次/秒}$。

固定了 seed 端口基数时，当前主线按双槽公式 `base + 2 × global_rank + slot`（主模型槽 0、草稿槽 1）算端口，同卡主草不再撞号；遇 `EADDRINUSE` 占用也会自动退回动态端口，见[配置页](rfork-config.md#固定端口基数怎样按主草分槽)。

**同一张卡上，草稿会话在主模型交出之后才开始。** RFork 的登记、传输、发布都在加载模型的那一次调用里做完，草稿模型要等主模型那次调用返回以后才开始加载。所以主模型的还租约线程在后台跑的同时，草稿会话正在借自己的那份（每卡约 844 MiB，主模型约 20.09 GiB，字节账见[总览](rfork.md#每张卡读多少读的字节和常驻的权重是两本账)）。两份都交出以后，这张卡才继续做显存探测、切 KV cache 块与图捕获（运行时流初始化与图捕获就绪边界见 [CANN Runtime 与任务下发调优](ascend-runtime-and-tuning.md)）；API 服务要等两个 DP 组、两台机器的 16 张卡都做完这些才开始接请求。

**登记的显存在当 seed 期间一直钉着。** 归还被永久拒绝且后续未再触发成功清理的会话也一样，已登记显存会一直保活到进程退出。保活列表锁住的是被登记张量的[设备显存](device-memory.md)底层存储（设备与主机内存分账见[主机内存、大页与 IPC 稳态](host-memory-and-hugepages.md)）：正在使用的模型权重本身不额外多占，多占的是草稿换用主模型同名权重后放不掉的那两份自建词表存储（合计约 `302.5 MiB`），约少 38 个 KV 块的条件推演见[总览](rfork.md#这套部署现在能不能受益)。

**现在只有一个实例。** 如果给它开了 RFork，第一次冷启动时 Planner 上没有来源，32 个会话都走回退，从存储读完以后手里没有租约，直接发布，这个实例就成了以后扩副本的来源。从交出模型到 API 可服务、从借到到当上 seed 各要多久，目前没有实机记录，要收集的日志列在页末。

## 常见误解

- **「日志说 seed 服务已启动，这个实例就能接请求或已被登记。」** `seed service started` 只代表本地 HTTP 服务已监听（首次上报暂态失败时也会打出）；能否被借还需核对 Planner 登记状态，能否接请求则要等全部 Worker 完成后续引擎初始化。
- **「延期就是模型不可用。」** 延期的是「当 seed」，模型照样交出、照样推理。
- **「心跳正常，租约就不会过期。」** 报平安和借用各自计时，心跳不碰租约的起算时间；需要续期时应由 Planner 返回 `LEASE_TTL_SEC` 并配合 `/renew_seed_lease`。
- **「收到 404 说明按时还上了。」** 租约可能早就被回收了；这个回应不能倒回去证明传输期间一直有效。
- **「收到 400 说明租约过期了。」** 示例 Planner 里过期回的是 404；现场 Planner 的 400 对应什么，要看响应体和服务端记录。
- **「还租约被拒，显存就释放了。」** 被拒只取消发布；若此后未再触发成功清理，已登记显存会一直保活到进程退出。
- **「还租约报错以后日志不动了，是还租约把进程锁死了。」** 还租约的网络请求不占会话锁。要分别看还租约线程的结果、主模型加载结束没有、是不是正在加载草稿、其他 rank 是否还卡在初始化、API 服务起来没有，单凭一个 HTTP 状态码推不出锁死，见[排错页](rfork-troubleshooting.md#卡住了必须拿到每个线程每个-rank-的实际位置)。
- **「关停不等还租约，所以马上就退干净了。」** 它还有别的清理动作；确认不了安全时，会故意留着资源。

## 对照源码

### 怎么开

本页的机制没有单独的开关，用 `--load-format rfork` 走 RFork 加载器就生效。和生命周期有关的客户端设置写在 `--model-loader-extra-config` 里，写法见[配置页](rfork-config.md)：

| 键 | 默认 | 管什么 |
|---|---|---|
| `rfork_lease_release_max_attempts` | 3 | 快速阶段还租约次数，含第一次（超次后暂态失败转 ≥60 秒慢试） |
| `rfork_lease_release_retry_interval_sec` | 30 秒 | 快速阶段「可以再试」之后隔多久再还 |
| `rfork_heartbeat_interval_sec` | 30 秒 | 心跳间隔，上一次请求结束后起算 |
| `rfork_request_timeout_sec` | 10 秒 | 单次 HTTP 的连接、读取超时 |
| `rfork_seed_timeout_sec` | 5 秒 | seed 服务健康检查；也是关停时等心跳线程的下限 |
| `rfork_seed_removal_supported` | `false` | 控制是否调 `/remove_seed`（`false` 跳过、`true` 确认、`null` 自动探测） |

默认值见 `config.py`。[C13] 两个 TTL 属于 Planner：示例 Planner 用 `--lease-ttl-sec`（环境变量 `RFORK_MOCK_LEASE_TTL_SEC`）和 `--heartbeat-ttl-sec`（`RFORK_MOCK_HEARTBEAT_TTL_SEC`）设，默认都是 60 秒；客户端设置改不了它们。[C8]

### 会报什么错

状态和结果的类型都定义在 `types.py`：[C1]

| 本页叫法 | 源码 |
|---|---|
| 八个状态 | `RForkLifecycleState`：`INITIALIZED` 已建立、`REGISTERED` 已登记、`LEASED` 已借到、`TRANSFERRED` 已传完、`READY` 就绪、`CLEANUP_REQUIRED` 待清理、`SERVING` 服务中、`FINALIZED` 已收尾 |
| 还租约结果 | `LeaseReleaseResult`：`RELEASED` 已归还、`RETRYABLE` 可以再试、`REJECTED` 被拒 |
| 撤回与上报结果 | `SeedRemovalResult`（`REMOVED`/`ABSENT`/`DRAINING`/`UNSUPPORTED`/`UNCONFIRMED`/`RETRYABLE`/`REJECTED`）；`SeedReportStatus`（`ACCEPTED`/`RETRYABLE`/`REJECTED`） |
| 发布 seed 结果 | `RForkSeedServiceStartResult`：`STARTED`、`DEFERRED`、`FAILED`；只有 `STARTED` 转成布尔值为真 |
| 回退前清理结果 | `RForkFallbackCleanupResult`：`service_stopped`、`lease_released`、`memory_reset` 三项全真才为真；`can_schedule_seed` 只看 `service_stopped` 和 `memory_reset` |

日志原文，按出现先后：

- 借到（`DEBUG`）：`RFork lease acquired: lease=%s global_rank=%s request_elapsed=%.3fs`
- 三段耗时（`DEBUG`）：`RFork transfer stages`（含 `registration`/`metadata`/`read`）；加载器另打 `model registration and transfer took`（早于读后处理与 `eval()`），最终交回看加载汇总 `source=transfer`。
- 延期（`DEBUG`）：`RFork seed promotion is deferred until the source seed lease is released; ...`（加载器收到 `DEFERRED` 不再另打发布失败警告）。
- 非 200/404 的归还回应：`RFork planner lease release rejected: lease=%s status=%s response=%r`（截断至 256 字符、编号脱敏为 `<lease-id>`）；408/429/5xx 打 `DEBUG`，其余状态码打 `WARNING`。
- 每轮结果（`DEBUG`）：`RFork lease release outcome: lease=%s attempt=%d/%d result=%s held_elapsed=%.3fs`；慢试期间按频次打 `lease release is temporarily unavailable`，恢复后打 `lease release recovered`。
- 永久拒绝停止（`WARNING`）：`RFork lease release stopped: lease=%s attempts=%d; lease remains unresolved, worker will not advertise a seed. ...`
- 归还线程异常或启动失败（`ERROR`）：`RFork background lease release raised; retaining unresolved lease.`（按 `REJECTED` 处理），或 `RFork could not start lease release worker; retaining unresolved lease.`。
- 本地 seed 启动（`DEBUG`）：`RFork seed service started for global_rank=%s, port=%s`；若首次上报为 `RETRYABLE`，紧接 `WARNING` `planner advertisement is pending ... background heartbeats will retry.`。
- 发布失败（`WARNING`）：会话打 `RFork seed service startup failed`，加载器打 `model loaded from %s is ready, but seed service startup failed; inference can continue.`（抛异常时打 `seed service startup raised`）。
- 延期发布失败（`WARNING`）：`RFork deferred seed promotion failed after the source lease was released; ...`
- 心跳失败与停跳：暂态失败打 `WARNING` `seed heartbeat is temporarily unavailable`；永久拒绝或服务退出打 `ERROR` `RFork seed heartbeat stopped after ...; inference can continue.`。
- 撤销登记重试：`RFork planner seed removal attempt %d/%d returned status=%s`
- 关停留资源（`WARNING`）：服务未停净打 `shutdown retained registered memory`，带 TTL 租约未结清或引擎 finalize 失败打 `shutdown retained TransferEngine state`，无 TTL 旧租约未结清但引擎已 finalize 打 `finalized the receiver backend but its legacy planner allocation remains unreleased`。
- 回退中止：`RuntimeError: RFork fallback aborted because seed service or registered memory cleanup failed; tensor owners remain retained. …`

这些日志分别在 `session.py`[C2][C3][C4][C5]、`planner_client.py`[C6] 和 `rfork_loader.py`[C15] 里。

五种 Planner 请求，字段都在 HTTP 请求头：[C7][C12]

| 调用 | 主要请求头 | 客户端怎么认 |
|---|---|---|
| GET `/get_seed` | `SEED_KEY` | 200 的响应头必须有 `SEED_IP`、`SEED_PORT`、`USER_ID`、`SEED_RANK`，可选 `LEASE_TTL_SEC`；404 是没有来源 |
| POST `/renew_seed_lease` | `SEED_IP`、`SEED_PORT`、`SEED_RANK`、`USER_ID` | 仅当 `get_seed` 返回有效 `LEASE_TTL_SEC` 时周期调用；200 为续租成功 |
| POST `/put_seed` | `SEED_IP`、`SEED_PORT`、`SEED_RANK`、`USER_ID` | 200/404 已归还；网络异常、408、429、5xx 可重试（先快后慢）；其余被拒；不跟随重定向 |
| POST `/add_seed` | 自己的 KEY、IP、PORT、TP RANK，`SEED_REFCNT: 0` | 200 接受；408/429/5xx 或网络异常为 `RETRYABLE`（后台重试）；其余 `REJECTED` |
| POST `/remove_seed` | `SEED_KEY`、`SEED_IP`、`SEED_PORT`、`SEED_RANK` | 受 `rfork_seed_removal_supported` 控制；200 与「已确认支持撤回前提下的 404」算撤回，未确认 404 记 `UNCONFIRMED`，409 为 `DRAINING`，405/501 为不支持，至多快速试 3 次 |

示例 Planner 的 `put_seed` 先清过期租约，查不到或来源身份不符就回 404 `lease not found`；请求头解析失败才回 400。[C10] 日志里的 `lease=` 是 `USER_ID` 做 SHA256 后的前 12 位。

### 开销和什么时候别开

- 可选续租与心跳分离：心跳走 `/add_seed` 只刷新 `last_heartbeat_ts`；当返回 `LEASE_TTL_SEC` 时，`RForkLeaseRenewal` 线程每次请求结束后再等 `clamp(TTL / 3, 0.1, 30.0)` 秒调 `/renew_seed_lease`，停止时只置事件不阻塞在途请求。[C9][S16]
- 现场 Planner 若不支持 `LEASE_TTL_SEC` 续期，且租约 TTL 短于「取清单 + 读取 + 还租约」总时长，租约**可能在归还前过期**并引发多读者争抢，应先调大 Planner 的 TTL 或升级支持续期。[D]
- 归还被 `REJECTED` 后且此后未再触发成功清理的会话，已登记显存一直保活到进程退出收尾。[D]
- 示例 Planner 把来源、租约放在单进程的内存字典里，多副本共享、重启恢复与生产级排空保护要由现场 Planner 自己负责。[I]

### 版本差异

| 维度 | `v0.23.0` (`2c59ff10`) | `v0.26.0rc` (`2ed6cbba`) | `v0.30.0` (`c09d3e20`) | `main` (`8d6180e2`) |
|---|---|---|---|---|
| 生命周期与状态机 | 无独立 `RForkSession`；传完同步调 1 次 `/put_seed`，无重试与延期 | 同左（来源 27、28） | 8 状态（含 `REGISTERED`）；后台 3 次快调 + ≥60s 慢试，支持 `DEFERRED`、`SeedReportStatus` 与首次 `RETRYABLE` 进 `SERVING`（来源 25、26） | 同 `v0.30.0`，细化 `SeedRemovalResult` 与无 TTL 旧租约关停尾次归还/允许本地引擎 finalize |
| 租约续期 | 无续期 | 无续期 | 强制要求 `get_seed` 返回有限正数 `LEASE_TTL_SEC` 并周期调用 `/renew_seed_lease` | `LEASE_TTL_SEC` 改为可选兼容旧 Planner；有 TTL 时按 `clamp(TTL/3, 0.1, 30.0)` 续期，无 TTL 关停时做一次尾次归还 |
| 撤回与 draining | 无 `/remove_seed` 协议细化 | 无 `/remove_seed` 协议细化 | 撤回直接调用 `/remove_seed` | 默认关闭 `/remove_seed`（由 `rfork_seed_removal_supported` 控制）；示例 Planner 对有活跃租约的 seed 回 409（`draining`） |

旧开发快照 `baa023ad` 仍沿用同步归还 1 次的旧逻辑（对照来源 17–19、22–24）。[C19][C22] 完整总表见[总览](rfork.md#版本差异)。

### 源码位置

以下路径相对社区上游 `vllm-ascend@8d6180e2`（除另注外均在 `vllm_ascend/model_loader/rfork/`）：

- 八状态、归还/撤回/上报/发布与清理结果类型：`types.py#L14-L120`。
- 会话构造与退出钩子 `atexit.register`：`session.py#L75-L114`。[C20]
- 先登记后借租约、续租线程与传输：`session.py#L115-L276`。
- 后台归还快慢重试、延期推进与回退准备（`_reset_transfer_locked` 回 `INITIALIZED`）：`session.py#L289-L478`。
- `start_seed_service` 与 `_start_seed_service`（双槽端口、首次上报 `RETRYABLE` 后台重试与心跳启动）：`session.py#L490-L659`。
- 心跳线程、`_stop_seed_service`（停跳余量 `HEARTBEAT_STOP_GRACE_SEC = 1.0`）、无 TTL 尾次归还与 `shutdown`：`session.py#L660-L864`。
- Planner 客户端：`acquire_seed`（`#L137-L195`）、归还与续租（`#L196-L287`）、撤回与上报（`#L289-L391`）：`planner_client.py`。
- 加载器：`_start_rfork_seed_service`（`#L174-L204`）与传输后发布/回退两轮清理（`#L858-L957`）：`rfork_loader.py`。[C14]
- 示例 Planner：两个 TTL 默认值、五个业务路由（含 409 `draining`）与过期清扫：`examples/rfork/rfork_planner.py#L40-L80`、`#L135-L339`、`#L475-L567`。
- 上游指南协议与生命周期说明：`docs/source/user_guide/feature_guide/rfork.md#L275-L380`。[S16]

**待核：**

1. 现场 Planner 对 `/put_seed` 的状态码、是否返回 `LEASE_TTL_SEC` 及是否支持 `/renew_seed_lease` 与 `/remove_seed`，仍缺生产实现契约。[I]
2. GLM 双机从借到到当上 seed、从交出模型到 API 可服务各要多久，缺实机日志。
3. 后台还租约、续租与 draining 撤回在 NPU 实机和现场 Planner 上的表现，缺真机联调记录。
