// Verifies the V33 Measure instruments: Queue and Visits read real live frames (never invented), the library lists
// what can and cannot be measured, settings save, the old Measure entries stay reachable, and WCAG 2.2 AA holds.
import assert from "node:assert/strict";
import { beforeAll, describe, test } from "vitest";
import type { Browser } from "playwright-core";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { axeViolations, openScene } from "./v33-browser-test-support.ts";

const shotDir = process.env["NOOPOLIS_INSTRUMENT_SHOTS"];
const shot = async (page: import("playwright-core").Page, name: string): Promise<void> => {
  if (shotDir) await page.screenshot({ path: `${shotDir}/${name}.png` });
};

describe.skipIf(!driver)("V33 Measure instruments", () => {
  let browser: Browser;
  let site: StaticSite;

  beforeAll(async () => {
    browser = await launchChrome();
    site = await serveDist();
    return async () => {
      await browser.close();
      await site.close();
    };
  });

  test("Queue and Visits read the live world, the library and settings work", { timeout: 300_000 }, async () => {
    const amsterdam = validateSociety(registryDocument("society/amsterdam"));
    const { page, errors } = await openScene(browser, site.origin, amsterdam);
    try {
      await page.evaluate(() => {
        const w = window as Window & { __placeIds?: Set<string> };
        w.__placeIds = new Set();
        window.addEventListener("noopolis-live-frame", (event) => {
          if (!(event instanceof CustomEvent)) return;
          for (const agent of event.detail.agents) if (agent.place) w.__placeIds?.add(agent.place);
        });
      });
      const dock = page.locator(".v33-tool-dock-measure");
      await page.locator('[data-v33-tool="measure"]').click();
      await dock.waitFor({ state: "visible" });
      // Before the world plays nothing has been counted: no readings yet, or a measured zero, never a made-up number.
      await dock.locator('[data-instrument="queue"]').waitFor();
      assert.match(await dock.locator('[data-instrument="queue"]').innerText(), /No readings yet|\b0\s*waiting/);
      assert.match(await dock.locator('[data-instrument="visits"]').innerText(), /No readings yet|\b0\s*visits/);
      for (const label of ["Live trends", "Timeline tracks", "Events console", "Session activity"])
        if (label !== "Live trends") await dock.getByText(label, { exact: true }).waitFor();
      await page.keyboard.press("Escape");

      await page.getByRole("button", { name: "Show session activity" }).click();
      await page.getByRole("region", { name: "Session activity" }).getByRole("radiogroup", { name: "Playback speed" }).getByRole("radio", { name: /^60×/ }).click();
      await page.getByRole("button", { name: "Close session panel" }).click();
      await page.getByRole("button", { name: "Play live simulation" }).click();
      await page.waitForFunction((n) => Number(document.querySelector<HTMLElement>(".live-dock")?.dataset["liveTick"]) >= n, Number(process.env["NOOPOLIS_INSTRUMENT_TICK"] ?? 40), { timeout: 280_000, polling: 100 });
      await page.getByRole("button", { name: "Pause live simulation" }).click();
      const placeIds = await page.evaluate(() => [...((window as Window & { __placeIds?: Set<string> }).__placeIds ?? [])]);
      const teams = new Set(amsterdam.teams.map((team) => team.id));
      assert.ok(placeIds.length > 0, "live frames name places");
      assert.ok(placeIds.some((id) => teams.has(id)), "live place ids are the design's place ids: " + placeIds.slice(0, 5).join(","));

      await page.locator('[data-v33-tool="measure"]').click();
      await dock.waitFor({ state: "visible" });
      if (shotDir) await (await import("node:fs/promises")).writeFile(`${shotDir}/readings.txt`, await dock.innerText());
      const queueText = await dock.locator('[data-instrument="queue"]').innerText();
      const visitsText = await dock.locator('[data-instrument="visits"]').innerText();
      assert.match(queueText, /\d+\s*waiting/, queueText);
      assert.match(visitsText, /\d+\s*visits?/, visitsText);
      await shot(page, "measure");
      assert.equal(await dock.locator("svg.v33-spark path").count() > 0, true, "a measured line is drawn");
      assert.deepEqual(await axeViolations(page, ".v33-tool-dock-measure"), []);

      // Library: installed ones say so, the rest are listed as unavailable rather than faked.
      await dock.locator('[data-measure="add"]').click();
      await dock.getByText("Instrument library").waitFor();
      await shot(page, "library");
      assert.equal(await dock.locator('.v33-meas-tile[data-installed="true"]').count(), 2);
      assert.ok(await dock.locator('.v33-meas-tile.is-unavailable[aria-disabled="true"]').count() >= 6);
      assert.deepEqual(await axeViolations(page, ".v33-tool-dock-measure"), []);

      // Settings: sampling is chosen, saved and kept for the project.
      await dock.getByRole("button", { name: "Back to Measure" }).click();
      await dock.locator('[data-instrument="queue"]').click();
      await dock.getByText("Instrument settings").waitFor();
      await dock.getByRole("button", { name: /^Every tick · 60$/ }).click();
      await shot(page, "settings");
      await dock.locator('[data-measure="save"]').click();
      await dock.locator('[data-instrument="queue"]').getByText("Every tick", { exact: true }).waitFor();
      const saved = await page.evaluate((id) => localStorage.getItem(`noopolis:instruments:${id}`), amsterdam.id);
      assert.match(saved ?? "", /"queue":1/);
      // The Systems Instruments entry reaches the library through the open-measure event, from a closed dock too.
      await page.keyboard.press("Escape");
      await dock.waitFor({ state: "detached" });
      await page.evaluate(() => window.dispatchEvent(new CustomEvent("noopolis:open-measure", { detail: { view: "library" } })));
      await dock.getByText("Instrument library").waitFor();
      assert.deepEqual(errors, []);
    } finally {
      await page.close();
    }
  });
});
