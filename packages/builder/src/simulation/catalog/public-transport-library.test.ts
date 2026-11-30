import assert from "node:assert/strict";
import { test } from "vitest";
import { canalMetropolis } from "./canal-ward.ts";
import { emptyWorkspace, STORAGE, type Workspace } from "@noopolis/model";

test("the offline library and canvas palette install and remove public transport on the saved city", {
  skip: !process.env.NOOPOLIS_PLAYWRIGHT, timeout: 30000,
}, async t => {
  const project = canalMetropolis(1);
  project.liveSession = { ...project.liveSession, publicTransport: {} };
  const { chromium } = (await import(process.env.NOOPOLIS_PLAYWRIGHT ?? "playwright-core")) as typeof import("playwright-core");
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ offline: true, viewport: { width: 1360, height: 850 }, reducedMotion: "reduce" });
  page.setDefaultTimeout(5000);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(({ key, workspace }: { key: string; workspace: Workspace }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(workspace));
  }, { key: STORAGE, workspace: { ...emptyWorkspace(), active: project.id, societies: [project] } });
  const url = new URL(process.env.NOOPOLIS_TEST_PAGE || "../../../dist/offline.html", import.meta.url);
  url.searchParams.set("page", "library");
  url.searchParams.set("project", project.id);
  await page.goto(url.href);
  await page.getByRole("button", { name: /Simulation packages/ }).click();
  const buses = page.getByRole("article", { name: "City buses", exact: true });
  await buses.getByRole("button", { name: "View details" }).click();
  assert.match(await page.getByRole("dialog").innerText(), /bus station/);
  await page.getByRole("button", { name: "Close details" }).click();
  await buses.getByRole("button", { name: "Add to city" }).click();
  const stored = () => page.evaluate((key: string) => JSON.parse(localStorage.getItem(key) ?? "null").societies[0].liveSession.publicTransport, STORAGE);
  assert.deepEqual(await stored(), { buses: {} });
  const shelf = page.getByRole("button", { name: "Add node" });
  const palette = page.getByRole("complementary", { name: "Component palette" });
  async function choose(id: string) {
    await shelf.click();
    await palette.getByRole("tab", { name: "Simulation" }).click();
    await palette.locator('[data-id="' + id + '"]').click();
  }
  await choose("rail-service");
  assert.deepEqual(await stored(), { buses: {}, rail: { mode: "train" } });
  await choose("bus-service");
  assert.deepEqual(await stored(), { rail: { mode: "train" } });
  await page.goto(url.href);
  await page.getByRole("button", { name: /Simulation packages/ }).click();
  await page.getByRole("article", { name: "Train or tram" }).getByRole("button", { name: "Remove from city" }).click();
  assert.deepEqual(await stored(), {});
  assert.deepEqual(errors, []);
});
