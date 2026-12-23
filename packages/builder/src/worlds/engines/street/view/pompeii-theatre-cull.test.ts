// Cost guard for the theatre's people (lane pompeii-theatre-life, round 2): a view that cannot see the theatre must draw
// exactly what it draws with no theatre, at show hours too. The check at 85edaae7c found other poses gaining figures,
// draws and triangles at 13:00 because the theatre's audience was counted wherever it fell in the frustum.
import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { pompeiiSociety } from "../../../../simulation/cities/index.ts";
import { eyeCamera } from "../../../shared/layout/index.ts";
import { landmarkBaseY } from "../layout/city-landmark-kit.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { cityMapScene } from "../layout/city-map-scene.ts";
import { THEATRE_PLINTH } from "../layout/pompeii-theatre-ad79.ts";
import { CAVEA, THEATRE_ORG_U, THEATRE_ORG_V, theatreFrame } from "../layout/pompeii-theatre-frame.ts";
import { venueBuilding } from "../layout/pompeii-venue-schedule.ts";
import type { NightPose } from "../layout/red-window-figures.ts";
import { activeVenueItems, collectVenueMeshes } from "../three/pompeii-venue-meshes.ts";
import type { StreetPose } from "../three/street-movement.ts";
import { loadVenuePeople, nightStreetLife } from "./night-street-life.ts";
import { createStreetWalkers } from "./street-walkers.ts";

const map = cityMap("pompeii");
await loadVenuePeople();
const theatre = venueBuilding(map, "large-theatre")!;
const [cx, cz] = theatreFrame(theatre.rings[0] ?? []).at(0, 0);
const y0 = landmarkBaseY(map, theatre) + THEATRE_PLINTH;
const project = pompeiiSociety();
const walkers = createStreetWalkers(cityMapScene(project, false, false), project);

/** An eye at `from` looking at `target`, or at the theatre's middle. */
function lookAtTheatre(from: readonly [number, number, number], far: number, target: readonly [number, number, number] = [cx, y0 + 2, cz]) {
  const d = [target[0] - from[0], target[1] - from[1], target[2] - from[2]] as const, len = Math.hypot(...d);
  return eyeCamera(from, Math.atan2(-d[0], -d[2]), Math.asin(-d[1] / len), 60, 1280, 720, far);
}
const near = lookAtTheatre([cx + 8, y0 + 30, cz + 24], 600);
const far = lookAtTheatre([cx + 260, y0 + 30, cz + 260], 900);
const veryFar = lookAtTheatre([cx + 900, y0 + 100, cz + 900], 2500);

const posesAt = (minute: number): NightPose[] => {
  const out: NightPose[] = [];
  nightStreetLife(map, minute, (p) => out.push(p), []);
  return out;
};
const frame = (camera: ReturnType<typeof lookAtTheatre>, poses: NightPose[]) => walkers.prepare({
  camera, walkers: poses as unknown as StreetPose[], crowd: undefined, recordedCohortMoving: 0, renderTick: 0, overlay: undefined, selectedId: null,
});

describe("the theatre's people cost nothing where they cannot be seen", () => {
  const show = posesAt(11 * 60), dispersal = posesAt(13 * 60);
  const venue = (p: NightPose): boolean => p["venue"] !== undefined;

  it("the show and the dispersal carry theatre people to cull", () => {
    assert.ok(show.filter(venue).length >= 400, "audience at 11:00");
    assert.ok(dispersal.filter(venue).length >= 100, "dispersal at 13:00");
  });

  it("a far view draws the same figures with the theatre as without it", () => {
    for (const poses of [show, dispersal]) {
      const withTheatre = frame(far, poses), without = frame(far, poses.filter((p) => !venue(p)));
      assert.equal(withTheatre.drawnWalkers, without.drawnWalkers, "figures counted");
      assert.equal(withTheatre.drawnRobots, without.drawnRobots, "robots drawn");
      assert.equal(withTheatre.drawnDots, without.drawnDots, "dots drawn");
    }
  });

  it("a near view draws the audience", () => {
    const withTheatre = frame(near, show), without = frame(near, show.filter((p) => !venue(p)));
    assert.ok(withTheatre.drawnWalkers - without.drawnWalkers >= 300, `near view gains ${withTheatre.drawnWalkers - without.drawnWalkers} figures`);
  });

  it("an eye in the street cannot see over the drum wall; an eye in the orchestra sees the cavea", () => {
    const gained = (camera: ReturnType<typeof lookAtTheatre>) => frame(camera, show).drawnWalkers - frame(camera, show.filter((p) => !venue(p))).drawnWalkers;
    const street = lookAtTheatre([cx + 22, y0 + 0.7, cz + 22], 600);
    assert.ok(gained(street) <= 7, `a street eye gains ${gained(street)} figures: at most the seven actors`);
    const [ox, oz] = theatreFrame(theatre.rings[0] ?? []).at(THEATRE_ORG_U, THEATRE_ORG_V - 1), [tx, tz] = theatreFrame(theatre.rings[0] ?? []).at(THEATRE_ORG_U, THEATRE_ORG_V + 8);
    const orchestra = lookAtTheatre([ox, y0 + CAVEA.orchestraY + 0.7, oz], 600, [tx, y0 + 5, tz]);
    assert.ok(gained(orchestra) >= 60, `an eye in the orchestra gains ${gained(orchestra)} figures`);
  });

  it("the awning is drawn near and skipped when it is a speck", () => {
    const venues = collectVenueMeshes(map)!, sunny = { sun: 0.9, rain: 0, wind: 0.1 };
    assert.equal(activeVenueItems(venues, 11 * 60, sunny, near).length, 1);
    assert.equal(activeVenueItems(venues, 11 * 60, sunny, veryFar).length, 0);
  });
});
