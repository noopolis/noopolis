// Matched screenshots of the eight camera states on the four board devices, for pairing with the Design-Board's
// v33-<device>-<state> images. It writes <device>-<state>.png into NOOPOLIS_SHOT_DIR and asserts only that each state
// opened; it is skipped without that folder.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { beforeAll, describe, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { addCamera, installCameraService, setCameraActive, setDuty, validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { waitForCapture, type CaptureWant } from "./camera-capture-test-support.ts";
import { openScene, settle } from "./v33-browser-test-support.ts";

// The place, pose and heading each one-feed state must show before it is taken (the Lobby has the eye-level desk view
// saved). The headings are the ones the design's geometry gives: the entrance side of each building, and the Lobby
// front desk and plant (recorded in the independent geometry check of the dispatch floor).
const SHOTS: Record<string, CaptureWant | undefined> = {
  camera: { place: "herengracht-bank", eye: false, tile: [0.05705, -0.99837] },
  square: { place: "stadhuis", eye: false, tile: [0.02702, -0.99963] },
  active: { place: "gvb-dispatch", eye: true, tile: [-0.0462, 0.99893], main: [-0.0462, 0.99893] },
};
const shots = process.env["NOOPOLIS_SHOT_DIR"];
const DEVICES = { desktop: [1440, 900], portrait: [834, 1194], landscape: [1194, 834], mobile: [390, 844] } as const;
const panel = (page: Page) => page.locator(".v33-systems-panel");
const watch = (page: Page, who: string) => panel(page).getByLabel("Watching as").selectOption(who === "designer" ? "designer" : `role:${who}`);

function station() {
  const society = validateSociety(registryDocument("society/amsterdam"));
  installCameraService(society, "stadhuis");
  addCamera(society, "herengracht-bank", "Bank");
  addCamera(society, "stadhuis", "City hall");
  const lobby = addCamera(society, "gvb-dispatch", "Lobby");
  lobby.view = "desk";
  setCameraActive(society, lobby.id, false, "operator");
  setDuty(society, society.people[0]?.id ?? "", "operator");
  // The board shows 11:10: the design starts its day there, so the run, the clock and the sky all agree.
  if (society.liveSession) society.liveSession = { ...society.liveSession, startMinute: 670 };
  return validateSociety(society);
}

describe.skipIf(!driver || !shots)("V33 camera states on four devices", () => {
  let browser: Browser;
  let site: StaticSite;
  beforeAll(async () => {
    browser = await launchChrome();
    site = await serveDist();
    return async () => { await browser.close(); await site.close(); };
  });

  for (const [device, [width, height]] of Object.entries(DEVICES)) {
    test(device, { timeout: 480_000 }, async () => {
      await mkdir(shots ?? "", { recursive: true });
      const { page, errors } = await openScene(browser, site.origin, station(), width, height);
      const shot = async (state: string): Promise<void> => {
        await page.waitForFunction(() => [...document.querySelectorAll(".v33-cam-render")].every((el) => el.getAttribute("data-render") !== "loading"), undefined, { timeout: 60_000 });
        await settle(page);
        // The capture is only valid on the board's fixture, with the world drawn: 11:10, three cameras, no loading line.
        await page.waitForFunction(() => !document.querySelector(".load-progress"), undefined, { timeout: 90_000 });
        assert.match(await page.locator(".live-dock").innerText(), /11:10/, `${device} ${state} is taken at 11:10`);
        // A feed state is only valid once its place is open and finished in the world and the tile, both in the intended pose and still.
        const want = SHOTS[state];
        if (want) await waitForCapture(page, want);
        if (state === "feeds") assert.equal(await panel(page).locator(".v33-cam-slot").count(), 3, "the wall shows the fixture's three cameras");
        if (state === "feeds") await page.waitForFunction(() => {
          const tiles = [...document.querySelectorAll<HTMLElement>(".v33-cam-render .orbit-pane")];
          return tiles.length > 0 && tiles.every((tile) => !!tile.dataset["cutaway"] && Number(tile.dataset["cutDepth"]) > 0.72);
        }, undefined, { timeout: 90_000 });
        await page.waitForFunction(() => !document.querySelector("#toast.show") && Number(getComputedStyle(document.querySelector("#toast") ?? document.body).opacity) === 0, undefined, { timeout: 15_000 });
        await page.screenshot({ path: path.join(shots ?? "", `${device}-${state}.png`) });
      };
      const open = async (selector: string): Promise<void> => { await panel(page).locator(selector).click(); };
      await page.locator('[data-v33-tool="measure"]').click();
      await page.locator('[data-measure="systems"]').click();
      await open('[data-sys-card="services"]');
      await open('[data-sys-card="station"]');
      await shot("station");
      await open('[data-action="open-wall"]');
      await watch(page, "operator");
      await panel(page).locator('[data-camera="bank"] [data-feed-state="live"]').waitFor({ timeout: 90_000 });
      // The wall is taken once the main world has drawn its place, not while it still reports drawing.
      await page.waitForFunction(() => [...document.querySelectorAll<HTMLElement>(".orbit-pane")].filter((el) => !el.closest(".v33-cam-render")).every((el) => el.getAttribute("data-world-layer") === "meshes"), undefined, { timeout: 90_000 });
      await shot("feeds");
      await open('[aria-label="Open Bank"]');
      await panel(page).locator('[data-feed="live"]').waitFor();
      await shot("camera");
      // Access stays on screen and clear of the timeline dock, so it can be tapped (390 by 844 included).
      const reach = await page.evaluate(() => {
        const access = document.querySelector('.v33-systems-panel [data-sys-field="access"]')?.getBoundingClientRect();
        const dock = document.querySelector(".live-dock, [data-live-dock]")?.getBoundingClientRect();
        return { bottom: access?.bottom ?? Infinity, top: dock?.top ?? innerHeight, height: innerHeight };
      });
      assert.ok(reach.bottom <= reach.top && reach.bottom <= reach.height, `Access is visible above the timeline at ${width}x${height}`);
      await open('[aria-label="Back"]');
      await open('[aria-label="Open City hall"]');
      await panel(page).locator('[data-feed="live"]').waitFor();
      await shot("square");
      await open('[aria-label="Back"]');
      await open('[aria-label="Open Lobby"]');
      await panel(page).locator('[data-feed="offline"]').waitFor();
      await shot("offline");
      await open('[data-action="activate"]');
      await panel(page).locator('[data-feed="live"]').waitFor();
      await shot("active");
      // The board's placement view has the lobby still off: put it back as the fixture started.
      await open('[data-action="deactivate"]');
      await panel(page).locator('[data-feed="offline"]').waitFor();
      await open('[aria-label="Back"]');
      await open('[aria-label="Back"]');
      await open('[data-sys-field="locations"]');
      await panel(page).locator('[data-map="plan"]').waitFor({ timeout: 60_000 });
      await shot("placement");
      await open('[aria-label="Back"]');
      await open('[data-sys-field="access"]');
      await shot("access");
      assert.deepEqual(errors, []);
      await page.close();
    });
  }
});
