// Guards that a world's body mix really applies in the browser: a robots-only Amsterdam paused at the morning rush,
// seen from a street camera, redraws its walkers in their looks after the Simulation tab's "Apply mix" is clicked.
// NOOPOLIS_SHOTS=<dir> also saves the street before and after the click. Nightly (browser tier) only.
import assert from "node:assert/strict";
import path from "node:path";
import type { Page } from "playwright-core";
import { test } from "vitest";
import { emptyWorkspace } from "@noopolis/model";
import { amsterdamSociety } from "../../simulation/cities/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { painted } from "../../../scripts/time-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";

const shots = process.env["NOOPOLIS_SHOTS"];

async function drawn(page: Page): Promise<{ bodies: number; looks: number }> {
  const pane = page.locator(".orbit-pane");
  return { bodies: Number(await pane.getAttribute("data-drawn-walker-robots")), looks: Number(await pane.getAttribute("data-drawn-body-looks")) };
}

test("Apply mix redraws a robots-only world's walkers in their body looks", { skip: !driver, timeout: 300_000 }, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const project = amsterdamSociety();
  assert.equal(project.bodyLooks, undefined, "Amsterdam starts as a robots-only world");
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // The Prins Hendrikkade approach to Nieuwendijk carries the morning crowd through this street view.
  const view = { view: "3d", cityVersion: 2, canvasLayout: 2, focus: project.id, selected: project.id,
    orbitPan: { x: 0, y: 0 }, cityTourSeen: true, hideDistrictTitles: true, cityAnchor: [50, 0, -275], yaw: .6, tilt: .42, zoom: 60 };
  await page.addInitScript(({ key, value }) => { sessionStorage.setItem(key, value); }, { key: "noopolis.view.v2." + project.id, value: JSON.stringify(view) });
  const url = new URL("../../../dist/offline.html?page=canvas&project=" + project.id + "&quality=high#world", import.meta.url);
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });
  await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 120_000 });
  await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached" });

  // Pause, then jump to the morning rush so the same walkers stand still before and after the click.
  const pause = page.getByRole("button", { name: "Pause live simulation" });
  if (await pause.count()) await pause.click();
  await page.getByRole("button", { name: "Show session activity" }).click();
  await page.getByRole("button", { name: /^Jump to time/ }).click();
  await page.getByLabel("Target time").fill("08:10");
  await page.getByRole("button", { name: "Jump", exact: true }).click();
  await page.waitForFunction(() => /08:10/.test(document.querySelector(".live-dock .live-time")?.textContent ?? "")
    && document.querySelector(".live-dock")?.getAttribute("aria-busy") === "false", undefined, { timeout: 260_000 });
  await page.getByRole("button", { name: "Close session panel" }).click();
  await page.waitForFunction(() => Number(document.querySelector<HTMLElement>(".orbit-pane")?.dataset["drawnWalkerRobots"]) > 50, undefined, { timeout: 60_000 });
  await painted(page);
  const before = await drawn(page);
  assert.equal(before.looks, 0, "a robots-only world draws no body looks");
  if (shots) await page.screenshot({ path: path.join(shots, "apply-mix-before.png") });

  // The world card's settings open the world's Simulation tab, where the robot row becomes people and a second row
  // adds dogs at a fifth of the people.
  await page.getByRole("button", { name: "Project settings" }).click();
  await page.locator('.inspector .ds-tabs button[data-id="simulation"]').click();
  const editor = page.getByLabel("Body looks mix");
  await editor.scrollIntoViewIfNeeded();
  if (shots) await page.screenshot({ path: path.join(shots, "apply-mix-editor.png") });
  await editor.getByLabel("Look 1").selectOption("people");
  await editor.getByRole("button", { name: "Add a look" }).click();
  await editor.getByLabel("Look 2").selectOption("dogs");
  await editor.getByLabel("Share of All dogs in percent").fill("20");
  await editor.getByRole("button", { name: "Apply mix" }).click();
  await editor.locator(".body-mix-now b").filter({ hasText: "People" }).waitFor();

  await page.waitForFunction(() => {
    const pane = document.querySelector<HTMLElement>(".orbit-pane");
    return Number(pane?.dataset["drawnBodyLooks"]) > Number(pane?.dataset["drawnWalkerRobots"]) * .8;
  }, undefined, { timeout: 60_000 });
  // Applying redraws the world like any edit that changes what it draws; it comes back at the same paused time.
  await page.locator(".load-progress").waitFor({ state: "detached", timeout: 120_000 });
  await painted(page);
  assert.match(String(await page.locator(".live-dock .live-time").textContent()), /08:10/, "the run keeps its time");
  const after = await drawn(page);
  if (shots) await page.screenshot({ path: path.join(shots, "apply-mix-after.png") });
  console.log("APPLY MIX", JSON.stringify({ before, after }));
  assert.ok(after.looks > 50, `walkers wear their looks after Apply mix (${after.looks} of ${after.bodies})`);
  assert.deepEqual(errors, []);
});
