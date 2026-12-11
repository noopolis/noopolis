// Guards that Amsterdam draws visible walkers at overview zoom (100%) by 08:30 and exposes the
// non-agent crowd counter both in the city panel and as `.orbit-pane` data attributes.
import assert from "node:assert/strict";
import { test } from "vitest";
import { emptyWorkspace, projectPopulation, resolvePopulationGroups } from "@noopolis/model";
import { amsterdamSociety } from "../../../../simulation/cities/index.ts";
import { populations } from "../../../core/index.ts";
import { driver, launchChrome } from "../../../../../scripts/chrome-driver.ts";
import { painted } from "../../../../../scripts/time-driver.ts";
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
  const shown = "Crowd " + crowd.toLocaleString("en-US");
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  const url = new URL("../../../../../dist/offline.html?page=canvas&project=" + project.id + "&quality=high#world", import.meta.url);
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });

  const pane = page.locator(".orbit-pane[data-live-tick]");
  await pane.waitFor();
  await page.locator('.live-dock[aria-busy="false"]').waitFor();
  await painted(page);

  // Crowd counter is visible in the city panel and exposed on `.orbit-pane` right from tick 0.
  const counter = page.locator("[data-crowd-counter]");
  await counter.waitFor({ state: "visible" });
  assert.equal(await pane.getAttribute("data-crowd-total"), String(crowd));
  assert.match(String(await counter.textContent()), new RegExp(shown + " · \\d+ on the move · \\d+ riding"));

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
    return dock?.getAttribute("aria-busy") === "false" && /08:3\d/.test(time);
  }, undefined, { timeout: 260_000 });
  await page.getByRole("button", { name: "Close session panel" }).click();
  await painted(page);

  const zoom = await page.locator("[data-zoom]").getAttribute("data-zoom-level");
  assert.equal(zoom, "100", `expected the overview zoom (got ${zoom}%)`);

  const crowdTotal = Number(await pane.getAttribute("data-crowd-total"));
  const crowdMoving = Number(await pane.getAttribute("data-crowd-moving"));
  const crowdRiding = Number(await pane.getAttribute("data-crowd-riding"));
  const crowdGroups = Number(await pane.getAttribute("data-crowd-groups"));
  const drawnWalkers = Number(await pane.getAttribute("data-drawn-walkers"));
  const drawnDots = Number(await pane.getAttribute("data-drawn-walker-dots"));
  const drawnRobots = Number(await pane.getAttribute("data-drawn-walker-robots"));

  assert.equal(crowdTotal, crowd);
  assert.ok(crowdMoving > 100, `expected >100 crowd moving at 08:30 (got ${crowdMoving})`);
  assert.ok(crowdRiding >= 0);
  assert.ok(crowdGroups > 0, `expected >0 active groups at 08:30 (got ${crowdGroups})`);
  assert.match(String(await counter.textContent()), new RegExp(shown + " · [\\d,]+ on the move · [\\d,]+ riding · [\\d,]+ groups?"));
  assert.ok(drawnWalkers > 100, `expected >100 drawn walkers at overview zoom (got ${drawnWalkers})`);
  assert.equal(drawnDots, drawnWalkers, "overview zoom draws all walkers as far dots");
  assert.equal(drawnRobots, 0, "overview zoom draws zero 3D robot meshes");
  assert.deepEqual(errors, []);
});
