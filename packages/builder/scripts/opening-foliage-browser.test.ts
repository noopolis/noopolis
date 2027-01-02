import assert from "node:assert/strict";
import { test } from "vitest";
import { cityLimit, launchChrome, softwareGl } from "./chrome-driver.ts";
import { serveDist } from "./static-site-driver.ts";

test.skipIf(!process.env["NOOPOLIS_PLAYWRIGHT"]).each([
  { city: "rome", foliage: true },
  { city: "amsterdam", foliage: false },
])("$city requests foliage only when the opening view uses it", async ({ city, foliage }) => {
  const site = await serveDist(), browser = await launchChrome();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Network.enable");
    if (foliage && softwareGl) await page.addInitScript(() => {
      try { localStorage.setItem("noopolis.look", "detailed"); } catch { /* document has no storage */ }
    });
    await page.addInitScript(() => {
      const observer = new MutationObserver(() => {
        if (!document.querySelector('.orbit-pane[data-world-layer="meshes"]')) return;
        document.documentElement.dataset["foliageMeshesAt"] = String(performance.timeOrigin + performance.now());
        observer.disconnect();
      });
      observer.observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-world-layer"] });
    });
    let startFoliage = (): void => {};
    const foliageStarted = new Promise<void>(resolve => { startFoliage = resolve; });
    let decoderReleased = false;
    if (foliage) await page.route(/\/tree-atlas-[^/]+\.js$/, async (route) => {
      const release = setTimeout(startFoliage, 800);
      try { await foliageStarted; }
      finally { clearTimeout(release); }
      decoderReleased = true;
      await route.continue();
    });
    let crownsAt = 0;
    const foliageRequests: { at: number; priority: string; beforeDecoder: boolean }[] = [];
    cdp.on("Network.requestWillBeSent", ({ request, wallTime }) => {
      const path = new URL(request.url).pathname;
      if (/\/crowns-[^/]+\.ktx2$/.test(path)) crownsAt ||= wallTime * 1000;
      if (/\/foliage-[^/]+\.ktx2$/.test(path)) {
        foliageRequests.push({ at: wallTime * 1000, priority: request.initialPriority, beforeDecoder: !decoderReleased });
        startFoliage();
      }
    });
    const leafResponse = foliage ? page.waitForResponse(response => /\/foliage-[^/]+\.ktx2$/.test(new URL(response.url()).pathname),
      { timeout: cityLimit(75_000) }) : undefined;
    await page.goto(site.origin + "?start=new&choice=" + city);
    await page.getByRole("button", { name: city === "rome" ? /^Start (?:Imperial )?Rome/ : "Start Amsterdam" }).tap();
    if (leafResponse) {
      const response = await leafResponse;
      assert.ok(response.ok());
      await response.finished();
      assert.equal(foliageRequests.length, 1);
      const request = foliageRequests[0]!;
      const meshesAt = Number(await page.locator("html").getAttribute("data-foliage-meshes-at"));
      assert.ok(crownsAt > 0 && request.beforeDecoder, "the foliage texture did not start alongside crowns");
      assert.ok(meshesAt && request.at >= meshesAt, "foliage must wait for the first meshes");
      assert.ok(request.priority === "Low" || request.priority === "VeryLow", `foliage priority was ${request.priority}`);
    } else {
      await page.locator('.orbit-pane[data-map-visible-complete][data-map-tiles-pending="0"]').waitFor({ state: "attached", timeout: cityLimit(60_000) });
      assert.equal(foliageRequests.length, 0);
    }
  } finally {
    await browser.close();
    await site.close();
  }
}, cityLimit(100_000));
