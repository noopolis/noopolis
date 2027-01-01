// Guards that Amsterdam draws visible walkers at overview zoom (100%) by 08:30 and exposes the
// non-agent crowd counter both in the city panel and as `.orbit-pane` data attributes.
import assert from "node:assert/strict";
import { test } from "vitest";
import { emptyWorkspace, projectPopulation, resolvePopulationGroups } from "@noopolis/model";
import { amsterdamSociety } from "../../../../simulation/cities/index.ts";
import { populations } from "../../../core/index.ts";
import { driver, launchChrome, softwareGl } from "../../../../../scripts/chrome-driver.ts";
import { painted } from "../../../../../scripts/time-driver.ts";
import { showWorldHud } from "../../../../../scripts/world-toolbox-driver.ts";
import { openWithWorkspace } from "../../../../../scripts/workspace-driver.ts";

test("Amsterdam shows the crowd counter and draws walkers at overview zoom at 08:30", {
  skip: !driver,
  timeout: 300_000,
}, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const project = amsterdamSociety();
  const settings = projectPopulation(project, populations.preset);
  assert.ok(settings);
  // The counter shows the whole statistical crowd the preset declares.
  const crowd = resolvePopulationGroups(settings).reduce((sum, group) => sum + group.count, 0);
  const shown = crowd.toLocaleString("en-US") + " in the crowd";
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  const url = new URL("../../../../../dist/offline.html?page=canvas&project=" + project.id + (softwareGl ? "" : "&quality=high") + "#world", import.meta.url);
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });

  const pane = page.locator(".orbit-pane[data-live-tick]");
  await pane.waitFor();
  await page.locator('.live-dock[aria-busy="false"]').waitFor();
  await painted(page);

  // V33 hides .world-hud at rest until Measure > Live trends opens it.
  await showWorldHud(page);
  // Crowd counter is visible in the city panel and exposed on `.orbit-pane` right from tick 0.
  const counter = page.locator("[data-crowd-counter]");
  await counter.waitFor({ state: "visible" });
  async function checkCounter() {
    const snapshot = await counter.evaluate(el => {
      const data = document.querySelector<HTMLElement>(".orbit-pane[data-live-tick]")!.dataset;
      return { total: Number(data["crowdTotal"]), moving: Number(data["crowdMoving"]), riding: Number(data["crowdRiding"]),
        groups: Number(data["crowdGroups"] ?? 0), driving: Number(data["crowdDriving"] ?? 0), parts: (el.textContent ?? "").split(" · ") };
    });
    assert.equal(snapshot.total, crowd);
    const parts = [shown];
    if (snapshot.moving) parts.push(snapshot.moving.toLocaleString("en-US") + " on the move");
    if (snapshot.riding) parts.push(snapshot.riding.toLocaleString("en-US") + " riding");
    if (snapshot.groups) parts.push(snapshot.groups.toLocaleString("en-US") + (snapshot.groups === 1 ? " group" : " groups"));
    if (snapshot.driving) parts.push(snapshot.driving.toLocaleString("en-US") + " driving");
    assert.deepEqual(snapshot.parts, parts);
    return snapshot;
  }
  await checkCounter();

  // Pause playback, then jump to 08:30 through the Session activity sidebar.
  const pauseDock = page.getByRole("button", { name: "Pause live simulation" });
  if (await pauseDock.count()) await pauseDock.click();
  await page.getByRole("button", { name: "Show session activity" }).click();
  await page.getByRole("button", { name: /^Jump to time/ }).click();
  await page.getByLabel("Target time").fill("08:30");
  await page.getByRole("button", { name: "Jump", exact: true }).click();
  await page.waitForFunction(() => {
    const dock = document.querySelector<HTMLElement>(".live-dock");
    const time = dock?.querySelector(".live-time")?.textContent ?? "";
    return dock?.getAttribute("aria-busy") === "false" && /08:30/.test(time);
  }, undefined, { timeout: 260_000 });
  await page.getByRole("button", { name: "Close session panel" }).click();
  await painted(page);

  const zoom = await page.locator("[data-zoom]").getAttribute("data-zoom-level");
  assert.equal(zoom, "100", `expected the overview zoom (got ${zoom}%)`);

  const { moving: crowdMoving, riding: crowdRiding, groups: crowdGroups } = await checkCounter();
  const drawnWalkers = Number(await pane.getAttribute("data-drawn-walkers"));
  const drawnDots = Number(await pane.getAttribute("data-drawn-walker-dots"));
  const drawnRobots = Number(await pane.getAttribute("data-drawn-walker-robots"));

  assert.ok(crowdMoving > 100, `expected >100 crowd moving at 08:30 (got ${crowdMoving})`);
  assert.ok(crowdRiding >= 0);
  assert.ok(crowdGroups > 0, `expected >0 active groups at 08:30 (got ${crowdGroups})`);
  assert.ok(drawnWalkers > 100, `expected >100 drawn walkers at overview zoom (got ${drawnWalkers})`);
  assert.equal(drawnDots, drawnWalkers, "overview zoom draws all walkers as far dots");
  assert.equal(drawnRobots, 0, "overview zoom draws zero 3D robot meshes");
  assert.deepEqual(errors, []);
});
