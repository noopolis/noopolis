import assert from "node:assert/strict";
import { test } from "vitest";
import type { Page } from "playwright-core";
import { emptyWorkspace, validateSociety, type Society } from "@noopolis/model";
import { parisSociety, tokyoSociety } from "../../../../simulation/catalog/index.ts";
import { driver, launchChrome as launch } from "../../../../../scripts/chrome-driver.ts";
import { openPlaceFinder } from "../../../../../scripts/place-finder-driver.ts";
import { painted } from "../../../../../scripts/time-driver.ts";
import { openWithWorkspace } from "../../../../../scripts/workspace-driver.ts";

const options = { skip: !driver, timeout: 90000 };

async function openCity(page: Page, society: Society): Promise<void> {
  // The background crowd (hundreds of thousands of commuters) takes longer to start than a wait allows and is not
  // what these tests cover: the named residents, their homes and floors stay.
  delete society.population;
  const url = new URL("../../../../../dist/offline.html?page=canvas&project=" + society.id + "#world", import.meta.url);
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: society.id, societies: [society] });
  await page.locator('.orbit-pane[data-world-layer="meshes"]').waitFor();
  await page.locator('.live-dock[data-live-tick="0"][aria-busy="false"]').waitFor();
}

// Samples an RGBA patch around a screen point from the WebGL canvas via a screenshot PNG buffer comparison.
async function patchBytes(page: Page, x: number, y: number, size = 96): Promise<Buffer> {
  return page.screenshot({
    clip: { x: Math.max(0, Math.round(x - size / 2)), y: Math.max(0, Math.round(y - size / 2)), width: size, height: size },
  });
}

test("focusing an indoor upper-floor agent in Tokyo opens their floor, reveals the agent, and restores on unfocus",
  options, async (t) => {
    const browser = await launch();
    t.onTestFinished(() => browser.close());
    const society = validateSociety(tokyoSociety());
    const page = await browser.newPage({ viewport: { width: 1360, height: 860 }, reducedMotion: "reduce", offline: true });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    t.onTestFinished(() => assert.deepEqual(errors, []));

    await openCity(page, society);
    const pane = page.locator(".orbit-pane");

    await page.getByRole("button", { name: "Show session activity" }).click();
    await page.getByRole("tab", { name: /People/ }).click();
    await page.getByRole("button", { name: "Inspect Akira Tanaka", exact: true }).click();

    await page.locator('.orbit-pane[data-following="akira-tanaka"][data-cutaway="home-tanaka"][data-cut-depth="1"]').waitFor();
    await painted(page);

    // Akira Tanaka is on floor index 1 (Floor 2 of a 9-storey Tokyo building): upper floors 3-9 are hidden.
    assert.equal(await pane.getAttribute("data-floor-position"), "1");
    const floorSelect = pane.locator(".floor-stepper select");
    await floorSelect.waitFor({ state: "visible" });
    assert.equal(await floorSelect.inputValue(), "1");
    assert.equal(await floorSelect.locator("option").count(), 9);

    // The agent's indoor label sits over the open cutaway floor and is visible on screen.
    const agentMarker = pane.getByRole("button", { name: "Inspect Akira Tanaka", exact: true });
    await agentMarker.waitFor({ state: "visible" });
    const markerBox = await agentMarker.boundingBox();
    assert.ok(markerBox, "focused indoor agent has a visible on-screen marker");

    const insidePatch = await patchBytes(page, markerBox.x + markerBox.width / 2, markerBox.y + markerBox.height + 16);

    // Unfocusing restores the full building exterior and clears the cutaway.
    await pane.getByRole("button", { name: "Stop following Akira Tanaka", exact: true }).click();
    await page.locator('.orbit-pane[data-cutaway=""][data-cut-depth="0"]').waitFor();
    await painted(page);
    assert.equal(await pane.getAttribute("data-following"), null);
    assert.equal(await agentMarker.isVisible(), false, "indoor agent is hidden again once the building closes");

    const closedPatch = await patchBytes(page, markerBox.x + markerBox.width / 2, markerBox.y + markerBox.height + 16);
    assert.notEqual(
      insidePatch.compare(closedPatch),
      0,
      "pixels at the agent location change when the building and foreground tower open vs close",
    );
  });

test("focusing an indoor upper-floor agent in Paris opens their floor, reveals the agent, and restores on unfocus",
  options, async (t) => {
    const browser = await launch();
    t.onTestFinished(() => browser.close());
    const society = validateSociety(parisSociety());
    const page = await browser.newPage({ viewport: { width: 1360, height: 860 }, reducedMotion: "reduce", offline: true });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    t.onTestFinished(() => assert.deepEqual(errors, []));

    await openCity(page, society);
    const pane = page.locator(".orbit-pane");

    await page.getByRole("button", { name: "Show session activity" }).click();
    await page.getByRole("tab", { name: /People/ }).click();
    await page.getByRole("button", { name: "Inspect Minh Nguyen", exact: true }).click();

    await page.locator('.orbit-pane[data-following="minh-nguyen"][data-cutaway="home-nguyen"][data-cut-depth="1"]').waitFor();
    await painted(page);

    // Minh Nguyen is on floor index 3 (Floor 4 of a 5-storey Parisian block): floor 5 is hidden.
    assert.equal(await pane.getAttribute("data-floor-position"), "3");
    const floorSelect = pane.locator(".floor-stepper select");
    await floorSelect.waitFor({ state: "visible" });
    assert.equal(await floorSelect.inputValue(), "3");
    assert.equal(await floorSelect.locator("option").count(), 5);

    const agentMarker = pane.getByRole("button", { name: "Inspect Minh Nguyen", exact: true });
    await agentMarker.waitFor({ state: "visible" });
    const markerBox = await agentMarker.boundingBox();
    assert.ok(markerBox);

    const insidePatch = await patchBytes(page, markerBox.x + markerBox.width / 2, markerBox.y + markerBox.height + 16);

    await pane.getByRole("button", { name: "Stop following Minh Nguyen", exact: true }).click();
    await page.locator('.orbit-pane[data-cutaway=""][data-cut-depth="0"]').waitFor();
    await painted(page);
    assert.equal(await pane.getAttribute("data-following"), null);

    const closedPatch = await patchBytes(page, markerBox.x + markerBox.width / 2, markerBox.y + markerBox.height + 16);
    assert.notEqual(insidePatch.compare(closedPatch), 0, "Paris building exterior restores cleanly after unfocus");
  });

test("closing the agent sidebar returns to the timeline in the same tab, scroll and time state so another agent can be clicked immediately",
  options, async (t) => {
    const browser = await launch();
    t.onTestFinished(() => browser.close());
    const society = validateSociety(tokyoSociety());
    const page = await browser.newPage({ viewport: { width: 1360, height: 860 }, reducedMotion: "reduce", offline: true });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    t.onTestFinished(() => assert.deepEqual(errors, []));

    await openCity(page, society);
    const pane = page.locator(".orbit-pane");

    // Open timeline sidebar, switch to People tab, edit the jump-time input, and scroll down.
    await page.getByRole("button", { name: "Show session activity" }).click();
    const timeline = page.getByRole("region", { name: "Session activity" });
    await timeline.waitFor({ state: "visible" });
    await timeline.getByRole("tab", { name: /People/ }).click();
    assert.equal(await timeline.getAttribute("data-tab"), "people");

    const timeInput = timeline.locator(".activity-time-input");
    await timeInput.fill("14:15");
    const scrollBox = timeline.locator(".activity-scroll");
    const akira = timeline.getByRole("button", { name: "Inspect Akira Tanaka", exact: true });
    // Scroll the list until Akira's row sits just below its top, as a person would before clicking it; a click on a
    // row out of view would scroll the list itself.
    const targetScroll = await akira.evaluate((row) => {
      const list = row.closest(".activity-scroll");
      if (!list) throw new Error("No activity list");
      list.scrollTop += row.getBoundingClientRect().top - list.getBoundingClientRect().top - 120;
      return list.scrollTop;
    });
    assert.ok(targetScroll >= 100, "scrolled the timeline list before clicking an agent (" + targetScroll + ")");

    // Click first agent: opens agent Inspector sidebar and follows them indoors.
    await akira.click();
    await page.locator('#inspector[data-entity="akira-tanaka"]').waitFor();
    await page.locator('.orbit-pane[data-following="akira-tanaka"][data-cutaway="home-tanaka"]').waitFor();
    assert.equal(await timeline.isVisible(), false);

    // Close the agent sidebar: timeline immediately returns in the exact same tab, scroll and time input state.
    await page.getByRole("button", { name: "Close inspector", exact: true }).click();
    await timeline.waitFor({ state: "visible" });
    assert.equal(await timeline.getAttribute("data-tab"), "people");
    assert.equal(await timeInput.inputValue(), "14:15");
    const restoredScroll = await scrollBox.evaluate((el) => el.scrollTop);
    assert.equal(restoredScroll, targetScroll, "timeline scroll position is preserved after closing inspector");

    // Immediately click a second agent from the restored timeline without reopening anything.
    await timeline.getByRole("button", { name: "Inspect Kazuo Ito", exact: true }).click();
    await page.locator('#inspector[data-entity="kazuo-ito"]').waitFor();
    await page.locator('.orbit-pane[data-following="kazuo-ito"][data-cutaway="home-ito"][data-cut-depth="1"]').waitFor();
    assert.equal(await pane.getAttribute("data-floor-position"), "2");

    // Closing the second agent sidebar returns to the timeline again.
    await page.getByRole("button", { name: "Close inspector", exact: true }).click();
    await timeline.waitFor({ state: "visible" });
    assert.equal(await timeline.getAttribute("data-tab"), "people");
    assert.equal(await timeInput.inputValue(), "14:15");

    // Explicitly closing the timeline, then opening an agent from Place Finder, must not reopen the timeline on close.
    await page.getByRole("button", { name: "Close session panel", exact: true }).click();
    assert.equal(await timeline.isVisible(), false);
    const finder = await openPlaceFinder(pane);
    await finder.getByRole("combobox").fill("Akira Tanaka");
    await finder.getByRole("option", { name: /Akira Tanaka/ }).first().click();
    await page.locator('#inspector[data-entity="akira-tanaka"]').waitFor();
    await page.getByRole("button", { name: "Close inspector", exact: true }).click();
    assert.equal(await page.locator("#inspector").count(), 0);
    assert.equal(await timeline.isVisible(), false);
  });
