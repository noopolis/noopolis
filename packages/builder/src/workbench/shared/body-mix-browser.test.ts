// Guards that a world's body mix really applies in the browser: a robots-only Amsterdam paused at the morning rush,
// seen from a street camera, redraws its walkers in their looks after the Simulation tab's "Apply mix" is clicked.
// NOOPOLIS_SHOTS=<dir> also saves the street before and after the click. Nightly (browser tier) only.
import assert from "node:assert/strict";
import path from "node:path";
import type { Page } from "playwright-core";
import { test } from "vitest";
import { emptyWorkspace, projectPopulation, resolvePopulationGroups } from "@noopolis/model";
import { populations } from "../../worlds/contract/index.ts";
import { amsterdamSociety } from "../../simulation/cities/index.ts";
import { cityLimit, driver, launchChrome, softwareGl } from "../../../scripts/chrome-driver.ts";
import { jumpToRushTime, painted } from "../../../scripts/time-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";

const shots = process.env["NOOPOLIS_SHOTS"];

// The train timetable changes which streets carry the rush. Frame the busiest block
// from the recorded walks before measuring either set of rendered bodies.
interface RushWalk { path: number[]; members: string[] }
declare global {
  interface Window { __mixRush?: { tick: number; walks: RushWalk[] } }
}

async function observeWalks(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const Native = window.Worker;
    window.Worker = class extends Native {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        if (options?.name === "Noopolis world") this.addEventListener("message", ({ data }: MessageEvent) => {
          if (data?.type === "frame" && data.frame?.crowd?.detail)
            window.__mixRush = { tick: data.frame.tick, walks: data.frame.crowd.detail.walks };
        });
      }
    };
  });
}

async function frameRush(page: Page, viewKey: string): Promise<void> {
  await page.waitForFunction(() => window.__mixRush?.tick ===
    Number(document.querySelector<HTMLElement>(".orbit-pane")?.dataset["liveTick"]));
  await page.evaluate(key => {
    const blocks = new Map<string, { x: number; z: number; people: number }>();
    for (const { path, members } of window.__mixRush!.walks) {
      const [x, z] = path;
      if (x === undefined || z === undefined) continue;
      const id = Math.round(x / 25) + "," + Math.round(z / 25);
      const block = blocks.get(id) ?? { x: 0, z: 0, people: 0 };
      block.x += x * members.length;
      block.z += z * members.length;
      block.people += members.length;
      blocks.set(id, block);
    }
    const busiest = [...blocks.values()].sort((a, b) => b.people - a.people)[0];
    if (!busiest?.people) throw Error("No recorded rush-hour walkers");
    const cityAnchor = [busiest.x / busiest.people, 0, busiest.z / busiest.people];
    const pose = { cityAnchor, zoom: 32, orbitPan: { x: 0, y: 0 } };
    sessionStorage.setItem(key, JSON.stringify({ ...JSON.parse(sessionStorage.getItem(key)!), ...pose }));
    window.dispatchEvent(new CustomEvent("noopolis:camera-pose", { detail: pose }));
  }, viewKey);
}

async function drawn(page: Page): Promise<{ bodies: number; looks: number }> {
  const pane = page.locator(".orbit-pane");
  return { bodies: Number(await pane.getAttribute("data-drawn-walker-robots")), looks: Number(await pane.getAttribute("data-drawn-body-looks")) };
}

test("Apply mix redraws a robots-only world's walkers in their body looks", { skip: !driver, timeout: cityLimit(300_000) }, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const project = amsterdamSociety();
  assert.equal(project.bodyLooks, undefined, "Amsterdam starts as a robots-only world");
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await observeWalks(page);
  const viewKey = "noopolis.view.v2." + project.id;
  // Zoom 32 clears CROWD_NEAR_FULL_PX (full 3D bodies, zero far dots) while keeping >50 rush-hour walkers in view.
  const view = { view: "3d", cityVersion: 2, canvasLayout: 2, focus: project.id, selected: project.id,
    orbitPan: { x: 0, y: 0 }, cityTourSeen: true, hideDistrictTitles: true, yaw: .6, tilt: .42, zoom: 32 };
  await page.addInitScript(({ key, value }) => { if (!sessionStorage.getItem(key)) sessionStorage.setItem(key, value); }, { key: viewKey, value: JSON.stringify(view) });
  // The detailed look dresses walkers by itself; this test counts the looks the mix brings.
  const quality = (softwareGl ? "" : "&quality=high") + "&look=current";
  const url = new URL(`../../../dist/offline.html?page=canvas&project=${project.id}${quality}#world`, import.meta.url);
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });
  // The opening preview can hand over after a seek. Pause and seek the complete population.
  const settings = projectPopulation(project, populations.preset);
  assert.ok(settings);
  const crowd = resolvePopulationGroups(settings).reduce((sum, group) => sum + group.count, 0);
  await page.locator(`.orbit-pane[data-world-layer="meshes"][data-live-tick][data-crowd-total="${crowd}"]`).waitFor({ timeout: 120_000 });
  await jumpToRushTime(page, "08:10");
  await page.getByRole("button", { name: "Close session panel" }).click();
  await frameRush(page, viewKey);
  await page.locator('.orbit-pane[data-map-tiles-pending="0"]').waitFor({ timeout: 120_000 });
  await page.waitForFunction(() => Number(document.querySelector<HTMLElement>(".orbit-pane")?.dataset["drawnWalkerRobots"]) > 50, undefined, { timeout: 60_000 });
  await painted(page);
  const before = await drawn(page);
  assert.equal(before.looks, 0, "a robots-only world draws no body looks");
  if (shots) await page.screenshot({ path: path.join(shots, "apply-mix-before.png") });

  // Project settings open the world's Simulation tab, where the robot row becomes people and a second row
  // adds dogs at a fifth of the people.
  await page.locator(".v33-project-trigger").click();
  await page.getByRole("menuitem", { name: /^Project settings/ }).click();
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
