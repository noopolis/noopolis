import assert from "node:assert/strict";
import { test } from "vitest";
import { cityLimit, launchChrome } from "./chrome-driver.ts";
import { serveDist } from "./static-site-driver.ts";

const inspector = /\/Inspector-[^/]+\.js$/;
const measure = /\/MeasureDock-[^/]+\.js$/;
const optional = /\/(?:Agents|Inspector|Palette|WorldBuilder|LibraryPage|SystemsPanel|LinkSheet|SendToGitHubForm|MeasureDock|BuildDock|TimelineDrawer|SessionActivityPanel|person-glb-layer)-[^/]+\.js$/;

test.skipIf(!process.env["NOOPOLIS_PLAYWRIGHT"])("the first Amsterdam map leaves closed panels cold and the first tap opens the Inspector", async () => {
  const site = await serveDist(), browser = await launchChrome();
  let releaseCrowns = (): void => {};
  const crownsHeld = new Promise<void>(resolve => { releaseCrowns = resolve; });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const requested: string[] = [];
    page.on("request", request => { requested.push(new URL(request.url()).pathname); });
    await page.route(/\/crowns-[^/]+\.ktx2$/, async route => {
      await crownsHeld;
      await route.continue();
    });
    await page.goto(site.origin + "?start=new");
    await page.getByRole("button", { name: "Start Amsterdam", exact: true }).tap();
    await page.locator('.orbit-pane[data-world-layer="meshes"]').waitFor({ state: "attached", timeout: cityLimit(60_000) });
    assert.deepEqual(requested.filter(path => optional.test(path)), [], "Closed panels and close-up people stayed outside the opening.");
    await page.locator('.orbit-pane[data-live-tick]').waitFor({ state: "attached", timeout: cityLimit(60_000) });
    await page.locator('[data-v33-tool="measure"]').first().tap();
    await page.locator('.v33-tool-dock-measure [data-measure="add"]').waitFor();
    assert.equal(requested.filter(path => measure.test(path)).length, 1, "The one tap fetched and opened Measure.");
    await page.keyboard.press("Escape");
    await page.locator('[data-v33-tool="find"]').first().tap();
    await page.getByRole("button", { name: /^Anneke de Vries/ }).first().tap();
    await page.locator("#inspector").waitFor();
    assert.equal(requested.filter(path => inspector.test(path)).length, 1, "The one tap fetched and opened the Inspector.");
  } finally {
    releaseCrowns();
    await browser.close();
    await site.close();
  }
}, cityLimit(100_000));
