---
id: mla
title: MLA：历史压成一条潜向量，用时再展开
type: concept
summary: >-
  MLA（Multi-head Latent Attention，多头潜在注意力）把每个位置供所有头使用的 K、V 压成一条共享低秩潜向量存入 KV cache，解码时利用矩阵乘法结合律把上投影吸收到查询与输出两侧而免于逐位置展开，并用解耦 RoPE 小通道化解旋转位置编码对吸收的阻断。
aliases:
  - MLA
  - Multi-head Latent Attention
  - 多头潜在注意力
  - 潜向量
  - latent
  - kv_lora_rank
  - q_lora_rank
  - 低秩压缩
  - 矩阵吸收
  - absorb
  - decoupled RoPE
  - 稀疏 MLA
  - kv_b_proj
  - q_b_proj
chapters:
  - '02'
order: 30
sources:
  - 'https://arxiv.org/html/2405.04434v5'
  - 'https://huggingface.co/Qwen/Qwen3-8B/raw/main/config.json'
  - 'vllm@ced6857a:vllm/config/model.py#L1512-L1545'
  - 'vllm@ced6857a:vllm/config/model.py#L1920-L1940'
  - 'vllm@ced6857a:vllm/model_executor/utils.py#L70-L143'
  - 'vllm-ascend@c09d3e20:vllm_ascend/attention/mla_v1.py#L1270-L1320'
  - 'vllm-ascend@c09d3e20:vllm_ascend/attention/mla_v1.py#L1765-L1860'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ascend_config.py#L901-L943'
  - 'vllm-ascend@c09d3e20:vllm_ascend/models/glm5next/attention.py#L140-L230'
verified:
  - releases/v0.30.0
evidence: C
relations:
  - to: attention-qkv
    kind: builds-on
    note: 多头打分、softmax 和 V 汇合在那里讲；本页只改历史怎样存、怎样读
  - to: kv-cache
    kind: builds-on
    note: MLA 的核心目标是把每个位置写入 KV cache 的多头键值压成一条共享潜向量
  - to: rope
    kind: builds-on
    note: 旋转位置编码会阻断 K 上投影的矩阵吸收，因此标准 MLA 另存解耦 RoPE 段
  - to: gqa
    kind: alternative-to
    note: GQA 靠多个查询头共用同一组 K/V 减缓存；MLA 靠共享潜向量与逐头上投影在更低缓存下保持各头独立 K/V
  - to: linear-attention
    kind: alternative-to
    note: 线性注意力把历史压进固定大小的递推矩阵状态，与按位置保存潜向量的 MLA 形成互补路线
contradicts: []
updated: '2026-12-03'
origin: gap
legacyAnchors:
  放到-glm-双机一个-token-走过一层稀疏-mla: 稀疏选择与零维-nope-变体案例入口
  一个-token-怎样走过一层稀疏-mla: 稀疏选择与零维-nope-变体案例入口
  glm-的这一配置不保存-rope-段: 稀疏选择与零维-nope-变体案例入口
  稀疏选择是压缩之上的另一层机制: 稀疏选择与零维-nope-变体案例入口
---

## 每个历史位置都要把各个头的 K 和 V 全存下来吗？

[Attention（注意力）](attention-qkv.md)让当前位置回头读前文：用查询向量 `query` 与每个历史位置的键向量 `key` 打分，再按权重汇总值向量 `value`。多头注意力把这件事拆成几十套独立的注意力头并行计算；为了避免生成时每步重算旧词，推理引擎把所有历史位置的 `K`、`V` 存入 [KV cache](kv-cache.md)（键值缓存）——头数越多、上下文越长，显存和每步读取带宽就成倍膨胀。

**MLA（Multi-head Latent Attention，多头潜在注意力）先从隐藏向量（层间传递的特征向量 `hidden`）投影出一条较短的共享潜向量（latent）写入 KV cache；计算注意力时，再通过各头专属的上投影矩阵还原，或利用矩阵吸收直接用潜向量参与打分与汇合。**

进入公式推演前，先看清核心存储差异——**逐头保存完整 `K`/`V` 张量 vs 压成一条窄维潜向量卷筒（外加可选的独立位置编码小环）**：

```wiki-diagram
file: mla-plate-vacuum-latent-roll
```

打个比方：普通多头注意力给每个头各抄一份完整笔记；MLA 只记一份所有头共用的精炼摘要，哪个头要读，就用自己的「读法矩阵」从摘要里还原出自己那份 `K` 和 `V`。摘要短，存的就少；各头读法不同，还原出来的 `K`、`V` 依然各不相同。

```wiki-diagram
file: mla-intuition
```

图从上往下读五步：

1. **压缩**：新位置的隐藏向量乘一块所有头共用的下投影矩阵，得到潜向量 $c$，不再逐头各算一份 `K`、`V` 去存。
2. **只存潜向量**：KV cache 里每个位置只留一条 $c$（标准 MLA 另附一小段旋转位置向量）。
3. **取出可见历史**：普通密集 MLA 读取因果范围内的全部历史位置（上图用「`10` 个历史槽位里挑出 `4` 个实色格」同时示意了可叠加稀疏选位的场景；若不做稀疏选择则全部实色格均参与读取，稀疏选位详见[稀疏注意力](sparse-attention.md)）。
4. **展开（或吸收）**：每个头用自己的上投影矩阵从 $c$ 还原出 $K_i$ 和 $V_i$——这只是数学定义；解码推理时通常会把展开「吸收」到查询和输出投影两侧，全程不显式展开。
5. **照常做注意力**：多头打分、Softmax（归一化成和为 `1` 的概率权重）、按权重汇合 `V`，与普通注意力完全一致。MLA 改的是历史怎么存、怎么读，不改注意力本身。

## 为什么要压，代价在哪？

**KV cache 的显存占用和解码（Decode，逐词生成）每步读取流量，都与「每位置每层存多少个数」成正比。** 省缓存主要有两条主流路线：

- **[GQA（Grouped-Query Attention，分组查询注意力）](gqa.md)**：让多个查询头直接共用同一份 `K`、`V`（例如主基线标尺 `Qwen3-8B` 用 `32` 个查询头共享 `8` 个 KV 头），代价是同组查询头看到的 `K`、`V` 完全相同。
- **MLA**：所有头只共用一条低秩潜向量，读出时各头仍有各自独立的上投影矩阵，还原出的 `K`、`V` 互不相同。DeepSeek-V2 论文实验表明，MLA 在比 GQA 和 MQA（多查询注意力，全部查询头共享 `1` 组 KV）缓存更小的前提下，模型效果仍优于普通多头注意力（MHA）。

**MLA 到底省多少？** 以 DeepSeek-V2 / V3 的标准 MLA 维度对照同规模 MHA 与 `Qwen3-8B` GQA（单位置、单层主缓存元素数）：

| 方案（单位置、单层主缓存） | 计算式 | 缓存数值个数 | 相对 128 头 MHA 压缩比 |
| --- | --- | --- | --- |
| 普通多头 MHA（`128` 头 × `128` 维） | $128 \times (128 + 128)$ | `32,768` | `1×` |
| 标准 GQA（`Qwen3-8B`：`8` KV 头 × `128` 维） | $8 \times (128 + 128)$ | `2,048` | `16×` |
| 标准 MLA（DeepSeek-V2/V3：`512` 潜 + `64` RoPE） | $512 + 64$ | **`576`** | **`56.9×`**（折合仅 `2.25` 组 GQA） |

省下几十倍主缓存，要付出四笔工程代价：

1. **必须按 MLA 结构从头或继续训练**：下投影与上投影都是可学习权重，不能把训好的普通 GQA/MHA 模型直接改成 MLA 还指望输出不变。
2. **读取时多做矩阵乘，且潜空间更宽**：吸收后，每个查询头要在 `512` 维潜空间里点积，比原本的 `128` 维宽四倍；省下的显存和带宽有一部分换成了算力，最终快慢取决于历史长度与融合内核实现。
3. **张量并行（TP）切不开潜向量**：[TP（张量并行，把单层注意力头切分到多张卡）](tensor-parallel.md)能把 GQA 的 KV 头平分给各卡，但潜向量是所有头共用的，因此 TP 组内**每张卡都必须存完整一份潜向量**，不能按卡数除以 $T$。
4. **RoPE 旋转位置编码会挡住吸收**：直接对展开后的 `K` 做旋转会破坏结合律，标准 MLA 为此必须另拆一小段解耦位置通道（下节详解）。

## 低秩压缩：一条潜向量怎样变回每个头的 K 和 V

全页采用行向量记法（向量写在左边，乘右边的矩阵）。设 $h_t$ 为位置 $t$ 的隐藏向量，所有头共用的下投影矩阵为 $W_{DKV}$，第 $i$ 个头的上投影矩阵为 $W_{UK_i}$ 和 $W_{UV_i}$：

$$c_t = h_t W_{DKV} \;\;(\in \mathbb{R}^{1 \times d_c}), \qquad k_{t,i} = c_t W_{UK_i}, \qquad v_{t,i} = c_t W_{UV_i}$$

KV cache 里只存 $c_t$。因为潜向量宽度 $d_c$ 远小于「头数 × 每头维度」，整个投影相当于把大矩阵拆成两片窄矩阵相乘、矩阵秩不超过 $d_c$，因此称为**低秩压缩**。

用一组小整数走一遍（教学示意）：隐藏向量 `4` 维，潜向量 `2` 维（$d_c = 2$），`2` 个头，每头 `K`、`V` 各 `2` 维，位置 `0` 的隐藏向量 $h_0 = [1, 1, 0, 1]$：

```wiki-diagram
file: mla-lowrank-calc
```

| 步骤（示意） | 算式 | 结果 | 是否进 KV cache |
| --- | --- | --- | --- |
| 压缩潜向量 $c_0$ | $h_0 W_{DKV} = [1{\cdot}1 + 1{\cdot}0 + 0{\cdot}1 + 1{\cdot}0,\; 1{\cdot}0 + 1{\cdot}1 + 0{\cdot}0 + 1{\cdot}1]$ | `[1, 2]`（仅 `2` 个数） | **是（唯一存入项）** |
| 还原头 1 的 $k_{0,1}, v_{0,1}$ | $c_0 W_{UK_1} = [1{\cdot}1 + 2{\cdot}0,\; 1{\cdot}2 + 2{\cdot}1]$；$c_0 W_{UV_1} = [1{\cdot}1 + 2{\cdot}1,\; 1{\cdot}1 + 2{\cdot}0]$ | $k_{0,1}=[1,4]$，$v_{0,1}=[3,1]$ | 否（用时展开/吸收） |
| 还原头 2 的 $k_{0,2}, v_{0,2}$ | $c_0 W_{UK_2} = [1{\cdot}0 + 2{\cdot}1,\; 1{\cdot}1 + 2{\cdot}0]$；$c_0 W_{UV_2} = [1{\cdot}0 + 2{\cdot}1,\; 1{\cdot}1 + 2{\cdot}1]$ | $k_{0,2}=[2,1]$，$v_{0,2}=[2,3]$ | 否（用时展开/吸收） |

同一条 $c_0 = [1, 2]$，头 1 与头 2 还原出截然不同的键和值；原本要存 `8` 个数，现在只需存 `2` 个数。实际模型比上述骨架多两处工程设计：

- **写入前做 RMSNorm**：对 $c_t$ 做一次 [RMSNorm](mlp-residual-norm.md#rmsnorm-怎样调整向量尺度)（按均方根缩放的轻量归一化）以稳定训练数值，再写入缓存。
- **查询 Q 也走低秩压缩但不进缓存**：例如 DeepSeek-V2/V3 设 `q_lora_rank = 1536` 先压再展开以节省训练期激活显存；但 `Q` 只服务当前位置、用完即丢，**绝不写入 KV cache**。

想在三维空间里连续观察低秩压缩与多头展开，可打开[模型探索：低秩 Q 与 KV](#/model?view=play&segment=28)。

## 吸收：不展开也能打分和汇合

**矩阵吸收（absorb）解决的核心痛点是：Decode 每生成一个新 token，如果先把成千上万个历史潜向量逐一展开成几十个头的 `K`、`V` 再算注意力，既狂增矩阵乘，又把压缩省下的显存搬运量全吐了回去。** 吸收利用矩阵乘法结合律，把展开矩阵挪到查询一侧与汇合之后，让历史从头到尾只以潜向量形态参与计算。

接着上节的 `2` 维教学算例（示意）：设当前位置头 1 的查询 $q = [2, 1]$。先还原算法用 $W_{UK_1}$ 把 $c_0$ 还原成 $k_{0,1} = [1, 4]$ 再与 $q$ 点积；吸收算法先把 $W_{UK_1}$ 转置（行列互换，记为 $W_{UK_1}^\top$）乘进 $q$，得到潜空间查询 $\tilde{q} = [4, 1]$，再直接与 $c_0$ 点积：

```wiki-diagram
file: mla-absorb-calc
```

两边都精准得到 `6`：四个乘积之和只是先加哪几项的括号不同。优势在历史变长时立刻爆发——再加一个历史位置 $c_1 = [2, 0]$，$\tilde{q} = [4, 1]$ 只需算一次就能通用于全部历史位置；`V` 侧同理，先按 Softmax 权重把所有历史潜向量加权汇总，最后只乘一次 $W_{UV_1}$：

| 计算项（头 1 读位置 `0`、`1`，示意） | 先还原路径 | 吸收路径（$\tilde{q}=[4,1]$ 共用） | 结果 |
| --- | --- | --- | --- |
| 位置 `0` 打分 | $q \cdot k_{0,1} = [2,1]\cdot[1,4]$ | $\tilde{q} \cdot c_0 = [4,1]\cdot[1,2]$ | `6` |
| 位置 `1` 打分 | $q \cdot (c_1 W_{UK_1}) = [2,1]\cdot[2,4]$ | $\tilde{q} \cdot c_1 = [4,1]\cdot[2,0]$ | `8` |
| 归一化权重（保留两位小数） | $\text{softmax}([6,8]\div\sqrt{2}) = \text{softmax}([4.24, 5.66])$ | 同左 | `[0.20, 0.80]` |
| `V` 汇合输出 | $0.20\,(c_0 W_{UV_1}) + 0.80\,(c_1 W_{UV_1})$ | $(0.20\,c_0 + 0.80\,c_1)W_{UV_1} = [1.8, 0.4]W_{UV_1}$ | `[2.2, 1.8]` |

把一般形式写出来：设历史潜向量按行排成矩阵 $C$，第 $i$ 个头的打分与汇合分别改写为：

$$q_i K_i^\top = (q_i W_{UK_i}^\top) C^\top, \qquad p_i V_i = (p_i C) W_{UV_i}$$

有两个极易弄混的要点必须记住：

1. **Softmax 缩放仍按原逻辑头宽算，绝不按潜向量宽度算**：吸收不改变点积数值，分母依然是 $\sqrt{d_{\text{qk}}}$（DeepSeek-V2/V3 为 $\sqrt{128 + 64} = \sqrt{192}$，零 RoPE 变体按内容头宽 $\sqrt{d_{\text{nope}}}$），而不是 $\sqrt{512}$。
2. **Prefill 与 Decode 可走不同路径**：在昇腾通用 MLA 后端 `mla_v1.py` 中，权重加载后把 `kv_b_proj` 拆出 `W_UK_T` 与 `W_UV`（并通过 `replace_parameter(..., prefer_copy=True)` 在图捕获和强化学习权重热更新时保持显存地址稳定）。**长 Prefill 阶段**新 token 多，常将本轮及已缓存前文还原成多头 `K`、`V` 用高密度矩阵乘算完；**Decode 阶段**新查询极少而历史极长，走吸收路径直接把同一份潜缓存 $C$ 同时当 `K` 和 `V` 读入融合内核。

```wiki-diagram
file: mla-fig-latent-absorb
```

## RoPE 为什么要另存一段

[RoPE（Rotary Position Embedding，旋转位置编码）](rope.md)按位置把查询和键旋转一定角度。如果直接把旋转矩阵施加在展开后的键 $K_i$ 上，位置 $t$ 与历史位置 $s$ 打分时，中间就会夹进随相对位置 $(t - s)$ 变化的旋转矩阵 $R(t - s)$——由于矩阵乘法不可交换，$q_i$ 无法跨过 $R(t - s)$ 去和 $W_{UK_i}^\top$ 提前合并，**矩阵吸收当场失效**。

```wiki-diagram
file: mla-fig-decoupled-rope
```

工程上有两条解法：

- **标准方案：Decoupled RoPE（解耦旋转位置编码，DeepSeek-V2/V3）**：把位置信息拆到独立窄通道——每个头多算一段 `64` 维带 RoPE 的查询 $q_i^R$，所有头共用一条 `64` 维已旋转共享键 $k_s^R$ 存入缓存。主体 `512` 维不含旋转、照常做矩阵吸收，位置通道单独做点积后再与主体分数相加，代价是每位置多存 `64` 个数（合计 `576` 维）。
- **极简变体：零维 NoPE（`qk_rope_head_dim = 0`）**：在混排了线性注意力层（自带位置递推与短卷积）的混合架构中，可直接去掉 RoPE 通道，每位置只存 `512` 维纯潜向量，吸收零阻碍。注意源码中「不旋转位置切片（`use_mla_rope=False` 走 `_exec_kv_no_rope`，仍把未旋切片写入缓存）」与「位置段宽为零（`qk_rope_head_dim == 0` 走 `_exec_kv_mla_nope`，缓存零位置段）」是两个不同分支。

### 每个位置缓存多少字节

一个 MLA 层每个位置存「潜向量 + 可选 RoPE 段」共 $d_c + d_h^R$ 个数，单层每位置字节数为 $(d_c + d_h^R) \times b_{\text{dtype}}$。vLLM 在规格和预算里把 MLA 层固定记作 **`1` 个 KV 头**、头宽 $d_c + d_h^R$，**没有普通注意力的系数 `2`**，且在 TP 切分下每卡都存这一整份（不可除以 TP 卡数）。

以 DeepSeek-V2/V3（`512 + 64 = 576` 维、`BF16` 每数 `2 B`）为例，单层每 token 仅占 `1,152 B`（`1.125 KiB`），不到 `Qwen3-8B` 单层 `4 KiB`（`8` KV 头 × `128` × `2` × `2 B`）的三分之一。你可以用下面的随文标尺即时换算不同模型和 TP 下的压缩比：

```wiki-tool
tool: formula-ruler
mode: mla-compression
model: qwen3-8b
title: 随文活体算例标尺 · 标准 KV 与 MLA 潜向量压缩对照
summary: 对照当前目标机器模型的单 token 缓存与 DeepSeek MLA 潜向量规则，或一键切至 MLA 样例实算压缩比与跨 TP 复制特征。
```

## 稀疏选择与零维 NoPE 变体案例入口

**MLA 决定「每个位置存成什么形状」，稀疏选择决定「这次查询只读哪些历史位置」，两者正交且可叠加。** 当模型把 MLA 与动态选位（[稀疏注意力](sparse-attention.md)）结合时，主缓存仍须完整保留全部历史潜向量（供后续查询重新挑中），并额外增加索引器（indexer）压缩缓存与尾状态，估算单层显存时不能只算主潜向量。

双机 `GLM-5.3-Flash`（`11` 主干层 + `1` MTP 层稀疏 MLA，`64` 头、`256` 维、`qk_rope_head_dim = 0` 零维 NoPE、加载即释放 `kv_b_proj` 全程吸收）的逐卡六步张量流转、配置表与 `SFA C8` 量化细节已完整归档至独立案例分册：[GLM-5.3-Flash 分册一：稀疏 MLA 与零维 NoPE](glm-5-3-flash-attention-and-dsa.md#稀疏-mla-与零维-nope潜向量压缩矩阵吸收与非-gqa-路线)与[分册三：异构双池状态](glm-5-3-flash-kv-and-mtp.md#混合模型到底要保留哪几类状态)。

## 常见误解

- **「Decode 时必须先把潜向量展开回每个头的 `K` 和 `V`。」** 不必：矩阵吸收把 `W_UK` 并入查询侧、`W_UV` 延后到汇合之后，融合内核直接把同一份潜向量同时当作 `K` 和 `V` 读取。
- **「模型配置里 `num_key_value_heads` 写着 `64` 或 `128`，所以每个位置存那么多份 K/V。」** 不对：MLA 层在 vLLM 缓存规格里统一记作 `1` 个 KV 头、宽 `kv_lora_rank + qk_rope_head_dim`，不可把配置里的逻辑头数直接代入 GQA 公式。
- **「TP 卡数翻倍，每卡 MLA 潜向量缓存就会减半。」** 不对：潜向量是所有头共用的单一向量，TP 只能切分 `q_b_proj`、`kv_b_proj` 与 `o_proj` 的头维度，每张卡仍需存放完整一份潜向量。
- **「`q_lora_rank`（如 `1536` 维）也会写进 KV cache。」** 不对：`Q` 的低秩中间表示只属于当前步的新位置、用完即丢，KV cache 里只存 `kv_lora_rank`（外加可选 `qk_rope_head_dim`）。
- **「缓存压缩了 50 多倍，注意力计算速度就会快 50 多倍。」** 压缩比是主缓存宽度之比；吸收后点积在 `512` 维潜空间进行，实际加速受算子融合、访存带宽与上下文长度共同决定。

## 生产边界与防坑速查表

| 边界项 / 常见踩坑 | 触发条件与精确约束（`v0.30.0` 主基线） | 失败表现与工程处置 |
| --- | --- | --- |
| **`kv_b_proj` 不支持权重线性量化** | `mla_v1.py` 权重后处理 `process_weights_after_loading` 断言 `kv_b_proj.quant_method` 为 `UnquantizedLinearMethod` | 若量化工具误将 `kv_b_proj` 压成量化线性层，加载期直接 `AssertionError`；务必将其列入量化豁免名单 |
| **头数不能被 TP 卡数整除** | 建层校验 `assert num_heads % tp_size == 0` | 启动期断言失败；选择能整除 `num_attention_heads` 的 TP 并行度 |
| **`enable_kv_nz` 仅限非稀疏 MLA 解码侧** | `AscendConfig` 限制开启 `enable_kv_nz`（把潜向量缓存转为昇腾分形 NZ 布局）时不得同时含稀疏或非 **PD（预填充与解码分离）** 解码路径 | 违规开启启动即抛 `RuntimeError` / `NotImplementedError` |
| **误把 `VLLM_MLA_DISABLE=1` 当通用提速项** | 该环境变量会禁用上游 `use_mla` 识别、回退展开式普通 KV 存储 | 显存容量瞬间暴涨数十倍极易 **OOM（显存溢出）**，仅用于调试核对精度 |
| **混淆 `_exec_kv_no_rope` 与 `_exec_kv_mla_nope`** | `use_mla_rope=False` 仍为位置切片留存未旋槽位；仅 `qk_rope_head_dim == 0` 才真正零位置段 | 排查自定义 MLA 模型缓存宽度异常时，必须核对 `qk_rope_head_dim` 与 `use_mla_rope` 两个字段 |

## 对照源码

### 怎么开

MLA 由模型架构与配置文件（含 `kv_lora_rank`、`qk_nope_head_dim`、`qk_rope_head_dim`、`v_head_dim`）自动触发，不需要手动开启；上游 `ModelConfig.is_deepseek_mla` 结合环境变量 `VLLM_MLA_DISABLE`（默认未启用）判定是否走 MLA 路径，并将每卡缓存头数固定记为 `1`[C3][C4]。

### 源码位置

- **论文与标尺配置**：MLA 低秩联合压缩、矩阵吸收推导、Decoupled RoPE（`512 + 64 = 576`）及与 GQA/MQA 的效果对比见 DeepSeek-V2 论文[S1]；`Qwen3-8B` GQA 对照维度见官方配置[S2]。
- **上游 `vllm` 核心实现（`vllm@ced6857a`）**：MLA 识别、禁用开关与单 KV 头记账见 `vllm/config/model.py`[C3][C4]；保址参数刷新工具 `replace_parameter` 见 `vllm/model_executor/utils.py`[C5]。
- **昇腾 `vllm-ascend` 实现（`vllm-ascend@c09d3e20`）**：`kv_b_proj` 拆分为 `W_UK_T` / `W_UV` 与 `replace_parameter(..., prefer_copy=True)` 保址刷新见 `vllm_ascend/attention/mla_v1.py#L1270-L1320`[C6]；不旋转切片 `_exec_kv_no_rope` 与零宽 `_exec_kv_mla_nope` 双写缓存路径见 `vllm_ascend/attention/mla_v1.py#L1765-L1860`[C7]；`enable_kv_nz` 边界校验见 `vllm_ascend/ascend_config.py`[C8]；社区 `glm5next` 零维 NoPE 构造入口见 `vllm_ascend/models/glm5next/attention.py`[C9]。
- **推导、示意与待核边界**：`4` 维隐藏 / `2` 维潜向量与 `2` 位置吸收点积算例为教学示意设定[A]；DeepSeek-V2 `56.9×` 压缩比（`32,768 ÷ 576`）与单层 `1,152 B/tok` 为配置公式严格推导[D]；不同上下文长度下 Prefill 展开与 Decode 吸收切换点的真实时延拐点取决于硬件与融合内核实现，需结合实机压测评估[I]。
