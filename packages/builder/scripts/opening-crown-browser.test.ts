import assert from "node:assert/strict";
import { test } from "vitest";
import { emptyWorkspace, validateSociety } from "@noopolis/model";
import { launchChrome } from "./chrome-driver.ts";
import { serveDist } from "./static-site-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

const crown = /\/crowns-[^/]+\.small\.ktx2$/;
const decoder = /\/tree-atlas-[^/]+\.js$/;

test.skipIf(!process.env["NOOPOLIS_PLAYWRIGHT"])("Amsterdam requests its crowns after first meshes while the decoder module is still in flight", async () => {
  const { registryDocument } = await import("../src/simulation/catalog/index.ts");
  const site = await serveDist(), browser = await launchChrome();
  try {
    const society = validateSociety(registryDocument("society/amsterdam"));
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Network.enable");
    await page.addInitScript(() => {
      const observer = new MutationObserver(() => {
        const pane = document.querySelector<HTMLElement>(".orbit-pane");
        if (pane?.dataset["worldLayer"] !== "meshes") return;
        const marks = document.documentElement.dataset;
        marks["crownMeshesAt"] ??= String(performance.timeOrigin + performance.now());
        if (!pane.hasAttribute("data-map-visible-complete")) return;
        marks["crownVisibleAt"] = String(performance.timeOrigin + performance.now());
        observer.disconnect();
      });
      observer.observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-world-layer", "data-map-visible-complete"] });
    });
    let atlasRequested = (): void => {};
    const atlasArrived = new Promise<void>((resolve) => { atlasRequested = resolve; });
    let moduleReleased = false, moduleAt = 0;
    await page.route(decoder, async (route) => {
      const wait = setTimeout(atlasRequested, 800);
      try { await atlasArrived; }
      finally { clearTimeout(wait); }
      moduleReleased = true;
      await route.continue();
    });
    const requests: { at: number; priority: string; beforeModule: boolean }[] = [];
    cdp.on("Network.requestWillBeSent", ({ request, wallTime }) => {
      const path = new URL(request.url).pathname;
      if (decoder.test(path)) moduleAt ||= wallTime * 1000;
      if (!crown.test(path)) return;
      requests.push({ at: wallTime * 1000, priority: request.initialPriority, beforeModule: !moduleReleased });
      atlasRequested();
    });
    await openWithWorkspace(page, `${site.origin}canvas/?project=${society.id}#world`, { ...emptyWorkspace(), active: society.id, societies: [society] });
    await page.locator('.orbit-pane[data-world-layer="meshes"][data-map-tiles-pending="0"]').waitFor({ state: "attached" });
    assert.equal(requests.length, 1, "the texture was requested once");
    const [request] = requests;
    assert.ok(request?.beforeModule, "the crown texture did not wait for the decoder module");
    assert.ok(request.priority === "Low" || request.priority === "VeryLow", `crown priority was ${request.priority}`);
    const marks = await page.locator("html").evaluate(({ dataset }) => ({
      meshes: Number(dataset["crownMeshesAt"]),
      visible: Number(dataset["crownVisibleAt"]),
    }));
    assert.ok(request.at >= marks.meshes && request.at < marks.visible, "the texture loads after the first meshes and before all visible tiles");
    assert.ok(moduleAt >= marks.meshes && moduleAt < marks.visible, "the decoder module also loads while tiles draw");
  } finally {
    await browser.close();
    await site.close();
  }
}, 60_000);
