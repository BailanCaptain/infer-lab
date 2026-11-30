# Wiki 索引

派生文件，由 `pnpm wiki:build` 生成，勿手改。共 206 页。

## 概念（concept）
- [AI Core：计算单元与数据搬运](concepts/ai-core.md) — 拆解昇腾 AI Core 内 Cube、Vector、Scalar 单元与各级片上缓冲（L1、L0A/B/C、UB）及搬运引擎（MTE、FixPipe）的分工；结合 Qwen3-8B 真机算子实测剖析流水重叠与量化开销，对比 910B 经核外 GM 交接与昇腾 950 片上直通差异。 `04`
- [AISBench 与 EvalScope 实战：压测模式、指标口径对齐与精度基线评测](concepts/aisbench-and-evalscope.md) — 系统拆解在昇腾 vLLM Ascend 上使用 AISBench 与 EvalScope 开展性能压测和数据集精度评测的完整规范，厘清固定并发与到达率模式差异、冷启动预热与前缀缓存污染剔除、客户端与服务端 Prometheus /metrics 的 TTFT/TPOT/ITL 口径对齐，以及推理模型思维链剥离与长度截断避坑要点。 `19`
- [API server 入口：一个 HTTP 请求怎样变成引擎里的请求](concepts/api-server-entry.md) — 追踪一条 HTTP 请求在 vLLM 前端进程里变成引擎请求的全过程：校验字段、套聊天模板、分词、核算长度与采样参数、先在本进程登记回程接收点，再挑一个数据并行组发往 EngineCore。同时理清流式与非流式的报错时机、独立 CPU 渲染服务，以及多组部署下的单前端与工具解析边界。 `10`
- [昇腾 950：一块数据怎样少绕路、少等候](concepts/ascend-950-architecture.md) — 从 Atlas A2/A3 分离核绕行主存、离散切片搬运与 FP8 反量化的痛点出发，顺着矩阵结果交给向量计算的小例，讲清昇腾 950 的 CV 片上直通、NDDMA 多维搬运、Buffer ID 同步、SIMD+SIMT 与原生 MXFP8/MXFP4。 `07 19`
- [昇腾 950：两张卡怎样接着把工作做完](concepts/ascend-950-execution-interconnect.md) — 从 Atlas A2/A3 多卡解码下发气泡、集合通信抢占向量核及机内机间协议割裂的痛点出发，顺着两卡求和实例讲清昇腾 950 的 STARS 2.0 硬件调度、CCU 专用通信卸载与 Unified Bus 2.0（URMA / UB Memory / UBoE）。 `16`
- [容器镜像、核心环境变量与 vllm serve 最小起服务清单](concepts/ascend-env-and-serve.md) — 核对好镜像并读懂模型目录后，把昇腾容器挂载（/dev/davinci*、驱动库、--shm-size 与 A3 双裸片成对映射）、四层环境变量真伪甄别与单机 vllm serve 最小启动及三步冒烟测试一次跑通。 `01`
- [FlashAttention 与昇腾注意力算子族：片上 Tiling、Online Softmax 与 FA / FIA / PA / FA3 选路](concepts/ascend-flash-attention.md) — 从 Qwen3-8B 32K 注意力访存账出发，拆解片上分块（Tiling）与在线 Softmax 动态重标定怎样做到零近似且免把 N×N 分数表写回设备显存，再厘清 v0.30.0 昇腾算子族（FIA、PA、早期 PFA/IFA 与训推一致 FA3）的选路条件及 PIECEWISE 图模式边界。 `04`
- [新模型上线标准流程：核对兼容版本、识别仍维护的部署指南与权重选型](concepts/ascend-model-onboarding.md) — 在昇腾上跑通一个新模型，先核对 vllm、vllm-ascend、CANN、torch_npu 与硬件卡型五维兼容版本，再从 v0.30.0 的 25 篇仍维护的部署指南（避开 27 篇停止维护公告，注意 GLM5.md 中 GLM-5 停止维护而 GLM-5.1 仍在维护）与三路注册机制确认支持路径，最后按代际完成权重与启动配置选型。 `01`
- [昇腾算子下发流水与运行时调优：TASK_QUEUE_ENABLE、跨流显存复用与容器设备栈](concepts/ascend-runtime-and-tuning.md) — 剖析小批解码为何受限于 Host 下发空泡，讲清 TASK_QUEUE_ENABLE=0/1/2 二级流水与显存峰值/图捕获互斥边界、expandable_segments:True 跨流复用、容器 /dev/davinci* 栈与 HCCL AIV 调优。 `07 16 19`
- [注意力后端：模型机制、状态布局与设备实现的连接](concepts/attention-backend-family.md) — 注意力后端连接模型层与设备算子：每层声明注意力类型，后端决定状态布局、元数据格式与底层算子选路。标准 Qwen3-8B 全 36 层分组查询注意力统一绑定 AscendAttentionBackend 并共用一份元数据；历史 GLM 双机前向则按层分流到线性注意力与稀疏多头潜在注意力。 `09 16`
- [注意力代价：容量、计算与访存](concepts/attention-cost.md) — 历史变长时，密集注意力每一步读的份数跟着增长，稀疏注意力的主读取到预算就封顶、打分和缓存却照样增长，固定状态始终只读写同一块；再以 34 层 KDA 与 11 层稀疏 MLA 的异构混合模型算例核算单卡各存多少、读多少。 `04`
- [Attention 与 Q/K/V：当前位置怎样从历史里取信息](concepts/attention-qkv.md) — attention 让每个位置按相关程度从自己和前面的位置取信息。本页先用 3 位置小例手算 Q/K/V 打分、1/√d 缩放、softmax、因果掩码与多头， 再落到标准 Qwen3-8B 的 32Q:8KV GQA 与逐头 QK-Norm，最后对照稀疏 MLA 与线性 KDA 两类异构变体。 `02`
- [Block Table：请求里的第几个位置，落在缓存池的哪一格](concepts/block-table.md) — block table（块表）是一张整数表：一行对应批次里的一条请求，第 i 格记着它的第 i 个块在缓存池里的块号；worker 每步按它把位置换算成槽位，注意力算子也按它逐块读历史。标准单组模型（如 Qwen3-8B）全层共用一张表；异构混合模型（如 GLM-5.3-Flash）则按 5 个缓存组分表，并把 full 组的 640 块号展开为 5 个 128 kernel 块号。 `11`
- [CANN 与 HCCL：计算、通信和物理链路](concepts/cann-hccl.md) — CANN 提供昇腾计算软件能力，HCCL 负责组内集合通信；先沿单机 Qwen3-8B TP=2 的 All-Reduce 走通框架请求、通信库与物理链路四层，再对照 GLM 双机跨节点通信域、218 次调用边界与 AI QoS 适用范围。 `07 09 08`
- [大规模推理集群基础设施：机柜、双平面网络、共享存储与权重分发](concepts/cluster-infrastructure-and-storage.md) — 补齐大模型推理集群的机房物理地基：从 42U 机柜功耗墙与机顶 ToR 讲到 Scale-up / 参数面 Rail-Optimized Clos（RoCEv2 + PFC/ECN）/ 业务存储三平面隔离，横向拆解本地 NVMe、通用 NAS、对象存储与并行文件系统（Lustre / 3FS）的惊群瓶颈，并串起 NetLoader、RFork 与拓扑感知调度闭环。 `08 13 19`
- [昇腾多实例集群部署与路由：DP 外部拉起、前缀感知分发与优雅摘流](concepts/cluster-serving.md) — 面向昇腾多机多卡在线集群，对比外部 DP 协同与独立副本代理两类拓扑，拆解基于 /load、动态长度分桶与 ZMQ KVEventsConfig 的前缀感知路由，并对齐冷启动探针时序与 --shutdown-timeout 优雅摘流。 `13 19`
- [通信基础：rank 之间怎样交换和归约张量](concepts/collective-communication.md) — 集合通信规定一组参与者怎样交换数据以及结束后每张卡持有什么：用 2 卡与 4 卡分格图演示八种通信操作与 ring All-Reduce，区分逻辑载荷与链路传输量、机内 HCCS/UB 与跨机 RoCE 带宽悬崖，再沿 GLM 双机解释 HCCL 与 MC2。 `04`
- [多条请求：在官方双机部署上一步怎样装下它们](concepts/concurrent-requests.md) — 沿混合并发场景 M（执行组 DP0 跑 12 条生成请求并新接 1 条 6000 token 请求，DP1 跑 7 条生成）与 DP1 空闲变体 M′，展示选组、分预算、抢占、图尺寸补齐与跨组对齐、专家通信切换及空闲陪跑。 `00`
- [Continuous Batching（连续批处理）](concepts/continuous-batching.md) — 摒弃整批对齐补零与慢请求锁死，按单步迭代动态挑选请求、一维无填充拼接 token，并在每步末尾对完结请求即退即释块；配合 waiting 与 running 两队列、三道预算闸门及 LIFO 抢占重算，撑起高吞吐低延迟在线服务。 `03`
- [vllm serve 核心参数全分支调优指南：显存水位、批预算 6 分支与图编译联动](concepts/core-cli-params.md) — 串起 vllm serve 四大核心旋钮与单卡显存水位的联动关系，拆解默认批预算的三档硬件查表、批式 DP MoE 256 起点等 6 条求值分支，以及 SP+PCP 对齐取整、图编译与 P/D 分离的互斥红线。 `06`
- [DeepSeek 生产实践：一条请求怎样走过整套服务](concepts/deepseek-serving-case.md) — 从长输入干扰已有回答出发，推演为什么把 E/P/D 分开、要交接哪些状态以及何时得不偿失；再沿带图长文的追问拆开缓存就绪与计算等待，对照 DeepInfer 的实际发布边界。 `19`
- [DeepSeek-V4.1-Flash：长历史怎样少存、少重算](concepts/deepseek-v4-1-flash.md) — 为什么 40 层模型读长文不必把历史算 40 遍、存 40 份？顺着前半层编码、后半层共享全局键值历史与交界截断走一遍，分清少算、少存与少读，核对配置与三笔内存账。 `19`
- [新模型适配与自定义算子开发实战：权重映射、量化注册与三条 NPU 算子路径](concepts/dev-new-model-and-custom-op.md) — 串通新 HuggingFace 模型接入 vLLM Ascend 的架构注册、WeightsMapper、@register_scheme 量化注册与 OOT 分发，对比 torch_npu、AscendC 与 Triton-Ascend 三条算子路径及 950/310P 能力门控。 `16 20`
- [主机内存与显存：数据现在放在哪](concepts/device-memory.md) — CPU 一侧的主机内存和 NPU 一侧的设备内存要分别计算。模型能放进主机，不代表设备有足够空间直接执行。 `07 09`
- [DP 请求路由：新请求派给哪一个 DP 组](concepts/dp-request-routing.md) — 开了 DP 以后，前端给每条新请求挑一个 DP 组：请求头写了组号就直接去（v0.30.0 与 main 仍计入本地 engine_inflight），否则按在途计数、队列条数与 KV 占用罚分（旧版为 waiting × 4 + running）取分数最小的组。讲清计数从哪来、为什么会过时、挑偏的四类代价、三种部署方式，以及双机 DP2 路由与步宽对照。 `13`
- [Embedding：按编号查表取出 token 的向量](concepts/embedding.md) — Embedding 把每个 token 编号换成一条向量：编号是几，就到嵌入表里取第几行，只有查表没有乘法。本页先讲它是什么、为什么需要，再用一张 6 行的小表演示查表、one-hot 等价和 2 张卡切表求和，随后落到标准主基线 Qwen3-8B（TP2）与双机双组 TP8 分表算例。 `01`
- [引擎有哪几个进程：API server、EngineCore 与 Worker](concepts/engine-processes.md) — vLLM 用三类角色协作——API server 收发请求、EngineCore 每步调度、Worker 执行设备上的模型；客户端模式与 executor（执行器）决定角色如何分布到进程，请求状态、补丁和 Ascend 配置缓存均按进程隔离管理。 `10`
- [Engram 条件记忆：N-gram 哈希查表与 Host DRAM / RDMA 共享](concepts/engram-conditional-memory.md) — Engram 是按紧邻词元短组合（N-gram）哈希稀疏查表的只读记忆层。因整表可达数百 GiB 且每步仅读少量命中行，昇腾支持将其卸载到主机主存或跨实例共享池，把板载高带宽显存留给主干权重与动态 KV cache。 `07`
- [认识 GLM-5.3-Flash：模型长什么样，每种层从哪里来](concepts/glm-5-3-flash.md) — GLM-5.3-Flash 模型形状的唯一出处：主干 45 层含 34 层线性注意力（KDA）与 11 层稀疏注意力（MLA），配四路残差、3 层稠密前馈与 42 层 288 选 8 混合专家（MoE），外加 1 个多 token 预测（MTP）草稿层。 `00`
- [GQA：几个查询头共读一组 K、V，省下什么、付出什么](concepts/gqa.md) — GQA 把查询头分组共读同一组 K、V，使 K/V 投影与 KV cache 按头数比同比例缩小，而逐头打分、汇合与输出投影不变；本页结合 Qwen3-8B（4:1）与 Qwen3-30B-A3B（8:1 及 TP=8 复制）算清开销，并拆解昇腾 FIA 直读、Mooncake+C8 边界及与 MLA、KDA 的区别。 `02`
- [昇腾四族硬件体系：NPU、板卡、服务器与超节点](concepts/hardware-devices.md) — 分清昇腾 NPU 裸片、加速板卡、服务器与超节点机柜四级物理结构及运行时逻辑 Device 边界，掌握 v0.30.0 四族硬件能力档案（A2/A3/310P/A5）、主机内存与设备显存分账以及机内 HCCS/UB 与跨机 RoCE 带宽差距。 `04`
- [HCCL buffer：通信缓冲怎样配置与占用显存](concepts/hccl-buffer.md) — HCCL buffer 为集合通信提供设备中转空间；以 Qwen3-8B / Qwen3-30B-A3B 与 GLM 双机对照讲清逐组配置、环境变量、通信域复用及显存预算影响。 `13`
- [读懂 HuggingFace 模型目录与 config.json：从字段认清架构、显存与坑点](concepts/hf-model-anatomy.md) — 启动 vllm serve 前，拆解 HF 模型目录里的 config.json、tokenizer_config.json、safetensors 索引与 generation_config.json，对照 Qwen3-8B 与 Qwen3-30B-A3B 算清架构、权重与每 token KV 占用，并提前排查 head_dim、长度截断与量化陷阱。 `01`
- [宿主机内存底座与静态大页：从 HugeTLB 锁页、THP 抖动到分配器调优](concepts/host-memory-and-hugepages.md) — 讲透百 GiB 级 KV 池与 RDMA 为何受困于 4 KiB 页表，对比 HugeTLB 静态大页（2M/1G）与 THP，厘清 TCMalloc/jemalloc（含 A3/950DT 禁配边界）、/dev/shm、memlock 与宿主机内核四件套。 `07 11`
- [推理测量：怎样知道服务真的变快了](concepts/inference-benchmarking.md) — 沿用停顿样例的 A/B 配置，把一次请求的改善放进整组压测：总吞吐相同但达标请求更多意味着什么，怎样把失败、未完成、分位数和真实到达负载一起算进结论。 `19`
- [容量与恢复：平时够用，为什么出故障就排长队](concepts/inference-capacity-and-reliability.md) — 从一张逐级加压的结果表选出单实例可用运行点，再算正常与容错需要几套实例、故障积压多久能消退；沿就绪时间线和流式重试记录判断恢复是否真的完成。 `19`
- [输出异常排查：同样的问题，回答为什么变了](concepts/inference-correctness-troubleshooting.md) — 完成一次从回答异常、输入编号差异到修正模板和回归验证的排查；再换成输入相同的情况，沿首次分歧区分采样、数值和状态，覆盖乱码、重复、空输出、NaN 与质量回归。用固定评测集和业务指标检验变更后的任务质量。 `19`
- [性能分析：设备到底在算，还是在等](concepts/inference-performance-analysis.md) — 接着 D/N 的分块实验，解释少算一些输入为什么能缩短一步、为什么切得更小也会有成本；通过矩阵流量与关键路径推演，区分算得慢、数据搬得慢和等其他卡。 `19`
- [性能排障：找到等待以后，怎样选优化办法](concepts/inference-performance-troubleshooting.md) — 从排队、长执行步、主机空隙、缓存压力、通信偏斜和返回等待六条证据路径选择优化实验；同时解释无故障时怎样提高吞吐、压低长尾、节省内存与比较并行策略。 `19`
- [推理性能分析：为什么回答到一半会停顿](concepts/inference-performance-walkthrough.md) — 跟踪 D 的一次输出停顿，读懂它与长请求 N 的计算记录，再完整比较分块前后的时间线：D 少等了多少、N 多等了多少、什么条件下值得采用，并练习证据改变后怎样换方向。 `19`
- [推理排障入口：先找到问题发生在哪一步](concepts/inference-troubleshooting.md) — 面对启动失败、慢、内存不足、输出异常、图与通信错误等十类问题，先找最后成功阶段与首错 Rank，再沿最小证据、候选原因和区分实验进入已有机制页；内嵌交互式排障工作台，支持粘贴真实日志或 /metrics 定位首错，以及查看六类典型阻塞的时序对照。 `19`
- [KV cache：新 token 留下历史，下一步接着读](concepts/kv-cache.md) — KV cache 保存每一层为已处理位置算好的 K、V 等历史状态：新 token 只算自己这一份并按块追加，后续步骤直接读取，将逐步生成期间重复处理旧位置的工作从 O(t²) 降为 O(t)；代价是线性占用显存、每步按可见历史长度匹配读取的带宽以及分页空间管理。除标准 GQA 逐位置存 K、V 外，MLA 存压缩潜向量、稀疏注意力只读挑中位置、线性注意力原地更新固定大小状态。 `03`
- [KV cache 显存预算：启动时怎样一项项扣出来](concepts/kv-cache-memory-profiling.md) — 每张 NPU 在启动期按「总显存 × 显存比例」划定自动预算，装完权重后先试跑前向（常规路径跑单步上限，满足融合通信门槛的混合专家模型先加跑小档），量出激活峰值与非 Torch 净增量，扣完三项后切成物理 KV 块；自动路径下录图与运行期新增缓冲由预算外 1−u 余量支付。 `05`
- [KV cache 规格：每层的状态怎样换算成页、编进缓存组](concepts/kv-cache-spec.md) — KV cache 规格（KVCacheSpec）是每个要存状态的层交给缓存管理器的说明：一块覆盖多少个位置、每个位置或每份状态占多少字节。管理器据此算出一页多大，再把能共用块号清单、管理方式兼容的层编成缓存组。GLM 的四类状态被对齐成两档页、编成 5 个组；本页也是 block_size 五种含义的唯一出处。 `11`
- [层与隐藏表示：hidden 如何沿残差流穿过每一层](concepts/layers-and-hidden.md) — hidden 是模型为每个输入位置维护、逐层改写的向量。本文先以 Qwen3-8B 的 36 层同构 Transformer（单条 [T, 4096] 残差流、每层 2 次 Pre-RMSNorm + 2 次残差相加）讲清主干，再对照 45 层 KDA/MLA 交替与 mHC 四流残差。 `03`
- [阅读指南：这个知识库讲什么，按什么顺序读](concepts/learning-guide.md) — 知识库总导览：用通俗主线串联一条请求在昇腾推理服务中的完整旅程，给出零基础概念起步与工程上线速查两条入口，对齐 01–12 全部目录分组、四族昇腾硬件与「部署与排障」三站工作台与 8 关实战闯关。 `00`
- [线性注意力与门控增量法则：用定长矩阵状态替代逐词 KV 历史](concepts/linear-attention.md) — 线性注意力去掉逐位置 Softmax，靠核映射与矩阵乘法结合律把历史压进定长状态矩阵，并在 Prefill 走分块并行、Decode 走逐词递推。本页用同一套二维算例推演纯累加、DeltaNet 误差擦写、Qwen3-Next 的 Gated DeltaNet 到 KDA，并核对双状态规格与 GLM 块号账。 `04`
- [lm_head：把最后的隐藏向量变成每个 token 的分数](concepts/lm-head.md) — lm_head 把末层隐藏向量投影到词表空间得到 logits。本页先用 4 维 6 词小例演示打分与采样，再以 Qwen3-8B 的末层 RMSNorm、独立 lm_head [4096, 151,936]、TP 词表列切与 Prefill 末位精选讲清主干，最后对照双机 TP8 分段打分与 MTP 共享输出头。 `03`
- [BF16、INT8、FP8 与 FP4：位数一样，数值为什么不一样](concepts/low-precision-formats.md) — 从 FP32、FP16、BF16 与 INT8 出发，拆解 FP8、HiF8、NF4、MXFP8、MXFP4 与 NVFP4 的位域分配和块级缩放；区分权重文件精度、加载后 HBM 驻留格式与 Cube 实际计算类型，对照 vllm-ascend v0.30.0 下 A2/A3、310P 与 Ascend 950 的四族选路边界。 `04`
- [矩阵乘与权重：从输入向量到输出表示](concepts/matmul-and-weights.md) — 权重是模型训练学到、推理时只读的一张数表，每一列是一个配方；矩阵乘就是照配方把一个位置的几个数重组成新的一排。模型里几乎所有计算都是这一步。先用示意数演一个输出数与一批 token 怎么算，再分清参数量、计算量、容量与访存，最后落到标准 Qwen3-8B 单层七投影与异构混合层前馈算例。 `02`
- [存储层级与数据搬运：从 SSD、DRAM、HBM 到 L2 与片上 SRAM](concepts/memory-hierarchy-and-data-movement.md) — 从容量–带宽–延迟物理权衡出发，讲透 NVMe SSD、主机 DDR DRAM、片旁 3D 堆叠 HBM、片上共享 L2 Cache 与核内 Scratchpad SRAM 的工作原理，追踪模型冷启动（Page Cache / Pinned Memory / PCIe DMA）与单步前向（GM / L2 / MTE 双缓冲 / Cube-Vector）两条完整数据搬运链路。 `04 07`
- [MLA：历史压成一条潜向量，用时再展开](concepts/mla.md) — MLA（Multi-head Latent Attention）把每个位置给所有头用的 K/V 压成一条共用的潜向量存进 KV cache，读取时由各头的上投影展开，或把展开吸收进查询和输出投影；GLM-5.3-Flash 的稀疏 MLA 每位置只存 512 维潜向量、不带 RoPE 段，读哪些位置由 indexer 另行决定，主缓存、indexer 缓存与计算开销分别计量。 `04`
- [MLP、residual 与 RMSNorm：一个子层怎样更新 hidden](concepts/mlp-residual-norm.md) — 以单条 residual、Pre-RMSNorm 与 SwiGLU 为主线，讲清「旁路保留输入 + 支路计算改变量 + 两路相加」。本页先走通标准 Qwen3-8B（eps=1e-6、4096 → 12288 → 4096 无偏置 SwiGLU），再对照 LayerNorm/Post-Norm 与多流残差 mHC。 `03`
- [Model Runner V2：常驻设备缓冲、异步调度与从可选到统一的执行引擎演进](concepts/model-runner-v2.md) — Model Runner V2 把每步状态从主机重排迁往固定请求行与常驻设备缓冲：以 AscendInputBuffers 预留步内切片空间、用 UVA 承载请求历史 token 编号并按索引异步收集，模块化承接 PCP 与上游控面 EPLB；v0.30.0 按环境变量开启，main 已统一为唯一执行路径。 `10`
- [MoE：一层里放很多专家，每个 token 只用几个](concepts/moe.md) — MoE 把前馈层换成一池专家，router 选 k 个加权求和，总参随专家数涨而每 token 计算只随 k 涨。本页以 Qwen3-30B-A3B（128 选 8、Softmax 重归一、零共享专家）为主线讲清机制、负载不均与算子交接，最后对照 DeepSeek-V3 / GLM 的 288 选 8、偏置路由与共享专家。 `06`
- [MoE 通信调度状态机与运行期权重重切分：AllGather / MC2 / Fused MC2 / MegaMoe / AllToAll 与 WeightSwitchMixin](concepts/moe-comm-dispatch.md) — vllm-ascend v0.30.0 将四族昇腾硬件的 MoE 通信收拢进 HardwareProfile 与 select_moe_comm_method 状态机，依动态 mc2_tokens_capacity 切换 AllGather / MC2 / MegaMoe / AllToAll，并以 WeightSwitchMixin 实现运行期权重零拷贝重切分。 `14`
- [msprobe 逐层精度对齐与输出异常定位：从张量转储到算子分歧隔离](concepts/msprobe-accuracy-debug.md) — 介绍在昇腾上用 MindStudio msprobe 定位乱码、NaN 与量化掉点的逐层精度比对方法，厘清 Eager 与图模式接入、L0/L1/mix 采集、四类算子分歧指纹及与 Runtime Guard、batch_invariant 的分工。 `19`
- [多模态推理与视觉编码基础：Patch 展开、M-RoPE、ViT 数据并行与两级编码缓存](concepts/multimodal-inference.md) — 多模态推理先在前端完成媒体下载、CPU 预处理与占位展开，再经 ViT 编码原地覆写进文本嵌入并以三维 M-RoPE 注入时空坐标；本页讲清前端预处理、四级缓存分工、ViT --mm-encoder-tp-mode data 并行与 v0.30.0 两级 ScoreEncoderCacheManager。 `01`
- [NPUModelRunner：每张卡上把一步计划跑成 token 的执行者](concepts/npu-model-runner.md) — model runner（昇腾 V1 为 NPUModelRunner）是每张卡 Worker 内执行一步的核心对象：先对照持久批次拼好本步输入并跑前向，只取需预测的行算出词表分数暂存进单槽位执行状态；引擎第二次调用时再取出分数完成采样与候选草拟，按请求拆回新 token。 `09`
- [一条请求：在官方双机部署上从提示词走到回答结束](concepts/one-request.md) — 沿 4 个 token 的示例请求 R1，在两台 Atlas 800 A2（双机数据并行 DP2 × 机内张量并行 TP8、16 卡专家并行 EP16、多 token 预测 MTP 草拟 3 个）部署上走完七站，给出每张卡的形状、通信次数与字节数。 `00`
- [从算子到 AI Core：分工、融合与分块](concepts/op-to-ai-core.md) — 逐层前向中，算子怎样拆成矩阵（Cube）与向量（Vector）执行段、主机侧（Host）怎样制定分块规划（tiling）、设备核怎样搬入计算并写回；以 Qwen3-8B 标准残差融合均方根归一化与多路残差预先混合的单参路径对照说明。 `16`
- [PagedAttention（分页注意力）](concepts/paged-attention.md) — 把 KV cache 显存池切成固定长度（昇腾默认 128 token）的等长物理块按需借还，通过块表把连续逻辑位置映射到离散物理块（与操作系统虚拟内存分页同理），彻底消灭外部显存碎片、支持相同前缀零拷贝共享，并将单序列内部预留浪费严格收敛到最后一块以内。 `03`
- [Pooling 与非自回归推理：Embedding / Reranker / 生成式评分与 Whisper ASR](concepts/pooling-and-non-ar.md) — 本页拆解 --runner pooling（Embedding / Reranker / Reward）一次逻辑前向池化路径（含跨步分块支持边界）、双向与因果掩码硬件分岔、CLS / LAST / MEAN 池化头、生成式评分（/generative_scoring）概率比较，以及 Whisper Encoder-Decoder 与语音上传/实时转写入口。 `05`
- [Prefill 与 Decode：提示词怎样处理，回答怎样接着往下写](concepts/prefill.md) — Prefill 并行处理提示词中尚未计算的位置并写入 KV 历史（可单轮或跨多轮分块完成），完结当步仅切出最后一个位置的隐藏向量经 lm_head 选出第 1 个输出 token；随后 Decode 每轮送入新位置、复用全量历史逐词续写。两者共享同一套模型权重，但在算术强度、显存带宽压力与执行分支上截然相反。 `03`
- [准备输入：把一步的请求计划拼成模型能吃的几张表](concepts/prepare-inputs-flow.md) — 调度器每步只给「哪些请求、各算几个 token、新借了哪些块」；Worker 里的 model runner 把这些 token 首尾紧排成一维序列，逐个配上词表编号、请求内位置与 KV 写入槽位，再按请求记下边界、长度与选行并组装注意力元数据。批次行号、位置、槽位是三套不同的编号。 `09`
- [量化验收：怎样判断省了内存、保住质量、真正提速](concepts/quantization-evaluation.md) — 把量化验收拆成产物一致性、中间数值、任务质量、实际内存和服务性能；用误差与耗时小例子解释为什么文件变小不等于推理变快，并给出固定 GLM 双机可复核的对照流程。 `11 19`
- [量化方法与校准：PTQ、QAT、AWQ、GPTQ 怎样选择](concepts/quantization-methods.md) — 从权重、激活、缓存分别量化出发，解释 W4A16、W8A8、分组粒度和校准，再比较 PTQ、QAT、RTN、AWQ、GPTQ、SmoothQuant 的目标与代价；用等价缩放的手算例连接方法、量化产物和昇腾加载器，并区分加载时量化、工具导出格式与 GGUF 插件。 `11 19`
- [怎样读 vllm-ascend 源码：先抓请求主线，再带着问题追到实现](concepts/reading-vllm-ascend.md) — vllm-ascend 是挂载在 vLLM 上的昇腾平台插件，通过入口点、运行时补丁和可覆写算子层接进推理流程，因此一条请求跑的是两个仓库拼起来的代码。本页先沿七站抓稳请求主线，再按数据流、配置流、实现流三条路线追查源码，并区分静态读源推断与真机运行证据。 `20`
- [一条请求的代码路径：七站各在哪个进程、经过哪些函数](concepts/request-call-chain.md) — 把单条生成请求的七站落回代码：前端注册输出队列与反分词器后经 ZMQ 提交给 EngineCore，EngineCore 排步并驱动 Worker 准备输入、跑前向、在前向返回空值时采样并回传 token；结合日志前缀、traceback 与三层超时定位故障站点。 `09`
- [一次请求全景鸟瞰：从输入文字到逐词生成](concepts/request-overview.md) — 不引入多机并行与混合模型术语，用一个 6 词教学小词表从头到尾跟完一条请求「我喜欢 → 猫。」的两轮（Prefill 与 Decode）、四件事，以及「Host CPU — HBM 显存 — AI Core」三块硬件地盘的配合。 `01`
- [请求收尾：一条请求结束或被中止后，它占的东西怎样一件件还回去](concepts/request-teardown.md) — 请求收尾是一条请求停下后，前端、引擎与 worker 各自删掉记录并归还 KV 块引用的过程。前半先讲标准请求正常判停与客户端断连 abort 的块释放链路，分清还块（引用计数减 1）、抢占与清空前缀缓存，后半对照 GLM 双机 DP、多缓存组释放与 P-D 延迟还块实战。 `09`
- [Roofline 模型与性能三角：算力墙 vs 带宽墙与算术强度拐点](concepts/roofline-and-metrics.md) — 连接第三章的请求调度与第四章的昇腾硬件：先拆清首字时延 TTFT、流式间隔 ITL、每词均值 TPOT 与系统吞吐组成的性能三角，再用算术强度与 Roofline 折线解释为什么单请求 Decode 卡在 HBM 带宽斜坡、Prefill 撞上 Cube 算力屋顶，以及批处理与 W8A8 量化如何移动工作点。 `04`
- [RoPE：用旋转编码位置，让位置影响只取决于相隔多远](concepts/rope.md) — RoPE 在 q、k 点积之前按各自的位置编号旋转它们的二维分量对；固定内容向量时，位置对点积的影响只取决于两者的位置差，频率基数与 YaRN 等缩放决定可覆盖的长度范围。本文先以 Qwen3-8B（128 维拆 64 对、rope_theta = 1,000,000）讲清标准旋转与写缓存边界，再对照 MLA 解耦位置段与零维 NoPE。 `04`
- [Sampling：从词表分数里定下一个 token](concepts/sampling.md) — 模型给词表里每个词打完分，sampling（采样）按请求设置从中定下一个 token。本页先用 6 词小例手算 temperature、softmax、top-k、top-p 与指数噪声抽取，走通标准 Qwen3-8B（[B, 151936]）单 token 采样与参数优先级，再落到历史 GLM 双机 8 卡同步采样与 MTP 候选验证。 `05`
- [高阶采样、惩罚项、Beam Search 与 Logprobs：vLLM V1 采样流水线与昇腾快慢路径](concepts/sampling-advanced.md) — 本页讲清 vLLM V1 Sampler 的 9 步严格顺序、白名单/禁词/偏置、三类重复惩罚、自定义 LogitsProcessor、Top-k/Top-p/min_p 重归一差异、思考预算、四模式 Logprobs 与外置 Beam Search，以及 vllm-ascend v0.30.0 昇腾快慢路径分流与 MRV2 演进。 `05`
- [稀疏注意力：先挑位置，再只读这些位置](concepts/sparse-attention.md) — 稀疏注意力先在因果历史中挑出少量关键位置（如 DSA 用轻量 indexer 选 top-k），再只对入围位置做打分、重归一化与汇合，把主注意力开销压到 O(Lk)；落选历史仍须留在缓存中备选。本页先讲通用机制与跨层 IndexCache，再核对 GLM KPool 按池挑选算例。 `04`
- [流式输出：token 编号怎样变成一段段推给客户端的文字](concepts/streaming-output.md) — 流式输出让客户端边生成边看到文字：引擎每步交回新 token 编号，前端增量反分词补齐字节、还原新增文字并查过停止字符串，再包成 SSE 片段推出。前半先讲标准单流反分词、扣字与 SSE 帧推送主干及边界，后半对照 GLM 双机思考标签与 MTP 多词流式实战。 `09`
- [ND 与 NZ：张量的数值没变，内存里怎样重新排列](concepts/tensor-layout.md) — ND 是 N-Dimension，NZ 按块间大 N、块内小 z 的遍历形状命名；用同一张矩阵演示分块重排、补齐和地址变化，再区分 shape、stride、dtype、量化打包与设备格式，核对昇腾权重和 KV cache 的布局边界。 `07 11`
- [Token 与分词：从文本消息、chat_template 到模型编号序列](concepts/token.md) — Token 是模型用整数编号表示的文本基本单元。本页从子词权衡与字节级 BPE 合并讲起，串联 chat_template 渲染、增量反分词与 Qwen3-8B 的 151936 词表校验，并对照特殊标记区间与 GLM 入口边界。 `02`
- [v0.30.0 正式版升级与避坑清单：废弃环境变量、默认行为变更与迁移对照](concepts/v030-release-baseline.md) — 从 v0.26 / rc2 升级至 v0.30.0 正式版（c09d3e20 + ced6857a）的生产迁移清单：涵盖退役环境变量、FLASHCOMM1 兜底、W8A8_MIX、显存默认 0.92、HardwareProfile、原生 FP8_BLOCK 与 MRV2 切换。 `19`
- [vllm-ascend 如何接入 vLLM](concepts/vllm-ascend-overview.md) — vllm-ascend 是让 vLLM 跑在昇腾 NPU 上的独立插件包：沿用 vLLM 的请求与引擎框架，通过平台、patch、模型注册、算子与配置五个扩展点接进主线，按需接管缓存规格、输入拼接、模型前向与集合通信。 `10`
- [源码目录地图：把文件放回推理架构](concepts/vllm-ascend-repo-map.md) — 用启动、调度、执行、模型、状态与通信职责定位目录，沿 Qwen3-8B / Qwen3-30B-A3B 标准路径与异构自研模型入口选择阅读起点，区分上游框架和 Ascend 适配。 `20`
- [EngineCore：vLLM 里一圈一圈推着请求往前走的循环](concepts/vllm-engine-core.md) — EngineCore 是 vLLM 里驱动请求不断往前推进的主循环，归属同一实例的请求共用这一个循环。本页先按同步两圈示意拆解「收消息 → 调度 → 交出执行 → 更新」的四步骨架，再对照单实例 Qwen3-8B 与跨机双组部署讲清批次队列重叠、单步产出数与空闲组陪跑通信。 `10`
- [KV 块分配：块从池里借出、共享、归还](concepts/vllm-kv-block-allocation.md) — 启动时切好的 KV 块由 BlockPool 记账：请求需要新空间时从空闲队头借块（ref_cnt 0 → 1），前缀命中的满块通过 touch 加计数共享；归还时带哈希的缓存块排回队尾保护前缀，无哈希或未开缓存的块插回队头优先重用。先以 Qwen3-8B（TP1、BF16，128 tok/块、18 MiB/块）算清单组账，再拆解 5 个混合缓存组共用同池的借还与滑窗回收。 `11`
- [Platform：硬件适配的接口契约](concepts/vllm-platform-interface.md) — Platform 约定上游怎样询问设备属性、校验配置和选择执行实现；沿服务启动全流程分清平台、Worker 与模型的职责，对比主机内存、设备显存和 token 预算三笔账。 `10`
- [Scheduler：每一步给哪些请求算几个 token](concepts/vllm-scheduler.md) — Scheduler 在 EngineCore 每步开头按「应算位置 − 已算位置」统一分派计算位置，自身不按 prefill/decode 切阶段：先在双预算（调度位置预算与输入容量预算）、请求数上限和空闲 KV 块之内续排 running，再用余量接纳 waiting。前半以 v0.30.0 标准单缓存组走读四关扣减与抢占边界，后半拆解多缓存组与投机占位怎样消耗预算。 `12`
- [vLLM V1 的形状：请求、调度计划和执行结果怎样在组件之间循环](concepts/vllm-v1-shape.md) — vLLM V1 把推理服务拆成前端、EngineCore、Worker 三类角色：前端管文字与分词，EngineCore 每步排定调度计划并更新进度，Executor 驱动各卡 Worker 执行前向与采样。本页先走通标准 Qwen3-8B 的三角色主循环，再对照历史 GLM 双机 20 进程跨机协同。 `10`

## 特性（feature）
- [ACL Graph：捕获、批形状与重复执行](concepts/acl-graph.md) — 昇腾上把一步前向的设备任务连同地址录成一张图、之后整串一次提交的实现。本页讲清小批 decode 为何等在 Host、图内录了什么与什么进不了图，先以 v0.30.0 标准 Qwen3-8B 默认捕获预算（封顶 512）走通，再对照等宽投机验证的整图命中、固定缓冲刷新与视觉编码器图条件。 `16`
- [AI QoS：共享链路拥塞时，哪类流量先走](concepts/ai-qos.md) — AI QoS 在受支持的 A3 网络上给流量分类、映射虚拟通道并设置服务先后。理解关键通信与 KV 搬运的争用，再核对端点和交换机两步配置、恢复边界及各版本差异。 `07 09`
- [Ascend 配置：三个地方能写，哪个值真的生效](concepts/ascend-config-system.md) — 昇腾开关分散在三个入口——命令行通用参数、--additional-config JSON 与环境变量。本页先以 v0.30.0 主基线的 Pydantic 严格解析链路和 Qwen3 常用配置讲清合并、校验与改写机制，再对照 GLM 双机案例与四版本差异。 `10`
- [Patch 机制：昇腾怎样在运行时换掉 vLLM 的函数和类](concepts/ascend-patch-system.md) — patch 是 vllm-ascend 在进程内把上游模块中的名字改指向昇腾实现的机制。本页先按 v0.30.0 主基线讲清 platform/worker 两类补丁的注入时机、去重与边界条件，再以 GLM 双机案例对照导入与实际调用，并汇总四版本入口与清单演进。 `10`
- [Async scheduling：趁卡在算，先把下一步排好](concepts/async-scheduling.md) — 异步调度让 CPU 在 NPU 算这一步时就排好下一步：调度器用输出占位记下还没回来的 token，Worker 在卡上补真值，结果回来再销账。讲清收益与代价、投机解码下先按全接受排再改正、在途结果怎样收尾、换调度器的特性为何要备异步版，以及 GLM 双机上 R1 每一步的占位账。 `12`
- [Balance Scheduling：一组顶满，各组一起停收新请求](concepts/balance-scheduling.md) — MoE 模型的多个 DP 组每步互报 running 条数，最满的一组顶到上限时所有组暂停接纳 waiting；讲清为什么需要、闸门与互报放在哪、只数条数的局限，以及双机 DP2 场景下的闸门与宽度对齐边界。 `12`
- [批不变性：相同输入为何会随同批请求改变结果](concepts/batch-invariance.md) — 同一条请求换了同批的伙伴，浮点加法的分组就可能变，末位随之变化。本页先讲这件事怎么发生，再讲把加法顺序钉死的做法、要付的代价，以及混合线性注意力与自定义扩展算子在异构模型上的覆盖边界。 `16`
- [Batch-Job-Aware Scheduler：先给正在生成的请求留块，再按作业接新请求](concepts/batch-job-aware-scheduler.md) — vllm-ascend 为离线批处理准备的调度器：接新请求前先估计 running 下一步要借几块 KV 块并扣下来，只拿余额接新请求；waiting 按作业分桶，用已自然结束请求的输出长度估计决定先接哪个作业，桶内挑放得进预算的最长提示词。只改 waiting 一段，不防饿死；GLM 双机钉住的镜像里没有它。 `12`
- [Chunked prefill：长提示词分几步算完，正在生成的请求不被卡住](concepts/chunked-prefill.md) — Chunked prefill 让调度器在一条长提示词装不下本步剩余预算时，只排预算容得下的那一段、下一步从断点续算，历史与递推状态跨段延续，仅最后一段产出首个输出 token；它保护同批 decode 请求不被长提示词卡住，代价是长请求首字更晚与前缀历史重复读取。 `03`
- [上下文并行（CP）：怎样分位置，又怎样算完整 attention](concepts/context-parallel.md) — 长序列怎样分给多张卡，为什么会头尾配对；用同一组位置追踪 All-Gather、Ring Attention 和 Ulysses，演算局部结果怎样恢复完整 attention，再对照 v0.30.0 的 Ascend PCP/DCP 路径、Qwen3 头数约束与 GLM 支持边界。 `15`
- [CPU 绑核：线程亲和性与 NUMA 局部性](concepts/cpu-binding.md) — 讲解 Worker 启动收尾阶段的 CPU 绑核与 NUMA 页迁移机制：从本机卡亲和节点与 cpuset 交集建池、跨单节点扩池与同池平分，到 A2/A3/950 差异化路径与 migrate_memory 边界。 `16`
- [Data parallel：请求怎样分进两组，空闲的组为什么陪跑](concepts/data-parallel.md) — DP 把请求分给不同执行组独立排队调度。标准稠密模型（如 Qwen3-8B DP=2）各组自持完整权重、零跨组通信且无需陪跑；MoE 模型（如 Qwen3-30B-A3B 多组扩展与 GLM 双机）的路由专家跨全部组只放一份，才触发宽度对齐与空闲组 dummy batch 陪跑。 `04`
- [DFlash 到 DSpark：从块扩散并行起草到马尔可夫修正与动态验证预算](concepts/dspark.md) — DFlash 靠块扩散一次前向并行吐出整块 K 个候选词，但词间缺乏自回归依赖导致尾部接受率陡降；DSpark 在块并行主干上叠轻量马尔可夫头恢复局部连贯性，并用置信度驱动动态验证预算砍掉低收益尾部批改。 `19`
- [动态分块流水线：按预计耗时切 prefill 块](concepts/dynamic-chunked-pp.md) — 开了 PP 时，长提示词按「已经算了多少、这一块预计要多久」反推每块切多大，让各块耗时相近、后一段少空等；以 Qwen3-8B 等标准稠密因果模型与 GLM 混合注意力对比讲清等长块变慢原因、二次曲线反解、开机试跑及 main 移除边界。 `13`
- [DyntraLB：D 端各 DP 组按 KV 块数换人，少等最重的组](concepts/dyntra-lb.md) — vllm-ascend v0.30.0 与 main 中 PD 分离 decode 端的 DP 负载均衡：各组每步互报按 token 数估计的 KV 块数，下一步在本组内暂停或接纳请求，让各组注意力负载接近；不搬请求、暂停不还 KV，讲清与 EPLB、Balance Scheduling 的分工及多缓存组的调度块长与触发阈值边界。 `12`
- [EPD 分离（多模态编码器 / Prefill / Decode 三池解耦）：ECConnector 缓存交接与独立扩缩](concepts/epd-disaggregation.md) — EPD 分离把多模态视觉编码器拆为独立 E 节点池，经 ECConnector（ECExampleConnector / v0.30.0 ECMemcacheConnector / main AscendECMooncakeConnector）跨进程交接编码缓存，并与 MooncakeLayerwise PD 分离组成独立扩缩的 E/P/D 三池集群。 `18`
- [EPLB：按实测热度调整专家放在哪张卡](concepts/eplb.md) — EPLB 在推理中统计每个专家接到的 token–expert 配对数，按峰均比重排专家位置、必要时加副本，再逐层搬权重并换表；结合双机 EP16 核算冗余专家整除约束与接收区显存开销。 `14`
- [Expert parallel：16 张卡怎样分专家、发 token、收结果](concepts/expert-parallel.md) — EP 把完整专家分放到不同卡上，让 token 去找选中的专家，算完再收回结果。先用 4 卡示意与标准 Qwen3-30B-A3B EP=4（128 选 8、0 共享专家）讲清主干流程，再对照 GLM 双机 EP16、共享专家、MC2/AllGather 切换与多请求负载。 `04`
- [细粒度 TP：为特定模块选择分片组](concepts/fine-grained-tp.md) — 细粒度 TP 让词表嵌入、lm_head、attention 输出投影与稠密 MLP 沿 DP 方向把服务不同请求的卡编成一组、合存一份权重，代价是进出该层需收集输入与送回结果；以 Qwen3-30B-A3B D 节点与 GLM 双机反例对照收益与边界。 `13`
- [我们的部署：两台机器 16 张卡上的 GLM-5.3-Flash](concepts/glm-5-3-flash-two-node.md) — 官方双机配置下 16 张卡各放了什么、启动时按什么顺序做完哪几件事、关键参数分别管住主线的哪一步，以及这套部署给后面各章留下的后果。 `13`
- [graph mode：录一次执行次序，之后整串回放](concepts/graph-mode-layer.md) — 从主机 CPU 逐算子提交任务讲起，说明图模式（graph mode）录下的是执行次序与地址而非计算结果；以 Qwen3-8B 分段/整图预设与等宽投机解码 7 档捕获宽度对照，拆解编译改写、图捕获、五条回放判据与持久缓冲原地刷新。 `16`
- [KV cache CPU offload：缓存在主机内存多存一份，用到时搬回显存](concepts/kv-cache-cpu-offload.md) — 把可保存的 KV 状态复制到主机内存，后续命中时异步搬回设备显存以减少重算。先用整段路径讲清页、段、带宽与双流同步等待，再区分新版部分尾状态、私有锁页与共享 mmap，最后核算多缓存组模型的容量口径边界。 `11`
- [Layerwise KV offload：KV cache 一层一层搬，边算边搬](concepts/kv-cache-layerwise-offload.md) — 把 KV cache 在显存和外部存储之间的搬运从「整趟前向搬一次」拆成「每层搬一次」，通过提前加载让不同层的搬运与计算重叠。讲清重叠条件、省等上界（示意数）、共享槽保护，以及异构混合层的单层载荷核算。 `11 18`
- [KV cache 量化：以 INT8 C8 为例，历史怎样存窄再读回](concepts/kv-cache-quantization.md) — KV cache 量化降低历史 k、v（或 MLA 潜向量）的存储位宽；本页以 INT8 C8 为例演示写入压缩与读取缩放，区分元素载荷与整卡容量、decode 与 prefill 分路，并对照昇腾 C8 / MXFP8 / FA 量化 / TurboQuant 路径及混合缓存定块对齐边界。 `11`
- [Sparse KV offload：历史放主机，每步只搬这次要读的几行](concepts/kv-cache-sparse-offload.md) — 主 attention 的完整历史放在主机内存，设备上只留 indexer cache 和一小块热缓冲；每步 sparse attention 选完位置，只把热缓冲里缺的行搬回来。讲清它与 CPU offload、抢占换出在存的对象、粒度、取回条件上的区别，一步里的顺序与代价，以及它只支持 Atlas A3、GLM 双机（A2）为什么用不上。 `11`
- [KV Pool：把算过的开头存进外部池，别的实例也能取回](concepts/kv-pool.md) — KV Pool（外部 KV 池）经 KV connector 把已算完的整段 KV 存入主机内存、SSD 或跨节点共享池；开头相同的请求先看本地 prefix caching 命中几段，池只补多出的整段。讲清查询取整、搬运与键命名规则，以及混合模型的多组段长边界。 `11`
- [KVPP：KV cache 按层分给各卡常驻，算到时整层广播](concepts/kvpp.md) — TP 组里 MLA 的 KV cache 每张卡各存一份一样的；KVPP 把各层分给不同的卡长期保存，每卡另留 2 个暂存区，算到某层时由常驻卡提前一层整层广播。对照 GQA（如 Qwen3-8B）为何无需 KVPP，讲清分法、容量账、广播与等待，以及 v0.30.0 与 main 的非混合 MLA 支持边界。 `13`
- [大规模 EP：请求路由、专家域与跨机通信](concepts/large-scale-ep.md) — 从单个专家组扩展到多服务器，区分外部请求路由、组内专家通信和 P/D 状态传输，并解释服务端点与进程的区别。 `14`
- [LMCache：接在引擎外面的一层 KV 缓存](concepts/lmcache.md) — 当显存里的前缀缓存被挤出或请求落到其他实例时，LMCache 通过 vLLM 的 KV connector 接口从主机内存、本地磁盘或远端存储找回已算好的 KV 块；讲清引擎与外部包的交接边界、按整 chunk 取整的命中账、与 AscendStore KV Pool 的差异及混合模型 SupportsHMA 约束。 `11`
- [LoRA：低秩更新与多适配器推理](concepts/lora.md) — LoRA 不改基座权重，只在旁边挂两个小矩阵；本页从一个输出数怎么算讲到一台服务怎么同时挂多个适配器，以及 MoE 专家并行与量化模型挂接适配器时的通信和容量边界。 `17`
- [Mooncake 连接器：先对好块号，再按层搬历史状态](concepts/mooncake-connector.md) — 从 P/D 两套独立块池无法共享块号出发，讲清昇腾 Mooncake 连接器如何由调度侧管账并延迟归还源块、由 worker 侧换算显存地址并驱动 TransferEngine 直传 KV 状态；对照 V1 整批拉、Layerwise 逐层推、V2/D2RH 演进与 910B3 真机实测边界。 `18`
- [多模态视觉编码与特征缓存：ViT 分块图捕获与 EncoderCacheManager](concepts/multimodal-encoder-cache.md) — 深入多模态请求的视觉词元膨胀账单、EncoderCacheManager 在多轮变前缀对话与抢占驱逐重算中如何独立于文本 Prefix Caching 复用视觉编码特征（含 main 分支 Score 两级缓存接线边界）、ViT 预算打包与昇腾 EncoderAclGraphManager 图捕获回放，以及 msmodelslim / msprobe 在多模态新模型上线中的分工。 `01 11 16`
- [Netloader Guide：新实例怎样从已有 NPU 接过权重](concepts/netloader-guide.md) — Netloader 在启动时从已有实例的 NPU 接收同一分片的权重，省去重复读取权重文件。解释握手、逐张量传输、量化缓存、失败回退、v0.30.0 / main 的推理布局直传，以及跨机 EP 与 MTP 草稿模型的加载边界。 `19`
- [NPUPlatform：配置校验与设备实现选择](concepts/npu-platform.md) — 昇腾插件交给 vLLM 的平台实现。启动时它按组合校验整份配置、就地改写，再答出 Worker 类、注意力后端与图包装的类名；也是「查不到设备显存以后默认 token 预算怎么定」的唯一推导处。 `10`
- [NPUWorker 启动：一张卡按什么顺序准备好接请求](concepts/npu-worker-lifecycle.md) — 每张可见 NPU 对应一个 NPUWorker（310P 为 NPUWorker310）。冷启动依次完成打补丁与算子注册、绑卡拍快照与建 HCCL 通信组、解析架构并加载分形权重、试跑量测 KV 预算、按 EngineCore 全局最小块数切物理缓存池，最后按条件触发最多 7 类预热机制并捕获 ACL Graph 图池。 `05`
- [编译图融合：把相邻两步合成一个算子，再分档复用执行](concepts/npugraph-ex.md) — 从中间张量的一写一读讲清编译期融合，列出四条本地融合规则与各自命中条件（以 Qwen3-8B / Qwen3-30B-A3B 的 QKNorm+RoPE、残差归一化量化与 异构模型投机验证边界对照），并区分 npugraph_ex 后端、static kernel、编译缓存与分档捕获的职责。 `16`
- [算子与 kernel：从数学语义到设备实现](concepts/ops-and-kernels.md) — 模型里的一次运算如何经 CustomOp 方法分派、PluggableLayer 整层替换、量化方法或注意力后端落到 torch_npu 与自编译扩展，再经 CANN 下发成设备核函数。先以 v0.30.0 标准 Qwen3 走通算子选路与图模式配合，再拆解 IR 优先级与异构层多路分派。 `16`
- [PD 分离：prefill 与 decode 分给两组实例时怎样交接历史](concepts/pd-disaggregation.md) — 把一条请求的 prefill 与 decode 交给 P、D 两套独立实例，中间由连接器跨实例交接历史状态。本页先走通标准单组 KV（如 Qwen3-8B）的 P→D 拉取、完成信号、延迟归还源块与 NIXL 租约，再解释混合模型（如 5 组状态）为何把最后一个 token 留给 D 计算。 `18`
- [流水线并行（PP）：层分段、状态交接与气泡](concepts/pipeline-parallel.md) — 把模型的隐藏层按先后顺序切成几段放到不同的卡组上，让请求像工件一样依次流过各段；讲清层分段与 TP 的区别、段间状态交接、流水线气泡与微批填充，拆解 v0.30.0 非末段 PPMissingLayer 消除词表峰值并放大批 token 预算的机制，以及异构混合模型的多路残差交接边界。 `04`
- [插件发现与模型注册](concepts/platform-plugin-registration.md) — 昇腾包通过安装元数据入口点清单接入 vLLM；入口须通过白名单、导入并成功执行，设备可用性另行检查。v0.30.0 声明三组六个入口（平台、四个通用插件与服务指标供应者），按进程隔离加载与防重。 `10`
- [Prefix caching：相同的开头只算一次，靠什么认](concepts/prefix-caching.md) — 通过链式块指纹复用相同开头已算好的 KV 块，省去重复的 prefill 计算；对比 vLLM 整块哈希与 RadixAttention 基数树差异，并拆解混合注意力模型的多缓存组对齐边界。 `11`
- [W8A8 与 Ascend 量化：怎样压到 8 位、按层与硬件怎么选路](concepts/quantization.md) — 量化把权重和激活换成较少位数并保留缩放系数。本页先讲清缩放、零点、舍入、截断与反量化，以及 W8A8 矩阵乘的四步计算，再按 vllm-ascend v0.30.0 基线结合 Qwen3-8B 与 Qwen3-30B-A3B 说明显存节省、动态/静态/PD 混合（W8A8_MIX）与原生 block-wise FP8 在不同昇腾硬件上的选路差异。 `11`
- [Recompute CPU Offload：D 节点被抢占的请求，KV 先存主机、排回来再搬回](concepts/recompute-cpu-offload.md) — PD 分离 D 节点在 RecomputeScheduler 让出请求前优先将全部 KV 块同步拷往主机 DRAM，重新排上时在前向前搬回；失败则退回 P 重算（细粒度 TP 例外）。讲清恢复取舍、与 CPU 备份及 KV Pool 的区别，以及多缓存组预算核算。 `11 12`
- [RecomputeScheduler：D 节点块不够时，被让出的请求退回 P 重算](concepts/recompute-scheduler.md) — PD 分离的 D 节点续块失败时，优先把被抢占请求的状态保存到主机内存，稍后恢复；无法保存时发 recomputed 结束帧，由代理重投 P 节点重做 prefill。客户端结束、引擎收尾与状态保存是不同步骤；v0.30.0 与 main 启用细粒度 TP 时保存失败直接中止。 `12`
- [RFork：权重远端复用机制与排错总览](concepts/rfork.md) — 新实例启动时可按地址读取兼容来源显存中的权重；借不到或读取失败时，停止 seed 服务并安全清理登记内存后可退回默认加载。本页是社区上游 vllm-ascend main（8d6180e2）RFork 专题的入口：借的步骤、常见「成功」假象、GLM 双机推演和全章四版本对照总表。
- [RFork 配置：四类端口、各项超时与可复制的启动示例](concepts/rfork-config.md) — 第二个实例想从已有实例借权重时，启动命令该多写什么。本页梳理上游 main（8d6180e2）的十三项客户端设置与四类端口：严格项中止与未知键告警、双槽端口预选与占用回退、超时与可选续租分工，以及双机端口规划和验收方法。
- [RFork 身份匹配：同模型、同布局，还要同一份分片](concepts/rfork-identity.md) — B 的每张卡凭一把 64 位十六进制 SHA-256 配对键（seed_key）向 Planner 找来源：由规范化配置指纹、目的显存登记扫出的张量结构摘要，以及分片编号和主/草稿角色共同合成。配置与结构摘要都不读取权重字节，等形状却不同内容的权重仍须部署方核实。
- [RFork 张量布局：先对齐算子要的形状，再决定搬什么](concepts/rfork-layout.md) — 新实例从老实例读权重前，要先弄清权重此刻是什么样子：开了量化或 NZ 格式，就在读之前先把自己的布局转好；否则先读取，再执行适用的后处理。 要搬的张量不只在参数表里，同名的必须一致，本机自己的工作区不搬。
- [RFork 生命周期：传完权重、交出模型、当上 seed、接请求各是一步](concepts/rfork-lifecycle.md) — B 的一个 Worker 借完权重后，传完、交出模型、还上租约当 seed、整个实例接请求是四个时刻。讲会话八个状态（含先登记的 REGISTERED）、还租约快慢重试与 400/404 各说明什么、可选 LEASE_TTL_SEC 周期续租、发布 seed 的已启动/延期/失败、回退清理与关停留下什么。
- [RFork 版本维护：上游演进脉络、历史补丁归档与升级隔离](concepts/rfork-maintenance.md) — RFork 已完成从早期工作分支到社区上游 vllm-ascend main（8d6180e2）的演进与合入。这页讲：如何核对当前运行代码与上游提交， 早期七份历史补丁与衔接差异为何曾分叉、如今怎样对应社区 PR，升级时要回看哪几页并如何隔离旧 seed 池，以及哪些事只能到真机现场确认。
- [RFork 启动：准备模型以后才借 seed，失败后先清理再重建](concepts/rfork-startup.md) — 新实例用 RFork 加载模型时，每个 Worker 先在本卡搭好模型、转好布局，再向 Planner 借 seed、按地址读权重；借不到或读失败，先清理干净再从存储普通加载。本页按十步走一遍，讲清为什么晚申请租约、两处提前离开、回退怎样清理、三类「没有可用 seed」，以及 GLM 双机第一次冷启动怎么走。
- [RFork 传输：登记空位、核对清单、分批读字节](concepts/rfork-transfer.md) — 在向 Planner 借租约之前，B 的每个 Worker 先把空位显存登记给传输引擎并绑定结构摘要；借到 seed 后，经 HTTP 拉取清单、过五道门核对，再分批同步读回字节。可恢复阶段遇错且通过安全门清理后才回退默认加载；同时说明存储保活与主/草稿共享排除边界。
- [RFork 排错：从第一条异常还原版本、阶段与资源状态](concepts/rfork-troubleshooting.md) — RFork 出错时从哪查起：借租约前登记显存失败记 destination registration failed.，借后三步失败共用 transfer failed.，缺配置或 Engram 协调失败直接中止。本页按六类现象给出首错定位、证据采集与排查步骤。
- [序列并行（SP）：让局部激活按 token 分片](concepts/sequence-parallel.md) — Megatron SP 配合 TP，让归一化、残差等区域按 token 分工；沿同一组数看清部分和怎样归约、每卡怎样计算、何时收集并交给下一次投影，并区分 Ulysses、CP 与 Ascend FlashComm1。 `15`
- [短请求优先：等待顺序与长请求公平性](concepts/short-request-first.md) — 等待的新请求按提示词长短分进短、长两条车道，每步用剩余预算接纳新请求时先取短的；被抢占或算过一部分的请求排在最前，长请求达到等待门槛可提升候选优先级，但不保证时限。它只改从哪条队里拿下一个，不改预算和切分；本部署钉住的代码里没有它，v0.26 起才有。 `12`
- [Sleep Mode：暂停推理时怎样把显存让给训练](concepts/sleep-mode.md) — Sleep Mode 在保留引擎进程的同时释放可睡眠内存池：level 1 把权重备份到 CPU，level 2 丢弃权重，两者都丢弃旧 KV cache。说明唤醒顺序、请求处理、Ascend 910B3 实测账本、多机 EP 协同休眠边界与版本差异。 `19`
- [Speculative decoding：先猜几个 token，再让主模型一次验完](concepts/speculative-decoding.md) — Speculative decoding（投机解码）先用便宜的办法猜出后面几个 token，再让主模型一次前向验证：猜对几个就多出几个，第一个猜错处换成主模型自己的答案。讲清接受规则、被拒位置的收场、为什么也可能变慢，以及 GLM 双机上 MTP 每步猜 3 个的做法与版本差异。 `17`
- [结构化输出：文法怎样在采样前屏蔽不合法的 token](concepts/structured-output.md) — 结构化输出在打分和采样之间加一道关卡：文法状态算出下一步允许的 token，其余候选的 logits 改成 −∞ 再采样。先看这个过程，再沿 GLM 双机看 bitmask 在哪个进程、哪一步算出，怎样作用到 logits，以及它和 MTP 草稿、思考阶段的配合。 `17`
- [SWA bounded replay：历史窗口丢了，为什么只重算一小段](concepts/swa-bounded-replay.md) — 用窗口为三个位置的小例子推演回放为何近似，分清 encoder 缺失恢复与 decoder 窗口准备、128/134/140 的不同口径，以及 mask/compact 一致不能证明与完整重算一致。 `19`
- [Tensor Parallel：一台机器的 8 张卡怎样合算一层](concepts/tensor-parallel.md) — 把同一层的矩阵分给多张卡：先列切，各卡算出完整数值的几列；本地激活后接行切，最后一次求和合齐结果。先用标准 Qwen3-8B TP=2 与 Qwen3-30B-A3B KV 复制拐点讲清通用规律，再对照 GLM 双机 TP8 通信与显存账。 `04`
- [UCM：把算过的前缀分三层存到显存之外](concepts/ucm.md) — UCM（Unified Cache Manager）是经 KV connector 接入 vLLM 的三层前缀缓存系统：将算好的前缀 KV 从显存逐级延伸至本机内存快取与共享持久存储，支持跨实例与跨重启复用；讲清它与 AscendStore KV Pool、LMCache 的分工，集中式与 P2P 两种 PD 站位，以及混合模型的 SupportsHMA 与 KDA 对齐边界。 `11`
- [vLLM-Ascend for RL：生成样本后，怎样安全换上新权重](concepts/vllm-ascend-for-rl.md) — RL 训练框架用 vLLM-Ascend 生成样本，再把新权重交回推理端。本页串起暂停、同卡与跨卡权重传输、训练数据返回和数值一致性，并对比 v0.30.0 / main 统一 rl_config 与多机异构 MoE 接入边界。 `19`

## 参数（param）
- [absolute_balance_threshold](params/absolute-balance-threshold-71578a0c428d.md) — STAIR 判断某层是否重新规划的绝对滞回门槛：当前均衡度（平均峰均比的倒数）跌至本值（默认 0.90，约合峰均比 1.11，合法范围 (0, 1]）及以下即放行该层进入规划，与相对门槛为“或”关系。v0.30.0 与 main 已在 MRv2 STAIR 中生效。
- [block_table_no_commit_optimize](params/block-table-no-commit-optimize-8328d0d2d00d.md) — 已移除的历史回退键：曾在 main 短暂存在一天（2026-09-23 随 MRv1 脏区提交优化引入、09-24 随该优化整体回退），v0.23.0、v0.26.0rc、v0.30.0 与 main 均无此键。当时默认 0 用增量提交的 OptimizedBlockTable，设 1 才退回整行 H2D 拷贝；新版保留该键通常启动报错。
- [c8_enable_reshape_optim](params/c8-enable-reshape-optim-8bd7e5f82c6c.md) — 曾用于将 LightningIndexer C8 缓存写入由 scatter 切换为 StoreKVBlock 的开关。v0.23/v0.26 默认 false，v0.30.0rc2 改为默认 true 并限 P 节点；v0.30.0 与 main 已移除（PR #18128），统一走 scatter。 `17`
- [combine_quant_mode](params/combine-quant-mode-2a3f7cd47997.md) — MoE MC2 combine 阶段通信量化覆盖开关：仅认整数 0/2/3/4，默认 0 让位给模型显式 comm_quant_mode，模型未提供时仅 W8A8MXFP 默认选 4。v0.30.0 与 main 可用，受硬件与非融合 MC2 路径约束。 `14 17`
- [cross_node_transfer_limit](params/cross-node-transfer-limit-06ee92260b7a.md) — STAIR 单层一轮规划里每个节点跨节点发出与接收专家搬运的各自上限：-1 不限，0 禁止跨节点，正整数按节点双向封顶。v0.30.0 与 main 已接入 MRv2，声明默认 -1；未显式指定通信器而自动回退 torch_gloo 时，仅将未显式配置的限额收紧为 1。
- [enable_async_exponential](params/enable-async-exponential.md) — 旧版采样优化开关：将随机采样用的指数分布随机数 q 提前到副流与 model forward 重叠生成。v0.23.0 默认关闭并已标记待废弃，自 v0.25.1rc1 起整体移除；v0.26.0rc 静默忽略，v0.30.0 与 main 通常拒收（可发现 vllm_omni 时告警过滤）。 `19`
- [enable_cpu_binding](params/enable-cpu-binding-f0fbd89fe35b.md) — 控制 NPU Worker 启动时是否执行基于拓扑感知或全局切片的 NUMA 亲和 CPU 绑核（默认 True）；开启 Engram 主机内存卸载时自动跳过跨节点内存迁移。
- [enable_force_eplb](params/enable-force-eplb-b7ec3661121f.md) — 压测与上限分析专用开关：开启后丢弃 MoE 路由器算出的真实 topk_ids，改为按 ep_size / ep_rank 确定的轮转专家编号，保留原 topk_weights（模型精度失效，严禁用于生产或精度评估）。默认 false，v0.30.0 与 main 均支持，与 dynamic_eplb 互斥。 `14`
- [enable_fused_mc2](params/enable-fused-mc2-782bf6f2bf48.md) — 控制 MoE 层是否把 Dispatch、路由专家 FFN 与 Combine 融合成单个通算融合大算子 FUSED_MC2（dispatch_ffn_combine 或 CANN MegaMoe）；取代旧环境变量 VLLM_ASCEND_ENABLE_FUSED_MC2，不同值对应不同融合层级并受芯片档位与并行度门控。
- [enable_matmul_allreduce](params/enable-matmul-allreduce.md) — 旧版行并行线性通算融合开关：将 RowParallelLinear 的「矩阵乘 + AllReduce」换为 npu_mm_all_reduce_base。 v0.23.0/v0.24.0rc 可用，v0.25.1rc1 起移除；v0.26 忽略，v0.30.0 与 main 通常拒收（vllm_omni 告警过滤）。 `13`
- [enable_mlapo](params/enable-mlapo-e6204d2b22cd.md) — 控制 DeepSeek MLA / SFA 注意力前序计算是否启用融合大算子 MLAPO（aclnnMlaProlog）；取代旧环境变量 VLLM_ASCEND_ENABLE_MLAPO，默认 True，并在 A2/A3 上受 PD Decode 角色与权重格式门控。
- [enable_npugraph_ex](params/enable-npugraph-ex-ffc890dd7afe.md) — 控制图编译后端是否启用 NPUGraphEx（npugraph_ex）对 FX 计算图执行编译优化并与 ACLGraph 协同；默认 True，但在 PIECEWISE / FULL_AND_PIECEWISE / NONE 图模式及不支持硬件上会被静默覆盖为 False。
- [enable_pcp_embedding_lmhead_weight_sharding](params/enable-pcp-embedding-lmhead-weight-sharding-91c5a17a08c9.md) — PCP>1 且模块匹配 embed_tokens/head 且未禁用 TP 时，按 TP×PCP 网格切分词表权重；默认 true，与同模块细粒度 TP 互斥，main 还互斥 enable_batch_sharded_sampling。
- [enable_pcp_o_proj_weight_sharding](params/enable-pcp-o-proj-weight-sharding-8528cf5af9c6.md) — PCP>1 时在加载期按 PCP 组切分输出投影权重，每卡常驻 1/pcp_size；prefill 临时 all-gather，decode 用本地片加 PCP all-reduce。v0.30.0 与 main 默认 true，覆盖 SFA-PCP 与 DSA-PCP。 `15`
- [enable_sleep_mode_extra_cleanup](params/enable-sleep-mode-extra-cleanup.md) — sleep 时额外释放 HCCL 设备侧通信组并清空 ACL 图工作区，默认关闭；v0.23/v0.26 用顶层键，v0.30.0 与 main 迁至 rl_config.sleep_mode_extra_cleanup 并引入 HCCL anchor。 `19`
- [enable_static_kernel](params/enable-static-kernel-0a7b93dc8b97.md) — 控制是否在图捕获编译期针对固定批大小预编译 Static Kernel 算子二进制（默认 False）；依赖 enable_npugraph_ex=True 且在 PIECEWISE / FULL_AND_PIECEWISE / NONE 模式下会被静默清零，同时默认级联启用 enable_super_kernel。
- [enable_super_kernel](params/enable-super-kernel-ce990e186bfa.md) — ascend_compilation_config 中的 Super Kernel 优化开关：在编译与 ACL Graph 捕获时提交优化选项与 scope，把符合条件的静态子 kernel 合并。v0.26 维护快照、v0.30.0 及 main 可用，省略时跟随 enable_static_kernel；实际生效还受图模式与硬件能力限制。 `16`
- [fuse_allreduce_rms](params/fuse-allreduce-rms.md) — 旧版 ascend_compilation_config 开关：将 Linear 的 matmul、TP AllReduce、残差加法与 RMSNorm 融成单算子；因与序列并行争抢子图而官方默认关闭（v0.23.0 实际注册逻辑存在默认值分裂），自 v0.25.1rc1 起已整体移除，v0.26 静默吞掉、v0.30.0 与 main 严格校验直接报错。 `13`
- [fuse_norm_quant](params/fuse-norm-quant-65db0ee6a4f3.md) — 控制 FX 图融合 Pass 是否将 AddRMSNorm 与随后的激活量化（动态 INT8 / 静态 INT8 / MXFP 量化）合并为单颗算子（默认 True）；消除了独立动态量化算子的额外 AIV 启动与全局内存往返开销，main 分支进一步精确锁定 INT8 与无 bias 分支。
- [fused_op_type](params/fused-op-type-fc0f5fcd7be0.md) — 曾用于切换 Sparse KV Offload decode 路径的子键（none 走四步、fused_copy_sfa 走 LIM + Copy-SFA）。仅见于 v0.30.0rc2 等过渡快照；v0.30.0 与 main 已移除该键并默认启用融合路径，传入旧键会报错。
- [gdn_internal_prefill_checkpoints](params/gdn-internal-prefill-checkpoints-50f5ac80d583.md) — main 分支新增的门控增量网络（GDN）Prefill 内部检查点开关（默认 false）：通过层能力校验的 GDN 层在该非投机 Prefill 分支统一改走检查点版 Triton 递推算子；当本步 metadata.checkpoint 非空时，再按 64 token 对齐额外导出中间递推状态与短卷积窗口供前缀缓存复用。
- [kv_pool_range_debug](params/kv-pool-range-debug-83e8b165addd.md) — main 分支用于替代旧环境变量 VLLM_ASCEND_KVPOOL_RANGE_DEBUG 的 KV Pool 审计日志开关（默认 false）：设为 true 后对 Mooncake 后端整键读写及分层 KV 传输的逐层区间与提交动作输出 [KVPOOL_RANGE_DEBUG] JSON 日志。
- [kvpp_config](params/kvpp-config-0445bd352140.md) — AscendConfig 上的冻结 KVPP 派生子配置，仅含 size 字段，由 enable_kvpp 与 TP×PCP 自动算出而非用户输入；直接写进 additional_config 会被静默剔除，v0.30.0 与 main 均支持。 `11`
- [layer_sharding](params/layer-sharding.md) — v0.23.0 的层间权重分片列表，将同构 Linear 按层号轮流常驻在组内 rank i % K，其余卡前向异步 broadcast 取回；仅限 P 节点，v0.24.0rc 起已删，v0.26 忽略、v0.30.0 与 main 拒收。 `13`
- [load_risk_quantile](params/load-risk-quantile-d89a080ba048.md) — STAIR 评估专家与卡负载风险时所用的单侧标准正态分位数：把负载记为均值 + z × 标准差（卡级风险计入同卡专家协方差），默认 0.75（z ≈ 0.674），合法范围 (0.5, 1)。只影响候选生成（副本数与摆放），不影响门槛和最终优胜筛选。v0.30.0 与 main 已接入 MRv2。
- [load_window_bins](params/load-window-bins-cc21068b082d.md) — STAIR 在分析上游 EPLB 负载窗口前按时间顺序压缩的最多分段数：默认 64，合法范围 2–256。每段保留段均负载与步数权重，后续均衡度、p95 峰均比、方差与协方差均基于压缩后的分段计算。v0.30.0 与 main 已在 MRv2 STAIR 中实际读取。
- [megamoe_shared_expert_fusion](params/megamoe-shared-expert-fusion-5a99901d47e6.md) — main 分支新增的 AscendConfig 内部派生布尔标志（默认 false）：由用户设置 enable_fused_mc2=3 自动推导置真，指示 Atlas A5 的 CANN MegaMoE 融合算子将共享专家一并并入算子内部执行，而非单独跑共享专家前向。
- [multistream_engram_overlap](params/multistream-engram-overlap-29113aa3f8fc.md) — 控制 Engram 模型是否在辅助流异步重叠哈希、查表与跨卡交换：Atlas A5 默认 true，A2 / A3 / 310P 默认 false；单步图模式为 NONE 或 FULL（含 FULL_DECODE_ONLY）时生效，PIECEWISE 分段步回退串行。
- [multistream_overlap_gate](params/multistream-overlap-gate.md) — v0.23.0 的 FlashComm3 门控多流重叠开关，把 MoE 共享专家前向与 select_experts 路由放到副流，与 prepare 阶段的动态量化及 EP All-Gather 并行；v0.24.0rc 起整套实现已删除，v0.26 静默忽略，v0.30.0 与 main 通常拒收未知键（发现 vLLM-Omni 时告警并过滤）。 `14`
- [multistream_overlap_shared_expert](params/multistream-overlap-shared-expert-8d7558953faf.md) — 控制混合 MoE 模型是否把共享专家（Shared Experts）拆到独立辅助 NPU 流上与路由专家的 Dispatch/计算/Combine 通信并发执行（默认 False）；与 enable_fused_mc2=1 互斥会被自动覆盖，与 mix_placement 互斥则直接报错。
- [placement_search_backtrack_limit](params/placement-search-backtrack-limit-82b03cef98b0.md) — STAIR 用带约束 LPT 为单个候选摆放专家副本时允许接受替代可行分支的回溯预算上限：默认 32，合法范围 0–64，每个候选单独计数；设为 0 只禁止接受替代可行选择，仍会执行首个可行选择及跳过来源不可行的试放。v0.30.0 与 main 已接入 MRv2。
- [prefetch_ratio](params/prefetch-ratio.md) — weight_prefetch_config 下的嵌套 dict，按 attn、moe、mlp 三组共五个权重分别指定「预取权重前百分之几」；仅在 v0.23.0 维护分支可用，v0.24.0rc 起随整个 weight prefetch 特性一起删除，v0.26 静默忽略，v0.30.0 与 main 通常拒收未知键（Omni 环境告警过滤），没有等价替代键。 `19`
- [动态切块配置（profiling_chunk_config）](params/profiling-chunk-config.md) — 动态切块配置（CPP）：启动期实测 prefill 延迟曲线，运行时按前缀长度反解每步 token 切块大小以缓解 PP 流水等待。默认关闭，要求 PP>1 且互斥 balance scheduling，v0.30.0 仍支持，main 已于 PR #21310 移除。 `12 13`
- [quantized_all_reduce_config](params/quantized-all-reduce-config-3cc69e492011.md) — main 分支新增的低精度规约配置（QuantizedAllReduceConfig），在 Atlas A2、TP <= 8 下对满足组大小 2–8 与形状元素门槛的 BF16 All-Reduce 同步逐末维通道缩放并压缩为对称 int8 求和，折入 enable 与 min_numel 两个子键。
- [rank_transfer_limit](params/rank-transfer-limit-99529b37d91d.md) — STAIR 单层一轮规划里每张卡换入专家与充当搬运来源的次数上限（两方向分别计数），同时截断一轮副本数调整步数。v0.30.0 与 main 声明默认 -1（不限），合法值为 -1 或正整数；未显式指定通信器而自动回退 torch_gloo 时，未显式填写的限额会自动收紧为 1。
- [relative_balance_threshold](params/relative-balance-threshold-bcbc40e7dc87.md) — STAIR 判断某层是否重新规划的相对滞回门槛：当前平衡度 ÷ 上次提交摆法时预测的平衡度 ≤ 本值（默认 0.95，合法范围 (0, 1]）即放行该层，与绝对门槛为“或”关系；从未提交过或锚点为空/NaN 的非零负载层直接放行。v0.30.0 与 main 已在 MRv2 STAIR 中生效。
- [replica_search_beam_size](params/replica-search-beam-size-6556d1650a62.md) — STAIR 副本数搜索的束宽：每段展开后保留的最多候选状态数、最终生成的目标副本数上限，以及真正进入带约束 LPT 摆放的候选上限；默认 64，合法范围 1–128。注意设为 1 时唯一位置会被强制保留的“份数不变”占满，等于关闭副本数调整。v0.30.0 与 main 已接入 MRv2。
- [replica_search_num_stages](params/replica-search-num-stages-e4b10925ff97.md) — STAIR 分阶段副本数搜索把按风险降序排列的专家切成的阶段组数：前面各组逐段探索额外副本预算，最后一组贪心补齐；默认 4，合法范围 1–8，实际组数取配置值与专家数的较小者，设为 1 时目标退化为纯贪心。v0.30.0 与 main 已接入 MRv2。
- [replica_search_radius](params/replica-search-radius-cd3118b5aae5.md) — STAIR 分阶段副本数搜索中每段的预算试探半径：以贪心分配给该组的额外副本位个数为中心，向少与多两侧各试至多本值个取值并按可行区间裁剪；默认 8，合法范围 0–32，设为 0 只试贪心中心预算（不关闭 EPLB）。v0.30.0 与 main 已接入 MRv2。
- [runtime_config](params/runtime-config-abb228bbf148.md) — main 分支新增的 Runtime Guard 在线控制面启动覆盖字典（additional_config.runtime_config），在进程启动时叠加到默认配置并覆写 runtime_config.json，统一管理异常检测器、水位线 dump、动态日志级别、指标粒度与事故报告；配套路径键 runtime_config_path 一并折入本页。
- [runtime_config_hot_reload](params/runtime-config-hot-reload-9c9ab794933a.md) — main 分支新增的 Runtime Guard 仅启动期热重载开关（默认 false）：设为 true（或 1）后以固定 3.0 秒周期监听 runtime_config.json 变更，并在末级 PP 的 TP 组内通过步进总线同步，无需重启即可动态切换日志、指标、检测器与手动 dump。
- [sfa_dcp_force_tmajor_restore](params/sfa-dcp-force-tmajor-restore-6d9c266d3ece.md) — SFA-DCP 解码路径上 query gather 后的布局对照/回退开关：默认 false 保留 strided view，设 true 在恢复视图尚不连续时强制调用 .contiguous() 还原 t-major 连续存储。v0.30.0 与 main 保留，v0.23.0 与 v0.26.0rc 静默忽略；含 prefill 批次或开启 DSA-CP 时不生效。 `15`
- [shared_engram](params/shared-engram-31bf0d820403.md) — main 分支新增的跨实例共享主机 Engram 词表池配置（SharedEngramConfig），支持 Atlas A3（MemFabric BM 共享主机内存）与 Atlas A2 / A5（HIXL RDMA / UB 按需拉取选中行）两类后端，折入 backend、endpoint、capacity 等六个子键。
- [size](params/size-40a1c2ca47b8.md) — KVPPConfig 唯一字段：KVPP 将单个 PP stage 上的层缓存划分给多少张卡，int 类型、默认 1（关闭），开启 enable_kvpp 后按 TP × PCP 自动推导且对象冻结，用户不能直接写入。v0.23.0 与 v0.26.0rc 无此字段，v0.30.0 与 main 保留并由 PCP × TP 组内 rank 判定层归属。 `11`
- [stair_config](params/stair-config-cca9e594a052.md) — additional_config.eplb_config 下给 MRv2 STAIR（StairEplbPolicy）调参的嵌套字典，十个数值键分管负载窗口压缩、滞回重排门槛、风险分位数、副本数搜索、搬运上限与有界回溯。v0.30.0 与 main 已接入 MRv2 并默认启用 stair 策略，未指定通信器回退 Gloo 时自动收紧未显式配置的搬运限额。
- [use_fused_overlap](params/use-fused-overlap-75a180fff6ab.md) — Sparse KV Offload 的融合重叠 decode 开关，位于 additional_config.sparse_kv_offload_config，默认 false；开启后把未命中 KV 的 H2D 搬运与 SFA 注意力计算放进同一流水线，并更新设备侧选择缓存。v0.23/v0.26 无此键，v0.30.0 与 main 上开启时自动切离默认的 Copy-SFA 路径。 `11`
- [use_layerwise](params/use-layerwise-b475778cd352.md) — AscendStoreConnector 的逐层 KV 存取开关，位于 --kv-transfer-config 的 kv_connector_extra_config，默认 false；开启后按层搬运 KV，并在含整图配置下改用 PIECEWISE。 `11`
- [weight_nz_mode](params/weight-nz-mode-b9cf06865b95.md) — 控制模型线性层与 MoE 权重是否转换为昇腾专用 FRACTAL_NZ 分形排布（0 禁用、1 仅量化权重、2 含浮点权重）；默认 1 会在 Sleep Mode 唤醒或 RL 权重更新时触发报错，需显式设为 0。
- [weight_prefetch_config](params/weight-prefetch-config.md) — v0.23.0 的权重预取子配置，在独立流上把 linear 权重提前从 HBM 搬进 L2 cache 与 vector 计算重叠；v0.24.0rc 起已删除，v0.26 忽略，v0.30.0 与 main 通常拒收（Omni 告警过滤）。 `19`

## 来源（source）
- [问答记录：Block Table 里的块什么时候分配、什么时候回收](sources/answer-fbdf834736fd6584fd523555c449c21fa1c755b9e992cf949c98cd86e147a1ad.md) — 一次问答的归档：块表里既不分配也不回收，分配与回收在上游 EngineCore 进程的 KVCacheManager / BlockPool 里，块表只事后记账。算例是当时的 Qwen3-0.6B 单卡旧例，不是 GLM 双机实测；机制说法已按钉住源码补核。 `11`
- [Ascend 910B3 真机实测与六大劣化来源基线（v0.30.0）](sources/ascend-910b3-measured-baseline.md) — 归档单卡与八卡 Ascend 910B3（昇腾软件栈 CANN 9.1.0、vllm-ascend 0.30.0 正式版 c09d3e20）实测快照、算子与通信剖析、显存对账及六类劣化证据；main（8d6180e2）仅作局部源码对照。 `10 15`
- [AscendConfig 四版本来源摘要](sources/ascend-config-version-source.md) — 归档四个历史固定快照（2c59ff10、2ed6cbba、baa023ad、7d825229）中共享专家开关、动态分块设置与配置缓存的取值差异。页内所称历史 main 快照专指 baa023ad，现行 v0.30.0（c09d3e20）与 main（8d6180e2）规则见配置体系与运行时调优页。 `10`
- [GLM-5.3-Flash：模型配置与官方双机来源基线](sources/glm-5-3-flash-baseline.md) — 固定 GLM 主线的模型配置、双机教程、控制流与执行侧提交，区分配置、源码推导、量化假设和镜像证据；最终安装产物与权重配套仍待核实，尚未实机部署。
- [GLM 稠密 MLP 固定版本源码摘录](sources/glm-mlp-version-source.md) — 归档早期开发快照（baa023ad）与 v0.30.0rc2（7d825229）中 Glm5NextMLP 的固定源码摘录，记录激活限制与序列并行设置，并与历史 GLM 双机基线（db701c1f）区分。现行提交待补核后再登记 verified。 `10`
- [RFork 官网核读：原图、核心章节与上游演进差异](sources/rfork-official-guide.md) — 对照社区上游 main（8d6180e2）官方指南、v0.30.0（c09d3e20）与历史旧指南快照（baa023ad），说明身份、端口、租约、绕过条件与布局协议的演进差异，避免把移动的 latest 或过时模型表当成现行验收证明。
- [v0.30.0rc2 的版本基线与阅读边界](sources/v030rc2-baseline.md) — 归档历史 v0.30.0rc2（7d825229）快照及配套 vLLM（ced6857a）的阅读边界，区分 PCP、DCP、DSA-CP、执行器与 GLM 例外基线；当前全站默认主基线已升级为 v0.30.0 正式版（c09d3e20）。 `10 15`

## PR（pr）
- [[Refactor] remove layer sharding](sources/pr-11953.md) — vllm-ascend PR #11953（2026-07-15 合并）的归档：删除 layer_sharding。 v0.24.0rc1 是已核标签中最早包含这次删除的版本；v0.23 维护分支和本站 GLM 钉住的 db701c1f 上它还在，GLM 双机混部不适用。 `21`

## 按章节

### 10 引擎架构与插件机制
- [API server 入口：一个 HTTP 请求怎样变成引擎里的请求](concepts/api-server-entry.md)
- [Ascend 910B3 真机实测与六大劣化来源基线（v0.30.0）](sources/ascend-910b3-measured-baseline.md)
- [Ascend 配置：三个地方能写，哪个值真的生效](concepts/ascend-config-system.md)
- [AscendConfig 四版本来源摘要](sources/ascend-config-version-source.md)
- [Patch 机制：昇腾怎样在运行时换掉 vLLM 的函数和类](concepts/ascend-patch-system.md)
- [引擎有哪几个进程：API server、EngineCore 与 Worker](concepts/engine-processes.md)
- [GLM 稠密 MLP 固定版本源码摘录](sources/glm-mlp-version-source.md)
- [Model Runner V2：常驻设备缓冲、异步调度与从可选到统一的执行引擎演进](concepts/model-runner-v2.md)
- [NPUPlatform：配置校验与设备实现选择](concepts/npu-platform.md)
- [插件发现与模型注册](concepts/platform-plugin-registration.md)
- [v0.30.0rc2 的版本基线与阅读边界](sources/v030rc2-baseline.md)
- [vllm-ascend 如何接入 vLLM](concepts/vllm-ascend-overview.md)
- [EngineCore：vLLM 里一圈一圈推着请求往前走的循环](concepts/vllm-engine-core.md)
- [Platform：硬件适配的接口契约](concepts/vllm-platform-interface.md)
- [vLLM V1 的形状：请求、调度计划和执行结果怎样在组件之间循环](concepts/vllm-v1-shape.md)

### 11 KV cache 内存系统
- [问答记录：Block Table 里的块什么时候分配、什么时候回收](sources/answer-fbdf834736fd6584fd523555c449c21fa1c755b9e992cf949c98cd86e147a1ad.md)
- [Block Table：请求里的第几个位置，落在缓存池的哪一格](concepts/block-table.md)
- [宿主机内存底座与静态大页：从 HugeTLB 锁页、THP 抖动到分配器调优](concepts/host-memory-and-hugepages.md)
- [KV cache CPU offload：缓存在主机内存多存一份，用到时搬回显存](concepts/kv-cache-cpu-offload.md)
- [Layerwise KV offload：KV cache 一层一层搬，边算边搬](concepts/kv-cache-layerwise-offload.md)
- [KV cache 量化：以 INT8 C8 为例，历史怎样存窄再读回](concepts/kv-cache-quantization.md)
- [Sparse KV offload：历史放主机，每步只搬这次要读的几行](concepts/kv-cache-sparse-offload.md)
- [KV cache 规格：每层的状态怎样换算成页、编进缓存组](concepts/kv-cache-spec.md)
- [KV Pool：把算过的开头存进外部池，别的实例也能取回](concepts/kv-pool.md)
- [kvpp_config](params/kvpp-config-0445bd352140.md)
- [LMCache：接在引擎外面的一层 KV 缓存](concepts/lmcache.md)
- [多模态视觉编码与特征缓存：ViT 分块图捕获与 EncoderCacheManager](concepts/multimodal-encoder-cache.md)
- [Prefix caching：相同的开头只算一次，靠什么认](concepts/prefix-caching.md)
- [W8A8 与 Ascend 量化：怎样压到 8 位、按层与硬件怎么选路](concepts/quantization.md)
- [量化验收：怎样判断省了内存、保住质量、真正提速](concepts/quantization-evaluation.md)
- [量化方法与校准：PTQ、QAT、AWQ、GPTQ 怎样选择](concepts/quantization-methods.md)
- [Recompute CPU Offload：D 节点被抢占的请求，KV 先存主机、排回来再搬回](concepts/recompute-cpu-offload.md)
- [size](params/size-40a1c2ca47b8.md)
- [ND 与 NZ：张量的数值没变，内存里怎样重新排列](concepts/tensor-layout.md)
- [UCM：把算过的前缀分三层存到显存之外](concepts/ucm.md)
- [use_fused_overlap](params/use-fused-overlap-75a180fff6ab.md)
- [use_layerwise](params/use-layerwise-b475778cd352.md)
- [KV 块分配：块从池里借出、共享、归还](concepts/vllm-kv-block-allocation.md)

### 12 Scheduler 与调度策略
- [Async scheduling：趁卡在算，先把下一步排好](concepts/async-scheduling.md)
- [Balance Scheduling：一组顶满，各组一起停收新请求](concepts/balance-scheduling.md)
- [Batch-Job-Aware Scheduler：先给正在生成的请求留块，再按作业接新请求](concepts/batch-job-aware-scheduler.md)
- [DyntraLB：D 端各 DP 组按 KV 块数换人，少等最重的组](concepts/dyntra-lb.md)
- [动态切块配置（profiling_chunk_config）](params/profiling-chunk-config.md)
- [Recompute CPU Offload：D 节点被抢占的请求，KV 先存主机、排回来再搬回](concepts/recompute-cpu-offload.md)
- [RecomputeScheduler：D 节点块不够时，被让出的请求退回 P 重算](concepts/recompute-scheduler.md)
- [短请求优先：等待顺序与长请求公平性](concepts/short-request-first.md)
- [Scheduler：每一步给哪些请求算几个 token](concepts/vllm-scheduler.md)

### 13 并行 I：TP / PP / DP
- [大规模推理集群基础设施：机柜、双平面网络、共享存储与权重分发](concepts/cluster-infrastructure-and-storage.md)
- [昇腾多实例集群部署与路由：DP 外部拉起、前缀感知分发与优雅摘流](concepts/cluster-serving.md)
- [DP 请求路由：新请求派给哪一个 DP 组](concepts/dp-request-routing.md)
- [动态分块流水线：按预计耗时切 prefill 块](concepts/dynamic-chunked-pp.md)
- [enable_matmul_allreduce](params/enable-matmul-allreduce.md)
- [细粒度 TP：为特定模块选择分片组](concepts/fine-grained-tp.md)
- [fuse_allreduce_rms](params/fuse-allreduce-rms.md)
- [我们的部署：两台机器 16 张卡上的 GLM-5.3-Flash](concepts/glm-5-3-flash-two-node.md)
- [HCCL buffer：通信缓冲怎样配置与占用显存](concepts/hccl-buffer.md)
- [KVPP：KV cache 按层分给各卡常驻，算到时整层广播](concepts/kvpp.md)
- [layer_sharding](params/layer-sharding.md)
- [动态切块配置（profiling_chunk_config）](params/profiling-chunk-config.md)

### 14 并行 II：EP / DPA / EPLB / large-scale EP
- [combine_quant_mode](params/combine-quant-mode-2a3f7cd47997.md)
- [enable_force_eplb](params/enable-force-eplb-b7ec3661121f.md)
- [EPLB：按实测热度调整专家放在哪张卡](concepts/eplb.md)
- [大规模 EP：请求路由、专家域与跨机通信](concepts/large-scale-ep.md)
- [MoE 通信调度状态机与运行期权重重切分：AllGather / MC2 / Fused MC2 / MegaMoe / AllToAll 与 WeightSwitchMixin](concepts/moe-comm-dispatch.md)
- [multistream_overlap_gate](params/multistream-overlap-gate.md)

### 15 并行 III：SP / CP / PCP / DCP
- [Ascend 910B3 真机实测与六大劣化来源基线（v0.30.0）](sources/ascend-910b3-measured-baseline.md)
- [上下文并行（CP）：怎样分位置，又怎样算完整 attention](concepts/context-parallel.md)
- [enable_pcp_o_proj_weight_sharding](params/enable-pcp-o-proj-weight-sharding-8528cf5af9c6.md)
- [序列并行（SP）：让局部激活按 token 分片](concepts/sequence-parallel.md)
- [sfa_dcp_force_tmajor_restore](params/sfa-dcp-force-tmajor-restore-6d9c266d3ece.md)
- [v0.30.0rc2 的版本基线与阅读边界](sources/v030rc2-baseline.md)

### 16 Graph mode 与 kernel
- [ACL Graph：捕获、批形状与重复执行](concepts/acl-graph.md)
- [昇腾 950：两张卡怎样接着把工作做完](concepts/ascend-950-execution-interconnect.md)
- [昇腾算子下发流水与运行时调优：TASK_QUEUE_ENABLE、跨流显存复用与容器设备栈](concepts/ascend-runtime-and-tuning.md)
- [注意力后端：模型机制、状态布局与设备实现的连接](concepts/attention-backend-family.md)
- [批不变性：相同输入为何会随同批请求改变结果](concepts/batch-invariance.md)
- [CPU 绑核：线程亲和性与 NUMA 局部性](concepts/cpu-binding.md)
- [新模型适配与自定义算子开发实战：权重映射、量化注册与三条 NPU 算子路径](concepts/dev-new-model-and-custom-op.md)
- [enable_super_kernel](params/enable-super-kernel-ce990e186bfa.md)
- [graph mode：录一次执行次序，之后整串回放](concepts/graph-mode-layer.md)
- [多模态视觉编码与特征缓存：ViT 分块图捕获与 EncoderCacheManager](concepts/multimodal-encoder-cache.md)
- [编译图融合：把相邻两步合成一个算子，再分档复用执行](concepts/npugraph-ex.md)
- [从算子到 AI Core：分工、融合与分块](concepts/op-to-ai-core.md)
- [算子与 kernel：从数学语义到设备实现](concepts/ops-and-kernels.md)

### 17 量化与 speculative decoding
- [c8_enable_reshape_optim](params/c8-enable-reshape-optim-8bd7e5f82c6c.md)
- [combine_quant_mode](params/combine-quant-mode-2a3f7cd47997.md)
- [LoRA：低秩更新与多适配器推理](concepts/lora.md)
- [Speculative decoding：先猜几个 token，再让主模型一次验完](concepts/speculative-decoding.md)
- [结构化输出：文法怎样在采样前屏蔽不合法的 token](concepts/structured-output.md)

### 18 PD / EPD 分离与 KV 传输
- [EPD 分离（多模态编码器 / Prefill / Decode 三池解耦）：ECConnector 缓存交接与独立扩缩](concepts/epd-disaggregation.md)
- [Layerwise KV offload：KV cache 一层一层搬，边算边搬](concepts/kv-cache-layerwise-offload.md)
- [Mooncake 连接器：先对好块号，再按层搬历史状态](concepts/mooncake-connector.md)
- [PD 分离：prefill 与 decode 分给两组实例时怎样交接历史](concepts/pd-disaggregation.md)

### 19 性能工程
- [AISBench 与 EvalScope 实战：压测模式、指标口径对齐与精度基线评测](concepts/aisbench-and-evalscope.md)
- [昇腾 950：一块数据怎样少绕路、少等候](concepts/ascend-950-architecture.md)
- [昇腾算子下发流水与运行时调优：TASK_QUEUE_ENABLE、跨流显存复用与容器设备栈](concepts/ascend-runtime-and-tuning.md)
- [大规模推理集群基础设施：机柜、双平面网络、共享存储与权重分发](concepts/cluster-infrastructure-and-storage.md)
- [昇腾多实例集群部署与路由：DP 外部拉起、前缀感知分发与优雅摘流](concepts/cluster-serving.md)
- [DeepSeek 生产实践：一条请求怎样走过整套服务](concepts/deepseek-serving-case.md)
- [DeepSeek-V4.1-Flash：长历史怎样少存、少重算](concepts/deepseek-v4-1-flash.md)
- [DFlash 到 DSpark：从块扩散并行起草到马尔可夫修正与动态验证预算](concepts/dspark.md)
- [enable_async_exponential](params/enable-async-exponential.md)
- [enable_sleep_mode_extra_cleanup](params/enable-sleep-mode-extra-cleanup.md)
- [推理测量：怎样知道服务真的变快了](concepts/inference-benchmarking.md)
- [容量与恢复：平时够用，为什么出故障就排长队](concepts/inference-capacity-and-reliability.md)
- [输出异常排查：同样的问题，回答为什么变了](concepts/inference-correctness-troubleshooting.md)
- [性能分析：设备到底在算，还是在等](concepts/inference-performance-analysis.md)
- [性能排障：找到等待以后，怎样选优化办法](concepts/inference-performance-troubleshooting.md)
- [推理性能分析：为什么回答到一半会停顿](concepts/inference-performance-walkthrough.md)
- [推理排障入口：先找到问题发生在哪一步](concepts/inference-troubleshooting.md)
- [msprobe 逐层精度对齐与输出异常定位：从张量转储到算子分歧隔离](concepts/msprobe-accuracy-debug.md)
- [Netloader Guide：新实例怎样从已有 NPU 接过权重](concepts/netloader-guide.md)
- [prefetch_ratio](params/prefetch-ratio.md)
- [量化验收：怎样判断省了内存、保住质量、真正提速](concepts/quantization-evaluation.md)
- [量化方法与校准：PTQ、QAT、AWQ、GPTQ 怎样选择](concepts/quantization-methods.md)
- [Sleep Mode：暂停推理时怎样把显存让给训练](concepts/sleep-mode.md)
- [SWA bounded replay：历史窗口丢了，为什么只重算一小段](concepts/swa-bounded-replay.md)
- [v0.30.0 正式版升级与避坑清单：废弃环境变量、默认行为变更与迁移对照](concepts/v030-release-baseline.md)
- [vLLM-Ascend for RL：生成样本后，怎样安全换上新权重](concepts/vllm-ascend-for-rl.md)
- [weight_prefetch_config](params/weight-prefetch-config.md)

### 20 读源码
- [新模型适配与自定义算子开发实战：权重映射、量化注册与三条 NPU 算子路径](concepts/dev-new-model-and-custom-op.md)
- [怎样读 vllm-ascend 源码：先抓请求主线，再带着问题追到实现](concepts/reading-vllm-ascend.md)
- [源码目录地图：把文件放回推理架构](concepts/vllm-ascend-repo-map.md)

### 21 PR 影响分析
- [[Refactor] remove layer sharding](sources/pr-11953.md)

### 00 从一次对话开始：推理到底在算什么
- [多条请求：在官方双机部署上一步怎样装下它们](concepts/concurrent-requests.md)
- [认识 GLM-5.3-Flash：模型长什么样，每种层从哪里来](concepts/glm-5-3-flash.md)
- [阅读指南：这个知识库讲什么，按什么顺序读](concepts/learning-guide.md)
- [一条请求：在官方双机部署上从提示词走到回答结束](concepts/one-request.md)

### 01 Token、Embedding 与向量
- [容器镜像、核心环境变量与 vllm serve 最小起服务清单](concepts/ascend-env-and-serve.md)
- [新模型上线标准流程：核对兼容版本、识别仍维护的部署指南与权重选型](concepts/ascend-model-onboarding.md)
- [Embedding：按编号查表取出 token 的向量](concepts/embedding.md)
- [读懂 HuggingFace 模型目录与 config.json：从字段认清架构、显存与坑点](concepts/hf-model-anatomy.md)
- [多模态视觉编码与特征缓存：ViT 分块图捕获与 EncoderCacheManager](concepts/multimodal-encoder-cache.md)
- [多模态推理与视觉编码基础：Patch 展开、M-RoPE、ViT 数据并行与两级编码缓存](concepts/multimodal-inference.md)
- [一次请求全景鸟瞰：从输入文字到逐词生成](concepts/request-overview.md)

### 02 矩阵乘法与张量形状
- [Attention 与 Q/K/V：当前位置怎样从历史里取信息](concepts/attention-qkv.md)
- [GQA：几个查询头共读一组 K、V，省下什么、付出什么](concepts/gqa.md)
- [矩阵乘与权重：从输入向量到输出表示](concepts/matmul-and-weights.md)
- [Token 与分词：从文本消息、chat_template 到模型编号序列](concepts/token.md)

### 03 一层 Transformer 怎样更新表示
- [Chunked prefill：长提示词分几步算完，正在生成的请求不被卡住](concepts/chunked-prefill.md)
- [Continuous Batching（连续批处理）](concepts/continuous-batching.md)
- [KV cache：新 token 留下历史，下一步接着读](concepts/kv-cache.md)
- [层与隐藏表示：hidden 如何沿残差流穿过每一层](concepts/layers-and-hidden.md)
- [lm_head：把最后的隐藏向量变成每个 token 的分数](concepts/lm-head.md)
- [MLP、residual 与 RMSNorm：一个子层怎样更新 hidden](concepts/mlp-residual-norm.md)
- [PagedAttention（分页注意力）](concepts/paged-attention.md)
- [Prefill 与 Decode：提示词怎样处理，回答怎样接着往下写](concepts/prefill.md)

### 04 Attention 深入
- [AI Core：计算单元与数据搬运](concepts/ai-core.md)
- [FlashAttention 与昇腾注意力算子族：片上 Tiling、Online Softmax 与 FA / FIA / PA / FA3 选路](concepts/ascend-flash-attention.md)
- [注意力代价：容量、计算与访存](concepts/attention-cost.md)
- [通信基础：rank 之间怎样交换和归约张量](concepts/collective-communication.md)
- [Data parallel：请求怎样分进两组，空闲的组为什么陪跑](concepts/data-parallel.md)
- [Expert parallel：16 张卡怎样分专家、发 token、收结果](concepts/expert-parallel.md)
- [昇腾四族硬件体系：NPU、板卡、服务器与超节点](concepts/hardware-devices.md)
- [线性注意力与门控增量法则：用定长矩阵状态替代逐词 KV 历史](concepts/linear-attention.md)
- [BF16、INT8、FP8 与 FP4：位数一样，数值为什么不一样](concepts/low-precision-formats.md)
- [存储层级与数据搬运：从 SSD、DRAM、HBM 到 L2 与片上 SRAM](concepts/memory-hierarchy-and-data-movement.md)
- [MLA：历史压成一条潜向量，用时再展开](concepts/mla.md)
- [流水线并行（PP）：层分段、状态交接与气泡](concepts/pipeline-parallel.md)
- [Roofline 模型与性能三角：算力墙 vs 带宽墙与算术强度拐点](concepts/roofline-and-metrics.md)
- [RoPE：用旋转编码位置，让位置影响只取决于相隔多远](concepts/rope.md)
- [稀疏注意力：先挑位置，再只读这些位置](concepts/sparse-attention.md)
- [Tensor Parallel：一台机器的 8 张卡怎样合算一层](concepts/tensor-parallel.md)

### 05 Prefill 与 Decode
- [KV cache 显存预算：启动时怎样一项项扣出来](concepts/kv-cache-memory-profiling.md)
- [NPUWorker 启动：一张卡按什么顺序准备好接请求](concepts/npu-worker-lifecycle.md)
- [Pooling 与非自回归推理：Embedding / Reranker / 生成式评分与 Whisper ASR](concepts/pooling-and-non-ar.md)
- [Sampling：从词表分数里定下一个 token](concepts/sampling.md)
- [高阶采样、惩罚项、Beam Search 与 Logprobs：vLLM V1 采样流水线与昇腾快慢路径](concepts/sampling-advanced.md)

### 06 MoE
- [vllm serve 核心参数全分支调优指南：显存水位、批预算 6 分支与图编译联动](concepts/core-cli-params.md)
- [MoE：一层里放很多专家，每个 token 只用几个](concepts/moe.md)

### 07 昇腾 NPU 剖面
- [AI QoS：共享链路拥塞时，哪类流量先走](concepts/ai-qos.md)
- [昇腾 950：一块数据怎样少绕路、少等候](concepts/ascend-950-architecture.md)
- [昇腾算子下发流水与运行时调优：TASK_QUEUE_ENABLE、跨流显存复用与容器设备栈](concepts/ascend-runtime-and-tuning.md)
- [CANN 与 HCCL：计算、通信和物理链路](concepts/cann-hccl.md)
- [主机内存与显存：数据现在放在哪](concepts/device-memory.md)
- [Engram 条件记忆：N-gram 哈希查表与 Host DRAM / RDMA 共享](concepts/engram-conditional-memory.md)
- [宿主机内存底座与静态大页：从 HugeTLB 锁页、THP 抖动到分配器调优](concepts/host-memory-and-hugepages.md)
- [存储层级与数据搬运：从 SSD、DRAM、HBM 到 L2 与片上 SRAM](concepts/memory-hierarchy-and-data-movement.md)
- [ND 与 NZ：张量的数值没变，内存里怎样重新排列](concepts/tensor-layout.md)

### 08 服务器与机柜
- [CANN 与 HCCL：计算、通信和物理链路](concepts/cann-hccl.md)
- [大规模推理集群基础设施：机柜、双平面网络、共享存储与权重分发](concepts/cluster-infrastructure-and-storage.md)

### 09 一次请求的硬件旅程
- [AI QoS：共享链路拥塞时，哪类流量先走](concepts/ai-qos.md)
- [注意力后端：模型机制、状态布局与设备实现的连接](concepts/attention-backend-family.md)
- [CANN 与 HCCL：计算、通信和物理链路](concepts/cann-hccl.md)
- [主机内存与显存：数据现在放在哪](concepts/device-memory.md)
- [NPUModelRunner：每张卡上把一步计划跑成 token 的执行者](concepts/npu-model-runner.md)
- [准备输入：把一步的请求计划拼成模型能吃的几张表](concepts/prepare-inputs-flow.md)
- [一条请求的代码路径：七站各在哪个进程、经过哪些函数](concepts/request-call-chain.md)
- [请求收尾：一条请求结束或被中止后，它占的东西怎样一件件还回去](concepts/request-teardown.md)
- [流式输出：token 编号怎样变成一段段推给客户端的文字](concepts/streaming-output.md)
