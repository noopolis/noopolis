// Settings in the built app at desktop, laptop and phone sizes: the dialog fits the window, the page behind it never
// scrolls, and on Providers only the model table scrolls while its header stays put. NOOPOLIS_SHOTS keeps screenshots.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "vitest";
import type { Page } from "playwright-core";
import { emptyWorkspace } from "@noopolis/model";
import { registryDocument } from "../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../scripts/chrome-driver.ts";
import { openWithWorkspace } from "../../scripts/workspace-driver.ts";

const app = new URL("../../dist/offline.html", import.meta.url);
const SHOTS = process.env.NOOPOLIS_SHOTS;
const SIZES = [{ name: "1440x900", width: 1440, height: 900 }, { name: "1280x720", width: 1280, height: 720 }, { name: "phone", width: 390, height: 844 }];
const HUB = Array.from({ length: 40 }, (_, n) => ({ id: "onnx-community/model-" + n + "-Instruct-ONNX", downloads: 90000 - n * 1000, likes: 80 - n }));

interface Layout { page: number; dialog: { top: number; bottom: number; left: number; right: number }; body: number; list: number; scrolled: number }

// How far each part can scroll (scrollHeight beyond its height) and where the dialog sits in the window.
async function layout(page: Page): Promise<Layout> {
  return page.evaluate(() => {
    const over = (el: Element | null): number => el ? Math.max(0, el.scrollHeight - el.clientHeight) : -1;
    const dialog = document.querySelector("dialog[open]")?.getBoundingClientRect();
    const scroller = document.querySelector("dialog[open] [data-table-scroll]");
    return {
      page: over(document.scrollingElement),
      dialog: { top: dialog?.top ?? -1, bottom: dialog?.bottom ?? -1, left: dialog?.left ?? -1, right: dialog?.right ?? -1 },
      body: over(document.querySelector("dialog[open] .form-body")),
      list: over(scroller),
      scrolled: window.scrollY + (document.scrollingElement?.scrollTop ?? 0),
    };
  });
}

test("settings fits every window and only the model table scrolls", { skip: !driver, timeout: 240000 }, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const project = registryDocument("blueprint/city");
  const failures: string[] = [];
  for (const size of SIZES) {
    const page = await browser.newPage({ viewport: { width: size.width, height: size.height }, reducedMotion: "reduce" });
    await page.route("https://huggingface.co/api/models?**", (route) => route.fulfill({ json: HUB }));
    const url = new URL(app);
    url.searchParams.set("page", "home");
    await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });
    await page.locator('[data-action="app-settings"]').first().dispatchEvent("click");
    const dialog = page.locator("dialog[open]");
    await dialog.getByRole("heading", { name: "Settings" }).waitFor();
    for (const tab of ["General", "Providers", "Memory"]) {
      await dialog.getByRole("tab", { name: tab, exact: true }).click();
      if (tab === "Providers") await dialog.locator("[data-hub-model]").nth(HUB.length - 1).waitFor();
      if (tab === "Memory") await dialog.locator("[data-memory-search]").waitFor();
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "settings-" + tab.toLowerCase() + "-" + size.name + ".png") });
      const before = await layout(page);
      const where = size.name + " " + tab + ": " + JSON.stringify(before);
      if (before.page > 0) failures.push("page scrolls, " + where);
      if (before.dialog.top < 0 || before.dialog.bottom > size.height || before.dialog.left < 0 || before.dialog.right > size.width) failures.push("dialog leaves the window, " + where);
      if (tab === "Providers") {
        if (before.body > 0) failures.push("the settings body scrolls instead of the table, " + where);
        if (before.list <= 0) failures.push("the model table does not scroll, " + where);
        const header = await dialog.locator("[data-table-scroll] th").first().boundingBox();
        await dialog.locator("[data-table-scroll]").hover();
        await page.mouse.wheel(0, 4000);
        const rolled = await page.waitForFunction(() => (document.querySelector("dialog[open] [data-table-scroll]")?.scrollTop ?? 0) > 0).then(() => true, () => false);
        if (!rolled) failures.push("wheel over the table did not scroll it, " + where);
        const after = await layout(page);
        if (after.scrolled !== 0) failures.push("wheel over the table scrolled the page, " + where);
        const moved = await dialog.locator("[data-table-scroll] th").first().boundingBox();
        if (!header || !moved || Math.abs(header.y - moved.y) > 1) failures.push("the table header moved while scrolling, " + where);
      } else if (before.body > 0 && tab === "General") failures.push("General needs scrolling, " + where);
    }
    await page.close();
  }
  assert.deepEqual(failures, []);
});
