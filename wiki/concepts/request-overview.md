---
id: request-overview
legacyAnchors:
  接下来怎么读按目录分组从单卡积木走到双机实战: 接下来怎么读按四幕主线从单层积木走到生产全案
  怎么开: 控制参数与单卡起步配方
title: 穿过模型全景：一句文字怎样在模型内部算完两轮、选出下一个词
type: concept
origin: direct
summary: >-
  不引入多机并行与混合模型术语，用一个 6 词教学小词表从头到尾跟完一条请求「我喜欢 → 猫。」的两轮（Prefill 与 Decode）、四件事，以及「Host CPU — HBM 显存 — AI Core」三块硬件地盘的配合。
aliases:
  - 一次请求全景鸟瞰：从输入文字到逐词生成
  - 一次请求全景鸟瞰
  - 请求鸟瞰
  - 推理全流程鸟瞰
  - request overview
  - 两轮四件事
chapters:
  - '01'
order: 5
sources:
  - 'vllm@ced6857a:docs/models/supported_models.md#L1-L60'
  - 'vllm@ced6857a:vllm/renderers/hf.py#L753-L840'
  - 'vllm@ced6857a:vllm/tokenizers/hf.py#L115-L150'
  - 'vllm@ced6857a:vllm/v1/engine/input_processor.py#L440-L545'
  - 'vllm@ced6857a:vllm/v1/engine/detokenizer.py#L96-L135'
  - 'vllm@ced6857a:vllm/v1/engine/core.py#L589-L620'
  - 'vllm@ced6857a:vllm/v1/core/sched/scheduler.py#L561-L573'
  - 'vllm@ced6857a:vllm/v1/core/sched/utils.py#L94-L136'
  - 'vllm@ced6857a:vllm/model_executor/layers/vocab_parallel_embedding.py#L510-L575'
  - 'vllm@ced6857a:vllm/model_executor/layers/logits_processor.py#L58-L120'
  - 'vllm@ced6857a:vllm/model_executor/layers/attention/attention.py#L485-L530'
  - 'vllm@ced6857a:vllm/model_executor/layers/layernorm.py#L37-L105'
  - 'vllm@ced6857a:vllm/model_executor/layers/activation.py#L116-L155'
  - 'vllm@ced6857a:vllm/v1/sample/sampler.py#L244-L304'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/model_runner_v1.py#L1638-L1680'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/model_runner_v1.py#L2633-L2646'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ops/vocab_parallel_embedding.py#L542-L631'
  - 'https://huggingface.co/Qwen/Qwen3-8B/raw/main/config.json'
  - 'https://huggingface.co/Qwen/Qwen3-30B-A3B/raw/main/config.json'
verified:
  - releases/v0.30.0
evidence: C
relations: []
contradicts: []
updated: '2026-12-07'
---

## 一条请求进出模型，总共走哪两轮、四件事

**在普通自回归（causal decoder）大语言模型中，处理一条请求从头到尾只是反复做同一套四步循环。四步依次是：切词查出向量、逐层结合前文加工向量、拿末行向量给词表打分选号、判断继续或停止并还原成文字。**

你向推理服务发送一句提示词（prompt），模型不会一口气“变”出整段回答，而是一次选出一个词（token），再接在后面作为下一轮新输入。本库后续以 `vllm-ascend` `v0.30.0`（配套上游 `vllm`）为主基线；真实模型常有十几万词表条目和数千维向量。为看清主线，本页与后续[嵌入](embedding.md)、[输出头 lm_head](lm-head.md)、[采样](sampling.md)共用一套缩到最小的**教学人为设定**（1 字/词切分、6 词词表与 4 维向量仅作示意，不代表真实分词器或权重）；想在三维空间里逐步观察张量穿过整座模型，也可以随时配合 [模型探索 3D 场景](#/model?view=play) 联动观看：

- **教学小词表（共 6 个词）**：0 号「我」、1 号「你」、2 号「喜欢」、3 号「猫」、4 号「看」、5 号「。」（5 号「。」在本例中只是普通句号标点词；真实模型词表里还会单独设专门的结束符 `eos_token_id`）。
- **教学张量规格**：每个词查表后对应一排 4 个浮点数（隐藏维度宽度为 `4`），模型只看 1 层；至于每一排 4 个小数具体怎样相乘相加，留到后续单块积木页再展开手算，本页只盯住编号、张量行数和词表分数怎样一步步流转。
- **教学请求设置**：用户输入提示词 `"我喜欢"`，采用**贪心采样**（`temperature = 0`，每轮固定选得分最高的那一项），并设置最多生成 2 个词（`max_tokens = 2`）。

在这套设定下，`"我喜欢"` 进来、`"猫。"` 出去，一共走**两轮前向计算**，每轮内部都按顺序做完**四件事**。下面的立体拆解剖面把两轮传送带、跨轮 `KV cache` 槽位与首尾输出头放进同一张视图：

```wiki-diagram
file: request-plate-two-rounds
```

顺着剖面图右上角引线 **③** 看，最容易踩坑的地方只有一个：**第 1 个输出词「猫」（3 号）是在第 1 轮（Prefill，预填充）末尾，由提示词最后一个位置（位置 1「喜欢」）给词表打分直接选出的，不用等第 1 步 Decode！** 第 2 轮（Decode，逐词生成）送进模型的已经是刚生成的「猫」（位置 2），它复用第 1 轮存进 `KV cache` 的历史状态，算出第 2 个输出词「。」（5 号），达到 `max_tokens = 2` 后停机。

下面我们顺着编号、张量行数和词表得分的变化，把这两轮的四件事逐件拆开看清。

## 第 1 件事：把文字切成编号，再按编号查出向量

**模型内部的矩阵乘法只认一排排浮点数，不认汉字和字母；因此请求进门的第一步，是先由分词器（tokenizer）把提示词切成词表里的整数编号，再按编号去嵌入表（embedding table）里把对应那一行浮点数取出来。**

为什么不能直接拿整数编号 `0`、`2`、`3` 去跟权重相乘？因为编号只是词表目录里的“门牌号”：2 号「喜欢」并不是 1 号「你」的两倍，0 号「我」乘任何数更会直接变成 0。要让模型比较词义、组合上下文，必须给每个编号配一排可独立调整的浮点数，这就是它的嵌入向量。整张 6 词词表合起来就是一张 6 行、每行 4 个数的嵌入表 `E`（具体数值查表算例见 [token](token.md) 与 [embedding](embedding.md)）：

```wiki-diagram
file: request-fig-tokenizer-embed
```

如上图右栏所示，第 1 轮（Prefill）收到 `"我喜欢"` 时，分词器先切成两个位置：位置 0「我」（`0` 号）和位置 1「喜欢」（`2` 号），得到 `[0, 2]`。接着模型不做乘加，只按行号 `0` 和 `2` 从 6 行嵌入表 `E` 抽出第 0 行 `x₀` 与第 2 行 `x₁`，拼成 `2` 行 `4` 列（`[2, 4]`）的初始张量送进第 1 层。

## 第 2 件事：逐层根据前文加工表示，并把 K、V 留作历史

**查表拿到的初始向量只是每个词“孤立的词典意思”。接下来它们依次穿过模型的每一层，先经注意力（Attention）按相关度汇总前文，再经前馈网络（MLP）和残差连接加工成含上下文的隐藏向量（hidden state）。**

刚查出来的第 2 行 `x₁` 只代表“喜欢”这两个字本身，还不知道是谁喜欢。下图拆开了 `[2, 4]` 张量穿过单层 Transformer 时的内部流转（点积、加权求和与逐元素激活的手算拆解见 [attention-qkv](attention-qkv.md) 与 [mlp-residual-norm](mlp-residual-norm.md)）：

```wiki-diagram
file: request-fig-causal-kv-mlp
```

对照上图从左到右的四个阶段，模型靠每一层里的两个子步把上下文融合进去：

1. **Attention（看前文，并把 K、V 存进 `KV cache`）**：这一层先拿每个位置的向量算出三排小向量——**查询 `q`**（当前位置想找什么前文）、**键 `k`**（这个位置供别人检索的标签）和**值 `v`**（这个位置实际携带的内容）。因为写文章时后面的词还没出现，每个位置只能看自己和前面的位置（因果掩码）：位置 0「我」只能看位置 0；位置 1「喜欢」既看位置 0「我」，也看位置 1「喜欢」。模型拿位置 1 的 `q₁` 跟 `k₀`、`k₁` 算相关度权重，再按权重把 `v₀` 和 `v₁` 汇总起来。**最关键的一步是：每一层算出来的 `k₀, k₁` 和 `v₀, v₁` 会当场存进这一层的 `KV cache`（键值缓存）**，留给后面的轮次直接读取（详见 [prefill](prefill.md) 与 [kv-cache](kv-cache.md)）。
2. **归一化、MLP（逐位置自己加工）与残差相加**：汇总前文信息后，向量先加回原本的输入（残差连接，防止多层传递冲掉原始信息）。接着再经归一化（把数值尺度拉稳）和前馈网络（MLP，对当前位置做非线性加工）并加回主干，输出 `2` 行隐藏向量 `h₀`、`h₁`（形状 `[2, 4]`），其中 `h₁` 已融合位置 0「我」和位置 1「喜欢」的信息。

## 第 3 件事：用最后一行给词表打分，选出第一个输出编号

**走完最后一层后，模型只取出最后一个位置的隐藏向量，拿它跟输出头权重 `lm_head` 相乘，给词表里的每一个词打出一个分数（`logits`），再由采样（sampling）从这排分数里选出第 1 个输出词的编号。**

为什么第 1 轮（Prefill）明明算出了位置 0 的 `h₀` 和位置 1 的 `h₁` 两行向量，送进 `lm_head` 打分时却只取最后一行 `h₁`？因为位置 0 的 `h₀` 只看到了「我」，预测的是「我」后面该接什么（提示词里已经给出是「喜欢」）；它的真正使命是把 `k₀, v₀` 留进 `KV cache` 供后续复用。真正读完 `"我喜欢"`、用来预测下一个词的，只有末行 `h₁`（形状 `[1, 4]`）。

拿这 1 行向量乘输出头权重 `W_head`（形状 `[4, 6]`，6 列对应词表 6 个词，见 [lm_head](lm-head.md)），得到词表分数 `logits₁ = [-0.4, -0.5, 0.2, 2.1, 0.8, 1.0]`。其中 3 号「猫」得分 `2.1` 最高，在 Prefill 结束当步就直接选出了第 1 个输出词，根本不用再跑一次 Decode：

```wiki-diagram
file: request-overview-lookup-and-score
```

拿到词表的 6 个分数后，采样器（sampler）有两种常用选法（详见 [sampling](sampling.md)）：

- **贪心选法（greedy，`temperature = 0`）**：每次直接选分数最高的那一项。第 1 轮里 3 号「猫」得分 `2.1` 最高，必然当选。本页全程采用贪心选法，让每一步的结果唯一确定。
- **按概率抽签（随机采样，`temperature > 0`）**：先把每个分数除以温度 `T`，再经 `softmax` 转成和为 `1` 的概率。第 1 轮取 `T = 1` 时，3 号「猫」分到约 `52.3%`、5 号「。」约 `17.4%`、4 号「看」约 `14.3%`（见 [lm_head](lm-head.md#分数之后softmax-与采样怎样挑出一个-token)）。接着可用 `top-k` 或 `top-p` 保留头部候选按概率抽签；随机采样下最高分只代表概率最大，不代表必中。

## 第 4 件事：判断继续或停止、还原文本，下一轮只算新位置

**每选出一个编号，引擎先记入已生成序列并检查停止条件，同时由反分词器（detokenizer）把编号还原为可读文字。如果还没停，下一轮（Decode）只把这 1 个新编号送进模型，复用 `KV cache` 接着选下一个词。**

在第 1 轮末尾采样选出 `3` 号后，引擎的调度器先检查两条核心停止规则：

1. **是否撞上停止符**：刚生成的编号是不是模型规定的结束符（`eos_token_id`）或请求指定的停止词编号（`stop_token_ids`）？本例中 0–5 号都是普通词和标点，未命中停止符。
2. **是否达到长度上限**：已生成的词数是否达到请求设置的 `max_tokens`（本例设为 `2`）或模型最大上下文长度？当前只生成了 `1` 个词（`1 < 2`），未达到。

两条都没命中，说明这条请求还要继续；同时反分词器按词表把 `3` 号还原成汉字 `"猫"`。

> **边界与例外（多字节反分词与停止符隐藏）**：真实分词器里，生僻字或 emoji 可能被拆成多个字节级 token，增量反分词器会等凑齐完整字符再吐出文字。若因命中 `eos_token_id` 或 `stop_token_ids` 停止，且 `include_stop_str_in_output` 保持默认 `False`，反分词器会跳过最后一个停止 token 的文字转换，不在末尾打印停止符（见 [token](token.md#生成的编号怎样变回文字)）。

把第 3 件事的两种采样选法与第 4 件事的双停止闸门、缓存终态拼在一起对照如下：

```wiki-diagram
file: request-fig-sampling-and-stop
```

接着请求进入**第 2 轮（Decode 第 1 步）**。对照上一节打分图下半部分与上图右栏：尽管整句话已变成 `"我喜欢猫"`（3 个位置），但因果掩码保证前面位置看不见后面的词，重算位置 0、1 得到的 `k₀, k₁` 和 `v₀, v₁` 与第 1 轮完全一样。因此第 2 轮**只把刚选出的 3 号「猫」作为位置 2 送进模型**：只查 `E[3]` 1 行（`[1, 4]`），读出旧 `k₀, v₀, k₁, v₁` 并追加新 `k₂, v₂`（缓存增至 3 个位置），再用同一张 `W_head` 给 6 个词打分。两轮输入行数、6 词得分 `logits` 与选词结果对照如下：

| 轮次与参与打分的末行向量 | `0`「我」 | `1`「你」 | `2`「喜欢」 | `3`「猫」 | `4`「看」 | `5`「。」 | 贪心选词与停止判定（`temperature = 0, max_tokens = 2`） |
|---|---|---|---|---|---|---|---|
| **第 1 轮（Prefill）** 输入 `[0, 2]`（2 行），只取末行 `h₁` `[1, 4]` | `-0.4` | `-0.5` | `0.2` | **`2.1` ★** | `0.8` | `1.0` | 选出 **`3` 号「猫」**；已生成 `1 < 2` 词且非停止符 → 继续进第 2 轮 |
| **第 2 轮（Decode）** 只送 `[3]`（1 行），单行输出 `h₂` `[1, 4]` | `-0.8` | `-1.3` | `0.0` | `1.0` | `-0.4` | **`1.6` ★** | 选出 **`5` 号「。」**；已生成 `2 == max_tokens` → 停机并返回 `"猫。"` |

对照完这两轮还能顺便看清一个经常在监控指标里遇到的细节（详见 [kv-cache](kv-cache.md#已生成的-token为何还可能没有自己的缓存)）：第 2 个输出词 5 号「。」在第 2 轮末尾刚被采样出来就命中了 `max_tokens = 2` 停止条件，根本不会再有第 3 轮把它作为输入送进模型。因此当 `"我喜欢猫。"`（共 4 个词）生成完毕时，真正走过前向计算并在 `KV cache` 里留下历史状态的只有位置 0、1、2 **共 3 个位置**，比最终整段文本的词数少 `1` 个。

## 这四件事在硬件上怎么分地盘：Host CPU — HBM 显存 — AI Core

**把上面的“两轮四件事”放到一台真实的昇腾服务器上跑起来时，并不是全部挤在同一个芯片里完成的，而是由主机侧的 Host CPU、NPU 卡上的 HBM 显存和 NPU 内部的计算核心 AI Core 三块地盘接力配合。**

把服务器想成一家工厂：Host CPU 是接单调度和打包发货的前台；HBM 显存（参见 [设备显存与主机内存](device-memory.md)）是紧挨着车间的原料与半成品仓库；AI Core（参见 [AI Core](ai-core.md)）则是真正做矩阵乘法的生产车间。先通过立体拆解剖面建立三块硬件地盘与搬运通道的空间直觉：

```wiki-diagram
file: request-overview-plate-terrains
```

再对照下面的 2D 数据流结构图，把三块硬件地盘之间的指令交接，以及 Prefill（算力受限）与 Decode（带宽受限）的瓶颈差异落到同一条闭环上：

```wiki-diagram
file: request-overview-three-terrains
```

顺着上图的三块地盘与底部瓶颈对照条，可以把各自干的活与卡住性能的原因一一对上：

| 硬件地盘 | 角色比喻 | 承接“两轮四件事”中的哪些工作 | 为什么会成为性能瓶颈（后续章节预告） |
|---|---|---|---|
| **Host CPU** | 前台与调度员 | 第 1 件事的对话模板渲染、分词切号与长度/词表越界校验；每轮开算前决定把哪些位置送进 NPU；第 4 件事的 `check_stop` 停止检查与反分词还原 | 不参与大矩阵乘；当并发请求多或 CPU 切词、拼装输入慢时，会让 NPU 计算核心空等下一批指令（取证见 [Host CPU 下发空泡](ascend-runtime-and-tuning.md#为什么推理时延常卡在-host-cpu-下发空泡而非-ai-core-计算)） |
| **HBM 显存** | NPU 上的高速仓库 | 常驻存放嵌入表 `E`、各层注意力与 MLP 权重、输出头 `W_head`；第 2 件事按层追加写入 `KV cache`，第 2 轮从中读出历史 `k₀, k₁, v₀, v₁` | 容量直接卡死能同时服务多少条请求；Decode 每轮只算 1 个新位置，却要把整份层权重和历史 KV 从 HBM 搬进车间，极易卡在 HBM 带宽上 |
| **AI Core** | NPU 计算车间 | 执行第 2 件事的注意力点积、Softmax、MLP 矩阵乘与向量归约，以及第 3 件事的 `lm_head` 词表打分和采样选号 | Prefill 一次算整段提示词，乘加单元容易吃满（算力受限）；Decode 每次只算 1 个新位置，算得飞快但常在等 HBM 把权重和 KV 搬进来（带宽受限） |

带着这张三地盘分工图，你就能立刻听懂后面反复出现的一个核心判断：**Prefill 和 Decode 跑的是同一套权重，但 Prefill 一次算整段输入、重点拼 AI Core 算力，Decode 每轮只算 1 个新位置却要搬整套权重和全部历史 `KV cache`、重点卡在 HBM 显存带宽。**

## 从 6 词玩具拉到真实标尺：Qwen3-8B 与 Qwen3-30B-A3B 七站张量对照

把前面的 6 词 / 4 维 / 1 层教学模型直接放大到全站 `v0.30.0` 标准标尺模型 **`Qwen3-8B`**（稠密 Dense GQA）与 **`Qwen3-30B-A3B`**（稀疏 MoE），整座模型只是把相同的四件事沿七个站点重复执行 36 或 48 层，唯一的核心架构替换点落在前馈网络（站 5：稠密 SwiGLU ↔ 路由 128 选 8 专家）：

```wiki-diagram
file: request-overview-fig-transformer-blueprint
```

按两款模型官方 `config.json` 做静态维度展开（设本步进入前向的位置行数为 $M$，Prefill 取提示词长 $P$，Decode 单请求取 $1$，完整权重与显存细账见 [读懂 HF 模型目录](hf-model-anatomy.md)）：

| 穿过模型站点 | `Qwen3-8B`（Dense GQA，共 `36` 层） | `Qwen3-30B-A3B`（Sparse MoE，共 `48` 层） | 对应第一幕深读页 |
|---|---|---|---|
| **① 分词与校验 / ② Embedding** | `V = 151,936` → 查表输出 **`[M, 4096]`**（不共享输出头） | `V = 151,936` → 查表输出 **`[M, 2048]`**（不共享输出头） | [token](token.md) · [embedding](embedding.md) |
| **③ RMSNorm + QKV + RoPE** | `Q: [M, 32×128]`，`K/V: [M, 8×128]` | `Q: [M, 32×128]`，`K/V: [M, 4×128]`（显式 `head_dim = 128`，非 `2048/32`） | [矩阵乘](matmul-and-weights.md) · [RoPE](rope.md) |
| **④ GQA 注意力 + KV Cache + O 投影** | 每词全层 BF16 KV **`144.0 KiB`**；`O_proj` 回到 `[M, 4096]` + 残差 | 每词全层 BF16 KV **`96.0 KiB`**；`O_proj` 回到 `[M, 2048]` + 残差 | [attention-qkv](attention-qkv.md) · [GQA](gqa.md) · [kv-cache](kv-cache.md) |
| **⑤ Post-RMSNorm + 前馈网络 + 残差** | **Dense SwiGLU**：`4096 → 12288 → 4096`，单词全量激活 `8.19B` | **Sparse MoE**：Router `128` 选 `8`，单专家 `2048 → 768 → 2048`（总参 `30.53B`，单词激活 `3.35B`） | [MLP 与归一化](mlp-residual-norm.md) · [专家并行](expert-parallel.md) |
| **⑥ Final Norm + `lm_head` / ⑦ 采样判停** | 仅取末行 `[1, 4096]` → `logits [1, 151936]` → 采样选号与判停 | 仅取末行 `[1, 2048]` → `logits [1, 151936]` → 采样选号与判停 | [lm_head](lm-head.md) · [sampling](sampling.md) |

> **口径边界**：上表张量维度、总参数量与每词 KV 字节均由 `config.json` 静态推导；在 `Ascend 910B3`（`v0.30.0`，`u = 0.85`）单卡实测中，`Qwen3-8B` 实测权重占 `15.29 GiB`、可用 KV 池 `36.29 GiB`（详见[Ascend 910B3 实测基线](../sources/ascend-910b3-measured-baseline.md)），**各单层逐站耗时分布暂无本站 `910B3` 实测数据**。

## 接下来怎么读：按四幕主线从单层积木走到生产全案

**看懂了“两轮与四件事”的数据流闭环和三块硬件地盘的分工，你就拿到了整座知识库的地图。顺着四幕主线读，就能从单个 token 一路走通并发服务、多卡昇腾集群与真实生产落地。**

为了避免还没认全基础积木就被多机并行和混合模型术语淹没，建议按下面四幕循序阅读：

| 阅读阶段 | 对应分幕与核心主线页 | 你在这一步要解决的核心问题 |
|---|---|---|
| 1. 第一幕 · 穿过模型 | [token](token.md) → [embedding](embedding.md) → [矩阵乘](matmul-and-weights.md) → [attention-qkv](attention-qkv.md) → [RoPE](rope.md) → [GQA](gqa.md) → [MLP 与归一化](mlp-residual-norm.md) → [层与隐藏表示](layers-and-hidden.md) → [lm_head](lm-head.md) → [sampling](sampling.md)（配合 [模型探索 3D 第 1 步起播](#/model?view=play&step=1)） | 真实分词器怎样切词？一层的 Attention、GQA、MLP 和 `lm_head` 在标准模型上具体怎样算、占多少显存？ |
| 2. 第二幕 · 穿过推理系统 | [敲下回车之后](request-journey.md) → [Prefill 与 Decode](prefill.md) → [kv-cache](kv-cache.md) → [PagedAttention](paged-attention.md) → [Continuous Batching](continuous-batching.md) → [流式输出](streaming-output.md) | 多用户并发进来后，网关怎样排队、KV 块怎样分页借还、引擎内部三进程与 NPU 编译图如何协作？ |
| 3. 第三幕 · 突破单卡极限 | [Roofline 与指标](roofline-and-metrics.md) → [AI Core](ai-core.md) → [量化](quantization.md) → [张量并行](tensor-parallel.md) → [专家并行](expert-parallel.md) → [PD 分离](pd-disaggregation.md) | 单卡装不下或算得慢时，怎样借低比特量化、多卡多机并行与分级卸载突破硬件天花板？ |
| 4. 第四幕与独立全案馆 | 上线与排障：[读懂 HF 模型目录](hf-model-anatomy.md) → [昇腾新模型上线](ascend-model-onboarding.md) → [环境与启动](ascend-env-and-serve.md)；旗舰异构全案：[GLM-5.3-Flash 双机部署](glm-5-3-flash-two-node.md) → [一条请求走完七站](one-request.md#一条请求要走过七站) | 下载权重前如何从 `config.json` 算清显存账、拉起 `vllm serve`，以及如何在旗舰异构双机全案里核对每站字节与通信？ |

等你用 **`Qwen3-8B`** 与 **`Qwen3-30B-A3B`** 走通四幕的 `v0.30.0` 标准主基线后，再去翻独立全案馆的 [一条请求走完七站](one-request.md#一条请求要走过七站)，就会发现那里的“七站”和“三圈”并不是另一套陌生机制。它只是把本页的“两轮与四件事”放进了真实的双机进程、缓存块表和投机解码里（两套标尺各算各的账，互不混套）。

## 常见误解

- **“Prefill 只负责把提示词算完存进缓存，第 1 个输出词要等第 1 步 Decode 才能算出来。”** 错。Prefill 走完最后一层时，提示词最后一个位置的隐藏向量 `h₁` 已经融合了整句提示词的信息；拿它乘 `lm_head` 并采样，当场就能拿到第 1 个输出词（如本例的 3 号「猫」）。第 1 步 Decode 送进模型的已经是这第 1 个输出词，用来生成第 2 个输出词。
- **“中文在模型里就是一个汉字对应一个 token，向量里的数就是词编号本身。”** 错。本页“1 字/词、6 词词表、4 维向量”只是为了方便入门理解人为设定的教学例子；真实分词器按统计词频切分，一个 token 可以是一个词、一个字，也可以是半个生僻字或几个字节，而向量则是训练出来的数千维浮点数（详见 [token](token.md) 与 [embedding](embedding.md)）。
- **“既然每轮都要看完整句前文，第 2 轮就得把『我喜欢猫』3 个词一起重新送进模型。”** 错。因为前面的位置看不见后面的新词，位置 0「我」和位置 1「喜欢」在每一层的 `k` 和 `v` 跟第 1 轮完全一样，早就存进了 `KV cache`。第 2 轮只需送进新词「猫」1 个位置，直接从 `KV cache` 读出前文历史即可。
- **“采样就是挑 `lm_head` 分数最高的那一个词。”** 不一定。走贪心采样（`temperature = 0`），或者开启随机采样但把候选集收窄到 1 项（如 `top_k = 1`）时，才会落到最高分那一词；而在一般随机采样（`temperature > 0` 且保留多个候选）下，模型会把分数转成概率分布后按概率抽签，因此同一句提示词发两次能写出不同的回答（详见 [sampling](sampling.md)）。
- **“请求结束时，文本总共有几个 token，`KV cache` 里就存了几份历史状态。”** 在普通逐词生成里，触发停止条件的最后一个输出词（如本例的 5 号「。」）刚被采样出来就结束了，不再进入下一轮前向计算，因此缓存里有历史状态的位置数通常比最终文本总词数少 `1` 个（详见 [kv-cache](kv-cache.md#已生成的-token为何还可能没有自己的缓存)）。

## 控制参数与单卡起步配方

本页讲的“切词查向量 → 逐层前向写读 `KV cache` → 取最后一行打分采样 → 停止检查与反分词还原”是 vLLM V1 引擎面向自回归生成模型（decoder-only）的默认生成主循环，启动在线服务或离线 `LLM.generate` 时自动运行，不需要额外开关。与第 3、4 件事直接相关的常用请求参数只有三组：

- `max_tokens`：控制最多生成多少个输出 token（本页教学例子设为 `2`）。
- `temperature` / `top_k` / `top_p`：控制第 3 件事从词表分数里选 token 编号时走贪心（`temperature = 0`）还是按概率抽签。
- `stop` / `stop_token_ids` / `ignore_eos`：控制第 4 件事遇到哪些词或结束符时停止循环。

在 `v0.30.0` 单卡昇腾环境拉起 `Qwen3-8B` 体验这套两轮四件事主循环：

```bash
export VLLM_USE_MODELSCOPE=True
vllm serve Qwen/Qwen3-8B \
  --gpu-memory-utilization 0.85 \
  --max-model-len 8192
```

服务就绪后，发一条贪心采样（`temperature: 0`）且限制输出长度的对话请求，对照返回中的 `usage.prompt_tokens` 与 `usage.completion_tokens` 核验两轮计数：

```bash
curl -s http://127.0.0.1:8000/v1/chat/completions \
  -H 'Content-Type: application/json' \
  -d '{"model":"Qwen/Qwen3-8B","messages":[{"role":"user","content":"我喜欢"}],"temperature":0,"max_tokens":16}'
```

## 生产边界与防坑速查表

把两轮四件事放进真实在线服务时，以下五处主机校验、停止符与带宽边界最易踩坑：

| 边界项 / 常见踩坑 | 触发条件与精确约束（`v0.30.0` 主基线） | 失败表现与工程处置 |
|---|---|---|
| **模板渲染后长度超限或无模板** | `/v1/chat/completions` 计入系统提示、历史对话与控制符后的总 `prompt_len` 不可达到或超过 `max_model_len`；裸基座无默认模板 | 进调度前在 Host CPU 直接拒绝（超长报长度校验错误、缺模板抛 `ChatTemplateResolutionError`）；不可只按用户最后一句裸文本估算长度 |
| **词表编号越界与负数拦截** | `InputProcessor` 在进 NPU 前拦截 `< 0` 或大于 `max(tokenizer.max_token_id, model_vocab_size - 1)` 的编号 | 报 `Token id … is out of vocabulary`；切勿误判为 NPU 算子故障，需核对分词器与权重目录是否配套 |
| **停止符被隐去导致肉眼计数偏少** | 命中 `eos_token_id` 或 `stop_token_ids` 且 `include_stop_str_in_output=False`（默认）时跳过末词文字解码 | 屏幕文字少 1 个控制符，但内部 `token_ids` 仍记录该编号；计费与排障以 `usage.completion_tokens` 与内部编号为准 |
| **首词就停 vs KV 缓存位置差 1** | 触发停止的最后一个输出词不再进入下一轮前向计算 | 满长核算中真正写入 KV cache 的位置数为 `prompt_len + completion_tokens - 1`；若设置 `max_tokens = 1` 则整个请求只跑 1 轮 Prefill、0 轮 Decode |
| **Prefill 与 Decode 性能瓶颈反转** | Prefill 吃 AI Core 矩阵算力，Decode 每步只算 1 词却搬整套权重与历史 KV、吃 HBM 带宽 | 推理侧首 Token 时延（TTFT，推理服务收到请求到产出第 1 个输出 token 的耗时；客户端含网络与可见字符还原的等待另计为 TTFB / TTFC，详见[敲下回车之后](request-journey.md)）慢优先查长提示词计算与 Host CPU 排队；词间时延（ITL，相邻两输出 token 的生成间隔）或每输出词平均耗时（TPOT）慢优先查 HBM 带宽、并发拼批与 KV 长度 |

## 对照源码

### 源码位置

- **四版本演进对账**：`v0.30.0`、`v0.32.0rc`、`v0.34.0` 与 `main` 四个窗口内的 `return_assistant_tokens_mask` 移除、`HfTokenizer.max_token_id` 修正为 `vocab_size - 1`、以及 MRV2 成为默认并物理删除 `worker/v1/` 的演进详见**上方版本切片**。
- **支持模型架构与真实标尺配置**：vLLM 自回归生成模型支持说明见官方文档[S1]；`Qwen3-8B` 与 `Qwen3-30B-A3B` 的层数、隐藏维、显式 `head_dim = 128`、路由专家数与词表规模取自官方 `config.json`[S18][S19]。
- **第 1 件事（模板分词、输入校验与查嵌入表，`v0.30.0`）**：`vllm/renderers/hf.py` 的 `safe_apply_chat_template`、`vllm/tokenizers/hf.py` 与 `vllm/v1/engine/input_processor.py` 的 `_validate_prompt_len` / `_validate_model_input`（来源 2–4）[C4] 在进调度器前完成分词与长度/词表边界校验；模型入口调用 `VocabParallelEmbedding.forward`（`vllm/model_executor/layers/vocab_parallel_embedding.py#L510-L575`）按编号查出初始向量[C9]。
- **第 2 件事（逐层 Attention / MLP 与写入读取 `KV cache`）**：`vllm/v1/engine/core.py` 的 `EngineCore.step`（`#L589-L620`）与 `Scheduler.schedule`（`scheduler.py#L561-L573`，来源 6–7）按 `num_computed_tokens` 驱动统一预算循环[C6]；每层注意力通过 `vllm/model_executor/layers/attention/attention.py#L485-L530` 写入并读取 `KV cache`[C11]，配合 `layernorm.py`（`RMSNorm`）与 `activation.py`（`SiluAndMul`，来源 12–13）完成归一化、MLP 激活与残差更新。
- **第 3 件事（取最后一行打分与采样）**：`vllm_ascend/worker/model_runner_v1.py`（`#L1638-L1680` 与 `#L2633-L2646`，来源 15–16）在普通生成路径下用 `logits_indices`（`query_start_loc.gpu[1:num_reqs+1] - 1`）只挑出每个完结提示词的最后一行隐藏向量[C15]，经 `LogitsProcessor`（来源 10）与 `AscendLogitsProcessor`（`vllm_ascend/ops/vocab_parallel_embedding.py#L542-L631`）算出词表分数[C17]，再由 `Sampler.sample`（`vllm/v1/sample/sampler.py#L244-L304`，来源 14）执行贪心或温度概率采样。
- **第 4 件事（停止条件检查与反分词还原）**：`vllm/v1/core/sched/utils.py` 的 `check_stop`（`#L94-L136`）依次检查 `eos_token_id`、`stop_token_ids`、`max_model_len`、`max_tokens`、`min_tokens` 与 `repetition_detection`[C8]；输出侧 `BaseIncrementalDetokenizer.update`（`vllm/v1/engine/detokenizer.py#L96-L135`）将新生成的编号增量还原为文本[C5]。

数值出处与核验范围：正文的 6 词教学小词表 `E`、1 字/词切分、隐藏维度宽度 `4`、1 层教学结构，以及提示词 `"我喜欢"`、`temperature = 0`、`max_tokens = 2` 均为方便入门理解的教学人为设定（与 `embedding.md`、`lm-head.md` 共用同一教学词表与首轮分数设定）[A]；Host CPU / HBM 显存 / AI Core 的工厂比喻与三地盘概括由前述执行与存储边界归纳得出[I]；两轮词表分数 `logits₁ = [-0.4, -0.5, 0.2, 2.1, 0.8, 1.0]`、`logits₂ = [-0.8, -1.3, 0.0, 1.0, -0.4, 1.6]`、`T = 1` 概率（`52.3% / 17.4% / 14.3%`）、贪心选词、`KV cache` 终态少 `1` 格以及 `Qwen3-8B` / `Qwen3-30B-A3B` 逐站张量维度与每词 KV 字节均由模型配置与算式推导得出[D]；四版本行号与行为差异见上方版本切片，均已对照本地钉住 commit 源码仓静态核实，不代表逐层 NPU 时延实测。
