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
      context.on("request", (request) => { const { pathname } = new URL(request.url()); if (pathname.endsWith(".js")) sizes.set(pathname, Promise.resolve(0)); });
      context.on("response", (response) => {
        const { pathname } = new URL(response.url());
        if (pathname.endsWith(".js")) sizes.set(pathname, response.body().then((body) => body.length, () => 0));
      });
      const opened = new Promise<void>((done) => { page.on("worker", (worker) => { if (minds.test(new URL(worker.url()).pathname)) done(); }); });
      await openWithWorkspace(page, `${site.origin}canvas/?project=${society.id}#world`, { ...emptyWorkspace(), active: society.id, societies: [society] });
      await page.evaluate(() => new Promise<void>((done) => {
        const look = (): void => { if (document.querySelector('.orbit-pane[data-world-layer="meshes"][data-live-tick]')) done(); else requestAnimationFrame(look); };
        look();
      }));
      const scripts = [...sizes.keys()], bytes = (await Promise.all(sizes.values())).reduce((sum, each) => sum + each, 0);
      assert.ok(scripts.some((name) => name.includes("/session-compile-worker-")), "the scripts of workers are not seen here");
      assert.deepEqual(scripts.filter((name) => minds.test(name)), [], "the first picture waited beside the minds' code");
      loaded.push(bytes);
      await opened;
      await context.close();
    }
    assert.ok(Math.max(...loaded) < scriptBudget, `the openings loaded ${loaded.join(" and ")} bytes of JavaScript`);
  } finally {
    await browser.close();
    await site.close();
  }
}, 120_000);
