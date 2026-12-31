import assert from "node:assert/strict";
import { onTestFinished, test, vi } from "vitest";
import { cityHome, validateSociety } from "@noopolis/model";
import { pompeiiSociety } from "../../../../simulation/cities/index.ts";
import { pinLook } from "../../../core/index.ts";
import { sceneCamera } from "../../../shared/layout/index.ts";
import { cityMapScene } from "../layout/city-map-scene.ts";
import * as placement from "../layout/street-crowd-placement.ts";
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
    assert.ok((100 + i / 60 * perSecond - now.tick) * 1.7 * unitsPerCrowdStep(1) * 3.4 <= .4, "nobody lags behind by more than can be seen");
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

test("the kept crowd shows on the canvas exactly who a crowd placed anew would show", () => {
  const project = validateSociety(pompeiiSociety()), city = cityMapScene(project, false, false), of = {}, place = vi.spyOn(placement, "placeVisibleCrowd");
  onTestFinished(() => { place.mockRestore(); pinLook(null); });
  pinLook(null);
  const base = sceneCamera(city.bounds, city.height, { ...cityHome, zoom: 1, orbitPan: { x: 0, y: 0 } }, 1280, 800), scale = 3.6;
  const camera = (x: number, scale: number): typeof base => sceneCamera(city.bounds, city.height, { ...cityHome, zoom: scale / base.scale, orbitPan: { x, y: 0 } }, 1280, 800);
  const crowd = { at: {}, travelling: 900 }, tick = 100;
  const draw = (walkers: ReturnType<typeof createStreetWalkers>, view: typeof base, renderTick: number, wide: boolean): Map<string, readonly number[]> => {
    const { far = [] } = walkers.prepare({ camera: view, walkers: [], crowd, recordedCohortMoving: 0, renderTick, overlay: undefined, selectedId: null, library: { unit: .42, wears: () => true, ...(wide && { of }) } });
    // Who stands at the very edge is on the canvas with the feet or not.
    return new Map(far.filter(({ x, y, z }) => { const p = view.project([x, y, z]); return p.x > 0 && p.x < view.w && p.y > 0 && p.y < view.h; }).map((f) => [f.id, [f.x, f.y, f.z, f.ahead, f.across, f.stride]]));
  };
  const kept = createStreetWalkers(city, project), step = wideTick(tick, base, city.residentScale ?? 1);
  for (const [x, zoomed] of [[0, 1], [70, 1], [70, 1.05], [-60, 1.05]] as const) {
    const view = camera(x, scale * zoomed), shown = draw(kept, view, tick, true);
    assert.equal(place.mock.calls.length, 1, "a small move places nobody again");
    const whole = draw(createStreetWalkers(city, project), view, step, false);
    place.mock.calls.length = 1;
    assert.ok(whole.size > 100, `${whole.size} people`);
    assert.deepEqual([...shown].sort(), [...whole].sort());
  }
});
