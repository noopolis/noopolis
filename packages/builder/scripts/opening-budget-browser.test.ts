// What a project downloads for its first live picture: the page's scripts and those of its workers, not the minds'.
import assert from "node:assert/strict";
import { test } from "vitest";
import { emptyWorkspace, setOwnChoice, validateSociety } from "@noopolis/model";
import { launchChrome } from "./chrome-driver.ts";
import { serveDist } from "./static-site-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

const minds = /\/(mind-session-worker|own-choice-session-worker|morning-session-worker|mind-payload)-[^/]+\.js$/;
// Measured 2 January 2027 (unpacked, with the city engine and the map code): 17,923,444 bytes, and 17,931,320 for people who decide for themselves.
const scriptBudget = 18_300_000;
const enginePayload = /\/engine-payload-(?:city|walking)-[^/]+\.js$/;

test.skipIf(!process.env["NOOPOLIS_PLAYWRIGHT"])("a project shows its live world within its bytes, and loads its people's minds after that", async () => {
  const { registryDocument } = await import("../src/simulation/catalog/index.ts");
  const site = await serveDist(), browser = await launchChrome();
  const loaded: number[] = [];
  try {
    for (const ownChoice of [false, true]) {
      const society = validateSociety(registryDocument("society/scene-covid-couple"));
      if (ownChoice) setOwnChoice(society, true);
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } }), page = await context.newPage();
      const sizes = new Map<string, Promise<number>>();
      const starts = new Map<string, () => number>();
      await page.addInitScript(() => {
        const observer = new MutationObserver(() => {
          const pane = document.querySelector('.orbit-pane[data-world-layer="meshes"]');
          if (!pane) return;
          const marks = document.documentElement.dataset;
          marks["firstMeshAt"] ??= String(Date.now());
          if (!pane.hasAttribute("data-live-tick")) return;
          marks["firstLiveAt"] = String(Date.now());
          observer.disconnect();
        });
        observer.observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-world-layer", "data-live-tick"] });
      });
      context.on("request", (request) => {
        const { pathname } = new URL(request.url());
        if (!pathname.endsWith(".js")) return;
        const observedAt = Date.now();
        starts.set(pathname, () => {
          const start = request.timing().startTime;
          return start >= 0 ? start : observedAt;
        });
        sizes.set(pathname, Promise.resolve(0));
      });
      context.on("response", (response) => {
        const { pathname } = new URL(response.url());
        if (pathname.endsWith(".js")) sizes.set(pathname, response.body().then((body) => body.length, () => 0));
      });
      const mindResponse = new Promise<void>((done) => {
        context.on("response", (response) => { if (minds.test(new URL(response.url()).pathname)) done(); });
      });
      await openWithWorkspace(page, `${site.origin}canvas/?project=${society.id}#world`, { ...emptyWorkspace(), active: society.id, societies: [society] });
      await page.locator("html[data-first-live-at]").waitFor({ state: "attached" });
      const { firstMeshAt, firstLiveAt } = await page.locator("html").evaluate(({ dataset }) => ({
        firstMeshAt: Number(dataset["firstMeshAt"]),
        firstLiveAt: Number(dataset["firstLiveAt"]),
      }));
      const engines = [...starts].filter(([name]) => enginePayload.test(name));
      assert.ok(firstMeshAt && engines.length > 0, "observed both first meshes and the live payload request");
      assert.ok(engines.every(([, start]) => start() >= firstMeshAt), "the city downloaded the live engine before its first meshes");
      // A late worker can start by the time the test receives the first-live signal.
      await mindResponse;
      const scripts = [...starts].filter(([name, start]) => !minds.test(name) && start() < firstLiveAt).map(([name]) => name);
      // The DOM observer and the worker request can run in the same display frame.
      const earlyMinds = [...starts].filter(([name, start]) => minds.test(name) && start() < firstLiveAt - 34)
        .map(([name, start]) => [name, start() - firstLiveAt]);
      const bytes = (await Promise.all(scripts.map((name) => sizes.get(name)))).reduce<number>((sum, each) => sum + (each ?? 0), 0);
      assert.ok(scripts.some((name) => name.includes("/session-compile-worker-")), "the scripts of workers are not seen here");
      assert.deepEqual(earlyMinds, [], "the first picture waited beside the minds' code");
      loaded.push(bytes);
      await context.close();
    }
    assert.ok(Math.max(...loaded) < scriptBudget, `the openings loaded ${loaded.join(" and ")} bytes of JavaScript`);
  } finally {
    await browser.close();
    await site.close();
  }
}, 120_000);
