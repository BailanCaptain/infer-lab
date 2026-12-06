---
id: hf-model-anatomy
title: 读懂 HuggingFace 模型目录与 config.json：从字段认清架构、显存与坑点
type: concept
origin: direct
summary: >-
  下载几十 GiB 权重并敲下 vllm serve 之前，先拆开 HuggingFace 模型目录里的几份轻量配置文件：结合 Qwen3-8B 与 Qwen3-30B-A3B 算清架构、纯权重与每 token KV cache 显存，并提前排掉 head_dim 少算一半、上下文被悄悄截断、分片缺失与出厂采样覆写等首启暗坑。
aliases:
  - config.json
  - HuggingFace 模型目录
  - HF 模型目录
  - model.safetensors
  - model.safetensors.index.json
  - tokenizer_config.json
  - generation_config.json
  - safetensors
  - 模型配置文件
  - 权重文件结构
  - 模型目录结构
  - tie_word_embeddings
  - architectures
  - model_type
  - vocab_size
chapters:
  - '07'
order: 15
sources:
  - 'vllm@ced6857a:docs/models/supported_models.md#L1-L80'
  - 'vllm-ascend@c09d3e20:docs/source/user_guide/support_matrix/supported_models.md#L1-L151'
  - 'vllm@ced6857a:vllm/transformers_utils/config.py#L398-L416'
  - 'vllm@ced6857a:vllm/transformers_utils/config.py#L757-L860'
  - 'vllm@ced6857a:vllm/transformers_utils/config.py#L1138-L1182'
  - 'vllm@ced6857a:vllm/transformers_utils/model_arch_config_convertor.py#L68-L265'
  - 'vllm@ced6857a:vllm/config/model.py#L1130-L1157'
  - 'vllm@ced6857a:vllm/config/model.py#L2277-L2367'
  - 'vllm@ced6857a:vllm/config/model.py#L2393-L2505'
  - 'vllm@ced6857a:vllm/model_executor/model_loader/weight_utils.py#L610-L637'
  - 'vllm@ced6857a:vllm/renderers/hf.py#L263-L315'
  - 'vllm@ced6857a:vllm/model_executor/models/qwen3.py#L99-L102'
  - 'vllm@ced6857a:vllm/model_executor/models/qwen3_moe.py#L376-L396'
  - 'vllm-ascend@c09d3e20:vllm_ascend/quantization/configs/fp8_config.py#L26-L60'
verified:
  - releases/v0.30.0
evidence: C
relations:
  - to: request-overview
    kind: builds-on
    note: 先通过请求全景理解词表、层数、隐藏维度和 KV cache 在推理中的作用，再回过头看它们在模型目录里的具体数值定义
  - to: token
    kind: builds-on
    note: tokenizer.json、tokenizer_config.json 与 chat_template 如何把对话渲染并切成 token 编号，详见 token 页
contradicts: []
updated: '2026-12-03'
---

**一个 HuggingFace 模型仓库里，99.9% 的磁盘空间装的是几十 GiB 肉眼读不懂的 `.safetensors` 权重张量，而真正决定服务能不能顺利拉起来的，往往是目录顶层那几份只有几 KB 到几 MB 的纯文本 JSON 与模板文件。**

很多人第一次上线新模型，习惯上来就整仓拉取几十 GiB 权重，等了半小时再直接敲 `vllm serve`，结果三秒就炸出一串报错：不是卡上显存根本放不下，就是量化格式昇腾不认，或者服务明明跑起来了，聊两句才发现上下文被悄悄截成了 `4096`。其实根本不用等权重下完——在动手之前花两分钟把这几份轻量“建筑蓝图”翻一遍，架构支不支持、单卡放不放得下、每条对话吃多少显存，心里就已经有底了。

## 为什么启动服务前要先看模型目录

引擎启动时也是先读这几份小文件，最后才真正把权重搬上 NPU 显存。你可以把这几份配置文件当成模型的「身份证 + 施工图 + 字典 + 出厂预设」：在拉取大文件前先核对四件事，就能挡掉绝大多数首次启动翻车：

1. **先看“认不认得这张脸”**：瞄一眼 `architectures` 和 `model_type`，立刻知道当前版本的 `vllm` 与 `vllm-ascend` 里有没有写好对应的模型代码，省得下载完才报模型未注册。
2. **再算“卡上装不装得下”**：把层数、隐藏维度、注意力头数、词表大小和数值精度带进两条初中代数式，就能估出纯权重静态显存和每 token 的 [KV cache](kv-cache.md)（保存历史键和值向量的缓存，避免生成每个新字时把前文重算一遍）占用，提前决定单卡跑还是多卡切分。
3. **顺手查“会不会聊到一半哑火”**：确认对话模板 `chat_template` 在不在，顺带看一眼 `tokenizer_config.json` 里的 `model_max_length` 有没有被打包者误填得很小、悄悄把模型的长上下文能力砍掉一截。
4. **最后对“量化格式合不合昇腾胃口”**：分清这份目录走的是通用的 `quantization_config`（比如 `compressed-tensors` 或原生 `fp8`），还是昇腾 ModelSlim（昇腾模型压缩量化工具）导出的 `quant_model_description.json`，避免启动直接拒载。

## 模型目录文件地图：启动时谁读哪份文件

走进一个标准的 HuggingFace 模型目录，真正左右推理行为的文件可以收成五堆：外层是几份打开文本编辑器就能看懂的蓝图文件，深处则是塞满几十 GiB 权重数字的 `.safetensors` 金库和分片清单。先看下面这张立体剖面，把五类文件的分工在脑子里立起来：

```wiki-diagram
file: hf-plate-folder-cutaway
```

知道了每堆文件大概管什么，再顺着启动顺序看清引擎怎样把这五类文件分别接进系统、每一条路上最容易踩中哪颗雷：

```wiki-diagram
file: hf-directory-file-map
```

把上面五条路径收成一张开工前速查表，哪类文件缺了或写偏了会出什么现象，一目了然：

| 目录文件 | 它记录什么 | 缺失或写偏了会发生什么 |
| --- | --- | --- |
| `config.json`（Mistral 系常用 `params.json`；多模态语言主干常包在 `text_config` 里） | 模型类名、层数、隐藏维度、注意力头与 MoE 参数、词表大小、默认精度 `torch_dtype`、可选的 `quantization_config` | 缺文件直接启动失败；漏写 `architectures` 时引擎会尝试按 `model_type` 查表补救，再查不到就必须传 `--hf-overrides` 手动指路 |
| `tokenizer.json` / `tokenizer.model`、`tokenizer_config.json`、可选 `chat_template.jinja` | 词表切分规则、起止控制符编号、把多轮对话拼成提示词的 Jinja 模板，以及分词器标注的 `model_max_length` | 缺对话模板时服务照常启动，但一发 `/v1/chat/completions` 就报模板失败；`model_max_length` 填小了会无声无息把默认上下文上限截短 |
| `model.safetensors` 或分片文件 + `model.safetensors.index.json` | 真正的模型权重张量；多片切分时，索引里的 `weight_map` 标明每个权重张量住在哪个分片里 | 断点续传少下任何一片，加载前立刻抛 `FileNotFoundError`；目录同时混放了合并权重和分片文件时，引擎也靠这份索引去重，千万别手滑删掉 |
| `generation_config.json` | 模型出厂预设的采样超参数（如 `temperature`、`top_p`、`top_k`、额外停词 `eos_token_id`） | 只要请求里没传采样参数，引擎就会悄悄沿用这里的出厂设定，而不是框架内置默认值 |
| `quantization_config`（或早期 `hf_quant_config.json`）与 `quant_model_description.json` | 量化位宽、分组缩放粒度、激活缩放方式与逐层量化清单 | 目录下出现 `quant_model_description.json` 会自动切入昇腾 `--quantization ascend`；原生 `fp8` 若缺少逐块缩放参数会直接拒载 |

你在[一次请求全景鸟瞰](request-overview.md)里看到的整套运行时流程——切出 token（分词器把文字切成的整数编号）、逐层前向与读写 KV cache、末端投影采样——几乎所有张量尺寸和行为开关，都是在启动阶段从这五堆文件里读出来的（分词与对话模板的切分细节见 [token](token.md)）。

## 逐个读懂 config.json：用 Qwen3-8B 与 Qwen3-30B-A3B 算清架构与显存

直接按字母顺序硬背 `config.json` 里的几十个字段很容易发懵，更好的办法是按「它帮我们回答什么部署问题」分成六组来读。下面我们拿 `v0.30.0` 主基线的两把教学标尺——稠密模型 `Qwen3-8B` 与稀疏混合专家（MoE）模型 `Qwen3-30B-A3B`，再配一个首尾共享词表的小模型 `Qwen3-0.6B`——逐组把数字和暗坑讲透。

### 身份与模型族：architectures、model_type 与多模态 text_config

打开 `config.json`，第一眼先认清“它到底是什么结构”：

- `Qwen3-8B` 写着 `"architectures": ["Qwen3ForCausalLM"]` 与 `"model_type": "qwen3"`，说明它是每一层都走普通稠密前馈网络的因果语言模型；
- `Qwen3-30B-A3B` 写着 `"architectures": ["Qwen3MoeForCausalLM"]` 与 `"model_type": "qwen3_moe"`，说明每层前馈部分换成了稀疏路由的多专家结构。

启动时引擎优先认 `architectures` 列表里的具体类名。如果某些微调工具导出的文件漏掉了这一项，引擎会退一步按 `model_type` 去内置映射表里反查；实在查不到时，你也不用改磁盘文件，传 `--hf-overrides` 在内存里补上架构名即可。另外，遇到图文或多模态模型时别被顶层字段骗了——语言主干的层数、隐藏维度和头数经常藏在子对象 `text_config` 里，引擎会自动把它剥壳解包出来再算尺寸：

```wiki-diagram
file: hf-fig-identity-unpack
```

### 核心尺寸与 GQA：head_dim 不一定等于 hidden_size ÷ num_attention_heads

接下来六项尺寸字段直接敲定每一层矩阵长啥样、每张卡要留多少缓存：

- `hidden_size`（记为 $H$）：隐藏向量（模型在层与层之间传递的中间特征向量）的长度。
- `num_hidden_layers`（记为 $L$）：Transformer 结构纵向堆叠了多少层。
- `num_attention_heads`（记为 $n_q$）：查询（Q）注意力头的个数。
- `num_key_value_heads`（记为 $n_{\text{kv}}$）：键（K）和值（V）的头数。只要 $1 < n_{\text{kv}} < n_q$，就说明多个 Q 头共享同一组 KV 头，也就是 GQA（分组查询注意力，原理见 [GQA](gqa.md)）；如果文件干脆没写这一项，引擎默认令 $n_{\text{kv}} = n_q$，退回传统多头注意力（MHA）。
- `head_dim`（记为 $d_h$）：单个注意力头里每个 Q、K、V 向量的维度。
- `intermediate_size`（记为 $I$）：稠密前馈网络（MLP）中间展开的宽度。在 Qwen3 采用的 SwiGLU（门控激活函数）结构里，每层包含 `gate_proj`、`up_proj`、`down_proj` 三块线性矩阵。

读到这一组，几乎每个初学者都会顺手踩进一个 **直接少算一半的坑**：早年很多模型满足 $d_h = H / n_q$，但 `Qwen3-30B-A3B` 偏偏不按这套来。它的 `hidden_size` 是 `2048`、`num_attention_heads` 是 `32`，按旧习惯一除好像是 `64`；可 `config.json` 白纸黑字写着 `"head_dim": 128`！也就是说，它的查询投影把宽度从 `2048` 主动拉宽到了 $32 \times 128 = 4096$。

引擎建层时永远优先相信显式写出来且大于 `0` 的 `head_dim`（连同 `q_norm` 和 `k_norm` 都按 `128` 构造），只有没写或为 `0` 时才做整除兜底。要是部署前手算错用 `64`，算出来的注意力参数和每 token KV cache 占用都会整整少一半——上机一跑就莫名其妙爆显存：

```wiki-diagram
file: hf-fig-headdim-trap
```


### 混合专家（MoE）字段：显存按总参数买单，算力按激活参数买单

遇到 `"model_type": "qwen3_moe"` 时，每层原本那块庞大的稠密前馈网络被拆成了许多座小“专家房间”，再配一个负责指路的路由器（MoE，混合专家结构，原理见 [MoE](moe.md)）。`Qwen3-30B-A3B` 靠下面五个字段把这套结构说清楚：

- `num_experts`（`128`）：每一层里备好的全部路由专家总数（可供路由器挑选的整个专家池）。
- `num_experts_per_tok`（`8`）：单个 token 经过这一层时，路由器实际点亮并进入计算的专家个数 $k$。
- `moe_intermediate_size`（`768`）：单个专家内部前馈投影的展开宽度。
- `decoder_sparse_step`（`1`）与 `mlp_only_layers`（`[]`）：联手决定第 $i$ 层（从 `0` 起算）究竟做成稀疏 MoE 层，还是保留普通稠密 MLP 层。只有当这一层不在 `mlp_only_layers` 清单里、专家总数大于 `0` 且编号满足周期步长时，引擎才会为它构造 MoE 模块，否则照旧按 `intermediate_size` 走稠密 MLP：

$$i \notin \text{mlp\_only\_layers}, \quad \text{num\_experts} > 0, \quad (i + 1) \bmod \text{decoder\_sparse\_step} = 0$$

对照 `Qwen3-30B-A3B`，它的 `mlp_only_layers` 是空的、`decoder_sparse_step = 1`，所以全部 48 层都是 MoE 层。读 MoE 参数最关键的是把**总参数量**和**激活参数量**彻底分开看：每个 token 前向时只点亮 8 个专家（激活参数仅 `3.35B`），决定了每步要算多少乘加；但引擎根本没法提前猜中下一句话会选中哪几个专家，所以加载时必须把 128 个专家（总参数 `30.53B`，BF16（16 位脑浮点）纯权重 `56.87 GiB`）统统常驻在显存里，单张 `32 GiB` 卡根本放不下。反过来，因为它的 KV 头数 `num_key_value_heads` 只有 `4`，即便叠了 48 层，每 token 的 BF16 KV cache 也只有 `96.0 KiB`，比 `Qwen3-8B` 的 `144.0 KiB` 反而省了三分之一。

```wiki-diagram
file: hf-fig-moe-gate-and-bars
```

### 词表与首尾共享：`vocab_size`、`tie_word_embeddings` 与权重核对

模型最前端的查表层 `embed_tokens` 和最末端的打分输出层 `lm_head`，行数都由词表大小 `vocab_size`（记为 $V$）定死（机制见 [embedding](embedding.md) 与 [lm_head](lm-head.md)）。如果 `tie_word_embeddings` 写成 `true`，首尾干脆共用同一张 $V \times H$ 权重表，直接省下一整份输出矩阵；写成 `false` 时，首尾各自存一份。

在 Qwen3 家族里，`Qwen3-8B` 和 `Qwen3-30B-A3B` 都是 `false`。单是首尾这两张表，在 `Qwen3-8B` 里就合占 $2 \times 151,936 \times 4,096 = 1,244,659,712$ 个参数（约 `1.24B`，BF16 下 `2.32 GiB`）。轻量级的 `Qwen3-0.6B`（`hidden_size = 1024`）则把开关设为 `true`，省下 `155,582,464`（约 `0.16B`）参数，让总参数压到 `0.60B`（不含嵌入层 `0.44B`）。

有些二次微调模型导出时忘了改配置：`config.json` 还留着 `tie_word_embeddings: true`，可权重文件里偏偏存了一份独立训练的 `lm_head`。旧版本引擎一味听信配置强行共享，结果把独立训练的输出头静默扔掉，生成质量一落千丈。在 `v0.30.0` 基线里，引擎加载前会先扫一遍检查点：只要发现独立 `lm_head` 存在，就先临时把开关改成解绑并把两份权重都载进来，再比对两张表数值是否一致，确认真的不同就保持解绑、绝不静默丢权重。

```wiki-diagram
file: hf-fig-tie-and-untie
```

### 上下文窗口与位置编码：`max_position_embeddings`、`rope_theta` 与 `rope_scaling`

`max_position_embeddings` 给出位置编码的基准长度（三款 Qwen3 预设都是 `40960`），`rope_theta` 控制 [RoPE（旋转位置编码）](rope.md) 的基准频率（`1000000`）。很多人看到长上下文模型配置里带了 `rope_scaling`（较新 Transformers 版本也可能统一记作 `rope_parameters`）就习惯随手把基准长度再乘一次 `factor`，但引擎其实分两派处理：

- **`linear`、`dynamic` 等传统外推缩放**：把基准长度乘以 `factor` 得到新的最大上下文（如果配置里误把 `factor` 写成 `null`，引擎会打印警告并回落按 `1.0` 算）。
- **`yarn`、`su`、`longrope`、`llama3`、`deepseek_yarn`、`deepseek_llama_scaling` 与 `gemma3`**：引擎默认 `max_position_embeddings` 已经写的是扩展后的最终长度，**不会再乘一遍 `factor`**。遇到 `longrope` 时还有一条保护：如果你没手动传 `--max-model-len`（或传了 `-1`），引擎会先退回 `original_max_position_embeddings`，避免短对话精度受损。

```wiki-diagram
file: hf-fig-rope-scaling
```

### 精度与量化：`torch_dtype` 兜底推断与昇腾量化门禁

`torch_dtype`（部分模型写成 `dtype`）说明权重文件里的原始数值精度。三款 Qwen3 预设都写着 `"bfloat16"`，每个参数占 `2` 字节（BF16，16 位脑浮点）。哪怕某份 `config.json`（连同多模态子配置）粗心漏写了这个字段，引擎也不会马上报错，而是主动翻开 `.safetensors` 文件头里的张量元数据，按公共可广播类型反推出真实精度；只有连文件头也查不到时，才退回 `float32`。使用默认的 `--dtype auto` 启动时，如果探测到权重是 `float32`，引擎会自动把它降精度到当前硬件的首选半精度（昇腾 A2/A3 上通常是 BF16）。

如果这份模型经过了 [量化](quantization.md)（把权重或激活压到 8 bit 甚至 4 bit 以省显存、提带宽利用率），目录里会出现两条截然不同的识别路径：

- **上游通用量化路径**：`config.json` 里嵌着 `quantization_config` 字典（ModelOpt（英伟达量化工具）0.29 及早期模型放在同目录的 `hf_quant_config.json`），靠其中的 `quant_method` 指明格式（例如 `compressed-tensors` 或原生 `fp8`）。
- **昇腾 ModelSlim 路径**：用昇腾官方工具 ModelSlim 导出的权重目录里，会多出一份 `quant_model_description.json`。在 `v0.30.0` 下，只要插件扫到这份文件，就会自动把量化后端切成 `"ascend"`（等效于加上 `--quantization ascend`）；没扫到时再顺着看 `quantization_config.quant_method` 是不是 `"compressed-tensors"` 或 `"fp8"`。

这里有一道必须提前避开的硬门禁：昇腾的原生 `fp8` 路径只接纳**按权重块（block-wise）缩放且开启动态激活**的权重，也就是配置里必须同时写明 `weight_block_size` 和 `"activation_scheme": "dynamic"`。如果你拿到的是逐张量（per-tensor）或逐通道（per-channel）的原生 FP8 权重，启动校验会直接抛 `NotImplementedError` 拦下，只能改用 ModelSlim 或 `llm-compressor` 重新导出。

```wiki-diagram
file: hf-fig-dtype-and-quant
```


### 完整算账对照：Qwen3-8B vs Qwen3-30B-A3B

把全部字段合拢算总账前，先看一眼 `Qwen3-30B-A3B` 的立体通道剖面：一个 token 从首端词嵌入进入，穿过显式 `head_dim = 128` 的 `32Q : 4KV` 注意力层后，路由器从 `128` 间常驻显存的专家机房里单步只点亮 `8` 间，最后进入独立输出头打分：

```wiki-diagram
file: hf-plate-moe-cutaway
```

把前面六组字段拼成总表（以下静态账目按 `config.json` 张量形状严格展开，以 BF16 每参数 2 字节计，未包含前向中间激活、算子工作区与 CANN 运行时预留），三款预设模型的核心规格一目了然：

| 配置与派生指标 | `Qwen3-8B` | `Qwen3-30B-A3B` | `Qwen3-0.6B`（共享词表对照） |
| --- | --- | --- | --- |
| `architectures` / `model_type` | `Qwen3ForCausalLM` / `qwen3` | `Qwen3MoeForCausalLM` / `qwen3_moe` | `Qwen3ForCausalLM` / `qwen3` |
| 层数 `num_hidden_layers` ($L$) | `36` | `48` | `28` |
| 隐藏维度 `hidden_size` ($H$) | `4096` | `2048` | `1024` |
| Q 头数 / KV 头数 / `head_dim` | `32` / `8` / `128` | `32` / `4` / `128`（非 `2048/32`） | `16` / `8` / `128` |
| MLP / MoE 维度 | 稠密 `I = 12288` | `128` 选 `8`，单专家 `I_moe = 768` | 稠密 `I = 3072` |
| `vocab_size` / `tie_word_embeddings` | `151936` / `false` | `151936` / `false` | `151936` / `true` |
| 总参数量 / 单 token 激活参数 | `8.19B` / `8.19B` | `30.53B` / `3.35B` | `0.60B` / `0.60B` |
| BF16 纯权重占用 | `15.26 GiB` | `56.87 GiB` | `1.11 GiB` |
| 每 token BF16 KV cache（全层） | `144.0 KiB` | `96.0 KiB` | `112.0 KiB` |

把 `Qwen3-8B` 和 `Qwen3-30B-A3B` 并排画成结构与显存对照，两组反差立刻浮出水面：在注意力层，`30B-A3B` 靠 `32 × 128 = 4096` 撑宽了查询投影（大于 `H = 2048`），KV 头却压到了 `4` 个；到了前馈层，`128` 个专家把静态权重拉高到 `56.87 GiB`，单步却只点亮 `8` 个，每 token 全层 KV cache 反而比 `8B` 少了整整三分之一：

```wiki-diagram
file: hf-qwen3-dense-vs-moe-anatomy
```

标准因果语言模型的总参数，就是前端词嵌入、$L$ 层注意力与前馈、末层归一化 `model.norm` 以及独立 `lm_head` 五项之和（当 `tie_word_embeddings` 为 `false` 时 $P_{\text{lm\_head}} = H \times V$，共享时为 `0`）：

$$P_{\text{total}} = V \times H + L \times \bigl(P_{\text{attn}} + P_{\text{ffn}}\bigr) + H + P_{\text{lm\_head}}$$

而每个 token 在全部 $L$ 层新占用的 KV cache 字节数，只跟 K/V 两份张量、层数 $L$、KV 头数 $n_{\text{kv}}$、单头维度 $d_h$ 和精度字节数 $\text{bytes}$（BF16 为 `2`）有关，跟专家总数或词表大小毫无关系：

$$\text{KV}_{\text{token}} = 2 \times L \times n_{\text{kv}} \times d_h \times \text{bytes}$$

把两款模型的真实数字代进去，逐模块对账如下（`Qwen3-30B-A3B` 的 `q/o_proj` 按 `32 × 128 = 4,096` 算，显存按全部 `128` 个专家驻留计，单步计算按 `8` 个激活专家计）：

| 拆解模块与静态指标 | `Qwen3-8B`（稠密 36 层，`H = 4,096`） | `Qwen3-30B-A3B`（稀疏 MoE 48 层，`H = 2,048`） |
| --- | --- | --- |
| 首端 `embed_tokens`（$V \times H$） | `151,936 × 4,096 = 622,329,856` | `151,936 × 2,048 = 311,164,928` |
| 单层 Attention（$P_{\text{attn}}$，含 `q_norm`/`k_norm`） | `41,947,392`（`q_dim = 4,096`，`kv_dim = 1,024`） | `18,876,672`（`q_dim = 4,096`，`kv_dim = 512`） |
| 单层前馈：全量驻留 | 稠密 MLP：`150,999,040` | 128 专家：`604,243,968` |
| 单层前馈：单步激活 | 同上：`150,999,040` | 8 专家：`38,012,928` |
| $L$ 层主体 + `model.norm` + 独立 `lm_head`（驻留） | `7,568,405,504` | `30,220,957,696` |
| $L$ 层主体 + `model.norm` + 独立 `lm_head`（单步激活） | `7,568,405,504` | `3,041,867,776` |
| 整模型总参数 | `8,190,735,360`（`≈ 8.19B`） | `30,532,122,624`（`≈ 30.53B`） |
| 单 token 激活参数 | `8,190,735,360`（`≈ 8.19B`） | `3,353,032,704`（`≈ 3.35B`） |
| BF16 纯权重静态显存（每参数 `2 B`） | `15.26 GiB`（`16,381,470,720 B`） | `56.87 GiB`（`61,064,245,248 B`） |
| 单层每 token BF16 KV cache | `4,096 B`（`2 × 8 × 128 × 2 B`） | `2,048 B`（`2 × 4 × 128 × 2 B`） |
| 全模型每 token BF16 KV cache | **`144.0 KiB`**（`36` 层） | **`96.0 KiB`**（`48` 层） |

算清这两本账，开机前就能先敲定大致的并行切分策略（完整切分与通信账见 [张量并行 TP](tensor-parallel.md)、[数据并行 DP](data-parallel.md) 与 [专家并行 EP](expert-parallel.md)）：

| 你的显存账与部署场景 | 推荐优先试的并行组合 | 背后的显存与通信考量 |
| --- | --- | --- |
| **单卡装得下且余量充足**（如 `64 GiB` 卡跑 `Qwen3-8B` BF16 `15.26 GiB`） | **单卡 `TP=1`**；多卡扩吞吐优先跑多副本 **`DP`**，不要盲目拉 `TP=8` | 单卡零跨卡通信；小模型强拉高 `TP` 会引入每层 `All-Reduce`（跨卡全局归约求和）同步延迟，反而拖慢速度 |
| **单卡装不下稠密模型**（如 `32 GiB` 卡跑 `32B` 稠密权重） | 机内最小够装的 **`TP=2` 或 `TP=4`**（走机内高速互联） | 按卡数均摊权重与 `KV` 头（注意 `TP > n_kv` 时 `KV` 头会在卡间复制，不再继续省 `KV`） |
| **稀疏混合专家模型**（如 `Qwen3-30B-A3B` BF16 `56.87 GiB`） | 多卡开启 **`--enable-expert-parallel`**（如 `TP=4+EP=4` 或 `DP=2+TP=4+EP=8`） | 路由专家按 `EP` 整份分散到各卡，注意力层按 `DP × TP` 分组独立承接并发请求 |

不用自己按计算器，直接在下方快速初筛台试填参数，或者打开完整版 [部署算账台](#/tools?tab=calculator) 输入目标模型的 `config.json` 字段与并发长度，算清每张卡的权重与 KV 预算后，还能一键把方案送入 3D 硬件装机视图（`#/hardware?deploy=...`），直观透视整机每张 NPU 卡的实时显存水位：

```wiki-tool
tool: deploy-calculator
mode: quick-screen
title: 部署算账台 · 快速初筛视图
summary: 对照 config.json 的层数、隐藏维度、KV 头数与 dtype，快速初筛单卡/多卡权重与每 token KV 显存门槛。
model: Qwen3-8B
```

## 躲在另外四份配置文件里的首启暗坑

不少启动报错或输出诡异，罪魁祸首并不在 `config.json`，而是藏在同目录的另外四份轻量文件里。先看下面这张四象限排查图，把四个暗坑的触发路径和表象一次摸清：

```wiki-diagram
file: hf-fig-four-hidden-traps
```

1. **`chat_template` 缺模板导致对话接口拒单**：引擎会按四级优先级顺次找对话模板——先看命令行 `--chat-template`，再试多模态 `AutoProcessor`（仅在未手动传模板且未开工具调用时），接着读分词器 `AutoTokenizer`（来自 `tokenizer_config.json` 或独立 `chat_template.jinja`），最后尝试按模型名回落内置模板。如果四级全空（裸预训练权重很常见），服务能正常拉起，但一收到 `/v1/chat/completions` 就会报模板解析失败。
2. **`tokenizer_config.json` 的 `model_max_length` 静默截短上下文**：哪怕 `config.json` 写着 `max_position_embeddings = 40960`，引擎确定默认上下文上限时仍会和分词器的 `model_max_length` 取较小值（$\min(\text{derived\_max\_model\_len}, \text{model\_max\_length})$）。要是打包者手滑填了个 `4096` 或 `8192`，上下文就会被无声砍半；此时手动传更大的 `--max-model-len` 会直接抛 `ValueError`，必须修正该字段或在确认安全后通过 `VLLM_ALLOW_LONG_MAX_MODEL_LEN=1` 放行。
3. **`model.safetensors.index.json` 缺片立停与防重去重**：多片切分权重加载前，引擎会把 `weight_map` 登记的分片名单和磁盘文件对一遍，断点续传只要漏掉任意一片就立刻抛 `FileNotFoundError`。如果目录里混放了合并权重 `consolidated*.safetensors` 和分片文件，引擎也全靠这份索引筛除重复项，千万别误删。
4. **`generation_config.json` 静默接管采样与追加停词**：请求里没写 `temperature`、`top_p`、`top_k` 或 `repetition_penalty` 时，引擎默认照搬 `generation_config.json`（文件不存在时尝试从 `config.json` 构造），想彻底切回框架默认须在启动时加 `--generation-config vllm`。更隐蔽的是停词：只要没设 `ignore_eos=True`，文件里附带的额外 `eos_token_id` 会和请求传入的 `stop_token_ids` **取并集**，光改请求里的停词列表挡不住它提前截断（详见 [采样与解码](sampling.md)）。

## 生产边界与防坑速查表

| 上线前检查项 | 常见踩坑症状 | 根因与成立边界 | 首选修复动作 |
| --- | --- | --- | --- |
| `head_dim` 显式字段 | `Qwen3-30B-A3B` 预算看似充裕，上机却莫名 OOM（显存溢出） | `H = 2048`、`n_q = 32` 但显式 `head_dim = 128`，按 `H / n_q = 64` 估算会把注意力权重与 KV cache 算少一半 | 先读显式 `head_dim > 0`，再带入 [部署算账台](#/tools?tab=calculator) 复核显存水位 |
| `tokenizer_config.json` | 40K 模型聊到 4K/8K 就被截断，传大 `--max-model-len` 报错 | `_get_and_verify_max_len` 与分词器 `model_max_length` 取较小值 | 核对并修正 `model_max_length`，或确认安全后配 `VLLM_ALLOW_LONG_MAX_MODEL_LEN=1` |
| 原生 `FP8` 量化目录 | 启动即抛 `NotImplementedError` 拒载 | 昇腾 `AscendFp8Config` 仅接纳带 `weight_block_size` 且 `activation_scheme == "dynamic"` 的分块动态 FP8 | 改用昇腾 ModelSlim（生成 `quant_model_description.json`）或 `llm-compressor` 重新量化 |
| `tie_word_embeddings` 错配 | 旧版微调模型生成乱码或质量骤降 | 配置写 `true` 但权重带独立 `lm_head`；`v0.30.0+` 已加加载前探测解绑保护，旧版会静默丢弃 | 保持 `v0.30.0+` 主基线，并在上线前用目录自检脚本核对字段与权重键名 |
| `generation_config.json` | 不传采样参数时回复发散或提前吐停词 | 请求缺省时静默沿用出厂参数，且文件内 `eos_token_id` 与请求停词取并集 | 需要框架统一默认行为时加 `--generation-config vllm`，或按需显式传 `ignore_eos=True` |


## 对照源码

### 怎么排查目录问题

在本地模型目录下，用只读命令几秒钟就能把关键字段一次打印齐，确认无误后再拉起 `vllm serve`：

```bash
# 1. 查看 JSON 元数据、量化描述文件与分片是否完整
ls -lh *.json *.jinja *.safetensors 2>/dev/null

# 2. 检查架构、尺寸、head_dim、dtype、MoE 与量化字段
python3 -c '
import json
c = json.load(open("config.json"))
tc = c.get("text_config", c)
keys = [
    "architectures", "model_type", "hidden_size", "num_hidden_layers",
    "num_attention_heads", "num_key_value_heads", "head_dim",
    "intermediate_size", "num_experts", "num_experts_per_tok",
    "moe_intermediate_size", "vocab_size", "tie_word_embeddings",
    "max_position_embeddings", "rope_scaling", "torch_dtype", "dtype",
    "quantization_config",
]
print({k: tc.get(k, c.get(k)) for k in keys if k in tc or k in c})
'

# 3. 检查分词最大长度截断、chat_template、默认采样参数与分片索引缺失
python3 -c '
import json, os
if os.path.exists("tokenizer_config.json"):
    t = json.load(open("tokenizer_config.json"))
    print("tokenizer model_max_length:", t.get("model_max_length"), "has chat_template:", bool(t.get("chat_template")))
if os.path.exists("generation_config.json"):
    print("generation_config:", json.load(open("generation_config.json")))
if os.path.exists("model.safetensors.index.json"):
    wm = json.load(open("model.safetensors.index.json"))["weight_map"]
    shards = sorted(set(wm.values()))
    missing = [s for s in shards if not os.path.exists(s)]
    print("index shards:", len(shards), "missing:", missing)
'
```

### 源码位置

- **模型支持清单与配置读取入口**：上游支持模型文档说明架构注册约定[S1]，昇腾支持矩阵文档汇总硬件与精度约束[S2]；`get_config` 识别 `config.json` / `params.json` / `hf_quant_config.json` 并按 `model_type` 补齐 `architectures`[C4]；缺 `dtype` 时由 `get_torch_dtype` 扫描 `.safetensors` 文件头推断[C3]；`get_hf_text_config` 剥壳多模态 `text_config`，`try_get_generation_config` 读取出厂采样与额外停词[C5]。
- **维度优先级、解绑保护与上下文上限**：`ModelArchConfigConvertorBase.get_head_size` 优先采用显式 `head_dim`（避免 `Qwen3-30B-A3B` 算错两倍）[C6]；`maybe_untie_word_embeddings` 在检查点含独立 `lm_head` 时先解绑加载再核验[C7]；`_resolve_auto_dtype` 与 `_get_and_verify_dtype` 处理自动降精度[C8]；`_get_and_verify_max_len` 与 `tokenizer_config.json["model_max_length"]` 取较小值并区分 `rope_scaling` 缩放规则[C9]。
- **Qwen3 模型层、分片索引与对话模板**：`Qwen3Attention` 依 `head_dim` 构造 Q/K/V 投影与归一化[C12]；`Qwen3MoeDecoderLayer` 依 `mlp_only_layers` 与 `decoder_sparse_step` 决定 MoE 或稠密 MLP[C13]；`filter_duplicate_safetensors_files` 校验 `model.safetensors.index.json` 缺片与混合文件去重[C10]；`resolve_chat_template` 按四级顺序解析对话模板[C11]。
- **昇腾原生 FP8 门禁**：`AscendFp8Config._verify_block_quantization` 强制校验 `weight_block_size` 与动态激活，否则抛 `NotImplementedError` 拦截[C14]。
- **算账推导与成立边界**：`Qwen3-8B`（`8.19B` 参数 / `15.26 GiB` BF16 权重 / `144.0 KiB` 每 token KV）[D]、`Qwen3-30B-A3B`（`30.53B` 总参 / `3.35B` 激活 / `56.87 GiB` BF16 权重 / `96.0 KiB` 每 token KV）[D] 与 `Qwen3-0.6B`（`0.60B` 参数 / 共享词表节省 `155,582,464` 参数）[D] 均按 `config.json` 张量形状静态展开；字节账目基于 BF16 每参数 2 字节且不含运行时激活、算子工作区与框架预留的静态假设[A]；缺失分片或非逐块 FP8 均在进入前向计算前被校验拦截[I]。
