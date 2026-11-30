// @ts-nocheck
import assert from "node:assert/strict";
import { test } from "vitest";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

// Mounts the real world engines in headless Chrome and reads their own canvases.
// Set NOOPOLIS_LIVE_ARTIFACTS to a local folder to keep the rendered pages as PNG files.
const driver = process.env.NOOPOLIS_PLAYWRIGHT;
const artifacts = process.env.NOOPOLIS_LIVE_ARTIFACTS;
const options = { skip: !driver, timeout: 90000 };

const harness = `
import "../../../styles/main.css";
import { renderWorldPane } from "../../workbench/world-pane/index.ts";
import {mountScene} from "../manifest.ts";
import { initialView } from "../../workbench/shared/index.ts";
import {drawIcons} from "../../ui/index.ts";
import {canalMetropolis,canalWard} from "../../simulation/catalog/canal-ward.ts";
import roman from "../../../../registry/societies/roman-empire/project.json";
import {summitWorld} from "../../simulation/summit/summit-worlds.ts";

const designs = {
  city: () => canalWard(3),
  "small-canal": () => canalMetropolis(1),
  "tracking-canal": () => canalMetropolis(3),
  "canal-city": () => canalMetropolis(),
  metropolis: () => {
    const design = canalWard(2);
    design.people[0].teamIds.push("home-amber");
    return { ...design, sceneRenderer: "metropolis" };
  },
  "roman-empire": () => structuredClone(roman.society),
  building: () => ({ ...canalWard(3), sceneRenderer: "building" }),
  summit: () => summitWorld("G7"),
  hierarchy: () => ({ ...canalWard(3), sceneRenderer: "hierarchy" }),
};
window.mountWorld = (kind) => {
  const project = designs[kind](), ui = initialView(project);
  const panel = document.querySelector("[data-pane=world]");
  renderWorldPane(panel, project, ui.focus);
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
// Only travelling agents in schematic views need an additional sprite canvas.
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

async function open(t, viewport = { width: 1180, height: 780 }, deviceScaleFactor = 1) {
  const [{ chromium }, { build }] = await Promise.all([import(driver), import("esbuild")]);
  const bundle = await build({
    stdin: { contents: harness, resolveDir: fileURLToPath(new URL(".", import.meta.url)), sourcefile: "live-harness.js" },
    bundle: true, write: false, outdir: "out", format: "iife", logLevel: "silent",
    loader: { ".webp": "dataurl", ".svg": "dataurl", ".woff2": "dataurl", ".woff": "dataurl" },
  });
  const file = (ext) => bundle.outputFiles.find((f) => f.path.endsWith(ext)).text;
  const browser = await chromium.launch({ headless: true, channel: "chrome" });
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport, deviceScaleFactor, reducedMotion: "reduce" });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  t.onTestFinished(() => assert.deepEqual(errors, []));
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
    import("../../simulation/catalog/index.ts"), import("../../simulation/export/index.ts"), import("../../simulation/live/index.ts"),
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
  const narrow = await open(t, { width: 390, height: 640 }, 2);
  await narrow.evaluate(() => window.mountWorld("small-canal"));
  await frame(narrow, night);
  await keep(narrow, "canal-night-narrow");
  assert.equal((await read(narrow)).tick, String(night.tick));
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
  assert.equal(still.order[0], "orbit");
  assert.equal(still.layer, false);
  assert.equal(still.live, "agents");
  assert.equal(still.agents, 2, "the two outdoor commuters are visible while the workplace roof covers its occupant");
  assert.equal(still.share, 0);
  const occupiedStreet = await mesh(page);
  assert.notEqual(occupiedStreet, emptyStreet, "commuters alter the actual street pixels");
  assert.equal(still.status, "Live preview. 2 agents travelling. 1 agent in place.");
  await frame(page, { tick: 3, loop: 0, agents, weather: storm });
  const wet = await read(page);
  assert.equal(wet.live, "weather");
  assert.equal(wet.layer, false);
  const rainyMap = await mesh(page);
  assert.notEqual(rainyMap, occupiedStreet, "the same world canvas receives the rain and clouds");
  assert.match(wet.status, /overcast, heavy rain, strong wind\.$/);
  await keep(page, "roman-storm");
  await frame(page, { tick: 4, loop: 0, agents, weather: fair });
  await keep(page, "roman-fair");
  assert.notEqual(await mesh(page), rainyMap);
  await frame(page, { tick: 3, loop: 0, agents, weather: storm });
  assert.equal(await mesh(page), rainyMap, "replaying the storm restores its original world-space picture");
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
  const rainy = await mesh(page);
  assert.notEqual(rainy, furnished, "rain outside the open home shares its depth-tested canvas");
  assert.equal(seated.layer, false);
  await frame(page, { tick: 1, agents: [{ id: home.person, place: "home-anvil" }] });
  assert.equal(await mesh(page), furnished, "a seated agent keeps the original furnished room");
  await frame(page, { tick: 1, agents: [{ id: home.person, place: "home-anvil" }], weather: storm });
  assert.equal(await mesh(page), rainy);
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
    assert.equal(live.layer, kind === "hierarchy", kind);
    assert.equal(await page.locator("canvas#orbit").count(), 1, kind);
    assert.equal(await page.locator(".live-world-layer").count(), Number(kind === "hierarchy"), kind);
    assert.ok(live.agents >= 1, kind + " draws a live avatar");
    assert.ok(live.share < .1, kind + " only paints the travelling avatars on its sprite canvas");
    const wet = await mesh(page);
    const sprites = page.locator(".live-world-layer");
    const overlay = live.layer && await sprites.evaluate(c => c.toDataURL());
    await keep(page, kind + "-storm");
    await frame(page, { tick: 5, loop: 2, agents, weather: fair });
    if (live.layer) assert.equal(await sprites.evaluate(c => c.toDataURL()), overlay);
    else {
      const withActors = await mesh(page);
      await frame(page, { tick: 5, loop: 2, agents: [], weather: fair });
      assert.notEqual(await mesh(page), withActors, kind + " draws the agents in its 3D scene");
    }
    if (kind !== "hierarchy") assert.notEqual(await mesh(page), wet, kind + " renders weather on the world canvas");
    await keep(page, kind + "-fair");
    await frame(page, null);
    assert.deepEqual(await read(page), before, kind + " returns to its baseline");
    await page.evaluate(() => window.world.graph.dispose());
    assert.equal(await page.locator(".live-world-layer, .live-world-status").count(), 0);
  }
});

test("a rainy city keeps its weather during orbit, resize, pause and return to the original view", options, async t => {
  const page = await open(t, { width: 1280, height: 800 });
  await page.evaluate(() => window.mountWorld("canal-city"));
  const daylight = { minute: 1200, light: .13, phase: "dusk" };
  const base = { tick: 12, agents: [], daylight };
  await frame(page, base);
  const lights = await mesh(page);
  await frame(page, { ...base, weather: storm });
  const rainy = await mesh(page);
  assert.notEqual(rainy, lights);
  await keep(page, "metropolis-rain-and-streetlights");
  const yaw = await page.evaluate(() => {
    const { ui, graph } = window.world;
    const original = ui.yaw;
    ui.yaw += 1.45;
    graph.draw();
    return original;
  });
  assert.notEqual(await mesh(page), rainy);
  await keep(page, "metropolis-rain-orbit");
  await page.evaluate(original => { window.world.ui.yaw = original; window.world.graph.draw(); }, yaw);
  assert.equal(await mesh(page), rainy, "orbital inspection does not advance the weather clock");
  await frame(page, { ...base, weather: { ...storm, rain: 0 } });
  assert.notEqual(await mesh(page), rainy, "rain alone changes the world pixels at the same cloud cover and light level");
  await frame(page, { ...base, weather: storm });
  await page.setViewportSize({ width: 640, height: 320 });
  await page.evaluate(() => window.world.graph.resize());
  await keep(page, "metropolis-rain-short");
  assert.equal((await read(page)).layer, false);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 640);
  await frame(page, base);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.evaluate(() => window.world.graph.resize());
  assert.equal(await mesh(page), lights);
});

test("the camera follows a real commute from indoors onto a bus, and can follow the bus or car separately", options, async t => {
  const [{ openPlaceFinder }, { canalMetropolis }, { projectFiles }, { engineModule }] = await Promise.all([
    import("../../../scripts/place-finder-driver.ts"), import("../../simulation/catalog/index.ts"), import("../../simulation/export/index.ts"), import("../../simulation/live/index.ts"),
  ]);
  const { createSession, sessionInput } = await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"));
  const design = canalMetropolis(3), session = createSession(sessionInput(projectFiles(design)));
  const day = Array.from({ length: 18 }, () => session.step().frame);
  const trip = day.find(f => f.agents.some(a => a.stage === "riding" && a.mode === "bus"));
  const rider = trip.agents.find(a => a.stage === "riding" && a.mode === "bus");
  const person = design.people.find(p => p.id === rider.id);
  const car = day[0].vehicles.find(v => v.driver);
  const bus = trip.vehicles.find(v => v.id === rider.vehicleId);
  const page = await open(t);
  await page.evaluate(() => window.mountWorld("tracking-canal"));
  const pane = page.locator(".street-pane"), space = pane.locator(".orbit-space");
  const position = () => page.evaluate(() => window.world.ui.cityAnchor);
  const ground = at => [at[0], at[2]];
  async function find(name, direct) {
    const dialog = await openPlaceFinder(pane);
    await dialog.getByRole("combobox").fill(name);
    if (direct) await dialog.getByRole("button", { name: "Follow " + name, exact: true }).click();
    else {
      await dialog.getByRole("option", { name, exact: true }).click();
      await pane.getByRole("button", { name: "Follow " + name, exact: true }).click();
    }
  }
  await frame(page, day[0]);
  await find(person.name, false);
  assert.equal(await pane.getAttribute("data-following"), person.id);
  assert.ok(await pane.getAttribute("data-cutaway"), "the camera opens the rider's home floor");
  assert.equal(await pane.locator(".city-resident .avatar, .city-resident canvas").count(), 0);
  const awake = await position();
  const night = { ...day[0], daylight: { minute: 1380, phase: "night", light: .16 } };
  await frame(page, night);
  const sleeping = await position();
  assert.notDeepEqual(ground(sleeping), ground(awake), "the resident has moved to their mattress");
  assert.ok(await pane.getByRole("button", { name: "Inspect " + person.name, exact: true }).isVisible());
  await keep(page, "follow-agent-in-bed");
  const neighbor = { ...night, agents: night.agents.map(a => a.id === person.id ? { ...a, place: "home-alder" } : a) };
  await frame(page, neighbor);
  assert.notDeepEqual(ground(await position()), ground(sleeping), "a neighbor in the same building has a separate home");
  await frame(page, day[0]);
  assert.deepEqual(await position(), awake, "returning the clock to morning restores the original home location");
  await frame(page, trip);
  assert.deepEqual(ground(await position()), ground(bus.at));
  assert.equal(await pane.getAttribute("data-cutaway"), "");
  await keep(page, "follow-bus-passenger");
  const arrived = day.find(f => f.tick > trip.tick && f.agents.some(a => a.id === person.id && a.place));
  await frame(page, arrived);
  assert.ok(await pane.getAttribute("data-cutaway"), "the same agent is now inside the destination");
  await keep(page, "follow-agent-inside");
  await find("Bus 1", true);
  assert.equal(await pane.getAttribute("data-following"), bus.id);
  for (const f of [trip, day[0], arrived]) {
    await frame(page, f);
    assert.deepEqual(ground(await position()), ground(f.vehicles.find(v => v.id === bus.id).at));
  }
  await pane.getByRole("button", { name: "Stop following Bus 1", exact: true }).click();
  const frozen = await position();
  await frame(page, trip);
  assert.deepEqual(await position(), frozen);
  await find(design.people.find(p => p.id === car.driver).name + "’s car", false);
  const driving = day.find(f => f.vehicles.some(v => v.id === car.id && !v.place));
  await frame(page, driving);
  assert.deepEqual(ground(await position()), ground(driving.vehicles.find(v => v.id === car.id).at));
  await frame(page, { ...driving, vehicles: [] });
  assert.match(await pane.locator(".street-follow").innerText(), /Waiting for/);
  await frame(page, day[0]);
  assert.deepEqual(ground(await position()), ground(car.at));
  await space.focus(); await page.keyboard.press("ArrowRight");
  assert.equal(await pane.getAttribute("data-following"), null, "manual panning releases the camera");
});
