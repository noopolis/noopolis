import { test, expect } from "vitest";
import { buildBehaviorTrace, observerTimeline } from "@noopolis/model";
import { driver, launch } from "../e2e/browser.ts";
import { timelineHtml, type TimelineRun } from "./timeline-page.ts";

test("reads a local timeline by keyboard or cell without treating a name in a quote as a participant", { skip: !driver }, async t => {
  const browser = await launch();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 840 } });
  const errors: string[] = [];
  page.on("pageerror", err => errors.push(err.message));
  const report = (name: string): TimelineRun => ({
    name, passed: true, packId: "check", coverage: { noEvidence: [], checkedRules: 1, totalRules: 1, ratio: 1 },
    failedGates: [], missingEvidence: [],
    ...observerTimeline(buildBehaviorTrace({ durationSec: 125, simSecondsPerTick: 1, worldEvents: [
      { tick: 0, minute: 439, kind: "arrive", place: "home", agent: "p" },
      { tick: 8, kind: "say", agent: "p", text: "Where is q today?" },
      { tick: 15, kind: "task_end", taskId: "a", agent: "p", action: "make coffee", status: "completed" },
      { tick: 62, kind: "say", agent: "q", text: name + " <i>Hi</i>" },
      { tick: 115, kind: "task_end", taskId: "b", agent: "p", action: "make coffee", status: "completed" },
      { tick: 121, kind: "verb", agent: "p", verb: "take", ok: false, result: "Nothing here." },
    ] })),
  });
  await page.setContent(timelineHtml([report("A"), report("B")]));
  expect(errors).toEqual([]);
  // Long reference counts and short run counts still need a common visual scale.
  for (const width of [390, 728]) {
    await page.setViewportSize({ width, height: 840 });
    const tracks = await page.locator("#compare .track").evaluateAll(nodes => nodes.map(node => {
      const rect = node.getBoundingClientRect();
      return [rect.left, rect.width];
    }));
    expect(tracks.length).toBe(3);
    expect(tracks.every(row => row[0] === tracks[0]?.[0] && row[1] === tracks[0]?.[1])).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.setViewportSize({ width: 390, height: 840 });
  const minute = page.locator("#map button");
  expect(await minute.count()).toBe(3);
  expect(await page.locator("#clock").textContent()).toContain("07:21");
  await minute.nth(2).press("ArrowLeft");
  const events = page.locator("#events");
  expect(await events.textContent()).toContain("B <i>Hi</i>");
  expect(await events.locator("i").count()).toBe(0);
  await page.locator("#compare button").first().click();
  expect(await events.textContent()).toContain("A <i>Hi</i>");
  await minute.first().locator("i").nth(1).click();
  expect(await page.locator("#actor").inputValue()).toBe("q");
  expect(await events.textContent()).toContain("No matching");
  await page.locator("#jump").click();
  expect(await events.textContent()).toContain("Nothing here");
  expect(await page.locator("#lead").textContent()).toContain("completed make coffee twice");
  await page.locator("#first").click();
  expect(await events.locator(".marked time").first().textContent()).toBe("07:19:15");
  await page.locator("#last").click();
  expect(await events.locator(".marked time").first().textContent()).toBe("07:20:55");
  await page.locator("#metric").selectOption({ index: 4 });
  expect(await page.locator("#compare .value").first().textContent()).toBe("—");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});
