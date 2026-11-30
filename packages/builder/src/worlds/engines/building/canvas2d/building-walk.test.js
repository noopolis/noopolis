import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "vitest";
import { pathToFileURL } from "node:url";
import { buildingLayout } from "../../../shared/layout/building-layout.ts";
import { buildingFloor } from "../../../shared/canvas2d/building-mesh.js";
import { summitScene } from "./summit-scene.js";
import { anchorsOnly } from "../../../shared/canvas2d/city-mesh.js";
import { designFiles } from "../../../../simulation/export/index.ts";
import { buildingLocator } from "../../../shared/canvas2d/live-anchors.js";
import { emptyWorkspace, STORAGE, teamFields, validateSociety } from "@noopolis/model";
import { agentPose, normalizeLiveFrame } from "../../../contract/live-frame.ts";
import { frameTransition } from "../../../../simulation/live/index.ts";
import { blankProject } from "../../../../simulation/catalog/index.ts";

const distance = (p, q) => Math.hypot(...p.map((value, i) => value - q[i]));

async function visit(t, skin, count) {
  const project = blankProject("Untitled", "organization", skin);
  project.name = "Kestrel Cartography";
  const root = project.teams[0];
  root.name = "Instrument makers";
  const names = ["binding", "copper", "dye", "foils", "lacquers", "pigments", "quills", "shells", "vellum"].slice(0, count);
  for (const id of names) {
    project.teams.push({ ...teamFields(id, "Workshop " + id, root.id), groupType: "Team" });
    project.people.push({ id: "maker-" + id, name: "Maker " + id, role: "Cartographer", teamIds: [id],
      story: "", goal: "", instructions: "", traits: [], tools: [], trips: [] });
  }
  const person = project.people.at(-1), from = names.at(-1), to = names.at(-2);
  person.trips.push({ id: "review", from, to, departure: "09:00", minutes: 10, mode: "Walk", channels: [] });
  const files = designFiles(validateSociety(project)), dir = await mkdtemp(path.join(tmpdir(), "noopolis-building-walk-"));
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const engine = path.join(dir, "engine.mjs");
  await writeFile(engine, files["preview/engine.mjs"]);
  const { createSession, sessionInput } = await import(pathToFileURL(engine));
  const session = createSession(sessionInput(files));
  assert.deepEqual(session.warnings, []);
  const ticks = Array.from({ length: 5 }, () => session.step());
  assert.equal(ticks[2].sample.variables.local_minute, 9 * 60);
  assert.deepEqual([ticks[2].sample.transit[0].agent, ticks[2].sample.transit[0].from, ticks[2].sample.transit[0].to],
    [person.id, from, to]);
  assert.equal(ticks[4].sample.variables.local_minute, 9 * 60 + 10);
  assert.ok(ticks[4].sample.occupancy[to].includes(person.id));
  const frames = [];
  const resident = frame => normalizeLiveFrame(frame).agents.find(p => p.id === person.id);
  for (let i = 2; i < 4; i++) {
    const between = frameTransition(ticks[i].frame, ticks[i + 1].frame);
    for (let j = 0; j < 400; j++) frames.push(resident(between(j / 400)));
  }
  frames.push(resident(ticks[4].frame));
  const layout = buildingLayout(project), locate = buildingLocator(layout, project);
  const poses = frames.map(frame => agentPose(frame, locate));
  const floors = layout.floors.map((_, i) => buildingFloor(layout, i, { mesh: anchorsOnly }));
  for (const pose of poses) {
    const [x, , z] = pose.at;
    for (const [a, b] of floors[pose.inside.floor].partitions) {
      const dx = b[0] - a[0], dz = b[2] - a[2];
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz)));
      assert.ok(Math.hypot(x - a[0] - dx * t, z - a[2] - dz * t) > .045, "the route stays clear of every room partition");
    }
  }
  return { project, layout, floors, frames, poses, locate, from, to, id: person.id };
}

test("a renamed standalone organization walks its authored ten-minute visit through room openings and the stairwell", async t => {
  const { layout, floors: [lower, upper], poses, locate, from, to, id } = await visit(t, "building", 7);
  const start = locate(from, id), end = locate(to, id);
  assert.ok(distance(poses[0].at, start.at) < .00001);
  assert.ok(distance(poses.at(-1).at, end.at) < .00001);
  assert.equal(start.inside.floor, 1);
  assert.equal(end.inside.floor, 0);
  assert.ok(poses.every(p => p.inside?.id === layout.root.id));
  for (const [floor, room] of [[upper, from], [lower, to]]) {
    const i = floor.labels.findIndex(l => l.room.groupId === room);
    const [x, , z] = floor.passages[i].door;
    assert.ok(poses.some(p => p.surface === "doorway" && Math.hypot(p.at[0] - x, p.at[2] - z) < .04));
  }
  const climbing = poses.filter(p => p.at[1] > end.at[1] + .001 && p.at[1] < start.at[1] - .001);
  assert.ok(climbing.length > 10);
  for (const p of climbing) {
    const rise = (p.at[1] - end.at[1]) / layout.story;
    const aligned = lower.stairs.foot.map((n, i) => n + (upper.stairs.top[i] - n) * rise);
    assert.ok(Math.hypot(p.at[0] - aligned[0], p.at[2] - aligned[2]) < .00001);
  }
  const exit = Array.from({ length: 201 }, (_, i) => agentPose({
    id, from, to: "outside", moving: true, progress: .14 * i / 200, bend: 0,
  }, locate));
  assert.ok(exit.some(p => p.inside?.floor === 0 && p.surface === "hall"));
  assert.ok(distance(exit.at(-1).at, start.door) < .00001);
});

// Isolate the moving pass, then count its pixels that still survive the
// room's depth test after the complete scene has been drawn.
function captureMovingModel() {
  const gl = WebGLRenderingContext.prototype;
  const locate = gl.getUniformLocation, uniform = gl.uniform1i, clear = gl.clear, passes = new WeakSet();
  let before, after, final, captured, generation = 0;
  gl.clear = function(...args) { captured = false; generation++; return clear.apply(this, args); };
  gl.getUniformLocation = function(program, key) {
    const location = locate.call(this, program, key);
    if (location && key === "trafficPass") passes.add(location);
    return location;
  };
  gl.uniform1i = function(location, value) {
    if (window.measureDelegate && !captured && passes.has(location)) {
      const field = this.canvas, { width, height } = field, size = width * height * 4;
      if (before?.length !== size) {
        before = new Uint8Array(size); after = new Uint8Array(size); final = new Uint8Array(size);
      }
      const read = buffer => this.readPixels(0, 0, width, height, this.RGBA, this.UNSIGNED_BYTE, buffer);
      read(value ? before : after);
      if (!value) {
        captured = true;
        const current = generation;
        queueMicrotask(() => {
          if (current !== generation) return;
          read(final);
          let count = 0, sx = 0, sy = 0;
          for (let i = 0; i < size; i += 4) {
            if (before[i] === after[i] && before[i+1] === after[i+1] && before[i+2] === after[i+2]) continue;
            if (final[i] !== after[i] || final[i+1] !== after[i+1] || final[i+2] !== after[i+2]) continue;
            const index = i / 4;
            count++; sx += index % width; sy += height - 1 - Math.floor(index / width);
          }
          const rect = field.getBoundingClientRect();
          window.delegatePixels = { count, x: rect.x + sx / count * rect.width / width, y: rect.y + sy / count * rect.height / height };
        });
      }
    }
    return uniform.call(this, location, value);
  };
}

let summit;
test("summit delegates walk around the plenary table and keep their progress in every deck projection", async t => {
  const { project, layout, frames, poses } = await visit(t, "summit", 9);
  assert.ok(poses.some(p => p.inside.floor === 0 && Math.abs(p.at[0]) < .1 && Math.abs(p.at[2]) > 2.2));
  const rx = Math.min(layout.width * .32, 5.6);
  for (const p of poses.filter(p => p.inside.floor === 0 && p.at[1] < 1))
    assert.ok((p.at[0] / rx) ** 2 + (p.at[2] / 1.05) ** 2 > 1, "the physical plenary table stays clear");
  let offsets = new Map();
  const locate = buildingLocator(layout, project, floor => offsets.get(floor));
  for (const [plan, narrow] of [[false, false], [true, false], [false, true]]) {
    const scene = summitScene(layout, .44, plan, narrow);
    offsets = new Map(scene.labels.map(({ room, center }) => [room.floor, [center[0] - room.x, center[2] - room.z]]));
    let previous;
    for (const [i, frame] of frames.entries()) {
      const view = agentPose(frame, locate), real = poses[i], [x, y, z] = real.at;
      const fraction = Math.max(0, Math.min(1, (y - poses.at(-1).at[1]) / layout.story));
      const a = offsets.get(0), b = offsets.get(1);
      assert.ok(distance(view.at, [x + a[0] + (b[0] - a[0]) * fraction, y, z + a[1] + (b[1] - a[1]) * fraction]) < .00001);
      assert.equal(view.inside.floor, real.inside.floor);
      assert.equal(view.stride, real.stride);
      if (previous) assert.ok(distance(previous, view.at) < 1.3, "presentation stays continuous between storeys");
      previous = view.at;
    }
  }
  summit = { project, layout };
});

// Runs after the test above and reuses the summit visit it walked.
const driver = process.env.NOOPOLIS_PLAYWRIGHT;
test("the offline editor keeps a paused delegate on screen through pointer-centered zoom",
    { skip: !driver, timeout: 25000 }, async ui => {
      assert.ok(summit, "the summit visit was walked");
      const { project, layout } = summit;
      const traveler = project.people.at(-1), trip = traveler.trips[0];
      // Put a complete observed tick on the staircase so the normal Pause button can hold it.
      const count = 20;
      const physical = buildingLocator(layout, project);
      const step = Array.from({ length: count }, (_, i) => i).find(i => {
        const at = agentPose({ id: traveler.id, from: trip.from, to: trip.to, moving: true, progress: i / count }, physical).at;
        return at[1] > 1.4 && at[1] < 3.5;
      });
      assert.ok(step > 0);
      trip.minutes = count * 5;
      const { chromium } = await import(driver);
      const browser = await chromium.launch({ channel: "chrome", headless: true });
      ui.onTestFinished(() => browser.close());
      const page = await browser.newPage({ reducedMotion: "reduce", viewport: { width: 1280, height: 850 } });
      await page.context().setOffline(true);
      await page.addInitScript(captureMovingModel);
      await page.addInitScript(({ key, saved }) => localStorage.setItem(key, JSON.stringify(saved)),
        { key: STORAGE, saved: { ...emptyWorkspace(), active: project.id, societies: [project] } });
      const url = new URL("../../../../../dist/offline.html", import.meta.url);
      url.searchParams.set("page", "canvas"); url.searchParams.set("project", project.id);
      await page.goto(url.href);
      const pane = page.locator(".building-pane"), canvas = await pane.locator("canvas#orbit").elementHandle();
      await page.getByRole("button", { name: "Play live simulation" }).click();
      await page.waitForFunction(tick => document.querySelector(".building-pane")?.dataset.liveTick === String(tick), 2 + step);
      await page.getByRole("button", { name: "Pause live simulation" }).click();
      await page.evaluate(() => { window.measureDelegate = true; });
      await page.setViewportSize({ width: 1279, height: 850 });
      await page.waitForFunction(() => window.delegatePixels);
      const marker = () => page.evaluate(() => window.delegatePixels);
      const first = await marker();
      assert.ok(first.count > 0);
      await page.mouse.move(first.x, first.y);
      const zoom = page.locator('[data-pane="world"] [data-zoom]');
      const initialZoom = await zoom.textContent();
      for (let i = 0; i < 6; i++) {
        const before = parseInt(await zoom.textContent());
        await page.mouse.wheel(0, -160);
        await page.waitForFunction(n => parseInt(document.querySelector('[data-pane="world"] [data-zoom]').textContent) > n, before);
      }
      const last = await marker();
      const drift = Math.hypot(last.x - first.x, last.y - first.y);
      assert.ok(last.count > first.count, "the actor grows with the scene");
      assert.ok(drift < 16, "zoom leaves the actor under the pointer: " + JSON.stringify({ first, last, drift }));
      assert.equal(await pane.getAttribute("data-live-tick"), String(2 + step));
      assert.equal(await pane.getAttribute("data-live-agents"), "1");
      assert.ok(await canvas.evaluate(el => el === document.querySelector(".building-pane canvas#orbit")));
      console.log(initialZoom + " to " + await zoom.textContent() + ", " + first.count + " to " + last.count +
        " actor pixels, " + drift.toFixed(1) + " CSS pixels from the pointer at tick " + (2 + step));
    });
