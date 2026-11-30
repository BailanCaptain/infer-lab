## 改动说明

- **Why**：为什么需要这项改动？
- **What**：具体修改了哪些页面、规则或组件？

## 关联 Issue（可选）

Closes #

## 自检清单

- [ ] 已运行 `pnpm check`（含 `typecheck`、`biome lint`、`vitest`、`check:deps`、`check:content`、`wiki:diagrams --check`、`wiki:lint`）
- [ ] 已运行 `pnpm build` 确认生产构建通过
- [ ] 若修改了 `wiki/concepts/*.md`：已执行 `pnpm wiki:build` 且正文遵循 [docs/wiki-writing-standard.md](docs/wiki-writing-standard.md)（`## 对照源码` 之上零机器角标）
- [ ] 若修改了 `wiki/diagrams/*`：已执行 `pnpm wiki:svg-geometry` 零越界/零碰撞通过
- [ ] 若修改了前端 UI/UX：已在桌面端与手机窄屏（375px）实际浏览器操作验证
