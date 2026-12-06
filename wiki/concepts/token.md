---
id: token
legacyAnchors:
  落到-glm-双机分词器词表和-r1-的入口: 落到标准部署与模型变体边界
  glm-的分词器是字节级-bpe: 字节级-bpe-怎样一步步切出-token
  编号要落在-154880-行之内: qwen3-8b-标准主基线151936-词表与入口交接
  r1-在入口拿到了什么: 落到标准部署与模型变体边界
  再交给某一个引擎等待调度: qwen3-8b-标准主基线151936-词表与入口交接
  glm-53-flash-双机与-r1-案例边界154880-词表与入口流转: 落到标准部署与模型变体边界
title: Token 与分词：从文本消息、chat_template 到模型编号序列
type: concept
origin: gap
summary: >-
  Token 是模型用整数编号表示的文本基本单元。本页从子词权衡与字节级 BPE 合并讲起，串联 chat_template 渲染、增量反分词、Qwen3-8B 的
  151936 词表双边界校验与 DeepSeek Recipe 特殊标记区间控制。
aliases:
  - 词元
  - 令牌
  - 字块
  - token id
  - 分词器
  - tokenizer
  - 分词
  - 词表
  - 对话模板
  - 聊天模板
  - chat template
  - BPE
  - Byte Pair Encoding
  - Tokenization
  - 字节级 BPE
  - '--tokenizer'
  - tokenizer_mode
  - tokenizer-mode
  - '--tokenizer-mode'
  - 分词器模式
  - chat_template
  - chat-template
  - '--chat-template'
  - limit_mm_per_prompt
  - '--limit-mm-per-prompt'
  - add_generation_prompt
  - add_special_tokens
  - continue_final_message
  - chat_template_kwargs
  - truncate_prompt_tokens
  - truncation_side
  - eos_token_id
  - bos_token_id
chapters:
  - '01'
order: 20
sources:
  - 'https://huggingface.co/docs/transformers/tokenizer_summary'
  - 'https://huggingface.co/docs/transformers/chat_templating'
  - 'https://arxiv.org/html/1508.07909v5'
  - 'https://huggingface.co/Qwen/Qwen3-8B/raw/main/config.json'
  - 'vllm@ced6857a:vllm/renderers/hf.py#L263-L315'
  - 'vllm@ced6857a:vllm/renderers/hf.py#L753-L885'
  - 'vllm@ced6857a:vllm/renderers/params.py#L170-L566'
  - 'vllm@ced6857a:vllm/tokenizers/registry.py#L33-L275'
  - 'vllm@ced6857a:vllm/tokenizers/hf.py#L115-L150'
  - 'vllm@ced6857a:vllm/v1/engine/input_processor.py#L354-L380'
  - 'vllm@ced6857a:vllm/v1/engine/input_processor.py#L440-L555'
  - 'vllm@ced6857a:vllm/v1/engine/detokenizer.py#L31-L180'
  - 'vllm@ced6857a:vllm/v1/engine/async_llm.py#L361-L525'
  - 'vllm@ced6857a:vllm/config/model.py#L78-L300'
  - 'vllm@ced6857a:vllm/entrypoints/openai/chat_completion/protocol.py#L310-L610'
  - 'vllm@ced6857a:vllm/entrypoints/openai/chat_completion/protocol.py#L1000-L1010'
  - 'vllm@ced6857a:vllm/entrypoints/openai/completion/protocol.py#L84-L125'
  - 'vllm@ced6857a:vllm/entrypoints/launchers/cli_args.py#L75-L105'
  - 'vllm@ced6857a:vllm/entrypoints/chat_utils.py#L1470-L1565'
  - 'vllm@ced6857a:vllm/config/multimodal.py#L88-L115'
  - 'vllm@ced6857a:vllm/multimodal/processing/context.py#L488-L545'
  - 'vllm@ced6857a:vllm/sampling_params.py#L690-L725'
  - 'vllm@ced6857a:vllm/v1/core/sched/utils.py#L94-L136'
  - 'vllm-ascend@c09d3e20:vllm_ascend/worker/model_runner_v1.py#L1279-L1470'
  - 'https://github.com/deepseek-ai/deepseek-recipe/blob/935817c66f5d6e64838f419692545f06787e485f/docs/tokenizer.md'
  - 'https://github.com/huggingface/tokenizers/blob/afaae088837b277c19f90604a1111a272838857b/tokenizers/src/models/bpe/model.rs#L475-L520'
  - 'https://github.com/huggingface/tokenizers/blob/afaae088837b277c19f90604a1111a272838857b/tokenizers/src/tokenizer/mod.rs#L890-L909'
  - 'https://github.com/huggingface/tokenizers/blob/afaae088837b277c19f90604a1111a272838857b/tokenizers/src/tokenizer/added_vocabulary.rs#L242-L316'
  - 'raw:sha256-b18efa9d5dec13007a53553772d09649b4147efc8d15d0b3344638b1ee728a21.md#L1-L1562'
  - 'raw:sha256-18af2b334f83526e141288bc158cd9c96a87167e8bdc8ee60da39ec7fca173f2.md#L1-L4362'
verified:
  - releases/v0.30.0
evidence: C
relations:
  - to: request-overview
    kind: builds-on
    note: 承接请求全景鸟瞰的第 1 件事与第 4 件事，拆解真实模型怎样把对话渲染、切块成整数编号，又怎样把输出编号还原为文字
  - to: glm-5-3-flash-mhc-and-moe
    kind: variant-of
    note: GLM-5.3-Flash 的 154,880 三段词表、ignore_merges 直查、special 属性边界与 R1 16-token 实测归档于该分册
contradicts: []
updated: '2026-12-02'
rawSources:
  - raw/sha256-18af2b334f83526e141288bc158cd9c96a87167e8bdc8ee60da39ec7fca173f2.md
  - raw/sha256-a286cea73b40ebc9285e52549c14c6266494637fdb983122a87632839080a589.md
---

## Token 是什么？

**Token（词元）是模型处理文本的基本单位：一段文字在进入神经网络之前，先被切成一块块 token，每块到词表里查出一个整数编号（token ID），模型真正接收和生成的都是这一串整数编号。**

在[一次请求全景鸟瞰](request-overview.md)中我们已经看到，NPU 上的矩阵乘法只认一排排浮点数，不认「推」「理」这样的汉字字符。拿一句「推理引擎怎么工作」来看，文字进门的第一步就是切块与查号：

```wiki-diagram
file: token-intro
```

负责切块和查编号的程序叫**分词器（tokenizer）**。上图用教学示意设定把句子切成「推理」「引擎」「怎么」「工作」4 块，再到**词表（vocabulary）**（即「文本单元 ↔ 整数编号」的对照字典）里查出 `[9123, 40517, 2256, 1180]`。词表在训练分词器时定死，并与采用这套映射的模型权重配套发布（目录分布见 [HuggingFace 模型目录解剖](hf-model-anatomy.md#模型目录文件地图启动时谁读哪份文件)）；推理时必须用配套词表，否则同一个编号指代的就不再是训练时那块文字。

一块 token 不一定对应一个自然语言词语：它可以是常见词、子词片段、标点、空白，甚至半个汉字的几个字节。切出的 4 个 token 按顺序排在位置 `0`、`1`、`2`、`3`。**编号回答「这是词表里的哪一项」，位置回答「它在当前序列里排第几」**；同一个编号可在句子里反复出现，每次出现都占据独立位置。

整数编号本身只是词表里的“座位号”，不能直接做加减乘除。它的下一站是[嵌入（embedding）](embedding.md)：按编号从嵌入表里抽出一行浮点数向量，再送入后续各层的[矩阵乘](matmul-and-weights.md)。阅读源码与排查长度问题时，先把下面三个概念彻底分开：

| 对象 | 回答什么问题 | 在推理过程中怎样变化 |
| --- | --- | --- |
| Token ID（词元编号） | 这是词表字典里的哪一个单元？ | 离散整数；同一编号可在一条序列中重复出现多次 |
| 序列位置（`positions`） | 这个单元出现在当前序列的第几处？ | 从 `0` 起按顺序递增，与编号数值大小毫无关系 |
| 嵌入向量（embedding） | 模型第 1 层从哪一排浮点数开始算？ | 用编号查嵌入表得到初始向量；穿过各层后结合上下文不断变换 |

编号数值相近不代表词义相近，也不代表序列位置相邻。**此外，分词器记录的条目数与模型 `config.json` 的 `vocab_size` 不一定相等。** 像 `Qwen3-8B` 这类语言模型会在权重矩阵末尾预留额外行，部分多模态分词器也可能带有超出文本词表的媒体占位编号；判断编号能否合法送入模型，必须结合引擎的输入校验路径，不能只看单侧数字。

## 为什么不按整词或单个字切，而要切成子词？

**切得越粗，词表越大且总有收不全的新词；切得越细，词表虽小但序列会拉得很长。子词（subword）分词在两者之间取平衡：高频词和常用词根整块收入词表，低频或新造词拆成更小片段。** 能否彻底避免“未知词”，还取决于最小兜底单元是否完备：下文讲的字节级 BPE 用全部 `256` 种单字节兜底，而普通字符级子词分词器遇到未收录字符仍会退回未知标记。

词表行数（记为 $V$）与序列长度（记为 $S$）需要同时权衡，因为模型首尾与中间各层的开销分别由它们决定：

- **词表 $V$ 决定模型首尾两张大矩阵的行数**：输入端 `embed_tokens` 要给每个编号留一行，输出端 [lm_head](lm-head.md) 每步也要给全部 $V$ 项各算一个分数（[后文](#生成的编号怎样变回文字)细讲）。以标准主基线 `Qwen3-8B`（$V = 151,936$，$H = 4,096$，`tie_word_embeddings = false`）为例，首尾两张词表矩阵合计就占 $2 \times 151,936 \times 4,096 \approx 1.24\text{B}$ 参数。
- **序列长度 $S$ 决定前向要处理的位置数与历史缓存规模**：每个 token 占一个位置。在 `Qwen3-8B` 这类标准全注意力模型中，历史 K/V 存入 [KV cache](kv-cache.md)，占用随 $S$ 线性增长；而包含[线性注意力层](linear-attention.md)的混合架构中，线性层按请求存固定大小状态，不能把所有层都按每位置一份估算。

还是拿「推理引擎怎么工作」这 `8` 个汉字（UTF-8 编码下常用汉字每字占 `3` 个字节，字节总量 $L_{\text{byte}} = 8 \times 3 = 24$）对比四种切分粒度：

| 切分粒度 | 本句切分结果（示意） | 切出的序列长度 $S$ | 词表规模 $V$ 与未登录词表现 |
| --- | --- | --- | --- |
| 按单字节切 | 24 个独立 UTF-8 字节 | `24` 个 token | 仅需 `256` 项即可拼出任意有效 UTF-8 文本，但序列膨胀 6 倍 |
| 按单字/字符切 | `推｜理｜引｜擎｜怎｜么｜工｜作` | `8` 个 token | 需收录数万至十余万字符，序列仍偏长 |
| 按子词切（主流方案） | `推理｜引擎｜怎么｜工作` | `4` 个 token | 十余万项（如 `Qwen3-8B` 为 `151,936`）；常见词成块、生僻字退回小片段 |
| 按完整词/短语切 | 若恰好收录「推理引擎」则仅 `3` 块 | `3` 个 token | 词表极度膨胀，遇到新造词、专名或拼写变体只能退回未知标记 |

主流大语言模型普遍采用子词分词，常见三类算法学习片段的准则不同。**BPE** 从最小单元出发，按相邻共现频次逐轮向上合并（Sennrich 等人最早将其引入神经机器翻译以消除稀有词瓶颈，下一节演示）；**WordPiece** 改用提升语料似然度的比值挑选合并对；**Unigram** 则从大词表出发逐步裁剪并按概率选切分方案。遇到生僻字符时究竟退回字节还是替换成未知标记，取决于具体分词器的配置。

## 字节级 BPE 怎样一步步切出 token？

**字节级 BPE（Byte-level Byte Pair Encoding，字节对编码）以单字节为最底层原子单元。** 它先按正则规则把原文预切分成互不跨越的小段，再在每段内转为 UTF-8 字节序列，对照合并优先级表反复把最优先的相邻块并成一块，最后逐块查词表得出编号。主流中文及多语种大模型（如 `Qwen3` 系列）普遍采用这一路线。

**第一步看底层原子：UTF-8 字节。** UTF-8 编码下，ASCII 英文、数字和半角标点各占 `1` 字节，常用汉字占 `3` 字节。每字节共 $2^8 = 256$ 种取值，常记作两位十六进制数——例如「推」是 `E6 8E A8`，「理」是 `E7 90 86`。字节级 BPE 把全部 `256` 个单字节收入基础词表，因此**任何合法 UTF-8 文本（哪怕是生僻字或 emoji）最差都能退回单字节表示，无须依赖未知词标记（`<unk>`）**。

**第二步看合并围栏：正则预切分（pre-tokenization）。** 合并前先按字符类别把文本切成独立小段，禁止跨段合并。常见规则如下：连续汉字与字母成段，数字按固定位数切开（`Qwen3` 按单数字切，部分模型家族按最多 `3` 位切），标点和空白单独成段，英文 `'s`/`'ll` 缩写单列，文字前紧邻的一个非换行空格或标点常并入后续段。按最多 3 位数字规则示意，「工作了2048秒。」预切成 `工作了`、`204`、`8`、`秒`、`。` 共 5 段；英文 `"hello world"` 分成 `"hello"` 与 `" world"`；「推理引擎怎么工作」8 个汉字落在同一段内。

**第三步看核心循环：按合并表优先级逐对归并。** 训练分词器时，算法统计语料中最常相邻的片段并注册为合并规则，行号越靠前优先级越高（`tokenizer.json` 只保存最终词表与合并表，不含原始语料）。推理时每轮都合并当前排名最靠前的一对，每合并 1 次总块数减 1。下图用示意规则放大「推理」两个字的合并全过程：

```wiki-diagram
file: token-bpe
```

顺着上图逐行核对：起点是 `E6 8E A8 E7 90 86` 共 `6` 个单字节块。第 1 轮 `E6 + 8E` 命中优先级最高的规则 1，并成 `E6 8E`（剩 `5` 块）；第 2 轮 `E7 + 90`（规则 2）优先级高于 `E6 8E + A8`（规则 3），先并出 `E7 90`（剩 `4` 块）。第 3、4 轮分别合成「推」「理」（剩 `2` 块），第 5 轮合成「推理」（剩 `1` 块）后查出示意编号 `9123`。把同一算式推广到整句 `8` 个汉字，总剩余词元数满足单步守恒：

$$N_{\text{tok}} = N_{\text{byte}} - M_{\text{char}} - M_{\text{word}} = 24 - 16 - 4 = 4$$

各阶段块数与合并次数的对应关系如下（合并次数与编号均为教学示意）：

| 处理阶段 | 序列中的当前切块状态 | 发生合并次数 | 当前剩余块数 |
| --- | --- | --- | --- |
| 初始转成 UTF-8 字节 | `8` 个汉字各自拆成 `3` 个单字节 | `0` 次 | `24` 块 |
| 字内字节合并成单字 | 每个汉字内部合并 `2` 次（$8 \times 2 = 16$） | `16` 次 | `8` 块 |
| 相邻单字合并成双字词 | `推理｜引擎｜怎么｜工作` 成对合并 | `4` 次 | `4` 个 token |
| 查词表映射为整数序列 | 对照词表输出最终 `prompt_token_ids` | — | `[9123, 40517, 2256, 1180]` |

如果遇到语料中极少出现的生僻字，合并会在中途停下。比如汉字「犇」的 UTF-8 编码是 `E7 8A 87`：假设合并表里只学过 `E7 + 8A` 这一条规则，没有后续与 `87` 的合并项，它最终就会停留在 `E7 8A` 和 `87` 两个 token 上——**每个 token 都只装了半个汉字的字节**，下一节讲流式反分词时就会看到它带来的直接后果。只要固定预处理规则与合并表、且关闭训练期专用的随机切分（BPE dropout / subword regularization），同一段文本每次切出的编号序列就是严格确定、可复现的。

## 聊天消息：先套模板，再分词

**调用 `/v1/chat/completions` 发送多轮聊天消息时，消息先经对话模板拼成一整段格式化文本，再交给分词器编码成 token 编号。** 这份与模型配套发布的模板叫 `chat_template`（一段 Jinja 模板脚本），负责在系统提示、对话历史与末尾助手起始处插入训练时约定的角色控制标记。

模型在后训练（SFT 监督微调 / RL 强化学习）阶段见到的对话都严格遵守各自的模板标记协议，靠控制标记区分 `system`、`user` 与 `assistant`。以 `v0.30.0` 主基线标准模型 `Qwen3-8B`（`vocab_size = 151936`，`bos_token_id = 151643`，`eos_token_id = 151645`）为例，其模板遵循 ChatML 风格：每条消息以 `<|im_start|>角色名\n` 开头、`<|im_end|>\n`（`151645`）收尾。开启 `add_generation_prompt=True` 时，末尾还会自动拼上 `<|im_start|>assistant\n`，并按 `enable_thinking` 等变量控制 `<think>...</think>` 前缀。

不同模型家族的模板语法与标记属性各有差异，切勿跨模型混套。还需注意一个常见细节：**“在词表里占独立编号”不等于被标为 `special=true`**。许多思考模型会把角色边界符（如 `<|im_start|>`、`<|im_end|>`）标为 `special=true`，却把 `<think>` 等推理标签作为新增词元（added token）标为 `special=false`；这直接决定反分词设 `skip_special_tokens=true` 时，哪些控制符被隐去、哪些保留给上层解析器。

落到 `vllm@ced6857a`（`v0.30.0` 主基线）的主机 CPU 渲染管线中，`vllm/renderers/hf.py`、`vllm/v1/engine/input_processor.py` 与出口的 `vllm/v1/engine/detokenizer.py` 按下面三站闭环协作：

```wiki-diagram
file: token-fig-chat-pipeline
```

围绕这一主机侧闭环，日常排查长度不符与输出异常时必须守住三条铁律：

1. **真实输入长度（`prompt_len`）统计的是套完模板后的整条编号序列**：多轮对话的系统说明、历史问答、所有 `<|im_start|>` / `<|im_end|>` 边界符及末尾助手引导符都会进入 `prompt_token_ids`。仅对用户最后一句裸文本分词，永远算不出服务端校验的 `prompt_len`；模板渲染与编码均在主机 CPU 完成，尚未占用 NPU。
2. **一步直出编号，避免二次编码重复塞入 BOS（序列起始符，Beginning of Sequence）**：`safe_apply_chat_template` 默认以 `tokenize=True` 直接输出扁平整数列表（并设 `return_dict=False` 兼容 Transformers v5）。若线下先用 `tokenize=False` 拿到字符串再单独调 `tokenizer.encode(...)`，务必传 `add_special_tokens=False`，否则自动补 BOS 会多塞一遍起始符导致长度与哈希错位。比对两次编码结果时，还要锁死消息正文、`tokenizer` 版本、模板文本与变量（如 `enable_thinking` / `reasoning_effort`）并关闭随机切分。
3. **无模板目录调用对话接口会当场报错**：Transformers v4.44 起移除了硬编码默认模板。当 `resolve_chat_template` 走完四级回落仍找不到可用模板（常见于裸基座目录），`vllm` 直接抛 `ChatTemplateResolutionError` 拒绝请求（已有配套模板的模型不受影响）。

## 生成的编号怎样变回文字？

**NPU 每轮前向算完后，由输出头 `lm_head` 给词表全部条目打分、采样器选出 1 个新编号，主机端的增量反分词器（`IncrementalDetokenizer`）再把累积编号按 UTF-8 字节流实时拼回可读文字。**

打分与采样（详见 [lm_head](lm-head.md) 与 [sampling](sampling.md)）产出的只是整数 token ID；引擎将其追加进上下文充当下一轮 Decode 输入，同时由前端 `OutputProcessor` 里的 `IncrementalDetokenizer.update`（快速路径走 `FastIncrementalDetokenizer.decode_next`）增量解码。由于字节级 BPE 里单个 token 既可以是多个汉字，也可以只是生僻字的半截 UTF-8 字节，反分词器必须维护字节缓冲。沿用「推理」与生僻字「犇」（`E7 8A 87`）走一遍流式输出：

| 第几个输出 token（示意） | 查词表还原出的字节 / 标记 | 缓冲区暂存未吐出的字节 | 客户端屏幕新增的可见文字 |
| --- | --- | --- | --- |
| 步 1（编号 `9123`） | `E6 8E A8 E7 90 86` | 无 | `推理` |
| 步 2（编号 `148201`，半字片段） | `E7 8A` | `E7 8A` | 无（不足完整 UTF-8 字符，先攒着防乱码） |
| 步 3（编号 `135`，补齐末字节） | `87` | 无 | `犇`（与暂存的 `E7 8A` 凑齐 3 字节后吐出） |
| 步 4（`EOS 151645`，`<|im_end|>`） | 结束控制符（命中判停） | 无 | 无（默认跳过停止符文字解码，但仍写入内部 `self.token_ids`） |

可以看到，模型一共生成了 `4` 个输出 token（内部 `self.token_ids` 完整记入 `[9123, 148201, 135, 151645]` 共 `4` 个整数），客户端流式界面上的可见文字却只更新了 `2` 次。

除了多字节拼字缓冲，停止条件也会让**流式文本增量**与**内部输出编号序列**脱钩。为匹配停止字符串（`stop`，由 `check_stop_strings` 判定），反分词器需按配置暂扣末尾待确认字符（见[流式输出](streaming-output.md)）。此外，当命中 `eos_token_id`（如 `Qwen3-8B` 的 `151645`）或 `stop_token_ids` 且 `include_stop_str_in_output` 为默认 `False` 时，在 `stop_terminated` 分支下 `IncrementalDetokenizer.update` 会记下 `skipped_stop_token_id`：**跳过该停止符的文字解码（不把 `<|im_end|>` 打印到屏幕），但仍把该编号追加进内部 `self.token_ids`**。因此单凭前端可见文字，无法反推完整输出编号序列。

最后把三个常混的长度口径分清：**输入长度（`prompt_len`）**是套完模板后的已有 token 数；**输出上限（`max_tokens`）**约束本次最多新生成多少个 token；**上下文容量（`max_model_len`）**约束单条请求「输入 + 输出」的总长度上限（命中结束符或停止串会提前终止）。

下图把上述**流式反分词字节缓冲与停止符跳字**，和下文真实模型的**词表分段与入口双边界校验**并排画在同一画布上，方便对照查阅：

```wiki-diagram
file: token-fig-detokenizer-vocab-bounds
```

## 落到标准部署与模型变体边界

理解了通用分词与模板闭环后，下面先落到全站 `v0.30.0` 主基线（`vllm-ascend@c09d3e20` + `vllm@ced6857a`）的标准模型 `Qwen3-8B`，再对照 DeepSeek 协议库的特殊标记区间隔离。

### Qwen3-8B 标准主基线：151936 词表与入口交接

在本站单真源预设 `Qwen3-8B` 的 `config.json` 中，核心词表字段为 `"vocab_size": 151936`、`"bos_token_id": 151643`、`"eos_token_id": 151645`（`<|im_end|>`）与 `"tie_word_embeddings": false`（交互演示见[模型探索 3D 第 1 步：输入分词](#/model?view=play&step=1)）。因为首尾词表不共享，输入 `embed_tokens` 与输出 `lm_head` 在 NPU 显存中各占一张 $151,936 \times 4,096$ 的 BF16 矩阵（单表约 `1.16 GiB`，合计 `2.32 GiB`；见 [HF 模型目录解剖](hf-model-anatomy.md#词表与首尾共享vocab_sizetie_word_embeddings-与权重核对)，`Qwen3-0.6B` 靠 `tie_word_embeddings: true` 省去一半）。

`Qwen3` 系列也是上游 `vLLM` 源码注释中点名的“模型词表大于分词器词表”代表，核对编号校验时须把三组上界分开：

1. **分词器可发出的编号与 `tokenizer.max_token_id`**：分词器日常编码只会产出词表与新增特殊标记范围内的编号；在 `v0.30.0` 主基线的 `HfTokenizer` 中，缓存上界取词表最大编号与 `tokenizer.vocab_size` 的较大值。
2. **模型词表大小（`model_vocab_size`）**：即 `model_config.get_vocab_size()`。`Qwen3-8B` 权重矩阵共 `151,936` 行（有效行下标 `0..151935`），末尾预留了分词器日常切分不会产出的扩展行；反过来，部分多模态分词器会带有超出语言模型词表的媒体占位编号。
3. **请求入口与采样参数的不同上界**：在 `InputProcessor._validate_model_input` 中，`tokenizer` 存在时同时拦截负数（`min_input_id < 0`）并取两者的较大上界：

$$0 \le \text{token\_id} \le \max(\text{tokenizer.max\_token\_id},\; \text{model\_vocab\_size} - 1)$$

越界编号会在主机 CPU 入口直接抛 `Token id … is out of vocabulary`，绝不放进 NPU 触发静默零向量。采样侧校验口径则按参数用途区分：候选白名单 `allowed_token_ids` 直接索引 logits 列，按 `0 <= id < model_config.get_vocab_size()` 校验；而 `bad_words` 由分词器编码后按 `0 <= id <= tokenizer.max_token_id` 校验。

校验通过后，`AsyncLLM.add_request` 先在前端 `OutputProcessor` 登记反分词状态与输出队列，再经 ZMQ（ZeroMQ，进程间高速消息通信库）发往 `EngineCore` 等待调度。直到调度器分配好预算，昇腾 Worker 的 `NPUModelRunner._prepare_inputs` 才在 [NPU 硬件](hardware-devices.md)的[设备内存](device-memory.md)（HBM）上准备 `input_ids` 与 `positions` 张量，按[平台契约](vllm-platform-interface.md)交昇腾算子执行[嵌入查表](embedding.md)。**主机内存里的字符串、编号列表与设备 HBM 里的权重、激活、KV cache 分属两本独立账，切勿把“几个 token 整数”等同于设备显存字节数。**

### DeepSeek Recipe：控制标记与用户文字怎样分开

同样在屏幕上显示为一串字符，模板插入的角色控制标记和用户输入的普通文字绝不应当混为一谈。以独立协议转换库 DeepSeek Recipe 为例：`render_conversation` 在渲染提示词的同时，会显式返回记录**真实控制标记字节区间**的 `special_ranges`。后续编码器只在这些区间内匹配特殊控制编号，其余普通用户文本一律跳过附加特殊词表、按常规子词切分。

举个典型排查场景：用户在提问里原样敲出某个控制标记字面量，请模型“解释这个控制符的含义”。如果接入层把渲染后的整段纯文本拿去重跑普通分词、丢掉了 `special_ranges` 边界，用户正文就会被误切成角色切换符，导致对话错乱甚至提示词注入。定位“两段看似相同的 prompt 为何结果不同”时，必须同时比对**渲染文本、特殊标记区间与最终 token ID 序列**。Recipe 编码器还要求绑定配套 `tokenizer`（未附加时 Rust 侧返回 `MissingTokenizer`，Python 侧抛运行时错误）；生成阶段如何维持控制流与文本流隔离，见[编号流与文本流](streaming-output.md#deepseek-recipe编号流与文本流的边界不同)。

需要查看带 `ignore_merges` 直查、`154,880` 三段式词表（含 `18` 个 `special=true` / `18` 个非 `special` 新增词元与 `24` 个预留行）、多结束符以及示例请求 R1 实测 16 token 对照与双机 DP 入口选组的旗舰案例，请直接看独立分册：[GLM-5.3-Flash 词表进出与分段采样](glm-5-3-flash-mhc-and-moe.md#词表进出与分段采样154880-词表并行共享-lm_head-与-mtp-验证)。

## 常见误解

下图先用 `2+6=8` 格算例把「上下文长度预算」与「词表查表行数」两条正交轴拆开：

```wiki-diagram
file: token-fig-myths
```

结合上图，逐条核清七个常见误解：

- **“Token 就是一个汉字或一个英文单词。”** 实际切法取决于预切分正则与 BPE 合并表：常用双字词常合为 1 个 token，生僻汉字或 emoji 则可能拆成多个半字字节 token，字数与 token 数之间不存在固定换算系数。
- **“词表大小（`vocab_size`）就是单条请求允许输入的最大长度。”** `vocab_size`（如 `Qwen3-8B` 的 `151,936`）定义的是可选座位号空间与首尾矩阵行数；单次请求可容纳的位置总数由上下文容量 `max_model_len` 约束，重复出现的编号也要按位置逐一计数。
- **“词表有多少行，分词器就能切出多少个日常词语。”** 词表主体是 `256` 个单字节与子词片段，末尾还包含控制标记与分词器从不产出的模型预留行（如 `Qwen3-8B` 的预留扩展行，且新增词元中并非全部标为 `special=true`）。
- **“不同模型的分词器输出的整数可以直接互换。”** 整数编号的语义完全绑定配套词表与模型权重；跨词表混用编号会从嵌入表抽错向量行，导致输出彻底乱码。
- **“只数最新一条用户提问，就知道请求占了多少 `prompt_len`。”** 系统提示、历史多轮消息、角色边界符和生成起始提示全部计入输入长度；线下先渲染文本再重编码若漏关 `add_special_tokens=False`，还会多塞入重复起始符。
- **“请求只有 4 个 token，就只占几字节显存。”** 入口的 4 个整数只代表序列长度；NPU 显存还要承担常驻的模型权重、分页分配的 KV cache 块与本步前向激活，主机账与设备账不能混算。
- **“流式接口收到 3 次推送，就代表模型生成了 3 个 token。”** 流式可见文本受多字节拼字缓冲、停止串暂扣以及默认跳过末尾停止符（`skipped_stop_token_id`）共同影响，计费与精确输出长度核对一律以内部生成的 `token_ids` 计数为准，切勿数 SSE（Server-Sent Events，服务端单向流式推送事件流）推送包数。

## 生产边界与防坑速查表

上线文本与多模态对话接口时，以下六处模板回落、BOS 重复编码、超长截断与词表越界最易踩坑：

| 边界项 / 常见踩坑 | 触发条件与精确约束（`v0.30.0` 主基线） | 失败表现与工程处置 |
| --- | --- | --- |
| **裸基座缺少 `chat_template`** | 调用 `/v1/chat/completions` 且四级模板回落（显式参数 / `AutoProcessor` / `AutoTokenizer` / 内置回落）全空 | 启动或请求期直接抛 `ChatTemplateResolutionError`；须显式传 `--chat-template` 文件路径或 Jinja 字面量 |
| **续写助手回复参数互斥** | 请求 JSON 顶层同时设 `add_generation_prompt=true` 与 `continue_final_message=true` | 协议层直接拒收报错；续写最后一条 `assistant` 消息必须显式配 `add_generation_prompt=false`，且不能只靠 `chat_template_kwargs` 覆盖顶层默认 |
| **线下二次编码重复塞入 BOS** | 先以 `tokenize=False` 渲染模板字符串，再调 `tokenizer.encode` 时未关 `add_special_tokens` | 开头多出一个重复 BOS，导致 `prompt_len` 膨胀且 Prefix Caching 哈希全错；优先用一步直出编号或传 `add_special_tokens=False` |
| **超长截断默认关闭且不省 CPU 分词** | `truncate_prompt_tokens` 默认 `None`（超长拒收）；设正数须 $\le$ 可用输入预算（`-1` 自动取满、`0` 截空被拒），且仅超字符估算上界时才预裁文本 | 切勿依赖服务端截断承接无限长文本上传；多模态截断还须保证媒体占位符不被切碎 |
| **多模态条目上限与 `enable_mm_embeds` 例外** | `--limit-mm-per-prompt` 按媒体条目数限流（未列模态默认 `999`）；开启 `enable_mm_embeds` 传入预计算嵌入且该模态配 `0` 时存在跳过条目校验分支 | 不能把某模态设 `0` 等同于禁止一切预计算嵌入输入；排查超限错误先核对条目数而非像素数 |
| **输入越界 / 负数编号与 `skip_tokenizer_init`** | `InputProcessor` 在进调度前拦截 `< 0` 或大于 `max(tokenizer.max_token_id, model_vocab_size - 1)` 的编号；`skip_tokenizer_init=True` 跳过分词与反分词初始化 | 越界报错属主机 CPU 校验拦截，非 NPU 故障；仅调用方自行保证编号合法且只需整数返回时才启用 `skip_tokenizer_init` |

## 对照源码

### 怎么开

常规文本与对话服务启动时会自动加载配套分词器，无须单独开启开关；需要显式干预时，主要由下面三个入口分别控制“词表从哪加载、走哪套分词后端、对话用哪份模板”：

| 控制目标 | CLI / Python 入口与默认值 | 解析优先级与适用边界 |
| --- | --- | --- |
| 分词器来源 | `--tokenizer` / `tokenizer=None` | 省略时跟随 `model` 路径或仓库 ID；显式指定另一目录时仅替换分词器读取路径，不改变权重来源，且词表映射必须与权重严格配套 |
| 分词器实现 | `--tokenizer-mode` / `tokenizer_mode="auto"` | `auto` 对含 `tekken.json` 或 `tokenizer.model.v*` 的 Mistral 仓库选 `mistral`（部分内置模型在 `ModelConfig` 自动切至专属模式），其余回落 `hf`；`v0.30.0` 支持 `slow`（强制 `use_fast=False`） |
| 服务对话模板 | `--chat-template` / `chat_template=None` | 优先按文件路径读取；打不开且含 `{` 或换行等 Jinja 特征时按模板字面量解析，否则查内置模板目录，仍失败即报错（不修改模型目录原文件） |

在 `v0.30.0` 主基线的 `hf` 路径中，若未传 `--chat-template`，`resolve_chat_template` 按四级顺序回落：① 显式传入或命名模板 → ② `tools is None` 时尝试 `AutoProcessor` 模板 → ③ `AutoTokenizer` 模板 → ④ 预定义模型回落模板；四级皆空才抛 `ChatTemplateResolutionError`。因此“未传 `--chat-template`”不等同于“只读 `tokenizer_config.json`”。此外，`safe_apply_chat_template` 在 `tokenize=True` 且未显式指定 `return_dict` 时强制设 `return_dict=False`，以兼容 Transformers v5 默认返回 `BatchEncoding` 的行为变更，确保下游拿到扁平 `list[int]`（请求级覆盖模板与 `content` 格式见 [API 入口](api-server-entry.md#怎么开)）。

**每条请求允许携带多少多模态媒体：** 启动参数 `--limit-mm-per-prompt`（对应 `MultiModalConfig.limit_per_prompt`，默认空字典，未列出的模态上限默认取 `999`）按媒体条目数限制单条输入的模态数量（非像素数或视觉 token 数）。注意若额外开启 `enable_mm_embeds` 传入预计算的 `EmbeddingItems` / `DictEmbeddingItems`，当该模态上限配为 `0` 时存在跳过条目数校验的分支，因此不能把 `0` 泛化为禁止一切形式的嵌入输入。

**对话从哪里接着生成（请求 JSON 顶层字段，不放入 `SamplingParams`）：**

| 请求顶层字段 | 默认值与作用 | 优先级与互斥边界 |
| --- | --- | --- |
| `add_generation_prompt` | Chat 默认 `true`；在模板末尾追加助手起始引导符 | 具体插入哪些标记由模型模板决定，不改变输出 token 预算 |
| `continue_final_message` | Chat 默认 `false`；保持最后一条消息未闭合以续写前缀 | 续写最后一条 `assistant` 消息时必须同时显式设 `add_generation_prompt=false`；两者同为 `true` 直接报错 |
| `add_special_tokens` | Chat 默认 `false`；Completions 默认 `true` | 仅在进入文本编码路径时控制是否补 BOS 等特殊标记；`safe_apply_chat_template` 默认直接返回 token IDs，故仅把 Chat 该字段设为 `true` 不会二次补 BOS |
| `chat_template_kwargs` | Chat 默认 `None`；向 Jinja 模板传入自定义变量 | 服务默认变量先被请求变量覆盖，再由顶层 `add_generation_prompt` / `continue_final_message` 覆写（不能仅靠在此字典塞同名键绕过顶层默认）；未传 `enable_thinking` 而传了 `reasoning_effort` 时按其是否非 `"none"` 自动推导，最终经模板声明变量过滤 |

**超长提示词截断（`truncate_prompt_tokens` 与 `truncation_side`）：** 两者在 Chat / Completions 请求中默认均为 `None`（超长直接拒收，绝不静默丢字）。`truncate_prompt_tokens` 取值范围为 `-1` 至 $2^{63}-1$：正整数 $N$ 最多保留 $N$ 个输入 token，`-1` 自动取当前可用输入预算，`0` 会截成空序列并在后续非空校验被拒。`truncation_side` 可设 `"left"`（丢弃左侧开头、保留尾部）或 `"right"`（丢弃右侧尾部、保留开头）；`None` 时继承 `tokenizer.truncation_side`（无 `tokenizer` 时退回保留开头的切片）。例如服务 `max_model_len = 12`、请求设输出 `4`，可用输入预算为 `8`，原编号为 `[10..19]`：设 `truncate_prompt_tokens=6` 配 `left` 得 `[14..19]`、配 `right` 得 `[10..15]`，设 `-1` 保留 `8` 个，而设 `9` 哪怕原输入更短也会因超出预算 `8` 被拒（多模态输入还须保证媒体占位符完整，输出预算取小规则见 [API 长度参考](api-server-entry.md#怎么开)）。

### 会报什么错

- **参数与模态冲突**：显式同设 `add_generation_prompt=True` 与 `continue_final_message=True` 报 `Cannot set both continue_final_message and add_generation_prompt to True.`；非法 `truncation_side`、小于 `-1` 或大于可用输入预算的 `truncate_prompt_tokens` 在协议/分词参数层直接拦截；`limit_mm_per_prompt` 传负数或请求媒体数超限同样拒绝（`image=1` 不会自动拼合多图）。
- **分词器模式与模板加载失败**：未注册模式报 `No tokenizer registered for tokenizer_mode=...`；在 `v0.30.0` 中同时指定 `slow` 与 `use_fast=True` 报 `Cannot use the fast tokenizer in slow tokenizer mode.`；模板参数像路径却不存在时前置校验报 `appears path-like, but doesn't exist`，加载失败报 `looks like a file path, but it failed to be opened`；四级回落均无可用模板时抛 `ChatTemplateResolutionError`。
- **输入长度与词表越界**：`InputProcessor` 拒绝空 decoder 提示词、`prompt_len > max_model_len` 的超长提示词，以及生成任务中 `prompt_len == max_model_len`（连 1 个输出位置都没留）的请求；当输入包含负数编号或最大编号超过词表兼容上界时，报 `Token id … is out of vocabulary`。以上均属主机入口校验错误，排查时不要误归因于 NPU 算子故障。

### 开销和什么时候别开

开启 `truncate_prompt_tokens` 只能缩短送进 NPU 的序列，仅在文本超出字符上界估算值 `max_input_chars` 时先按显式方向预裁文本，不能完全省掉主机 CPU 分词开销，切勿依赖服务端截断去承接无限长文本上传。修改模板变量或特殊标记开关会改变 `prompt_token_ids`，压测或对比 prefix caching 命中率时必须锁死同一套模板参数。`skip_tokenizer_init=True` 会跳过分词器与反分词器初始化，仅适用于调用方已自行保证 `prompt_token_ids` 合法且只需收回整数编号的内部链路。

### 源码位置

按请求流向阅读 `v0.30.0` 主基线源码：先看 `vllm/renderers/hf.py` 的 `resolve_chat_template` 与 `safe_apply_chat_template` 如何完成四级模板回落与一步分词，再看 `vllm/renderers/params.py` 的参数合并与截断；接着在 `vllm/v1/engine/input_processor.py` 核对长度与词表上下界校验，经 `AsyncLLM.add_request` 登记输出并交由昇腾 `vllm_ascend/worker/model_runner_v1.py` 准备设备输入张量，最后在 `vllm/v1/engine/detokenizer.py` 查看流式增量字节解码与停词过滤（完整跨进程调用链见[调用链页](request-call-chain.md)，四版本演进矩阵见下方合成切片）。

来源索引按结论归并，编号对应页头 `sources`：

- 子词切分概览、对话模板角色边界与稀有词 BPE 算法依据 Transformers 官方文档与 Sennrich 等人的论文 [S1][S2][S3]；`Qwen3-8B` 的 `vocab_size=151936`、`bos_token_id=151643`、`eos_token_id=151645` 依据预设模型配置 [S4]。
- `v0.30.0` 主基线模板四级解析、Transformers v4.44 缺模板报错、`return_dict=False` 兼容及模板异常转 400 `VLLMValidationError` 见 `hf.py`（来源 5–6）[C5]；截断参数与 `_truncation_slice`（由 `_token_truncation` 与 `apply_post_tokenization` 调用）见 `params.py` [C7]；分词器注册表、`auto`/`slow`/`hf`、生成任务默认 `truncation_side="left"` 与 `5.15.0` 门槛见 `registry.py` 及 `ModelConfig`（来源 8、14）[C8]（命令行 `--chat-template` 与路径报错见来源 18、19）。
- `HfTokenizer.max_token_id` 兼容上界计算见 `tokenizers/hf.py` [C9]；`prompt_len`、`routed_experts_prompt_start`、负数与越界编号拦截见 `input_processor.py`（来源 10–11）[C11]；请求提交与 `OutputProcessor` 登记、增量反分词与 `skipped_stop_token_id` 停词跳过分别见 `async_llm.py` 与 `detokenizer.py`（来源 12–13）[C12]（调度判停与 `generation_config` 结束符并入见来源 22、23）。
- 对话顶层字段互斥、变量优先级与 `reasoning_effort` 推导见 `chat_completion/protocol.py` [C15]（Completions 默认与多模态 `limit_per_prompt` / `enable_mm_embeds` 例外见来源 16、17、20、21）；昇腾侧设备 `input_ids` 与 `positions` 准备见 `model_runner_v1.py` [C24]。
- 变体与底层实现：DeepSeek Recipe 的 `special_ranges` 与 `MissingTokenizer` 依据其固定文档 [S25]；HuggingFace `tokenizers` Rust 实现细节见来源 26–28 [S26]；离线核验快照见来源 29–30 [S29]；子词合并步数守恒算式由字节数展开 [D]，开篇切分编号与生僻字缓冲算例属教学设定，本页不含主机分词耗时与并发吞吐实测 [A]。
