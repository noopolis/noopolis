import assert from "node:assert/strict";
import { test } from "vitest";
import { metropolisGrid } from "../cities/index.ts";
import { emptyWorkspace, STORAGE } from "@noopolis/model";
import { launchChrome } from "../../../scripts/chrome-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";

test("the offline library and canvas palette install and remove public transport on the saved city", {
  skip: !process.env.NOOPOLIS_PLAYWRIGHT, timeout: 30000,
}, async t => {
  const project = metropolisGrid(1);
  project.liveSession = { ...project.liveSession, publicTransport: {} };
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ offline: true, viewport: { width: 1360, height: 850 }, reducedMotion: "reduce" });
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  const url = new URL(process.env.NOOPOLIS_TEST_PAGE || "../../../dist/offline.html", import.meta.url);
  url.searchParams.set("page", "library");
  url.searchParams.set("project", project.id);
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });
  await page.getByRole("button", { name: /World systems/ }).click();
  const buses = page.getByRole("article", { name: "City buses", exact: true });
  await buses.getByRole("button", { name: "View details" }).click();
  const details = page.getByRole("dialog", { name: "City buses" });
  assert.match(await details.innerText(), /bus station/);
  await details.getByRole("button", { name: "Close City buses" }).click();
  await details.waitFor({ state: "hidden" });
  const find = page.locator(".v33-tools-bar").getByRole("button", { name: "Find", exact: true });
  // Adding opens the city in the editor, a new document on file://; read storage once that page is up.
  const opened = async () => { await page.waitForURL(/[?&]page=canvas/); await find.waitFor(); };
  await buses.getByRole("button", { name: "Add to city" }).click();
  await opened();
  const stored = () => page.evaluate((key: string) => JSON.parse(localStorage.getItem(key) ?? "null").societies[0].liveSession.publicTransport, STORAGE);
  assert.deepEqual(await stored(), { buses: {} });
  const palette = page.getByRole("complementary", { name: "Component palette" });
  async function choose(id: string) {
    if (!(await palette.isVisible())) {
      if ((await find.getAttribute("aria-expanded")) !== "true") await find.click();
      await page.getByRole("button", { name: "Add to world", exact: true }).click();
    }
    await palette.getByRole("tab", { name: "World systems" }).click();
    await palette.locator('[data-id="' + id + '"]').click();
  }
  await choose("rail-service");
  assert.deepEqual(await stored(), { buses: {}, rail: { mode: "train" } });
  await choose("bus-service");
  assert.deepEqual(await stored(), { rail: { mode: "train" } });
  await page.goto(url.href);
  await page.getByRole("button", { name: /World systems/ }).click();
  await page.getByRole("article", { name: "Train or tram" }).getByRole("button", { name: "Remove from city" }).click();
  await opened();
  assert.deepEqual(await stored(), {});
  assert.deepEqual(errors, []);
});
