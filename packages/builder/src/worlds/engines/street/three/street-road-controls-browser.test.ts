import { openIntervene } from "../../../../../scripts/world-toolbox-driver.ts";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, test } from "vitest";
import type { Browser, Locator } from "playwright-core";
import { must } from "../../../shared/layout/layout-test-support.ts";

// The pilot the harness page exposes: the road and walkway sections it drew and the ways to drive and read them.
interface Section { id: string; label: string }
interface Point { x: number; y: number }
interface RoadEvent { id: string; closed: boolean; fromCanvas: boolean }
interface Pilot {
  sections: Section[];
  events: RoadEvent[];
  observedBuildings: string[];
  observe(closure: string[] | null, nextPass?: boolean): void;
  at(id: string): Point;
  underAwning(): { point: Point; covered: boolean };
  camera(): number[];
  roof(): Point;
  unavailable(): Point;
  baseline(): Promise<void>;
  reject(id: string): void;
  colors(id: string, fractions?: number[]): Promise<number[][]>;
  difference(): Promise<[number, number]>;
}
declare global { interface Window { pilot: Pilot; useSoftware?: boolean } }

const driver = process.env.NOOPOLIS_PLAYWRIGHT;
const harness = `
import "../../../../../styles/main.css";
import { renderWorldPane } from "../../../../workbench/world-pane/index.ts";
import {mountScene} from "../../../manifest.ts";
import { initialView } from "../../../../workbench/shared/index.ts";
import {canalMetropolis} from "../../../../simulation/catalog/canal-ward.ts";
import {drawnMetropolisScene as metropolisScene} from "./street-drawing.ts";
import { sceneCamera as cityCamera } from "../../../shared/layout/scene-camera.ts";
import {streetFaceDepth} from "./street-vehicle-picking.ts";

const p = canalMetropolis(2), city = metropolisScene(p), ui = initialView(p);
const physical = city.streetPaths.roads;
const [north, south, west] = physical;
const entrance = city.streetPaths.walkways.find(s => s.label === "Lockside apartments · entrance");
const panel = document.querySelector(".map-panel");
renderWorldPane(panel, p, ui.focus);
const canvas = panel.querySelector("#orbit"), space = canvas.parentElement;
if (window.useSoftware) {
  const context = canvas.getContext.bind(canvas);
  canvas.getContext = (kind, args) => kind === "2d" ? context(kind, args) : null;
} else if (!document.createElement("canvas").getContext("webgl2")) throw Error("WebGL unavailable");
const inspected = [];
const graph = mountScene(canvas, p, ui, id => inspected.push(id), { focusChanged() {}, visitScene() {} });
const camera = () => cityCamera(city.bounds, city.height, ui, space.clientWidth, space.clientHeight, ui.cityPlan);
const paths = city.streetPaths.walkways.filter(s => s.surface === "sidewalk").slice(0, 2);
const sections = [north, south, ...paths, entrance];
const events = [];
panel.addEventListener("noopolis-road-change", e => events.push({ ...e.detail, fromCanvas: e.target === canvas }));
const admitted = sections.map(s => s.id);
function observe(closure, nextPass = false) {
  graph.setLiveFrame({ tick: 12, agents: [], ...(closure && { roadSections: admitted, closedRoads: closure, roadsNextPass: nextPass }) });
}
function canvasPoint(p) {
  const at = camera().project(p), box = space.getBoundingClientRect();
  return { x: box.left + at.x, y: box.top + at.y };
}
function within(section, t = .5) {
  const a = section.points[0], b = section.points.at(-1);
  return a.map((n, i) => n + (b[i] - n) * t + (i === 1 ? .05 : 0));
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
  sections: sections.map(({id,label}) => ({id,label})), events, observedBuildings: inspected, observe,
  at: id => canvasPoint(within(sections.find(s => s.id === id))),
  underAwning() {
    const [door, curb] = entrance.points;
    const at = within(entrance, .8 / Math.hypot(curb[0] - door[0], curb[2] - door[2]));
    const view = camera(), { x, y, depth } = view.project(at);
    const building = city.places.get("home-alder").building;
    const covered = city.mesh.owners.get(building.id).faces.some(face => streetFaceDepth(face, view, x, y) > depth + 1);
    return { point: canvasPoint(at), covered };
  },
  camera: () => [ui.orbitPan.x,ui.orbitPan.y,ui.yaw],
  roof: () => canvasPoint([firstBuilding.x, firstBuilding.shell.base + firstBuilding.shell.height, firstBuilding.z]),
  unavailable: () => canvasPoint(within(west)), baseline: async () => { image = await snapshot(); },
  reject: id => canvas.dispatchEvent(new CustomEvent("noopolis-road-error", { detail: { id, message: "Change declined." } })),
  async colors(id, fractions = [.17, .5, .83]) {
    const sample = await snapshot(), ratio = canvas.width / space.clientWidth, section = sections.find(s => s.id === id);
    return fractions.map(t => {
      const p = camera().project(within(section,t)), k = (Math.floor(p.y*ratio)*canvas.width + Math.floor(p.x*ratio))*4;
      return [...sample.pixels.slice(k,k+4)];
    });
  },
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

describe.skipIf(!driver)("direct street tools preview and toggle the physical road or walkway under the pointer", () => {
  let browser: Browser, file: (ext: string) => string;
  beforeAll(async () => {
  const [{ chromium }, { build }] = await Promise.all([import(driver ?? "playwright-core") as Promise<typeof import("playwright-core")>, import("esbuild")]);
  const script = await build({
    stdin: { contents: harness, resolveDir: fileURLToPath(new URL(".", import.meta.url)) },
    bundle: true, write: false, outdir: "out", format: "iife", logLevel: "silent",
    loader: { ".webp": "dataurl", ".svg": "dataurl", ".woff2": "dataurl", ".woff": "dataurl" },
  });
  file = (ext: string) => must(script.outputFiles.find(f => f.path.endsWith(ext))).text;
  browser = await chromium.launch({ channel: "chrome", headless: true });
  return () => browser.close();
  }, 45000);
  for (const mobile of [false, true]) test(mobile ? "touch and software painter" : "keyboard, mouse and WebGL", { timeout: 45000 }, async t => {
    const page = await browser.newPage({ hasTouch: mobile, viewport: mobile ? { width: 390, height: 700 } : { width: 1000, height: 720 },
      reducedMotion: "reduce", deviceScaleFactor: 1 });
    t.onTestFinished(() => page.close());
    page.setDefaultTimeout(3500);
    const errors: string[] = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.context().setOffline(true);
    await page.setContent('<style>' + file(".css") + '</style><div class="editor-deck" data-view="3d" style="position:fixed;inset:0">' +
      '<section class="map-panel" data-pane="world" aria-label="World view"></section></div>');
    await page.evaluate((value: boolean) => { window.useSoftware = value; }, mobile);
    await page.addScriptTag({ content: file(".js") });
    // Road tools live under Intervene and the street plan beside the camera; state reads include a closed list.
    const button = (name: string) => page.getByRole("button", { name, exact: true, includeHidden: true });
    const plan = () => button("Street plan").click();
    const pane = page.locator(".orbit-pane"), road = button("Close road"), walk = button("Close walkway");
    const status = page.getByRole("status", { name: "Street edit status" });
    const ack = (ids: string[] | null, nextPass = false) => page.evaluate(([a, b]: [string[] | null, boolean]) => window.pilot.observe(a, b), [ids, nextPass] as [string[] | null, boolean]);
    const intents = (): Promise<RoadEvent[]> => page.evaluate(() => window.pilot.events);
    const named = await page.evaluate(() => window.pilot.sections);
    const section = (i: number): Section => must(named[i]);
    const north = section(0), south = section(1), pathA = section(2), pathB = section(3), entrance = section(4);
    const at = (id: string) => page.evaluate((value: string) => window.pilot.at(value), id);
    const colors = (id: string) => page.evaluate((value: string) => window.pilot.colors(value), id);
    const click = async (p: Point) => { if (mobile) await page.touchscreen.tap(p.x,p.y); else await page.mouse.click(p.x,p.y); };
    // The list folds away after a pick, so the whole street stays reachable beside the toolbox.
    const activate = async (btn: Locator) => { await openIntervene(page); if (mobile) await btn.tap(); else await btn.click(); await openIntervene(page, false); };
    const hover = async (s: Section) => { const p = await at(s.id); await page.mouse.move(p.x,p.y); await highlight(s.id); };
    async function highlight(id: string | null) {
      await page.waitForFunction((id: string | null) => (document.querySelector<HTMLElement>(".orbit-pane")?.dataset["highlightedSection"] || null) === id, id);
    }
    await ack(null);
    assert.equal(await road.count(), 0); assert.equal(await walk.count(), 0);
    await ack([]);
    await plan();
    await page.evaluate(() => window.pilot.baseline());
    await activate(road);
    assert.equal(await road.getAttribute("aria-pressed"), "true");
    assert.equal(await pane.getAttribute("data-street-tool"), "road");
    assert.equal(await page.getByRole("combobox", { name: "Road section" }).count(), 0);
    await click(await page.evaluate(() => window.pilot.unavailable()));
    await click(await at(pathA.id));
    assert.deepEqual(await intents(), []);
    {
      const a = await colors(north.id), b = await colors(south.id);
      await hover(north);
      assert.ok((await colors(north.id)).every((v,i) => v.some((n,j) => n !== a[i]?.[j])), "Preview spans the entire first road");
      await hover(south);
      assert.deepEqual(await colors(north.id), a);
      assert.ok((await colors(south.id)).every((v,i) => v.some((n,j) => n !== b[i]?.[j])), "Preview follows the next road");
      await openIntervene(page); await road.hover(); await highlight(null);
      assert.deepEqual(await page.evaluate(() => window.pilot.difference()), [0,0]);
    }
    const p = await at(south.id);
    await click(p);
    assert.equal(await status.getAttribute("data-state"), "pending");
    await click(p);
    assert.deepEqual(await intents(), [{ id: south.id, closed:true, fromCanvas:true }]);
    const beforeClosed = await colors(south.id);
    await ack([south.id], true);
    assert.ok(String(await status.textContent()).includes("closed on the next pass"));
    await ack([south.id]);
    assert.ok(String(await status.textContent()).includes("is closed."));
    assert.notDeepEqual(await colors(south.id), beforeClosed);
    assert.equal(await pane.getAttribute("data-closed-roads"), "1");
    assert.equal(await pane.getAttribute("data-closed-walkways"), "0");
    assert.equal(await pane.getAttribute("data-live-tick"), "12");
    await activate(road);
    assert.equal(await pane.getAttribute("data-street-tool"), null);
    const barricades = await page.evaluate(() => window.pilot.difference());
    assert.ok(barricades.every(n => n >= 8), JSON.stringify(barricades));
    await click(p); assert.equal((await intents()).length, 1);

    await activate(walk);
    await click(p); assert.equal((await intents()).length, 1);
    {
      const before = await colors(pathA.id), shelter = (id: string) => page.evaluate((id: string) => window.pilot.colors(id,[.22]), id);
      const hidden = await shelter(pathA.id);
      await hover(pathA);
      assert.ok((await colors(pathA.id)).every((v,i) => v.some((n,j) => n !== before[i]?.[j])), "Preview spans the entire sidewalk");
      assert.deepEqual(await shelter(pathA.id), hidden, "The street furniture in front of the path stays visible");
      await hover(pathB); assert.deepEqual(await colors(pathA.id), before);
      await openIntervene(page); await walk.hover(); await highlight(null);
    }
    await click(await at(pathB.id)); await ack([south.id, pathB.id]);
    assert.equal(await pane.getAttribute("data-closed-walkways"), "1");
    assert.equal(await pane.getAttribute("data-closed-roads"), "1");
    assert.equal((await intents()).at(-1)?.id, pathB.id);
    if (!mobile) {
      await page.keyboard.press("ArrowLeft"); await highlight(pathA.id);
      await page.keyboard.press("ArrowRight"); await highlight(pathB.id);
      const count = (await intents()).length;
      await page.keyboard.press("Enter"); await page.keyboard.press("Enter");
      await page.evaluate(() => new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
      assert.equal((await intents()).length, count + 1);
      assert.equal(await status.getAttribute("data-state"), "pending");
      await page.evaluate((id: string) => window.pilot.reject(id), pathB.id);
      assert.equal(await status.getAttribute("data-state"), "error");
      await page.keyboard.press("Enter");
    } else await click(await at(pathB.id));
    await ack([south.id]);
    assert.equal(await pane.getAttribute("data-closed-walkways"), "0");
    if (!mobile) {
      await page.keyboard.press("Escape");
      assert.ok(await walk.evaluate((el: Element) => el === document.activeElement));
    }
    await activate(road);
    await click(await at(south.id)); await ack([]);
    assert.equal(await pane.getAttribute("data-live-tick"), "12");
    await activate(road);
    assert.deepEqual(await page.evaluate(() => window.pilot.difference()), [0,0]);
    await activate(walk);
    const beforeEntrance = (await intents()).length;
    const awning = await page.evaluate(() => window.pilot.underAwning());
    assert.ok(awning.covered, "The entrance canopy is above the chosen patch of walkway");
    await click(awning.point);
    assert.equal((await intents()).length, beforeEntrance, "The plan cannot select an entrance through its awning");
    await plan();
    await hover(entrance); await click(await at(entrance.id)); await ack([entrance.id]);
    assert.deepEqual((await intents()).at(-1), { id: entrance.id, closed: true, fromCanvas: true });
    assert.ok(String(await status.textContent()).includes("Lockside apartments · entrance is closed."));
    await click(await at(entrance.id)); await ack([]);
    assert.deepEqual((await intents()).at(-1), { id: entrance.id, closed: false, fromCanvas: true });
    await activate(walk); await plan();
    if (!mobile) {
      await plan(); await activate(road); await hover(south);
      const position = await at(south.id), count = (await intents()).length;
      const first = await page.evaluate(() => window.pilot.camera());
      await page.mouse.down(); await page.mouse.move(position.x + 22,position.y + 16,{steps:4});
      await page.waitForFunction((first: number[]) => window.pilot.camera().some((n,i) => n !== first[i]), first);
      await highlight(south.id);
      // The render fills the page, so leaving it means moving onto a floating tool.
      const off = must(await page.locator(".city-search").boundingBox());
      await page.mouse.move(off.x + off.width / 2, off.y + off.height / 2, { steps: 3 }); await highlight(null);
      await page.mouse.move(position.x + 22, position.y + 16, { steps: 3 }); await highlight(south.id);
      await page.mouse.up();
      assert.equal((await intents()).length, count, "Dragging on a highlighted section only moves the camera");
      const origin = await at(south.id), yaw = await page.evaluate(() => window.pilot.camera()[2]);
      await page.mouse.move(origin.x, origin.y); await page.keyboard.down("Meta"); await page.mouse.down();
      await page.mouse.move(origin.x + 18, origin.y + 7, { steps: 4 });
      await page.waitForFunction((old: number | undefined) => window.pilot.camera()[2] !== old, yaw);
      await page.mouse.up(); await page.keyboard.up("Meta");
      assert.equal((await intents()).length, count, "Orbiting never edits the road beneath the drag");
      await hover(south);
      await click(await at(south.id)); await ack([south.id]);
      if (process.env.NOOPOLIS_LIVE_ARTIFACTS) {
        await mkdir(process.env.NOOPOLIS_LIVE_ARTIFACTS, { recursive:true });
        await page.screenshot({ path: process.env.NOOPOLIS_LIVE_ARTIFACTS + "/road-closure.png" });
      }
      await page.keyboard.press("Escape"); await plan();
      await click(await page.evaluate(() => window.pilot.roof()));
      assert.ok(await page.evaluate(() => window.pilot.observedBuildings.length));
    }
    await ack(null);
    assert.equal(await road.count(), 0); assert.equal(await walk.count(), 0);
    assert.deepEqual(errors, []);
  });
});
