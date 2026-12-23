import assert from "node:assert/strict";
import { test } from "vitest";
import { emptyWorkspace } from "@noopolis/model";
import { amsterdamSociety } from "../src/simulation/cities/index.ts";
import { findPointer, pointerUrl } from "../src/workbench/debug/index.ts";
import { driver, launchChrome } from "./chrome-driver.ts";
import { painted } from "./time-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

type Point = [number, number, number];
// Two footprint edges and the pitched roof plane of Amsterdam's map/11352, in world units.
const picks = [
  { x: 600, y: 500, error: ([x, , z]: Point) => x - 146.1 + (z - 31.9) * 1.5 / 2.3 },
  { x: 900, y: 500, error: ([x, , z]: Point) => x - 144.8 + (z - 33.7) * .9 / 1.3 },
  { x: 1050, y: 250, error: ([x, y, z]: Point) => y - 7.934649 - 1.332205 * (x - 145.305647) + 2.118428 * (z - 33.457381) },
];

// Two city loads and a live tick restore took 37 s together under load on a Mac.
test("three Alt+clicks on one building mark the two walls and roof under the cursor", { skip: !driver, timeout: 90_000 }, async t => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1920, height: 929 } });
  const city = amsterdamSociety(), project = city.id;
  await openWithWorkspace(page, pointerUrl(new URL("../dist/offline.html?page=canvas#amsterdam", import.meta.url).href, {
    version: 1, project, name: "Amsterdam", template: "society-amsterdam",
    pose: { focus: project, yaw: -1.390707, tilt: .95, zoom: 85, pan: [0, 0], anchor: [147, 4, 33] },
  }), { ...emptyWorkspace(), active: project, societies: [city] });
  const panel = page.locator('.debug-pointer[data-restore="done"]');
  await panel.waitFor({ timeout: 60_000 });
  const pane = page.locator('.orbit-pane[data-map-tiles-pending="0"]');
  await pane.waitFor();
  await page.locator(".load-progress").waitFor({ state: "hidden" });
  const space = await pane.locator(".orbit-space").boundingBox();
  assert.ok(space);
  const camera = (await pane.getAttribute("data-camera"))!.split(" ").map(Number);
  const axis = (p: Point, i: number) => camera[3 + i]! + camera[2]! * p.reduce((sum, n, k) => sum + n * camera[5 + i * 3 + k]!, 0);
  const seen = new Set<string>();
  const checkMarker = async (x: number, y: number) => {
    const ring = await page.locator(".debug-marker").boundingBox();
    assert.ok(ring && Math.hypot(ring.x + ring.width / 2 - space.x - x, ring.y + ring.height / 2 - space.y - y) < 2);
  };
  await page.keyboard.down("Alt");
  for (const { x, y, error } of picks) {
    await page.mouse.click(space.x + x, space.y + y);
    await painted(page);
    const { id, at } = JSON.parse((await panel.getAttribute("data-selection"))!) as { id: string; at: Point };
    assert.equal(id, "map/11352");
    seen.add(at.join());
    assert.ok(Math.abs(error(at)) < .01, `${at.join()} is off the surface at ${x},${y}`);
    assert.ok(Math.hypot(axis(at, 0) - x, axis(at, 1) - y) < 2);
    await checkMarker(x, y);
    const row = panel.getByText("At", { exact: true });
    assert.equal(await row.evaluate(el => el.nextElementSibling?.textContent), at.map(n => n.toFixed(2)).join(", "));
  }
  await page.keyboard.up("Alt");
  assert.equal(seen.size, 3);
  await panel.getByRole("button", { name: "Copy" }).click();
  const link = await page.locator(".debug-pointer[data-pointer-url]").getAttribute("data-pointer-url");
  assert.ok(link);
  const saved = findPointer(link)?.pointer.selection;
  assert.ok(saved?.surface && saved.at);
  await page.goto(link);
  await panel.waitFor({ timeout: 60_000 });
  await painted(page);
  const restored = JSON.parse((await panel.getAttribute("data-selection"))!) as { id: string; at: Point };
  assert.equal(restored.id, "map/11352");
  assert.deepEqual(restored.at, saved.at);
  const last = picks.at(-1)!;
  await checkMarker(last.x, last.y);
});
