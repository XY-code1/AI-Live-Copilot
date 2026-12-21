import { expect, test } from "@playwright/test";

const api = "http://127.0.0.1:18000/api/v1";

test("川西五日游：从空场次、事实核验到按确认版本提词", async ({ page, request }, testInfo) => {
  const headers = { "x-dev-user": `live-prep-${Date.now()}-${testInfo.retry}` };
  await page.route(`${api}/**`, (route) =>
    route.continue({ headers: { ...route.request().headers(), ...headers } }),
  );
  const productResponse = await request.post(`${api}/products`, {
    headers,
    data: { name: "川西五日游", category: "旅游线路", summary: "五天四晚，出行安排以实际合同为准。" },
  });
  expect(productResponse.ok()).toBeTruthy();
  const product = await productResponse.json();
  const source = await request.post(`${api}/products/${product.id}/sources`, {
    headers,
    multipart: {
      reference: "线路说明",
      file: { name: "itinerary.txt", mimeType: "text/plain", buffer: Buffer.from("川西五日游：五天四晚，出行安排以实际合同为准。") },
    },
  });
  expect(source.ok(), await source.text()).toBeTruthy();
  const scriptResponse = await request.post(`${api}/products/${product.id}/scripts/generate`, {
    headers,
    data: { title: "川西五日游口播" },
  });
  expect(scriptResponse.ok(), await scriptResponse.text()).toBeTruthy();
  const v1 = await scriptResponse.json();
  await page.context().addCookies([{ name: "ailc_token", value: "e2e-dev", url: "http://127.0.0.1:13000" }]);
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "下一场直播" })).toBeVisible();
  await expect(page.getByText("暂无待开播场次。")).toBeVisible();
  await page.getByRole("link", { name: "创建直播场次" }).click();
  await page.getByLabel("场次名称").fill("川西五日游专场");
  const future = new Date(Date.now() + 86400000);
  const local = new Date(future.getTime() - future.getTimezoneOffset() * 60000);
  await page.getByLabel("开播时间").fill(local.toISOString().slice(0, 16));
  await page.getByRole("button", { name: "创建场次" }).click();
  await page.getByLabel("绑定商品").selectOption(product.id);
  await page.getByLabel("指定话术版本").selectOption(v1.id);
  await page.getByRole("button", { name: "保存商品与版本" }).click();
  await expect(page.getByRole("link", { name: "查看商品资料与原文依据" })).toHaveAttribute("href", `/products/${product.id}`);
  await page.getByRole("button", { name: "查看原文：线路说明" }).click();
  await expect(page.getByText("川西五日游：五天四晚，出行安排以实际合同为准。")).toBeVisible();
  await page.getByRole("button", { name: "运行事实核验" }).click();
  await expect(page.getByText("赠送直升机缺少依据")).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "赠送直升机缺少依据" }).getByText("原文引用：线路说明")).toBeVisible();
  await expect(page.getByRole("button", { name: "确认当前版本" })).toBeDisabled();

  const prepUrl = page.url();
  await page.getByRole("link", { name: "打开话术编辑器" }).click();
  const revised = "大家好，今天介绍川西五日游。";
  await page.getByRole("textbox", { name: "开场吸引", exact: true }).fill(revised);
  await page.getByRole("button", { name: /保存.*版本/ }).click();
  await expect.poll(() => new URL(page.url()).pathname).not.toBe(`/scripts/${v1.id}`);
  const v2 = new URL(page.url()).pathname.split("/").at(-1)!;
  await page.getByRole("link", { name: "返回开播准备" }).click();
  await page.getByLabel("指定话术版本").selectOption(v2);
  await page.getByRole("button", { name: "保存商品与版本" }).click();
  await expect(page.locator("#verification").getByText("川西五日游口播 · v2", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "运行事实核验" }).click();
  await page.getByRole("button", { name: "确认当前版本" }).click();
  await expect(page.getByText("已确认 v2", { exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("live-preparation.png"), fullPage: true });
  await page.getByRole("link", { name: "进入提词" }).click();
  await expect(page.locator('p[aria-live="polite"]')).toHaveText(revised);
  await page.screenshot({ path: testInfo.outputPath("live-prompter.png"), fullPage: true });
  await page.getByRole("button", { name: "下一段" }).click();
  await expect(page.locator('p[aria-live="polite"]')).toHaveText("出行安排以实际合同为准。");

  const update = await request.post(`${api}/scripts/${v2}/versions`, {
    headers,
    data: { sections: [{ kind: "opening", title: "开场", content: "这是未确认的 V3 草稿。" }] },
  });
  expect(update.ok()).toBeTruthy();
  const v3 = await update.json();
  await page.reload();
  await expect(page.locator('p[aria-live="polite"]')).toHaveText(revised);
  await page.getByRole("link", { name: "返回开播准备" }).click();
  await page.getByLabel("指定话术版本").selectOption(v3.id);
  await page.getByRole("button", { name: "保存商品与版本" }).click();
  await expect(page.getByText("未确认 · 仅可确认通过事实核验的版本")).toBeVisible();
  await page.goto(`${prepUrl}/prompter`);
  await expect(page.getByRole("alert").filter({ hasText: "请先确认本场话术版本" })).toBeVisible();
});
