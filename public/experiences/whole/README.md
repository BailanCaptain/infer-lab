# AI Infra 硬件三维图鉴：从机柜走进芯片

站内硬件探索（`/#/hardware`）使用的三维微缩硬件图鉴，采用统一的低饱和纸面/矿物哑光视觉语言，覆盖从 42U 机柜、整机外形、内部子系统爆炸图、板卡/模组拆解到封装晶粒的五层连续观察。

## 收录机型

### 华为昇腾（Ascend）谱系
1. **华为 Atlas 800T A2（4U 训练/大模型推理基准）**
   - 8 个昇腾 OAM 加速模组（64 GB HBM）、4 路鲲鹏 920、32 个 DDR4 DIMM 槽、8 个热插拔对旋风扇、4 个 2.6 kW 电源、10 个 2.5 英寸热插拔盘位、供电铜排与 8×200GE QSFP56 RoCE 直出光口（7 路 HCCS Full Mesh 理论峰值 392 GB/s）。
2. **华为 Atlas 800I A3（10U 超节点推理服务器）**
   - 8 个双晶粒 128 GB NPU 模组（整机 1 TB 显存、3.2 TB/s 带宽）、双向 784 GB/s 灵衢（UB）互联、LAAC 封闭式液冷辅助风冷回路（微通道铜冷板 + 红/蓝分液歧管 + 储液泵组 + 上置高密翅片冷凝器）、4 路鲲鹏 920、32 槽 DDR5、背部 64×400GE QSFP-DD 光口阵列（56 灵衢 + 8 RoCE，可组最大 384 卡 Atlas 900 A3 SuperPoD）。
3. **华为 Atlas 800（型号 3000）· Atlas 300I Duo（2U 中心推理 · 双芯 PCIe 标卡）**
   - 2U 机架形态，搭载 2 路鲲鹏 920、32 槽 DDR4、前部 12 盘位、4 个 2U 热插拔风扇、2 个 2000W 电源，经后部 PCIe 4.0×16 Riser 扩展仓装载 4 张全高全长单槽 Atlas 300I Duo 推理卡。单张物理 PCIe 卡内含 2 颗昇腾推理处理器与 8 颗 LPDDR4X 颗粒（48/96 GB），运行时暴露 2 个独立可见 Device（整机共 8 个可见 Device）。
4. **昇腾 950DT 架构节点（下一代 UMA 多晶粒架构探索）**
   - 依据《昇腾 950 NPU 架构白皮书》构建：单封装内含 2 颗中央计算晶粒（AI Die，含最高 36 Cube / 72 Vector、128 MB L2、CV 直通与五维 NDDMA）、南北 2 颗通信晶粒（IO Die，72×112G HiLink 划分为 18 个 Unified Bus 端口，双向标称 2016 GB/s，可共用 UBoE 2×400G 与 PCIe 5.0×16）及两侧 4 颗高速内存模块（144/96 GB，4 TB/s）。

### NVIDIA 对照谱系
5. **NVIDIA DGX H100（8U 训练/推理基准）**
   - 8 个 H100 SXM5 模组（GH100 8-GPC 计算晶粒 + 5 启用/1 冗余共 6 个 HBM3 堆栈位）、4 颗第三代 NVSwitch、54V 层叠紫铜供电母排、Cedar-7 8×400G OSFP 网络模组、2 路 Xeon CPU、32 槽 DDR5、12 个风扇、6 个 3.3 kW 电源与 8 个 U.2 NVMe 盘位。
6. **NVIDIA DGX B200（10U 风冷双光罩 Blackwell 节点）**
   - 8 个 B200 SXM 模组（单卡 180 GB HBM3e、8 TB/s，CoWoS-L 双光罩计算晶粒 + 10 TB/s NV-HBI 桥接 + 8 颗 HBM3e）、2 颗 NVLink 5 交换芯片（NVSwitch / 2 × NVSwitch (NVLink 5)，整机聚合 14.4 TB/s）、8 口 ConnectX-7 OSFP + 双 BlueField-3、2 路 Xeon Platinum 8570、15 个热插拔风扇与 6 个 3.3 kW 电源。
7. **NVIDIA GB200 NVL72 计算托盘（1U Grace + B200 冷板直冷、外围网卡/存储辅以风冷超节点单元）**
   - 机柜层编排 18 台 1U 计算托盘（下 10 + 上 8）与中置 9 台 1U NVLink Switch 交换托盘及背部双竖装液冷歧管；依据 *NVIDIA DGX GB200 User Guide*，单台 1U 托盘集成的 2 颗 72 核 Grace CPU（焊装 LPDDR5X + 900 GB/s NVLink-C2C）与 4 颗 B200 GPU 采用冷板直冷（前置免滴漏快换接头 QDC），外围前置 ConnectX-7/BlueField-3 网卡与 E1.S 存储仍由托盘内置系统风扇辅以风冷，背部经 NVLink 5 盲插背板卡匣互连。
8. **NVIDIA H100 NVL PCIe 推理节点（4U 双槽 PCIe 5.0 桥接服务器）**
   - 4 张双槽全高全长 H100 NVL PCIe 5.0×16 推理卡（单卡启用全部 6 颗 HBM3 达 94 GB、3.9 TB/s，尾部 16-pin 12V-2x6 / 12VHPWR 供电口），每对顶部跨接 3 组 NVLink 4 桥接器（600 GB/s 双向带宽；每对 2×94 GB 共 188 GB，按单卡与并行策略预算，非单一统一 GPU HBM 地址空间），配双路 PCIe 5.0 CPU、32 槽 DDR5、8 风扇与 4 冗余电源。

## 重要边界

- **机柜层（01）**：42U 展示机柜、装机台数、顶部 ToR 交换机、竖装 PDU 与光纤理线槽用于建立物理尺度与包含关系，不代表厂商整柜认证交付方案、机房承重、供电密度或液冷一次侧管网。
- **整机与内部层（02–03）**：整机 U 高、核心部件类别与数量依据上述官方公开规格与技术白皮书；板卡丝印、供电母排、导风结构与热管路径经过微缩几何简化，未绘制未经核验的芯片级 PCB 真实走线（昇腾 950DT 整机机箱与混冷歧管为架构承载示意，非商用整机 CAD）。
- **模组与封装晶粒层（04–05）**：支持分段抬起散热器/冷板与金属均热盖（IHS），微距观察内部计算晶粒、片上逻辑分区与 HBM / LPDDR4X 堆栈；表面阵列网格为对应知识库正文的逻辑架构示意，非物理开盖显微照片或晶体管版图。

## 可复现资产生成与校验

所有 `.glb` 资产均由 `tools/hardware-glb/`（`glb_core.py`、`parts_lib.py`、`build_all.py`）确定性生成并按语义节点与材质合并网格，无需外部贴图；`atlas-800t-a2.glb` 同时保持对知识库并行 3D 场景（`scene-parallel-hardware.ts` / `hardware-stage-renderer.ts`）的节点契约兼容。
