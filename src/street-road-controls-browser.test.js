import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import test from "node:test";

const driver = process.env.NOOPOLIS_PLAYWRIGHT;
const harness = `
import "../styles/main.css";
import { editorPane } from "./editor-view.js";
import { mountScene } from "./scene-views.js";
import { initialView } from "./page-state.js";
import { canalMetropolis } from "./canal-ward.js";
import { metropolisScene } from "./street-models.js";
import { cityCamera } from "./city-painter.js";

const p = canalMetropolis(1), city = metropolisScene(p), ui = initialView(p);
const physical = city.streetPaths.roads;
const [north, south, west] = physical;
const panel = document.querySelector(".map-panel");
panel.innerHTML = editorPane(p, ui, "world", null);
const canvas = panel.querySelector("#orbit"), space = canvas.parentElement;
if (window.useSoftware) {
  const context = canvas.getContext.bind(canvas);
  canvas.getContext = (kind, args) => kind === "2d" ? context(kind, args) : null;
} else if (!canvas.getContext("webgl", { antialias: true, alpha: true })) throw Error("WebGL unavailable");
const inspected = [];
const graph = mountScene(canvas, p, ui, id => inspected.push(id), { focusChanged() {}, visitScene() {} });
const camera = () => cityCamera(city.bounds, city.height, ui, space.clientWidth, space.clientHeight, ui.cityPlan);
const events = [];
panel.addEventListener("noopolis-road-change", e => events.push({ ...e.detail, fromCanvas: e.target === canvas }));
const admitted = [north.id, south.id];
function observe(closure, nextPass = false) {
  graph.setLiveFrame({ tick: 12, agents: [], ...(closure && { roadSections: admitted, closedRoads: closure, roadsNextPass: nextPass }) });
}
function canvasPoint(p) {
  const at = camera().project(p), box = space.getBoundingClientRect();
  return { x: box.left + at.x, y: box.top + at.y };
}
function center(road) {
  const a = road.points[0], b = road.points.at(-1);
  return canvasPoint(a.map((n, i) => (n + b[i]) / 2));
}
async function snapshot() {
  await document.fonts.ready;
  await new Promise(resolve => requestAnimationFrame(resolve));
  graph.draw();
  const view = camera();
  const copy = document.createElement("canvas");
  copy.width = canvas.width; copy.height = canvas.height;
  const ctx = copy.getContext("2d");
  ctx.drawImage(canvas, 0, 0);
  return { pixels: ctx.getImageData(0, 0, copy.width, copy.height).data,
    view: [copy.width, copy.height, view.scale, view.ox, view.oy, ...view.right, ...view.down, ...view.front] };
}
let image;
const firstBuilding = [...city.buildings.values()].find(b => b.kind !== "park");
window.pilot = {
  admitted, target: south.id, label: south.label, events, observedBuildings: inspected, observe, center: () => center(south),
  roof: () => canvasPoint([firstBuilding.x, firstBuilding.shell.base + firstBuilding.shell.height, firstBuilding.z]),
  unavailable: () => center(west), baseline: async () => { image = await snapshot(); },
  reject: () => canvas.dispatchEvent(new CustomEvent("noopolis-road-error", { detail: { id: south.id, message: "Road update declined." } })),
  async difference() {
    const { pixels: next, view } = await snapshot(), mid = canvas.width / 2;
    if (view.some((n, i) => n !== image.view[i])) throw Error("Road edit moved or resized the camera: " + JSON.stringify([image.view, view]));
    const before = image.pixels;
    let left = 0, right = 0;
    for (let i = 0; i < next.length; i += 4) {
      if (next[i] === before[i] && next[i+1] === before[i+1] && next[i+2] === before[i+2] && next[i+3] === before[i+3]) continue;
      if ((i / 4) % canvas.width < mid) left++; else right++;
    }
    return [left, right];
  },
};`;

test("World closes a clicked physical road while paused and reopens it by name", { skip: !driver, timeout: 45000 }, async t => {
  const [{ chromium }, { build }] = await Promise.all([import(driver), import("esbuild")]);
  const script = await build({
    stdin: { contents: harness, resolveDir: fileURLToPath(new URL(".", import.meta.url)) },
    bundle: true, write: false, outdir: "out", format: "iife", logLevel: "silent",
    loader: { ".webp": "dataurl", ".svg": "dataurl", ".woff2": "dataurl", ".woff": "dataurl" },
  });
  const file = ext => script.outputFiles.find(f => f.path.endsWith(ext)).text;
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  t.after(() => browser.close());
  for (const mobile of [false, true]) await t.test(mobile ? "touch and software painter" : "keyboard, mouse and WebGL", async t => {
    const page = await browser.newPage({ hasTouch: mobile, viewport: mobile ? { width: 390, height: 700 } : { width: 1000, height: 720 },
      reducedMotion: "reduce", deviceScaleFactor: 1 });
    t.after(() => page.close());
    page.setDefaultTimeout(3500);
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.context().setOffline(true);
    await page.setContent('<style>' + file(".css") + '</style><div class="editor-deck" data-view="3d" style="position:fixed;inset:0">' +
      '<section class="map-panel" data-pane="world" aria-label="World view"></section></div>');
    await page.evaluate(value => { window.useSoftware = value; }, mobile);
    await page.addScriptTag({ content: file(".js") });
    const button = name => page.getByRole("button", { name, exact: true });
    const roads = button("Roads"), pane = page.locator(".orbit-pane");
    const controls = page.getByRole("region", { name: "Road controls" });
    const status = controls.getByRole("status"), select = controls.getByRole("combobox", { name: "Road section" });
    const ack = ids => page.evaluate(values => window.pilot.observe(values), ids);
    const intents = () => page.evaluate(() => window.pilot.events);
    const target = await page.evaluate(() => ({ id: window.pilot.target, name: window.pilot.label, admitted: window.pilot.admitted }));
    const press = async ctl => { if (mobile) await ctl.tap(); else { await ctl.focus(); await ctl.press("Enter"); } };

    await ack(null);
    assert.equal(await roads.count(), 0);
    await ack([]);
    await button("Street plan").click();
    await page.evaluate(() => window.pilot.baseline());
    await press(roads);
    assert.equal(await select.evaluate(el => el === document.activeElement), true);
    assert.deepEqual(await select.locator("option").evaluateAll(a => a.map(x => x.value)), target.admitted);
    const box = await controls.boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= page.viewportSize().width);
    const hit = async p => { if (mobile) await page.touchscreen.tap(p.x, p.y); else await page.mouse.click(p.x, p.y); };
    await hit(await page.evaluate(() => window.pilot.unavailable()));
    assert.deepEqual(await intents(), []);
    const pt = await page.evaluate(() => window.pilot.center());
    await hit(pt);
    assert.equal(await select.inputValue(), target.id);
    assert.equal(await status.getAttribute("data-state"), "pending");
    assert.equal(await button("Close road").isDisabled(), true);
    await hit(pt);
    assert.deepEqual(await intents(), [{ id: target.id, closed: true, fromCanvas: true }]);
    assert.equal(await pane.getAttribute("data-closed-roads"), "0");
    await ack([target.id]);
    assert.equal(await status.textContent(), target.name + " is closed.");
    await page.evaluate(id => window.pilot.observe([id], true), target.id);
    assert.equal(await status.textContent(), target.name + " will be closed on the next pass.");
    await ack([target.id]);
    assert.equal(await status.textContent(), target.name + " is closed.");
    assert.equal(await pane.getAttribute("data-live-tick"), "12");
    assert.equal(await pane.getAttribute("data-closed-roads"), "1");
    if (mobile) await button("Close road controls").tap(); else await page.keyboard.press("Escape");
    assert.equal(await controls.isVisible(), false);
    assert.equal(await roads.evaluate(el => el === document.activeElement), true);
    const differences = await page.evaluate(() => window.pilot.difference());
    assert.ok(differences.every(v => v >= 8), JSON.stringify(differences));
    t.diagnostic("Changed canvas pixels at the two ends of the closed block: " + differences.join(", "));
    await ack(null);
    assert.equal(await roads.count(), 0);
    assert.deepEqual(await page.evaluate(() => window.pilot.difference()), [0, 0]);
    await ack([target.id]);
    await hit(pt);
    assert.equal((await intents()).length, 1);

    await press(roads);
    await select.selectOption(target.admitted[0]);
    await select.selectOption(target.id);
    await press(button("Reopen road"));
    assert.equal(await status.getAttribute("data-state"), "pending");
    await page.evaluate(() => window.pilot.reject());
    assert.equal(await status.textContent(), "Road update declined.");
    await press(button("Reopen road"));
    if (!mobile) {
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.ok(await controls.evaluate(el => el.contains(document.activeElement)), "A pending action must keep Escape inside the road panel");
      const count = (await intents()).length;
      await page.keyboard.press("Enter");
      assert.equal((await intents()).length, count, "A held or repeated Enter must not send another request");
    }
    await ack([]);
    assert.equal(await status.textContent(), target.name + " is open.");
    assert.equal(await pane.getAttribute("data-live-tick"), "12");
    if (mobile) await button("Close road controls").tap(); else await page.keyboard.press("Escape");
    assert.equal(await controls.isVisible(), false);
    assert.equal(await roads.evaluate(el => el === document.activeElement), true);
    assert.deepEqual(await page.evaluate(() => window.pilot.difference()), [0, 0]);
    if (!mobile) {
      await button("Street plan").click();
      await press(roads);
      const point = await page.evaluate(() => window.pilot.center());
      await page.mouse.move(point.x, point.y);
      await pane.locator(".city-tip").filter({ hasText: target.name }).waitFor();
      await page.mouse.down(); await page.mouse.move(point.x + 9, point.y + 7); await page.mouse.up();
      assert.equal((await intents()).length, 3, "Panning must never close a road");
      await hit(await page.evaluate(() => window.pilot.center()));
      assert.equal(await status.getAttribute("data-state"), "pending");
      await ack([target.id]);
      assert.deepEqual((await intents()).at(-1), { id: target.id, closed: true, fromCanvas: true });
      if (process.env.NOOPOLIS_LIVE_ARTIFACTS) {
        await mkdir(process.env.NOOPOLIS_LIVE_ARTIFACTS, { recursive: true });
        await page.screenshot({ path: process.env.NOOPOLIS_LIVE_ARTIFACTS + "/road-closure.png" });
      }
      await page.keyboard.press("Escape");
      await button("Street plan").click();
      await hit(await page.evaluate(() => window.pilot.roof()));
      assert.ok(await page.evaluate(() => window.pilot.observedBuildings.length), "Buildings must open normally with Roads closed");
    }
    await ack(null);
    assert.equal(await roads.count(), 0);
    assert.deepEqual(errors, []);
  });
});
