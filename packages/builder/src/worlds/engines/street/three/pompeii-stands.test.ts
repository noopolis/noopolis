// Guards for how the Amphitheatre's crowd is drawn: detail goes by the distance to the eye, also in the first frame
// after the camera has moved, when nothing is made yet.
import assert from "node:assert/strict";
import { beforeAll, test, vi } from "vitest";
import { eyeCamera, type SceneCamera } from "../../../shared/layout/index.ts";
import { crowdFigure, preloadBodyModels, type CityMesh } from "../../../shared/three/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT as M } from "../layout/city-map-format.ts";
import { spectatorsAt } from "../layout/pompeii-amphitheatre-stands.ts";
import { amphitheatreFrame } from "../layout/pompeii-amphitheatre-plan.ts";
import { streetLevel } from "../layout/pompeii-street-level.ts";
import { AMPHITHEATRE, venueBuilding } from "../layout/pompeii-venue-schedule.ts";
import { muleCart, mule } from "./pompeii-mule-cart.ts";
import { drawnStands, drawStands } from "./pompeii-stands.ts";

beforeAll(async () => { await preloadBodyModels(["people-near", "people-mid", "far", "horse"]); });

const map = cityMap("pompeii"), b = venueBuilding(map, AMPHITHEATRE)!, AFTER_SHOW = 17 * 60 + 4;
const figures = new Set<CityMesh>((["seated", "standing"] as const).flatMap((posture) => [crowdFigure(posture, undefined), crowdFigure(posture, "cheer")]));
/** An eye at the height of a person who looks along the way of someone who walks out. */
function besideTheWay(): SceneCamera {
  let at: readonly number[] = [0, 0, 0], heading = 0, most = 0;
  const walkers: (readonly number[])[] = [];
  spectatorsAt(map, b, AFTER_SHOW, (p) => { if (p.stride !== undefined && !p.walled) walkers.push([...p.at, p.heading]); });
  for (const w of walkers) { const near = walkers.filter((o) => Math.hypot(o[0]! - w[0]!, o[2]! - w[2]!) * M < 9).length; if (near > most) { most = near; at = w; heading = w[3]!; } }
  assert.ok(most > 5, `${most} people walk together`);
  const eye = [at[0]! + (Math.cos(heading) * 11) / M, at[1]! + 1.6 / M, at[2]! + (Math.sin(heading) * 11) / M];
  return eyeCamera(eye, Math.atan2(-(at[0]! - eye[0]!), -(at[2]! - eye[2]!)), 0.02, 62, 1600, 1000);
}

test("nobody within fifteen metres of the eye is a figure of a few faces, not even in the first frame", () => {
  const camera = besideTheWay(), eye = camera.perspective!.eye;
  let now = 0;
  const clock = vi.spyOn(performance, "now").mockImplementation(() => (now += 50));
  try {
    for (const frame of [1, 2, 3]) {
      const { poses, items } = drawnStands(map, AFTER_SHOW, camera, () => () => false);
      const near = items.filter(({ at }) => Math.hypot(at[0]! - eye[0]!, at[2]! - eye[2]!) * M < 15);
      assert.ok(near.length > 4, `${near.length} near as one model each, ${poses.length} in full`);
      assert.equal(near.filter((item) => figures.has(item.mesh)).length, 0, `figures near the eye in frame ${frame}`);
    }
  } finally { clock.mockRestore(); }
});

test("a mule near the eye is the full model in a plain coat, in harness between the shafts of its cart", () => {
  for (let i = 0; i < 4; i++) {
    const near = mule(i, true), far = mule(i, false), white = near.palette!.map((c) => [c >> 16 & 255, c >> 8 & 255, c & 255]).filter((c) => Math.min(...c) > 160);
    assert.ok(near.mesh.vertexCount > 10 * far.mesh.vertexCount, "the full model near by");
    assert.deepEqual(white, [], "no white socks");
    const ys = muleCart(i).faces.flatMap((face) => face.points.filter((p) => p[0]! > 0.5).map((p) => p[1]!));
    assert.ok(ys.length > 40 && Math.max(...ys) > 0.6, "straps and reins on the animal");
  }
});

/** An eye at a point of the building's own frame, 1.7 m over the ground there, that looks at another. */
function eyeAt(from: readonly [number, number], to: readonly [number, number], over = 1.7): SceneCamera {
  const f = amphitheatreFrame(map, b), [x, z] = f.at(...from), [tx, tz] = f.at(...to);
  return eyeCamera([x, streetLevel(map, x, z) + over / M, z], Math.atan2(-(tx - x), -(tz - z)), 0.02, 62, 1600, 1000);
}

test("people on their way home are drawn far from the building too, and nothing is worked out where nobody can be seen", () => {
  const street = drawnStands(map, 17 * 60 + 8, eyeAt([-179.5, 230], [-180, 120]), () => () => false);
  assert.ok(street.items.length + street.poses.length > 20, `${street.items.length + street.poses.length} people in the street`);
  for (const minute of [900, AFTER_SHOW]) {
    let asked = 0;
    const { poses, items } = drawnStands(map, minute, eyeAt([-480, 760], [-600, 900]), () => () => { asked++; return false; });
    assert.equal(poses.length + items.length + asked, 0, "nobody is looked at from across the town");
  }
  spectatorsAt(map, b, 900, () => assert.fail("handed out unseen"), undefined, { sees: () => false });
});

test("a full house is worked out once a moment, not in every frame", () => {
  const camera = eyeAt([-20, 0], [40, 0]), draw = (minute: number) => drawnStands(map, minute, camera, () => () => false).items;
  const clock = vi.spyOn(performance, "now").mockReturnValue(0), first = new Set(draw(905.01)), again = draw(905.012), handed = vi.fn();
  clock.mockRestore();
  assert.ok(again.length > 1500, `${again.length} drawn`);
  assert.ok(again.filter((item) => first.has(item)).length > again.length * 0.8, "the same figures as in the frame before");
  const ask = (minute: number): number => { let blocks = 0; spectatorsAt(map, b, minute, handed, undefined, { sees: () => true, whole: (_block, moment, people) => { blocks++; if (moment < 0) people(handed); return true; } }); return blocks; };
  assert.ok(ask(905) > 100);
  assert.ok(handed.mock.calls.length < 100, `${handed.mock.calls.length} handed one by one: the sellers`);
});

test("far seats fill up also where going through the house takes the whole time of a frame", () => {
  const camera = eyeCamera([0, 0, 0], 0, 0, 60, 1280, 800), seats = Array.from({ length: 30 }, (_, i) => ({ bay: i, row: 0, step: 0 }));
  const stands = { venue: "slow", idOf: ({ bay }: { readonly bay: number }) => `slow.${bay}`, people: (emit: Parameters<Parameters<typeof drawStands<typeof seats[number]>>[0]["people"]>[0]) => { seats.forEach((seat, index) => emit({ index, at: [(index - 15) / M, 0, -60 / M], heading: 0, posture: "seated" }, seat)); } };
  let now = 0;
  const clock = vi.spyOn(performance, "now").mockImplementation(() => (now += 50));
  try {
    const shown = Array.from({ length: seats.length }, () => drawStands(stands, camera, () => false).items.length);
    assert.ok(shown[0]! > 0, "somebody is there at once"); assert.equal(shown.at(-1), seats.length);
  } finally { clock.mockRestore(); }
});
