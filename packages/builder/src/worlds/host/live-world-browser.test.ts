import assert from "node:assert/strict";
import { test, type TestContext } from "vitest";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import type { LiveFrame } from "../../simulation/live/index.ts";
import { must } from "../shared/layout/layout-test-support.ts";
import { harness, type Engine } from "./live-world-test-support.ts";
import { launchChrome } from "../../../scripts/chrome-driver.ts";
import { pageAssets } from "../../../scripts/page-assets-driver.ts";
import { drawWorld } from "../../../scripts/time-driver.ts";

// Mounts the real world engines in headless Chrome and reads their own canvases.
// Set NOOPOLIS_LIVE_ARTIFACTS to a local folder to keep the rendered pages as PNG files.
const driver = process.env.NOOPOLIS_PLAYWRIGHT;
const artifacts = process.env.NOOPOLIS_LIVE_ARTIFACTS;
const options = { skip: !driver, timeout: 90000 };

async function open(t: TestContext, viewport = { width: 1180, height: 780 }, deviceScaleFactor = 1): Promise<Page> {
  const { build } = await import("esbuild");
  const bundle = await build({
    stdin: { contents: harness, resolveDir: fileURLToPath(new URL(".", import.meta.url)), sourcefile: "live-harness.js" },
    bundle: true, write: false, outdir: "out", format: "iife", logLevel: "silent",
    loader: pageAssets,
  });
  const file = (ext: string) => must(bundle.outputFiles.find((f) => f.path.endsWith(ext))).text;
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport, deviceScaleFactor, reducedMotion: "reduce" });
  const errors: string[] = [];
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
async function keep(page: Page, name: string): Promise<void> {
  if (!artifacts) return;
  await mkdir(artifacts, { recursive: true });
  await writeFile(artifacts + "/" + name + ".png", await page.screenshot());
}
const frame = (page: Page, value: object | null) => page.evaluate((f: object | null) => window.world.graph.setLiveFrame(f), value);
const read = (page: Page) => page.evaluate(() => window.readWorld());
// The street mesh as drawn by WebGL, read in the same task as its draw.
const mesh = (page: Page) => page.evaluate(() => { window.world.graph.draw(); return document.querySelector<HTMLCanvasElement>("#orbit")?.toDataURL(); });
const storm = { cloud: 0.9, rain: 0.9, wet: 0.9, sun: 0.1, wind: 0.8, direction: 90 };
const fair = { cloud: 0.15, rain: 0, wet: 0, sun: 1, wind: 0.2, direction: 200 };

test("a recorded city day lights the same streets and windows through dusk and a rainy night", options, async t => {
  const [{ gridSociety }, { projectFiles }, { engineModule }] = await Promise.all([
    import("../../simulation/cities/index.ts"), import("../../simulation/export/index.ts"), import("../../simulation/live/index.ts"),
  ]);
  const { createSession, sessionInput } = (await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"))) as Engine;
  const design = gridSociety(1, { layout: "metropolis" });
  design.liveWeather = { mode: "scripted", pattern: ["sun", "rain"], interval: 8 };
  const input = sessionInput(projectFiles(design)), session = createSession(input);
  const frames = Array.from({ length: input.settings.ticks }, () => session.step().frame);
  const day = frames.find(f => f.daylight && f.daylight.minute >= 720 && f.daylight.minute < 800 && (f.weather?.sun ?? 0) > .7);
  const dusk = frames.find(f => f.daylight?.phase === "dusk" && f.daylight.light < .6 && f.daylight.light > .35);
  const night = frames.find(f => f.daylight?.phase === "night" && (f.weather?.rain ?? 0) > .8 && (f.weather?.wet ?? 0) > .65);
  assert.ok(day && dusk && night);
  const page = await open(t);
  await page.evaluate(() => window.mountWorld("small-city"));
  const readings: { luminance: number; litWindows: number; phase: string | undefined }[] = [];
  for (const sample of [day, dusk, night]) {
    await frame(page, sample);
    readings.push(await page.evaluate(() => {
      window.world.graph.draw();
      const original = document.querySelector<HTMLCanvasElement>("#orbit"), copy = document.createElement("canvas");
      if (!original) throw Error("The world canvas is missing");
      copy.width = original.width; copy.height = original.height;
      const context = copy.getContext("2d");
      if (!context) throw Error("No 2D context");
      context.drawImage(original, 0, 0);
      const pixels = context.getImageData(0, 0, copy.width, copy.height).data;
      let total = 0, opaque = 0, litWindows = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        const [red = 0, green = 0, blue = 0, alpha = 0] = pixels.subarray(i, i + 4);
        if (alpha <= 230) continue;
        total += .2126 * red + .7152 * green + .0722 * blue;
        if (red >= 249 && Math.abs(green - 201) < 4 && Math.abs(blue - 122) < 4) litWindows++;
        opaque++;
      }
      return { luminance: total / opaque, litWindows, phase: original.closest<HTMLElement>(".orbit-pane")?.dataset["dayPhase"] };
    }));
    assert.equal(await page.locator(".orbit-pane").getAttribute("data-live-buses"), "1");
    await keep(page, "city-" + sample.daylight?.phase);
  }
  assert.deepEqual(readings.map(r => r.phase), ["day", "dusk", "night"]);
  const [lit, dim, dark] = [must(readings[0]), must(readings[1]), must(readings[2])];
  assert.ok(lit.luminance > dim.luminance && dim.luminance > dark.luminance);
  assert.ok(dark.luminance < .7 * lit.luminance && dark.litWindows > 20, JSON.stringify(readings));
  const narrow = await open(t, { width: 390, height: 640 }, 2);
  await narrow.evaluate(() => window.mountWorld("small-city"));
  await frame(narrow, night);
  await keep(narrow, "city-night-narrow");
  assert.equal((await read(narrow)).tick, String(night.tick));
  // Cleared, the world goes back to the light its session opens with.
  const { openingDaylight } = await import("@noopolis/model");
  await frame(page, null);
  assert.equal(await page.locator(".orbit-pane").getAttribute("data-day-phase"), must(openingDaylight(gridSociety(1, { layout: "metropolis" }))).phase);
});

test("the Roman world keeps its canvas, moves avatars on trips and clears back to the baseline", options, async (t) => {
  const page = await open(t);
  const design = await page.evaluate(() => window.mountWorld("rome"));
  assert.equal(design.skin, "rome");
  const before = await read(page);
  assert.equal(before.layer, false);
  await page.evaluate(() => { window.mainCanvas = document.querySelector("#orbit"); });
  await keep(page, "roman-baseline");
  const emptyStreet = await mesh(page);
  const [p0, p1, p2] = design.people;
  assert.ok(p0 && p1 && p2);
  const agents = [
    { id: p0.id, from: p0.teamIds[0] ?? "", to: p0.teamIds[1] ?? "", progress: 0.5, bend: 0.2 },
    { id: p1.id, place: p1.teamIds[1] ?? "" },
    { id: p2.id, from: p2.teamIds[0] ?? "", to: p2.teamIds[1] ?? "", progress: 0.4, bend: -0.3 },
  ];
  await frame(page, { tick: 3, loop: 0, agents });
  const still = await read(page);
  assert.equal(await page.evaluate(() => window.mainCanvas === document.querySelector("#orbit") && !!window.mainCanvas?.isConnected), true);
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
  assert.match(String(wet.status), /overcast, heavy rain, strong wind\.$/);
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
    const person = window.world.project.people.find((p) => p.teamIds.includes("home-2"));
    const other = window.world.project.teams.find((g) => g.groupType === "Household" && g.id !== "home-2")?.id;
    window.world.graph.focus("home-2");
    return { person: person?.id, other };
  });
  await page.waitForFunction(() => window.readWorld().cutaway && window.readWorld().seats.length > 0);
  const baseline = await read(page);
  assert.ok(baseline.seats.includes(home.person));
  const label = page.locator('.city-resident[data-orbit-id="' + home.person + '"]');
  const atSeat = await label.boundingBox();
  const furnished = await mesh(page);
  await keep(page, "city-home-baseline");
  await frame(page, { tick: 1, loop: 0, agents: [{ id: home.person, place: "home-2" }], weather: storm });
  const seated = await read(page);
  assert.ok(seated.seats.includes(home.person), "an agent at its own seat keeps the static figure");
  assert.equal(seated.agents, 0);
  const rainy = await mesh(page);
  assert.notEqual(rainy, furnished, "rain outside the open home shares its depth-tested canvas");
  assert.equal(seated.layer, false);
  await frame(page, { tick: 1, agents: [{ id: home.person, place: "home-2" }] });
  assert.equal(await mesh(page), furnished, "a seated agent keeps the original furnished room");
  await frame(page, { tick: 1, agents: [{ id: home.person, place: "home-2" }], weather: storm });
  assert.equal(await mesh(page), rainy);
  await keep(page, "city-home-seated-storm");
  await frame(page, { tick: 2, loop: 0, agents: [{ id: home.person, from: "home-2", to: home.other, progress: 0.07, bend: 0.3 }], weather: storm });
  const away = await read(page);
  // The agent walks through its home to the door, its name with it.
  assert.deepEqual(away.seats, baseline.seats);
  assert.notDeepEqual(await label.boundingBox(), atSeat, "the seat label goes with the agent");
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
  const id = must(design.people[0]).id;
  await frame(page, { tick: 0, agents: [{ id, place: "home-1" }] });
  await page.evaluate(() => window.world.graph.focus("home-1"));
  const seat = page.locator('.city-resident[data-orbit-id="' + id + '"]');
  await seat.waitFor({ state: "visible" });
  await page.evaluate(() => window.world.graph.focus("home-2"));
  const neighbor = must(design.people.find((p) => p.id !== id && p.teamIds.includes("home-2")));
  await page.locator('.city-resident[data-orbit-id="' + neighbor.id + '"]').waitFor({ state: "attached" });
  assert.equal(await seat.isVisible(), false);
  const unoccupied = await mesh(page);
  // Finish the walk up the stairs and into the apartment before checking its occupied seat.
  // The pictures on the way take minutes on software graphics; only the one after the walk is compared.
  await drawWorld(page, false, "canvas#orbit");
  await page.evaluate(person => {
    for (let tick = 1; tick <= 90; tick++)
      window.world.graph.setLiveFrame({ tick, tickSeconds: 1, agents: [{ id: person, place: "home-2" }] });
  }, id);
  await drawWorld(page, true, "canvas#orbit");
  await seat.waitFor({ state: "visible" });
  assert.notEqual(await mesh(page), unoccupied);
});

test("buildings, summits and the graph draw live agents without a second viewer", options, async (t) => {
  const page = await open(t);
  for (const kind of ["building", "summit", "hierarchy"]) {
    const design = await page.evaluate((k: string) => window.mountWorld(k), kind);
    assert.equal(design.skin, kind);
    const before = await read(page);
    const [first, second] = [must(design.people[0]), must(design.people[1])];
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
    const overlay = live.layer && await sprites.evaluate((c: HTMLCanvasElement) => c.toDataURL());
    await keep(page, kind + "-storm");
    await frame(page, { tick: 5, loop: 2, agents, weather: fair });
    if (live.layer) assert.equal(await sprites.evaluate((c: HTMLCanvasElement) => c.toDataURL()), overlay);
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
  await page.evaluate(() => window.mountWorld("full-city"));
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
  await page.evaluate((original: number) => { window.world.ui.yaw = original; window.world.graph.draw(); }, yaw);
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
  const [{ openPlaceFinder }, { gridSociety }, { projectFiles }, { engineModule }] = await Promise.all([
    import("../../../scripts/place-finder-driver.ts"), import("../../simulation/cities/index.ts"), import("../../simulation/export/index.ts"), import("../../simulation/live/index.ts"),
  ]);
  const { createSession, sessionInput } = (await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"))) as Engine;
  const design = gridSociety(3, { layout: "metropolis" });
  const driverPerson = design.people[0], busPerson = design.people.find((p) => p.teamIds[0] === "home-2");
  for (const [p, mode] of [[driverPerson, "Car"], [busPerson, "Bus"]] as const) {
    for (const t of p?.trips ?? []) if (t.id === "out" || t.id === "back") { t.mode = mode; if (t.id === "out") t.departure = "07:30"; }
  }
  const session = createSession(sessionInput(projectFiles(design)));
  const day = Array.from({ length: 120 }, () => session.step().frame);
  const first = must(day[0]);
  const trip = must(day.find(f => f.agents.some(a => a.stage === "riding" && a.mode === "bus")));
  const rider = must(trip.agents.find(a => a.stage === "riding" && a.mode === "bus"));
  const person = must(design.people.find(p => p.id === rider.id));
  const car = must(first.vehicles?.find(v => v.driver && v.mode === "car"));
  const bus = must(trip.vehicles?.find(v => v.id === rider.vehicleId));
  const carAt = (f: LiveFrame, id: string): number[] => must(must(f.vehicles?.find(v => v.id === id)).at);
  const page = await open(t);
  await page.evaluate(() => window.mountWorld("tracking-city"));
  const pane = page.locator(".street-pane"), space = pane.locator(".orbit-space");
  const position = () => page.evaluate(() => window.world.ui.cityAnchor);
  const ground = (at: number[] | undefined): (number | undefined)[] => [at?.[0], at?.[2]];
  async function find(name: string, direct: boolean) {
    const dialog = await openPlaceFinder(pane);
    await dialog.getByRole("combobox").fill(name);
    if (direct) await dialog.getByRole("button", { name: "Follow " + name, exact: true }).click();
    else {
      await dialog.getByRole("option", { name, exact: true }).click();
      await pane.getByRole("button", { name: "Follow " + name, exact: true }).click();
    }
  }
  await frame(page, first);
  await find(person.name, false);
  assert.equal(await pane.getAttribute("data-following"), person.id);
  assert.ok(await pane.getAttribute("data-cutaway"), "following indoors opens the rider's home floor automatically");
  assert.equal(await pane.locator(".city-resident .avatar, .city-resident canvas").count(), 0);
  const awake = await position();
  // Seek from morning to 23:00. A second frame at the morning tick would leave the indoor walk paused.
  const night = { ...first, tick: first.tick + 930, daylight: { minute: 1380, phase: "night", light: .16 } };
  await frame(page, night);
  const sleeping = await position();
  assert.notDeepEqual(ground(sleeping), ground(awake), "the resident has moved to their mattress");
  assert.ok(await pane.getByRole("button", { name: "Inspect " + person.name, exact: true }).isVisible());
  await keep(page, "follow-agent-in-bed");
  const neighbor = { ...night, tick: night.tick + 60, agents: night.agents.map(a => a.id === person.id ? { ...a, place: "home-1" } : a) };
  assert.equal(await pane.getAttribute("data-floor-position"), "1", "the rider lives on the second floor");
  await frame(page, neighbor);
  // A first visit prepares the other household's guest space, even with no later tick.
  await page.locator('.street-pane[data-floor-position="0"]').waitFor();
  assert.notDeepEqual(ground(await position()), ground(sleeping), "a neighbor in the same building has a separate home");
  await frame(page, first);
  assert.deepEqual(await position(), awake, "returning the clock to morning restores the original home location");
  await frame(page, trip);
  assert.deepEqual(ground(await position()), ground(bus.at));
  assert.equal(await pane.getAttribute("data-cutaway"), "");
  await keep(page, "follow-bus-passenger");
  const arrived = must(day.find(f => f.tick > trip.tick && f.agents.some(a => a.id === person.id && a.place)));
  await frame(page, arrived);
  assert.ok(await pane.getAttribute("data-cutaway"), "arriving indoors opens the destination cutaway automatically");
  await keep(page, "follow-agent-inside");
  await find("Bus 1", true);
  assert.equal(await pane.getAttribute("data-following"), bus.id);
  for (const f of [trip, first, arrived]) {
    await frame(page, f);
    assert.deepEqual(ground(await position()), ground(carAt(f, bus.id)));
  }
  await pane.getByRole("button", { name: "Stop following Bus 1", exact: true }).click();
  const frozen = await position();
  await frame(page, trip);
  assert.deepEqual(await position(), frozen);
  await find(must(design.people.find(p => p.id === car.driver)).name + "’s car", false);
  const driving = must(day.find(f => f.vehicles?.some(v => v.id === car.id && !v.place)));
  await frame(page, driving);
  assert.deepEqual(ground(await position()), ground(carAt(driving, car.id)));
  await frame(page, { ...driving, vehicles: [] });
  assert.match(await pane.locator(".street-follow").innerText(), /Waiting for/);
  await frame(page, first);
  assert.deepEqual(ground(await position()), ground(car.at));
  await space.focus(); await page.keyboard.press("ArrowRight");
  assert.equal(await pane.getAttribute("data-following"), null, "manual panning releases the camera");
});
