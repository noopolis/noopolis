// The mind run in the built app: three actor kinds, and both clock modes, in headless Chrome.
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { emptyWorkspace, validateSociety } from "@noopolis/model";
import { test } from "vitest";
import { driver, launchChrome } from "./chrome-driver.ts";
import { openWithWorkspace, testProviders } from "./workspace-driver.ts";

// Screenshots go to a temp folder of this run's own, so runs on a shared machine never collide.
const shots = await mkdtemp(path.join(tmpdir(), "noopolis-mind-society-"));
const shot = (name: string): string => path.join(shots, name);

const KEY = "sk-test-secret-do-not-log";
const ACTORS: Record<string, string> = { deterministic: "Deterministic", stochastic: "Stochastic", llm: "Model" };
const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };

async function open(mode: string, viewport: { width: number; height: number }, wait: boolean): Promise<{ page: import("playwright-core").Page; close: () => Promise<void> }> {
  const { registryDocument } = await import("../src/simulation/catalog/index.ts");
  const society = validateSociety(registryDocument("skin/metropolis"));
  society.liveSession = { ...society.liveSession, speed: 30 };
  const browser = await launchChrome();
  const page = await browser.newPage({ viewport });
  const url = new URL("../dist/offline.html?page=canvas&project=" + society.id + "#world", import.meta.url);
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: society.id, societies: [society] }, {}, testProviders(KEY));
  await page.locator(".orbit-pane[data-live-tick]").waitFor({ timeout: 90000 });
  const play = page.getByRole("button", { name: "Play live simulation" });
  if (await play.count()) await play.click();
  await page.getByRole("button", { name: "Open mind run" }).click();
  await page.locator("form[aria-label='Mind run']").waitFor();
  await page.getByRole("radio", { name: ACTORS[mode] ?? mode }).click();
  if (wait) await page.locator("input[name=wait]").check();
  return { page, close: () => browser.close() };
}

async function clockCovered(page: import("playwright-core").Page): Promise<boolean> {
  return page.evaluate(() => {
    const bar = document.querySelector(".live-time")?.getBoundingClientRect();
    const pop = document.querySelector("section.live-popover")?.getBoundingClientRect();
    if (!bar || !pop) return true;
    return !(pop.bottom <= bar.top || pop.top >= bar.bottom || pop.right <= bar.left || pop.left >= bar.right);
  });
}

for (const mode of ["deterministic", "stochastic"] as const) {
  test(mode + " actors run without stopping the clock", { skip: !driver, timeout: 180000 }, async (t) => {
    const { page, close } = await open(mode, DESKTOP, false);
    t.onTestFinished(close);
    await page.getByRole("button", { name: "Start mind run" }).click();
    await page.locator("[data-mind-note='done']").waitFor({ timeout: 60000 });
    const leaked = await page.evaluate((secret) => (Object.keys(localStorage).filter((name) => name !== "noopolis-providers").map((name) => localStorage.getItem(name)).join() + location.href + document.body.innerText).includes(secret), KEY);
    assert.equal(leaked, false);
  });
}

test("model actors let the clock advance while they think", { skip: !driver, timeout: 180000 }, async (t) => {
  const { page, close } = await open("llm", DESKTOP, false);
  t.onTestFinished(close);
  await page.locator("section[aria-label='Mind run']").screenshot({ path: shot("mind-panel-1280.png") });
  const before = Number(await page.locator(".live-dock").getAttribute("data-live-tick"));
  await page.getByRole("button", { name: "Start mind run" }).click();
  await page.waitForFunction((start) => {
    const now = Number(document.querySelector(".live-dock")?.getAttribute("data-live-tick"));
    return now > start;
  }, before, { timeout: 60000 });
  await page.locator("[data-mind-lines]", { hasText: "Please print the evening edition." }).waitFor({ timeout: 60000 });
  await page.locator("[data-mind-lines]", { hasText: "Set printed to 1" }).waitFor({ timeout: 60000 });
  await page.locator("[data-mind-status='running']").waitFor({ timeout: 60000 });
  const stamps = await page.locator("[data-asked-tick]").evaluateAll((rows) => rows.map((row) => row.getAttribute("data-asked-tick") + "->" + row.getAttribute("data-applied-tick")));
  const asked = Number(stamps[0]?.split("->")[0]);
  const applied = Number(stamps[stamps.length - 1]?.split("->")[1]);
  assert.ok(applied > asked, stamps.join(" "));
  assert.equal(await clockCovered(page), false);
  assert.match(await page.locator(".live-time").innerText(), /\d\d:\d\d/);
  await page.screenshot({ path: shot("mind-city-1280.png") });
  await page.locator("[data-mind-note='done']").waitFor({ timeout: 60000 });
  const session = await page.getByRole("button", { name: "Edit live session" }).boundingBox();
  assert.ok(session && session.x >= 0 && session.x + session.width <= 1272, session ? session.x + "+" + session.width : "missing");
  assert.equal(await page.getByRole("button", { name: "Edit live session" }).innerText(), "Session");
  const toggle = await page.getByRole("switch", { name: "Wait for agents" }).boundingBox();
  const toggleLabel = await page.locator("label.mind-switch").boundingBox();
  assert.ok(toggle && toggleLabel && toggle.x > toggleLabel.x + toggleLabel.width / 2 && toggle.y >= toggleLabel.y
    && toggle.y + toggle.height <= toggleLabel.y + toggleLabel.height, "switch");
  const chevron = await page.locator(".live-popover select").evaluate((node) => getComputedStyle(node).backgroundImage);
  assert.match(chevron, /linear-gradient/);
  const leaked = await page.evaluate((secret) => (Object.keys(localStorage).filter((name) => name !== "noopolis-providers").map((name) => localStorage.getItem(name)).join() + location.href + document.body.innerText).includes(secret), KEY);
  assert.equal(leaked, false);
});

test("wait for agents holds the clock until the mind answers", { skip: !driver, timeout: 180000 }, async (t) => {
  const { page, close } = await open("llm", DESKTOP, true);
  t.onTestFinished(close);
  const before = await page.locator(".live-dock").getAttribute("data-live-tick");
  await page.getByRole("button", { name: "Start mind run" }).click();
  await page.locator("[data-mind-lines]", { hasText: "Set printed to 1" }).waitFor({ timeout: 60000 });
  assert.equal(await page.locator(".live-dock").getAttribute("data-live-tick"), before);
  const applied = await page.locator("[data-applied-tick]").last().getAttribute("data-applied-tick");
  const asked = await page.locator("[data-asked-tick]").first().getAttribute("data-asked-tick");
  assert.equal(applied, asked);
});

test("the mind panel fits a phone without covering the clock", { skip: !driver, timeout: 180000 }, async (t) => {
  const { page, close } = await open("llm", PHONE, false);
  t.onTestFinished(close);
  await page.locator("section[aria-label='Mind run']").screenshot({ path: shot("mind-panel-390.png") });
  await page.getByRole("button", { name: "Start mind run" }).click();
  await page.locator("[data-mind-lines]", { hasText: "Set printed to 1" }).waitFor({ timeout: 60000 });
  await page.locator("[data-mind-status='running']").waitFor({ timeout: 60000 });
  assert.equal(await clockCovered(page), false);
  assert.match(await page.locator(".live-time").innerText(), /\d\d:\d\d/);
  await page.screenshot({ path: shot("mind-city-390.png") });
});
