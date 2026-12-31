import assert from "node:assert/strict";
import { onTestFinished, test, vi } from "vitest";
import { cityHome, validateSociety } from "@noopolis/model";
import { amsterdamSociety, pompeiiSociety } from "../../../../simulation/cities/index.ts";
import { pinLook } from "../../../core/index.ts";
import { sceneCamera } from "../../../shared/layout/index.ts";
import { cityMapScene } from "../layout/city-map-scene.ts";
import * as placement from "../layout/street-crowd-placement.ts";
import { CrowdRoom } from "../layout/street-crowd-room.ts";
import { createStreetWalkers } from "./street-walkers.ts";
import { wideCrowd, wideTick } from "./wide-crowd.ts";
import { unitsPerCrowdStep } from "../layout/street-walk-pace.ts";

const at = (scale: number, x = 0): ReturnType<typeof sceneCamera> => ({
  ...sceneCamera([-200, 200, -200, 200], 0, { yaw: .6, tilt: .8, zoom: 1, orbitPan: { x: 0, y: 0 } }, 1512, 926), scale, ox: 756 + x, oy: 463,
});

test("a wide crowd is placed again only when a runner has moved a visible bit", () => {
  const from = [{}, "a"], first = wideCrowd(null, at(3.4), 100, 1, .33, from)!;
  assert.ok(first);
  let same = 0, last = first;
  const perSecond = 1 / 5, seconds = 1;
  for (let i = 1; i <= 60 * seconds; i++) {
    const now = wideCrowd(last, at(3.4), 100 + i / 60 * perSecond, 1, .33, from)!;
    if (now === last) same++;
    assert.ok((100 + i / 60 * perSecond - now.tick) * 1.85 * unitsPerCrowdStep(1) * 3.4 <= .4, "nobody lags behind by more than can be seen");
    last = now;
  }
  assert.ok(same >= 40, `${same} of 60 pictures reuse the crowd`);
  assert.equal(wideTick(100.01, at(3.4), 1), wideTick(100.01, at(3.38), 1), "a small zoom changes no step");
});

test("a wide crowd stands while the camera moves within the ground it was placed on, and only there", () => {
  const from = [{}], first = wideCrowd(null, at(3.4), 100, 1, .33, from)!;
  assert.equal(wideCrowd(first, at(3.4, 90), 100, 1, .33, from), first);
  assert.equal(wideCrowd(first, at(3.6), 100, 1, .33, from), first);
  assert.notEqual(wideCrowd(first, at(3.4, 400), 100, 1, .33, from), first, "the camera left it");
  assert.notEqual(wideCrowd(first, at(2.4), 100, 1, .33, from), first, "more ground than was filled");
  assert.notEqual(wideCrowd(first, at(3.4), 100, 1, .33, [{}]), first, "other people, clothes or streets");
  assert.equal(wideCrowd(first, at(9), 100, 1, .33, from), null, "near enough to see steps");
});

type Walkers = ReturnType<typeof createStreetWalkers>;
type Input = Parameters<Walkers["prepare"]>[0];
const settings = { pompeii: pompeiiSociety, amsterdam: amsterdamSociety };

/** A city whose crowd is kept, and whether the canvas shows exactly whom one placed anew for the same input would show. */
function stage(id: keyof typeof settings, waysAtOnce = true) {
  const project = validateSociety(settings[id]()), city = cityMapScene(project, false, false), of = {}, place = vi.spyOn(placement, "placeVisibleCrowd");
  const begin = CrowdRoom.prototype.begin, ways = vi.spyOn(CrowdRoom.prototype, "begin");
  if (waysAtOnce) ways.mockImplementation(function (this: CrowdRoom) { begin.call(this, 1e9); });
  onTestFinished(() => { place.mockRestore(); ways.mockRestore(); pinLook(null); });
  pinLook(null);
  const view = (zoom: number, x = 0): ReturnType<typeof sceneCamera> => sceneCamera(city.bounds, city.height, { ...cityHome, zoom, orbitPan: { x, y: 0 } }, 1280, 800), fit = view(1).scale;
  const camera = (scale: number, x = 0): ReturnType<typeof sceneCamera> => view(scale / fit, x);
  const kept = createStreetWalkers(city, project), step = (tick: number, scale: number): number => wideTick(tick, camera(scale), city.residentScale ?? 1);
  const some = { at: {}, travelling: 900 };
  const shown = (walkers: Walkers, input: Partial<Input> & Pick<Input, "camera">, wide: boolean): Map<string, readonly number[]> => {
    const { far = [] } = walkers.prepare({ walkers: [], crowd: some, recordedCohortMoving: 0, renderTick: 100, overlay: undefined, selectedId: null, library: { unit: .42, wears: () => true, ...(wide && { of }) }, ...input });
    const on = far.filter(({ x, y, z }) => { const p = input.camera.project([x, y, z]); return p.x > 0 && p.x < 1280 && p.y > 0 && p.y < 800; });
    return new Map(on.map((f) => [f.id, [f.x, f.y, f.z, f.ahead, f.across, f.stride]]));
  };
  const prepare = (input: Partial<Input> & Pick<Input, "camera">): { now: ReturnType<typeof shown>; times: number } => { place.mockClear(); return { now: shown(kept, input, true), times: place.mock.calls.length }; };
  return {
    city, camera, step, prepare,
    /** How often the crowd was placed for this picture. `unseen`: CSS pixels somebody may be off. */
    draw(input: Partial<Input> & Pick<Input, "camera">, unseen = 0): number {
      const { now, times } = prepare(input);
      const anew = shown(createStreetWalkers(city, project), { ...input, renderTick: step(input.renderTick ?? 100, input.camera.scale) }, false);
      assert.ok(anew.size > 100, `${anew.size} people`);
      const walking = (all: typeof now): string[] => [...all.keys()].filter((id) => !id.startsWith("cycle.")).sort();
      assert.deepEqual(walking(now), walking(anew));
      for (const id of walking(now)) now.get(id)!.slice(0, 3).forEach((n, i) => assert.ok(Math.abs(n - anew.get(id)![i]!) <= unseen / input.camera.scale, `${id}: ${n} for ${anew.get(id)![i]}`));
      return times;
    },
  };
}

test("the kept crowd shows on the canvas exactly who a crowd placed anew would show", () => {
  const { camera, draw } = stage("pompeii");
  assert.equal(draw({ camera: camera(3.6) }), 1);
  for (const [scale, x] of [[3.6, 70], [3.8, 70], [3.8, -60]] as const) assert.equal(draw({ camera: camera(scale, x) }), 0, "a small move places nobody again");
  assert.equal(draw({ camera: camera(3.8, 900) }), 1);
});

test("no crowd is kept while the room on its walks is still being worked out", () => {
  const { camera, prepare } = stage("pompeii", false);
  assert.equal(prepare({ camera: camera(3.6) }).times, 1);
  assert.equal(prepare({ camera: camera(3.6) }).times, 1, "the first frame knew only a part of the ways");
  let frames = 0;
  while (prepare({ camera: camera(3.6) }).times) assert.ok(++frames < 2000, "settles");
});

test("a kept crowd follows the riders, the links and whoever stands in its way", () => {
  const { city, camera, draw, step } = stage("amsterdam"), scale = 3.6, tick = step(100, scale), crowd = { at: {}, travelling: 2400, byProfile: { car: 10 } };
  const on = ([x, , z]: readonly number[]): boolean => { const p = camera(scale).project([x!, .3, z!]); return p.x > 200 && p.x < 1080 && p.y > 150 && p.y < 650; };
  const streets = city.streetPaths!.walk.edges.filter(({ from, to }) => on(from) && on(to) && Math.hypot(to[0] - from[0], to[2] - from[2]) > 12);
  assert.ok(streets.length > 8, `${streets.length} streets`);
  const links = (load: number): number[] => streets.slice(0, 6).flatMap(({ from, to }) => [from[0], from[2], to[0], to[2], load]);
  // Rows of riders (street-cycle-riders.ts) beyond the right edge: a pan brings them into the picture.
  const right = camera(scale, -260), beyond = city.streetPaths!.walk.edges.filter(({ from, to }) => [from, to].every(([x, , z]) => right.project([x, .3, z]).x < 1200 && camera(scale).project([x, .3, z]).x > 1290)
    && Math.hypot(to[0] - from[0], to[2] - from[2]) > 6).slice(0, 8);
  assert.ok(beyond.length, "ground for riders beyond the picture");
  const cycle = (riders: number): number[] => beyond.flatMap(({ from, to }) => [from[0], from[2], to[0], to[2], riders, 0, 0, 0, 0]);
  const base = { camera: camera(scale), renderTick: tick, crowd, walkLinks: links(20), cycleLinks: cycle(9) };
  assert.equal(draw(base), 1);
  assert.equal(draw(base), 0);
  assert.equal(draw({ ...base, renderTick: tick + 1e-4 }), 0, "nobody has moved a visible bit");
  // Fewer walk when more drive, with everything else about the crowd the same.
  const driving = { ...base, crowd: { ...crowd, byProfile: { car: 600 } } };
  assert.equal(draw(driving), 1, "more drive");
  assert.equal(draw({ ...driving, cycleLinks: cycle(60) }), 1, "more ride");
  assert.equal(draw({ ...base, walkLinks: links(90) }), 1, "a street fills");
  assert.equal(draw({ ...base, camera: right }), 1, "a pan into the riders");
  // Somebody stands in a lane, then walks on.
  const { from, to } = streets[0]!, stand = (share: number): Input["walkers"] => [{ id: "anna", mode: "walk", at: [from[0] + (to[0] - from[0]) * share, from[1], from[2] + (to[2] - from[2]) * share], heading: 0, moving: false }] as Input["walkers"];
  draw(base);
  assert.equal(draw({ ...base, walkers: stand(.4) }), 1, "somebody comes");
  assert.equal(draw({ ...base, walkers: stand(.4005) }, .4), 0, "and has not moved a visible bit");
  assert.equal(draw({ ...base, walkers: stand(.6) }), 1, "and walks on");
  assert.equal(draw(base), 1, "and leaves");
});
