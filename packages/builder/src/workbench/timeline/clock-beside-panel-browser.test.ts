// Session activity's time picker stays usable while a Systems panel is open over the world (independent review of
// 67e59c06c: at 1440x900 the open TV broadcast panel covered every point of the picker). With the panel open, an
// unforced mouse click or a touch tap opens the picker, a recorded time replays, Back to live returns, keyboard focus
// comes back to the picker, and every panel control can still be reached. Both motion settings, desktop, tablet, phone.
import assert from "node:assert/strict";
import type { Browser, Locator, Page } from "playwright-core";
import { beforeAll, describe, test } from "vitest";
import { emptyWorkspace, validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";

const DEVICES = { desktop: [1440, 900, false], tablet: [834, 1194, true], phone: [390, 844, true] } as const;
const MOTION = ["reduce", "no-preference"] as const;

const dockTick = (page: Page): Promise<number> => page.evaluate(() => Number(document.querySelector<HTMLElement>(".live-dock")?.dataset["liveTick"]));
const press = (target: Locator, touch: boolean): Promise<void> => touch ? target.tap() : target.click();

// What a press at each of nine points over the element lands on: "picker", or the region or class covering it. The
// points stay inside the pill's rounded ends.
const reachable = (target: Locator): Promise<string[]> => target.evaluate((el) => {
  const r = el.getBoundingClientRect(), hits: string[] = [];
  for (const x of [.2, .5, .8]) for (const y of [.2, .5, .8]) {
    const over = document.elementFromPoint(r.left + x * r.width, r.top + y * r.height);
    hits.push(el.contains(over) ? "picker" : over?.closest("[aria-label]")?.getAttribute("aria-label") ?? over?.className.toString() ?? "nothing");
  }
  return hits;
});

describe.skipIf(!driver)("Session activity's time picker beside an open Systems panel", () => {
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

  for (const [device, [width, height, touch]] of Object.entries(DEVICES)) for (const motion of MOTION) {
    test(`${device}, ${motion} motion: pick a recorded time and return to live with the TV broadcast panel open`, { timeout: 240_000 }, async () => {
      const amsterdam = validateSociety(registryDocument("society/amsterdam"));
      const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: touch, isMobile: touch, reducedMotion: motion });
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      try {
        await openWithWorkspace(page, `${site.origin}canvas/?project=${amsterdam.id}#world`, { ...emptyWorkspace(), active: amsterdam.id, societies: [amsterdam] });
        await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 120_000 });
        // A few recorded minutes: play at 60x, then pause.
        const activity = page.getByRole("region", { name: "Session activity" });
        await press(page.getByRole("button", { name: "Show session activity" }), touch);
        await press(activity.getByRole("radiogroup", { name: "Playback speed" }).getByText("60×", { exact: true }), touch);
        const start = await dockTick(page);
        const play = page.getByRole("button", { name: "Play live simulation" });
        if (await play.count()) await press(play.first(), touch);
        await page.waitForFunction((n) => Number(document.querySelector<HTMLElement>(".live-dock")?.dataset["liveTick"]) >= n, start + 40, { timeout: 120_000 });
        await press(page.getByRole("button", { name: "Pause live simulation" }).first(), touch);
        // A tap returns before the page has handled it: the run stands still only once the dock offers Play again.
        await play.first().waitFor();
        await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached" });
        const live = await dockTick(page);
        await press(page.getByRole("button", { name: "Close session panel" }), touch);

        // The tall panel of the review: Measure, Systems, Interventions, TV broadcast.
        await press(page.getByRole("button", { name: "Measure", exact: true }), touch);
        await press(page.getByRole("button", { name: "Systems", exact: true }), touch);
        const panel = page.getByRole("region", { name: "Systems overview" });
        await press(panel.locator('[data-sys-card="interventions"]'), touch);
        await press(panel.locator('[data-sys-card="broadcast"]'), touch);
        await panel.getByText("TV broadcast").first().waitFor();
        await press(page.getByRole("button", { name: "Show session activity" }), touch);
        const chip = activity.locator(".activity-time-chip");
        await chip.waitFor();
        assert.deepEqual(await reachable(chip), Array(9).fill("picker"), `${device}: every point of the picker takes a press`);

        // The picker opens to an unforced press, and a recorded time replays.
        await press(chip, touch);
        const field = activity.getByLabel("Target time");
        await field.fill("02:33");
        await field.press("Enter");
        const banner = page.locator(".live-replay-banner");
        await banner.waitFor({ state: "visible", timeout: 30_000 });
        assert.ok(Number(await banner.getAttribute("data-replay-tick")) < live, `${device}: the replay shows a recorded tick`);

        // The panel stays whole: each of its controls, scrolled to, takes a press at its middle.
        await panel.waitFor();
        for (const control of await panel.locator("button, textarea, [role=tab]").all()) {
          if (!await control.isVisible()) continue;
          await control.scrollIntoViewIfNeeded();
          const [hit] = await control.evaluate((el) => {
            const r = el.getBoundingClientRect();
            return [el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))];
          });
          assert.ok(hit, `${device}: ${await control.getAttribute("aria-label") ?? await control.innerText()} takes a press`);
        }

        // Back to live returns to the run where it waited.
        await press(banner.getByRole("button", { name: "Back to live" }), touch);
        await banner.waitFor({ state: "detached" });
        await page.waitForFunction((n) => Number(document.querySelector<HTMLElement>(".orbit-pane")?.dataset["liveTick"]) === n, live, { timeout: 20_000 });

        // From the keyboard: the picker opens, and Escape hands focus back to it.
        await chip.focus();
        await page.keyboard.press("Enter");
        await field.waitFor();
        await page.keyboard.press("Escape");
        await field.waitFor({ state: "detached" });
        assert.ok(await chip.evaluate((el) => document.activeElement === el), `${device}: focus returns to the picker`);
        assert.deepEqual(errors, []);
      } finally {
        await page.close();
      }
    });
  }
});
