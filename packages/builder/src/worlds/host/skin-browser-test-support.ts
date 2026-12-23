import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { TestContext } from "vitest";
import type { Locator, Page } from "playwright-core";
import { emptyWorkspace, type Society } from "@noopolis/model";
import { must } from "../shared/layout/layout-test-support.ts";
import { launchChrome } from "../../../scripts/chrome-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";

export const driver = process.env.NOOPOLIS_PLAYWRIGHT;
export const options = { skip: !driver, timeout: 60000 };
export async function signPoint(label: Locator) {
  const r = must(await label.boundingBox());
  return { x: r.x + r.width / 2, y: r.y + r.height * .82 };
}
export async function open(t: TestContext, project?: Society, width = 1440, hasTouch = false): Promise<Page> {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({
    viewport: { width, height: width < 600 ? 844 : 900 },
    reducedMotion: "reduce", hasTouch,
  });
  const errors: string[] = [],
    requests: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (r) => {
    if (/^https?:/.test(r.url())) requests.push(r.url());
  });
  t.onTestFinished(() => {
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, []);
  });
  const dist = process.env["NOOPOLIS_DIST"];
  const url = dist ? pathToFileURL(path.resolve(dist, "offline.html")) : new URL("../../../dist/offline.html", import.meta.url);
  await page.context().setOffline(true);
  if (project) {
    url.searchParams.set("page", "canvas");
    url.searchParams.set("project", project.id);
    await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });
  } else await page.goto(url.href);
  return page;
}
export async function openProjectSettings(page: Page): Promise<void> {
  await page.locator(".v33-project-trigger").click();
  await page.getByRole("menuitem", { name: /^Project settings/ }).click();
}
export async function openAddPalette(page: Page): Promise<void> {
  const find = page.locator(".v33-tools-bar").getByRole("button", { name: "Find", exact: true });
  if ((await find.getAttribute("aria-expanded")) !== "true") await find.click();
  await page.getByRole("button", { name: "Add to world", exact: true }).click();
}
export async function exitInterior(page: Page): Promise<void> {
  const exit = page.locator(".v33-interior-exit"), back = page.getByRole("button", { name: "Back to Lakeside neighborhood" });
  // On a slow renderer the interior opens some frames after its scope is set: wait until one way out shows.
  await exit.or(back).filter({ visible: true }).first().waitFor();
  if (await exit.isVisible()) await exit.click();
  else await back.click();
}
