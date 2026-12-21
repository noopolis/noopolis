// Session activity's Jump to time survives the session that takes over once the crowd is in. A city opens on a
// first session, then hands over to the full one at the clock's tick. A jump pressed on the first session used to
// end with it: the full session took over at the old tick, the clock stayed put and nothing said so. The test holds
// the full session's opening until the jump runs and the first session's answer until the handover, so the press
// always lands in that window. The jump then reaches its time, repeats, and Measure reads the world from there on.
import assert from "node:assert/strict";
import type { Browser, Page } from "playwright-core";
import { beforeAll, describe, test } from "vitest";
import { emptyWorkspace, validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";

interface Gate { framed: boolean; held: (() => void)[] | null; jumper: Worker | null; ended: boolean; posts: string[]; seen: string[]; release(): void }
declare global { interface Window { __gate: Gate } }

const dockAt = (page: Page, time: string): Promise<unknown> => page.waitForFunction((t) => {
  const dock = document.querySelector(".live-dock");
  return dock?.getAttribute("aria-busy") === "false" && dock.querySelector(".live-time")?.textContent?.includes(t);
}, time, { timeout: 120_000, polling: 100 });

// World workers: an "open" after the first frame (the session taking over) waits for `release`; the worker given the
// first jump keeps its jumped frame to itself until it ends.
function gateWorlds(): void {
  const gate: Gate = { framed: false, held: [], jumper: null, ended: false, posts: [], seen: [],
    release() { const sends = this.held ?? []; this.held = null; for (const send of sends) send(); } };
  window.__gate = gate;
  const Native = window.Worker;
  window.Worker = class extends Native {
    constructor(url: string | URL, options?: WorkerOptions) {
      super(url, options);
      if (options?.name !== "Noopolis world") return;
      const post = this.postMessage.bind(this), end = this.terminate.bind(this);
      this.postMessage = (message: unknown, transfer?: unknown) => {
        const type = (message as { type?: string } | null)?.type;
        if (type) gate.posts.push(type);
        if (type === "seek" && !gate.jumper) gate.jumper = this;
        const send = (): void => post(message, transfer as Transferable[]);
        if (type === "open" && gate.framed && gate.held) gate.held.push(send);
        else send();
      };
      this.terminate = () => { if (this === gate.jumper) gate.ended = true; end(); };
      this.addEventListener("message", ({ data }: MessageEvent) => { if (data?.type === "frame") gate.framed = true; });
    }
    override set onmessage(handler: ((event: MessageEvent) => void) | null) {
      super.onmessage = handler && ((event: MessageEvent) => {
        if (this === window.__gate.jumper && event.data?.type === "frame" && event.data.sought) return;
        if (event.data?.type === "frame") window.__gate.seen.push(`${event.data.frame.tick}${event.data.sought ? " sought" : ""}`);
        handler.call(this, event);
      });
    }
    override get onmessage(): ((event: MessageEvent) => void) | null { return super.onmessage; }
  };
}

const DEVICES = { desktop: { width: 1440, height: 900, touch: false }, phone: { width: 390, height: 844, touch: true } } as const;

async function openGated(browser: Browser, origin: string, device: keyof typeof DEVICES): Promise<{ page: Page; errors: string[] }> {
  const { width, height, touch } = DEVICES[device];
  const amsterdam = validateSociety(registryDocument("society/amsterdam"));
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: touch, isMobile: touch, reducedMotion: "reduce" });
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await page.addInitScript(gateWorlds);
  await openWithWorkspace(page, `${origin}canvas/?project=${amsterdam.id}#world`, { ...emptyWorkspace(), active: amsterdam.id, societies: [amsterdam] });
  await page.getByRole("button", { name: "Show session activity" }).click();
  return { page, errors };
}

// Presses Jump to 11:10 and waits until the first session runs it; the crowd's session is then held from opening.
async function jumpPending(page: Page): Promise<void> {
  const activity = page.getByRole("region", { name: "Session activity" });
  await activity.locator(".activity-time-chip").click();
  await activity.locator(".activity-time-input").fill("11:10");
  await activity.getByRole("button", { name: "Jump", exact: true }).click();
  await activity.getByRole("status").filter({ hasText: "Jumping to 11:10" }).waitFor({ timeout: 30_000 });
}

const clock = (page: Page): Promise<{ time: string; tick: number; busy: string | null; chip: string }> => page.evaluate(() => {
  const dock = document.querySelector<HTMLElement>(".live-dock");
  return { time: dock?.querySelector(".live-time")?.textContent ?? "", tick: Number(dock?.dataset["liveTick"]), busy: dock?.getAttribute("aria-busy") ?? null,
    chip: document.querySelector(".activity-time-chip")?.getAttribute("aria-label") ?? "" };
});

describe.skipIf(!driver)("Session activity Jump to time", () => {
  let browser: Browser;
  let site: StaticSite;
  beforeAll(async () => {
    browser = await launchChrome();
    site = await serveDist();
    return async () => { await browser.close(); await site.close(); };
  });

  for (const device of ["desktop", "phone"] as const)
    test(`on ${device}, Reset confirmed during a pending jump wins, even across the crowd's session taking over`, { timeout: 180_000 }, async () => {
      const { page, errors } = await openGated(browser, site.origin, device);
      try {
        await page.waitForFunction(() => /\d\d:\d\d/.test(document.querySelector(".live-dock .live-time")?.textContent ?? ""));
        const start = (await clock(page)).time;
        assert.equal(start, "02:29");
        await jumpPending(page);
        assert.equal((await clock(page)).busy, "true");
        await page.getByRole("button", { name: "Reset session", exact: true }).click();
        await page.getByRole("dialog", { name: "Reset session?" }).getByRole("button", { name: "Reset session" }).click();
        const posted = await page.evaluate(() => window.__gate.posts.length);
        // Let the crowd's session take over now, while the reset is the newest intent.
        await page.waitForFunction(() => (window.__gate.held?.length ?? 0) > 0, null, { timeout: 90_000 });
        await page.evaluate(() => window.__gate.release());
        await page.waitForFunction(() => window.__gate.ended, null, { timeout: 90_000 });
        await page.waitForFunction(() => document.querySelector(".live-dock")?.getAttribute("aria-busy") === "false", null, { timeout: 60_000, polling: 100 });
        const after = await clock(page);
        assert.deepEqual({ time: after.time, tick: after.tick }, { time: start, tick: 0 }, "the reset clock is at the session's start");
        assert.match(after.chip, new RegExp("now " + start));
        // No jump is sent again after the reset, and no jumped frame reaches the page.
        const later = await page.evaluate((n) => window.__gate.posts.slice(n), posted);
        assert.ok(!later.includes("seek"), "no jump after the reset: " + later.join(","));
        assert.ok(!(await page.evaluate(() => window.__gate.seen)).some((f) => f.endsWith("sought")));
        // Normal playback at 1x: one tick of 15 clock seconds after Play, at the next minute.
        await page.getByRole("button", { name: "Play simulation" }).first().click();
        await page.waitForFunction(() => Number(document.querySelector<HTMLElement>(".live-dock")?.dataset["liveTick"]) >= 1, null, { timeout: 30_000, polling: 100 });
        await page.getByRole("button", { name: "Pause simulation" }).first().click();
        const played = await clock(page);
        assert.ok(played.tick >= 1 && played.tick <= 2, JSON.stringify(played));
        assert.equal(played.time, "02:30");
        // A later jump still works.
        await jumpPending(page);
        await page.waitForFunction(() => document.querySelector(".live-dock")?.getAttribute("aria-busy") === "false" && document.querySelector(".live-dock .live-time")?.textContent?.includes("11:10"), null, { timeout: 120_000, polling: 100 });
        assert.deepEqual(errors, []);
      } finally {
        await page.close();
      }
    });

  test("a cancelled Reset leaves the pending jump to finish", { timeout: 180_000 }, async () => {
    const { page, errors } = await openGated(browser, site.origin, "desktop");
    try {
      await jumpPending(page);
      await page.getByRole("button", { name: "Reset session", exact: true }).click();
      await page.getByRole("dialog", { name: "Reset session?" }).getByRole("button", { name: "Cancel" }).click();
      await page.waitForFunction(() => (window.__gate.held?.length ?? 0) > 0, null, { timeout: 90_000 });
      await page.evaluate(() => window.__gate.release());
      await page.waitForFunction(() => document.querySelector(".live-dock")?.getAttribute("aria-busy") === "false" && document.querySelector(".live-dock .live-time")?.textContent?.includes("11:10"), null, { timeout: 120_000, polling: 100 });
      assert.ok(!(await page.evaluate(() => window.__gate.posts)).includes("restart"));
      assert.deepEqual(errors, []);
    } finally {
      await page.close();
    }
  });

  test("a jump pressed before the crowd's session takes over reaches 11:10, repeats and leaves valid readings", { timeout: 300_000 }, async () => {
    const amsterdam = validateSociety(registryDocument("society/amsterdam"));
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await page.addInitScript(gateWorlds);
    try {
      await openWithWorkspace(page, `${site.origin}canvas/?project=${amsterdam.id}#world`, { ...emptyWorkspace(), active: amsterdam.id, societies: [amsterdam] });
      await page.getByRole("button", { name: "Show session activity" }).click();
      const activity = page.getByRole("region", { name: "Session activity" });
      const before = await page.locator(".live-dock .live-time").innerText();
      await activity.locator(".activity-time-chip").click();
      await activity.locator(".activity-time-input").fill("11:10");
      await activity.getByRole("button", { name: "Jump", exact: true }).click();
      await activity.getByRole("status").filter({ hasText: "Jumping to 11:10" }).waitFor({ timeout: 30_000 });
      // The crowd's session is ready to open: let it take over while the first session is still jumping.
      await page.waitForFunction(() => (window.__gate.held?.length ?? 0) > 0, null, { timeout: 90_000 });
      await page.evaluate(() => window.__gate.release());
      await page.waitForFunction(() => window.__gate.ended, null, { timeout: 90_000 });
      await dockAt(page, "11:10");
      assert.notEqual(before, "11:10");
      assert.match(await activity.locator(".activity-time-chip").getAttribute("aria-label") ?? "", /now 11:10/);

      // Again on the open session: a quarter-hour button jumps in one press.
      await activity.locator(".activity-time-chip").click();
      await activity.getByRole("button", { name: "Jump to 11:15" }).click();
      await dockAt(page, "11:15");

      // Measure reads the world from the jump on: a number, and the time jumped over is said, never counted.
      await page.getByRole("button", { name: "Close session panel" }).click();
      await page.getByRole("button", { name: "Play live simulation" }).click();
      const from = Number(await page.locator(".live-dock").getAttribute("data-live-tick"));
      await page.waitForFunction((n) => Number(document.querySelector<HTMLElement>(".live-dock")?.dataset["liveTick"]) >= n, from + 5, { timeout: 120_000, polling: 100 });
      await page.getByRole("button", { name: "Pause live simulation" }).click();
      const dock = page.locator(".v33-tool-dock-measure");
      await page.locator('[data-v33-tool="measure"]').click();
      await dock.waitFor({ state: "visible" });
      const visits = await dock.locator('[data-instrument="visits"]').first().innerText();
      assert.match(visits, /\b\d+\s*visits/, visits);
      const note = await dock.locator(".v33-meas-note").first().innerText();
      assert.match(note, /Counted since (11:1\d|\d\d:\d\d\. \d+ ticks the clock jumped over are not measured)/, note);
      assert.deepEqual(errors, []);
    } finally {
      await page.close();
    }
  });
});
