---
id: ascend-env-and-serve
title: 容器镜像、核心环境变量与 vllm serve 最小起服务清单
type: concept
origin: direct
legacyAnchors:
  1-底层-cann-与-atb-环境脚本裸机必跑官方镜像已内置: 1-底层-cann-与加速库-atb-脚本裸机必跑官方镜像已内置
  2-框架入口与显存分配器实读变量vllmenvspy--platformpy: 2-框架入口与显存分配器实读变量
  3-插件与通信仓内实读变量及-v0300-旧变量下线大坑: 3-插件与通信仓内实读变量及旧变量下线大坑
  4-无仓内读取点的底层变量与祖传脚本甄别诚实标-unknown: 4-无仓内读取点的底层变量与祖传脚本甄别
  3-从单机扩到双机主从节点最小增补参数v0300: 3-从单机扩到双机主从节点最小增补参数
summary: >-
  核对好镜像并读懂模型目录后，把昇腾容器挂载（/dev/davinci*、驱动库、--shm-size 与 A3 双裸片成对映射）、四层环境变量真伪甄别与单机 vllm serve 最小启动及三步冒烟测试一次跑通。
aliases:
  - vllm serve
  - 容器镜像
  - 环境变量
  - docker run
  - 最小起服务
  - 冒烟测试
  - VLLM_USE_MODELSCOPE
  - vllm_ascend/envs.py
  - set_env.sh
chapters:
  - '07'
order: 20
sources:
  - 'vllm-ascend@c09d3e20:docs/source/getting_started/installation/prebuilt_image.inc.md#L12-L26'
  - 'vllm-ascend@c09d3e20:docs/source/getting_started/quick_start/ascend_image/atlas-a2.inc.md#L25-L52'
  - 'vllm-ascend@c09d3e20:docs/source/getting_started/quick_start/ascend_image/atlas-a3.inc.md#L26-L55'
  - 'vllm-ascend@c09d3e20:docs/source/getting_started/quick_start/ascend_image/atlas-950dt.inc.md#L25-L49'
  - 'vllm-ascend@c09d3e20:docs/source/getting_started/quick_start/ascend_image/verify_container.inc.md#L1-L16'
  - 'vllm-ascend@c09d3e20:docs/source/getting_started/installation/existing_cann_environment.inc.md#L35-L49'
  - 'vllm-ascend@c09d3e20:docs/source/getting_started/quick_start/online/qwen3-0.6b-310p.inc.md#L1-L18'
  - 'vllm-ascend@c09d3e20:docs/source/user_guide/configuration/additional_config.md#L57-L64'
  - 'vllm-ascend@c09d3e20:Dockerfile#L53-L68'
  - 'vllm-ascend@c09d3e20:vllm_ascend/envs.py#L38-L91'
  - 'vllm-ascend@c09d3e20:vllm_ascend/platform.py#L94-L98'
  - 'vllm-ascend@c09d3e20:vllm_ascend/cpu_binding.py#L24-L26'
  - 'vllm-ascend@c09d3e20:vllm_ascend/platform.py#L1445-L1481'
  - 'vllm-ascend@c09d3e20:vllm_ascend/utils.py#L726-L746'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ascend_config.py#L120-L169'
  - 'vllm-ascend@c09d3e20:vllm_ascend/ascend_config.py#L614-L756'
  - 'vllm-ascend@c09d3e20:csrc/mc2/dispatch_ffn_combine/op_host/dispatch_ffn_combine_tiling.cpp#L28-L66'
  - 'vllm-ascend@c09d3e20:vllm_ascend/device/device_op.py#L1255-L1260'
  - 'vllm@ced6857a:vllm/envs.py#L705-L720'
  - 'vllm@ced6857a:vllm/envs.py#L930-L932'
  - 'vllm@ced6857a:vllm/config/cache.py#L102-L106'
  - 'vllm@ced6857a:vllm/config/model.py#L2176-L2190'
  - 'vllm@ced6857a:vllm/entrypoints/serve/instrumentator/health.py#L20-L33'
  - 'vllm@ced6857a:vllm/entrypoints/openai/chat_completion/api_router.py#L40-L60'
verified:
  - releases/v0.30.0
evidence: C
relations:
  - to: ascend-model-onboarding
    kind: builds-on
    note: 承接五维兼容版本、仍维护部署指南核验与权重格式选型结论，把选定的镜像与权重真正拉起成在线服务
  - to: hf-model-anatomy
    kind: builds-on
    note: 将从 config.json 与分词模板读出的架构、上下文上限与精度字段转化为 vllm serve 启动参数
  - to: hardware-devices
    kind: builds-on
    note: 对照四族昇腾硬件与 A3 双裸片物理拓扑，理解 /dev/davinci* 设备节点挂载与逻辑卡重映射
contradicts: []
updated: '2026-12-03'
---

镜像挑对了、模型目录也核验清楚了（[新模型上线标准流程](ascend-model-onboarding.md)与[读懂 HF 模型目录](hf-model-anatomy.md)），真正动手敲 `docker run` 和 `vllm serve` 时，新手最容易在临门一脚栽跟头：容器启动后死活找不到 NPU、多卡跑着跑着突然报共享内存崩溃，或者从网上抄来二十行 `export`，结果关键开关早就下线、一个都没生效。把单机起服务拆成**容器挂载、环境变量四层甄别、最小启动命令与三步冒烟闭环**四步，就能在 `v0.30.0` 基线下一次跑通 `Qwen3-8B` 与 `Qwen3-30B-A3B`。

## 第一步：容器怎么挂设备、驱动与缓存？

先想明白一件事：**容器里装的只是“上层软件”，真正管着硬件的内核驱动留在宿主机上。** 官方预构建镜像 `quay.io/ascend/vllm-ascend` 按硬件族分了四个标签：`v0.30.0` 对应 Atlas A2，`-a3` 对应 Atlas A3，`-310p` 对应 Atlas 300I DUO / 200I Pro，`-a5` 对应 Atlas 950DT（另提供 `-openeuler` 操作系统变体）。镜像里已经装好了用户态工具包 **CANN `9.2.1`**（昇腾异构计算架构软件栈）、神经网络加速库 **NNAL `9.2.0`**（内含大模型核心算子库 **ATB**）、`torch_npu` 与 `vllm`。但如果启动容器时不把宿主机的 NPU 设备文件和驱动动态库递进容器，容器里的框架就像握着方向盘却没接上底盘，连芯片都摸不到。

```wiki-diagram
file: env-serve-container-mounts
```

对着上图看，`docker run` 的四组核心参数就是给容器打通硬件与存储的四个接口，少哪一组都会立刻出对应故障：

| 参数组 | 必传挂载项与推荐值 | 物理作用与漏掉的后果 |
| --- | --- | --- |
| **1. 计算与管理设备（`--device`）** | `/dev/davinci0..N`、`/dev/davinci_manager`、`/dev/devmm_svm`、`/dev/hisi_hdc` | 把计算芯片、设备管理通道和共享虚拟内存暴露进容器。**Atlas A3 单张物理板卡封装两颗裸片**，对应一对设备节点（如 `davinci0`+`1`，整机 8 卡共 `0-15`，见 [硬件设备](hardware-devices.md)），必须成对挂载；`950DT` 不挂 `devmm_svm`，改挂 `hccn_tool` |
| **2. 宿主机驱动直通（`-v`）** | `/usr/local/Ascend/driver/lib64/`、`driver/version.info`、`/etc/ascend_install.info`、`/usr/local/dcmi`、`/usr/local/bin/npu-smi` | 让容器内的 CANN 加载与宿主机内核完全同版本的驱动动态库 `libascend_hal.so` 并做版本校验；漏挂会导致 `torch.npu.is_available()` 返回 `False`，或者连 `npu-smi` 都跑不起来 |
| **3. 共享内存与端口（`--shm-size` / `-p`）** | 单卡至少 `--shm-size=1g`，多卡并行推荐 `--shm-size=16g`；单机用 `-p 8000:8000`（或 `--net=host`） | Docker 默认只给 `/dev/shm` 分 `64 MiB`。多卡推理时，每张卡的 **Worker**（负责加载权重与执行计算的工作进程）需要通过共享内存交换队列与张量，空间一爆就会直接抛 `Bus error`（`/dev/shm`、`memlock` 锁页配额与宿主机静态大页的区别见 [宿主机内存底座与静态大页](host-memory-and-hugepages.md#容器---shm-sizedevshmmemlock-与宿主机内核稳态四件套)） |
| **4. 权重缓存与空闲卡隔离** | `-v "$MODEL_CACHE:/root/.cache"`（或挂本地权重盘）；容器内设 `ASCEND_RT_VISIBLE_DEVICES` | 避免带 `--rm` 退出容器后重新下载几十 GiB 模型权重；多人共用一台 8 卡机器时，容器可以挂入整机设备，启动前再用 `ASCEND_RT_VISIBLE_DEVICES=2,3` 切出空闲卡，进程内会自动把它们重新编号为逻辑卡 `0, 1` |

以 **Atlas A3** 挂载一张物理卡（成对挂入 `davinci0` 和 `davinci1`）并挂载本地缓存目录为例，标准启动容器与两步入站验活命令如下：

```bash
export IMAGE=quay.io/ascend/vllm-ascend:v0.30.0-a3
export MODEL_CACHE="${HOME}/.cache"
mkdir -p "$MODEL_CACHE"

docker run --rm -it \
    --name vllm-ascend-dev \
    --shm-size=16g \
    --device /dev/davinci0 \
    --device /dev/davinci1 \
    --device /dev/davinci_manager \
    --device /dev/devmm_svm \
    --device /dev/hisi_hdc \
    -v /usr/local/dcmi:/usr/local/dcmi \
    -v /usr/local/bin/npu-smi:/usr/local/bin/npu-smi \
    -v /usr/local/Ascend/driver/lib64/:/usr/local/Ascend/driver/lib64/ \
    -v /usr/local/Ascend/driver/version.info:/usr/local/Ascend/driver/version.info \
    -v /etc/ascend_install.info:/etc/ascend_install.info \
    -v "$MODEL_CACHE:/root/.cache" \
    -p 8000:8000 \
    "$IMAGE" bash

# 进容器后先跑两步验活，看到 OK 再往下走：
npu-smi info
python3 -c 'import torch, vllm, vllm_ascend; assert torch.npu.is_available(); print("vLLM Ascend environment: OK")'
```

## 第二步：环境变量四层体系——谁真的在代码里被读取？

很多团队流传的启动脚本里，在 `vllm serve` 前面一连粘贴了二十多行 `export`。照抄这些变量往往会埋下隐患：有的其实是官方镜像早已配好的，有的在 `v0.30.0` 里已经被彻底删除、写了不报错也不生效，还有的属于底层闭源通信库才可能读取的开关。想彻底摆脱“玄学抄脚本”，最靠谱的办法是按**代码里到底有没有真实读取点**，把它们拆成四层来看：

```wiki-diagram
file: env-serve-env-hierarchy
```

### 1. 底层 CANN 与加速库 ATB 脚本（裸机必跑，官方镜像已内置）

如果你用的是官方预构建镜像，构建阶段已经把底层工具链路径固化进去了，进容器不用手敲 `source`。但只要换到宿主机裸机或者自建基础镜像，启动服务前**必须按顺序执行两份环境初始化脚本**：

```bash
source /usr/local/Ascend/ascend-toolkit/set_env.sh
source /usr/local/Ascend/nnal/atb/set_env.sh
```

第一句负责把 `ASCEND_HOME_PATH`、`ASCEND_OPP_PATH` 和动态库路径写进环境，让 C++ 算子加载器找得到工具包；第二句负责把加速库 ATB 注册进动态库搜索路径——哪怕只漏了第二句，运行时就会直接报 `libatb.so: cannot open shared object file`。另外，官方 `Dockerfile` 还默认写入了两个保护性变量：`TASK_QUEUE_ENABLE=1`（开启 `torch_npu` 一级异步算子下发队列，减少 CPU 喂活停顿；`0/1/2` 三档行为与 `=2` 时的显存峰值、图捕获边界见 [昇腾算子下发流水与运行时调优](ascend-runtime-and-tuning.md#task_queue_enable0--1--2-二级异步下发流水线与两大边界)）和 `OMP_NUM_THREADS=1`（防止多个 Worker 同时启动时，OpenMP 多线程互相争抢 CPU 核拖慢调度）。

### 2. 框架入口与显存分配器实读变量

这一层由 `vllm` 和 `vllm-ascend` 的 Python 代码直接读取，管的是“挑哪张卡、从哪下权重、怎么管显存、怎么拉子进程”四件基本大事：

- **`ASCEND_RT_VISIBLE_DEVICES`**：昇腾平台上唯一被框架和 CPU 绑核逻辑认可的可见卡控制变量。写上 `export ASCEND_RT_VISIBLE_DEVICES=2,3`，进程里看到的 `NPU 0, 1` 就对应宿主机的设备 `2, 3`。千万别顺手写成 GPU 上的 `CUDA_VISIBLE_DEVICES`，也别漏掉中间的 `RT_` 写成 `ASCEND_VISIBLE_DEVICES`——这两者框架都不会认。
- **`PYTORCH_NPU_ALLOC_CONF`**：控制 `torch_npu` 怎样切分和管理 NPU 显存（片上高带宽内存 **HBM**）。在未开启睡眠模式（`enable_sleep_mode`）时，`v0.30.0` 会自动往这个变量里追加 `expandable_segments:True`，用可扩展虚拟地址段减少显存碎片。注意它不能和 `max_split_size_mb` 或 `garbage_collection_threshold` 同时写；而在开启强化学习权重同步（`rl_config.enabled=true`）配合睡眠模式时，代码又会自动把它剥离（跨流提前复用与禁切大块的细则见 [PYTORCH_NPU_ALLOC_CONF 调优](ascend-runtime-and-tuning.md#pytorch_npu_alloc_conf跨流显存提前复用-vs-禁切大块)）。
- **`VLLM_USE_MODELSCOPE=True`**：机器无法直连 HuggingFace 时，设为 `True` 即可切换为从魔搭社区（ModelScope）拉取权重，官方镜像已预装 `modelscope<1.38`。如果你直接传的是本地磁盘上已经下载好的权重目录，完全不需要设这一项。
- **`VLLM_WORKER_MULTIPROC_METHOD=spawn`**：决定多进程执行器（`--distributed-executor-backend mp`）用“全新拉起（`spawn`）”还是“原地分叉（`fork`）”创建子进程。在线执行 `vllm serve` 时，如果你没手设，入口会默认注入 `"spawn"`；但在 Python 离线脚本里直接调用 `LLM(...)` 时默认是 `"fork"`——一旦父进程提前碰过 NPU 上下文再 `fork`，子进程极易死锁卡死，此时必须显式设为 `spawn`。
- **`VLLM_HOST_IP` 与 `VLLM_PORT`**：多网卡环境下用来固定本机通信地址与内部起始端口。特别留意 `VLLM_PORT` 必须是纯整数：如果在 Kubernetes 里刚好建了同名 Service，K8s 会自动往容器里注入形如 `tcp://10.x.x.x:8000` 的环境变量，导致 `vllm` 解析端口时直接报 `ValueError`。

### 3. 插件与通信仓内实读变量（及旧变量下线大坑）

很多人以为昇腾插件里藏着几十个环境变量，其实 `v0.30.0` 的 `vllm_ascend/envs.py` 一共只保留了 **14 项**变量（**8 项编译期** + **6 项运行期**；后续演进见页末四版本对照）。编译期那 8 项只在源码编译算子时才用得上，包括 `MAX_JOBS`、`SOC_VERSION`、`COMPILE_CUSTOM_KERNELS` 以及传给 CMake 的 `VLLM_ASCEND_ENABLE_BATCH_MEMCPY` 等；日常起服务真正会碰到的运行期变量，主要是 **`VLLM_VERSION`**、`ASCEND_HOME_PATH` 与 `HCCL_SO_PATH`。其中 `VLLM_VERSION` 只有在你从源码装了非标准开发版 `vllm`、启动触发 `InvalidVersion` 报错时，才需要手动设为 `0.30.0` 覆盖（官方带 `+empty` 后缀的版本号代码会自动剥离，无需手设）。

多卡通信框架 **HCCL**（华为集合通信库，详见 [CANN 与 HCCL](cann-hccl.md)）在开源仓里真正被 C++ 或 Python 代码直接读取的常用项只有两个：

- **`HCCL_BUFFSIZE`**：决定通算融合算子 **MC2**（把矩阵计算与跨卡通信打包重叠执行的高效算子，见 [MC2 还是 AllGather](expert-parallel.md#mc2-还是-allgather)）分配多大的通信缓冲区（单位 MB），多卡 MoE 推理常设为 `256` 或 `1024`。
- **`HCCL_OP_EXPANSION_MODE`**：设为 `"AIV"` 时把通信控制逻辑放到向量核上展开，专门配合静态图捕获使用。

> **升级 `v0.30.0` 最大暗坑：一批旧环境变量已经彻底下线。** `VLLM_ASCEND_ENABLE_NZ`、`VLLM_ASCEND_ENABLE_MLAPO`、`VLLM_ASCEND_ENABLE_FUSED_MC2` 与 `MSMONITOR_USE_DAEMON` 都已从 `envs.py` 移除，开源仓里 **`0` 处读取**，统一收口进了 `--additional-config`（详见 [Ascend 配置体系](ascend-config-system.md)）。
> 举个最容易中招的例子：想关闭权重向 **NZ**（昇腾硬件偏好的分块存储排布 `FRACTAL_NZ`，见 [张量存储布局](tensor-layout.md)）转换时，继续写 `export VLLM_ASCEND_ENABLE_NZ=0` 既不报错也不生效，量化权重仍会按默认规则转 NZ。必须改传 `--additional-config '{"weight_nz_mode": 0}'`（默认 `1` 表示仅量化权重转 NZ，`2` 表示浮点权重也尽量转 NZ）。目前只有 `VLLM_ASCEND_ENABLE_FLASHCOMM1` 仍保留了 `os.getenv` 兼容回退，但也建议统一改写到 `additional_config.enable_flashcomm1`。

### 4. 无仓内读取点的底层变量与祖传脚本甄别

接手别人的启动脚本时，你大概率还会看到一大串 `HCCL_*`、`ASCEND_*` 或 `PT_HCCL_*` 变量（例如 `HCCL_BUFFSIZE_EP`、`HCCL_SOCKET_IFNAME`、`HCCL_INTRA_ROCE_ENABLE` 等 `45+` 项）。在 `vllm` 和 `vllm-ascend` 两仓的 Python 与 C++ 代码里搜它们，读取次数全都是 **`0`**。面对这些“仓内找不到影子”的变量，守住两条务实纪律：

1. **别急着判它是拼写错误，诚实归为待核底层变量（`unknown`）**：两仓代码没读，不代表底层闭源的 `libhccl.so` 或 CANN 运行时在 C 层不会直接 `getenv` 消费它们。在查到目标版本 CANN 官方手册佐证之前，把它们标为 `unknown` 提示核对，而不是一棍子打成错词。
2. **单机首次拉起服务，绝不盲抄全家桶**：单机多卡走的是机内高速互联，根本用不到跨机网卡选路或超大规模通信调优开关。先拿一份不带多余变量的干净基线跑通，只有目标模型的官方部署指南明确点名某项变量时，再逐项补上。

拿不准手里脚本里的 `HCCL_*`、`VLLM_ASCEND_*` 或 `--additional-config` 在新版本里是否还生效时，可以直接打开 [旋钮雷达](#/tools?tab=radar) 按调优目标反查开关真伪，或把完整命令贴进 [配置体检器](#/tools?tab=doctor) 一次扫清下线变量与参数冲突。

## 第三步：单机 `vllm serve` 最小起服务清单与三步冒烟测试

容器验活过了、环境变量也清干净了，单机拉起在线服务其实只需要盯牢六个基础命令行参数。跨机分离部署和高阶算子融合都留到跑通后再加，首轮验证越干净越容易排错：

```wiki-diagram
file: env-serve-startup-probes
```

| 核心参数 | 首轮验证推荐写法 | 为什么必须配准（漏配会怎样） |
| --- | --- | --- |
| `<model>` 与 `--served-model-name` | `/root/.cache/Qwen3-8B --served-model-name qwen3-8b` | 指定本地权重路径并给接口起一个好记的短名；如果省掉 `--served-model-name`，服务端会把整串绝对路径当成模型 ID，客户端发短名请求会直接收到 `404`（接口机制见 [请求入口](api-server-entry.md)） |
| `--tensor-parallel-size`（`-tp`） | 单卡 `1`；四卡 `4`（MoE 模型叠开 `--enable-expert-parallel`） | 指定 **TP（张量并行，把单层大矩阵切分到多张卡协同算）** 的卡数，必须与 `ASCEND_RT_VISIBLE_DEVICES` 放出来的逻辑卡数一致；混合专家模型（**MoE**）开启 **EP（专家并行，把路由专家分摊到多卡）** 时再补 `--enable-expert-parallel` |
| `--max-model-len` | 首轮验证传 `8192` 或 `16384` | 给单条请求的“输入 + 输出总 token（分词器切出的离散词元，见 [token](token.md)）”封顶；不传时默认取 `config.json` 原生上限（常见 `32768` 或 `40960`），显存稍小的卡容易在启动预检阶段直接报错 |
| `--gpu-memory-utilization` | 显式传 `0.90`（`v0.30.0` 代码默认 `0.92`） | 决定把每张卡多大比例的总显存划给推理引擎；扣掉模型权重和运行时开销后，剩余空间全部折算成 **KV cache**（保存历史注意力键值以免重复算前文的缓存，详见 [KV 显存探测与划定](kv-cache-memory-profiling.md)），显式降到 `0.90` 能给后续图捕获留出安全余量 |
| `--dtype` 与 `--quantization` | A2 / A3 / 950DT 浮点免传（默认 `BF16`），ModelSlim 量化传 `--quantization ascend`；**`310P` 必传 `--dtype float16`** | **ModelSlim** 是昇腾官方模型压缩量化工具；而 `310P` 硬件不支持 16 位脑浮点 **BF16**，跑浮点模型漏传 `--dtype float16` 会当场失败 |
| `--compilation-config` 与 `--additional-config` | A2 / A3 常用 `'{"cudagraph_mode":"FULL_DECODE_ONLY"}'`（分段捕获可设 `"PIECEWISE"`）；**`310P` 必关 `enable_npugraph_ex`** | **ACL Graph**（把生成阶段反复执行的算子序列录成整图直接回放，减少 CPU 逐条下发开销，见 [ACL Graph](acl-graph.md)）在 `FULL_DECODE_ONLY` 下默认开启静态图扩展编译 `npugraph_ex`；改用 `PIECEWISE` 时代码会自动关闭它，但 `310P` 硬件不支持 `npugraph_ex`，必须显式关闭并收窄捕获批大小 |

### 1. 三套单机最小启动模板

按你手里的卡型和标尺模型，直接选用下面三套模板中的对应一套（`Qwen3` 属于上游内置注册架构，无需加 `--trust-remote-code`）：

```bash
# 清单 A：Atlas A2 / A3 单卡启动 Qwen3-8B（BF16 标准基线）
export ASCEND_RT_VISIBLE_DEVICES=0
vllm serve /root/.cache/Qwen3-8B \
    --served-model-name qwen3-8b \
    --max-model-len 8192 \
    --gpu-memory-utilization 0.90 \
    --compilation-config '{"cudagraph_mode":"FULL_DECODE_ONLY"}' \
    --port 8000

# 清单 B：Atlas A2 / A3 单机四卡启动 Qwen3-30B-A3B（ModelSlim W8A8 + TP4 + EP；A3 双裸片下占 2 张物理卡）
export ASCEND_RT_VISIBLE_DEVICES=0,1,2,3
export HCCL_BUFFSIZE=1024
export HCCL_OP_EXPANSION_MODE="AIV"
vllm serve /root/.cache/Qwen3-30B-A3B-W8A8 \
    --served-model-name qwen3-30b-a3b \
    --tensor-parallel-size 4 \
    --enable-expert-parallel \
    --quantization ascend \
    --max-model-len 16384 \
    --gpu-memory-utilization 0.90 \
    --compilation-config '{"cudagraph_mode":"FULL_DECODE_ONLY"}' \
    --port 8000

# 清单 C：Atlas 300I DUO (310P) 单机最小适配（必改 float16 + 限捕获尺寸或改 PIECEWISE + 关 npugraph_ex）
export ASCEND_RT_VISIBLE_DEVICES=0
vllm serve /root/.cache/Qwen3-0.6B \
    --served-model-name qwen3-310p \
    --dtype float16 \
    --max-num-seqs 8 \
    --max-model-len 8192 \
    --gpu-memory-utilization 0.90 \
    --compilation-config '{"cudagraph_mode":"FULL_DECODE_ONLY","cudagraph_capture_sizes":[1,2,4,8]}' \
    --additional-config '{"ascend_compilation_config":{"enable_npugraph_ex":false}}' \
    --port 8000
```

敲回车前，可以把你的单机命令先贴进下方随文速检器查一遍卡型精度、卡数和环境变量冲突；如需跨版本升级体检或按目标筛选完整旋钮，直接前往 [配置体检器](#/tools?tab=doctor) 与 [旋钮雷达](#/tools?tab=radar)：

```wiki-tool
tool: config-doctor
mode: minimal
title: 单机 vllm serve 最小配置体检器
summary: 粘贴你的单机启动命令与卡型，即时检查精度、卡数与基础环境变量冲突
```

### 2. 三步递进冒烟探针与优雅停服

敲下 `vllm serve` 后，别急着发请求——后台的 Worker 还要依次走完设备自检、权重加载、显存摸底与整图捕获四个阶段（完整冷启动链路见 [NPUWorker 启动](npu-worker-lifecycle.md)）。**必须等到终端明确刷出 `INFO: Application startup complete.` 与 `Uvicorn running on http://0.0.0.0:8000`**，再新开一个终端，按顺序跑通下面三条 `curl` 探针：

```bash
# 探针 1：健康检查 —— 返回 HTTP/1.1 200 OK（响应体为空）代表引擎存活就绪；若引擎崩溃则返回 503
curl -i --fail http://localhost:8000/health

# 探针 2：核对模型注册表 —— 确认返回的 id 为 "qwen3-8b" 且 max_model_len 为 8192
curl --fail http://localhost:8000/v1/models

# 探针 3：端到端对话吐字验证 —— 确认 choices[0].message.content 返回非空正常文本
curl --fail http://localhost:8000/v1/chat/completions \
    -H "Content-Type: application/json" \
    -d '{
        "model": "qwen3-8b",
        "messages": [{"role": "user", "content": "用一句话解释什么是 KV cache。"}],
        "max_tokens": 32,
        "temperature": 0
    }'
```

测完要停掉前台服务时，按 `Ctrl+C`（后台进程先核准自己的 PID 再发 `kill -2 <PID>`）发送 `SIGINT` 优雅退出信号，让框架按流程拆掉通信组、归还 `/dev/davinci*` 设备占用；千万别一上来就 `kill -9` 硬杀，否则很容易留下僵尸子进程把 NPU 显存死死占住。

### 3. 从单机扩到双机：主从节点最小增补参数

当超大 MoE 模型单机 8 卡塞不下全部专家时，通常会把两台 8 卡服务器拼成 `DP=2 × TP=8 = 16 卡（EP16）`，每台机器各自运行 1 个 8 卡本地执行组（**DP** 指数据并行，不同组并行接不同请求；**EP** 指把路由专家摊到全部 16 卡协同计算）。两台机器先配齐相同的本机基础项：`export ASCEND_RT_VISIBLE_DEVICES=0,1,2,3,4,5,6,7`，以及 `--tensor-parallel-size 8 --enable-expert-parallel`。接着只需按主节点（对外接 HTTP）和无头副节点（`--headless`，纯跑后台引擎）的角色分工，增补下面三组跨机协调参数（完整跨机进程分工与波次对齐见 [Data Parallel](data-parallel.md) 与 [进程分工](engine-processes.md)）：

| 跨机增补项 | 主节点（`node0`，对外接 HTTP） | 副节点（`node1`，仅跑后台引擎） | 作用与踩坑红线 |
| --- | --- | --- | --- |
| 宿主机通信网口变量 | `export HCCL_IF_IP=<node0_IP>` + `export GLOO_SOCKET_IFNAME=<网卡名>` | `export HCCL_IF_IP=<node1_IP>` + `export GLOO_SOCKET_IFNAME=<网卡名>` | 锁定跨机控制面握手 IP 与 CPU 同步后端 **Gloo** 走的真实网卡，防止容器误绑 Docker 虚拟网桥导致握手卡死 |
| 全局、本机与起始 DP 组号 | `--data-parallel-size 2 --data-parallel-size-local 1`（默认从 `0` 起） | `-dp 2 -dpl 1 --data-parallel-start-rank 1` | 声明全局共 2 组、每台只起 1 个本地引擎，且副节点从 `DP1` 起步；漏传 `-dpl 1` 会在单机硬起两组，漏传 `--data-parallel-start-rank 1` 两台都会争抢 `DP0` |
| 主节点协调地址与角色 | `--data-parallel-address <node0_IP> --data-parallel-rpc-port 13389` | 同左，并追加 **`--headless`** | 副节点加上 `--headless` 后不再监听前端 HTTP 端口，统一由 `node0:8000` 接请求并分发；**注意跨机以太网远程直接内存访问（RoCE）跑 MoE 时严禁同时开启流水线并行 `PP > 1` 与 `DP > 1`** |

## 常见误解

上线验收时按「宿主成对挂载 → 容器验活 → API 首单吐字」三层证据链逐级确认，最常踩的五个坑都在这里：

```wiki-diagram
file: env-serve-five-myths
```

- **「多卡容器用默认共享内存就行，切卡跟 GPU 一样写 `CUDA_VISIBLE_DEVICES`」**：错。Docker 默认的 `64 MiB` `/dev/shm` 根本撑不住多进程队列与张量交换，多卡必须显式放大到 `--shm-size=16g`；昇腾切卡变量名只认 `ASCEND_RT_VISIBLE_DEVICES`，而且 Atlas A3 双裸片架构下，单张物理板卡必须成对挂载两个 `/dev/davinci` 节点。
- **「在 `v0.30.0` 里 `export VLLM_ASCEND_ENABLE_NZ=0` 就能关掉权重转 NZ」**：错。`v0.30.0` 已经把 `VLLM_ASCEND_ENABLE_NZ`、`VLLM_ASCEND_ENABLE_MLAPO`、`VLLM_ASCEND_ENABLE_FUSED_MC2` 与 `MSMONITOR_USE_DAEMON` 从 `vllm_ascend/envs.py` 中移除，继续导出既不报错也不生效；必须改为传入 `--additional-config '{"weight_nz_mode": 0}'`。
- **「代码里搜不到的 `HCCL_*` 变量一定是错词，或者干脆把跨机脚本里的二十个变量全抄上最稳」**：两头都错。两仓源码无读取点的 `HCCL_*` / `ASCEND_*` 变量可能由底层闭源 `libhccl.so` 在 C 层直接消费，应诚实归为 `unknown` 待核；反过来，单机最小起服务也绝不需要堆砌跨机通信调优项。
- **「不传 `--served-model-name`，客户端发请求写 `"model": "qwen3"` 也能自动匹配」**：错。省略该参数时，服务端默认把命令行里传入的完整权重路径（如 `/root/.cache/Qwen3-8B`）直接注册为模型 ID，客户端用短名请求会立刻收到 `404`。
- **「看到容器里 `vllm` 进程没退出就算起服成功，不用再发 `/v1/chat/completions`」**：错。权重加载与 ACL Graph 捕获动辄需要数分钟，进程活着完全不等于就绪；必须等到 `/health` 返回 `200` 并且 `/v1/chat/completions` 吐出非空正常文本，才算把分词模板、KV 缓存与 NPU 算子整条链路打通。

想在无卡环境下亲手演练旧开关静默失效与容器切卡/强杀故障，可以直接体验 [故障实战闯关 · CASE-04（升级 v0.30.0 静默退化）](#/tools?tab=wargame&case=legacy-v030-silent-degrade&fromPage=ascend-env-and-serve) 或 [CASE-05（exit 137 强杀与错写 CUDA 切卡变量）](#/tools?tab=wargame&case=exit-137-cgroup-sigkill&fromPage=ascend-env-and-serve)。

## 生产边界与防坑速查表

| 现场症状 / 踩坑场景 | 物理根因与触发边界（`v0.30.0` 主基线） | 最快止血与排查动作 |
| --- | --- | --- |
| **容器内 `torch.npu.is_available()` 返回 `False` 或找不到 `npu-smi`** | 漏挂宿主机驱动库（`driver/lib64`、`version.info`、`ascend_install.info`、`dcmi`），或 Atlas A3 只挂了单个 `/dev/davinci0` 漏了配对裸片 | 对照硬件族补齐 `--device`（A3 成对挂载）与驱动 `-v` 挂载，先过 `npu-smi info` 再拉起服务 |
| **多卡启动中途抛 `Bus error` 或共享内存耗尽** | Docker 默认 `/dev/shm` 仅 `64 MiB`，无法承载多进程 Worker 队列与共享张量 | 重建容器时显式传 `--shm-size=16g`（单卡最低 `1g`） |
| **裸机或自定义镜像报 `libatb.so: cannot open shared object file`** | 只执行了 `ascend-toolkit/set_env.sh`，漏跑 `nnal/atb/set_env.sh` | 按顺序 `source` 两份脚本，或直接换用官方预构建镜像 |
| **K8s 启动直接报 `ValueError: VLLM_PORT ... appears to be a URI`** | 集群同名 Service 自动向容器注入 `VLLM_PORT=tcp://...`，而上游只接受纯整数端口 | 改名 Service、关闭自动服务链接注入，或显式覆写整数 `VLLM_PORT` |
| **导出 `VLLM_ASCEND_ENABLE_NZ=0` 等旧变量无报错但零效果** | 四项旧开关已从 `vllm_ascend/envs.py` 退役并收口至 `--additional-config` | 改传 `--additional-config '{"weight_nz_mode": 0}'`，并用 [配置体检器](#/tools?tab=doctor) 扫清残留旧开关 |
| **`310P` 起服报错或录图失败** | `310P` 硬件不支持 `BF16` 也不支持 `npugraph_ex` 静态图扩展编译 | 显式传 `--dtype float16`、收窄 `cudagraph_capture_sizes`（或切 `PIECEWISE`）并设 `enable_npugraph_ex: false` |
| **`curl /v1/chat/completions` 返回 `404` 或 `503`** | 省略 `--served-model-name` 导致注册名为完整本地路径（`404`），或引擎尚未就绪/崩溃（`503`） | 显式传 `--served-model-name`，先用 `/health` 与 `/v1/models` 核对就绪状态与注册 ID |
| **直接 `kill -9` 杀掉服务后显存依然被占满** | 强制杀死主进程跳过了 `SIGINT` 优雅退出，残留僵尸子进程未释放 `/dev/davinci*` | 用 `npu-smi info` 查残留 PID 并清理；日常停服始终用 `Ctrl+C` 或 `kill -2 <PID>` |

## 对照源码

### 怎么开

- **官方镜像与设备挂载边界**：官方预构建镜像按硬件族分为 `vllm-ascend:v0.30.0`（A2）、`-a3`、`-310p` 与 `-a5`（含 `-openeuler` 变体）[S1]。A2/310P 单卡模板挂载 `/dev/davinci0`、`davinci_manager`、`devmm_svm`、`hisi_hdc` 与宿主机 `driver/lib64`、`dcmi`、`npu-smi`[S2]；Atlas A3 双裸片要求至少成对挂载两个设备节点（如 `davinci0` 与 `davinci1`）[S3]；950DT 模板采用 `--net=host`、加挂 `hccn_tool` 并省去 `devmm_svm`[S4]。进容器后由 `npu-smi info` 与 `torch.npu.is_available()` 完成验活[S5]。
- **CANN 脚本与四层环境变量**：裸机或基础镜像须依次执行 `ascend-toolkit/set_env.sh` 与 `nnal/atb/set_env.sh`[S6]；官方 `Dockerfile` 默认写入 `TASK_QUEUE_ENABLE=1` 与 `OMP_NUM_THREADS=1`[C9]。框架层由 `NPUPlatform.device_control_env_var`[C11] 与 `cpu_binding.py`[C12] 共同读取 `ASCEND_RT_VISIBLE_DEVICES`；由 `vllm/envs.py` 读取 `VLLM_USE_MODELSCOPE`、`VLLM_HOST_IP`、`VLLM_PORT`[C19] 以及供 `MultiprocExecutor` 选择派生方式的 `VLLM_WORKER_MULTIPROC_METHOD`（`vllm/envs.py` 默认 `"fork"`，`vllm serve` 入口未设置时默认注入 `"spawn"`）[C20]；由 `_set_pytorch_npu_alloc_env()` 在非睡眠模式下自动追加 `PYTORCH_NPU_ALLOC_CONF=expandable_segments:True`，并在 RL 场景由 `_disable_expandable_segments()` 剥离[C13]。插件层 `vllm_ascend/envs.py` 在 `v0.30.0` 共定义 `14` 项变量（`8` 编译期 + `6` 运行期）[C10]，`vllm_version_is()` 读取 `VLLM_VERSION`、剥离 `+empty` 并校验版本号[C14]。通信层 `HCCL_BUFFSIZE` 与 `HCCL_OP_EXPANSION_MODE` 分别在 MC2 C++ tiling[C17] 与 `device_op.py`[C18] 中显式读取；其余两仓零读取的 `HCCL_*`/`ASCEND_*` 变量在无对应版本 CANN 文档佐证前标为底层待核（`unknown`）[I]。四项旧变量 `VLLM_ASCEND_ENABLE_NZ`、`VLLM_ASCEND_ENABLE_MLAPO`、`VLLM_ASCEND_ENABLE_FUSED_MC2`、`MSMONITOR_USE_DAEMON` 已停止支持并迁入 `additional_config`[S8]，由 `AscendConfig.weight_nz_mode`（默认 `1`）等字段接管，仅 `VLLM_ASCEND_ENABLE_FLASHCOMM1` 仍保留 `os.getenv` 兼容回退[C16]。
- **最小启动开关与三步探针**：`CacheConfig.gpu_memory_utilization` 代码默认为 `0.92`[C21]，`get_served_model_name()` 未传时回退至原始 `model` 路径[C22]；`310P` 必传 `--dtype float16`、收窄捕获尺寸并设 `enable_npugraph_ex: false`[S7]（`AscendCompilationConfig` 在不支持 `NPUGRAPH_EX` 的硬件上也会告警并自动关闭）[C15]。就绪探针依次命中 `/health`（存活返回 `200`，`EngineDeadError` 返回 `503`）[C23]、`/v1/models` 与 `/v1/chat/completions`[C24]。

### 会报什么错

| 失败位置 | 触发条件 | 典型报错或现象 | 定位来源 |
| --- | --- | --- | --- |
| 裸机 / 自建容器 | 只跑了 `ascend-toolkit/set_env.sh`，漏跑 `nnal/atb/set_env.sh` | `libatb.so: cannot open shared object file` | 来源 6 |
| 源码装开发版 `vllm` | `vllm.__version__` 非标准 `x.y.z` 且未设 `VLLM_VERSION` | `vllm_version_is()` 抛出 `ValueError: Invalid vllm version ...` | 来源 14 |
| Kubernetes 集群 | 同名 Service 将 `VLLM_PORT` 注入为 `tcp://...` URI | `get_vllm_port()` 抛出 `ValueError: VLLM_PORT '...' appears to be a URI` | 来源 19 |
| 升级 `v0.30.0` 调优 | 仍用 `export VLLM_ASCEND_ENABLE_NZ=0` 关闭权重转 NZ | 不报错但静默不生效，量化权重仍按默认 `weight_nz_mode=1` 转 NZ | 来源 8、16 |
| `310P` 或冒烟探针 | 漏传 `--dtype float16`，或省略 `--served-model-name` 却发短名请求 | `310P` 拒收 `BF16`；模型 ID 不匹配导致 `/v1/chat/completions` 返回 `404` | 来源 7、22 |

### 源码位置

以下编号对应页首 `sources` 列表的第 1–24 项（官方安装与配置文档 8 项对应 `S1`–`S8`，两仓源码与构建配置 16 项对应 `C9`–`C24`；四版本跨版演进与源码锚点见下方自动合成的版本切片）：

- 来源 1（S1）：`vllm-ascend@c09d3e20:docs/source/getting_started/installation/prebuilt_image.inc.md#L12-L26` — 四大硬件族与 Ubuntu / openEuler 官方预构建镜像标签对照表。
- 来源 2（S2）：`vllm-ascend@c09d3e20:docs/source/getting_started/quick_start/ascend_image/atlas-a2.inc.md#L25-L52` — Atlas A2 容器启动标准 `--device`、驱动 `-v` 与缓存挂载模板。
- 来源 3（S3）：`vllm-ascend@c09d3e20:docs/source/getting_started/quick_start/ascend_image/atlas-a3.inc.md#L26-L55` — Atlas A3 双裸片架构须成对挂载两个 `/dev/davinci` 节点说明。
- 来源 4（S4）：`vllm-ascend@c09d3e20:docs/source/getting_started/quick_start/ascend_image/atlas-950dt.inc.md#L25-L49` — 950DT 容器 `--net=host` 与 `hccn_tool` 挂载差异。
- 来源 5（S5）：`vllm-ascend@c09d3e20:docs/source/getting_started/quick_start/ascend_image/verify_container.inc.md#L1-L16` — 进容器后 `npu-smi info` 与 `torch.npu.is_available()` 双步验活脚本。
- 来源 6（S6）：`vllm-ascend@c09d3e20:docs/source/getting_started/installation/existing_cann_environment.inc.md#L35-L49` — 裸机依次执行 `ascend-toolkit/set_env.sh` 与 `nnal/atb/set_env.sh` 及 `libatb.so` 缺失提示。
- 来源 7（S7）：`vllm-ascend@c09d3e20:docs/source/getting_started/quick_start/online/qwen3-0.6b-310p.inc.md#L1-L18` — `310P` 在线起服务必选 `--dtype float16`、受限捕获尺寸与关闭 `enable_npugraph_ex`。
- 来源 8（S8）：`vllm-ascend@c09d3e20:docs/source/user_guide/configuration/additional_config.md#L57-L64` — `MSMONITOR_USE_DAEMON`、`VLLM_ASCEND_ENABLE_MLAPO`、`VLLM_ASCEND_ENABLE_NZ`、`VLLM_ASCEND_ENABLE_FUSED_MC2` 停止支持声明及 `enable_flashcomm1` 配置说明。
- 来源 9（C9）：`vllm-ascend@c09d3e20:Dockerfile#L53-L68` — 官方镜像默认 `TASK_QUEUE_ENABLE=1`、`OMP_NUM_THREADS=1` 与构建期环境加载。
- 来源 10（C10）：`vllm-ascend@c09d3e20:vllm_ascend/envs.py#L38-L91` — `v0.30.0` 全部 `14` 项插件环境变量定义（`8` 项编译期 + `6` 项运行期）。
- 来源 11（C11）：`vllm-ascend@c09d3e20:vllm_ascend/platform.py#L94-L98` — `NPUPlatform.device_control_env_var = "ASCEND_RT_VISIBLE_DEVICES"`。
- 来源 12（C12）：`vllm-ascend@c09d3e20:vllm_ascend/cpu_binding.py#L24-L26` — 拓扑亲和绑核读取 `ASCEND_RT_VISIBLE_DEVICES`。
- 来源 13（C13）：`vllm-ascend@c09d3e20:vllm_ascend/platform.py#L1445-L1481` — `_set_pytorch_npu_alloc_env()` 默认注入与 `_disable_expandable_segments()` 剥离逻辑。
- 来源 14（C14）：`vllm-ascend@c09d3e20:vllm_ascend/utils.py#L726-L746` — `vllm_version_is()` 读取 `VLLM_VERSION`、剥离 `+empty` 及 `InvalidVersion` 报错。
- 来源 15（C15）：`vllm-ascend@c09d3e20:vllm_ascend/ascend_config.py#L120-L169` — `AscendCompilationConfig` 默认值与不支持 `NPUGRAPH_EX` 硬件的自动降级。
- 来源 16（C16）：`vllm-ascend@c09d3e20:vllm_ascend/ascend_config.py#L614-L756` — `AscendConfig.weight_nz_mode` 默认值 `1` 校验及 `enable_flashcomm1` 对 `VLLM_ASCEND_ENABLE_FLASHCOMM1` 的 `os.getenv` 兼容回退。
- 来源 17（C17）：`vllm-ascend@c09d3e20:csrc/mc2/dispatch_ffn_combine/op_host/dispatch_ffn_combine_tiling.cpp#L28-L66` — MC2 C++ 算子读取 `HCCL_BUFFSIZE`。
- 来源 18（C18）：`vllm-ascend@c09d3e20:vllm_ascend/device/device_op.py#L1255-L1260` — 设备算子层读取 `HCCL_OP_EXPANSION_MODE`。
- 来源 19（C19）：`vllm@ced6857a:vllm/envs.py#L705-L720` — 上游 `VLLM_HOST_IP`、`VLLM_PORT`（防 URI 报错）与 `VLLM_USE_MODELSCOPE` 解析。
- 来源 20（C20）：`vllm@ced6857a:vllm/envs.py#L930-L932` — `VLLM_WORKER_MULTIPROC_METHOD` 多进程启动方式选项。
- 来源 21（C21）：`vllm@ced6857a:vllm/config/cache.py#L102-L106` — `CacheConfig.gpu_memory_utilization` 默认值 `0.92`。
- 来源 22（C22）：`vllm@ced6857a:vllm/config/model.py#L2176-L2190` — `get_served_model_name()` 未指定时回退完整 `model` 路径。
- 来源 23（C23）：`vllm@ced6857a:vllm/entrypoints/serve/instrumentator/health.py#L20-L33` — `/health` 探针正常返回 `200`、引擎异常返回 `503`。
- 来源 24（C24）：`vllm@ced6857a:vllm/entrypoints/openai/chat_completion/api_router.py#L40-L60` — `/v1/chat/completions` 路由入口 `create_chat_completion`。
- 待核说明：两仓零读取的 `HCCL_*`/`ASCEND_*` 变量是否由闭源 `libhccl.so` 或 CANN 运行时在底层消费，在无固定版本 CANN 官方手册佐证前保持 `unknown` 待核（对应上文 I 标记）。
