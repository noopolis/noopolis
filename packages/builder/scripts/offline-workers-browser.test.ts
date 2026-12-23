// The offline file's workers on a page opened from disk, as a user opens it: plain headless Chrome (no file access
// switch, so the page's origin is opaque) and no network. A What if runs both arms in workers to a result.
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { emptyWorkspace, validateSociety, type Workspace } from "@noopolis/model";
import { registryDocument } from "../src/simulation/catalog/index.ts";
import { driver, launchChrome } from "./chrome-driver.ts";
import { painted } from "./time-driver.ts";
import { MODELS_UNAVAILABLE } from "../src/workbench/shared/index.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

const offline = (): URL => process.env["NOOPOLIS_DIST"]
  ? pathToFileURL(path.resolve(process.env["NOOPOLIS_DIST"], "offline.html"))
  : new URL("../dist/offline.html", import.meta.url);

const tick = (page: Page): Promise<number> => page.locator(".live-dock").getAttribute("data-live-tick").then(Number);
/** Plays at the fastest speed past `at`, then pauses on a settled frame. */
async function playPast(page: Page, at: number): Promise<void> {
  await page.getByRole("button", { name: "Show session activity" }).click();
  await page.getByRole("region", { name: "Session activity" }).getByRole("radiogroup", { name: "Playback speed" }).getByRole("radio").last().click();
  await page.getByRole("button", { name: "Close session panel" }).click();
  await page.getByRole("button", { name: "Play live simulation" }).click();
  await page.waitForFunction((past) => Number(document.querySelector<HTMLElement>(".live-dock")?.dataset["liveTick"]) >= past, at, { timeout: 120_000, polling: 100 });
  await page.getByRole("button", { name: "Pause live simulation" }).click();
  await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached" });
  // A frame already in flight may still land: the tick counts once a drawn frame leaves it as it was.
  for (let last = await tick(page); ;) { await painted(page); const next = await tick(page); if (next === last) break; last = next; }
}
const step = async (page: Page, id: string): Promise<void> => {
  await page.locator(`#inspector [data-v33-branch-step="${id}"]`).click();
  await page.locator(`#inspector [data-v33-branch-step="${id}"][aria-current="step"]`).waitFor();
};

function plainChrome(): Promise<Browser> {
  return launchChrome({}, "env", false);
}

/** A page of the offline file in plain Chrome with no network, its errors and every web request it tried. */
async function offlinePage(browser: Browser, query: Record<string, string>, workspace: Workspace, local: Record<string, string> = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const errors: string[] = [], requests: string[] = [];
  await context.setOffline(true);
  await context.route(/^https?:/, (route) => { requests.push(route.request().url()); return route.abort(); });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push("pageerror: " + error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.push("console: " + message.text()); });
  page.on("worker", (worker) => worker.on("console", (message) => { if (message.type() === "error") errors.push("worker: " + message.text()); }));
  page.on("request", (request) => { if (/^https?:/.test(request.url())) requests.push(request.url()); });
  page.on("requestfailed", (request) => errors.push("failed: " + request.url().slice(0, 120)));
  const url = offline();
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  await openWithWorkspace(page, url.href, workspace, {}, local);
  assert.equal(await page.evaluate(() => globalThis.origin), "null", "the page's origin is opaque, as a file's is without switches");
  return { page, errors, requests };
}

test("a What if runs both arms in the offline file's workers, opened from disk with no network", { skip: !driver, timeout: 600_000 }, async (t) => {
  const browser = await plainChrome();
  t.onTestFinished(() => browser.close());
  const base = validateSociety(registryDocument("society/scene-brewed-awakening"));
  const society = validateSociety({ ...base, liveSession: { ...base.liveSession, startMinute: 12 * 60 + 20 } });
  const { page, errors, requests } = await offlinePage(browser, { page: "canvas", project: society.id }, { ...emptyWorkspace(), active: society.id, societies: [society] });
  await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 120_000 });
  await playPast(page, 60);
  await page.locator('[data-v33-tool="find"]').click();
  const find = page.locator(".v33-tool-dock-find");
  await find.getByRole("searchbox").fill("Brewed Awakening");
  await find.locator(".v33-dock-row:not([data-action='follow-agent'])", { hasText: "Brewed Awakening" }).first().click();
  const sheet = page.locator("#inspector");
  await sheet.locator('[data-v33-place-nav="what-if"]').click();
  await sheet.locator('[data-v33-branch="moment"] b', { hasText: /^Now/ }).waitFor();
  await step(page, "arms");
  await step(page, "measure");
  await sheet.locator('[data-v33-branch="start"]').click();
  await sheet.locator('[data-v33-branch="headline"], [data-v33-branch="refused"]').first().waitFor({ timeout: 480_000 });
  const result = await sheet.innerText();
  const staff = sheet.getByRole("group", { name: "Staff on shift" });
  const count = async (arm: string): Promise<number> => Number((await staff.locator(`[data-arm="${arm}"]`).innerText()).match(/^[AB]: (\d+)/)?.[1]);
  assert.equal(await count("b"), (await count("a")) + 1, "staff on shift rises by the one worker added: " + result);
  // Both arms open on the paused run's money, which only the society's mind worker holds.
  assert.doesNotMatch(await sheet.locator('[data-v33-branch="payments"]').innerText(), /Not comparable|Not measured/);
  assert.deepEqual(errors, [], "no page or worker errors");
  assert.deepEqual(requests, [], "the offline file asks the network for nothing");
});

test("a browser model in the offline file with no network reads unavailable, and nothing asks the web", { skip: !driver, timeout: 180_000 }, async (t) => {
  const browser = await plainChrome();
  t.onTestFinished(() => browser.close());
  const model = "onnx-community/Qwen2.5-0.5B-Instruct";
  const providers = { "noopolis-providers": JSON.stringify({ memorySearch: "", providers: [
    { id: "transformers-js", type: "browser", label: "Transformers.js", models: [{ id: model, kind: "chat", dtype: "q4" }] }] }) };
  const { page, errors, requests } = await offlinePage(browser, { page: "canvas" }, emptyWorkspace(), providers);
  await page.getByRole("button", { name: "Settings" }).first().click();
  await page.getByRole("tab", { name: "Providers" }).click();
  const row = page.locator(`[data-installed-model="${model}"]`);
  await page.locator(`[data-installed-model="${model}"][data-cached="unavailable"]`).waitFor({ timeout: 60_000 }).catch(async (error: unknown) => {
    const rows = await row.evaluateAll((found) => found.map((el) => el.outerHTML));
    throw Error(String(error) + " " + JSON.stringify({ rows, workers: page.workers().map((worker) => worker.url().slice(0, 80)), errors, requests }));
  });
  assert.equal(await row.getByRole("alert").innerText(), MODELS_UNAVAILABLE);
  assert.deepEqual(errors, [], "no page or worker errors");
  assert.deepEqual(requests, [], "the offline file asks the network for nothing");
});
