import assert from "node:assert/strict";
import { test } from "vitest";
import { driver, launchChrome } from "./chrome-driver.ts";
import { installPacedClock } from "./time-driver.ts";

test("the page clock stays for a page opened later, and its frames are held to the drawing there too", { skip: !driver, timeout: 30_000 }, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const context = await browser.newContext(), first = await context.newPage();
  await installPacedClock(first);
  const later = await context.newPage();
  await later.goto("data:text/html,<title>later</title>");
  // The pacing must wrap the clock's own frames: the other way round the clock would replace it.
  const frames = await later.evaluate(() => requestAnimationFrame.toString());
  assert.match(frames, /readPixels/);
});
