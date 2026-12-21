// The first Install on a cold dev server used to reload the page when Vite found the model worker's dependencies.
// Exercise that worker with a broken download. A retry must reach the same model from the same document.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { test } from "vitest";
import { driver, launchChrome } from "./chrome-driver.ts";
import { openWorldRow, waitForNewSimulation } from "./new-simulation-driver.ts";

test("provider setup keeps the search and first install in place and tests a masked gateway key", { skip: !driver }, async () => {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const cacheDir = await mkdtemp(path.join(root, "node_modules/.provider-vite-"));
  const server = await createServer({
    root, cacheDir, configLoader: "native", logLevel: "error",
    server: { port: 50000 + Math.floor(Math.random() * 10000), strictPort: false },
  });
  try {
    await server.listen();
    const browser = await launchChrome();
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
      const url = server.resolvedUrls?.local[0];
      assert.ok(url);
      await page.goto(url);
      await page.getByRole("button", { name: "New simulation", exact: true }).first().click();
      const stage = await waitForNewSimulation(page);
      const tabs = stage.getByRole("tablist", { name: "Filter worlds" });
      const before = await tabs.boundingBox();
      const panel = await openWorldRow(page, /Covid 2020 couple/i);
      await panel.locator("img").first().evaluate((image: HTMLImageElement) => image.decode());
      assert.equal((await tabs.boundingBox())?.y, before?.y);

      const model = "test/small";
      let downloads = 0;
      const context = page.context();
      await context.route("https://huggingface.co/api/models?**", (route) => route.fulfill({ json: [{ id: model }] }));
      await context.route("https://huggingface.co/api/models/test/small/tree/main", (route) =>
        route.fulfill({ json: [{ type: "directory", path: "onnx" }] }));
      await context.route("https://huggingface.co/api/models/test/small/tree/main/onnx", (route) =>
        route.fulfill({ json: [{ path: "onnx/model_q4.onnx", size: 12e6 }] }));
      await context.route("https://huggingface.co/test/small/**", (route) => {
        downloads++;
        return route.fulfill({ status: 404, body: "File unavailable" });
      });
      await page.goto(url);
      await page.getByRole("button", { name: "Settings" }).first().click();
      await page.getByRole("tab", { name: "Providers" }).click();
      const row = page.locator('[data-hub-model="test/small"]');
      await row.getByText("12 MB", { exact: true }).waitFor();
      await row.getByRole("button", { name: "Choose test/small" }).click();
      const picker = row.getByRole("combobox");
      assert.equal(await picker.evaluate((el) => getComputedStyle(el).whiteSpace), "nowrap");
      const variant = await picker.boundingBox();
      const install = row.getByRole("button", { name: "Install" });
      const button = await install.boundingBox();
      assert.ok(variant && button && variant.x + variant.width <= button.x && button.y < variant.y + variant.height);
      const documentStart = await page.evaluate(() => performance.timeOrigin);
      await install.click();
      await row.getByRole("alert").filter({ hasText: "retry" }).waitFor();
      const firstDownloads = downloads;
      assert.ok(firstDownloads > 0);
      await row.getByRole("button", { name: "Retry" }).click();
      await row.getByRole("alert").waitFor();
      assert.ok(downloads > firstDownloads);
      assert.equal(await page.evaluate(() => performance.timeOrigin), documentStart);

      await page.getByRole("tab", { name: "Custom / Endpoint" }).click();
      await page.getByLabel("Server", { exact: true }).selectOption("openrouter");
      const key = page.getByLabel("Endpoint key");
      for (const field of await page.locator(".providers-form input, .providers-form select").all()) {
        assert.ok(await field.evaluate((el: HTMLInputElement | HTMLSelectElement) => el.labels?.[0]?.innerText.trim()));
      }
      await key.fill("test-credential");
      assert.equal(await key.getAttribute("type"), "password");
      assert.equal(await page.getByRole("button", { name: "Show", exact: true }).count(), 0);
      assert.equal(await page.getByRole("link", { name: "OpenRouter key settings" }).getAttribute("href"), "https://openrouter.ai/settings/keys");
      await context.route("https://openrouter.ai/api/v1/chat/completions", (route) =>
        route.fulfill({ json: { choices: [{ message: { content: "Hello" } }] } }));
      await page.getByRole("button", { name: "Test", exact: true }).click();
      await page.locator('[data-chat-test="ok"]').filter({ hasText: "Hello" }).waitFor();
      await page.getByLabel("Server", { exact: true }).selectOption("ollama");
      assert.equal(await key.inputValue(), "");
      assert.equal(await page.locator("[data-chat-test]").count(), 0);

      const models = Array.from({ length: 100 }, (_, i) => ({ id: "model-" + String(i).padStart(3, "0") }));
      await context.route("http://localhost:11434/v1/models", (route) => route.fulfill({ json: { data: models } }));
      await page.getByRole("button", { name: "Connect", exact: true }).click();
      const list = page.getByRole("region", { name: "Ollama models", exact: true });
      const last = list.getByRole("checkbox", { name: "model-099" });
      await last.check();
      assert.equal(await list.getByRole("checkbox").count(), models.length);
      assert.ok(await list.evaluate((region) => region.scrollTop > 0 && region.scrollHeight > region.clientHeight));
      const bounds = await last.boundingBox(), viewport = await list.boundingBox();
      assert.ok(bounds && viewport && bounds.y >= viewport.y && bounds.y + bounds.height <= viewport.y + viewport.height);
    } finally { await browser.close(); }
  } finally {
    await server.close();
    await rm(cacheDir, { recursive: true, force: true });
  }
});
