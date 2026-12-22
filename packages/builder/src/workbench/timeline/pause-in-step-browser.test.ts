// Pressing Pause right after the clock asked for a step: the dock stays busy until that step is in, so the tick it
// shows once it is at rest is the tick the run stands on. A slow page meets this by chance; here the page holds the
// moment after a step is sent until the press is waiting, which makes the order the same on every machine.
import assert from "node:assert/strict";
import { test } from "vitest";
import { emptyWorkspace, validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist } from "../../../scripts/static-site-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";

declare global {
  interface Window { holdSteps: boolean; heldAt: number | null; atRest: string[] }
}

test("Pause pressed while a step is under way keeps the dock busy until the step is in", { skip: !driver, timeout: 120_000 }, async (t) => {
  const browser = await launchChrome(), site = await serveDist();
  t.onTestFinished(async () => { await browser.close(); await site.close(); });
  const town = validateSociety(registryDocument("society/scene-covid-couple"));
  town.liveSession = { ...town.liveSession, speed: 60 };
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  await page.addInitScript(() => {
    window.holdSteps = false;
    window.heldAt = null;
    const send = Reflect.get(Worker.prototype, "postMessage") as (this: Worker, message: unknown, options?: StructuredSerializeOptions | Transferable[]) => void;
    Worker.prototype.postMessage = function (this: Worker, message: unknown, options?: StructuredSerializeOptions | Transferable[]) {
      send.call(this, message, options);
      if (!window.holdSteps || (message as { type?: unknown } | null)?.type !== "step") return;
      console.log("step held");
      const input = (navigator as Navigator & { scheduling: { isInputPending(): boolean } }).scheduling, end = performance.now() + 5_000;
      while (!input.isInputPending() && performance.now() < end);
      if (input.isInputPending()) { window.heldAt = Number(document.querySelector<HTMLElement>(".live-dock")?.dataset["liveTick"]); window.holdSteps = false; }
    };
  });
  await openWithWorkspace(page, `${site.origin}canvas/?project=${town.id}#world`, { ...emptyWorkspace(), active: town.id, societies: [town] });
  await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 90_000 });
  await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached" });
  const play = page.getByRole("button", { name: "Play live simulation" }).first();
  await play.click();
  await page.getByRole("button", { name: "Pause live simulation" }).first().hover();
  await page.mouse.down();
  const held = page.waitForEvent("console", (message) => message.text() === "step held");
  // Every tick the dock shows at rest after the press: paused and not busy.
  await page.evaluate(() => {
    const dock = document.querySelector<HTMLElement>(".live-dock"), seen: string[] = window.atRest = [];
    if (!dock) throw new Error("Missing .live-dock");
    new MutationObserver(() => {
      if (dock.getAttribute("aria-busy") === "true" || !dock.querySelector('[aria-label="Play live simulation"]')) return;
      const tick = dock.dataset["liveTick"] ?? "";
      if (seen.at(-1) !== tick) seen.push(tick);
    }).observe(dock, { subtree: true, childList: true, attributes: true });
    window.holdSteps = true;
  });
  await held;
  await page.mouse.up();
  await play.waitFor();
  const from = await page.evaluate(() => window.heldAt);
  assert.ok(from !== null, "the press came while a step was under way");
  await page.waitForFunction((tick) => Number(document.querySelector<HTMLElement>(".live-dock")?.dataset["liveTick"]) > tick, from);
  await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached" });
  assert.deepEqual(await page.evaluate(() => window.atRest), [String(from + 1)], "the dock is at rest only once the step from tick " + from + " is in");
});
