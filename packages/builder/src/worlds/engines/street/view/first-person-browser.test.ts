import assert from "node:assert/strict";
import { test } from "vitest";
import { emptyWorkspace } from "@noopolis/model";
import { cityLimit, driver, launchChrome, softwareGl } from "../../../../../scripts/chrome-driver.ts";
import { painted } from "../../../../../scripts/time-driver.ts";
import { openWithWorkspace } from "../../../../../scripts/workspace-driver.ts";
import { amsterdamSociety } from "../../../../simulation/cities/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { shotWorld, vehicleObstacles, type ShotVehicle } from "../layout/street-shot-world.ts";
import type { Vec3 } from "../layout/street-shot.ts";

test("Amsterdam: see through a resident, exit, then walk clear of a facade and a bus", { skip: !driver, timeout: cityLimit(180_000) }, async t => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: softwareGl ? 1 : 2 });
  const project = amsterdamSociety();
  const view = { view: "3d", cityVersion: 2, canvasLayout: 2, focus: project.id, selected: "anneke-de-vries",
    cityAnchor: [0, .33, 0], yaw: 0, tilt: .65, zoom: 0.3, outline: false, inspectorOpen: false, cityTourSeen: true };
  const quality = softwareGl ? "" : "&quality=high";
  const url = new URL(`../../../../../dist/offline.html?page=canvas&project=${project.id}${quality}&capture=landing#world`, import.meta.url);
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] },
    { ["noopolis.view.v2." + project.id]: JSON.stringify(view) });
  await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 120_000 });
  await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached" });
  await page.locator('.orbit-pane[data-map-tiles-pending="0"]').waitFor();
  const pane = page.locator(".orbit-pane"), button = page.locator(".map-dock-camera .first-person");
  const tiles = async (): Promise<string> => `${await pane.getAttribute("data-map-tiles")}/${await pane.getAttribute("data-map-tiles-pending")}`;
  const done = async (mode: string): Promise<void> => {
    await page.locator(`.orbit-pane[data-camera-shot="${mode}"][data-camera-glide="done"]`).waitFor();
    const seen = [await tiles()];
    const watch = setInterval(() => { void tiles().then(now => seen.push(now), () => {}); }, 5_000);
    try { await page.locator('.orbit-pane[data-map-tiles-pending="0"]').waitFor(); }
    catch (error) { throw new Error(`${mode}: tiles held/pending every 5 s: ${seen.join(" ")}`, { cause: error }); }
    finally { clearInterval(watch); }
  };
  const eye = async (): Promise<Vec3> => {
    const xyz = (await pane.getAttribute("data-camera"))!.split(" ").slice(11, 14).map(Number);
    assert.equal(xyz.length, 3);
    return [xyz[0]!, xyz[1]!, xyz[2]!];
  };
  await page.waitForFunction(() => {
    const detail: { items: ShotVehicle[] } = { items: [] };
    window.dispatchEvent(new CustomEvent("noopolis:capture-traffic", { detail }));
    return detail.items.some(v => v.mode === "bus" && v.at);
  }, undefined, { timeout: 60_000 });
  const buses = await page.evaluate(() => {
    const detail: { items: ShotVehicle[] } = { items: [] };
    window.dispatchEvent(new CustomEvent("noopolis:capture-traffic", { detail }));
    return detail.items.filter(v => v.mode === "bus" && v.at);
  });
  const bus = buses[0]?.at;
  assert.ok(bus, "There is a bus in the paused city");
  const zoom = page.locator(".map-dock-camera [data-zoom]");
  const skyScale = await zoom.textContent();
  const clickFirstPerson = async (): Promise<void> => {
    await page.locator(".map-dock").hover();
    await button.click();
  };
  await clickFirstPerson();
  await done("eyes");
  assert.equal(await zoom.textContent(), skyScale, "The sky zoom stays put while the perspective lens moves");
  assert.equal(await pane.getAttribute("data-following"), view.selected);
  assert.equal(await button.getAttribute("aria-pressed"), "true");
  const [x, , z] = (await pane.getAttribute("data-follow-at"))!.split(" ").map(Number);
  const head = await eye();
  assert.ok(Math.hypot(head[0] - x!, head[2] - z!) < .1);
  const before = await pane.getAttribute("data-camera");
  const box = await page.locator("#orbit").boundingBox();
  assert.ok(box);
  const midX = box.x + box.width / 2, midY = box.y + box.height / 2;
  await page.mouse.move(midX, midY);
  await page.mouse.down();
  await page.mouse.move(midX + 80, midY - 30, { steps: 4 });
  await page.mouse.up();
  await painted(page);
  assert.equal(await pane.getAttribute("data-camera-shot"), "eyes");
  assert.notEqual(await pane.getAttribute("data-camera"), before);
  assert.deepEqual(await eye(), head, "Dragging turns the gaze without moving the head");
  await page.mouse.click(midX, midY);
  assert.equal(await pane.getAttribute("data-camera-glide"), "gliding");
  await done("sky");
  await page.keyboard.press("Shift+f");
  await done("walk");
  assert.equal(await pane.getAttribute("data-cutaway"), "home-de-vries");
  await clickFirstPerson();
  await done("sky");

  await page.keyboard.press("Escape");
  await page.locator('.orbit-pane[data-cutaway=""]').waitFor();
  const walk = async (x: number, z: number): Promise<void> => {
    await page.evaluate(detail => window.dispatchEvent(new CustomEvent("noopolis:camera-pose", { detail })),
      { cityAnchor: [x, .33, z], zoom: 50, tilt: .64, yaw: 0, orbitPan: { x: 0, y: 0 } });
    await painted(page);
    await page.keyboard.press("Shift+f");
    await done("walk");
  };
  await walk(-25, 66);
  const start = await eye();
  assert.ok(Math.abs(start[1] - (.33 + 1.65 / 2.4)) < .01, String(start));
  const world = shotWorld(cityMap("amsterdam"));
  await page.keyboard.down("Shift");
  await page.keyboard.down("ArrowRight");
  const path = await pane.evaluate(async el => {
    const frames: Vec3[] = [], start = performance.now();
    do {
      await new Promise(requestAnimationFrame);
      const data = el.dataset["camera"]!.split(" ").map(Number);
      frames.push([data[11]!, data[12]!, data[13]!]);
    } while (performance.now() - start < 2300);
    return frames;
  });
  await page.keyboard.up("ArrowRight");
  await page.keyboard.up("Shift");
  assert.ok(path.every(point => world.open(...point)), "The entire stride stays outside buildings");
  assert.ok(path.at(-1)![0] > start[0] + .1, "The player moved");
  assert.ok(path.at(-1)![0] < start[0] + 3, "The facade stopped the player");
  await page.keyboard.press("Escape");
  await done("sky");

  await walk(bus[0]!, bus[2]!);
  const landing = await eye();
  const obstacles = vehicleObstacles(buses, landing, undefined, { bus: [5.2, .55, 1.45] });
  const street = shotWorld(cityMap("amsterdam"), undefined, obstacles);
  assert.equal(street.open(bus[0]!, landing[1], bus[2]!), false);
  assert.ok(street.open(...landing), "Landing on a bus puts the eye beside it, clear of the walls");
});
