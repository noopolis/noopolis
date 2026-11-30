// Waiting on the page's own time instead of the wall clock. A test never sleeps: it waits for a signal the
// page gives, or, to show that nothing happens for a while, runs the page's timers on Playwright's clock.
import type { Page } from "playwright-core";

// Resolves once the page has rendered two more frames, so a draw it scheduled for the next frame is on screen.
export async function painted(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
}

// Runs `ms` of the page's timers and animation frames at once, then lets time flow again. Every timer the page
// scheduled in that window has fired when it returns. The page must have installed the clock before it loaded
// (`page.clock.install()`), which leaves time flowing normally until this call.
export async function idleFor(page: Page, ms: number): Promise<void> {
  await page.clock.pauseAt(await page.evaluate(() => Date.now()));
  await page.clock.runFor(ms);
  await page.clock.resume();
}
