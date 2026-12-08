# 参与贡献（Contributing to infer-lab）

感谢你对 **infer-lab** 的关注！无论是指出一条过时的参数默认值、补充一条 `vllm-ascend` 排障规则、修复前端交互体验，还是完善概念页与图示，都非常欢迎通过 Issue 或 Pull Request 参与共建。

---

## 一、快速准备本地环境

环境要求：**Node.js 22.21+ 或 24.5+**、**pnpm 10.x**（无需昇腾 NPU、驱动或模型权重）。

```bash
pnpm install --frozen-lockfile
pnpm wiki:build
pnpm dev
```

---

## 二、几类常见贡献的规范与门禁

### 1. 修改或新增知识库页面（`wiki/concepts/*.md` / `wiki/sources/*.md`）
- 修改前请先阅读 [docs/wiki-writing-standard.md](docs/wiki-writing-standard.md)（写作与视觉唯一规范出处）。
- **版本基线与事实保真**：
  - 全站默认主基线为 `vllm-ascend v0.30.0 (c09d3e20)` + `vllm (ced6857a)`；不要把不同版本默认值或不同模型算例混写在同一结论里。
  - 所有 `[C#]/[S#]/[M#]` 等机器证据角标和源码行号统一放在文末默认折叠的 `## 对照源码` 小节内，正文保持自然语言交代成立条件。
- 修改后请执行：
  ```bash
  pnpm wiki:build
  pnpm wiki:lint
  pnpm wiki:gaps --check
  ```

### 2. 修改或新增 2D 矢量图（`wiki/diagrams/`）
- 配色遵循 `src/design/tokens.css` 暖纸矿物语义色系，字号不低于 `12px`。
- 修改后必须运行规格校验与 Chromium 真实渲染几何校验：
  ```bash
  pnpm wiki:diagrams --check
  pnpm wiki:svg-geometry
  ```

### 3. 修改仿真规则引擎或前端工作台（`src/sim/`、`src/app/`）
- 请遵守严格单向依赖边界：`design ← sim ← timeline ← viz2d ← content ← app`。
- 修复 Bug 建议先补充可复现的 Vitest 单元测试（红），再修复通过（绿）。
- 涉及 `src/sim/knobs/` 或 `src/sim/doctor/` 规则改动时，需确保跨引擎一致性守卫 `src/sim/knobs/knobDoctorConsistency.test.ts` 通过。
- 涉及前端 UI/交互改动时，请在桌面端与手机窄屏（如 `375×812`）实测确认无溢出、无控制台报错。

---

## 三、提交 Pull Request 前的必跑检查

```bash
pnpm check          # typecheck + biome lint + vitest + check:deps + check:content + wiki:diagrams --check + wiki:lint
pnpm build          # 生产构建
```

如果改动涉及前端页面、工作台或 3D 交互，请一并运行相关 Playwright 用例：

```bash
PLAYWRIGHT_PREVIEW=1 npx playwright test tests/intro.spec.ts tests/site-shell.spec.ts tests/workbench-contracts.spec.ts tests/wiki-search.spec.ts tests/tools-and-3d-handoff.spec.ts
```

代码格式使用 Biome 统一检查，可直接运行 `pnpm format` 自动格式化。

---

## 四、开源协议

向本仓库提交的所有贡献默认遵循项目根目录的 **[MIT 许可证](LICENSE)**。
