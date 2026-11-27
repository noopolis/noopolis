import assert from "node:assert/strict";
import test from "node:test";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

// Mounts the real world engines in headless Chrome and reads their own canvases.
// Set NOOPOLIS_LIVE_ARTIFACTS to a local folder to keep the rendered pages as PNG files.
const driver = process.env.NOOPOLIS_PLAYWRIGHT;
const artifacts = process.env.NOOPOLIS_LIVE_ARTIFACTS;
const options = { skip: !driver, timeout: 90000 };

const harness = `
import "../styles/main.css";
import { editorPane } from "./editor-view.js";
import { mountScene } from "./scene-views.js";
import { initialView } from "./page-state.js";
import { drawIcons } from "./visuals.js";
import { canalMetropolis, canalWard } from "./canal-ward.js";
import { romanEmpire } from "./roman-empire-preset.js";
import { summitWorld } from "./summit-worlds.js";

const designs = {
  city: () => canalWard(3),
  "small-canal": () => canalMetropolis(1),
  metropolis: () => {
    const design = canalWard(2);
    design.people[0].teamIds.push("home-amber");
    return { ...design, sceneRenderer: "metropolis" };
  },
  "roman-empire": romanEmpire,
  building: () => ({ ...canalWard(3), sceneRenderer: "building" }),
  summit: () => summitWorld("G7"),
  hierarchy: () => ({ ...canalWard(3), sceneRenderer: "hierarchy" }),
};
window.mountWorld = (kind) => {
  const project = designs[kind](), ui = initialView(project);
  const panel = document.querySelector("[data-pane=world]");
  panel.innerHTML = editorPane(project, ui, "world", null);
  drawIcons(panel);
  let graph;
  const inspect = (id) => { ui.selected = id; graph?.select?.(); graph?.draw(); };
  graph = mountScene(panel.querySelector("#orbit"), project, ui, inspect, { focusChanged() {}, visitScene() {} });
  window.world = { graph, project, ui };
  return {
    skin: panel.querySelector(".orbit-pane").dataset.skin,
    people: project.people.map((p) => ({ id: p.id, teamIds: p.teamIds })),
    groups: project.teams.map((t) => ({ id: t.id, parentId: t.parentId, type: t.groupType })),
  };
};
// Share of overlay pixels that carry any paint, and how many seat labels are showing.
window.readWorld = () => {
  const pane = document.querySelector(".orbit-pane"), layer = pane.querySelector(".live-world-layer");
  let painted = 0, total = 0;
  if (layer) {
    const data = layer.getContext("2d").getImageData(0, 0, layer.width, layer.height).data;
    total = data.length / 4;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 8) painted++;
  }
  return {
    layer: !!layer, share: total ? painted / total : 0,
    order: [...pane.querySelector(".orbit-space").children].map((el) => el.id || el.classList[0]),
    live: pane.dataset.live || null, tick: pane.dataset.liveTick || null, agents: Number(pane.dataset.liveAgents || 0),
    status: pane.querySelector(".live-world-status")?.textContent || null,
    seats: [...pane.querySelectorAll(".city-resident:not([hidden])")].map((el) => el.dataset.orbitId),
    dimmed: [...pane.querySelectorAll(".orbit-hit.live-away")].map((el) => el.dataset.orbitId),
    cutaway: pane.dataset.cutaway || "",
  };
};
`;

async function open(t) {
  const [{ chromium }, { build }] = await Promise.all([import(driver), import("esbuild")]);
  const bundle = await build({
    stdin: { contents: harness, resolveDir: fileURLToPath(new URL(".", import.meta.url)), sourcefile: "live-harness.js" },
    bundle: true, write: false, outdir: "out", format: "iife", logLevel: "silent",
    loader: { ".webp": "dataurl", ".svg": "dataurl", ".woff2": "dataurl", ".woff": "dataurl" },
  });
  const file = (ext) => bundle.outputFiles.find((f) => f.path.endsWith(ext)).text;
  const browser = await chromium.launch({ headless: true, channel: "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1180, height: 780 }, reducedMotion: "reduce" });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, []));
  await page.context().setOffline(true);
  await page.setContent(
    '<!doctype html><html><head><style>' + file(".css") + '</style></head><body>' +
    '<div class="editor-deck" data-view="3d" style="position:fixed;inset:0">' +
    '<section class="map-panel" data-pane="world" aria-label="World view"></section></div></body></html>');
  await page.addScriptTag({ content: file(".js") });
  return page;
}
async function keep(page, name) {
  if (!artifacts) return;
  await mkdir(artifacts, { recursive: true });
  await writeFile(artifacts + "/" + name + ".png", await page.screenshot());
}
const frame = (page, value) => page.evaluate((f) => window.world.graph.setLiveFrame(f), value);
const read = (page) => page.evaluate(() => window.readWorld());
// The street mesh as drawn by WebGL, read in the same task as its draw.
const mesh = (page) => page.evaluate(() => { window.world.graph.draw(); return document.querySelector("#orbit").toDataURL(); });
const storm = { cloud: 0.9, rain: 0.9, wet: 0.9, sun: 0.1, wind: 0.8, direction: 90 };
const fair = { cloud: 0.15, rain: 0, wet: 0, sun: 1, wind: 0.2, direction: 200 };

test("a recorded city day lights the same streets and windows through dusk and a rainy night", options, async t => {
  const [{ canalMetropolis }, { projectFiles }, { engineModule }] = await Promise.all([
    import("./canal-ward.js"), import("./spawnfile.js"), import("./live-engine.js"),
  ]);
  const { createSession, sessionInput } = await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"));
  const design = canalMetropolis(1);
  design.liveWeather = { mode: "scripted", pattern: ["sun", "rain"], interval: 8 };
  const input = sessionInput(projectFiles(design)), session = createSession(input);
  const frames = Array.from({ length: input.settings.ticks }, () => session.step().frame);
  const day = frames.find(f => f.daylight.minute >= 720 && f.daylight.minute < 800 && f.weather.sun > .7);
  const dusk = frames.find(f => f.daylight.phase === "dusk" && f.daylight.light < .6 && f.daylight.light > .35);
  const night = frames.find(f => f.daylight.phase === "night" && f.weather.rain > .8 && f.weather.wet > .65);
  assert.ok(day && dusk && night);
  const page = await open(t);
  await page.evaluate(() => window.mountWorld("small-canal"));
  const readings = [];
  for (const sample of [day, dusk, night]) {
    await frame(page, sample);
    readings.push(await page.evaluate(() => {
      window.world.graph.draw();
      const original = document.querySelector("#orbit"), copy = document.createElement("canvas");
      copy.width = original.width; copy.height = original.height;
      const context = copy.getContext("2d");
      context.drawImage(original, 0, 0);
      const pixels = context.getImageData(0, 0, copy.width, copy.height).data;
      let total = 0, opaque = 0, litWindows = 0;
      for (let i = 0; i < pixels.length; i += 4) if (pixels[i + 3] > 230) {
        total += .2126 * pixels[i] + .7152 * pixels[i+1] + .0722 * pixels[i+2];
        if (pixels[i] >= 249 && Math.abs(pixels[i+1] - 201) < 4 && Math.abs(pixels[i+2] - 122) < 4) litWindows++;
        opaque++;
      }
      return { luminance: total / opaque, litWindows, phase: original.closest(".orbit-pane").dataset.dayPhase };
    }));
    assert.equal(await page.locator(".orbit-pane").getAttribute("data-live-buses"), "1");
    await keep(page, "canal-" + sample.daylight.phase);
  }
  assert.deepEqual(readings.map(r => r.phase), ["day", "dusk", "night"]);
  assert.ok(readings[0].luminance > readings[1].luminance && readings[1].luminance > readings[2].luminance);
  assert.ok(readings[2].luminance < .7 * readings[0].luminance && readings[2].litWindows > 20, JSON.stringify(readings));
  await page.setViewportSize({ width: 390, height: 640 });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await frame(page, night);
  await keep(page, "canal-night-narrow");
  assert.equal((await read(page)).tick, String(night.tick));
  await frame(page, null);
  assert.equal(await page.locator(".orbit-pane").getAttribute("data-day-phase"), null);
});

test("the Roman world keeps its canvas, moves avatars on trips and clears back to the baseline", options, async (t) => {
  const page = await open(t);
  const design = await page.evaluate(() => window.mountWorld("roman-empire"));
  assert.equal(design.skin, "roman-empire");
  const before = await read(page);
  assert.equal(before.layer, false);
  await page.evaluate(() => { window.mainCanvas = document.querySelector("#orbit"); });
  await keep(page, "roman-baseline");
  const emptyStreet = await mesh(page);
  const agents = [
    { id: "tessera-01", from: "rome-household", to: "ostia-workplace", progress: 0.5, bend: 0.2 },
    { id: "stylus-02", place: "rome-workplace" },
    { id: "anchora-03", from: "ostia-household", to: "ostia-workplace", progress: 0.4, bend: -0.3 },
  ];
  await frame(page, { tick: 3, loop: 0, agents });
  const still = await read(page);
  assert.equal(await page.evaluate(() => window.mainCanvas === document.querySelector("#orbit") && window.mainCanvas.isConnected), true);
  assert.deepEqual(still.order.slice(0, 2), ["orbit", "live-world-layer"]);
  assert.equal(still.live, "agents");
  assert.equal(still.agents, 2, "the two outdoor commuters are visible while the workplace roof covers its occupant");
  assert.equal(still.share, 0, "the weather overlay stays clear when the street draws residents");
  assert.notEqual(await mesh(page), emptyStreet, "commuters alter the actual street pixels");
  assert.equal(still.status, "Live preview. 2 agents travelling. 1 agent in place.");
  await frame(page, { tick: 3, loop: 0, agents, weather: storm });
  const wet = await read(page);
  assert.equal(wet.live, "weather");
  assert.ok(wet.share > 0.9, "cloud, rain and wet ground cover the outdoor map");
  assert.match(wet.status, /overcast, heavy rain, strong wind\.$/);
  await keep(page, "roman-storm");
  await frame(page, { tick: 4, loop: 0, agents, weather: fair });
  await keep(page, "roman-fair");
  await frame(page, null);
  assert.deepEqual(await read(page), before);
});

test("an opened home hides the seat of an agent who left and keeps the rain outside", options, async (t) => {
  const page = await open(t);
  await page.evaluate(() => window.mountWorld("city"));
  const home = await page.evaluate(() => {
    const person = window.world.project.people.find((p) => p.teamIds.includes("home-anvil"));
    const other = window.world.project.teams.find((g) => g.groupType === "Household" && g.id !== "home-anvil").id;
    window.world.graph.focus("home-anvil");
    return { person: person.id, other };
  });
  await page.waitForFunction(() => window.readWorld().cutaway && window.readWorld().seats.length > 0);
  const baseline = await read(page);
  assert.ok(baseline.seats.includes(home.person));
  const furnished = await mesh(page);
  await keep(page, "city-home-baseline");
  await frame(page, { tick: 1, loop: 0, agents: [{ id: home.person, place: "home-anvil" }], weather: storm });
  const seated = await read(page);
  assert.ok(seated.seats.includes(home.person), "an agent at its own seat keeps the static figure");
  assert.equal(seated.agents, 0);
  assert.equal(await mesh(page), furnished, "the seated figure is still part of the room");
  assert.ok(seated.share > 0.2 && seated.share < 0.85, "the opened interior is cut out of the weather");
  await keep(page, "city-home-seated-storm");
  await frame(page, { tick: 2, loop: 0, agents: [{ id: home.person, from: "home-anvil", to: home.other, progress: 0.07, bend: 0.3 }], weather: storm });
  const away = await read(page);
  assert.ok(!away.seats.includes(home.person), "the seat label goes with the agent");
  assert.deepEqual(away.seats, baseline.seats.filter((id) => id !== home.person));
  assert.equal(away.agents, 1);
  assert.notEqual(await mesh(page), furnished, "the empty seat has no second robot");
  await keep(page, "city-home-away-storm");
  await frame(page, null);
  assert.deepEqual(await read(page), baseline);
  assert.equal(await mesh(page), furnished);
});

test("a resident with two apartments appears only on the occupied floor", options, async (t) => {
  const page = await open(t);
  const design = await page.evaluate(() => window.mountWorld("metropolis"));
  const id = design.people[0].id;
  await frame(page, { tick: 0, agents: [{ id, place: "home-alder" }] });
  await page.evaluate(() => window.world.graph.focus("home-alder"));
  const seat = page.locator('.city-resident[data-orbit-id="' + id + '"]');
  await seat.waitFor({ state: "visible" });
  await page.evaluate(() => window.world.graph.focus("home-amber"));
  await page.locator('.city-resident[data-orbit-id="' + design.people[2].id + '"]').waitFor({ state: "attached" });
  assert.equal(await seat.isVisible(), false);
  const unoccupied = await mesh(page);
  await frame(page, { tick: 1, agents: [{ id, place: "home-amber" }] });
  await seat.waitFor({ state: "visible" });
  assert.notEqual(await mesh(page), unoccupied);
});

test("buildings, summits and the graph draw live agents without a second viewer", options, async (t) => {
  const page = await open(t);
  for (const kind of ["building", "summit", "hierarchy"]) {
    const design = await page.evaluate((k) => window.mountWorld(k), kind);
    assert.equal(design.skin, kind);
    const before = await read(page);
    const [first, second] = design.people;
    const elsewhere = design.groups.find((g) => !second.teamIds.includes(g.id) && g.parentId)?.id;
    const agents = [{ id: first.id, place: "somewhere-outside" }, { id: second.id, from: second.teamIds[0], to: elsewhere, progress: 0.5, bend: 0.25 }];
    await frame(page, { tick: 5, loop: 2, agents, weather: storm });
    const live = await read(page);
    assert.equal(live.layer, true, kind);
    assert.equal(await page.locator("canvas#orbit").count(), 1, kind);
    assert.equal(await page.locator(".live-world-layer").count(), 1, kind);
    assert.ok(live.agents >= 1, kind + " draws a live avatar");
    assert.ok(live.share > 0.2, kind + " shows the weather");
    await keep(page, kind + "-storm");
    await frame(page, { tick: 6, loop: 2, agents, weather: fair });
    await keep(page, kind + "-fair");
    await frame(page, null);
    assert.deepEqual(await read(page), before, kind + " returns to its baseline");
    await page.evaluate(() => window.world.graph.dispose());
    assert.equal(await page.locator(".live-world-layer, .live-world-status").count(), 0);
  }
});
