import assert from "node:assert/strict";
import { test } from "vitest";
import { emptyWorkspace, setOwnChoice, validateSociety } from "@noopolis/model";
import { launchChrome } from "./chrome-driver.ts";
import { serveDist } from "./static-site-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

test.skipIf(!process.env["NOOPOLIS_PLAYWRIGHT"]).each([
  { ownChoice: true, order: "before" },
  { ownChoice: false, order: "after" },
])("Amsterdam with saved decisions $ownChoice requests its minds $order all tiles", async ({ ownChoice, order }) => {
  const { registryDocument } = await import("../src/simulation/catalog/index.ts");
  const site = await serveDist(), browser = await launchChrome();
  try {
    const society = validateSociety(registryDocument("society/amsterdam"));
    setOwnChoice(society, ownChoice);
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const page = await context.newPage();
    // Keep the city drawing while the live clock starts, independent of how fast this host serves JavaScript.
    let requested = (): void => {}, allowAtlas = (): void => {};
    const atlasRequested = new Promise<void>((resolve) => { requested = resolve; });
    const atlasAllowed = new Promise<void>((resolve) => { allowAtlas = resolve; });
    await page.route(/\/crowns-[^/]+\.ktx2$/, async (route) => {
      requested();
      await atlasAllowed;
      await route.continue();
    });
    await page.addInitScript(() => {
      const observer = new MutationObserver(() => {
        const pane = document.querySelector<HTMLElement>(".orbit-pane");
        if (pane?.dataset["worldLayer"] !== "meshes" || pane.dataset["mapTilesPending"] !== "0") return;
        document.documentElement.dataset["fullTilesAt"] = String(performance.timeOrigin + performance.now());
        observer.disconnect();
      });
      observer.observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-world-layer", "data-map-tiles-pending"] });
    });
    const loader = ownChoice ? "own-choice-session-worker" : "mind-session-worker";
    const mindAt = new Promise<number>((resolve) => {
      context.on("response", (response) => {
        if (new URL(response.url()).pathname.includes(`/${loader}-`)) resolve(response.request().timing().startTime);
      });
    });
    await openWithWorkspace(page, `${site.origin}canvas/?project=${society.id}#world`, { ...emptyWorkspace(), active: society.id, societies: [society] });
    await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ state: "attached" });
    await atlasRequested;
    assert.equal(await page.locator("html[data-full-tiles-at]").count(), 0, "the delayed crown atlas still holds the full map");
    // Give the old first-live-frame rule time to start its worker while the atlas is held.
    await new Promise((resolve) => setTimeout(resolve, 500));
    allowAtlas();
    await page.locator("html[data-full-tiles-at]").waitFor({ state: "attached", timeout: 80_000 });
    const fullAt = Number(await page.locator("html").getAttribute("data-full-tiles-at"));
    const delta = (await mindAt) - fullAt;
    assert.ok(ownChoice ? delta < 0 : delta >= 0, `expected the mind request ${order} the full-tile frame, got ${delta} ms`);
  } finally {
    await browser.close();
    await site.close();
  }
}, 60_000);
