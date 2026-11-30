// Waiting on the page's own time instead of the wall clock. A test never sleeps: it waits for a signal the
// page gives, or, to show that nothing happens for a while, runs the page's timers on Playwright's clock.
import type { Page } from "playwright-core";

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

// Plays the live session one step at a time on the page clock until it shows `tick`, then pauses it there.
// Waiting for a tick and clicking Pause lets a loaded runner miss the tick by a step or more. Each step waits
// for the dock to show the next tick before the clock moves again, so no step can start in between.
export async function playToTick(page: Page, tick: number, stepMs = 650): Promise<void> {
  const shown = async (): Promise<number> => Number(await page.locator(".live-dock").getAttribute("data-live-tick"));
  await page.locator(".live-dock[data-live-tick]").waitFor({ state: "attached" });
  await page.clock.pauseAt(await page.evaluate(() => Date.now()));
  await page.getByRole("button", { name: "Play live simulation" }).click();
  await page.getByRole("button", { name: "Pause live simulation" }).waitFor();
  for (let now = await shown(); now < tick; now = await shown()) {
    await page.clock.runFor(stepMs);
    await page.waitForFunction((n) => Number(document.querySelector<HTMLElement>(".live-dock")?.dataset["liveTick"]) > n,
      now, { polling: 50 });
  }
  await page.getByRole("button", { name: "Pause live simulation" }).click();
  await page.clock.resume();
}

// Runs `ms` of the page's timers and animation frames at once, then lets time flow again. Every timer the page
// scheduled in that window has fired when it returns. The page must have installed the clock before it loaded
// (`page.clock.install()`), which leaves time flowing normally until this call.
export async function idleFor(page: Page, ms: number): Promise<void> {
  await page.clock.pauseAt(await page.evaluate(() => Date.now()));
  await page.clock.runFor(ms);
  await page.clock.resume();
}
