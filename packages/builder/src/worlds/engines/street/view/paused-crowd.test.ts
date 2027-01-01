// A paused city shows everybody: it asks for another picture as long as people of its streets are still to come.
import assert from "node:assert/strict";
import { beforeAll, onTestFinished, test, vi } from "vitest";
import { cityHome, type Society } from "@noopolis/model";
import { romeSociety } from "../../../../simulation/cities/index.ts";
import { finishSteps } from "../../../core/index.ts";
import { DOT_INSTANCE_FLOATS, sceneCamera } from "../../../shared/layout/index.ts";
import { loadCityMap } from "../layout/city-map-data.ts";
import { cityMapScene } from "../layout/city-map-scene.ts";
import { createStreetWalkers, type PreparedWalkers, type StreetWalkers, type WalkerFrameInput } from "./street-walkers.ts";

const crowd = { travelling: 48_842, at: {} }, worn = { unit: .5, of: {}, wears: () => true };
let project: Society, city: ReturnType<typeof cityMapScene>;
beforeAll(async () => { await loadCityMap("rome"); project = romeSociety(); city = cityMapScene(project, false, false); }, 60_000);

const fresh = (): StreetWalkers => { const walkers = createStreetWalkers(city, project); finishSteps(walkers.prepareCrowd()); return walkers; };
/** One moment of a morning, seen from above the forum. */
const moment = (library: WalkerFrameInput["library"], renderTick = 240): WalkerFrameInput => ({
  camera: sceneCamera(city.bounds, city.height, { ...cityHome, zoom: 8, orbitPan: { x: 0, y: 0 } }, 1512, 926), walkers: [], crowd,
  recordedCohortMoving: 0, renderTick, tickSeconds: 30, minute: 650, overlay: undefined, selectedId: null, library });
const places = ({ far, dots, robots }: PreparedWalkers): unknown => ({ far, robots, dots: dots && Array.from(dots.data.subarray(0, dots.count * DOT_INSTANCE_FLOATS)) });
/** A clock that goes `ms` on for every picture: how much is worked out for one depends on the time since the last, and a
 *  test that read the machine's clock would count other pictures on every machine. */
function pictureClock(ms: number): { ms: number; next(): void } {
  let now = 0;
  const spy = vi.spyOn(performance, "now").mockImplementation(() => now), clock = { ms, next: () => { now += clock.ms; } };
  onTestFinished(() => spy.mockRestore());
  return clock;
}
const KEEPS_UP = 1000 / 60;

test.each([["dots", undefined], ["dressed people", worn]] as const)("a paused city asks for pictures until all its %s are in, and for none after that", (_, library) => {
  const clock = pictureClock(KEEPS_UP);
  const walkers = fresh(), draw = (of: StreetWalkers, renderTick?: number): PreparedWalkers => { clock.next(); return of.prepare(moment(library, renderTick)); };
  const first = draw(walkers).drawnWalkers;
  let pictures = 1, last = draw(walkers);
  while (last.coming && pictures++ < 600) last = draw(walkers);
  assert.ok(pictures > 10 && pictures < 600, `${pictures} pictures`);
  assert.ok(last.drawnWalkers > first * 1.03, `${first} people at first, ${last.drawnWalkers} at the end`);
  const shown = places(last);
  for (let again = 0; again < 3; again++) { const next = draw(walkers); assert.equal(next.coming, false); assert.deepEqual(places(next), shown); }
  // The same people as in a city that ran for a long time before it was paused there.
  const ran = fresh();
  for (let i = 0; i < pictures + 5; i++) draw(ran, 239 + i / (pictures + 5));
  assert.deepEqual(places(draw(ran)), shown);
}, 60_000);

test("where each picture takes seconds, the same people are in after a few pictures", () => {
  const clock = pictureClock(3000);
  const settled = (most: number): { pictures: number; shown: unknown } => {
    const walkers = fresh();
    for (let pictures = 1; pictures < most; pictures++) {
      clock.next();
      const drawn = walkers.prepare(moment(worn));
      if (!drawn.coming) return { pictures, shown: places(drawn) };
    }
    return assert.fail(`not all in after ${most} pictures`);
  };
  const slow = settled(12);
  assert.ok(slow.pictures > 1);
  clock.ms = KEEPS_UP;
  const quick = settled(600);
  assert.ok(quick.pictures > slow.pictures * 5, `${quick.pictures} quick pictures, ${slow.pictures} slow ones`);
  assert.deepEqual(slow.shown, quick.shown);
}, 60_000);
