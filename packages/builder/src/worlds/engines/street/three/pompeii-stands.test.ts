// Guards for how the Amphitheatre's crowd is drawn: detail goes by the distance to the eye, also in the first frame
// after the camera has moved, when nothing is made yet.
import assert from "node:assert/strict";
import { beforeAll, test, vi } from "vitest";
import { eyeCamera, type SceneCamera } from "../../../shared/layout/index.ts";
import { crowdFigure, preloadBodyModels, type CityMesh } from "../../../shared/three/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT as M } from "../layout/city-map-format.ts";
import { spectatorsAt } from "../layout/pompeii-amphitheatre-stands.ts";
import { AMPHITHEATRE, venueBuilding } from "../layout/pompeii-venue-schedule.ts";
import { muleCart, mule } from "./pompeii-mule-cart.ts";
import { drawnStands } from "./pompeii-stands.ts";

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
