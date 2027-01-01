// A paused city shows everybody: it asks for another picture as long as people of its streets are still to come.
import assert from "node:assert/strict";
import { beforeAll, test, vi } from "vitest";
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

test.each([["dots", undefined], ["dressed people", worn]] as const)("a paused city asks for pictures until all its %s are in, and for none after that", (_, library) => {
  const walkers = fresh(), first = walkers.prepare(moment(library)).drawnWalkers;
  let pictures = 1, last = walkers.prepare(moment(library));
  while (last.coming && pictures++ < 600) last = walkers.prepare(moment(library));
  assert.ok(pictures > 10 && pictures < 600, `${pictures} pictures`);
  assert.ok(last.drawnWalkers > first * 1.03, `${first} people at first, ${last.drawnWalkers} at the end`);
  const shown = places(last);
  for (let again = 0; again < 3; again++) { const next = walkers.prepare(moment(library)); assert.equal(next.coming, false); assert.deepEqual(places(next), shown); }
  // The same people as in a city that ran for a long time before it was paused there.
  const ran = fresh();
  for (let i = 0; i < pictures + 5; i++) ran.prepare(moment(library, 239 + i / (pictures + 5)));
  assert.deepEqual(places(ran.prepare(moment(library))), shown);
}, 60_000);

test("where each picture takes seconds, all the people are in after a few pictures", (t) => {
  let now = 0;
  const clock = vi.spyOn(performance, "now").mockImplementation(() => now);
  t.onTestFinished(() => clock.mockRestore());
  const walkers = fresh();
  let pictures = 1;
  while (walkers.prepare(moment(worn)).coming) { now += 3000; assert.ok(++pictures < 12, "too many pictures"); }
  assert.ok(pictures > 1);
});
