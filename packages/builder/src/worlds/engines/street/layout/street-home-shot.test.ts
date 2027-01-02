import assert from "node:assert/strict";
import { test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { floorInWorld, streetLocator, streetNavigation } from "../../../shared/layout/index.ts";
import { loadStreetData, streetContext } from "./street-paths-context.ts";
import { roomLevels, shotWorld } from "./street-shot-world.ts";
import { shotSolids } from "./street-shot-solids.ts";
import { followPose, shotPose, shotSees, type Vec3 } from "./street-shot.ts";
import { homeViews } from "./street-home-shot-test-support.ts";

// Independent of the camera's triangle tests. A full-height partition cannot lie between
// the drawn eye and the resident, even if a table or the end of a door is close to them.
function side(a: Vec3, b: Vec3, c: Vec3): number {
  return (b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]);
}

test("the day in Almagro rejects blocked eyes and finds clear close-up and street shots", async () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  await loadStreetData(project);
  const city = streetContext(project)()!.city, home = city.places.get("home-mara-julian")!;
  const locate = streetLocator(city, project, streetNavigation(city, project).resolve);
  const floor = floorInWorld(home.building, home.floor), { base, ceiling } = roomLevels(home);
  const blocked = (eye: Vec3, at: Vec3) => floor.partitions.some(([a, b]) =>
    side(a, b, eye) * side(a, b, at) < 0 && side(eye, at, a) * side(eye, at, b) < 0);
  let before = 0, after = 0, count = 0;
  const failures: string[] = [];
  for (const [step, pair] of homeViews.entries()) {
    const minute = 420 + step * 15;
    for (const [i, [anchor, oldEye]] of pair.entries()) {
      const id = i === 0 ? "mara" : "julian", spot = locate.houseSpot(home.id, id, minute)!;
      const height = spot.scale, feet = (p: Vec3): Vec3 => [p[0], p[1] - .55 * height, p[2]];
      const recorded = feet(anchor);
      count++;
      if (blocked(oldEye, recorded)) before++;
      for (const at of [recorded, spot.at]) {
        const subject = { at, height, heading: Math.PI / 2 - spot.heading, ceiling, homePosture: spot.posture,
          partner: at === recorded ? feet(pair[1 - i]![0]) : locate.houseSpot(home.id, i === 0 ? "julian" : "mara", minute)!.at };
        const solids = shotSolids(floor.faces, at, 9 * city.residentScale!, base + .06 * city.residentScale!, floor);
        const world = shotWorld(undefined, home, [], solids, subject);
        for (const mode of ["closeup", "street"] as const) {
          const aim = shotPose(mode, subject, world), sees = shotSees(mode, subject, world);
          if (at === recorded && mode === "closeup") {
            // At zero elapsed time damping would keep the previous eye unless it lost sight.
            const drawn = followPose({ ...aim, eye: oldEye }, aim, [0, 0, 0], 0, .35, sees);
            if (blocked(drawn.eye, at)) after++;
          }
          if (!aim.reach || !sees(aim.eye) || blocked(aim.eye, at)) failures.push(id + " " + minute + " " + mode);
        }
      }
    }
  }
  assert.deepEqual({ count, before, after }, { count: 134, before: 28, after: 0 });
  assert.deepEqual(failures, []);
});
