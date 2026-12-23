// What if with the change in arm A, counting passers-by first (Design-Board v33 whatifarms, whatifmeasure), on the
// café's real records: the setup saved as a named draft reopens after a reload with arm A and Passers-by, Cancel mid-run
// shows nothing and changes nothing, and the same draft run twice gives the same result. Everyone near the café's door
// goes in or comes out, so it counts no passers-by: a measured zero, never "not measured".
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { beforeAll, describe, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { axeViolations, openScene } from "../world-pane/v33-browser-test-support.ts";
import { fastest, liveTick, openWhatIf, playPast, savedState, shoot as shootAt, step } from "./place-branch-test-support.ts";

const shots = process.env["NOOPOLIS_WHATIF_SHOTS"];
const shoot = (page: Page, name: string, facts: Record<string, unknown>): Promise<void> => shootAt(shots, axeViolations, page, name, facts);
const pressed = (page: Page, scope: string, name: string): Promise<string | null> =>
  page.locator("#inspector " + scope).getByRole("button", { name, exact: true }).getAttribute("aria-pressed");

describe.skipIf(!driver)("V33 What if in arm A", () => {
  let browser: Browser;
  let site: StaticSite;
  beforeAll(async () => {
    browser = await launchChrome();
    site = await serveDist();
    if (shots) await mkdir(shots, { recursive: true });
    return async () => {
      await browser.close();
      await site.close();
    };
  });

  test("an arm A draft counting passers-by reopens after a reload; Cancel shows nothing; a rerun repeats the result", { timeout: 600_000 }, async () => {
    const { page, errors } = await openScene(browser, site.origin, validateSociety(registryDocument("society/scene-brewed-awakening")));
    const facts: Record<string, unknown> = {};
    const sheet = page.locator("#inspector");
    try {
      await fastest(page);
      await playPast(page, 60);
      await openWhatIf(page);
      await step(page, "arms");
      await sheet.locator('[data-v33-branch="changed-arm"]').getByRole("button", { name: "Arm A" }).click();
      facts["change"] = await sheet.locator('[data-v33-branch="change"]').innerText();
      await step(page, "measure");
      await sheet.locator('[data-v33-branch-measure="passers"]').click();
      await sheet.locator('[data-v33-branch="primary"]').getByRole("button", { name: "Passers-by" }).click();
      await sheet.locator('[data-v33-branch="variant-name"]').fill("Arm A passers");
      await sheet.locator('[data-v33-branch="variant-save"]').click();
      await sheet.locator('[data-v33-branch-variant="Arm A passers"]').waitFor();

      // The draft reopens after a reload with the change in arm A and Passers-by counted first.
      await page.reload();
      await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 90_000 });
      await fastest(page);
      await playPast(page, 60);
      await openWhatIf(page);
      await step(page, "measure");
      await sheet.locator('[data-v33-branch-variant="Arm A passers"] button').first().click();
      assert.equal(await sheet.locator('[data-v33-branch-measure="passers"]').getAttribute("aria-pressed"), "true", "Passers-by came back");
      assert.equal(await pressed(page, '[data-v33-branch="primary"]', "Passers-by"), "true", "counted first");
      await step(page, "arms");
      assert.equal(await pressed(page, '[data-v33-branch="changed-arm"]', "Arm A"), "true", "the change still goes to arm A");
      await shoot(page, "arm-a-reopened", facts);
      await step(page, "measure");

      const kept = await savedState(page), now = await liveTick(page);
      const cancelled = page.evaluate(() => new Promise<void>((resolve, reject) => {
        const root = document.querySelector("#inspector");
        if (!root) { reject(new Error("Missing #inspector")); return; }
        const tryCancel = (): boolean => {
          const progress = root.querySelector<HTMLProgressElement>('[data-v33-branch="running"] progress');
          const button = root.querySelector<HTMLButtonElement>('[data-v33-branch="cancel"]');
          if (!progress || !button || progress.value <= 0) return false;
          button.click();
          return true;
        };
        const observer = new MutationObserver(() => { if (tryCancel()) { observer.disconnect(); resolve(); } });
        observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["value"] });
      }));
      await sheet.locator('[data-v33-branch="start"]').click();
      await cancelled;
      await sheet.locator('[data-v33-branch="refused"]').waitFor();
      assert.equal(await sheet.locator('[data-v33-branch="refused"]').innerText(), "Cancelled");
      assert.equal(await sheet.locator('[data-v33-branch="headline"]').count(), 0, "a cancelled run shows nothing");
      assert.equal(await savedState(page), kept, "a cancelled run changes nothing kept");

      const run = async (): Promise<{ headline: string; primary: string; tabs: string; coverage: string }> => {
        await sheet.locator('[data-v33-branch="start"]').click();
        await sheet.locator('[data-v33-branch="headline"], [data-v33-branch="refused"]').first().waitFor({ timeout: 480_000 });
        assert.equal(await sheet.locator('[data-v33-branch="refused"]').count(), 0, "the arm A branch runs: " + await sheet.locator('[data-v33-branch="refused"]').allInnerTexts());
        const read = (key: string): Promise<string> => sheet.locator(`[data-v33-branch="${key}"]`).innerText();
        return { headline: await read("headline"), primary: await read("primary"), tabs: await sheet.getByRole("tablist", { name: "Arms" }).innerText(), coverage: await read("coverage") };
      };
      const first = await run();
      facts["first"] = first;
      assert.match(first.primary, /^Passers-by · \d\d:\d\d to \d\d:\d\d\nA: 0 passers-by\nB: 0 passers-by$/, "a measured zero at the café");
      assert.match(first.headline, /^3 on shift instead of 2, 1 more entry at Brewed Awakening/, "the headline reads arm A, which has the change, against B");
      assert.match(first.tabs, /^Both\nA · (?!As it is).+\nB · As it is$/, "arm A carries the change");
      await shoot(page, "arm-a-result", facts);
      assert.deepEqual(await axeViolations(page, "#inspector"), [], "What if result AA");
      await sheet.getByRole("button", { name: "Change the setup" }).click();
      const second = await run();
      facts["second"] = second;
      assert.deepEqual(second, first, "the same draft from the same moment gives the same result");
      assert.equal(await savedState(page), kept, "branching changes nothing the live run keeps");
      assert.equal(await liveTick(page), now);
      assert.deepEqual(errors, [], "zero console and page errors");
    } finally {
      if (shots) await writeFile(`${shots}/arm-a-facts.json`, JSON.stringify({ ...facts, errors }, null, 2));
      await page.close();
    }
  });
});
