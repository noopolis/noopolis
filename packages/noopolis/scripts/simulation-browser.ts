// Drives one opened project in headless Chrome for check-simulation.ts: an empty profile, loopback only, reduced
// motion, the page clock installed before navigation. It steps the live session to each requested tick, reads what the
// dock, world and activity list show there, and saves the before, event and page pictures. Waits end on the page's own
// readiness signals, never on sleeps.
import { readFileSync } from "node:fs";
import path from "node:path";
import type { Browser, Page } from "playwright-core";
import { captureWorld, worldPane } from "@noopolis/builder/drivers/world-capture";
import { painted, playToTick } from "@noopolis/builder/drivers/time";
import { changedShare, decodePng, variety } from "./png-stats.ts";
import type { Evidence } from "./simulation-verdict.ts";

export interface Plan {
  link: string;
  projectId: string;
  residents: number;
  event: Evidence["event"];
  // The ticks to show before, during and after the event, and the clock each should read.
  ticks: [number, number, number];
  clocks: [string, string, string];
  out: string;
  timeoutMs: number;
}
export interface Run { evidence: Evidence; files: string[]; requests: { total: number; external: string[]; modelCalls: number } }

// Requests a mechanical scene must never make: anything that is not the loopback launcher.
const local = (url: URL): boolean => url.protocol === "data:" || url.protocol === "blob:" || url.hostname === "127.0.0.1" || url.hostname === "localhost";
const modelCall = /\/v1\/(chat|responses|completions|messages)|\/api\/(generate|chat)|anthropic|openai|googleapis/iu;

// Counts lost WebGL contexts on every canvas the page makes.
const watchContexts = (): void => {
  const counted = window as Window & { __lostContexts?: number };
  counted.__lostContexts = 0;
  const original = HTMLCanvasElement.prototype.getContext;
  const watched = new WeakSet<HTMLCanvasElement>();
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: Parameters<typeof original>) {
    if (!watched.has(this)) {
      watched.add(this);
      this.addEventListener("webglcontextlost", () => { counted.__lostContexts = (counted.__lostContexts ?? 0) + 1; });
    }
    return original.apply(this, args);
  } as typeof original;
};

interface Sample { tick: number; worldTick: number; clock: string; acts: Record<string, string> }
async function sample(page: Page): Promise<Sample> {
  await painted(page);
  return page.evaluate((pane) => {
    const dock = document.querySelector<HTMLElement>(".live-dock");
    const world = document.querySelector<HTMLElement>(pane + " .orbit-pane");
    const acts: Record<string, string> = {};
    for (const item of document.querySelectorAll<HTMLElement>(".world-activity li"))
      if (item.dataset["person"]) acts[item.dataset["person"]] = item.dataset["act"] ?? "";
    return { tick: Number(dock?.dataset["liveTick"]), worldTick: Number(world?.dataset["liveTick"]),
      clock: document.querySelector(".live-time")?.textContent?.trim() ?? "", acts };
  }, worldPane);
}

// The world is ready to photograph once its map tiles in view are in and nothing is loading.
async function settled(page: Page, timeout: number): Promise<void> {
  await page.waitForFunction((pane) => {
    const world = document.querySelector<HTMLElement>(pane + " .orbit-pane");
    return !!world && (world.dataset["mapTilesPending"] ?? "0") === "0" && !document.querySelector(".load-progress");
  }, worldPane, { timeout, polling: 100 });
  await painted(page);
}

// What the page shows when a step fails: the dock, the world pane's data and the last errors.
async function diagnose(page: Page): Promise<string> {
  return page.evaluate((pane) => JSON.stringify({
    dock: { ...document.querySelector<HTMLElement>(".live-dock")?.dataset, busy: document.querySelector(".live-dock")?.getAttribute("aria-busy") },
    world: { ...document.querySelector<HTMLElement>(pane + " .orbit-pane")?.dataset },
    clock: document.querySelector(".live-time")?.textContent, loading: !!document.querySelector(".load-progress"), url: location.href,
  }), worldPane).catch((error: unknown) => String(error));
}

export async function runInBrowser(browser: Browser, plan: Plan): Promise<Run> {
  const errors: Evidence["errors"] = { console: [], page: [], requests: [], http: [], contextLost: 0 };
  const external: string[] = [];
  let total = 0, modelCalls = 0;
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  try {
    await context.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      total++;
      if (modelCall.test(url.href)) modelCalls++;
      if (local(url)) return route.continue();
      external.push(url.href);
      return route.abort("blockedbyclient");
    });
    const page = await context.newPage();
    let stepName = "open";
    const step = async <T>(name: string, work: () => Promise<T>): Promise<T> => {
      stepName = name;
      return work();
    };
    page.on("console", (m) => { if (m.type() === "error") errors.console.push(m.text()); });
    page.on("pageerror", (e) => errors.page.push(e.message));
    page.on("requestfailed", (r) => { if (local(new URL(r.url()))) errors.requests.push(`${r.url()} ${r.failure()?.errorText ?? ""}`); });
    page.on("response", (r) => { if (r.status() >= 400) errors.http.push(`${r.status()} ${r.url()}`); });
    await page.addInitScript(watchContexts);
    await page.clock.install();
    const workspace = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/workspace", { timeout: plan.timeoutMs });
    try {
    await page.goto(plan.link);
    const response = await step("workspace", async () => (await (await workspace).json()) as { society?: { id?: string; people?: unknown[] } });
    await step("world canvas", () => page.locator(worldPane + " canvas").first().waitFor({ timeout: plan.timeoutMs }));
    await step("live dock", () => page.locator('.live-dock[aria-busy="false"][data-live-tick]').waitFor({ state: "attached", timeout: plan.timeoutMs }));
    const summary = await page.locator(".map-title p").first().textContent({ timeout: plan.timeoutMs }).catch(() => "");
    const counted = /(\d+) residents?/u.exec(summary ?? "")?.[1];
    const shots = { before: path.join(plan.out, "before.png"), world: path.join(plan.out, "world.png"), page: path.join(plan.out, "page.png") };
    const samples: Sample[] = [];
    for (const [i, tick] of plan.ticks.entries()) {
      page.setDefaultTimeout(plan.timeoutMs);
      // The page clock moves one of the dock's own steps at a time (a minute a tick plays for a minute at 1x).
      const stepMs = Number(await page.locator(".live-dock").getAttribute("data-live-step-ms")) || 650;
      await step(`play to tick ${tick}`, () => playToTick(page, tick, stepMs));
      await step(`settle at tick ${tick}`, () => settled(page, plan.timeoutMs));
      samples.push(await sample(page));
      if (i === 0) await captureWorld(page, { world: shots.before });
      if (i === 1) await captureWorld(page, { world: shots.world, page: shots.page });
    }
    // The scene is the largest canvas in the world pane; small ones are dials and badges.
    const canvas = await page.locator(worldPane + " canvas").evaluateAll((els: HTMLCanvasElement[]) =>
      els.map((el) => el.getBoundingClientRect()).sort((a, b) => b.width * b.height - a.width * a.height)[0] ?? null);
    errors.contextLost = await page.evaluate(() => (window as Window & { __lostContexts?: number }).__lostContexts ?? 0);
    const before = decodePng(readFileSync(shots.before)), event = decodePng(readFileSync(shots.world));
    const [b, d, a] = samples;
    const evidence: Evidence = {
      project: { expected: plan.projectId, loaded: response.society?.id, expectedResidents: plan.residents,
        residents: counted !== undefined ? Number(counted) : response.society?.people?.length },
      canvas: { width: Math.round(canvas?.width ?? 0), height: Math.round(canvas?.height ?? 0) },
      frames: { before: variety(before), event: variety(event), changed: changedShare(before, event) },
      ticks: { requested: [...plan.ticks], shown: samples.map((s) => (s.tick === s.worldTick ? s.tick : -1)),
        clocks: samples.map((s) => s.clock), expectedClocks: [...plan.clocks] },
      event: plan.event,
      samples: { before: b?.acts ?? {}, during: d?.acts ?? {}, after: a?.acts ?? {} },
      errors,
    };
    return { evidence, files: Object.values(shots), requests: { total, external, modelCalls } };
    } catch (error) {
      await page.screenshot({ path: path.join(plan.out, "failure.png") }).catch(() => undefined);
      const shown = await diagnose(page);
      throw Error(`Step "${stepName}" failed: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}\nPage: ${shown}\n` +
        `Errors: ${JSON.stringify(errors).slice(0, 2000)}`);
    }
  } finally {
    await context.close();
  }
}
