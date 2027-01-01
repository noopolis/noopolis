// Waiting on the page's own time instead of the wall clock. A test never sleeps: it waits for a signal the
// page gives, or, to show that nothing happens for a while, runs the page's timers on Playwright's clock.
import type { BrowserContext, Page } from "playwright-core";

// Runs in the page: each animation frame waits until the graphics process has drawn it, as on a real screen.
function pacedFrames(): void {
  const own = window as Window & { framesPaced?: boolean };
  if (own.framesPaced) return;
  own.framesPaced = true;
  const request = window.requestAnimationFrame.bind(window), pixel = new Uint8Array(4);
  window.requestAnimationFrame = (callback) => request((time) => {
    callback(time);
    const gl = document.querySelector<HTMLCanvasElement>('.orbit-pane[data-world-layer="meshes"] canvas#orbit')?.getContext("webgl2");
    gl?.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  });
}

// Playwright's clock stays in the page once a test has used it, and its frames come every 16 ms however long the drawing
// takes: on software graphics they pile up for minutes. This holds them to the drawing, also after a reload and in every
// page opened later: the clock belongs to the whole browser context.
const paced = new WeakSet<BrowserContext>();
async function paceNextLoads(page: Page): Promise<void> {
  const context = page.context();
  if (paced.has(context)) return;
  paced.add(context);
  await context.addInitScript(pacedFrames);
}

// Stops the page clock a moment ahead of its current time. Pausing at the time the page reports would land in
// the past by the time the call arrives on a loaded runner; the moment in between passes as usual.
async function freeze(page: Page): Promise<void> {
  for (let lead = 1000; ; lead *= 2) {
    try {
      await page.clock.pauseAt(await page.evaluate((ms) => Date.now() + ms, lead));
      await paceNextLoads(page);
      await page.evaluate(pacedFrames);
      return;
    } catch (error) {
      if (lead >= 16000 || !/fast-forward to the past/i.test(String(error))) throw error;
    }
  }
}

// Resolves once the page has rendered two more frames, so a draw it scheduled for the next frame is on screen.
export async function painted(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
}

// Turns the wheel one notch at a time until `done` holds, at most `notches` times. A view applies the zoom at
// once but draws it, labels and cutaway included, on the next frame, so each check waits for that frame;
// checking sooner turns extra notches under load and overshoots.
export async function wheelUntil(page: Page, deltaY: number, done: () => Promise<boolean>, notches: number): Promise<void> {
  for (let i = 0; i < notches && !await done(); i++) {
    await page.mouse.wheel(0, deltaY);
    await painted(page);
  }
}

// Flushes React passive effects (scheduled via MessageChannel) while the fake clock is paused, so
// LivePlayback's step timer is registered before page.clock.runFor() advances the clock.
async function flushEffects(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>((resolve) => {
    const first = new MessageChannel();
    first.port1.onmessage = () => {
      const second = new MessageChannel();
      second.port1.onmessage = () => resolve();
      second.port2.postMessage(null);
    };
    first.port2.postMessage(null);
  }));
}

// Resolves once the graphics process has drawn every frame the page has sent it. Frames run on Playwright's clock are not
// held to the pace of the drawing: software graphics falls minutes behind them, and the page's own next frame waits for all.
export async function drawn(page: Page): Promise<void> {
  await page.evaluate(() => {
    const gl = document.querySelector<HTMLCanvasElement>('.orbit-pane[data-world-layer="meshes"] canvas#orbit')?.getContext("webgl2");
    gl?.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  });
}

// Installs Playwright's clock before the page loads, its frames at the pace of the drawing from the first one on.
export async function installPacedClock(page: Page): Promise<void> {
  await page.clock.install();
  await paceNextLoads(page);
}

// Lets the world's canvas take every state change but draw nothing, or draw again. Everything beside the pixels goes on:
// the engine, the frames the page announces, the labels and the panels.
export async function drawWorld(page: Page, on: boolean, canvas = '.orbit-pane[data-world-layer="meshes"] canvas#orbit'): Promise<void> {
  await page.evaluate(([draws, canvas]) => {
    const gl = document.querySelector<HTMLCanvasElement>(canvas)?.getContext("webgl2");
    if (!gl) return;
    const still = (target: object, names: readonly string[]): void => {
      for (const name of names) if (draws) Reflect.deleteProperty(target, name); else Reflect.set(target, name, () => {});
    };
    still(gl, ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced", "drawRangeElements"]);
    const multi = gl.getExtension("WEBGL_multi_draw");
    if (multi) still(multi, ["multiDrawArraysWEBGL", "multiDrawElementsWEBGL", "multiDrawArraysInstancedWEBGL", "multiDrawElementsInstancedWEBGL"]);
  }, [on, canvas] as const);
}

/** Opens every later document of `page` with its WebGL draw calls left out. Layers, tiles, cameras, labels and the engine
 *  run as always: for a test that reads boxes and states and never a picture, which takes seconds on software graphics. */
export async function leaveUndrawn(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const still = (target: object, calls: RegExp): void => {
      for (const name in target) if (calls.test(name)) Reflect.set(target, name, () => {});
    };
    const proto = WebGL2RenderingContext.prototype, extension = proto.getExtension as (name: string) => object | null;
    still(proto, /^draw(Arrays|Elements|RangeElements)/);
    Reflect.set(proto, "getExtension", function (this: WebGL2RenderingContext, name: string): object | null {
      const found = extension.call(this, name);
      if (found && name === "WEBGL_multi_draw") still(found, /^multiDraw/);
      return found;
    });
  });
}

// Plays the live session one step at a time on the page clock until it shows `tick`, then pauses it there.
// Waiting for a tick and clicking Pause lets a loaded runner miss the tick by a step or more. Each step waits
// for the dock to show the next tick before the clock moves again, so no step can start in between.
// `passing: "undrawn"` leaves out the pictures of the ticks on the way, which take seconds each on software graphics;
// `tick` itself is drawn. For tests that play many ticks and look at the world only at the end.
export async function playToTick(page: Page, tick: number, stepMs = 650, { passing = "drawn" }: { passing?: "drawn" | "undrawn" } = {}): Promise<void> {
  const shown = async (): Promise<number> => Number(await page.locator(".live-dock").getAttribute("data-live-tick"));
  await page.locator(".live-dock[data-live-tick]").waitFor({ state: "attached" });
  // A design edit compiles its new input on a worker in real time; the clock stops only once it is in.
  await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached" });
  await freeze(page);
  const play = page.getByRole("button", { name: "Play live simulation" });
  await play.click();
  const pause = page.getByRole("button", { name: "Pause live simulation" });
  await pause.waitFor({ state: "visible" });
  await flushEffects(page);
  // While Playwright's fake clock is paused, window.setTimeout and requestAnimationFrame do not advance on their own,
  // so observe the dock's data-live-tick attribute directly via MutationObserver and click Pause before resuming.
  let drawing = true;
  for (let now = await shown(); now < tick; now = await shown()) {
    const draws = passing === "drawn" || now + 1 >= tick;
    if (draws !== drawing) await drawWorld(page, draws);
    drawing = draws;
    // The clock runs on until the page has asked its worker for the next tick; the answer comes in real time.
    do {
      // At once, so the page draws one frame a step and not one for every 16 ms of it.
      await page.clock.fastForward(stepMs);
      await flushEffects(page);
      await drawn(page);
      // At rest first, then the tick: read the other way round, an answer between the two would start a step too many.
    } while (await page.locator('.live-dock[aria-busy="false"]').count() && await shown() === now);
    await page.evaluate((n) => new Promise<void>((resolve, reject) => {
      const dock = document.querySelector<HTMLElement>(".live-dock");
      if (!dock) { reject(new Error("Missing .live-dock")); return; }
      if (Number(dock.dataset["liveTick"]) > n) { resolve(); return; }
      const observer = new MutationObserver(() => {
        if (Number(dock.dataset["liveTick"]) > n) { observer.disconnect(); resolve(); }
      });
      observer.observe(dock, { attributes: true, attributeFilter: ["data-live-tick"] });
    }), now);
    await flushEffects(page);
  }
  // The next animation frame shows the tick, and comes before any step: paused sooner, the world would stay on the last one.
  await page.clock.fastForward(16);
  await flushEffects(page);
  await drawn(page);
  await pause.click();
  await play.waitFor({ state: "visible" });
  await page.clock.resume();
}

// Runs `ms` of the page's timers and animation frames at once, then lets time flow again. Every timer the page
// scheduled in that window has fired when it returns. The page must have installed the clock before it loaded
// (`installPacedClock`), which leaves time flowing normally until this call.
// `passing: "undrawn"` skips WebGL draw calls during the window while running every timer, frame callback and
// DOM update, for checks that verify no tour or state transition fires over several seconds on software graphics.
export async function idleFor(page: Page, ms: number, { passing = "drawn" }: { passing?: "drawn" | "undrawn" } = {}): Promise<void> {
  await freeze(page);
  if (passing === "undrawn") await drawWorld(page, false);
  try {
    await page.clock.runFor(ms);
  } finally {
    if (passing === "undrawn") await drawWorld(page, true);
  }
  await drawn(page);
  await page.clock.resume();
}

// The morning rush measurements start after both the seek and the full session handover finish.
export async function jumpToRushTime(page: Page, time: string): Promise<void> {
  const pause = page.getByRole("button", { name: "Pause live simulation" });
  if (await pause.count()) await pause.click();
  const settled = page.locator('.live-dock[aria-busy="false"]');
  await settled.waitFor({ state: "attached" });
  await page.getByRole("button", { name: "Show session activity" }).click();
  await page.locator(".activity-time-chip").click();
  await page.locator(".activity-time-input").fill(time);
  await page.locator(".activity-jump-btn").click();
  await page.waitForFunction((want) => {
    const dock = document.querySelector<HTMLElement>(".live-dock");
    return dock?.getAttribute("aria-busy") === "false" &&
      dock.querySelector(".live-time")?.textContent?.match(/\d{2}:\d{2}/)?.[0] === want;
  }, time, { timeout: 120000 });
}

export const readyTick = (page: Page) => page.locator("[data-capture-ready-tick]");

export async function captureSimulationStep(page: Page): Promise<void> {
  const prior = Number(await readyTick(page).getAttribute("data-capture-ready-tick"));
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("noopolis:capture-step")));
  await page.waitForFunction(
    (tick) => Number(document.querySelector<HTMLElement>("[data-capture-ready-tick]")?.dataset["captureReadyTick"]) === tick,
    prior + 1,
    { timeout: 90000, polling: 20 },
  );
}
