import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { test, type TestContext } from "vitest";
import { emptyWorkspace, setLayout, teamFields, validateSociety, type Society } from "@noopolis/model";
import {
  buildingLayout, type BuildingLayout, buildingFloor, buildingLocator, agentPose, type AgentPose, type Located,
} from "../../../shared/layout/index.ts";
import { normalizeLiveFrame, type LiveAgent } from "../../../core/index.ts";
import { designFiles } from "../../../../simulation/export/index.ts";
import { frameTransition, type LiveFrame, type SessionInput } from "../../../../simulation/live/index.ts";
import { blankProject } from "../../../../simulation/catalog/index.ts";
import { summitScene } from "./summit-scene.ts";
import { launchChrome } from "../../../../../scripts/chrome-driver.ts";
import { openWithWorkspace } from "../../../../../scripts/workspace-driver.ts";
import { playToTick } from "../../../../../scripts/time-driver.ts";

type Point = readonly number[];
interface Tick {
  frame: LiveFrame;
  sample: { variables: Record<string, number>; transit: { agent: string; from: string; to: string }[]; occupancy: Record<string, string[]> };
}
interface Engine {
  createSession(input: SessionInput): { warnings: unknown[]; step(): Tick };
  sessionInput(files: unknown): SessionInput;
}
interface AnchorFloor {
  partitions: Point[][];
  labels: { room: { groupId: string } }[];
  passages: { door: Point }[];
  stairs: { foot: Point; top: Point } | null;
}
// A pose as this test reads it: where, on which floor of which building, on what kind of surface.
interface Walk { at: Point; floor: number | null; inside: string | null; surface: unknown; stride: unknown }

const floorOf = (b: BuildingLayout, index: number): AnchorFloor => {
  // The furnished floor: its walls, doors and stairs are the ones the anchors-only walk layout uses.
  const { partitions, labels, passages, stairs } = buildingFloor(b, index);
  return { partitions, labels, passages, stairs };
};
const locator = (b: BuildingLayout, project: Society, deckShift?: (floor: number) => Point | undefined): Located =>
  buildingLocator(b, project, deckShift);
const distance = (p: Point, q: Point): number => Math.hypot(...p.map((value, i) => value - (q[i] ?? 0)));
const coord = (p: Point, i: number): number => p[i] ?? NaN;

// An agent standing at a place.
const stay = (locate: Located, place: string, id: string): AgentPose => agentPose({ id, place, moving: false }, locate);

function walk(pose: AgentPose): Walk {
  const inside: unknown = pose.inside;
  const known = typeof inside === "object" && inside !== null;
  assert.ok(pose.at, "the pose has a place");
  return {
    at: pose.at,
    floor: known && "floor" in inside && typeof inside.floor === "number" ? inside.floor : null,
    inside: known && "id" in inside ? String(inside.id) : null,
    surface: pose.surface, stride: pose.stride,
  };
}

async function visit(t: TestContext, layoutId: string, count: number) {
  const project = blankProject("Untitled", "organization");
  // Exercise a standalone floor plan. The building starter places a staffed office in a town.
  setLayout(project, project, layoutId);
  project.name = "Kestrel Cartography";
  const root = project.teams[0];
  assert.ok(root);
  root.name = "Instrument makers";
  const names = ["binding", "copper", "dye", "foils", "lacquers", "pigments", "quills", "shells", "vellum"].slice(0, count);
  for (const id of names) {
    project.teams.push({ ...teamFields(id, "Workshop " + id, root.id), groupType: "Team" });
    project.people.push({ id: "maker-" + id, name: "Maker " + id, role: "Cartographer", teamIds: [id],
      story: "", goal: "", instructions: "", traits: [], tools: [], trips: [] });
  }
  const person = project.people.at(-1), from = names.at(-1), to = names.at(-2);
  assert.ok(person && from && to);
  person.trips?.push({ id: "review", from, to, departure: "09:00", minutes: 10, mode: "Walk", channels: [] });
  const files = designFiles(validateSociety(project)), dir = await mkdtemp(path.join(tmpdir(), "noopolis-building-walk-"));
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const engine = path.join(dir, "engine.mjs");
  await writeFile(engine, String(files["preview/engine.mjs"]));
  const { createSession, sessionInput } = (await import(pathToFileURL(engine).href)) as Engine;
  const session = createSession(sessionInput(files));
  assert.deepEqual(session.warnings, []);
  const ticks = Array.from({ length: 24 }, () => session.step());
  const tick = (i: number): Tick => {
    const found = ticks[i];
    assert.ok(found);
    return found;
  };
  assert.equal(tick(3).sample.variables.local_minute, 9 * 60);
  const transit = tick(3).sample.transit[0];
  assert.deepEqual([transit?.agent, transit?.from, transit?.to], [person.id, from, to]);
  const arrived = ticks.findIndex((entry, i) => i > 3 && entry.sample.occupancy[to]?.includes(person.id));
  assert.ok(arrived > 3, "the walker arrives at the destination room");
  assert.ok((tick(arrived).sample.variables.local_minute ?? 0) > 9 * 60);
  assert.ok(tick(arrived).sample.occupancy[to]?.includes(person.id));
  const frames: LiveAgent[] = [];
  const resident = (frame: LiveFrame): LiveAgent => {
    const agent = normalizeLiveFrame(frame)?.agents.find((p) => p.id === person.id);
    assert.ok(agent);
    return agent;
  };
  for (let i = 3; i < arrived; i++) {
    const between = frameTransition(tick(i).frame, tick(i + 1).frame);
    assert.ok(between);
    for (let j = 0; j < 100; j++) frames.push(resident(between(j / 100)));
  }
  frames.push(resident(tick(arrived).frame));
  const layout = buildingLayout(project), locate = locator(layout, project);
  const poses = frames.map((frame) => walk(agentPose(frame, locate)));
  const floors = layout.floors.map((_, i) => floorOf(layout, i));
  for (const pose of poses) {
    const x = coord(pose.at, 0), z = coord(pose.at, 2);
    for (const [a = [], b = []] of floors[pose.floor ?? -1]?.partitions ?? []) {
      const dx = coord(b, 0) - coord(a, 0), dz = coord(b, 2) - coord(a, 2);
      const t = Math.max(0, Math.min(1, ((x - coord(a, 0)) * dx + (z - coord(a, 2)) * dz) / (dx * dx + dz * dz)));
      assert.ok(Math.hypot(x - coord(a, 0) - dx * t, z - coord(a, 2) - dz * t) > .045, "the route stays clear of every room partition");
    }
  }
  return { project, layout, floors, frames, poses, locate, from, to, id: person.id };
}

test("a renamed standalone organization walks its authored ten-minute visit through room openings and the stairwell", async (t) => {
  const { layout, floors: [lower, upper], poses, locate, from, to, id } = await visit(t, "building", 7);
  assert.ok(lower?.stairs && upper?.stairs);
  const [foot, top] = [lower.stairs.foot, upper.stairs.top];
  const start = walk(stay(locate, from, id)), end = walk(stay(locate, to, id));
  const first = poses[0], last = poses.at(-1);
  assert.ok(first && last);
  assert.ok(distance(first.at, start.at) < .00001);
  assert.ok(distance(last.at, end.at) < .00001);
  assert.equal(start.floor, 1);
  assert.equal(end.floor, 0);
  assert.ok(poses.every((p) => p.inside === layout.root.id));
  for (const [floor, room] of [[upper, from], [lower, to]] as const) {
    const i = floor.labels.findIndex((l) => l.room.groupId === room), door = floor.passages[i]?.door;
    assert.ok(door);
    assert.ok(poses.some((p) => p.surface === "doorway" && Math.hypot(coord(p.at, 0) - coord(door, 0), coord(p.at, 2) - coord(door, 2)) < .04));
  }
  const climbing = poses.filter((p) => coord(p.at, 1) > coord(end.at, 1) + .001 && coord(p.at, 1) < coord(start.at, 1) - .001);
  assert.ok(climbing.length > 10);
  for (const p of climbing) {
    const rise = (coord(p.at, 1) - coord(end.at, 1)) / layout.story;
    const aligned = foot.map((n, i) => n + (coord(top, i) - n) * rise);
    assert.ok(Math.hypot(coord(p.at, 0) - coord(aligned, 0), coord(p.at, 2) - coord(aligned, 2)) < .00001);
  }
  const exit = Array.from({ length: 201 }, (_, i) => walk(agentPose({
    id, from, to: "outside", moving: true, progress: .14 * i / 200, bend: 0,
  }, locate)));
  assert.ok(exit.some((p) => p.floor === 0 && p.surface === "hall"));
  const door = stay(locate, from, id).door;
  assert.ok(door && exit.at(-1) && distance(exit.at(-1)?.at ?? [], door) < .00001);
});

// The first run of draws with trafficPass set after a clear is the moving model. Pixels it changed that
// still show once the whole scene is drawn are the actor; their centre is published on window. The GL
// uniform value is tracked, since a renderer may keep it set from one frame to the next.
function captureMovingModel(): void {
  const page = window as Window & { measureDelegate?: boolean; delegatePixels?: { count: number; x: number; y: number } };
  const passes = new WeakMap<WebGLUniformLocation, WebGLProgram>(), moving = new WeakSet<WebGLProgram>();
  let program: WebGLProgram | null = null, inPass = false, captured = false, generation = 0;
  let before = new Uint8Array(0), after = new Uint8Array(0), final = new Uint8Array(0);
  const read = (gl: WebGLRenderingContext | WebGL2RenderingContext, buffer: Uint8Array): void =>
    gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, buffer);
  function sample(gl: WebGLRenderingContext | WebGL2RenderingContext): void {
    const on = program !== null && moving.has(program);
    if (!page.measureDelegate || captured || on === inPass) return;
    const { drawingBufferWidth: width, drawingBufferHeight: height } = gl, size = width * height * 4;
    if (before.length !== size) [before, after, final] = [new Uint8Array(size), new Uint8Array(size), new Uint8Array(size)];
    inPass = on;
    if (!on) {
      captured = true;
      return read(gl, after);
    }
    read(gl, before);
    const current = generation;
    queueMicrotask(() => {
      if (current !== generation) return;
      if (!captured) read(gl, after);
      read(gl, final);
      let count = 0, sx = 0, sy = 0;
      for (let i = 0; i < size; i += 4) {
        if (before[i] === after[i] && before[i + 1] === after[i + 1] && before[i + 2] === after[i + 2]) continue;
        if (final[i] !== after[i] || final[i + 1] !== after[i + 1] || final[i + 2] !== after[i + 2]) continue;
        const index = i / 4;
        count++;
        sx += index % width;
        sy += height - 1 - Math.floor(index / width);
      }
      const field = gl.canvas instanceof HTMLCanvasElement ? gl.canvas.getBoundingClientRect() : new DOMRect();
      page.delegatePixels = { count, x: field.x + sx / count * field.width / width, y: field.y + sy / count * field.height / height };
    });
  }
  const contexts: (WebGLRenderingContext | WebGL2RenderingContext)[] = [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype];
  for (const gl of contexts) {
    const { getUniformLocation: locate, uniform1i: uniform, useProgram, clear, drawArrays, drawElements } = gl;
    gl.clear = function (this: WebGLRenderingContext | WebGL2RenderingContext, mask: number) {
      captured = inPass = false;
      generation++;
      return clear.call(this, mask);
    };
    gl.getUniformLocation = function (this: WebGLRenderingContext | WebGL2RenderingContext, program: WebGLProgram, key: string) {
      const location = locate.call(this, program, key);
      if (location && key === "trafficPass") passes.set(location, program);
      return location;
    };
    gl.uniform1i = function (this: WebGLRenderingContext | WebGL2RenderingContext, location: WebGLUniformLocation | null, value: number) {
      const owner = location && passes.get(location);
      if (owner) {
        if (value) moving.add(owner);
        else moving.delete(owner);
      }
      return uniform.call(this, location, value);
    };
    gl.useProgram = function (this: WebGLRenderingContext | WebGL2RenderingContext, next: WebGLProgram | null) {
      program = next;
      useProgram.call(this, next);
    };
    gl.drawArrays = function (this: WebGLRenderingContext | WebGL2RenderingContext, mode: number, first: number, count: number) {
      sample(this);
      return drawArrays.call(this, mode, first, count);
    };
    gl.drawElements = function (this: WebGLRenderingContext | WebGL2RenderingContext, mode: number, count: number, type: number, offset: number) {
      sample(this);
      return drawElements.call(this, mode, count, type, offset);
    };
  }
  const gl2 = WebGL2RenderingContext.prototype, { drawArraysInstanced, drawElementsInstanced } = gl2;
  gl2.drawArraysInstanced = function (this: WebGL2RenderingContext, mode: number, first: number, count: number, instances: number) {
    sample(this);
    return drawArraysInstanced.call(this, mode, first, count, instances);
  };
  gl2.drawElementsInstanced = function (this: WebGL2RenderingContext, mode: number, count: number, type: number, offset: number, instances: number) {
    sample(this);
    return drawElementsInstanced.call(this, mode, count, type, offset, instances);
  };
}

let summit: { project: Society; layout: BuildingLayout } | undefined;
test("summit delegates walk around the plenary table and keep their progress in every deck projection", async (t) => {
  const { project, layout, frames, poses } = await visit(t, "summit", 9);
  const last = poses.at(-1);
  assert.ok(last);
  assert.ok(poses.some((p) => p.floor === 0 && Math.abs(coord(p.at, 0)) < .1 && Math.abs(coord(p.at, 2)) > 2.2));
  const rx = Math.min(layout.width * .32, 5.6);
  for (const p of poses.filter((pose) => pose.floor === 0 && coord(pose.at, 1) < 1))
    assert.ok((coord(p.at, 0) / rx) ** 2 + (coord(p.at, 2) / 1.05) ** 2 > 1, "the physical plenary table stays clear");
  let offsets = new Map<number, Point>();
  const locate = locator(layout, project, (floor) => offsets.get(floor));
  for (const [plan, narrow] of [[false, false], [true, false], [false, true]] as const) {
    const scene = summitScene(layout, .44, plan, narrow);
    offsets = new Map(scene.labels.map(({ room, center = [] }) => [room.floor, [coord(center, 0) - room.x, coord(center, 2) - room.z]]));
    let previous: Point | undefined;
    for (const [i, frame] of frames.entries()) {
      const view = walk(agentPose(frame, locate)), real = poses[i];
      assert.ok(real);
      const [x = 0, y = 0, z = 0] = real.at;
      const fraction = Math.max(0, Math.min(1, (y - coord(last.at, 1)) / layout.story));
      const a = offsets.get(0) ?? [], b = offsets.get(1) ?? [];
      const expected = [x + coord(a, 0) + (coord(b, 0) - coord(a, 0)) * fraction, y, z + coord(a, 1) + (coord(b, 1) - coord(a, 1)) * fraction];
      assert.ok(distance(view.at, expected) < .00001);
      assert.equal(view.floor, real.floor);
      assert.equal(view.stride, real.stride);
      if (previous) assert.ok(distance(previous, view.at) < 1.3, "presentation stays continuous between storeys");
      previous = view.at;
    }
  }
  summit = { project, layout };
});

// Runs after the test above and reuses the summit visit it walked.
const driver = process.env.NOOPOLIS_PLAYWRIGHT;
test("the offline editor keeps a paused delegate on screen through pointer-centered zoom", { skip: !driver, timeout: 25000 }, async (ui) => {
  assert.ok(summit, "the summit visit was walked");
  const { project, layout } = summit;
  const traveler = project.people.at(-1), trip = traveler?.trips?.[0];
  assert.ok(traveler && trip);
  // Put a complete observed tick on the staircase so the normal Pause button can hold it.
  const count = 20;
  const physical = locator(layout, project);
  const step = Array.from({ length: count }, (_, i) => i).find((i) => {
    const at = walk(agentPose({ id: traveler.id, from: trip.from, to: trip.to, moving: true, progress: i / count }, physical)).at;
    return coord(at, 1) > 1.4 && coord(at, 1) < 3.5;
  });
  assert.ok(step && step > 0);
  trip.minutes = count * 5;
  // The app plays this design in ticks of 5 s: at 10x each takes 500 ms of the page clock, and none passes in one frame.
  project.liveSession = { ...project.liveSession, simSecondsPerTick: 300, speed: 10 };
  const browser = await launchChrome();
  ui.onTestFinished(() => browser.close());
  const page = await browser.newPage({ reducedMotion: "reduce", viewport: { width: 1280, height: 850 } });
  await page.context().setOffline(true);
  await page.clock.install();
  await page.addInitScript(captureMovingModel);
  const url = new URL("../../../../../dist/offline.html", import.meta.url);
  url.searchParams.set("page", "canvas");
  url.searchParams.set("project", project.id);
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });
  const pane = page.locator(".building-pane"), canvas = await pane.locator("canvas#orbit").elementHandle();
  assert.ok(canvas);
  await playToTick(page, 2 + step, 500);
  type Marked = Window & { measureDelegate?: boolean; delegatePixels?: { count: number; x: number; y: number } };
  await page.evaluate(() => { (window as Marked).measureDelegate = true; });
  await page.setViewportSize({ width: 1279, height: 850 });
  await page.waitForFunction(() => (window as Marked).delegatePixels);
  const marker = async () => {
    const pixels = await page.evaluate(() => (window as Marked).delegatePixels);
    assert.ok(pixels);
    return pixels;
  };
  const first = await marker();
  assert.ok(first.count > 0);
  await page.mouse.move(first.x, first.y);
  const zoom = page.locator('[data-pane="world"] [data-zoom]');
  const initialZoom = await zoom.textContent();
  for (let i = 0; i < 6; i++) {
    const before = parseInt((await zoom.textContent()) ?? "");
    await page.mouse.wheel(0, -160);
    await page.waitForFunction((n) => parseInt(document.querySelector('[data-pane="world"] [data-zoom]')?.textContent ?? "") > n, before);
  }
  const last = await marker();
  const drift = Math.hypot(last.x - first.x, last.y - first.y);
  assert.ok(last.count > first.count, "the actor grows with the scene");
  assert.ok(drift < 16, "zoom leaves the actor under the pointer: " + JSON.stringify({ first, last, drift }));
  assert.equal(await pane.getAttribute("data-live-tick"), String(2 + step));
  assert.equal(await pane.getAttribute("data-live-agents"), "1");
  assert.ok(await canvas.evaluate((el) => el === document.querySelector(".building-pane canvas#orbit")));
  console.log(initialZoom + " to " + (await zoom.textContent()) + ", " + first.count + " to " + last.count +
    " actor pixels, " + drift.toFixed(1) + " CSS pixels from the pointer at tick " + (2 + step));
});
