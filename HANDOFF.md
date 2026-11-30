# infer-lab 当前主干交接（Stage 3 正式基线）

- **主站形态**：`/` 与 `/#/home` 为服务器城市开场页，点击「开始阅读」进入 `/#/wiki`（12 个主题目录、204 篇正式页［含 49 篇正式参数页］，含因果星图、8 个精选交互 2D 沙盘与内嵌 6 模式公式尺）；顶部导航「部署与排障」（`/#/tools`）收敛为「① 算容量 → ② 配参与体检（审命令 ↔ 95 项开关）→ ③ 查故障」三站主链 + 右侧 8 关故障实战闯关，共享机器环境并支持万能粘贴分流；`AiCoreLab` 归位至 `ai-core` 概念页与硬件探索工具栏；14 篇概念页共 16 处内嵌 `wiki-scene` 交互 3D 场景，硬件 3D 支持部署显存透视叠加。
- **在线站点**：`https://bailancaptain.github.io/infer-lab/`
- **远端仓库**：`https://github.com/BailanCaptain/infer-lab`（`main` 分支，`Apache-2.0`）。
- **本地启动**：`pnpm dev`（纯静态零后端离线阅读，默认 `http://127.0.0.1:5173/`）；`pnpm dev:all`（含本地问答与审阅后端 `http://127.0.0.1:8790`）。
- **核心门禁**：`pnpm wiki:diagrams --check`、`pnpm wiki:svg-geometry`、`pnpm wiki:build`、`pnpm wiki:lint`、`pnpm check`、`pnpm build`、`pnpm test:e2e`。
