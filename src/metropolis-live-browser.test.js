import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { canalWard } from "./canal-ward.js";
import { emptyWorkspace, STORAGE } from "./model.js";

const driver = process.env.NOOPOLIS_PLAYWRIGHT;

test("a Canal Metropolis resident is visible in the apartment, on the commute and at work", {
  skip: !driver, timeout: 35000,
}, async t => {
  const project = { ...canalWard(1), sceneRenderer: "metropolis" };
  // Keep the weather layer clear so painted pixels can reveal a duplicate avatar.
  project.liveSession = { ...project.liveSession, weather: false };
  const [worker, student] = project.people;
  const [home, workplace] = worker.teamIds;
  const { chromium } = await import(driver);
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ reducedMotion: "reduce", viewport: { width: 1280, height: 850 } });
  const capture = async name => {
    const dir = process.env.NOOPOLIS_LIVE_ARTIFACTS;
    if (!dir) return;
    await mkdir(dir, { recursive: true });
    await page.screenshot({ path: path.join(dir, name + ".png") });
  };
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.context().setOffline(true);
  await page.addInitScript(({ key, workspace }) => localStorage.setItem(key, JSON.stringify(workspace)), {
    key: STORAGE, workspace: { ...emptyWorkspace(), active: project.id, societies: [project] },
  });
  const url = new URL("../dist/offline.html", import.meta.url);
  url.searchParams.set("page", "canvas");
  url.searchParams.set("project", project.id);
  await page.goto(url.href);
  const pane = page.locator('[data-pane="world"] .orbit-pane[data-skin="metropolis"]');
  const place = pane.getByLabel("Find a place");
  const seat = person => pane.locator('.city-resident[data-orbit-id="' + person.id + '"]');
  const overlayPainted = () => pane.locator(".live-world-layer").evaluate(canvas => {
    const pixels = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i]) return true;
    return false;
  });
  const street = pane.locator(".live-world-status");
  await street.waitFor({ state: "attached" });
  assert.match(await street.textContent(), /2 agents in place/);
  assert.equal(await pane.getAttribute("data-cut-depth"), "0");
  assert.equal(await overlayPainted(), false, "residents underneath closed roofs leave no avatars on the street");
  await capture("metropolis-closed-apartment");

  await place.selectOption(home);
  await seat(worker).waitFor({ state: "visible" });
  await seat(student).waitFor({ state: "visible" });
  await capture("metropolis-home");
  await place.selectOption(workplace);
  await seat(worker).waitFor({ state: "attached" });
  assert.equal(await seat(worker).isVisible(), false, "the worker has not reached their desk");
  await place.selectOption("");
  await page.getByRole("button", { name: "Play live simulation" }).click();
  await page.waitForFunction(() => {
    const world = document.querySelector('[data-pane="world"] .orbit-pane');
    return world?.dataset.liveAgents === "1" && world.querySelector(".live-world-status")?.textContent.includes("1 agent travelling");
  });
  assert.equal(await overlayPainted(), false, "the commuter belongs to the depth-tested street scene");
  assert.ok(Number(await pane.getAttribute("data-live-vehicles")) > 0, "traffic joins the live street");
  await capture("metropolis-commute");
  await page.waitForFunction(() => {
    const world = document.querySelector('[data-pane="world"] .orbit-pane');
    return Number(world?.dataset.liveTick) >= 5 && world?.dataset.liveAgents === "0";
  });
  await page.getByRole("button", { name: "Pause live simulation" }).click();
  await place.selectOption(workplace);
  await seat(worker).waitFor({ state: "visible" });
  await capture("metropolis-workplace");
  await place.selectOption(home);
  await seat(student).waitFor({ state: "visible" });
  assert.equal(await seat(worker).isVisible(), false);
  assert.deepEqual(errors, []);
});

test("the city preset opens from Welcome, shows walkable paths and sleeps when hidden", {
  skip: !driver, timeout: 30000,
}, async t => {
  const { chromium } = await import(driver);
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ reducedMotion: "reduce", viewport: { width: 1280, height: 850 }, offline: true });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(new URL("../dist/offline.html", import.meta.url).href);
  await page.getByRole("button", { name: "Use a preset", exact: true }).click();
  await page.getByRole("button", { name: /Canal Metropolis/ }).click();
  const city = page.locator('.orbit-pane[data-skin="metropolis"]');
  const dock = page.locator(".live-dock");
  await page.waitForFunction(() => document.querySelector(".live-dock")?.dataset.liveTick === "0");
  assert.match(await city.locator(".live-world-status").textContent(), /200 agents in place/);
  const walkways = city.getByRole("button", { name: "Walkways" });
  const screenshot = () => city.locator("#orbit").screenshot();
  const before = await screenshot();
  await walkways.click();
  assert.equal(await walkways.getAttribute("aria-pressed"), "true");
  assert.notDeepEqual(await screenshot(), before);
  const directory = process.env.NOOPOLIS_LIVE_ARTIFACTS;
  if (directory) { await mkdir(directory, { recursive: true }); await page.screenshot({ path: path.join(directory, "canal-walkways.png") }); }
  await city.getByLabel("Find a place").selectOption("lockside-park");
  await city.getByLabel("Lockside Park paths and benches").waitFor();
  assert.equal(await city.getByRole("button", { name: "Street plan", exact: true }).count(), 1);
  await page.getByRole("button", { name: "Play live simulation" }).click();
  await page.waitForFunction(() => Number(document.querySelector(".live-dock")?.dataset.liveTick) >= 1);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const held = await dock.getAttribute("data-live-tick");
  await page.waitForTimeout(850);
  assert.equal(await dock.getAttribute("data-live-tick"), held);
  await page.evaluate(() => {
    delete document.hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForFunction(n => Number(document.querySelector(".live-dock")?.dataset.liveTick) > Number(n), held);
  assert.deepEqual(errors, []);
});
