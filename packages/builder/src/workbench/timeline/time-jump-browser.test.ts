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

interface Gate { framed: boolean; held: (() => void)[] | null; jumper: Worker | null; ended: boolean; release(): void }
declare global { interface Window { __gate: Gate } }

const dockAt = (page: Page, time: string): Promise<unknown> => page.waitForFunction((t) => {
  const dock = document.querySelector(".live-dock");
  return dock?.getAttribute("aria-busy") === "false" && dock.querySelector(".live-time")?.textContent?.includes(t);
}, time, { timeout: 120_000, polling: 100 });

// World workers: an "open" after the first frame (the session taking over) waits for `release`; the worker given the
// first jump keeps its jumped frame to itself until it ends.
function gateWorlds(): void {
  const gate: Gate = { framed: false, held: [], jumper: null, ended: false,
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
        handler.call(this, event);
      });
    }
    override get onmessage(): ((event: MessageEvent) => void) | null { return super.onmessage; }
  };
}

describe.skipIf(!driver)("Session activity Jump to time", () => {
  let browser: Browser;
  let site: StaticSite;
  beforeAll(async () => {
    browser = await launchChrome();
    site = await serveDist();
    return async () => { await browser.close(); await site.close(); };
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
