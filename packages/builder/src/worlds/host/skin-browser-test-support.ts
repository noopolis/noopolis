import assert from "node:assert/strict";
import type { TestContext } from "vitest";
import type { Locator, Page } from "playwright-core";
import { emptyWorkspace, STORAGE, type Society, type Workspace } from "@noopolis/model";
import { must } from "../shared/layout/layout-test-support.ts";

export const driver = process.env.NOOPOLIS_PLAYWRIGHT;
export const options = { skip: !driver, timeout: 60000 };
export async function signPoint(label: Locator) {
  const r = must(await label.boundingBox());
  return { x: r.x + r.width / 2, y: r.y + r.height * .82 };
}
export async function open(t: TestContext, project?: Society, width = 1440, hasTouch = false): Promise<Page> {
  const { chromium } = (await import(driver ?? "playwright-core")) as typeof import("playwright-core");
  const browser = await chromium.launch({ headless: true, channel: "chrome" });
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({
    viewport: { width, height: width < 600 ? 844 : 900 },
    reducedMotion: "reduce", hasTouch,
  });
  page.setDefaultTimeout(6500);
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
  const url = new URL("../../../dist/offline.html", import.meta.url);
  if (project) {
    url.searchParams.set("page", "canvas");
    url.searchParams.set("project", project.id);
    await page.addInitScript(
      ({ key, workspace }: { key: string; workspace: Workspace }) => {
        if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(workspace));
      },
      { key: STORAGE, workspace: { ...emptyWorkspace(), active: project.id, societies: [project] } },
    );
  }
  await page.context().setOffline(true);
  await page.goto(url.href);
  return page;
}
