import assert from "node:assert/strict";
import type { Locator } from "playwright-core";
import { test } from "vitest";
import { cityLimit, driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { openWorldRow, waitForNewSimulation } from "../../../scripts/new-simulation-driver.ts";
import { serveDist } from "../../../scripts/static-site-driver.ts";
import { idleFor, installPacedClock } from "../../../scripts/time-driver.ts";

for (const device of ["desktop", "phone"] as const) {
  test(`Pompeii opens on ${device} when compilation finishes before the engine downloads`, {
    skip: !driver, timeout: cityLimit(90_000),
  }, async (t) => {
    const site = await serveDist();
    t.onTestFinished(() => site.close());
    const browser = await launchChrome();
    t.onTestFinished(() => browser.close());
    const phone = device === "phone";
    const page = await browser.newPage({
      viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      isMobile: phone, hasTouch: phone, reducedMotion: "reduce", serviceWorkers: "block",
    });
    const errors: string[] = [];
    await installPacedClock(page);
    page.on("pageerror", (error) => errors.push(error.message));
    const payload = /\/assets\/engine-payload-[^/]+\.js$/;
    let release!: () => void;
    const held = new Promise<void>((resolve) => { release = resolve; });
    await page.route(payload, async (route) => { await held; await route.continue(); });
    const press = (control: Locator): Promise<void> => phone ? control.tap() : control.click();
    try {
      await page.goto(site.origin + "?start=society", { waitUntil: "domcontentloaded" });
      await waitForNewSimulation(page);
      const panel = await openWorldRow(page, /^Pompeii/, phone);
      await Promise.all([page.waitForRequest(payload), press(panel.getByRole("button", { name: /^Start / }))]);
      // Layout and world have finished; keep the engine request pending past the two-second standby timer.
      // Crowded cities hold the session layer open until the first live frame renders, so the bar sits on session or simulation.
      await page.locator('.load-progress[data-layer="session"], .load-progress[data-layer="simulation"]').first().waitFor({ state: "attached" });
      await idleFor(page, 3000, { passing: "undrawn" });
      assert.deepEqual(errors, []);
    } finally { release(); }

    await page.locator(".live-dock[data-live-tick]").waitFor({ state: "attached" });
    const explore = page.getByRole("button", { name: "Explore by myself", exact: true }).filter({ visible: true }).first();
    if (phone) {
      await explore.waitFor();
      await page.locator(".orbit-pane > .gesture-hint").waitFor({ state: "hidden" });
      const offer = page.locator(".orbit-pane .city-story-card:visible");
      const box = await offer.boundingBox();
      assert.ok(box && box.height <= 60, "the tour choices fit one line");
      const onMap = await page.evaluate(({ x, y, height }) =>
        !!document.elementFromPoint(x + 2, y + height / 2)?.closest(".orbit-space"), box);
      assert.ok(onMap, "a drag on the empty edge reaches the map");
      assert.equal(await offer.getByRole("button", { name: "Help me add an agent or org", exact: true }).count(), 1);
    }
    await press(explore);
    if (phone) await page.locator(".orbit-pane > .gesture-hint").waitFor({ state: "visible" });
    const residents = /(\d+) agents? travelling\. (\d+) agents? in place/;
    const counts = await page.getByText(residents).first().textContent();
    const match = counts?.match(residents);
    assert.ok(match, "the live world reports its residents");
    assert.equal(Number(match[1]) + Number(match[2]), 98);
    assert.deepEqual(errors, []);
  });
}
