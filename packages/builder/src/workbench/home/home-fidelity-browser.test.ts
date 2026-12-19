// The V33 home with the design's saved projects: each card's words and picture come from the project, the open
// project's World settings and Session settings open its outline and its run setup, the first Tab stop shows its
// ring, the library lays the six saved projects on the board's card boxes, and every footer link and delete button
// takes a 44 px touch.
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "vitest";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";
import { designWorkspace } from "./home-fixtures-test-support.ts";

// NOOPOLIS_DIST tests another build folder, as serveDist does.
const dist = process.env["NOOPOLIS_DIST"];
const home = (dist ? pathToFileURL(path.resolve(dist, "offline.html")) : new URL("../../../dist/offline.html", import.meta.url)).href;

test("the home shows the design's projects from their data and opens the open project's settings", { skip: !driver, timeout: 120_000 }, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  await openWithWorkspace(page, home, designWorkspace());
  await page.getByRole("heading", { name: "Build a world. Watch it unfold." }).waitFor();
  const cards = page.locator(".v33h-cards .v33h-card");
  assert.deepEqual(await cards.evaluateAll((all) => all.map((card) => [
    card.querySelector("b")?.textContent, card.querySelector("small")?.textContent, card.querySelector<HTMLElement>(".v33h-art")?.dataset["art"],
  ])), [["Amsterdam", "Society · 63 people", "society"], ["Canal Studio", "Team · 6 desks", "team"], ["Winter study", "Amsterdam · Jan 18", "study"]]);
  // The board's pictures (Amsterdam's labelled map, the studio robots, the household on the canal): three, all drawn.
  const pictures = await cards.locator(".v33h-art").evaluateAll((all) => all.map((art) => getComputedStyle(art).backgroundImage));
  assert.ok(pictures.every((picture) => picture.startsWith("url(")), "every card has its picture");
  assert.equal(new Set(pictures).size, 3, "a picture each");
  assert.equal(await page.getByRole("link", { name: "GitHub", exact: true }).getAttribute("href"), "https://github.com/noopolis");

  // The first Tab stop is the logo link, ringed; every footer item is a 44 px target.
  await page.keyboard.press("Tab");
  assert.deepEqual(await page.evaluate(() => [document.activeElement?.getAttribute("aria-label"), getComputedStyle(document.activeElement!).outlineStyle]),
    ["Noopolis home", "solid"]);
  for (const box of await page.locator(".v33h-footer > *").evaluateAll((all) => all.map((each) => each.getBoundingClientRect().toJSON() as DOMRect)))
    assert.ok(box.width >= 44 && box.height >= 44, JSON.stringify(box));

  // Open saved reaches the library; a delete button takes touches 7 px beyond its 30 px face.
  await page.locator(".v33h-footer").getByRole("button", { name: "Open saved", exact: true }).click();
  // The library holds the design's six saved projects on the board's two rows of card boxes; our picks follow
  // under their own heading, below the last saved card.
  const picksHeading = page.getByRole("heading", { name: "Our picks", exact: true });
  await picksHeading.waitFor();
  const saved = page.getByRole("list", { name: "All simulations" }).locator(".v33h-card");
  assert.deepEqual(await saved.evaluateAll((all) => all.map((card) => {
    const { x, y, width, height } = card.getBoundingClientRect();
    return [card.querySelector("b")?.textContent, ...[x, y, width, height].map(Math.round)];
  })), [
    ["Amsterdam", 190, 205, 344, 197], ["Canal Studio", 548, 205, 344, 197], ["Winter study", 906, 205, 344, 197],
    ["Morning events", 190, 417, 344, 197], ["Bank counters", 548, 417, 344, 197], ["Canal Hardware", 906, 417, 344, 197],
  ]);
  const picksTop = (await picksHeading.boundingBox())!.y;
  assert.ok(picksTop > 417 + 197, "our picks start below the saved projects");
  const trash = (await page.locator(".v33h-trash").first().boundingBox())!;
  assert.equal(await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.classList.contains("v33h-trash"), [trash.x - 6, trash.y + trash.height / 2]), true);
  await page.getByRole("button", { name: "‹ My projects" }).click();

  await page.getByRole("link", { name: "World settings", exact: true }).click();
  await page.waitForURL(/panel=outline/);
  await page.getByRole("complementary", { name: "Project outline" }).getByRole("region", { name: "World settings" }).waitFor();
  await page.goBack();
  await page.getByRole("link", { name: "Session settings", exact: true }).click();
  await page.waitForURL(/panel=session/);
  await page.getByRole("region", { name: "Session settings" }).waitFor();

  // Saved Amsterdam starts at 02:29:45. Paused at tick 0, the designed Start tile and the dock's elapsed clock name
  // the same minute, before and after a reload.
  const startAndDock = async (): Promise<[string | null, string | null]> => {
    const dock = page.locator('.live-dock[data-live-tick="0"][aria-busy="false"]');
    await dock.getByText("Paused", { exact: true }).waitFor({ timeout: 60_000 });
    return [await page.locator(".v33-session-tile", { has: page.locator("dt", { hasText: /^Start$/ }) }).locator("dd b").textContent(), (await dock.locator(".live-time").textContent())?.trim() ?? null];
  };
  assert.deepEqual(await startAndDock(), ["02:29", "02:29"]);
  await page.reload();
  await page.getByRole("region", { name: "Session settings" }).waitFor();
  assert.deepEqual(await startAndDock(), ["02:29", "02:29"]);
});
