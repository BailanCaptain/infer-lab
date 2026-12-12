import { expect, type Page, test } from "@playwright/test";

async function openArticle(page: Page, id: string, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(`/#/wiki/${id}`);
  await expect(page.locator(".wiki-body")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

test("Block Table 正式页和旧版书签都直达同一篇正文", async ({ page }) => {
  await openArticle(page, "block-table", 1440);
  const summary = page.getByText("块表的每一行都记着一条请求按顺序使用的缓存块号。", { exact: false });
  await expect(summary.first()).toBeVisible();
  await page.goto("/#/wiki/block-table?edition=specimen");
  await page.reload();
  await expect(summary.first()).toBeVisible();
  await expect(page.getByTestId("wiki-originals-drawer")).toHaveCount(0);
  await expect(page.getByTestId("wiki-edition-bar")).toHaveCount(0);
});

test("窄屏点击角标能看到长段落下方的行内批注", async ({ page }) => {
  await openArticle(page, "prefill", 840);
  const ref = page.locator(".wiki-sidenote-ref").first();
  await ref.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await ref.click();
  const slug = await ref.getAttribute("data-sidenote-id");
  const note = page.locator(`.wiki-sidenote[data-sidenote-id="${slug}"]`);
  await expect(note).toBeInViewport({ ratio: 1 });
  await note.locator(".wiki-sidenote-num").click();
  await expect(ref).toHaveClass(/is-anchor-target/);
});

test("宽屏批注中的公式只出现一次，定位正文后角标高亮", async ({ page }) => {
  await openArticle(page, "gqa", 1440);
  const first = page.locator(".wiki-margin-note-item").first();
  await expect(first).toBeVisible();
  if (!(await first.locator(".wiki-margin-note-detail").isVisible())) {
    await first.locator(".wiki-margin-note-head").click();
  }
  const detail = await first.locator(".wiki-margin-note-detail").innerText();
  expect(detail).toContain("W_K, W_V");
  expect(detail).not.toContain("WK");
  await first.locator(".wiki-margin-note-jump").click();
  await expect(page.locator(".wiki-sidenote-ref").first()).toHaveClass(/is-anchor-target/);
});

test("窄屏打开块表全图时左右完整，仍能缩放和退出", async ({ page }) => {
  await openArticle(page, "block-table", 840);
  await page.locator('[data-testid^="diagram-zoom-"]').first().click();
  const canvas = page.locator(".wiki-diagram-lightbox-canvas svg");
  await expect(canvas).toBeVisible();
  const stage = await page.locator(".wiki-diagram-lightbox-stage").boundingBox();
  const box = await canvas.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(stage!.x - 1);
  expect(box!.x + box!.width).toBeLessThanOrEqual(stage!.x + stage!.width + 1);
  await page.getByRole("button", { name: "放大", exact: true }).click();
  await expect.poll(async () => (await canvas.boundingBox())!.width).toBeGreaterThan(box!.width);
  await page.keyboard.press("Escape");
  await expect(canvas).toHaveCount(0);
});
